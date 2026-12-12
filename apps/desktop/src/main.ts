// Glimo on the desktop: one small window with no frame and no background, always on top,
// that shows your agent's glim and nothing else. It opens a vitrina's float view
// (/v/:id?float), so it follows the same live data and costs no tokens. Drag the character
// to move it; the tray icon has the rest.
//
// Where the data comes from: a project's vitrina when the app is started from one (its
// .glimo/config.json, or GLIMO_VITRINA); otherwise a vitrina inside the app (local.ts), fed
// by Claude Code's hooks on this computer. Installed, it works right away: one click
// connects Claude Code, and nothing leaves this computer.

import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  type MenuItemConstructorOptions,
  nativeImage,
  powerMonitor,
  screen,
  shell,
  Tray,
} from 'electron';
import {
  connectedElsewhere,
  findNode,
  type GlimoHooks,
  hasLegacy,
  isConnected,
  type Place,
  setConnected,
} from './claude.js';
import {
  AVATARS,
  type Avatar,
  floatUrl,
  frameFor,
  keepInside,
  parseSettings,
  projectVitrina,
  roomOf,
  SCALES,
  type Scale,
  type Settings,
  type Vitrina,
  windowSize,
} from './config.js';
import { type Local, newLocal, parseLocal, startLocal } from './local.js';
import { frontApp, isAway, watchFront } from './presence.js';
import { planStroll, STEP_MIN, STROLL_MS, strollAt } from './stroll.js';

// Room for the character and, above it, the bubble with its news.
/** The window around the character, at the size the person chose. */
const sizeOf = (settings: Settings) => windowSize(settings.scale);
/** How long Windows needs after showing a window before "always on top" holds. */
const ON_TOP_DELAY_MS = 250;
const MARGIN = 24;
const RETRY_MS = 5000;
/** Where the vitrina inside the app listens first (then the next nine ports). */
const LOCAL_PORT = 47821;

const COPY = {
  en: {
    tooltip: 'Glimo (beta)',
    welcome: 'Glimo',
    connected: 'Connected to Claude Code',
    brokenSettings: 'I could not change your Claude Code settings',
    brokenSettingsDetail:
      'The file is not valid JSON, so I left it as it was. Fix it, then try again:',
    character: 'Character',
    size: 'Size',
    sizes: ['Small', 'Normal', 'Big', 'Very big'],
    avatars: {
      person: 'Person',
      glim: 'Glim',
      star: 'Star',
      lighthouse: 'Lighthouse',
      buddy: 'Buddy',
    },
    onTop: 'Always on top',
    glimo: 'Open Glimo',
    open: 'Open the vitrina',
    reset: 'Move back to the corner',
    quit: 'Quit Glimo',
    offline: 'I cannot reach your vitrina',
    offlineDetail:
      'Check your connection. If your vitrina runs on this computer, start it ("pnpm.cmd dev"). I will show up by myself.',
  },
  es: {
    tooltip: 'Glimo (beta)',
    welcome: 'Glimo',
    connected: 'Conectado a Claude Code',
    brokenSettings: 'No pude cambiar la configuración de Claude Code',
    brokenSettingsDetail:
      'El archivo no es JSON válido, así que lo dejé como estaba. Corrígelo y vuelve a intentarlo:',
    character: 'Personaje',
    size: 'Tamaño',
    sizes: ['Pequeño', 'Normal', 'Grande', 'Muy grande'],
    avatars: {
      person: 'Persona',
      glim: 'Glim',
      star: 'Estrella',
      lighthouse: 'Faro',
      buddy: 'Compa',
    },
    onTop: 'Siempre encima',
    glimo: 'Abrir Glimo',
    open: 'Abrir la vitrina',
    reset: 'Volver a la esquina',
    quit: 'Salir de Glimo',
    offline: 'No encuentro tu vitrina',
    offlineDetail:
      'Revisa tu conexión. Si tu vitrina corre en este PC, enciéndela ("pnpm.cmd dev"). Aparezco solo.',
  },
} as const;

const copy = () => (app.getLocale().toLowerCase().startsWith('es') ? COPY.es : COPY.en);

// ---------- settings: what the person picked, kept between runs ----------

const settingsFile = () => join(app.getPath('userData'), 'settings.json');

function loadSettings(): Settings {
  try {
    return parseSettings(readFileSync(settingsFile(), 'utf8'));
  } catch {
    return parseSettings(null);
  }
}

function saveSettings(settings: Settings): void {
  try {
    writeFileSync(settingsFile(), JSON.stringify(settings));
  } catch {
    // Not remembered, still applied.
  }
}

// ---------- the window ----------

/**
 * The saved spot, kept whole on the screen it is on (a screen may have changed, or the
 * character grown); with none saved, the bottom right corner.
 */
function placeFor(settings: Settings): { x: number; y: number } {
  const size = sizeOf(settings);
  const saved = settings.position;
  if (saved) {
    const area = screen.getDisplayMatching({ ...saved, ...size }).workArea;
    return keepInside(saved, size, area);
  }
  const area = screen.getPrimaryDisplay().workArea;
  return {
    x: area.x + area.width - size.width - MARGIN,
    y: area.y + area.height - size.height - MARGIN,
  };
}

/** Where the character's own box is on the screen: the window less the room around it. */
function boxAt(win: BrowserWindow, settings: Settings): { x: number; y: number } {
  const [x = 0, y = 0] = win.getPosition();
  const room = roomOf(settings.scale);
  return { x: x + room.left, y: y + room.top };
}

/** Moves the window so the character's box is at `at`. */
function putBox(win: BrowserWindow, settings: Settings, at: { x: number; y: number }): void {
  const frame = frameFor(settings.scale, at);
  win.setPosition(frame.x, frame.y);
}

/**
 * Draws the character at its size. Not the window's zoom: Chromium shares a zoom between every
 * window of the same address, so the main window grew with it. A style read only by the
 * floating page (site.css, `--float-zoom`) scales just the character and its bubble.
 */
const zoomStyles = new WeakMap<BrowserWindow, string>();
async function zoomTo(win: BrowserWindow, scale: Scale, fresh = false): Promise<void> {
  const before = fresh ? undefined : zoomStyles.get(win);
  const key = await win.webContents.insertCSS(`:root { --float-zoom: ${scale}; }`);
  zoomStyles.set(win, key);
  if (before) await win.webContents.removeInsertedCSS(before);
}

/** The person picked another size: apply it and remember it, with where it ended up. */
function resize(win: BrowserWindow, settings: Settings, scale: Scale): void {
  const before = { ...boxAt(win, settings), ...sizeOf(settings) };
  settings.scale = scale;
  // Grow from the feet: the bottom right stays where it was, then all of it on the screen.
  const size = sizeOf(settings);
  const area = screen.getDisplayMatching(before).workArea;
  const at = keepInside(
    { x: before.x + before.width - size.width, y: before.y + before.height - size.height },
    size,
    area,
  );
  win.setBounds(frameFor(settings.scale, at));
  void zoomTo(win, settings.scale).catch(() => {});
  if (settings.position) settings.position = at;
  saveSettings(settings);
}

/**
 * The window with the character. `onReach` says whether the vitrina answered: while it does
 * not, the window is empty and see-through, so the tray has to say why.
 */
function createWindow(
  vitrina: Vitrina,
  settings: Settings,
  onReach: (reached: boolean) => void,
): BrowserWindow {
  const win = new BrowserWindow({
    ...frameFor(settings.scale, placeFor(settings)),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    title: 'Glimo',
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      preload: join(import.meta.dirname, 'preload.cjs'),
      devTools: !app.isPackaged,
    },
  });
  // On top of everything, set a moment after the window is up: on Windows, a window made
  // "always on top" before or right as showInactive() runs comes up as an ordinary one, and
  // the first click on another window hides the character behind it. Setting it again to
  // the same value does nothing, so it goes off and on.
  const keepOnTop = () => {
    if (win.isDestroyed()) return;
    win.setAlwaysOnTop(false);
    if (settings.onTop) win.setAlwaysOnTop(true, 'floating');
  };
  win.on('show', () => setTimeout(keepOnTop, ON_TOP_DELAY_MS));

  const origin = new URL(vitrina.url).origin;
  const load = () => void win.loadURL(floatUrl(vitrina, settings.avatar)).catch(() => {});

  // The page is the only thing this window ever shows: no other sites, no new windows.
  win.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, done) =>
    done(false),
  );

  // The vitrina may not be up yet (pnpm dev not started, no network): try again calmly.
  let retry: ReturnType<typeof setTimeout> | undefined;
  win.webContents.on('did-fail-load', (_event, _code, _description, _url, isMainFrame) => {
    if (!isMainFrame) return;
    onReach(false);
    clearTimeout(retry);
    retry = setTimeout(load, RETRY_MS);
  });
  win.webContents.on('did-finish-load', () => {
    // The window itself at its own size: earlier versions zoomed it, and Chromium remembers a
    // zoom for the address, which the main window shares.
    win.webContents.setZoomFactor(1);
    void zoomTo(win, settings.scale, true).catch(() => {});
    onReach(true);
  });
  win.webContents.on('render-process-gone', () => load());
  win.once('ready-to-show', () => win.showInactive());
  win.on('closed', () => {
    clearTimeout(retry);
    ipcMain.off('glimo:drag', onDrag);
    ipcMain.off('glimo:solid', onSolid);
    ipcMain.removeHandler('glimo:announce');
    stopWatching();
    ipcMain.removeHandler('glimo:stroll');
    stopStroll();
  });

  // Dragging the character moves the window. The page only says start, move or end; where
  // the window goes comes from the real cursor, so the page cannot send it anywhere else.
  let grab: { cursor: Electron.Point; box: { x: number; y: number } } | null = null;
  const onDrag = (event: Electron.IpcMainEvent, step: unknown) => {
    if (event.sender !== win.webContents) return;
    if (step === 'start') {
      stopStroll();
      grab = { cursor: screen.getCursorScreenPoint(), box: boxAt(win, settings) };
    } else if (step === 'move' && grab) {
      const now = screen.getCursorScreenPoint();
      const { x, y } = grab.box;
      // Never past the edge of the screen the cursor is on: it cannot get lost.
      const area = screen.getDisplayNearestPoint(now).workArea;
      const to = keepInside(
        { x: x + now.x - grab.cursor.x, y: y + now.y - grab.cursor.y },
        sizeOf(settings),
        area,
      );
      putBox(win, settings, to);
    } else if (step === 'end' && grab) {
      grab = null;
      keepOnTop();
      settings.position = boxAt(win, settings);
      saveSettings(settings);
    }
  };
  ipcMain.on('glimo:drag', onDrag);

  // The room around the character lets clicks through to whatever is behind it; the page
  // says when the mouse is over the character or its bubble, and only then takes them.
  win.setIgnoreMouseEvents(true, { forward: true });
  const onSolid = (event: Electron.IpcMainEvent, solid: unknown) => {
    if (event.sender !== win.webContents || win.isDestroyed()) return;
    win.setIgnoreMouseEvents(solid !== true, { forward: true });
  };
  ipcMain.on('glimo:solid', onSolid);

  // News from the page. If you are away from your AI, the character comes to the front
  // (without taking the keyboard from you) so it can call you; the page learns only yes or no.
  // While it calls you, the app watches for you to come back to your AI (and to the
  // keyboard); then it tells the page "back" and the character stops calling.
  let stopWatching = () => {};
  ipcMain.handle('glimo:announce', async (event) => {
    if (event.sender !== win.webContents) return false;
    stopWatching();
    if (!isAway(await frontApp(), powerMonitor.getSystemIdleTime(), settings.watch)) return false;
    win.showInactive();
    win.moveTop();
    stopWatching = watchFront((front) => {
      if (isAway(front, powerMonitor.getSystemIdleTime(), settings.watch)) return;
      stopWatching();
      stopWatching = () => {};
      if (!win.isDestroyed()) win.webContents.send('glimo:back');
    });
    return true;
  });

  // A little walk, when the page asks (now and then, while nothing is going on). The app
  // decides how far: a few steps, near its spot, on the screen. The page only learns how
  // many pixels and which way, to move its legs to match.
  let walking: ReturnType<typeof setInterval> | undefined;
  const stopStroll = () => {
    clearInterval(walking);
    walking = undefined;
  };
  ipcMain.handle('glimo:stroll', (event) => {
    if (event.sender !== win.webContents || grab || walking || !win.isVisible()) return 0;
    const { x, y } = boxAt(win, settings);
    const area = screen.getDisplayMatching({ x, y, ...sizeOf(settings) }).workArea;
    const dx = planStroll({
      x,
      home: placeFor(settings).x,
      left: area.x,
      right: area.x + area.width,
      width: sizeOf(settings).width,
    });
    if (Math.abs(dx) < STEP_MIN / 2) return 0;
    const start = Date.now();
    // A short, bounded animation (STROLL_MS), not a loop: it stops itself.
    walking = setInterval(() => {
      const elapsed = Date.now() - start;
      putBox(win, settings, { x: strollAt(x, dx, elapsed), y });
      if (elapsed >= STROLL_MS) stopStroll();
    }, 16);
    return dx;
  });

  load();
  return win;
}

// ---------- the vitrina inside the app, and Claude Code ----------

/** The app's own pictures and pages, inside the app. */
const asset = (name: string) => join(import.meta.dirname, '..', 'assets', name);
/** Files that run outside the app (the site, the hook): beside the executable once installed. */
const shipped = (...parts: string[]) =>
  app.isPackaged
    ? join(process.resourcesPath, ...parts)
    : join(import.meta.dirname, '..', ...parts);
const webRoot = () =>
  app.isPackaged ? shipped('web') : join(import.meta.dirname, '..', '..', 'web', 'dist');
/** The glimo runner and its installer, copied from packages/cli when the app is built. */
const hookDir = () => shipped('hook');
/** Where the runner lives once connected: the same place as "glimo hooks install --global". */
const glimoDir = () => join(homedir(), '.glimo');
const localFile = () => join(app.getPath('userData'), 'local.json');
const claudeSettings = () =>
  join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'settings.json');

function readText(file: string): string | null {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

/** The vitrina inside the app, once started: where the runner reports. */
let ownVitrina: Local | null = null;

/** Starts the vitrina inside the app, with the same id and key as last time. */
async function startOwnVitrina(): Promise<Vitrina> {
  const local: Local = parseLocal(readText(localFile())) ?? newLocal(LOCAL_PORT);
  const { port } = await startLocal(local, webRoot());
  local.port = port;
  writeFileSync(localFile(), JSON.stringify(local));
  ownVitrina = local;
  return { url: `http://127.0.0.1:${port}`, id: local.id };
}

const claudeConnected = () =>
  ownVitrina !== null && isConnected(readText(claudeSettings()), glimoDir(), ownVitrina.id);

/** The app's ports: where its vitrina listens first, and the next nine. */
const APP_PORTS = Array.from({ length: 10 }, (_, i) => LOCAL_PORT + i);

/** Claude Code reports to a Glimo app on this computer, but not to this one's vitrina. */
const claudeElsewhere = () =>
  ownVitrina !== null &&
  connectedElsewhere(readText(claudeSettings()), glimoDir(), ownVitrina.id, APP_PORTS);

/** The hook of the first betas, which the runner replaces. */
async function legacyConnected(): Promise<boolean> {
  try {
    return hasLegacy(claudeSettings(), await cliHooks());
  } catch {
    return false;
  }
}

/** The CLI's own way of adding and removing its hooks, so the app does what "glimo hooks" does. */
async function cliHooks(): Promise<GlimoHooks> {
  return (await import(pathToFileURL(join(hookDir(), 'hooks.mjs')).href)) as GlimoHooks;
}

/** Adds (or takes out) the hooks in Claude Code's personal settings. False if it could not. */
async function connectClaude(remove = false, { quiet = false } = {}): Promise<boolean> {
  const own = ownVitrina;
  if (!own) return false;
  const node = await findNode();
  const place: Place = {
    // Without Node.js the app runs the runner itself (see --glimo-hook below).
    launcher: node ? [node] : [process.execPath, '--glimo-hook'],
    glimoDir: glimoDir(),
    runnerSource: join(hookDir(), 'claude-hook.mjs'),
    settingsFile: claudeSettings(),
    vitrina: { url: `http://127.0.0.1:${own.port}`, id: own.id, key: own.key },
    locale: app.getLocale().toLowerCase().startsWith('es') ? 'es' : 'en',
  };
  try {
    if (setConnected(place, await cliHooks(), remove)) return true;
  } catch {
    // The file could not be written (or the CLI not loaded): the caller says it failed.
    return false;
  }
  // The settings file is there but is not JSON: it was left untouched, so say why.
  if (quiet) return false;
  const text = copy();
  await dialog.showMessageBox({
    type: 'warning',
    message: text.brokenSettings,
    detail: `${text.brokenSettingsDetail}\n${claudeSettings()}`,
  });
  return false;
}

/**
 * The first time: what Glimo is, that it is a beta for Claude Code, and one button to
 * connect it. Nothing is changed until the person clicks.
 */
function welcome(settings: Settings, onChange: () => void): void {
  const win = new BrowserWindow({
    width: 480,
    height: 520,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    title: copy().welcome,
    icon: asset('icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      preload: join(import.meta.dirname, 'setup.cjs'),
      devTools: !app.isPackaged,
    },
  });
  win.setMenu(null);
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  ipcMain.handle('glimo:connect', async (event) => {
    if (event.sender !== win.webContents) return false;
    const ok = await connectClaude();
    onChange();
    return ok;
  });
  ipcMain.on('glimo:close', (event) => {
    if (event.sender === win.webContents) win.close();
  });
  win.on('closed', () => {
    ipcMain.removeHandler('glimo:connect');
    ipcMain.removeAllListeners('glimo:close');
    settings.welcomed = true;
    saveSettings(settings);
  });
  void win.loadFile(asset('setup.html'));
}

// ---------- the Glimo window: the character, the connected AIs and the room ----------

/** Another character on the screen. */
function pickAvatar(
  win: BrowserWindow,
  vitrina: Vitrina,
  settings: Settings,
  avatar: Avatar,
): void {
  settings.avatar = avatar;
  saveSettings(settings);
  // A page that is up swaps the character in place; reloading would flash a white page.
  if (win.webContents.isLoading() || win.webContents.getURL() === '') {
    void win.loadURL(floatUrl(vitrina, avatar)).catch(() => {});
  } else {
    win.webContents.send('glimo:avatar', avatar);
  }
}

/** Held while open, so a second "open" brings it to the front instead of a second window. */
let desk: BrowserWindow | null = null;

/**
 * The window of the app itself: pick the character and its size, see every connected AI and
 * the room where they are together. It is the vitrina's ?app page; what it picks comes
 * back through app.cts, and only the values on offer are taken.
 */
function openDesk(
  float: BrowserWindow,
  vitrina: Vitrina,
  settings: Settings,
  onChange: () => void,
): void {
  if (desk && !desk.isDestroyed()) {
    if (desk.isMinimized()) desk.restore();
    desk.show();
    desk.focus();
    return;
  }
  const win = new BrowserWindow({
    width: 460,
    height: 760,
    minWidth: 360,
    minHeight: 480,
    title: copy().welcome,
    icon: asset('icon.png'),
    autoHideMenuBar: true,
    backgroundColor: '#f3f4fb',
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      preload: join(import.meta.dirname, 'app.cjs'),
      devTools: !app.isPackaged,
    },
  });
  desk = win;
  win.setMenu(null);
  const origin = new URL(vitrina.url).origin;
  win.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, done) =>
    done(false),
  );

  const mine = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) =>
    event.sender === win.webContents;
  ipcMain.handle('glimo:app-get', (event) =>
    mine(event) ? { avatar: settings.avatar, scale: settings.scale } : null,
  );
  const onSet = (event: Electron.IpcMainEvent, choice: unknown) => {
    if (!mine(event) || !choice || typeof choice !== 'object') return;
    const { avatar, scale } = choice as { avatar?: unknown; scale?: unknown };
    const pickedAvatar = AVATARS.find((one) => one === avatar);
    if (pickedAvatar && pickedAvatar !== settings.avatar) {
      pickAvatar(float, vitrina, settings, pickedAvatar);
    }
    const pickedScale = SCALES.find((one) => one === scale);
    if (pickedScale && pickedScale !== settings.scale) resize(float, settings, pickedScale);
    onChange();
  };
  ipcMain.on('glimo:app-set', onSet);
  win.on('closed', () => {
    ipcMain.removeHandler('glimo:app-get');
    ipcMain.off('glimo:app-set', onSet);
    desk = null;
  });
  win.once('ready-to-show', () => win.show());
  const page = new URL(`/v/${vitrina.id}`, vitrina.url);
  page.searchParams.set('app', '');
  void win.loadURL(page.toString()).catch(() => {});
}

// ---------- the tray: everything that is not the character ----------

function trayMenu(
  win: BrowserWindow,
  vitrina: Vitrina,
  settings: Settings,
  tray: Tray,
  own: boolean,
): Menu {
  const text = copy();
  const refresh = () => tray.setContextMenu(trayMenu(win, vitrina, settings, tray, own));

  const items: MenuItemConstructorOptions[] = [
    {
      label: text.character,
      submenu: AVATARS.map((avatar) => ({
        label: text.avatars[avatar],
        type: 'radio',
        checked: settings.avatar === avatar,
        click: () => pickAvatar(win, vitrina, settings, avatar),
      })),
    },
    {
      label: text.size,
      submenu: SCALES.map((scale, index) => ({
        label: text.sizes[index],
        type: 'radio' as const,
        checked: settings.scale === scale,
        click: () => resize(win, settings, scale),
      })),
    },
    {
      label: text.onTop,
      type: 'checkbox',
      checked: settings.onTop,
      click: (item) => {
        settings.onTop = item.checked;
        win.setAlwaysOnTop(item.checked, 'floating');
        saveSettings(settings);
        refresh();
      },
    },
    {
      label: text.reset,
      click: () => {
        settings.position = null;
        putBox(win, settings, placeFor(settings));
        saveSettings(settings);
      },
    },
    { type: 'separator' },
    { label: text.glimo, click: () => openDesk(win, vitrina, settings, refresh) },
    { label: text.open, click: () => void shell.openExternal(`${vitrina.url}/v/${vitrina.id}`) },
    // Only for the vitrina inside the app: a project's vitrina is connected by its CLI.
    ...(own
      ? [
          {
            label: text.connected,
            type: 'checkbox' as const,
            checked: claudeConnected(),
            click: async (item: Electron.MenuItem) => {
              await connectClaude(!item.checked);
              refresh();
            },
          },
        ]
      : []),
    { type: 'separator' },
    { label: text.quit, role: 'quit' },
  ];
  return Menu.buildFromTemplate(items);
}

// ---------- start ----------

// Held here so the tray icon is never garbage collected while the app runs.
let tray: Tray | null = null;

const hookAt = process.argv.indexOf('--glimo-hook');
if (hookAt !== -1) {
  // Claude Code runs the app this way when the computer has no Node.js: one hook event
  // (on stdin), handed to the glimo runner, and out. No window, no tray.
  // A windowed app cannot read stdin itself, so it starts itself again as plain Node.js
  // (ELECTRON_RUN_AS_NODE) with the same stdin, and that runs the runner.
  // No screen work here: no graphics card, and its own scratch folder so it never touches
  // the files of the Glimo that is already on the screen.
  app.disableHardwareAcceleration();
  app.setPath('userData', join(tmpdir(), 'glimo-hook'));
  const [file = '', ...args] = process.argv.slice(hookAt + 1);
  const child = spawn(process.execPath, [file, ...args], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: 'inherit',
    windowsHide: true,
  });
  child.on('exit', () => app.exit(0));
  child.on('error', () => app.exit(0));
} else if (!app.requestSingleInstanceLock()) {
  // Glimo is already on the screen: one character is enough.
  app.quit();
} else {
  void app.whenReady().then(async () => {
    const settings = loadSettings();
    // While developing, a project's vitrina (.glimo/config.json or GLIMO_VITRINA) when
    // started from one; installed, always the vitrina inside the app.
    const project = projectVitrina(app.isPackaged, process.env, process.cwd());
    const own = project === null;
    const vitrina = project ?? (await startOwnVitrina());

    // Said once per outage, and again if you open Glimo while it is still out.
    let offline = false;
    const warn = () => {
      const text = copy();
      tray?.displayBalloon({ iconType: 'info', title: text.offline, content: text.offlineDetail });
    };
    const win = createWindow(vitrina, settings, (reached) => {
      if (reached === !offline) return;
      offline = !reached;
      tray?.setToolTip(offline ? copy().offline : copy().tooltip);
      if (offline) warn();
    });
    const icon = nativeImage.createFromPath(asset('icon.png')).resize({ width: 16, height: 16 });
    tray = new Tray(icon);
    tray.setToolTip(copy().tooltip);
    const refreshTray = () =>
      tray?.setContextMenu(trayMenu(win, vitrina, settings, tray as Tray, own));
    refreshTray();
    if (own && !settings.welcomed && !claudeConnected()) welcome(settings, refreshTray);
    else {
      // Already connected, or still on the hook of the first betas: bring everything up to
      // date (the runner, its moments, the vitrina's port). It writes only what changed,
      // and never a file it cannot read.
      // Also when the runner reports to another identity of the app's own vitrina: without
      // this, Claude Code would talk to an address nobody answers.
      if (own && (claudeConnected() || claudeElsewhere() || (await legacyConnected()))) {
        void connectClaude(false, { quiet: true });
      }
      // Opening Glimo opens its window: the character, who is connected, the room.
      openDesk(win, vitrina, settings, refreshTray);
    }
    // The tray always brings the character back to the front, and opens the Glimo window.
    tray.on('click', () => {
      win.showInactive();
      win.moveTop();
      openDesk(win, vitrina, settings, refreshTray);
    });
    // The first load may have failed before the tray existed.
    if (offline) {
      tray.setToolTip(copy().offline);
      warn();
    }

    app.on('second-instance', () => {
      win.showInactive();
      openDesk(win, vitrina, settings, refreshTray);
      if (offline) warn();
    });
  });

  // The tray keeps the app alive; closing the character's window from outside ends it.
  app.on('window-all-closed', () => app.quit());
}

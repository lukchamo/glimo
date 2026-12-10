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
import { dirname, join } from 'node:path';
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
import { findNode, hookCommand, isConnected, setConnected, type WithHooks } from './claude.js';
import {
  AVATARS,
  type Avatar,
  floatUrl,
  parseSettings,
  projectVitrina,
  type Settings,
  type Vitrina,
} from './config.js';
import { type Local, newLocal, parseLocal, startLocal } from './local.js';
import { frontApp, isAway, watchFront } from './presence.js';
import { planStroll, STEP_MIN, STROLL_MS, strollAt } from './stroll.js';

// Room for the character and, above it, the bubble with its news.
const SIZE = { width: 220, height: 280 };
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
    avatars: { person: 'Person', glim: 'Glim', star: 'Star', lighthouse: 'Lighthouse' },
    onTop: 'Always on top',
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
    avatars: { person: 'Persona', glim: 'Glim', star: 'Estrella', lighthouse: 'Faro' },
    onTop: 'Siempre encima',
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

/** The saved spot if it is still on a screen; otherwise the bottom right corner. */
function placeFor(settings: Settings): { x: number; y: number } {
  const saved = settings.position;
  if (saved) {
    const area = screen.getDisplayMatching({ ...saved, ...SIZE }).workArea;
    const inside =
      saved.x >= area.x &&
      saved.y >= area.y &&
      saved.x + SIZE.width <= area.x + area.width &&
      saved.y + SIZE.height <= area.y + area.height;
    if (inside) return saved;
  }
  const area = screen.getPrimaryDisplay().workArea;
  return {
    x: area.x + area.width - SIZE.width - MARGIN,
    y: area.y + area.height - SIZE.height - MARGIN,
  };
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
    ...SIZE,
    ...placeFor(settings),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: settings.onTop,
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
  win.setAlwaysOnTop(settings.onTop, 'floating');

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
  win.webContents.on('did-finish-load', () => onReach(true));
  win.webContents.on('render-process-gone', () => load());
  win.once('ready-to-show', () => win.showInactive());
  win.on('closed', () => {
    clearTimeout(retry);
    ipcMain.off('glimo:drag', onDrag);
    ipcMain.removeHandler('glimo:announce');
    stopWatching();
    ipcMain.removeHandler('glimo:stroll');
    stopStroll();
  });

  // Dragging the character moves the window. The page only says start, move or end; where
  // the window goes comes from the real cursor, so the page cannot send it anywhere else.
  let grab: { cursor: Electron.Point; window: number[] } | null = null;
  const onDrag = (event: Electron.IpcMainEvent, step: unknown) => {
    if (event.sender !== win.webContents) return;
    if (step === 'start') {
      stopStroll();
      grab = { cursor: screen.getCursorScreenPoint(), window: win.getPosition() };
    } else if (step === 'move' && grab) {
      const now = screen.getCursorScreenPoint();
      const [x = 0, y = 0] = grab.window;
      win.setPosition(x + now.x - grab.cursor.x, y + now.y - grab.cursor.y);
    } else if (step === 'end' && grab) {
      grab = null;
      const [x = 0, y = 0] = win.getPosition();
      settings.position = { x, y };
      saveSettings(settings);
    }
  };
  ipcMain.on('glimo:drag', onDrag);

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
    const [x = 0, y = 0] = win.getPosition();
    const area = screen.getDisplayMatching(win.getBounds()).workArea;
    const dx = planStroll({
      x,
      home: placeFor(settings).x,
      left: area.x,
      right: area.x + area.width,
      width: SIZE.width,
    });
    if (Math.abs(dx) < STEP_MIN / 2) return 0;
    const start = Date.now();
    // A short, bounded animation (STROLL_MS), not a loop: it stops itself.
    walking = setInterval(() => {
      const elapsed = Date.now() - start;
      win.setPosition(strollAt(x, dx, elapsed), y);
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
const hookFile = () => shipped('hook', 'hook.mjs');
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

/** Starts the vitrina inside the app, with the same id and key as last time. */
async function startOwnVitrina(): Promise<Vitrina> {
  const local: Local = parseLocal(readText(localFile())) ?? newLocal(LOCAL_PORT);
  const { port } = await startLocal(local, webRoot());
  local.port = port;
  // The hooks read this file each time, so they always find the app's current port.
  writeFileSync(localFile(), JSON.stringify(local));
  return { url: `http://127.0.0.1:${port}`, id: local.id };
}

const claudeConnected = () => isConnected(readText(claudeSettings()), hookFile());

/**
 * The CLI's own way of adding and removing its hooks, so the app does exactly what
 * "glimo connect claude" does. The CLI checks argv[1] when it loads to know whether it was
 * started directly; the app's own arguments must not confuse it.
 */
async function cliHooks(): Promise<WithHooks> {
  const argv = process.argv;
  process.argv = [argv[0] ?? process.execPath];
  try {
    const cli = pathToFileURL(join(dirname(hookFile()), 'glimo.mjs')).href;
    return ((await import(cli)) as { withClaudeHooks: WithHooks }).withClaudeHooks;
  } finally {
    process.argv = argv;
  }
}

/** Adds (or takes out) the hooks in Claude Code's personal settings. False if it could not. */
async function connectClaude(remove = false, { quiet = false } = {}): Promise<boolean> {
  const command = hookCommand({
    node: await findNode(),
    exe: process.execPath,
    hookFile: hookFile(),
    localFile: localFile(),
    locale: app.getLocale().toLowerCase().startsWith('es') ? 'es' : 'en',
  });
  try {
    if (setConnected(claudeSettings(), command, await cliHooks(), remove)) return true;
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

  const pick = (avatar: Avatar) => {
    settings.avatar = avatar;
    saveSettings(settings);
    void win.loadURL(floatUrl(vitrina, avatar)).catch(() => {});
  };

  const items: MenuItemConstructorOptions[] = [
    {
      label: text.character,
      submenu: AVATARS.map((avatar) => ({
        label: text.avatars[avatar],
        type: 'radio',
        checked: settings.avatar === avatar,
        click: () => pick(avatar),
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
        const { x, y } = placeFor(settings);
        win.setPosition(x, y);
        saveSettings(settings);
      },
    },
    { type: 'separator' },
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
  // (on stdin), handed to the same hook script, and out. No window, no tray.
  // A windowed app cannot read stdin itself, so it starts itself again as plain Node.js
  // (ELECTRON_RUN_AS_NODE) with the same stdin, and that runs the hook script.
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
    // Already connected: bring the hooks up to date, in case this version listens to more
    // moments (it writes only when something changed, and never a file it cannot read).
    else if (own && claudeConnected()) void connectClaude(false, { quiet: true });
    tray.on('click', () => win.showInactive());
    // The first load may have failed before the tray existed.
    if (offline) {
      tray.setToolTip(copy().offline);
      warn();
    }

    app.on('second-instance', () => {
      win.showInactive();
      if (offline) warn();
    });
  });

  // The tray keeps the app alive; closing the character's window from outside ends it.
  app.on('window-all-closed', () => app.quit());
}

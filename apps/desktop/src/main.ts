// Glimo on the desktop: one small window with no frame and no background, always on top,
// that shows your agent's glim and nothing else. It opens the vitrina's float view
// (/v/:id?float), so it follows the same live data and costs no tokens. Drag the character
// to move it; the tray icon has the rest.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  app,
  BrowserWindow,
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
  AVATARS,
  type Avatar,
  floatUrl,
  parseSettings,
  parseVitrinaLink,
  readVitrina,
  type Settings,
  type Vitrina,
} from './config.js';
import { frontApp, isAway } from './presence.js';
import { planStroll, STEP_MIN, STROLL_MS, strollAt } from './stroll.js';

// Room for the character and, above it, the bubble with its news.
const SIZE = { width: 220, height: 280 };
const MARGIN = 24;
const RETRY_MS = 5000;

const COPY = {
  en: {
    tooltip: 'Glimo (beta)',
    setup: 'Glimo: connect your vitrina',
    change: 'Change the vitrina',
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
    setup: 'Glimo: conecta tu vitrina',
    change: 'Cambiar de vitrina',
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
  ipcMain.handle('glimo:announce', async (event) => {
    if (event.sender !== win.webContents) return false;
    if (!isAway(await frontApp(), powerMonitor.getSystemIdleTime(), settings.watch)) return false;
    win.showInactive();
    win.moveTop();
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

// ---------- first run: ask for the vitrina ----------

/**
 * A small window where the person pastes their vitrina link. Resolves with the vitrina, or
 * null if they close it. Only the address is kept, never the key after the #.
 */
// While the first-run window closes, the character's window does not exist yet: that is
// not "every window closed", so the app must not quit then.
let asking = false;

function askVitrina(settings: Settings): Promise<Vitrina | null> {
  asking = true;
  return new Promise((resolve) => {
    const setup = new BrowserWindow({
      width: 480,
      height: 560,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      title: copy().setup,
      icon: join(import.meta.dirname, '..', 'assets', 'icon.png'),
      autoHideMenuBar: true,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        preload: join(import.meta.dirname, 'setup.cjs'),
        devTools: !app.isPackaged,
      },
    });
    setup.setMenu(null);
    setup.webContents.on('will-navigate', (event) => event.preventDefault());
    setup.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

    let chosen: Vitrina | null = null;
    ipcMain.handle('glimo:setup', (event, link: unknown) => {
      if (event.sender !== setup.webContents || typeof link !== 'string') return false;
      chosen = parseVitrinaLink(link);
      if (!chosen) return false;
      settings.vitrina = chosen;
      saveSettings(settings);
      setup.close();
      return true;
    });
    setup.on('closed', () => {
      ipcMain.removeHandler('glimo:setup');
      setImmediate(() => {
        asking = false;
      });
      resolve(chosen);
    });
    void setup.loadFile(join(import.meta.dirname, '..', 'assets', 'setup.html'));
  });
}

// ---------- the tray: everything that is not the character ----------

function trayMenu(win: BrowserWindow, vitrina: Vitrina, settings: Settings, tray: Tray): Menu {
  const text = copy();
  const refresh = () => tray.setContextMenu(trayMenu(win, vitrina, settings, tray));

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
    {
      label: text.change,
      click: async () => {
        if (!(await askVitrina(settings))) return;
        // Start again with the new vitrina: simpler and surer than rewiring everything.
        app.relaunch();
        app.exit(0);
      },
    },
    { type: 'separator' },
    { label: text.quit, role: 'quit' },
  ];
  return Menu.buildFromTemplate(items);
}

// ---------- start ----------

// Held here so the tray icon is never garbage collected while the app runs.
let tray: Tray | null = null;

if (!app.requestSingleInstanceLock()) {
  // Glimo is already on the screen: one character is enough.
  app.quit();
} else {
  void app.whenReady().then(async () => {
    const settings = loadSettings();
    // A project's .glimo/config.json (or GLIMO_VITRINA) first; then the one pasted before;
    // and the first time, ask for it.
    const vitrina =
      readVitrina(process.env, process.cwd()) ?? settings.vitrina ?? (await askVitrina(settings));
    if (!vitrina) {
      app.quit();
      return;
    }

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
    const icon = nativeImage
      .createFromPath(join(import.meta.dirname, '..', 'assets', 'icon.png'))
      .resize({ width: 16, height: 16 });
    tray = new Tray(icon);
    tray.setToolTip(copy().tooltip);
    tray.setContextMenu(trayMenu(win, vitrina, settings, tray));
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

  // The tray keeps the app alive; closing the window from outside ends it.
  app.on('window-all-closed', () => {
    if (!asking) app.quit();
  });
}

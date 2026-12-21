// Glimo on the desktop: a small window with no frame and no background, always on top, for
// each connected AI (Claude Code, Codex), that shows its character and nothing else. It opens
// a vitrina's float view (/v/:id?float), so it follows the same live data and costs no
// tokens. Drag a character to move it, right-click it to take it off the screen; the tray
// icon has the rest.
//
// Where the data comes from: a project's vitrina when the app is started from one (its
// .glimo/config.json, or GLIMO_VITRINA); otherwise a vitrina inside the app (local.ts), fed
// by Claude Code's hooks on this computer. Installed, it works right away: one click
// connects Claude Code, and nothing leaves this computer.

import { spawn } from 'node:child_process';
import {
  closeSync,
  fstatSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  watch,
  writeFileSync,
} from 'node:fs';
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
import { energySteps, outOfUsage } from './codex-energy.js';
import { CODEX_OPEN_ID, isCodexOpen, standIn } from './codex-open.js';
import {
  AIS,
  type Ai,
  AVATARS,
  type Avatar,
  beside,
  floatUrl,
  frameFor,
  keepInside,
  onScreen,
  parseSettings,
  pickCharacter,
  projectVitrina,
  roomOf,
  SCALES,
  type Scale,
  type Settings,
  slots,
  type Vitrina,
  windowSize,
} from './config.js';
import { type Local, type LocalStatus, newLocal, parseLocal, startLocal } from './local.js';
import { frontApp, fullscreenEnded, isAway, watchFront, watchFullscreen } from './presence.js';
import {
  type OpenSession,
  openSessions,
  pickPhrase,
  type Runner,
  seedStatuses,
  sessionAction,
} from './sessions.js';
import { planStroll, STEP_MIN, STROLL_MS, strollAt } from './stroll.js';
import { readUsage } from './usage.js';

// Room for the character and, above it, the bubble with its news.
/** The window around the character, at the size the person chose. */
const sizeOf = (settings: Settings) => windowSize(settings.scale);
/** How long Windows needs after showing a window before "always on top" holds. */
const ON_TOP_DELAY_MS = 250;
const MARGIN = 24;
const RETRY_MS = 5000;
/** Where the vitrina inside the app listens first (then the next nine ports). */
const LOCAL_PORT = 47821;

/** Product names: the same in every language. */
const AI_NAME: Record<Ai, string> = { claude: 'Claude Code', codex: 'Codex' };

const COPY = {
  en: {
    tooltip: 'Glimo (beta)',
    welcome: 'Glimo',
    connected: 'Connected to Claude Code',
    connectedCodex: 'Connected to Codex',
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
    shown: 'On the screen',
    hide: 'Take it off the screen',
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
    connectedCodex: 'Conectado a Codex',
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
    shown: 'En pantalla',
    hide: 'Quitar de la pantalla',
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

// ---------- the characters' windows ----------

/** What is on the screen and everything needed to change it. */
interface Stage {
  vitrina: Vitrina;
  settings: Settings;
  /** The vitrina inside the app: a character for each AI. Otherwise, one for the project. */
  own: boolean;
  floats: Map<Ai, BrowserWindow>;
  /** Whether the vitrina answered. */
  onReach(reached: boolean): void;
  /** Something was picked, here or in the tray: the windows, the tray and the page follow. */
  changed(): void;
}

/**
 * The saved spot, kept whole on the screen it is on (a screen may have changed, or the
 * character grown); with none saved, the bottom right corner, and Codex's next to Claude's.
 */
function placeFor(settings: Settings, who: Ai): { x: number; y: number } {
  const size = sizeOf(settings);
  const saved = settings.characters[who].position;
  if (saved) {
    const area = screen.getDisplayMatching({ ...saved, ...size }).workArea;
    return keepInside(saved, size, area);
  }
  if (who !== 'claude') {
    const first = placeFor(settings, 'claude');
    return beside(first, size, screen.getDisplayMatching({ ...first, ...size }).workArea);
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

/** The person picked another size: apply it to every character, and remember it. */
function resize({ settings, floats }: Stage, scale: Scale): void {
  const was = sizeOf(settings);
  const before = [...floats].map(([who, win]) => ({
    who,
    win,
    box: { ...boxAt(win, settings), ...was },
  }));
  settings.scale = scale;
  const size = sizeOf(settings);
  for (const { who, win, box } of before) {
    // Grow from the feet: the bottom right stays where it was, then all of it on the screen.
    const at = keepInside(
      { x: box.x + box.width - size.width, y: box.y + box.height - size.height },
      size,
      screen.getDisplayMatching(box).workArea,
    );
    win.setBounds(frameFor(scale, at));
    void zoomTo(win, scale).catch(() => {});
    if (settings.characters[who].position) settings.characters[who].position = at;
  }
  saveSettings(settings);
}

/**
 * The window with one AI's character. While the vitrina does not answer, the window is empty
 * and see-through, so the tray has to say why (`onReach`).
 */
function createWindow(stage: Stage, who: Ai): BrowserWindow {
  const { vitrina, settings, onReach } = stage;
  // Codex's first spot depends on where Claude's is: fixed here, so moving one of them later
  // does not move what the other one calls home.
  if (who !== 'claude') settings.characters[who].position ??= placeFor(settings, who);
  const win = new BrowserWindow({
    ...frameFor(settings.scale, placeFor(settings, who)),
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
  // Only this window's page talks here: each character has its own.
  const { ipc } = win.webContents;
  // On top of everything, set a moment after the window is up: on Windows, a window made
  // "always on top" before or right as showInactive() runs comes up as an ordinary one, and
  // the first click on another window hides the character behind it. Setting it again to
  // the same value does nothing, so it goes off and on.
  const keepOnTop = () => {
    if (win.isDestroyed()) return;
    reassertOnTop(win, settings);
  };
  win.on('show', () => setTimeout(keepOnTop, ON_TOP_DELAY_MS));

  const origin = new URL(vitrina.url).origin;
  const load = () => void win.loadURL(pageOf(stage, who)).catch(() => {});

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
    stopWatching();
    stopStroll();
    if (stage.floats.get(who) === win) stage.floats.delete(who);
    if (activeStage === stage) syncFullscreenWatch(stage);
  });

  // Right-click the character: whose it is, and a way to take it off the screen.
  win.webContents.on('context-menu', () => {
    const text = copy();
    Menu.buildFromTemplate([
      ...(stage.own ? [{ label: AI_NAME[who], enabled: false }] : []),
      { label: text.hide, click: () => show(stage, who, false) },
      { type: 'separator' },
      { label: text.glimo, click: () => openDesk(stage) },
    ]).popup({ window: win });
  });

  // Dragging the character moves the window. The page only says start, move or end; where
  // the window goes comes from the real cursor, so the page cannot send it anywhere else.
  let grab: { cursor: Electron.Point; box: { x: number; y: number } } | null = null;
  ipc.on('glimo:drag', (_event, step: unknown) => {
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
      settings.characters[who].position = boxAt(win, settings);
      saveSettings(settings);
    }
  });

  // The room around the character lets clicks through to whatever is behind it; the page
  // says when the mouse is over the character or its bubble, and only then takes them.
  win.setIgnoreMouseEvents(true, { forward: true });
  ipc.on('glimo:solid', (_event, solid: unknown) => {
    if (!win.isDestroyed()) win.setIgnoreMouseEvents(solid !== true, { forward: true });
  });

  // News from the page. If you are away from your AI, the character comes to the front
  // (without taking the keyboard from you) so it can call you; the page learns only yes or no.
  // While it calls you, the app watches for you to come back to your AI (and to the
  // keyboard); then it tells the page "back" and the character stops calling.
  let stopWatching = () => {};
  ipc.handle('glimo:announce', async () => {
    stopWatching();
    // Codex's character does not call you while you are in Codex (its app is ChatGPT's).
    const near = who === 'codex' ? [...settings.watch, 'codex', 'chatgpt'] : settings.watch;
    if (!isAway(await frontApp(), powerMonitor.getSystemIdleTime(), near)) return false;
    // Taken off the screen while it was asking.
    if (win.isDestroyed()) return false;
    win.showInactive();
    win.moveTop();
    stopWatching = watchFront((front) => {
      if (isAway(front, powerMonitor.getSystemIdleTime(), near)) return;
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
  ipc.handle('glimo:stroll', () => {
    if (grab || walking || !win.isVisible()) return 0;
    const { x, y } = boxAt(win, settings);
    const area = screen.getDisplayMatching({ x, y, ...sizeOf(settings) }).workArea;
    const dx = planStroll({
      x,
      home: placeFor(settings, who).x,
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

  // How much of its plan is used. Only Codex leaves that number on this computer, so only its
  // own character gets one. Two numbers come back, never anything a session said.
  ipc.handle('glimo:usage', () =>
    who === 'codex' && stage.own ? readUsage(join(codexDir(), 'sessions')).catch(() => null) : null,
  );

  load();
  return win;
}

/** The page of one AI's character; a project's vitrina has one for everybody. */
const pageOf = ({ vitrina, settings, own }: Stage, who: Ai) =>
  floatUrl(vitrina, settings.characters[who].avatar, own ? who : undefined);

/** Opens the characters that should be on the screen and closes the ones that should not. */
function arrange(stage: Stage): void {
  const wanted = onScreen(stage.settings.characters, aisState(), stage.settings.welcomed);
  for (const who of wanted) {
    if (!stage.floats.has(who)) stage.floats.set(who, createWindow(stage, who));
  }
  for (const [who, win] of [...stage.floats]) {
    if (!wanted.includes(who)) win.destroy();
  }
  syncFullscreenWatch(stage);
}

/** Puts an AI's character on the screen or takes it off. Its AI stays connected. */
function show(stage: Stage, who: Ai, shown: boolean): void {
  stage.settings.characters[who].shown = shown;
  saveSettings(stage.settings);
  stage.changed();
}

/** Brings every character back to the front, without taking the keyboard. */
function bringForward(stage: Stage): void {
  arrange(stage);
  for (const win of stage.floats.values()) {
    win.showInactive();
    win.moveTop();
  }
}

/** Re-applies Windows' topmost flag after a full-screen app has displaced it. */
function reassertOnTop(win: BrowserWindow, settings: Settings): void {
  if (win.isDestroyed()) return;
  win.setAlwaysOnTop(false);
  if (settings.onTop) win.setAlwaysOnTop(true, 'floating');
}

/** Restores the visible characters without activating any window or taking keyboard focus. */
function restoreCharacters(stage: Stage): void {
  for (const win of stage.floats.values()) {
    if (win.isDestroyed()) continue;
    reassertOnTop(win, stage.settings);
    win.showInactive();
    win.moveTop();
  }
}

/** The Windows full-screen watcher exists only while at least one character is open. */
let activeStage: Stage | null = null;
let stopWatchingFullscreen = () => {};
let fullscreenActive = false;
function syncFullscreenWatch(stage: Stage): void {
  if (process.platform !== 'win32') return;
  if (stage.floats.size === 0) {
    stopWatchingFullscreen();
    stopWatchingFullscreen = () => {};
    fullscreenActive = false;
    watchingFullscreen = false;
    return;
  }
  // The existing watcher remains alive across changes in the number of characters.
  if (watchingFullscreen) return;
  watchingFullscreen = true;
  stopWatchingFullscreen = watchFullscreen((fullscreen) => {
    const ended = fullscreenEnded(fullscreenActive, fullscreen);
    fullscreenActive = fullscreen;
    if (ended) restoreCharacters(stage);
  });
}
let watchingFullscreen = false;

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
const claudeDir = () => process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude');
const claudeSettings = () => join(claudeDir(), 'settings.json');
const codexDir = () => process.env.CODEX_HOME ?? join(homedir(), '.codex');
const codexHooks = () => join(codexDir(), 'hooks.json');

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
const codexConnected = () =>
  ownVitrina !== null && isConnected(readText(codexHooks()), glimoDir(), ownVitrina.id);
/** Which AIs Glimo listens to, for the window. Null for a project's vitrina (its CLI's job). */
const aisState = () => (ownVitrina ? { claude: claudeConnected(), codex: codexConnected() } : null);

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

/**
 * Shows the Claude Code sessions that were already open when Glimo started, so you do not
 * have to restart them or write to them first (sessions.ts). Silent if anything fails.
 */
async function showOpenSessions(): Promise<void> {
  const own = ownVitrina;
  if (!own) return;
  const base = `http://127.0.0.1:${own.port}/api/vitrinas/${own.id}`;
  try {
    const runner = (await import(pathToFileURL(join(hookDir(), 'claude-hook.mjs')).href)) as Runner;
    const snapshot = (await (await fetch(base)).json()) as { agents?: LocalStatus[] };
    const known = new Set((snapshot.agents ?? []).map((status) => status.agent.id));
    const sessionsDir = join(claudeDir(), 'sessions');
    const sessions = openSessions(sessionsDir);
    const seeds = seedStatuses(sessions, runner, glimoDir(), known);
    for (const status of seeds) {
      await fetch(`${base}/status`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${own.key}` },
        body: JSON.stringify(status),
      });
    }
    followClaudeSessions(
      sessionsDir,
      runner,
      sessions.filter((session) =>
        seeds.some(
          (s) =>
            s.agent &&
            (s.agent as { id?: string }).id ===
              runner.agentFor(
                { session_id: session.sessionId, cwd: session.cwd },
                runner.loadSettings(glimoDir(), {}),
                {},
              ).id,
        ),
      ),
    );
  } catch {
    // The sessions show up anyway at their next hook.
  }
}

const CLAUDE_SESSIONS_RECHECK_MS = 45_000;
const CLAUDE_SESSIONS_DEBOUNCE_MS = 1_500;
let stopFollowingClaude = () => {};

/** Read only the last 512 KiB of the session's transcript, then keep the runner's safe question. */
function closingSessionQuestion(sessionId: string, runner: Runner): string | null {
  let projects: string[];
  try {
    projects = readdirSync(join(claudeDir(), 'projects'));
  } catch {
    return null;
  }
  for (const project of projects) {
    let fd: number | undefined;
    try {
      fd = openSync(join(claudeDir(), 'projects', project, `${sessionId}.jsonl`), 'r');
      const size = fstatSync(fd).size;
      const length = Math.min(size, 512 * 1024);
      const buffer = Buffer.alloc(length);
      readSync(fd, buffer, 0, length, size - length);
      const lines = buffer.toString('utf8').split('\n');
      if (length < size) lines.shift();
      const question = runner.lastQuestion?.(lines.filter(Boolean)) ?? null;
      if (question) return question;
    } catch {
      /* Transcript path or tail is uncertain: use the done phrase. */
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }
  return null;
}

/** Follow only scalar state from Claude's per-process files while this app owns the hooks. */
function followClaudeSessions(dir: string, runner: Runner, seeded: OpenSession[]): void {
  stopFollowingClaude();
  stopFollowingClaude = () => {};
  const active = new Map<string, { session: OpenSession; agentId: string; postedAt: number }>();
  let pending: ReturnType<typeof setTimeout> | undefined;
  let safety: ReturnType<typeof setTimeout> | undefined;
  let busy = false;
  const own = ownVitrina;
  if (!own) return;
  const base = `http://127.0.0.1:${own.port}/api/vitrinas/${own.id}`;
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${own.key}` };
  const initialSettings = runner.loadSettings(glimoDir(), {});
  for (const session of seeded) {
    const agent = runner.agentFor(
      { session_id: session.sessionId, cwd: session.cwd },
      initialSettings,
      {},
    );
    active.set(String(session.pid), { session, agentId: agent.id, postedAt: Date.now() });
  }
  const stop = () => {
    clearTimeout(pending);
    clearTimeout(safety);
    watcher?.close();
    active.clear();
  };
  stopFollowingClaude = stop;
  const queue = () => {
    if (pending) return;
    pending = setTimeout(() => {
      pending = undefined;
      void scan();
    }, CLAUDE_SESSIONS_DEBOUNCE_MS);
  };
  const scan = async () => {
    if (busy || !claudeConnected()) {
      if (!claudeConnected()) stop();
      return;
    }
    busy = true;
    try {
      const current = new Map(openSessions(dir).map((s) => [String(s.pid), s]));
      const snapshot = (await (await fetch(base)).json()) as { agents?: LocalStatus[] };
      const byAgent = new Map((snapshot.agents ?? []).map((status) => [status.agent.id, status]));
      const settings = runner.loadSettings(glimoDir(), {});
      const variants = runner.phraseVariants(settings.locale) as Record<string, string[]>;
      for (const [pid, followed] of active) {
        const next = current.get(pid) ?? null;
        const question =
          followed.session.busy && next && !next.busy && settings.readQuestions === true
            ? closingSessionQuestion(next.sessionId, runner)
            : null;
        const action = sessionAction(followed.session.busy, next, question);
        if (!next) {
          await fetch(`${base}/agents/${encodeURIComponent(followed.agentId)}`, {
            method: 'DELETE',
            headers,
          });
          active.delete(pid);
          continue;
        }
        // Vitrina timestamps distinguish the hook's report from the app's own last post.
        const reported = byAgent.get(followed.agentId);
        if (reported && Date.parse(reported.updatedAt) > followed.postedAt) {
          active.delete(pid);
          continue;
        }
        if (action && action !== 'remove') {
          const state = action;
          const phrase =
            action === 'working'
              ? pickPhrase(variants.tool, followed.session.sessionId)
              : action === 'waiting'
                ? question
                : pickPhrase(variants.stop, followed.session.sessionId);
          await fetch(`${base}/status`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              agent: runner.agentFor({ session_id: next.sessionId, cwd: next.cwd }, settings, {}),
              state,
              reason:
                action === 'working'
                  ? 'working'
                  : action === 'waiting'
                    ? 'input-required'
                    : 'completed',
              say: phrase,
            }),
          });
          followed.postedAt = Date.now();
        }
        followed.session = next;
      }
      for (const [pid, session] of current) {
        if (active.has(pid)) continue;
        const agent = runner.agentFor(
          { session_id: session.sessionId, cwd: session.cwd },
          settings,
          {},
        );
        // Existing vitrina agents belong to hooks (or a prior app run), which take precedence.
        if (byAgent.has(agent.id)) continue;
        const status = {
          agent,
          state: session.busy ? 'working' : 'idle',
          reason: session.busy ? 'working' : 'idle',
          say: pickPhrase(session.busy ? variants.tool : variants.start, session.sessionId),
        };
        await fetch(`${base}/status`, { method: 'POST', headers, body: JSON.stringify(status) });
        active.set(pid, { session, agentId: agent.id, postedAt: Date.now() });
      }
    } catch {
      /* Hooks still report when their next event arrives. */
    } finally {
      busy = false;
      clearTimeout(safety);
      if (active.size && claudeConnected())
        safety = setTimeout(() => {
          safety = undefined;
          void scan();
        }, CLAUDE_SESSIONS_RECHECK_MS);
      else if (!claudeConnected()) stop();
    }
  };
  let watcher: ReturnType<typeof watch> | undefined;
  try {
    watcher = watch(dir, queue);
    watcher.on('error', () => {});
  } catch {}
  void scan();
}

/** At most one look at whether Codex is open in this long, however busy its folder is. */
const CODEX_LOOK_MS = 5000;
/** While Codex is open, how often to check that it still is: closing it may leave no trace. */
const CODEX_STILL_MS = 60_000;

/** Codex's glims the app tired because its usage ran out, with the time it resets. */
const spent = new Map<string, number>();

/**
 * Shows Codex as ready while it is open with no session yet, and takes it away after. Out of
 * usage, its glims get tired until there is some again. True while there is something to watch.
 */
async function lookAtCodex(): Promise<boolean> {
  const own = ownVitrina;
  if (!own) return false;
  const base = `http://127.0.0.1:${own.port}/api/vitrinas/${own.id}`;
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${own.key}` };
  try {
    const open = codexConnected() && (await isCodexOpen());
    const snapshot = (await (await fetch(base)).json()) as { agents?: LocalStatus[] };
    const glims = (snapshot.agents ?? []).filter(({ agent }) => agent.id.startsWith('cx-'));
    const step = standIn(
      open,
      glims.map((status) => status.agent.id),
    );
    const post = (status: Record<string, unknown>) =>
      fetch(`${base}/status`, { method: 'POST', headers, body: JSON.stringify(status) });
    const runner = async () => {
      const module = (await import(
        pathToFileURL(join(hookDir(), 'claude-hook.mjs')).href
      )) as Runner;
      const { locale } = module.loadSettings(glimoDir(), {});
      return { locale, ready: module.phraseVariants(locale).start };
    };
    if (step === 'hide') {
      await fetch(`${base}/agents/${CODEX_OPEN_ID}`, { method: 'DELETE', headers });
    } else if (step === 'show') {
      const { ready } = await runner();
      const agent = { id: CODEX_OPEN_ID, name: AI_NAME.codex };
      const say = pickPhrase(ready, CODEX_OPEN_ID);
      await post({ agent, state: 'idle', reason: 'idle', say });
      glims.push({ spec: 'glimo/0.1', agent, state: 'idle', updatedAt: new Date().toISOString() });
    }
    const here = glims.filter(({ agent }) => step !== 'hide' || agent.id !== CODEX_OPEN_ID);
    for (const id of spent.keys()) {
      if (!here.some(({ agent }) => agent.id === id)) spent.delete(id);
    }
    if (here.length === 0) return open;
    const usage = await readUsage(join(codexDir(), 'sessions')).catch(() => null);
    const { tire, wake } = energySteps(usage, here, spent);
    for (const { agent } of here) {
      if (usage && tire.includes(agent.id)) {
        const { locale } = await runner();
        const say = outOfUsage(usage.resetsAt, locale);
        await post({ agent, state: 'tired', reason: 'rate-limited', say });
        spent.set(agent.id, usage.resetsAt);
      } else if (wake.includes(agent.id)) {
        const { ready } = await runner();
        await post({ agent, state: 'idle', reason: 'idle', say: pickPhrase(ready, agent.id) });
        spent.delete(agent.id);
      }
    }
    // Also when it closed right as it ran out: its last glim may still look busy.
    return open || spent.size > 0 || (usage?.used ?? 0) >= 100;
  } catch {
    // Codex shows up anyway at its next hook.
    return false;
  }
}

/**
 * Looks now, and again when Codex touches its folder (it does as it opens). Only that
 * something changed is used, never what.
 */
function followCodex(): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let due = Number.POSITIVE_INFINITY;
  const lookIn = (ms: number) => {
    const at = Date.now() + ms;
    if (at >= due) return;
    due = at;
    clearTimeout(timer);
    timer = setTimeout(() => {
      due = Number.POSITIVE_INFINITY;
      void lookAtCodex().then((open) => open && lookIn(CODEX_STILL_MS));
    }, ms);
  };
  lookIn(0);
  try {
    watch(codexDir(), () => lookIn(CODEX_LOOK_MS)).on('error', () => {});
  } catch {
    // No Codex on this computer.
  }
}

/** Adds (or takes out) the hooks in Claude Code's personal settings. False if it could not. */
async function connectClaude(remove = false, { quiet = false } = {}): Promise<boolean> {
  const place = await hookPlace('claude');
  if (!place) return false;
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
 * Adds (or takes out) Glimo's hooks in Codex's hooks.json: the same runner as Claude Code's.
 * Codex asks the person to trust new hooks once, in its /hooks. False if it could not.
 */
async function connectCodex(remove = false): Promise<boolean> {
  const place = await hookPlace('codex');
  if (!place) return false;
  try {
    return setConnected(place, await cliHooks(), remove);
  } catch {
    return false;
  }
}

/** Where the runner goes and whose settings point at it. */
async function hookPlace(who: 'claude' | 'codex'): Promise<Place | null> {
  const own = ownVitrina;
  if (!own) return null;
  const node = await findNode();
  return {
    app: who,
    // Taking one AI out leaves the runner while the other still runs it.
    runnerShared: who === 'claude' ? codexConnected() : claudeConnected(),
    // Without Node.js the app runs the runner itself (see --glimo-hook below).
    launcher: node ? [node] : [process.execPath, '--glimo-hook'],
    glimoDir: glimoDir(),
    runnerSource: join(hookDir(), 'claude-hook.mjs'),
    settingsFile: who === 'claude' ? claudeSettings() : codexHooks(),
    vitrina: { url: `http://127.0.0.1:${own.port}`, id: own.id, key: own.key },
    locale: app.getLocale().toLowerCase().startsWith('es') ? 'es' : 'en',
  };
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

/** Another character for an AI. The other AI may get the old one: they are never the same. */
function pickAvatar(stage: Stage, who: Ai, avatar: Avatar): void {
  const { settings, floats } = stage;
  const before = settings.characters;
  settings.characters = pickCharacter(before, who, avatar);
  saveSettings(settings);
  for (const [one, win] of floats) {
    const now = settings.characters[one].avatar;
    if (now === before[one].avatar) continue;
    // A page that is up swaps the character in place; reloading would flash a white page.
    if (win.webContents.isLoading() || win.webContents.getURL() === '') {
      void win.loadURL(pageOf(stage, one)).catch(() => {});
    } else {
      win.webContents.send('glimo:avatar', now);
    }
  }
}

/** Held while open, so a second "open" brings it to the front instead of a second window. */
let desk: BrowserWindow | null = null;

/**
 * The window of the app itself: pick each AI's character and whether it is on the screen,
 * their size, and see every connected AI and the room where they are together. It is the
 * vitrina's ?app page; what it picks comes back through app.cts, and only the values on
 * offer are taken.
 */
function openDesk(stage: Stage): void {
  const { vitrina, settings } = stage;
  if (desk && !desk.isDestroyed()) {
    if (desk.isMinimized()) desk.restore();
    desk.show();
    desk.focus();
    return;
  }
  const workArea = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const width = Math.max(1, Math.min(1180, workArea.width - 48));
  const height = Math.max(1, Math.min(720, workArea.height - 48));
  const win = new BrowserWindow({
    x: workArea.x + Math.round((workArea.width - width) / 2),
    y: workArea.y + Math.round((workArea.height - height) / 2),
    width,
    height,
    minWidth: Math.min(360, width),
    minHeight: Math.min(480, height),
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
  ipcMain.handle('glimo:app-get', (event) => {
    if (!mine(event)) return null;
    const ais = aisState();
    const { claude, codex } = settings.characters;
    return {
      // Not where they are: the page has no use for it.
      characters: {
        claude: { avatar: claude.avatar, shown: claude.shown },
        codex: { avatar: codex.avatar, shown: codex.shown },
      },
      slots: slots(ais),
      scale: settings.scale,
      ais,
    };
  });
  // Turning an AI on or off from the window, as the tray does. Only these two values.
  ipcMain.handle('glimo:app-connect', async (event, asked: unknown) => {
    if (!mine(event) || !ownVitrina || !asked || typeof asked !== 'object') return aisState();
    const { who, on } = asked as { who?: unknown; on?: unknown };
    const ai = AIS.find((one) => one === who);
    if (ai && typeof on === 'boolean') await connect(stage, ai, on);
    return aisState();
  });
  const onSet = (event: Electron.IpcMainEvent, choice: unknown) => {
    if (!mine(event) || !choice || typeof choice !== 'object') return;
    const asked = choice as Partial<Record<'who' | 'avatar' | 'shown' | 'scale', unknown>>;
    const who = AIS.find((one) => one === asked.who);
    const avatar = AVATARS.find((one) => one === asked.avatar);
    if (who && avatar && avatar !== settings.characters[who].avatar) {
      pickAvatar(stage, who, avatar);
    }
    if (who && typeof asked.shown === 'boolean') {
      settings.characters[who].shown = asked.shown;
      saveSettings(settings);
    }
    const scale = SCALES.find((one) => one === asked.scale);
    if (scale && scale !== settings.scale) resize(stage, scale);
    stage.changed();
  };
  ipcMain.on('glimo:app-set', onSet);
  win.on('closed', () => {
    ipcMain.removeHandler('glimo:app-get');
    ipcMain.removeHandler('glimo:app-connect');
    ipcMain.off('glimo:app-set', onSet);
    desk = null;
  });
  win.once('ready-to-show', () => win.show());
  const page = new URL(`/v/${vitrina.id}`, vitrina.url);
  page.searchParams.set('app', '');
  void win.loadURL(page.toString()).catch(() => {});
}

// ---------- the tray: everything that is not the character ----------

/** Connects or disconnects an AI. Turned on, its character comes to the screen. */
async function connect(stage: Stage, who: Ai, on: boolean): Promise<void> {
  const ok = await (who === 'claude' ? connectClaude(!on) : connectCodex(!on));
  if (ok && who === 'claude' && !on) {
    stopFollowingClaude();
    stopFollowingClaude = () => {};
  }
  if (ok && on) {
    stage.settings.characters[who].shown = true;
    saveSettings(stage.settings);
    if (who === 'claude') void showOpenSessions();
  }
  stage.changed();
}

function trayMenu(stage: Stage): Menu {
  const text = copy();
  const { settings, vitrina, own, floats } = stage;
  const connected = aisState();

  const items: MenuItemConstructorOptions[] = [
    // Each AI's character: whether it is on the screen, and which one it is.
    ...slots(connected).map((who) => ({
      label: own ? `${text.character}: ${AI_NAME[who]}` : text.character,
      submenu: [
        {
          label: text.shown,
          type: 'checkbox' as const,
          checked: settings.characters[who].shown,
          click: () => show(stage, who, !settings.characters[who].shown),
        },
        { type: 'separator' as const },
        ...AVATARS.map((avatar) => ({
          label: text.avatars[avatar],
          type: 'radio' as const,
          checked: settings.characters[who].avatar === avatar,
          click: () => {
            pickAvatar(stage, who, avatar);
            stage.changed();
          },
        })),
      ],
    })),
    {
      label: text.size,
      submenu: SCALES.map((scale, index) => ({
        label: text.sizes[index],
        type: 'radio' as const,
        checked: settings.scale === scale,
        click: () => {
          resize(stage, scale);
          stage.changed();
        },
      })),
    },
    {
      label: text.onTop,
      type: 'checkbox',
      checked: settings.onTop,
      click: (item) => {
        settings.onTop = item.checked;
        for (const win of floats.values()) win.setAlwaysOnTop(item.checked, 'floating');
        saveSettings(settings);
      },
    },
    {
      label: text.reset,
      click: () => {
        for (const who of AIS) settings.characters[who].position = null;
        for (const [who, win] of floats) {
          const at = placeFor(settings, who);
          // Codex's spot is fixed again, as when its window opens (createWindow).
          if (who !== 'claude') settings.characters[who].position = at;
          putBox(win, settings, at);
        }
        saveSettings(settings);
      },
    },
    { type: 'separator' },
    { label: text.glimo, click: () => openDesk(stage) },
    { label: text.open, click: () => void shell.openExternal(`${vitrina.url}/v/${vitrina.id}`) },
    // Only for the vitrina inside the app: a project's vitrina is connected by its CLI.
    ...(own
      ? [
          {
            label: text.connected,
            type: 'checkbox' as const,
            checked: connected?.claude ?? false,
            click: () => void connect(stage, 'claude', !claudeConnected()),
          },
          {
            label: text.connectedCodex,
            type: 'checkbox' as const,
            checked: connected?.codex ?? false,
            click: () => void connect(stage, 'codex', !codexConnected()),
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
/** Set once the app is up. */
let stage: Stage | null = null;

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
  // Glimo is already running: that one answers (second-instance).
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
    const current: Stage = {
      vitrina,
      settings,
      own,
      floats: new Map(),
      onReach: (reached) => {
        if (reached === !offline) return;
        offline = !reached;
        tray?.setToolTip(offline ? copy().offline : copy().tooltip);
        if (offline) warn();
      },
      changed: () => {
        arrange(current);
        tray?.setContextMenu(trayMenu(current));
        if (desk && !desk.isDestroyed()) desk.webContents.send('glimo:app-changed');
      },
    };
    stage = current;
    activeStage = current;
    if (process.platform === 'win32') {
      const restore = () => {
        if (!fullscreenActive) restoreCharacters(current);
      };
      screen.on('display-metrics-changed', restore);
      screen.on('display-added', restore);
      screen.on('display-removed', restore);
      powerMonitor.on('resume', restore);
      powerMonitor.on('unlock-screen', restore);
    }
    const icon = nativeImage.createFromPath(asset('icon.png')).resize({ width: 16, height: 16 });
    tray = new Tray(icon);
    tray.setToolTip(copy().tooltip);
    current.changed();
    if (own && !settings.welcomed && !claudeConnected()) welcome(settings, current.changed);
    else {
      // Already connected, or still on the hook of the first betas: bring everything up to
      // date (the runner, its moments, the vitrina's port). It writes only what changed,
      // and never a file it cannot read.
      // Also when the runner reports to another identity of the app's own vitrina: without
      // this, Claude Code would talk to an address nobody answers.
      if (own && (claudeConnected() || claudeElsewhere() || (await legacyConnected()))) {
        void connectClaude(false, { quiet: true }).then((ok) => {
          if (ok) void showOpenSessions();
          current.changed();
        });
      }
      // Codex too, when it was connected: the runner or the vitrina's port may have changed.
      if (own && codexConnected()) void connectCodex();
      if (own) followCodex();
      // Opening Glimo opens its window: the character, who is connected, the room.
      openDesk(current);
    }
    // The tray always brings the characters back to the front, and opens the Glimo window.
    tray.on('click', () => {
      bringForward(current);
      openDesk(current);
    });
    // The first load may have failed before the tray existed.
    if (offline) {
      tray.setToolTip(copy().offline);
      warn();
    }

    app.on('second-instance', () => {
      bringForward(current);
      openDesk(current);
      if (offline) warn();
    });
  });

  // The tray keeps the app alive when you took every character off the screen; closing their
  // windows from outside ends it.
  app.on('window-all-closed', () => {
    if (
      stage &&
      onScreen(stage.settings.characters, aisState(), stage.settings.welcomed).length === 0
    ) {
      return;
    }
    app.quit();
  });
}

#!/usr/bin/env node
// Glimo hook runner: a Claude Code session shows up on your vitrina as a living glim,
// with no help from the model. Codex runs it too, with --codex: its hooks have the same
// names and almost the same fields.
//
// "glimo hooks install" copies this file to .glimo/hook.mjs and registers it in Claude
// Code's settings. Claude Code then runs `node .glimo/hook.mjs` on its hook events, with
// the event as JSON on stdin. Zero dependencies, Node 20+, nothing imported from the CLI:
// one run costs a Node start, not an npx start.
//
// What this file promises:
//   · it never blocks or breaks Claude Code: any error or timeout ends in exit code 0, in silence
//   · it prints nothing, unless the person answered a permission prompt from the vitrina
//   · it sends a generic phrase ("Editing files"), never the prompt, a command, a path or
//     a file's content. Only "glimo hooks install --detail" adds a short summary
//   · the key travels in the Authorization header, never in a URL or a log

import { randomBytes } from 'node:crypto';
import {
  closeSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_URL = 'https://glimo.dev';
const HERE = dirname(fileURLToPath(import.meta.url));

/** One status request may take this long. After that the hook gives up. */
const NETWORK_MS = 1500;
/** Tool hooks fire constantly: the same state and phrase are said once in this window. */
const THROTTLE_MS = 20_000;
/** Same state, new phrase ("Reading" then "Editing"): at most one update in this window. */
const SAME_STATE_MS = 2000;
/** After the server refuses a status (bad key, too many requests) nothing is sent for this long. */
const BACKOFF_MS = 10_000;
/** An event this far in the future can only come from a clock that jumped back. */
const CLOCK_JUMP = 30_000_000;
/** The longest the server keeps a request for decisions open, in seconds. */
const POLL_SECONDS = 20;
/** Session folders nobody touched for this long are swept away. */
const STALE_MS = 2 * 24 * 3_600_000;
/** Events are ordered by when their hook process started, in microseconds. */
const BORN = Math.round(performance.timeOrigin * 1000);
/**
 * A permission request starts right after the PreToolUse of the same call. It gets a
 * small head start so that call, or a sibling running in parallel, cannot overwrite
 * "waiting for you" with "working".
 */
const HEAD_START = 150_000;
/**
 * Codex runs SessionStart with the first prompt, not when the session opens, so both hooks
 * start at once and either may be born first. The start counts as two seconds older: the
 * prompt is always the later word.
 */
const CODEX_START_LAG = 2_000_000;
/** These tools need an answer that only the terminal can collect. */
const NEEDS_THE_TERMINAL = new Set(['AskUserQuestion', 'ExitPlanMode']);

// ---------- words ----------

/** One line, no control characters, at most `max` characters. */
export function clip(text, max) {
  const line = String(text ?? '')
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (line.length <= max) return line;
  let out = '';
  for (const char of line) {
    if (out.length + char.length > max - 1) break;
    out += char;
  }
  return `${out.trimEnd()}…`;
}

/** "My Project_2" → "my-project-2" */
export function slug(text) {
  return String(text ?? '')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Best effort: hides what looks like a credential. Not a guarantee. */
export function redact(text) {
  return String(text ?? '')
    .replace(/\/\/[^/\s:@]+:[^/\s@]+@/g, '//…@')
    .replace(/\b(bearer|basic)\s+[^\s"']+/gi, '$1 …')
    .replace(
      /\b([\w-]*(?:token|secret|password|passwd|api[-_]?key))\b(\s*[:=]\s*|\s+)["']?[^\s"']+/gi,
      '$1$2…',
    )
    .replace(/[A-Za-z0-9+/_-]{32,}/g, '…');
}

/**
 * What the glim says, in English or Spanish ("glimo hooks install --locale es"). Spanish
 * speaks as the AI itself, the way the desktop app has always spoken.
 */
const PHRASES = {
  en: {
    edit: ['Editing files', 'Changing files', 'Updating files'],
    run: ['Running a command', 'Running a task', 'Executing a command'],
    read: ['Reading the codebase', 'Looking through the code', 'Reviewing the codebase'],
    web: ['Searching the web', 'Looking something up online', 'Checking the web'],
    helper: ['Delegating to a subagent', 'Asking a subagent for help', 'Working with a subagent'],
    mcp: (server) => [
      `Using ${server} tools`,
      `Working with ${server}`,
      `Checking ${server} tools`,
    ],
    tool: ['Working on it', 'Taking care of it', 'Making progress'],
    start: ['Ready for a task', 'Ready when you are', 'Here and ready to help'],
    subagentStart: ['Starting', 'Getting started', 'Beginning work'],
    prompt: ['Got a new task', 'Starting on your request', 'Working on your request'],
    question: ['Has a question for you', 'Needs to ask you something', 'Has something to ask you'],
    plan: [
      'Has a plan ready for your review',
      'Is ready for you to review its plan',
      'Has a plan for you to review',
    ],
    permission: ['Needs your permission', 'Needs your approval', 'Is waiting for your permission'],
    input: ['Needs your input', 'Needs a detail from you', 'Is waiting for your input'],
    stop: ['Finished its turn', 'Finished this turn', 'Done with this turn'],
    background: [
      'Waiting for something running in the background',
      'Waiting for a background task to finish',
      'Waiting for background work to finish',
    ],
    stopped: ['Stopped before finishing', 'Paused before finishing', 'Stopped without finishing'],
    stoppedNo: ['Stopped after your no', 'Stopped when you said no', 'Paused after your no'],
    limit: [
      'Out of usage until the limit resets',
      'At the usage limit until it resets',
      'Waiting for the usage limit to reset',
    ],
    resume: [
      'The limit reset: back to work',
      'The limit reset, so work can resume',
      'Usage is back, continuing work',
    ],
    auth: [
      'Needs you to sign in again',
      'Needs you to sign in',
      'Is waiting for you to sign in again',
    ],
    failed: ['Stopped by an API error', 'An API error stopped it', 'Stopped after an API error'],
    terminal: [
      'Needs your permission in the terminal',
      'Is waiting for permission in the terminal',
      'Needs you to approve this in the terminal',
    ],
    denied: [
      'Got your no, looking for another way',
      'You said no, so it is trying another way',
      'Is looking for another way after your no',
    ],
    allow: 'Allow',
    deny: 'Deny',
  },
  es: {
    edit: ['Editando archivos', 'Modificando archivos', 'Actualizando archivos'],
    run: ['Ejecutando un comando', 'Corriendo una tarea', 'Poniendo en marcha un comando'],
    read: ['Leyendo el código', 'Revisando el código', 'Mirando el proyecto'],
    web: ['Buscando en internet', 'Consultando la web', 'Busco algo en internet'],
    helper: [
      'Le paso una parte a un ayudante',
      'Un ayudante se encarga de una parte',
      'Reparto el trabajo con un ayudante',
    ],
    mcp: (server) => [
      `Usando las herramientas de ${server}`,
      `Trabajando con ${server}`,
      `Consultando ${server}`,
    ],
    tool: ['Trabajando', 'Sigo con ello', 'Avanzando con la tarea'],
    start: ['Listo cuando quieras', 'Aquí estoy, dime qué hacemos', 'Preparado para empezar'],
    subagentStart: ['Empezando', 'Poniéndome en marcha', 'Manos a la obra'],
    prompt: ['Pensando en lo que me pediste', 'Empezando con tu pedido', 'Ya me ocupo de tu tarea'],
    question: [
      'Tengo una pregunta para ti',
      'Quiero preguntarte algo',
      'Necesito hacerte una pregunta',
    ],
    plan: [
      'Necesito tu visto bueno a un plan',
      'Tengo un plan para que revises',
      'Quiero que revises mi plan',
    ],
    permission: ['Necesito tu permiso', 'Necesito que me des permiso', 'Espero tu autorización'],
    input: ['Necesito un dato tuyo', 'Me falta un dato', 'Necesito que me cuentes algo'],
    stop: ['Terminé, te toca', 'Ya terminé, sigo cuando quieras', 'Acabé por ahora, te toca'],
    background: [
      'Espero a que termine algo en segundo plano',
      'Hay algo corriendo por detrás, lo espero',
      'Sigue algo en marcha, espero a que acabe',
    ],
    stopped: ['Me detuve antes de terminar', 'Paré antes de acabar', 'Quedó a medias, paré antes'],
    stoppedNo: [
      'Me detuve porque dijiste que no',
      'Paré cuando me dijiste que no',
      'Entendí que no y me detuve',
    ],
    limit: [
      'Me quedé sin uso por ahora. Vuelvo cuando se reinicie tu límite',
      'Llegué al límite de uso. Vuelvo cuando se reinicie',
      'Espero a que se reinicie tu límite para continuar',
    ],
    resume: [
      'Se reinició tu límite: sigo trabajando',
      'Ya se reinició tu límite y continúo',
      'Tengo uso de nuevo, sigo con la tarea',
    ],
    auth: [
      'Necesito que vuelvas a iniciar sesión',
      'Necesito que inicies sesión otra vez',
      'Vuelve a iniciar sesión para que pueda continuar',
    ],
    failed: [
      'Algo falló y tuve que parar',
      'Algo salió mal y me detuve',
      'Hubo un error y tuve que parar',
    ],
    terminal: [
      'Necesito tu permiso en la terminal',
      'Espero tu permiso en la terminal',
      'Necesito que lo apruebes en la terminal',
    ],
    denied: [
      'Entendí que no, busco otra forma',
      'Me dijiste que no, probaré otra opción',
      'Vale, lo intento por otro lado',
    ],
    allow: 'Permitir',
    deny: 'No permitir',
  },
};

const phraseTable = (locale) => PHRASES[locale] ?? PHRASES.en;
/** First variant by default, kept as plain strings for desktop callers. */
export const phrasesFor = (locale) =>
  Object.fromEntries(
    Object.entries(phraseTable(locale)).map(([key, value]) => [
      key,
      typeof value === 'function'
        ? (arg) => value(arg)[0]
        : Array.isArray(value)
          ? value[0]
          : value,
    ]),
  );
/** All literal variants for callers that want to choose a line. */
export const phraseVariants = phraseTable;

/**
 * Claude Code tool → [kind of work, the tool's kind for the vitrina]. The glim reads the
 * second one to pick a gesture (@glimo/glim tasks.ts): terminal and editing → laptop,
 * reading, searching and the web → magnifier, a new file → pencil, a helper → phone.
 */
const TOOL_KINDS = [
  [/^(Edit|MultiEdit|NotebookEdit|apply_patch)$/, 'edit', 'code-editor'],
  [/^Write$/, 'edit', 'file-writer'],
  [/^(Bash|PowerShell|Monitor|BashOutput|KillShell|exec_command|shell)$/, 'run', 'terminal'],
  [/^(Read|LS|NotebookRead)$/, 'read', 'file-reader'],
  [/^(Glob|Grep)$/, 'read', 'file-search'],
  [/^WebSearch$/, 'web', 'web-search'],
  [/^WebFetch$/, 'web', 'web-fetch'],
  [/^(Agent|Task|spawn_agent)$/, 'helper', 'subagent-call'],
];

const mcpServer = (name) => /^mcp__(.+?)__/.exec(name)?.[1];

/** A generic phrase for a tool. It says what kind of work, never what exactly. */
export function toolPhrase(tool, locale = 'en') {
  const name = String(tool ?? '');
  const say = phrasesFor(locale);
  const server = mcpServer(name);
  if (server) return say.mcp(clip(server.replace(/[^\w .-]+/g, ' '), 40));
  return say[TOOL_KINDS.find(([pattern]) => pattern.test(name))?.[1] ?? 'tool'];
}

/** The kind of tool, for the glim's gesture: a word such as "terminal", never what it did. */
export function toolKind(tool) {
  const name = String(tool ?? '');
  const server = mcpServer(name);
  if (server) return slug(server).slice(0, 64) || null;
  return TOOL_KINDS.find(([pattern]) => pattern.test(name))?.[2] ?? null;
}

function insideProject(file, root) {
  const path = String(file ?? '').replace(/\\/g, '/');
  const base = String(root ?? '')
    .replace(/\\/g, '/')
    .replace(/\/+$/, '');
  if (base && path.startsWith(`${base}/`)) return path.slice(base.length + 1);
  // Outside the project only the file name is said.
  return path.split('/').filter(Boolean).at(-1) ?? '';
}

function hostOf(url) {
  try {
    return new URL(String(url)).hostname;
  } catch {
    return '';
  }
}

/** Opt-in ("--detail"): the tool name and at most 80 characters about what it is doing. */
function detailFor(tool, toolInput, root) {
  const name = String(tool);
  const args = toolInput && typeof toolInput === 'object' ? toolInput : {};
  const mcp = /^mcp__.+?__(.+)$/.exec(name);
  if (mcp) return clip(mcp[1], 80);
  let about = '';
  if (/^(Bash|PowerShell|Monitor)$/.test(name)) about = args.command;
  else if (/^(Edit|Write|MultiEdit|Read)$/.test(name)) about = insideProject(args.file_path, root);
  else if (name === 'NotebookEdit') about = insideProject(args.notebook_path, root);
  else if (/^(Glob|Grep)$/.test(name)) about = args.pattern;
  else if (name === 'WebSearch') about = args.query;
  else if (name === 'WebFetch') about = hostOf(args.url);
  else if (/^(Agent|Task)$/.test(name)) about = args.description;
  const summary = clip(redact(about), 80);
  return summary ? `${clip(name, 30)}: ${summary}` : clip(name, 30);
}

// ---------- the closing question ----------
//
// When a turn ends with a question for you, the glim asks it instead of saying it is done.
// Two ways, both on this computer: the AI left it with "glimo ask" (ask.json), or, opt-in
// ("--read-questions"), it is read from the end of the conversation file. Only that one
// short line is sent, and never one that looks like code, a path, a link or a secret.

/** The spec's limit for `say`. */
const ASK_MAX = 120;
/** Events that close a turn or start a new one: a question left before them is stale. */
const ASK_ENDS = new Set(['Stop', 'Interrupt', 'UserPromptSubmit', 'SessionStart', 'SessionEnd']);
/** Only the end of the conversation file is read: the last turn is always there. */
const TAIL_BYTES = 512 * 1024;
/** Anything that looks like code, a path, an address or a secret never leaves this computer. */
const UNSAFE =
  /[`<>{}[\]|]|https?:\/\/|www\.|[a-z]:\\|\/[\w.-]+\/|\b(?:gk|sk|ghp|pk|rk)_|\b(?:token|password|contraseña|secret|api[\s_-]?key)\b|[\w-]{25,}/i;

/** The question as the glim may say it, or null when it is too long or looks sensitive. */
export function safeQuestion(text) {
  const line = String(text ?? '')
    .replace(/\*\*|__/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!line.endsWith('?') || line.length > ASK_MAX || UNSAFE.test(line)) return null;
  return line;
}

/** The question a text closes with, or null. */
function questionIn(text) {
  // Only when the very last sentence is a question: one quoted mid-sentence is not asked.
  const end = String(text)
    .replace(/[*_\s]+$/, '')
    .trim();
  if (!end.endsWith('?')) return null;
  const found = end.match(/[¿]?[^.!?¡¿\n]*\?$/);
  return found ? safeQuestion(found[0]) : null;
}

/**
 * The question the AI closed its last turn with, from the lines of a Claude Code transcript
 * (JSONL). Pure. Only the last turn counts: the entries after the person's last message.
 * A question asked through the app's own question box wins over one in the text.
 */
export function lastQuestion(lines) {
  let text = null;
  let boxed = null;
  for (let i = lines.length - 1; i >= 0; i--) {
    let entry;
    try {
      entry = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    if (entry?.isSidechain) continue;
    const content = entry?.message?.content;
    if (entry?.type === 'user') {
      const typed = typeof content === 'string' || content?.some?.((p) => p?.type === 'text');
      if (typed) break; // the person's message: everything before it is an older turn
      continue;
    }
    if (entry?.type !== 'assistant' || !Array.isArray(content)) continue;
    for (const part of [...content].reverse()) {
      if (!boxed && part?.type === 'tool_use' && typeof part.input?.ask === 'string') {
        boxed = safeQuestion(part.input.ask);
      }
      if (text === null && part?.type === 'text' && typeof part.text === 'string') {
        text = questionIn(part.text) ?? '';
      }
    }
  }
  return boxed || text || null;
}

/** Whether the current transcript tail already records a finished assistant response. */
function hasFinalAssistantText(lines) {
  for (let i = lines.length - 1; i >= 0; i--) {
    let entry;
    try {
      entry = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    if (entry?.isSidechain) continue;
    if (entry?.type !== 'assistant' || !Array.isArray(entry.message?.content)) return false;
    return (
      entry.message.content.some(
        (part) => part?.type === 'text' && typeof part.text === 'string',
      ) &&
      !entry.message.content.some((part) => part?.type === 'tool_use') &&
      entry.message.stop_reason !== 'tool_use'
    );
  }
  return false;
}

/** The last lines of the transcript, read from its end; null when it cannot be read. */
function transcriptTail(path) {
  if (typeof path !== 'string' || !path.endsWith('.jsonl')) return null;
  let fd;
  try {
    fd = openSync(path, 'r');
    const size = fstatSync(fd).size;
    const length = Math.min(size, TAIL_BYTES);
    const buffer = Buffer.alloc(length);
    readSync(fd, buffer, 0, length, size - length);
    const lines = buffer.toString('utf8').split('\n');
    if (length < size) lines.shift(); // the first line was cut in half
    return lines.filter(Boolean);
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Where "glimo ask" leaves a question: the project's .glimo folder, or the one beside this file. */
const askFiles = (root) => [
  ...(root ? [join(root, '.glimo', 'ask.json')] : []),
  join(HERE, 'ask.json'),
];

/**
 * The question this turn closes with, or null. Takes the question left with "glimo ask"
 * away once the turn is over, whatever the event.
 */
export function closingQuestion(input, { readQuestions = false, root = '' } = {}) {
  const event = input.hook_event_name;
  if (!ASK_ENDS.has(event)) return null;
  let asked = null;
  for (const file of askFiles(root)) {
    const left = event === 'Stop' && !asked ? readJson(file) : null;
    if (typeof left?.say === 'string') asked = clip(left.say, ASK_MAX);
    forget(file);
  }
  if (event !== 'Stop') return null;
  if (asked) return asked;
  if (!readQuestions) return null;
  // Codex writes its transcript another way, but hands over the last message itself.
  const said = input.last_assistant_message;
  return (
    lastQuestion(transcriptTail(input.transcript_path) ?? []) ??
    (typeof said === 'string' ? questionIn(said) : null)
  );
}

async function closingQuestionWithRetry(input, options = {}) {
  const immediate = closingQuestion(input, options);
  if (immediate) return immediate;
  const { readQuestions = false } = options;
  if (input.hook_event_name !== 'Stop' || !readQuestions) return null;
  const said = input.last_assistant_message;
  const transcript = input.transcript_path;
  let lines = transcriptTail(transcript) ?? [];
  let question = lastQuestion(lines);
  // Stop can arrive just before Claude Code appends the assistant turn and its tool result.
  // A completed assistant text is conclusive; otherwise allow the transcript a short
  // window to catch up. The retries are local and finish well before the network timeout.
  for (let retry = 0; !question && retry < 3 && !hasFinalAssistantText(lines); retry++) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    lines = transcriptTail(transcript) ?? [];
    question = lastQuestion(lines);
  }
  return question ?? (typeof said === 'string' ? questionIn(said) : null);
}

/** Pick the closing status without consuming a question while background work can resume. */
export async function statusAtEnd(input, settings, options = {}) {
  const question =
    input.hook_event_name === 'Stop' && awaitsBackground(input)
      ? null
      : await closingQuestionWithRetry(input, {
          readQuestions: settings.readQuestions,
          root: options.root,
        });
  return question
    ? { state: 'waiting', reason: 'input-required', say: question }
    : statusFor(input, options);
}

// ---------- event → status ----------

/** Commands that stay up until someone stops them: nobody waits for a server to finish. */
const STAYS_UP =
  /(?:^|[\s:]|--)(?:dev|serve|server|start|watch|preview)(?![\w/-])|\btail\s+(?:-f|--follow)\b|\bhttp\.server\b|\bcreateServer\(/i;

/**
 * Whether Claude Code closes the turn with work still running that will wake it up. The
 * commands are only looked at here, on this computer: they are never sent.
 */
export function awaitsBackground(input) {
  const tasks = Array.isArray(input.background_tasks) ? input.background_tasks : [];
  return tasks.some(
    (task) =>
      task?.status === 'running' &&
      !(task.type === 'shell' && STAYS_UP.test(String(task.command ?? ''))),
  );
}

/**
 * Maps one Claude Code hook event to what the vitrina should show.
 * Returns a status ({ state, reason, say }), { remove: true } when the session ended,
 * or null when the event changes nothing.
 */
export function statusFor(input, { detail = false, root = '', locale = 'en' } = {}) {
  const tool = input.tool_name;
  const say = phrasesFor(locale);
  const variants = phraseVariants(locale);
  const phrase = (key) => ({ say: say[key], _phraseKey: key, _phraseVariants: variants[key] });
  const withDetail = (phrase) =>
    detail && tool ? clip(`${phrase} · ${detailFor(tool, input.tool_input, root)}`, 120) : phrase;

  switch (input.hook_event_name) {
    case 'SessionStart':
      // After a compaction the session is in the middle of its work, not idle.
      if (input.source === 'compact') return null;
      return { state: 'idle', reason: 'idle', ...phrase('start') };
    case 'UserPromptSubmit':
      return { state: 'thinking', reason: 'queued', ...phrase('prompt') };
    case 'PreToolUse':
    case 'PermissionRequest': {
      if (tool === 'AskUserQuestion') {
        return { state: 'waiting', reason: 'input-required', ...phrase('question') };
      }
      if (tool === 'ExitPlanMode') {
        return { state: 'waiting', reason: 'awaiting-approval', ...phrase('plan') };
      }
      if (input.hook_event_name === 'PermissionRequest') {
        return {
          state: 'waiting',
          reason: 'awaiting-approval',
          ...phrase('permission'),
          say: withDetail(say.permission),
        };
      }
      const kind = toolKind(tool);
      const server = mcpServer(tool);
      const phraseKey = server
        ? `mcp:${server}`
        : (TOOL_KINDS.find(([pattern]) => pattern.test(String(tool ?? '')))?.[1] ?? 'tool');
      return {
        state: 'working',
        reason: 'working',
        ...phrase(phraseKey),
        say: withDetail(toolPhrase(tool, locale)),
        _phraseVariants: server
          ? variants.mcp(clip(server.replace(/[^\w .-]+/g, ' '), 40))
          : variants[phraseKey],
        ...(kind ? { tools: [kind] } : {}),
      };
    }
    case 'Notification': {
      // Older Claude Code versions send no type, only the text.
      const type =
        input.notification_type ??
        (/permission/i.test(String(input.message ?? '')) ? 'permission_prompt' : '');
      if (type === 'permission_prompt') {
        return { state: 'waiting', reason: 'awaiting-approval', ...phrase('permission') };
      }
      if (type === 'elicitation_dialog' || type === 'elicitation_url_dialog') {
        return { state: 'waiting', reason: 'input-required', ...phrase('input') };
      }
      // Out of usage: the task picks up again on its own when the limit resets, or it stays
      // tired (an empty battery) until then.
      if (type === 'quota_auto_resume_fired') {
        return { state: 'working', reason: 'working', ...phrase('resume') };
      }
      if (type === 'quota_auto_resume_disabled') {
        return { state: 'tired', reason: 'rate-limited', ...phrase('limit') };
      }
      return null;
    }
    case 'Stop':
      // The turn is over but the job is not: something it left running will wake it up.
      if (awaitsBackground(input)) {
        return { state: 'working', reason: 'background', ...phrase('background') };
      }
      return { state: 'done', reason: 'completed', ...phrase('stop') };
    // The turn was cut short (Esc, a "no" that ends it, a rewind, or the service). Stop does
    // not run then, so without this the glim kept working forever. It did not finish: it
    // rests and waits for you.
    case 'Interrupt':
      return {
        state: 'idle',
        reason: 'idle',
        ...(input.reason === 'permission_denied' ? phrase('stoppedNo') : phrase('stopped')),
      };
    case 'StopFailure':
      if (input.error === 'rate_limit') {
        return { state: 'tired', reason: 'rate-limited', ...phrase('limit') };
      }
      if (input.error === 'authentication_failed') {
        return { state: 'blocked', reason: 'auth-error', ...phrase('auth') };
      }
      return { state: 'blocked', reason: 'failed', ...phrase('failed') };
    case 'SessionEnd':
      return { remove: true };
    default:
      return null;
  }
}

/** Who this session is on the vitrina: one glim per Claude Code (or Codex) session. */
export function agentFor(input, settings = {}, env = process.env) {
  const codex = settings.app === 'codex';
  const root = (!codex && env.CLAUDE_PROJECT_DIR) || input.cwd || process.cwd();
  const folder =
    String(root)
      .split(/[\\/]+/)
      .filter(Boolean)
      .at(-1) || 'project';
  const project = slug(folder).slice(0, 48).replace(/-+$/, '') || 'project';
  const session = slug(input.session_id).replace(/-/g, '').slice(0, 4) || '0000';
  return {
    id: `${codex ? 'cx' : 'cc'}-${project}-${session}`,
    name: clip(settings.name, 40) || clip(`${codex ? 'Codex' : 'Claude'} · ${folder}`, 40),
  };
}

const INTERNAL_AGENT_TYPES = new Set(['']);
const BUILTIN_AGENT_NAMES = {
  Explore: ['Explorer', 'Explorador'],
  Plan: ['Planner', 'Planificador'],
  'general-purpose': ['Helper', 'Ayudante'],
  'statusline-setup': ['Helper', 'Ayudante'],
  'claude-code-guide': ['Helper', 'Ayudante'],
};

/** Identity for one real Claude subagent, with no prompt or description involved. */
export function subagentFor(input, leader, settings = {}) {
  const type = String(input.agent_type ?? '').trim();
  if (
    !type ||
    type === String(settings.agentType ?? '') ||
    type === leader.name ||
    INTERNAL_AGENT_TYPES.has(type)
  )
    return null;
  const names = BUILTIN_AGENT_NAMES[type];
  const role = names
    ? names[settings.locale === 'es' ? 1 : 0]
    : (type.includes(':') ? type.split(':').at(-1) : type)
        .replace(/-/g, ' ')
        .replace(/^./, (c) => c.toUpperCase());
  const suffix = slug(input.agent_id).replace(/-/g, '').slice(0, 4);
  if (!suffix) return null;
  const folder =
    String(input.cwd ?? '')
      .split(/[\\/]+/)
      .filter(Boolean)
      .at(-1) || 'project';
  const id = `${leader.id}-s${suffix}`.slice(0, 64);
  return { id, name: clip(`${role} · ${folder}`, 40) };
}

// ---------- configuration ----------

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * The vitrina and the options, first match wins: environment variables, then hook.json
 * (written by "glimo hooks install"), then config.json (written by "glimo init"), both
 * next to this file.
 */
export function loadSettings(dir = HERE, env = process.env) {
  const saved = { ...readJson(join(dir, 'config.json')), ...readJson(join(dir, 'hook.json')) };
  const seconds = Number(saved.approveSeconds);
  return {
    url: String(env.GLIMO_URL ?? saved.url ?? DEFAULT_URL).replace(/\/$/, ''),
    id: env.GLIMO_VITRINA ?? saved.id,
    key: env.GLIMO_KEY ?? saved.key,
    name: env.GLIMO_AGENT_NAME ?? saved.name,
    detail: saved.detail === true,
    locale: (env.GLIMO_LOCALE ?? saved.locale) === 'es' ? 'es' : 'en',
    readQuestions: saved.readQuestions === true,
    approve: saved.approve === true,
    approveSeconds: Number.isFinite(seconds) && seconds > 0 ? Math.min(600, seconds) : 120,
  };
}

// ---------- HTTP ----------

const sleep = (ms, signal) =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

/** Every call answers with the parsed response, or null when nothing came back in time. */
function connect(settings) {
  const base = `${settings.url}/api/vitrinas/${encodeURIComponent(settings.id)}`;
  const call = async (path, { method = 'GET', body, timeout = NETWORK_MS, signal } = {}) => {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, timeout);
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort, { once: true });
    try {
      const response = await fetch(base + path, {
        method,
        headers: {
          authorization: `Bearer ${settings.key}`,
          'user-agent': 'glimo-hook',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      const text = await response.text();
      let data = null;
      try {
        data = JSON.parse(text);
      } catch {
        // Not JSON: the status code is all there is.
      }
      return { ok: response.ok, data };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  };
  return {
    post: (status) => call('/status', { method: 'POST', body: status }),
    remove: (agentId) => call(`/agents/${encodeURIComponent(agentId)}`, { method: 'DELETE' }),
    decisions: (agentId, seconds, signal) =>
      call(`/actions?agent=${encodeURIComponent(agentId)}&wait=${seconds}`, {
        timeout: (seconds + 5) * 1000,
        signal,
      }),
  };
}

// ---------- what this session said last (a tiny folder under the temp directory) ----------

function writeJson(file, value) {
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(value), { mode: 0o600 });
  renameSync(temp, file);
}

function forget(file) {
  try {
    rmSync(file, { force: true });
  } catch {
    // Already gone.
  }
}

/** Removes the folders of sessions that ended long ago without saying goodbye. */
function sweep(base) {
  try {
    for (const name of readdirSync(base).slice(0, 200)) {
      const path = join(base, name);
      if (Date.now() - statSync(path).mtimeMs > STALE_MS) {
        rmSync(path, { recursive: true, force: true });
      }
    }
  } catch {
    // Housekeeping only.
  }
}

/** The folder of this session, or null: without it the hook still works, statelessly. */
function openSession(settings, input, agentId = '') {
  try {
    const uid = typeof process.getuid === 'function' ? process.getuid() : 'u';
    const base = join(tmpdir(), `glimo-hooks-${uid}`);
    mkdirSync(base, { recursive: true, mode: 0o700 });
    // The temp directory can be shared: only a folder this user owns is trusted.
    const info = lstatSync(base);
    if (!info.isDirectory() || (typeof uid === 'number' && info.uid !== uid)) return null;
    if (input.hook_event_name === 'SessionStart') sweep(base);
    const safe = (text) => String(text ?? '').replace(/[^A-Za-z0-9_-]+/g, '');
    const dir = join(
      base,
      `${safe(settings.id).slice(0, 32)}-${safe(input.session_id).slice(0, 80) || 'session'}${agentId ? `-${safe(agentId).slice(0, 80)}` : ''}`,
    );
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    return dir;
  } catch {
    return null;
  }
}

/** Who the session is gets decided once, so a later `cd` cannot turn it into another glim. */
function remembered(dir, agent, named) {
  if (!dir) return agent;
  const file = join(dir, 'agent.json');
  try {
    writeFileSync(file, JSON.stringify(agent), { flag: 'wx', mode: 0o600 });
    return agent;
  } catch {
    const first = readJson(file);
    if (typeof first?.id !== 'string' || !first.id) return agent;
    // A name the person chose always wins. The folder name is the one that must not drift.
    return {
      id: first.id,
      name: named || typeof first.name !== 'string' ? agent.name : first.name,
    };
  }
}

/** A key for something said now, always later than `key` (a request has a head start). */
const after = (key) =>
  Math.max(Math.round((performance.timeOrigin + performance.now()) * 1000), key + 1);
const eventFile = (dir, key) => join(dir, `e-${String(key).padStart(17, '0')}-${process.pid}.json`);
const approvalFile = (dir) => join(dir, 'approval.json');
const refusedFile = (dir) => join(dir, 'refused.json');
const phraseChoicesFile = (dir) => join(dir, 'phrase-choices.json');
const sendingFile = (dir) => join(dir, 'sending.json');
const signature = (body) =>
  JSON.stringify([body.state, body.say, (body.actions ?? []).map((action) => action.id)]);

/** The files "<kind>-<number>-<pid>.json" of a session: one per hook run, never shared. */
function numbered(dir, kind) {
  try {
    return readdirSync(dir)
      .map((name) => ({ name, match: /^([a-z])-(\d+)-\d+\.json$/.exec(name) }))
      .filter(({ match }) => match?.[1] === kind)
      .map(({ name, match }) => ({ name, key: Number(match[2]), file: join(dir, name) }));
  } catch {
    return [];
  }
}

const events = (dir) => numbered(dir, 'e');

/**
 * The latest event any hook run recorded for this session. An event from the far future
 * is a leftover of a clock that jumped back: it is thrown away, or the glim would stand
 * still until the clock caught up.
 */
function newest(dir) {
  const present = after(0);
  let best = null;
  for (const event of events(dir)) {
    if (event.key - present > CLOCK_JUMP) forget(event.file);
    else if (!best || event.name > best.name) best = event;
  }
  return best;
}

function prune(dir, before) {
  for (const event of events(dir)) if (event.key < before) forget(event.file);
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

/** The permission request that is waiting for an answer on the vitrina right now, if any. */
function pendingApproval(dir) {
  const lock = readJson(approvalFile(dir));
  if (!lock) return null;
  if (Date.now() < lock.until && alive(lock.pid)) return lock;
  forget(approvalFile(dir));
  return null;
}

/**
 * What the vitrina holds for this session, as far as this machine knows. The server
 * numbers every write, so the record with the highest number is the status that really
 * landed last, whichever hook run happened to write its file last.
 */
function lastPosted(dir) {
  let best = null;
  for (const record of numbered(dir, 'p')) if (!best || record.name > best.name) best = record;
  return best && readJson(best.file);
}

function notePosted(dir, seq, body) {
  const order = Number.isFinite(seq) ? seq : Date.now();
  writeJson(join(dir, `p-${String(order).padStart(15, '0')}-${process.pid}.json`), {
    sig: body.remove ? 'gone' : signature(body),
    state: body.remove ? null : body.state,
    actions: Boolean(body.actions),
    phraseKey: body._phraseKey ?? null,
    phraseText: body._phraseText ?? null,
    at: Date.now(),
  });
  for (const record of numbered(dir, 'p')) if (record.key < order) forget(record.file);
}

function chooseStatusPhrase(dir, status) {
  if (!status._phraseKey || !Array.isArray(status._phraseVariants)) return status;
  const { _phraseKey: key, _phraseVariants: variants } = status;
  const first = variants[0];
  const suffix = status.say.startsWith(first) ? status.say.slice(first.length) : '';
  const identity = `${key}${suffix ? '|detail' : ''}`;
  const available = variants.map((variant) => `${variant}${suffix}`);
  const choices = readJson(phraseChoicesFile(dir)) ?? {};
  let chosen = choices[identity];
  // The same thing said again keeps its words; something new to say picks again.
  if (!available.includes(chosen) || lastPosted(dir)?.phraseKey !== key) {
    const prior = choices[key];
    const pool = available.filter((variant) => variant !== prior);
    chosen = (pool.length ? pool : available)[
      Math.floor(Math.random() * (pool.length || available.length))
    ];
    choices[identity] = chosen;
    choices[key] = chosen;
    writeJson(phraseChoicesFile(dir), choices);
  }
  return { ...status, say: chosen, _phraseText: chosen };
}

const backingOff = (dir) => Date.now() - (readJson(refusedFile(dir))?.at ?? 0) < BACKOFF_MS;

/** A status of this session that is on its way to the vitrina right now, if any. */
function onTheWire(dir) {
  const sending = readJson(sendingFile(dir));
  return sending && Date.now() - sending.at < NETWORK_MS + 500 ? sending : null;
}

// ---------- telling the vitrina ----------

async function send(ctx, body) {
  const answered = body.remove ? await ctx.api.remove(ctx.agent.id) : await ctx.api.post(body);
  if (answered && ctx.dir) {
    try {
      if (answered.ok) notePosted(ctx.dir, answered.data?.seq, body);
      else if (!body.remove) writeJson(refusedFile(ctx.dir), { at: Date.now() });
    } catch {
      // The session folder went away (the session ended): nothing to remember.
    }
  }
  return answered;
}

/**
 * Posts a status, unless a later event already spoke or it would repeat what was just said.
 * Hook runs are separate processes and their requests can overtake each other, so after
 * posting it looks again: if something newer was recorded meanwhile, the newest is said
 * once more. The vitrina always ends on the latest status.
 *
 * `patient` is for tool events, which run in the background and come in bursts: a new
 * phrase in the same state waits for the window to pass, and is said only if it is still
 * the latest word by then.
 */
async function publish(ctx, status, key, patient = false) {
  const { dir } = ctx;
  const chosen = dir ? chooseStatusPhrase(dir, status) : status;
  const { _phraseKey, _phraseVariants, _phraseText, ...publicStatus } = chosen;
  const body = { agent: ctx.agent, ...publicStatus };
  Object.defineProperties(body, {
    _phraseKey: { value: _phraseKey },
    _phraseText: { value: _phraseText },
  });
  // Nowhere to keep state: say it anyway.
  if (!dir) return Boolean(await send(ctx, body));
  try {
    writeJson(eventFile(dir, key), body);
  } catch {
    return Boolean(await send(ctx, body));
  }

  for (let turn = 0; turn < 3; turn++) {
    if ((newest(dir)?.key ?? 0) > key) return false;
    const last = lastPosted(dir);
    if (last?.sig === signature(body) && Date.now() - last.at < THROTTLE_MS) {
      prune(dir, key);
      return false;
    }
    if (!patient) break;
    // The same state was said, or is being said, a moment ago: this is chatter. Wait for
    // the moment to pass. Buttons appearing or going away is never chatter.
    const recent = [last, onTheWire(dir)]
      .filter((said) => said && said.state === body.state && !said.actions)
      .map((said) => Date.now() - said.at)
      .filter((age) => age >= 0 && age < SAME_STATE_MS);
    if (recent.length === 0) break;
    // In a burst most runs learn within a quarter of a second that a later tool came,
    // and leave: only the last one stays for the whole moment.
    const until = Date.now() + SAME_STATE_MS - Math.min(...recent) + 20;
    while (Date.now() < until) {
      await sleep(Math.min(250, until - Date.now()));
      if ((newest(dir)?.key ?? 0) > key) return false;
    }
  }
  if (backingOff(dir)) return false;

  let sent = key;
  try {
    writeJson(sendingFile(dir), {
      state: body.state,
      actions: Boolean(body.actions),
      at: Date.now(),
    });
  } catch {
    // Only a hint for the runs next to this one.
  }
  let answered = await send(ctx, body);
  for (let round = 0; answered && round < 4; round++) {
    const latest = newest(dir);
    if (!latest || latest.key <= sent) break;
    const next = readJson(latest.file);
    // Another run tidied it away between the look and the read: look again.
    if (!next) continue;
    // Its own run got there after this one: the vitrina already ends on it.
    if (lastPosted(dir)?.sig === (next.remove ? 'gone' : signature(next))) break;
    sent = latest.key;
    answered = await send(ctx, next);
  }
  prune(dir, sent);
  return Boolean(answered);
}

/** The session is over: its glim leaves the vitrina. */
async function leave(ctx, key) {
  const { dir } = ctx;
  let busy = false;
  if (dir) {
    forget(approvalFile(dir));
    // Another hook run may still have a status on the wire (Stop, then exit at once).
    busy = (newest(dir)?.key ?? 0) > key - 3_000_000;
    try {
      writeJson(eventFile(dir, key), { remove: true });
    } catch {
      // Stateless is fine here.
    }
    for (const record of numbered(dir, 'p')) forget(record.file);
  }
  await send(ctx, { remove: true });
  if (busy) {
    // That run may have been stopped before it could look again: once more, to be sure.
    await sleep(400);
    await send(ctx, { remove: true });
  }
  if (dir) prune(dir, key);
}

const subagentsFile = (dir) => join(dir, 'subagents.json');
function trackedSubagents(dir) {
  if (!dir) return [];
  const entries = readJson(subagentsFile(dir));
  return Array.isArray(entries) ? entries.filter((entry) => typeof entry?.id === 'string') : [];
}
function rememberSubagent(dir, agent, now = Date.now()) {
  if (!dir) return false;
  const entries = trackedSubagents(dir);
  const found = entries.find((entry) => entry.id === agent.id);
  if (!found && entries.length >= 8) return false;
  const next = found
    ? entries.map((entry) => (entry.id === agent.id ? { ...entry, lastSeen: now } : entry))
    : [...entries, { ...agent, lastSeen: now }];
  writeJson(subagentsFile(dir), next);
  return true;
}
function touchSubagent(dir, id, now = Date.now()) {
  if (!dir) return;
  const entries = trackedSubagents(dir);
  writeJson(
    subagentsFile(dir),
    entries.map((entry) => (entry.id === id ? { ...entry, lastSeen: now } : entry)),
  );
}
async function leaveTracked(ctx, input, key, staleOnly = false) {
  const entries = trackedSubagents(ctx.dir);
  if (!entries.length) return;
  const remaining = [];
  const leaving = [];
  for (const entry of entries) {
    if (staleOnly && Date.now() - Number(entry.lastSeen ?? 0) <= 10 * 60_000) {
      remaining.push(entry);
      continue;
    }
    const dir = openSession(ctx.settings, input, entry.agentId);
    leaving.push(leave({ ...ctx, dir, agent: { id: entry.id, name: entry.name } }, key));
  }
  await Promise.all(leaving);
  if (ctx.dir && remaining.length !== entries.length) writeJson(subagentsFile(ctx.dir), remaining);
}

/**
 * Opt-in ("--approve"): Claude Code asks for permission and the person answers from the
 * vitrina. Prints the decision Claude Code expects from a PermissionRequest hook. With no
 * answer in time it prints nothing, so Claude Code shows its usual prompt.
 */
async function askOnVitrina(ctx, status, { key, thread, seconds, afterAllow }) {
  const { dir, api, agent } = ctx;
  if (backingOff(dir)) return;
  // The action ids are unique to this request. A click meant for an earlier prompt can
  // never approve this one: the server only accepts actions the current status declares.
  const nonce = randomBytes(4).toString('hex');
  const allow = `approve-${nonce}`;
  const deny = `deny-${nonce}`;
  const lock = { pid: process.pid, key, thread, nonce, until: Date.now() + (seconds + 20) * 1000 };
  try {
    // One request at a time on the vitrina. A second one goes to the terminal.
    writeFileSync(approvalFile(dir), JSON.stringify(lock), { flag: 'wx', mode: 0o600 });
  } catch {
    return;
  }
  const mine = () => readJson(approvalFile(dir))?.nonce === nonce;
  const chosenStatus = chooseStatusPhrase(dir, status);
  const { _phraseKey, _phraseVariants, _phraseText, ...publicStatus } = chosenStatus;
  const body = {
    agent,
    ...publicStatus,
    actions: [
      { id: allow, label: ctx.say.allow, kind: 'primary', sensitive: true },
      { id: deny, label: ctx.say.deny, kind: 'secondary' },
    ],
  };
  Object.defineProperties(body, {
    _phraseKey: { value: _phraseKey },
    _phraseText: { value: _phraseText },
  });

  try {
    let shown = key;
    writeJson(eventFile(dir, shown), body);
    // Without the buttons on the vitrina there is nothing to wait for.
    if (!(await send(ctx, body))?.ok) return;

    const until = Date.now() + seconds * 1000;
    const answeredElsewhere = new AbortController();
    let restoring = false;
    const watch = setInterval(() => {
      // A later event on the same thread took the request away: the prompt was
      // answered in the terminal.
      if (!mine()) return answeredElsewhere.abort();
      // Another hook run slipped a status in before it saw this request: put the
      // question back, or the buttons would be gone while Claude Code still waits.
      if (restoring || (newest(dir)?.key ?? 0) <= shown) return;
      restoring = true;
      shown = after(shown);
      try {
        writeJson(eventFile(dir, shown), body);
      } catch {
        // The session folder went away.
      }
      send(ctx, body).finally(() => {
        restoring = false;
      });
    }, 500);

    let decision = null;
    let failures = 0;
    while (!decision && Date.now() < until && !answeredElsewhere.signal.aborted) {
      const started = Date.now();
      const wait = Math.max(1, Math.min(POLL_SECONDS, Math.ceil((until - started) / 1000)));
      const result = await api.decisions(agent.id, wait, answeredElsewhere.signal);
      const actions = Array.isArray(result?.data?.actions) ? result.data.actions : null;
      // The vitrina cannot be reached, or it says no: the terminal is the place to answer.
      failures = actions ? 0 : failures + 1;
      if (failures >= 3) break;
      decision = actions?.find((a) => a?.actionId === allow || a?.actionId === deny) ?? null;
      // A server that answers at once must not turn this into a busy loop.
      if (!decision) await sleep(started + 1000 - Date.now(), answeredElsewhere.signal);
    }
    clearInterval(watch);
    if (answeredElsewhere.signal.aborted) return;

    if (!decision) {
      // Nobody answered here. The buttons go away and the terminal takes over.
      await publish(
        ctx,
        {
          state: status.state,
          reason: status.reason,
          say: ctx.say.terminal,
          _phraseKey: 'terminal',
          _phraseVariants: phraseVariants(ctx.settings.locale).terminal,
        },
        after(shown),
      );
      return;
    }
    const allowed = decision.actionId === allow;
    const output = {
      hookSpecificOutput: {
        hookEventName: 'PermissionRequest',
        decision: allowed
          ? { behavior: 'allow' }
          : { behavior: 'deny', message: 'The person denied this from the Glimo vitrina.' },
      },
    };
    await new Promise((resolve) => process.stdout.write(`${JSON.stringify(output)}\n`, resolve));
    await publish(
      ctx,
      allowed
        ? afterAllow
        : {
            state: 'thinking',
            reason: 'queued',
            say: ctx.say.denied,
            _phraseKey: 'denied',
            _phraseVariants: phraseVariants(ctx.settings.locale).denied,
          },
      after(shown),
    );
  } finally {
    if (mine()) forget(approvalFile(dir));
  }
}

// ---------- one hook run ----------

export async function run(input, settings, env = process.env) {
  const event = input.hook_event_name;
  const root = (settings.app !== 'codex' && env.CLAUDE_PROJECT_DIR) || input.cwd || '';
  const options = { detail: settings.detail, root, locale: settings.locale };
  const leaderDir = openSession(settings, input);
  const leader = remembered(
    leaderDir,
    agentFor(input, settings, env),
    Boolean(clip(settings.name, 40)),
  );
  const ctx = {
    dir: leaderDir,
    api: connect(settings),
    agent: leader,
    say: phrasesFor(settings.locale),
    settings,
  };
  const subagent = settings.app === 'codex' ? null : subagentFor(input, leader, settings);
  const hasAgentId = Boolean(String(input.agent_id ?? '').trim());
  const isSubagentEvent = hasAgentId && !(event === 'PermissionRequest' && settings.approve);
  if (event === 'SessionEnd' && !hasAgentId) await leaveTracked(ctx, input, BORN);
  if (event === 'Stop' && !hasAgentId) await leaveTracked(ctx, input, BORN, true);
  if (hasAgentId && !subagent && isSubagentEvent) return;
  if (
    isSubagentEvent &&
    leaderDir &&
    !rememberSubagent(leaderDir, { ...subagent, agentId: input.agent_id })
  )
    return;
  const dir = isSubagentEvent ? openSession(settings, input, input.agent_id) : leaderDir;
  const agent = isSubagentEvent ? subagent : leader;
  const status =
    event === 'SubagentStart'
      ? {
          state: 'working',
          reason: 'working',
          say: phrasesFor(settings.locale).subagentStart,
          _phraseKey: 'subagentStart',
          _phraseVariants: phraseVariants(settings.locale).subagentStart,
        }
      : event === 'SubagentStop'
        ? { remove: true }
        : isSubagentEvent
          ? statusFor(input, options)
          : await statusAtEnd(input, settings, options);
  if (!status) return;
  if (isSubagentEvent) touchSubagent(leaderDir, agent.id);
  const routed = { ...ctx, dir, agent };
  const lag = settings.app === 'codex' && event === 'SessionStart' ? CODEX_START_LAG : 0;
  const key = BORN + (event === 'PermissionRequest' ? HEAD_START : 0) - lag;
  if (status.remove) {
    if (isSubagentEvent) {
      if (leaderDir) {
        writeJson(
          subagentsFile(leaderDir),
          trackedSubagents(leaderDir).filter((entry) => entry.id !== agent.id),
        );
      }
      return leave(routed, key);
    }
    return leave(ctx, key);
  }

  // Subagents fire the same hooks with the same session id: `agent_id` tells them apart.
  const thread = isSubagentEvent ? String(input.agent_id) : '';
  const pending = !isSubagentEvent && dir && pendingApproval(dir);
  if (pending) {
    // While a request waits on the vitrina, "waiting for you" keeps the floor. Only a
    // later event on the same thread ends it: that thread moved on, so the prompt was
    // answered in the terminal.
    const movedOn =
      event !== 'PermissionRequest' &&
      event !== 'Notification' &&
      thread === pending.thread &&
      key > pending.key;
    if (!movedOn) return;
    forget(approvalFile(dir));
  }

  // The notification is a safety net. It never replaces a more precise "waiting".
  if (event === 'Notification' && dir && lastPosted(dir)?.state === 'waiting') return;

  if (
    !isSubagentEvent &&
    event === 'PermissionRequest' &&
    settings.approve &&
    dir &&
    !NEEDS_THE_TERMINAL.has(input.tool_name)
  ) {
    return askOnVitrina(routed, status, {
      key,
      thread,
      seconds: settings.approveSeconds,
      afterAllow: statusFor({ ...input, hook_event_name: 'PreToolUse' }, options),
    });
  }
  await publish(
    routed,
    { ...status, ...(isSubagentEvent ? { talkingTo: [leader.id] } : {}) },
    key,
    event === 'PreToolUse',
  );
}

function readStdin() {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) return resolve('');
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      data += chunk;
    });
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', () => resolve(data));
  });
}

async function main() {
  const quit = () => process.exit(0);
  process.on('uncaughtException', quit);
  process.on('unhandledRejection', quit);
  // A hook must never outlive its welcome, whatever happens below.
  let guard = setTimeout(quit, 9000);
  try {
    const settings = loadSettings();
    if (!settings.id || !settings.key) return;
    if (process.argv.includes('--codex')) {
      settings.app = 'codex';
      // Answering from the vitrina is for Claude Code: Codex does not wait for this hook.
      settings.approve = false;
    }
    const input = JSON.parse(await readStdin());
    if (!input || typeof input !== 'object') return;
    if (input.hook_event_name === 'PermissionRequest' && settings.approve) {
      clearTimeout(guard);
      guard = setTimeout(quit, (settings.approveSeconds + 12) * 1000);
    }
    await run(input, settings);
  } catch {
    // Silence is the contract: a hook must never break Claude Code.
  } finally {
    clearTimeout(guard);
  }
}

// Run only when executed directly (the tests import the pure parts).
let invoked = '';
try {
  invoked = process.argv[1] ? realpathSync(process.argv[1]) : '';
} catch {
  // Not a file: imported some other way.
}
if (invoked === fileURLToPath(import.meta.url)) {
  main().finally(() => process.exit(0));
}

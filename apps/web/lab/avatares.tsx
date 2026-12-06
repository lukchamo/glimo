// Laboratorio local para revisar avatares. Solo para desarrollo: no forma parte del sitio.
// Abrir con `pnpm dev:web` en http://localhost:5173/lab/avatares.html

import {
  AVATARS,
  type Avatar,
  Glim,
  type GlimTask,
  REACTIONS,
  type Reaction,
  reactionBetween,
  reactionToAction,
  setMotionPaused,
  TASKS,
  taskFromStatus,
} from '@glimo/glim';
import '@glimo/glim/glim.css';
import { createStatus, type GlimoStatus, type GlimState, STATE_LABEL, STATES } from '@glimo/spec';
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

const REACTION_LABEL: Record<Reaction, string> = {
  nod: 'Entendido',
  cheer: 'Aprobado',
  talk: 'Dice algo nuevo',
  tool: 'Usa una herramienta',
  relief: 'Se destrabó',
};

const TASK_LABEL: Record<GlimTask, string> = {
  think: 'Pensar una respuesta',
  write: 'Escribir',
  search: 'Buscar en internet',
  code: 'Programar',
  call: 'Llamar',
};

type Step =
  | { status: Pick<GlimoStatus, 'state' | 'say' | 'tools'> }
  | { decision: string; label: string };

// Un agente de ventas de ejemplo. Cada paso es un dato real que llegaría por la spec;
// la reacción sale de comparar el estado anterior con el nuevo, o de tu decisión.
const SCRIPT: Step[] = [
  { status: { state: 'thinking', say: 'Revisando la bandeja', tools: [] } },
  { status: { state: 'working', say: 'Leyendo 40 correos', tools: ['gmail'] } },
  {
    status: {
      state: 'working',
      say: 'Buscando a los clientes en su web',
      tools: ['gmail', 'browser'],
    },
  },
  {
    status: {
      state: 'working',
      say: 'Encontré 12 clientes por responder',
      tools: ['browser', 'gmail'],
    },
  },
  { status: { state: 'waiting', say: 'Quiere enviar 12 correos', tools: ['browser', 'gmail'] } },
  { decision: 'approve', label: 'Tú apruebas el envío' },
  { status: { state: 'working', say: 'Enviando 12 correos', tools: ['browser', 'gmail'] } },
  {
    status: {
      state: 'blocked',
      say: 'Se cayó la conexión con el correo',
      tools: ['browser', 'gmail'],
    },
  },
  { status: { state: 'working', say: 'Reintentando el envío', tools: ['browser', 'gmail'] } },
  { status: { state: 'done', say: 'Envió 12 correos', tools: ['browser', 'gmail'] } },
];

const NAMES: Record<Avatar, string> = {
  glim: 'Glim (original)',
  star: 'Estrella: impulso',
  lighthouse: 'Faro: vigilar',
  person: 'Persona: tu equipo',
};

const WORLDS = {
  office: { label: 'Oficina', bg: '#FFFFFF', shelf: '#D9DCEE', dark: false },
  garden: { label: 'Jardín', bg: '#DDF3E4', shelf: '#9FD3AF', dark: false },
  orbit: { label: 'Órbita', bg: '#1C1F5C', shelf: '#3A3F8F', dark: true },
} as const;
type World = keyof typeof WORLDS;

const BUTTON = {
  minHeight: 44,
  padding: '0 14px',
  borderRadius: 12,
  border: '1px solid #D9DCEE',
  background: '#fff',
  color: '#15173A',
  font: 'inherit',
} as const;

function Lab() {
  const [avatar, setAvatar] = useState<Avatar>('star');
  const [live, setLive] = useState<GlimState>('idle');
  const [size, setSize] = useState(120);
  const [world, setWorld] = useState<World>('office');
  const [paused, setPaused] = useState(false);
  const [task, setTask] = useState<GlimTask | null>(null);
  const [reaction, setReaction] = useState<{ kind: Reaction; id: number }>();
  const [say, setSay] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const previous = useRef<GlimoStatus | undefined>(undefined);
  const timers = useRef<number[]>([]);
  const w = WORLDS[world];

  useEffect(() => setMotionPaused(paused), [paused]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const react = (kind: Reaction) => setReaction((r) => ({ kind, id: (r?.id ?? 0) + 1 }));

  const simulate = () => {
    timers.current.forEach(clearTimeout);
    previous.current = undefined;
    setLog([]);
    setRunning(true);
    SCRIPT.forEach((step, i) => {
      const timer = window.setTimeout(() => {
        let line: string;
        if ('decision' in step) {
          const kind = reactionToAction(step.decision);
          react(kind);
          line = `${step.label} → reacción: ${REACTION_LABEL[kind]}`;
        } else {
          const next = createStatus({ agent: { id: 'ventas', name: 'Ventas' }, ...step.status });
          const kind = reactionBetween(previous.current, next);
          previous.current = next;
          setLive(next.state);
          setTask(taskFromStatus(next));
          setSay(next.say ?? '');
          if (kind) react(kind);
          const doing = taskFromStatus(next);
          line = `${STATE_LABEL.es[next.state]}: "${next.say}"${doing ? ` · gesto: ${TASK_LABEL[doing]}` : ''}${kind ? ` → reacción: ${REACTION_LABEL[kind]}` : ''}`;
        }
        setLog((l) => [...l, line]);
        if (i === SCRIPT.length - 1) setRunning(false);
      }, i * 1700);
      timers.current.push(timer);
    });
  };

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', color: '#15173A', padding: 24 }}>
      <h1 style={{ fontSize: 22, margin: '0 0 4px' }}>Laboratorio de avatares</h1>
      <p style={{ margin: '0 0 20px', color: '#4B4F7A' }}>
        Página local para revisar cada avatar en sus 8 estados. No se publica.
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginBottom: 20 }}>
        <label>
          Avatar{' '}
          <select value={avatar} onChange={(e) => setAvatar(e.target.value as Avatar)}>
            {AVATARS.map((a) => (
              <option key={a} value={a}>
                {NAMES[a]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Mundo{' '}
          <select value={world} onChange={(e) => setWorld(e.target.value as World)}>
            {Object.entries(WORLDS).map(([id, v]) => (
              <option key={id} value={id}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tamaño {size} px{' '}
          <input
            type="range"
            min={32}
            max={200}
            step={4}
            value={size}
            onChange={(e) => setSize(Number(e.target.value))}
          />
        </label>
        <label>
          <input type="checkbox" checked={paused} onChange={(e) => setPaused(e.target.checked)} />{' '}
          Pausar movimiento
        </label>
      </div>

      <section
        className={w.dark ? 'glim-on-dark' : undefined}
        style={{ background: w.bg, borderRadius: 24, padding: 24, marginBottom: 24 }}
      >
        <h2 style={{ fontSize: 16, margin: '0 0 12px', color: w.dark ? '#fff' : undefined }}>
          En vivo: cambia el estado para ver la transición
        </h2>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 24, flexWrap: 'wrap' }}>
          <div style={{ borderBottom: `6px solid ${w.shelf}`, padding: '0 16px' }}>
            <Glim
              state={live}
              avatar={avatar}
              size={size * 1.4}
              seed="vivo"
              locale="es"
              reaction={reaction}
              task={task}
            />
            {say && (
              <p style={{ margin: '8px 0 0', fontSize: 14, color: w.dark ? '#fff' : '#2C2F5A' }}>
                {say}
              </p>
            )}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxWidth: 420 }}>
            {STATES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setLive(s)}
                aria-pressed={live === s}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 12,
                  border: '1px solid #D9DCEE',
                  background: live === s ? '#2B34D6' : '#fff',
                  color: live === s ? '#fff' : '#15173A',
                  font: 'inherit',
                }}
              >
                {STATE_LABEL.es[s]}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section
        style={{ border: '1px solid #D9DCEE', borderRadius: 24, padding: 24, marginBottom: 24 }}
      >
        <h2 style={{ fontSize: 16, margin: '0 0 4px' }}>Qué está haciendo</h2>
        <p style={{ margin: '0 0 12px', color: '#4B4F7A', fontSize: 14 }}>
          El gesto solo se ve mientras piensa o trabaja. Hoy sale de las herramientas que reporta el
          agente; solo la Persona lo dibuja por ahora.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 24 }}>
          {[null, ...TASKS].map((t) => (
            <button
              key={t ?? 'none'}
              type="button"
              aria-pressed={task === t}
              onClick={() => {
                setTask(t);
                if (t) {
                  setLive(t === 'think' ? 'thinking' : 'working');
                }
              }}
              style={{
                ...BUTTON,
                background: task === t ? '#2B34D6' : '#fff',
                color: task === t ? '#fff' : '#15173A',
              }}
            >
              {t ? TASK_LABEL[t] : 'Nada'}
            </button>
          ))}
        </div>
        <h2 style={{ fontSize: 16, margin: '0 0 4px' }}>Reacciones</h2>
        <p style={{ margin: '0 0 12px', color: '#4B4F7A', fontSize: 14 }}>
          Pruébalas una por una, o simula un agente de ventas: cada reacción sale de un dato real.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          {REACTIONS.map((r) => (
            <button key={r} type="button" onClick={() => react(r)} style={BUTTON}>
              {REACTION_LABEL[r]}
            </button>
          ))}
          <button
            type="button"
            onClick={simulate}
            disabled={running}
            style={{ ...BUTTON, background: '#2B34D6', color: '#fff', borderColor: '#2B34D6' }}
          >
            {running ? 'Simulando…' : 'Simular un agente'}
          </button>
        </div>
        {log.length > 0 && (
          <ol
            style={{ margin: 0, paddingLeft: 20, fontSize: 14, color: '#2C2F5A', lineHeight: 1.7 }}
          >
            {log.map((line, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: an append-only log
              <li key={i}>{line}</li>
            ))}
          </ol>
        )}
      </section>

      <section
        className={w.dark ? 'glim-on-dark' : undefined}
        style={{ background: w.bg, borderRadius: 24, padding: 24 }}
      >
        <h2 style={{ fontSize: 16, margin: '0 0 12px', color: w.dark ? '#fff' : undefined }}>
          Los 8 estados
        </h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(auto-fill, minmax(${Math.max(size, 96) + 24}px, 1fr))`,
            gap: 16,
          }}
        >
          {STATES.map((s) => (
            <figure key={s} style={{ margin: 0, textAlign: 'center' }}>
              <div style={{ borderBottom: `4px solid ${w.shelf}`, paddingTop: 12 }}>
                <Glim state={s} avatar={avatar} size={size} seed={s} alt="" />
              </div>
              <figcaption
                style={{ marginTop: 6, fontSize: 13, color: w.dark ? '#fff' : '#4B4F7A' }}
              >
                {STATE_LABEL.es[s]}
              </figcaption>
            </figure>
          ))}
        </div>
      </section>
    </main>
  );
}

// Reuse the root when Vite reloads this module, so hot reload does not mount twice.
const holder = window as unknown as { __labRoot?: ReturnType<typeof createRoot> };
const container = document.getElementById('root');
if (container) {
  holder.__labRoot ??= createRoot(container);
  holder.__labRoot.render(
    <StrictMode>
      <Lab />
    </StrictMode>,
  );
}

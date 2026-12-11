// The person avatar: someone on your team, modelled on a clay figure and drawn piece by
// piece in a 100 × 100 box (the glim body), so the engine can move every piece:
//   · .glim__gaze       the irises; life.ts writes its translate (the gaze)
//   · .glim__lid        eyelids; they blink, squint and close (glim.css)
//   · .glim__head       the head tilts and nods on its own, apart from the body
//   · .glim__yawn       the mouth opens wide when tired
// Brows and mouth are swapped per state. Light comes from the upper left, like the glim.

import type { GlimState } from '@glimo/spec';
import type { ReactNode, Ref } from 'react';
import type { GlimTask } from './tasks.js';

/** The T-shirt, which wears the state colour. Also used for the colour cross-fade. */
export const PERSON_SHIRT =
  'M7 100C7.5 92 13 87 25 84C29 82.8 31 81 33 79.5Q50 86 67 79.5C69 81 71 82.8 75 84C87 87 92.5 92 93 100Z';

const HEAD =
  'M50 12C70 12 80.5 27.5 80.5 47C80.5 63.5 69 77.5 50 77.5C31 77.5 19.5 63.5 19.5 47C19.5 27.5 30 12 50 12Z';
const NECK = 'M38 64H62V86Q50 92 38 86Z';
const COLLAR = 'M32 78.5Q50 87 68 78.5Q71 82 68.5 85.5Q50 94 31.5 85.5Q29 82 32 78.5Z';

/** Eyes: two clay balls set into the face. */
const EYE_X = [36, 64] as const;
const EYE_Y = 43.5;
const EYE_RX = 7;
const EYE_RY = 6.4;
/** The engine's gaze travel is in px of glim size; this scales it to the size of the eyes. */
const GAZE_SCALE = 0.28;

/**
 * Hair: one clay mass that hugs the skull, so it reads as part of the head and not as a
 * wig. It only stands a little proud on top, the sideburns taper into the skin and it casts
 * a soft shadow on the forehead. A few shallow grooves give it the sculpted feel.
 */
const HAIR =
  'M21 44.5C20.4 43.7 19.5 39.7 19 37C18.6 34.3 18.1 31.5 18.3 28.5C18.5 25.5 19 21.9 20.3 19C21.6 16.1 23.4 13.3 26 11C28.6 8.7 32.2 6.5 36 5.2C39.8 3.9 44.8 3.3 49 3C53.3 2.7 57.6 2.6 61.5 3.4C65.4 4.2 69.5 5.5 72.5 7.6C75.5 9.7 77.9 12.7 79.5 15.8C81.1 19 81.7 23 82 26.5C82.3 30 81.6 34 81.2 37C80.8 40 80.1 43.7 79.5 44.5C78.9 45.3 78.1 43.8 77.6 42C77.1 40.3 77.6 36.6 76.8 34C76 31.4 74.8 28.5 73 26.5C71.2 24.6 68.5 23.2 66 22.3C63.5 21.5 60.5 21.3 58 21.4C55.5 21.5 53.2 22.6 51 23.2C48.8 23.8 47.2 24.9 45 25.2C42.8 25.5 40.3 24.6 38 24.8C35.7 25 33.1 25.5 31 26.6C28.9 27.7 26.8 29.8 25.5 31.5C24.2 33.2 23.7 35.3 23.2 37C22.7 38.8 23 40.8 22.6 42C22.2 43.3 21.6 45.3 21 44.5Z';
/** A lifted lock at the front that sweeps to the left: the volume, still rooted in the hair. */
const HAIR_QUIFF =
  'M74 12C72 9.8 68 4.7 64 2.8C60 0.9 54.7 0.7 50 0.6C45.3 0.5 39.9 0.8 36 2C32.1 3.2 29 5.3 26.5 7.5C24 9.8 22 12.6 21 15.5C20 18.4 19.8 23.8 20.4 25C21 26.2 22.8 23.7 24.5 22.8C26.2 21.9 27.9 20.6 30.5 19.8C33.1 19 36.6 18.4 40 18C43.4 17.6 47.3 17.4 51 17.4C54.7 17.4 58.8 17.9 62 18.2C65.3 18.5 68.2 19.8 70.5 19.4C72.8 19 75.4 17.2 76 16C76.6 14.8 76 14.2 74 12Z';
const HAIR_SHADOW =
  'M22 40C22.1 38.7 22.5 34 24 32C25.5 30 28.7 29 31 28.2C33.3 27.4 35.7 27.1 38 27C40.3 26.9 42.8 27.8 45 27.6C47.2 27.4 48.8 26.4 51 25.8C53.2 25.2 55.5 24.2 58 24C60.5 23.8 63.5 24 66 24.8C68.5 25.6 71.2 27.1 73 29C74.8 30.9 76.2 33.5 77 36C77.8 38.5 78.2 42.7 78 44C77.8 45.3 76.7 45.7 76 44C75.3 42.3 75.7 37 74 34C72.3 31 68.7 27.8 66 26C63.3 24.2 60.5 23.3 58 23C55.5 22.8 53.2 23.9 51 24.5C48.8 25.1 47.2 26.3 45 26.5C42.8 26.7 40.3 25.4 38 25.5C35.7 25.6 33.1 25.9 31 27C28.9 28.1 26.8 29.8 25.5 32C24.3 34.2 24.1 38.7 23.5 40C22.9 41.3 21.9 41.3 22 40Z';
const HAIR_GROOVES = [
  'M24.2 23.6C25.3 23.1 28.2 21.4 31 20.6C33.8 19.8 37.7 19.2 41 18.8C44.3 18.4 47.5 18.2 51 18.2C54.5 18.2 58.8 18.7 62 19C65.3 19.3 69.1 20 70.5 20.2',
  'M73 12C73.9 13.2 77.3 16.3 78.5 19C79.8 21.7 80.2 26.5 80.5 28',
  'M21.5 26C21.4 27.3 20.8 32.7 20.6 34',
  'M34 7.5C36 7.1 42 5.3 46 5C50 4.7 56 5.5 58 5.6',
] as const;
const HAIR_SHINE =
  'M28 11.5C29.2 10.7 32.2 7.7 35 6.5C37.8 5.3 41.8 4.6 45 4.2C48.2 3.8 52.5 4 54 4';
/** Ears: small, tucked against the head, in the same clay as the face. */
const EAR = 'M21.5 42.5C17 41 13.6 44.6 13.8 49.8C14 55 16.8 58.6 21.5 57.6Z';
const EAR_FOLD = 'M19.8 46Q16.6 46.8 16.8 50.2Q17 53.4 19.8 54.2';

/** Brows carry most of the expression: one pair per state. */
const BROWS: Record<GlimState, readonly [string, string]> = {
  idle: ['M28 32.5Q35 28.5 43 31.5', 'M57 31.5Q65 28.5 72 32.5'],
  thinking: ['M28 33.5Q35 31.5 43 33', 'M57 29.5Q65 25 72 29'],
  working: ['M28 33.5Q35 32 43 34.5', 'M57 34.5Q65 32 72 33.5'],
  waiting: ['M28 30Q35 25.5 43 28.5', 'M57 28.5Q65 25.5 72 30'],
  blocked: ['M28 34Q35 32.5 43 29.5', 'M57 29.5Q65 32.5 72 34'],
  done: ['M28 31Q35 26.5 43 30', 'M57 30Q65 26.5 72 31'],
  tired: ['M28 35Q35 31.5 43 33', 'M57 33Q65 31.5 72 35'],
  sleeping: ['M29 35.5Q35 33.5 42 35', 'M58 35Q65 33.5 71 35.5'],
};

function Mouth({ state }: { state: GlimState }): ReactNode {
  switch (state) {
    case 'done':
      return (
        <>
          <path className="glim__mouth-in" d="M40 58.5Q50 69 60 58.5Q50 61.5 40 58.5Z" />
          <path className="glim__tongue" d="M45.5 64Q50 62 54.5 64Q50 66.6 45.5 64Z" />
          <path className="glim__teeth" d="M41.6 59.3Q50 61.6 58.4 59.3" />
        </>
      );
    case 'waiting':
      return <path className="glim__mouth-in" d="M42.5 59Q50 66 57.5 59Q50 60.8 42.5 59Z" />;
    case 'thinking':
      return <path className="glim__lip" d="M44 61Q50 59.8 56 60.6" />;
    case 'working':
      return <path className="glim__lip" d="M43.5 60.6Q50 61 56.5 60.4" />;
    case 'blocked':
      return <path className="glim__lip" d="M41 62Q45.5 58.5 50 61Q54.5 63.5 59 59.5" />;
    case 'tired':
      return <path className="glim__lip" d="M43.5 61.5Q50 60.6 56.5 61.5" />;
    case 'sleeping':
      return <ellipse className="glim__mouth-in" cx="50" cy="61" rx="1.8" ry="2.3" />;
    default:
      return <path className="glim__lip" d="M41 59.5Q50 64 59 58.6" />;
  }
}

/*
 * Task gestures (tasks.ts): what the person is doing right now. Each one is a prop and a
 * hand, drawn in three layers so the hand that touches the head moves with it:
 *   · the sleeve, behind the head (TaskSleeve)
 *   · the hand and prop that touch the head, inside .glim__head (TaskAtHead)
 *   · props held in front of the body (TaskInFront)
 * Motion lives in glim.css; with motion off each prop still tells the task on its own.
 */
type Fill = (name: string) => string;

/**
 * With no task the person is never just standing there: each state has a small gesture of
 * its own, so it always reads as someone doing something. Thinking falls back to the hand on
 * the chin, tired already yawns and sleeping already sleeps.
 */
type Ambient = 'coffee' | 'wave' | 'thumb' | 'scratch';
export type Gesture = GlimTask | Ambient;

const AMBIENT: Partial<Record<GlimState, Gesture>> = {
  thinking: 'think',
  working: 'code',
  waiting: 'wave',
  done: 'thumb',
  blocked: 'scratch',
};

/**
 * Free, it keeps itself busy: a round of small things, one at a time, cross-faded by CSS
 * (glim.css, glim-round). With motion off only the first one shows.
 */
const IDLE_ROUND: readonly Gesture[] = ['coffee', 'think', 'write', 'wave'];

/** The gestures to draw: the task, the idle round, or the state's own gesture. */
export function gesturesFor(state: GlimState, task: GlimTask | null): readonly Gesture[] {
  if (task) return [task];
  if (state === 'idle') return IDLE_ROUND;
  const own = AMBIENT[state];
  return own ? [own] : [];
}

const HAND_IN_FRONT = 'M70 92L76 104H90L79 88Z';

const SLEEVE: Partial<Record<Gesture, string>> = {
  think: 'M57 104C57 95 58.5 87 61 80.5L69 82C68 89 68.5 96 70 104Z',
  search: 'M73.5 60.5L84 104H95L81 58Z',
  call: 'M79.5 61L84 104H95L87.5 59Z',
  // A raised arm takes the whole shoulder with it: the sleeve covers the shirt's edge from
  // the collar to the side, so the body has one right arm, never a shoulder and an arm.
  wave: 'M72 87C80 85 87 81 91.5 74L102 78.5C101.5 87 100 95 99 104H84C83.5 98.5 79 93 72 90.5Z',
  scratch: 'M72 87C80 84 86 74 89.5 61L99.5 64.5C101 78 100 92 99 104H84C83.5 98.5 79 93 72 90.5Z',
  coffee: HAND_IN_FRONT,
  thumb: HAND_IN_FRONT,
};

/** A raised arm bends at the elbow: the forearm, in skin, goes from the sleeve to the hand. */
const FOREARM: Partial<Record<Gesture, string>> = {
  wave: 'M90.5 77L89 54Q94.5 50.5 99.5 54L101.5 79Z',
  scratch: 'M90.5 63Q95 67 98.5 62L84.5 27L78 31Z',
};

function TaskSleeve({ task, url }: { task: Gesture; url: Fill }): ReactNode {
  const d = SLEEVE[task];
  const arm = FOREARM[task];
  // Waving, the forearm and the hand move as one, from the elbow, out of the sleeve.
  const forearm = arm && <path d={arm} fill={url('ear')} />;
  return (
    <>
      {task === 'wave' ? (
        <g className="glim__hello">
          {forearm}
          <OpenHand url={url} />
        </g>
      ) : (
        forearm
      )}
      {d && <path className="glim__sleeve" d={d} fill={url('shirt')} />}
    </>
  );
}

/** An open hand at the top of the raised forearm, palm out, saying hello. */
function OpenHand({ url }: { url: Fill }): ReactNode {
  return (
    <g transform="translate(5 2)">
      <ellipse
        cx="83.2"
        cy="46.5"
        rx="1.5"
        ry="3.4"
        transform="rotate(-35 83.2 46.5)"
        fill={url('ear')}
      />
      {[
        [85, 38.6, -10],
        [88, 37.4, -3],
        [91, 37.8, 4],
        [93.6, 40, 12],
      ].map(([x, y, turn]) => (
        <ellipse
          key={x}
          cx={x}
          cy={y}
          rx="1.4"
          ry="3.6"
          transform={`rotate(${turn} ${x} ${y})`}
          fill={url('ear')}
        />
      ))}
      <ellipse cx="89" cy="46" rx="5.4" ry="5.8" fill={url('ear')} />
    </g>
  );
}

function TaskAtHead({ task, url }: { task: Gesture; url: Fill }): ReactNode {
  switch (task) {
    case 'scratch':
      // Stuck: a hand on top of the head, scratching the hair.
      return (
        <g className="glim__scratch">
          <ellipse
            cx="79"
            cy="27.5"
            rx="5.4"
            ry="4.4"
            transform="rotate(-35 79 27.5)"
            fill={url('ear')}
          />
          <path className="glim__knuckle" d="M74.2 27Q75.5 23.4 79.2 22.6" />
        </g>
      );
    case 'think':
      // A fist under the jaw, index finger along the cheek.
      return (
        <g className="glim__think-hand">
          <ellipse
            cx="61"
            cy="72.6"
            rx="1.9"
            ry="4"
            transform="rotate(28 61 72.6)"
            fill={url('ear')}
          />
          <ellipse cx="63.5" cy="77.5" rx="5.8" ry="4.8" fill={url('ear')} />
          <path className="glim__knuckle" d="M59.5 79.5Q63 81.5 67 79.6" />
        </g>
      );
    case 'search':
      // A magnifier over the right eye: the eye shows big through the lens.
      return (
        <g className="glim__lens">
          <path className="glim__lens-handle" d="M69.8 49.8L76.5 57" />
          <circle cx="64" cy="44" r="8.2" className="glim__lens-glass" />
          <path className="glim__lens-glint" d="M58.8 41.5Q60 38 63.4 37.2" />
          <ellipse cx="77.5" cy="59" rx="4.4" ry="3.8" fill={url('ear')} />
        </g>
      );
    case 'call':
      // A phone at the right ear, held by the hand.
      return (
        <g className="glim__phone">
          <rect
            x="80"
            y="40"
            width="7"
            height="17"
            rx="2"
            transform="rotate(12 83.5 48.5)"
            className="glim__phone-body"
          />
          <ellipse cx="83.2" cy="57.5" rx="4.6" ry="5.2" fill={url('ear')} />
          <path className="glim__wave" d="M38.5 59.5Q36.5 62.2 38.5 65" />
          <path className="glim__wave" d="M35 57.8Q32 62.2 35 66.6" />
        </g>
      );
    default:
      return null;
  }
}

function TaskInFront({ task, url }: { task: Gesture; url: Fill }): ReactNode {
  switch (task) {
    case 'coffee':
      // Idle: a mug of coffee held at the chest, a sip now and then.
      return (
        <g className="glim__mug">
          <path className="glim__steam" d="M63.5 79Q61.5 76 63.5 73Q65.5 70 63.5 67" />
          <path className="glim__steam" d="M68.5 79Q66.5 76 68.5 73Q70.5 70 68.5 67" />
          <path className="glim__mug-handle" d="M59.6 84.5Q55 84.6 55.2 88.6Q55.4 92.4 59.6 92" />
          <rect className="glim__mug-body" x="59" y="81" width="15" height="15" rx="2.6" />
          <ellipse className="glim__mug-coffee" cx="66.5" cy="81.6" rx="6.6" ry="1.4" />
          <ellipse cx="74.5" cy="91" rx="4.4" ry="4.6" fill={url('ear')} />
        </g>
      );
    case 'thumb':
      // Done: a thumbs-up.
      return (
        <g className="glim__thumb">
          <rect x="66.4" y="76.4" width="4" height="9.5" rx="2" fill={url('ear')} />
          <ellipse cx="71" cy="88" rx="5.6" ry="4.8" fill={url('ear')} />
          <path className="glim__knuckle" d="M70 85.8H75.4M70 88.4H75.8M70 91H75" />
        </g>
      );
    case 'write':
      // A notepad on the desk and a pencil that writes along the line.
      return (
        <g className="glim__task-write">
          <g transform="rotate(-6 46 93)">
            <rect className="glim__paper" x="27" y="84" width="38" height="20" rx="2" />
            <path className="glim__paper-line" d="M31 89.5H58M31 94H61M31 98.5H54" />
          </g>
          <g className="glim__pencil">
            <path className="glim__sleeve" d="M62 90L72 104H84L69 86Z" fill={url('shirt')} />
            <g transform="rotate(-38 52 92)">
              <rect
                className="glim__pencil-body"
                x="52"
                y="90.6"
                width="15"
                height="2.8"
                rx="0.8"
              />
              <path className="glim__pencil-tip" d="M52 90.6L48.6 92L52 93.4Z" />
            </g>
            <ellipse cx="63.5" cy="88" rx="4.4" ry="3.8" fill={url('ear')} />
          </g>
        </g>
      );
    case 'code':
      // A laptop seen from behind; its screen lights the face and the hands type.
      return (
        <g className="glim__task-code">
          <ellipse className="glim__screen-glow" cx="50" cy="66" rx="20" ry="10" />
          <ellipse className="glim__typing" cx="31" cy="94" rx="4.4" ry="3.6" fill={url('ear')} />
          <ellipse className="glim__typing" cx="69" cy="94" rx="4.4" ry="3.6" fill={url('ear')} />
          <rect className="glim__laptop" x="27" y="79" width="46" height="18" rx="2.6" />
          <circle className="glim__laptop-logo" cx="50" cy="88" r="2.2" />
          <rect className="glim__laptop-base" x="21" y="96" width="58" height="5" rx="1.6" />
        </g>
      );
    default:
      return null;
  }
}

const arc = (x: number, sweep: 0 | 1) =>
  `M${x - EYE_RX} ${EYE_Y}A${EYE_RX} ${EYE_RY} 0 0 ${sweep} ${x + EYE_RX} ${EYE_Y}`;

export function Person({
  uid,
  state,
  task = null,
  gazeRef,
}: {
  uid: string;
  state: GlimState;
  task?: GlimTask | null;
  gazeRef: Ref<SVGGElement>;
}): ReactNode {
  const u = (name: string) => `${uid}-${name}`;
  const url = (name: string) => `url(#${u(name)})`;
  const [left, right] = BROWS[state];
  const gestures = gesturesFor(state, task);
  const round = gestures.length > 1;
  // Each gesture is drawn in three layers; in a round, the three parts fade together.
  const layer = (Part: typeof TaskSleeve) =>
    gestures.map((gesture, i) => (
      <g key={gesture} className={round ? `glim__round glim__round--${i}` : undefined}>
        <Part task={gesture} url={url} />
      </g>
    ));
  return (
    <svg className="glim__shape glim__person" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id={u('skin')} cx="0.42" cy="0.32" r="0.75">
          <stop offset="0" stopColor="#f9d0b3" />
          <stop offset="0.5" stopColor="#efb090" />
          <stop offset="0.85" stopColor="#dc9270" />
          <stop offset="1" stopColor="#c67b5b" />
        </radialGradient>
        <radialGradient id={u('ear')} cx="0.45" cy="0.4" r="0.75">
          <stop offset="0" stopColor="#f0b292" />
          <stop offset="1" stopColor="#d48b6a" />
        </radialGradient>
        <linearGradient id={u('neck')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#bf7656" />
          <stop offset="0.6" stopColor="#e3a181" />
          <stop offset="1" stopColor="#e9aa8a" />
        </linearGradient>
        <radialGradient id={u('jaw')} cx="0.5" cy="0.15" r="0.7">
          <stop offset="0" stopColor="#9c5a3e" stopOpacity="0" />
          <stop offset="1" stopColor="#9c5a3e" stopOpacity="0.28" />
        </radialGradient>
        <radialGradient id={u('nose')} cx="0.4" cy="0.32" r="0.75">
          <stop offset="0" stopColor="#f8c8a9" />
          <stop offset="0.6" stopColor="#e9a383" />
          <stop offset="1" stopColor="#cc8261" />
        </radialGradient>
        <radialGradient id={u('hair')} cx="0.38" cy="0.2" r="0.85">
          <stop offset="0" stopColor="#6e4433" />
          <stop offset="0.6" stopColor="#4a2b20" />
          <stop offset="1" stopColor="#2c1811" />
        </radialGradient>
        <linearGradient id={u('quiff')} x1="0.4" y1="0" x2="0.5" y2="1">
          <stop offset="0" stopColor="#7c4e3b" />
          <stop offset="0.55" stopColor="#573325" />
          <stop offset="1" stopColor="#331d15" />
        </linearGradient>
        <linearGradient id={u('brow')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5a3526" />
          <stop offset="1" stopColor="#2e1911" />
        </linearGradient>
        <radialGradient id={u('white')} cx="0.38" cy="0.32" r="0.8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.65" stopColor="#f6f0ee" />
          <stop offset="1" stopColor="#dccbc6" />
        </radialGradient>
        <radialGradient id={u('iris')} cx="0.45" cy="0.6" r="0.6">
          <stop offset="0" stopColor="#8f5838" />
          <stop offset="0.7" stopColor="#4a2516" />
          <stop offset="1" stopColor="#21100a" />
        </radialGradient>
        <radialGradient id={u('lid')} cx="0.45" cy="0.2" r="0.9">
          <stop offset="0" stopColor="#f2b898" />
          <stop offset="1" stopColor="#dc9472" />
        </radialGradient>
        <radialGradient id={u('blush')}>
          <stop offset="0" stopColor="#ee8577" stopOpacity="0.5" />
          <stop offset="1" stopColor="#ee8577" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={u('shine')}>
          <stop offset="0" stopColor="#fff" stopOpacity="0.42" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={u('shirt')} cx="0.35" cy="0.05" r="1.05">
          <stop offset="0" className="glim__shirt-hi" />
          <stop offset="0.55" className="glim__shirt-mid" />
          <stop offset="1" className="glim__shirt-lo" />
        </radialGradient>
        <linearGradient id={u('collar')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="glim__shirt-hi" />
          <stop offset="1" className="glim__shirt-mid" />
        </linearGradient>
        <clipPath id={u('head-clip')}>
          <path d={HEAD} />
        </clipPath>
        <clipPath id={u('eyes-clip')}>
          {EYE_X.map((x) => (
            <ellipse key={x} cx={x} cy={EYE_Y} rx={EYE_RX} ry={EYE_RY} />
          ))}
        </clipPath>
      </defs>

      {/* Body: neck and T-shirt. */}
      <path d={NECK} fill={url('neck')} />
      <g transform="translate(0 4)">
        <path className="glim__person-shirt" d={PERSON_SHIRT} fill={url('shirt')} />
        <path className="glim__person-fold" d="M24 90Q27.5 95 26.5 100M76 90Q72.5 95 73.5 100" />
        <path className="glim__person-collar" d={COLLAR} fill={url('collar')} />
        <path className="glim__person-neckline" d="M35 80Q50 87.5 65 80" />
      </g>
      {layer(TaskSleeve)}

      {/* Head: tilts and nods as one piece, from the neck. */}
      <g className="glim__head">
        {[1, -1].map((side) => (
          <g key={side} transform={side === 1 ? undefined : 'matrix(-1 0 0 1 100 0)'}>
            <path d={EAR} fill={url('ear')} />
            <path d={EAR_FOLD} className="glim__ear-fold" />
          </g>
        ))}
        <ellipse cx="50" cy="77" rx="10" ry="3.5" fill="#9c5a3e" opacity="0.3" />

        <path d={HEAD} fill={url('skin')} />
        <g clipPath={url('head-clip')}>
          <ellipse cx="50" cy="78" rx="38" ry="20" fill={url('jaw')} />
        </g>
        <ellipse cx="41" cy="25" rx="15" ry="7.5" fill={url('shine')} />
        <ellipse cx="29" cy="55" rx="8.5" ry="6" fill={url('blush')} />
        <ellipse cx="71" cy="55" rx="8.5" ry="6" fill={url('blush')} />

        {/* Eyes: sockets, eyeballs, irises (moved by the gaze engine) and lids. */}
        {EYE_X.map((x) => (
          <ellipse
            key={x}
            cx={x}
            cy={EYE_Y - 0.4}
            rx={EYE_RX + 1.4}
            ry={EYE_RY + 1.2}
            fill="#c47c5c"
            opacity="0.32"
          />
        ))}
        <g clipPath={url('eyes-clip')}>
          {EYE_X.map((x) => (
            <ellipse key={x} cx={x} cy={EYE_Y} rx={EYE_RX} ry={EYE_RY} fill={url('white')} />
          ))}
          <g transform={`scale(${GAZE_SCALE})`}>
            <g ref={gazeRef} className="glim__gaze">
              <g transform={`scale(${1 / GAZE_SCALE})`}>
                {EYE_X.map((x) => (
                  <g key={x}>
                    <circle cx={x} cy={EYE_Y + 0.3} r="4.7" fill={url('iris')} />
                    <circle cx={x} cy={EYE_Y + 0.4} r="2.5" fill="#120806" />
                    <circle cx={x + 1.6} cy={EYE_Y - 1.4} r="1.15" fill="#fff" />
                    <circle cx={x - 1.3} cy={EYE_Y + 1.9} r="0.5" fill="#fff" opacity="0.6" />
                  </g>
                ))}
              </g>
            </g>
          </g>
          {EYE_X.map((x) => (
            <ellipse
              key={x}
              cx={x}
              cy={EYE_Y - EYE_RY}
              rx={EYE_RX + 0.5}
              ry="2.6"
              fill="#7a3f28"
              opacity="0.16"
            />
          ))}
          {EYE_X.map((x) => (
            <g key={x} className="glim__lid">
              <ellipse cx={x} cy={EYE_Y} rx={EYE_RX + 0.3} ry={EYE_RY + 0.3} fill={url('lid')} />
              <path className="glim__lid-line" d={arc(x, 0)} />
            </g>
          ))}
        </g>
        {EYE_X.map((x) => (
          <path key={x} className="glim__eye-rim" d={arc(x, 1)} />
        ))}

        {/* Nose: a round clay ball. */}
        <path className="glim__nose-bridge" d="M47.4 45Q46.4 48.5 45.8 50.5" />
        <ellipse cx="50" cy="51.5" rx="6.5" ry="5.5" fill={url('nose')} />
        <ellipse cx="47.3" cy="55.7" rx="1.4" ry="0.7" fill="#a35a40" opacity="0.35" />
        <ellipse cx="52.7" cy="55.7" rx="1.4" ry="0.7" fill="#a35a40" opacity="0.35" />
        <ellipse cx="48" cy="49.4" rx="2" ry="1.3" fill="#fff" opacity="0.5" />

        {/* Mouth for the state, and the yawn that only shows when tired. */}
        <g transform="translate(0 1.2)">
          <Mouth state={state} />
        </g>
        <g className="glim__yawn">
          <ellipse className="glim__mouth-in" cx="50" cy="62.7" rx="3.6" ry="4.6" />
          <ellipse className="glim__tongue" cx="50" cy="65.4" rx="2.1" ry="1.3" />
        </g>

        {/* Hair: its shadow on the forehead, then the mass, grooves and one soft shine. */}
        <g clipPath={url('head-clip')}>
          <path d={HAIR_SHADOW} fill="#a4593d" opacity="0.28" />
        </g>
        <path d={HAIR} fill={url('hair')} />
        <path d={HAIR_QUIFF} fill={url('quiff')} />
        {HAIR_GROOVES.map((d) => (
          <path key={d} className="glim__hair-groove" d={d} />
        ))}
        <path className="glim__hair-shine" d={HAIR_SHINE} />

        {/* Brows go over the fringe: thick clay rolls that carry the expression. */}
        <g transform="translate(0 1)">
          <path className="glim__brow" d={left} stroke={url('brow')} />
          <path className="glim__brow" d={right} stroke={url('brow')} />
        </g>
        {layer(TaskAtHead)}
      </g>
      {layer(TaskInFront)}
    </svg>
  );
}

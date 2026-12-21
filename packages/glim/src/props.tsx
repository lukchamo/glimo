// Gestures for the characters without arms (glim, star, lighthouse): the same tasks and
// ambient gestures as the person (person.tsx, gesturesFor), held by two floating gloves,
// the cartoon way. Drawn in the same 100 × 100 box as the body, away from the eyes, which
// keep carrying the state. Motion lives in glim.css and reuses the person's keyframes; with
// motion off each prop still tells the task on its own.

import type { GlimState } from '@glimo/spec';
import type { ReactNode } from 'react';
import { type Gesture, gesturesFor } from './person.js';
import type { GlimTask } from './tasks.js';

/**
 * A floating glove: a round palm and a thumb, drawn around (0, 0) and placed at x, y, turned
 * by `turn` degrees. Children (fingers) are drawn in the glove's own coordinates.
 */
function Glove({
  x,
  y,
  turn = 0,
  children,
}: {
  x: number;
  y: number;
  turn?: number;
  children?: ReactNode;
}): ReactNode {
  return (
    <g className="glim__glove" transform={`translate(${x} ${y}) rotate(${turn}) scale(1.4)`}>
      {children}
      <ellipse cx="-4" cy="-1.5" rx="1.9" ry="3" transform="rotate(-30 -4 -1.5)" />
      <ellipse cx="0" cy="0" rx="4.8" ry="4.4" />
      <path className="glim__glove-cuff" d="M-3.6 3.4Q0 5.6 3.6 3.4" />
    </g>
  );
}

function Prop({ gesture }: { gesture: Gesture }): ReactNode {
  switch (gesture) {
    case 'coffee':
      // Free: a mug at its side, a sip now and then.
      return (
        <g className="glim__prop-mug">
          <path className="glim__steam" d="M82 70Q80 67 82 64Q84 61 82 58" />
          <path className="glim__steam" d="M87 70Q85 67 87 64Q89 61 87 58" />
          <path className="glim__mug-handle" d="M78.6 76Q74.5 76 74.6 79.6Q74.8 83 78.6 82.6" />
          <rect className="glim__mug-body" x="78" y="72" width="14" height="14" rx="2.6" />
          <ellipse className="glim__mug-coffee" cx="85" cy="72.6" rx="6" ry="1.3" />
          <Glove x={93} y={82} turn={-20} />
        </g>
      );
    case 'wave':
      // Waiting for you: a glove raised high, saying hello.
      return (
        <g className="glim__prop-hello">
          <Glove x={90} y={50} turn={-15}>
            {[
              [-2.5, -6.5, -14],
              [0.5, -7.4, -4],
              [3.4, -6.4, 8],
            ].map(([x, y, turn]) => (
              <ellipse
                key={x}
                cx={x}
                cy={y}
                rx="1.4"
                ry="3.2"
                transform={`rotate(${turn} ${x} ${y})`}
              />
            ))}
          </Glove>
        </g>
      );
    case 'thumb':
      // Done: a thumbs-up beside it.
      return (
        <g className="glim__prop-thumb">
          <Glove x={90} y={76}>
            <rect className="glim__glove-finger" x="-3" y="-11" width="4" height="9" rx="2" />
          </Glove>
        </g>
      );
    case 'scratch':
      // Stuck: a glove on top of its head, scratching.
      return (
        <g className="glim__prop-scratch">
          <Glove x={60} y={21} turn={150} />
        </g>
      );
    case 'think':
      // Working out an answer: a glove under the chin, tapping.
      return (
        <g className="glim__prop-think">
          <Glove x={72} y={70} turn={-25} />
        </g>
      );
    case 'search':
      // Looking something up: a magnifier held out to the side.
      return (
        <g className="glim__prop-lens">
          <path className="glim__lens-handle" d="M91 58L96 66" />
          <circle className="glim__lens-glass" cx="86" cy="50" r="8" />
          <path className="glim__lens-glint" d="M81 47.5Q82 44 85.4 43.2" />
          <Glove x={96} y={70} turn={-30} />
        </g>
      );
    case 'call':
      // On a call: a phone held up at its side.
      return (
        <g className="glim__prop-phone">
          <rect
            className="glim__phone-body"
            x="85"
            y="34"
            width="7"
            height="16"
            rx="2"
            transform="rotate(12 88.5 42)"
          />
          <Glove x={88} y={54} />
          <path className="glim__wave" d="M96 38Q98 41.5 96 45" />
          <path className="glim__wave" d="M99 36Q102 41.5 99 47" />
        </g>
      );
    case 'write':
      // Writing: a notepad in front and a pencil that runs along the line.
      return (
        <g className="glim__prop-write">
          <g transform="rotate(-5 46 92)">
            <rect className="glim__paper" x="24" y="84" width="40" height="16" rx="2" />
            <path className="glim__paper-line" d="M28 89H58M28 93.5H61M28 98H52" />
          </g>
          <g className="glim__prop-pencil">
            <g transform="rotate(-38 50 90)">
              <rect
                className="glim__pencil-body"
                x="50"
                y="88.6"
                width="15"
                height="2.8"
                rx="0.8"
              />
              <path className="glim__pencil-tip" d="M50 88.6L46.6 90L50 91.4Z" />
            </g>
            <Glove x={60} y={84} turn={-20} />
          </g>
        </g>
      );
    case 'code':
      // Writing code: a laptop in front, its screen lighting the face, both gloves typing.
      return (
        <g className="glim__prop-code">
          <ellipse className="glim__screen-glow" cx="47" cy="62" rx="18" ry="10" />
          <rect className="glim__laptop" x="31" y="85" width="32" height="12" rx="2.2" />
          <circle className="glim__laptop-logo" cx="47" cy="91" r="1.8" />
          <rect className="glim__laptop-base" x="26" y="96" width="42" height="4.5" rx="1.4" />
          <g className="glim__prop-typing">
            <Glove x={28} y={95} turn={20} />
          </g>
          <g className="glim__prop-typing">
            <Glove x={66} y={95} turn={-20} />
          </g>
        </g>
      );
    default:
      return null;
  }
}

/** The props layer, on top of the body; nothing at all when the state has no gesture. */
export function Props({ state, task }: { state: GlimState; task: GlimTask | null }): ReactNode {
  const gestures = gesturesFor(state, task);
  if (gestures.length === 0) return null;
  const round = gestures.length > 1;
  return (
    <svg className="glim__props" viewBox="0 0 100 100" aria-hidden="true">
      {gestures.map((gesture, i) => (
        <g key={gesture} className={round ? `glim__round glim__round--${i}` : undefined}>
          <Prop gesture={gesture} />
        </g>
      ))}
    </svg>
  );
}

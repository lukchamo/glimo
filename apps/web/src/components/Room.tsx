// The room: every connected AI works at one bench. Their characters, words and connections
// come from the selected character and live status; nothing in the scene is staged.

import {
  AVATARS,
  type Avatar,
  hash,
  type Reaction,
  reactionBetween,
  taskFromStatus,
} from '@glimo/glim';
import { type GlimoStatus, STATE_LABEL } from '@glimo/spec';
import { useEffect, useRef, useState } from 'react';
import type { Character as Pick } from '../lib/characters';
import { TOOL_GESTURE_GAP_MS } from '../lib/gestureTiming';
import { useCopy, useLocale } from '../lib/i18n';
import { motionOff } from '../lib/motion';
import { Character } from './Character';
import { PASTIMES, type Pastime } from './RiveCharacter';

const SEATS = 8;
const FRONT_SIZE = 96;
const BACK_SIZE = 76;
const PASTIME_GAP_MS = [25_000, 60_000] as const;

export function roomGesture(
  before: GlimoStatus | undefined,
  now: GlimoStatus,
  sinceLastTool: number,
): Reaction | null {
  if (!before || before.agent.id !== now.agent.id) return null;
  if (before.state !== now.state) {
    if (now.state === 'done') return 'cheer';
    if (now.state === 'waiting' || now.state === 'blocked') return 'talk';
    if (before.state === 'sleeping') return 'nod';
  }
  const kind = reactionBetween(before, now);
  if (kind === 'tool' && sinceLastTool < TOOL_GESTURE_GAP_MS) return null;
  return kind;
}

export type RoomCharacters = { claude?: Pick; codex?: Pick };

/** Positions in the front-facing workshop. The second row sits higher and between seats. */
export function seatsFor(count: number): { x: number; y: number }[] {
  const front = Math.min(count, 4);
  const back = Math.max(0, count - 4);
  const across = (length: number, inset: number) =>
    Array.from({ length }, (_, index) => inset + ((100 - inset * 2) * (index + 0.5)) / length);
  return [
    ...across(front, 10).map((x) => ({ x, y: 59 })),
    ...across(back, 16).map((x, index) => ({ x: x + (index % 2 ? 1 : -1), y: 31 })),
  ];
}

/** A known desktop AI follows its turntable choice; other sessions keep their stable fallback. */
export function characterFor(id: string, characters: RoomCharacters): Pick {
  if (id.startsWith('cc-') && characters.claude) return characters.claude;
  if (id.startsWith('cx-') && characters.codex) return characters.codex;
  // The fallback roster uses the same public avatar names as Character's choices.
  return avatarFor(id);
}

/** Each non-desktop session keeps the character it has always used. */
export function avatarFor(id: string): Avatar {
  return AVATARS[hash(id) % AVATARS.length] ?? 'glim';
}

/** Who has news: the one that changed last. */
export function speakerOf(agents: readonly GlimoStatus[]): string | null {
  let best: GlimoStatus | null = null;
  for (const agent of agents) {
    if (!best || Date.parse(agent.updatedAt) > Date.parse(best.updatedAt)) best = agent;
  }
  return agents.length > 1 && best ? best.agent.id : null;
}

/** How far a character turns toward the speaker: at most 8 degrees. */
export function leanToward(from: number, to: number): number {
  return Math.max(-8, Math.min(8, Math.round((to - from) * 0.3)));
}

function useReactions(
  agents: readonly GlimoStatus[],
  motionOffNow: boolean,
): Map<string, { kind: Reaction | Pastime; id: number }> {
  const previous = useRef(new Map<string, GlimoStatus>());
  const lastTool = useRef(new Map<string, number>());
  const [reactions, setReactions] = useState(
    new Map<string, { kind: Reaction | Pastime; id: number }>(),
  );
  useEffect(() => {
    const next = new Map<string, GlimoStatus>();
    const found: [string, Reaction][] = [];
    for (const agent of agents) {
      const id = agent.agent.id;
      next.set(id, agent);
      const kind = roomGesture(
        previous.current.get(id),
        agent,
        Date.now() - (lastTool.current.get(id) ?? Number.NEGATIVE_INFINITY),
      );
      if (kind) found.push([agent.agent.id, kind]);
      if (kind === 'tool') lastTool.current.set(id, Date.now());
    }
    for (const id of previous.current.keys()) if (!next.has(id)) lastTool.current.delete(id);
    const finishers = new Set(found.filter(([, kind]) => kind === 'cheer').map(([id]) => id));
    if (finishers.size)
      for (const agent of agents) {
        if (!finishers.has(agent.agent.id) && agent.state !== 'sleeping')
          found.push([agent.agent.id, 'nod']);
      }
    previous.current = next;
    if (found.length === 0 || motionOffNow) return;
    setReactions((current) => {
      const updated = new Map(current);
      for (const [id, kind] of found) updated.set(id, { kind, id: Date.now() });
      return updated;
    });
  }, [agents, motionOffNow]);
  // Keyed by who rests, not by the list: a status from another agent must not restart the
  // timers, or a busy room would never stretch.
  const resting = agents
    .filter((agent) => agent.state === 'idle' || agent.reason === 'background')
    .map((agent) => agent.agent.id)
    .join('|');
  useEffect(() => {
    if (motionOffNow || !resting) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const id of resting.split('|')) {
      const play = () => {
        setReactions((current) => {
          const next = new Map(current);
          const kind = PASTIMES[Math.floor(Math.random() * PASTIMES.length)];
          if (kind) next.set(id, { kind, id: Date.now() });
          return next;
        });
        const delay = PASTIME_GAP_MS[0] + Math.random() * (PASTIME_GAP_MS[1] - PASTIME_GAP_MS[0]);
        timers.push(setTimeout(play, delay));
      };
      const delay = PASTIME_GAP_MS[0] + Math.random() * (PASTIME_GAP_MS[1] - PASTIME_GAP_MS[0]);
      timers.push(setTimeout(play, delay));
    }
    return () => timers.forEach(clearTimeout);
  }, [resting, motionOffNow]);
  return reactions;
}

function useMotionOff(): boolean {
  const [off, setOff] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setOff(motionOff());
    update();
    query.addEventListener('change', update);
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-glim-motion'],
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ['data-glim-motion'] });
    return () => {
      query.removeEventListener('change', update);
      observer.disconnect();
    };
  }, []);
  return off;
}

export function Room({
  agents,
  characters = {},
}: {
  agents: readonly GlimoStatus[];
  characters?: RoomCharacters;
}) {
  const copy = useCopy();
  const locale = useLocale();
  const motionOffNow = useMotionOff();
  const seated = [...agents].sort((a, b) => a.agent.id.localeCompare(b.agent.id)).slice(0, SEATS);
  const knownSeats = useRef(new Map<string, number | undefined>());
  const seatsStarted = useRef(false);
  const arrivingSeats = new Set<string>();
  const presentSeatIds = new Set<string>();
  const arrivalNow = Date.now();
  for (const agent of seated) {
    const id = agent.agent.id;
    presentSeatIds.add(id);
    if (!knownSeats.current.has(id))
      knownSeats.current.set(id, seatsStarted.current ? arrivalNow : undefined);
    const arrivedAt = knownSeats.current.get(id);
    if (arrivedAt !== undefined && arrivalNow - arrivedAt < 600) arrivingSeats.add(id);
  }
  for (const id of knownSeats.current.keys())
    if (!presentSeatIds.has(id)) knownSeats.current.delete(id);
  if (seated.length > 0) seatsStarted.current = true;
  const seats = seatsFor(seated.length);
  const at = new Map(seated.map((agent, index) => [agent.agent.id, seats[index]]));
  const speaker = speakerOf(seated);
  const speakerSeat = speaker ? at.get(speaker) : undefined;
  const reactions = useReactions(seated, motionOffNow);
  const lines: { key: string; from: { x: number; y: number }; to: { x: number; y: number } }[] = [];
  for (const agent of seated) {
    for (const other of agent.talkingTo ?? []) {
      const from = at.get(agent.agent.id);
      const to = at.get(other);
      const key = [agent.agent.id, other].sort().join('|');
      if (from && to && !lines.some((line) => line.key === key)) lines.push({ key, from, to });
    }
  }

  return (
    <div className="room" data-motion-off={motionOffNow || undefined}>
      <div className="room__floor" aria-hidden="true">
        <div className="room__table" />
        {lines.length > 0 && (
          <svg
            className="room__lines"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {lines.map(({ key, from, to }) => {
              const middle = (from.x + to.x) / 2;
              const rise = Math.min(from.y, to.y) - 13;
              return (
                <path key={key} d={`M ${from.x} ${from.y} Q ${middle} ${rise} ${to.x} ${to.y}`} />
              );
            })}
          </svg>
        )}
      </div>
      <ul className="room__seats">
        {seated.map((agent, index) => {
          const seat = at.get(agent.agent.id) ?? { x: 50, y: 50 };
          const back = seated.length > 4 && index >= 4;
          const speaking = agent.agent.id === speaker;
          const lean = speakerSeat && !speaking ? leanToward(seat.x, speakerSeat.x) : 0;
          const needsPerson = agent.state === 'waiting' || agent.state === 'blocked';
          const helper = agent.talkingTo?.some((lead) => agent.agent.id.startsWith(`${lead}-s`));
          return (
            <li
              key={agent.agent.id}
              className="room__seat"
              data-speaking={speaking || undefined}
              data-back={back || undefined}
              data-needs-person={needsPerson || undefined}
              data-arrival={arrivingSeats.has(agent.agent.id) || undefined}
              style={{
                left: `${seat.x}%`,
                top: `${seat.y}%`,
                zIndex: back ? 1 : 2,
                ['--seat-width' as string]: `${78 / (back ? Math.max(1, seated.length - 4) : Math.min(4, seated.length))}%`,
              }}
            >
              {speaking && agent.say && <p className="room__say">{agent.say}</p>}
              <div
                className="room__step"
                style={{
                  ['--step' as string]: needsPerson ? '8px' : '0px',
                  // A subagent (its leader's id plus "-s…", claude-hook.mjs) is its helper: smaller,
                  // shrunk from its feet so it stays on the bench.
                  ['--forward-scale' as string]: (needsPerson ? 1.06 : 1) * (helper ? 0.72 : 1),
                }}
              >
                <div className="room__character" style={{ ['--lean' as string]: `${lean}deg` }}>
                  <Character
                    state={agent.state}
                    avatar={characterFor(agent.agent.id, characters)}
                    task={taskFromStatus(agent)}
                    size={back ? BACK_SIZE : FRONT_SIZE}
                    seed={agent.agent.id}
                    reaction={reactions.get(agent.agent.id)}
                    alive={!motionOffNow}
                  />
                </div>
              </div>
              <span className="room__name">{agent.agent.name}</span>
              <span className="room__word">{STATE_LABEL[locale][agent.state]}</span>
            </li>
          );
        })}
      </ul>
      {seated.length === 1 && <p className="room__hint">{copy.desk.roomAlone}</p>}
    </div>
  );
}

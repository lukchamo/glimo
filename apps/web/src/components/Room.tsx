// The room: every connected AI around one table. What they do there is their real status:
// the one with news (the latest to change) speaks, and the others turn to look at it; an
// AI that says it is talking to another (`talkingTo`) is joined to it by a line; and each
// one reacts only to what happened to it (reactions.ts). Nothing here is staged.

import {
  AVATARS,
  type Avatar,
  Glim,
  hash,
  type Reaction,
  reactionBetween,
  taskFromStatus,
} from '@glimo/glim';
import { type GlimoStatus, STATE_LABEL } from '@glimo/spec';
import { useEffect, useRef, useState } from 'react';
import { useCopy, useLocale } from '../lib/i18n';

/** More than this and the table is full: the rest stay in the list above. */
const SEATS = 8;
const GLIM = 58;

/** Seats around an oval table, the first in front, in percent of the room. */
export function seatsFor(count: number): { x: number; y: number }[] {
  if (count === 1) return [{ x: 50, y: 70 }];
  return Array.from({ length: count }, (_, index) => {
    const angle = Math.PI / 2 + (2 * Math.PI * index) / count;
    return {
      x: Math.round((50 + 35 * Math.cos(angle)) * 10) / 10,
      y: Math.round((52 + 31 * Math.sin(angle)) * 10) / 10,
    };
  });
}

/** Each AI keeps the same character in the room, picked from its id, so they tell apart. */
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

/** How far a glim leans toward the one speaking: a slight turn, never past 8 degrees. */
export function leanToward(from: number, to: number): number {
  return Math.max(-8, Math.min(8, Math.round((to - from) * 0.3)));
}

/** Each agent's reaction to its own last change, with a new id each time so it plays once. */
function useReactions(agents: readonly GlimoStatus[]): Map<string, { kind: Reaction; id: number }> {
  const previous = useRef(new Map<string, GlimoStatus>());
  const [reactions, setReactions] = useState(new Map<string, { kind: Reaction; id: number }>());
  useEffect(() => {
    const next = new Map<string, GlimoStatus>();
    const found: [string, Reaction][] = [];
    for (const agent of agents) {
      next.set(agent.agent.id, agent);
      const kind = reactionBetween(previous.current.get(agent.agent.id), agent);
      if (kind) found.push([agent.agent.id, kind]);
    }
    previous.current = next;
    if (found.length === 0) return;
    setReactions((current) => {
      const updated = new Map(current);
      for (const [id, kind] of found) updated.set(id, { kind, id: Date.now() });
      return updated;
    });
  }, [agents]);
  return reactions;
}

export function Room({ agents }: { agents: readonly GlimoStatus[] }) {
  const copy = useCopy();
  const locale = useLocale();
  // Seats never swap: the order is by id, not by who needs you most.
  const seated = [...agents].sort((a, b) => a.agent.id.localeCompare(b.agent.id)).slice(0, SEATS);
  const seats = seatsFor(seated.length);
  const at = new Map(seated.map((agent, index) => [agent.agent.id, seats[index]]));
  const speaker = speakerOf(seated);
  const speakerSeat = speaker ? at.get(speaker) : undefined;
  const reactions = useReactions(seated);
  const nameOf = (id: string) => seated.find((agent) => agent.agent.id === id)?.agent.name ?? id;

  // Lines between AIs that say they are talking to each other, once per pair.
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
    <div className="room">
      <div className="room__floor" aria-hidden="true">
        <div className="room__table" />
        {lines.length > 0 && (
          <svg
            className="room__lines"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {lines.map(({ key, from, to }) => (
              <line key={key} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
            ))}
          </svg>
        )}
      </div>
      <ul className="room__seats">
        {seated.map((agent) => {
          const seat = at.get(agent.agent.id) ?? { x: 50, y: 50 };
          const speaking = agent.agent.id === speaker;
          const lean = speakerSeat && !speaking ? leanToward(seat.x, speakerSeat.x) : 0;
          const partner = agent.talkingTo?.[0];
          return (
            <li
              key={agent.agent.id}
              className="room__seat"
              data-speaking={speaking || undefined}
              style={{ left: `${seat.x}%`, top: `${seat.y}%`, zIndex: Math.round(seat.y) }}
            >
              {speaking && agent.say && <p className="room__say">{agent.say}</p>}
              <div className="room__glim" style={{ ['--lean' as string]: `${lean}deg` }}>
                <Glim
                  state={agent.state}
                  avatar={avatarFor(agent.agent.id)}
                  task={taskFromStatus(agent)}
                  size={GLIM}
                  seed={agent.agent.id}
                  locale={locale}
                  reaction={reactions.get(agent.agent.id)}
                  alt=""
                />
              </div>
              <span className="room__name">{agent.agent.name}</span>
              <span className="room__word">
                {partner ? copy.desk.talkingTo(nameOf(partner)) : STATE_LABEL[locale][agent.state]}
              </span>
            </li>
          );
        })}
      </ul>
      {seated.length === 1 && <p className="room__hint">{copy.desk.roomAlone}</p>}
    </div>
  );
}

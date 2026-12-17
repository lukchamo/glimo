// How much of the AI's plan is left: a little battery with its number beside it, at the
// character's feet. The number always says what the colour says.
import { type Usage, usageLeft, usageTone } from '../lib/usage';

export function UsageBattery({ usage }: { usage: Usage }) {
  const left = usageLeft(usage);
  return (
    <span className="float__battery" data-tone={usageTone(usage)} aria-hidden="true">
      <span className="float__battery-track">
        <span style={{ scale: `${left / 100} 1` }} />
      </span>
      {left}%
    </span>
  );
}

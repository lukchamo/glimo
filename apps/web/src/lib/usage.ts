/** Codex usage display rules. Only the desktop bridge supplies readings. */

export interface Usage {
  used: number;
  resetsAt: number;
}

export type UsageLanguage = 'en' | 'es';
export interface UsageStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const WARNING_KEY = 'glimo:codex-usage-warning';
const RESET_TOLERANCE_MS = 10 * 60 * 1000;
/** Said since the page opened: with storage blocked, it still says it only once. */
let said = 0;

export const usageLeft = ({ used }: Usage): number =>
  Math.max(0, Math.min(100, Math.round(100 - used)));
export const usageStaysVisible = ({ used }: Usage): boolean => used >= 90;
export const usageTone = ({ used }: Usage): 'teal' | 'yellow' | 'red' =>
  used >= 90 ? 'red' : used >= 80 ? 'yellow' : 'teal';

/** Once per reset period, also when storage is blocked. */
export function shouldWarnUsage(usage: Usage, storage?: UsageStorage | null): boolean {
  if (usage.used < 90) return false;
  let previous = said;
  try {
    previous = Number(storage?.getItem(WARNING_KEY)) || said;
  } catch {
    // Blocked: what this page remembers is enough.
  }
  if (Math.abs(previous - usage.resetsAt) <= RESET_TOLERANCE_MS) return false;
  said = usage.resetsAt;
  try {
    storage?.setItem(WARNING_KEY, String(said));
  } catch {
    // Blocked: it may say it again after a reload.
  }
  return true;
}

/** "at 3:40 PM" within the next 24 hours, "on January 14" after that, in the page's language. */
export function usageRenewal(resetsAt: number, language: UsageLanguage, now = Date.now()): string {
  const soon = resetsAt - now <= 24 * 60 * 60 * 1000;
  const when = new Date(resetsAt);
  const text = new Intl.DateTimeFormat(
    language,
    soon ? { hour: 'numeric', minute: '2-digit' } : { month: 'long', day: 'numeric' },
  ).format(when);
  if (language === 'en') return `${soon ? 'at' : 'on'} ${text}`;
  if (!soon) return `el ${text}`;
  return `${when.getHours() === 1 ? 'a la' : 'a las'} ${text}`;
}

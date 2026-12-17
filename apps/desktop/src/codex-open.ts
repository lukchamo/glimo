// Is Codex open? Its hooks only speak once you write to it, so a Codex you just opened did
// not show: it looked as if Glimo had not connected. The app asks the system whether its
// program is running (nothing else about it) and shows it as ready until a real session
// takes over.

import { execFile } from 'node:child_process';

/** The stand-in's id. `cx-` is how the runner names Codex's sessions, so it gets Codex's character. */
export const CODEX_OPEN_ID = 'cx-open';

/** Whether the system's answer names the program. Pure. */
export const namesCodex = (output: string): boolean =>
  /(^|["/\\\s])codex(\.exe)?("|\s|$)/im.test(output);

export function isCodexOpen(platform: NodeJS.Platform = process.platform): Promise<boolean> {
  const [file, args] =
    platform === 'win32'
      ? ['tasklist.exe', ['/FO', 'CSV', '/NH', '/FI', 'IMAGENAME eq codex.exe']]
      : ['ps', ['-axco', 'comm']];
  return new Promise((resolve) => {
    execFile(file as string, args as string[], { timeout: 4000, windowsHide: true }, (error, out) =>
      resolve(!error && namesCodex(String(out))),
    );
  });
}

/**
 * What to do with the stand-in: show it while Codex is open with no session of its own,
 * take it away when Codex closes or a real session speaks for it. Null when all is well. Pure.
 */
export function standIn(open: boolean, agentIds: readonly string[]): 'show' | 'hide' | null {
  const here = agentIds.includes(CODEX_OPEN_ID);
  const real = agentIds.some((id) => id.startsWith('cx-') && id !== CODEX_OPEN_ID);
  const wanted = open && !real;
  if (wanted === here) return null;
  return wanted ? 'show' : 'hide';
}

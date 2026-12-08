// Are you away from your AI? When you are, the character calls you itself: it comes to the
// front and keeps calling until you are back. Asked once per piece of news,
// never in a loop. The name of the app in front is compared here and then forgotten: never
// stored, logged or sent to the page.

import { execFile } from 'node:child_process';

/** No keyboard or mouse for this long and you are away, whatever is on the screen. */
export const IDLE_AWAY_SECONDS = 60;

/** "Claude.exe", "claude" and "Claude" are the same app. */
export const appName = (name: string): string =>
  name
    .trim()
    .toLowerCase()
    .replace(/\.(exe|app)$/, '');

/**
 * Away when you have not touched the computer for a while, or when the app in front is not
 * one where the AI lives (`watch`, from the settings). When the app in front cannot be
 * known, only the first rule counts.
 */
export function isAway(
  front: string | null,
  idleSeconds: number,
  watch: readonly string[],
): boolean {
  if (idleSeconds >= IDLE_AWAY_SECONDS) return true;
  if (front === null) return false;
  const name = appName(front);
  return name !== '' && !watch.some((app) => appName(app) === name);
}

// Windows: ask the system which window is in front and which program owns it.
const WINDOWS_SCRIPT = [
  "Add-Type -Name W -Namespace G -MemberDefinition '",
  '[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();',
  '[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint p);',
  "'",
  '$p = 0',
  '[void][G.W]::GetWindowThreadProcessId([G.W]::GetForegroundWindow(), [ref]$p)',
  '(Get-Process -Id $p).ProcessName',
].join('\n');

const MAC_SCRIPT =
  'tell application "System Events" to get name of first application process whose frontmost is true';

/** The name of the program in front, or null when this system cannot say. */
export function frontApp(platform: NodeJS.Platform = process.platform): Promise<string | null> {
  const command =
    platform === 'win32'
      ? {
          file: 'powershell.exe',
          args: [
            '-NoProfile',
            '-NonInteractive',
            '-EncodedCommand',
            Buffer.from(WINDOWS_SCRIPT, 'utf16le').toString('base64'),
          ],
        }
      : platform === 'darwin'
        ? { file: 'osascript', args: ['-e', MAC_SCRIPT] }
        : null;
  if (!command) return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile(command.file, command.args, { timeout: 4000, windowsHide: true }, (error, stdout) => {
      const name = String(stdout).trim().split(/\r?\n/)[0] ?? '';
      resolve(error || !name ? null : name);
    });
  });
}

// Are you away from your AI? When you are, the character calls you itself: it comes to the
// front and keeps calling until you are back. Asked once per piece of news,
// never in a loop. The name of the app in front is compared here and then forgotten: never
// stored, logged or sent to the page.

import { execFile, spawn } from 'node:child_process';

/**
 * No keyboard or mouse for this long and you are away, even with your AI in front. Long
 * enough for watching it work or reading a long answer without touching anything; short
 * enough to call you when you really left the computer.
 */
export const IDLE_AWAY_SECONDS = 5 * 60;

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

// The same question, asked every second by one PowerShell that stays open while the
// character calls you (starting PowerShell each time would cost far more).
const WINDOWS_WATCH = [
  ...WINDOWS_SCRIPT.split('\n').slice(0, 4),
  'while ($true) {',
  '$p = 0',
  '[void][G.W]::GetWindowThreadProcessId([G.W]::GetForegroundWindow(), [ref]$p)',
  '[Console]::Out.WriteLine((Get-Process -Id $p).ProcessName)',
  '[Console]::Out.Flush()',
  'Start-Sleep -Milliseconds 1000',
  '}',
].join('\n');

// Only a boolean leaves PowerShell: no titles or other window details are read or logged.
const WINDOWS_FULLSCREEN_WATCH = [
  "Add-Type -Name F -Namespace G -MemberDefinition '",
  '[StructLayout(LayoutKind.Sequential)] public struct R { public int L; public int T; public int Right; public int B; }',
  '[StructLayout(LayoutKind.Sequential, CharSet=CharSet.Auto)] public struct M { public int S; public R Monitor; public R Work; public uint Flags; }',
  '[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();',
  '[DllImport("user32.dll")] public static extern bool GetWindowRect(System.IntPtr h, out R r);',
  '[DllImport("user32.dll")] public static extern System.IntPtr MonitorFromWindow(System.IntPtr h, uint flags);',
  '[DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern bool GetMonitorInfo(System.IntPtr h, ref M m);',
  '[DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern int GetClassName(System.IntPtr h, System.Text.StringBuilder s, int n);',
  '[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint p);',
  "'",
  '$self = [uint32]__GLIMO_PID__',
  'while ($true) {',
  "$h = [G.F]::GetForegroundWindow(); $r = New-Object 'G.F+R'; $m = New-Object 'G.F+M'; $m.S = [System.Runtime.InteropServices.Marshal]::SizeOf($m)",
  '$class = New-Object System.Text.StringBuilder 128; [void][G.F]::GetClassName($h, $class, $class.Capacity)',
  '$p = 0; [void][G.F]::GetWindowThreadProcessId($h, [ref]$p)',
  '$full = $false',
  'if ($p -ne $self -and $class.ToString() -notin @("Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd") -and [G.F]::GetWindowRect($h, [ref]$r)) {',
  '$monitor = [G.F]::MonitorFromWindow($h, 2)',
  'if ($monitor -ne [IntPtr]::Zero -and [G.F]::GetMonitorInfo($monitor, [ref]$m)) { $full = $r.L -eq $m.Monitor.L -and $r.T -eq $m.Monitor.T -and $r.Right -eq $m.Monitor.Right -and $r.B -eq $m.Monitor.B }',
  '}',
  '[Console]::Out.WriteLine([int]$full); [Console]::Out.Flush(); Start-Sleep -Milliseconds 1500',
  '}',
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

/** How often the Mac is asked, while the character calls you. */
const WATCH_EVERY_MS = 1500;

/**
 * While the character calls you: tells `onFront` the program in front about once a second,
 * until the returned function is called. Used only while calling, and stopped as soon as you
 * are back, so it never runs on its own. Nothing happens where the system cannot say.
 */
export function watchFront(
  onFront: (name: string) => void,
  platform: NodeJS.Platform = process.platform,
): () => void {
  if (platform === 'win32') {
    const child = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
        Buffer.from(WINDOWS_WATCH, 'utf16le').toString('base64'),
      ],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
    );
    let rest = '';
    child.stdout.on('data', (chunk: Buffer) => {
      const lines = (rest + chunk.toString()).split(/\r?\n/);
      rest = lines.pop() ?? '';
      for (const line of lines) if (line.trim()) onFront(line.trim());
    });
    child.on('error', () => {});
    return () => child.kill();
  }
  if (platform === 'darwin') {
    const timer = setInterval(() => {
      void frontApp(platform).then((name) => name && onFront(name));
    }, WATCH_EVERY_MS);
    return () => clearInterval(timer);
  }
  return () => {};
}

/** True only on the transition from a full-screen app to ordinary windows. */
export function fullscreenEnded(wasFullscreen: boolean, isFullscreen: boolean): boolean {
  return wasFullscreen && !isFullscreen;
}

/** Watches the foreground window's monitor bounds with one quiet PowerShell process. */
export function watchFullscreen(
  onFullscreen: (fullscreen: boolean) => void,
  platform: NodeJS.Platform = process.platform,
): () => void {
  if (platform !== 'win32') return () => {};
  const child = spawn(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      Buffer.from(
        WINDOWS_FULLSCREEN_WATCH.replace('__GLIMO_PID__', String(process.pid)),
        'utf16le',
      ).toString('base64'),
    ],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
  );
  let rest = '';
  child.stdout.on('data', (chunk: Buffer) => {
    const lines = (rest + chunk.toString()).split(/\r?\n/);
    rest = lines.pop() ?? '';
    for (const line of lines) {
      if (line.trim() === '0') onFullscreen(false);
      else if (line.trim() === '1') onFullscreen(true);
    }
  });
  child.on('error', () => {});
  return () => child.kill();
}

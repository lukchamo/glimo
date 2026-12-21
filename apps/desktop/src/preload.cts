// The only things the page gets from the desktop app: three messages to move the window
// while you drag the character, one to say whether the mouse is over the character (the
// see-through room around it lets clicks through), one to take a little walk (the app
// answers how far), one to announce news ("done", "it needs you"), and one to ask how much
// of Codex's plan is used (a percentage and when it renews). To news the app answers only
// yes or no: whether you are away, so the character should call you; and later, once,
// "back" when you return to your AI.
// Nothing else goes back to the page and nothing else is exposed.
// CommonJS (.cts) because sandboxed preload scripts cannot be ES modules.

import electron = require('electron');

const { contextBridge, ipcRenderer } = electron;

contextBridge.exposeInMainWorld('glimoDesktop', {
  dragStart: () => ipcRenderer.send('glimo:drag', 'start'),
  dragMove: () => ipcRenderer.send('glimo:drag', 'move'),
  dragEnd: () => ipcRenderer.send('glimo:drag', 'end'),
  solid: (on: boolean) => ipcRenderer.send('glimo:solid', on === true),
  stroll: (): Promise<number> =>
    ipcRenderer.invoke('glimo:stroll').then((dx: unknown) => (typeof dx === 'number' ? dx : 0)),
  announce: (): Promise<boolean> =>
    ipcRenderer.invoke('glimo:announce').then((away: unknown) => away === true),
  usage: (): Promise<{ used: number; resetsAt: number } | null> =>
    ipcRenderer.invoke('glimo:usage').then((value: unknown) => {
      if (!value || typeof value !== 'object') return null;
      const reading = value as Record<string, unknown>;
      return typeof reading.used === 'number' &&
        Number.isFinite(reading.used) &&
        reading.used >= 0 &&
        reading.used <= 100 &&
        typeof reading.resetsAt === 'number' &&
        Number.isFinite(reading.resetsAt)
        ? { used: reading.used, resetsAt: reading.resetsAt }
        : null;
    }),
  // Another character picked: the page swaps it in place, with no reload (no white flash).
  onAvatar: (listener: (avatar: string) => void): (() => void) => {
    const handler = (_event: unknown, avatar: unknown) => {
      if (typeof avatar === 'string') listener(avatar);
    };
    ipcRenderer.on('glimo:avatar', handler);
    return () => ipcRenderer.off('glimo:avatar', handler);
  },
  onBack: (listener: () => void): (() => void) => {
    const handler = () => listener();
    ipcRenderer.on('glimo:back', handler);
    return () => ipcRenderer.off('glimo:back', handler);
  },
});

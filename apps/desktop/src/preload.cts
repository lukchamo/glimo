// The only things the page gets from the desktop app: three messages to move the window
// while you drag the character, one to take a little walk (the app answers how far), and
// one to announce news ("done", "it needs you"). The app
// answers only yes or no: whether you are away, so the character should call you; and
// later, once, "back" when you return to your AI.
// Nothing else goes back to the page and nothing else is exposed.
// CommonJS (.cts) because sandboxed preload scripts cannot be ES modules.

import electron = require('electron');

const { contextBridge, ipcRenderer } = electron;

contextBridge.exposeInMainWorld('glimoDesktop', {
  dragStart: () => ipcRenderer.send('glimo:drag', 'start'),
  dragMove: () => ipcRenderer.send('glimo:drag', 'move'),
  dragEnd: () => ipcRenderer.send('glimo:drag', 'end'),
  stroll: (): Promise<number> =>
    ipcRenderer.invoke('glimo:stroll').then((dx: unknown) => (typeof dx === 'number' ? dx : 0)),
  announce: (): Promise<boolean> =>
    ipcRenderer.invoke('glimo:announce').then((away: unknown) => away === true),
  onBack: (listener: () => void): (() => void) => {
    const handler = () => listener();
    ipcRenderer.on('glimo:back', handler);
    return () => ipcRenderer.off('glimo:back', handler);
  },
});

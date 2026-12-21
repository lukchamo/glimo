// The Glimo window (the vitrina's ?app page) gets what the person picked (each AI's
// character and whether it is on the screen, their size, which AIs Glimo listens to), a way
// to pick again, and a word when something changed elsewhere (the tray, a right-click). The
// app checks every value it gets.
// Nothing else is exposed.
// CommonJS (.cts) because sandboxed preload scripts cannot be ES modules.

import electron = require('electron');

const { contextBridge, ipcRenderer } = electron;

contextBridge.exposeInMainWorld('glimoApp', {
  get: (): Promise<unknown> => ipcRenderer.invoke('glimo:app-get'),
  set: (choice: unknown) => ipcRenderer.send('glimo:app-set', choice),
  connect: (who: unknown, on: unknown): Promise<unknown> =>
    ipcRenderer.invoke('glimo:app-connect', { who, on }),
  onChanged: (listener: () => void): (() => void) => {
    const handler = () => listener();
    ipcRenderer.on('glimo:app-changed', handler);
    return () => ipcRenderer.off('glimo:app-changed', handler);
  },
});

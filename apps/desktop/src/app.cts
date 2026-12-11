// The Glimo window (the vitrina's ?app page) gets two things: what the person picked (the
// character and its size), and a way to pick again. The app checks every value it gets.
// Nothing else is exposed.
// CommonJS (.cts) because sandboxed preload scripts cannot be ES modules.

import electron = require('electron');

const { contextBridge, ipcRenderer } = electron;

contextBridge.exposeInMainWorld('glimoApp', {
  get: (): Promise<unknown> => ipcRenderer.invoke('glimo:app-get'),
  set: (choice: unknown) => ipcRenderer.send('glimo:app-set', choice),
});

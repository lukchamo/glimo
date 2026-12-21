// The welcome window gets two things: connect Claude Code (the app answers whether it
// could), and close. Nothing else is exposed.
// CommonJS (.cts) because sandboxed preload scripts cannot be ES modules.

import electron = require('electron');

const { contextBridge, ipcRenderer } = electron;

contextBridge.exposeInMainWorld('glimoSetup', {
  connect: (): Promise<boolean> =>
    ipcRenderer.invoke('glimo:connect').then((ok: unknown) => ok === true),
  close: () => ipcRenderer.send('glimo:close'),
});

// The first-run window gets one thing: a way to hand the app the link the person pasted.
// The app answers only whether it was a vitrina link.
// CommonJS (.cts) because sandboxed preload scripts cannot be ES modules.

import electron = require('electron');

const { contextBridge, ipcRenderer } = electron;

contextBridge.exposeInMainWorld('glimoSetup', {
  save: (link: unknown): Promise<boolean> =>
    ipcRenderer.invoke('glimo:setup', String(link)).then((ok: unknown) => ok === true),
});

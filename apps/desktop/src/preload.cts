// The only thing the page gets from the desktop app: three messages to move the window
// while you drag the character. No data goes back to the page and nothing else is exposed.
// CommonJS (.cts) because sandboxed preload scripts cannot be ES modules.

import electron = require('electron');

const { contextBridge, ipcRenderer } = electron;

contextBridge.exposeInMainWorld('glimoDesktop', {
  dragStart: () => ipcRenderer.send('glimo:drag', 'start'),
  dragMove: () => ipcRenderer.send('glimo:drag', 'move'),
  dragEnd: () => ipcRenderer.send('glimo:drag', 'end'),
});

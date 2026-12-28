const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('plug', { do: (what, ...a) => ipcRenderer.invoke('do', what, ...a), on: f => ipcRenderer.on('say', (_e, what, ...a) => f(what, ...a)) });

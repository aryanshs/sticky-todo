// The only bridge between the windows and the main process.
const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = ['state', 'timer', 'chime', 'edit-task', 'reminder-task'];

contextBridge.exposeInMainWorld('api', {
  act: (name, arg) => ipcRenderer.invoke('act', name, arg),
  on: (channel, fn) => {
    if (CHANNELS.includes(channel)) ipcRenderer.on(channel, (_e, payload) => fn(payload));
  },
});

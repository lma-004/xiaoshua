const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  info: () => ipcRenderer.invoke('app:info'),
  loadBank: () => ipcRenderer.invoke('bank:load'),
  importBank: (payload) => ipcRenderer.invoke('bank:import', payload),
  deleteBank: (file) => ipcRenderer.invoke('bank:delete', file),
  openBankDir: () => ipcRenderer.invoke('bank:open'),
  pickBankFile: () => ipcRenderer.invoke('bank:pick'),
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (state) => ipcRenderer.invoke('state:save', state),
  logAnswer: (evt) => ipcRenderer.invoke('answer:log', evt),
  exportState: (state) => ipcRenderer.invoke('state:export', state),
  importState: () => ipcRenderer.invoke('state:import'),
  resetState: () => ipcRenderer.invoke('state:reset'),
  saveTemplate: (kind) => ipcRenderer.invoke('template:save', kind)
});

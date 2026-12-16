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
  exportState: (state) => ipcRenderer.invoke('state:export', state),
  resetState: () => ipcRenderer.invoke('state:reset'),
  saveTemplate: (kind) => ipcRenderer.invoke('template:save', kind)
});

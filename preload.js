const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  info: () => ipcRenderer.invoke('app:info'),
  setNativeTheme: (mode) => ipcRenderer.send('ui:native-theme', mode),
  loadBank: () => ipcRenderer.invoke('bank:load'),
  importBank: (payload) => ipcRenderer.invoke('bank:import', payload),
  deleteBank: (file) => ipcRenderer.invoke('bank:delete', file),
  openBankDir: () => ipcRenderer.invoke('bank:open'),
  pickBankFile: () => ipcRenderer.invoke('bank:pick'),
  packPickFile: () => ipcRenderer.invoke('pack:pickFile'),
  packPickDir: () => ipcRenderer.invoke('pack:pickDir'),
  packPreview: (payload) => ipcRenderer.invoke('pack:preview', payload),
  packPreviewDir: (dir) => ipcRenderer.invoke('pack:previewDir', dir),
  packCommit: (payload) => ipcRenderer.invoke('pack:commit', payload),
  packSetEnabled: (payload) => ipcRenderer.invoke('pack:setEnabled', payload),
  packDelete: (id) => ipcRenderer.invoke('pack:delete', id),
  packExport: (id) => ipcRenderer.invoke('pack:export', id),
  packOpenDir: () => ipcRenderer.invoke('pack:openDir'),
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (state) => ipcRenderer.invoke('state:save', state),
  logAnswer: (evt) => ipcRenderer.invoke('answer:log', evt),
  exportState: (state) => ipcRenderer.invoke('state:export', state),
  importState: () => ipcRenderer.invoke('state:import'),
  resetState: () => ipcRenderer.invoke('state:reset'),
  saveTemplate: (kind) => ipcRenderer.invoke('template:save', kind),
  aiGetConfig: () => ipcRenderer.invoke('ai:config:get'),
  aiSetConfig: (cfg) => ipcRenderer.invoke('ai:config:set', cfg),
  aiTest: (cfg) => ipcRenderer.invoke('ai:test', cfg),
  aiChat: (payload) => ipcRenderer.invoke('ai:chat', payload),
  aiStream: (payload) => ipcRenderer.invoke('ai:stream', payload),
  aiUsageGet: () => ipcRenderer.invoke('ai:usage:get'),
  aiUsageReset: () => ipcRenderer.invoke('ai:usage:reset'),
  onAiStream: (cb) => {
    const handler = (e, data) => { try { cb(data); } catch (err) { /* 渲染层出错不影响主进程 */ } };
    ipcRenderer.on('ai:stream', handler);
    return () => ipcRenderer.removeListener('ai:stream', handler);
  },
  openExternal: (url) => ipcRenderer.invoke('shell:open', url)
});

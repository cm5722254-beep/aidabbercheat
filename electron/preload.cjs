const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('studioAPI', {
  openVideo: () => ipcRenderer.invoke('dialog:openVideo'),
  openImage: (title) => ipcRenderer.invoke('dialog:openImage', title),
  openSponsor: () => ipcRenderer.invoke('dialog:openSponsor'),
  saveImage: (sourcePath, defaultName) => ipcRenderer.invoke('dialog:saveImage', { sourcePath, defaultName }),
  writePosterPng: (dataUrl, fileName) => ipcRenderer.invoke('poster:writePng', { dataUrl, fileName }),
  getCacheStats: () => ipcRenderer.invoke('cache:stats'),
  clearCache: () => ipcRenderer.invoke('cache:clear'),
  openFolder: (title) => ipcRenderer.invoke('dialog:openFolder', title),
  scanFolder: (opts) => ipcRenderer.invoke('batch:scanFolder', opts),
  openPath: (folderPath) => ipcRenderer.invoke('shell:openPath', folderPath),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  setWindowTheme: (theme) => ipcRenderer.invoke('window:setTheme', theme),
  googleOAuth: (oauthUrl) => ipcRenderer.invoke('auth:googleOAuth', oauthUrl),
  openSrt: () => ipcRenderer.invoke('dialog:openSrt'),
  saveVideo: (defaultName) => ipcRenderer.invoke('dialog:saveVideo', defaultName),
  saveSrt: (defaultName, content) => ipcRenderer.invoke('dialog:saveSrt', { defaultName, content }),
  showItemInFolder: (filePath) => ipcRenderer.invoke('shell:showItem', filePath),
  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  createWorkDir: (projectId) => ipcRenderer.invoke('engine:createWorkDir', projectId),
  runEngine: (command, payload) => ipcRenderer.invoke('engine:run', { command, payload }),
  cancelEngine: () => ipcRenderer.invoke('engine:cancel'),
  mediaUrl: (filePath) =>
    filePath ? `local-media://file?path=${encodeURIComponent(filePath)}&t=${Date.now()}` : '',
  onEngineEvent: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('engine:event', handler);
    return () => ipcRenderer.removeListener('engine:event', handler);
  },
});

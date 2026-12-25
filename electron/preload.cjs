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
  openAudio: () => ipcRenderer.invoke('dialog:openAudio'),
  saveVoiceRecording: (opts) => ipcRenderer.invoke('voice:saveRecording', opts),
  listBundledVoices: () => ipcRenderer.invoke('voices:listBundled'),
  listDonghuaVoices: () => ipcRenderer.invoke('voices:listDonghua'),
  voxcpm2Status: () => ipcRenderer.invoke('voxcpm2:status'),
  voxcpm2Start: (opts) => ipcRenderer.invoke('voxcpm2:start', opts),
  voxcpm2Stop: () => ipcRenderer.invoke('voxcpm2:stop'),
  voxcpm2Install: (opts) => ipcRenderer.invoke('voxcpm2:install', opts),
  openExe: () => ipcRenderer.invoke('dialog:openExe'),
  scanFolder: (opts) => ipcRenderer.invoke('batch:scanFolder', opts),
  openPath: (folderPath) => ipcRenderer.invoke('shell:openPath', folderPath),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  openWebSession: (opts) => ipcRenderer.invoke('pool:openWebSession', opts),
  importCookieSession: (opts) => ipcRenderer.invoke('pool:importCookieSession', opts),
  setWindowTheme: (theme) => ipcRenderer.invoke('window:setTheme', theme),
  googleOAuth: (oauthUrl) => ipcRenderer.invoke('auth:googleOAuth', oauthUrl),
  openSrt: () => ipcRenderer.invoke('dialog:openSrt'),
  openKeyPoolFile: () => ipcRenderer.invoke('dialog:openKeyPoolFile'),
  saveVideo: (defaultName) => ipcRenderer.invoke('dialog:saveVideo', defaultName),
  saveSrt: (defaultName, content) => ipcRenderer.invoke('dialog:saveSrt', { defaultName, content }),
  showItemInFolder: (filePath) => ipcRenderer.invoke('shell:showItem', filePath),
  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  createWorkDir: (projectId) => ipcRenderer.invoke('engine:createWorkDir', projectId),
  getSystemSpecs: () => ipcRenderer.invoke('system:specs'),
  runEngine: async (command, payload) => {
    const res = await ipcRenderer.invoke('engine:run', { command, payload });
    if (res && typeof res === 'object' && res.__ok === false) {
      throw new Error(res.error || 'Engine error');
    }
    if (res && typeof res === 'object' && res.__ok === true) {
      return res.data;
    }
    return res;
  },
  cancelEngine: () => ipcRenderer.invoke('engine:cancel'),
  mediaUrl: (filePath) =>
    filePath ? `local-media://file?path=${encodeURIComponent(filePath)}&t=${Date.now()}` : '',
  onEngineEvent: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('engine:event', handler);
    return () => ipcRenderer.removeListener('engine:event', handler);
  },
  getAppVersion: () => ipcRenderer.invoke('update:getVersion'),
  checkForUpdates: (source) => ipcRenderer.invoke('update:check', source),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdateNow: () => ipcRenderer.invoke('update:install'),
  onUpdateEvent: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('update:event', handler);
    return () => ipcRenderer.removeListener('update:event', handler);
  },
});

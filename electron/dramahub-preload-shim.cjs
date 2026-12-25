const { ipcRenderer } = require('electron');
const path = require('path');

const origInvoke = ipcRenderer.invoke.bind(ipcRenderer);
ipcRenderer.invoke = (channel, ...args) => {
  if (channel === 'settings:save') {
    return origInvoke('dramahub:settings:save', ...args);
  }
  return origInvoke(channel, ...args);
};

// Load GenZ DramaHub's own preload script (supports both dev and packaged resources/dramahub)
const fs = require('fs');
const packagedPreload = path.join(process.resourcesPath || '', 'dramahub', 'preload.js');
const devPreload = path.join('d:', 'ai dabber', 'vip hongou', 'deobfuscated_src', 'preload.js');
const dramaHubPreload = fs.existsSync(packagedPreload) ? packagedPreload : devPreload;
require(dramaHubPreload);

// Hide redundant window min/max/close buttons when embedded inside AI Dubber Studio
window.addEventListener('DOMContentLoaded', () => {
  try {
    const style = document.createElement('style');
    style.textContent = `
      .win-controls { display: none !important; }
      .titlebar { -webkit-app-region: no-drag !important; }
    `;
    document.head.appendChild(style);
  } catch {
    // ignore
  }
});

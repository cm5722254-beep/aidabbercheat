const Module = require('module');
const fs = require('fs');
const path = require('path');
const realElectron = require('electron');

function resolveDramaHubRoot() {
  if (realElectron.app.isPackaged) {
    const packagedRoot = path.join(process.resourcesPath, 'dramahub');
    if (fs.existsSync(packagedRoot)) return packagedRoot;
  }
  return path.join('d:', 'ai dabber', 'vip hongou', 'deobfuscated_src');
}

const DRAMAHUB_ROOT = resolveDramaHubRoot();

let initialized = false;
let dramaHubView = null;
let lastBounds = { x: 0, y: 0, width: 0, height: 0, visible: false };
const notifiedCompletedIds = new Set();

function ensureDramaHubDataDir() {
  const dir = path.join(realElectron.app.getPath('userData'), 'dramahub-data');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function createElectronShim(getMainWindow) {
  const realApp = realElectron.app;
  const realIpcMain = realElectron.ipcMain;
  const realProtocol = realElectron.protocol;
  const RealBrowserWindow = realElectron.BrowserWindow;
  const { WebContentsView } = realElectron;

  const IGNORED_IPC = new Set([
    'window:minimize',
    'window:maximize',
    'window:close',
    'app:confirm-quit',
  ]);

  const appShim = new Proxy(realApp, {
    get(target, prop) {
      if (prop === 'isPackaged') return false;
      if (prop === 'getAppPath') return () => DRAMAHUB_ROOT;
      if (prop === 'getVersion') return () => '3.1.1';
      if (prop === 'requestSingleInstanceLock') return () => true;
      if (prop === 'whenReady') return () => Promise.resolve();
      if (prop === 'getPath') {
        return (name) => {
          if (name === 'userData') return ensureDramaHubDataDir();
          return target.getPath(name);
        };
      }
      if (prop === 'on' || prop === 'once') {
        return (event, handler) => {
          if (
            event === 'window-all-closed' ||
            event === 'second-instance' ||
            event === 'before-quit' ||
            event === 'child-process-gone'
          ) {
            return appShim;
          }
          return target[prop](event, handler);
        };
      }
      if (prop === 'quit' || prop === 'exit') return () => {};
      const val = target[prop];
      return typeof val === 'function' ? val.bind(target) : val;
    },
  });

  const ipcMainShim = {
    handle(channel, listener) {
      if (IGNORED_IPC.has(channel)) return;
      const targetChannel = channel === 'settings:save' ? 'dramahub:settings:save' : channel;
      try {
        realIpcMain.removeHandler(targetChannel);
      } catch {
        // ignore if not registered yet
      }
      realIpcMain.handle(targetChannel, listener);
    },
    on(channel, listener) {
      if (IGNORED_IPC.has(channel)) return;
      realIpcMain.on(channel, listener);
    },
    removeHandler(channel) {
      const targetChannel = channel === 'settings:save' ? 'dramahub:settings:save' : channel;
      realIpcMain.removeHandler(targetChannel);
    },
  };

  const protocolShim = {
    registerSchemesAsPrivileged() {
      // Registered upfront in AI Dubber Studio main.cjs before app.ready
    },
    handle(scheme, handler) {
      try {
        realProtocol.unhandle(scheme);
      } catch {
        // ignore
      }
      return realProtocol.handle(scheme, handler);
    },
  };

  function BrowserWindowShim(opts = {}) {
    // First window created by DramaHub main.js is the main DramaHub UI -> embed as WebContentsView
    if (!dramaHubView) {
      const mainWin = getMainWindow();
      dramaHubView = new WebContentsView({
        webPreferences: {
          preload: path.join(__dirname, 'dramahub-preload-shim.cjs'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false,
          webSecurity: true,
        },
      });
      dramaHubView.setVisible(false);
      if (mainWin && !mainWin.isDestroyed()) {
        mainWin.contentView.addChildView(dramaHubView);
      }

      // Forward completed downloads from DramaHub to AI Dubber Studio UI
      const origSend = dramaHubView.webContents.send.bind(dramaHubView.webContents);
      dramaHubView.webContents.send = (channel, ...args) => {
        if (channel === 'download:update' && args[0] && typeof args[0] === 'object') {
          const item = args[0];
          if (item.status === 'completed' && item.filePath && !notifiedCompletedIds.has(item.id)) {
            notifiedCompletedIds.add(item.id);
            const mw = getMainWindow();
            if (mw && !mw.isDestroyed()) {
              mw.webContents.send('dramahub:downloadCompleted', {
                id: item.id,
                filePath: item.filePath,
                title: item.title || '',
                seriesTitle: item.seriesTitle || '',
                number: item.number,
              });
            }
          }
        }
        return origSend(channel, ...args);
      };

      const noop = () => {};
      return {
        webContents: dramaHubView.webContents,
        loadFile: (filePath, loadOpts) => dramaHubView.webContents.loadFile(filePath, loadOpts),
        loadURL: (url, loadOpts) => dramaHubView.webContents.loadURL(url, loadOpts),
        on: noop,
        once: noop,
        show: noop,
        hide: noop,
        focus: noop,
        close: noop,
        destroy: noop,
        setMenuBarVisibility: noop,
        isDestroyed: () => !dramaHubView || dramaHubView.webContents.isDestroyed(),
        isMaximized: () => false,
        isFullScreen: () => false,
        setFullScreen: noop,
        getBounds: () => ({ x: 0, y: 0, width: 1200, height: 800 }),
        setBounds: noop,
      };
    }

    // Secondary windows (e.g. site challenge / login) open normally
    return new RealBrowserWindow(opts);
  }
  BrowserWindowShim.getAllWindows = () => RealBrowserWindow.getAllWindows();
  BrowserWindowShim.fromWebContents = (wc) => RealBrowserWindow.fromWebContents(wc);

  return {
    ...realElectron,
    app: appShim,
    ipcMain: ipcMainShim,
    protocol: protocolShim,
    BrowserWindow: BrowserWindowShim,
  };
}

function initDramaHubHost(getMainWindow) {
  if (initialized) return { ok: true, alreadyInitialized: true };
  const mainJsPath = path.join(DRAMAHUB_ROOT, 'main.js');
  if (!fs.existsSync(mainJsPath)) {
    throw new Error(`GenZ DramaHub source not found at ${mainJsPath}`);
  }

  // Ensure DramaHub's sign.js, hgcore.js, and helper.js find unidbg-sign.jar & native engine resources
  const dhResDir = path.join(DRAMAHUB_ROOT, 'resources');
  if (fs.existsSync(dhResDir)) {
    try {
      process.resourcesPath = dhResDir;
    } catch {
      // ignore if read-only
    }
  }

  const electronShim = createElectronShim(getMainWindow);
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'electron') {
      return electronShim;
    }
    return origLoad.apply(this, arguments);
  };

  try {
    require(mainJsPath);
    initialized = true;
  } finally {
    Module._load = origLoad;
  }

  return { ok: true };
}

function setDramaHubBounds(getMainWindow, bounds = {}) {
  const mainWin = getMainWindow();
  if (!mainWin || mainWin.isDestroyed()) return { ok: false };

  if (!initialized) {
    initDramaHubHost(getMainWindow);
  }
  if (!dramaHubView) return { ok: false };

  // Ensure attached to current mainWindow
  if (!mainWin.contentView.children.includes(dramaHubView)) {
    mainWin.contentView.addChildView(dramaHubView);
  }

  const visible = Boolean(bounds.visible) && Number(bounds.width) > 20 && Number(bounds.height) > 20;
  lastBounds = {
    x: Math.max(0, Math.round(Number(bounds.x) || 0)),
    y: Math.max(0, Math.round(Number(bounds.y) || 0)),
    width: Math.max(0, Math.round(Number(bounds.width) || 0)),
    height: Math.max(0, Math.round(Number(bounds.height) || 0)),
    visible,
  };

  if (visible) {
    dramaHubView.setBounds({
      x: lastBounds.x,
      y: lastBounds.y,
      width: lastBounds.width,
      height: lastBounds.height,
    });
    dramaHubView.setVisible(true);
  } else {
    dramaHubView.setVisible(false);
  }

  return { ok: true, ...lastBounds };
}

function reloadDramaHub() {
  if (dramaHubView && !dramaHubView.webContents.isDestroyed()) {
    dramaHubView.webContents.reload();
    return { ok: true };
  }
  return { ok: false };
}

function getDramaHubDownloadDir() {
  try {
    const settingsFile = path.join(ensureDramaHubDataDir(), 'settings.json');
    if (fs.existsSync(settingsFile)) {
      const parsed = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
      if (parsed?.savePath) return parsed.savePath;
    }
  } catch {
    // ignore
  }
  return path.join(realElectron.app.getPath('videos'), 'GenZ DramaHub');
}

module.exports = {
  initDramaHubHost,
  setDramaHubBounds,
  reloadDramaHub,
  getDramaHubDownloadDir,
};

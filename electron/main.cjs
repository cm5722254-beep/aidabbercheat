const { app, BrowserWindow, ipcMain, dialog, shell, protocol } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const http = require('http');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const ffmpegPath = require('ffmpeg-static');
const ffprobePath = require('ffprobe-static').path;

let mainWindow = null;
let activeChild = null;

const isDev = !app.isPackaged && process.env.NODE_ENV !== 'production';

function getFfmpegBin() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'bin', 'ffmpeg.exe');
  }
  return ffmpegPath;
}

function getFfprobeBin() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'bin', 'ffprobe.exe');
  }
  return ffprobePath;
}

function getEngineSpawnArgs(command, cfgPath) {
  if (app.isPackaged) {
    const bundledExe = path.join(process.resourcesPath, 'engine', 'dub_engine.exe');
    return { exe: bundledExe, args: ['--command', command, '--config', cfgPath] };
  }
  const venvPy = path.join(__dirname, '..', 'engine', '.venv', 'Scripts', 'python.exe');
  const pyExe = fs.existsSync(venvPy) ? venvPy : 'python';
  const script = path.join(__dirname, '..', 'engine', 'dub_engine.py');
  return { exe: pyExe, args: [script, '--command', command, '--config', cfgPath] };
}

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'studio-settings.json');
}

function getWorkRoot() {
  const dir = path.join(app.getPath('userData'), 'workspace');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'local-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
    },
  },
]);

function createWindow() {
  const iconCandidate = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(__dirname, '..', 'build', 'icon.ico');

  mainWindow = new BrowserWindow({
    width: 1420,
    height: 880,
    minWidth: 1120,
    minHeight: 720,
    icon: fs.existsSync(iconCandidate) ? iconCandidate : undefined,
    backgroundColor: '#09090b',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#09090b',
      symbolColor: '#a1a1aa',
      height: 40,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173').catch(() => {
      mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
    });
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function runEngine(command, payload = {}) {
  return new Promise((resolve, reject) => {
    const tmpCfg = path.join(
      os.tmpdir(),
      `aidubber_${command}_${crypto.randomBytes(6).toString('hex')}.json`
    );

    const fullPayload = {
      ...payload,
      ffmpeg: getFfmpegBin(),
      ffprobe: getFfprobeBin(),
    };

    fs.writeFileSync(tmpCfg, JSON.stringify(fullPayload, null, 2), 'utf-8');

    const { exe, args } = getEngineSpawnArgs(command, tmpCfg);
    const child = spawn(exe, args, {
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    });

    activeChild = child;
    let buf = '';
    let resultData = null;
    let errorMsg = '';

    child.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf-8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.type === 'result') {
            resultData = msg.data;
          } else if (msg.type === 'error') {
            errorMsg = msg.message || 'Engine error';
          } else if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('engine:event', msg);
          }
        } catch {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('engine:event', { type: 'log', message: line });
          }
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      const txt = chunk.toString('utf-8').trim();
      if (txt && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('engine:event', { type: 'log', message: txt });
      }
    });

    child.on('close', (code) => {
      if (activeChild === child) activeChild = null;
      try {
        fs.unlinkSync(tmpCfg);
      } catch {}
      if (code === 0 && !errorMsg) {
        resolve(resultData);
      } else {
        reject(new Error(errorMsg || `Engine exited with code ${code}`));
      }
    });

    child.on('error', (err) => {
      if (activeChild === child) activeChild = null;
      try {
        fs.unlinkSync(tmpCfg);
      } catch {}
      reject(err);
    });
  });
}

app.whenReady().then(() => {
  // Handle local-media:// URLs for video/audio playback with full range support
  protocol.handle('local-media', async (request) => {
    try {
      const urlObj = new URL(request.url);
      const filePath = urlObj.searchParams.get('path');
      if (!filePath || !fs.existsSync(filePath)) {
        return new Response('File not found', { status: 404 });
      }
      const stat = fs.statSync(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const mimeMap = {
        '.mp4': 'video/mp4',
        '.mkv': 'video/x-matroska',
        '.webm': 'video/webm',
        '.mov': 'video/quicktime',
        '.mp3': 'audio/mpeg',
        '.wav': 'audio/wav',
        '.m4a': 'audio/mp4',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.webp': 'image/webp',
        '.gif': 'image/gif',
      };
      const contentType = mimeMap[ext] || 'application/octet-stream';
      const range = request.headers.get('range');

      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = Math.max(0, parseInt(parts[0], 10) || 0);
        const end = parts[1] ? Math.min(parseInt(parts[1], 10), stat.size - 1) : stat.size - 1;
        const chunkSize = Math.max(1, end - start + 1);
        const stream = fs.createReadStream(filePath, { start, end });
        return new Response(stream, {
          status: 206,
          headers: {
            'Content-Range': `bytes ${start}-${end}/${stat.size}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': String(chunkSize),
            'Content-Type': contentType,
          },
        });
      }

      const stream = fs.createReadStream(filePath);
      return new Response(stream, {
        status: 200,
        headers: {
          'Content-Length': String(stat.size),
          'Accept-Ranges': 'bytes',
          'Content-Type': contentType,
        },
      });
    } catch (err) {
      return new Response(String(err), { status: 500 });
    }
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (activeChild) {
    try { activeChild.kill(); } catch {}
  }
  if (process.platform !== 'darwin') app.quit();
});

// IPC Handlers
ipcMain.handle('dialog:openVideo', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Video File',
    properties: ['openFile'],
    filters: [
      { name: 'Video Files', extensions: ['mp4', 'mkv', 'mov', 'avi', 'webm', 'm4v'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return res.filePaths[0];
});

ipcMain.handle('dialog:openImage', async (_e, title) => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: title || 'Select Image / Logo / Poster',
    properties: ['openFile'],
    filters: [
      { name: 'Image Files', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return res.filePaths[0];
});

ipcMain.handle('dialog:openSponsor', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Sponsor Video or Green Screen Clip',
    properties: ['openFile'],
    filters: [
      { name: 'Video / Image Overlay', extensions: ['mp4', 'mov', 'webm', 'mkv', 'avi', 'gif', 'png', 'jpg', 'webp'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return res.filePaths[0];
});

ipcMain.handle('dialog:saveImage', async (_e, { sourcePath, defaultName }) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Save AI Poster',
    defaultPath: defaultName || 'ai_poster.png',
    filters: [{ name: 'PNG Image', extensions: ['png', 'jpg', 'webp'] }],
  });
  if (res.canceled || !res.filePath) return null;
  if (sourcePath && fs.existsSync(sourcePath)) {
    fs.copyFileSync(sourcePath, res.filePath);
  }
  return res.filePath;
});

ipcMain.handle('poster:writePng', async (_e, { dataUrl, fileName }) => {
  const dir = path.join(getWorkRoot(), 'posters');
  fs.mkdirSync(dir, { recursive: true });
  const outPath = path.join(dir, fileName || `poster_${Date.now()}.png`);
  const base64 = String(dataUrl || '').replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(outPath, Buffer.from(base64, 'base64'));
  return outPath;
});

function getDirStats(rootDir) {
  let totalBytes = 0;
  let fileCount = 0;
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile()) {
        fileCount++;
        try { totalBytes += fs.statSync(full).size; } catch {}
      }
    }
  };
  if (fs.existsSync(rootDir)) walk(rootDir);
  return { totalBytes, fileCount };
}

ipcMain.handle('cache:stats', async () => {
  const root = getWorkRoot();
  return { root, ...getDirStats(root) };
});

ipcMain.handle('cache:clear', async () => {
  const root = getWorkRoot();
  const before = getDirStats(root);
  let entries = [];
  try { entries = fs.readdirSync(root); } catch {}
  for (const name of entries) {
    // Preserve generated posters folder if any; wipe all temporary project/batch junk
    if (name === 'posters') continue;
    try {
      fs.rmSync(path.join(root, name), { recursive: true, force: true });
    } catch {}
  }
  const after = getDirStats(root);
  return { freedBytes: Math.max(0, before.totalBytes - after.totalBytes), remainingBytes: after.totalBytes, remainingFiles: after.fileCount };
});

ipcMain.handle('dialog:openSrt', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Import SRT Subtitles',
    properties: ['openFile'],
    filters: [{ name: 'SubRip Subtitle', extensions: ['srt'] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return {
    path: res.filePaths[0],
    content: fs.readFileSync(res.filePaths[0], 'utf-8'),
  };
});

ipcMain.handle('dialog:saveVideo', async (_e, defaultName) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Export Dubbed Video',
    defaultPath: defaultName || 'dubbed_video.mp4',
    filters: [{ name: 'MP4 Video', extensions: ['mp4'] }],
  });
  if (res.canceled || !res.filePath) return null;
  return res.filePath;
});

ipcMain.handle('dialog:saveSrt', async (_e, { defaultName, content }) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Export SRT Subtitles',
    defaultPath: defaultName || 'subtitles.srt',
    filters: [{ name: 'SubRip Subtitle', extensions: ['srt'] }],
  });
  if (res.canceled || !res.filePath) return null;
  fs.writeFileSync(res.filePath, content, 'utf-8');
  return res.filePath;
});

ipcMain.handle('dialog:openFolder', async (_e, title) => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: title || 'Select Folder',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return res.filePaths[0];
});

const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.mov', '.avi', '.webm', '.m4v', '.ts']);

function scanVideosInDir(rootDir, recursive = false) {
  const results = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (recursive) walk(full);
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (VIDEO_EXTS.has(ext) && !ent.name.endsWith('.tmp.mp4')) {
          const rel = path.relative(rootDir, full);
          let size = 0;
          try { size = fs.statSync(full).size; } catch {}
          results.push({
            path: full,
            name: ent.name,
            relPath: rel,
            size,
          });
        }
      }
    }
  };
  walk(rootDir);
  // Natural numeric sort so Ep 1, Ep 2, ..., Ep 10, ..., Ep 2000 stay in exact episode order
  results.sort((a, b) => a.relPath.localeCompare(b.relPath, undefined, { numeric: true, sensitivity: 'base' }));
  return results;
}

ipcMain.handle('batch:scanFolder', async (_e, { inputDir, outputDir, recursive, targetLang }) => {
  if (!inputDir || !fs.existsSync(inputDir)) return [];
  const files = scanVideosInDir(inputDir, !!recursive);
  const outRoot = outputDir || `${inputDir}_Dubbed_${targetLang || 'km'}`;

  return files.map((f, idx) => {
    const parsedRel = path.parse(f.relPath);
    const outRelDir = parsedRel.dir;
    const outFileName = `${parsedRel.name}_dubbed_${targetLang || 'km'}.mp4`;
    const outPath = path.join(outRoot, outRelDir, outFileName);
    let alreadyDone = false;
    try {
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 8192) {
        alreadyDone = true;
      }
    } catch {}
    return {
      index: idx + 1,
      inputPath: f.path,
      name: f.name,
      relPath: f.relPath,
      size: f.size,
      outputPath: outPath,
      alreadyDone,
    };
  });
});

ipcMain.handle('shell:openPath', async (_e, folderPath) => {
  if (folderPath && fs.existsSync(folderPath)) {
    shell.openPath(folderPath);
  }
});

ipcMain.handle('shell:openExternal', async (_e, url) => {
  if (typeof url === 'string' && url.startsWith('https://')) {
    await shell.openExternal(url);
  }
});

ipcMain.handle('window:setTheme', async (_e, theme) => {
  if (mainWindow && !mainWindow.isDestroyed() && typeof mainWindow.setTitleBarOverlay === 'function') {
    const isLight = theme === 'light';
    mainWindow.setTitleBarOverlay({
      color: isLight ? '#ffffff' : '#09090b',
      symbolColor: isLight ? '#334155' : '#a1a1aa',
      height: 40,
    });
  }
  return true;
});

let activeOAuthServer = null;

ipcMain.handle('auth:googleOAuth', async (_e, oauthUrl) => {
  if (activeOAuthServer) {
    try { activeOAuthServer.close(); } catch {}
    activeOAuthServer = null;
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err, data) => {
      if (settled) return;
      settled = true;
      if (activeOAuthServer) {
        try { activeOAuthServer.close(); } catch {}
        activeOAuthServer = null;
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
      }
      if (err) reject(err);
      else resolve(data);
    };

    const successHtml = `<!doctype html><html><head><meta charset="utf-8"><title>AI Dubber Studio Sign-In</title>
<style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#09090b;color:#f4f4f5;font-family:system-ui,sans-serif}
.card{background:#111114;border:1px solid #27272a;border-radius:16px;padding:32px 40px;text-align:center;max-width:380px}
h2{margin:0 0 8px;font-size:18px;color:#34d399}p{margin:0;font-size:13px;color:#a1a1aa}</style></head>
<body><div class="card"><h2>Sign-In Successful!</h2><p>You can close this Chrome tab and return to AI Dubber Studio.</p></div></body></html>`;

    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url, 'http://127.0.0.1:54321');

      if (reqUrl.pathname === '/auth/callback') {
        const code = reqUrl.searchParams.get('code');
        const err = reqUrl.searchParams.get('error');
        const errDesc = reqUrl.searchParams.get('error_description');

        if (code || err) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(successHtml);
          finish(null, { code, error: err, error_description: errDesc });
          return;
        }

        // Implicit hash fallback (#access_token=...)
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><html><body style="background:#09090b;color:#fff;font-family:sans-serif;text-align:center;padding-top:80px">
<p>Completing sign-in...</p>
<script>
  const hash = window.location.hash.slice(1);
  fetch('/auth/complete', { method: 'POST', headers: {'Content-Type':'application/x-www-form-urlencoded'}, body: hash })
    .then(() => { document.body.innerHTML = '<h2 style="color:#34d399">Sign-In Successful!</h2><p>You can close this tab and return to AI Dubber Studio.</p>'; });
</script></body></html>`);
        return;
      }

      if (reqUrl.pathname === '/auth/complete' && req.method === 'POST') {
        let body = '';
        req.on('data', (chunk) => { body += chunk.toString(); });
        req.on('end', () => {
          const params = new URLSearchParams(body);
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.end('ok');
          finish(null, {
            access_token: params.get('access_token'),
            refresh_token: params.get('refresh_token'),
            error: params.get('error'),
            error_description: params.get('error_description'),
          });
        });
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });

    activeOAuthServer = server;
    server.on('error', (err) => finish(err));

    const timer = setTimeout(() => {
      finish(new Error('Google Sign-In timed out after 3 minutes. Please try again.'));
    }, 180000);

    server.on('close', () => clearTimeout(timer));

    server.listen(54321, '127.0.0.1', () => {
      shell.openExternal(oauthUrl).catch((err) => finish(err));
    });
  });
});

ipcMain.handle('shell:showItem', async (_e, filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
  }
});

ipcMain.handle('settings:load', async () => {
  try {
    const p = getSettingsPath();
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf-8'));
    }
  } catch {}
  return {};
});

ipcMain.handle('settings:save', async (_e, settings) => {
  fs.writeFileSync(getSettingsPath(), JSON.stringify(settings, null, 2), 'utf-8');
  return true;
});

ipcMain.handle('engine:createWorkDir', async (_e, projectId) => {
  const dir = path.join(getWorkRoot(), projectId || `proj_${Date.now()}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
});

ipcMain.handle('engine:run', async (_e, { command, payload }) => {
  return runEngine(command, payload);
});

ipcMain.handle('engine:cancel', async () => {
  if (activeChild) {
    try { activeChild.kill(); } catch {}
    activeChild = null;
    return true;
  }
  return false;
});

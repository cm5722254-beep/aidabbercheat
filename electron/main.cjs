const { app, BrowserWindow, ipcMain, dialog, shell, protocol, session } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
let ffmpegPath = '';
let ffprobePath = '';
try { ffmpegPath = require('ffmpeg-static') || ''; } catch {}
try { ffprobePath = (require('ffprobe-static') || {}).path || ''; } catch {}

const CLOUD_APP_URL = 'https://cheathomehomework8.duckdns.org/aidubber-app/';
const CLOUD_ENGINE_MANIFEST_URL = 'https://cheathomehomework8.duckdns.org/aidubber-packages/manifest.json';

function getCloudEngineDir() {
  return path.join(app.getPath('userData'), 'cloud-engine');
}

function getActiveEngineRoot() {
  if (app.isPackaged) {
    const bundledRoot = path.join(process.resourcesPath, 'engine');
    if (fs.existsSync(path.join(bundledRoot, 'dub_engine.exe'))) {
      return bundledRoot;
    }
    return getCloudEngineDir();
  }
  return path.join(__dirname, '..', 'engine');
}

let mainWindow = null;
const activeChildren = new Set();
const heavyChildren = new Set();
const idleWorkers = []; // Warm persistent Python workers (--worker mode) for zero startup overhead!
const MAX_IDLE_WORKERS = 6;
const WORKER_IDLE_TTL_MS = 120000;
const HEAVY_COMMANDS = new Set(['separate', 'transcribe', 'cloud_analyze', 'tts_generate', 'export', 'dub_episode', 'merge_videos', 'split_video']);

const isDev = !app.isPackaged && process.env.NODE_ENV !== 'production';

function getFfmpegBin() {
  if (app.isPackaged) {
    const p1 = path.join(process.resourcesPath, 'bin', 'ffmpeg.exe');
    if (fs.existsSync(p1)) return p1;
    const p2 = path.join(getActiveEngineRoot(), 'bin', 'ffmpeg.exe');
    if (fs.existsSync(p2)) return p2;
  }
  return ffmpegPath || 'ffmpeg';
}

function getFfprobeBin() {
  if (app.isPackaged) {
    const p1 = path.join(process.resourcesPath, 'bin', 'ffprobe.exe');
    if (fs.existsSync(p1)) return p1;
    const p2 = path.join(getActiveEngineRoot(), 'bin', 'ffprobe.exe');
    if (fs.existsSync(p2)) return p2;
  }
  return ffprobePath || 'ffprobe';
}

function getEngineSpawnArgs(command, cfgPath) {
  if (app.isPackaged) {
    const bundledExe = path.join(getActiveEngineRoot(), 'dub_engine.exe');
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

let _cachedWorkRoot = '';
function getWorkRoot() {
  if (_cachedWorkRoot) {
    try {
      fs.mkdirSync(_cachedWorkRoot, { recursive: true });
      return _cachedWorkRoot;
    } catch {}
  }
  const defaultDir = path.join(app.getPath('userData'), 'workspace');
  let bestDir = defaultDir;
  let bestFree = 0;
  try {
    if (typeof fs.statfsSync === 'function') {
      fs.mkdirSync(defaultDir, { recursive: true });
      const st = fs.statfsSync(defaultDir);
      bestFree = (st.bavail || 0) * (st.bsize || 4096);
    }
  } catch {}

  // On Windows, if C: has < 20 GB free, automatically route temp workspace to the largest data drive (D:, E:, F:...)
  if (process.platform === 'win32' && bestFree < 20 * 1024 ** 3 && typeof fs.statfsSync === 'function') {
    for (const letter of ['D', 'E', 'F', 'G', 'H']) {
      const rootPath = `${letter}:\\`;
      try {
        if (!fs.existsSync(rootPath)) continue;
        const st = fs.statfsSync(rootPath);
        const freeBytes = (st.bavail || 0) * (st.bsize || 4096);
        if (freeBytes > bestFree && freeBytes > 10 * 1024 ** 3) {
          const cand = path.join(rootPath, 'AI-Dubber-Studio-Temp');
          fs.mkdirSync(cand, { recursive: true });
          bestFree = freeBytes;
          bestDir = cand;
        }
      } catch {}
    }
  }

  fs.mkdirSync(bestDir, { recursive: true });
  _cachedWorkRoot = bestDir;
  return bestDir;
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
    backgroundColor: '#181a20',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#1f222b',
      symbolColor: '#cfd6e3',
      height: 44,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      devTools: !app.isPackaged,
    },
  });

  // Block DevTools / Inspect shortcuts in packaged production .exe
  if (app.isPackaged) {
    mainWindow.webContents.on('before-input-event', (event, input) => {
      if (
        input.key === 'F12' ||
        ((input.control || input.meta) && input.shift && ['I', 'J', 'C'].includes(input.key.toUpperCase()))
      ) {
        event.preventDefault();
      }
    });
  }

function fetchJsonHttps(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 15000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return fetchJsonHttps(res.headers.location).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      let body = '';
      res.on('data', (c) => { body += c.toString('utf-8'); });
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error('Request timed out')); });
  });
}

function downloadFileWithProgress(url, destPath, onProgress) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    const req = https.get(url, { timeout: 300000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return downloadFileWithProgress(res.headers.location, destPath, onProgress).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`Download failed (HTTP ${res.statusCode})`));
      }
      const total = Number(res.headers['content-length'] || 0);
      let received = 0;
      const startTs = Date.now();
      let lastReport = 0;
      const out = fs.createWriteStream(destPath);
      res.on('data', (chunk) => {
        received += chunk.length;
        const now = Date.now();
        if (now - lastReport > 220 || (total > 0 && received >= total)) {
          lastReport = now;
          const elapsed = Math.max(0.2, (now - startTs) / 1000);
          const mbps = (received / (1024 * 1024)) / elapsed;
          const pct = total > 0 ? Math.min(99, (received / total) * 100) : 50;
          onProgress && onProgress({ received, total, mbps, percent: pct });
        }
      });
      res.pipe(out);
      out.on('finish', () => out.close(() => resolve(destPath)));
      out.on('error', (e) => { try { fs.unlinkSync(destPath); } catch {} reject(e); });
    });
    req.on('error', (e) => { try { fs.unlinkSync(destPath); } catch {} reject(e); });
  });
}

async function ensureCloudEngineReady(win) {
  const sendBoot = (payload) => {
    if (win && !win.isDestroyed()) {
      win.webContents.executeJavaScript(`window.__setBootstrapProgress && window.__setBootstrapProgress(${JSON.stringify(payload)})`).catch(() => {});
    }
  };

  // If bundled full installer has dub_engine.exe inside resources/engine, skip cloud download
  if (fs.existsSync(path.join(process.resourcesPath, 'engine', 'dub_engine.exe'))) {
    return true;
  }

  const engineDir = getCloudEngineDir();
  const verFile = path.join(engineDir, 'version.txt');
  const localExe = path.join(engineDir, 'dub_engine.exe');
  const localVer = fs.existsSync(verFile) ? fs.readFileSync(verFile, 'utf-8').trim() : '';

  let manifest = null;
  try {
    manifest = await fetchJsonHttps(`${CLOUD_ENGINE_MANIFEST_URL}?t=${Date.now()}`);
  } catch {
    // Offline fallback: if engine already cached locally, launch immediately
    if (fs.existsSync(localExe)) return true;
  }

  const remoteVer = String(manifest?.engineVersion || '').trim();
  const packUrl = String(manifest?.url || '').trim();
  if (fs.existsSync(localExe) && (!remoteVer || remoteVer === localVer)) {
    return true;
  }
  if (!packUrl) {
    return fs.existsSync(localExe);
  }

  await win.loadFile(path.join(__dirname, 'bootstrap.html'));
  sendBoot({
    status: localVer
      ? `កំពុងអាប់ដេត AI Engine ពី Server (v${remoteVer})...`
      : `កំពុងទាញយក AI Engine ពី AWS Cloud Server (តែម្តងដំបូងប៉ុណ្ណោះ)...`,
    stage: `Cloud Engine v${remoteVer || '1.0'}`,
    speed: 'កំពុងភ្ជាប់ Server...',
    percent: 4,
  });

  const tmpArchive = path.join(app.getPath('userData'), 'cloud-engine-pack.tar.gz');
  try {
    await downloadFileWithProgress(packUrl, tmpArchive, ({ received, total, mbps, percent }) => {
      const recMb = (received / (1024 * 1024)).toFixed(1);
      const totMb = total > 0 ? (total / (1024 * 1024)).toFixed(1) : '?';
      sendBoot({
        speed: `${recMb} / ${totMb} MB (${mbps.toFixed(1)} MB/s)`,
        percent: Math.round(percent * 0.85),
        detail: 'ទាញយកពី AWS EC2 ដោយសុវត្ថិភាព — កុំបិទកម្មវិធី...',
      });
    });

    sendBoot({
      status: 'កំពុងដំឡើង AI Engine ចូលកុំព្យូទ័រ (ជិតរួចរាល់)...',
      speed: 'Extracting Cloud Engine...',
      percent: 90,
      detail: 'កំពុងរៀបចំសំឡេង 33 តួអង្គ, 6 សំឡេងដុងហ័រ, Spleeter AI និង FFmpeg...',
    });

    fs.mkdirSync(engineDir, { recursive: true });
    await new Promise((resolve, reject) => {
      const tarProc = spawn('tar', ['-xzf', tmpArchive, '-C', engineDir], { windowsHide: true });
      let errOut = '';
      tarProc.stderr.on('data', (d) => { errOut += d.toString('utf-8'); });
      tarProc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Extract failed (code ${code}): ${errOut.slice(0, 200)}`));
      });
      tarProc.on('error', reject);
    });

    fs.writeFileSync(verFile, remoteVer || '1.0', 'utf-8');
    try { fs.unlinkSync(tmpArchive); } catch {}

    sendBoot({
      status: 'រួចរាល់ 100%! កំពុងបើក AI Dubber Studio...',
      speed: 'Ready!',
      percent: 100,
    });
    return true;
  } catch (err) {
    try { fs.unlinkSync(tmpArchive); } catch {}
    sendBoot({
      status: 'មានបញ្ហាក្នុងការទាញយក AI Engine ពី Server',
      error: err?.message || String(err),
    });
    return false;
  }
}

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173').catch(() => {
      mainWindow.loadURL(CLOUD_APP_URL).catch(() => {
        mainWindow.loadFile(path.join(__dirname, 'offline.html'));
      });
    });
  } else {
    ensureCloudEngineReady(mainWindow).then((ok) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (!ok) {
        mainWindow.loadFile(path.join(__dirname, 'offline.html')).catch(() => {});
        return;
      }
      mainWindow.loadURL(CLOUD_APP_URL).catch(() => {
        mainWindow.loadFile(path.join(__dirname, 'offline.html'));
      });
    });
    mainWindow.webContents.on('did-fail-load', (_e, code) => {
      if (code !== -3) {
        mainWindow.loadFile(path.join(__dirname, 'offline.html'));
      }
    });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function getWorkerSpawnArgs() {
  if (app.isPackaged) {
    const bundledExe = path.join(getActiveEngineRoot(), 'dub_engine.exe');
    return { exe: bundledExe, args: ['--worker'] };
  }
  const venvPy = path.join(__dirname, '..', 'engine', '.venv', 'Scripts', 'python.exe');
  const pyExe = fs.existsSync(venvPy) ? venvPy : 'python';
  const script = path.join(__dirname, '..', 'engine', 'dub_engine.py');
  return { exe: pyExe, args: [script, '--worker'] };
}

function createPersistentWorker() {
  const { exe, args } = getWorkerSpawnArgs();
  const child = spawn(exe, args, {
    windowsHide: true,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
  });
  activeChildren.add(child);

  const worker = {
    child,
    buf: '',
    currentJob: null,
    idleTimer: null,
    dead: false,
  };

  const cleanupWorker = (exitErr) => {
    if (worker.dead) return;
    worker.dead = true;
    clearTimeout(worker.idleTimer);
    activeChildren.delete(child);
    heavyChildren.delete(child);
    const idx = idleWorkers.indexOf(worker);
    if (idx >= 0) idleWorkers.splice(idx, 1);
    if (worker.currentJob) {
      const job = worker.currentJob;
      worker.currentJob = null;
      job.reject(exitErr || new Error('Engine worker stopped unexpectedly'));
    }
  };

  child.stdout.on('data', (chunk) => {
    worker.buf += chunk.toString('utf-8');
    const lines = worker.buf.split(/\r?\n/);
    worker.buf = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      let msg = null;
      try {
        msg = JSON.parse(line);
      } catch {
        if (worker.currentJob && mainWindow && !mainWindow.isDestroyed()) {
          const jid = worker.currentJob.jobId;
          mainWindow.webContents.send('engine:event', jid ? { type: 'log', message: line, jobId: jid } : { type: 'log', message: line });
        }
        continue;
      }

      if (msg.type === 'worker_ready') continue;
      const job = worker.currentJob;
      if (!job) continue;

      if (msg.type === 'result') {
        job.resultData = msg.data;
      } else if (msg.type === 'error') {
        job.errorMsg = msg.message || 'Engine error';
      } else if (msg.type === 'job_done') {
        worker.currentJob = null;
        heavyChildren.delete(child);
        if (msg.ok && !job.errorMsg) {
          job.resolve(job.resultData);
        } else {
          job.reject(new Error(job.errorMsg || 'Engine job failed'));
        }
        // Return warm worker to idle pool (cap at MAX_IDLE_WORKERS to keep RAM light)
        if (!worker.dead && idleWorkers.length < MAX_IDLE_WORKERS) {
          idleWorkers.push(worker);
          worker.idleTimer = setTimeout(() => {
            const i = idleWorkers.indexOf(worker);
            if (i >= 0) idleWorkers.splice(i, 1);
            if (!worker.currentJob && !worker.dead) {
              worker.dead = true;
              activeChildren.delete(child);
              try { child.stdin.write(JSON.stringify({ command: '__exit__' }) + '\n'); } catch {}
              setTimeout(() => { try { child.kill(); } catch {} }, 500);
            }
          }, WORKER_IDLE_TTL_MS);
        } else if (!worker.dead) {
          worker.dead = true;
          activeChildren.delete(child);
          try { child.stdin.write(JSON.stringify({ command: '__exit__' }) + '\n'); } catch {}
          setTimeout(() => { try { child.kill(); } catch {} }, 500);
        }
      } else if (mainWindow && !mainWindow.isDestroyed()) {
        const jid = job.jobId;
        mainWindow.webContents.send('engine:event', jid ? { ...msg, jobId: jid } : msg);
      }
    }
  });

  child.stderr.on('data', (chunk) => {
    const txt = chunk.toString('utf-8').trim();
    if (txt && mainWindow && !mainWindow.isDestroyed()) {
      const jid = worker.currentJob ? worker.currentJob.jobId : '';
      mainWindow.webContents.send('engine:event', jid ? { type: 'log', message: txt, jobId: jid } : { type: 'log', message: txt });
    }
  });

  child.on('close', (code) => {
    cleanupWorker(new Error(worker.currentJob?.errorMsg || `Engine exited with code ${code}`));
  });

  child.on('error', (err) => {
    cleanupWorker(err);
  });

  return worker;
}

function runEngine(command, payload = {}) {
  return new Promise((resolve, reject) => {
    const cpuCores = Math.max(1, (os.cpus() || []).length);
    const activeCount = Math.max(1, heavyChildren.size + 1);
    const safeBudget = Math.max(1, Math.min(3, Math.floor(Math.max(2, cpuCores * 0.45) / activeCount)));

    const fullPayload = {
      ...payload,
      maxCpuThreads: payload.maxCpuThreads || safeBudget,
      ffmpeg: getFfmpegBin(),
      ffprobe: getFfprobeBin(),
    };

    const jobId = payload && payload.jobId ? String(payload.jobId) : '';
    const wid = crypto.randomBytes(6).toString('hex');

    // Reuse an idle warm worker if available (0ms Python startup!), otherwise spawn one
    let worker = null;
    while (idleWorkers.length > 0) {
      const cand = idleWorkers.pop();
      clearTimeout(cand.idleTimer);
      if (!cand.dead && cand.child && !cand.child.killed) {
        worker = cand;
        break;
      }
    }
    if (!worker) {
      worker = createPersistentWorker();
    }

    worker.currentJob = {
      wid,
      jobId,
      command,
      resultData: null,
      errorMsg: '',
      resolve,
      reject,
    };

    if (HEAVY_COMMANDS.has(command)) {
      heavyChildren.add(worker.child);
    }

    try {
      worker.child.stdin.write(JSON.stringify({ wid, command, config: fullPayload }) + '\n');
    } catch (err) {
      worker.currentJob = null;
      heavyChildren.delete(worker.child);
      reject(err);
    }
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
  for (const child of activeChildren) {
    try { child.kill(); } catch {}
  }
  activeChildren.clear();
  heavyChildren.clear();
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
  const roots = Array.from(new Set([getWorkRoot(), path.join(app.getPath('userData'), 'workspace')]));
  let freedBytes = 0;
  let remainingBytes = 0;
  let remainingFiles = 0;
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const before = getDirStats(root);
    let entries = [];
    try { entries = fs.readdirSync(root); } catch {}
    for (const name of entries) {
      if (name === 'posters') continue;
      try {
        fs.rmSync(path.join(root, name), { recursive: true, force: true });
      } catch {}
    }
    const after = getDirStats(root);
    freedBytes += Math.max(0, before.totalBytes - after.totalBytes);
    remainingBytes += after.totalBytes;
    remainingFiles += after.fileCount;
  }
  return { freedBytes, remainingBytes, remainingFiles };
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

ipcMain.handle('dialog:openKeyPoolFile', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Import Gemini API Key Pool (JSON or TXT)',
    properties: ['openFile'],
    filters: [
      { name: 'Pool Files (JSON / TXT)', extensions: ['json', 'txt'] },
      { name: 'All Files', extensions: ['*'] },
    ],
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

ipcMain.handle('dialog:openAudio', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Reference Voice Audio / Video',
    properties: ['openFile'],
    filters: [
      { name: 'Audio & Video Files', extensions: ['wav', 'mp3', 'm4a', 'ogg', 'flac', 'aac', 'mp4', 'mkv', 'mov'] },
    ],
  });
  return res.canceled ? null : res.filePaths[0];
});

ipcMain.handle('voice:saveRecording', async (_e, { bytes, fileName }) => {
  const clonesDir = path.join(app.getPath('userData'), 'voice_clones');
  fs.mkdirSync(clonesDir, { recursive: true });
  const safeName = String(fileName || `mic_${Date.now()}.webm`).replace(/[^a-zA-Z0-9._-]/g, '_');
  const outPath = path.join(clonesDir, safeName);
  fs.writeFileSync(outPath, Buffer.from(bytes));
  return outPath;
});

function getVoiceProfilesDir() {
  if (app.isPackaged) {
    return path.join(getActiveEngineRoot(), 'voice-profiles');
  }
  return path.join(__dirname, '..', 'engine', 'voice-profiles');
}

ipcMain.handle('voices:listBundled', async () => {
  try {
    const dir = getVoiceProfilesDir();
    const idxFile = path.join(dir, 'index.json');
    if (!fs.existsSync(idxFile)) return [];
    const items = JSON.parse(fs.readFileSync(idxFile, 'utf-8'));
    return (Array.isArray(items) ? items : []).map((it) => {
      const refPath = path.join(dir, String(it.file || ''));
      return {
        ...it,
        id: it.voiceId || `vp:${it.id}`,
        rawId: it.id,
        refAudioPath: fs.existsSync(refPath) ? refPath : '',
      };
    });
  } catch {
    return [];
  }
});

function getDonghuaProfilesDir() {
  if (app.isPackaged) {
    return path.join(getActiveEngineRoot(), 'donghua-profiles');
  }
  return path.join(__dirname, '..', 'engine', 'donghua-profiles');
}

ipcMain.handle('voices:listDonghua', async () => {
  try {
    const dir = getDonghuaProfilesDir();
    const idxFile = path.join(dir, 'index.json');
    if (!fs.existsSync(idxFile)) return [];
    const items = JSON.parse(fs.readFileSync(idxFile, 'utf-8'));
    return (Array.isArray(items) ? items : []).map((it) => {
      const refPath = path.join(dir, String(it.file || ''));
      return {
        ...it,
        id: it.voiceId || `dh:${it.id}`,
        rawId: it.id,
        refAudioPath: fs.existsSync(refPath) ? refPath : '',
      };
    });
  } catch {
    return [];
  }
});

// Universal Local VoxCPM2 Server Management (for NVIDIA GPU PCs & CPU/Cloud fallback)
let voxServerChild = null;
let voxServerPort = 7860;
let voxInstallRunning = false;

function getVoxVenvPython() {
  const userVenv = path.join(app.getPath('userData'), 'voxcpm2_venv', 'Scripts', 'python.exe');
  if (fs.existsSync(userVenv)) return userVenv;
  const devVenv = path.join(__dirname, '..', 'engine', 'voxcpm2_venv', 'Scripts', 'python.exe');
  if (fs.existsSync(devVenv)) return devVenv;
  return '';
}

function getVoxServerScript() {
  if (app.isPackaged) {
    const p1 = path.join(getActiveEngineRoot(), 'voxcpm2_server.py');
    if (fs.existsSync(p1)) return p1;
  }
  return path.join(__dirname, '..', 'engine', 'voxcpm2_server.py');
}

ipcMain.handle('voxcpm2:status', async () => {
  const pyExe = getVoxVenvPython();
  const running = Boolean(voxServerChild && !voxServerChild.killed);
  return {
    installed: Boolean(pyExe),
    running,
    installing: voxInstallRunning,
    url: running ? `http://127.0.0.1:${voxServerPort}` : '',
    pythonPath: pyExe,
  };
});

ipcMain.handle('voxcpm2:start', async (_e, { port = 7860 } = {}) => {
  const pyExe = getVoxVenvPython();
  if (!pyExe) {
    throw new Error('VoxCPM2 runtime is not installed yet. Click "Install VoxCPM2 (NVIDIA GPU)" first, or paste a Cloud GPU URL.');
  }
  if (voxServerChild && !voxServerChild.killed) {
    return { running: true, url: `http://127.0.0.1:${voxServerPort}` };
  }
  const script = getVoxServerScript();
  if (!fs.existsSync(script)) {
    throw new Error('voxcpm2_server.py not found.');
  }
  voxServerPort = Number(port) || 7860;
  const child = spawn(pyExe, [script, '--host', '127.0.0.1', '--port', String(voxServerPort)], {
    windowsHide: true,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
  });
  voxServerChild = child;
  activeChildren.add(child);

  const forward = (chunk) => {
    const txt = chunk.toString('utf-8').trim();
    if (txt && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('engine:event', { type: 'log', message: `[VoxCPM2] ${txt}` });
    }
  };
  child.stdout.on('data', forward);
  child.stderr.on('data', forward);
  child.on('close', () => {
    activeChildren.delete(child);
    if (voxServerChild === child) voxServerChild = null;
  });

  // Wait up to 8s for HTTP server to come up
  await new Promise((r) => setTimeout(r, 1800));
  return { running: Boolean(voxServerChild && !voxServerChild.killed), url: `http://127.0.0.1:${voxServerPort}` };
});

ipcMain.handle('voxcpm2:stop', async () => {
  if (!voxServerChild) return { stopped: true };
  try {
    if (process.platform === 'win32' && voxServerChild.pid) {
      spawn('taskkill', ['/pid', String(voxServerChild.pid), '/T', '/F'], { windowsHide: true });
    } else {
      voxServerChild.kill();
    }
  } catch {}
  activeChildren.delete(voxServerChild);
  voxServerChild = null;
  return { stopped: true };
});

ipcMain.handle('voxcpm2:install', async (_e, { useCuda = true } = {}) => {
  if (voxInstallRunning) throw new Error('VoxCPM2 installation is already in progress.');
  voxInstallRunning = true;
  const venvDir = path.join(app.getPath('userData'), 'voxcpm2_venv');
  const basePy = fs.existsSync(path.join(__dirname, '..', 'engine', '.venv', 'Scripts', 'python.exe'))
    ? path.join(__dirname, '..', 'engine', '.venv', 'Scripts', 'python.exe')
    : 'python';

  const sendLog = (msg) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('engine:event', { type: 'log', message: `[VoxCPM2 Setup] ${msg}` });
    }
  };

  const execStep = (exe, args) =>
    new Promise((resolve, reject) => {
      const ch = spawn(exe, args, { windowsHide: true });
      activeChildren.add(ch);
      ch.stdout.on('data', (d) => sendLog(d.toString('utf-8').trim().slice(-240)));
      ch.stderr.on('data', (d) => sendLog(d.toString('utf-8').trim().slice(-240)));
      ch.on('close', (code) => {
        activeChildren.delete(ch);
        if (code === 0) resolve();
        else reject(new Error(`Step exited with code ${code}`));
      });
      ch.on('error', (err) => {
        activeChildren.delete(ch);
        reject(err);
      });
    });

  try {
    sendLog('Creating isolated VoxCPM2 virtual environment...');
    if (!fs.existsSync(path.join(venvDir, 'Scripts', 'python.exe'))) {
      await execStep(basePy, ['-m', 'venv', venvDir]);
    }
    const vPy = path.join(venvDir, 'Scripts', 'python.exe');
    sendLog(useCuda ? 'Installing PyTorch with NVIDIA CUDA GPU support...' : 'Installing PyTorch (CPU)...');
    const torchArgs = useCuda
      ? ['-m', 'pip', 'install', '--upgrade', 'torch', 'torchaudio', '--index-url', 'https://download.pytorch.org/whl/cu124']
      : ['-m', 'pip', 'install', '--upgrade', 'torch', 'torchaudio'];
    await execStep(vPy, torchArgs);
    sendLog('Installing open-source VoxCPM2 (voxcpm) + soundfile...');
    await execStep(vPy, ['-m', 'pip', 'install', '--upgrade', 'voxcpm', 'soundfile', 'numpy']);
    sendLog('VoxCPM2 neural runtime installed successfully!');
    return { installed: true, pythonPath: vPy };
  } finally {
    voxInstallRunning = false;
  }
});

ipcMain.handle('dialog:openExe', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Select External Tool Executable (.exe)',
    properties: ['openFile'],
    filters: [{ name: 'Windows Executable', extensions: ['exe'] }],
  });
  return res.canceled ? null : res.filePaths[0];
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

// Isolated persistent Google AI Studio Web Session window (1 separate partition per account)
const webSessionWindows = new Map();

async function openWebSessionWindow(safeId, label) {
  const existing = webSessionWindows.get(safeId);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.focus();
    return { sessionId: safeId, partition: `persist:gpool_${safeId}`, reused: true };
  }

  const partition = `persist:gpool_${safeId}`;
  const win = new BrowserWindow({
    width: 1120,
    height: 780,
    title: `Google AI Studio Session — ${label || safeId}`,
    backgroundColor: '#09090b',
    autoHideMenuBar: true,
    webPreferences: {
      partition,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });

  webSessionWindows.set(safeId, win);
  win.on('closed', () => {
    webSessionWindows.delete(safeId);
  });

  await win.loadURL('https://aistudio.google.com/apikey');
  return { sessionId: safeId, partition, reused: false };
}

function normalizeElectronCookie(raw) {
  if (!raw || typeof raw !== 'object' || !raw.name || raw.value === undefined || raw.value === null) {
    return null;
  }
  const name = String(raw.name);
  const value = String(raw.value);
  const rawDomain = String(raw.domain || '.google.com').trim();
  const cleanHost = rawDomain.replace(/^\./, '') || 'google.com';
  const cookiePath = String(raw.path || '/').startsWith('/') ? String(raw.path || '/') : `/${raw.path}`;

  const rawSameSite = raw.sameSite ? String(raw.sameSite).toLowerCase() : '';
  let sameSite = 'unspecified';
  if (rawSameSite === 'no_restriction' || rawSameSite === 'none') sameSite = 'no_restriction';
  else if (rawSameSite === 'lax') sameSite = 'lax';
  else if (rawSameSite === 'strict') sameSite = 'strict';

  const mustSecure =
    Boolean(raw.secure) ||
    sameSite === 'no_restriction' ||
    name.startsWith('__Secure-') ||
    name.startsWith('__Host-');

  const scheme = mustSecure ? 'https' : 'http';
  const details = {
    url: `${scheme}://${cleanHost}${cookiePath}`,
    name,
    value,
    path: cookiePath,
    secure: mustSecure,
    httpOnly: Boolean(raw.httpOnly),
    sameSite,
  };

  // Host-only cookies must omit `domain` in Electron's cookies.set()
  if (!raw.hostOnly && rawDomain.startsWith('.')) {
    details.domain = rawDomain;
  } else if (!raw.hostOnly && rawDomain && !name.startsWith('__Host-')) {
    details.domain = rawDomain;
  }

  if (!raw.session && typeof raw.expirationDate === 'number' && Number.isFinite(raw.expirationDate) && raw.expirationDate > 0) {
    details.expirationDate = raw.expirationDate;
  }

  return details;
}

ipcMain.handle('pool:openWebSession', async (_e, { sessionId, label }) => {
  const safeId = String(sessionId || `web_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '');
  return openWebSessionWindow(safeId, label);
});

ipcMain.handle('pool:importCookieSession', async (_e, { sessionId, label, cookies, openWindow = true }) => {
  const safeId = String(sessionId || `web_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '');
  const list = Array.isArray(cookies) ? cookies : [];
  if (list.length === 0) {
    throw new Error('No cookies provided for session import.');
  }

  const partition = `persist:gpool_${safeId}`;
  const ses = session.fromPartition(partition);
  let setCount = 0;
  let failedCount = 0;
  const errors = [];

  for (const rawCookie of list) {
    const details = normalizeElectronCookie(rawCookie);
    if (!details) {
      failedCount++;
      continue;
    }
    try {
      await ses.cookies.set(details);
      setCount++;
    } catch (err) {
      failedCount++;
      if (errors.length < 5) {
        errors.push(`${details.name}: ${err?.message || String(err)}`);
      }
    }
  }

  await ses.cookies.flushStore();

  let winInfo = null;
  if (openWindow) {
    winInfo = await openWebSessionWindow(safeId, label);
  }

  return {
    sessionId: safeId,
    partition,
    setCount,
    failedCount,
    errors,
    opened: Boolean(winInfo),
  };
});

ipcMain.handle('window:setTheme', async (_e, theme) => {
  if (mainWindow && !mainWindow.isDestroyed() && typeof mainWindow.setTitleBarOverlay === 'function') {
    const isLight = theme === 'light';
    mainWindow.setTitleBarOverlay({
      color: isLight ? '#d8dee9' : '#1f222b',
      symbolColor: isLight ? '#1e293b' : '#cfd6e3',
      height: 44,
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
  const p = getSettingsPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(settings, null, 2), 'utf-8');
  fs.renameSync(tmp, p);
  return true;
});

ipcMain.handle('system:specs', async () => {
  const cpuCores = Math.max(1, (os.cpus() || []).length);
  const totalRamGb = Math.round((os.totalmem() / (1024 ** 3)) * 10) / 10;
  // Local Offline mode uses heavy CPU/RAM -> strictly cap at 1-2 to prevent overheating & shutdowns
  let recommendedLocalConcurrency = 1;
  if (totalRamGb >= 24 && cpuCores >= 12) recommendedLocalConcurrency = 2;
  // Cloud Turbo Online mode runs STT + Translation + TTS over the internet (~5% local CPU) -> safe at 4-10x!
  let recommendedCloudConcurrency = 4;
  if (totalRamGb >= 14 && cpuCores >= 8) recommendedCloudConcurrency = 8;
  else if (totalRamGb >= 8 && cpuCores >= 4) recommendedCloudConcurrency = 5;
  else recommendedCloudConcurrency = 3;
  return {
    cpuCores,
    totalRamGb,
    recommendedConcurrency: recommendedCloudConcurrency,
    recommendedCloudConcurrency,
    recommendedLocalConcurrency,
  };
});

ipcMain.handle('engine:createWorkDir', async (_e, projectId) => {
  const dir = path.join(getWorkRoot(), projectId || `proj_${Date.now()}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
});

// ===== Online Auto-Updater (GitHub Releases / Generic HTTPS Server via electron-updater) =====
let _updaterInit = false;
let _autoUpdater = null;

function sendUpdateEvent(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update:event', payload);
  }
}

function getAutoUpdater() {
  if (_autoUpdater) return _autoUpdater;
  try {
    const mod = require('electron-updater');
    _autoUpdater = mod.autoUpdater;
    _autoUpdater.autoDownload = false;
    _autoUpdater.autoInstallOnAppQuit = true;
    _autoUpdater.allowPrerelease = false;
    if (!_updaterInit) {
      _updaterInit = true;
      _autoUpdater.on('checking-for-update', () => {
        sendUpdateEvent({ status: 'checking', message: 'Checking GitHub Releases for updates...' });
      });
      _autoUpdater.on('update-available', (info) => {
        sendUpdateEvent({
          status: 'available',
          version: info?.version || '',
          releaseDate: info?.releaseDate || '',
          releaseNotes: typeof info?.releaseNotes === 'string' ? info.releaseNotes : '',
          message: `New version v${info?.version || ''} is available!`,
        });
      });
      _autoUpdater.on('update-not-available', (info) => {
        sendUpdateEvent({
          status: 'not-available',
          version: info?.version || app.getVersion(),
          message: `You are on the latest version (v${app.getVersion()}).`,
        });
      });
      _autoUpdater.on('download-progress', (p) => {
        sendUpdateEvent({
          status: 'downloading',
          percent: Math.round(p?.percent || 0),
          bytesPerSecond: p?.bytesPerSecond || 0,
          transferred: p?.transferred || 0,
          total: p?.total || 0,
          message: `Downloading update... ${Math.round(p?.percent || 0)}%`,
        });
      });
      _autoUpdater.on('update-downloaded', (info) => {
        sendUpdateEvent({
          status: 'downloaded',
          version: info?.version || '',
          message: `Update v${info?.version || ''} downloaded! Click Restart & Install.`,
        });
      });
      _autoUpdater.on('error', (err) => {
        sendUpdateEvent({
          status: 'error',
          message: err?.message || String(err),
        });
      });
    }
    return _autoUpdater;
  } catch (err) {
    return null;
  }
}

function applyUpdateFeedSource(updater, source) {
  const raw = String(source || '').trim();
  if (!raw) return;
  if (/^https?:\/\//i.test(raw)) {
    updater.setFeedURL({ provider: 'generic', url: raw.replace(/\/+$/, '') });
  } else if (raw.includes('/')) {
    const [owner, repo] = raw.replace(/^github:/i, '').split('/').map((s) => s.trim());
    if (owner && repo) {
      updater.setFeedURL({ provider: 'github', owner, repo, releaseType: 'release' });
    }
  }
}

ipcMain.handle('update:getVersion', async () => app.getVersion());

ipcMain.handle('update:check', async (_e, customSource) => {
  const updater = getAutoUpdater();
  if (!updater) {
    return { ok: false, error: 'electron-updater module not available.' };
  }
  if (!app.isPackaged) {
    sendUpdateEvent({
      status: 'not-available',
      version: app.getVersion(),
      message: `Dev mode (v${app.getVersion()}). Online auto-update runs automatically in installed .exe.`,
    });
    return { ok: true, devMode: true, version: app.getVersion() };
  }
  try {
    let feed = String(customSource || '').trim();
    if (!feed) {
      try {
        const sPath = getSettingsPath();
        if (fs.existsSync(sPath)) {
          const st = JSON.parse(fs.readFileSync(sPath, 'utf-8'));
          feed = String(st.updateRepo || '').trim();
        }
      } catch {}
    }
    if (feed) applyUpdateFeedSource(updater, feed);
    const res = await updater.checkForUpdates();
    return { ok: true, version: res?.updateInfo?.version || app.getVersion() };
  } catch (err) {
    const msg = err?.message || String(err);
    sendUpdateEvent({ status: 'error', message: msg });
    return { ok: false, error: msg };
  }
});

ipcMain.handle('update:download', async () => {
  const updater = getAutoUpdater();
  if (!updater || !app.isPackaged) return { ok: false, error: 'Only available in installed .exe' };
  try {
    await updater.downloadUpdate();
    return { ok: true };
  } catch (err) {
    const msg = err?.message || String(err);
    sendUpdateEvent({ status: 'error', message: msg });
    return { ok: false, error: msg };
  }
});

ipcMain.handle('update:install', async () => {
  const updater = getAutoUpdater();
  if (!updater || !app.isPackaged) return false;
  setImmediate(() => {
    try {
      updater.quitAndInstall(false, true);
    } catch {}
  });
  return true;
});

// Silent auto-check 7s after launch in installed .exe
app.whenReady().then(() => {
  if (app.isPackaged) {
    setTimeout(() => {
      try {
        const updater = getAutoUpdater();
        if (!updater) return;
        let feed = '';
        try {
          const sPath = getSettingsPath();
          if (fs.existsSync(sPath)) {
            const st = JSON.parse(fs.readFileSync(sPath, 'utf-8'));
            feed = String(st.updateRepo || '').trim();
          }
        } catch {}
        if (feed) applyUpdateFeedSource(updater, feed);
        updater.checkForUpdates().catch(() => {});
      } catch {}
    }, 7000);
  }
});

ipcMain.handle('engine:run', async (_e, { command, payload }) => {
  try {
    const data = await runEngine(command, payload);
    return { __ok: true, data };
  } catch (err) {
    return { __ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('engine:cancel', async () => {
  const targets = heavyChildren.size > 0 ? Array.from(heavyChildren) : Array.from(activeChildren);
  if (targets.length === 0) return false;
  for (const child of targets) {
    try {
      if (process.platform === 'win32' && child.pid) {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
      } else {
        child.kill();
      }
    } catch {
      try { child.kill(); } catch {}
    }
    activeChildren.delete(child);
    heavyChildren.delete(child);
  }
  return true;
});

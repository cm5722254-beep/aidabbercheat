// Automated JS & Electron Production Code Protector (keeps dev source files 100% untouched!)
const fs = require('fs');
const path = require('path');
const JavaScriptObfuscator = require('javascript-obfuscator');

const ROOT = path.resolve(__dirname, '..');
const DIST_ASSETS = path.join(ROOT, 'dist', 'assets');
const ELECTRON_SRC = path.join(ROOT, 'electron');
const ELECTRON_OUT = path.join(ROOT, 'electron-dist');

const BASE_OPTS = {
  compact: true,
  controlFlowFlattening: false, // keep fast runtime speed!
  deadCodeInjection: false,
  debugProtection: false,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,
  rotateStringArray: true,
  selfDefending: false,
  shuffleStringArray: true,
  splitStrings: true,
  splitStringsChunkLength: 10,
  stringArray: true,
  stringArrayEncoding: ['rc4'],
  stringArrayThreshold: 0.75,
  unicodeEscapeSequence: false,
};

function obfuscateFile(srcPath, dstPath, extraOpts = {}) {
  const code = fs.readFileSync(srcPath, 'utf-8');
  const result = JavaScriptObfuscator.obfuscate(code, { ...BASE_OPTS, ...extraOpts });
  fs.mkdirSync(path.dirname(dstPath), { recursive: true });
  fs.writeFileSync(dstPath, result.getObfuscatedCode(), 'utf-8');
  const kb = (fs.statSync(dstPath).size / 1024).toFixed(1);
  console.log(`[PROTECT] Obfuscated ${path.relative(ROOT, dstPath)} (${kb} KB)`);
}

// 1. Obfuscate Electron main.cjs & preload.cjs into electron-dist/
fs.rmSync(ELECTRON_OUT, { recursive: true, force: true });
fs.mkdirSync(ELECTRON_OUT, { recursive: true });
for (const file of fs.readdirSync(ELECTRON_SRC)) {
  const srcP = path.join(ELECTRON_SRC, file);
  const dstP = path.join(ELECTRON_OUT, file);
  if (file.endsWith('.cjs') || file.endsWith('.js')) {
    obfuscateFile(srcP, dstP, { target: 'node' });
  } else if (fs.statSync(srcP).isFile()) {
    fs.copyFileSync(srcP, dstP);
  }
}

// 2. Obfuscate Vite production JS bundles in dist/assets/ and delete any .map files
if (fs.existsSync(DIST_ASSETS)) {
  for (const file of fs.readdirSync(DIST_ASSETS)) {
    const fullP = path.join(DIST_ASSETS, file);
    if (file.endsWith('.map')) {
      fs.unlinkSync(fullP);
      continue;
    }
    if (file.endsWith('.js')) {
      obfuscateFile(fullP, fullP, { target: 'browser', stringArrayThreshold: 0.65 });
    }
  }
}

console.log('[PROTECT] JS & Electron protection complete!');

# -*- mode: python ; coding: utf-8 -*-
import os
from PyInstaller.utils.hooks import collect_all

datas = []
binaries = []
hiddenimports = [
    'dub_engine_core',
    'mdx_separator',
    'spleeter_separator',
    'wave',
    'PIL',
    'PIL.Image',
    'PIL.ImageDraw',
    'numpy',
    'scipy',
    'scipy.signal',
    'asyncio',
    'concurrent.futures',
    'urllib.request',
    'urllib.parse',
    'urllib.error',
]

# Explicitly include our Cython-compiled native .pyd DLLs
native_out = os.path.abspath('_native_build/out')
for fn in os.listdir(native_out):
    if fn.endswith('.pyd'):
        binaries.append((os.path.join(native_out, fn), '.'))

for pkg in ('PIL', 'faster_whisper', 'ctranslate2', 'onnxruntime', 'edge_tts', 'soundfile', 'deep_translator', 'certifi'):
    tmp_ret = collect_all(pkg)
    datas += tmp_ret[0]
    binaries += tmp_ret[1]
    hiddenimports += tmp_ret[2]

a = Analysis(
    [os.path.join(native_out, 'dub_launcher.py')],
    pathex=[native_out],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['dub_engine'],
    noarchive=False,
    optimize=2,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='dub_engine',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name='dub_engine',
)

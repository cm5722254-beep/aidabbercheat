"""
Compile dub_engine.py, spleeter_separator.py, and mdx_separator.py into NATIVE C++ machine-code
.pyd DLLs using Cython + MSVC so ZERO Python source or .pyc bytecode of our engine exists in .exe!
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path
from setuptools import setup, Extension
from Cython.Build import cythonize

ENGINE_DIR = Path(__file__).resolve().parent
BUILD_STAGE = ENGINE_DIR / "_native_build"

def main():
    os.chdir(ENGINE_DIR)
    if BUILD_STAGE.exists():
        shutil.rmtree(BUILD_STAGE, ignore_errors=True)
    BUILD_STAGE.mkdir(parents=True, exist_ok=True)

    # Copy dub_engine.py -> dub_engine_core.py so launcher can import dub_engine_core cleanly
    core_py = BUILD_STAGE / "dub_engine_core.py"
    shutil.copy2(ENGINE_DIR / "dub_engine.py", core_py)
    spleeter_py = BUILD_STAGE / "spleeter_separator.py"
    shutil.copy2(ENGINE_DIR / "spleeter_separator.py", spleeter_py)
    mdx_py = BUILD_STAGE / "mdx_separator.py"
    shutil.copy2(ENGINE_DIR / "mdx_separator.py", mdx_py)

    extensions = [
        Extension("dub_engine_core", [str(core_py)]),
        Extension("spleeter_separator", [str(spleeter_py)]),
        Extension("mdx_separator", [str(mdx_py)]),
    ]

    old_argv = sys.argv
    sys.argv = [
        "build_native_engine.py",
        "build_ext",
        "--inplace",
        f"--build-temp={BUILD_STAGE / 'obj'}",
        f"--build-lib={BUILD_STAGE / 'lib'}",
    ]
    try:
        setup(
            name="ai_dubber_native",
            ext_modules=cythonize(
                extensions,
                compiler_directives={
                    "language_level": "3",
                    "annotation_typing": False,
                    "binding": True,
                },
                quiet=False,
            ),
        )
    finally:
        sys.argv = old_argv

    # Verify compiled .pyd files exist
    lib_dir = BUILD_STAGE / "lib"
    pyds = list(lib_dir.glob("*.pyd")) + list(ENGINE_DIR.glob("dub_engine_core*.pyd"))
    if not pyds:
        raise RuntimeError("Cython compilation did not produce .pyd files!")

    # Place compiled .pyd files into BUILD_STAGE/out alongside a tiny 3-line launcher
    out_dir = BUILD_STAGE / "out"
    out_dir.mkdir(parents=True, exist_ok=True)
    for p in list(lib_dir.glob("*.pyd")):
        shutil.copy2(p, out_dir / p.name)
    for name in ("dub_engine_core", "spleeter_separator", "mdx_separator"):
        for p in ENGINE_DIR.glob(f"{name}*.pyd"):
            shutil.move(str(p), str(out_dir / p.name))

    launcher = out_dir / "dub_launcher.py"
    launcher.write_text(
        "import dub_engine_core\n"
        "if __name__ == '__main__':\n"
        "    dub_engine_core.main()\n",
        encoding="utf-8",
    )

    built_names = [p.name for p in out_dir.glob("*.pyd")]
    print("NATIVE_PYD_COMPILED_OK:", built_names)

if __name__ == "__main__":
    main()

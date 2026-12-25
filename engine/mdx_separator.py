import gc
import os
import sys
import urllib.request
from pathlib import Path
import numpy as np
import onnxruntime as ort
import soundfile as sf

MODEL_FILENAME = "UVR-MDX-NET-Inst_HQ_3.onnx"
MODEL_URL = "https://huggingface.co/seanghay/uvr_models/resolve/main/UVR-MDX-NET-Inst_HQ_3.onnx"

# Standard UVR-MDX-NET-Inst_HQ_3.onnx parameters
N_FFT = 6144
HOP = 1024
DIM_F = 3072
DIM_T = 256
COMPENSATION = 1.035


def get_model_path() -> str:
    if getattr(sys, "frozen", False):
        base = Path(sys.executable).parent
    else:
        base = Path(__file__).parent
    models_dir = base / "models"
    models_dir.mkdir(parents=True, exist_ok=True)
    return str(models_dir / MODEL_FILENAME)


def ensure_model(progress_cb=None) -> str:
    path = get_model_path()
    if os.path.exists(path) and os.path.getsize(path) > 10_000_000:
        return path
    if progress_cb:
        progress_cb(15, "Downloading AI Vocal Remover model (UVR-MDX-NET-Inst_HQ_3, ~50MB, one-time)...")
    tmp = path + ".tmp"
    req = urllib.request.Request(MODEL_URL, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=300) as resp, open(tmp, "wb") as f:
        while True:
            chunk = resp.read(1024 * 1024)
            if not chunk:
                break
            f.write(chunk)
    os.replace(tmp, path)
    return path


def _stft_torch_compat(wav: np.ndarray, n_fft: int, hop: int, window: np.ndarray) -> np.ndarray:
    """
    Match torch.stft(wav, n_fft, hop_length=hop, window=hann_periodic, center=True, normalized=False).
    wav: (2, L) float32
    returns: (2, n_fft // 2 + 1, T) complex64
    """
    pad = n_fft // 2
    padded = np.pad(wav, ((0, 0), (pad, pad)), mode="reflect")
    n_frames = 1 + (padded.shape[1] - n_fft) // hop
    # Strided framing for fast vectorized FFT
    stride_ch, stride_s = padded.strides
    frames = np.lib.stride_tricks.as_strided(
        padded,
        shape=(wav.shape[0], n_frames, n_fft),
        strides=(stride_ch, hop * stride_s, stride_s),
    )
    windowed = frames * window[None, None, :]
    spec = np.fft.rfft(windowed, n=n_fft, axis=-1)  # (2, T, F)
    return np.transpose(spec, (0, 2, 1)).astype(np.complex64)  # (2, F, T)


def _istft_torch_compat(spec: np.ndarray, n_fft: int, hop: int, window: np.ndarray, length: int) -> np.ndarray:
    """
    Match torch.istft(spec, n_fft, hop_length=hop, window=hann_periodic, center=True, length=length).
    spec: (2, F, T) complex64
    returns: (2, length) float32
    """
    n_ch, _, n_frames = spec.shape
    pad = n_fft // 2
    out_len = n_fft + hop * (n_frames - 1)
    frames = np.fft.irfft(np.transpose(spec, (0, 2, 1)), n=n_fft, axis=-1) * window[None, None, :]  # (2, T, n_fft)

    out = np.zeros((n_ch, out_len), dtype=np.float32)
    win_sum = np.zeros(out_len, dtype=np.float32)
    w2 = (window ** 2).astype(np.float32)

    for t in range(n_frames):
        pos = t * hop
        out[:, pos:pos + n_fft] += frames[:, t, :]
        win_sum[pos:pos + n_fft] += w2

    win_sum = np.maximum(win_sum, 1e-8)
    out /= win_sum[None, :]
    return out[:, pad:pad + length]


def separate_vocals_mdx(input_wav: str, bgm_out: str, vocals_out: str, progress_cb=None, max_threads: int = 0):
    """
    Removes human speech/vocals completely using UVR-MDX-NET-Inst_HQ_3 ONNX,
    keeping background music & sound effects clean.
    Memory-efficient & thermal-safe (DirectML GPU if available, capped CPU threads, immediate GC).
    """
    model_path = ensure_model(progress_cb)

    if progress_cb:
        progress_cb(25, "Loading AI Vocal Remover (UVR-MDX-NET-Inst_HQ_3)...")

    cpu_cores = os.cpu_count() or 2
    if max_threads and max_threads > 0:
        safe_threads = max(1, min(4, int(max_threads)))
    else:
        safe_threads = max(1, min(3, cpu_cores // 4 if cpu_cores >= 8 else max(1, cpu_cores // 2)))

    sess_opts = ort.SessionOptions()
    sess_opts.intra_op_num_threads = safe_threads
    sess_opts.inter_op_num_threads = 1
    sess_opts.enable_mem_pattern = False
    sess_opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL

    avail_providers = ort.get_available_providers()
    providers = []
    if "DmlExecutionProvider" in avail_providers:
        providers.append("DmlExecutionProvider")
    elif "CUDAExecutionProvider" in avail_providers:
        providers.append("CUDAExecutionProvider")
    providers.append("CPUExecutionProvider")

    try:
        session = ort.InferenceSession(model_path, sess_options=sess_opts, providers=providers)
    except Exception:
        session = ort.InferenceSession(model_path, sess_options=sess_opts, providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name
    in_shape = session.get_inputs()[0].shape

    dim_f = int(in_shape[2]) if isinstance(in_shape[2], int) else DIM_F
    dim_t = int(in_shape[3]) if isinstance(in_shape[3], int) else DIM_T

    with open(input_wav, "rb") as f_in:
        audio, sr = sf.read(f_in, dtype="float32", always_2d=True)
    if audio.shape[1] == 1:
        audio = np.repeat(audio, 2, axis=1)
    elif audio.shape[1] > 2:
        audio = audio[:, :2]
    mix = np.ascontiguousarray(audio.T)  # (2, N)
    del audio
    orig_len = mix.shape[1]

    window = np.hanning(N_FFT + 1)[:-1].astype(np.float32)  # Periodic Hann window
    chunk_size = HOP * (dim_t - 1)
    trim = N_FFT // 2
    gen_size = chunk_size - 2 * trim

    # Pad mix for seamless overlap-free chunk processing
    pad_right = gen_size - (orig_len % gen_size) if (orig_len % gen_size) != 0 else 0
    padded_mix = np.pad(mix, ((0, 0), (trim, trim + pad_right)), mode="constant")

    num_chunks = (padded_mix.shape[1] - 2 * trim) // gen_size
    # Pre-allocate output buffer directly to avoid doubling RAM on long episodes / low-RAM PCs
    bgm = np.zeros((2, orig_len), dtype=np.float32)

    for idx in range(num_chunks):
        if progress_cb:
            pct = 30 + int((idx / max(num_chunks, 1)) * 65)
            progress_cb(pct, f"AI removing original vocals (chunk {idx + 1}/{num_chunks})...")

        start = idx * gen_size
        chunk = padded_mix[:, start:start + chunk_size]
        spec = _stft_torch_compat(chunk, N_FFT, HOP, window)  # (2, F_full, dim_t)
        spec_trim = spec[:, :dim_f, :dim_t]

        # Pack [L_real, L_imag, R_real, R_imag] -> (1, 4, dim_f, dim_t)
        x_in = np.stack([
            spec_trim[0].real,
            spec_trim[0].imag,
            spec_trim[1].real,
            spec_trim[1].imag,
        ], axis=0)[None, :, :, :].astype(np.float32)

        pred = session.run(None, {input_name: x_in})[0][0]  # (4, dim_f, dim_t)

        pred_spec = np.zeros_like(spec)
        pred_spec[0, :dim_f, :dim_t] = pred[0] + 1j * pred[1]
        pred_spec[1, :dim_f, :dim_t] = pred[2] + 1j * pred[3]

        # Soft Wiener vocal-bleed suppressor: eliminates faint scratchy/metallic vocal artifacts
        # ('រ៉ែរ៉ែៗ') in BGM bins where original speech strongly dominates, while keeping pure BGM & SFX crisp!
        mag_inst = np.abs(pred_spec[:, :dim_f, :dim_t])
        mag_voc = np.abs(spec[:, :dim_f, :dim_t] - pred_spec[:, :dim_f, :dim_t])
        ratio = mag_inst / (mag_inst + mag_voc + 1e-7)
        # Smooth suppression curve: keeps bins where inst >= voc untouched, attenuates vocal-dominated bleed
        soft_mask = np.clip((ratio - 0.18) / 0.32, 0.08, 1.0)
        pred_spec[:, :dim_f, :dim_t] *= soft_mask

        est_chunk = _istft_torch_compat(pred_spec, N_FFT, HOP, window, chunk_size)
        valid_out = est_chunk[:, trim:trim + gen_size]
        write_end = min(start + gen_size, orig_len)
        write_len = write_end - start
        if write_len > 0:
            bgm[:, start:write_end] = valid_out[:, :write_len]

    del padded_mix, session
    bgm *= COMPENSATION
    np.clip(bgm, -1.0, 1.0, out=bgm)
    os.makedirs(os.path.dirname(os.path.abspath(bgm_out)), exist_ok=True)
    with open(bgm_out, "wb") as f_bgm:
        sf.write(f_bgm, bgm.T, sr, format="WAV", subtype="PCM_16")

    # Compute vocals in-place to save RAM
    mix -= bgm
    del bgm
    np.clip(mix, -1.0, 1.0, out=mix)
    os.makedirs(os.path.dirname(os.path.abspath(vocals_out)), exist_ok=True)
    with open(vocals_out, "wb") as f_voc:
        sf.write(f_voc, mix.T, sr, format="WAV", subtype="PCM_16")
    del mix
    gc.collect()

    if progress_cb:
        progress_cb(100, "AI vocal removal complete (original speech removed, BGM & SFX preserved).")

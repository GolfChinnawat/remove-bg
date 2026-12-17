"""Offline model allowlist. Optional checkpoints are for evaluation only."""
import hashlib
import logging
import os
from pathlib import Path
from threading import Lock

from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault("NUMBA_CACHE_DIR", str(ROOT / ".u2net" / "numba"))
MODEL = "bria-rmbg"
DIGEST = "5b486f08200f513f460da46dd701db5fbb47d79b4be4b708a19444bcd4e79958"
# rembg 2.0.81 identities are secondary checks, never used instead of SHA-256.
CANDIDATES = {
    "birefnet-general-lite": "4fab47adc4ff364be1713e97b7e66334",
    "birefnet-general": "7a35a0141cbbc80de11d9c9a28f52697",
}
_init_lock = Lock()
log = logging.getLogger("uvicorn.error")


def model_path(model=MODEL, sha256=None):
    relative = Path("models") / model / (model + ".onnx")
    paths = [ROOT / ".u2net" / relative]
    if model == MODEL:
        sha256 = DIGEST
        xdg = Path(os.getenv("XDG_DATA_HOME", Path.home()))
        home = Path(os.getenv("U2NET_HOME") or os.getenv("REMBG_HOME") or
                    (xdg / "rembg" if "XDG_DATA_HOME" in os.environ else xdg / ".rembg"))
        legacy = Path(os.getenv("U2NET_HOME") or xdg / ".u2net")
        paths.extend((home / relative, legacy / relative.name))
    elif model not in CANDIDATES or not sha256 or len(sha256) != 64:
        raise ValueError("The approved checkpoint and a trusted SHA-256 are required")
    for path in paths:
        if not path.is_file():
            continue
        with path.open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != sha256.lower():
                continue
            if model in CANDIDATES:
                f.seek(0)
                if hashlib.file_digest(f, "md5").hexdigest() != CANDIDATES[model]:
                    continue
            return path
    raise HTTPException(503, "ไม่พบโมเดลที่ถูกต้องในเครื่อง โปรดตรวจสอบตาม README")


def providers(available, gpu):
    if gpu and "CUDAExecutionProvider" in available:
        return ["CUDAExecutionProvider", "CPUExecutionProvider"]
    if gpu:
        log.warning("CUDA unavailable, using CPU")
    return ["CPUExecutionProvider"]


def create_session(model=MODEL, threads=2, sha256=None, gpu=False):
    if threads not in (2, 4, 6, 8):
        raise ValueError("Unsupported thread count")
    path = model_path(model, sha256)
    import onnxruntime as ort
    import rembg
    from rembg.sessions import sessions

    opts = ort.SessionOptions()
    opts.intra_op_num_threads = threads
    opts.inter_op_num_threads = 1
    opts.enable_cpu_mem_arena = False
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
    opts.add_session_config_entry("session.disable_prepacking", "1")
    opts.add_session_config_entry("session.intra_op.allow_spinning", "0")
    selected = providers(ort.get_available_providers(), gpu)
    cls = sessions[model]
    # rembg has no offline switch. Use only the local verified file during init.
    with _init_lock:
        resolver = vars(cls)["download_models"]
        try:
            cls.download_models = classmethod(lambda cls, *args, **kwargs: str(path))
            try:
                return rembg.new_session(model, sess_opts=opts, providers=selected)
            except Exception:
                if "CUDAExecutionProvider" not in selected:
                    raise
                log.warning("GPU initialization failed, retrying on CPU")
                return rembg.new_session(model, sess_opts=opts, providers=["CPUExecutionProvider"])
        finally:
            cls.download_models = resolver


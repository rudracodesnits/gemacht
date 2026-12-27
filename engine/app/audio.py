import subprocess
from pathlib import Path

import numpy as np


def format_of(path):
    with open(path, "rb") as f:
        h = f.read(16)
    for prefix, fmt in [
        (b"RIFF", "wav"),
        (b"fLaC", "flac"),
        (b"OggS", "ogg"),
        (b"\x1aE\xdf\xa3", "matroska"),
        (b"ID3", "mp3"),
    ]:
        if h.startswith(prefix):
            return fmt
    if h[4:8] == b"ftyp":
        return "mov"
    if len(h) > 1 and h[0] == 255:
        return "aac" if h[1] & 6 == 0 else "mp3"
    raise ValueError("Unsupported audio container")


def decode(path, rate, limit=12):
    path = Path(path).resolve(strict=True)
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-nostdin",
        "-max_alloc",
        "33554432",
        "-protocol_whitelist",
        "file",
        "-threads",
        "1",
        "-filter_threads",
        "1",
        "-f",
        format_of(path),
        "-i",
        str(path),
        "-map",
        "0:a:0",
        "-vn",
        "-t",
        str(limit + 1),
        "-ac",
        "1",
        "-ar",
        str(rate),
        "-f",
        "f32le",
        "pipe:1",
    ]
    result = subprocess.run(
        cmd,
        check=False,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        timeout=6 if limit <= 12 else 90,
    )
    x = np.frombuffer(result.stdout, dtype="<f4").copy()
    if (
        result.returncode
        or not 1.8 * rate <= len(x) <= limit * rate
        or not np.isfinite(x).all()
    ):
        raise ValueError("Invalid audio or duration")
    x -= x.mean()
    if np.std(x) < 1e-5:
        raise ValueError("Silent audio")
    return x / np.max(np.abs(x))

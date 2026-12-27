from dataclasses import dataclass

import numpy as np
from scipy.fft import rfft
from scipy.ndimage import maximum_filter
from scipy.signal.windows import hann


@dataclass(frozen=True)
class Config:
    version: int = 1
    rate: int = 11025
    size: int = 2048
    hop: int = 256
    neighborhood: tuple = (9, 21)
    floor_db: int = 12
    density: int = 36
    min_dt: int = 3
    max_dt: int = 70
    bandwidth: int = 650
    fanout: int = 8
    fq: int = 3
    tq: int = 3
    max_keys: int = 260


def spectrum(x, c):
    frames = np.lib.stride_tricks.sliding_window_view(x, c.size)[:: c.hop]
    mag = np.abs(rfft(frames * hann(c.size, sym=False).astype("f"), axis=1))
    return 20 * np.log10(mag + 1e-8)


def peaks(x, c):
    # Fixed-size blocks with context across seams.
    block = 512
    out = []
    for start in range(0, (len(x) - c.size) // c.hop + 1, block):
        base = max(0, start - 10)
        s = spectrum(x[base * c.hop : (start + block + 10) * c.hop + c.size], c)
        noise = np.median(s, axis=1, keepdims=True)
        maxima = maximum_filter(s, size=c.neighborhood)
        t, f = np.where((s == maxima) & (s > noise + c.floor_db) & (s > s.max() - 58))
        out.extend(
            (int(i + base), int(j), float(s[i, j]))
            for i, j in zip(t, f)
            if start <= i + base < start + block and 20 <= j <= 900
        )
    return out


def encode(a, b, dt, c):
    return ((a // c.fq) << 22) | ((b // c.fq) << 11) | (dt // c.tq)


def extract(x, c):
    groups = {}
    for p in peaks(x, c):
        groups.setdefault(p[0] * c.hop // c.rate, []).append(p)
    points = []
    for group in groups.values():
        bands = {}
        for p in sorted(group, key=lambda p: -p[2]):
            band = p[1] // 150
            bands.setdefault(band, []).append(p)
        points.extend(
            sorted(group, key=lambda p: (bands[p[1] // 150].index(p), -p[2]))[
                : c.density
            ]
        )
    points.sort()
    pairs = []
    counts = {}
    for i, (t, a, _) in enumerate(points):
        sec = t * c.hop // c.rate
        n = 0
        for j in range(i + 1, len(points)):
            u, b, _ = points[j]
            if u - t > c.max_dt or n >= c.fanout or counts.get(sec, 0) >= c.max_keys:
                break
            if u - t < c.min_dt or abs(a - b) > c.bandwidth or abs(a - b) < 4:
                continue
            pairs.append((encode(a, b, u - t, c), t, u))
            counts[sec] = counts.get(sec, 0) + 1
            n += 1
    return points, pairs

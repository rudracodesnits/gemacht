"""Only imported by the opt-in development endpoints."""

import numpy as np

from .features import spectrum


def diagnostics(x, c, info, rank):
    s = spectrum(x, c)
    image = np.clip(
        (s[:, :1024].reshape(len(s), 256, 4).max(axis=2) - s.max() + 65) * 255 / 65,
        0,
        255,
    ).astype("uint8")
    wave = x[: len(x) // 500 * 500].reshape(500, -1)
    return {
        "wave": np.max(np.abs(wave), axis=1).tolist(),
        "image": image.tolist(),
        "points": info.get("points", []),
        "pairs": info.get("pairs", []),
        "candidates": rank[:10],
        "histogram": dict(info.get("histograms", {}).get(rank[0]["id"], {}))
        if rank
        else {},
        "hop": c.hop / c.rate,
        "fq": c.fq,
    }

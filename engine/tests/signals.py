import numpy as np


def signal(seed, seconds=22, rate=11025):
    rng = np.random.default_rng(seed)
    t = np.arange(seconds * rate) / rate
    x = np.zeros_like(t)
    for _ in range(3):
        freq = np.repeat(rng.uniform(170, 3800, seconds * 5), rate // 5)
        phase = np.cumsum(freq + 14 * np.sin(29 * t)) * 2 * np.pi / rate
        x += np.sin(phase) * (0.6 + 0.35 * np.cos(t * rng.uniform(5, 24)))
    x[::3571] += 0.5
    return (x * 0.22).astype("f")

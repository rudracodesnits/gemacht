"""Sequential evaluation. No media leaves the temporary directory."""

import argparse
import platform
import resource
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

from app.audio import decode
from app.features import Config, extract
from app.match import identify
from app.store import Catalog
from tests.signals import signal

R = 11025


def distort(x, case, rng):
    if case == "quiet":
        return 0.04 * x
    if case == "noise":
        return x + rng.normal(0, 0.09, len(x))
    if case == "interference":
        return x + 0.45 * signal(88, 10)[: len(x)]
    if case == "bandpass":
        return sosfilt(butter(3, [300, 3400], fs=R, btype="band", output="sos"), x)
    if case == "echo":
        return x + 0.35 * np.pad(x[:-900], (900, 0))
    return x


def report(rows):
    pos = [r for r in rows if r["case"] != "unknown"]
    neg = [r for r in rows if r["case"] == "unknown"]
    correct = [r for r in pos if r["correct"]]
    ms = [r["ms"] for r in rows]
    return " | ".join(
        map(
            str,
            [
                len(pos),
                len(correct),
                sum(r["top5"] for r in pos),
                sum(not r["accepted"] for r in pos),
                sum(r["accepted"] for r in neg),
                len(neg),
                round(np.median([r["error"] for r in correct]) * 1000, 1)
                if correct
                else "-",
                round(np.median(ms), 1),
                round(np.percentile(ms, 95), 1),
            ],
        )
    )


def run(root, c, n, seed, dev=False, files=None):
    cat = Catalog(root / "db", c)
    start = perf_counter()
    peak_count = 0
    for i in range(n):
        p = files[i] if files else root / f"{i}.wav"
        if not files:
            sf.write(p, signal(seed + i), R)
        cat.index(p)
    elapsed = perf_counter() - start
    stats = cat.stats()
    cat.db.execute("pragma wal_checkpoint(TRUNCATE)")
    size = (root / "db").stat().st_size
    rows = []
    rng = np.random.default_rng(seed)
    cases = (
        ["clean", "noise", "unknown"]
        if dev
        else [
            "clean",
            "quiet",
            "noise",
            "interference",
            "mp3",
            "resample",
            "bandpass",
            "echo",
            "unknown",
        ]
    )
    for i in range(min(n, 2 if dev else 4)):
        x = decode(files[i], R, 900) if files else signal(seed + i)
        peak_count += len(extract(x[: 20 * R], c)[0])
        for duration in [3, 5] if dev else [2, 3, 5, 8, 10]:
            for case in cases:
                source = signal(seed + 200 + i) if case == "unknown" else x
                a = int(rng.integers(0, len(source) - duration * R))
                y = distort(source[a : a + duration * R], case, rng)
                q = root / "q.wav"
                if case == "resample":
                    sf.write(q, resample_poly(y, 640, 441), 16000)
                else:
                    sf.write(q, y, R)
                if case == "mp3":
                    subprocess.run(
                        [
                            "ffmpeg",
                            "-loglevel",
                            "error",
                            "-y",
                            "-i",
                            str(q),
                            "-b:a",
                            "48k",
                            str(q.with_suffix(".mp3")),
                        ],
                        check=True,
                    )
                    q = q.with_suffix(".mp3")
                before = perf_counter()
                status, rank = identify(cat, decode(q, R))
                ms = (perf_counter() - before) * 1000
                accepted = status == "success"
                rows.append(
                    {
                        "case": case,
                        "duration": duration,
                        "accepted": accepted,
                        "correct": accepted and rank[0]["id"] == i + 1,
                        "top5": i + 1 in [v["id"] for v in rank[:5]],
                        "error": abs(rank[0]["offsetSeconds"] - a / R)
                        if rank
                        else None,
                        "ms": ms,
                    }
                )
    cat.db.close()
    print(
        f"\n### {'Development' if dev else 'Evaluation'} · {n} tracks · hop {c.hop} · fan-out {c.fanout}\n"
    )
    print(
        f"{stats['seconds']:.1f}s indexed in {elapsed:.2f}s ({stats['seconds'] / elapsed:.1f}× realtime), {stats['fingerprints'] / stats['seconds']:.1f} keys/s, {peak_count / (20 * min(n, 2 if dev else 4)):.1f} peaks/s on sampled tracks, {size * 60 / stats['seconds'] / 1024:.1f} KiB/min.\n"
    )
    print(
        "| Slice | In | Correct accepted | Raw top 5 | Misses | False accepts | Out | Median offset error ms | Median ms | P95 ms |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|"
    )
    print("| All |", report(rows), "|")
    if not dev:
        for key in [2, 3, 5, 8, 10] + cases:
            print(
                "|",
                key,
                "|",
                report([r for r in rows if key in (r["case"], r["duration"])]),
                "|",
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("files", nargs="*", type=Path)
    files = parser.parse_args().files
    print(
        "# Recognition benchmark\n\n",
        platform.platform(),
        platform.python_version(),
        "authorized files" if files else "synthetic only",
    )
    for hop, fan, n in (
        [(256, 8, len(files))] if files else [(512, 6, 3), (256, 8, 3), (256, 8, 10)]
    ):
        dev = not files and n == 3
        with TemporaryDirectory() as temp:
            run(
                Path(temp),
                Config(hop=hop, fanout=fan),
                n,
                50 if dev else 100,
                dev,
                files,
            )
    rss, child = (resource.getrusage(i).ru_maxrss / 1024 for i in [0, -1])
    print(f"\nPeak process RSS {rss:.1f} MiB, largest child {child:.1f} MiB.")

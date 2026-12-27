import numpy as np
import soundfile as sf

from app.audio import decode
from app.match import identify
from app.store import Catalog

from .signals import signal


def test_acceptance(tmp_path):
    cat = Catalog(tmp_path / "test.db")
    p = tmp_path / "track.wav"
    for n in range(3):
        p = tmp_path / f"{n}.wav"
        sf.write(p, signal(n), 11025)
        cat.index(p)
    start = int(np.random.default_rng(34).integers(11025, 16 * 11025))
    for seed in [1, 99]:
        q = tmp_path / "q.wav"
        sf.write(q, signal(seed)[start : start + 55125], 11025)
        status, rank = identify(cat, decode(q, 11025))
        print(start / 11025, status, rank[:1])
        if seed == 1:
            assert status == "success" and rank[0]["id"] == 2
            assert abs(rank[0]["offsetSeconds"] - start / 11025) < 0.05
        else:
            assert status != "success"


import sqlite3

import pytest

from app.features import Config, extract, spectrum


def test_noise_and_ambiguity(tmp_path):
    cat = Catalog(tmp_path / "a.db")
    x = signal(7)
    sf.write(tmp_path / "a.wav", x, 11025)
    cat.index(tmp_path / "a.wav")
    noisy = x[34567:89692] + np.random.default_rng(9).normal(0, 0.085, 55125)
    assert identify(cat, noisy)[0] == "success"
    sf.write(tmp_path / "b.wav", x * 0.9, 11025)
    cat.index(tmp_path / "b.wav")
    assert identify(cat, noisy)[0] == "ambiguous"
    assert identify(cat, np.zeros(50000))[0] == "insufficient_audio"


def test_store(tmp_path):
    db = tmp_path / "a.db"
    cat = Catalog(db)
    p = tmp_path / "a.wav"
    sf.write(p, signal(4), 11025)
    assert cat.index(p) == cat.index(p)
    cat.db.execute(
        "CREATE TRIGGER interrupt BEFORE INSERT ON fingerprints BEGIN SELECT RAISE(ABORT,'interrupt'); END"
    )
    with pytest.raises(sqlite3.IntegrityError):
        cat.index(p, force=True)
    assert identify(cat, signal(4)[:55125])[0] == "success"
    cat.db.executescript("DROP INDEX by_track; PRAGMA user_version=1;")
    cat.db.close()
    cat = Catalog(db)
    assert cat.db.execute("pragma user_version").fetchone()[0] == 2
    assert cat.remove(1) == 1
    assert not cat.db.execute("select * from fingerprints").fetchone()
    with pytest.raises(ValueError):
        Catalog(db, Config(hop=512))


def test_features(tmp_path):
    c = Config()
    p = tmp_path / "stereo.wav"
    x = signal(3, 3, 22050)
    sf.write(p, np.column_stack([x, x]), 22050)
    y = decode(p, c.rate)
    assert y.shape == (33075,)
    assert spectrum(y, c).shape[1] == 1025
    peaks, pairs = extract(y, c)
    assert peaks and pairs and pairs == extract(y, c)[1]
    assert all(c.min_dt <= u - t <= c.max_dt for k, t, u in pairs)
    sf.write(p, np.zeros(33075), 11025)
    with pytest.raises(ValueError):
        decode(p, 11025)
    p.write_bytes(b"fake")
    with pytest.raises(ValueError):
        decode(p, 11025)


@pytest.mark.parametrize("ext", ["mp3", "flac", "ogg", "webm", "m4a", "aac", "mp4"])
def test_formats(tmp_path, ext):
    import subprocess

    p = tmp_path / "q.wav"
    sf.write(p, signal(8, 3), 11025)
    dest = p.with_suffix("." + ext)
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-i", str(p), str(dest)], check=True
    )
    assert len(decode(dest, 11025)) >= 3 * 11025 - 1024


def test_repetitive_and_sweep_rejection(tmp_path):
    from scipy.signal import chirp

    cat = Catalog(tmp_path / "test.db")
    path = tmp_path / "track.wav"
    sf.write(path, signal(15), 11025)
    cat.index(path)
    t = np.arange(55125) / 11025
    for x in (
        np.sin(2 * np.pi * 660 * t),
        chirp(t, 100, 5, 4000),
        np.random.default_rng(77).normal(size=t.size),
    ):
        assert identify(cat, x)[0] != "success"

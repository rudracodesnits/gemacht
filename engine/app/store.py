import hashlib
import json
import os
import sqlite3
import subprocess
from dataclasses import asdict
from pathlib import Path

from .audio import decode, format_of
from .features import Config, extract

DEFAULT_CONFIG = Config()


class Catalog:
    def __init__(self, path=None, c=DEFAULT_CONFIG):
        self.c = c
        self.db = d = sqlite3.connect(
            path or os.getenv("ENGINE_DB", "catalog.sqlite"), timeout=4
        )
        d.row_factory = sqlite3.Row
        d.execute("PRAGMA foreign_keys=ON")
        d.execute("PRAGMA journal_mode=WAL")
        version = d.execute("pragma user_version").fetchone()[0]
        if version > 2:
            raise ValueError("Unsupported schema")
        if not version:
            d.executescript(Path(__file__).with_name("schema.sql").read_text())
        if version < 2:
            d.executescript(
                "BEGIN IMMEDIATE; CREATE INDEX IF NOT EXISTS by_track ON fingerprints(track_id); PRAGMA user_version=2;COMMIT;"
            )
        config = json.dumps(asdict(c), sort_keys=True)
        if not d.execute("SELECT 1 FROM index_metadata").fetchone():
            with d:
                d.execute(
                    "INSERT INTO index_metadata(configuration,algorithm_version) SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM index_metadata)",
                    (config, c.version),
                )
        if (
            d.execute("SELECT configuration FROM index_metadata").fetchone()[0]
            != config
        ):
            raise ValueError("Incompatible index. Build a new database.")

    def stats(self):
        return dict(
            self.db.execute(
                "SELECT count(*) tracks,total(duration) seconds,coalesce(sum(fingerprint_count),0) fingerprints FROM tracks"
            ).fetchone()
        )

    def remove(self, track):
        with self.db:
            return self.db.execute("DELETE FROM tracks WHERE id=?", (track,)).rowcount

    def index(self, path, force=False, **override):
        path = Path(path).resolve(strict=True)
        if not path.is_file() or path.stat().st_size > 512 * 1024**2:
            raise ValueError("Invalid reference")
        with path.open("rb") as f:
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        old = self.db.execute(
            "SELECT * FROM tracks WHERE path=?", (str(path),)
        ).fetchone()
        same = self.db.execute(
            "SELECT id FROM tracks WHERE source_identifier=?", (digest,)
        ).fetchone()
        if same and (not old or not (force or override)):
            return same[0]
        x = decode(path, self.c.rate, 900)
        _, pairs = extract(x, self.c)
        keys = {(k, t) for k, t, _ in pairs}
        if len(keys) < 15:
            raise ValueError("Insufficient landmarks")
        tags = (
            json.loads(
                subprocess.check_output(
                    [
                        "ffprobe",
                        "-v",
                        "quiet",
                        "-protocol_whitelist",
                        "file",
                        "-f",
                        format_of(path),
                        "-show_entries",
                        "format_tags=title,artist,album,date,genre",
                        "-of",
                        "json",
                        str(path),
                    ],
                    timeout=10,
                )
            )
            .get("format", {})
            .get("tags", {})
        )
        m = {
            "title": path.stem,
            "artist": "Unknown Artist",
            "album": "",
            "date": None,
            "genre": None,
            "artwork": None,
            **{k.lower(): v for k, v in tags.items()},
        }
        if force and old:
            m.update(
                title=old["title"],
                artist=old["artist"],
                album=old["album"],
                date=old["release_date"],
                genre=old["genre"],
                artwork=old["artwork_reference"],
            )
        m.update(override)
        with self.db as d:
            if old:
                d.execute("DELETE FROM tracks WHERE id=?", (old["id"],))
            tid = d.execute(
                "INSERT INTO tracks(id,path,source_identifier,title,artist,album,duration,release_date,genre,artwork_reference,fingerprint_version,fingerprint_count) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                (
                    old["id"] if old else None,
                    str(path),
                    digest,
                    m["title"],
                    m["artist"],
                    m["album"],
                    len(x) / self.c.rate,
                    m["date"],
                    m["genre"],
                    m["artwork"],
                    self.c.version,
                    len(keys),
                ),
            ).lastrowid
            d.executemany(
                "INSERT INTO fingerprints VALUES(?,?,?)", ((k, tid, t) for k, t in keys)
            )
        return tid

    def lookup(self, keys):
        keys = list(keys)
        for i in range(0, len(keys), 400):
            batch = keys[i : i + 400]
            sql = (
                "SELECT * FROM fingerprints WHERE fingerprint_key IN ("
                + ",".join("?" * len(batch))
                + ") ORDER BY fingerprint_key"
            )
            yield from self.db.execute(sql, batch)

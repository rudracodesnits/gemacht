import argparse
from pathlib import Path

from .store import Catalog


def main():
    p = argparse.ArgumentParser()
    g = p.add_mutually_exclusive_group(required=True)
    for name in ["file", "directory", "remove"]:
        g.add_argument("--" + name)
    for name in ["stats", "check", "reindex", "list"]:
        g.add_argument("--" + name, action="store_true")
    fields = ["title", "artist", "album", "genre", "date", "artwork"]
    for name in fields:
        p.add_argument("--" + name)
    a = p.parse_args()
    cat = Catalog()
    if a.stats:
        return print(cat.stats())
    if a.remove:
        return print("Removed", cat.remove(int(a.remove)))
    if a.check:
        if (
            cat.db.execute("pragma integrity_check").fetchone()[0] != "ok"
            or cat.db.execute("pragma foreign_key_check").fetchone()
            or cat.db.execute(
                "select id from tracks where fingerprint_count!=(select count(*) from fingerprints where track_id=tracks.id)"
            ).fetchone()
        ):
            raise SystemExit("Invalid index")
        return print("OK")
    if a.list:
        for row in cat.db.execute(
            "select id,title,artist,duration,fingerprint_count from tracks"
        ):
            print(dict(row))
        return
    if a.reindex:
        paths = [r[0] for r in cat.db.execute("select path from tracks")]
    elif a.directory:
        if not Path(a.directory).is_dir():
            p.error("Directory missing")
        paths = (
            f
            for f in Path(a.directory).rglob("*")
            if f.suffix.lower()[1:]
            in ["wav", "mp3", "flac", "ogg", "webm", "m4a", "aac", "mp4"]
        )
    else:
        paths = [a.file]
    failures = 0
    for i, path in enumerate(paths, 1):
        try:
            print(
                i,
                path,
                "track",
                cat.index(
                    path,
                    a.reindex,
                    **{k: getattr(a, k) for k in fields if getattr(a, k) is not None},
                ),
                flush=True,
            )
        except Exception as exc:  # noqa: BLE001 - isolate a failed file in a batch
            print("Failed", path, str(exc))
            failures += 1
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

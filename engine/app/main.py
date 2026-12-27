import asyncio
import os
import secrets
import subprocess
import tempfile
import time
from contextlib import closing
from pathlib import Path

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from .audio import decode
from .match import identify
from .store import Catalog

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
busy = asyncio.Semaphore(1)
uploads = asyncio.Semaphore(2)


def error(code, message):
    return JSONResponse({"status": "error", "message": message}, status_code=code)


@app.middleware("http")
async def limit(req: Request, call_next):
    if req.method == "POST":
        length = req.headers.get("content-length", "")
        if len(length) > 8 or not length.isdecimal() or not 0 < int(length) <= 4901000:
            return error(413, "Invalid request length")
        if uploads.locked():
            return error(503, "Too many uploads")
        async with uploads:
            try:
                async with asyncio.timeout(10):
                    await req.body()
            except TimeoutError:
                return error(408, "Upload timed out")
            return await call_next(req)
    return await call_next(req)


def admin(authorization: str = Header(default="")):
    token = os.getenv("ENGINE_ADMIN_TOKEN")
    if not token or not secrets.compare_digest(
        authorization.encode(), ("Bearer " + token).encode()
    ):
        raise HTTPException(403, "Private catalog")


@app.get("/health")
def health():
    with closing(Catalog().db) as db:
        db.execute("select 1 from tracks limit 1")
    return {"status": "ok", "provider": "local"}


@app.get("/stats")
def stats():
    cat = Catalog()
    with closing(cat.db):
        return cat.stats()


@app.get("/catalog/tracks", dependencies=[Depends(admin)])
def tracks(after: int = 0):
    cat = Catalog()
    with closing(cat.db):
        return [
            dict(r)
            for r in cat.db.execute(
                "select id,title,artist,album,duration,fingerprint_count from tracks where id>? order by id limit 100",
                (after,),
            )
        ]


@app.delete("/catalog/tracks/{track_id}", dependencies=[Depends(admin)])
def delete(track_id: int):
    cat = Catalog()
    with closing(cat.db):
        return {"removed": cat.remove(track_id)}


async def run(fn, *args, timeout=10):
    if busy.locked():
        return error(503, "Engine busy")
    await busy.acquire()
    task = asyncio.create_task(asyncio.to_thread(fn, *args))

    def release(done):
        busy.release()
        if not done.cancelled():
            done.exception()

    task.add_done_callback(release)
    try:
        return await asyncio.wait_for(asyncio.shield(task), timeout)
    except (TimeoutError, subprocess.TimeoutExpired):
        return error(504, "Processing timeout")
    except (ValueError, subprocess.CalledProcessError):
        return error(422, "Invalid media, duration or index configuration")
    except Exception:  # noqa: BLE001 - never expose paths or decoder details
        return error(500, "Engine unavailable")


class Reference(BaseModel):
    path: str = Field(min_length=1, max_length=512)


def add(path):
    cat = Catalog()
    with closing(cat.db):
        return {"id": cat.index(path)}


@app.post("/catalog/index", dependencies=[Depends(admin)])
async def index(item: Reference):
    root = Path(os.getenv("ENGINE_LIBRARY", "reference_audio")).resolve()
    path = (root / item.path).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise HTTPException(400, "Invalid catalog path")
    return await run(add, path, timeout=120)


def recognize(data, debug=False):
    start = time.perf_counter()
    cat = Catalog()
    with closing(cat.db), tempfile.TemporaryDirectory() as folder:
        p = Path(folder) / "input"
        p.write_bytes(data)
        x = decode(p, cat.c.rate)
        info = {} if debug else None
        cat.db.execute("BEGIN")
        reason, rank = identify(cat, x, debug=info)
        out = {
            "status": "success" if reason == "success" else "no_match",
            "provider": "local",
            "reason": reason,
            "processingTimeMs": round((time.perf_counter() - start) * 1000, 2),
        }
        if reason == "success":
            best = rank[0]
            t = cat.db.execute(
                "select * from tracks where id=?", (best["id"],)
            ).fetchone()
            out.update(
                track={
                    "id": t["id"],
                    "title": t["title"],
                    "artist": t["artist"],
                    "album": t["album"],
                    "durationMs": round(t["duration"] * 1000),
                    "releaseDate": t["release_date"],
                    "genres": [t["genre"]] if t["genre"] else [],
                    "albumArt": t["artwork_reference"],
                },
                match=best,
            )
        if debug:
            from .playground import diagnostics

            out["debug"] = diagnostics(x, cat.c, info, rank)
        return out


@app.post("/recognize")
async def query(req: Request):
    if req.headers.get("content-type", "").startswith("multipart/form-data"):
        async with req.form(max_files=1, max_fields=0) as form:
            if "audio" not in form:
                return error(400, "Missing audio")
            data = await form["audio"].read()
    else:
        data = await req.body()
    return await run(recognize, data)


if os.getenv("ENGINE_DEV") == "1":
    from fastapi.responses import FileResponse

    @app.get("/dev")
    def playground():
        return FileResponse(
            Path(__file__).with_name("playground.html"),
            headers={"Cache-Control": "no-store"},
        )

    @app.post("/dev/analyze", dependencies=[Depends(admin)])
    async def analyze(req: Request):
        return await run(recognize, await req.body(), True)

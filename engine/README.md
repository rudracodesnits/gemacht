# gemacht engine

Standalone, CPU-only acoustic landmark search over recordings you supply. The service uses no recognition account, network catalog or parent repository imports. It identifies excerpts of the indexed recording. A new performance, pitch shift, speed change or cover may not match.

## Run locally

Use Python 3.11+ with compatible binary wheels, FFmpeg and ffprobe on PATH. On Fedora, check both executables and codec availability first. Run these commands from this directory.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --only-binary=:all: -r requirements.txt
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python -m pytest -q
mkdir -p reference_audio
# Place authorized files there or point --file at their original location.
python -m app.indexer --directory reference_audio
python -m app.indexer --stats
uvicorn app.main:app --host 127.0.0.1 --port 8000 --limit-concurrency 8
```

A fresh catalog is empty. To test in another terminal with a reference longer than 25 seconds, extract a five-second query directly into the local API.

```sh
curl -s http://127.0.0.1:8000/health
ffmpeg -v error -ss 17.3 -i "/path/to/authorized.wav" -t 5 -ac 1 -ar 11025 -f wav pipe:1 | curl -s --data-binary @- -H 'Content-Type: audio/wav' http://127.0.0.1:8000/recognize
curl -s -F 'audio=@/path/to/short-excerpt.wav' http://127.0.0.1:8000/recognize
```

Expect status success with track metadata, processingTimeMs, match.offsetSeconds near 17.3 for the first query, and a raw score. Try an unrelated recording and check for no_match. The tests generate temporary references and work on an empty installation.

### Catalog management

Use the same working directory and ENGINE_DB for every process. Default database is catalog.sqlite. Rerun directory indexing to resume after interruption. Unchanged files are skipped by a byte digest. A changed file at the same path replaces its old landmarks transactionally. Failed files are reported separately. Removing a catalog entry leaves the original file untouched. The catalog contains absolute paths and metadata, so keep it private.

```sh
python -m app.indexer --file "/path/to/authorized.flac" --artist "Artist" --title "Title" --album "Album" --genre "Genre" --date 2025-01-01
python -m app.indexer --list
python -m app.indexer --check
python -m app.indexer --reindex
python -m app.indexer --remove 3
```

Optional --artwork stores a reference URL. The web client restricts display to its allowed image hosts. Format tags come from ffprobe. Reindex uses the same files and preserves existing metadata. SQLite uses WAL, foreign keys, batched reads of 400 keys and one transaction per track. Schema v1 creates tables, v2 adds a reverse track index. Back up before migrations. For different fingerprint settings, build a new ENGINE_DB from the original sources, verify it and switch services over. Stored configuration mismatch fails closed.

## Private API and developer tools

- GET /health and /stats check database access and catalog totals. POST /recognize accepts a known-length raw body or one multipart audio field. Responses distinguish success, no_match with a reason, and invalid media or service failures.
- Set ENGINE_ADMIN_TOKEN to a strong private value to enable Bearer-protected GET /catalog/tracks?after=0 (100 at a time), DELETE /catalog/tracks/{id} and POST /catalog/index with JSON such as {"path":"album/file.wav"}. Files must already be inside ENGINE_LIBRARY, default reference_audio. Keep the library operator-controlled. No admin endpoints are proxied by Express.
- For the optional local playground, also set ENGINE_DEV=1 before starting Uvicorn. Visit http://127.0.0.1:8000/dev and enter the token. Analyze a short file to see waveform, magnitude, maxima, landmark pairs, candidate evidence and alignment votes. The shell loads without credentials, diagnostics and catalog actions require the token. Leave both variables unset outside development.
- Keep the port private. One recognition or indexing job runs at once. Two upload slots, 4,901,000-byte request cap, 10s upload and recognition timeouts. A timed-out worker retains its slot until it exits. FFmpeg has a 6s query or 90s reference deadline, single decoder thread, file-only protocol and individual allocation cap. These are not a process sandbox. Query files use private temporary storage cleaned on normal completion. Set TMPDIR to a trusted memory filesystem for RAM-only scratch. References up to 512 MiB and 15 minutes, queries 1.8–12 seconds. The web recorder supplies 3–10 seconds.

### Docker Compose

Run from this folder. The host web server connects through loopback. Docker uses a separate persistent catalog and mounts reference_audio read-only. Ensure the container user can read your authorized files and Fedora SELinux permits the dedicated mount.

```sh
mkdir -p reference_audio
docker compose up -d --build
docker compose exec engine python -m app.indexer --directory /library
docker compose exec engine python -m app.indexer --stats
docker compose down
```

## Algorithm

1. FFmpeg decodes and resamples mono float PCM at 11,025 Hz. Remove DC, reject silence and normalize peak magnitude. NumPy handles arrays and SciPy supplies the Hann window, FFT and maximum filter. SoundFile writes fixtures.
2. Our code windows 2,048 samples every 256 samples in overlapping blocks, converts magnitudes to dB and finds 9 × 21 time-frequency local maxima above frame median +12 dB and within 58 dB of the block maximum. It balances six bands and retains up to 36 peaks per second.
3. Each anchor pairs with up to eight future peaks 3–70 hops later and 4–650 frequency bins away. Pack frequency bins divided by three and relative time divided by three into deterministic integer fields. Keep the anchor hop separate. Limit generation to 260 keys/s. See app/features.py for versioned extractor settings.
4. Our matcher skips keys repeated more than four times in the query or 24 times across the index. Candidate votes use reference hop minus query hop. Count distinct (anchor time, key) pairs within one hop of the most populated offset. The offset estimates where the query began.
5. Score equals unique aligned keys times capped anchor support (six time frames), capped coverage (half the query) and square root of aligned vote concentration. It is unbounded evidence, never a probability. Require at least ten unique keys, five anchor times, 32% span, score six, 12% concentration and 1.6× the runner-up. Empty, insufficient, weak, ambiguous and absent candidates are rejected. Evidence can fall under noise. There is no explicit noise calibration.

## Evaluation and scaling

Run `python benchmark.py` for the sequential synthetic report or `python benchmark.py /path/to/one.wav /path/to/two.flac` for distinct authorized tracks each longer than 20 seconds. It uses temporary databases, queries up to four tracks and uses unrelated generated signals as negatives. Linux RSS values include the Python runtime. See [measured results](BENCHMARKS.md).

The small synthetic set does not represent music diversity, repeated choruses, hard negatives, phone microphones, room acoustics or large-catalog collision rates. The algorithm may reject or confuse similar versions. Before production, calibrate on split authorized recordings and physical captures, isolate untrusted decoders, add deployment access controls and test concurrent reads. For larger indexes profile posting-list scans, maintain document frequencies, partition lookup by key and benchmark a replacement for app/store.py. Avoid extrapolating small-catalog latency.

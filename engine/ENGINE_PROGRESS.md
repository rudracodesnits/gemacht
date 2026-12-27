# Standalone engine checkpoint

A–E implemented. Local verification complete. Next step is a physical speaker-to-phone acceptance run on an authorized reference.

- A passed standalone before application changes. Three temporary synthetic references. Random five-second excerpt at 1.944 s identified correctly at 1.950 s. Unrelated signal rejected.
- B default 11,025 Hz, Hann 2048/256, up to 36 peaks/s, eight targets, 260 keys/s. Noise, ambiguity, silence, sweep, repetitive tone, invalid input, migration and rollback checks passed.
- C private FastAPI, Express local and consent-gated hybrid providers, React details. Real loopback Express request identified a generated query. Headless Brave synthetic microphone through React, Express and Uvicorn identified the correct track near four seconds. Existing environment unchanged.
- D [benchmark](BENCHMARKS.md) on ten temporary generated references. 160/160 accepted correctly and 20/20 unrelated rejected. Median 98.2 ms, p95 110.7 ms. No authorized user recordings were supplied or indexed permanently.
- E development playground analysis and catalog list verified in Brave. Docker Compose config validated, image and deployment untested.
- Checks: Python 13 cases including format decoding, FastAPI and DSP. Starlette warns about its httpx test adapter. Express 21 and client 22 tests passed. Both builds, server typecheck and client lint passed. No live external calls.
- Limits: synthetic evaluation only, no calibrated confidence, limited scale and codec coverage. See README for commands. Index a known file, verify a direct 5s excerpt, then try the same track over a physical speaker with a trusted HTTPS frontend. Record misses and unrelated negatives before tuning.

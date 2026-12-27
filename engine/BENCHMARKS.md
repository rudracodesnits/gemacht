# Recognition benchmark

 Linux-7.3.11-300.fc45.x86_64-x86_64-with-glibc2.44 3.15.3 synthetic only

### Development · 3 tracks · hop 512 · fan-out 6

66.0s indexed in 0.68s (96.9× realtime), 79.5 keys/s, 13.4 peaks/s on sampled tracks, 174.5 KiB/min.

| Slice | In | Correct accepted | Raw top 5 | Misses | False accepts | Out | Median offset error ms | Median ms | P95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| All | 8 | 8 | 8 | 0 | 0 | 4 | 10.7 | 91.1 | 98.5 |

### Development · 3 tracks · hop 256 · fan-out 8

66.0s indexed in 0.71s (93.1× realtime), 115.3 keys/s, 14.6 peaks/s on sampled tracks, 236.4 KiB/min.

| Slice | In | Correct accepted | Raw top 5 | Misses | False accepts | Out | Median offset error ms | Median ms | P95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| All | 8 | 8 | 8 | 0 | 0 | 4 | 7.5 | 96.3 | 104.0 |

### Evaluation · 10 tracks · hop 256 · fan-out 8

220.0s indexed in 2.30s (95.5× realtime), 114.7 keys/s, 14.7 peaks/s on sampled tracks, 212.7 KiB/min.

| Slice | In | Correct accepted | Raw top 5 | Misses | False accepts | Out | Median offset error ms | Median ms | P95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| All | 160 | 160 | 160 | 0 | 0 | 20 | 6.5 | 98.2 | 110.7 |
| 2 | 32 | 32 | 32 | 0 | 0 | 4 | 6.6 | 92.0 | 97.2 |
| 3 | 32 | 32 | 32 | 0 | 0 | 4 | 5.8 | 94.1 | 101.7 |
| 5 | 32 | 32 | 32 | 0 | 0 | 4 | 6.5 | 97.5 | 103.6 |
| 8 | 32 | 32 | 32 | 0 | 0 | 4 | 7.3 | 104.0 | 110.4 |
| 10 | 32 | 32 | 32 | 0 | 0 | 4 | 5.0 | 107.1 | 112.9 |
| clean | 20 | 20 | 20 | 0 | 0 | 0 | 7.9 | 97.7 | 110.7 |
| quiet | 20 | 20 | 20 | 0 | 0 | 0 | 6.8 | 99.3 | 109.4 |
| noise | 20 | 20 | 20 | 0 | 0 | 0 | 5.7 | 99.6 | 113.3 |
| interference | 20 | 20 | 20 | 0 | 0 | 0 | 3.8 | 98.7 | 109.9 |
| mp3 | 20 | 20 | 20 | 0 | 0 | 0 | 4.8 | 96.7 | 108.7 |
| resample | 20 | 20 | 20 | 0 | 0 | 0 | 6.0 | 101.0 | 106.2 |
| bandpass | 20 | 20 | 20 | 0 | 0 | 0 | 7.0 | 100.7 | 111.6 |
| echo | 20 | 20 | 20 | 0 | 0 | 0 | 6.7 | 95.1 | 108.7 |
| unknown | 0 | 0 | 0 | 0 | 0 | 20 | - | 93.6 | 103.7 |

Peak process RSS 139.8 MiB, largest child 139.8 MiB.

Development used seeds 50–52. Both settings accepted all eight positives and rejected four negatives. The default 256-hop configuration retained more landmarks and reduced median offset error by 3.2 ms at higher storage cost. This small comparison varies two parameters together.

Held-out evaluation used seeds 100–109, with random excerpts of four of those ten tracks and negatives from four other seeds. Signals use modulated, time-varying frequency components and impulse trains. Quiet gain 0.04, Gaussian noise SD 0.09, background mix gain 0.45, MP3 at 48 kbps, 16 kHz resampling, 300–3400 Hz bandpass and one delayed echo at gain 0.35 were evaluated separately. Duration rows are seconds. Latency covers file decoding through ranking on a warm SQLite connection, excluding recording, network, query generation and HTTP overhead.

Observed accepted top-1 and raw top-5 were both 160/160. False negatives 0/160. Out-of-catalog rejects 20/20 and false positives 0/20. Median error uses correct matches only. RSS figures are separate Linux process high-water marks. Repeated excerpts are correlated, the negative set is small and all material comes from one synthetic generator. No real music accuracy or physical microphone performance is implied.

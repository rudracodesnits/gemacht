# gemacht · handoff

M1–6 implemented with the limitations below. M7 local verification complete. Current task is device and provider acceptance. No public deployment, paid calls or credential validation against a live account took place.

| Area | Evidence and limits |
| --- | --- |
| Microphone and visualization | Synthetic capture through real Web Audio, worklet, canvas and mock API in Brave. Firefox fake microphone to mock result also passed. Permission denial, missing devices, quiet input, capture timeout, cancellation and stale replies covered by tests. Physical inputs, noisy settings and speech-processing impact unmeasured. |
| Local files | Brave selected a section at 5s in generated WebM video and WAV. Automatic completion and early submission reached the mock API. Other device codecs and corrupted media coverage are partial. |
| Shared tab | Simulated audio/video stream in Brave. Checked disabled video and ended tracks. Missing shared audio covered by unit test. Native sharing picker and platform behavior unverified. |
| ACRCloud and accuracy | Contract fixtures for signing fields, metadata, auth, quota and errors. No live identification or accuracy benchmark. One provider attempt per submission, no automatic paid retry or secondary provider. Health reports configuration only. |
| Metadata and services | Fixture tests for unique and ambiguous releases. Optional MusicBrainz and Cover Art Archive integration needs rights review and configuration. No live artwork or destination/app checks. Deep links and labeled searches implemented. Local artist and genre discovery only. |
| Library | Migration, metadata, deduplication, favorites, filtering and restore tests. Browser verified favorites and history offline. JSON reimport, CSV export, grouping and external sharing lack full browser coverage. |
| UI and accessibility | Brave and Firefox checked at 360, 390, 768, 1024 and 1440 CSS pixels. Screenshots under docs/screenshots. Named controls, dialog, reduced motion and keyboard focus implemented. No screen reader or physical touch audit. |
| PWA and automation | Offline shell, history, explicit IndexedDB save, online retry and deletion passed in Brave. Continuous cooldown and stop tested with fake time. Physical installation, update lifecycle and full 10-minute session unverified. |
| Privacy and deployment | Rate limit, origin, malformed and oversized uploads tested. Direct compressed API validation is partial. No load, security or production HTTPS audit. Rotate any real credentials previously committed. |

## Checks

- Client build, lint and Vitest passed, 22 tests with one worker. Main JavaScript 225.93 kB, 72.34 kB gzip in the verification build.
- Server build, typecheck and Vitest passed, 19 tests with one worker.
- scripts/smoke.cjs passed against built files, fixture provider and synthetic inputs. No reported page exceptions in the final run.
- Browser findings fixed during verification included blocked blob playback, premature update notice and offline shell asset lookup. No known failing local checks.

## Exact next action

Serve the mock build on a trusted private HTTPS origin and try a physical Android microphone, the native desktop sharing picker, install and offline reopen. Then, with quota authorization and a configured project, compare a rights-cleared known recording against its expected identifiers at 3 and 10 seconds and record actual timings. Review historical secrets, artwork permissions and deployment restrictions in readme.md before public release.

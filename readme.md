# gemacht

Identify music from the microphone, an authorized shared tab, or a section of a local recording. Your library stays in this browser. The default mock server cycles through simulated results, misses and errors. **Real identification requires your own configured ACRCloud project.**

[Mobile](docs/screenshots/home390.png) · [Listening](docs/screenshots/live.png) · [Demo result](docs/screenshots/song.png) · [Desktop](docs/screenshots/home1440.png) · [Verification](PROGRESS.md)

## Local development

Use Node 22.13+ on the 22.x line or a compatible newer LTS and npm. Run from the repository root.

```sh
npm ci --prefix server
npm ci --prefix client
# First setup only. Preserve existing configuration.
test -f server/.env || cp .env.example server/.env
npm --prefix server run dev
```

In another terminal run `npm --prefix client run dev` and open http://localhost:5173. The Vite proxy forwards /api to localhost:3001. Use this exact origin or set CLIENT_ORIGIN to the actual frontend origin, including port and without a trailing slash. If you change the API port, also adjust client/vite.config.ts or set VITE_API_URL in client/.env using client/.env.example. Blank uses /api. A public origin with or without /api also works. Restart Vite after changes. The root .env is unused when following these commands.

Use localhost or trusted HTTPS. A phone opening an HTTP LAN address generally cannot capture audio. For physical device testing use a private trusted HTTPS origin with the same proxy arrangement as production. Never expose Vite or provider credentials publicly.

## Provider configuration

Create or use an authorized ACRCloud Audio & Video Recognition project with the relevant music catalog. In server/.env or the server environment set MUSIC_RECOGNITION_PROVIDER=acrcloud, ACRCLOUD_HOST to the project's identify hostname such as identify-eu-west-1.acrcloud.com (no scheme/path), ACRCLOUD_ACCESS_KEY to the project access key and ACRCLOUD_ACCESS_SECRET to the project secret. Restart the server. Missing credentials or an invalid host stop startup. GET /api/health reports the configured provider and artwork setting without contacting ACRCloud. It cannot establish account validity or remaining quota.

Use a rights-cleared known recording to check results only after authorizing quota use. The server signs the audio multipart request with Node crypto and times out after 15 seconds. See the [identification contract](https://docs.acrcloud.com/reference/identification-api/identification-api), [music metadata](https://docs.acrcloud.com/reference/identification-api/metadata/music) and [status codes](https://docs.acrcloud.com/sdk-reference/error-codes). Scores are raw provider values. No accuracy, comparative latency or early-sample success rate has been measured. A second paid provider and automatic retries remain disabled to prevent surprise charges. Cancellation cannot reverse a request already received.

### Optional artwork

No Spotify CDN URLs are inferred. Set MUSICBRAINZ_CONTACT to a public contact email or URL only when eligible to use the service and display artwork. This enables an asynchronous [MusicBrainz lookup](https://musicbrainz.org/doc/MusicBrainz_API) by ISRC. Only a single exact title, credited artist string and album release produces a [Cover Art Archive](https://musicbrainz.org/doc/Cover_Art_Archive/API) URL. Ambiguity, absent covers and errors use the app icon. Lookups are limited to one start per 1.1 seconds per process with up to 250 cached lookup results. Coordinate [rate limits](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting) across replicas before scaling. Check [commercial access](https://musicbrainz.org/doc/MusicBrainz_API/FAQ), attribution and image rights before enabling. Metadata access does not grant blanket artwork rights. Spotify and Apple metadata APIs are not configured. Provider links take precedence over explicitly labeled searches. No playback, lyrics or music downloads are supplied.

## Using gemacht

- Tap the center button, grant permission and let it listen for 10 seconds. Tap again after three seconds to submit early. Cancel discards the session. Supported speech processing constraints are requested off. The analyzer shows live frequencies and input warnings. The silence threshold is a heuristic. Very quiet samples skip submission.
- Pick, drop or paste audio/video up to 512 MiB, 3 seconds to 4 hours. Select a start second and preview it. The browser decodes up to 10 seconds for identification in real time. Playback support for WebM, OGG, MP4, M4A, WAV, MP3, FLAC and other containers varies by codec and device. Files without usable audio cannot be identified.
- Choose **Identify from tab**, select a tab and enable sharing its audio. Some platforms offer no audio. Use the microphone there. The browser may require a video track. It is disabled, never read or uploaded. A short shared capture can continue when the picker focuses the source tab. Closing or suspending the browser may interrupt capture.
- Input settings let you select a microphone, manage saved clips or explicitly start continuous recognition. This takes up to ten samples or ten minutes with a 30, 60 or 120 second pause after each check. It stops on error, hiding the page, or manual stop. Repeated consecutive matches are suppressed in history. A new audible check can still incur a charge. Session timing reports sample duration, WAV encoding, API round trip, total time including acquisition, bytes and per-request provider calls when known.
- **History** supports search, favorites, chronological grouping, frequency sorting, deletion and undo. Tools export CSV and JSON. Reimport JSON up to 5 MB to merge by entry ID. CSV is for reporting. Legacy entries retain their original fields. A warning indicates unavailable storage. Back up before clearing site data. Insights use stored ACRCloud matches, excluding simulated and unverified legacy items. Related songs share artists or genres in your own library.

## Data flow and limits

The Web Audio worklet mixes to mono and bounds sample frames at the context rate (up to 96 kHz). It writes real 16-bit PCM WAV without a compressed recording step. POST /api/recognize receives multipart field audio, filename sample.wav. WAV checks include dimensions, size and duration. Direct Ogg, MPEG, FLAC and audio MP4 submissions have container signature checks only. They are not fully decoded on the server. Clients should send canonical WAV. There is no server-side video extraction.

Audio stays in memory by default. The API forwards samples to the configured live recognition service over HTTPS. Check its contract for processing and retention. Mock mode handles the request locally. The app never saves recordings into gemacht_history. **Save sample for later** explicitly stores up to five clips, which could include conversations, in browser IndexedDB. Expired clips are removed on the next storage check after seven days, including startup and hourly while open. Closed browsers cannot run cleanup. Retry manually online and delete after use. Other people using the same browser profile can access local data.

Artwork lookups send track metadata to the backend and the ISRC to MusicBrainz. External images and opened streaming destinations contact their respective hosts. Avoid logging requests with bodies, query strings or credentials. No analytics are installed. If either formerly tracked .env ever contained real credentials, rotate them and review repository history before sharing. Removing files from the index leaves previous commits intact.

## Test and build

```sh
npm --prefix server run typecheck
npm --prefix server test
npm --prefix server run build
npm --prefix client run lint
npm --prefix client test
npm --prefix client run build
```

Tests use one worker per package. Server tests listen on an ephemeral local port with the mock provider. Optional browser smoke test after building requires Playwright, Chromium and ffmpeg with libvpx and libopus. With Playwright available to Node, run `CHROMIUM_PATH=/path/to/chromium node scripts/smoke.cjs`. Set SCREENSHOTS to an existing output folder for captures. It serves the built files on 127.0.0.1:4176 with mock recognition, synthetic media and a simulated sharing stream. No browser automation dependency is required at runtime.

## Deployment and installation

1. Build both packages. Deploy client/dist at the domain root on HTTPS and run `npm --prefix server start` with NODE_ENV=production and CLIENT_ORIGIN matching the HTTPS site. Provide secrets at runtime. Only the client build directory is public.
2. Proxy /api to the private server port. Limit requests at the edge, permit multipart up to 5 MB, use a body timeout and disable proxy request-body spooling and caching for /api. The server caps files below 4,900,000 bytes, allows four concurrent uploads per process and limits each IP to 15 requests/minute. Identical concurrent samples share a provider call. Only set TRUST_PROXY=loopback behind a trusted local proxy that replaces forwarded IP headers. CORS does not prevent direct scripted requests. Set provider budgets, network restrictions and abuse controls before public use.
3. Serve capture.js and sw.js as JavaScript, manifest.webmanifest with its manifest content type, and serve index.html and sw.js with revalidation. Permit same-origin workers, blob media and microphone/display capture. Allow the configured API in connect-src and applicable artwork origins in img-src. Check /api/health and a mock identification before switching providers.
4. Open once online. On supported Android browsers choose Install app or Add to Home screen. On iOS use Safari's Share menu and Add to Home Screen where supported. Reopen after closing all app tabs to activate an update. The production service worker caches a fixed public shell only. Offline history is local, artwork can be unavailable, and identification requires connectivity.

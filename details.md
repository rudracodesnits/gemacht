# gemacht — Detailed Codebase Report

**gemacht** is a full-stack music recognition web application inspired by Shazam. Users tap a button to record up to 10 seconds of ambient audio from their microphone, send the recording in-memory to an Express backend, identify the song via a pluggable recognition provider (`mock` or `ACRCloud`), view track details with streaming links, and browse past identifications stored locally in `localStorage`.

---

## 1. High-Level Architecture

The repository is split into two independent TypeScript packages:

- **`client/`**: React 19 + Vite 8 + Tailwind CSS v4 Single Page Application (SPA).
- **`server/`**: Express 5 + TypeScript REST API server.

```mermaid
flowchart LR
    User["User (Browser)"] --> UI["React SPA (client/)"]
    UI -->|"POST /api/recognize\n(multipart/form-data)"| Proxy["Vite Dev Proxy\n(/api -> :3001)"]
    Proxy --> Express["Express 5 Server (server/)"]
    Express --> Middleware["helmet, cors,\nrateLimit (15/min), multer (5MB)"]
    Middleware --> Provider{"MusicRecognitionProvider"}
    Provider -->|"mock (default)"| Mock["MockProvider"]
    Provider -->|"acrcloud"| ACR["ACRCloudProvider"]
    ACR -->|"HMAC-SHA1 POST /v1/identify"| ACRAPI["ACRCloud API"]
    UI <--> LS["localStorage\n(gemacht_history)"]
```

### Key Characteristics
- **Privacy-first / in-memory audio pipeline**: Audio stays in browser memory (`Blob` chunks), is uploaded via `multipart/form-data`, processed from a `multer.memoryStorage()` buffer, and never written to disk by either client or server.
- **Explicit frontend state machine**: Driven by a discriminated union (`RecognitionState`).
- **Decoupled recognition backend**: All recognition services conform to the `MusicRecognitionProvider` interface.

---

## 2. Repository Layout

```text
/home/slitverty/projects/gemacht/
├── .env.example                      # Environment variable template
├── readme.md                         # Project overview & quickstart
├── client/
│   ├── index.html                    # HTML shell, SEO meta, Inter Google Font
│   ├── package.json                  # React 19, Vite 8, Tailwind v4, Vitest, oxlint
│   ├── tsconfig.app.json             # Strict app TypeScript config (ES2023)
│   ├── vite.config.ts                # Vite + Tailwind plugin, /api proxy, Vitest config
│   └── src/
│       ├── main.tsx                  # React root mount
│       ├── App.tsx                   # Shell layout, header, view switching, history modal
│       ├── api.ts                    # Fetch wrapper for POST /api/recognize (30s timeout)
│       ├── types.ts                  # RecognitionState, ErrorType, Result, HistoryEntry
│       ├── index.css                 # Tailwind v4 @theme tokens, animations, glass styles
│       ├── setupTests.ts             # Browser API mocks (AudioContext, MediaRecorder, mic)
│       ├── App.test.tsx              # Integration tests for core UI flows
│       ├── hooks/
│       │   ├── useAudioRecorder.ts   # MediaRecorder + Web Audio AnalyserNode lifecycle
│       │   ├── useRecognition.ts     # State machine orchestration, timers, cancellation
│       │   └── useHistory.ts         # localStorage persistence, dedup, cap
│       └── components/
│           ├── RecognitionButton.tsx # Interactive circular button & listening progress ring
│           ├── SongResult.tsx        # Track card, album art, genres, streaming links
│           ├── ErrorState.tsx        # ErrorState & NoMatchState views
│           ├── HistoryPanel.tsx      # Modal list with relative time, delete, clear-all
│           └── AudioVisualizer.tsx   # Circular canvas frequency visualizer (currently unused)
└── server/
    ├── package.json                  # Express 5, multer, helmet, cors, rate-limit, Vitest
    ├── tsconfig.json                 # Strict NodeNext TypeScript config (ES2022)
    └── src/
        ├── index.ts                  # Express app, security middleware, routes, server start
        ├── types.ts                  # Normalized API & provider interfaces
        ├── index.test.ts             # API endpoint tests
        ├── routes/
        │   └── recognize.ts          # POST /api/recognize upload validation & dispatch
        └── providers/
            ├── index.ts              # Factory selecting provider from env
            ├── mock.ts               # Simulated cycling provider for local dev
            └── acrcloud.ts           # Production ACRCloud HTTP identification client
```

---

## 3. End-to-End Recognition Flow

```mermaid
sequenceDiagram
    participant U as User
    participant App as App / useRecognition
    participant Rec as useAudioRecorder
    participant API as client/src/api.ts
    participant Srv as Express /api/recognize
    participant Prov as Provider (Mock/ACRCloud)

    U->>App: Tap "Tap to identify"
    App->>App: state = requesting-mic
    App->>Rec: startRecording()
    Rec->>U: navigator.mediaDevices.getUserMedia({ audio })
    Rec-->>App: MediaStream + AnalyserNode active
    App->>App: state = listening (10s timer, 100ms elapsed ticker)
    alt 10s elapsed OR user taps to stop early
        App->>Rec: stopRecording()
        Rec-->>App: Audio Blob (tracks & AudioContext cleaned up)
        App->>App: state = processing
        App->>API: recognizeSong(blob)
        API->>Srv: POST /api/recognize (FormData 'audio')
        Srv->>Prov: provider.recognize(buffer, mimetype)
        Prov-->>Srv: RecognitionResponse
        Srv-->>API: 200 (success/no_match) or 502 (error)
        API-->>App: RecognitionApiResponse
        alt success
            App->>App: history.addEntry(result)
            App->>App: state = success (renders SongResult)
        else no_match
            App->>App: state = no-match (renders NoMatchState)
        else error
            App->>App: state = error (renders ErrorState)
        end
    else User clicks Cancel
        App->>Rec: cancelRecording()
        App->>App: isCancelledRef = true, state = idle
    end
```

---

## 4. Frontend Details (`client/`)

### 4.1 Entry & Styling
- [`index.html`](file:///home/slitverty/projects/gemacht/client/index.html) configures viewport, metadata, `#0a0a0f` theme color, and loads the **Inter** font (weights 400–700).
- [`index.css`](file:///home/slitverty/projects/gemacht/client/src/index.css) uses Tailwind v4 `@theme` design tokens:
  - Dark surfaces: `--color-surface-0` (`#0a0a0f`) through `--color-surface-3` (`#24243a`).
  - Accent palette: violet `#7c6af0` / `#a08cff` with subtle glow and dim variants.
  - Status colors: success (`#4ade80`), error (`#f87171`), warning (`#fbbf24`).
  - Custom keyframe animations: `pulse-ring`, `breathe`, `wave-expand`, `spin-slow`, `fade-in-up`, `shimmer`.
  - Respects `prefers-reduced-motion: reduce`.
  - Defines mobile safe-area inset helpers (`.safe-top`, `.safe-bottom`) and a `.glass` utility class.

### 4.2 State Machine ([`types.ts`](file:///home/slitverty/projects/gemacht/client/src/types.ts))
The app uses an explicit discriminated union:

| Phase | Extra Fields | UI Shown |
| :--- | :--- | :--- |
| `idle` | — | Pulsing `RecognitionButton` + hint text |
| `requesting-mic` | — | Disabled button labeled `Requesting…` |
| `listening` | `startedAt`, `elapsed` | Wave rings, circular SVG progress ring, elapsed counter (`Xs / 10s`), `Cancel` link |
| `processing` | — | Disabled button with spinning gradient ring and pulsing dots, `Cancel` link |
| `success` | `result: RecognitionResult` | `SongResult` card |
| `no-match` | `message` | `NoMatchState` with retry button |
| `error` | `message`, `errorType` | `ErrorState` with contextual icon, help text, and retry button |

### 4.3 Custom Hooks

#### [`useAudioRecorder.ts`](file:///home/slitverty/projects/gemacht/client/src/hooks/useAudioRecorder.ts)
- Verifies `navigator.mediaDevices?.getUserMedia`, `MediaRecorder`, and codec support.
- Preferred MIME type order:
  1. `audio/webm;codecs=opus`
  2. `audio/webm`
  3. `audio/ogg;codecs=opus`
  4. `audio/mp4`
- Requests microphone with `{ echoCancellation: true, noiseSuppression: true, autoGainControl: true }`.
- Initializes a Web Audio `AudioContext` + `AnalyserNode` (`fftSize: 256`, `smoothingTimeConstant: 0.8`) connected to the mic stream.
- Records with `recorder.start(250)` (250 ms data chunks).
- Provides `stopRecording()` (resolves with assembled `Blob`) and `cancelRecording()` (overrides `onstop` to discard audio and immediately clean up).
- `cleanup()` stops all media tracks, closes the `AudioContext`, clears chunk buffers, and resets state.
- Maps `DOMException` names (`NotAllowedError`, `PermissionDeniedError`, `NotFoundError`, `DevicesNotFoundError`) to normalized error strings (`mic-denied`, `mic-unavailable`, `unsupported`, `unknown`).

#### [`useRecognition.ts`](file:///home/slitverty/projects/gemacht/client/src/hooks/useRecognition.ts)
- Sets `RECORDING_DURATION_MS = 10_000` (10 s) and `ELAPSED_INTERVAL_MS = 100`.
- Coordinates `useAudioRecorder`, `useHistory`, and `recognizeSong()`.
- Guards async callbacks with `isCancelledRef` so cancelled requests do not mutate state after resolving.
- Clears timers on stop, cancel, and component unmount.
- Adds successful matches to history before transitioning to `success`.

#### [`useHistory.ts`](file:///home/slitverty/projects/gemacht/client/src/hooks/useHistory.ts)
- Persists entries to `localStorage` under key `gemacht_history`.
- Capped at `MAX_HISTORY = 100` entries (newest first).
- Deduplicates identical `title` + `artist` entries within a 60-second window (`DEDUP_WINDOW_MS = 60_000`).
- Recovers cleanly from corrupted JSON (removes key and resets to `[]`) and silently ignores storage quota errors.

### 4.4 API Client ([`api.ts`](file:///home/slitverty/projects/gemacht/client/src/api.ts))
- Calls `POST /api/recognize` with a `FormData` payload containing `audio`.
- Enforces a **30-second client timeout** via `AbortController`.
- Explicitly maps HTTP `429` (rate limit) and `413` (file too large) to user-friendly error messages.
- Catches `AbortError` (timeout) and generic network errors, returning normalized `RecognitionApiResponse` objects so callers never have to handle thrown exceptions.

### 4.5 UI Components
- **[`App.tsx`](file:///home/slitverty/projects/gemacht/client/src/App.tsx)**: Three-column header (logo centered, History button with badge count on the right), centered main stage, privacy footer (`gemacht v1.0.0`), and `HistoryPanel` overlay. Tracks `selectedSong` separately so users can inspect a song from history without re-running recognition.
- **[`RecognitionButton.tsx`](file:///home/slitverty/projects/gemacht/client/src/components/RecognitionButton.tsx)**: 160×160 px circular button supporting click-to-start, click-to-stop-early while listening, dynamic `aria-label` announcements (including seconds remaining), idle pulse rings, listening wave rings + SVG stroke-dashoffset progress ring, and processing spinner.
- **[`SongResult.tsx`](file:///home/slitverty/projects/gemacht/client/src/components/SongResult.tsx)**: Square album artwork with fallback icon if missing or broken (`onError`), title, artist, album + release year, up to 3 genre chips, external icon links (Spotify, Apple Music, YouTube), and an automatic **YouTube search fallback** (`youtube.com/results?search_query=...`) when no direct YouTube URL is returned.
- **[`ErrorState.tsx`](file:///home/slitverty/projects/gemacht/client/src/components/ErrorState.tsx)**: Exports both `ErrorState` (custom icons and help text per `ErrorType`) and `NoMatchState`.
- **[`HistoryPanel.tsx`](file:///home/slitverty/projects/gemacht/client/src/components/HistoryPanel.tsx)**: Accessible modal (`role="dialog"`, `aria-modal="true"`) with backdrop click-to-close, empty state, relative timestamps (`Just now`, `Xm ago`, `Xh ago`, `Xd ago`, or short locale date), inline two-step `Clear all` confirmation, and per-entry remove button. Clicking an entry opens it in `SongResult`.
- **[`AudioVisualizer.tsx`](file:///home/slitverty/projects/gemacht/client/src/components/AudioVisualizer.tsx)**: HTML5 `<canvas>` circular 64-bar frequency visualizer with DPI scaling and an inner radial glow driven by `AnalyserNode.getByteFrequencyData()`. *(Currently implemented, but not rendered in `App.tsx` — see Section 7.)*

---

## 5. Backend Details (`server/`)

### 5.1 Server Setup & Middleware ([`index.ts`](file:///home/slitverty/projects/gemacht/server/src/index.ts))
- Loads environment variables via `import 'dotenv/config'`.
- **Security headers**: `helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })`.
- **CORS**: Restricted to `CLIENT_ORIGIN` (default `http://localhost:5173`), allowing `GET` and `POST`, `Content-Type` header, and `maxAge: 86400`.
- **Rate limiting**: `express-rate-limit` on `/api/recognize` — **15 requests per 60 seconds** per client IP, returning standard rate-limit headers and a JSON error payload.
- **Provider initialization**: Calls `createProvider()` once at startup and logs the active provider name.

### 5.2 API Endpoints

| Method & Path | Purpose | Status Codes & Behavior |
| :--- | :--- | :--- |
| `GET /api/health` | Health check | `200` → `{ status: 'ok', provider: '<name>' }` |
| `POST /api/recognize` | Upload audio clip & identify track | Accepts `multipart/form-data` field `audio`. Returns `200` (`success` or `no_match`), `400` (missing file / unsupported MIME), `413` (> 5 MB), `429` (rate limited), `502` (provider returned `status: 'error'`), `500` (unhandled exception). |

### 5.3 Upload Validation ([`routes/recognize.ts`](file:///home/slitverty/projects/gemacht/server/src/routes/recognize.ts))
- Uses `multer.memoryStorage()` so audio buffers stay in RAM only.
- `MAX_FILE_SIZE = 5 * 1024 * 1024` (5 MB).
- `ALLOWED_MIME_TYPES` accepts:
  - `audio/webm`, `audio/webm;codecs=opus`
  - `audio/ogg`
  - `audio/wav`, `audio/wave`, `audio/x-wav`
  - `audio/mp4`, `audio/mpeg`, `audio/mp3`, `audio/aac`, `audio/flac`
- Codec parameters are stripped (`mimetype.split(';')[0]`) when checking the base MIME type.

### 5.4 Recognition Providers (`server/src/providers/`)

#### Factory ([`index.ts`](file:///home/slitverty/projects/gemacht/server/src/providers/index.ts))
Reads `MUSIC_RECOGNITION_PROVIDER` (default: `mock`). Supports `'mock'` and `'acrcloud'`. Logs a warning and falls back to `MockProvider` if an unrecognized value is supplied.

#### Mock Provider ([`mock.ts`](file:///home/slitverty/projects/gemacht/server/src/providers/mock.ts))
- Simulates 1–3 seconds of network latency.
- Cycles deterministically through 7 scenarios: `success, success, success, no_match, success, success, error`.
- On `success`, randomly picks from 5 hardcoded songs:
  - *Blinding Lights* — The Weeknd
  - *Bohemian Rhapsody* — Queen
  - *Get Lucky* — Daft Punk ft. Pharrell Williams
  - *Stairway to Heaven* — Led Zeppelin (`appleMusic: null`)
  - *Levitating* — Dua Lipa
- Attaches `providerMetadata: { provider: 'mock', simulated: true }`.

#### ACRCloud Provider ([`acrcloud.ts`](file:///home/slitverty/projects/gemacht/server/src/providers/acrcloud.ts))
- Requires `ACRCLOUD_HOST`, `ACRCLOUD_ACCESS_KEY`, and `ACRCLOUD_ACCESS_SECRET` at instantiation (throws immediately if any are missing).
- Signs requests using HMAC-SHA1 (`POST\n/v1/identify\n<accessKey>\naudio\n1\n<timestamp>`) encoded as base64.
- Sends `FormData` to `https://<ACRCLOUD_HOST>/v1/identify` with a **15-second timeout** (`AbortController`).
- Normalizes ACRCloud responses:
  - `status.code === 0` with `metadata.music[0]` → `success` (extracts title, joined artist names, album name, release date, duration, genres, Spotify/YouTube links, `score`, and `acrid`). `appleMusic` is always `null`.
  - `status.code === 1001` → `no_match`.
  - Any other status code, non-OK HTTP response, timeout, or network error → `error`.

---

## 6. Configuration & Environment Variables

Defined in [`.env.example`](file:///home/slitverty/projects/gemacht/.env.example):

| Variable | Default | Used By | Purpose |
| :--- | :--- | :--- | :--- |
| `PORT` | `3001` | `server/src/index.ts` | Port Express listens on |
| `CLIENT_ORIGIN` | `http://localhost:5173` | `server/src/index.ts` | Allowed CORS origin |
| `MUSIC_RECOGNITION_PROVIDER` | `mock` | `server/src/providers/index.ts` | `'mock'` or `'acrcloud'` |
| `ACRCLOUD_HOST` | — | `server/src/providers/acrcloud.ts` | ACRCloud endpoint host |
| `ACRCLOUD_ACCESS_KEY` | — | `server/src/providers/acrcloud.ts` | ACRCloud access key |
| `ACRCLOUD_ACCESS_SECRET` | — | `server/src/providers/acrcloud.ts` | ACRCloud HMAC signing secret |
| `VITE_API_URL` | `http://localhost:3001` | *Not referenced in code* | Documented in `.env.example`, unused by `client/src/api.ts` |

---

## 7. Testing, Scripts & Tooling

### Client Scripts (`client/package.json`)
- `npm run dev` — Start Vite dev server (proxies `/api` → `http://localhost:3001`).
- `npm run build` — Run `tsc -b && vite build`.
- `npm run lint` — Run `oxlint`.
- `npm run test` / `npm run test:watch` — Run Vitest with JSDOM + Testing Library.
- `npm run preview` — Preview built bundle.

### Server Scripts (`server/package.json`)
- `npm run dev` — Run `tsx watch src/index.ts`.
- `npm run build` — Compile with `tsc` to `dist/`.
- `npm run start` — Run `node dist/index.js`.
- `npm run typecheck` — Run `tsc --noEmit`.
- `npm run test` / `npm run test:watch` — Run Vitest.

### Existing Test Coverage
- **Backend** ([`server/src/index.test.ts`](file:///home/slitverty/projects/gemacht/server/src/index.test.ts), 4 tests):
  1. `GET /api/health` returns `200` with `status: 'ok'` and `provider: 'mock'`.
  2. `POST /api/recognize` without a file returns `400`.
  3. `POST /api/recognize` with `text/plain` returns `400`.
  4. `POST /api/recognize` with `audio/webm` returns `200` or `502`.
- **Frontend** ([`client/src/App.test.tsx`](file:///home/slitverty/projects/gemacht/client/src/App.test.tsx), 4 tests, using mocks from [`setupTests.ts`](file:///home/slitverty/projects/gemacht/client/src/setupTests.ts)):
  1. Landing page renders branding, prompt, and History button.
  2. History modal opens and closes cleanly (empty state).
  3. Successful recognition flow (stop early → `SongResult` + Spotify link).
  4. No-match flow (stop early → `NoMatchState`).

---

## 8. Notable Observations, Discrepancies & Improvement Opportunities

1. **`AudioVisualizer` is implemented but unmounted**: `readme.md` describes an active circular frequency visualizer, and `App.tsx` still destructures `analyserNode` and computes `isListening`, while a comment on line 97 notes that `AudioVisualizer` was removed to avoid overlapping dots. `useAudioRecorder` still spins up an `AudioContext` and `AnalyserNode` for every recording.
2. **`VITE_API_URL` is unused**: `client/src/api.ts` hardcodes `const API_BASE = '/api'`. That works in dev via the Vite proxy, but deploying the frontend and backend on separate origins will require wiring `import.meta.env.VITE_API_URL` or configuring a reverse proxy.
3. **ACRCloud album art URL bug**: `server/src/providers/acrcloud.ts` constructs `https://i.scdn.co/image/${track.external_metadata.spotify.album.id}`. Spotify CDN image URLs require an image hash rather than an album ID, so cover art from ACRCloud will typically fail to load (falling back to the placeholder icon in `SongResult`).
4. **Hardcoded upload filenames**:
   - `client/src/api.ts` always appends `'recording.webm'` even if the recorded MIME type is `audio/ogg` or `audio/mp4`.
   - `server/src/providers/acrcloud.ts` always appends `'sample.wav'` regardless of the actual incoming `_mimeType`.
5. **Server binds port on import**: `server/src/index.ts` calls `app.listen(PORT)` unconditionally at module top level, so importing `app` in `server/src/index.test.ts` starts a listener on `PORT` in addition to the test server on port `0`.
6. **Voice DSP filters enabled during music capture**: `useAudioRecorder.ts` sets `echoCancellation`, `noiseSuppression`, and `autoGainControl` to `true`, which are optimized for speech and can degrade acoustic fingerprinting accuracy for music.
7. **Lost metadata in History**: `HistoryEntry` does not store `releaseDate`, `durationMs`, or `genres`, so re-opening a track from `HistoryPanel` omits year and genre chips in `SongResult`.
8. **Unused `durationMs` field**: Returned by both providers and typed on `RecognitionResult`, but never displayed in `SongResult.tsx`.
9. **Generic `errorType` on API failures**: `useRecognition.ts` always sets `errorType: 'server'` when `response.status === 'error'`, even when `api.ts` returned a timeout or network error message.
10. **Touch discoverability on History remove button**: `HistoryPanel.tsx` uses `opacity-0 group-hover:opacity-100`, making the per-item delete button hidden by default on touch screens.
11. **Minor dead code / doc drift**:
    - `progressDeg` in `RecognitionButton.tsx` is computed and unused.
    - `server/src/index.test.ts` asserts `data.provider === 'mock'`, assuming default env config.
    - `readme.md` instructs running `cd client && npm run typecheck`, though `client/package.json` does not define a `typecheck` script (`npm run build` runs `tsc -b`).

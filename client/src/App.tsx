import { useState, useRef, useEffect } from 'react';
import { useRecognition } from './hooks/useRecognition';
import { RecognitionButton } from './components/RecognitionButton';
import { SongResult } from './components/SongResult';
import { ErrorState, NoMatchState } from './components/ErrorState';
import { HistoryPanel } from './components/HistoryPanel';
import { FileSource } from './components/FileSource';
import type { RecognitionResult } from './types';
import { API_BASE } from './api';
import { pending, type Saved } from './pending';
export function Icon({ path }: { path: string }) {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      aria-hidden
    >
      <path d={path} />
    </svg>
  );
}
export function App() {
  const [consent, allow] = useState(false);
  const {
    state,
    startIdentification: start,
    cancel,
    stopEarly,
    analyserNode,
    history,
    metrics,
    session,
    sample,
    notice,
  } = useRecognition(consent);
  const [open, show] = useState(false),
    [selected, select] = useState<RecognitionResult | null>(null);
  const [settings, toggle] = useState(false),
    [device, pick] = useState(''),
    [devices, list] = useState<MediaDeviceInfo[]>([]);
  const [file, choose] = useState<File | null>(null),
    [seconds, interval] = useState(60);
  const [health, report] = useState<{
    provider: string;
    artwork: boolean;
    fallback?: boolean;
  }>();
  const [saved, clips] = useState<Saved[]>([]),
    [message, say] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const idle = state.phase === 'idle' && !selected;
  const result = selected || (state.phase === 'success' ? state.result : null);
  const busy =
    !!session ||
    [
      'requesting-mic',
      'listening',
      'processing',
      'identifying',
      'waiting',
    ].includes(state.phase);
  const [source, from] = useState<'mic' | 'tab' | 'file' | 'saved'>('mic');
  function home() {
    cancel();
    select(null);
    choose(null);
    toggle(false);
    say('');
  }
  function mic() {
    home();
    from('mic');
    void start('mic', device);
  }
  function input(f?: File) {
    if (f && !busy) {
      home();
      choose(f);
      from('file');
    }
  }
  function refresh() {
    navigator.mediaDevices
      ?.enumerateDevices?.()
      .then((all) => list(all.filter((x) => x.kind === 'audioinput')))
      .catch(() => list([]));
  }
  useEffect(() => {
    const c = new AbortController();
    if (navigator.onLine)
      fetch(API_BASE + '/health', { signal: c.signal })
        .then((r) => r.json())
        .then((h) => {
          if (typeof h.provider === 'string') report(h);
        })
        .catch(() => {});
    const reload = () => {
      if (window.indexedDB)
        pending()
          .then(clips)
          .catch(() => {});
    };
    reload();
    const timer = setInterval(reload, 3600000);
    return () => {
      c.abort();
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      if (!open) input(e.clipboardData?.files[0]);
    }
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  });
  async function change(value: Blob | number) {
    try {
      clips(await pending(value));
      say(typeof value === 'number' ? 'Deleted' : 'Saved on this device');
    } catch {
      say('Storage unavailable or full. Maximum five samples.');
    }
  }
  const retry = () => {
    if (sample) {
      void start(sample);
    } else if (source === 'tab') void start('tab');
    else if (file) cancel();
    else mic();
  };
  return (
    <div
      className="shell"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!open) input(e.dataTransfer.files[0]);
      }}
    >
      <header>
        <div className="brand">
          <img width="34" height="34" src="/favicon.svg" alt="" />
          gemacht
        </div>
        <nav>
          <button
            aria-label="Input settings and saved samples"
            disabled={busy}
            onClick={() => {
              const next = !settings;
              home();
              toggle(next);
              refresh();
            }}
          >
            <Icon path="M3 7h4m4 0h10M3 17h10m4 0h4M7 4v6h4V4zM13 14v6h4v-6z" />
          </button>
          <button
            disabled={busy}
            onClick={() => show(true)}
            aria-label="Open recognition history"
          >
            <Icon path="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2" />
            History
            {history.entries.length > 0 && <b>{history.entries.length}</b>}
          </button>
        </nav>
      </header>
      <main>
        {file && (
          <div hidden={!idle}>
            <FileSource
              key={file.name + file.size + file.lastModified}
              file={file}
              close={home}
              submit={(source) => void start(source)}
            />
          </div>
        )}
        {session && (
          <div className="row">
            <b className="tag">
              Continuous ·{' '}
              {state.phase === 'listening' ? 'Mic on' : state.phase}
            </b>
            <button onClick={home}>Stop session</button>
            <p>{notice}</p>
          </div>
        )}
        {settings ? (
          <section className="stack">
            <h2>Listening settings</h2>
            <label>
              Microphone{' '}
              <select value={device} onChange={(e) => pick(e.target.value)}>
                <option value="">System default</option>
                {devices.map(
                  (d, i) =>
                    d.deviceId && (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || 'Input ' + (i + 1)}
                      </option>
                    ),
                )}
              </select>
            </label>
            <p>Device names may appear after microphone permission.</p>
            <h3>Continuous recognition</h3>
            <p>
              Capture up to 10 seconds per check while this page stays visible.
              Stops after 10 checks or 10 minutes. Each audible sample may use
              provider quota.
            </p>
            <label>
              Pause between checks{' '}
              <select
                value={seconds}
                onChange={(e) => interval(Number(e.target.value))}
              >
                {[30, 60, 120].map((x) => (
                  <option key={x} value={x}>
                    {x}s
                  </option>
                ))}
              </select>
            </label>
            <button
              className="primary"
              onClick={() => {
                home();
                from('mic');
                void start('mic', device, seconds);
              }}
            >
              Start continuous listening
            </button>
            <h3>Saved samples · {saved.length}/5</h3>
            {saved.map((x) => (
              <div key={x.at} className="row">
                {new Date(x.at).toLocaleString()}
                <button
                  onClick={() => {
                    home();
                    from('saved');
                    void start(x.blob);
                  }}
                >
                  Retry
                </button>
                <button onClick={() => change(x.at)}>Delete</button>
              </div>
            ))}
            <button onClick={home}>Done</button>
          </section>
        ) : idle && file ? null : result ? (
          <SongResult
            key={result.recognizedAt}
            result={result}
            library={history}
            onIdentifyAnother={home}
            select={select}
            enrich={!!health?.artwork}
          />
        ) : state.phase === 'error' || state.phase === 'no-match' ? (
          <>
            {state.phase === 'error' ? (
              <ErrorState
                message={state.message}
                errorType={state.errorType}
                onRetry={retry}
              />
            ) : (
              <NoMatchState
                message={state.message}
                onRetry={() =>
                  file
                    ? cancel()
                    : source === 'tab'
                      ? retryTab()
                      : source === 'saved'
                        ? retry()
                        : mic()
                }
              />
            )}
            {sample && source !== 'saved' && (
              <details>
                <summary>Save sample for later</summary>
                <p>
                  Audio may include conversations. Saved in this browser for up
                  to seven days, cleaned up on next visit. Retry or delete in
                  settings.
                </p>
                <button
                  disabled={
                    saved.some((x) => x.blob === sample) ||
                    message === 'Saved on this device'
                  }
                  onClick={() => change(sample)}
                >
                  Save on this device
                </button>
              </details>
            )}
            <button onClick={home}>Back</button>
          </>
        ) : (
          <>
            {state.phase === 'listening' && (
              <b className="tag">
                {source === 'mic'
                  ? 'Microphone on'
                  : source === 'tab'
                    ? 'Shared audio'
                    : 'Local audio'}
              </b>
            )}
            <RecognitionButton
              state={state}
              onStart={mic}
              onStop={stopEarly}
              onCancel={home}
              node={analyserNode}
            />
            {idle && (
              <>
                <div className="row sources">
                  <button onClick={() => picker.current?.click()}>
                    <Icon path="M12 16V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
                    Upload file
                  </button>
                  <button onClick={retryTab}>
                    <Icon path="M3 5h18v14H3zM3 9h18M6 7h.5" />
                    Identify from tab
                  </button>
                </div>
                <input
                  hidden
                  aria-label="Upload audio or video"
                  type="file"
                  ref={picker}
                  accept="audio/*,video/*"
                  onChange={(e) => {
                    input(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <small>
                  Drop or paste audio or video · Share tab audio in the picker
                </small>
              </>
            )}
          </>
        )}
        {message && <p role="status">{message}</p>}
        {history.failed && (
          <p>History storage unavailable. Changes are temporary.</p>
        )}
        {metrics && !selected && (
          <details>
            <summary>Session timing</summary>
            <small>{metrics}</small>
          </details>
        )}
      </main>
      <footer>
        {health?.fallback && (
          <label>
            <input
              type="checkbox"
              disabled={busy}
              checked={consent}
              onChange={(e) => allow(e.target.checked)}
            />{' '}
            Allow sending unmatched audio to ACRCloud, including continuous
            checks, until unchecked or reloaded
          </label>
        )}
        {health?.provider === 'mock' && (
          <b className="tag">Demo mode · simulated results</b>
        )}
        <span>
          <Icon path="M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM9 12l2 2 4-5" />
          Only short audio samples are sent to{' '}
          {health?.provider === 'mock'
            ? 'the demo server'
            : health?.provider === 'acrcloud'
              ? 'ACRCloud via gemacht'
              : health?.provider === 'local' || health?.provider === 'hybrid'
                ? consent
                  ? 'the local catalog first, then ACRCloud for misses'
                  : 'the local recognition engine only'
                : 'the configured recognition service'}
          . Saved only if you choose.
        </span>
      </footer>
      {open && (
        <HistoryPanel
          library={history}
          onSelect={(x) => {
            home();
            select(x);
            show(false);
          }}
          onClose={() => show(false)}
        />
      )}
    </div>
  );
  function retryTab() {
    home();
    from('tab');
    void start('tab');
  }
}
export default App;

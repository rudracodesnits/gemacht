import type { RecognitionState } from '../types';
import { AudioVisualizer } from './AudioVisualizer';
export function RecognitionButton({
  state,
  onStart,
  onStop,
  onCancel,
  node,
}: {
  state: RecognitionState;
  onStart: () => void;
  onStop: () => void;
  onCancel: () => void;
  node: AnalyserNode | null;
}) {
  const idle = state.phase === 'idle',
    listen = state.phase === 'listening';
  const progress = listen ? Math.min(1, state.elapsed / state.duration) : 0;
  const title = idle
    ? 'Tap to identify'
    : listen
      ? 'Listening…'
      : state.phase === 'requesting-mic'
        ? 'Connecting…'
        : state.phase === 'waiting'
          ? 'Between samples'
          : state.phase === 'processing'
            ? 'Preparing audio…'
            : 'Identifying…';
  return (
    <>
      <div className={'orbit ' + (listen ? 'live' : idle ? '' : 'busy')}>
        <svg viewBox="0 0 360 360" className="dial" aria-hidden>
          {[119, 145, 175].map((r) => (
            <circle
              key={r}
              cx="180"
              cy="180"
              r={r}
              fill="none"
              stroke="#b8afff"
              opacity={r === 119 ? 0.23 : 0.11}
            />
          ))}
          {!listen &&
            Array.from({ length: 120 }, (_, i) => (
              <path
                key={i}
                d={'M180 36v' + (i % 5 === 0 ? 10 : 4)}
                stroke="#c2b7ff"
                opacity={i % 5 === 0 ? 0.66 : 0.34}
                transform={'rotate(' + i * 3 + ' 180 180)'}
              />
            ))}
          {listen && (
            <circle
              cx="180"
              cy="180"
              r="111"
              fill="none"
              stroke="#66ebfa"
              pathLength="1"
              strokeDasharray={progress + ' 1'}
              strokeWidth="3"
              transform="rotate(-90 180 180)"
            />
          )}
        </svg>
        {listen && <AudioVisualizer analyserNode={node} isActive />}
        <button
          className="orb"
          aria-label={
            idle
              ? 'Start identifying music'
              : listen
                ? 'Listening · submit sample'
                : title
          }
          disabled={!idle && (!listen || state.elapsed < 3000)}
          onClick={idle ? onStart : onStop}
        >
          <svg viewBox="0 0 100 100" aria-hidden>
            <path
              d="M10 46V58 M29 29V71 M50 13V87 M71 29V71 M90 42V54"
              fill="none"
              stroke="currentColor"
              strokeWidth="11"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      <h1 role="status">{title}</h1>
      {idle ? (
        <p>Recognize music playing around you</p>
      ) : (
        <>
          {listen && (
            <p>
              {(state.elapsed / 1000).toFixed(1)}s · {state.quality}
              {state.elapsed >= 3000 ? ' · Tap to submit' : ''}
            </p>
          )}
          <button onClick={onCancel}>Cancel</button>
        </>
      )}
    </>
  );
}

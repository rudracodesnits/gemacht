import { clock, validFile } from '../media';
import { useEffect, useState, useRef } from 'react';
import type { MediaInput } from '../hooks/useAudioRecorder';
export function FileSource({
  file,
  submit,
  close,
}: {
  file: File;
  submit: (source: MediaInput) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [duration, set] = useState(0),
    [start, seek] = useState(0);
  useEffect(() => {
    if (!validFile(file)) return;
    const url = URL.createObjectURL(file);
    const video = ref.current!;
    video.src = url;
    return () => {
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return (
    <section className="stack">
      <h2>{file.name}</h2>
      {validFile(file) ? (
        <video
          playsInline
          ref={ref}
          controls
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            set(Number.isFinite(d) && d >= 3 && d <= 14400 ? d : -1);
          }}
          onError={() => set(-1)}
          onTimeUpdate={(e) => {
            if (e.currentTarget.currentTime >= start + 10)
              e.currentTarget.pause();
          }}
        />
      ) : (
        <p>Choose audio or video up to 512 MiB.</p>
      )}
      {duration < 0 && (
        <p role="alert">
          Unsupported codec or invalid file. Choose 3 seconds to 4 hours.
        </p>
      )}
      {duration > 0 && (
        <>
          <label>
            Sample {clock(start)} – {clock(Math.min(start + 10, duration))} of{' '}
            {clock(duration)}
            <input
              type="range"
              min="0"
              max={Math.floor(duration - 3)}
              value={start}
              onChange={(e) => {
                const v = Number(e.target.value);
                seek(v);
                ref.current!.currentTime = v;
              }}
            />
          </label>
          <div className="row">
            <button
              onClick={() => {
                const v = ref.current!;
                v.currentTime = start;
                void v.play();
              }}
            >
              Preview
            </button>
            <button
              className="primary"
              onClick={() => {
                const v = ref.current!;
                v.pause();
                const media = document.createElement('audio');
                media.src = v.src;
                submit({ media, start, duration });
              }}
            >
              Identify section
            </button>
          </div>
        </>
      )}
      <button onClick={close}>Cancel</button>
    </section>
  );
}

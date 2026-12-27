import type { ErrorType } from '../types';
export type MediaInput =
  | 'mic'
  | 'tab'
  | { media: HTMLMediaElement; start: number; duration: number };
export class CaptureError extends Error {
  code: ErrorType;
  constructor(code: ErrorType, message: string) {
    super(message);
    this.code = code;
  }
}
export function wave(samples: Float32Array, rate: number) {
  const b = new ArrayBuffer(44 + samples.length * 2),
    v = new DataView(b);
  function tag(at: number, s: string) {
    new Uint8Array(b, at, 4).set(new TextEncoder().encode(s));
  }
  tag(0, 'RIFF');
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  tag(36, 'data');
  for (const [at, n] of [
    [4, b.byteLength - 8],
    [16, 16],
    [24, rate],
    [28, rate * 2],
    [40, b.byteLength - 44],
  ])
    v.setUint32(at, n, true);
  for (const [at, n] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    v.setUint16(at, n, true);
  samples.forEach((x, i) =>
    v.setInt16(44 + 2 * i, Math.min(32767, Math.max(-32768, x * 32768)), true),
  );
  return new Blob([b], { type: 'audio/wav' });
}
export function quality(chunk: Float32Array) {
  let power = 0,
    clipped = 0;
  for (const x of chunk) {
    power += x * x;
    if (Math.abs(x) >= 0.995) clipped++;
  }
  return clipped > chunk.length * 0.01
    ? 'Clipping · lower volume'
    : power < chunk.length * 0.000004
      ? 'Very quiet'
      : 'Signal detected';
}
type Feedback = { elapsed: number; quality: string; duration: number };
export async function capture(
  input: MediaInput,
  device: string,
  signal: AbortSignal,
  early: AbortSignal,
  listen: (node: AnalyserNode, f: Feedback) => void,
) {
  const devices = navigator.mediaDevices;
  const tab = input === 'tab',
    file = typeof input === 'object' ? input : null;
  if (
    !window.AudioContext ||
    !window.AudioWorkletNode ||
    (!file && !(tab ? devices?.getDisplayMedia : devices?.getUserMedia))
  )
    throw new CaptureError(
      'unsupported',
      tab
        ? 'Tab audio unavailable. Try the microphone.'
        : 'Recording requires HTTPS and Web Audio support.',
    );
  const ctx = new AudioContext();
  const events = new AbortController();
  let stream: MediaStream | undefined, timer: number | undefined;
  const cleanup = () => {
    clearTimeout(timer);
    if (file) {
      file.media.pause();
      file.media.removeAttribute('src');
      file.media.load();
    }
    stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    if (ctx.state !== 'closed') void ctx.close().catch(() => {});
  };
  signal.addEventListener('abort', cleanup, { once: true });
  try {
    const ready = ctx.resume();
    void ready.catch(() => {});
    if (!file) {
      const supported = devices.getSupportedConstraints();
      const audio: MediaTrackConstraints = device
        ? { deviceId: { exact: device } }
        : {};
      for (const key of [
        'echoCancellation',
        'noiseSuppression',
        'autoGainControl',
      ] as const)
        if (supported[key]) audio[key] = false;
      stream = await (tab
        ? devices.getDisplayMedia({ video: true, audio: true })
        : devices.getUserMedia({ audio }));
      signal.throwIfAborted();
      if (tab)
        stream.getVideoTracks?.().forEach((track) => {
          track.enabled = false;
        });
      if (!stream.getAudioTracks().length)
        throw new CaptureError(
          'unsupported',
          'Choose a browser tab with Share audio enabled, or use the microphone.',
        );
    }
    await Promise.race([
      Promise.all([ready, ctx.audioWorklet.addModule('/capture.js')]),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(
          () =>
            reject(
              new CaptureError(
                'unsupported',
                'Audio engine unavailable. Try another browser.',
              ),
            ),
          5000,
        );
      }),
    ]);
    clearTimeout(timer);
    signal.throwIfAborted();
    const duration = file ? Math.min(10, file.duration - file.start) : 10;
    const rate = ctx.sampleRate;
    if (!Number.isFinite(duration) || duration < 3 || rate > 96000)
      throw new CaptureError(
        'unsupported',
        'Select at least three seconds of compatible audio.',
      );
    const samples = new Float32Array(Math.floor(rate * duration));
    const source = file
      ? ctx.createMediaElementSource(file.media)
      : ctx.createMediaStreamSource(new MediaStream(stream!.getAudioTracks()));
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    const node = new AudioWorkletNode(ctx, 'sample-capture', {
      channelCount: 1,
      channelCountMode: 'explicit',
      processorOptions: { frames: samples.length },
    });
    let count = 0,
      audible = 0;
    await new Promise<void>((resolve, reject) => {
      const finish = () => resolve();
      const fail = () =>
        reject(
          new CaptureError(
            file ? 'unsupported' : 'mic-unavailable',
            file
              ? 'Media decoding stalled or failed.'
              : 'Audio input disconnected or stalled.',
          ),
        );
      signal.addEventListener('abort', () => reject(signal.reason), {
        once: true,
        signal: events.signal,
      });
      early.addEventListener(
        'abort',
        () => {
          if (count >= 3 * rate) finish();
        },
        { once: true, signal: events.signal },
      );
      stream?.getTracks().forEach((t) => {
        t.onended = fail;
        if (t.readyState === 'ended') fail();
      });
      node.onprocessorerror = fail;
      timer = window.setTimeout(fail, 16000);
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (signal.aborted || count >= samples.length) return;
        samples.set(data, count);
        count += data.length;
        const level = quality(data);
        if (level !== 'Very quiet') audible += data.length;
        listen(analyser, {
          elapsed: (count * 1000) / rate,
          duration: duration * 1000,
          quality: level,
        });
        if (count === samples.length) finish();
      };
      const connect = () => {
        if (!signal.aborted)
          source.connect(analyser).connect(node).connect(ctx.destination);
      };
      if (file) {
        file.media.currentTime = file.start;
        file.media.onerror = fail;
        file.media.onended = () => {
          if (count >= rate * 3) finish();
        };
        void file.media.play().then(connect, fail);
      } else connect();
      listen(analyser, {
        elapsed: 0,
        duration: duration * 1000,
        quality: 'Checking level',
      });
    });
    node.port.close();
    if (audible < rate * 0.5)
      throw new CaptureError(
        'quality',
        'Too quiet. Move closer or choose another section.',
      );
    return { samples: samples.subarray(0, count), rate };
  } finally {
    events.abort();
    signal.removeEventListener('abort', cleanup);
    cleanup();
  }
}

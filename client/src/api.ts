import type {
  RecognitionApiResponse,
  ErrorType,
  RecognitionResult,
} from './types';
export function apiBase(url = '') {
  return (
    url
      .trim()
      .replace(/\/+$/, '')
      .replace(/\/api$/, '') + '/api'
  );
}
export const API_BASE = apiBase(import.meta.env.VITE_API_URL);
export function validTrack(t: RecognitionResult) {
  return (
    !!t &&
    typeof t.title === 'string' &&
    !!t.title.trim() &&
    typeof t.artist === 'string' &&
    typeof t.album === 'string' &&
    Array.isArray(t.genres) &&
    t.genres.every((x) => typeof x === 'string') &&
    !!t.externalLinks &&
    typeof t.externalLinks === 'object' &&
    [t.albumArt, t.releaseDate, ...Object.values(t.externalLinks)].every(
      (x) => x == null || typeof x === 'string',
    ) &&
    (t.durationMs == null || Number.isFinite(t.durationMs)) &&
    (!t.providerMetadata ||
      Object.values(t.providerMetadata).every(
        (v) => v == null || ['string', 'boolean', 'number'].includes(typeof v),
      ))
  );
}
export async function recognizeSong(
  blob: Blob,
  parent: AbortSignal,
  allowExternal = false,
): Promise<RecognitionApiResponse> {
  const fail = (code: ErrorType, message: string): RecognitionApiResponse => ({
    code,
    message,
    status: 'error',
    result: null,
  });
  if (!navigator.onLine)
    return {
      ...fail('offline', 'Offline. Retry when connected.'),
      requests: 0,
    };
  if (blob.type !== 'audio/wav')
    return fail('unsupported', 'Expected a WAV sample.');
  const body = new FormData();
  body.append('audio', blob, 'sample.wav');
  const deadline = AbortSignal.timeout(allowExternal ? 30000 : 22000);
  try {
    const res = await fetch(API_BASE + '/recognize', {
      method: 'POST',
      headers: allowExternal ? { 'X-Allow-ACRCloud': 'yes' } : undefined,
      body,
      signal: AbortSignal.any([parent, deadline]),
    });
    if (res.status === 429) {
      const data = await res.json().catch(() => null);
      return {
        ...fail('rate', 'Recognition limit reached. Try again later.'),
        requests: data?.requests ?? 0,
      };
    }
    if ([400, 413, 415].includes(res.status))
      return fail('unsupported', 'Unsupported or damaged audio sample.');
    const data = await res.json().catch(() => null);
    if (
      typeof data?.message === 'string' &&
      (data.status === 'error' ||
        (res.ok &&
          (data.status === 'no_match' ||
            (data.status === 'success' && validTrack(data.result)))))
    )
      return data;
    return fail('server', 'Invalid recognition response.');
  } catch {
    return deadline.aborted
      ? fail('timeout', 'Recognition timed out.')
      : fail('network', 'Cannot reach gemacht. Check your connection.');
  }
}

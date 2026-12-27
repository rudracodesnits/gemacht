import type { MusicRecognitionProvider, RecognitionResponse } from '../types';
function failure(code = 'provider'): RecognitionResponse {
  return {
    status: 'error',
    code,
    result: null,
    message:
      code === 'timeout'
        ? 'Local recognition timed out.'
        : code === 'unsupported'
          ? 'Invalid or silent audio.'
          : 'Local engine unavailable.',
  };
}
export class LocalProvider implements MusicRecognitionProvider {
  readonly name: string;
  private readonly url: URL;
  private readonly timeout: number;
  private readonly fallback?: MusicRecognitionProvider;
  constructor(hybrid = false, fallback?: MusicRecognitionProvider) {
    this.name = hybrid ? 'hybrid' : 'local';
    this.fallback = hybrid ? fallback : undefined;
    this.url = new URL(
      '/recognize',
      process.env.LOCAL_ENGINE_URL || 'http://127.0.0.1:8000',
    );
    this.timeout = Number(process.env.LOCAL_ENGINE_TIMEOUT_MS ?? 10000);
    if (
      !['localhost', '127.0.0.1', '[::1]'].includes(this.url.hostname) ||
      !['http:', 'https:'].includes(this.url.protocol) ||
      !Number.isInteger(this.timeout) ||
      this.timeout < 100 ||
      this.timeout > 20000
    )
      throw Error('Invalid local engine URL or timeout');
  }
  async recognize(
    buffer: Buffer,
    mime: string,
    parent?: AbortSignal,
    consent = false,
  ): Promise<RecognitionResponse> {
    const deadline = AbortSignal.timeout(this.timeout);
    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': mime },
        body: new Uint8Array(buffer),
        redirect: 'error',
        signal: parent ? AbortSignal.any([parent, deadline]) : deadline,
      });
      if (!response.ok)
        return failure(
          response.status === 422
            ? 'unsupported'
            : response.status === 504
              ? 'timeout'
              : 'provider',
        );
      const data = (await response.json()) as {
        status: string;
        provider: string;
        reason: string;
        processingTimeMs: number;
        track: {
          id: number;
          title: string;
          artist: string;
          album: string;
          durationMs: number;
          releaseDate: string | null;
          genres: string[];
          albumArt: string | null;
        };
        match: { score: number; offsetSeconds: number };
      };
      if (data.provider !== 'local') return failure();
      if (data.status === 'no_match') {
        if (
          consent &&
          this.fallback &&
          !parent?.aborted &&
          ['weak', 'no_match', 'empty_catalog'].includes(data.reason)
        ) {
          const result = await this.fallback.recognize(buffer, mime, parent);
          return { ...result, requests: 2 };
        }
        return {
          status: 'no_match',
          result: null,
          message:
            data.reason === 'empty_catalog'
              ? 'Local catalog is empty. Index a recording first.'
              : data.reason === 'ambiguous'
                ? 'Multiple local matches. Try a different section.'
                : 'No reliable local match. Try another section.',
        };
      }
      const { track: t, match: m } = data;
      if (
        data.status !== 'success' ||
        !t?.title ||
        typeof t.title !== 'string' ||
        typeof t.artist !== 'string' ||
        typeof t.album !== 'string' ||
        !Array.isArray(t.genres) ||
        !Number.isFinite(m?.score) ||
        !Number.isFinite(m.offsetSeconds)
      )
        return failure();
      return {
        status: 'success',
        message: 'Found in local catalog.',
        result: {
          title: t.title,
          artist: t.artist,
          album: t.album,
          albumArt: t.albumArt,
          releaseDate: t.releaseDate,
          durationMs: t.durationMs,
          genres: t.genres,
          externalLinks: { spotify: null, youtube: null, appleMusic: null },
          providerMetadata: {
            provider: 'local',
            localId: t.id,
            score: m.score,
            positionMs: Math.round(m.offsetSeconds * 1000),
            processingTimeMs: data.processingTimeMs,
          },
        },
      };
    } catch {
      return failure(deadline.aborted ? 'timeout' : 'provider');
    }
  }
}

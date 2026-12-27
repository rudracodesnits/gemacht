import type {
  MusicRecognitionProvider,
  RecognitionResponse,
} from '../types.js';

/**
 * ACRCloud music recognition provider.
 *
 * Requires environment variables:
 *   ACRCLOUD_HOST - e.g. identify-eu-west-1.acrcloud.com
 *   ACRCLOUD_ACCESS_KEY
 *   ACRCLOUD_ACCESS_SECRET
 *
 * API docs: https://docs.acrcloud.com/reference/identification-api
 */
export class ACRCloudProvider implements MusicRecognitionProvider {
  readonly name = 'acrcloud';

  private readonly host: string;
  private readonly accessKey: string;
  private readonly accessSecret: string;

  constructor() {
    const host = process.env['ACRCLOUD_HOST'];
    const accessKey = process.env['ACRCLOUD_ACCESS_KEY'];
    const accessSecret = process.env['ACRCLOUD_ACCESS_SECRET'];

    if (
      !host ||
      !/^identify-[a-z0-9-]+\.acrcloud\.com$/.test(host) ||
      !accessKey?.trim() ||
      !accessSecret?.trim() ||
      [accessKey, accessSecret].some((v) => v.startsWith('your_'))
    ) {
      throw new Error(
        'ACRCloud provider requires ACRCLOUD_HOST, ACRCLOUD_ACCESS_KEY, and ACRCLOUD_ACCESS_SECRET environment variables',
      );
    }

    this.host = host;
    this.accessKey = accessKey;
    this.accessSecret = accessSecret;
  }

  async recognize(
    audioBuffer: Buffer,
    mimeType: string,
    parent?: AbortSignal,
  ): Promise<RecognitionResponse> {
    const crypto = await import('node:crypto');
    const timestamp = Math.floor(Date.now() / 1000).toString();

    const stringToSign = [
      'POST',
      '/v1/identify',
      this.accessKey,
      'audio',
      '1',
      timestamp,
    ].join('\n');

    const signature = crypto
      .createHmac('sha1', this.accessSecret)
      .update(Buffer.from(stringToSign, 'utf-8'))
      .digest()
      .toString('base64');

    const formData = new FormData();
    formData.append(
      'sample',
      new Blob([new Uint8Array(audioBuffer)], { type: mimeType }),
      'sample.' + (mimeType === 'audio/mpeg' ? 'mp3' : mimeType.slice(6)),
    );
    formData.append('sample_bytes', audioBuffer.length.toString());
    formData.append('access_key', this.accessKey);
    formData.append('data_type', 'audio');
    formData.append('signature_version', '1');
    formData.append('signature', signature);
    formData.append('timestamp', timestamp);

    const deadline = AbortSignal.timeout(15000);
    try {
      const response = await fetch('https://' + this.host + '/v1/identify', {
        method: 'POST',
        body: formData,
        redirect: 'error',
        signal: parent ? AbortSignal.any([parent, deadline]) : deadline,
      });
      if (!response.ok)
        return failure(
          response.status === 429
            ? 'rate'
            : [401, 403].includes(response.status)
              ? 'credentials'
              : 'provider',
        );
      return this.normalizeResponse(
        (await response.json()) as ACRCloudResponse,
      );
    } catch {
      return failure(deadline.aborted ? 'timeout' : 'provider');
    }
  }
  private normalizeResponse(data: ACRCloudResponse): RecognitionResponse {
    if (data.status.code === 0 && data.metadata?.music?.length) {
      const track = data.metadata.music[0]!;

      if (
        !Array.isArray(data.metadata.music) ||
        typeof track.title !== 'string' ||
        !track.title.trim()
      )
        return failure('provider');
      const string = (x: unknown) => (typeof x === 'string' ? x : null);
      const number = (x: unknown) =>
        typeof x === 'number' && x >= 0 ? x : null;
      const spotifyLink = track.external_metadata?.spotify?.track?.id?.match(
        /^[a-zA-Z0-9]+$/,
      )
        ? `https://open.spotify.com/track/${track.external_metadata.spotify.track.id}`
        : null;

      const youtubeLink = track.external_metadata?.youtube?.vid?.match(
        /^[\w-]+$/,
      )
        ? `https://www.youtube.com/watch?v=${track.external_metadata.youtube.vid}`
        : null;

      return {
        status: 'success',
        result: {
          title: track.title,
          artist:
            track.artists
              ?.map((a) => a.name)
              .filter((n) => typeof n === 'string')
              .join(', ') || 'Unknown Artist',
          album: string(track.album?.name) ?? '',
          albumArt: null,
          releaseDate: string(track.release_date),
          durationMs: number(track.duration_ms),
          genres:
            track.genres
              ?.map((g) => g.name)
              .filter((v) => typeof v === 'string') ?? [],
          externalLinks: {
            spotify: spotifyLink,
            appleMusic: null,
            youtube: youtubeLink,
          },
          providerMetadata: {
            provider: 'acrcloud',
            score: number(track.score),
            isrc: string(track.external_ids?.isrc),
            label: string(track.label),
            positionMs: number(track.play_offset_ms),
            acrId: string(track.acrid),
          },
        },
        message: 'Song identified successfully',
      };
    }

    if (data.status.code === 1001) {
      return {
        status: 'no_match',
        result: null,
        message:
          'Could not identify this song. Try moving closer to the music or reducing background noise.',
      };
    }

    const code = data.status.code;
    return failure(
      [3001, 3014].includes(code)
        ? 'credentials'
        : [3003, 3015].includes(code)
          ? 'rate'
          : [2004, 3006, 3018].includes(code)
            ? 'unsupported'
            : 'provider',
    );
  }
}
const messages = {
  credentials: 'Recognition credentials rejected. Contact the operator.',
  rate: 'Recognition limit reached. Try later.',
  provider: 'Recognition service unavailable.',
  timeout: 'Recognition timed out.',
  unsupported: 'Could not read this audio sample.',
};
function failure(code: keyof typeof messages): RecognitionResponse {
  return { code, status: 'error', message: messages[code], result: null };
}
/* ACRCloud response types (subset) */
interface ACRCloudResponse {
  status: { code: number; msg: string };
  metadata?: {
    music?: ACRCloudTrack[];
  };
}

interface ACRCloudTrack {
  title: string;
  artists?: { name: string }[];
  album?: { name: string };
  release_date?: string;
  duration_ms?: number;
  genres?: { name: string }[];
  score?: number;
  label?: string;
  external_ids?: { isrc?: string };
  play_offset_ms?: number;
  acrid?: string;
  external_metadata?: {
    spotify?: {
      track?: { id: string };
      album?: { id: string };
    };
    youtube?: { vid: string };
  };
}

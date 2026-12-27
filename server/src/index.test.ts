import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createApp } from './index.js';
import { MockProvider } from './providers/mock';
const app = createApp(new MockProvider());
import type { Server } from 'http';

let server: Server;
let baseUrl: string;

beforeAll(() => {
  return new Promise<void>((resolve) => {
    // Listen on a random free port for testing
    server = app.listen(0, () => {
      const address = server.address();
      if (typeof address === 'object' && address !== null) {
        baseUrl = `http://localhost:${address.port}`;
      }
      resolve();
    });
  });
});

afterAll(() => {
  return new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
});

describe('Express Server API', () => {
  it('GET /api/health returns status ok', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { status: string; provider: string };
    expect(data.status).toBe('ok');
    expect(data.provider).toBe('mock');
  });

  it('POST /api/recognize rejects empty payloads with 400', async () => {
    const res = await fetch(`${baseUrl}/api/recognize`, {
      method: 'POST',
    });
    expect(res.status).toBe(400);
    const data = (await res.json()) as { status: string; message: string };
    expect(data.status).toBe('error');
    expect(data.message).toContain('No audio file provided');
  });

  it('POST /api/recognize rejects invalid mime types', async () => {
    const formData = new FormData();
    const fakeFile = new Blob(['dummy audio content'], { type: 'text/plain' });
    formData.append('audio', fakeFile, 'test.txt');

    const res = await fetch(`${baseUrl}/api/recognize`, {
      method: 'POST',
      body: formData,
    });

    expect(res.status).toBe(400);
    const data = (await res.json()) as { status: string; message: string };
    expect(data.status).toBe('error');
    expect(data.message).toContain('Unsupported audio format');
  });

  it('POST /api/recognize rejects spoofed audio', async () => {
    const formData = new FormData();
    const fakeFile = new Blob(['dummy audio content'], { type: 'audio/webm' });
    formData.append('audio', fakeFile, 'test.webm');

    const res = await fetch(`${baseUrl}/api/recognize`, {
      method: 'POST',
      body: formData,
    });

    expect(res.status).toBe(400);
    const data = (await res.json()) as { status: string; message: string };
    expect(data).toHaveProperty('status');
    expect(data).toHaveProperty('message');
  });
});
function sample() {
  const b = Buffer.alloc(48044);
  b.write('RIFF');
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(16000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(48000, 40);
  return b;
}
it('accepts PCM and labels simulations', async () => {
  const body = new FormData();
  body.append(
    'audio',
    new Blob([sample()], { type: 'audio/wav' }),
    'sample.wav',
  );
  const res = await fetch(baseUrl + '/api/recognize', { method: 'POST', body });
  expect(await res.json()).toMatchObject({ provider: 'mock', requests: 1 });
});
import { vi, afterEach } from 'vitest';
import { ACRCloudProvider } from './providers/acrcloud';
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
function provider() {
  vi.stubEnv('ACRCLOUD_HOST', 'identify-eu-west-1.acrcloud.com');
  vi.stubEnv('ACRCLOUD_ACCESS_KEY', 'fixture');
  vi.stubEnv('ACRCLOUD_ACCESS_SECRET', 'placeholder');
  return new ACRCloudProvider();
}
it.each([
  [1001, undefined],
  [3001, 'credentials'],
  [3014, 'credentials'],
  [3003, 'rate'],
  [3015, 'rate'],
  [0, 'provider'],
] as const)('maps provider code %s', async (code, error) => {
  vi.stubGlobal('fetch', async () => Response.json({ status: { code } }));
  const result = await provider().recognize(sample(), 'audio/wav');
  expect(result.status).toBe(code === 1001 ? 'no_match' : 'error');
  expect(result.code).toBe(error);
});
it('sends actual WAV and parses music metadata', async () => {
  const fetcher = vi.fn(async (_url: string, _options: RequestInit) =>
    Response.json({
      status: { code: 0 },
      metadata: {
        music: [
          {
            title: 'Test',
            duration_ms: 12000,
            external_ids: { isrc: 'TEST' },
            external_metadata: { spotify: { album: { id: 'not-art' } } },
          },
        ],
      },
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  const result = await provider().recognize(sample(), 'audio/wav');
  expect(result.result).toMatchObject({
    albumArt: null,
    durationMs: 12000,
    providerMetadata: { isrc: 'TEST' },
  });
  const form = fetcher.mock.calls[0]![1].body as FormData;
  expect(form.get('sample')).toMatchObject({
    name: 'sample.wav',
    type: 'audio/wav',
  });
  expect(form.get('signature')).toBeTruthy();
});
it('rejects cross-origin form posts before processing', async () => {
  const res = await fetch(baseUrl + '/api/recognize', {
    method: 'POST',
    headers: { Origin: 'https://example.invalid' },
  });
  expect(res.status).toBe(403);
});
it('rejects oversized multipart samples', async () => {
  const body = new FormData();
  body.append(
    'audio',
    new Blob([new Uint8Array(4900100)], { type: 'audio/wav' }),
    'too-big.wav',
  );
  expect(
    (await fetch(baseUrl + '/api/recognize', { method: 'POST', body })).status,
  ).toBe(413);
});
it('rejects invalid provider hostnames', () => {
  provider();
  vi.stubEnv('ACRCLOUD_HOST', 'identify-us.acrcloud.com.example.invalid');
  expect(() => new ACRCloudProvider()).toThrow();
});
it('handles invalid and unavailable provider responses without exposing content', async () => {
  vi.stubGlobal(
    'fetch',
    async () => new Response('sensitive upstream diagnostic', { status: 503 }),
  );
  expect(await provider().recognize(sample(), 'audio/wav')).toMatchObject({
    code: 'provider',
    message: 'Recognition service unavailable.',
  });
  vi.stubGlobal('fetch', async () => Response.json({ metadata: null }));
  expect((await provider().recognize(sample(), 'audio/wav')).code).toBe(
    'provider',
  );
});
it('enforces the request budget', async () => {
  let response: Response | undefined;
  for (let i = 0; i < 16; i++) {
    response = await fetch(baseUrl + '/api/recognize', { method: 'POST' });
    if (response.status === 429) break;
  }
  expect(response?.status).toBe(429);
  expect(await response!.json()).toMatchObject({ code: 'rate', requests: 0 });
});

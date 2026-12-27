import { afterEach, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useHistory, migrate } from './hooks/useHistory';
import { apiBase, recognizeSong } from './api';
import { wave, quality } from './hooks/useAudioRecorder';
import { validFile, search, links } from './media';
const old = {
  title: 'Artist Live',
  album: 'Set',
  artist: 'Band',
  id: 'old',
  albumArt: null,
  recognizedAt: 1,
  externalLinks: { spotify: null, appleMusic: null, youtube: null },
};
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});
it('migrates, deduplicates and restores complete tracks', () => {
  localStorage.setItem('gemacht_history', JSON.stringify([old]));
  const { result } = renderHook(useHistory);
  expect(result.current.entries[0].genres).toEqual([]);
  const track = {
    ...migrate([old])[0],
    recognizedAt: 80000,
    genres: ['Jazz'],
    durationMs: 23456,
    providerMetadata: { isrc: 'ABC' },
  };
  act(() => {
    result.current.addEntry(track);
    result.current.addEntry(track);
  });
  expect(result.current.entries).toHaveLength(2);
  act(() => result.current.favorite(track));
  expect(search(result.current.entries, 'jAzZ', true)).toHaveLength(1);
  expect(search(result.current.entries, 'other', false)).toHaveLength(0);
  expect(JSON.parse(localStorage.getItem('gemacht_history')!)[0]).toMatchObject(
    { favorite: true, durationMs: 23456, providerMetadata: { isrc: 'ABC' } },
  );
  act(() => result.current.remove());
  expect(result.current.entries).toHaveLength(0);
  act(() => result.current.restore());
  expect(result.current.entries).toHaveLength(2);
});
it('rejects malformed imports and unsafe links', () => {
  expect(() => migrate([{}])).toThrow();
  expect(
    links(
      migrate([
        { ...old, externalLinks: { spotify: 'javascript:alert(1)' } },
      ])[0],
    )[0].label,
  ).toBe('Search Spotify');
});
it('validates local selection and signal levels', () => {
  expect(validFile(new File(['no'], 'x.mp4'))).toBe(false);
  expect(validFile(new File(['a'.repeat(100)], 'bad.txt'))).toBe(false);
  expect(validFile(new File(['a'.repeat(100)], 'x.wav'))).toBe(true);
  expect(quality(new Float32Array(80))).toBe('Very quiet');
  expect(quality(new Float32Array(80).fill(1))).toContain('Clipping');
});
it('preserves proxy and optional remote API', () => {
  expect(apiBase()).toBe('/api');
  expect(apiBase('https://test.invalid/api/')).toBe('https://test.invalid/api');
  expect(apiBase('https://test.invalid/')).toBe('https://test.invalid/api');
});
const sample = wave(new Float32Array(24000), 8000);
it('sends correctly labelled PCM WAV and rejects invalid responses', async () => {
  const mock = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ status: 'success', message: 'ok', result: {} }),
  );
  vi.stubGlobal('fetch', mock);
  expect((await recognizeSong(sample, new AbortController().signal)).code).toBe(
    'server',
  );
  const file = (mock.mock.calls[0][1].body as FormData).get('audio') as File;
  expect(file.name).toBe('sample.wav');
  expect(file.type).toBe('audio/wav');
  expect(file.size).toBe(48044);
});
it.each([
  [429, 'rate'],
  [413, 'unsupported'],
  [502, 'server'],
  [0, 'network'],
] as const)('maps HTTP %s', async (status, code) => {
  vi.stubGlobal('fetch', async () => {
    if (!status) throw Error();
    return new Response('', { status });
  });
  expect((await recognizeSong(sample, new AbortController().signal)).code).toBe(
    code,
  );
});

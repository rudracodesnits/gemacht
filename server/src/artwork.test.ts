import { it, expect, vi, afterEach } from 'vitest';
import { artwork } from './artwork';
import type { Request, Response } from 'express';
afterEach(() => vi.unstubAllGlobals());
it.each([1, 2])('requires a unique release (%s candidates)', async (n) => {
  const id = '12345678-1234-1234-1234-123456789abc';
  vi.stubGlobal('fetch', async () =>
    Response.json({
      recordings: [
        {
          title: 'Song',
          'artist-credit': [{ name: 'Band' }],
          releases: Array(n).fill({ title: 'Album', id }),
        },
      ],
    }),
  );
  const json = vi.fn();
  await artwork('https://example.invalid')(
    {
      query: {
        title: 'Song',
        artist: 'Band',
        album: 'Album',
        isrc: 'TEST00000001',
      },
    } as unknown as Request,
    { json } as unknown as Response,
    vi.fn(),
  );
  expect(json).toHaveBeenCalledWith({
    url:
      n === 1
        ? 'https://coverartarchive.org/release/' + id + '/front-500'
        : null,
  });
});

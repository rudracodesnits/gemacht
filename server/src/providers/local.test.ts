import { vi, it, expect, afterEach } from 'vitest';
import { LocalProvider } from './local';
afterEach(() => vi.unstubAllGlobals());
it('maps local matches', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({
      provider: 'local',
      status: 'success',
      track: { id: 1, title: 'A', artist: 'B', album: '', genres: [] },
      match: { score: 19, offsetSeconds: 3.2 },
    }),
  );
  expect(
    await new LocalProvider().recognize(Buffer.alloc(2), 'audio/wav'),
  ).toMatchObject({
    result: { providerMetadata: { provider: 'local', positionMs: 3200 } },
  });
});
it('requires hybrid mode and explicit consent for fallback', async () => {
  const fallback = {
    name: 'acrcloud',
    recognize: vi.fn(async () => ({
      status: 'no_match' as const,
      result: null,
      message: 'miss',
    })),
  };
  vi.stubGlobal('fetch', async () =>
    Response.json({ provider: 'local', status: 'no_match', reason: 'weak' }),
  );
  const args = [Buffer.alloc(2), 'audio/wav', undefined] as const;
  await new LocalProvider(false, fallback).recognize(...args, true);
  const hybrid = new LocalProvider(true, fallback);
  await hybrid.recognize(...args);
  expect(fallback.recognize).not.toHaveBeenCalled();
  await hybrid.recognize(...args, true);
  expect(fallback.recognize).toHaveBeenCalledTimes(1);
});

import type { RequestHandler } from 'express';
interface Recording {
  title: string;
  'artist-credit'?: { name: string }[];
  releases?: { title: string; id: string }[];
}
export function artwork(contact: string): RequestHandler {
  let next = 0;
  const cache = new Map<string, string | null>();
  return async (req, res) => {
    const { isrc, title, artist, album } = req.query;
    if (
      typeof isrc !== 'string' ||
      !/^[A-Z0-9]{12}$/.test(isrc) ||
      ![title, artist, album].every(
        (x) => typeof x === 'string' && x.length && x.length < 256,
      )
    ) {
      res.sendStatus(400);
      return;
    }
    const key = JSON.stringify([isrc, title, artist, album]);
    if (cache.has(key)) {
      res.json({ url: cache.get(key) });
      return;
    }
    if (Date.now() < next) {
      res.sendStatus(429);
      return;
    }
    next = Date.now() + 1100;
    try {
      const response = await fetch(
        'https://musicbrainz.org/ws/2/isrc/' +
          isrc +
          '?inc=artists+releases&fmt=json',
        {
          headers: { 'User-Agent': 'gemacht/1.0 (' + contact + ')' },
          signal: AbortSignal.timeout(5000),
        },
      );
      if (!response.ok) throw Error();
      const { recordings } = (await response.json()) as {
        recordings: Recording[];
      };
      const candidates = recordings.filter(
        (r) =>
          r.title === title &&
          r['artist-credit']?.map((x) => x.name).join(', ') === artist,
      );
      const releases =
        candidates.length === 1
          ? candidates[0]?.releases?.filter((r) => r.title === album)
          : [];
      const id = releases?.length === 1 ? releases[0]?.id : null;
      const url =
        id && /^[a-f0-9-]{36}$/.test(id)
          ? 'https://coverartarchive.org/release/' + id + '/front-500'
          : null;
      if (cache.size >= 250) cache.clear();
      cache.set(key, url);
      res.json({ url });
    } catch {
      res.sendStatus(503);
    }
  };
}

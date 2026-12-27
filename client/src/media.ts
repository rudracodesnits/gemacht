import type { RecognitionResult, HistoryEntry } from './types';
export function clock(sec: number) {
  return (
    Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0')
  );
}
export function validFile(file: File) {
  return (
    file.size > 44 &&
    file.size <= 512 * 1024 ** 2 &&
    (/^(audio|video)\//.test(file.type) ||
      /\.(mp3|wav|flac|mp4|m4a|webm|ogg|mov)$/i.test(file.name))
  );
}
export function search(rows: HistoryEntry[], q: string, favorites: boolean) {
  return rows.filter(
    (x) =>
      (!favorites || x.favorite) &&
      [x.title, x.artist, x.album, ...x.genres]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
}
export function cover(url: string | null) {
  return url && /^https:\/\/(i\.scdn\.co|coverartarchive\.org)\//.test(url)
    ? url
    : null;
}
export function links(t: RecognitionResult) {
  const q = encodeURIComponent(t.title + ' ' + t.artist);
  const direct = (url: string | null, host: RegExp) =>
    url && host.test(url) ? url : null;
  const yt = direct(
    t.externalLinks.youtube,
    /^https:\/\/(www\.)?youtube\.com\/watch\?v=/,
  );
  return [
    [
      'Spotify',
      direct(t.externalLinks.spotify, /^https:\/\/(open\.)?spotify\.com\//),
      'https://open.spotify.com/search/' + q,
    ],
    [
      'YouTube Music',
      yt?.replace(/^(https:\/\/)(www\.)?/, '$1music.'),
      'https://music.youtube.com/search?q=' + q,
    ],
    [
      'Apple Music',
      direct(t.externalLinks.appleMusic, /^https:\/\/music\.apple\.com\//),
      'https://music.apple.com/us/search?term=' + q,
    ],
    ['YouTube', yt, 'https://www.youtube.com/results?search_query=' + q],
    ['Amazon Music', null, 'https://music.amazon.com/search/' + q],
    ['JioSaavn', null, 'https://www.jiosaavn.com/search/' + q],
  ].map(([name, link, search]) => ({
    name: name!,
    url: (link || search)!,
    label: (link ? 'Open in ' : 'Search ') + name,
  }));
}

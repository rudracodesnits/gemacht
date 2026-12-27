import { links, cover } from '../media';
import { useState, useEffect } from 'react';
import { identity, type Library } from '../hooks/useHistory';
import type { RecognitionResult } from '../types';
import { clock } from '../media';
import { API_BASE } from '../api';
export function SongResult({
  result: t,
  library,
  onIdentifyAnother,
  select,
  enrich,
}: {
  result: RecognitionResult;
  library: Library;
  onIdentifyAnother: () => void;
  select: (t: RecognitionResult) => void;
  enrich: boolean;
}) {
  const [failed, fail] = useState(false),
    [status, say] = useState('');
  const [preferred, choose] = useState(() => {
    try {
      return localStorage.getItem('gemacht_platform');
    } catch {
      return null;
    }
  });
  const p = t.providerMetadata;
  const rows = library.entries.filter((x) => identity(t) === identity(x));
  const art = cover(
    t.albumArt ||
      rows.find((x) => x.album === t.album && x.albumArt)?.albumArt ||
      null,
  );
  useEffect(() => {
    if (!enrich || art || !p?.isrc || !t.album || p.provider !== 'acrcloud')
      return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      isrc: p.isrc,
      title: t.title,
      artist: t.artist,
      album: t.album,
    });
    fetch(API_BASE + '/artwork?' + params, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cover(data?.url)) library.artwork(t, data.url);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [art, t, enrich, p, library]);
  const options = links(t),
    current = options.find((x) => x.name === preferred) ?? options[0];
  const name = t.title + ' — ' + t.artist;
  async function copy(text: string, share = false) {
    try {
      if (share && navigator.share)
        await navigator.share({ text: name, url: current.url });
      else {
        await navigator.clipboard.writeText(text);
        say('Copied');
      }
    } catch {
      say('Sharing unavailable or cancelled');
    }
  }
  const related = Array.from(
    new Map(
      library.entries
        .filter(
          (x) =>
            identity(x) !== identity(t) &&
            (x.artist === t.artist ||
              x.genres.some((g) => t.genres.includes(g))),
        )
        .map((x) => [identity(x), x]),
    ).values(),
  ).slice(0, 5);
  return (
    <section className="stack result">
      {p?.provider === 'local' && (
        <b className="tag">
          Local match · {clock((p.positionMs ?? 0) / 1000)} ·{' '}
          {p.processingTimeMs} ms
        </b>
      )}
      {p?.provider === 'acrcloud' && <b className="tag">ACRCloud match</b>}
      {p?.provider === 'mock' && <b className="tag">Demo result · simulated</b>}
      <div className="cover">
        {art && !failed ? (
          <>
            <img
              className="blurred"
              src={art}
              alt=""
              referrerPolicy="no-referrer"
            />
            <img
              src={art}
              alt={t.album + ' artwork'}
              onError={() => fail(true)}
              referrerPolicy="no-referrer"
            />
          </>
        ) : (
          <img src="/favicon.svg" alt="" />
        )}
      </div>
      {art?.includes('coverartarchive') && !failed && (
        <small>MusicBrainz · Cover Art Archive</small>
      )}
      <h1>{t.title}</h1>
      <p>{t.artist}</p>
      <p>
        {[
          t.album,
          t.releaseDate?.slice(0, 4),
          t.durationMs ? clock(t.durationMs / 1000) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <div className="row">
        <a
          className="primary"
          href={current.url}
          target="_blank"
          rel="noreferrer"
        >
          {current.label} ↗
        </a>
        <button
          aria-label="Favorite"
          aria-pressed={!!rows[0]?.favorite}
          onClick={() => library.favorite(t)}
        >
          {rows[0]?.favorite ? '♥' : '♡'}
        </button>
        <button onClick={() => copy(name + ' ' + current.url, true)}>
          Share
        </button>
      </div>
      <details>
        <summary>Streaming & sharing</summary>
        <label>
          Preferred service{' '}
          <select
            value={current.name}
            onChange={(e) => {
              choose(e.target.value);
              try {
                localStorage.setItem('gemacht_platform', e.target.value);
              } catch {
                say('Preference for this visit only');
              }
            }}
          >
            {options.map((o) => (
              <option key={o.name}>{o.name}</option>
            ))}
          </select>
        </label>
        <div className="row">
          {options
            .filter((o) => o !== current)
            .map((o) => (
              <a key={o.name} href={o.url} target="_blank" rel="noreferrer">
                {o.label} ↗
              </a>
            ))}
          <button onClick={() => copy(name)}>Copy song</button>
          <button onClick={() => copy(current.url)}>Copy link</button>
        </div>
      </details>
      {status && <small role="status">{status}</small>}
      <details>
        <summary>Track details</summary>
        {Object.entries({
          Recognized:
            t.recognizedAt && new Date(t.recognizedAt).toLocaleString(),
          Released: t.releaseDate,
          Genre: t.genres.join(', '),
          Label: p?.label,
          ISRC: p?.isrc,
          Position: p?.positionMs != null ? clock(p.positionMs / 1000) : null,
          'Provider score': p?.score,
          Source: p?.provider || 'Legacy · unverified',
        }).map(([k, v]) =>
          v != null && v !== '' ? (
            <p key={k}>
              {k} · {String(v)}
            </p>
          ) : null,
        )}
      </details>
      {related.length > 0 && (
        <details>
          <summary>Same artist or genre in your library</summary>
          {related.map((x) => (
            <button key={x.id} onClick={() => select(x)}>
              {x.title} · {x.artist}
            </button>
          ))}
        </details>
      )}
      <button onClick={onIdentifyAnother}>Identify another</button>
    </section>
  );
}

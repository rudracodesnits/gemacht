import { search } from '../media';
import { useEffect, useRef, useState } from 'react';
import type { HistoryEntry, RecognitionResult } from '../types';
import { identity, migrate, type Library } from '../hooks/useHistory';
import { cover } from '../media';
function count(values: string[]) {
  const counts = new Map<string, number>();
  for (const x of values) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}
function groupName(time: number, group: string) {
  const d = new Date(time);
  if (group === 'Month')
    return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  if (group === 'Week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return (group === 'Week' ? 'Week of ' : '') + d.toLocaleDateString();
}
function download(rows: HistoryEntry[], csv: boolean) {
  function cell(x: unknown) {
    const s = typeof x === 'object' ? JSON.stringify(x) : String(x ?? '');
    return (
      '"' + (/^[\s=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
    );
  }
  const keys = Array.from(
    new Set(rows.flatMap((x) => Object.keys(x))),
  ) as (keyof HistoryEntry)[];
  const data = csv
    ? [
        keys.join(','),
        ...rows.map((row) => keys.map((k) => cell(row[k])).join(',')),
      ].join('\r\n')
    : JSON.stringify(rows);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([data], { type: csv ? 'text/csv' : 'application/json' }),
  );
  a.download = 'gemacht.' + (csv ? 'csv' : 'json');
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function HistoryPanel({
  library: l,
  onSelect,
  onClose,
}: {
  library: Library;
  onSelect: (x: RecognitionResult) => void;
  onClose: () => void;
}) {
  const [q, query] = useState(''),
    [favorites, filter] = useState(false),
    [sort, order] = useState('Newest'),
    [period, group] = useState('Day'),
    [undo, show] = useState(false),
    [error, warn] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal?.();
  }, []);
  let rows = search(l.entries, q, favorites);
  const counts = new Map(count(rows.map(identity)));
  if (sort === 'Oldest') rows.reverse();
  if (sort === 'Most recognized') {
    const unique = new Map<string, HistoryEntry>();
    for (const row of rows)
      if (!unique.has(identity(row))) unique.set(identity(row), row);
    rows = [...unique.values()].sort(
      (x, y) => counts.get(identity(y))! - counts.get(identity(x))!,
    );
  }
  const real = l.entries.filter((x) =>
    ['acrcloud', 'local'].includes(x.providerMetadata?.provider ?? ''),
  );
  const session = l.entries.find((x) => x.session)?.session;
  function remove(id?: string) {
    if (id || confirm('Clear all recognition history, including favorites?')) {
      l.remove(id);
      show(true);
    }
  }
  return (
    <dialog ref={dialog} aria-label="Recognition history" onCancel={onClose}>
      <header>
        <h2>History</h2>
        <button aria-label="Close history" onClick={onClose}>
          ✕
        </button>
      </header>
      <input
        placeholder="Search songs, artists or genres"
        aria-label="Search history"
        value={q}
        onChange={(e) => query(e.target.value)}
      />
      <div className="row">
        <button aria-pressed={favorites} onClick={() => filter(!favorites)}>
          ♥ Favorites
        </button>
        <select
          aria-label="Sort"
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          {['Newest', 'Oldest', 'Most recognized'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        {sort !== 'Most recognized' && (
          <select
            aria-label="Group"
            value={period}
            onChange={(e) => group(e.target.value)}
          >
            {['Day', 'Week', 'Month'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        )}
      </div>
      <details>
        <summary>Insights & library tools</summary>
        <p>
          {real.length} catalog matches · {new Set(real.map(identity)).size}{' '}
          tracks
        </p>
        {[
          count(real.map((x) => x.artist)),
          count(real.flatMap((x) => x.genres)),
          count(real.filter((x) => x.favorite).flatMap((x) => x.genres)),
        ].map(
          (items, i) =>
            items.length > 0 && (
              <p key={i}>
                {['Top artists', 'Top genres', 'Favorite genres'][i]} ·{' '}
                {items
                  .slice(0, 4)
                  .map(([x, n]) => x + ' ×' + n)
                  .join(', ')}
              </p>
            ),
        )}
        {session && (
          <p>
            Latest session ·{' '}
            {l.entries
              .filter((x) => x.session === session)
              .map((x) => x.title)
              .join(', ')}
          </p>
        )}
        <div className="row">
          <button onClick={() => download(l.entries, false)}>
            Export JSON
          </button>
          <button onClick={() => download(l.entries, true)}>CSV</button>
          <button onClick={() => remove()}>Clear history</button>
        </div>
        <label>
          Import JSON
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                if (file.size > 5000000) throw Error();
                l.merge(migrate(JSON.parse(await file.text())));
                warn('Imported');
              } catch {
                warn('Invalid export or larger than 5 MB');
              }
            }}
          />
        </label>
        <p role="status">{error}</p>
      </details>
      {undo && (
        <button
          onClick={() => {
            l.restore();
            show(false);
          }}
        >
          Undo deletion
        </button>
      )}
      {!rows.length && (
        <p>
          {l.entries.length ? 'No matching songs' : 'No songs identified yet'}
        </p>
      )}
      {rows.map((x, i) => (
        <div key={x.id}>
          {sort !== 'Most recognized' &&
            (!i ||
              groupName(x.recognizedAt, period) !==
                groupName(rows[i - 1].recognizedAt, period)) && (
              <h3>{groupName(x.recognizedAt, period)}</h3>
            )}
          <div className="track">
            <button onClick={() => onSelect(x)}>
              <img
                width="44"
                height="44"
                loading="lazy"
                referrerPolicy="no-referrer"
                src={cover(x.albumArt) || '/favicon.svg'}
                alt=""
                onError={(e) => {
                  e.currentTarget.src = '/favicon.svg';
                }}
              />
              <span>
                {x.title}
                <small>
                  {x.artist} ·{' '}
                  {x.providerMetadata?.provider === 'mock'
                    ? 'Demo'
                    : x.providerMetadata?.provider || 'Legacy'}{' '}
                  ·{' '}
                  {sort === 'Most recognized'
                    ? '×' + counts.get(identity(x))
                    : new Date(x.recognizedAt).toLocaleTimeString()}
                </small>
              </span>
            </button>
            <button
              aria-label={'Favorite ' + x.title}
              aria-pressed={!!x.favorite}
              onClick={() => l.favorite(x)}
            >
              {x.favorite ? '♥' : '♡'}
            </button>
            <button
              aria-label={'Delete ' + x.title}
              onClick={() => remove(x.id)}
            >
              ✕
            </button>
          </div>
        </div>
      ))}
    </dialog>
  );
}

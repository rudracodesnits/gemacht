import { useState, useEffect, useRef } from 'react';
import type { HistoryEntry, RecognitionResult } from '../types';
import { validTrack } from '../api';
const key = 'gemacht_history';
export function identity(t: RecognitionResult) {
  const p = t.providerMetadata;
  return JSON.stringify([
    p?.provider,
    p?.isrc || p?.acrId || p?.localId || [t.title, t.artist, t.album],
  ]);
}
export function migrate(rows: unknown): HistoryEntry[] {
  if (!Array.isArray(rows)) throw Error();
  return rows.map((row) => {
    const entry = { genres: [], durationMs: null, releaseDate: null, ...row };
    if (
      !validTrack(entry) ||
      typeof entry.id !== 'string' ||
      !Number.isFinite(entry.recognizedAt) ||
      !Number.isFinite(new Date(entry.recognizedAt).getTime())
    )
      throw Error();
    return entry;
  });
}
function load() {
  try {
    return migrate(JSON.parse(localStorage.getItem(key) ?? '[]'));
  } catch {
    return null;
  }
}
export function useHistory() {
  const [initial] = useState(load);
  const [entries, set] = useState(initial ?? []);
  const [failed, warn] = useState(!initial);
  const undo = useRef<HistoryEntry[]>([]);
  useEffect(() => {
    if (!initial || initial === entries) return;
    try {
      localStorage.setItem(key, JSON.stringify(entries));
      warn(false);
    } catch {
      warn(true);
    }
  }, [entries, initial]);
  function addEntry(t: RecognitionResult) {
    const recognizedAt = t.recognizedAt ?? Date.now();
    const id = crypto.randomUUID();
    set((old) => {
      const prior = old.find((x) => identity(x) === identity(t));
      if (
        prior &&
        recognizedAt - prior.recognizedAt < 60000 &&
        prior.session === t.session
      )
        return old;
      return [{ ...t, id, recognizedAt, favorite: prior?.favorite }, ...old];
    });
  }
  function merge(rows: HistoryEntry[]) {
    set((old) =>
      Array.from(
        new Map([...rows, ...old].map((x) => [x.id, x])).values(),
      ).sort((a, b) => b.recognizedAt - a.recognizedAt),
    );
  }
  function remove(id?: string) {
    undo.current = entries.filter((x) => !id || x.id === id);
    set(id ? entries.filter((x) => x.id !== id) : []);
  }
  function favorite(t: RecognitionResult) {
    set((old) =>
      old.map((x) =>
        identity(x) === identity(t) ? { ...x, favorite: !x.favorite } : x,
      ),
    );
  }
  function artwork(t: RecognitionResult, albumArt: string) {
    set((old) =>
      old.map((x) =>
        identity(x) === identity(t) && x.album === t.album
          ? { ...x, albumArt }
          : x,
      ),
    );
  }
  return {
    entries,
    failed,
    addEntry,
    merge,
    remove,
    favorite,
    artwork,
    restore() {
      merge(undo.current);
      undo.current = [];
    },
  };
}
export type Library = ReturnType<typeof useHistory>;

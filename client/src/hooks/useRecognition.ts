import { useState, useEffect, useRef, useCallback } from 'react';
import type { RecognitionState, RecognitionResult } from '../types';
import {
  capture,
  CaptureError,
  wave,
  type MediaInput,
} from './useAudioRecorder';
import { useHistory, identity } from './useHistory';
import { recognizeSong } from '../api';
type Job = {
  tab: boolean;
  controller: AbortController;
  early: AbortController;
};
export function useRecognition(allowExternal = false) {
  const history = useHistory();
  const [state, set] = useState<RecognitionState>({ phase: 'idle' });
  const [analyserNode, analyse] = useState<AnalyserNode | null>(null);
  const [sample, keep] = useState<Blob | null>(null);
  const [session, mark] = useState('');
  const [metrics, measure] = useState('');
  const [notice, notify] = useState('');
  const current = useRef<Job | null>(null);
  const cancel = useCallback(() => {
    current.current?.controller.abort();
    current.current = null;
    set({ phase: 'idle' });
    analyse(null);
    keep(null);
    mark('');
    notify('');
    measure('');
  }, []);
  useEffect(() => {
    const hide = () => {
      if (document.hidden && current.current && !current.current.tab) cancel();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', cancel);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', cancel);
      current.current?.controller.abort();
    };
  }, [cancel]);
  async function startIdentification(
    input: MediaInput | Blob = 'mic',
    device = '',
    interval = 0,
  ) {
    if (current.current) return;
    const job = {
      tab: input === 'tab',
      controller: new AbortController(),
      early: new AbortController(),
    };
    current.current = job;
    const signal = job.controller.signal;
    const id = interval ? crypto.randomUUID() : '';
    mark(id);
    keep(null);
    measure('');
    notify('');
    const deadline = interval
      ? window.setTimeout(cancel, 10 * 60000)
      : undefined;
    let previous = '',
      lastMatch: RecognitionResult | undefined;
    try {
      for (let attempt = 1; attempt <= (interval ? 10 : 1); attempt++) {
        const begin = performance.now();
        job.early = new AbortController();
        let blob: Blob,
          recording = 0;
        let processing = begin;
        try {
          if (input instanceof Blob) blob = input;
          else {
            set({ phase: 'requesting-mic' });
            const { samples, rate } = await capture(
              input,
              device,
              signal,
              job.early.signal,
              (node, info) => {
                if (!signal.aborted) {
                  analyse(node);
                  set({ phase: 'listening', ...info });
                }
              },
            );
            signal.throwIfAborted();
            analyse(null);
            recording = samples.length / rate;
            processing = performance.now();
            set({ phase: 'processing' });
            blob = wave(samples, rate);
          }
          signal.throwIfAborted();
          set({ phase: 'identifying' });
          const sent = performance.now();
          const response = await recognizeSong(blob, signal, allowExternal);
          signal.throwIfAborted();
          const end = performance.now();
          measure(
            [
              recording.toFixed(1) + 's captured',
              Math.round(sent - processing) + 'ms processing',
              Math.round(end - sent) + 'ms API',
              ((end - begin) / 1000).toFixed(1) + 's total',
              blob.size + ' bytes',
              (response.requests ?? 'unknown') + ' provider calls',
            ].join(' · '),
          );
          if (response.status === 'error') {
            keep(blob);
            set({
              phase: 'error',
              errorType: response.code ?? 'server',
              message: response.message,
            });
            return;
          }
          if (response.result) {
            const result = {
              ...response.result,
              recognizedAt: Date.now(),
              session: id || undefined,
            };
            if (identity(result) !== previous) history.addEntry(result);
            previous = identity(result);
            lastMatch = result;
            set({ phase: 'success', result });
            notify(
              (result.providerMetadata?.provider === 'mock' ? 'Demo · ' : '') +
                result.title +
                ' — ' +
                result.artist,
            );
          } else {
            set({ phase: 'no-match', message: response.message });
            notify('No match');
            if (!interval) keep(blob);
          }
        } catch (e) {
          if (signal.aborted) return;
          analyse(null);
          if (interval && e instanceof CaptureError && e.code === 'quality') {
            notify('Quiet · sample skipped');
            set({ phase: 'no-match', message: e.message });
          } else if (e instanceof CaptureError) {
            set({ phase: 'error', message: e.message, errorType: e.code });
            return;
          } else if (input === 'tab') {
            set({
              phase: 'error',
              message:
                'Tab sharing stopped. Select a tab and enable audio, or use the microphone.',
              errorType: 'unsupported',
            });
            return;
          } else if (
            e instanceof DOMException &&
            e.name === 'NotAllowedError'
          ) {
            set({
              phase: 'error',
              message:
                'Microphone permission denied. Allow access in browser settings.',
              errorType: 'mic-denied',
            });
            return;
          } else {
            set({
              phase: 'error',
              message:
                typeof input === 'object'
                  ? 'Could not decode this media.'
                  : 'No available microphone or audio input. Check device settings.',
              errorType: 'mic-unavailable',
            });
            return;
          }
        }
        if (!interval || attempt === 10) {
          if (interval && lastMatch)
            set({ phase: 'success', result: lastMatch });
          return;
        }
        set({ phase: 'waiting' });
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, interval * 1000);
          signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
        if (signal.aborted) return;
      }
    } finally {
      clearTimeout(deadline);
      if (current.current === job) {
        current.current = null;
        analyse(null);
        mark('');
      }
    }
  }
  return {
    state,
    startIdentification,
    cancel,
    stopEarly: () => current.current?.early.abort(),
    history,
    analyserNode,
    sample,
    session,
    metrics,
    notice,
  };
}

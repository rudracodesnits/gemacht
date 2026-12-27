import { Router } from 'express';
import multer from 'multer';
import { createHash } from 'node:crypto';
import type { MusicRecognitionProvider, RecognitionResponse } from '../types';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fields: 0, parts: 2, fileSize: 4_900_000 },
}).single('audio');
export function validSample(b: Buffer, type: string) {
  if (b.length < 44) return false;
  const header = b.toString('latin1', 0, 4);
  switch (type) {
    case 'audio/wav':
      return (
        header === 'RIFF' &&
        b.toString('latin1', 8, 16) === 'WAVEfmt ' &&
        b.readUInt32LE(4) === b.length - 8 &&
        b.readUInt32LE(16) === 16 &&
        b.readUInt16LE(20) === 1 &&
        [1, 2].includes(b.readUInt16LE(22)) &&
        b.readUInt16LE(34) === 16 &&
        b.toString('latin1', 36, 40) === 'data' &&
        b.readUInt32LE(40) === b.length - 44 &&
        b.readUInt32LE(24) >= 8000 &&
        b.readUInt32LE(24) <= 96000 &&
        b.readUInt32LE(28) === b.readUInt32LE(24) * b.readUInt16LE(22) * 2 &&
        b.length - 44 >= 3 * b.readUInt32LE(28) &&
        b.length - 44 <= 11 * b.readUInt32LE(28)
      );
    case 'audio/ogg':
      return (
        header === 'OggS' && (b.includes('OpusHead') || b.includes('vorbis'))
      );
    case 'audio/mp4':
      return (
        b.toString('latin1', 4, 8) === 'ftyp' &&
        b.includes('mdat') &&
        b.includes('soun') &&
        !b.includes('vide')
      );
    case 'audio/flac':
      return header === 'fLaC' && b.readUIntBE(5, 3) === 34;
    case 'audio/mpeg':
      return (
        (header.startsWith('ID3') || b[0] === 255) &&
        b.some((v, i) => v === 255 && (b[i + 1]! & 230) === 226)
      );
    default:
      return false;
  }
}
const statuses: Record<string, number> = {
  timeout: 504,
  rate: 429,
  unsupported: 415,
  credentials: 502,
  provider: 503,
};
export function createRecognizeRouter(provider: MusicRecognitionProvider) {
  const router = Router();
  let active = 0;
  const pending = new Map<
    string,
    {
      job: Promise<RecognitionResponse>;
      controller: AbortController;
      users: number;
    }
  >();
  router.post('/', (req, res) => {
    const fail = (status: number, message: string) =>
      res
        .status(status)
        .json({ status: 'error', result: null, message, requests: 0 });
    if (active >= 4) {
      fail(503, 'Server busy. Try again shortly.');
      return;
    }
    active++;
    const signal = new AbortController();
    res.once('close', () => {
      active--;
      signal.abort();
    });
    upload(req, res, async (err) => {
      if (signal.signal.aborted) return;
      if (err) {
        fail(
          err.code === 'LIMIT_FILE_SIZE' ? 413 : 400,
          'Invalid or oversized audio upload.',
        );
        return;
      }
      if (!req.file) {
        fail(400, 'No audio file provided.');
        return;
      }
      const { buffer, mimetype } = req.file;
      if (!validSample(buffer, mimetype)) {
        fail(400, 'Unsupported audio format or invalid sample.');
        return;
      }
      const consent =
        provider.name === 'hybrid' && req.get('X-Allow-ACRCloud') === 'yes';
      const key =
        String(consent) + createHash('sha256').update(buffer).digest('hex');
      let item = pending.get(key);
      const requests = item ? 0 : 1;
      if (!item) {
        const controller = new AbortController();
        const job = Promise.resolve()
          .then(() =>
            provider.recognize(buffer, mimetype, controller.signal, consent),
          )
          .finally(() => {
            if (pending.get(key)?.controller === controller)
              pending.delete(key);
          });
        item = { controller, job, users: 0 };
        pending.set(key, item);
      }
      const entry = item;
      entry.users++;
      signal.signal.addEventListener('abort', () => {
        if (!--entry.users) {
          entry.controller.abort();
          if (pending.get(key) === entry) pending.delete(key);
        }
      });
      try {
        const result = await entry.job;
        if (!signal.signal.aborted)
          res
            .status(
              result.status === 'error'
                ? (statuses[result.code ?? ''] ?? 502)
                : 200,
            )
            .json({
              ...result,
              provider:
                result.result?.providerMetadata.provider ?? provider.name,
              requests: requests * (result.requests ?? 1),
            });
      } catch {
        if (!signal.signal.aborted) fail(500, 'Recognition failed.');
      }
    });
  });
  return router;
}

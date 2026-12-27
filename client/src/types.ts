/** Recognition states — explicit state machine */
export type RecognitionState =
  | { phase: 'idle' }
  | { phase: 'requesting-mic' }
  | { phase: 'listening'; elapsed: number; quality: string; duration: number }
  | { phase: 'processing' | 'identifying' | 'waiting' }
  | { phase: 'success'; result: RecognitionResult }
  | { phase: 'no-match'; message: string }
  | { phase: 'error'; message: string; errorType: ErrorType };

export type ErrorType =
  | 'mic-denied'
  | 'mic-unavailable'
  | 'unsupported'
  | 'network'
  | 'timeout'
  | 'server'
  | 'unknown'
  | 'quality'
  | 'credentials'
  | 'provider'
  | 'rate'
  | 'offline';

/** Normalized recognition result from API */
export interface RecognitionResult {
  providerMetadata?: {
    provider?: string;
    localId?: number;
    processingTimeMs?: number;
    acrId?: string;
    score?: number;
    isrc?: string;
    label?: string;
    positionMs?: number;
  };
  recognizedAt?: number;
  session?: string;
  title: string;
  artist: string;
  album: string;
  albumArt: string | null;
  releaseDate: string | null;
  durationMs: number | null;
  genres: string[];
  externalLinks: ExternalLinks;
}

export interface ExternalLinks {
  spotify: string | null;
  appleMusic: string | null;
  youtube: string | null;
}

/** History entry stored in localStorage */
export interface HistoryEntry extends RecognitionResult {
  id: string;
  recognizedAt: number;
  favorite?: boolean;
}
/** API response shape */
export interface RecognitionApiResponse {
  requests?: number;
  code?: ErrorType;
  provider?: string;
  status: 'success' | 'no_match' | 'error';
  result: RecognitionResult | null;
  message: string;
}

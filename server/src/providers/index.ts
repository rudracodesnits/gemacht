import { LocalProvider } from './local';
import type { MusicRecognitionProvider } from '../types.js';
import { MockProvider } from './mock.js';
import { ACRCloudProvider } from './acrcloud.js';

export type ProviderName = 'mock' | 'acrcloud' | 'local' | 'hybrid';

/**
 * Factory function to create the configured recognition provider.
 * Reads from MUSIC_RECOGNITION_PROVIDER env var (defaults to 'mock').
 */
export function createProvider(): MusicRecognitionProvider {
  const providerName = (process.env.RECOGNITION_PROVIDER ??
    process.env['MUSIC_RECOGNITION_PROVIDER'] ??
    'mock') as ProviderName;

  switch (providerName) {
    case 'local':
      return new LocalProvider();
    case 'hybrid':
      return new LocalProvider(
        true,
        process.env.RECOGNITION_FALLBACK === 'acrcloud'
          ? new ACRCloudProvider()
          : undefined,
      );
    case 'mock':
      return new MockProvider();
    case 'acrcloud':
      return new ACRCloudProvider();
    default:
      throw new Error('Unknown recognition provider');
  }
}

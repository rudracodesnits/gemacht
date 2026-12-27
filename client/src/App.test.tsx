import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';
import * as api from './api';

// Mock the API client
vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  recognizeSong: vi.fn(),
}));

describe('App component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ provider: 'mock' })),
    );
    localStorage.clear();
  });

  it('renders landing page with title and initial instructions', () => {
    render(<App />);

    expect(screen.getByText('gemacht')).toBeInTheDocument();
    expect(screen.getByText('Tap to identify')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /open recognition history/i }),
    ).toBeInTheDocument();
  });

  it('opens and closes the history panel', async () => {
    render(<App />);

    const historyBtn = screen.getByRole('button', {
      name: /open recognition history/i,
    });
    fireEvent.click(historyBtn);

    // Verify history panel is open
    expect(
      screen.getByRole('dialog', { name: /recognition history/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('No songs identified yet')).toBeInTheDocument();

    // Close the panel
    const closeBtn = screen.getByRole('button', { name: /close history/i });
    fireEvent.click(closeBtn);

    // Verify history panel is closed
    expect(
      screen.queryByRole('dialog', { name: /recognition history/i }),
    ).not.toBeInTheDocument();
  });

  it('handles successful song recognition flow (stopping early)', async () => {
    const mockResult = {
      title: 'Mock Song',
      artist: 'Mock Artist',
      album: 'Mock Album',
      albumArt: 'https://example.com/art.jpg',
      releaseDate: '2023-01-01',
      durationMs: 200000,
      genres: ['Pop'],
      externalLinks: {
        spotify: 'https://spotify.com/mock',
        appleMusic: null,
        youtube: null,
      },
    };

    vi.spyOn(api, 'recognizeSong').mockResolvedValue({
      status: 'success',
      result: mockResult,
      message: 'Success',
    });

    render(<App />);

    // Click to identify
    const identifyBtn = screen.getByRole('button', {
      name: /start identifying music/i,
    });
    fireEvent.click(identifyBtn);

    // Wait for the state to transition to listening
    const listeningBtn = await screen.findByRole('button', {
      name: /listening/i,
    });

    // Click to stop early
    fireEvent.click(listeningBtn);

    // Should transition to success screen
    await screen.findByText('Mock Song');
    expect(screen.getByText('Mock Artist')).toBeInTheDocument();

    // Verify external link is present
    const spotifyLink = screen.getByRole('link', { name: /open in spotify/i });
    expect(spotifyLink).toHaveAttribute('href', 'https://spotify.com/mock');
  });

  it('handles no match scenario gracefully (stopping early)', async () => {
    vi.spyOn(api, 'recognizeSong').mockResolvedValue({
      status: 'no_match',
      result: null,
      message: 'Could not identify this song. Try moving closer to the music.',
    });

    render(<App />);

    const identifyBtn = screen.getByRole('button', {
      name: /start identifying music/i,
    });
    fireEvent.click(identifyBtn);

    // Wait for the state to transition to listening
    const listeningBtn = await screen.findByRole('button', {
      name: /listening/i,
    });

    // Click to stop early
    fireEvent.click(listeningBtn);

    // Wait for "couldn't identify" screen
    await screen.findByText(/couldn't identify this song/i);
    expect(screen.getByText(/try moving closer/i)).toBeInTheDocument();
  });
});
import { stop, close, stream, silence } from './setupTests';
import { act, waitFor } from '@testing-library/react';
import { afterEach } from 'vitest';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  silence(false);
});
describe('capture lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ provider: 'mock' })),
    );
  });
  function start() {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /start identifying/i }));
  }
  it.each([
    ['NotAllowedError', /permission denied/i],
    ['NotFoundError', /no available microphone/i],
  ] as const)('handles %s', async (name, message) => {
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValueOnce(
      new DOMException('', name),
    );
    start();
    await screen.findByText(message);
    expect(close).toHaveBeenCalled();
  });
  it('handles unsupported capture', async () => {
    vi.stubGlobal('AudioWorkletNode', undefined);
    start();
    await screen.findByText(/requires HTTPS/);
  });
  it('releases late permission grants', async () => {
    let grant!: (s: MediaStream) => void;
    vi.mocked(navigator.mediaDevices.getUserMedia).mockReturnValueOnce(
      new Promise((resolve) => {
        grant = resolve;
      }),
    );
    start();
    fireEvent.click(screen.getByText('Cancel'));
    await act(async () => grant(stream as unknown as MediaStream));
    expect(stop).toHaveBeenCalled();
    expect(api.recognizeSong).not.toHaveBeenCalled();
  });
  it('skips quiet samples', async () => {
    silence(true);
    start();
    fireEvent.click(await screen.findByRole('button', { name: /listening/i }));
    await screen.findByText(/Too quiet/);
    expect(stop).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
    expect(api.recognizeSong).not.toHaveBeenCalled();
  });
  it('aborts identification and ignores stale replies', async () => {
    let reply!: (v: Awaited<ReturnType<typeof api.recognizeSong>>) => void;
    vi.mocked(api.recognizeSong).mockReturnValueOnce(
      new Promise((resolve) => {
        reply = resolve;
      }),
    );
    start();
    fireEvent.click(await screen.findByRole('button', { name: /listening/i }));
    await waitFor(() => expect(api.recognizeSong).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByText('Cancel'));
    expect(vi.mocked(api.recognizeSong).mock.calls[0][1].aborted).toBe(true);
    await act(async () =>
      reply({ status: 'no_match', result: null, message: 'Stale' }),
    );
    expect(screen.queryByText('Stale')).toBeNull();
  });
  it('times out stalled capture', async () => {
    vi.useFakeTimers();
    start();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(16500);
    });
    expect(screen.getByText(/stalled/)).toBeVisible();
    expect(stop).toHaveBeenCalled();
  });
});
describe('secondary inputs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ provider: 'mock' })),
    );
  });
  it('stops all shared tracks when tab audio is missing', async () => {
    const share = vi
      .fn()
      .mockResolvedValue({ ...stream, getAudioTracks: () => [] });
    Object.assign(navigator.mediaDevices, { getDisplayMedia: share });
    render(<App />);
    fireEvent.click(screen.getByText('Identify from tab'));
    await screen.findByText(/Share audio enabled/);
    expect(stop).toHaveBeenCalled();
    expect(api.recognizeSong).not.toHaveBeenCalled();
  });
  it('cools down between explicit session checks and stops on demand', async () => {
    vi.useFakeTimers();
    vi.mocked(api.recognizeSong).mockResolvedValue({
      status: 'no_match',
      result: null,
      message: 'No match',
    });
    render(<App />);
    fireEvent.click(screen.getByLabelText(/input settings/i));
    fireEvent.click(screen.getByText('Start continuous listening'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5);
    });
    await act(async () =>
      fireEvent.click(screen.getByLabelText(/listening · submit/i)),
    );
    expect(api.recognizeSong).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(59000);
    });
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Stop session'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(65000);
    });
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
  });
});

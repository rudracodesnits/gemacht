import '@testing-library/jest-dom';
import { vi } from 'vitest';
export const stop = vi.fn();
export const close = vi.fn(async () => {});
export const track = { stop, readyState: 'live', kind: 'audio' };
export const stream = {
  getTracks: () => [track],
  getAudioTracks: () => [track],
};
class NodeMock {
  connect(target: unknown) {
    return target;
  }
}
class MockContext {
  sampleRate = 8000;
  audioWorklet = { addModule: async () => {} };
  resume = async () => {};
  close = close;
  createAnalyser() {
    return new NodeMock();
  }
  createMediaStreamSource() {
    return new NodeMock();
  }
}
export let quiet = false;
export function silence(value: boolean) {
  quiet = value;
}
class Worklet extends NodeMock {
  port = { onmessage: (_event: { data: Float32Array }) => {}, close: () => {} };
  constructor() {
    super();
    queueMicrotask(() =>
      this.port.onmessage({
        data: new Float32Array(32000).fill(quiet ? 0 : 0.1),
      }),
    );
  }
}
Object.assign(globalThis, {
  AudioContext: MockContext,
  AudioWorkletNode: Worklet,
  MediaStream: class {},
});
Object.defineProperty(navigator, 'mediaDevices', {
  value: {
    getUserMedia: vi.fn(async () => stream),
    getSupportedConstraints: () => ({ echoCancellation: true }),
  },
  writable: true,
});
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue(null);

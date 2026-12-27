// Mono input via the Web Audio channel mixer. No output to the speakers.
class SampleCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.remaining = options.processorOptions.frames;
    this.chunk = new Float32Array(4096);
    this.used = 0;
  }
  process(inputs) {
    const input = inputs[0][0];
    if (!input) return true;
    for (const value of input) {
      this.chunk[this.used++] = value;
      if (!--this.remaining || this.used === this.chunk.length) {
        const data = this.chunk.slice(0, this.used);
        this.port.postMessage(data, [data.buffer]);
        this.used = 0;
        if (!this.remaining) return false;
      }
    }
    return true;
  }
}
registerProcessor('sample-capture', SampleCapture);

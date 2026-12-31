// Hands microphone audio to the page in blocks of 1024 samples, stamped with the clock.
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.n = 0; }
  process(inputs) {
    const ch = inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === 1024) {
        this.port.postMessage({ block: this.buf, time: (currentFrame + i - 1023) / sampleRate }, [this.buf.buffer]);
        this.buf = new Float32Array(1024); this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('tap', Tap);

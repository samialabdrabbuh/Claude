// Salsa beat engine: finds the tempo and the position of "1" in an 8-count.
// Pure code with no browser APIs, so it can be tested in Node.
//
// 1. Onsets turns audio into four "how much just got hit" curves, 100 per second.
// 2. Tracker folds the last seconds of those curves over every plausible 8-count
//    length and start, and compares each fold with what salsa instruments play.
// 3. It then follows the winner, and changes its mind only on sustained evidence.
// 4. When the last few seconds stop fitting, or the sound drops out and returns, it
//    searches again on fresh sound only, and decides if this is the same song or a new one.

export const RATE = 100;            // onset frames per second
export const MIN_BPM = 140, MAX_BPM = 250;
const BANDS = [[40, 180], [180, 900], [1500, 5000], [6000, 14000]];
const NB = BANDS.length;
const FFT = 2048;

// Eighth-note slots: 0 = "1", 1 = "1 and", 2 = "2", ... 15 = "8 and".
export const CLAVE = { '2-3': [2, 4, 8, 11, 14], '3-2': [0, 3, 6, 10, 12] };

const slots = pairs => { const a = new Float32Array(16); for (const [i, w] of pairs) a[i] += w; return a; };
const every = (list, w) => list.map(i => [i, w]);
const PATTERN = [
  // bass tumbao: "2 and" and "4", avoiding the 1
  slots([...every([3, 11], .8), ...every([6, 14], 1), ...every([0, 8, 4, 12], -.35)]),
  // conga open tones on "4, 4 and"
  slots([...every([6, 14], 1), ...every([7, 15], .8), ...every([0, 8], -.3)]),
  // conga slap on 2 and 6, bell on the odd counts, and the clave (as 2-3)
  slots([...every([2, 10], .35), ...every([0, 4, 8, 12], .45), ...every(CLAVE['2-3'], .7)]),
  // guiro and maracas: long on the odd counts, short on "2 and", "4 and"
  slots([...every([0, 4, 8, 12], .8), ...every([2, 3, 6, 7, 10, 11, 14, 15], .3)]),
];
// Any danceable pulse: beats, and half as much for the eighths between.
const PULSE = Float32Array.from({ length: 16 }, (_, i) => i % 2 ? .12 : .3);
const TEMPLATE = PATTERN.map(p => p.map((v, i) => v + PULSE[i]));

export class Onsets {
  constructor(sampleRate, emit) {
    this.sr = sampleRate; this.emit = emit;
    this.hop = sampleRate / RATE;
    this.ring = new Float32Array(FFT);
    this.count = 0; this.next = FFT;
    this.win = Float32Array.from({ length: FFT }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / FFT));
    this.re = new Float32Array(FFT); this.im = new Float32Array(FFT);
    this.cos = Float32Array.from({ length: FFT / 2 }, (_, i) => Math.cos(2 * Math.PI * i / FFT));
    this.sin = Float32Array.from({ length: FFT / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / FFT));
    this.prev = new Float32Array(FFT / 2); this.prev2 = new Float32Array(FFT / 2);
    this.level = 1e-4;
    this.bins = BANDS.map(([a, b]) => [Math.max(1, Math.round(a * FFT / sampleRate)),
      Math.min(FFT / 2 - 1, Math.round(b * FFT / sampleRate))]);
  }
  // time = clock time of the first sample in the block
  push(block, time) {
    for (let i = 0; i < block.length; i++) {
      this.ring[this.count++ % FFT] = block[i];
      if (this.count >= this.next) { this.next += this.hop; this.frame(time + i / this.sr); }
    }
  }
  frame(t) {
    const { re, im, win, ring } = this;
    let sq = 0;
    for (let i = 0; i < FFT; i++) {
      const s = ring[(this.count + i) % FFT];
      sq += s * s; re[i] = s * win[i]; im[i] = 0;
    }
    const rms = Math.sqrt(sq / FFT);
    this.level = Math.max(rms, this.level * .998, 1e-4);   // follows loudness, falls slowly
    this.fft();
    const out = new Float32Array(NB), scale = 60 / (this.level * FFT);
    const mag = this.prev2;                                 // reuse the oldest buffer
    for (let b = 0; b < NB; b++) {
      const [lo, hi] = this.bins[b]; let sum = 0;
      for (let k = lo; k <= hi; k++) {
        const m = Math.log1p(scale * Math.hypot(re[k], im[k]));
        const d = m - Math.max(this.prev[k], mag[k]);
        if (d > 0) sum += d;
        mag[k] = m;
      }
      out[b] = sum / (hi - lo + 1);
    }
    this.prev2 = this.prev; this.prev = mag;
    // A hit shows most strongly shortly before it reaches the window's centre.
    this.emit(out, t - ONSET_DELAY * FFT / this.sr, rms);
  }
  fft() {
    const { re, im, cos, sin } = this, n = FFT;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
      if (i < j) { let x = re[i]; re[i] = re[j]; re[j] = x; x = im[i]; im[i] = im[j]; im[j] = x; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1, step = n / len;
      for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
        const c = cos[k * step], s = sin[k * step], a = i + k, b = a + half;
        const x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
      }
    }
  }
}
const ONSET_DELAY = .30;            // fraction of the FFT window, measured by the tests

const KEEP = 14 * RATE;             // frames remembered
const BINS = 128;                   // resolution of one folded 8-count
const RECENT = 6 * RATE;            // frames used to notice a new song
const DECAY = 7;                    // seconds; older hits count less
const mod = (a, n) => ((a % n) + n) % n;

export class Tracker {
  constructor() {
    this.env = Array.from({ length: NB }, () => new Float32Array(KEEP));
    this.fold = Array.from({ length: NB }, () => new Float32Array(BINS));
    this.tmp = new Float32Array(BINS); this.wt = new Float32Array(BINS);
    this.scores = new Float32Array(BINS);
    this.swapped = false;           // false: 2-3 clave, true: 3-2
    this.songs = 0;                 // how many songs have been locked onto
    this.reset();
  }
  reset() {
    this.from = 0;                         // frames before this one are ignored
    this.searching = false; this.gap = false; this.loud = 0;
    this.n = 0; this.tLast = 0; this.sinceRun = 0; this.quiet = 0;
    this.locked = false; this.manual = false; this.confidence = 0;
    this.period = 0; this.origin = 0;      // seconds per 8-count; time of a "1" (2-3 view)
    this.guess = null; this.rival = 0; this.weak = 0;
    this.evidence = new Float32Array(16);
  }
  get bpm() { return this.period ? 480 / this.period : 0; }
  get clave() { return this.swapped ? '3-2' : '2-3'; }

  add(v, t, rms) {
    // A gap (app was in the background) makes old frames meaningless.
    if (this.n && Math.abs(t - this.tLast) > .25) this.reset();
    const i = this.n % KEEP;
    for (let b = 0; b < NB; b++) this.env[b][i] = v[b];
    this.n++; this.tLast = t;
    this.loud = Math.max(rms, this.loud * .9995);
    const low = rms < Math.max(4e-4, .1 * this.loud);
    this.quiet = low ? this.quiet + 1 : 0;
    if (this.quiet > 3 * RATE) { const { loud } = this; this.reset(); this.loud = loud; this.tLast = t; return; }
    if (this.quiet > 1.5 * RATE) this.gap = true;
    else if (this.gap && !low) { this.gap = false; this.research(this.n - 1); }
    if (++this.sinceRun >= .4 * RATE && this.n - this.from >= 4 * RATE) { this.sinceRun = 0; this.analyse(); }
  }
  // Look for the beat afresh, using only sound from this frame on. The old count keeps
  // running meanwhile, because it may just be a break within the same song.
  research(from) {
    this.from = Math.max(this.from, from); this.guess = null; this.rival = 0; this.weak = 0;
    this.searching = this.locked; this.searchStart = this.tLast;
  }
  lock(T, origin) {
    if (this.searching) {
      const e = this.period / 16, off = Math.abs(mod((origin - this.origin) / e + .5, 1) - .5);
      this.searching = false;
      if (Math.abs(T / this.period - 1) < .012 && off < .25) return;   // same song, keep the count
    }
    if (this.songs++) this.swapped = false;
    this.manual = false; this.locked = true; this.period = T; this.origin = origin;
    this.evidence.fill(0); this.rival = 0; this.weak = 0;
  }

  // Position in the count at time t: 0 = "1", 1 = "2", ... up to 8.
  position(t) {
    if (!this.locked) return null;
    return mod((t - this.origin) / this.period * 8 + (this.swapped ? 4 : 0), 8);
  }
  swap() { this.swapped = !this.swapped; }

  // The dancer says "this moment is 1".
  setOne(t) {
    if (!this.locked) return false;
    const p = this.position(t);
    const near = Math.round(p);
    // Snap to a counted beat; move by half a beat only if the tap is clearly between beats.
    const shift = Math.abs(p - near) > .36 ? Math.round(p * 2) / 2 : near;
    // Half a count away is the same groove with the clave the other way round.
    if (shift === 4) this.swapped = !this.swapped;
    else this.origin += shift * this.period / 8;
    this.manual = true; this.evidence.fill(0);
    return true;
  }

  prepare(frames = KEEP) {
    const n = Math.min(this.n - this.from, frames);
    this.len = n; this.stats = [];
    for (let b = 0; b < NB; b++) {
      let s = 0, s2 = 0; const e = this.env[b];
      for (let k = this.n - n; k < this.n; k++) { const v = e[k % KEEP]; s += v; s2 += v * v; }
      const m = s / n; this.stats.push([m, 1 / (Math.sqrt(Math.max(0, s2 / n - m * m)) + .004)]);
    }
  }
  // Fills this.scores[p]: how well "a 1 falls p bins before the newest frame" fits.
  score(period) {
    const { len, fold, tmp, wt, scores } = this, step = BINS / (period * RATE);
    const decay = Math.exp(-1 / (DECAY * RATE));
    scores.fill(0);
    for (let b = 0; b < NB; b++) {
      const e = this.env[b], [m, inv] = this.stats[b];
      tmp.fill(0); wt.fill(1e-3);
      let w = 1, pos = 0, idx = (this.n - 1) % KEEP;
      for (let k = 0; k < len; k++) {
        const i = pos | 0, f = pos - i, j = (i + 1) % BINS, v = (e[idx] - m) * inv;
        tmp[i] += w * (1 - f) * v; wt[i] += w * (1 - f);
        tmp[j] += w * f * v; wt[j] += w * f;
        w *= decay; pos += step; if (pos >= BINS) pos -= BINS;
        if (--idx < 0) idx = KEEP - 1;
      }
      const F = fold[b];
      for (let i = 0; i < BINS; i++) tmp[i] /= wt[i];
      for (let i = 0; i < BINS; i++)
        F[i] = .5 * tmp[i] + .25 * (tmp[(i + 1) % BINS] + tmp[(i + BINS - 1) % BINS]);
      const T = TEMPLATE[b];
      for (let p = 0; p < BINS; p++) {
        let s = 0;
        for (let q = 0; q < 16; q++) s += T[q] * F[(p - q * 8 + BINS) % BINS];
        scores[p] += s;
      }
    }
    return scores;
  }
  // Best fit over a range of tempos. Optionally only near a phase (in bins).
  search(lo, hi, ratio, near, reach) {
    let best = { s: -1e9 };
    for (let T = lo; T <= hi; T *= ratio) {
      const S = this.score(T), x = Math.log2(480 / T / 190), prior = 1 - .25 * x * x;
      const from = near === undefined ? 0 : Math.round(near) - reach;
      const to = near === undefined ? BINS - 1 : Math.round(near) + reach;
      for (let q = from; q <= to; q++) {
        const p = mod(q, BINS), s = S[p] * prior;
        if (s > best.s) {
          const a = S[(p + BINS - 1) % BINS], c = S[(p + 1) % BINS], d = a - 2 * S[p] + c;
          best = { s, T, p: q + (d < 0 ? .5 * (a - c) / d : 0) };
        }
      }
    }
    return best;
  }

  best() {
    const g = this.search(480 / MAX_BPM, 480 / MIN_BPM, 1.006);
    return this.search(g.T * .994, g.T * 1.006, 1.0015, g.p, 6);
  }

  analyse() {
    this.prepare();
    if (!this.locked || this.searching) {
      const g = this.best(), t = this.tLast - g.T * g.p / BINS, q = this.guess;
      // Lock once consecutive looks agree on tempo and on where the 1 is.
      const agree = q && Math.abs(q.T / g.T - 1) < .02 && Math.abs(mod((t - q.t) / g.T + .5, 1) - .5) < .045;
      this.guess = { T: g.T, t, hits: agree ? q.hits + 1 : 0 };
      this.confidence = 0;
      if (this.guess.hits >= 3 && g.s > 3) this.lock(g.T, t);
      else if (this.searching && this.tLast - this.searchStart > 12) { this.searching = false; this.locked = false; }
      return;
    }

    // Follow small changes in tempo and timing.
    const T = this.period, bin = () => mod((this.tLast - this.origin) / this.period, 1) * BINS;
    const near = bin(), l = this.search(T * .985, T * 1.0151, 1.0025, near, 4);
    this.period += .3 * (l.T - T);
    // Changing the period must not move "now", so re-anchor the origin beside it.
    this.origin = this.tLast - this.period * (near + .4 * (l.p - near)) / BINS;
    this.confidence += .3 * (Math.max(0, Math.min(1, (l.s - 1) / 6)) - this.confidence);

    this.weak = l.s < 1.5 ? this.weak + 1 : 0;
    if (this.weak > 15) { this.locked = false; this.guess = null; return; }

    // Same pulse, but is the 1 in the right place? Gather evidence for all 16 options.
    const S = this.score(this.period), at = bin(); let k = 0;
    for (let i = 0; i < 16; i++) {
      this.evidence[i] += .12 * (S[mod(Math.round(at - i * 8), BINS)] - this.evidence[i]);
      if (this.evidence[i] > this.evidence[k]) k = i;
    }
    if (!this.manual && k && this.evidence[k] > this.evidence[0] + .5) {
      this.origin += k * this.period / 16;
      this.evidence.fill(0);
    }

    // A new song: the last few seconds fit another tempo, or beats that fall between ours.
    this.prepare(RECENT);
    const here = bin(), mine = this.search(this.period * .996, this.period * 1.0041, 1.004, here, 2), g = this.best();
    const offGrid = Math.abs(mod(g.p - here + 4, 8) - 4) > 2.4;
    const other = Math.abs(g.T / this.period - 1) > .02 || offGrid;
    this.rival = other && g.s > mine.s * 1.25 + .7 ? this.rival + 1 : Math.max(0, this.rival - 1);
    if (this.rival >= 4) this.research(this.n - 4.5 * RATE);
  }
}

import { Onsets, Tracker } from '../docs/engine.js';
import { song } from './song.js';
const verbose = process.argv.includes('-v');
// Deterministic randomness, so a failure can be repeated.
let seed = 1; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const wrap = (x, n) => ((x + n / 2) % n + n) % n - n / 2;

export function run(o, setup) {
  const s = song(o), tr = new Tracker(), r = { lock: null, n: 0, beat: 0, four: 0, eight: 0, err: [], locked: 0 };
  const on = new Onsets(s.sr, (v, t, rms) => tr.add(v, t, rms));
  if (o.clave === '3-2') tr.swap();
  let next = 0, k = 0, ms = 0;
  for (let i = 0; i + 1024 <= s.audio.length; i += 1024) {
    const w = performance.now(); on.push(s.audio.subarray(i, i + 1024), i / s.sr); ms += performance.now() - w;
    const t = (i + 1024) / s.sr; setup?.(tr, t, s);
    const p = tr.position(t);
    if (p !== null && r.lock === null) r.lock = t;
    if (t < 15 || t < next || t > s.ones.at(-2)) continue;
    next = t + .1; r.n++; if (p === null) continue; r.locked++;
    while (s.ones[k + 1] <= t) k++;
    const truth = 8 * (t - s.ones[k]) / (s.ones[k + 1] - s.ones[k]), d = wrap(p - truth, 8);
    const spb = (s.ones[k + 1] - s.ones[k]) / 8;
    if (Math.abs(wrap(d, 1)) * spb < .05) { r.beat++; r.err.push(wrap(d, 1) * spb * 1000); }
    if (Math.abs(wrap(d, 4)) * spb < .05) r.four++;
    if (Math.abs(d) * spb < .05) r.eight++;
  }
  r.err = r.err.reduce((a, b) => a + b, 0) / (r.err.length || 1); r.cpu = ms / 1000 / (s.audio.length / s.sr); r.tr = tr;
  return r;
}
let failed = 0;
const check = (ok, name, info = '') => { if (!ok) failed++; if (!ok || verbose) console.log(ok ? 'ok  ' : 'FAIL', name, info); };
const cases = {
  'full band': {}, 'full band, 3-2 clave': { clave: '3-2' },
  'no clave playing': { playClave: false, half: true },
  'congas and bass only': { parts: ['conga'], playClave: false, piano: false, half: true },
  'no congas': { parts: ['bell', 'guiro'] },
  'verse: no bell': { parts: ['conga', 'guiro'] },
  'clave alone': { parts: [], bass: false, piano: false, voice: false },
  'noisy room': { noise: .25 }, 'speeds up 4%': { drift: .04 }, 'loose timing': { jitter: .02 },
};
const total = { n: 0, beat: 0, four: 0, eight: 0 };
for (const [name, c] of Object.entries(cases)) for (const bpm of [152, 171, 190, 208, 235]) {
  const r = run({ ...c, bpm, start: Math.random() * 2.5 });
  const pc = x => Math.round(100 * x / r.n), good = c.half ? r.four : r.eight;
  check(good / r.n > .9, `${name} @${bpm}`, `lock ${r.lock?.toFixed(1)}s beat ${pc(r.beat)}% bar ${pc(r.four)}% count ${pc(r.eight)}% bias ${r.err.toFixed(0)}ms bpm ${r.tr.bpm.toFixed(1)} conf ${r.tr.confidence.toFixed(2)} cpu ${(100 * r.cpu).toFixed(1)}%`);
}
// Manual "this is 1" sticks, even where the music suggests otherwise.
{ let done = false; const r = run({ secs: 40, bpm: 184 }, (tr, t, s) => { if (!done && t > 12) { done = tr.setOne(s.ones.find(x => x > 11) + 4 * 480 / 184 / 8 + .04); } });
  check(r.beat / r.n > .9 && r.eight === 0 && r.four / r.n > .9, 'tap on 1 is respected'); }
// Silence and plain noise must not produce a count.
{ const tr = new Tracker(), on = new Onsets(44100, (v, t, r) => tr.add(v, t, r)); let ever = 0;
  for (let i = 0; i < 1700; i++) { on.push(new Float32Array(1024), i * 1024 / 44100); ever += tr.locked; } check(!ever, 'silence gives no count');
  const t2 = new Tracker(), o2 = new Onsets(44100, (v, t, r) => t2.add(v, t, r)); ever = 0;
  for (let i = 0; i < 1700; i++) { o2.push(Float32Array.from({ length: 1024 }, () => .05 * (Math.random() * 2 - 1)), i * 1024 / 44100); ever += t2.locked; }
  check(ever < 170, 'noise gives no count', ever + ' of 1700 blocks'); }
// A new song at another tempo is picked up.
{ const a = song({ bpm: 170, secs: 25 }), b = song({ bpm: 215, secs: 30 }), tr = new Tracker(), on = new Onsets(44100, (v, t, r) => tr.add(v, t, r));
  let t = 0; for (const s of [a, b]) for (let i = 0; i + 1024 <= s.audio.length; i += 1024) { on.push(s.audio.subarray(i, i + 1024), t); t += 1024 / 44100; }
  check(tr.locked && Math.abs(tr.bpm - 215) < 2, 'song change', 'bpm ' + tr.bpm.toFixed(1)); }
console.log(failed ? `${failed} failed` : 'all passed'); process.exitCode = failed ? 1 : 0;

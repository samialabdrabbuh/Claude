import { Onsets, Tracker } from '../docs/engine.js';
import { song } from './song.js';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const verbose = process.argv.includes('-v'), PARTS = 4, part = +(process.argv.find(a => a.startsWith('part='))?.slice(5) ?? -1);
// The songs are independent, so test them in four processes at once.
if (part < 0) {
  const codes = await Promise.all(Array.from({ length: PARTS }, (_, i) => new Promise(done =>
    fork(fileURLToPath(import.meta.url), [...process.argv.slice(2), 'part=' + i]).on('exit', done))));
  const ok = codes.every(c => c === 0); console.log(ok ? 'all passed' : 'some tests failed'); process.exit(ok ? 0 : 1);
}
let turn = 0; const mine = () => turn++ % PARTS === part;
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
  if (!mine()) continue;
  const r = run({ ...c, bpm, start: Math.random() * 2.5 });
  const pc = x => Math.round(100 * x / r.n), good = c.half ? r.four : r.eight;
  check(good / r.n > .9 && r.tr.songs === 1, `${name} @${bpm}`, `lock ${r.lock?.toFixed(1)}s beat ${pc(r.beat)}% bar ${pc(r.four)}% count ${pc(r.eight)}% songs ${r.tr.songs} bias ${r.err.toFixed(0)}ms bpm ${r.tr.bpm.toFixed(1)} conf ${r.tr.confidence.toFixed(2)} cpu ${(100 * r.cpu).toFixed(1)}%`);
}
// Manual "this is 1" sticks, even where the music suggests otherwise.
if (mine()) { let done = false; const r = run({ secs: 40, bpm: 184 }, (tr, t, s) => { if (!done && t > 12) { done = tr.setOne(s.ones.find(x => x > 11) + 4 * 480 / 184 / 8 + .04); } });
  check(r.beat / r.n > .9 && r.eight === 0 && r.four / r.n > .9, 'tap on 1 is respected'); }
// Silence and plain noise must not produce a count.
if (mine()) { const tr = new Tracker(), on = new Onsets(44100, (v, t, r) => tr.add(v, t, r)); let ever = 0;
  for (let i = 0; i < 1700; i++) { on.push(new Float32Array(1024), i * 1024 / 44100); ever += tr.locked; } check(!ever, 'silence gives no count');
  const t2 = new Tracker(), o2 = new Onsets(44100, (v, t, r) => t2.add(v, t, r)); ever = 0;
  for (let i = 0; i < 1700; i++) { o2.push(Float32Array.from({ length: 1024 }, () => .05 * (Math.random() * 2 - 1)), i * 1024 / 44100); ever += t2.locked; }
  check(ever < 170, 'noise gives no count', ever + ' of 1700 blocks'); }
// Song changes. gap: seconds between songs; hum: room noise during the gap.
const changes = { 'faster song, no gap': [170, 215, 0], 'slower song, no gap': [205, 165, 0], 'close tempo, no gap': [184, 191, 0],
  'same tempo, other place in the count, no gap': [186, 186, 0], 'gap of 2 s': [180, 200, 2], 'gap with room noise': [178, 196, 2.5, 3e-4], 'long gap': [190, 170, 6] };
for (const [name, [b1, b2, gap, hum = 0]] of Object.entries(changes)) {
  if (!mine()) continue;
  const one = song({ bpm: b1, secs: 25, start: .3 }), two = song({ bpm: b2, secs: 30, start: .55, clave: '2-3' }), sr = 44100;
  const all = new Float32Array(one.audio.length + gap * sr + two.audio.length).map(() => hum * (Math.random() * 2 - 1));
  all.set(one.audio); const at = one.audio.length + gap * sr; two.audio.forEach((v, i) => { all[at + i] += v; });
  const tr = new Tracker(), on = new Onsets(sr, (v, t, r) => tr.add(v, t, r)); let right = null, swapped = false;
  for (let i = 0; i + 1024 <= all.length; i += 1024) {
    on.push(all.subarray(i, i + 1024), i / sr); const t = (i + 1024 - at) / sr;
    if (!swapped && t < -gap - 5 && tr.locked) { tr.swap(); swapped = true; }      // must be forgotten for the new song
    const p = tr.position((i + 1024) / sr), k = (t - two.ones[0]) * b2 / 60;
    if (t > 0 && p !== null && !tr.searching && Math.abs(wrap(p - k, 8)) < .2) right ??= t; else if (t > 0) right = null;
  }
  check(right !== null && right < 13 && tr.songs === 2, 'new song: ' + name, `right after ${right?.toFixed(1)}s, songs ${tr.songs}`);
}
// A break inside one song must not lose the dancer's own choice of 1.
if (mine()) { const s = song({ bpm: 182, secs: 45 }); s.audio.fill(0, 20 * 44100, 22.2 * 44100);
  const tr = new Tracker(), on = new Onsets(44100, (v, t, r) => tr.add(v, t, r)); let done = false;
  for (let i = 0; i + 1024 <= s.audio.length; i += 1024) { on.push(s.audio.subarray(i, i + 1024), i / 44100); if (!done && i > 15 * 44100) { tr.swap(); done = true; } }
  check(tr.songs === 1 && tr.swapped && tr.locked && !tr.searching, 'break inside a song', 'songs ' + tr.songs); }
process.exitCode = failed ? 1 : 0;

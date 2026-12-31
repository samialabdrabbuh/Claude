// Generates salsa-like songs with a known "1", made deliberately untidy.
import { sounds, bassNote, PARTS } from '../docs/sounds.js';
import { CLAVE } from '../docs/engine.js';
export function song(o) {
  const { sr = 44100, secs = 40, bpm = 190, start = .7, parts = ['conga', 'bell', 'guiro'], clave = '2-3',
    playClave = true, bass = true, piano = true, voice = true, jitter = .008, noise = .01, drift = 0, phone = true } = o;
  const out = new Float32Array(sr * secs), kit = sounds(sr), ones = [];
  const hit = (snd, t, g) => {
    let i = Math.round((t + jitter * (Math.random() + Math.random() - 1)) * sr); g *= .7 + .5 * Math.random();
    for (let k = 0; k < snd.length; k++, i++) if (i >= 0 && i < out.length) out[i] += g * snd[k];
  };
  const roots = [98, 131, 147, 131].map(f => f / 2), bn = roots.map(f => [bassNote(sr, f), bassNote(sr, f * 1.5)]);
  const pn = roots.map(f => [4, 5, 6, 8].map(m => bassNote(sr, f * m, .22)));
  let t = start, bar = 0;
  while (t < secs) {
    const T = 480 / (bpm * (1 + drift * t / secs)), e = T / 16; ones.push(t);
    for (const p of parts) for (const [s, n, g] of PARTS[p]) hit(kit[n], t + s * e, g * .5);
    if (playClave) for (const s of CLAVE[clave]) hit(kit.clave, t + s * e, .5);
    const c = bar % 4;
    if (bass) { for (const s of [3, 11]) hit(bn[c][1], t + s * e, .8); hit(bn[c][0], t + 6 * e, .9); hit(bn[(c + 1) % 4][0], t + 14 * e, .9); }
    const m = clave === '2-3' ? [0, 2, 3, 5, 7, 9, 11, 13, 15] : [1, 3, 5, 7, 8, 10, 11, 13, 15];
    if (piano) for (const s of m) hit(pn[c][s % 4], t + s * e, .3);
    if (voice && bar % 3) for (let k = 0; k < 3; k++) {       // sustained notes at free times
      const f = 220 * 2 ** (Math.floor(Math.random() * 12) / 12), a = Math.round((t + Math.random() * T) * sr), L = sr * .5;
      for (let i = 0; i < L && a + i < out.length; i++)
        out[a + i] += .16 * Math.sin(Math.PI * i / L) * Math.sin(2 * Math.PI * f * i / sr + 3 * Math.sin(35 * i / sr)) ;
    }
    t += T; bar++;
  }
  if (phone) {                                               // room echo, then a phone mic's weak bass
    for (const [d, g] of [[.013, .35], [.029, .3], [.047, .22], [.083, .15]]) { const n = Math.round(d * sr); for (let i = out.length - 1; i >= n; i--) out[i] += g * out[i - n]; }
    let y = 0, x0 = 0; const a = 1 / (1 + 2 * Math.PI * 180 / sr);
    for (let i = 0; i < out.length; i++) { const x = out[i]; y = a * (y + x - x0); x0 = x; out[i] = y; }
  }
  for (let i = 0; i < out.length; i++) out[i] = .1 * out[i] + .1 * noise * (Math.random() * 2 - 1);
  return { audio: out, ones, sr };
}

// Small synthesised percussion set, shared by the practice beat and the tests.
function make(sr, secs, fn) {
  const a = new Float32Array(Math.round(sr * secs));
  for (let i = 0; i < a.length; i++) a[i] = fn(i / sr);
  return a;
}
const S = (f, t) => Math.sin(2 * Math.PI * f * t);
const noise = () => Math.random() * 2 - 1;
export function sounds(sr) {
  let last = 0;
  const hiss = () => { const n = noise(), d = n - last; last = n; return d * .5; };
  return {
    clave: make(sr, .12, t => .8 * Math.exp(-t * 45) * (S(2450, t) + .3 * S(4100, t))),
    open: make(sr, .3, t => .8 * Math.exp(-t * 16) * (S(215 + 30 * Math.exp(-t * 60), t) + .3 * S(430, t)) + .15 * Math.exp(-t * 200) * noise()),
    slap: make(sr, .1, t => Math.exp(-t * 60) * (.5 * noise() + .4 * S(900, t))),
    tip: make(sr, .05, t => .18 * Math.exp(-t * 90) * noise()),
    bell: make(sr, .25, t => .35 * Math.exp(-t * 18) * (S(845, t) + S(1270, t) + .5 * S(2540, t) + .3 * S(3900, t))),
    guiroLong: make(sr, .2, t => .4 * Math.min(1, t * 50) * Math.exp(-t * 9) * hiss() * (S(75, t) > 0 ? 1 : .15)),
    guiroShort: make(sr, .06, t => .4 * Math.exp(-t * 45) * hiss()),
  };
}
export function bassNote(sr, f, secs = .4) {
  return make(sr, secs, t => .7 * Math.exp(-t * 6) * Math.min(1, t * 400) * (S(f, t) + .5 * S(2 * f, t) + .2 * S(3 * f, t)));
}
// What each instrument plays, as [eighth slot, sound, volume]
export const PARTS = {
  conga: [[0, 'tip', 1], [1, 'tip', 1], [2, 'slap', .8], [3, 'tip', 1], [4, 'tip', 1], [5, 'tip', 1], [6, 'open', .8], [7, 'open', .7],
    [8, 'tip', 1], [9, 'tip', 1], [10, 'slap', .8], [11, 'tip', 1], [12, 'tip', 1], [13, 'tip', 1], [14, 'open', .8], [15, 'open', .7]],
  bell: [[0, 'bell', 1], [4, 'bell', .8], [6, 'bell', .35], [7, 'bell', .35], [8, 'bell', 1], [12, 'bell', .8], [14, 'bell', .35], [15, 'bell', .35]],
  guiro: [[0, 'guiroLong', 1], [2, 'guiroShort', .8], [3, 'guiroShort', .8], [4, 'guiroLong', 1], [6, 'guiroShort', .8], [7, 'guiroShort', .8],
    [8, 'guiroLong', 1], [10, 'guiroShort', .8], [11, 'guiroShort', .8], [12, 'guiroLong', 1], [14, 'guiroShort', .8], [15, 'guiroShort', .8]],
};

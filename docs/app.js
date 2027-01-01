import { Onsets, Tracker, CLAVE } from './engine.js';
import { sounds, PARTS } from './sounds.js';

const $ = id => document.getElementById(id);
const store = { get() { try { return JSON.parse(localStorage.salsa || '{}'); } catch { return {}; } },
  set(v) { try { localStorage.salsa = JSON.stringify(v); } catch { /* private browsing */ } } };
// Every start is Cuban; the other settings are remembered.
const cfg = { role: 'lead', shift: 0, bpm: 160, clave: true, conga: true, bell: false, guiro: false, ...store.get(), style: 'cuban' };

// Leader's footwork per count: the words, the foot that moves, then where the left and
// right feet are (1 = forward, 0 = middle, -1 = back). 1 is LA and ballroom, 2 is New York
// on 2, cuban is the open basic (guapea): both partners go back on 1 and meet on 5.
const STEPS = {
  1: [['Left foot forward', 'L', 1, 0], ['Right foot in place', 'R', 1, 0], ['Left foot to the middle', 'L', 0, 0], ['Pause', '', 0, 0],
    ['Right foot back', 'R', 0, -1], ['Left foot in place', 'L', 0, -1], ['Right foot to the middle', 'R', 0, 0], ['Pause', '', 0, 0]],
  2: [['Left foot, small step back', 'L', -.4, .4], ['Right foot back', 'R', -.4, -1], ['Left foot in place', 'L', -.4, -1], ['Pause', '', -.4, -1],
    ['Right foot, small step forward', 'R', -.4, .4], ['Left foot forward', 'L', 1, .4], ['Right foot in place', 'R', 1, .4], ['Pause', '', 1, .4]],
  cuban: [['Left foot back, move apart', 'L', -1, 0], ['Right foot in place', 'R', -1, 0], ['Left foot to the middle', 'L', 0, 0], ['Pause', '', 0, 0],
    ['Right foot forward, come close', 'R', 0, 1], ['Left foot in place', 'L', 0, 1], ['Right foot to the middle', 'R', 0, 0], ['Pause', '', 0, 0]],
};
// Cuban on 2 (contratiempo): the same basic one beat later, waiting on 1 and 5.
STEPS.cuban2 = STEPS.cuban.map((_, n) => STEPS.cuban[(n + 7) % 8]);
function stepAt(n) {
  const steps = STEPS[cfg.style];
  if (cfg.role === 'lead') return steps[n];
  // Cuban: the follower mirrors the leader. Otherwise one goes back as the other comes
  // forward, which is the leader's own steps half a count later.
  if (!cfg.style.startsWith('cuban')) return steps[(n + 4) % 8];
  const [words, foot, left, right] = steps[n];
  return [words.replace(/Left|Right/, w => w === 'Left' ? 'Right' : 'Left'), { L: 'R', R: 'L' }[foot] || '', right, left];
}
const isPause = i => !stepAt(i)[1];
const isBreak = i => i % 4 === (cfg.style.endsWith('2') ? 1 : 0);

let ctx = null, stream = null, tracker = null, beat = null, wake = null, shown = '', session = 0, songs = 0, freshUntil = 0;

/* ---------- starting and stopping ---------- */
function audioSession(type) { try { navigator.audioSession.type = type; } catch { /* older iOS */ } }
async function keepAwake() { try { wake = await navigator.wakeLock.request('screen'); } catch { /* not supported */ } }
function show(mode) { document.body.className = mode; shown = ''; if (mode !== 'idle') { keepAwake(); requestAnimationFrame(draw); } }

// Delivers microphone samples with their clock time.
async function reader(c, push) {
  try {
    await c.audioWorklet.addModule(window.WORKLET_URL || 'worklet.js');
    const node = new AudioWorkletNode(c, 'tap');
    node.port.onmessage = e => push(e.data.block, e.data.time);
    return node;
  } catch {
    // Older method, for pages whose security rules refuse worklets. Its callbacks arrive
    // unevenly, so count samples and trust the promptest callback of recent seconds.
    const node = c.createScriptProcessor(1024, 1, 1); let n = 0, offset = Infinity;
    node.onaudioprocess = e => {
      const block = e.inputBuffer.getChannelData(0).slice(), late = c.currentTime - (n + block.length) / c.sampleRate;
      if (late > offset + .3) offset = late;        // audio was interrupted
      offset = Math.min(late, offset + 2e-6);
      push(block, n / c.sampleRate + offset); n += block.length;
    };
    return node;
  }
}

async function listen() {
  $('error').textContent = '';
  if (!navigator.mediaDevices?.getUserMedia) { $('error').textContent = 'This page needs a secure (https) address and Safari to use the microphone.'; return; }
  const mine = ++session; $('listen').disabled = $('practice').disabled = true;
  try {
    audioSession('play-and-record');
    const c = ctx = new (window.AudioContext || window.webkitAudioContext)();
    c.resume();                                     // must happen inside the tap on iOS
    // Voice processing would strip out exactly the percussion we need.
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    if (mine !== session) return;
    await c.resume();
    tracker = new Tracker(); songs = 0; freshUntil = 0;
    const onsets = new Onsets(c.sampleRate, (v, t, rms) => tracker?.add(v, t, rms));
    const node = await reader(c, (block, time) => onsets.push(block, time)), mute = c.createGain(); mute.gain.value = 0;
    if (mine !== session) return;
    c.createMediaStreamSource(stream).connect(node).connect(mute).connect(c.destination);
    stream.getAudioTracks()[0].onended = () => { if (mine === session) { stop(); $('error').textContent = 'The microphone was taken by another app. Tap Listen to start again.'; } };
    show('listening');
  } catch (e) {
    stop();
    $('error').textContent = e.name === 'NotAllowedError'
      ? window.WORKLET_URL ? 'If you just allowed the microphone, tap Listen again. It cannot work inside the Claude app, so open this page in Safari instead.' : 'The microphone is blocked. In Safari, tap the page menu beside the address, open Website Settings, set Microphone to Allow, then try again.'
      : e.name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone could not start. Close other apps that use it and try again.';
  } finally { $('listen').disabled = $('practice').disabled = false; }
}

function practise() {
  ++session; $('error').textContent = '';
  audioSession('playback');                         // play even with the mute switch on
  ctx = new (window.AudioContext || window.webkitAudioContext)(); ctx.resume();
  const kit = {};
  for (const [name, data] of Object.entries(sounds(ctx.sampleRate))) {
    kit[name] = ctx.createBuffer(1, data.length, ctx.sampleRate); kit[name].getChannelData(0).set(data);
  }
  beat = { kit, slot: 0, time: ctx.currentTime + .2, marks: [], timer: setInterval(schedule, 40) };
  schedule(); show('practising');
}
function schedule() {
  if (!beat) return;
  // After a pause in the background, carry on from now and don't rush to catch up.
  if (beat.time < ctx.currentTime) beat.time = ctx.currentTime + .05;
  while (beat.time < ctx.currentTime + .25) {
    const len = 30 / cfg.bpm, hit = (name, g) => {
      const s = ctx.createBufferSource(), v = ctx.createGain(); s.buffer = beat.kit[name]; v.gain.value = g * .6;
      s.connect(v).connect(ctx.destination); s.start(beat.time);
    };
    if (cfg.clave && CLAVE['2-3'].includes(beat.slot)) hit('clave', 1);
    for (const p in PARTS) if (cfg[p]) for (const [s, n, g] of PARTS[p]) if (s === beat.slot) hit(n, g);
    beat.marks.push({ slot: beat.slot, time: beat.time, len }); if (beat.marks.length > 40) beat.marks.shift();
    beat.slot = (beat.slot + 1) % 16; beat.time += len;
  }
}
function speed(bpm) {
  cfg.bpm = bpm; sync();
  // At slow speeds the next sound can be over a second away, so bring it forward.
  const last = beat?.marks.at(-1);
  if (last) beat.time = Math.max(ctx.currentTime + .05, last.time + .02, Math.min(beat.time, last.time + 30 / bpm));
}
function stop() {
  session++;
  if (beat) clearInterval(beat.timer);
  stream?.getTracks().forEach(t => { t.onended = null; t.stop(); });
  ctx?.close().catch(() => {}); wake?.release().catch(() => {});
  ctx = stream = tracker = beat = wake = null; audioSession('auto'); show('idle'); paint();
}

/* ---------- display ---------- */
function position() {
  const shift = cfg.shift / 1000;
  if (tracker) return tracker.position(ctx.currentTime + .04 - shift);   // .04: microphone and screen delay
  const t = ctx.currentTime - (ctx.outputLatency || 0) - shift;
  const m = beat.marks.findLast ? beat.marks.findLast(x => x.time <= t) : [...beat.marks].reverse().find(x => x.time <= t);
  return m ? (m.slot / 2 + Math.min(.49, (t - m.time) / m.len / 2)) % 8 : null;
}
function draw() {
  if (!ctx) return;
  const p = position(), slot = p === null ? -1 : Math.floor(p * 2) % 16;
  const doubt = tracker?.locked && (tracker.searching || tracker.confidence < .15);
  if (tracker && tracker.songs !== songs) { if (songs) freshUntil = performance.now() + 4000; songs = tracker.songs; }
  const fresh = performance.now() < freshUntil;
  const clave = tracker ? tracker.clave : '2-3', key = [slot, doubt, clave, cfg.style, cfg.role, tracker && slot >= 0 && Math.round(tracker.bpm), cfg.bpm, fresh].join();
  if (key !== shown) { shown = key; paint(slot, clave, doubt, fresh); }
  requestAnimationFrame(draw);
}
function paint(slot = -1, clave = '2-3', doubt = false, fresh = false) {
  const n = slot < 0 ? -1 : slot >> 1, st = $('stage');
  st.className = n < 0 ? 'wait' : isPause(n) ? 'pause' : isBreak(n) ? 'break' : '';
  $('count').textContent = n < 0 ? '…' : n + 1;
  const [words, foot, left, right] = n < 0 ? ['Listening for the beat', '', 0, 0] : stepAt(n);
  $('step').textContent = words;
  for (const [id, y] of [['L', left], ['R', right]]) { const f = $('foot' + id); f.style.setProperty('--y', y); f.classList.toggle('on', foot === id); }
  [...$('cells').children].forEach((c, i) => { c.className = (isPause(i) ? 'pause ' : isBreak(i) ? 'break ' : '') + (i === n ? 'on' : ''); });
  [...$('clave').children].forEach((c, i) => { c.className = (CLAVE[clave].includes(i) ? 'hit ' : '') + (i === slot ? 'on' : ''); });
  $('claveName').textContent = `Clave ${clave}. Yellow is your break.`;
  $('one').disabled = $('swap').disabled = n < 0;
  $('status').textContent = beat ? `${cfg.bpm} BPM` : n < 0 ? '' : doubt ? 'Checking the beat' : `${fresh ? 'New song, ' : ''}${Math.round(tracker.bpm)} BPM`;
}

/* ---------- controls ---------- */
$('cells').innerHTML = Array.from({ length: 8 }, (_, i) => `<li>${i + 1}</li>`).join('');
$('clave').innerHTML = '<i></i>'.repeat(16);
// Practice speeds, building up to the slow end of real dance music (about 160 to 220).
const STAGES = [[40, 'First steps'], [80, 'Learning'], [120, 'Smoother'], [160, 'Real songs']];
$('stages').innerHTML = STAGES.map(([v, n]) => `<button data-bpm="${v}"><b>${v}</b>${n}</button>`).join('');
$('parts').innerHTML = [['clave', 'Clave'], ['conga', 'Conga'], ['bell', 'Bell'], ['guiro', 'Güiro']].map(([k, n]) => `<button data-part="${k}">${n}</button>`).join('');
function sync() {
  document.querySelectorAll('[data-set]').forEach(b => b.setAttribute('aria-pressed', cfg[b.dataset.set] === b.dataset.value));
  document.querySelectorAll('[data-part]').forEach(b => b.setAttribute('aria-pressed', cfg[b.dataset.part]));
  document.querySelectorAll('[data-bpm]').forEach(b => b.setAttribute('aria-pressed', cfg.bpm === +b.dataset.bpm));
  $('bpm').value = cfg.bpm; $('bpmOut').textContent = `${cfg.bpm} BPM`;
  $('shift').value = cfg.shift;
  $('shiftOut').textContent = cfg.shift ? `${Math.abs(cfg.shift)} ms ${cfg.shift < 0 ? 'earlier' : 'later'}` : 'as heard';
  shown = ''; if (!ctx) paint(); store.set(cfg);
}
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) {                                           // tap: controls in; tap the stage: controls away
    if (ctx && (!document.body.classList.contains('panel') || e.target.closest('#stage'))) document.body.classList.toggle('panel');
    return;
  }
  if (b.dataset.set) { cfg[b.dataset.set] = b.dataset.value; sync(); }
  if (b.dataset.bpm) speed(+b.dataset.bpm);
  if (b.dataset.part) { cfg[b.dataset.part] = !cfg[b.dataset.part]; sync(); }
});
$('stage').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('stage').click(); } };
$('bpm').oninput = e => speed(+e.target.value);
$('shift').oninput = e => { cfg.shift = +e.target.value; sync(); };
$('listen').onclick = listen; $('practice').onclick = practise; $('stop').onclick = stop;
// pointerdown, not click: a click arrives when the finger lifts, which is late.
$('one').addEventListener('pointerdown', () => tracker?.setOne(ctx.currentTime - cfg.shift / 1000));
$('swap').onclick = () => tracker?.swap();
$('again').onclick = () => { tracker = new Tracker(); songs = 0; };
document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx) { ctx.resume(); keepAwake(); } });
// iOS suspends sound after a call or Siri; the next touch brings it back.
document.addEventListener('pointerdown', () => { if (ctx && ctx.state !== 'running') ctx.resume(); });
sync();
if (!window.WORKLET_URL && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

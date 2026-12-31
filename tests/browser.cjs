// Runs the real page in Chromium with a generated song as its microphone.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const single = process.argv[3];          // optional: test the single-file build, under strict rules
const root = path.join(__dirname, '../docs'), out = process.argv[2] || '/tmp';
const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
(async () => {
  const { song } = await import('./song.js'), s = song({ bpm: 184, secs: 60, sr: 48000 }), wav = path.join(out, 'song.wav');
  const b = Buffer.alloc(44 + s.audio.length * 2); b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(b.length - 44, 40);
  s.audio.forEach((v, i) => b.writeInt16LE(Math.max(-1, Math.min(1, v)) * 32767, 44 + i * 2)); fs.writeFileSync(wav, b);
  const srv = http.createServer((q, r) => { if (single) { r.setHeader('Content-Type', 'text/html'); r.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'"); return r.end(q.url === '/' ? fs.readFileSync(single) : ''); } const f = path.join(root, q.url === '/' ? 'index.html' : q.url); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.setHeader('Content-Type', type[path.extname(f)] || 'text/plain'); r.end(fs.readFileSync(f)); }).listen(0);
  const br = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav, '--autoplay-policy=no-user-gesture-required'] });
  const page = await (await br.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2 })).newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && !(single && /Content Security Policy|worklet/i.test(m.text())) && errs.push(m.text()));
  const shot = n => page.screenshot({ path: path.join(out, n + '.png') });
  const counts = ms => page.evaluate(ms => new Promise(r => { const l = [], c = document.getElementById('count'); new MutationObserver(() => l.at(-1)?.[0] !== c.textContent && l.push([c.textContent, performance.now()])).observe(c, { childList: true }); setTimeout(() => r(l), ms); }), ms);
  const good = (l, bpm) => l.length > 10 && l.slice(1).every((x, i) => +x[0] === +l[i][0] % 8 + 1) && Math.abs(60000 * (l.length - 1) / (l.at(-1)[1] - l[0][1]) - bpm) < 5;
  let bad = 0; const ok = (v, n, i = '') => { console.log(v ? 'ok  ' : 'FAIL', n, i); if (!v) bad = 1; };
  await page.goto(`http://localhost:${srv.address().port}/`); await shot('1-start');
  await page.click('#listen'); await page.waitForSelector('#one:not([disabled])', { timeout: 20000 });
  let l = await counts(7000); ok(good(l, 184), 'counts in order at the song speed', l.map(x => x[0]).join(''));
  await page.click('[data-value="2"]'); await page.waitForFunction(() => document.getElementById('count').textContent === '2'); await shot('2-listening');
  ok(await page.textContent('#step') === 'Right foot back', 'on 2 leader breaks back on 2');
  await page.click('#swap'); await page.waitForTimeout(100); ok((await page.textContent('#claveName')).includes('3-2'), 'swap');
  await page.click('#stop'); await page.click('#practice'); await page.waitForTimeout(500);
  l = await counts(6000); ok(good(l, 160), 'practice beat counts in order', l.map(x => x[0]).join('')); await shot('3-practice');
  await page.setViewportSize({ width: 750, height: 340 }); await shot('4-landscape');
  await page.setViewportSize({ width: 320, height: 568 }); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a small phone');
  ok(!errs.length, 'no page errors', errs.join('; '));
  await br.close(); srv.close(); process.exitCode = bad;
})();

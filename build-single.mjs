// Packs docs/ into one self-contained page, for hosts that serve a single file.
// Usage: node build-single.mjs output.html
import { readFileSync, writeFileSync } from 'node:fs';
const read = f => readFileSync(new URL('docs/' + f, import.meta.url), 'utf8');
const js = ['engine.js', 'sounds.js', 'app.js'].map(read).join('\n').replace(/^import .*\n/gm, '').replace(/^export /gm, '');
const html = read('index.html')
  .replace(/<link rel="(manifest|apple-touch-icon|icon)".*\n/g, '')
  .replace('<title>Salsa Count</title>', () => `<title>Salsa Count</title>
<meta name="claude:search" content="A salsa count trainer. It listens to music through the microphone and shows a large 1 2 3, 5 6 7 in time with it, with the clave pattern and footwork for LA on 1, New York on 2, or Cuban on 1 or on 2. It also plays a practice beat at any speed. Red screen with a big number that turns yellow on the break step. Also called a beat counter or salsa metronome.">`)
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${read('style.css')}</style>`)
  .replace('<script type="module" src="app.js"></script>', () => `<script type="module">
window.WORKLET_URL = URL.createObjectURL(new Blob([${JSON.stringify(read('worklet.js'))}], { type: 'text/javascript' }));
${js}</script>`);
writeFileSync(process.argv[2], html);

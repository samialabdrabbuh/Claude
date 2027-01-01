# Salsa Count

An iPhone web app that listens to salsa and shows the count (1 2 3, 5 6 7) in time with the music, for dancing on 1 or on 2.

## Put it on your iPhone

1. Turn on hosting once: in this repository on GitHub, open **Settings → Pages**, choose **Deploy from a branch**, pick the branch that holds this code and the **/docs** folder, then **Save**.
2. After a minute or two, open the address shown there in **Safari**.
3. Tap **Share → Add to Home Screen**.
4. Open it, tap **Listen to music** and allow the microphone.

Play the song from a speaker or another device. An iPhone usually pauses its own music while the microphone is on.

## Using it

- **Cuban on 1**, **Cuban on 2**, **LA on 1** (also ballroom) or **NY on 2** sets the footwork. The app always starts on Cuban on 1. Cuban on 2 steps on 2 3 4, 6 7 8 and waits on 1 and 5. In LA and NY one partner goes back as the other comes forward. In Cuban both go back on 1 and come together on 5.
- **The feet** show which foot moves and where it lands: up is forward, the dashed line is the middle, down is back. The foot to step with is solid.
- **Tap the screen** to bring up the controls. Tap the number to go back to the feet.
- **A new song** is noticed by itself, usually within about six seconds.
- **The big number** is the count. It turns yellow on your break step: 1 and 5 when dancing on 1, 2 and 6 when dancing on 2.
- **The dots** under the count are the clave.
- **Swap 1 and 5**: use this if the count is right but starts on the wrong half. The clave can be played 2-3 or 3-2, and the rhythm alone doesn't say which half the phrase starts on. The app assumes 2-3, the more common one.
- **Tap on the 1**: sets the 1 yourself, and the app then stays with your choice.
- **Start over**: starts listening afresh.
- **Play a practice beat**: clave, conga, bell and güiro at any speed from 20 to 240 BPM, no microphone needed. The buttons are suggested stages: 40 for first steps, 80, 120, then 160, where most real dance music begins.

Sound is analysed on the phone. Nothing is recorded or sent.

## How it works

`docs/engine.js` measures drum hits in four pitch ranges, then compares the last several seconds with what bass, congas, bell, clave and güiro play in salsa, at every tempo from 140 to 250 BPM and every possible starting point. The best match gives the speed and the 1.

## Tests

`npm test` runs the engine on generated songs. `node tests/browser.cjs` runs the whole page in Chromium with a generated song as its microphone (needs Playwright). Neither uses commercial recordings.

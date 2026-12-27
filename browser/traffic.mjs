// Plays whole levels in a real browser, clicking as fast as a rushed player, and checks every frame that no two
// vehicles on the move or at the curb overlap. A level that never finishes means the traffic has deadlocked.
//
//   npm install            (once; uses the Chrome you already have)
//   npm run test:browser              levels 5, 8, 11 and 13
//   npm run test:browser -- 20 21     other levels
//
// Set CHROME_PATH to use another Chromium-based browser.
import {chromium} from 'playwright-core';

const levels = process.argv.slice(2).map(Number).filter(Boolean);
const page = new URL('../index.html', import.meta.url).href;
const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {channel: 'chrome'});
const tab = await browser.newPage({viewport: {width: 1000, height: 800}});
const errors = [];
tab.on('pageerror', e => errors.push(String(e)));
await tab.goto(page);

let failed = false;
for (const n of levels.length ? levels : [5, 8, 11, 13]) {
    await tab.evaluate(n => {
        const key = 'loading-zone-1', save = JSON.parse(localStorage.getItem(key));
        Object.assign(save, {name: 'First game', mode: 'easy', n, max: n, ended: 0, coins: 100, fast: true, ach: {}, game: null});
        localStorage.setItem(key, JSON.stringify(save));
    }, n);
    await tab.reload();
    await tab.waitForSelector('.veh');
    const r = await tab.evaluate(play, n);
    const ok = r.finished && !r.overlaps && !errors.length;
    failed ||= !ok;
    console.log(`${ok ? 'ok    ' : 'FAILED'} level ${n}: ${r.vehicles} vehicles, ${r.frames} frames, ${r.seconds} s, ${r.overlaps} frames with an overlap` +
        (r.overlaps ? ` (worst ${r.worst.toFixed(1)} px: ${r.where})` : '') + (r.finished ? '' : ', NEVER FINISHED'));
}
if (errors.length)
    console.log('Page errors:', errors);
await browser.close();
process.exit(failed ? 1 : 0);

// Runs in the page. g._p is where ui.js last drew a vehicle: [x, y, degrees, ...].
async function play(n) {
    const R = Rules, C = 40, level = R.makeLevel(n, 0, 5), {moves} = R.solve(level, R.start(level));
    const lot = document.querySelector('#scene rect[fill="var(--lot)"]').getBBox();
    const inLot = ([x, y]) => x > lot.x && x < lot.x + lot.width && y > lot.y && y < lot.y + lot.height;
    const box = g => {
        const [x, y, a] = g._p, c = Math.cos(a * Math.PI / 180), d = Math.sin(a * Math.PI / 180), h = R.HL(level.vehicles[g.dataset.i].len) * C, w = R.HW * C;
        return {c, d, p: [[h, w], [h, -w], [-h, -w], [-h, w]].map(([u, v]) => [x + u * c - v * d, y + u * d + v * c])};
    };
    const depth = (A, B) => Math.min(...[[A.c, A.d], [-A.d, A.c], [B.c, B.d], [-B.d, B.c]].map(([c, d]) => {      // how deep two boxes overlap
        const a = A.p.map(([x, y]) => x * c + y * d), b = B.p.map(([x, y]) => x * c + y * d);
        return Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b));
    }));
    const out = {vehicles: moves.length, frames: 0, overlaps: 0, worst: 0, where: '', finished: false}, t0 = performance.now();
    let running = true;
    const check = () => {
        if (!running)
            return;
        out.frames++;
        const sent = [...document.querySelectorAll('.veh.parked')];
        let bad = false;   // "parked" also covers on the way
        sent.forEach((g, i) => sent.slice(i + 1).forEach(h => {
            const lotToo = inLot(g._p) || inLot(h._p), layer = e => level.vehicles[e.dataset.i].up >= 0;
            if (lotToo && layer(g) !== layer(h))
                return;   // decks pass over the lot
            const d = depth(box(g), box(h));
            if (d > (lotToo ? 12 : 5)) {   // swinging out of the lot may brush a neighbor
                bad = true;
                if (d > out.worst) {
                    out.worst = d;
                    out.where = [g, h].map(e => `#${e.dataset.i} at ${e._p.slice(0, 3).map(Math.round)}`).join(' and ');
                }
            }
        }));
        if (bad)
            out.overlaps++;
        requestAnimationFrame(check);
    };
    check();
    const wait = ms => new Promise(r => setTimeout(r, ms));
    for (const i of moves) {
        document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true}));
        await wait(60);
    }
    while (performance.now() - t0 < 90000 && !(out.finished = !document.getElementById('over').hidden))
        await wait(100);
    running = false;
    out.seconds = Math.round((performance.now() - t0) / 1000);
    return out;
}

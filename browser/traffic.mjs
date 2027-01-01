// Plays whole levels in a real browser, clicking as fast as a rushed player, and checks every frame that no two
// vehicles on the move or at the curb overlap. A level that never finishes means the traffic has deadlocked.
//
//   npm install            (once; uses the Chrome you already have)
//   npm run test:browser              levels 5, 8 and 11 to 14, then 8 and 11 with valet moves along the way,
//                                     8, 11 and 12 backing out whatever can, 8 also on both phones,
//                                     2, 6, 8 and 13 on a phone (8 and 13 turn the lot), 8 and 13 on a tall phone,
//                                     and 6, 9 and 13 with the paid spaces in use, 9 also on a tall phone
//   npm run test:browser -- 20 21v 3p 5h  other levels; v adds the valet moves, p plays on a phone-sized board,
//                                     t on a taller one, where the loading spaces are steeper and closer together,
//                                     h plays on Hard and fills both paid spaces,
//                                     r backs out vehicles that are blocked. They combine: 9ht
//
// Set CHROME_PATH to use another Chromium-based browser.
import {chromium} from 'playwright-core';

const levels = process.argv.slice(2).filter(a => parseInt(a));
const page = new URL('../index.html', import.meta.url).href;
const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {channel: 'chrome'});
const tab = await browser.newPage({viewport: {width: 1000, height: 800}});
const errors = [];
tab.on('pageerror', e => errors.push(String(e)));
await tab.goto(page);

let failed = false;
for (const name of levels.length ? levels : ['5', '8', '11', '12', '13', '14', '8v', '11v', '8r', '11r', '12r', '8rp', '8rt', '2p', '6p', '8p', '13p', '8t', '13t', '6h', '9h', '13h', '9ht']) {
    const n = parseInt(name);
    const valet = name.includes('v');
    const hard = name.includes('h');
    const reverse = name.includes('r');
    await tab.setViewportSize(name.includes('p') ? {width: 390, height: 664} : name.includes('t') ? {width: 393, height: 852} : {width: 1000, height: 800});
    await tab.evaluate(([n, mode]) => {
        const key = 'loading-zone-1';
        const save = JSON.parse(localStorage.getItem(key));
        Object.assign(save, {name: 'First game', mode, n, max: n, ended: 0, coins: 90000, most: 999, fast: true, ach: {}, game: null});
        localStorage.setItem(key, JSON.stringify(save));
    }, [n, hard ? 'hard' : 'easy']);
    await tab.reload();
    await tab.waitForSelector('.veh');
    const r = await tab.evaluate(play, [n, valet, hard, reverse]);
    const ok = r.finished && (!valet || r.slides > 2) && (!hard || reverse || r.paid > 2) && (!reverse || r.backed > 2) && !r.overlaps && !errors.length;
    failed ||= !ok;
    console.log(`${ok ? 'ok    ' : 'FAILED'} level ${name}: ${r.vehicles} vehicles, ${valet ? `${r.slides} valet moves, ` : ''}${reverse ? `${r.backed} backed out, ` : ''}${hard ? `${r.paid} in paid spaces, ` : ''}${r.frames} frames, ${r.seconds} s, ${r.overlaps} frames with an overlap` +
        (r.overlaps ? ` (worst ${r.worst.toFixed(1)} px: ${r.where})` : '') + (r.finished ? '' : ', NEVER FINISHED'));
}
if (errors.length)
    console.log('Page errors:', errors);
await browser.close();
process.exit(failed ? 1 : 0);

// Runs in the page. g._p is where ui.js last drew a vehicle: [x, y, degrees, ...].
async function play([n, valet, hard, reverse]) {
    const R = Rules;
    const C = 40;
    const level = R.makeLevel(n, 0, hard ? 4 : 5, hard ? 2 : 1);
    const moves = hard ? crowd() : R.solve(level, R.start(level)).moves;
    const lot = document.querySelector('#scene rect[fill="var(--lot)"]').getBBox();
    const inLot = ([x, y]) => x > lot.x && x < lot.x + lot.width && y > lot.y && y < lot.y + lot.height;
    const box = g => {
        const [x, y, a] = g._p;
        const c = Math.cos(a * Math.PI / 180);
        const d = Math.sin(a * Math.PI / 180);
        const h = R.HL(level.vehicles[g.dataset.i].len) * C;
        const w = R.HW * C;
        return {c, d, p: [[h, w], [h, -w], [-h, -w], [-h, w]].map(([u, v]) => [x + u * c - v * d, y + u * d + v * c])};
    };
    const depth = (A, B) => Math.min(...[[A.c, A.d], [-A.d, A.c], [B.c, B.d], [-B.d, B.c]].map(([c, d]) => {      // how deep two boxes overlap
        const a = A.p.map(([x, y]) => x * c + y * d);
        const b = B.p.map(([x, y]) => x * c + y * d);
        return Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b));
    }));
    // Of many random games that win, the one that parks the most vehicles in paid spaces.
    function crowd() {
        const r = R.rng(n);
        let best = [];
        let most = -1;
        for (let k = 0; k < 4000; k++) {
            const s = R.start(level);
            const path = [];
            let used = 0;
            while (!R.won(level, s) && s.bays.includes(null)) {
                const f = R.freeList(level, s);
                const m = f.filter(i => s.colors[i] === level.queue[s.q]);
                const a = m.length && r() < .7 ? m : f;
                const i = a[Math.floor(r() * a.length)];
                used += R.paidSpace(level, s) >= 0;
                R.send(level, s, i);
                path.push(i);
            }
            if (R.won(level, s) && used > most) {
                most = used;
                best = path;
            }
        }
        return best;
    }

    const out = {vehicles: moves.length, frames: 0, slides: 0, paid: 0, backed: 0, overlaps: 0, worst: 0, where: '', finished: false};
    const t0 = performance.now();
    let running = true;
    const check = () => {
        if (!running)
            return;
        out.frames++;
        const sent = [...document.querySelectorAll('.veh.parked')];
        let bad = false;   // "parked" also covers on the way
        sent.forEach((g, i) => sent.slice(i + 1).forEach(h => {
            const lotToo = inLot(g._p) || inLot(h._p);
            const layer = e => level.vehicles[e.dataset.i].up >= 0;
            if (lotToo && layer(g) !== layer(h))
                return;   // decks pass over the lot
            const d = depth(box(g), box(h));
            if (d > (lotToo ? 16 : 6)) {   // swinging out of the lot, or into a space, may brush a neighbor
                bad = true;
                if (d > out.worst) {
                    out.worst = d;
                    out.where = [g, h].map(e => `#${e.dataset.i} at ${e._p.slice(0, 3).map(Math.round)}`).join(' and ');
                }
            }
        }));
        // With a valet or in reverse, also check the ones on the move against those still parked in the lot.
        const parked = valet || reverse ? [...document.querySelectorAll('.veh:not(.parked)')] : [];
        const up = e => level.vehicles[e.dataset.i].up >= 0;
        for (const g of sent.filter(g => inLot(g._p)))
            for (const h of parked)
                if (up(g) === up(h) && depth(box(g), box(h)) > 16) {
                    bad = true;
                    out.worst = Math.max(out.worst, depth(box(g), box(h)));
                    out.where = `#${g.dataset.i} driving into #${h.dataset.i}`;
                }
        if (bad)
            out.overlaps++;
        requestAnimationFrame(check);
    };
    check();
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const click = e => e.dispatchEvent(new MouseEvent('click', {bubbles: true}));
    const send = async i => {
        const g = document.querySelector(`.veh[data-i="${i}"]`);
        click(g);
        if (document.querySelector('.asked')) {          // a paid space: click again, but not at once
            await wait(520);
            click(g);
            out.paid++;
        }
        await wait(60);
    };
    if (reverse)
        await backing();
    else if (!valet)
        for (const i of moves)
            await send(i);
    // Back out every vehicle that can, as long as the level stays winnable, while earlier ones are still driving.
    async function backing() {
        const flipped = R.backwards(level);
        const s = R.start(level);
        while (!R.won(level, s)) {
            const i = level.vehicles.findIndex((v, i) => {
                if (v.under >= 0 && R.deckBusy(level, s, v.under) || R.blocker(level, s, i) < 0 || !R.canBack(flipped, s, i))
                    return false;
                const t = R.copy(s);
                R.send(level, t, i, null, true);
                return R.solve(level, t, 2000).moves;
            });
            if (i >= 0) {
                click(document.getElementById('reverse'));
                R.send(level, s, i, null, true);
                await send(i);
                out.backed++;
            }
            else {
                const next = R.solve(level, s, 20000).moves[0];
                R.send(level, s, next);
                await send(next);
            }
        }
    }

    // Now and then move something that leaves the level winnable, while earlier vehicles are still driving.
    for (let k = 0; valet && k < 200; k++) {
        const {s, at} = JSON.parse(localStorage.getItem('loading-zone-1')).game;
        const now = R.place(level, at);
        if (R.won(now, s))
            break;
        let next = now;
        if (k % 4 === 2)
            for (const i of level.vehicles.keys()) {
                const v = level.vehicles[i];
                const hid = v.under >= 0 && R.deckBusy(level, s, v.under);
                const spot = !s.out[i] && !hid && !at[i] && R.valet(now, s, i).spots.find(p => R.solve(p.level, s, 2000).moves);
                if (!spot)
                    continue;
                click(document.getElementById('valet'));
                click(document.querySelector(`.veh[data-i="${i}"]`));
                click(document.querySelector(`.spot[data-way="${spot.way}"] .go`));
                await wait(600);
                next = spot.level;
                out.slides++;
                break;
            }
        await send(R.solve(next, s, 20000).moves[0]);
    }
    while (performance.now() - t0 < 90000 && !(out.finished = !document.getElementById('over').hidden))
        await wait(100);
    running = false;
    out.seconds = Math.round((performance.now() - t0) / 1000);
    return out;
}

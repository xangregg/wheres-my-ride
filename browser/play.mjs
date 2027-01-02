// Plays the game in a real browser and checks what the rules tests can't see: coins, unlocks, saving, power-up buttons,
// the phone layout, and that every level ends with a box that lets the player go on.
//
//   npm install          (once; uses the Chrome you already have)
//   npm run test:play
//   npm run test:play -- valet       only the checks with "valet" in their name
//
// Set CHROME_PATH to use another Chromium-based browser.
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

const page = new URL('../index.html', import.meta.url).href;
const KEY = 'loading-zone-1';
const BOARD = 'loading-zone-scores';
const DESKTOP = {viewport: {width: 1000, height: 760}};
const PHONE = {viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true};
const REPAINT = 1500; // ms for vehicles to change color, or for a valet move; no power-up can be used until then
const END_WAIT = 60000; // ms for the last vehicles of a level to drive off
const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {channel: 'chrome'});

// ---------- helpers ----------
// A page partway through a game. save: fields to set in the saved game. scores: finished games. Every power-up is open from level 3
// on, unless save.most says otherwise.
async function open(save, {device = DESKTOP, scores = []} = {}) {
    const context = await browser.newContext(device);
    const tab = await context.newPage();
    tab.errors = [];
    tab.on('pageerror', e => tab.errors.push(String(e)));
    await tab.goto(page);
    if (save) {
        await tab.evaluate(([KEY, BOARD, save, scores]) => {
            const old = JSON.parse(localStorage.getItem(KEY));
            localStorage.setItem(KEY, JSON.stringify({
                ...old, name: 'First game', mode: 'medium', max: save.n, most: save.n > 2 ? 999 : 0, ended: 0, coins: 500, fast: true, ach: {}, game: null, ...save
            }));
            localStorage.setItem(BOARD, JSON.stringify(scores));
        }, [KEY, BOARD, save, scores]);
        await reload(tab);
    }
    return tab;
}

async function reload(tab) {
    await tab.reload();
    await tab.waitForSelector('#pad', {state: 'attached'});     // the board is drawn; after a win it has no vehicles
}

const coins = async tab => Number(await tab.textContent('#coins'));
const saved = tab => tab.evaluate(KEY => JSON.parse(localStorage.getItem(KEY)), KEY);
const said = tab => tab.evaluate(() => [...document.querySelectorAll('#say p')].at(-1)?.textContent ?? '');
const powers = tab => tab.evaluate(() => [...document.querySelectorAll('aside > button')].filter(b => !b.hidden).map(b => b.id).sort().join(' '));
const click = (tab, selector) => tab.evaluate(q => document.querySelector(q).dispatchEvent(new MouseEvent('click', {bubbles: true})), selector);
const place = (tab, i) => tab.evaluate(i => document.querySelector(`.veh[data-i="${i}"]`)._p.slice(0, 2).map(Math.round), i);

// Click through a whole level at once, far ahead of the animation. how: 'win' or 'jam', which fills the spaces with the wrong colors.
const rush = (tab, how) => tab.evaluate(([how, KEY]) => {
    const {n, mode} = JSON.parse(localStorage.getItem(KEY));
    const level = Rules.makeLevel(n, 0, mode === 'hard' ? 4 : 5);
    const s = Rules.start(level);
    const send = i => {
        Rules.send(level, s, i);
        document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true}));
    };
    if (how === 'win')
        Rules.solve(level, s).moves.forEach(send);
    else
        while (!Rules.stuck(level, s)) {
            const free = Rules.freeList(level, s);
            send(free.find(i => s.colors[i] !== level.queue[s.q]) ?? free[0]);
        }
}, [how, KEY]);

// The game on a server of its own. added: code to put at the end of a file. status: files to answer with an error, or never ('silent').
async function serve() {
    const TYPES = {html: 'text/html', js: 'text/javascript', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2'};
    const added = {};
    const status = {};
    const server = http.createServer(async (request, response) => {
        const file = new URL(request.url, 'http://x').pathname.slice(1) || 'index.html';
        if (status[file] === 'silent')
            return;
        try {
            const body = await readFile(new URL(`../${file}`, import.meta.url));
            response.writeHead(status[file] ?? 200, {'Content-Type': TYPES[file.split('.').at(-1)] ?? 'text/plain'});
            response.end(added[file] ? body + added[file] : body);
        }
        catch {
            response.writeHead(404).end();
        }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const stop = () => new Promise(resolve => {
        server.close(resolve);
        server.closeAllConnections();
    });
    return {url: `http://127.0.0.1:${server.address().port}/`, added, status, stop};
}

// A first visit, up to the moment when the game is stored.
async function openSite(site) {
    const context = await browser.newContext(DESKTOP);
    const tab = await context.newPage();
    tab.errors = [];
    tab.on('pageerror', e => tab.errors.push(String(e)));
    await tab.goto(site.url);
    await tab.evaluate(async () => {
        await navigator.serviceWorker.ready;
    });
    return tab;
}

// ---------- checks ----------
const checks = {
    async 'a new player sees the goal, and no power-ups'() {
        const tab = await open();
        assert.match(await tab.textContent('#box'), /match the colors at the front of the line/);
        await tab.click('#nf .big');
        assert.equal(await powers(tab), '');
        assert.match(await said(tab), /clear way out/);
        assert.equal(await coins(tab), 50);
        return tab;
    },

    async 'power-ups appear one at a time as riders are served, and stay after a restart'() {
        // finished games make no difference
        const tab = await open({n: 2, ppl: 70}, {scores: [{date: 1, name: 'x', mode: 'easy', level: 7, ppl: 1, coins: 1}]});
        assert.equal(await powers(tab), '');
        assert.match(await said(tab), /Now open: a paid space/);
        // one click at a time: the rules settle at once, so the button must be there when the riders' count says so
        const found = await tab.evaluate(KEY => {
            const level = Rules.makeLevel(2, 0, 5);
            const s = Rules.start(level);
            const shown = () => !document.querySelector('#valet').hidden;
            for (const i of Rules.solve(level, s).moves) {
                Rules.send(level, s, i);
                document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true}));
                if (shown() !== 70 + s.q >= 120)
                    return `wrong with ${70 + s.q} riders`;
                if (shown())
                    return JSON.parse(localStorage.getItem(KEY)).most === 70 + s.q ? 'ok' : 'not saved';
            }
            return 'never';
        }, KEY);
        assert.equal(found, 'ok');
        assert.equal(await powers(tab), 'valet');
        assert.equal(await said(tab), 'New power-up available: Valet');
        assert.equal(await tab.locator('#say p:last-child svg').count(), 1);
        await tab.click('#restart');
        await tab.click('#cy');
        assert.equal(await powers(tab), 'valet');
        await reload(tab);
        assert.equal(await powers(tab), 'valet');
        return tab;
    },

    async 'each number of riders opens one more power-up, and a new game starts without any'() {
        const seen = [];
        for (const ppl of [119, 120, 200, 250, 330, 400, 500]) {        // as in a game saved before the count was kept
            const tab = await open({n: 3, ppl, most: undefined});
            seen.push(await powers(tab));
            await tab.context().close();
        }
        assert.deepEqual(seen, ['', 'valet', 'hold valet', 'hold lift valet', 'hold lift swap valet', 'hold lift reverse swap valet', 'hold lift reverse shuffle swap valet']);
        const tab = await open({n: 6});
        await tab.click('#end');
        await tab.click('#ey');
        await tab.click('#nf .big');
        assert.equal(await powers(tab), '');
        return tab;
    },

    async 'each power-up charges the price on its button, and is off when that is one coin too much'() {
        let tab;
        for (const id of ['hold', 'swap', 'shuffle', 'lift', 'reverse', 'valet', 'peek']) {
            tab = await open({n: 11});
            const price = Number(await tab.innerText(`#${id} .price`));
            await use(tab, id);
            assert.equal(500 - await coins(tab), price, id);
            await tab.context().close();
            tab = await open({n: 11, coins: price - 1});
            assert.ok(await tab.isDisabled(`#${id}`), `${id} with one coin too few`);
            await tab.context().close();
        }
        return open({n: 11});
    },

    async 'Waiting area, Color swap and Airlift each cost 10 more per use, and Valet 5, until a restart or the next level'() {
        const tab = await open({n: 11, coins: 1000});
        const price = id => tab.evaluate(id => ['', '#quick [data-for=' + id + '] '].map((q, k) => Number(document.querySelector(k ? q + '.price' : `#${id} .price`).textContent)), id);
        const prices = async () => {
            const all = [];
            for (const id of ['hold', 'swap', 'lift', 'reverse', 'valet', 'peek', 'shuffle']) {
                const [full, small] = await price(id);
                assert.equal(small, full, `${id} on the small button`);
                all.push(full);
            }
            return all.join(' ');
        };
        assert.equal(await prices(), '50 50 50 30 20 20 90');
        await use(tab, 'swap');
        assert.equal(await prices(), '50 60 50 30 20 20 90');
        await tab.waitForTimeout(REPAINT);
        await use(tab, 'swap');
        assert.equal(await coins(tab), 1000 - 50 - 60);
        await tab.waitForTimeout(REPAINT);
        await use(tab, 'valet');
        assert.equal(await prices(), '50 70 50 30 25 20 90');
        await tab.waitForTimeout(REPAINT);
        await use(tab, 'valet');
        assert.equal(await prices(), '50 70 50 30 30 20 90');
        await tab.waitForTimeout(REPAINT);
        await use(tab, 'lift');
        assert.equal(await coins(tab), 1000 - 50 - 60 - 20 - 25 - 50);
        await use(tab, 'hold');
        assert.equal(await prices(), '60 70 60 30 30 20 90');
        await reload(tab);
        assert.equal(await prices(), '60 70 60 30 30 20 90', 'after a reload');
        await use(tab, 'shuffle');                   // makes a new state of play
        await tab.waitForTimeout(REPAINT);
        assert.equal(await prices(), '60 70 60 30 30 20 90', 'after a shuffle');
        await tab.click('#restart');
        await tab.click('#cy');
        assert.equal(await prices(), '50 50 50 30 20 20 90', 'after a restart');
        assert.equal(await coins(tab), 1000);

        // The raised price is the one that has to be affordable.
        const poor = await open({n: 11, coins: 109});
        await use(poor, 'swap');
        assert.equal(await coins(poor), 59);
        assert.ok(await poor.isDisabled('#swap'), 'one coin too few for the second');
        assert.ok(!await poor.isDisabled('#lift'), 'enough for a first airlift');

        const won = await open({n: 3, ach: {pair: 1}});
        await use(won, 'hold', 3);
        assert.equal(await won.textContent('#hold .price'), '60');
        await won.evaluate(KEY => {                  // the way to win from here
            const {s} = JSON.parse(localStorage.getItem(KEY)).game;
            const level = Rules.makeLevel(3, 0, 5);
            s.bays.length = 5;
            Rules.solve(level, s).moves.forEach(i => document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true})));
        }, KEY);
        await won.waitForSelector('#go', {timeout: END_WAIT});
        await won.click('#go');
        assert.equal(await won.textContent('#hold .price'), '50');
        assert.deepEqual([...tab.errors, ...poor.errors, ...won.errors], []);
        await poor.context().close();
        await won.context().close();
        return tab;
    },

    async 'a changed price turns like a dial, down for a rise and up for a drop'() {
        const roll = (tab, button) => tab.evaluate(async button => {      // halfway through the turn, then after it
            const d = document.querySelector(`${button} .dial span`);
            const a = d.getAnimations()[0];
            const box = d.parentNode.getBoundingClientRect();
            if (!a)
                return {now: d.textContent};
            const old = d.dataset.old;
            a.pause();
            a.currentTime = 1;
            const start = Math.round((d.getBoundingClientRect().top - box.top) / box.height);
            a.play();
            await a.finished;
            await new Promise(r => setTimeout(r));
            return {old, now: d.textContent, start, left: d.dataset.old ?? null};
        }, button);
        let tab;
        for (const [device, button] of [[DESKTOP, '#hold'], [PHONE, '#quick [data-for=hold]']]) {
            await tab?.context().close();
            tab = await open({n: 11}, {device});
            assert.deepEqual(await roll(tab, button), {now: '50'}, 'still when the page opens');
            await click(tab, '#hold');
            assert.deepEqual(await roll(tab, button), {old: '50', now: '60', start: -1, left: null});
            await click(tab, '#restart');
            await click(tab, '#cy');
            assert.deepEqual(await roll(tab, button), {old: '60', now: '50', start: 1, left: null});
            // A turn that starts as the last one ends keeps its own old price.
            const old = await tab.evaluate(async button => {
                const d = document.querySelector(`${button} .dial span`);
                const press = q => document.querySelector(q).click();
                press('#hold');
                d.getAnimations()[0].finish();
                press('#restart');
                press('#cy');
                await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
                return d.dataset.old;
            }, button);
            assert.equal(old, '60');
            assert.deepEqual(tab.errors, []);
        }
        const calm = await open({n: 11}, {device: {...DESKTOP, reducedMotion: 'reduce'}});
        await click(calm, '#hold');
        assert.deepEqual(await roll(calm, '#hold'), {now: '60'});
        await calm.context().close();
        return tab;
    },

    async 'Full service pays once every power-up has been used, over several levels, and the level is won'() {
        const others = {hold: 1, swap: 1, shuffle: 1, lift: 1, reverse: 1};
        const tab = await open({n: 11, used: others});
        await use(tab, 'valet');
        assert.equal(await coins(tab), 500 - 20);
        assert.equal((await saved(tab)).game.s.dig.moved.length, 1);     // it counts toward Make a hole
        await reload(tab);
        await tab.click('#achs');
        assert.match(await tab.textContent('#ach'), /Use all 7 power-ups \(6 so far\)/);
        await tab.click('#ak');
        await tab.click('#peek');
        assert.match(await said(tab), /Looking through|Full service! Now win/);
        assert.equal(await coins(tab), 480 - 20);
        assert.equal((await saved(tab)).ach.all, undefined);
        const won = await open({n: 1, used: {...others, valet: 1, peek: 1}});
        await rush(won, 'win');
        await won.waitForSelector('#go', {timeout: END_WAIT});
        assert.match(await won.textContent('#box'), /Full service\+50/);
        assert.deepEqual(tab.errors, []);

        // A game saved before this was counted.
        const old = await open({n: 11, used: undefined});
        await use(old, 'hold');
        assert.deepEqual((await saved(old)).used, {hold: 1});
        assert.deepEqual(old.errors, []);
        return tab;
    },

    async 'Power trip takes 5 different power-ups in one level, whichever comes last, and a restart starts over'() {
        const use4 = {swap: 1, hold: 1, lift: 2, peek: 1};        // and a repeat and a paid space, which don't add to it
        const feats = async tab => (await saved(tab)).game?.s.feats?.mix;
        const after = async (uses, id) => {
            const tab = await open({n: 11, coins: 900});
            await use(tab, 'valet');                 // so that there is a game to continue
            await tab.evaluate(([KEY, uses]) => {
                const save = JSON.parse(localStorage.getItem(KEY));
                save.game.uses = uses;
                localStorage.setItem(KEY, JSON.stringify(save));
            }, [KEY, uses]);
            await reload(tab);
            assert.equal(await feats(tab), undefined);
            await use(tab, id);
            return tab;
        };
        const same = await after({...use4, space: 1}, 'swap');
        assert.equal(await feats(same), undefined, 'a repeat does not count');
        await same.click('#achs');
        assert.match(await same.textContent('#ach'), /Use 5 different power-ups in one level \(4 so far\)/);
        await same.context().close();

        const other = await after({...use4, space: 1}, 'reverse');
        assert.equal(await feats(other), 1);
        assert.match(await said(other), /Power trip! Now win the level/);
        await other.click('#restart');
        await other.click('#cy');
        await use(other, 'reverse');
        assert.equal(await feats(other), undefined, 'not after a restart');
        await other.context().close();

        const tab = await after(use4, 'shuffle');    // this one makes a new state of play
        assert.equal(await feats(tab), 1);
        await tab.waitForTimeout(REPAINT);
        await tab.evaluate(KEY => {                  // the way to win from here
            const {s, at} = JSON.parse(localStorage.getItem(KEY)).game;
            const level = Rules.place(Rules.makeLevel(11, 0, 5), at);
            s.bays.length = 5;
            Rules.solve(level, s).moves.forEach(i => document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true})));
        }, KEY);
        await tab.waitForSelector('#go', {timeout: END_WAIT});
        assert.match(await tab.textContent('#box'), /Power trip\+50/);
        assert.deepEqual([...tab.errors, ...same.errors, ...other.errors], []);
        return tab;
    },

    async 'Standing room only takes 12 riders sent to the waiting area at once, and pays after the win'() {
        const feats = async tab => (await saved(tab)).game?.s.feats?.aside;
        const few = await open({n: 4, name: 'Hall 115'});
        await few.click('#hold');
        assert.match(await said(few), /^11 .* waiting to the side/);
        assert.equal(await feats(few), undefined);
        assert.deepEqual(few.errors, []);
        await few.context().close();

        const tab = await open({n: 4, name: 'Hall 143'});
        await tab.click('#hold');
        assert.match(await said(tab), /^12 .* waiting to the side/);
        assert.match(await tab.textContent('#say'), /Standing room only! Now win the level/);
        assert.equal(await feats(tab), 1);
        assert.equal(await coins(tab), 450);
        await tab.evaluate(() => {
            const level = Rules.makeLevel(4, Rules.seedOf('Hall 143'), 5);
            const s = Rules.start(level);
            Rules.setAside(level, s);
            Rules.solve(level, s).moves.forEach(i => document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true})));
        });
        await tab.waitForSelector('#go', {timeout: END_WAIT});
        assert.match(await tab.textContent('#box'), /Standing room only\+30/);
        return tab;
    },

    async 'Ounce of prevention takes a lost level, 3 free spaces and a power-up that saves it, and pays after the win'() {
        const ounce = async tab => (await saved(tab)).game?.s.feats?.ounce;
        const car = i => `.veh[data-i="${i}"]`;
        const deep = [15, 8, 3, 33, 30, 19, 26, 22, 1, 27, 24, 29, 38, 34];
        // openings that lose, and a use of each power-up that saves the level
        const cases = [
            {n: 5, mode: 'medium', sent: [25, 9, 32, 15, 26, 24, 16, 22], use: ['#hold']},
            {n: 16, mode: 'hard', sent: [16], use: ['#swap', car(27), car(18)]},
            {n: 18, mode: 'hard', sent: deep, use: ['#lift', car(5)]},
            {n: 18, mode: 'hard', sent: deep, use: ['#reverse', car(31)]},
            {n: 12, mode: 'medium', sent: [25, 26, 21, 12, 34], use: ['#valet', car(8), '.spot[data-way="1"]']},
            {n: 12, mode: 'medium', sent: [25, 26, 21, 12, 34], use: ['#valet', car(8), '.spot[data-way="1"]'], device: PHONE}
        ];
        for (const {n, mode, sent, use, device} of cases) {
            const tab = await open({n, mode}, {device});
            for (const i of sent)
                await click(tab, car(i));
            assert.equal(await ounce(tab), undefined, use[0]);
            for (const q of use)
                await click(tab, q);
            assert.equal(await ounce(tab), 1, use[0]);
            assert.match(await tab.textContent('#say'), /Ounce of prevention! Now win the level/);
            assert.deepEqual(tab.errors, []);
            await tab.context().close();
        }

        const early = await open({n: 5});            // the same power-up, before anything is lost
        await early.click('#hold');
        assert.equal((await saved(early)).game.s.feats?.ounce, undefined);
        await early.context().close();

        const tab = await open({n: 5});
        for (const q of [...cases[0].sent.map(car), '#hold'])
            await click(tab, q);
        await tab.evaluate(KEY => {
            const level = Rules.makeLevel(5, 0, 5);
            const {s} = JSON.parse(localStorage.getItem(KEY)).game;
            s.bays.length = 5;
            Rules.solve(level, s).moves.forEach(i => document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true})));
        }, KEY);
        await tab.waitForSelector('#go', {timeout: END_WAIT});
        assert.match(await tab.textContent('#box'), /Ounce of prevention\+50/);
        return tab;
    },

    async 'a click outside the achievements closes the list and does nothing else'() {
        const tab = await open({n: 8});
        const open8 = () => tab.isVisible('#ach');
        const sound = () => tab.getAttribute('#sound', 'aria-pressed');
        await tab.click('#achs');
        assert.ok(await open8());
        await tab.click('#ach li');
        assert.ok(await open8(), 'not from inside');
        await tab.click('#achs');
        assert.ok(!await open8(), 'the button is a toggle');
        await tab.click('#achs');
        assert.ok(await open8(), 'and opens it again');

        const before = await sound();
        await tab.click('#sound');
        assert.ok(!await open8());
        assert.equal(await sound(), before, 'the click is used up');
        await tab.click('#sound');
        assert.notEqual(await sound(), before);

        await tab.click('#achs');
        await tab.click('#over', {position: {x: 5, y: 5}});       // the board
        assert.ok(!await open8());
        assert.ok(!(await saved(tab)).game?.s.out.some(Boolean), 'no vehicle was sent');

        await tab.click('#achs');                    // dragging out of the box
        const box = await tab.locator('#ach').boundingBox();
        await tab.mouse.move(box.x + 20, box.y + 20);
        await tab.mouse.down();
        await tab.mouse.move(box.x - 60, box.y + 20);
        await tab.mouse.up();
        assert.ok(await open8(), 'selecting text');
        await tab.focus('#achs');
        await tab.keyboard.press('Enter');
        assert.ok(!await open8(), 'from the keyboard');

        await tab.click('#end');                     // a question still needs an answer
        await tab.click('#over', {position: {x: 5, y: 5}});
        assert.ok(await tab.isVisible('#ey'));
        await tab.click('#ey');
        await tab.click('#achs');                    // between games, it goes back to the high scores
        await tab.click('#achs');
        assert.ok(await tab.isVisible('#nf'));

        const jam = await open({n: 11, coins: 40});
        await rush(jam, 'jam');
        await jam.waitForSelector('#sr', {timeout: END_WAIT});
        await jam.click('#achs');
        await jam.click('#achs');
        assert.ok(await jam.isVisible('#sr'), 'back to Gridlock');

        const phone = await open({n: 8}, {device: PHONE});
        await phone.tap('#menu');
        await phone.tap('#achs');
        assert.ok(await phone.isVisible('#ach'));
        await phone.touchscreen.tap(3, 300);
        assert.ok(!await phone.isVisible('#ach'));
        assert.deepEqual([...tab.errors, ...jam.errors, ...phone.errors], []);
        await jam.context().close();
        await phone.context().close();
        return tab;
    },

    async 'spending on Peek halfway through a power-up cannot take coins below zero'() {
        let tab;
        for (const id of ['swap', 'lift', 'reverse', 'valet']) {
            tab = await open({n: 11});
            const price = Number(await tab.innerText(`#${id} .price`));
            await tab.context().close();
            tab = await open({n: 11, coins: price + 5});
            await tab.click(`#${id}`);
            await tab.click('#peek');
            const left = await coins(tab);
            await finish(tab, id);
            assert.equal(await coins(tab), left, id);
            assert.match(await said(tab), /^You need/);
        }
        return tab;
    },

    async 'a restart is free, puts everything back, and is counted'() {
        const tab = await open({n: 11, coins: 200, ppl: 500, run: 3, used: {hold: 1}, ach: {}});
        await use(tab, 'valet');
        await tab.click('#peek');
        await rush(tab, 'jam');                  // it may not fit the moved lot exactly, but it sends a good many
        await tab.waitForTimeout(300);
        const mid = await saved(tab);
        assert.equal(mid.coins, 160);
        assert.deepEqual(mid.used, {hold: 1, valet: 1, peek: 1});
        await reload(tab);                       // what to put back survives a reload
        if (await tab.isVisible('#over'))
            await tab.click('#sr');
        else {
            await tab.click('#restart');
            await tab.click('#cy');
        }
        const now = await saved(tab);
        assert.equal(await coins(tab), 200);
        assert.deepEqual([now.used, now.ach, now.restarts, now.spoiled], [{hold: 1}, {}, 1, true]);
        assert.ok(!now.game.s.out.includes(1) && !Object.keys(now.game.at).length && !now.game.paid);
        assert.ok(await tab.isDisabled('#restart'));
        await use(tab, 'restart');
        assert.equal((await saved(tab)).restarts, 2);

        // On the board: level first, then fewer restarts. Early games didn't count them.
        const score = {name: 'x', mode: 'medium', level: 11, ppl: 1, coins: 1};
        await tab.evaluate(([BOARD, list]) => localStorage.setItem(BOARD, JSON.stringify(list)), [BOARD, [{...score, date: 1, ppl: 9e6}, {...score, date: 2, restarts: 0}, {...score, date: 3, restarts: 5, ppl: 9e6}]]);
        await reload(tab);
        await tab.click('#end');
        assert.match(await tab.textContent('#box'), /Restarts2/);
        await tab.click('#ey');
        assert.deepEqual(await tab.locator('#box tbody td:nth-child(4)').allTextContents(), ['11', '112 restarts', '115 restarts', '11']);      // the level, and a note below it
        assert.deepEqual(await tab.locator('#box tbody td:last-child').evaluateAll(list => list.map(td => td.title.includes('restarts not counted'))), [false, false, false, true]);
        return tab;
    },

    async 'a game from when restarts cost coins says they were not counted'() {
        const tab = await open({n: 6, restarts: undefined, start: undefined, coins: 70});
        assert.equal((await saved(tab)).restarts, null);
        await use(tab, 'restart', 6);
        const now = await saved(tab);
        assert.deepEqual([now.restarts, now.coins], [null, 70]);
        return tab;
    },

    async 'a valet move is saved, survives a shuffle, and is undone by a restart'() {
        const tab = await open({n: 8});
        await tab.click('#valet');
        const i = await tab.evaluate(() => Number(document.querySelector('.veh.can').dataset.i));
        const before = await place(tab, i);
        await click(tab, `.veh[data-i="${i}"]`);
        await tab.keyboard.press('Escape');
        assert.equal(await tab.locator('.spot').count(), 0);
        assert.equal(await coins(tab), 500);
        await tab.click('#valet');
        await click(tab, `.veh[data-i="${i}"]`);
        await tab.locator('.spot').first().focus();
        await tab.keyboard.press('Enter');
        await tab.waitForTimeout(1200);
        const after = await place(tab, i);
        assert.notDeepEqual(after, before);
        await reload(tab);
        assert.deepEqual(await place(tab, i), after);
        await tab.click('#shuffle');
        assert.deepEqual(await place(tab, i), after);
        await tab.waitForTimeout(1000);
        await tab.click('#restart');
        await tab.click('#cy');
        assert.deepEqual(await place(tab, i), before);
        return tab;
    },

    async 'winning pays, and goes on to the next level'() {
        const tab = await open({n: 2});
        await rush(tab, 'win');
        await tab.waitForSelector('#go', {timeout: END_WAIT});
        assert.ok(await coins(tab) >= 500 + 24);
        assert.equal(await tab.locator('#box button').count(), 1);      // the only thing to do there is go on
        await tab.click('#end');                 // the button beside the board still works, and leads back
        assert.match(await tab.textContent('#box'), /Level reached3/);
        await tab.click('#en');
        await tab.click('#go');
        assert.equal(await tab.textContent('#lv'), 'Level 3');
        return tab;
    },

    async 'Running on fumes counts from level 4, under 40 coins'() {
        const ach = {pair: 1, triple: 1, first: 1, last: 1, both: 1};    // already earned, so that nothing pays before the end
        const runs = [[3, 0, false], [4, 39, true], [4, 40, false]].map(async ([n, c, want]) => {
            const tab = await open({n, coins: c, ach});
            await rush(tab, 'win');
            await tab.waitForSelector('#go', {timeout: END_WAIT});
            assert.equal((await tab.textContent('#box')).includes('Running on fumes'), want, `level ${n} with ${c}`);
            return tab;
        });
        return (await Promise.all(runs))[0];
    },

    async 'Thinking ahead takes a win with 2 rides called early by choice'() {
        const runs = [1, 2].map(async want => {
            const tab = await open({n: 3});
            const early = await tab.evaluate(want => {
                const level = Rules.makeLevel(3, 0, 5);
                const s = Rules.start(level);
                let early = 0;
                while (!Rules.won(level, s)) {
                    const wins = Rules.freeList(level, s).filter(i => {
                        const t = Rules.copy(s);
                        Rules.send(level, t, i);
                        return Rules.solve(level, t, 3000).moves;
                    });
                    const i = wins.find(i => Rules.isEarly(level, s, i) === early < want) ?? wins[0];
                    early += Rules.isEarly(level, s, i);
                    Rules.send(level, s, i);
                    document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true}));
                }
                return early;
            }, want);
            assert.equal(early, want);
            assert.equal((await saved(tab)).game.s.early, want);        // a reload keeps the count
            await tab.waitForSelector('#go', {timeout: END_WAIT});
            assert.equal((await tab.textContent('#box')).includes('Thinking ahead'), want === 2, `${want} early`);
            return tab;
        });
        return (await Promise.all(runs))[0];
    },

    async 'another achievement can push the bank over 400 coins in the same win'() {
        // Level 1 pays 22, which isn't enough without the 30 for Crowd mover.
        const tab = await open({n: 1, coins: 350, ppl: 999, ach: {pair: 1, triple: 1, early: 1}});
        await rush(tab, 'win');
        await tab.waitForSelector('#go', {timeout: END_WAIT});
        assert.match(await tab.textContent('#box'), /Crowd mover\+30.*Rainy day fund\+50/);
        assert.equal(await coins(tab), 452);
        return tab;
    },

    async 'the less a level cost, the livelier the parade, from level 4'() {
        // Whether everyone jumps together, how high the hops are, whether the box says so, and whether they march.
        const party = async (n, spent, device = DESKTOP) => {
            const tab = await open({n, coins: 100}, {device});
            await tab.evaluate(([KEY, spent]) => {
                const save = JSON.parse(localStorage.getItem(KEY));
                save.start.coins += spent;
                localStorage.setItem(KEY, JSON.stringify(save));
            }, [KEY, spent]);
            await reload(tab);
            await tab.evaluate(() => {
                window.sizes = [];                  // the smallest and the biggest rider in each frame
                const look = () => {
                    const all = [...document.querySelectorAll('#party > g')].map(g => +g.getAttribute('transform').match(/scale\((.*)\)/)[1]);
                    if (all.length)
                        window.sizes.push([Math.min(...all), Math.max(...all)]);
                    requestAnimationFrame(look);
                };
                look();
            });
            await rush(tab, 'win');
            await tab.waitForSelector('#go', {timeout: END_WAIT});
            await tab.waitForTimeout(3500);
            const where = () => tab.evaluate(() => document.querySelector('#party > g').getAttribute('transform').split(')')[0]);
            const before = await where();
            await tab.waitForTimeout(200);
            const marches = await where() !== before;
            const [together, high, said] = await tab.evaluate(() => [
                window.sizes.some(([least]) => least > 1),
                window.sizes.at(-1)[1] > 1.15,
                document.querySelector('#box').textContent.includes('No coins spent')
            ]);
            await tab.click('#go');
            assert.equal(await tab.locator('#party').count(), 0);
            assert.deepEqual(tab.errors, []);
            await tab.context().close();
            return [together, high, said, marches];
        };
        assert.deepEqual(await Promise.all([party(4, 0), party(4, 50), party(4, 51), party(3, 0)]),
            [[true, true, true, true], [false, true, false, true], [false, false, false, true], [false, false, false, true]]);
        assert.deepEqual(await party(4, 0, {...DESKTOP, reducedMotion: 'reduce'}), [false, false, true, false], 'it stands still for less motion');
        return open();
    },

    async 'Convoy counts 4 vehicles leaving on one move, not 3, and pays on the win from level 4 on'() {
        const tab = await open({n: 4, coins: 100, ach: {pair: 1, triple: 1, early: 1}});
        const start = (want, all, on = tab, n = 4) => on.evaluate(([want, all, n]) => {     // the first random game that wins, with this many leaving at once at most. all: play the last move too
            const level = Rules.makeLevel(n, 0, 5);
            const r = Rules.rng(1);
            for (let k = 0; k < 20000; k++) {
                const s = Rules.start(level);
                const path = [];
                let most = 0;
                let before = 0;
                while (!Rules.won(level, s) && !Rules.stuck(level, s)) {
                    const f = Rules.freeList(level, s);
                    const i = f[Math.floor(r() * f.length)];
                    const log = [];
                    Rules.send(level, s, i, log);
                    path.push(i);
                    before = most;
                    most = Math.max(most, log.filter(l => l.t === 'leave').length);
                }
                if (Rules.won(level, s) && before === want && most === want) {
                    (all ? path : path.slice(0, -1)).forEach(i => document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true})));
                    return true;
                }
            }
        }, [want, all, n]);
        assert.ok(await start(3, false));
        assert.equal((await saved(tab)).game.s.feats.convoy, undefined);
        await tab.click('#restart');
        await tab.click('#cy');
        assert.ok(await start(4, true));
        assert.equal((await saved(tab)).game.s.feats.convoy, 1);
        assert.equal(await coins(tab), 100);
        await tab.waitForSelector('#go', {timeout: END_WAIT});
        assert.match(await tab.textContent('#box'), /Convoy\+50/);

        const soon = await open({n: 2, coins: 100, ach: {pair: 1, triple: 1, early: 1, hole: 1}});
        assert.ok(await start(4, true, soon, 2));
        assert.match(await soon.textContent('#say'), /Convoy!(?! Now)/);
        await soon.waitForSelector('#go', {timeout: END_WAIT});
        assert.doesNotMatch(await soon.textContent('#box'), /Convoy/);
        assert.equal((await saved(soon)).ach.convoy, undefined, 'still to be earned');
        assert.deepEqual(soon.errors, []);
        await soon.context().close();

        // Everything that can happen in a level was earned before: short messages, and no coins.
        const ach = {pair: 1, triple: 1, convoy: 1, early: 1, hole: 1, room: 1, mix: 1, aside: 1, first: 1, last: 1, leap: 1, both: 1};
        const again = await open({n: 2, coins: 100, ach});
        await again.evaluate(() => {
            window.messages = [];
            new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(p => window.messages.push(p.textContent)))).observe(document.querySelector('#say'), {childList: true});
        });
        assert.ok(await start(4, true, again, 2));
        await again.waitForSelector('#go', {timeout: END_WAIT});
        const messages = await again.evaluate(() => window.messages);
        assert.ok(messages.includes('Convoy!'), messages.join(' | '));
        assert.deepEqual(messages.filter(m => /Now win|Matching pair/.test(m)), []);
        const others = messages.filter(m => m !== 'Convoy!');
        assert.equal(new Set(others).size, others.length, 'the others show once a level');
        assert.doesNotMatch(await again.textContent('#box'), /Achievement/);
        assert.equal(await coins(again), 124);
        assert.deepEqual(again.errors, []);
        await again.context().close();
        return tab;
    },

    async 'clearing two decks by turns earns Instant gratification along with Elevated priorities'() {
        const tab = await open({n: 8, name: 'Marlowe Arena', ach: {pair: 1, triple: 1, convoy: 1, early: 1, last: 1}});
        const [half, all] = await tab.evaluate(() => {
            const level = Rules.makeLevel(8, Rules.seedOf('Marlowe Arena'), 5);
            const up = level.vehicles.map((v, i) => i).filter(i => level.vehicles[i].up >= 0);
            const find = (s, path) => {          // both decks empty, and neither one before the other was started
                if (path.length === up.length)
                    return path;
                for (const i of Rules.stuck(level, s) ? [] : Rules.freeList(level, s).filter(i => up.includes(i))) {
                    const t = Rules.copy(s);
                    const d = level.vehicles[i].up;
                    Rules.send(level, t, i);
                    if (!Rules.deckBusy(level, t, d) && up.every(k => level.vehicles[k].up === d || !t.out[k]))
                        continue;
                    const found = find(t, [...path, i]);
                    if (found)
                        return found;
                }
            };
            const path = find(Rules.start(level), []);
            const feats = () => {                // the ones that are new in this game
                const save = JSON.parse(localStorage.getItem('loading-zone-1'));
                return Object.fromEntries(Object.entries(save.game.s.feats ?? {}).filter(([k]) => !save.ach[k]));
            };
            const click = i => document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true}));
            path.slice(0, -1).forEach(click);
            const half = feats();                // one deck may be empty by now, but not first
            click(path.at(-1));
            return [half, feats()];
        });
        assert.deepEqual(half, {});
        assert.deepEqual(all, {first: 1, both: 1});
        assert.deepEqual(tab.errors, []);
        return tab;
    },

    async 'Triple parked and Instant gratification pay only on a win, and the first only from level 4 on'() {
        // Triple parked: send three of one color, then restart or win. The search keeps the level winnable.
        const tab = await open({n: 4, coins: 100, ach: {pair: 1}});
        const go = (on = tab, n = 4) => on.evaluate(n => {
            const level = Rules.makeLevel(n, 0, 5);
            const click = i => document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true}));
            const find = (s, path) => {
                for (const i of Rules.freeList(level, s)) {
                    const mates = s.bays.filter(b => b && s.colors[b.v] === s.colors[i]).length;
                    const t = Rules.copy(s);
                    Rules.send(level, t, i);
                    if (mates > 1) {
                        const rest = Rules.solve(level, t, 3000).moves;
                        if (rest)
                            return [[...path, i], rest];
                    }
                    const found = path.length < 5 && !Rules.won(level, t) && !Rules.stuck(level, t) && find(t, [...path, i]);
                    if (found)
                        return found;
                }
            };
            const [first, rest] = find(Rules.start(level), []);
            first.forEach(click);
            window.finish = () => rest.forEach(click);
        }, n);
        await go();
        assert.equal(await coins(tab), 100);
        assert.match(await said(tab), /Triple parked! Now win/);
        await tab.click('#restart');
        await tab.click('#cy');
        assert.equal(await coins(tab), 100);
        assert.deepEqual((await saved(tab)).game?.s.feats ?? {}, {});
        await go();
        await tab.evaluate(() => window.finish());
        await tab.waitForSelector('#go', {timeout: END_WAIT});
        assert.match(await tab.textContent('#box'), /Triple parked\+50/);

        const soon = await open({n: 1, coins: 100, ach: {pair: 1}});
        await go(soon, 1);
        assert.equal(await said(soon), 'Triple parked!');
        await soon.evaluate(() => window.finish());
        await soon.waitForSelector('#go', {timeout: END_WAIT});
        assert.doesNotMatch(await soon.textContent('#box'), /Triple/);
        assert.equal((await saved(soon)).ach.triple, undefined, 'still to be earned');
        assert.deepEqual(soon.errors, []);
        await soon.context().close();

        // Instant gratification: empty the deck first, in any order that works. No win, so no pay.
        const deck = await open({n: 4, coins: 100, ach: {pair: 1, triple: 1}});
        const cleared = await deck.evaluate(() => {
            const level = Rules.makeLevel(4, 0, 5);
            const up = level.vehicles.map((v, i) => i).filter(i => level.vehicles[i].up >= 0);
            const find = (s, path) => {
                if (path.length === up.length)
                    return path;
                for (const i of Rules.stuck(level, s) ? [] : Rules.freeList(level, s).filter(i => up.includes(i))) {
                    const t = Rules.copy(s);
                    Rules.send(level, t, i);
                    const found = find(t, [...path, i]);
                    if (found)
                        return found;
                }
            };
            const path = find(Rules.start(level), []);
            path?.forEach(i => document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true})));
            return Boolean(path);
        });
        assert.ok(cleared, 'this level has a deck that can be cleared first');
        assert.equal((await saved(deck)).game.s.feats.first, 1);
        assert.equal(await coins(deck), 100);
        assert.deepEqual(deck.errors, []);
        return tab;
    },

    async 'Delayed gratification comes with the last vehicle that can leave from the ground, before the deck is cleared'() {
        const tab = await open({n: 4, name: 'Lake Hotel', ach: {pair: 1, triple: 1, convoy: 1, early: 1, first: 1, leap: 1}});
        const [before, after, busy] = await tab.evaluate(() => {
            const level = Rules.makeLevel(4, Rules.seedOf('Lake Hotel'), 5);
            const r = Rules.rng(1);
            const feats = () => JSON.parse(localStorage.getItem('loading-zone-1')).game.s.feats.last;
            for (let k = 0; k < 20000; k++) {       // random play from the ground, until only the deck is left
                const s = Rules.start(level);
                const path = [];
                while (!Rules.stuck(level, s) && !Rules.decksOnly(level, s)) {
                    const free = Rules.freeList(level, s).filter(i => level.vehicles[i].up < 0);
                    const i = free[Math.floor(r() * free.length)];
                    Rules.send(level, s, i);
                    path.push(i);
                }
                if (!Rules.decksOnly(level, s))
                    continue;
                const click = i => document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true}));
                path.slice(0, -1).forEach(click);
                const before = feats();
                click(path.at(-1));
                return [before ?? 0, feats(), Rules.deckBusy(level, s, 0)];
            }
            return [];
        });
        assert.deepEqual([before, after, busy], [0, 1, true]);
        assert.match(await said(tab), /Delayed gratification! Now win/);
        assert.equal(await coins(tab), 500);
        assert.deepEqual(tab.errors, []);
        return tab;
    },

    async 'Make a hole comes with sending the match, and not after a color swap'() {
        const ach = {pair: 1, triple: 1, convoy: 1, early: 1, first: 1, last: 1, leap: 1};
        // Random play finds a match dug out from behind two others. Send all but that one, and return it, with a pair to swap.
        const dig = async tab => {
            const found = await tab.evaluate(KEY => {
                const {name, n} = JSON.parse(localStorage.getItem(KEY));
                const level = Rules.makeLevel(n, Rules.seedOf(name), 5);
                const r = Rules.rng(1);
                for (let k = 0; k < 20000; k++) {
                    const s = Rules.start(level);
                    const path = [];
                    while (!Rules.stuck(level, s)) {
                        const free = Rules.freeList(level, s);
                        const i = free[Math.floor(r() * free.length)];
                        if (i === undefined)
                            break;
                        const hit = s.colors[i] === level.queue[s.q] && Rules.dugOut(level, s, i) >= 2;
                        if (hit) {
                            path.forEach(i => document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true})));
                            return {i, sent: path.length};
                        }
                        Rules.dugOut(level, s, i);
                        Rules.send(level, s, i);
                        path.push(i);
                    }
                }
            }, KEY);
            assert.ok(found, 'this level has a match to dig out');
            assert.equal((await saved(tab)).game.s.feats.hole, undefined);
            return found.i;
        };
        const start = () => open({n: 5, name: 'Lake Hotel', ach});
        const tab = await start();
        const i = await dig(tab);
        await reload(tab);                                      // what was cleared is saved with the game
        await click(tab, `.veh[data-i="${i}"]`);
        assert.equal((await saved(tab)).game.s.feats.hole, 1);
        assert.match(await said(tab), /Make a hole! Now win/);

        const swapped = await start();
        const j = await dig(swapped);
        await reload(swapped);
        await swapped.click('#swap');
        const pair = await swapped.evaluate(j => {              // two others, so that the match keeps its color
            const {s} = JSON.parse(localStorage.getItem('loading-zone-1')).game;
            const level = Rules.makeLevel(5, Rules.seedOf('Lake Hotel'), 5);
            const V = level.vehicles;
            const open = V.map((_, k) => k).filter(k => k !== j && !s.out[k] && (V[k].under < 0 || !Rules.deckBusy(level, s, V[k].under)));
            for (const a of open)
                for (const b of open)
                    if (V[a].len === V[b].len && s.colors[a] !== s.colors[b])
                        return [a, b];
        }, j);
        for (const k of pair)
            await click(swapped, `.veh[data-i="${k}"]`);
        await swapped.waitForTimeout(REPAINT);
        await click(swapped, `.veh[data-i="${j}"]`);
        const {s} = (await saved(swapped)).game;
        assert.deepEqual([s.out[j], s.feats.hole], [1, undefined]);
        assert.deepEqual([...tab.errors, ...swapped.errors], []);
        await swapped.context().close();
        return tab;
    },

    async 'after a game ends, the lot behind the box is as it was when the level began'() {
        const lot = tab => tab.evaluate(() => [document.querySelector('#scene').classList.contains('peek'),
            ...[...document.querySelectorAll('.veh')].map(g => [g.dataset.i, ...g._p.slice(0, 3).map(Math.round)].join(' ')).sort()]);
        const tab = await open({n: 11});
        const before = await lot(tab);
        await use(tab, 'valet');
        await tab.waitForTimeout(REPAINT);
        await tab.click('#peek');
        assert.notDeepEqual(await lot(tab), before);
        await tab.click('#end');
        await tab.click('#ey');
        await tab.waitForSelector('#nf');
        assert.deepEqual(await lot(tab), before);
        return tab;
    },

    async 'Room to maneuver counts valet moves that let another vehicle out, also on a turned lot'() {
        for (const device of [DESKTOP, {...PHONE, viewport: {width: 390, height: 780}}]) {
            const tab = await open({n: 7, ach: {pair: 1, triple: 1, convoy: 1, early: 1, hole: 1, first: 1, last: 1, leap: 1}}, {device});
            const plan = await tab.evaluate(() => {              // a vehicle whose only blocker can roll away, right at the start
                const level = Rules.makeLevel(7, 0, 5);
                const s = Rules.start(level);
                const V = level.vehicles;
                for (let j = 0; j < V.length; j++)
                    if (V[j].under < 0 && level.blockers[j].length === 1) {
                        const i = level.blockers[j][0];
                        const spot = V[i].under < 0 && Rules.valet(level, s, i).spots.find(p => Rules.blocker(p.level, s, j) < 0);
                        if (spot)
                            return {i, j, way: spot.way, turned: document.querySelector(`.veh[data-i="${i}"]`)._p[2] !== V[i].a * 45};
                    }
            });
            assert.ok(plan, 'this level has such a pair');
            assert.equal(plan.turned, device !== DESKTOP);
            await tab.evaluate(KEY => {                          // as if 2 moves had been useful already
                const save = JSON.parse(localStorage.getItem(KEY));
                save.game.s.room = {moves: [], used: 2};
                localStorage.setItem(KEY, JSON.stringify(save));
            }, KEY);
            await reload(tab);
            await click(tab, '#valet');
            await click(tab, `.veh[data-i="${plan.i}"]`);
            await click(tab, `.spot[data-way="${plan.way}"]`);
            assert.equal(await coins(tab), 480);
            assert.equal((await saved(tab)).game.s.feats.room, undefined, 'of no use yet');
            await tab.waitForTimeout(REPAINT);
            await reload(tab);
            await click(tab, `.veh[data-i="${plan.j}"]`);
            const {s} = (await saved(tab)).game;
            assert.deepEqual([s.out[plan.j], s.room.used, s.feats.room], [1, 3, 1]);
            assert.match(await said(tab), /Room to maneuver! Now win/);
            assert.deepEqual(tab.errors, []);
            await tab.context().close();
        }
        return open({n: 7});
    },

    async 'a repainted vehicle looks just like one drawn in its new color'() {
        const tab = await open({n: 11, coins: 500});
        const looks = () => tab.evaluate(() => [...document.querySelectorAll('.veh')].map(g => [g.dataset.i, g.getAttribute('aria-label'), ...['.paint', '.roof', '.arrow'].flatMap(q => [...g.querySelectorAll(q)].map(e => ['fill', 'fill-opacity', 'stroke'].map(a => e.getAttribute(a)).join()))].join(' ')).sort());
        const before = await looks();
        await use(tab, 'shuffle');
        await tab.waitForTimeout(REPAINT);
        const painted = await looks();
        assert.notDeepEqual(painted, before);
        await reload(tab);
        assert.deepEqual(painted, await looks());
        assert.deepEqual(tab.errors, []);
        return tab;
    },

    async 'everyone from the level parades around the box after a win, until the next level or the end of the game'() {
        const party = tab => tab.evaluate(() => [...document.querySelectorAll('#party > g')].map(g => g.getAttribute('transform')));
        const won = async device => {
            const tab = await open({n: 1}, {device});
            await rush(tab, 'win');
            await tab.waitForSelector('#go', {timeout: END_WAIT});
            await tab.waitForTimeout(1500);                     // until all are there
            return tab;
        };
        const tab = await won();
        const [wanted, shown] = await tab.evaluate(() => {
            const level = Rules.makeLevel(1, 0, 5);
            const s = Rules.start(level);
            const log = [];
            Rules.solve(level, s).moves.forEach(i => Rules.send(level, s, i, log));
            const colors = log.filter(l => l.t === 'leave').flatMap(l => Array(Rules.SEATS[level.vehicles[l.v].len]).fill(level.colors[l.v]));
            const fills = [...document.querySelectorAll('#party > g')].map(g => g.querySelectorAll('g > circle')[1].getAttribute('fill'));
            return [colors.map(c => colors.indexOf(c)), fills.map(f => fills.indexOf(f))];
        });
        assert.deepEqual(shown, wanted, 'by vehicle, in the order they left');

        const half = await open({n: 1});
        const send = (from, to) => half.evaluate(([from, to]) => {
            const level = Rules.makeLevel(1, 0, 5);
            Rules.solve(level, Rules.start(level)).moves.slice(from, to).forEach(i => document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true})));
        }, [from, to]);
        await send(0, 6);
        await reload(half);
        assert.ok((await saved(half)).game.s.left.length > 0);
        await send(6);
        await half.waitForSelector('#go', {timeout: END_WAIT});
        const fills = await half.evaluate(() => [...document.querySelectorAll('#party > g')].map(g => g.querySelectorAll('g > circle')[1].getAttribute('fill')));
        assert.deepEqual(fills.map(f => fills.indexOf(f)), wanted, 'also after a reload');
        assert.deepEqual(half.errors, []);
        await half.context().close();
        const before = await party(tab);
        assert.ok(before.every(t => /scale\((0\.8|0\.9|1)/.test(t)), 'all in sight');
        const clear = await tab.evaluate(() => {
            const GRAZE = 4;        // px: the corner of the square around a hopping rider reaches 2 px over the box for a few frames
            const box = document.querySelector('#box').getBoundingClientRect();
            return [...document.querySelectorAll('#party > g')].every(g => {
                const r = g.getBoundingClientRect();
                return r.right < box.left + GRAZE || r.left > box.right - GRAZE || r.bottom < box.top + GRAZE || r.top > box.bottom - GRAZE;
            });
        });
        assert.ok(clear, 'no one is behind the box');
        await tab.waitForTimeout(300);
        assert.notDeepEqual(await party(tab), before, 'they move');
        const controls = () => tab.evaluate(() => [document.querySelector('#pad').style.cssText,
            ...[...document.querySelectorAll('aside > button')].filter(b => b.disabled).map(b => b.id)]);
        const calmly = await controls();
        await tab.click('#fast');
        await tab.click('#sound');
        assert.deepEqual(await controls(), calmly, 'the speed and sound buttons leave the van marker and the power-ups alone');
        await tab.click('#go');
        assert.equal((await party(tab)).length, 0);
        assert.ok(await tab.isVisible('#cars .veh'));

        const phone = await won(PHONE);
        await phone.setViewportSize({width: 664, height: 390});       // turning it draws the board again
        await phone.waitForTimeout(300);
        assert.equal((await party(phone)).length, wanted.length);
        assert.ok(!await phone.isVisible('#cars .veh'), 'the lot stays empty');
        await click(phone, '#end');
        await click(phone, '#ey');
        assert.equal((await party(phone)).length, 0);

        const still = await won({...DESKTOP, reducedMotion: 'reduce'});
        const there = await party(still);
        await still.waitForTimeout(300);
        assert.deepEqual(await party(still), there, 'no motion when less is preferred');
        assert.equal(there.length, wanted.length);
        assert.deepEqual([...tab.errors, ...phone.errors, ...still.errors], []);
        await phone.context().close();
        await still.context().close();
        return tab;
    },

    async 'Leap of faith is announced when the deck lifts, pays on a win, and needs no Peek or restart'() {
        const ach = {pair: 1, triple: 1, convoy: 1, early: 1, first: 1, last: 1};
        const NAME = /Leap of faith/;
        const start = () => open({n: 4, name: 'Cogswell Theater', coins: 100, ach});
        // Random play finds a way to clear the deck with one space left and the only match under it, that can still be won.
        const go = tab => tab.evaluate(() => {
            const level = Rules.makeLevel(4, Rules.seedOf('Cogswell Theater'), 5);
            const r = Rules.rng(1);
            const click = i => document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true}));
            for (let k = 0; k < 20000; k++) {
                const s = Rules.start(level);
                const path = [];
                while (!Rules.won(level, s) && !Rules.stuck(level, s)) {
                    const free = Rules.freeList(level, s);
                    const i = free[Math.floor(r() * free.length)];
                    const up = level.vehicles[i].up;
                    Rules.send(level, s, i);
                    path.push(i);
                    if (up >= 0 && !Rules.deckBusy(level, s, up)) {
                        const rest = Rules.isRescue(level, s, up) && Rules.solve(level, s, 3000).moves;
                        if (rest) {
                            path.forEach(click);
                            window.finish = () => rest.forEach(click);
                            return true;
                        }
                        break;
                    }
                }
            }
            return false;
        });
        const pills = tab => tab.evaluate(() => document.querySelector('#say').textContent);
        const tab = await start();
        await tab.evaluate(() => {                   // the deck is there for less than a second while it lifts, so note it when the message comes
            new MutationObserver(() => {
                if (/Leap of faith/.test(document.querySelector('#say').textContent))
                    window.told ??= document.querySelector('.deck:not(.gone)') ? 'too early' : 'deck lifted';
            }).observe(document.querySelector('#say'), {childList: true, subtree: true});
        });
        assert.ok(await go(tab), 'this level has a way to do it');
        assert.equal((await saved(tab)).game.s.feats.leap, 1);
        assert.doesNotMatch(await pills(tab), NAME);
        await tab.waitForFunction(() => window.told, null, {timeout: END_WAIT});
        assert.equal(await tab.evaluate(() => window.told), 'deck lifted');
        assert.equal(await coins(tab), 100);
        await tab.evaluate(() => window.finish());
        await tab.waitForSelector('#go', {timeout: END_WAIT});
        assert.match(await tab.textContent('#box'), /Leap of faith\+50/);

        const seen = await start();
        await seen.click('#peek');
        await seen.click('#peek');                   // turned off again, but it was bought
        assert.ok(await go(seen));
        assert.equal((await saved(seen)).game.s.feats.leap, undefined);

        const again = await start();
        assert.ok(await go(again));
        await again.click('#restart');
        await again.click('#cy');
        await reload(again);
        assert.ok(await go(again));
        assert.equal((await saved(again)).game.s.feats.leap, undefined);
        assert.deepEqual([...tab.errors, ...seen.errors, ...again.errors], []);
        await seen.context().close();
        await again.context().close();
        return tab;
    },

    async 'Smooth operator counts levels from 4 on, and dropped achievements no longer count'() {
        const runs = [[3, false, 0], [5, true, 5]].map(async ([n, want, run]) => {
            const tab = await open({n, run: 4, ach: {open: 1, spare: 1}});
            assert.match(await tab.textContent('#achn'), /^0 of 20/);
            await rush(tab, 'win');
            await tab.waitForSelector('#go', {timeout: END_WAIT});
            assert.equal((await tab.textContent('#box')).includes('Smooth operator'), want, `level ${n}`);
            assert.equal((await saved(tab)).run, run);
            return tab;
        });
        return (await Promise.all(runs))[0];
    },

    // The end of a level is normally noticed when the last animation finishes. These cut that animation short.
    async 'a win survives a reload during the last animation, and pays once'() {
        const tab = await open({n: 2});
        await rush(tab, 'win');
        const before = await coins(tab);
        await reload(tab);
        await tab.waitForSelector('#go', {timeout: 3000});
        const paid = await coins(tab);
        assert.ok(paid >= before + 24);
        await reload(tab);
        assert.equal(await tab.textContent('#lv'), 'Level 3');
        assert.equal(await coins(tab), paid);
        return tab;
    },

    async 'a paid space takes a second click, and a double-click is not one'() {
        const tab = await open({n: 6, mode: 'hard', coins: 200, run: 3, ach: {pair: 1}});
        const veh = i => `.veh[data-i="${i}"]`;
        const free = async () => {        // the ones no one in front is waiting for, so they stay in their space
            const {s} = (await saved(tab)).game;
            return tab.evaluate(s => {
                const level = Rules.makeLevel(6, 0, 4, 2);
                return Rules.freeList(level, s).filter(i => s.colors[i] !== level.queue[s.q]);
            }, s);
        };
        assert.equal(await tab.locator('.fee').count(), 2);
        await rush(tab, 'jam');
        assert.equal(await coins(tab), 200);
        for (const left of [140, 55]) {              // 60 for the first paid space, 85 for the second
            const [i, j] = await free();
            const before = await coins(tab);
            await click(tab, veh(i));
            await click(tab, veh(i));
            assert.equal(await coins(tab), before, 'double-click');
            assert.match(await said(tab), new RegExp(`costs ${before - left} coins`));
            await tab.waitForTimeout(600);
            await click(tab, veh(j));                // another vehicle asks again
            assert.equal(await coins(tab), before, 'another vehicle');
            await tab.waitForTimeout(600);
            await click(tab, veh(j));
            assert.equal(await coins(tab), left);
            assert.equal(await tab.locator('.asked').count(), 0);
        }
        assert.equal((await saved(tab)).spoiled, true);
        await tab.waitForSelector('#sr', {timeout: END_WAIT});       // all 6 are taken
        assert.match(await tab.textContent('#box'), /Every space is taken/);
        return tab;
    },

    async 'spending the coins for the next space on something else is gridlock'() {
        const tab = await open({n: 11, coins: 60, ach: {pair: 1}});
        await rush(tab, 'jam');
        await tab.waitForFunction(() => document.querySelector('#say').textContent.includes('The next one costs 60'), null, {timeout: END_WAIT});
        assert.ok(await tab.isHidden('#over'));
        await tab.click('#peek');
        await tab.waitForSelector('#sr', {timeout: 3000});
        assert.match(await tab.textContent('#box'), /The next space costs 60 coins/);
        return tab;
    },

    async 'Reverse backs a blocked vehicle out and into a space, and only one with a clear way behind it'() {
        const tab = await open({n: 8});
        const kinds = await tab.evaluate(() => {
            const level = Rules.makeLevel(8, 0, 5);
            const flipped = Rules.backwards(level);
            const s = Rules.start(level);
            const all = level.vehicles.map((_, i) => i).filter(i => level.vehicles[i].under < 0);
            const stuck = all.filter(i => Rules.blocker(level, s, i) >= 0);
            return {
                can: stuck.filter(i => Rules.canBack(flipped, s, i)),
                cannot: stuck.find(i => !flipped.vehicles[i].boxed && !Rules.canBack(flipped, s, i)),
                free: all.find(i => Rules.blocker(level, s, i) < 0),
                a: level.vehicles.map(v => v.a * 45)
            };
        });
        const beam = () => tab.evaluate(() => document.querySelector('#lane g, #lane2 g')?.getAttribute('transform').match(/rotate\((-?\d+)/)[1]);
        const pose = i => tab.evaluate(i => document.querySelector(`.veh[data-i="${i}"]`)._p.slice(0, 3), i);
        const [i] = kinds.can;
        const veh = `.veh[data-i="${i}"]`;
        await tab.click('#reverse');
        assert.deepEqual(await tab.locator('.veh.can').evaluateAll(gs => gs.map(g => +g.dataset.i).sort((a, b) => a - b)), kinds.can);
        await tab.locator(veh).dispatchEvent('focusin');
        assert.equal(Number(await beam()) % 360, (kinds.a[i] + 180) % 360, 'the path shows behind it');

        await click(tab, `.veh[data-i="${kinds.free}"]`);
        assert.match(await said(tab), /can drive out by itself/);
        await click(tab, `.veh[data-i="${kinds.cannot}"]`);
        await tab.waitForTimeout(500);
        assert.equal(await coins(tab), 500, 'neither costs anything');
        assert.ok(!(await saved(tab)).game.s.out[kinds.cannot]);

        const from = await pose(i);
        await tab.evaluate(i => {                    // where it is in every frame
            const g = document.querySelector(`.veh[data-i="${i}"]`);
            window.path = [];
            const look = () => {
                window.path.push(g._p.slice(0, 3));
                if (window.path.length < 200)
                    requestAnimationFrame(look);
            };
            look();
        }, i);
        await click(tab, veh);
        assert.equal(await coins(tab), 470);
        await tab.waitForTimeout(600);
        const path = await tab.evaluate(() => window.path);
        const first = path.find(p => Math.hypot(p[0] - from[0], p[1] - from[1]) > 1);
        const a = first[2] * Math.PI / 180;          // a busy computer skips frames, so it may be turning already
        assert.ok((first[0] - from[0]) * Math.cos(a) + (first[1] - from[1]) * Math.sin(a) < 0, 'it moves backward');
        assert.ok((await saved(tab)).game.s.out[i]);
        assert.equal(await tab.textContent('#reverse .price'), '40');
        await tab.waitForTimeout(3000);
        const end = await pose(i);
        await reload(tab);                           // drawn from the rules: it has to be where the animation left it
        const drawn = await pose(i);
        assert.ok(Math.hypot(end[0] - drawn[0], end[1] - drawn[1]) < 1, 'parked in its space');
        assert.equal((await saved(tab)).game.uses.reverse, 1);
        assert.deepEqual(tab.errors, []);

        const paid = await open({n: 11, coins: 90, ach: {pair: 1}});
        await rush(paid, 'jam');
        await click(paid, '#reverse');
        const other = `.veh[data-i="${await paid.locator('.veh.can').first().getAttribute('data-i')}"]`;
        await click(paid, other);
        assert.match(await said(paid), /Reversing and the space cost 90 coins/);
        assert.equal(await coins(paid), 90);
        await paid.waitForTimeout(600);
        await click(paid, other);
        assert.equal((await saved(paid)).coins, 0);
        assert.deepEqual(paid.errors, []);
        await paid.context().close();
        return tab;
    },

    async 'an airlift to a paid space charges for both'() {
        const tab = await open({n: 11, coins: 110, ach: {pair: 1}});
        await rush(tab, 'jam');
        await tab.click('#lift');
        const i = await tab.locator('.veh.can').first().getAttribute('data-i');
        await click(tab, `.veh[data-i="${i}"]`);
        assert.match(await said(tab), /cost 110 coins/);
        assert.equal(await coins(tab), 110);
        await tab.waitForTimeout(600);
        await click(tab, `.veh[data-i="${i}"]`);
        assert.equal((await saved(tab)).coins, 0);
        return tab;
    },

    async 'a game saved with a pop-up space carries over'() {
        for (const [temp, want, coin] of [[null, null, 150], [0, null, 100], [undefined, null, 100]]) {
            const tab = await open({n: 6, coins: 100});
            await tab.evaluate(([KEY, temp]) => {
                const save = JSON.parse(localStorage.getItem(KEY));
                const {s} = save.game;
                s.bays = Array(5).fill(null);
                s.temp = temp === undefined ? -1 : s.bays.push(temp) - 1;
                localStorage.setItem(KEY, JSON.stringify(save));
            }, [KEY, temp]);
            await reload(tab);
            const {coins, game} = await saved(tab);
            assert.equal(coins, coin);
            assert.deepEqual(game.s.bays, Array(6).fill(want));
            assert.ok(!('temp' in game.s));
            assert.deepEqual(tab.errors, []);
            await tab.context().close();
        }
        return open({n: 6});
    },

    async 'a win survives a change of screen size, with or without a box open'() {
        let tab;
        for (const box of [false, true]) {
            tab = await open({n: 2}, {device: {viewport: {width: 500, height: 760}}});
            await rush(tab, 'win');
            if (box)
                await click(tab, '#achs');
            await tab.setViewportSize(DESKTOP.viewport);
            if (box)
                await tab.click('#ak');
            await tab.waitForSelector('#go', {timeout: 3000});
        }
        return tab;
    },

    async 'gridlock offers a way on, also after a reload'() {
        const tab = await open({n: 6, coins: 49, ach: {pair: 1}});
        await rush(tab, 'jam');
        await reload(tab);
        await tab.waitForSelector('#sr', {timeout: 3000});
        const before = await coins(tab);
        await tab.click('#sr');
        assert.equal(await coins(tab), before);
        assert.equal((await saved(tab)).restarts, 1);
        assert.ok(await tab.isHidden('#over'));
        return tab;
    },

    async 'gridlock in level 1 offers no power-up the player has not met'() {
        const tab = await open({n: 1});           // and no paid space yet, whatever the coins
        await rush(tab, 'jam');
        await tab.waitForSelector('#sr', {timeout: END_WAIT});
        assert.equal(await tab.locator('#sh').count(), 0);
        return tab;
    },

    async 'the Gridlock box ignores a stray click and Enter, and leaves the lot in view'() {
        let tab;
        for (const device of [DESKTOP, PHONE]) {
            tab = await open({n: 8, coins: 45, ach: {pair: 1}}, {device});
            // Timed in the page, because a busy computer can take longer than the half second to answer from here.
            await tab.evaluate(() => {
                const t0 = () => {
                    const b = document.querySelector('#sr');
                    if (!b)
                        return requestAnimationFrame(t0);
                    const start = performance.now();
                    const hits = [];
                    const look = () => {
                        const r = b.getBoundingClientRect();
                        const t = performance.now() - start;
                        hits.push([t, Boolean(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button'))]);
                        if (t < 900)
                            requestAnimationFrame(look);
                        else
                            window.hits = hits;
                    };
                    look();
                };
                t0();
            });
            await rush(tab, 'jam');
            const before = await coins(tab);
            await tab.waitForFunction(() => window.hits, null, {timeout: END_WAIT});
            const hits = await tab.evaluate(() => window.hits);
            const soon = hits.filter(([t]) => t < 400);
            assert.ok(soon.length > 0 && soon.every(([, hit]) => !hit), 'a click right after it opens');
            assert.ok(hits.at(-1)[1], 'a click later on');
            await tab.keyboard.press('Enter');
            assert.equal(await coins(tab), before);
            const covered = await tab.evaluate(() => {
                const lot = document.querySelector('#scene rect[fill="var(--lot)"]').getBoundingClientRect();
                const box = document.querySelector('#box').getBoundingClientRect();
                return Math.max(0, box.bottom - lot.top) / lot.height;
            });
            assert.ok(covered < (device === DESKTOP ? .01 : .35), `covers ${Math.round(covered * 100)}% of the lot`);
            await tab.click('#se');         // ends the game without asking
            assert.ok(await tab.isVisible('#nf'));
            assert.ok((await saved(tab)).ended);
            await tab.keyboard.press('Escape');
            assert.ok(await tab.isVisible('#nf'), 'no way back to the Gridlock box');
            assert.deepEqual(tab.errors, []);
        }
        return tab;
    },

    async 'counting achievements say how far along they are'() {
        const tab = await open({n: 6, bus: 12, ppl: 640, run: 3});
        await tab.click('#achs');
        const text = await tab.textContent('#ach');
        for (const part of ['Fill 25 buses (12 so far)', 'Board 1,000 passengers (640 so far)', 'or power-ups (3 so far)'])
            assert.ok(text.includes(part), part);
        await tab.keyboard.press('Escape');
        assert.ok(await tab.isHidden('#over'));
        return tab;
    },

    async 'the achievements open over Gridlock and between games, and lead back'() {
        const jam = await open({n: 6, coins: 49, ach: {pair: 1}});
        await rush(jam, 'jam');
        await jam.waitForSelector('#sr', {timeout: END_WAIT});
        await jam.click('#achs');
        assert.equal(await jam.locator('#ach li').count(), 20);
        await jam.click('#ak');
        assert.ok(await jam.isVisible('#sr'));
        assert.deepEqual(jam.errors, []);

        const tab = await open();                // the first visit starts at the new game form
        await tab.click('#achs');
        await tab.click('#ak');
        await tab.click('#nf .big');
        assert.ok(await tab.isHidden('#over'));
        return tab;
    },

    async 'nothing that cannot help is sold once every space is taken'() {
        const tab = await open({n: 11, coins: 49, ach: {pair: 1}});
        await rush(tab, 'jam');
        const before = await coins(tab);
        for (const id of ['swap', 'lift', 'reverse', 'valet', 'shuffle']) {
            await click(tab, `#${id}`);
            assert.equal(await tab.locator('.veh.can').count(), 0, id);
        }
        assert.equal(await coins(tab), before);
        return tab;
    },

    async 'a vehicle that would have to drive under a deck stays, and the deck says so'() {
        const tab = await open({n: 4});
        const i = await tab.evaluate(() => {
            const level = Rules.makeLevel(4, 0, 5);
            const s = Rules.start(level);
            const V = level.vehicles;
            return V.findIndex((v, i) => v.up < 0 && v.under < 0 && V[Rules.blocker(level, s, i)]?.up >= 0);
        });
        assert.ok(i >= 0, 'this level has one');
        await click(tab, `.veh[data-i="${i}"]`);
        assert.match(await said(tab), /can’t drive under the deck/);
        assert.equal(await tab.locator('.deck.flash').count(), 1);
        assert.equal((await saved(tab)).game.s.out[i], 0);
        await tab.locator(`.veh[data-i="${i}"]`).focus();
        assert.equal(await tab.locator('.deck.blk').count(), 1);
        return tab;
    },

    async 'Daily fills in a venue named for the date, and starts nothing by itself'() {
        const LATE = '2027-01-05T23:30:00-05:00';     // already the 6th in UTC, so this also checks that the player's own day counts
        const tab = await open({n: 4}, {device: {...DESKTOP, timezoneId: 'America/New_York'}});
        await tab.clock.setFixedTime(new Date(LATE));
        await tab.click('#end');
        await tab.click('#ey');
        await tab.check('#m-easy', {force: true});
        await tab.click('#nd');
        assert.equal(await tab.inputValue('#nn'), 'Daily 2027-01-05');
        assert.ok(await tab.isVisible('#nf'));
        await tab.click('#nf .big');
        const {name, mode, n} = await saved(tab);
        assert.deepEqual([name, mode, n], ['Daily 2027-01-05', 'easy', 1]);
        return tab;
    },

    async 'ending a game puts it on the board'() {
        const tab = await open({n: 4, coins: 77, ppl: 50});
        await tab.click('#end');
        await tab.click('#ey');
        const [score] = await tab.evaluate(BOARD => JSON.parse(localStorage.getItem(BOARD)), BOARD);
        assert.deepEqual([score.name, score.level, score.coins], ['First game', 4, 77]);
        assert.ok(await tab.isVisible('#nf'));
        assert.ok(await tab.isDisabled('#end'));

        // The End game button does the same, also over the Gridlock box.
        const jam = await open({n: 1});
        await rush(jam, 'jam');
        await jam.waitForSelector('#sr', {timeout: END_WAIT});
        await jam.click('#end');
        await jam.click('#en');
        assert.ok(await jam.isVisible('#sr'));
        assert.equal(await jam.evaluate(() => document.querySelector('#box').classList.contains('jam')), true);
        await jam.click('#end');
        await jam.click('#ey');
        assert.ok(await jam.isVisible('#nf'));
        assert.deepEqual(jam.errors, []);
        return tab;
    },

    async 'the high scores list has room for five, whatever the filter shows'() {
        const count = {easy: 7, medium: 2, hard: 0};
        const scores = Object.entries(count).flatMap(([mode, n]) => Array.from({length: n}, (_, i) => ({date: i + 1, name: 'Lake Hotel', mode, level: 9, restarts: 0, ppl: 90, coins: 5})));
        for (const device of [{viewport: {width: 1200, height: 900}}, DESKTOP, PHONE]) {
            const tab = await open({n: 6, ended: 99}, {scores, device});
            const sizes = [];
            for (const mode of ['all', 'easy', 'medium', 'hard']) {
                await tab.selectOption('#only', mode);
                sizes.push(await tab.evaluate(() => {
                    const list = document.querySelector('.scores');
                    const row = list.querySelector('tbody tr')?.offsetHeight;
                    const head = list.querySelector('thead')?.offsetHeight;
                    return {box: document.querySelector('#box').offsetHeight, scrolls: list.scrollHeight > list.clientHeight, five: row ? (list.clientHeight - head) / row : null};
                }));
            }
            assert.equal(new Set(sizes.map(s => s.box)).size, 1, JSON.stringify(sizes));
            assert.ok(sizes[1].scrolls && !sizes[2].scrolls && !sizes[3].scrolls);
            if (device.viewport.height === 900)
                assert.equal(sizes[1].five, 5);
            await tab.context().close();
        }
        return open({n: 6});
    },

    async 'the high scores filter leaves the next game alone, and the heading row fits on a phone'() {
        const scores = ['easy', 'medium', 'hard'].map((mode, i) => ({date: i + 1, name: `Venue ${i}`, mode, level: 9 - i, restarts: 0, ppl: 90, coins: 5}));
        const end = async (width, saves) => {
            const tab = await open({n: 6, ppl: 500, ...saves}, {scores, device: width < 500 ? {...PHONE, viewport: {width, height: 664}} : DESKTOP});
            await click(tab, '#end');
            await click(tab, '#ey');
            return tab;
        };
        const tab = await end(1000);
        const size = q => tab.evaluate(q => getComputedStyle(document.querySelector(q)).fontSize, q);
        assert.equal(await tab.textContent('#nf h2'), 'Next game');
        assert.equal(await size('#nf h2'), await size('#bt'));
        assert.equal(await tab.evaluate(() => document.activeElement.textContent), 'Start new game');
        await tab.fill('#nn', 'My venue');
        await tab.selectOption('#only', 'hard');
        assert.equal(await tab.locator('#box tbody tr').count(), 1);
        assert.equal(await tab.inputValue('#only'), 'hard');
        assert.ok(await tab.isChecked('#m-medium'), 'the next game keeps its difficulty');
        assert.equal(await tab.inputValue('#nn'), 'My venue');
        await tab.selectOption('#only', 'all');
        assert.equal(await tab.locator('#box tbody tr').count(), 4);
        for (const width of [390, 360, 320]) {
            for (const n of [6, 8, 12]) {            // an ordinary score, the best on Medium, and the best of all
                const small = await end(width, {n, max: n});
                const bad = await small.evaluate(() => {
                    const range = document.createRange();
                    const rect = q => document.querySelector(q).getBoundingClientRect();
                    range.selectNodeContents(document.querySelector('#bt'));
                    const h = range.getBoundingClientRect();
                    const only = rect('#only');       // the controls may be beside the title or below it
                    return h.right > only.left && h.bottom > only.top || rect('#share').right > rect('.head').right + .5 || rect('#share').top !== only.top;
                });
                assert.ok(!bad, `${await small.textContent('#bt')} at ${width}`);
                assert.ok(await small.evaluate(() => new Set([...document.querySelectorAll('#box h2')].map(h => getComputedStyle(h).fontSize)).size === 1), `headings alike at ${width}`);
                await small.context().close();
            }
        }
        assert.deepEqual(tab.errors, []);
        return tab;
    },

    async 'stats add up finished games, power-ups and achievements, and can be reset'() {
        const kept = tab => tab.evaluate(() => JSON.parse(localStorage.getItem('loading-zone-stats')));
        const table = tab => tab.evaluate(() => [...document.querySelectorAll('.stats tbody tr')].map(r => [...r.cells].map(c => c.textContent).join(' ')));
        const tallies = tab => tab.evaluate(() => Object.fromEntries([...document.querySelectorAll('.tally li')].map(l => [l.children[0].textContent, l.children[1].textContent])));
        const tab = await open({n: 11, ppl: 1000, restarts: 3});
        await use(tab, 'valet');
        await tab.waitForTimeout(REPAINT);
        await tab.click('#restart');                            // gives it back, so it doesn't count
        await tab.click('#cy');
        await use(tab, 'valet');
        await tab.waitForTimeout(REPAINT);
        await use(tab, 'valet');
        await reload(tab);                                      // the uses of an unfinished level are kept
        assert.deepEqual((await kept(tab)).used, {});
        await tab.click('#end');
        await tab.click('#ey');
        assert.deepEqual((await kept(tab)).used, {valet: 2});
        assert.deepEqual((await kept(tab)).modes, {medium: {games: 1, levels: 11, ppl: 1000, restarts: 4, topLevel: 11}});

        // A second game, on the same difficulty. Its achievement counts when it is paid.
        await tab.evaluate(KEY => localStorage.setItem(KEY, JSON.stringify({...JSON.parse(localStorage.getItem(KEY)), name: 'First game', n: 1, max: 1, ended: 0, ppl: 0, restarts: 1, ach: {ten: 1}, game: null, start: null})), KEY);
        await reload(tab);
        await rush(tab, 'win');
        await tab.waitForSelector('#go', {timeout: END_WAIT});
        const {ach, ppl} = await saved(tab);
        delete ach.ten;
        assert.deepEqual((await kept(tab)).ach, ach);
        await tab.click('#go');
        await tab.click('#end');
        await tab.click('#ey');
        await tab.fill('#nn', 'My venue');
        await tab.check('#m-hard', {force: true});
        await tab.click('#stats');
        const sum = (1000 + ppl).toLocaleString('en-US');
        assert.deepEqual(await table(tab), ['Games 0 2 0', 'Average level – 6.5 –', 'Best level – 11 –', `Riders – ${sum} –`, 'Restarts – 5 –']);
        const shown = await tallies(tab);
        assert.equal(Object.keys(shown).length, 7 + 1 + 20);
        assert.deepEqual([shown.Valet, shown.Airlift, shown['Head dispatcher']], ['2', '0', '0']);

        await tab.click('#sk');                                 // the form is as it was
        assert.equal(await tab.inputValue('#nn'), 'My venue');
        assert.ok(await tab.isChecked('#m-hard'));
        await tab.click('#stats');
        await tab.click('#sx');
        await tab.click('#xn');
        assert.equal((await table(tab))[0], 'Games 0 2 0', 'kept');
        await tab.click('#sx');
        await tab.click('#xy');
        assert.equal((await table(tab))[0], 'Games 0 0 0');
        const {since, ...rest} = await kept(tab);
        assert.deepEqual(rest, {modes: {}, used: {}, ach: {}});
        assert.ok(Math.abs(Date.now() - since) < 60000);
        await tab.click('#sk');
        assert.equal(await tab.locator('#box tbody tr').count(), 2, 'the high scores stay');
        assert.equal(await tab.inputValue('#nn'), 'My venue');
        await tab.click('#nf .big');
        await tab.waitForSelector('#nf', {state: 'hidden'});

        const park = await open({n: 4});                        // fill the free spaces, then pay for one
        await rush(park, 'jam');
        const free = await park.evaluate(KEY => {
            const {s} = JSON.parse(localStorage.getItem(KEY)).game;
            const level = Rules.makeLevel(4, 0, 5);
            return s.bays.slice(0, 5).every(Boolean) ? Rules.freeList(level, s)[0] : -1;
        }, KEY);
        assert.ok(free >= 0);
        await click(park, `.veh[data-i="${free}"]`);
        await park.waitForTimeout(700);                         // a second click counts only after half a second
        await click(park, `.veh[data-i="${free}"]`);
        assert.equal(await coins(park), 500 - 60);
        await click(park, '#end');
        await click(park, '#ey');
        await park.click('#stats');
        assert.equal((await tallies(park))['Paid space'], '1');
        assert.deepEqual(park.errors, []);
        await park.context().close();

        const small = await open({n: 6, ended: 1}, {device: {...PHONE, viewport: {width: 320, height: 568}}, scores: [{date: 1, name: 'A', mode: 'easy', level: 6, ppl: 9}]});
        await small.evaluate(() => {
            const m = {games: 1234, levels: 15000, ppl: 2999999, topLevel: 40};
            localStorage.setItem('loading-zone-stats', JSON.stringify({since: 1, modes: {easy: m, medium: m, hard: m}}));
        });
        await reload(small);
        await small.click('#stats');
        assert.ok(await small.evaluate(() => [document.querySelector('#box'), document.querySelector('#box .scroll')].every(e => e.scrollWidth <= e.clientWidth)), 'fits a small phone');
        assert.deepEqual([...tab.errors, ...small.errors], []);
        await small.context().close();
        return tab;
    },

    async 'a new best is announced for a moment over the high scores, and the heading stays the same'() {
        const scores = [['medium', 5], ['easy', 9]].map(([mode, level], i) => ({date: i + 1, name: 'A', mode, level, restarts: 0, ppl: 9, coins: 5}));
        let tab;
        for (const [n, want] of [[4, ''], [6, 'New best on Medium!'], [10, 'New high score!']]) {
            await tab?.context().close();
            tab = await open({n, ppl: 500}, {scores});
            await click(tab, '#end');
            await click(tab, '#ey');
            assert.equal(await tab.textContent('#best'), want);
            assert.equal(await tab.textContent('#bt'), 'High scores');
            assert.ok(await tab.evaluate(() => document.querySelector('#share').getBoundingClientRect().top < document.querySelector('#bt').getBoundingClientRect().bottom), 'one row');
        }
        await tab.selectOption('#only', 'easy');                 // doesn't wait for the message
        await tab.waitForFunction(() => !document.querySelector('#best').textContent, null, {timeout: 5000});
        await tab.selectOption('#only', 'all');
        assert.equal(await tab.textContent('#best'), '', 'once only');
        await reload(tab);
        assert.equal(await tab.textContent('#best'), '');
        assert.deepEqual(tab.errors, []);
        return tab;
    },

    async 'the high scores graph the coins over the moves, without the attempts that a restart took back'() {
        const begun = {n: 1, max: 1, most: 999, coins: 300, moves: 0, trail: [[0, 300]], start: null};
        const tab = await open({...begun, n: 7, max: 7, ach: {pair: 1}});
        const trail = async () => (await saved(tab)).trail;
        await tab.click('#hold');
        await use(tab, 'swap');
        assert.deepEqual(await trail(), [[0, 300], [1, 250], [2, 200]], 'two in a row are two moves');
        await tab.waitForTimeout(REPAINT);
        await use(tab, 'lift');
        assert.deepEqual((await trail()).at(-1), [3, 150], 'an airlift and its vehicle are one move');
        await tab.click('#restart');
        await tab.click('#cy');
        assert.deepEqual(await trail(), [[0, 300]]);
        assert.equal((await saved(tab)).moves, 0);

        await rush(tab, 'win');
        await tab.waitForSelector('#go', {timeout: END_WAIT});
        const {coins: won, ach, moves, trail: [, pay, ...rest]} = await saved(tab);
        assert.deepEqual(rest, []);
        assert.deepEqual(pay, [await tab.evaluate(() => Rules.makeLevel(7, 0, 5).vehicles.length), won, Object.keys(ach).length - 1]);
        assert.equal(moves, pay[0]);
        await tab.click('#go');
        await tab.click('#hold');
        await tab.click('#end');
        await tab.click('#ey');
        const [score] = await tab.evaluate(BOARD => JSON.parse(localStorage.getItem(BOARD)), BOARD);
        assert.deepEqual(score.trail.map(t => t.slice(0, 2)), [[0, 300], [moves, won], [moves + 1, won - 50], [moves + 1, won - 50]]);
        assert.equal(await tab.locator('.mine .graph path').count(), 2, 'the line and the fill under it');
        assert.equal(await tab.locator('.mine .graph circle').count(), pay[2] ? 1 : 0);
        const title = await tab.getAttribute('.mine td:last-child', 'title');
        assert.match(title, new RegExp(`^Up to ${won} coins, ${won - 50} at the end, ${pay[2]} achievements?, [\\d,]+ riders$`));

        // A game that began before this was kept, and one that ended before.
        const old = await open({n: 3, trail: undefined, ppl: 90}, {scores: [{date: 1, name: 'A', mode: 'hard', level: 9, restarts: 0, ppl: 1234, coins: 5}]});
        await old.click('#hold');
        await old.click('#end');
        await old.click('#ey');
        assert.equal(await old.locator('tbody tr').count(), 2);
        assert.equal(await old.locator('.graph').count(), 0);
        assert.deepEqual(await old.locator('tbody td:last-child').allTextContents(), ['–', '–']);
        assert.equal(await old.getAttribute('tbody tr td:last-child', 'title'), '5 coins at the end, 1,234 riders');
        assert.deepEqual(old.errors, []);
        await old.context().close();
        return tab;
    },

    async 'Share copies the result of the game just finished'() {
        const other = {date: 1, name: 'Marlowe Arena', mode: 'hard', level: 9, restarts: 0, ppl: 90, coins: 5};
        const text = (level, riders) => `Where’s My Ride? 🚕\nFirst game (Medium)\n🚗🚐🚌 Level ${level}\n${riders}\nhttps://xangregg.github.io/wheres-my-ride/`;
        for (const [game, want] of [[{n: 4, ppl: 1234, restarts: 2}, text('4, 2 restarts', '🔴🔵🟡🟢 1,234 riders')], [{n: 9, ppl: 700, restarts: 1}, text('9, 1 restart', '🔴🔵🟡🟢🟣🌸⚪ 700 riders')],
            [{n: 4, ppl: 50, restarts: 0}, text('4', '🔴🔵🟡🟢 50 riders')], [{n: 4, ppl: 50, restarts: undefined, start: undefined}, text('4', '🔴🔵🟡🟢 50 riders')]])
            for (const api of [true, false]) {       // the clipboard API, and the older way for browsers that refuse it
                const tab = await open(game, {scores: [other]});
                await tab.evaluate(api => {
                    const writeText = async t => {
                        if (!api)
                            throw new Error('refused');
                        window.copied = t;
                    };
                    Object.defineProperty(navigator, 'clipboard', {value: {writeText}});
                    document.execCommand = () => {
                        window.copied = document.activeElement.value;
                        return true;
                    };
                }, api);
                await tab.click('#end');
                await tab.click('#ey');
                assert.notEqual(await tab.evaluate(() => document.activeElement.id), 'share');      // or Enter would copy
                await tab.selectOption('#only', 'hard');          // still this game, though the list doesn't show it
                await tab.click('#share');
                await tab.waitForFunction(() => document.querySelector('#share').textContent === 'Copied!');
                assert.equal(await tab.evaluate(() => window.copied), want);
                assert.equal(await tab.locator('#box textarea').count(), 0);
                assert.deepEqual(tab.errors, []);
                await tab.context().close();
            }
        const one = await open({n: 1}, {scores: [other]});       // only the colors that got a ride
        const [i, c, riders] = await one.evaluate(() => {
            const level = Rules.makeLevel(1, 0, 5);
            const s = Rules.start(level);
            const c = level.queue[0];
            const i = Rules.freeList(level, s).find(i => s.colors[i] === c);
            Rules.send(level, s, i);
            return [i, new Set(level.queue.slice(0, s.q)).size === 1 && c, s.q];
        });
        await click(one, `.veh[data-i="${i}"]`);
        await one.click('#end');
        await one.click('#ey');
        await one.evaluate(() => Object.defineProperty(navigator, 'clipboard', {value: {writeText: async t => window.copied = t}}));
        await one.click('#share');
        assert.equal(await one.evaluate(() => window.copied.split('\n')[3]), `${['🔴', '🔵', '🟡'][c]} ${riders} rider${riders === 1 ? '' : 's'}`);

        const tab = await open({n: 1}, {scores: [other]});       // nothing to share: no one got a ride
        await tab.click('#end');
        await tab.click('#ey');
        assert.equal(await tab.locator('#share').count(), 0);
        return tab;
    },

    async 'a game with no riders served stays off the board'() {
        const other = {date: 1, name: 'Marlowe Arena', mode: 'medium', level: 1, restarts: 0, ppl: 90, coins: 5};
        const listed = tab => tab.evaluate(BOARD => JSON.parse(localStorage.getItem(BOARD)).map(r => r.name), BOARD);
        const finish = async tab => {
            await tab.click('#end');
            await tab.click('#ey');
            assert.ok(await tab.isVisible('#nf'));
            assert.ok(await tab.isDisabled('#end'));
        };
        const first = await open({n: 1});            // with nothing on the board, it is still a new player's form
        await finish(first);
        assert.deepEqual(await listed(first), []);
        assert.equal(await first.textContent('#bt'), 'New game');
        assert.deepEqual(first.errors, []);

        const tab = await open({n: 1}, {scores: [other]});
        await finish(tab);
        assert.deepEqual(await listed(tab), ['Marlowe Arena']);
        assert.equal(await tab.textContent('#bt'), 'High scores');
        assert.equal(await tab.locator('#box .mine').count(), 0);
        await tab.click('#nf .big');                 // and the next game starts as usual
        await tab.waitForSelector('#nf', {state: 'hidden'});
        assert.equal((await saved(tab)).ended, 0);

        const some = await open({n: 1}, {scores: [other]});       // one ride is enough
        const i = await some.evaluate(() => {
            const level = Rules.makeLevel(1, 0, 5);
            const s = Rules.start(level);
            return Rules.freeList(level, s).find(i => s.colors[i] === level.queue[0]);
        });
        await click(some, `.veh[data-i="${i}"]`);
        assert.ok((await saved(some)).game.s.q > 0);
        await finish(some);
        assert.deepEqual(await listed(some), ['Marlowe Arena', 'First game']);
        return tab;
    },

    async 'phone: small buttons explain on the first tap and buy on the second'() {
        const tab = await open({n: 11}, {device: PHONE});
        const small = id => `#quick [data-for=${id}]`;
        for (const id of ['hold', 'peek', 'shuffle']) {
            const before = await coins(tab);
            const price = Number(await tab.textContent(`#${id} .price`));     // some go up once used
            await tab.tap(small(id));
            assert.equal(await coins(tab), before, id);
            assert.match(await said(tab), /Tap again/);
            await tab.tap(small(id));
            assert.equal(before - await coins(tab), price, id);
        }
        return tab;
    },

    async 'phone: the board is full width, the row is on screen, and nothing scrolls'() {
        let tab;
        for (const [width, height] of [[390, 664], [320, 568], [844, 390]]) {
            tab = await open({n: 11}, {device: {...PHONE, viewport: {width, height}}});
            const r = await tab.evaluate(() => {
                const board = document.querySelector('#scene').getBoundingClientRect();
                const row = document.querySelector('#quick').getBoundingClientRect();
                return {width: board.width, bottom: Math.max(row.bottom, board.bottom), page: document.documentElement.scrollWidth, tall: document.documentElement.scrollHeight};
            });
            if (width < height)
                assert.equal(r.width, width);
            assert.ok(r.bottom <= height + 1, `${width}x${height}: ends at ${r.bottom}`);
            assert.ok(r.page <= width, `${width}x${height}: ${r.page} wide`);
            assert.ok(r.tall <= height, `${width}x${height}: ${r.tall} tall`);
        }
        return tab;
    },

    async 'phone: the menu holds the other buttons, and closes on a choice or a tap outside'() {
        const tab = await open({n: 8}, {device: PHONE});
        const shown = () => tab.isVisible('#more-menu');
        assert.equal(await shown(), false);
        await tab.tap('#menu');
        for (const id of ['sound', 'fast', 'achs', 'restart', 'end', 'repo'])
            assert.ok(await tab.isVisible(`#${id}`), id);
        assert.equal(await tab.isVisible('#hold'), false);
        await tab.tap('#fast');                  // shows its new setting, so the menu stays
        assert.ok(await shown());
        assert.equal(await tab.textContent('#fast'), 'Speed 1×');
        await tab.tap('#gname');
        assert.equal(await shown(), false);
        await tab.tap('#menu');
        await tab.tap('#end');
        assert.equal(await shown(), false);
        assert.ok(await tab.isVisible('#ey'));
        return tab;
    },

    async 'phone: a small button that is off still says what it is'() {
        const tab = await open({n: 11, coins: 0}, {device: PHONE});
        await tab.locator('#quick [data-for=lift]').dispatchEvent('click');
        assert.match(await said(tab), /^Airlift: lift out a blocked vehicle\.$/);
        return tab;
    },

    async 'phone: the lot turns when that makes it bigger, and a valet move carries over to the other way around'() {
        const tab = await open({n: 11, coins: 100, fast: true}, {device: PHONE});
        const lot = () => tab.evaluate(() => {
            const b = document.querySelector('#scene rect[fill="var(--lot)"]').getBBox();
            return b.height > b.width ? 'tall' : 'wide';
        });
        assert.equal(await lot(), 'tall');
        const {i, way, to} = await tab.evaluate(() => {
            const level = Rules.makeLevel(11, 0, 5);
            const s = Rules.start(level);
            for (const i of level.vehicles.keys())
                if (level.vehicles[i].under < 0)
                    for (const p of Rules.valet(level, s, i).spots)
                        return {i, way: p.way, to: p.to};
        });
        await tab.tap('#quick [data-for=valet]');
        await click(tab, `.veh[data-i="${i}"]`);
        await click(tab, `.spot[data-way="${way}"] .go`);
        await tab.waitForTimeout(700);
        const {at} = (await saved(tab)).game;       // saved as if the lot had not been turned
        assert.ok(Math.hypot(at[i][0] - to[0], at[i][1] - to[1]) < .06, `${at[i]} and ${to}`);
        const before = await place(tab, i);
        await reload(tab);
        assert.deepEqual(await place(tab, i), before);
        await tab.setViewportSize({width: 844, height: 390});
        await tab.waitForTimeout(200);
        assert.equal(await lot(), 'wide');
        await tab.setViewportSize({width: 390, height: 664});
        await tab.waitForTimeout(200);
        assert.deepEqual(await place(tab, i), before);

        const small = await open({n: 1}, {device: PHONE});
        assert.equal(await small.evaluate(() => {
            const b = document.querySelector('#scene rect[fill="var(--lot)"]').getBBox();
            return b.width > b.height;
        }), true);
        return tab;
    },

    async 'tall phone: the board narrows, so that the lot fills most of the width, with as many riders in sight'() {
        const look = async viewport => {
            const tab = await open({n: 8, coins: 200}, {device: {...PHONE, viewport}});
            return [tab, await tab.evaluate(() => ({
                lot: document.querySelector('#scene rect[fill="var(--lot)"]').getBoundingClientRect().width / innerWidth,
                riders: document.querySelectorAll('#line .man').length,
                tall: document.documentElement.scrollHeight
            }))];
        };
        const [, short] = await look({width: 393, height: 659});
        const [tab, tall] = await look({width: 393, height: 852});
        assert.ok(tall.lot > .65 && tall.lot > short.lot * 1.2, JSON.stringify([short, tall]));
        assert.ok(tall.riders >= short.riders, JSON.stringify([short, tall]));
        assert.ok(tall.tall <= 852);
        await tab.tap('#quick [data-for=hold]');
        await tab.tap('#quick [data-for=hold]');
        const {game} = await saved(tab);
        assert.ok(game.s.aside);
        return tab;
    },

    async 'sounds play only when they are on, with an engine for each kind of vehicle'() {
        const heard = async sound => {
            const tab = await open({n: 2, sound});
            await tab.evaluate(() => {
                window.heard = [];
                for (const [name, make] of Object.entries(Sound.SOUNDS))
                    Sound.SOUNDS[name] = (t, detail) => {
                        window.heard.push([name, detail]);
                        make(t, detail);         // an error in here is swallowed by play, so note it
                        window.heard.at(-1).push('done');
                    };
            });
            const want = await tab.evaluate(() => {
                const level = Rules.makeLevel(2, 0, 5);
                const {moves} = Rules.solve(level, Rules.start(level));
                for (const i of moves)
                    document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true}));
                return moves.map(i => level.vehicles[i].len).sort();
            });
            await tab.waitForSelector('#go', {timeout: END_WAIT});
            return [tab, want, await tab.evaluate(() => window.heard)];
        };
        const [[tab, want, on], [, , off]] = await Promise.all([heard(true), heard(false)]);
        assert.deepEqual(off, []);
        assert.ok(on.every(h => h[2] === 'done'), JSON.stringify(on.find(h => h[2] !== 'done')));
        for (const name of ['go', 'full'])
            assert.deepEqual(on.filter(h => h[0] === name).map(h => h[1]).sort(), want, name);
        assert.equal(on.filter(h => h[0] === 'win').length, 1);
        return tab;
    },

    async 'a long high scores list scrolls by itself, and the buttons stay in view'() {
        const scores = Array.from({length: 14}, (_, i) => ({date: i + 1, name: 'Thornbury Convention Center', mode: 'medium', level: 20 - i, restarts: 1, ppl: 1, coins: 1}));
        for (const [width, height] of [[1000, 760], [1000, 1100], [1400, 700], [700, 760], [390, 664]])
            for (const ended of [1, 14]) {           // the game just finished, in first or last place
                const tab = await open({n: 6, ended}, {device: {viewport: {width, height}}, scores});
                const r = await tab.evaluate(() => {
                    const list = document.querySelector('#box .scroll');
                    const rect = q => document.querySelector(q).getBoundingClientRect();
                    const me = document.querySelector('.mine')?.getBoundingClientRect();
                    const l = list.getBoundingClientRect();
                    return {scrolls: list.scrollHeight > list.clientHeight, top: rect('#box').top, over: rect('#over').top, box: rect('#box').bottom, button: [...document.querySelectorAll('#box > button, #nf .big')].at(-1).getBoundingClientRect().bottom, mine: !me || me.top >= l.top && me.bottom <= l.bottom + 1};
                });
                assert.ok(r.button <= r.box && r.box <= height, `${width}x${height}: button ends at ${r.button}, box at ${r.box}`);
                assert.ok(r.top >= r.over, `${width}x${height}: starts at ${r.top}`);
                assert.ok(r.mine && (r.scrolls || height > 1000), `${width}x${height} ${JSON.stringify(r)}`);
                await tab.context().close();
            }
        return open({n: 6});
    },

    async 'phone: the high scores fit across the screen'() {
        const score = {name: 'Thornbury Convention Center', mode: 'medium', level: 12, restarts: 34, ppl: 1234, coins: 1234};
        const tab = await open({n: 6, ended: 2}, {device: {...PHONE, viewport: {width: 320, height: 568}}, scores: [{...score, date: 1}, {...score, date: 2}]});
        const [inside, all] = await tab.evaluate(() => {
            const box = document.querySelector('#box');
            return [box.clientWidth, box.scrollWidth];
        });
        assert.ok(all <= inside, `${all} px of table in ${inside}`);
        return tab;
    },

    async 'phone on its side: a dialog covers the buttons beside the board'() {
        const tab = await open({n: 6}, {device: {...PHONE, viewport: {width: 844, height: 390}}});
        await tab.tap('#achs');
        const through = await tab.evaluate(() => {
            const box = document.querySelector('#box').getBoundingClientRect();
            return [...document.querySelectorAll('aside button, #quick button')].map(b => b.getBoundingClientRect()).filter(r => r.width).map(r => [r.x + 12, r.y + r.height / 2])
                .filter(([x, y]) => x > box.x + 20 && x < box.right - 20 && y > box.y + 20 && y < box.bottom - 20)
                .map(([x, y]) => Boolean(document.elementFromPoint(x, y).closest('#box')));
        });
        assert.ok(through.length > 0 && through.every(Boolean), String(through));
        return tab;
    },

    async 'phone: a held vehicle shows its way out, and lifting the finger sends nothing'() {
        const tab = await open({n: 3}, {device: PHONE});
        const cdp = await tab.context().newCDPSession(tab);
        const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y}]});
        const sent = async () => (await saved(tab)).game.s.out.filter(Boolean).length;
        const shown = () => tab.evaluate(() => document.querySelector('#lane').firstElementChild?.getAttribute('transform') ?? '');
        const [free, stuck] = await tab.evaluate(() => {       // the middle of a vehicle that can go, and of one that can't
            const level = Rules.makeLevel(3, 0, 5);
            const can = Rules.freeList(level, Rules.start(level));
            const all = [...document.querySelectorAll('.veh')].filter(g => level.vehicles[g.dataset.i].up < 0 && level.vehicles[g.dataset.i].under < 0).map(g => {
                const r = g.querySelector('.body').getBoundingClientRect();
                return {i: Number(g.dataset.i), x: r.x + r.width / 2, y: r.y + r.height / 2};
            }).filter(p => document.elementFromPoint(p.x, p.y).closest('.veh')?.dataset.i === String(p.i));
            return [all.find(p => can.includes(p.i)), all.find(p => !can.includes(p.i))];
        });

        await tab.evaluate(() => {                             // timed in the page, because this side can lag behind when the computer is busy
            addEventListener('pointerdown', () => {
                const t0 = performance.now();
                new MutationObserver((_, o) => {
                    if (!document.querySelector('#lane').firstElementChild)
                        return;
                    window.took = performance.now() - t0;
                    o.disconnect();
                }).observe(document.querySelector('#lane'), {childList: true});
            }, {capture: true, once: true});
        });
        await touch('touchStart', free.x, free.y);
        await tab.waitForTimeout(850);                         // past the browser's own long press, too
        const took = await tab.evaluate(() => window.took);
        assert.ok(took > 300, `the path shows after ${took} ms`);
        const first = await shown();
        assert.ok(first);
        await touch('touchMove', (free.x + stuck.x) / 2, (free.y + stuck.y) / 2);
        await touch('touchMove', stuck.x, stuck.y);            // slide on to another
        const second = await shown();
        assert.ok(second && second !== first, `${first}, then ${second}`);
        await touch('touchMove', free.x, free.y);
        assert.equal(await shown(), first);
        await touch('touchEnd');
        await tab.waitForTimeout(300);
        assert.equal(await shown(), '');
        assert.equal(await sent(), 0);

        await tab.touchscreen.tap(stuck.x, stuck.y);           // this player knows about holding
        assert.doesNotMatch(await said(tab), /^Hold/);
        await tab.touchscreen.tap(free.x, free.y);             // and a tap still sends
        assert.equal(await sent(), 1);
        assert.deepEqual(tab.errors, []);

        const other = await open({n: 3}, {device: PHONE});     // someone who hasn't is told once
        await other.touchscreen.tap(stuck.x, stuck.y);
        assert.equal(await said(other), 'Hold a vehicle to see its way out.');
        await reload(other);
        await other.touchscreen.tap(stuck.x, stuck.y);
        assert.doesNotMatch(await said(other), /^Hold/);

        const desk = await open({n: 3});                       // a mouse has hover, and no use for the tip
        await click(desk, `.veh[data-i="${stuck.i}"]`);
        assert.doesNotMatch(await said(desk), /^Hold/);
        return tab;
    },

    async 'once opened online, the game opens without a connection, in its own font'() {
        const site = await serve();
        const tab = await openSite(site);
        await site.stop();
        await reload(tab);
        assert.ok(await tab.locator('.veh').count() > 0);
        const loaded = await tab.evaluate(async () => (await document.fonts.load('900 16px Overpass')).length);
        assert.equal(loaded, 1);
        await tab.goto(site.url + 'index.html');
        assert.ok(await tab.locator('.veh').count() > 0, 'under its other address too');
        const {start_url} = JSON.parse(await readFile(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
        await tab.goto(new URL(start_url, site.url).href);
        assert.ok(await tab.locator('.veh').count() > 0, 'and at the address that the installed game opens');
        return tab;
    },
    async 'an installed game takes a new version whole, or not at all'() {
        const site = await serve();
        const tab = await openSite(site);
        const versions = () => tab.evaluate(() => [window.uiVersion, window.rulesVersion]);
        site.added['ui.js'] = ';window.uiVersion = 2;';
        site.added['rules.js'] = ';window.rulesVersion = 2;';
        await reload(tab);
        assert.deepEqual(await versions(), [2, 2], 'a new version shows the first time the game is opened');

        site.added['ui.js'] = ';window.uiVersion = 3;';
        site.added['rules.js'] = ';window.rulesVersion = 3;';
        site.status['rules.js'] = 500;
        await reload(tab);
        assert.deepEqual(await versions(), [2, 2], 'half of a new version is not used');

        delete site.status['rules.js'];
        site.status['image/icon.png'] = 404;
        await reload(tab);
        assert.deepEqual(await versions(), [3, 3], 'a missing file does not hold back the others');

        // Last, because Chrome makes later requests for a file wait for one that is still open.
        site.added['ui.js'] = ';window.uiVersion = 4;';
        site.status['rules.js'] = 'silent';
        await reload(tab);
        assert.deepEqual(await versions(), [3, 3], 'a server that never answers does not stop the game from opening');
        await site.stop();
        return tab;
    },
    async 'phone: a near miss counts for the closest vehicle'() {
        const tab = await open({n: 1}, {device: PHONE});
        const p = await tab.evaluate(() => {      // a point 9 px to the side of a free vehicle, away from the others
            const level = Rules.makeLevel(1, 0, 5);
            const boxes = [...document.querySelectorAll('.veh')].map(g => [Number(g.dataset.i), g.querySelector('.body').getBoundingClientRect()]);
            const away = (r, x, y) => Math.hypot(Math.max(r.x - x, 0, x - r.right), Math.max(r.y - y, 0, y - r.bottom));
            for (const [i, r] of boxes.filter(([i]) => Rules.freeList(level, Rules.start(level)).includes(i)))
                for (const [x, y] of [[r.x + r.width / 2, r.y - 9], [r.x + r.width / 2, r.bottom + 9], [r.x - 9, r.y + r.height / 2], [r.right + 9, r.y + r.height / 2]])
                    if (boxes.every(([j, o]) => j === i || away(o, x, y) > 15))
                        return {i, x, y};
        });
        await tab.touchscreen.tap(p.x, p.y);
        const {game} = await saved(tab);
        assert.deepEqual(game.s.out.flatMap((o, i) => o ? [i] : []), [p.i]);
        return tab;
    }
};

// Use a power-up all the way.
async function use(tab, id, n = 11) {
    if (id === 'restart')
        await tab.evaluate(n => {       // there has to be something to restart
            const level = Rules.makeLevel(n, 0, 5);
            const i = Rules.freeList(level, Rules.start(level))[0];
            document.querySelector(`.veh[data-i="${i}"]`).dispatchEvent(new MouseEvent('click', {bubbles: true}));
        }, n);
    await tab.click(`#${id}`);
    await finish(tab, id);
}

// The clicks that follow the button.
async function finish(tab, id) {
    if (id === 'restart')
        await tab.click('#cy');
    if (['swap', 'lift', 'reverse', 'valet'].includes(id))
        await click(tab, '.veh.can');
    if (id === 'swap')
        await click(tab, '.veh.can:not(.picked)');
    if (id === 'valet')
        await click(tab, '.spot .go');
}

// ---------- run ----------
const AT_ONCE = 6;       // checks running side by side
const wanted = Object.entries(checks).filter(([name]) => name.toLowerCase().includes((process.argv[2] || '').toLowerCase()));
let failed = 0;
await Promise.all(Array.from({length: AT_ONCE}, async () => {
    while (wanted.length) {
        const [name, check] = wanted.shift();
        try {
            const tab = await check();
            assert.deepEqual(tab.errors, []);
            await tab.context().close();
            console.log(`ok      ${name}`);
        }
        catch (e) {
            failed++;
            console.log(`FAILED  ${name}\n        ${e.message.split('\n').slice(0, 4).join('\n        ')}`);
        }
    }
}));
await browser.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);

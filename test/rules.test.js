// Tests for the game rules. Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../rules.js');

const LEVELS = Array.from({length: 60}, (_, i) => i + 1);
// Building a level is the slow part, so tests share them. Nothing here changes a level: the state of play is separate.
const built = new Map();
function levelFor(n, seed = 0, bays = 4) {
    const key = `${n}/${seed}`;
    if (!built.has(key))
        built.set(key, R.makeLevel(n, seed));
    return {...built.get(key), bays};
}
const pick = (r, a) => a[Math.floor(r() * a.length)];
const over = (level, s) => R.won(level, s) || R.stuck(level, s);
const playRandomly = (level, s, r) => {
    while (!over(level, s))
        R.send(level, s, pick(r, R.freeList(level, s)));
};
const play = (level, s, moves) => {
    for (const i of moves)
        assert.ok(R.send(level, s, i) >= 0);
};

test('levels are repeatable, and the venue name decides them', () => {
    assert.deepEqual(R.makeLevel(9), R.makeLevel(9));
    assert.deepEqual(R.makeLevel(9), R.makeLevel(9, R.seedOf('First game')));
    assert.notDeepEqual(R.makeLevel(9).queue, R.makeLevel(9, R.seedOf('Velvet Fox Casino')).queue);
    assert.equal(R.seedOf('velvet  fox CASINO '), R.seedOf('Velvet Fox Casino'));
});

test('seats and riders match for every color', () => {
    for (const n of LEVELS) {
        const level = levelFor(n);
        const seats = {};
        const riders = {};
        level.vehicles.forEach((v, i) => { seats[level.colors[i]] = (seats[level.colors[i]] || 0) + R.SEATS[v.len]; });
        level.queue.forEach(c => { riders[c] = (riders[c] || 0) + 1; });
        assert.deepEqual(seats, riders, `level ${n}`);
    }
});

test('vehicles on the same layer never overlap', () => {
    for (const n of LEVELS) {
        const {vehicles} = levelFor(n);
        vehicles.forEach((v, i) => vehicles.slice(i + 1).forEach(w => {
            if ((v.up >= 0) === (w.up >= 0))
                assert.ok(!R.overlap(v, w), `level ${n}`);
        }));
    }
});

test('every level can be won with 4 spaces and no power-ups', () => {
    for (const seed of [0, R.seedOf('Velvet Fox Casino'), R.seedOf('Marlowe Arena')])
        for (const n of seed ? LEVELS.slice(0, 20) : LEVELS) {
            const level = levelFor(n, seed);
            const s = R.start(level);
            play(level, s, level.plan);
            assert.ok(R.won(level, s), `level ${n}`);
        }
});

test("the solver's answers work under the real rules", () => {
    for (const n of LEVELS) {
        const level = levelFor(n);
        const {moves} = R.solve(level, R.start(level));
        const s = R.start(level);
        assert.ok(moves, `level ${n}`);
        play(level, s, moves);
        assert.ok(R.won(level, s), `level ${n}`);
    }
});

test('a color shuffle leaves a position that can be won', () => {
    for (const n of LEVELS) {
        const level = levelFor(n);
        const s = R.start(level);
        play(level, s, level.plan.slice(0, 5));
        if (over(level, s))
            continue;
        const t = R.recolor(level, s, R.rng(n));
        assert.ok(t && R.solve(level, t).moves, `level ${n}`);
    }
});

test('paid spaces fill last and in order, and the solver never counts on them', () => {
    const used = [0, 0];
    for (let n = 5; n <= 40; n++) {
        const level = {...levelFor(n), paid: 2};
        const s = R.start(level);
        const r = R.rng(n);
        assert.equal(s.bays.length, 6);
        while (!R.won(level, s) && s.bays.includes(null)) {
            const free = s.bays.slice(0, 4).includes(null);
            const next = R.paidSpace(level, s);
            assert.equal(R.stuck(level, s), !free);
            assert.equal(next >= 0, !free);
            if (!free) {
                assert.equal(next, s.bays[4] === null ? 4 : 5);
                assert.equal(R.solve(level, s).moves, null);
            }
            const bay = R.send(level, s, pick(r, R.freeList(level, s)));
            if (!free)
                assert.equal(bay, next);
            assert.equal(bay < 4, free);
            if (bay >= 4)
                used[bay - 4]++;
        }
        const won = R.start(level);
        play(level, won, R.solve(level, won).moves);
        assert.ok(R.won(level, won));
        assert.ok(!R.stuck(level, won));
    }
    assert.ok(used[0] > 0 && used[1] > 0);
});

test('with a waiting area, everyone still boards exactly once, in their own color', () => {
    let used = 0;
    for (let n = 3; n <= 40; n++) {
        const level = levelFor(n, 0, 5);
        const r = R.rng(n + 99);
        const s = R.start(level);
        const boarded = new Set();
        while (!over(level, s)) {
            const log = [];
            if (!s.aside && r() < .3) {
                R.setAside(level, s, log);
                used++;
            }
            else
                R.send(level, s, pick(r, R.freeList(level, s)), log);
            for (const e of log)
                if (e.t === 'board') {
                    assert.ok(!boarded.has(e.q));
                    boarded.add(e.q);
                    assert.equal(level.queue[e.q], s.colors[e.v]);
                }
            assert.equal(boarded.size, s.q - (s.aside ? s.aside.n : 0));
        }
    }
    assert.ok(used > 0);
});

// Delayed gratification once missed a vehicle that was only partly under the deck and blocked by one hidden there.
test('a deck can be cleared last with a blocked vehicle still sticking out from under it', () => {
    let partly = 0;
    for (const n of LEVELS) {
        const level = levelFor(n, 0, 99);
        const s = R.start(level);
        const V = level.vehicles;
        for (let free; (free = R.freeList(level, s)).length;) {
            const i = free.find(j => V[j].up < 0) ?? free[0];   // the deck waits until nothing else can leave
            const d = V[i].up;
            assert.equal(R.decksOnly(level, s), d >= 0, `level ${n}`);
            partly += d >= 0 && V.some((v, j) => !s.out[j] && v.up < 0 && v.under < 0);
            R.send(level, s, i);
        }
        assert.ok(!R.decksOnly(level, s), 'an empty lot');
    }
    assert.ok(partly > 0);
});

test('a call is early by choice only when a match for the front was free, and order still mattered', () => {
    const GAMES = 10;   // for each level: having no match free is rare, so one game each could miss it
    let forced = 0;
    let chosen = 0;
    let easy = 0;
    for (let n = 2; n <= 12; n++) {
        const r = R.rng(n);
        for (let k = 0; k < GAMES; k++) {
            const level = levelFor(n, 0, k % 2 ? 4 : 8);     // random play hardly ever gets to the last few vehicles with 4 spaces
            const s = R.start(level);
            while (!over(level, s)) {
                const free = R.freeList(level, s);
                const match = free.filter(i => s.colors[i] === level.queue[s.q]);
                const fits = s.out.filter(o => !o).length <= s.bays.slice(0, level.bays).filter(b => !b).length;
                for (const i of free) {
                    const other = !match.includes(i);
                    assert.equal(R.isEarly(level, s, i), other && match.length > 0 && !fits, `level ${n}`);
                    forced += other && !match.length;
                    chosen += other && match.length > 0 && !fits;
                    easy += other && match.length > 0 && fits;
                }
                R.send(level, s, pick(r, free));
            }
        }
    }
    assert.ok(forced > 0 && chosen > 0 && easy > 0, `${forced} forced, ${chosen} chosen, ${easy} easy`);
    assert.equal(R.copy({...R.start(levelFor(2)), early: 2}).early, 2);     // a color swap or shuffle keeps the count
});

test('each number of colors lasts two levels, up to 7', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => new Set(R.makeLevel(n, 0).colors).size), [3, 4, 4, 5, 5, 6, 6, 7, 7, 7]);
});

test('special nights take turns from level 6, and leave the other levels alone', () => {
    const nights = LEVELS.filter(n => levelFor(n).night);
    assert.deepEqual(nights, LEVELS.filter(n => n >= 6 && n % 3 === 0));
    assert.deepEqual(nights.slice(0, 4).map(n => levelFor(n).night), ['bus', 'slant', 'deck', 'bus']);
    for (const n of nights) {
        const {night, vehicles, decks, cols, rows} = levelFor(n);
        const text = `level ${n}`;
        if (night === 'bus')
            assert.ok(vehicles.every(v => v.len === 3), text);
        else if (night === 'slant')
            assert.ok(vehicles.every(v => v.a % 2), text);
        else {
            assert.equal(decks.length, 1, text);
            assert.ok(decks[0].w * decks[0].h > cols * rows / 2, text);
        }
    }
});

test('the lot grows again at levels 10 and 13, except on a night with its own size', () => {
    const size = n => {
        const {cols, rows} = R.makeLevel(n, 0);
        return `${cols}x${rows}`;
    };
    assert.deepEqual([8, 10, 11, 12, 13, 14, 20].map(size), ['14x8', '15x8', '15x8', '12x7', '16x9', '16x9', '16x9']);
});

test('a turned lot is the same puzzle', () => {
    for (const n of LEVELS) {
        const level = levelFor(n);
        const turned = R.turn(level);
        assert.deepEqual([turned.cols, turned.rows], [level.rows, level.cols]);
        assert.deepEqual(R.place(turned, {}).blockers, level.blockers, `level ${n}`);      // worked out again from the new places
        turned.vehicles.forEach((v, i) => {
            const [x, y] = R.turnBack(turned, [v.x, v.y]);
            const w = level.vehicles[i];
            assert.ok(Math.hypot(x - w.x, y - w.y) < 1e-9, `level ${n}`);
        });
    }
});

test('a valet move keeps the lot sound', () => {
    let moves = 0;
    let reached = 0;
    for (const n of LEVELS.slice(3, 40)) {
        let level = levelFor(n, 0, 12);   // enough spaces that random play can still finish
        const s = R.start(level);
        const r = R.rng(n);
        const before = JSON.stringify(level);
        for (let k = 0; k < 14 && !over(level, s); k++) {
            const i = pick(r, level.vehicles.map((_, j) => j).filter(j => !s.out[j] && !(level.vehicles[j].under >= 0 && R.deckBusy(level, s, level.vehicles[j].under))));
            for (const {to, level: next} of R.valet(level, s, i).spots.slice(0, 1)) {
                const v = next.vehicles[i];
                const box = v.up >= 0 ? level.decks[v.up] : {x: 0, y: 0, w: level.cols, h: level.rows};
                assert.deepEqual([v.x, v.y], to);
                for (const [x, y] of R.corners(v))
                    assert.ok(x > box.x && y > box.y && x < box.x + box.w && y < box.y + box.h, `level ${n}: left its lot or deck`);
                next.vehicles.forEach((w, j) => {
                    if (j !== i && !s.out[j] && (w.up >= 0) === (v.up >= 0))
                        assert.ok(!R.overlap(v, w, v.len / 2 - R.HL(v.len), R.HW), `level ${n}: overlap`);     // closer than in a fresh lot, but not touching
                });
                assert.ok(!R.ringed(next, s), `level ${n}: ring`);
                level = next;
                moves++;
            }
            R.send(level, s, pick(r, R.freeList(level, s)));
        }
        assert.equal(JSON.stringify(levelFor(n, 0, 12)), before, 'the level itself must not change');
        const {moves: answer} = R.solve(level, s, 3000);
        if (answer) {
            play(level, s, answer);
            assert.ok(R.won(level, s), `level ${n}`);
            reached++;
        }
    }
    assert.ok(moves > 100 && reached > 10, `${moves} moves, ${reached} levels finished`);
});

test('on a slant night, the angles are mixed and the lot is not half empty', () => {
    for (const n of [9, 18])
        for (let k = 0; k < 12; k++) {
            const level = R.makeLevel(n, R.seedOf(`Slant ${k}`), 5, 1);
            const share = level.vehicles.filter(v => v.a % 4 === 1).length / level.vehicles.length;
            const full = level.vehicles.reduce((a, v) => a + v.len, 0) / (level.cols * level.rows);
            assert.ok(Math.max(share, 1 - share) < .72, `level ${n}, ${k}: ${share}`);
            assert.ok(full > .54, `level ${n}, ${k}: ${full}`);
        }
});

test('a valet takes a vehicle past a slanted neighbor as far as the hover path shows', () => {
    // From Cogswell Theater, hard, level 5: a car going up, with a slanted van beside its way and a car 2 cells ahead.
    const car = (x, y, a, len = 2) => ({x, y, a, len, up: -1, under: -1});
    const level = R.place({cols: 13, rows: 8, decks: [], vehicles: [car(1.5, 7, 6), car(1.5, 3, 6), car(3.0758, 4.8211, 3, 2.5)]}, {});
    const to = R.rollTo(level, {out: [0, 0, 0]}, 0, 1);
    assert.ok(Math.abs(to[0] - 1.5) < 1e-9 && Math.abs(to[1] - 5) < 1e-9, String(to));

    // One that sticks out over the end of the way is still not a place to stop.
    const beside = R.place({cols: 13, rows: 8, decks: [], vehicles: [car(1.5, 7, 6), car(1.5, 3, 6), car(2.2, 5, 6)]}, {});
    const short = R.rollTo(beside, {out: [0, 0, 0]}, 0, 1);
    assert.ok(!short || !R.overlap({...beside.vehicles[0], x: short[0], y: short[1]}, beside.vehicles[2], .075, R.HW));
});

test('a valet refuses a move that would lock vehicles in a ring', () => {
    let found = 0;
    for (const n of LEVELS.slice(3, 40)) {
        const l = levelFor(n);
        const t = R.start(l);
        l.vehicles.forEach((_, i) => {
            const {spots, trap} = R.valet(l, t, i);
            const all = [1, -1].map(way => R.rollTo(l, t, i, way)).filter(Boolean);
            const bad = all.filter(to => R.ringed(R.place(l, {[i]: to}), t));
            assert.equal(spots.length, all.length - bad.length);
            assert.equal(trap, bad.length > 0);
            found += bad.length;
        });
    }
    assert.ok(found > 0);
});

test('clearing a deck is a rescue only with one free space left and the only match underneath', () => {
    // A car on a deck has just left. Under it was car 1, and car 2 stood in the open. The front of the line needs color 0.
    const vehicles = [{x: 7, y: 1.5, len: 2, a: 0, up: 0, under: -1}, {x: 7, y: 1.5, len: 2, a: 0, up: -1, under: 0}, {x: 2, y: 4.5, len: 2, a: 4, up: -1, under: -1}];
    const level = {...R.place({cols: 8, rows: 6, decks: [{x: 5, y: 0, w: 3, h: 3}], vehicles}, {}), queue: [0], bays: 2, paid: 1};
    const rescue = (colors, bays) => R.isRescue(level, {out: [1, 0, 0], colors, bays, q: 0, aside: null}, 0);
    const used = {v: 0, n: 0};
    assert.ok(rescue([1, 0, 1], [used, null, null]));
    assert.ok(!rescue([1, 0, 1], [null, null, null]), 'two free spaces left');
    assert.ok(!rescue([1, 0, 1], [used, used, null]), 'only a paid space left');
    assert.ok(!rescue([1, 0, 0], [used, null, null]), 'a match in the open too');
    assert.ok(!rescue([1, 1, 0], [used, null, null]), 'a match in the open only');
    assert.ok(!rescue([1, 1, 1], [used, null, null]), 'no match');

    // First seen at Boone Hotel: a bus sticks out from under the deck, so it is in sight, but not what is in its way.
    const hall = R.makeLevel(4, R.seedOf('Hall 3'), 4, 2);
    const BUS = 7;
    const s = R.start(hall);
    assert.equal(hall.vehicles[BUS].under, -1);
    const others = R.freeList(hall, s).filter(i => hall.vehicles[i].up < 0);
    hall.vehicles.forEach((v, i) => {
        s.out[i] = +(v.up === 0);
    });
    s.colors = s.colors.map((c, i) => i === BUS ? 0 : 1);
    s.q = hall.queue.indexOf(0);
    s.bays = [used, used, used, null, null, null];
    assert.ok(R.isRescue(hall, s, 0), 'partly in sight');
    s.colors[others[0]] = 0;
    assert.ok(!R.isRescue(hall, s, 0), 'another match that could go all along');
});

test('a power-up prevents a loss only if the level was lost before it, can be won after it, and had spaces to spare', () => {
    const level = R.makeLevel(5, 0, 5, 1);
    const s = R.start(level);
    const aside = () => {
        const t = R.copy(s);
        R.setAside(level, t);
        return t;
    };
    assert.ok(!R.isPrevention(level, s, level, aside(), 3), 'not lost yet');
    for (const i of [25, 9, 32, 15, 26, 24, 16, 22])
        assert.ok(R.send(level, s, i) >= 0);
    const room = s.bays.slice(0, 5).filter(b => !b).length;
    assert.ok(room >= 3);
    assert.ok(R.isPrevention(level, s, level, aside(), 3));
    assert.ok(!R.isPrevention(level, s, level, aside(), room + 1), 'too few spaces left');
    assert.ok(!R.isPrevention(level, s, level, s, 3), 'still lost');
});

test('digging out a match counts what was cleared out of its way, by sending or by valet', () => {
    // Three cars in a row, all facing right: 2 blocks 1, and 1 blocks 0. Car 3 is on its own. The front of the line needs color 0.
    const vehicles = [2, 5, 8].map(x => ({x, y: .5, len: 2, a: 0, up: -1, under: -1})).concat({x: 2, y: 3.5, len: 2, a: 0, up: -1, under: -1});
    const level = {...R.place({cols: 10, rows: 5, decks: [], vehicles}, {}), queue: [0, 0, 0, 0, 0, 1], bays: 4, paid: 0};
    const begin = (...colors) => ({...R.start({...level, colors})});
    const send = (s, i) => {
        const n = R.dugOut(level, s, i);
        assert.ok(R.send(level, s, i) >= 0);
        return n;
    };
    let s = begin(0, 1, 2, 3);
    assert.deepEqual([2, 1, 0].map(i => send(s, i)), [0, 0, 2]);

    s = begin(0, 1, 2, 3);
    assert.deepEqual([3, 2, 1, 0].map(i => send(s, i)), [0, 0, 0, 2], 'another vehicle in between');

    s = begin(0, 1, 2, 0);
    assert.deepEqual([2, 1, 0].map(i => send(s, i)), [0, 0, 0], 'a match was free all along');

    s = begin(1, 0, 2, 3);
    assert.deepEqual([2, 1].map(i => send(s, i)), [0, 1], 'only one in the way');

    s = begin(0, 1, 2, 3);
    send(s, 2);
    s = R.copy(s);
    R.noteValet(level, s, 1);
    const open = R.place(level, {1: [5, 2]});
    assert.equal(R.blocker(open, s, 0), -1);
    assert.equal(R.dugOut(open, s, 0), 2, 'one sent, one moved');

    s = begin(0, 0, 2, 3);
    assert.deepEqual([2, 1].map(i => send(s, i)), [0, 1]);
    assert.equal(s.q, 4);
    assert.equal(send(s, 0), 0, 'a new rider at the front, and the match is free');
});

test('a valet move counts as useful once another vehicle needs the room it made', () => {
    // Car 0 faces right along the top. Car 1 stands across its way, facing down, with room to roll. Car 2 is out of the way.
    const cars = [{x: 2, y: 1.5, a: 0}, {x: 6, y: 1.5, a: 2}, {x: 2, y: 4.5, a: 0}].map(v => ({len: 2, up: -1, under: -1, ...v}));
    const lot = at => ({...R.place({cols: 9, rows: 8, decks: [], vehicles: cars}, at), queue: [5], bays: 4, paid: 0});
    const begin = () => R.start({...lot({}), colors: [0, 1, 2]});
    const clear = lot({1: [6, 5]});
    assert.equal(R.blocker(lot({}), begin(), 0), 1);
    assert.equal(R.blocker(clear, begin(), 0), -1);

    let s = begin();
    assert.equal(R.madeRoom(lot({}), s, 1, 1), 0, 'of no use yet');
    assert.equal(R.madeRoom(clear, s, 2), 0, 'not in the way of car 2');
    s = R.copy(s);
    assert.equal(R.madeRoom(clear, s, 0), 1);
    assert.equal(R.madeRoom(clear, s, 0), 1, 'counts once');

    s = begin();
    R.madeRoom(lot({}), s, 1, 1);
    assert.equal(R.madeRoom(clear, s, 0, 1), 1, 'another valet move uses the room');

    s = begin();
    R.madeRoom(lot({}), s, 1, 1);
    s.out[1] = 1;
    assert.equal(R.madeRoom(clear, s, 0), 0, 'it left, so the move was for nothing');

    s = begin();
    for (const [level, way] of [[lot({}), 1], [clear, -1], [lot({}), 1]])
        R.madeRoom(level, s, 1, way);
    assert.equal(R.madeRoom(clear, s, 0), 1, 'back and forth counts once');

    // Car 0 faces the other way, so car 1 stands behind it, and it needs the room to back out.
    cars[0].a = 4;
    s = begin();
    R.madeRoom(lot({}), s, 1, 1);
    assert.equal(R.madeRoom(lot({1: [6, 5]}), R.copy(s), 0), 0, 'not for driving out');
    assert.equal(R.madeRoom(R.backwards(lot({1: [6, 5]})), s, 0), 1, 'for backing out');
});

test('a shuffle finds a way to win whenever trading two colors is enough', () => {
    const level = R.makeLevel(22, R.seedOf('New Bern Theater'), 4, 2);       // where Xan met a refusal
    const V = level.vehicles;
    const FREE = 1;                                  // spaces left, when a player would think of a shuffle
    let found = 0;
    for (let g = 0; g < 400; g++) {
        const r = R.rng(g);
        const s = R.start(level);
        while (!R.won(level, s) && !R.stuck(level, s)) {
            const free = R.freeList(level, s);
            const match = free.filter(i => s.colors[i] === level.queue[s.q]);
            if (!match.length && s.bays.slice(0, level.bays).filter(b => !b).length === FREE)
                break;
            const choice = match.length ? match : free;
            R.send(level, s, choice[Math.floor(r() * choice.length)]);
        }
        if (R.won(level, s) || R.stuck(level, s))
            continue;
        const trades = V.some((v, a) => V.some((w, b) => {
            if (b <= a || s.out[a] || s.out[b] || v.len !== w.len || s.colors[a] === s.colors[b])
                return false;
            const t = R.copy(s);
            [t.colors[a], t.colors[b]] = [t.colors[b], t.colors[a]];
            return R.solve(level, t, 1500).moves;
        }));
        if (!trades)
            continue;
        found++;
        assert.ok(R.recolor(level, s, r), `game ${g}`);
    }
    assert.ok(found > 5, `${found} positions`);
});

test('a vehicle can back out when nothing is behind it, and only off the open side of a deck', () => {
    let clear = 0;
    let boxed = 0;
    for (let n = 1; n <= 14; n++) {
        const level = R.makeLevel(n, 0, 5);
        const back = R.backwards(level);
        const s = R.start(level);
        assert.deepEqual(back.vehicles.map(v => (v.a + 4) % 8), level.vehicles.map(v => v.a));
        level.vehicles.forEach((v, i) => {
            const b = back.vehicles[i];
            boxed += b.boxed;
            assert.ok(!b.boxed || v.up >= 0, 'only a deck can box it in');
            if (!R.canBack(back, s, i))
                return;
            clear++;
            for (const w of level.vehicles)
                if (w !== v && (w.up >= 0) === (v.up >= 0))
                    assert.equal(R.gapTo(v, w, b.a, R.GRAZE), Infinity, `level ${n}, vehicle ${i}`);
            for (const d of level.decks)
                assert.ok(v.up >= 0 || R.deckGap(v, d, b.a) === Infinity, 'not under a deck');
        });
        s.out = s.out.map(() => true);
        assert.ok(!level.vehicles.some((_, i) => R.canBack(back, s, i)), 'not once it has left');
    }
    assert.ok(clear > 20 && boxed > 5, `${clear} clear, ${boxed} boxed in`);
});

test('a deck in use blocks the way under it, but not the way out from under it', () => {
    // A 3 x 3 deck in the top right corner of an empty lot, with one car on it. Directions: 0 right, 2 down, 4 left, 6 up.
    const free = (v, sent = 0) => {
        const vehicles = [{x: 7, y: 1.5, len: 2, a: 0, up: 0, under: -1}, {len: 2, up: -1, under: -1, ...v}];
        const level = R.place({cols: 8, rows: 6, decks: [{x: 5, y: 0, w: 3, h: 3}], vehicles}, {});
        return R.blocker(level, {out: [sent, 0]}, 1) < 0;
    };
    assert.ok(!free({x: 2, y: 1.5, a: 0}), 'toward the deck');
    assert.ok(free({x: 2, y: 1.5, a: 0}, 1), 'the deck is empty');
    assert.ok(free({x: 2, y: 1.5, a: 4}), 'away from it');
    assert.ok(free({x: 2, y: 3.5, a: 0}), 'right beside it');
    assert.ok(!free({x: 5, y: 1.5, a: 0}), 'half under it, facing in');
    assert.ok(free({x: 5, y: 1.5, a: 4}), 'half under it, facing out');
    assert.ok(free({x: 6.5, y: 2.6, a: 2}), 'mostly under it, facing out');
    assert.ok(!free({x: 3, y: 4.5, a: 7}), 'at an angle');
    assert.ok(free({x: 3.5, y: 1.5, a: 3}), 'at an angle, away');

    // In real levels, no one leaves along a line that goes well under a deck.
    let blocked = 0;
    for (const n of LEVELS) {
        const level = levelFor(n);
        const s = R.start(level);
        level.vehicles.forEach((v, i) => {
            if (v.up >= 0)
                return;
            const under = level.decks.some(d => {
                for (let t = R.HL(v.len), hid = 0; t < 20; t += .05) {
                    const x = v.x + R.DX[v.a] * t;
                    const y = v.y + R.DY[v.a] * t;
                    hid += x > d.x && x < d.x + d.w && y > d.y && y < d.y + d.h;
                    if (hid > 8)
                        return true;
                }
                return false;
            });
            blocked += under;
            if (under)
                assert.ok(R.blocker(level, s, i) >= 0, `level ${n}, vehicle ${i}`);
        });
    }
    assert.ok(blocked > 0);
});

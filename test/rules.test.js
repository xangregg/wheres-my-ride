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
        const level = levelFor(n), seats = {}, riders = {};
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
            const level = levelFor(n, seed), s = R.start(level);
            play(level, s, level.plan);
            assert.ok(R.won(level, s), `level ${n}`);
        }
});

test("the solver's answers work under the real rules", () => {
    for (const n of LEVELS) {
        const level = levelFor(n), {moves} = R.solve(level, R.start(level)), s = R.start(level);
        assert.ok(moves, `level ${n}`);
        play(level, s, moves);
        assert.ok(R.won(level, s), `level ${n}`);
    }
});

test('a color shuffle leaves a position that can be won', () => {
    for (const n of LEVELS) {
        const level = levelFor(n), s = R.start(level);
        play(level, s, level.plan.slice(0, 5));
        if (over(level, s))
            continue;
        const t = R.recolor(level, s, R.rng(n));
        assert.ok(t && R.solve(level, t).moves, `level ${n}`);
    }
});

test('a pop-up space fills last, closes after one use, and can be reopened', () => {
    let used = 0;
    for (let n = 5; n <= 40; n++) {
        const level = levelFor(n), s = R.start(level);
        playRandomly(level, s, R.rng(n));
        if (R.won(level, s))
            continue;
        R.openTemp(s);
        const {moves} = R.solve(level, s);
        if (!moves)
            continue;
        for (const i of moves) {
            const regular = s.bays.some((b, k) => b === null && k !== s.temp), closed = s.bays[s.temp] === 0;
            const bay = R.send(level, s, i);
            if (regular || closed)
                assert.notEqual(bay, s.temp);
            if (bay === s.temp)
                used++;
        }
        assert.ok(R.won(level, s));
        if (s.bays[s.temp] === 0) {
            const k = s.temp;
            R.openTemp(s);
            assert.equal(s.temp, k);
            assert.equal(s.bays[k], null);
        }
    }
    assert.ok(used > 0);
});

test('with a waiting area, everyone still boards exactly once, in their own color', () => {
    let used = 0;
    for (let n = 3; n <= 40; n++) {
        const level = levelFor(n, 0, 5), r = R.rng(n + 99), s = R.start(level), boarded = new Set();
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
        const level = levelFor(n, 0, 99), s = R.start(level), V = level.vehicles;
        for (let free; (free = R.freeList(level, s)).length;) {
            const i = free.find(j => V[j].up < 0) ?? free[0], d = V[i].up;   // the deck waits until nothing else can leave
            const last = d >= 0 && V.every((v, j) => j === i || s.out[j] || v.up !== d);
            const left = V.filter((v, j) => j !== i && !s.out[j]);
            if (last && left.every(v => v.under === d))
                assert.ok(R.noOtherMove(level, s, i), `level ${n}`);
            else if (last && R.noOtherMove(level, s, i) && left.some(v => v.up < 0 && v.under < 0))
                partly++;
            if (free.length > 1)
                assert.ok(!R.noOtherMove(level, s, i), `level ${n}`);
            R.send(level, s, i);
        }
    }
    assert.ok(partly > 0);
});

test('special nights take turns from level 12, and leave the other levels alone', () => {
    const nights = LEVELS.filter(n => levelFor(n).night);
    assert.deepEqual(nights, LEVELS.filter(n => n >= 12 && n % 3 === 0));
    assert.deepEqual(nights.slice(0, 4).map(n => levelFor(n).night), ['bus', 'slant', 'deck', 'bus']);
    for (const n of nights) {
        const {night, vehicles, decks, cols, rows} = levelFor(n), text = `level ${n}`;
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

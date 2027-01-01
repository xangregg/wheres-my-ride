// Where's My Ride? game rules, level generator and solver. No drawing code here.
// Works in the browser (global Rules) and in Node (require).
'use strict';   // also needed by Safari 17.0, which otherwise loses track of the variables in this block
{
    const Z = Math.SQRT1_2;                            // direction a = 0..7, clockwise from right in 45 degree steps
    const DX = [1, Z, 0, -Z, -1, -Z, 0, Z];
    const DY = [0, Z, 1, Z, 0, -Z, -1, -Z];
    const HW = .39;                                    // half the width of a vehicle, in cells
    const GRAZE = .08;                                 // overlaps thinner than this do not block
    const CLIP = .3;                                   // cells; a way out may cut the corner of a deck by this much
    const HL = len => len / 2 - .075;                  // half the length
    const SLIDE_STEP = .05;                            // cells; how finely a valet move is measured
    const SLIDE_ROOM = .15;                            // cells left in front of whatever stops it, like neighbors in a fresh lot
    const SLIDE_GAP = .05;                             // cells left beside a neighbor at the end of a valet move. Fresh lots leave more
    const SLIDE_MIN = .4;                              // cells; shorter moves aren't worth offering
    const LENS = [2, 2.5, 3];
    const SEATS = {2: 4, 2.5: 6, 3: 8};             // vehicle length in cells -> seats
    const GEN = 10;                                    // raise when generated levels change

    function rng(seed) {   // mulberry32
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    const pick = (r, a) => a[Math.floor(r() * a.length)];

    function shuffled(r, a) {
        a = a.slice();
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(r() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }

// Vehicles are rectangles {x, y, len, a}: center in cells, length, direction.
// Decks are raised platforms {x, y, w, h}. v.up is the deck a vehicle stands on (or -1);
// v.under is the deck that hides it completely (or -1).
    function corners(v, hl = HL(v.len), hw = HW) {
        const c = DX[v.a];
        const s = DY[v.a];
        return [[hl, hw], [hl, -hw], [-hl, -hw], [-hl, hw]].map(([p, q]) => [v.x + p * c - q * s, v.y + p * s + q * c]);
    }

// Separating axis test. trim and hw are the size to test: what is cut from each end, and half the width. Usually that is
// a bit more than the vehicle, for the clearance that a fresh lot has.
    function overlap(v, w, trim = .02, hw = .48) {
        const d = (v.len + w.len) / 2 + 1;
        if (Math.abs(v.x - w.x) > d || Math.abs(v.y - w.y) > d)
            return false;
        const P = corners(v, v.len / 2 - trim, hw);
        const Q = corners(w, w.len / 2 - trim, hw);
        for (const a of [v.a, (v.a + 2) % 8, w.a, (w.a + 2) % 8]) {
            const p = P.map(([x, y]) => x * DX[a] + y * DY[a]);
            const q = Q.map(([x, y]) => x * DX[a] + y * DY[a]);
            if (Math.max(...p) <= Math.min(...q) || Math.max(...q) <= Math.min(...p))
                return false;
        }
        return true;
    }

// Free distance from v's nose to w when v drives in direction a, or Infinity when w is not in the way.
// Overlaps thinner than graze are ignored.
    function gapTo(v, w, a = v.a, graze = 0) {
        const c = DX[a];
        const s = DY[a];
        const P = corners(w).map(([x, y]) => [(x - v.x) * c + (y - v.y) * s, (y - v.y) * c - (x - v.x) * s]);
        let near = Infinity;
        const hw = HW + .02 - (graze && graze + .02);
        const see = u => {
            if (u > 0 && u < near)
                near = u;
        };
        P.forEach(([u, t], i) => {
            if (Math.abs(t) <= hw)
                see(u);
            const [u2, t2] = P[(i + 1) % 4];
            for (const e of [-hw, hw])
                if ((t - e) * (t2 - e) < 0)
                    see(u + (u2 - u) * (e - t) / (t2 - t));
        });
        return near === Infinity ? near : Math.max(0, near - HL(v.len));
    }

// Distance from the nose until the whole vehicle is past the edge of the lot.
    function toEdge(v, cols, rows) {
        const c = DX[v.a];
        const s = DY[v.a];
        return Math.min(c > .1 ? (cols - v.x) / c : c < -.1 ? -v.x / c : 99, s > .1 ? (rows - v.y) / s : s < -.1 ? -v.y / s : 99) - HL(v.len);
    }

    const inside = (b, x, y, e = .02) => x >= b.x - e && y >= b.y - e && x <= b.x + b.w + e && y <= b.y + b.h + e;

// A vehicle on a deck may only drive off where the deck meets the edge of the lot.
    function dropsOff(v, a, d, cols, rows) {
        const c = DX[a];
        const s = DY[a];
        const lot = {x: 0, y: 0, w: cols, h: rows};
        for (const q of [-HW, HW])
            for (let t = 0; ; t += .1) {
                const x = v.x - q * s + t * c;
                const y = v.y + q * c + t * s;
                if (!inside(lot, x, y, 0))
                    break;
                if (!inside(d, x, y))
                    return false;
            }
        return true;
    }

// Free distance from the nose of v, on the ground, to where its way out in direction a goes under deck d, or Infinity.
// No one can see what is under there, so the player has to take it as blocked, and the rules agree. Driving out from
// under a deck is fine.
    function deckGap(v, d, a = v.a) {
        const c = DX[a];
        const s = DY[a];
        const nose = HL(v.len);
        let near = Infinity;
        for (let k = -4; k <= 4; k++) {               // lines along the way out, from one side of the vehicle to the other
            const q = k / 4 * (HW - GRAZE);
            const x = v.x - q * s;
            const y = v.y + q * c;
            let from = nose;
            let to = Infinity;
            for (const [p, dir, lo, hi] of [[x, c, d.x, d.x + d.w], [y, s, d.y, d.y + d.h]]) {
                if (dir) {
                    from = Math.max(from, Math.min((lo - p) / dir, (hi - p) / dir));
                    to = Math.min(to, Math.max((lo - p) / dir, (hi - p) / dir));
                }
                else if (p <= lo || p >= hi)
                    to = -1;
            }
            if (to - from > CLIP)
                near = Math.min(near, from - nose);
        }
        return near;
    }

// blockers[i]: what has to go before i can, nearest first. A deck in the way counts as every vehicle on it.
    function link(level, graze = 0) {
        const V = level.vehicles;
        level.blockers = V.map(v => {
            const a = [];
            const roofs = v.up < 0 ? level.decks.map(d => deckGap(v, d)) : [];
            V.forEach((w, j) => {
                if (w === v)
                    return;
                if (v.under >= 0 && w.up === v.under)
                    a.push([-1, j]);
                else if (v.up < 0 && w.up >= 0) {
                    if (roofs[w.up] < Infinity)
                        a.push([roofs[w.up], j]);
                }
                else if ((v.up >= 0) === (w.up >= 0)) {
                    const g = gapTo(v, w, v.a, graze);
                    if (g < Infinity)
                        a.push([g, j]);
                }
            });
            return a.sort((p, q) => p[0] - q[0]).map(p => p[1]);
        });
        return level;
    }

// The same lot with every vehicle facing the other way, which shows what blocks each one from backing out. boxed: on a deck, with no
// way off it behind.
    function backwards(level) {
        const {cols, rows, decks} = level;
        return link({
            ...level,
            vehicles: level.vehicles.map(v => {
                const a = (v.a + 4) % 8;
                return {...v, a, boxed: v.up >= 0 && !dropsOff(v, a, decks[v.up], cols, rows)};
            })
        }, GRAZE);
    }
    const canBack = (back, s, i) => !s.out[i] && !back.vehicles[i].boxed && blocker(back, s, i) < 0;     // back: what backwards returns

    const deckBusy = (level, s, d) => level.vehicles.some((v, i) => v.up === d && !s.out[i]);

// Each loading space holds null (empty) or {v, n} (vehicle and passengers aboard). The first level.bays spaces are free
// to use. The level.paid after them cost coins, which is up to the caller: here they only fill last.
// s.aside is the group in the waiting area: {c: color, n: people left, from: first of them in the queue, base: where the group began}, or null.
// s.early counts the vehicles called early by choice (see isEarly), and s.feats marks achievements that will pay if the level is won.
// s.dig is what digging returns, or null before the first move. s.room is about valet moves (see madeRoom), or null before the first.
    function start(level) {
        return {
            out: level.vehicles.map(() => 0),
            colors: level.colors.slice(),
            bays: Array(level.bays + (level.paid || 0)).fill(null),
            q: 0,
            aside: null,
            early: 0,
            dig: null,
            room: null,
            feats: {}
        };
    }

    const copy = s => ({
        out: s.out.slice(),
        colors: s.colors.slice(),
        bays: s.bays.map(b => b && {...b}),
        q: s.q,
        aside: s.aside ? {...s.aside} : null,
        early: s.early || 0,
        dig: s.dig || null,                            // this and room are never changed in place, so copies can share them
        room: s.room || null,
        feats: {...s.feats}
    });
    const blocker = (level, s, i) => {
        for (const j of level.blockers[i])
            if (!s.out[j])
                return j;
        return -1;
    };
    const freeList = (level, s) => level.vehicles.map((_, i) => i).filter(i => !s.out[i] && blocker(level, s, i) < 0);
// Can vehicles leave from decks only? Then a deck has to be cleared next.
    function decksOnly(level, s) {
        const free = freeList(level, s);
        return free.length > 0 && free.every(i => level.vehicles[i].up >= 0);
    }

    const FORESIGHT = 4000;            // positions to try for isPrevention. In simulations, at most 1% of searches needed more

// Is sending i now a choice to plan ahead? Only if a match for the front of the line could have gone instead: with no
// match free, sending another color is forced, and happens to players who never plan. And only while order matters: once
// everything left in the lot fits in the free spaces, no order can lose.
    function isEarly(level, s, i) {
        const front = level.queue[s.q];
        const left = s.out.filter(o => !o).length;
        const room = s.bays.slice(0, level.bays).filter(b => !b).length;
        return left > room && s.colors[i] !== front && freeList(level, s).some(j => s.colors[j] === front);
    }

// Did clearing deck d save the day? Call it after the last vehicle has left the deck. One free space is left, and the only
// vehicles that can go and match the front of the line were shut in by the deck. They may have been in sight, wholly or partly: what
// else was in their way was not.
    function isRescue(level, s, d) {
        const room = s.bays.slice(0, level.bays).filter(b => !b).length;
        const match = freeList(level, s).filter(i => s.colors[i] === level.queue[s.q]);
        return room === 1 && match.length > 0 && match.every(i => level.blockers[i].some(j => level.vehicles[j].up === d));
    }

// Did a power-up save a level that was already lost, with this many free spaces to go? s and t are the play before and after it, and
// after is the level once it was used, because a valet move changes the lot. Lost means for a player who pays for nothing more. If the
// solver gives up on either one, it doesn't count.
    function isPrevention(level, s, after, t, spare) {
        const room = s.bays.slice(0, level.bays).filter(b => !b).length;
        return room >= spare && solve(level, s, FORESIGHT).moves === null && !!solve(after, t, FORESIGHT).moves;
    }

// Everything that has to go before vehicle i can: its blockers, their blockers, and so on.
    function inWay(level, s, i, found = new Set()) {
        for (const j of level.blockers[i])
            if (!s.out[j] && !found.has(j)) {
                found.add(j);
                inWay(level, s, j, found);
            }
        return [...found];
    }

// What stood in the way of each match when this rider came to the front: {q, way: {vehicle: what was in its way}, moved: by a valet}.
// way is empty if a match was free, because then there was no need to dig. Call it before every send and valet move, and set
// s.dig to null when colors change.
    function digging(level, s) {
        if (s.dig?.q !== s.q) {
            const match = level.vehicles.map((_, i) => i).filter(i => !s.out[i] && s.colors[i] === level.queue[s.q]);
            const stuck = match.every(i => blocker(level, s, i) >= 0);
            s.dig = {q: s.q, way: stuck ? Object.fromEntries(match.map(i => [i, inWay(level, s, i)])) : {}, moved: []};
        }
        return s.dig;
    }

    function noteValet(level, s, i) {
        const dig = digging(level, s);
        s.dig = {...dig, moved: [...dig.moved, i]};
    }

// How many vehicles were cleared out of the way of vehicle i while the front of the line waited for it. Call it before sending i.
    function dugOut(level, s, i) {
        const {way, moved} = digging(level, s);
        return (way[i] || []).filter(j => s.out[j] || moved.includes(j)).length;
    }

// ---------- valet ----------
// Put vehicles somewhere else: at maps an index to [x, y]. Returns a new level, so the one passed in stays as it was made.
    const place = (level, at) => link({
        ...level,
        vehicles: level.vehicles.map((v, i) => at[i] ? {...v, x: at[i][0], y: at[i][1]} : v)
    }, GRAZE);

// The same lot turned a quarter clockwise, for a tall screen. What blocks what is copied, not worked out again, so rounding
// can't make a turned level play differently. turnBack takes a place in the turned lot to where it is in the original.
    const turn = level => {
        const {cols, rows} = level;
        return {
            ...level,
            cols: rows,
            rows: cols,
            vehicles: level.vehicles.map(v => ({...v, x: rows - v.y, y: v.x, a: (v.a + 2) % 8})),
            decks: level.decks.map(d => ({...d, x: rows - d.y - d.h, y: d.x, w: d.h, h: d.w}))
        };
    };
    const turnBack = (turned, [x, y]) => [y, turned.cols - x];

// Vehicles that block each other in a ring can never leave. Fresh levels have none, and a valet move may not make one.
    function ringed(level, s) {
        const t = {out: s.out.slice()};
        for (let f; (f = freeList(level, t)).length;)
            for (const i of f)
                t.out[i] = 1;
        return t.out.includes(0);
    }

// How much of a vehicle on the ground is under decks that are still in use, as a count of points.
    function shade(level, s, v) {
        const ds = level.decks.filter((_, k) => deckBusy(level, s, k));
        const c = DX[v.a];
        const d = DY[v.a];
        let n = 0;
        for (let p = -10; p <= 10; p++)
            for (const q of [-HW, 0, HW]) {
                const u = p / 10 * HL(v.len);
                const x = v.x + u * c - q * d;
                const y = v.y + u * d + q * c;
                if (ds.some(k => inside(k, x, y, -.02)))
                    n++;
            }
        return n;
    }

// Where vehicle i stops when it rolls forward (way 1) or back (way -1): [x, y], or null when there is no real room.
// It passes whatever it would pass driving out, so that it can go as far as the hover path shows, and stops beside a neighbor
// as long as they don't touch. It stays in the lot, or on its deck, and one on the ground goes no farther under a deck than it is already.
    function rollTo(level, s, i, way) {
        const v = level.vehicles[i];
        const a = way > 0 ? v.a : (v.a + 4) % 8;
        const up = v.up >= 0;
        const box = up ? level.decks[v.up] : {x: 0, y: 0, w: level.cols, h: level.rows};
        const dark = up ? 0 : shade(level, s, v);
        const near = level.vehicles.filter((w, j) => j !== i && !s.out[j] && (w.up >= 0) === up);
        const room = Math.min(99, ...near.map(w => gapTo(v, w, a, GRAZE))) - SLIDE_ROOM;
        const touches = (p, q) => overlap(p, q, p.len / 2 - HL(p.len) - SLIDE_GAP / 2, HW + SLIDE_GAP / 2);
        let to = null;
        for (let k = 1; k * SLIDE_STEP <= room; k++) {
            const t = k * SLIDE_STEP;
            const w = {...v, x: v.x + DX[a] * t, y: v.y + DY[a] * t};
            if (!corners(w, v.len / 2 - .02, .48).every(([x, y]) => inside(box, x, y, .06)) || !up && shade(level, s, w) > dark)
                break;
            if (t >= SLIDE_MIN && !near.some(o => touches(w, o)))   // it may graze a neighbor on the way, but not stop there
                to = [w.x, w.y];
        }
        return to;
    }

// The places a valet can take vehicle i: [{way, to, level}], and whether any was left out because it would make a ring.
    function valet(level, s, i) {
        const spots = [];
        let trap = false;
        for (const way of [1, -1]) {
            const to = rollTo(level, s, i, way);
            if (!to)
                continue;
            const next = place(level, {[i]: to});
            if (ringed(next, s))
                trap = true;
            else
                spots.push({way, to, level: next});
        }
        return {spots, trap};
    }

// Which valet moves made room that another vehicle then used? s.room is {moves: [{i, from}], used}: the moves nobody has made use
// of yet, with where the vehicle stood before, and how many somebody has. A move was of use if the vehicle would be in the way
// now, had it stayed. If it has left the lot since, it wasn't. Call this just before vehicle i drives out (no way), or before a valet
// takes it one way (1 or -1). level must not be turned, because phones can turn a level between two moves.
    function madeRoom(level, s, i, way) {
        const {moves, used} = s.room || {moves: [], used: 0};
        const v = level.vehicles[i];
        const roll = l => {
            const to = rollTo(l, s, i, way);
            return to ? Math.hypot(to[0] - v.x, to[1] - v.y) : 0;
        };
        const inTheWay = m => {
            if (m.i === i || s.out[m.i])
                return false;
            const before = place(level, {[m.i]: m.from});
            return way ? roll(before) < roll(level) - SLIDE_STEP / 2 : before.blockers[i].includes(m.i);
        };
        const hits = moves.filter(inTheWay);
        const rest = moves.filter(m => !hits.includes(m));
        s.room = {
            moves: way ? [...rest, {i, from: [v.x, v.y]}] : rest,
            used: used + new Set(hits.map(m => `${m.i} ${m.from}`)).size      // rolling back and forth between two places counts once
        };
        return s.room.used;
    }

// The space where someone of color c would board: the matching vehicle with the fewest seats left, or -1.
    function rideFor(level, s, c) {
        let best = -1;
        let left = 99;
        s.bays.forEach((b, k) => {
            if (!b || s.colors[b.v] !== c)
                return;
            const l = SEATS[level.vehicles[b.v].len] - b.n;
            if (l < left) {
                left = l;
                best = k;
            }
        });
        return best;
    }

// People in the waiting area board first when their ride comes, then the line moves up as far as it can.
    function board(level, s, log) {
        for (; ;) {
            let k = s.aside ? rideFor(level, s, s.aside.c) : -1;
            let q;
            const aside = k >= 0;
            if (aside) {
                q = s.aside.from++;
                if (!--s.aside.n)
                    s.aside = null;
            }
            else {
                if (s.q >= level.queue.length || (k = rideFor(level, s, level.queue[s.q])) < 0)
                    return;
                q = s.q++;
            }
            const b = s.bays[k];
            b.n++;
            if (log)
                log.push({t: 'board', bay: k, v: b.v, n: b.n, q, aside});
            if (b.n === SEATS[level.vehicles[b.v].len]) {
                s.bays[k] = null;
                if (log)
                    log.push({t: 'leave', bay: k, v: b.v});
            }
        }
    }

// How many people of one color stand together at the front of the line.
    function group(level, s) {
        let n = 0;
        while (s.q + n < level.queue.length && level.queue[s.q + n] === level.queue[s.q])
            n++;
        return n;
    }

// Send that group to the waiting area, so the line goes on without them.
    function setAside(level, s, log) {
        const n = group(level, s);
        if (s.aside || !n)
            return 0;
        s.aside = {c: level.queue[s.q], n, from: s.q, base: s.q};
        s.q += n;
        if (log)
            log.push({t: 'aside', n, from: s.aside.from});
        board(level, s, log);
        return n;
    }

// Move vehicle i to the first empty loading space, even a paid one. Changes s; returns the space or -1.
    function send(level, s, i, log, lift) {
        const bay = s.bays.indexOf(null);
        if (s.out[i] || bay < 0 || (!lift && blocker(level, s, i) >= 0))
            return -1;
        s.out[i] = 1;
        s.bays[bay] = {v: i, n: 0};
        board(level, s, log);
        return bay;
    }

// The paid space the next vehicle would take, or -1 when a free one is empty or everything is taken.
    function paidSpace(level, s) {
        const k = s.bays.indexOf(null);
        return k >= level.bays ? k : -1;
    }

    const won = (level, s) => s.q === level.queue.length && !s.aside;
// Out of free spaces. The solver and the shuffle never count on the paid ones.
    function stuck(level, s) {
        const k = s.bays.indexOf(null);
        return (k < 0 || k >= level.bays) && !won(level, s);
    }

// Depth-first search. Returns {moves} , {moves:null} when proved lost, or {unknown:true} at the limit.
    function solve(level, s0, limit = 20000) {
        const seen = new Set();
        let nodes = 0;
        let over = false;
        const go = s => {
            if (won(level, s))
                return [];
            if (stuck(level, s))
                return null;
            const key = s.out.join('') + s.bays.map((b, k) => (b && k >= level.bays ? '*' : '') + (b ? b.v + ':' + b.n : b)).sort().join() + (s.aside ? s.q + '/' + s.aside.n : '');
            if (seen.has(key))
                return null;
            seen.add(key);
            if (++nodes > limit) {
                over = true;
                return null;
            }
            const soon = {};
            for (let k = level.queue.length - 1; k >= s.q; k--)
                soon[level.queue[k]] = k;
            if (s.aside)
                soon[s.aside.c] = s.q;
            const held = new Set(s.bays.filter(Boolean).map(b => s.colors[b.v]));
            const cost = i => soon[s.colors[i]] + (held.has(s.colors[i]) ? 30 : 0);
            for (const i of freeList(level, s).sort((a, b) => cost(a) - cost(b))) {
                const n = copy(s);
                send(level, n, i);
                const m = go(n);
                if (m)
                    return [i, ...m];
                if (over)
                    return null;
            }
            return null;
        };
        const moves = go(s0);
        return moves ? {moves, nodes} : over ? {unknown: true, nodes} : {moves: null, nodes};
    }

// How often a casual player loses: usually sends the front person's color, sometimes anything.
    function lossRate(level, r, runs = 40) {
        let lost = 0;
        for (let k = 0; k < runs; k++) {
            const s = start(level);
            while (!won(level, s) && !stuck(level, s)) {
                const f = freeList(level, s);
                const m = f.filter(i => s.colors[i] === level.queue[s.q]);
                send(level, s, pick(r, m.length && r() < .85 ? m : f));
            }
            if (!won(level, s))
                lost++;
        }
        return lost / runs;
    }

// From level 6, the levels without an ordinary deck take turns being a special night. Same rules, unusual lot.
// lens: the vehicle lengths in use. big: width in cells of a deck that runs the full depth of the lot. patient: pack the lot
// with more tries, because slanted vehicles leave it half empty otherwise. mixed: levels where a larger share of the vehicles
// than this are parallel to each other are less likely to be chosen. A slant night was too easy without these two and a higher target.
    const NIGHTS = [
        {night: 'bus', lens: [3]},
        {night: 'slant', diag: 1, patient: true, mixed: .6, target: 1},
        {night: 'deck', decks: 1, big: 7, cols: 12, rows: 7}
    ];
    const FIRST_NIGHT = 6;

// How fast the levels grow. At 1, a good player could hardly lose before level 10; at 2, trouble starts around level 5.
    const RAMP = 2;
// The largest lot from each level on, in cells across and down. Lots grow to the first of these by level 6. The later steps
// draw every vehicle smaller, so there are only two.
    const LOTS = [[1, 14, 8], [10, 15, 8], [13, 16, 9]];

    function settings(n) {
        const [, cols, rows] = LOTS.findLast(([from]) => n >= from);
        const night = n >= FIRST_NIGHT && n % 3 === 0 ? NIGHTS[(n - FIRST_NIGHT) / 3 % NIGHTS.length] : null;
        const step = 1 + (n - 1) * RAMP;
        return {
            cols: Math.min(cols, 9 + Math.floor((step - 1) / 2)),
            rows: Math.min(rows, 5 + Math.floor(step / 3)),
            colors: Math.min(7, 3 + Math.floor(n / 2)),      // each number lasts two levels: 3, 4, 4, 5, 5, 6, 6, 7
            fill: Math.min(.9, .55 + step * .04),
            diag: n < 2 ? 0 : Math.min(.45, .2 + step * .03),
            decks: n < 4 || n % 3 === 0 ? 0 : n >= 7 && n % 2 === 0 ? 2 : 1,
            bays: 4,
            open: step < 3 ? 2 : step < 7 ? 3 : 4,
            target: Math.min(.92, .05 + step * .07),
            ...night
        };
    }

// When to stop packing: after this many vehicles in a row found no place, each after this many tries.
    const PACK = {misses: 6, tries: 90};
    const PATIENT = {misses: 12, tries: 300};

// Fill a box with vehicles. Of several places that fit, take the one that sits snugly against its neighbors.
    function pack(r, box, fill, diag, ok, lens, {misses, tries} = PACK) {
        const vs = [];
        const ou = r();
        const ov = r();
        let area = 0;
        const probe = (x, y) => !inside(box, x, y, 0) || vs.some(w => {
            const p = x - w.x;
            const q = y - w.y;
            return Math.abs(p * DX[w.a] + q * DY[w.a]) < w.len / 2 && Math.abs(q * DX[w.a] - p * DY[w.a]) < .5;
        });
        for (let miss = 0; miss < misses && area < fill * box.w * box.h;) {
            const tilt = r() < diag;
            let best = null;
            let top = -1;
            for (let t = 0, fits = 0; t < tries && fits < 14; t++) {
                const len = pick(r, lens || (area < box.w * box.h * .25 ? [3, 3, 2.5, 2] : [2, 2, 2.5, 2.5, 3]));
                const v = {len, a: tilt ? pick(r, [1, 3]) : r() < .55 ? 0 : 2};
                if (tilt) {   // a grid turned by 45 degrees, so tilted ones sit flush together
                    const u = (Math.floor(r() * 120) - 60 + ou) / 4;
                    const w = Math.floor(r() * 32) - 16 + ov;
                    v.x = box.x + box.w / 2 + u * DX[v.a] - w * DY[v.a];
                    v.y = box.y + box.h / 2 + u * DY[v.a] + w * DX[v.a];
                }
                else {
                    const h = v.a === 0;
                    const a = h ? len : 1;
                    const b = h ? 1 : len;
                    if (a > box.w || b > box.h)
                        continue;
                    const slot = (room, half) => half ? Math.floor(r() * (room * 2 + 1)) / 2 : Math.floor(r() * (room + 1));   // half-cell steps lengthwise
                    v.x = box.x + slot(box.w - a, h) + a / 2;
                    v.y = box.y + slot(box.h - b, !h) + b / 2;
                }
                if (!corners(v, len / 2 - .02, .48).every(([x, y]) => inside(box, x, y, .06)) || vs.some(w => overlap(v, w)) || (ok && !ok(v)))
                    continue;
                fits++;
                let snug = 0;
                for (const [x, y] of corners(v, len / 2 + .25, .3).concat(corners(v, len / 2 - .4, .75), corners(v, .1, .75)))
                    if (probe(x, y))
                        snug++;
                if (snug + len * .7 > top) {
                    top = snug + len * .7;
                    best = v;
                }
            }
            if (best) {
                vs.push(best);
                area += best.len;
            }
            else
                miss++;
        }
        return vs;
    }

    function layout(r, o) {
        const {cols, rows} = o;
        const decks = [];
        const sides = shuffled(r, [0, 1]);
        for (let k = 0; k < o.decks; k++) {              // decks sit in corners or run down one side
            const h = o.big || (r() < .35 && o.decks < 2) ? rows : Math.min(rows, 3 + Math.floor(r() * 2));
            const w = o.big || (h === rows ? 4 : 4 + Math.floor(r() * 2));
            decks.push({x: sides[k] ? cols - w : 0, y: r() < .5 ? 0 : rows - h, w, h});
        }
        const lot = {x: 0, y: 0, w: cols, h: rows};
        // On the ground, a vehicle is either fully hidden by a deck or shows a good piece of itself.
        const vs = pack(r, lot, o.fill, o.diag, v => decks.every(d => {
            let out = 0;
            for (let k = 0; k <= 20; k++) {
                const t = (k / 10 - 1) * HL(v.len);
                if (!inside(d, v.x + t * DX[v.a], v.y + t * DY[v.a], 0))
                    out++;
            }
            const hid = corners(v).every(([x, y]) => inside(d, x, y, .06));
            const share = out / 21 * v.len;
            v.under = hid ? decks.indexOf(d) : v.under >= 0 ? v.under : -1;
            return hid || out === 21 || share > .9;
        }), o.lens, o.patient ? PATIENT : PACK);
        for (const v of vs) {
            v.up = -1;
            v.under = decks.findIndex(d => corners(v).every(([x, y]) => inside(d, x, y, .06)));
        }
        decks.forEach((d, k) => {
            for (const v of pack(r, d, .72, o.diag, v => [v.a, v.a + 4].some(a => dropsOff(v, a, d, cols, rows)), o.lens))
                vs.push({...v, up: k, under: -1});
        });
        // Peel from the outside in. Each vehicle gets a direction that is clear once the earlier ones are gone.
        const ways = vs.map(v => [v.a, v.a + 4].filter(a => v.up < 0 || dropsOff(v, a, decks[v.up], cols, rows)).map(a => ({
            a, len: toEdge({...v, a}, cols, rows),
            by: vs.map((w, j) => j).filter(j => vs[j] !== v && (v.up < 0 && vs[j].up >= 0 && (vs[j].up === v.under || deckGap(v, decks[vs[j].up], a) < Infinity) || (v.up >= 0) === (vs[j].up >= 0) && gapTo(v, vs[j], a) < Infinity))
        })));
        const here = new Set(vs.keys());
        const kept = [];
        while (here.size) {
            const options = [];
            for (const i of here)
                for (const w of ways[i])
                    if (!w.by.some(j => here.has(j)))
                        options.push([i, w]);
            if (!options.length) {                         // a knot: undo it by dropping as few vehicles as possible
                let few = null;
                for (const i of here)
                    for (const w of ways[i]) {
                        const b = w.by.filter(j => here.has(j));
                        if (!few || b.length < few.length)
                            few = b;
                    }
                few.forEach(j => here.delete(j));
                continue;
            }
            const a = pick(r, options);
            const b = pick(r, options);
            const [i, w] = a[1].len > b[1].len ? a : b;      // favor long lanes
            here.delete(i);
            kept.push({...vs[i], a: w.a});
        }
        return {
            vehicles: shuffled(r, kept),
            decks: decks.filter((_, k) => kept.filter(v => v.up === k).length > 2 && kept.filter(v => v.under === k).length > 1).length === decks.length ? decks : null
        };
    }

// Play a level backwards from an answer: choose an exit order, then write the line that suits it.
    function attempt(r, o) {
        const plan0 = layout(r, o);
        if (!plan0.decks)
            return null;   // a deck with nothing on it or nothing under it
        const level = link({cols: o.cols, rows: o.rows, ...plan0, bays: o.bays});
        const n = level.vehicles.length;
        level.colors = shuffled(r, Array.from({length: n}, (_, i) => i % o.colors));
        const out = Array(n).fill(0);
        const open = [];
        const queue = [];
        const plan = [];
        for (; ;) {
            while (open.length < o.open) {
                const f = freeList(level, {out}).filter(i => !open.some(b => level.colors[b.v] === level.colors[i]));
                if (!f.length)
                    break;
                const i = pick(r, f);
                out[i] = 1;
                plan.push(i);
                open.push({v: i, left: SEATS[level.vehicles[i].len]});
            }
            if (!open.length)
                break;
            const b = pick(r, open);
            const k = Math.min(b.left, 2 + Math.floor(r() * 5));
            for (let j = 0; j < k; j++)
                queue.push(level.colors[b.v]);
            b.left -= k;
            if (!b.left)
                open.splice(open.indexOf(b), 1);
        }
        if (plan.length < n)
            return null;
        level.queue = queue;
        level.plan = plan;
        const s = start(level);
        for (const i of plan)
            if (send(level, s, i) < 0)
                return null;   // replay the answer under the real rules
        return won(level, s) ? level : null;
    }

// Every game has a name, and the name decides its levels. "First game" is seed 0, the original set.
    function seedOf(name) {
        const t = String(name).trim().toLowerCase().replace(/\s+/g, ' ');
        if (t === 'first game')
            return 0;
        let h = 2166136261;
        for (let i = 0; i < t.length; i++)
            h = Math.imul(h ^ t.charCodeAt(i), 16777619);
        return h >>> 0;
    }

// The share of the vehicles that are parallel to each other, in a lot where all of them are slanted: from .5 to 1.
    function parallel(vehicles) {
        const share = vehicles.filter(v => v.a % 4 === 1).length / vehicles.length;
        return Math.max(share, 1 - share);
    }

    function makeLevel(n, seed = 0, bays = 4, paid = 0) {
        const r = rng((n * 7919 + 17) ^ seed);
        const o = settings(n);
        let best = null;
        let gap = 9;
        for (let k = 0, good = 0; k < 200 && good < 16; k++) {
            const l = attempt(r, o);
            if (!l)
                continue;
            good++;
            l.loss = lossRate(l, r);
            const full = l.vehicles.reduce((a, v) => a + (v.up < 0 ? v.len : 0), 0) / (o.cols * o.rows);
            const same = o.mixed ? Math.max(0, parallel(l.vehicles) - o.mixed) : 0;
            const off = Math.abs(l.loss - o.target) + 2 * Math.max(0, .74 - full) + 2 * same;   // right difficulty, a crowded lot, and mixed angles
            if (off < gap) {
                gap = off;
                best = l;
            }
        }
        best.n = n;
        best.night = o.night;
        best.bays = bays;                    // built to be winnable with 4, so more spaces only make it easier
        best.paid = paid;
        // Levels are built with strict blocking, then played with near misses forgiven. That only removes
        // blockers, so the answer found above still works.
        return link(best, GRAZE);
    }

// Swap colors among parked vehicles of equal size, so seats per color still match the line.
// Only returns a shuffle the solver can win from.
    function recolor(level, s, r) {
        const groups = LENS.map(len => level.vehicles.map((_, i) => i).filter(i => !s.out[i] && level.vehicles[i].len === len)).filter(g => g.length > 1);
        if (!groups.length)
            return null;
        for (let k = 0; k < 65; k++) {
            const t = copy(s);
            if (k < 25)
                for (const ids of groups) {                      // first try mixing everything
                    const c = shuffled(r, ids.map(i => s.colors[i]));
                    ids.forEach((i, j) => {
                        t.colors[i] = c[j];
                    });
                }
            else
                for (let j = k < 45 ? 6 : 3; j > 0; j--) {  // then fewer and fewer swaps
                    const g = pick(r, groups);
                    const a = pick(r, g);
                    const b = pick(r, g);
                    [t.colors[a], t.colors[b]] = [t.colors[b], t.colors[a]];
                }
            if (t.colors.every((c, i) => c === s.colors[i]))
                continue;
            if (solve(level, t, 1500).moves)
                return t;
        }
        const swaps = groups.flatMap(g => g.flatMap((a, k) => g.slice(k + 1).map(b => [a, b])));
        for (const [a, b] of shuffled(r, swaps)) {                   // at last every single swap, so as not to miss a simple way out
            if (s.colors[a] === s.colors[b])
                continue;
            const t = copy(s);
            [t.colors[a], t.colors[b]] = [t.colors[b], t.colors[a]];
            if (solve(level, t, 1500).moves)
                return t;
        }
        return null;
    }

    const Rules = {
        GEN,
        DX,
        DY,
        HL,
        HW,
        GRAZE,
        SEATS,
        rng,
        seedOf,
        corners,
        overlap,
        gapTo,
        deckGap,
        toEdge,
        deckBusy,
        makeLevel,
        start,
        copy,
        blocker,
        decksOnly,
        isEarly,
        isRescue,
        isPrevention,
        noteValet,
        dugOut,
        madeRoom,
        place,
        backwards,
        canBack,
        turn,
        turnBack,
        ringed,
        rollTo,
        valet,
        freeList,
        send,
        group,
        setAside,
        paidSpace,
        won,
        stuck,
        solve,
        recolor
    };
    if (typeof module === 'object')
        module.exports = Rules;
    else
        globalThis.Rules = Rules;
}

// Where's My Ride? drawing, animation, coins and saving. The rules live in rules.js.
'use strict';   // also needed by Safari 17.0, which otherwise loses track of the variables in this block
{
// The board from top to bottom: the sidewalk with the line, the loading spaces, the avenue, the lot, and a road around the lot.
// Every pixel saved above the lot makes the whole board bigger, but traffic needs the room: run the traffic test after a change.
    const R = Rules;
    const C = 40;
    const ROAD = 38;
    const AVE = 64;
    const KEY = 'loading-zone-1';
    const BOARD = 'loading-zone-scores';
    const STATS = 'loading-zone-stats';
    const SITE = 'https://xangregg.github.io/wheres-my-ride/';     // for shared results: the page itself may be open from a file
    const BEST = 2500;                 // ms that a new best is announced
    const COPIED = 2000;               // ms the Share button says so
// Venues that send people to the curb, mostly made up, with names from around Chapel Hill and North Carolina. A game's venue also decides its levels.
    const PLACES = [
        'Cogswell', 'Chapel Hill', 'Durham', 'Raleigh', 'Briar Creek', 'Boylan Heights', 'Glenwood', 'Fuquay-Varina',
        'Wilmington', 'New Bern', 'Asheville', 'Boone', 'Wilson', 'Mebane', 'Apex', 'Lakewood', 'Cary',
        'Cape Fear', 'Lake Forest', 'Braggtown', 'Hayti', 'Hillandale', 'Carrboro', 'Hillsborough', 'Meadowmont',
        'Franklin', 'Northside', 'Haw River', 'Saxapahaw', 'Rosemary', 'Cornwallis', 'Calvander'
    ];
    const KINDS = [
        'Grand Hotel', 'Hotel', 'Opera House', 'Concert Hall', 'Theater', 'Arena', 'Stadium', 'Ballroom', 'Museum',
        'Convention Center', 'Meeting House', 'Cinema', 'Food Hall', 'Aquarium',
        'Planetarium', 'Resort', 'Lounge', 'Supper Club', 'Spa', 'Music Hall', 'Comedy Club', 'Water Park'
    ];
// The storage keys keep the game's first name, Loading Zone, so that saved games and scores carry over.
    const PRICE = {hold: 50, swap: 50, lift: 50, reverse: 30, valet: 20, peek: 20, shuffle: 90};
    const RISE = {hold: 10, swap: 10, lift: 10, reverse: 10, valet: 5};      // coins; each use of one of these adds this to its own price, until the next level
    const ROLL = 450;                  // ms for a price to turn to its new value
    const POWERS = Object.keys(PRICE);
// How many riders have to be served in a game before each power-up appears, one at a time, from the middle of level 2 to early in
// level 5. The same in every game, so that scores compare. Nearly always that is during a level, not as it ends. Peek comes with the decks.
    const OPENS = {valet: 120, hold: 200, lift: 250, swap: 330, reverse: 400, shuffle: 500};
// Every board has the same spaces. The ones that aren't free cost coins each time a vehicle parks there, and open at a level of their own.
    const SPACES = 6;
    const SPACE_PRICE = [60, 85];      // coins, for the first paid space and the second. More than a first Airlift or swap, which take more thought
    const PAID_FROM = 2;               // level
// Blue and purple differ in lightness as well as hue, so that red-green color-blind players can tell them apart.
// Name, paint, arrow, and the line around the roof of a van or bus. The lines are see-through white, or black on white, and stand out
// about equally: a difference of 8 from the paint in OKLab (x 100). One strength for all was barely visible on yellow and strong on purple.
    const COLORS = [
        ['red', '#e8402a', '#ffffff3b'], ['blue', '#2b7de0', '#ffffff32'], ['yellow', '#ffcf33', '#ffffff77'], ['green', '#2fa35a', '#ffffff39'],
        ['purple', '#823caa', '#ffffff29'], ['pink', '#ff9ec4', '#ffffff5c'], ['white', '#f4f4f1', '#0000001c']
    ];
    const DOTS = ['🔴', '🔵', '🟡', '🟢', '🟣', '🌸', '⚪'];      // the same colors, for shared results. There is no pink circle
    const HAIR = ['#3b2a20', '#4a2f1e', '#1f1b1b', '#2c2320', '#5a3a26', '#33291f'];
    const KIND = {2: 'car', 2.5: 'van', 3: 'bus'};
    const WAY = ['right', 'down and right', 'down', 'down and left', 'left', 'up and left', 'up', 'up and right'];
// Name, free loading spaces, coins to start with. The choice holds for a whole game.
    const MODES = {easy: ['Easy', 5, 100], medium: ['Medium', 5, 50], hard: ['Hard', 4, 0]};
// All of them pay when a level is won. Rewards are small for the ones that come to anyone who keeps playing. The easy first levels don't count toward some others.
    const COUNTS_FROM = 4;             // level
    const EARLY_CALLS = 2;             // in one level, for Thinking ahead
    const FUMES = 40;                  // coins, for Running on fumes
    const BANK = 400;                  // coins, for Rainy day fund
    const HOLE = 2;                    // vehicles to clear out of the way of one that is needed, for Make a hole
    const ROOM = 3;                    // valet moves in one level that made room for another vehicle, for Room to maneuver
    const MIX = 5;                     // different power-ups in one level, for Power trip
    const GROUP = 12;                  // riders sent to the waiting area at once, for Standing room only. About half of the early levels have that many in a row
    const SPARE = 3;                   // free spaces there have to be for Ounce of prevention. Of 4 on Hard, all would have to be free
    const CONVOY = 4;                  // vehicles leaving on one move. In simulations, 3 came by themselves on nearly every level
    const ACH = [
        ['bus', 'Bus depot', 'Fill 25 buses', 20],
        ['crowd', 'Crowd mover', 'Board 1,000 passengers', 30],
        ['ten', 'Head dispatcher', 'Finish level 10', 60],
        ['bank', 'Rainy day fund', `Bank ${BANK} coins`, 50],
        ['broke', 'Running on fumes', `From level ${COUNTS_FROM}, win with under ${FUMES} coins`, 50],
        ['clean', 'Smooth operator', `From level ${COUNTS_FROM}, win 5 in a row, no restarts or power-ups`, 60],
        ['all', 'Full service', `Use all ${POWERS.length} power-ups`, 50],
        ['mix', 'Power trip', `Use ${MIX} different power-ups in one level`, 50],
        ['aside', 'Standing room only', `Send ${GROUP} riders to the waiting area at once`, 30],
        ['pair', 'Matching pair', 'Load 2 vehicles of one color at once', 10],
        ['triple', 'Triple parked', `From level ${COUNTS_FROM}, load 3 vehicles of one color at once`, 50],
        ['convoy', 'Convoy', `From level ${COUNTS_FROM}, send off ${CONVOY} full vehicles at once`, 50],
        ['early', 'Thinking ahead', `Call ${EARLY_CALLS} rides early, when a match was free`, 40],
        ['ounce', 'Ounce of prevention', `With ${SPARE} spaces free, save a lost level with a power-up (not Color shuffle)`, 50],
        ['hole', 'Make a hole', `With no match free, clear ${HOLE} vehicles to reach one`, 40],
        ['room', 'Room to maneuver', `Make ${ROOM} valet moves in a level that open the way for others`, 50],
        ['first', 'Instant gratification', 'Clear a deck before sending anything else', 40],
        ['last', 'Delayed gratification', 'Before clearing a deck, send every other vehicle that can leave', 40],
        ['leap', 'Leap of faith', 'Uncover the only match with one space left, no Peek or restart', 50],
        ['both', 'Elevated priorities', 'Clear two decks before sending anything else', 100]
    ];
    const LATER = ['triple', 'convoy'];     // on the first levels, only a message: there they carry almost no risk
    const ONCE = ['pair', 'all'];      // no message when these happen again: one is too common, and the other stays true
    const $ = id => document.getElementById(id);
    const svg = $('scene');
    const calm = matchMedia('(prefers-reduced-motion:reduce)');
// Phones, upright or on their side, get a layout of their own: the board edge to edge, messages in the road, a row of small
// power-up buttons instead of the full ones, and, when upright, a menu for the rest.
    const SMALL_SCREEN = matchMedia('(max-width: 600px), (max-width: 950px) and (max-height: 500px)');
    const TAP = matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click';
    const UPRIGHT = matchMedia('(orientation: portrait)');
    const BARS = 112;                  // px of an upright phone's screen that the board can't use. The same number is in the styles
    const HOLD = 350;                  // ms a finger rests on a vehicle to look at its way out. A shorter touch is a tap
    const DRIFT = 10;                  // px it may move meanwhile
    const REACH = 14;                  // px a finger may miss a vehicle by
    const sizeUp = () => document.documentElement.classList.toggle('small', SMALL_SCREEN.matches);
    sizeUp();

    const fresh = (name, mode) => ({
        name,
        mode,
        ended: 0,
        coins: MODES[mode][2],
        max: 1,
        n: 1,
        ach: {},
        run: 0,
        bus: 0,
        ppl: 0,
        most: 0,
        used: {},
        spoiled: false,
        restarts: 0,
        again: 0,
        moves: 0,
        trail: [[0, MODES[mode][2]]],
        start: null,
        game: null,
        v: 2
    });   // spoiled: restarted or used a power-up in this level. again: the last level that was restarted. start: what a restart puts back, {n, coins, used, moves, points}.
       // moves: vehicles sent and power-ups used. trail: the coins after every change, as [moves, coins, achievements paid], for the graph in the
       // high scores; null in a game that began before it was kept. A restart takes back both, so the graph has only the attempts that counted.
       // most: the most riders served so far, which a restart leaves alone, so that a power-up stays once it has appeared
    let save = {...fresh('First game', 'medium'), sound: false, fast: false};
    let scores = [];
// Kept for good, apart from the high scores, which drop the lowest games. Games and what they add up to are by difficulty:
// {games, levels, ppl, restarts, topLevel}. used and ach count how often each power-up or paid space was used and each
// achievement was earned.
    const noStats = () => ({since: Date.now(), modes: {}, used: {}, ach: {}});
    let stats = noStats();
    let level;                         // as it is drawn: with valet moves, and turned on some phones
    let flat;                          // as it was made
    let flipped;                       // as it is drawn, but with every vehicle facing the other way
    let turned = false;
    let s;
    let moved;
    let peek = false;
    let paid = false;
    let epoch = 0;
    let chain;
    let bayFree;
    let seen;
    let vis;
    let shuffling = false;
    let pick = '';
    let first = -1;                    // choosing vehicles for 'lift', 'reverse', 'swap' or 'valet'; first: the one already picked for a swap or a valet
    let leapt = -1;                    // the deck that hides a Leap of faith, until it lifts
    let armed = '';                    // the small button that was tapped once and is waiting for a second tap
    let uses = {};                     // how often each power-up was used in this level
    let asked = null;                  // {i, t}: the vehicle that was offered a paid space, and when
    let at = {};                       // where a valet has put vehicles in this level: index to [x, y], as if the lot had not been turned

    const store = () => {
        save.game = {gen: R.GEN, n: save.n, s, moved, peek, paid, uses, at};
        try { localStorage.setItem(KEY, JSON.stringify(save)); }
        catch { /* play on without saving */ }
    };
// Messages are pills that stack in a corner of the board and fade away. Kinds: 'ask' stays until it is answered,
// 'win' is an achievement, 'tip' lingers. Repeating a message replaces the old copy. icon: a picture to copy to the front.
    function say(text, kind = '', icon = null) {
        const box = $('say');
        for (const p of [...box.children])
            if (p.textContent === text || kind === 'ask' && p.dataset.kind === 'ask')
                p.remove();
        if (!text)
            return;
        const p = document.createElement('p');
        p.textContent = text;
        if (icon)
            p.prepend(icon.cloneNode(true));
        p.dataset.kind = kind;
        box.append(p);
        while (box.children.length > 4)
            box.querySelector('p:not([data-kind=ask])').remove();
        if (kind !== 'ask')
            setTimeout(() => {
                p.classList.add('bye');
                setTimeout(() => p.remove(), 450);
            }, (kind === 'tip' ? 6000 : kind === 'win' ? 4500 : 2500) + text.length * 25);
    }

    const answered = () => $('say').querySelectorAll('[data-kind=ask]').forEach(p => p.remove());

// ---------- sound ----------
    const sound = (...what) => save.sound && Sound.play(...what);      // the sounds are in sound.js

// ---------- geometry ----------
// Two shapes of curb. slant: degrees between a loading space and the curb. Flatter is shorter, but vehicles turning in then
// hit the one beside them. width: room for the loading spaces, however small the lot is. A wider board would shrink sooner in
// a narrow window. rows: the front row of the line and the ones behind it. sidewalk: its depth.
// NARROW is for tall screens, where width is what limits the size. It has a third row, so that as many riders are in sight.
    const curb = o => {
        const sx = Math.cos(o.slant * Math.PI / 180);
        const sy = Math.sin(o.slant * Math.PI / 180);
        const bay = Math.round(120 * sy + 31 * sx + 4);
        return {...o, sx, sy, bay, top: o.sidewalk + bay + AVE};
    };
    const WIDE = curb({slant: 45, width: 560, sidewalk: 76, rows: [52, 18]});
    const NARROW = curb({slant: 75, width: 396, sidewalk: 96, rows: [72, 38, 15]});
    let shape;
    let SLANT;
    let SX;
    let SY;
    let Q;
    let BAY;
    let TOP;
    let LINE_Y;
    let LANE;
    let BAYY;
    function useShape(o) {
        shape = o;
        ({slant: SLANT, sx: SX, sy: SY, sidewalk: Q, bay: BAY, top: TOP, rows: [LINE_Y]} = o);
        LANE = Q + BAY + AVE / 2 - 2;
        BAYY = Q + BAY / 2 + 2;
    }
    const across = (cols, o) => Math.max(cols * C + 2 * ROAD, o.width);
    const down = (rows, o) => o.top + rows * C + ROAD;
    const W = () => across(level.cols, shape);
    const H = () => down(level.rows, shape);

// The lot is wider than it is deep, and an upright phone is the other way around. There, use whichever draws everything
// biggest: the lot as it is or turned, under either curb. The curb stays on top: with it, the board is nearly square, so
// turning all of it would gain next to nothing.
    function setLevel() {
        let best = 0;
        turned = false;
        useShape(WIDE);
        if (SMALL_SCREEN.matches && UPRIGHT.matches)
            for (const o of [WIDE, NARROW])
                for (const turn of [false, true]) {
                    const [cols, rows] = turn ? [flat.rows, flat.cols] : [flat.cols, flat.rows];
                    const size = Math.min(innerWidth / across(cols, o), (innerHeight - BARS) / down(rows, o));
                    if (size > best * 1.01) {        // not for a hair
                        best = size;
                        turned = turn;
                        useShape(o);
                    }
                }
        arrange();
    }

    const unturned = () => Object.keys(at).length ? R.place(flat, at) : flat;

    function arrange() {
        const now = unturned();
        level = turned ? R.turn(now) : now;
        flipped = turned ? R.turn(R.backwards(now)) : R.backwards(now);
    }

    const LX = () => (W() - level.cols * C) / 2;
    const pitch = () => Math.min(88, (W() - 24 - (BAY - 9) * SX / SY) / SPACES);
    const bayX = k => W() / 2 + (k - (SPACES - 1) / 2) * pitch();
// Parked at a slant, nose to the curb, whatever the length.
    const berth = (k, len) => {
        const d = (3 - len) * C / 2;
        return [bayX(k) + d * SX, BAYY - d * SY];
    };
    const home = v => [LX() + v.x * C, TOP + v.y * C];

// ---------- drawing ----------
    const TINT = .36;                  // how much darker windows are than the paint
    const HEADS = {2: 1, 2.5: 2, 3: 3};          // direction arrows, by length: they tell the sizes apart
    const HEAD_GAP = 16;               // px from one arrow to the next
    const SHIELD = {2.5: 10, 3: 6};    // px from front to back of a windshield: a van's is taller, unlike a bus's
    const ROOF = 4;                    // px from the side of a van or bus to the line around its roof
    function vehicle(i) {
        const v = level.vehicles[i];
        const [name, fill, line] = COLORS[s.colors[i]];
        const L = 2 * R.HL(v.len) * C;
        const w = 2 * R.HW * C;
        const x = -L / 2;
        const y = -w / 2;
        const glass = `fill="#000" fill-opacity="${TINT}"`;
        const pips = [];
        const hid = covered(i);
        const roof = v.len === 2 ? `<path d="M${x + 11} ${y + 4}H${L / 2 - 21}L${L / 2 - 13} ${y + 3}V${-y - 3}L${L / 2 - 21} ${-y - 4}H${x + 11}z" ${glass}/><rect x="${x + 14}" y="${y + 4}" width="${L - 36}" height="${w - 8}" rx="4" fill="${fill}" class="paint"/>`
            : `<rect x="${L / 2 - 5 - SHIELD[v.len]}" y="${y + 4}" width="${SHIELD[v.len]}" height="${w - 8}" rx="2" ${glass}/><rect x="${x + ROOF}" y="${y + ROOF}" width="${L - ROOF - 8 - SHIELD[v.len]}" height="${w - 2 * ROOF}" rx="4" fill="none" stroke="${line}" stroke-width="2" class="roof"/>`;
        for (let n = 0; n < R.SEATS[v.len]; n++) {
            const [a, b] = seat(v.len, n);
            pips.push(`<circle cx="${a}" cy="${b}" r="4.2"/>`);
        }
        const lead = v.len === 2 ? -1 : L / 2 - 25;
        const heads = Array.from({length: HEADS[v.len]}, (_, k) => lead - k * HEAD_GAP).map(a => `M${a - 7}-6.5 ${a + 1} 0 ${a - 7} 6.5`).join('');
        return `<g class="veh" data-i="${i}" ${hid ? 'aria-hidden="true"' : `tabindex="0" role="button" aria-label="${name} ${KIND[v.len]}, ${R.SEATS[v.len]} seats, facing ${WAY[v.a]}${v.up >= 0 ? ', on the deck' : ''}"`}>
<rect class="sh" x="${x}" y="${y}" width="${L}" height="${w}" rx="7" fill="#000" opacity=".28"/>
<rect class="body paint" x="${x}" y="${y}" width="${L}" height="${w}" rx="${v.len === 2 ? 9 : 6}" fill="${fill}" stroke="#0004" stroke-width="1.5"/>
<path d="M${L / 2 - 2} ${y + 4}v5M${L / 2 - 2} ${-y - 4}v-5" stroke="#fff6c9" stroke-width="3" stroke-linecap="round"/>${roof}
<path class="arrow" d="${heads}" fill="none" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>
<g class="haz">${[-1, 1].map(p => [-1, 1].map(q => `<circle cx="${p * (L / 2 - 4)}" cy="${q * (w / 2 - 4)}" r="4"/>`).join('')).join('')}</g><g class="seats">${pips.join('')}</g></g>`;
    }

    const seat = (len, n) => {
        const c = R.SEATS[len] / 2;
        const gap = len === 2 ? 12 : 18;
        return [((c - 1) / 2 - Math.floor(n / 2)) * gap - (len === 2 ? 4 : 6), n % 2 ? 5.2 : -5.2];
    };
    const covered = i => {
        const u = level.vehicles[i].under;
        return u >= 0 && !s.out[i] && R.deckBusy(level, s, u);
    };

    function put(g, x, y, a, k = 1, up = 0) {        // up: height above the road, which only moves the shadow
        g._p = [x, y, a, k, up];
        g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a.toFixed(1)}) scale(${k.toFixed(3)})`);
        g.querySelector('.sh').setAttribute('transform', `rotate(${-a}) translate(${2.5 + up * 7} ${4 + up * 11}) rotate(${a})`);
    }

    function tree(x, y, r) {
        return `<circle cx="${x + 3}" cy="${y + 5}" r="${r}" fill="#0003"/><circle cx="${x}" cy="${y}" r="${r}" fill="var(--tree)"/><circle cx="${x - r * .25}" cy="${y - r * .28}" r="${r * .62}" fill="var(--tree2)"/>`;
    }

    function cone(x, y) {
        return `<g transform="translate(${x} ${y})"><rect x="-9" y="-6" width="20" height="18" rx="4" fill="#0004"/><rect x="-10" y="-9" width="20" height="18" rx="4" fill="#d9601a"/><circle r="7.5" fill="#ff8a1f"/><circle r="5" fill="#fff"/><circle r="2.8" fill="#ff8a1f"/></g>`;
    }

    function deck(d, k) {
        const x = LX() + d.x * C;
        const y = TOP + d.y * C;
        const w = d.w * C;
        const h = d.h * C;
        const lot = level.cols;
        // Railings on the sides that face the lot; the open sides meet the road.
        const rail = [d.x > 0 && `M${x + 3} ${y}V${y + h}`, d.x + d.w < lot && `M${x + w - 3} ${y}V${y + h}`, d.y > 0 && `M${x} ${y + 3}H${x + w}`, d.y + d.h < level.rows && `M${x} ${y + h - 3}H${x + w}`].filter(Boolean).join('');
        let marks = '';
        for (let a = 1; a < d.w; a++)
            for (let b = 1; b < d.h; b++)
                marks += `M${x + a * C - 3} ${y + b * C}h6m-3-3v6`;
        return `<g class="deck" data-d="${k}"><rect x="${x + 8}" y="${y + 13}" width="${w}" height="${h}" rx="4" fill="#000" opacity=".32"/><rect x="${x}" y="${y + 5}" width="${w}" height="${h}" rx="4" fill="var(--deck2)"/><rect class="slab" x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="var(--deck)"/><path d="${marks}" stroke="var(--deck2)" stroke-width="1.5"/><path d="${rail}" fill="none" stroke="#ffc62e" stroke-width="5"/><path d="${rail}" fill="none" stroke="#2a2d35" stroke-width="5" stroke-dasharray="9 9"/></g>`;
    }

// The line is one path. It starts at the van marker in the middle, runs left along the curb, curves back at the
// left end while everyone gets smaller, and runs right along the wall to the count of those out of sight. With a third
// row, it curves back again at the right end, and the count is at the left.
    const GAP = 24;
    const SMALL = .64;
    const PILL = 62;
    const stand = () => W() / 2 + (shape === NARROW ? -16 : 4);
    let spots = [];                    // [x, y, size] for each place in line
    let pillAt = [0, 0];               // where the count goes
    function layLine() {
        const [y1, y0, y2] = shape.rows;
        const r = (y1 - y0) / 2;
        const left = r + 24;
        const front = stand() - left;
        const bend = Math.PI * r;
        const r2 = (y0 - y2) / 2;
        const right = W() - (y2 ? r2 + 14 : PILL + 26);
        const back = right - left;
        const bend2 = Math.PI * r2;
        const end = PILL + 26;
        const spot = (d, size) => {
            if (d < front)
                return [stand() - d, y1, size];
            if ((d -= front) < bend)
                return [left - r * Math.sin(d / r), (y0 + y1) / 2 + r * Math.cos(d / r), size];
            if ((d -= bend) <= back)
                return [left + d, y0, size];
            if (!y2)
                return null;
            if ((d -= back) < bend2)
                return [right + r2 * Math.sin(d / r2), (y0 + y2) / 2 + r2 * Math.cos(d / r2), size];
            d -= bend2;
            return right - d >= end ? [right - d, y2, size] : null;
        };
        spots = [];
        for (let d = 0, p; ; d += GAP * p[2]) {
            const t = Math.min(1, Math.max(0, (d - front + 80) / (bend + 160)));
            if (!(p = spot(d, 1 - (1 - SMALL) * t * t * (3 - 2 * t))))
                break;
            spots.push(p);
        }
        const last = spots.at(-1);
        pillAt = [y2 ? last[0] - 14 - PILL : last[0] + 14, last[1] - 12];
    }

    const person = q => {
        const c = level.queue[q];
        return `<g class="legs"><ellipse cx="0" cy="-4" rx="5" ry="3.2" fill="#2a2f3a"/><ellipse cx="0" cy="4" rx="4.5" ry="3" fill="#2a2f3a"/></g><circle r="10" fill="${COLORS[c][1]}" stroke="#0006"/><circle r="3.8" fill="${HAIR[(q * 7 + c * 3) % 6]}"/>`;
    };

    function man(q) {
        return `<g class="man" data-q="${q}"><circle cx="1.5" cy="3" r="10" fill="#0003"/><circle class="halo" r="12.2"/>${person(q)}</g>`;
    }

// Riders out of sight: a candy-striped pill with one stripe for each color still among them.
    function pill(rest) {
        const g = svg.querySelector('#more');
        const key = [...new Set(rest)].sort().join();
        g.style.display = rest.length ? '' : 'none';
        if (g.dataset.key !== key) {
            g.dataset.key = key;
            const c = key.split(',');
            const w = PILL;
            const h = 24;
            let bars = '';
            for (let x = -h, k = 0; x < w; x += 7, k++)
                bars += `<path d="M${x} ${h}L${x + h} 0h7L${x + 7} ${h}z" fill="${(COLORS[c[k % c.length]] || COLORS[6])[1]}"/>`;
            g.querySelector('.bars').innerHTML = bars;
        }
        g.querySelector('text').textContent = `+${rest.length}`;
    }

// Painted on the sidewalk at the front of the line: a pad with a van seen from the side,
// in the color that needs a ride next, so it can be read at a glance. It follows the rules, not the animation:
// riders whose vehicle is already on its way don't count, even while they are still standing in line.
// The van faces the riders: facing away, it looked like an engine pulling them.
    const marker = (x, y) => `<g id="pad" transform="translate(${x} ${y})"><rect x="-16" y="-16" width="82" height="32" rx="16" fill="var(--pad)" stroke="#0004" stroke-width="1.5"/><g transform="translate(55.5 -9.8) scale(-1.12 1.12)"><path d="M1 15.5V4Q1 1.5 3.5 1.5H17Q19 1.5 20.2 3L24 8.2Q28 8.7 28 12V15.5z" fill="var(--sign)"/><path d="M3.8 4.3H9V8.7H3.8zM11 4.3H16V8.7H11zM18 4.3H18.3L21.5 8.7H18z" fill="var(--pad)"/><circle cx="7.5" cy="15.5" r="3.6" fill="var(--sign)" stroke="var(--pad)" stroke-width="1.8"/><circle cx="21.5" cy="15.5" r="3.6" fill="var(--sign)" stroke="var(--pad)" stroke-width="1.8"/></g></g>`;
// The waiting area: a painted box on the sidewalk, right of the van, where a group stands two deep.
    const AREA = () => [stand() + 82, LINE_Y - 19, W() - stand() - 98, 37];

    function waitSpot(k) {
        const [x, y, w] = AREA();
        const per = Math.floor((w - 14) / 15);
        return [x + 14 + Math.floor(k / 2) % per * 15, y + (k % 2 ? 26.5 : 11), .66];
    }

    function area(show) {
        const g = svg.querySelector('#area');
        const [x, y, w, h] = AREA();
        g.innerHTML = show ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9" fill="#ffc62e33" stroke="#d99400" stroke-width="2" stroke-dasharray="7 5"/>` : '';
    }

    function stands(q, k) {                       // person q in place k of the waiting area
        const [x, y, z] = waitSpot(k);
        svg.querySelector('#aside').insertAdjacentHTML('beforeend', man(q));
        const g = svg.querySelector('#aside').lastChild;
        g.style.transform = `translate(${x}px,${y}px) scale(${z})`;
        markNext();
    }

// After a win, s is already the start of the level again, but no one needs a ride until the next one.
    function tint() {
        const next = parading ? null : level.queue[s.q] ?? s.aside?.c;
        svg.querySelector('#pad').style.setProperty('--pad', COLORS[next]?.[1] ?? '#ffc62e');
    }

    function line() {
        const box = svg.querySelector('#line');
        const show = spots.length;
        const have = new Map([...box.children].map(e => [+e.dataset.q, e]));
        for (const [q, e] of have)
            if (q < seen || q >= seen + show)
                e.remove();
        let add = '';
        for (let q = seen; q < Math.min(seen + show, level.queue.length); q++)
            if (!have.has(q))
                add += man(q);
        if (add)
            box.insertAdjacentHTML('beforeend', add);
        for (const e of box.children) {
            const [x, y, k] = spots[e.dataset.q - seen];
            e.style.transform = `translate(${x}px,${y}px) scale(${k})`;
            e.style.opacity = .7 + .3 * (k - SMALL) / (1 - SMALL);
        }
        const left = level.queue.length - seen;
        pill(level.queue.slice(seen + show));
        markNext();
        svg.setAttribute('aria-label', `Parking lot. ${left} people waiting. Next: ` + upcoming(seen));
    }

// Ring the visible riders that the vehicle under the pointer would pick up, after those whose ride is already at the curb.
    function markNext() {
        const want = new Set();
        const i = laneOf;
        if (i >= 0 && !s.out[i] && !covered(i)) {
            const c = s.colors[i];
            let skip = 0;
            let take = R.SEATS[level.vehicles[i].len];
            for (const b of s.bays)
                if (b && s.colors[b.v] === c)
                    skip += R.SEATS[level.vehicles[b.v].len] - b.n;
            if (s.aside?.c === c)
                for (let k = 0; k < s.aside.n && take; k++) {
                    want.add(s.aside.from + k);
                    take--;
                }
            for (let q = s.q; q < seen + spots.length && take; q++)
                if (level.queue[q] === c) {
                    if (skip)
                        skip--;
                    else {
                        want.add(q);
                        take--;
                    }
                }
        }
        for (const e of svg.querySelectorAll('#line .man, #aside .man'))
            e.classList.toggle('next', want.has(+e.dataset.q));
    }

    function upcoming(q) {
        const a = [];
        while (q < level.queue.length && a.length < 4) {
            const c = level.queue[q];
            let k = 0;
            while (level.queue[q] === c) {
                q++;
                k++;
            }
            a.push(`${k} ${COLORS[c][0]}`);
        }
        return a.join(', ') || 'nobody';
    }

    function fillSeats(i, n) {
        car(i)?.querySelectorAll('.seats circle').forEach((c, k) => c.classList.toggle('on', k < n));
    }

// Draw everything from the current state and drop any running animation.
    function render() {
        epoch++;
        asked = null;
        shuffling = false;
        laneOf = -1;
        chain = Promise.resolve();
        bayFree = s.bays.map(() => Promise.resolve());
        trips = new Set();
        waiting = [];
        still = new Set();
        live = new Set();
        held = s.bays.map(b => b ? 1 : 0);
        order = 0;
        pumping = false;
        seen = s.q;
        vis = 0;
        layLine();
        const w = W();
        const h = H();
        const lx = LX();
        const pw = pitch() / 2;
        const lw = level.cols * C;
        const lh = level.rows * C;
        svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
        $('stage').style.setProperty('--road-y', `${(Q + BAY + AVE / 2) / h * 100}%`);
        let grid = '';
        for (let x = 1; x < level.cols; x++)
            for (let y = 1; y < level.rows; y++)
                grid += `M${lx + x * C - 3} ${TOP + y * C}h6m-3-3v6`;
        const y0 = Q + 5;
        const y1 = Q + BAY - 4;
        const rise = (y1 - y0) / 2;
        const sl = rise * SX / SY;
        const bays = s.bays.map((_, k) => {
            const x = bayX(k);
            const fee = SPACE_PRICE[k - level.bays];
            const closed = fee && !paidOpen();
            return `<path ${fee ? `class="fee" data-bay="${k}"` : ''} d="M${x - pw - sl} ${y1}L${x - pw + sl} ${y0}H${x + pw + sl}L${x + pw - sl} ${y1}z" fill="${fee && !closed ? '#ffc62e2b' : '#ffffff16'}"/><path d="M${x - pw - sl} ${y1}L${x - pw + sl} ${y0}M${x + pw - sl} ${y1}L${x + pw + sl} ${y0}" stroke="var(--mark)" stroke-width="3" stroke-linecap="round"/>${closed ? cone(x, BAYY) : fee ? `<g transform="translate(${x} ${BAYY}) rotate(${-SLANT})"><circle cx="-16" r="8" fill="#ffc62e" stroke="#d99400" stroke-width="3"/><text x="-2" y="8" font-size="23" fill="var(--mark)">${fee}</text></g>` : ''}`;
        }).join('');
        svg.innerHTML = `<defs><clipPath id="pc"><rect width="${PILL}" height="24" rx="12"/></clipPath><clipPath id="cp"><rect width="${w}" height="${h}" rx="${SMALL_SCREEN.matches ? 0 : 18}"/></clipPath></defs><g clip-path="url(#cp)">
<rect width="${w}" height="${h}" fill="var(--road)"/><rect width="${w}" height="${Q}" fill="var(--walk)"/><path d="M0 ${Q}H${w}" stroke="#ffc62e" stroke-width="5"/>
<path d="M20 ${LANE}H${w - 20}" stroke="var(--mark)" stroke-width="2.5" stroke-dasharray="14 12" opacity=".55"/>
${bays}<rect x="${lx}" y="${TOP}" width="${lw}" height="${lh}" rx="5" fill="var(--lot)"/><path d="${grid}" stroke="var(--mark)" stroke-width="1.5" opacity=".35"/>
${tree(4, h - 2, 21)}${tree(w - 4, h - 2, 21)}
<g id="lane"></g><g id="cars"></g><g id="edge"></g><g id="decks">${level.decks.map((d, k) => R.deckBusy(level, s, k) ? deck(d, k) : '').join('')}</g><g id="lane2"></g><g id="upper"></g><g id="edge2"></g><g id="spots"></g>${marker(spots[0][0], spots[0][1])}<g id="area"></g><g id="aside"></g><g id="line"></g><g id="walk"></g><g id="more" transform="translate(${pillAt})"><rect x="1.5" y="3" width="${PILL}" height="24" rx="12" fill="#0003"/><g clip-path="url(#pc)"><g class="bars"></g></g><rect width="${PILL}" height="24" rx="12" fill="none" stroke="#0005" stroke-width="1.2"/><rect x="8" y="4.5" width="${PILL - 16}" height="15" rx="7.5" fill="#fff"/><text x="${PILL / 2}" y="16.5" text-anchor="middle" font-size="12.5" fill="#1d2b22"></text></g></g>`;
        const at = (sel, ids) => {
            svg.querySelector(sel).innerHTML = ids.map(vehicle).join('');
        };
        const all = level.vehicles.map((_, i) => i);
        const bayed = s.bays.filter(Boolean).map(b => b.v);
        at('#cars', all.filter(i => !s.out[i] && level.vehicles[i].up < 0).concat(bayed));
        at('#upper', all.filter(i => !s.out[i] && level.vehicles[i].up >= 0));
        level.vehicles.forEach((v, i) => {
            if (!s.out[i])
                put(car(i), ...home(v), v.a * 45, 1, v.up >= 0 ? .25 : 0);
        });
        s.bays.forEach((b, k) => {
            if (b) {
                const g = car(b.v);
                park(g);
                put(g, ...berth(k, level.vehicles[b.v].len), -SLANT);
                fillSeats(b.v, b.n);
            }
        });
        svg.classList.toggle('peek', peek);
        area(s.aside);
        if (s.aside)
            for (let k = 0; k < s.aside.n; k++)
                stands(s.aside.from + k, s.aside.from + k - s.aside.base);
        line();
        hud();
        if (parading)
            parade(0);             // the phone was turned, say
        queueMicrotask(catchUp);   // once the caller has finished
    }

    const car = i => svg.querySelector(`.veh[data-i="${i}"]`);

    function park(g, seats = true) {
        g.classList.add('parked');
        if (seats)
            g.classList.add('loading');
        g.classList.remove('blk');
        g.removeAttribute('tabindex');
        g.removeAttribute('role');
    }

// ---------- animation ----------
    const pace = () => save.fast ? 2.2 : 1;

    function tween(ms, f) {                       // never resolves if the board was redrawn meanwhile
        const e = epoch;
        return new Promise(done => {
            if (calm.matches || document.hidden) {
                f(1);
                return done();
            }
            const t0 = performance.now();
            const d = ms / pace();
            const step = t => {
                if (e !== epoch)
                    return;
                const k = Math.min(1, Math.max(0, (t - t0) / d));
                f(k);
                k < 1 ? requestAnimationFrame(step) : done();
            };
            requestAnimationFrame(step);
        });
    }

    const wait = ms => calm.matches ? Promise.resolve() : tween(ms, () => {});

// ---------- traffic ----------
// A trip is {i, g, len, up, ms, at(k)}: where vehicle i will be at any moment. Trips are known in advance, so
// before one starts it is checked against every trip under way, and it waits until it can finish without a collision.
// A vehicle on its way in also has a path and d, how far along it is. If it can't go all the way yet, it leaves the
// lot anyway and holds on the road, but only where it is out of the way of every vehicle sent before it. Vehicles
// therefore only ever wait for earlier ones, and can't deadlock.
    let trips;
    let waiting;
    let still;                         // standing in the lot or holding
    let live;                          // not parked yet
    let held;                          // vehicles due in each space
    let order;
    let pumping;
    function touch(p, len, q, len2, room) {             // do two vehicles at [x, y, degrees] overlap?
        if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 190)
            return false;
        const rect = ([x, y, a], l) => {
            const c = Math.cos(a * Math.PI / 180);
            const d = Math.sin(a * Math.PI / 180);
            const h = R.HL(l) * C + room;
            const w = R.HW * C + room;
            return {
                c,
                d,
                p: [[h, w], [h, -w], [-h, -w], [-h, w]].map(([u, v]) => [x + u * c - v * d, y + u * d + v * c])
            };
        };
        const A = rect(p, len);
        const B = rect(q, len2);
        for (const [c, d] of [[A.c, A.d], [-A.d, A.c], [B.c, B.d], [-B.d, B.c]]) {
            const m = A.p.map(([x, y]) => x * c + y * d);
            const n = B.p.map(([x, y]) => x * c + y * d);
            if (Math.max(...m) < Math.min(...n) || Math.max(...n) < Math.min(...m))
                return false;
        }
        return true;
    }

    const inLot = p => p[1] > TOP && p[1] < TOP + level.rows * C && p[0] > LX() && p[0] < LX() + level.cols * C;
    const rest = c => c.path.pose(c.d);

// holds: it stops at the end and stands there, so what is already under way has to get past it, whichever was sent first.
    function clash(c, now, at = c.at, time = c.ms, holds = false) {
        const ms = time / pace();
        const last = holds ? Math.max(ms, ...[...trips].map(o => o.t0 + o.time - now)) : ms;
        const before = c.path ? [...still].filter(o => o.n < c.n) : [];
        for (let t = 0; t <= last; t += 10) {
            const p = at(Math.min(1, t / ms));
            const hit = (q, o, room) => !(c.up !== o.up && inLot(p) && inLot(q)) && touch(p, c.len, q, o.len, room);   // decks pass over the lot
            for (const o of trips) {
                const k = (now + t - o.t0) / o.time;
                // stops: it will hold there
                if (k < 1 ? hit(o.at(Math.max(0, k)), o, 1.5) : o.stops && o.n < c.n && hit(o.at(1), o, 1.5))
                    return true;
            }
            for (const o of before)
                if (hit(rest(o), o, -2))
                    return true;
        }
        return false;
    }

    const leg = (c, to) => {
        const from = c.d;
        const drive = (a, b) => ({ms: 160 + (b - a) * 1.1, at: k => c.path.pose(a + (b - a) * (k < .5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2))});
        const gear = c.path.gear;                    // where it stops to change from reverse to forward
        if (!(from < gear && gear < to))
            return drive(from, to);
        const one = drive(from, gear);
        const two = drive(gear, to);
        const ms = one.ms + SHIFT + two.ms;
        return {
            ms, at: k => {
                const t = k * ms;
                return t < one.ms + SHIFT ? one.at(Math.min(1, t / one.ms)) : two.at((t - one.ms - SHIFT) / two.ms);
            }
        };
    };

// The furthest place to hold: on the road beside or below the lot, clear of the rest of every earlier vehicle's path.
    function holdAt(c, now) {
        const lot = [LX() + 3, TOP, LX() + level.cols * C - 3, TOP + level.rows * C - 3];
        const early = [];
        for (const o of live)
            if (o.n < c.n)
                for (let d = o.d; d < o.path.len; d += 12) {
                    const q = o.path.pose(d);
                    if (q[1] > TOP - 60)
                        early.push([q, o]);
                }
        for (let d = c.path.len; d > c.d + (c.d ? 45 : 12); d -= 14) {
            const p = c.path.pose(d);
            const a = p[2] * Math.PI / 180;
            const h = R.HL(c.len) * C;
            const w = R.HW * C;
            const ex = Math.abs(Math.cos(a)) * h + Math.abs(Math.sin(a)) * w;
            const ey = Math.abs(Math.sin(a)) * h + Math.abs(Math.cos(a)) * w;
            if (p[1] - ey < TOP)
                continue;   // keep the avenue free
            if (p[0] + ex > lot[0] && p[0] - ex < lot[2] && p[1] - ey < lot[3])
                continue;   // still over the lot
            if (early.some(([q, o]) => touch(p, c.len, q, o.len, 1.5)))
                continue;
            const l = leg(c, d);
            if (!clash(c, now, l.at, l.ms, true))
                return d;
        }
        return 0;
    }

    function depart(c, now, then) {
        waiting.splice(waiting.indexOf(c), 1);
        still.delete(c);
        trips.add(c);
        c.t0 = now;
        c.time = c.ms / pace();
        c.g.classList.remove('queued');
        c.begin?.();
        c.begin = null;
        tween(c.ms, k => put(c.g, ...c.at(k))).then(() => {
            trips.delete(c);
            then();
        });
    }

    function pump() {
        const now = performance.now();
        const e = epoch;
        const jump = calm.matches || document.hidden;
        for (const c of waiting.slice().sort((a, b) => (a.n || 0) - (b.n || 0))) {
            if (c.path)
                Object.assign(c, leg(c, c.path.len), {stops: false});
            if (c.open !== false && (jump || !clash(c, now))) {
                depart(c, now, () => {
                    live.delete(c);
                    c.end();
                });
                continue;
            }
            const to = c.path && !jump ? holdAt(c, now) : 0;
            if (to) {
                Object.assign(c, leg(c, to), {stops: true});
                depart(c, now, () => {
                    c.d = to;
                    still.add(c);
                    c.g.classList.add('queued');
                    waiting.push(c);
                    pump();
                });
            }
        }
        if (waiting.length && !pumping) {
            pumping = true;
            setTimeout(() => {
                if (e === epoch) {
                    pumping = false;
                    pump();
                }
            }, 40);
        }
    }

    const travel = c => new Promise(done => {
        c.end = done;
        waiting.push(c);
        pump();
    });

// Follow pts. The heading comes from the front and rear axles, so corners look right.
    function follow(pts, half, up) {
        const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
        const len = seg.reduce((a, b) => a + b, 0);
        const n = seg.length;
        const on = d => {                            // runs straight on past both ends
            let i = 0;
            while (i < n - 1 && d > seg[i])
                d -= seg[i++];
            const f = d / seg[i];
            return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
        };
        return {
            len, pose: d => {
                const a = on(d - half);
                const b = on(d + half);
                return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI, 1, up * Math.max(0, 1 - d / 120)];
            }
        };
    }

// Straight out to the ring road, around it to the avenue, then into the bay. A vehicle coming from the right turns back on
// itself, so it starts early and straightens out in the space; one coming straight up turns low. Otherwise they clip the
// vehicles beside the space.
    const EARLY_TURN = 36;             // px
    const LOW_TURN = 10;               // px
    const STRAIGHT = 60;               // px; how much of the way in is straight
    const SHIFT = 140;                 // ms to change gears after backing out
    function route(v, bay) {
        const [cx, cy] = home(v);
        const L = LX() - ROAD / 2;
        const Rr = LX() + level.cols * C + ROAD / 2;
        const B = H() - ROAD / 2;
        const UP = LANE + LOW_TURN;
        const dx = R.DX[v.a];
        const dy = R.DY[v.a];
        const [bx, by] = berth(bay, v.len);
        const t = Math.min(dx > .1 ? (Rr - cx) / dx : dx < -.1 ? (L - cx) / dx : 1e9, dy > .1 ? (B - cy) / dy : dy < -.1 ? (UP - cy) / dy : 1e9);
        const x = cx + dx * t;
        const y = cy + dy * t;
        const into = y0 => bx - (y0 - by) * SX / SY;
        const p = [[cx, cy], [x, y]];
        if (y > UP + 1) {
            let side = x;
            if (y > B - 1 && x > L + 1 && x < Rr - 1) {
                side = dx > .1 ? Rr : dx < -.1 ? L : x + into(LANE) < L + Rr ? L : Rr;
                p.push([side, B]);
            }
            p.push([side, LANE]);
        }
        return intoSpace(p, bx, by);
    }

// The end of every route: from the avenue into the space at [bx, by].
    function intoSpace(p, bx, by) {
        const [fx, fy] = p.at(-1);
        const ex = bx - (fy - by) * SX / SY;
        if (fx > ex)
            p.push([Math.min(fx, ex + EARLY_TURN), fy], [bx - STRAIGHT * SX, by + STRAIGHT * SY], [bx, by]);
        else
            p.push([ex, fy], [bx, by]);
        return p.filter((q, i) => !i || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 2);
    }

// Straight back to the ring road, then around it far enough to stand along the road, and from there forward to the space. The rear
// takes the gentler turn, and the nose then points the other way along the road. Where the road is too short, the rear goes on around
// the corner.
    function reverseOut(v, bay, half, up) {
        const [cx, cy] = home(v);
        const L = LX() - ROAD / 2;
        const Rr = LX() + level.cols * C + ROAD / 2;
        const B = H() - ROAD / 2;
        const UP = LANE + LOW_TURN;
        const dx = -R.DX[v.a];
        const dy = -R.DY[v.a];
        const [bx, by] = berth(bay, v.len);
        const across = dx > .1 ? (Rr - cx) / dx : dx < -.1 ? (L - cx) / dx : 1e9;
        const down = dy > .1 ? (B - cy) / dy : dy < -.1 ? (UP - cy) / dy : 1e9;
        const t = Math.min(across, down);
        const x = cx + dx * t;
        const y = cy + dy * t;
        const room = half + 6;                       // enough for both axles to be on the road
        const rear = [[cx, cy], [x, y]];
        const front = [];
        if (across <= down) {                        // beside the lot
            const end = dy < -.1 ? UP : B;
            const left = room - Math.abs(end - y);
            const inward = x < W() / 2 ? 1 : -1;
            if (left > 0)
                rear.push([x, end], [x + inward * (left + 4), end]);
            else
                rear.push([x, y + Math.sign(end - y) * room]);
            front.push(rear.at(-1));
            if (left > 0)
                front.push([x, end]);
            if (end === UP) {                        // facing down, so it goes all the way around
                const far = x < W() / 2 ? Rr : L;
                front.push([x, B], [far, B], [far, LANE]);
            }
            else
                front.push([x, LANE]);
        }
        else if (dy > 0) {                           // below the lot
            const near = x + bx - (LANE - by) * SX / SY < L + Rr ? L : Rr;
            const way = Math.abs(dx) > .1 ? Math.sign(dx) : near === L ? 1 : -1;      // for the rear
            const end = way > 0 ? Rr : L;
            const left = room - Math.abs(end - x);
            if (left > 0)
                rear.push([end, B], [end, B - left - 4]);
            else
                rear.push([x + way * room, B]);
            front.push(rear.at(-1));
            if (left > 0)
                front.push([end, B]);
            const far = way > 0 ? L : Rr;
            front.push([far, B], [far, LANE]);
        }
        else {                                       // onto the avenue, and past the space if need be
            const ex = bx - (UP - by) * SX / SY;
            const stopAt = way => way > 0 ? Math.max(x + room, ex + EARLY_TURN + half) : Math.min(x - room, ex - half);
            const spare = way => Math.min(stopAt(way), W() - stopAt(way)) - R.HL(v.len) * C;      // up to the edge of the board
            const like = Math.abs(dx) > .1 ? Math.sign(dx) : ex < x ? 1 : -1;
            const way = spare(like) >= Math.min(0, spare(-like)) ? like : -like;      // not off the board, if there is a choice
            rear.push([stopAt(way), UP]);
            front.push(rear.at(-1));
        }
        const one = follow(rear, half, up);
        const two = follow(intoSpace(front, bx, by), half, 0);
        return {
            gear: one.len, len: one.len + two.len, pose: d => {
                if (d >= one.len)
                    return two.pose(d - one.len);
                const p = one.pose(d);
                p[2] += 180;
                return p;
            }
        };
    }

// Back out of a bay, straighten up, and drive off to the right.
    function backOut(i) {
        const g = car(i);
        const [x, y] = g._p;
        const back = LANE - y;
        const x1 = x - back * SX / SY;
        const off = W() + 100;
        const m1 = 460;
        const m2 = 260 + (off - x1) * .9;
        const ease = t => t * t * (3 - 2 * t);
        return {
            i, g, len: level.vehicles[i].len, up: 0, ms: m1 + m2, at: k => {
                const t = k * (m1 + m2);
                if (t < m1) {
                    const q = ease(t / m1);
                    return [x + (x1 - x) * q, y + back * q, -SLANT * (1 - ease(Math.max(0, t / m1 * 2 - 1)))];
                }
                return [x1 + (off - x1) * ((t - m1) / m2) ** 2, LANE, 0];
            }
        };
    }

// Someone from the front of the line walks over to place k in the waiting area.
    async function stepAside(q, k) {
        const a = spots[0];
        const b = waitSpot(k);
        const box = svg.querySelector('#walk');
        box.insertAdjacentHTML('beforeend', `<g>${person(q)}</g>`);
        const g = box.lastChild;
        const legs = g.querySelectorAll('.legs ellipse');
        const len = b[0] - a[0];
        await tween(250 + len * 1.3, t => {
            const x = a[0] + len * t;
            const y = a[1] + (b[1] - a[1]) * t + Math.sin(Math.PI * t) * 14;
            const w = Math.sin(len * t / 7);
            g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(w * 7).toFixed(1)}) scale(${1 - .34 * t})`);
            legs[0].setAttribute('cx', w * 7);
            legs[1].setAttribute('cx', -w * 7);
        });
        g.remove();
        stands(q, k);
    }

// One passenger walks from the front of the line, along the curb, and in at the front of the vehicle.
    async function walk(q, l, from) {
        const v = level.vehicles[l.v];
        const [cx, cy] = berth(l.bay, v.len);
        const h = R.HL(v.len) * C - 6;
        const [a, b] = seat(v.len, l.n - 1);
        const door = cx + h * SX + 6;
        const p = [from.slice(0, 2), [from[0] + Math.sign(door - from[0]) * 10, Q - 9], [door, Q - 9], [cx + h * SX, cy - h * SY], [cx + a * SX + b * SY, cy + b * SX - a * SY]];
        const box = svg.querySelector('#walk');
        box.insertAdjacentHTML('beforeend', `<g>${person(q)}</g>`);
        const g = box.lastChild;
        const legs = g.querySelectorAll('.legs ellipse');
        const seg = p.slice(1).map((c, i) => Math.hypot(c[0] - p[i][0], c[1] - p[i][1]));
        const len = seg.reduce((m, n) => m + n, 0);
        let face = 0;
        await tween(300 + len * 1.15, t => {
            let d = len * t;
            let i = 0;
            while (i < seg.length - 1 && d > seg[i])
                d -= seg[i++];
            const f = seg[i] ? d / seg[i] : 0;
            const dx = p[i + 1][0] - p[i][0];
            const dy = p[i + 1][1] - p[i][1];
            const want = Math.atan2(dy, dx) * 180 / Math.PI;
            const step = len * t / 7;
            face += (((want - face + 540) % 360) - 180) * .3;
            g.setAttribute('transform', `translate(${(p[i][0] + dx * f).toFixed(1)} ${(p[i][1] + dy * f).toFixed(1)}) rotate(${(face + Math.sin(step) * 7).toFixed(1)}) scale(${i === seg.length - 1 ? 1 - .45 * f : from[2] + (1 - from[2]) * Math.min(1, t * 5)})`);
            legs[0].setAttribute('cx', Math.sin(step) * 7);
            legs[1].setAttribute('cx', -Math.sin(step) * 7);
        });
        g.remove();
        car(l.v)?.querySelectorAll('.seats circle')[l.n - 1]?.classList.add('on');
        sound('board', l.n);
    }

    function playMove(i, bay, log, aid) {        // aid: 'lift', 'reverse' or ''
        const e = epoch;
        const v = level.vehicles[i];
        const g = car(i);
        const half = v.len * C * .25;
        const up = v.up >= 0 ? 1 : 0;
        const [bx, by] = berth(bay, v.len);
        lane(-1);
        park(g, false);
        g.parentNode.append(g);
        vis++;
        const open = bayFree[bay];
        const trip = {i, g, len: v.len, up, n: ++order, d: 0, path: aid === 'reverse' ? reverseOut(v, bay, half, up) : follow(route(v, bay), half, up), open: !held[bay]++};
        still.add(trip);
        g.classList.add('queued');
        const off = () => {
            if (up && !R.deckBusy(level, s, v.up) && ![...still].some(o => !o.d && level.vehicles[o.i].up === v.up))
                clearDeck(v.up);
        };
        const go = (async () => {
            if (aid === 'lift') {
                const [a, b] = home(v);
                const r0 = v.a * 45;
                const turn = ((-SLANT - r0 + 540) % 360) - 180;
                await open;
                still.delete(trip);
                g.classList.remove('queued');
                off();
                sound('lift');
                svg.querySelector('#upper').append(g);
                await tween(1100, t => {
                    const q = t * t * (3 - 2 * t);
                    const z = Math.sin(Math.PI * t);
                    put(g, a + (bx - a) * q, b + (by - b) * q - z * 30, r0 + turn * q, 1 + z * .3, z * 3);
                });
            }
            else {
                live.add(trip);
                if (!trip.open)
                    open.then(() => {
                        trip.open = true;
                        if (e === epoch)
                            pump();
                    });
                trip.begin = () => {
                    sound(aid === 'reverse' ? 'back' : 'go', v.len);
                    off();
                };
                await travel(trip);
            }
            put(g, bx, by, -SLANT);
            park(g);
        })();
        playBoarding(log, go, bay, open);
    }

// Show what the rules decided: people stepping aside, boarding, and full vehicles leaving. go: wait for this first.
    function playBoarding(log, go, bay, open) {
        const e = epoch;
        for (const l of log)
            if (l.t === 'leave') {
                const prev = l.bay === bay ? open : bayFree[l.bay];
                bayFree[l.bay] = Promise.all([prev, new Promise(r => {
                    l.done = r;
                })]);
            }
        const after = [];
        chain = chain.then(() => go).then(async () => {
            for (const l of log) {
                if (e !== epoch)
                    return;
                const w = g2 => (g2._walk ||= []);
                if (l.t === 'leave') {
                    const c = car(l.v);
                    after.push(Promise.all(w(c)).then(() => wait(120)).then(() => {
                        const t = backOut(l.v);
                        t.begin = () => {
                            held[l.bay]--;
                            l.done();
                            sound('full', level.vehicles[l.v].len);
                        };
                        return travel(t).then(() => c.remove());
                    }));
                    continue;
                }
                if (l.t === 'aside') {
                    const steps = [];
                    area(true);
                    for (let k = 0; k < l.n; k++) {
                        if (e !== epoch)
                            return;
                        svg.querySelector(`#line .man[data-q="${seen}"]`)?.remove();
                        steps.push(stepAside(seen++, k));
                        line();
                        await wait(80);
                    }
                    await Promise.all(steps);
                    continue;
                }
                const spare = l.aside && svg.querySelector(`#aside .man[data-q="${l.q}"]`);
                const place = l.aside ? waitSpot(l.q - l.base) : spots[0];
                (spare || svg.querySelector(`#line .man[data-q="${l.q}"]`))?.remove();
                if (l.aside) {
                    if (!svg.querySelector('#aside .man'))
                        area(false);
                }
                else {
                    seen = l.q + 1;
                    line();
                }
                w(car(l.v)).push(walk(l.q, l, place));
                after.push(w(car(l.v)).at(-1));
                await wait(95);
            }
            Promise.all(after).then(() => {
                if (e === epoch && !--vis)
                    settle();
            });
        });
    }

// The last vehicle has left a deck: lift the deck away and show what was under it.
    async function clearDeck(k) {
        const d = svg.querySelector(`.deck[data-d="${k}"]`);
        if (!d)
            return;
        await wait(650);
        d.classList.add('gone');
        sound('deck');
        if (leapt === k) {
            leapt = -1;
            cheer('leap');
        }
        level.vehicles.forEach((v, i) => {
            if (v.under === k && !s.out[i]) {
                const t = document.createElementNS('http://www.w3.org/2000/svg', 'g');
                t.innerHTML = vehicle(i);
                const n = t.firstChild;
                const g = car(i);
                for (const a of ['tabindex', 'role', 'aria-label'])
                    g.setAttribute(a, n.getAttribute(a));
                g.removeAttribute('aria-hidden');
            }
        });
        await wait(700);
        d.remove();
    }

// Runs once all animation has caught up with the rules.
    function settle() {
        if (R.won(level, s))
            return win();
        if (jammed()) {
            sound('stuck');
            return stuckBox();
        }
        if (R.stuck(level, s) && !asked)
            say(`The free spaces are full. The next one costs ${spacePrice()} coins.`, 'tip');
    }

// Drawing the board again drops the animation that would have ended the level, so check for the end here instead.
    function catchUp() {
        if ($('over').hidden && !vis && (R.won(level, s) || jammed()))
            settle();
    }

// ---------- paid spaces ----------
    const paidOpen = () => save.max >= PAID_FROM;
    const spacePrice = (t = s) => paidOpen() ? SPACE_PRICE[R.paidSpace(level, t) - level.bays] ?? 0 : 0;     // of the next space, or 0 if it is free or there is none

// Gridlock: no free space is left, nor a paid one that the player has the coins for.
    const jammed = (t = s, coins = save.coins) => R.stuck(level, t) && !(spacePrice(t) && coins >= spacePrice(t));
    const full = () => say(spacePrice() ? `The next space costs ${spacePrice()} coins.` : 'Every loading space is taken.');

// Any click can send a vehicle, and fast players click far ahead, so a paid space takes a second click on the same
// vehicle. One that comes at once is a double-click, and doesn't count.
    function confirmed(i, cost, aid) {
        if (asked?.i === i)
            return performance.now() - asked.t >= EARLY;
        asked = {i, t: performance.now()};
        svg.querySelector(`.fee[data-bay="${R.paidSpace(level, s)}"]`).classList.add('asked');
        $('say').replaceChildren();                  // the tip about the price would only repeat it
        say(`${aid === 'lift' ? 'The airlift and the space cost' : aid ? 'Reversing and the space cost' : 'Parking there costs'} ${cost} coins. ${TAP} again to pay.`, 'ask');
        return false;
    }

// What stops vehicle i, when b is its blocker: the distance to it in cells, and the deck, if it is a deck or something under one.
    function stop(i, b, lot = level) {
        const v = lot.vehicles[i];
        const w = lot.vehicles[b];
        return v.up < 0 && w.up >= 0 ? {gap: R.deckGap(v, level.decks[w.up]), roof: w.up}
            : {gap: R.gapTo(v, w, v.a, R.GRAZE), roof: covered(b) ? w.under : -1};
    }

// ---------- moves ----------
    function flash(g) {
        g.classList.remove('flash');
        void svg.clientWidth;
        g.classList.add('flash');
    }

    function tap(i) {
        if (s.out[i] || shuffling || !$('over').hidden)
            return;
        if (armed)
            setPick('');
        if (covered(i))
            return say('Clear the deck to free what’s underneath.');
        const name = `${COLORS[s.colors[i]][0]} ${KIND[level.vehicles[i].len]}`;
        const b = R.blocker(level, s, i);
        if (pick === 'swap')
            return pickSwap(i);
        if (pick === 'valet')
            return pickValet(i);
        if (jammed())
            return full();
        if (pick === 'lift' && !liftable(i))
            return say(b < 0 ? `That ${name} can drive out by itself.` : `That ${name} is partly under the deck.`);
        if (pick === 'reverse' && b < 0)
            return say(`That ${name} can drive out by itself.`);
        if (pick === 'reverse' && flipped.vehicles[i].boxed)
            return say(`There is no way off the deck behind that ${name}.`);
        const lot = pick === 'reverse' ? flipped : level;
        const wall = R.blocker(lot, s, i);           // what it would run into
        if (wall >= 0 && pick !== 'lift') {
            const g = car(i);
            const v = lot.vehicles[i];
            const [x, y] = home(v);
            const {gap: room, roof} = stop(i, wall, lot);
            const gap = room * C + 3;
            flash(roof >= 0 ? svg.querySelector(`.deck[data-d="${roof}"]`) : car(wall));
            sound('bump', 0, (200 + gap * 1.5) / 2 / pace());      // when it touches
            tween(200 + gap * 1.5, t => {
                const d = Math.sin(Math.PI * t) * gap;
                put(g, x + R.DX[v.a] * d, y + R.DY[v.a] * d, level.vehicles[i].a * 45, 1, v.up >= 0 ? .25 : 0);
            });
            if (roof >= 0)
                say(`That ${name} can’t ${pick === 'reverse' ? 'back' : 'drive'} under the deck. Clear the deck first.`);   // otherwise the bump and the flash say it
            else if (touching && !save.looked) {
                save.looked = 1;
                store();
                say('Hold a vehicle to see its way out.', 'tip');
            }
            return;
        }
        const aid = pick === 'lift' || pick === 'reverse' ? pick : '';
        const fee = spacePrice();
        const cost = fee + (aid ? price(aid) : 0);
        if (save.coins < cost)
            return say(`You need ${cost} coins for that.`);   // Peek can spend the coins after an airlift is chosen; the same goes for the others
        if (fee && !confirmed(i, cost, aid))
            return;
        moved = true;
        save.moves++;
        if (aid)
            pay(aid);
        if (fee)
            pay('space', fee);
        if (aid || fee)
            setPick('');
        const log = [];
        const base = s.aside?.base;
        const up = level.vehicles[i].up;
        const mates = s.bays.filter(b => b && s.colors[b.v] === s.colors[i]).length;
        const waited = R.decksOnly(level, s);
        const dug = R.dugOut(level, s, i);      // for every move, even an airlift: it also notes what is in the way
        if (!aid && R.isEarly(level, s, i))
            s.early = (s.early || 0) + 1;
        const roomy = aid !== 'lift' && R.madeRoom(aid ? R.backwards(unturned()) : unturned(), s, i) >= ROOM;     // an airlift needs no room
        const was = R.copy(s);
        const bay = R.send(level, s, i, log, !!aid);
        for (const l of log)
            if (l.aside)
                l.base = base;
        playMove(i, bay, log, aid);
        if (mates > 0)
            feat('pair');
        if (mates > 1)
            feat('triple');
        departed(log);
        if (s.early >= EARLY_CALLS)
            feat('early');
        if (!aid && dug >= HOLE)
            feat('hole');
        if (roomy)
            feat('room');
        if (aid)
            foresee(was);
        if (waited || R.decksOnly(level, s))            // before the move counts too: a valet move can leave only the decks
            feat('last');
        if (up >= 0 && !R.deckBusy(level, s, up)) {                       // that was the last one on its deck
            const both = level.decks.length > 1 && level.vehicles.every((v, k) => !!s.out[k] === v.up >= 0);     // every deck vehicle is out, and nothing else
            if (both || level.vehicles.every((v, k) => !s.out[k] || v.up === up))
                feat('first');  // also for both decks in turns, or the harder one could come without this
            if (both)
                feat('both');
            if (!paid && save.again !== save.n && R.isRescue(level, s, up) && mark('leap'))      // blindly: Peek or an earlier try would have shown it
                leapt = up;     // the message waits for the deck to lift, or it would give away what is there
        }
        reveal();
        hud();
        store();
    }

    function departed(log) {
        const gone = log.filter(l => l.t === 'leave').map(l => l.v);
        s.left = [...s.left ?? [], ...gone];         // in order, for the parade
        if (gone.length >= CONVOY)
            feat('convoy');
    }

// For the power-ups that take some thought: a shuffle always leaves a way to win. Call it after one is used. lot, was: how things were before.
    function foresee(was, lot = level) {
        if (!s.feats?.ounce && R.isPrevention(lot, was, level, s, SPARE))
            feat('ounce');
    }

    const powersUsed = () => POWERS.filter(k => save.used[k]).length;
    const powersHere = () => POWERS.filter(k => uses[k]).length;     // in this level

    const price = k => PRICE[k] + (RISE[k] || 0) * (uses[k] || 0);

    function pay(k, cost = price(k)) {                   // k: a power-up or 'space'
        save.coins -= cost;
        if (!['lift', 'reverse', 'space'].includes(k))       // those come with a vehicle, which is the move
            save.moves++;
        save.trail?.push([save.moves, save.coins]);
        uses[k] = (uses[k] || 0) + 1;
        save.spoiled = moved = true;   // moved: there is something to restart
        save.used[k] = 1;
        if (powersUsed() === POWERS.length)
            feat('all');
        if (powersHere() >= MIX)
            feat('mix');
    }

// An airlift is for blocked vehicles, and there has to be nothing overhead.
    function liftable(i) {
        if (s.out[i] || covered(i) || R.blocker(level, s, i) < 0)
            return false;
        const v = level.vehicles[i];
        const c = R.DX[v.a];
        const d = R.DY[v.a];
        return v.up >= 0 || !level.decks.some((k, n) => R.deckBusy(level, s, n) && [-1, -.75, -.5, -.25, 0, .25, .5, .75, 1].some(p => [-1, 0, 1].some(q => {
            const x = v.x + p * R.HL(v.len) * c - q * R.HW * d;
            const y = v.y + p * R.HL(v.len) * d + q * R.HW * c;
            return x > k.x && x < k.x + k.w && y > k.y && y < k.y + k.h;
        })));
    }

// Backing out is for blocked vehicles, too.
    const backable = i => !covered(i) && R.blocker(level, s, i) >= 0 && R.canBack(flipped, s, i);

// Vehicles that can trade colors: in plain sight, the same size, and not already the same color.
    const pairs = (i, j) => i !== j && !s.out[j] && !covered(j) && level.vehicles[i].len === level.vehicles[j].len && s.colors[i] !== s.colors[j];
    const swappable = i => !s.out[i] && !covered(i) && (first >= 0 ? pairs(first, i) : level.vehicles.some((_, j) => pairs(i, j)));

    function setPick(kind, one = -1) {
        answered();
        armed = '';
        asked = null;
        svg.querySelector('.asked')?.classList.remove('asked');
        pick = kind;
        first = one;
        lane(-1);                                    // what it shows depends on this
        for (const k of ['lift', 'reverse', 'swap', 'valet'])
            $(k).setAttribute('aria-pressed', pick === k);
        svg.querySelectorAll('.veh').forEach(g => {
            const i = +g.dataset.i;
            g.classList.toggle('can', pick === 'lift' ? liftable(i) : pick === 'reverse' ? backable(i) : pick === 'swap' ? swappable(i) : pick === 'valet' && first < 0 && spotsFor(i).length > 0);
            g.classList.toggle('picked', i === first);
        });
        drawSpots();
        mirror();
    }

// ---------- valet ----------
    const spotsFor = i => s.out[i] || covered(i) ? [] : R.valet(level, s, i).spots;

// Outlines of where the picked vehicle would stop. Each is clicked from the middle of the vehicle outward, so that
// two short moves don't cover each other.
    function drawSpots() {
        const box = svg.querySelector('#spots');
        if (!box)
            return;
        box.innerHTML = pick !== 'valet' || first < 0 ? '' : spotsFor(first).map(({way, to}) => {
            const v = level.vehicles[first];
            const L = R.HL(v.len) * C;
            const w = R.HW * C;
            const d = Math.hypot(to[0] - v.x, to[1] - v.y) * C * way;
            const x = d + way * (L - 9);
            const far = d + way * L;
            return `<g class="spot" data-way="${way}" tabindex="0" role="button" aria-label="Move it ${way > 0 ? 'forward' : 'back'}" transform="translate(${home(v)}) rotate(${v.a * 45})"><rect class="go" x="${d - L}" y="${-w}" width="${2 * L}" height="${2 * w}" rx="7"/><path d="M${x - way * 6}-7 ${x} 0 ${x - way * 6} 7"/><rect x="${Math.min(0, far)}" y="${-w - 4}" width="${Math.abs(far)}" height="${2 * w + 8}" fill="#0000"/></g>`;
        }).join('');
    }

    function pickValet(i) {
        const name = `${COLORS[s.colors[i]][0]} ${KIND[level.vehicles[i].len]}`;
        const {spots, trap} = R.valet(level, s, i);
        if (!spots.length)
            return say(trap ? `Moving that ${name} would trap vehicles for good.` : `That ${name} has no room to move.`);
        setPick('valet', i === first ? -1 : i);
        say(first < 0 ? 'Pick a vehicle to move.' : `Now ${TAP.toLowerCase()} an outline to move it there.`, 'ask');
    }

// Like the other power-ups that change the lot, this settles the board first, so no one is still driving through it.
    function moveTo(way) {
        const i = first;
        const spot = spotsFor(i).find(p => p.way === way);
        if (!spot || shuffling || !$('over').hidden || !afford('valet'))
            return;
        const v = level.vehicles[i];
        const from = home(v);
        const lot = level;
        pay('valet');
        R.noteValet(level, s, i);
        const roomy = R.madeRoom(unturned(), s, i, way) >= ROOM;
        at[i] = turned ? R.turnBack(level, spot.to) : spot.to;
        arrange();
        setPick('');
        render();
        if (roomy)
            feat('room');
        foresee(s, lot);
        store();
        const g = car(i);
        const to = home(level.vehicles[i]);
        const up = v.up >= 0 ? .25 : 0;
        shuffling = true;
        sound('roll', v.len);
        tween(300 + Math.hypot(to[0] - from[0], to[1] - from[1]) * 2.5, k => {
            const q = k * k * (3 - 2 * k);
            put(g, from[0] + (to[0] - from[0]) * q, from[1] + (to[1] - from[1]) * q, v.a * 45, 1, up);
        }).then(() => {
            shuffling = false;
        });
    }

    function pickSwap(i) {
        const kind = KIND[level.vehicles[i].len];
        if (i === first) {
            setPick('swap');
            return say('Pick a vehicle to swap.', 'ask');
        }
        if (!swappable(i))
            return say(first >= 0 ? `Pick another ${KIND[level.vehicles[first].len]} in a different color.` : `No other ${kind} in sight has a different color.`);
        if (first < 0) {
            setPick('swap', i);
            return say(`Now pick another ${kind} to trade colors with.`, 'ask');
        }
        if (!afford('swap'))
            return;
        const a = first;
        const was = [s.colors[a], s.colors[i]];
        const before = R.copy(s);
        pay('swap');
        [s.colors[a], s.colors[i]] = [was[1], was[0]];
        s.dig = null;
        setPick('');
        foresee(before);
        hud();
        store();
        shuffling = true;
        let last = -1;
        tween(620, k => {                            // flicker between the two colors, ending swapped
            const n = Math.min(4, Math.floor(k * 5));
            if (n === last)
                return;
            last = n;
            paint(a, was[(n + 1) % 2]);
            paint(i, was[n % 2]);
            sound('paint', n);
        }).then(() => {
            shuffling = false;
            markNext();
            say('Colors swapped.');
            catchUp();                               // the coins for the next space may be gone
        });
    }

// A restart is another try at the puzzle, so it is free and puts everything back. The high scores count them.
    function rewind() {
        save.coins = save.start.coins;
        save.used = save.start.used;
        if (save.trail) {
            save.trail.length = save.start.points;
            save.moves = save.start.moves;
        }
    }

    function restart() {
        rewind();
        if (save.restarts !== null)
            save.restarts++;
        save.again = save.n;
        save.spoiled = true;
        load(save.n);
    }

    function askRestart() {
        panel('<h2 id="bt">Restart this level?</h2><p>Everything goes back to how it was when the level began, coins too. The high scores count your restarts.</p><button class="big" id="cy">Restart</button><button class="alt" id="cn">Keep playing</button>');
        $('cy').onclick = restart;
        $('cn').onclick = closePanel;
    }

    function afford(k) {
        if (save.coins >= price(k))
            return true;
        say(`You need ${price(k)} coins for that.`);
        return false;
    }

// Send the group at the front to the waiting area. Their ride picks them up there when it comes.
    const holdHelps = () => {
        const t = R.copy(s);
        R.setAside(level, t);
        return !jammed(t, save.coins - price('hold'));
    };

    function hold() {
        if (s.aside || !R.group(level, s) || !afford('hold'))
            return;
        if (!holdHelps())
            return say('The next group has no ride here either, so that wouldn’t help.');
        setPick('');
        hide();
        pay('hold');
        const log = [];
        const c = COLORS[level.queue[s.q]][0];
        const was = R.copy(s);
        const n = R.setAside(level, s, log);
        const base = log[0].from;
        departed(log);
        if (n >= GROUP)
            feat('aside');
        foresee(was);
        for (const l of log)
            if (l.aside)
                l.base = base;
        vis++;
        playBoarding(log, Promise.resolve());
        reveal();
        hud();
        store();
        say(`${n === 1 ? `One ${c} rider is` : `${n} ${c} riders are`} waiting to the side.`);
    }

    function shuffle() {
        if (R.stuck(level, s))
            return say('A shuffle can’t help while the free spaces are all taken.');
        if (!afford('shuffle'))
            return;
        const t = R.recolor(level, s, Math.random);
        if (!t)
            return say('No shuffle would help, because only vehicles of the same size trade colors. You weren’t charged.');
        setPick('');
        pay('shuffle');
        const old = s.colors;
        t.feats = s.feats;                           // paying can earn one, and t was made before that
        t.left = s.left;
        s = t;
        s.dig = null;
        render();
        store();
        repaint(old);
    }

    function look() {
        if (!level.decks.some((_, k) => R.deckBusy(level, s, k)))
            return;
        if (!paid) {
            if (!afford('peek'))
                return;
            pay('peek');
            paid = true;
        }
        peek = !peek;
        svg.classList.toggle('peek', peek);
        say(peek ? 'Looking through the deck.' : '');
        hud();
        store();
        catchUp();                                   // the coins for the next space may be gone
    }

    function paint(i, c) {
        const g = car(i);
        const [name, fill, line] = COLORS[c];
        g.querySelector('.roof')?.setAttribute('stroke', line);
        g.querySelectorAll('.paint').forEach(e => e.setAttribute('fill', fill));
        if (g.hasAttribute('aria-label'))
            g.setAttribute('aria-label', g.getAttribute('aria-label').replace(/^\w+/, name));
    }

// Every parked vehicle runs through a few colors before landing on its new one, in a wave from left to right.
    function repaint(old) {
        const used = [...new Set(level.colors)];
        const ids = level.vehicles.map((_, i) => i).filter(i => !s.out[i]);
        const now = {};
        const STEPS = 7;
        let tick = -1;
        const show = (i, c) => {
            if (now[i] !== c) {
                now[i] = c;
                paint(i, c);
            }
        };
        shuffling = true;
        tween(1300, k => {
            for (const i of ids) {
                const n = Math.floor((k - .3 * level.vehicles[i].x / level.cols) / .7 * STEPS);
                show(i, n < 0 ? old[i] : n >= STEPS || k === 1 ? s.colors[i] : used[(i + n) % used.length]);
            }
            const t = Math.floor(k * 10);
            if (t !== tick) {
                tick = t;
                sound('paint', t);
            }
        }).then(() => {
            shuffling = false;
            say('Colors shuffled.');
        });
    }

    const NIGHT = {
        bus: 'Charter night: nothing but buses.',
        slant: 'Slant night: everyone parked at an angle.',
        deck: 'Big deck night: half the lot is underneath.'
    };

    const unlocked = k => save.most >= OPENS[k];

// Call this after riders board, and before hud().
    function reveal() {
        const before = save.most;
        save.most = Math.max(before, served());
        for (const k in OPENS)
            if (before < OPENS[k] && unlocked(k))
                say(`New power-up available: ${$(k).querySelector('b').textContent}`, 'tip', $(k).querySelector('svg'));
    }

    function tip(n) {
        if (n === 1)
            return `${TAP} a vehicle that has a clear way out. Match the front of the line.`;
        if (n === PAID_FROM)
            return 'Now open: a paid space, for when the free ones are full.';
        if (n === 4)
            return 'New: a parking deck. Drive everything off it to see what’s underneath.';
        return NIGHT[level.night] ?? '';
    }

// ---------- panels ----------
    function hud() {
        tint();
        $('coins').textContent = save.coins;
        $('lv').textContent = `Level ${save.n}`;
        $('gname').textContent = `${save.name}, ${MODES[save.mode][0].toLowerCase()}`;
        $('restart').disabled = save.ended || !moved || R.won(level, s);
        $('end').disabled = !!save.ended;
        const poor = k => save.coins < price(k);
        for (const k in PRICE)
            dial($(k), price(k));
        for (const k in OPENS)
            $(k).hidden = !unlocked(k);
        $('shuffle').disabled = poor('shuffle');
        $('hold').disabled = poor('hold') || !!parading || !!s.aside || !R.group(level, s);
        $('holdn').textContent = s.aside ? 'In use' : 'Set the front group aside';
        $('lift').disabled = poor('lift') && pick !== 'lift';
        $('reverse').disabled = poor('reverse') && pick !== 'reverse';
        $('swap').disabled = poor('swap') && pick !== 'swap';
        $('valet').disabled = poor('valet') && pick !== 'valet';
        const decks = !parading && level.decks.some((_, k) => R.deckBusy(level, s, k));
        $('peek').hidden = !level.decks.length;
        $('peek').disabled = !decks || !paid && poor('peek');
        $('peek').setAttribute('aria-pressed', peek && decks);
        $('peekp').hidden = paid;
        $('peekn').textContent = paid ? 'Turn on or off' : 'See through the deck';
        $('achn').textContent = `${ACH.filter(([k]) => save.ach[k]).length} of ${ACH.length}`;
        $('sound').title = save.sound ? 'Sound on' : 'Sound off';
        $('sound').setAttribute('aria-pressed', save.sound);
        $('fast').textContent = save.fast ? 'Speed 2×' : 'Speed 1×';
        $('fast').setAttribute('aria-pressed', save.fast);
        mirror();
    }

// Show a price on a button. A new one turns into place like a dial: down when it goes up, and up when it goes down. The text is
// the new price from the start, and the old one is only drawn (by the style sheet), so that nothing reads both.
    function dial(button, n) {
        const d = button.querySelector('.dial span');
        const old = d.textContent;
        if (old === String(n))
            return;
        d.getAnimations().forEach(a => a.cancel());
        d.textContent = n;
        delete d.dataset.old;
        if (!old || calm.matches)
            return;
        const way = n > old ? -100 : 100;            // %; where the new price starts, with the old one in view
        d.dataset.old = old;
        d.style.setProperty('--from', `${-way}%`);
        const a = d.animate([{transform: `translateY(${way}%)`}, {transform: 'none'}], {duration: ROLL, easing: 'ease-in-out'});
        a.onfinish = () => {
            if (!d.getAnimations().length)           // this comes a moment late, when the price may be turning again
                delete d.dataset.old;
        };
    }

// The small buttons for phones stand in for the full ones, which are hidden there: just the picture and the price.
    const QUICK = ['hold', 'swap', 'lift', 'reverse', 'valet', 'peek', 'shuffle'];
    const AT_ONCE = ['hold', 'shuffle', 'peek'];       // these spend coins right away, so a small button asks for a second tap
    function mirror() {
        for (const k of QUICK) {
            const b = $('quick').querySelector(`[data-for=${k}]`);
            const full = $(k);
            b.hidden = full.hidden;
            b.setAttribute('aria-disabled', full.disabled);      // it can still be tapped, to say what it is
            b.setAttribute('aria-pressed', armed === k || full.getAttribute('aria-pressed') === 'true');
            dial(b, k === 'peek' && paid ? 0 : price(k));
        }
    }

    function quick(k) {
        if (!$('over').hidden)
            return;
        const what = `${$(k).querySelector('b').textContent}: ${$(k).querySelector('small').textContent.toLowerCase()}.`;
        if ($(k).disabled)
            return say(what);
        if (!AT_ONCE.includes(k) || armed === k || k === 'peek' && paid) {
            if (armed)
                setPick('');
            return $(k).click();
        }
        setPick('');
        armed = k;
        mirror();
        say(`${what} ${TAP} again to use it.`, 'ask');
    }

// On an upright phone, the buttons that aren't power-ups are in a menu above the row of small ones.
    function menu(open) {
        $('more-menu').classList.toggle('open', open);
        $('menu').setAttribute('aria-expanded', open);
    }

    function plain() {
        $('box').classList.remove('wide', 'jam');
        $('box').style.marginTop = '';
    }

// The boxes that end a level open by themselves, where a fast player may still be clicking, so they ignore the first moment.
    const EARLY = 500; // ms
    function settleIn() {
        $('box').classList.add('early');
        setTimeout(() => $('box').classList.remove('early'), EARLY);
    }

// The Gridlock box sits just above the lot, so that the player can study it while choosing. On a phone it goes as high as it can.
    function aboveLot() {
        $('box').classList.add('jam');
        $('box').style.marginTop = '';
        const lot = svg.getBoundingClientRect().top + TOP * svg.getScreenCTM().d;
        const r = $('box').getBoundingClientRect();
        $('box').style.marginTop = `${Math.max(0, lot - 8 - r.bottom)}px`;
    }

    function show(html) {
        delete $('box').dataset.panel;
        plain();
        $('box').innerHTML = html;
        $('over').hidden = false;
        $('box').querySelector('button:not(:disabled, #nd, #stats, #share, .again)').focus({preventScroll: true});
    }

    function hide() {
        $('over').hidden = true;
        delete $('box').dataset.panel;
        plain();
        back = null;
    }

// An achievement done in the middle of a level. It pays if the level is won, once a game. Later ones only get the message:
// once a level, but every time for a convoy, because each is an event of its own.
    function feat(k) {
        const isNew = mark(k);
        if (isNew || k === 'convoy')
            cheer(k, isNew);
    }

    function mark(k) {                            // returns whether it is new in this level
        s.feats ??= {};                           // a game saved before there were any
        if (s.feats[k] || save.ach[k] && ONCE.includes(k))
            return false;
        s.feats[k] = 1;
        return true;
    }

    const counts = k => save.n >= COUNTS_FROM || !LATER.includes(k);

// Only one that will pay mentions winning.
    const cheer = (k, isNew = true) => say(`${ACH.find(a => a[0] === k)[1]}!${isNew && !save.ach[k] && counts(k) ? ' Now win the level.' : ''}`, 'win');

// ---------- the parade ----------
// When a level is won, everyone from its line marches around the box in rings, with those who
// shared a ride together, in the order the vehicles left. A hop runs along each ring.
// The less was spent on the level, the livelier: the hops are higher, and if nothing was, everyone jumps together before they march.
    const RING_GAP = 27;               // px between rings, and from the box to the first
    const MARCH_GAP = 21;              // px from one rider to the next, at least
    const MARCH = 34;                  // px a second
    const GATHER = 1100;               // ms until the last one is there
    const THRIFTY = 50;                // coins spent on a level, at most, for the higher jumps: about one power-up
    const JUMPS = 2;                   // by everyone together
    const JUMP = 520;                  // ms for one
    let parading = null;               // the parade under way, or null
    let parties = [];                  // who rode in each vehicle, as places in the line, in the order the vehicles left
    let joy = 0;                       // how lively it is: 0, 1 (higher hops) or 2 (and jumps together)

// A point d px along the edge of a rounded box, clockwise from the left end of the top, and the heading there in degrees.
    function around({x, y, w, h, r}, d) {
        const wide = w - 2 * r;
        const high = h - 2 * r;
        const bend = Math.PI * r / 2;
        const sides = [[wide, x + r, y, 0], [high, x + w, y + r, 90], [wide, x + w - r, y + h, 180], [high, x, y + h - r, 270]];
        for (const [len, sx, sy, a] of sides) {
            const c = Math.cos(a * Math.PI / 180);
            const n = Math.sin(a * Math.PI / 180);
            if (d < len)
                return [sx + c * d, sy + n * d, a];
            d -= len;
            if (d < bend) {
                const t = d / r;
                const along = len + r * Math.sin(t);
                const inward = r * (1 - Math.cos(t));
                return [sx + c * along - n * inward, sy + n * along + c * inward, a + t * 180 / Math.PI];
            }
            d -= bend;
        }
        return [x + r, y, 0];
    }

// Everyone by vehicle. Who sat where isn't recorded, so the first of a color in line go with the first vehicle of that color.
    function lineUp() {
        const left = s.left ?? [];                // a game saved before this was recorded may lack some: those go first
        const order = [...level.vehicles.map((_, i) => i).filter(i => !left.includes(i)), ...left];
        const waiting = COLORS.map((_, c) => level.queue.map((_, q) => q).filter(q => level.queue[q] === c));
        return order.map(i => waiting[s.colors[i]].splice(0, R.SEATS[level.vehicles[i].len]));
    }

// As many rings around the box as everyone needs, and how many riders are in each. No party is split between two.
    function rings() {
        const count = level.queue.length;
        const box = $('box').getBoundingClientRect();
        const m = svg.getScreenCTM();
        const list = [];
        let room = 0;
        while (room < count) {
            const out = RING_GAP * (list.length + 1);
            const w = box.width / m.a + 2 * out;
            const h = box.height / m.d + 2 * out;
            const r = 14 + out;
            const long = 2 * (w + h) - (8 - 2 * Math.PI) * r;
            list.push({x: (box.left - m.e) / m.a - out, y: (box.top - m.f) / m.d - out, w, h, r, long});
            room += Math.floor(long / MARCH_GAP);
        }
        const all = list.reduce((a, o) => a + o.long, 0);
        let k = 0;
        let end = list[0].long / all * count;     // how many should be in the rings up to this one
        let before = 0;
        for (const o of list)
            o.n = 0;
        for (const {length} of parties) {
            while (k < list.length - 1 && before + length / 2 > end)
                end += list[++k].long / all * count;
            list[k].n += length;
            before += length;
        }
        return list;
    }

    function parade(gather = GATHER) {
        const me = parading = {};
        const list = rings();
        svg.classList.add('won');
        svg.querySelector('#party')?.remove();
        svg.querySelector('#walk').insertAdjacentHTML('afterend', `<g id="party" aria-hidden="true">${parties.flat().map(q => `<g><circle cx="1.5" cy="3" r="10" fill="#0003"/><g>${person(q)}</g></g>`).join('')}</g>`);
        const riders = [...svg.querySelectorAll('#party > g')];
        const height = joy ? .45 : .3;
        const ready = joy > 1 && gather ? gather + JUMPS * JUMP : 0;       // ms until they march; the others march from the start
        const t0 = performance.now();
        const show = t => {
            const m = Math.max(0, t - ready);
            const together = t > gather && t < ready ? .4 * Math.sin((t - gather) % JUMP / JUMP * Math.PI) : 0;
            svg.querySelector('#party').classList.toggle('stand', t < ready);
            let q = 0;
            list.forEach((o, k) => {
                const way = k % 2 ? -1 : 1;           // every other ring goes the other way
                for (let i = 0; i < o.n; i++, q++) {
                    const d = (i / o.n * o.long + way * m / 1000 * MARCH) % o.long;
                    const [x, y, a] = around(o, d < 0 ? d + o.long : d);
                    const here = gather ? Math.min(1, Math.max(0, (t - q / riders.length * gather * .7) / (gather * .3))) : 1;
                    const hop = t < ready ? together : height * Math.max(0, Math.sin(m / 420 - way * i * .22)) ** (joy ? 6 : 8);
                    riders[q].setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(.85 * here * (2 - here) * (1 + hop)).toFixed(3)})`);
                    riders[q].lastChild.setAttribute('transform', `rotate(${(way > 0 ? a : a + 180).toFixed(0)})`);
                    if (joy)                      // seen from above, the shadow shows how high
                        riders[q].firstChild.setAttribute('transform', `translate(${(hop * 7).toFixed(1)} ${(hop * 11).toFixed(1)})`);
                }
            });
        };
        if (calm.matches)
            return show(gather);
        const step = t => {
            if (parading !== me || !me.riders[0].isConnected)
                return;
            show(Math.max(0, t - t0));
            requestAnimationFrame(step);
        };
        me.riders = riders;
        show(0);
        requestAnimationFrame(step);
    }

    function endParade() {
        parading = null;
        svg.classList.remove('won');
        svg.querySelector('#party')?.remove();
    }

// The level as it began, behind the box that ends it. Vehicles that a valet moved go back too, or others would be drawn under them.
    function putBack() {
        moved = peek = paid = false;
        uses = {};
        at = {};
        arrange();
        s = R.start(level);
    }

    function win() {
        const n = save.n;
        const isNew = n >= save.max;              // not a replay from an older version of the game
        const broke = n >= COUNTS_FROM && save.coins < FUMES;
        const spent = save.start.coins - save.coins;
        joy = n < COUNTS_FROM || spent > THRIFTY ? 0 : spent > 0 ? 1 : 2;       // the first levels hardly need any
        const rows = [];
        const add = (t, c) => {
            rows.push([t, c]);
            save.coins += c;
        };
        if (isNew) {
            add('Level finished', 20 + 2 * Math.min(n, 15));
            save.run = save.spoiled || n < COUNTS_FROM ? 0 : save.run + 1;
            save.ppl += level.queue.length;
            save.bus += level.vehicles.filter(v => v.len === 3).length;
        }
        save.spoiled = false;
        const met = {
            early: s.early >= EARLY_CALLS,        // also in a game saved before it was one of these
            ...s.feats,
            clean: save.run >= 5,
            bus: save.bus >= 25,
            crowd: save.ppl >= 1000,
            ten: n >= 10,
            all: powersUsed() === POWERS.length,
            broke
        };
        const pay = ([k, t, , c]) => {
            if (save.ach[k])
                return;
            save.ach[k] = 1;
            stats.ach[k] = (stats.ach[k] || 0) + 1;
            add(`Achievement: ${t}`, c);
        };
        ACH.filter(([k]) => met[k] && counts(k)).forEach(pay);
        if (save.coins >= BANK)                   // checked last: the other rewards can push you over
            pay(ACH.find(([k]) => k === 'bank'));
        save.trail?.push([save.moves, save.coins, rows.filter(([t]) => t.startsWith('Achievement')).length]);
        countUses();
        const next = save.max = Math.max(save.max, n + 1);
        const total = rows.reduce((a, r) => a + r[1], 0);
        hud();
        sound('win');
        parties = lineUp();
        putBack();
        store();   // a reload starts this level fresh
        try {
            const j = JSON.parse(localStorage.getItem(KEY));
            j.game = null;
            j.n = next;
            localStorage.setItem(KEY, JSON.stringify(j));
        }
        catch { /* fine */ }
        $('restart').disabled = true;
        show(`<h2 id="bt">Line cleared!</h2>${joy > 1 ? '<p class="free">No coins spent</p>' : ''}${rows.map(([t, c]) => `<p><span>${t}</span><b class="price">+${c}<i class="coin"></i></b></p>`).join('')}${rows.length > 1 ? `<p class="t"><span>Coins earned</span><b class="price">+${total}<i class="coin"></i></b></p>` : ''}<button class="big" id="go">Level ${next}</button>`);
        settleIn();
        parade();
        $('go').onclick = () => load(next);
    }

// ---------- high scores and new games ----------
    const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
    const num = n => (+n || 0).toLocaleString();
    const any = a => a[Math.floor(Math.random() * a.length)];

// The same name for everyone on the same day, so that friends can compare scores. The day is the player's own, not UTC.
    function daily() {
        const d = new Date();
        const two = n => String(n).padStart(2, '0');
        return `Daily ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
    }

    function venue() {                            // a random venue not on the board yet
        let t;
        for (let k = 0; k < 50; k++) {
            t = `${any(PLACES)} ${any(KINDS)}`;
            if (t !== save.name && !scores.some(r => r.name === t))
                break;
        }
        return t;
    }

    let back = null;   // the dialog that was open before this one
    function panel(html, wide) {
        if (!$('box').dataset.panel) {
            back = $('over').hidden ? null : [...$('box').childNodes];
            $('box').replaceChildren();
        }
        show(html);
        $('box').dataset.panel = 1;
        $('box').classList.toggle('wide', !!wide);
    }

    function closePanel() {
        const b = back;
        hide();
        if (b) {
            $('box').replaceChildren(...b);
            $('over').hidden = false;
            if ($('sr'))
                aboveLot();
        }
        else
            catchUp();
    }

    function achievements() {
        setPick('');
        const far = {early: s.early, room: s.room?.used, bus: save.bus, crowd: save.ppl, clean: save.spoiled ? 0 : save.run, all: powersUsed(), mix: powersHere()};       // the ones that count up
        const list = ACH.map(([k, t, d, c]) => `<li class="${save.ach[k] ? 'got' : ''}"><b>${t}</b>${save.ach[k] ? '<b role="img" aria-label="Earned">✓</b>' : `<b>${c}</b>`}<span>${d}${far[k] && !save.ach[k] ? ` (${num(far[k])} so far)` : ''}</span></li>`).join('');
        panel(`<h2 id="bt">Achievements</h2><div class="scroll"><ul id="ach">${list}</ul></div><button class="big" id="ak">${save.ended ? 'Back' : 'Keep playing'}</button>`, true);
        $('ak').onclick = save.ended ? board : closePanel;      // between games, the new game form is behind it
    }

// ---------- stats ----------
    function storeStats() {
        try { localStorage.setItem(STATS, JSON.stringify(stats)); }
        catch { /* kept for this visit only */ }
    }

    function countGame() {
        const m = stats.modes[save.mode] ??= {games: 0, levels: 0, ppl: 0, restarts: 0, topLevel: 0};
        m.games++;
        m.levels += save.max;
        m.ppl += save.ppl;
        m.restarts = (m.restarts || 0) + (save.restarts || 0);
        m.topLevel = Math.max(m.topLevel, save.max);
        storeStats();
    }

// Called when a level is over, not at each use, because a restart gives back whatever was paid for.
    function countUses() {
        for (const k in uses)
            if (uses[k])
                stats.used[k] = (stats.used[k] || 0) + uses[k];
        storeStats();
    }

// Opens over the high scores, and puts them back as they were, with whatever was typed for the next game.
    function openStats() {
        const behind = [...$('box').childNodes];
        const list = $('box').querySelector('.scroll');
        const top = list.scrollTop;
        statsPage(() => {
            $('box').replaceChildren(...behind);
            list.scrollTop = top;
            $('stats').focus({preventScroll: true});
        });
    }

    function statsPage(leave) {
        const rows = [
            ['Average level', m => (m.levels / m.games).toLocaleString(undefined, {minimumFractionDigits: 1, maximumFractionDigits: 1})],
            ['Best level', m => num(m.topLevel)],
            ['Riders', m => num(m.ppl)],
            ['Restarts', m => num(m.restarts)]
        ];
        const row = (t, cell) => `<tr><th scope="row">${t}</th>${Object.keys(MODES).map(k => `<td>${cell(stats.modes[k])}</td>`).join('')}</tr>`;
        const table = `<table class="stats"><thead><tr><td></td>${Object.values(MODES).map(([t]) => `<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${row('Games', m => num(m?.games))}${rows.map(([t, cell]) => row(t, m => m ? cell(m) : '–')).join('')}</tbody></table>`;
        const tally = (title, rows) => `<h3>${title}</h3><ul class="tally">${rows.map(([t, n]) => `<li class="${n ? '' : 'none'}"><span>${t}</span><b>${num(n)}</b></li>`).join('')}</ul>`;
        const since = new Date(stats.since).toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
        panel(`<h2 id="bt">Stats</h2><p>Since ${since}, in this browser.</p><div class="scroll">${table}`
            + tally('Power-ups and paid spaces used', [...POWERS.map(k => [$(k).querySelector('b').textContent, stats.used[k]]), ['Paid space', stats.used.space]])
            + tally('Achievements earned', ACH.map(([k, t]) => [t, stats.ach[k]]))
            + '</div><div class="pair"><button class="big" id="sk">Back</button><button class="alt" id="sx">Reset stats</button></div>', true);
        $('sk').onclick = leave;
        $('sx').onclick = () => {
            panel('<h2 id="bt">Reset the stats?</h2><p>They all go back to zero, for good. The high scores stay.</p><button class="big" id="xn">Keep them</button><button class="alt" id="xy">Reset stats</button>');
            $('xn').onclick = () => statsPage(leave);
            $('xy').onclick = () => {
                stats = noStats();
                storeStats();
                statsPage(leave);
            };
        };
    }

    let only = 'all';                             // difficulty shown on the board
    const modeOf = r => MODES[r.mode] ? r.mode : 'hard';      // early scores had no difficulty: all were played with 4 spaces
    const tries = r => r.restarts ?? Infinity;                // not counted in early games, which rank behind the ones that say
    const ranked = list => list.slice().sort((a, b) => b.level - a.level || (tries(a) === tries(b) ? 0 : tries(a) - tries(b)) || b.ppl - a.ppl || b.date - a.date);

// A finished game as text to paste into a message.
    function result(r) {
        const count = (n, thing) => `${num(n)} ${thing}${n === 1 ? '' : 's'}`;
        return [
            'Where’s My Ride? 🚕',
            `${r.name} (${MODES[modeOf(r)][0]})`,
            `🚗🚐🚌 Level ${num(r.level)}${r.restarts ? `, ${count(r.restarts, 'restart')}` : ''}`,
            `${(r.colors ?? []).map(c => DOTS[c]).join('') || '🧍'} ${count(r.ppl, 'rider')}`,      // early scores have no colors
            SITE
        ].join('\n');
    }

// Returns whether it worked. The clipboard API is missing or refused in some browsers when the game is opened from a file.
    async function copy(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        }
        catch {
            const from = document.activeElement;
            const t = document.createElement('textarea');
            t.value = text;
            t.style.cssText = 'position:fixed;top:0;opacity:0';
            $('box').append(t);
            t.select();
            const ok = document.execCommand('copy');
            t.remove();
            from?.focus({preventScroll: true});
            return ok;
        }
    }

// Over the high scores for a moment, when the game just finished beat the ones before it. As a heading, it pushed the buttons
// beside it to another row.
    function newBest() {
        const best = ranked(scores);
        const top = list => list.length > 1 && list[0].date === save.ended;
        const text = top(best) ? 'New high score!' : top(best.filter(r => modeOf(r) === save.mode)) ? `New best on ${MODES[save.mode][0]}!` : '';
        if (!text)
            return;
        const p = $('best');
        p.classList.remove('bye');
        p.textContent = text;
        setTimeout(() => {
            p.classList.add('bye');
            setTimeout(() => p.textContent = '', 450);
        }, BEST);
    }

// The exact numbers behind a graph.
    function facts({trail, coins, ppl, restarts}) {
        const some = (n, thing) => `${num(n)} ${thing}${n === 1 ? '' : 's'}`;
        const peak = trail ? `Up to ${some(Math.max(...trail.map(t => t[1])), 'coin')}, ` : '';
        const won = trail ? `${some(trail.reduce((n, t) => n + (t[2] || 0), 0), 'achievement')}, ` : '';
        return `${peak}${peak ? num(coins) : some(coins ?? 0, 'coin')} at the end, ${won}${some(ppl, 'rider')}${restarts == null ? ', restarts not counted' : ''}`;       // in early games. No note means none
    }

// A game at a glance: its coins over its moves, from 0 up to the most it had, with a dot where achievements were paid.
// Each graph fills its cell, so heights don't compare between games. Steps, not slopes, because that is how coins change.
    function graph(r) {
        if (!r.trail)
            return '–';                              // finished before this was kept
        const end = r.trail.at(-1)[0];
        const top = Math.max(1, ...r.trail.map(t => t[1]));
        const x = m => (m / end * 100).toFixed(1);
        const y = c => (100 - c / top * 100).toFixed(1);
        const line = r.trail.map(([m, c], k) => k ? `H${x(m)}V${y(c)}` : `M0 ${y(c)}`).join('');
        const dots = r.trail.filter(t => t[2]).map(([m, c]) => `<circle cx="${x(m)}%" cy="${y(c)}%" r="2.6"/>`).join('');
        return `<svg class="graph" role="img" aria-label="${facts(r)}"><svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%"><path class="fill" d="${line}V100H0Z"/><path d="${line}"/></svg>${dots}</svg>`;
    }

// The high scores, with the form for the next game. Shown between games only.
    function board() {
        setPick('');
        const best = ranked(scores);
        const list = best.filter(r => only === 'all' || modeOf(r) === only);
        const mine = list.findIndex(r => r.date === save.ended);
        const last = best.find(r => r.date === save.ended);         // the game just finished, also when the filter hides it
        const row = (r, k) => `<tr class="${k === mine ? 'mine' : ''}"><td>${k + 1}</td><td><b>${new Date(r.date).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
        })}</b><small class="mode">${MODES[modeOf(r)][0]}</small><button type="button" class="again" title="Play this venue again">${esc(r.name)}</button></td><td>${MODES[modeOf(r)][0]}</td><td>${num(r.level)}${r.restarts ? `<small>${num(r.restarts)} restart${r.restarts === 1 ? '' : 's'}</small>` : ''}</td><td title="${facts(r)}">${graph(r)}</td></tr>`;
        const rows = list.slice(0, 10).map(row).join('') + (mine > 9 ? row(list[mine], mine) : '');
        const filter = `<select id="only" aria-label="Show difficulty">${[['all', 'All'], ...Object.entries(MODES).map(([k, m]) => [k, m[0]])].map(([k, t]) => `<option value="${k}" ${k === only ? 'selected' : ''}>${t}</option>`).join('')}</select>`;    // a menu, so as not to look like the choice for the next game
        const table = !scores.length ? '<p>You’re the dispatcher. Send rides that match the colors at the front of the line. If the loading spaces all fill up, you’re stuck.</p>'
            : `<div class="scroll scores">${rows ? `<table><thead><tr><th></th><th>Date</th><th>Mode</th><th>Level</th><th>Coins</th></tr></thead><tbody>${rows}</tbody></table>` : `<p>No ${MODES[only][0].toLowerCase()} games finished yet.</p>`}</div>`;
        // Keep what was typed when the filter changes.
        const name = $('nn')?.value;
        const mode = document.querySelector('#nf input[name=mode]:checked')?.value || save.mode;
        const head = `<h2 id="bt">${scores.length ? 'High scores' : 'New game'}</h2>`;
        panel(`${scores.length ? `<div class="head">${head}<div class="tools">${filter}<button type="button" id="stats">Stats</button>${last ? '<button type="button" id="share" title="Copy this game’s result, to paste into a message"><span aria-live="polite">Share</span></button>' : ''}</div></div>` : head}${table}<form id="nf">${scores.length ? '<h2>Next game</h2>' : '<b>Pick a difficulty</b>'}<div class="seg pick" role="radiogroup" aria-label="Difficulty">${Object.entries(MODES).map(([k, [t, n, c]]) => `<label><input type="radio" name="mode" id="m-${k}" value="${k}" ${k === mode ? 'checked' : ''}><span><b>${t}</b><small>${n} free spaces</small><small>${c} coins to start</small></span></label>`).join('')}</div>
<label for="nn">Venue</label><div class="venue"><input id="nn" maxlength="40" autocomplete="off" value="${esc(name ?? venue())}"><button type="button" id="nd" title="Today’s venue, the same for everyone">Daily</button></div><small>The venue sets the levels. ${scores.length ? `${TAP} a score to replay its venue.` : 'Reuse a name to replay the same ones.'}</small><button class="big">Start new game</button></form>`, true);
        if (last)
            $('share').onclick = async () => {
                const label = $('share').firstChild;
                label.textContent = await copy(result(last)) ? 'Copied!' : 'Can’t copy';
                setTimeout(() => label.textContent = 'Share', COPIED);
            };
        const me = $('box').querySelector('.mine');
        if (me)
            me.closest('.scroll').scrollTop = me.offsetTop - me.closest('table').tHead.offsetHeight;       // just below the heading
        if (scores.length) {
            $('stats').onclick = openStats;
            $('only').onchange = () => {
                only = $('only').value;
                board();
                $('only').focus();
            };
        }
        const fill = text => {                       // and flash, to show what changed
            const n = $('nn');
            n.value = text;
            n.classList.remove('set');
            void n.offsetWidth;
            n.classList.add('set');
        };
        $('nd').onclick = () => fill(daily());
        $('box').querySelectorAll('tbody tr').forEach((tr, k) => {     // click a score to play its venue again
            tr.onclick = () => {
                fill((k < 10 ? list[k] : list[mine]).name);
                $('nf').querySelector('.big').scrollIntoView({
                    block: 'nearest',
                    behavior: calm.matches ? 'auto' : 'smooth'
                });
            };
        });
        $('nf').onsubmit = e => {
            e.preventDefault();
            newGame($('nn').value.trim() || venue(), new FormData($('nf')).get('mode'));
        };
    }

    const served = () => save.ppl + s.q - (s.aside?.n || 0);          // finished levels plus everyone aboard in this one
    function askEnd() {
        if (R.won(level, s)) {   // cleared, but still animating: pay out first
            win();
            render();
            $('over').hidden = false;
        }
        panel(`<h2 id="bt">End this game?</h2><p><span>Level reached</span><b>${save.max}</b></p><p><span>Restarts</span><b>${save.restarts ?? 'Not counted'}</b></p><p><span>Riders served</span><b>${num(served())}</b></p><p><span>Coins</span><b>${num(save.coins)}</b></p><button class="big" id="en">Keep playing</button><button class="alt" id="ey">End game</button>`);
        $('ey').onclick = endGame;
        $('en').onclick = closePanel;
    }

// The colors of everyone who got a ride in this game, in the order that levels bring them in. Finished levels aren't kept,
// but the last one had every color of the ones before it.
    function servedColors() {
        const before = save.max > 1 ? R.makeLevel(save.max - 1, R.seedOf(save.name), level.bays, level.paid).queue : [];
        const here = level.queue.slice(0, s.q).filter((c, k) => !s.aside || k < s.aside.from || k >= s.aside.from + s.aside.n);
        return [...new Set([...before, ...here])].sort((a, b) => a - b);
    }

    function endGame() {
        if (save.ended)
            return;
        save.ppl = served();
        save.ended = Date.now();
        if (save.ppl) {          // a game given up before anyone got a ride isn't a score
            scores.push({
                date: save.ended,
                name: save.name,
                mode: save.mode,
                level: save.max,
                restarts: save.restarts,
                ppl: save.ppl,
                colors: servedColors(),
                coins: save.coins,
                trail: save.trail && [...save.trail, [save.moves, save.coins]]
            });
            scores = ranked(scores);
            scores.length = Math.min(scores.length, 200);
            try { localStorage.setItem(BOARD, JSON.stringify(scores)); }
            catch { /* shown for this visit only */ }
            countGame();
        }
        countUses();
        only = 'all';
        endParade();
        putBack();
        render();
        store();
        board();
        newBest();
    }

    function newGame(name, mode) {
        save = {...save, ...fresh(name, mode)};
        load(1);
    }

    function stuckBox() {
        const fee = spacePrice();
        const need = COLORS[level.queue[s.q]][0];
        show(`<h2 id="bt">Gridlock</h2><p>${fee ? `The next space costs ${fee} coins` : 'Every space is taken'} and the next person needs a ${need} ride.</p><div class="choices"><button class="big" id="sr">Restart level</button>${unlocked('hold') && !s.aside && holdHelps() ? `<button class="alt" id="sh" ${save.coins < price('hold') ? 'disabled' : ''}>Waiting area for ${price('hold')} coins</button>` : ''}<button class="alt" id="se">End game</button></div>`);
        aboveLot();
        settleIn();
        $('box').focus({preventScroll: true});      // not on a button: Enter would spend coins
        $('se').onclick = endGame;                    // no question first: this is no stray click, and the game was stuck
        $('sr').onclick = restart;
        if ($('sh'))
            $('sh').onclick = hold;
    }

    function load(n, game) {
        endParade();
        save.n = n;
        level = flat = R.makeLevel(n, R.seedOf(save.name), MODES[save.mode][1], SPACES - MODES[save.mode][1]);
        moved = paid = peek = false;
        uses = {};
        s = R.start(level);
        at = {};
        leapt = -1;
        if (game?.gen === R.GEN && game.n === n && game.s?.out?.length === level.vehicles.length)
            ({s, moved = false, peek = false, paid = false, uses = {}, at = {}} = game);
        else {
            if (game && save.start?.n === n)
                rewind();            // the level itself has changed since it was saved
            save.start = null;
        }
        save.start ??= {n, coins: save.coins, used: {...save.used}, moves: save.moves, points: save.trail?.length};
        while (s.bays.length < SPACES)
            s.bays.push(null);       // saved when a board had fewer
        save.most = Math.max(save.most, served());       // for games saved before this was counted
        setLevel();
        setPick('');
        hide();
        render();
        store();
        $('say').replaceChildren();
        say(moved ? '' : tip(n), 'tip');
    }

// ---------- input ----------
    const which = e => {
        const g = e.target.closest?.('.veh:not(.parked)');
        return g ? +g.dataset.i : -1;
    };
    let laneOf = -1;

// The part of w's outline that v would run into.
    function contact(v, w) {
        const c = R.DX[v.a];
        const d = R.DY[v.a];
        const P = R.corners(w);
        const side = ([x, y]) => (y - v.y) * c - (x - v.x) * d;
        let p = '';
        P.forEach((a, i) => {
            const b = P[(i + 1) % 4];
            const out = [(a[0] + b[0]) / 2 - w.x, (a[1] + b[1]) / 2 - w.y];
            if (out[0] * c + out[1] * d > -.1 * Math.hypot(...out))
                return;   // faces away
            const t0 = side(a);
            const t1 = side(b);
            const at = t => {
                const f = Math.min(1, Math.max(0, (t - t0) / (t1 - t0 || 1)));
                return [LX() + (a[0] + (b[0] - a[0]) * f) * C, TOP + (a[1] + (b[1] - a[1]) * f) * C];
            };
            const lo = Math.max(Math.min(t0, t1), -R.HW);
            const hi = Math.min(Math.max(t0, t1), R.HW);
            if (hi - lo > .02)
                p += `M${at(lo).map(n => n.toFixed(1))}L${at(hi).map(n => n.toFixed(1))}`;
        });
        return `<path d="${p}" class="hit0"/><path d="${p}" class="hit"/>`;
    }

    function lane(i) {
        if (i === laneOf)
            return;
        laneOf = i;
        markNext();
        svg.querySelectorAll('.blk').forEach(g => g.classList.remove('blk'));
        for (const q of ['#lane', '#lane2', '#edge', '#edge2']) {
            const e = svg.querySelector(q);
            if (e)
                e.innerHTML = '';
        }
        if (i < 0 || s.out[i] || covered(i))
            return;
        const lot = pick === 'reverse' ? flipped : level;
        const v = lot.vehicles[i];
        if (v.boxed)
            return;
        const b = R.blocker(lot, s, i);
        const {gap, roof} = b >= 0 ? stop(i, b, lot) : {roof: -1};
        const [x, y] = home(v);
        const nose = R.HL(v.len) * C + 5;
        const w = (R.HW - R.GRAZE) * C;   // the beam is as wide as the path that must be clear
        const len = (b >= 0 ? gap * C : R.toEdge(v, level.cols, level.rows) * C + 26) - 5;
        if (roof >= 0)
            svg.querySelector(`.deck[data-d="${roof}"]`)?.classList.add('blk');
        else if (b >= 0)
            svg.querySelector(v.up >= 0 ? '#edge2' : '#edge').innerHTML = contact(v, level.vehicles[b]);
        let h = '';
        if (len > 5) {
            const n = Math.max(1, Math.round(len / 17));
            const step = len / n;
            h = `<defs><linearGradient id="beam"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="${b < 0 ? 0 : .16}"/></linearGradient></defs><path d="M${nose} ${-w}H${nose + len - 5}q5 0 5 5V${w - 5}q0 5-5 5H${nose}z" fill="url(#beam)"/>`;
            for (let k = 0; k < n; k++) {
                const c = nose + (k + .5) * step;
                h += `<path class="chev" style="animation-delay:${k * 90 - 900}ms" d="M${c - 4}-7.5 ${c + 4} 0 ${c - 4} 7.5"/>`;
            }
        }
        svg.querySelector(v.up >= 0 ? '#lane2' : '#lane').innerHTML = `<g transform="translate(${x} ${y}) rotate(${v.a * 45})">${h}</g>`;
    }

// A finger is wider than a vehicle on a phone. A near miss counts for the closest one, unless two are about as close.
    function nearest(e) {
        if (e.pointerType === 'mouse' || e.target.closest?.('.parked'))
            return -1;
        const m = svg.getScreenCTM();
        const x = (e.clientX - m.e) / m.a;
        const y = (e.clientY - m.f) / m.d;
        const onDeck = !!e.target.closest?.('.deck');
        const near = level.vehicles.map((v, i) => {
            const [a, b] = home(v);
            const c = R.DX[v.a];
            const d = R.DY[v.a];
            const u = Math.abs((x - a) * c + (y - b) * d) - R.HL(v.len) * C;
            const w = Math.abs((y - b) * c - (x - a) * d) - R.HW * C;
            return [Math.hypot(Math.max(0, u), Math.max(0, w)) * m.a, i];
        }).filter(([, i]) => !s.out[i] && !covered(i) && (!onDeck || level.vehicles[i].up >= 0)).sort((p, q) => p[0] - q[0]);
        return near.length && near[0][0] <= REACH && !(near[1]?.[0] - near[0][0] < 2) ? near[0][1] : -1;
    }

// Touch has no hover. A finger that rests on a vehicle shows its way out instead, and can slide on to others. Lifting it
// sends nothing.
    let touching = false;
    let press = null;                  // the finger that is down, {id, x, y, timer}
    let looking = false;               // it rested long enough
    function vehicleAt(x, y) {
        const e = {target: document.elementFromPoint(x, y) || svg, clientX: x, clientY: y, pointerType: 'touch'};
        return which(e) >= 0 ? which(e) : nearest(e);
    }

    function letGo() {
        clearTimeout(press?.timer);
        press = null;
        if (looking) {
            lane(-1);
            setTimeout(() => {
                if (!press)
                    looking = false;
            }, 100);             // after the click that some browsers still send
        }
    }

    svg.addEventListener('pointerdown', e => {
        const second = press && !e.isPrimary;
        letGo();
        looking = false;
        touching = e.pointerType !== 'mouse';
        if (!touching || second || e.target.closest?.('.spot') || vehicleAt(e.clientX, e.clientY) < 0)
            return;
        press = {id: e.pointerId, x: e.clientX, y: e.clientY};
        press.timer = setTimeout(() => {
            looking = true;
            save.looked = 1;                          // no need to tell this player about it
            svg.setPointerCapture(press.id);          // the vehicle may be redrawn meanwhile
            lane(vehicleAt(press.x, press.y));
        }, HOLD);
    });
    svg.addEventListener('pointermove', e => {
        if (e.pointerId !== press?.id)
            return;
        if (looking)
            lane(vehicleAt(e.clientX, e.clientY));
        else if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRIFT)
            letGo();
    });
    for (const end of ['pointerup', 'pointercancel'])
        svg.addEventListener(end, e => {
            if (e.pointerId === press?.id)
                letGo();
        });
    svg.addEventListener('touchmove', e => {         // or the browser would take the slide for a scroll
        if (looking && e.cancelable)
            e.preventDefault();
    }, {passive: false});
    svg.addEventListener('contextmenu', e => {
        if (press)
            e.preventDefault();
    });
    svg.addEventListener('click', e => {
        if (looking)
            return;
        const i = which(e) >= 0 ? which(e) : nearest(e);
        const spot = e.target.closest?.('.spot');
        if (spot)
            moveTo(+spot.dataset.way);
        else if (i >= 0)
            tap(i);
        else if (e.target.closest?.('.deck'))
            say('Clear the deck to see what’s underneath.');
    });
    svg.addEventListener('pointerleave', () => lane(-1));
    svg.addEventListener('pointerover', e => {
        if (e.pointerType === 'mouse')
            lane(which(e));
    });
    svg.addEventListener('focusin', e => {
        if (!looking)                                // a long press may focus the vehicle, and would leave its path showing
            lane(which(e));
    });
    svg.addEventListener('focusout', () => lane(-1));
    svg.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
            const i = which(e);
            const spot = e.target.closest?.('.spot');
            if (spot) {
                e.preventDefault();
                moveTo(+spot.dataset.way);
            }
            else if (i >= 0) {
                e.preventDefault();
                tap(i);
            }
        }
    });
    addEventListener('keydown', e => {
        if (e.target.closest?.('input'))
            return;
        if (e.key === 'Escape') {
            if ($('box').dataset.panel && !$('over').hidden && !save.ended)
                return closePanel();
            setPick('');
        }
    });
    const idle = f => () => {
        if ($('over').hidden)
            f();
    };
    $('restart').onclick = () => {
        if (!$('box').dataset.panel)
            askRestart();
    };
    $('end').onclick = () => {
        if (!$('box').dataset.panel)
            askEnd();
    };
    $('shuffle').onclick = idle(shuffle);
    $('hold').onclick = idle(hold);
    $('peek').onclick = idle(look);
    $('lift').onclick = idle(() => {
        if (pick === 'lift')
            setPick('');
        else if (jammed())
            full();
        else if (!level.vehicles.some((_, i) => liftable(i)))
            say('Nothing here needs an airlift.');
        else if (afford('lift')) {
            setPick('lift');
            say('Pick a blocked vehicle to airlift.', 'ask');
        }
    });
    $('reverse').onclick = idle(() => {
        if (pick === 'reverse')
            setPick('');
        else if (jammed())
            full();
        else if (!level.vehicles.some((_, i) => backable(i)))
            say('No blocked vehicle has a clear way out behind it.');
        else if (afford('reverse')) {
            setPick('reverse');
            say('Pick a blocked vehicle to back out.', 'ask');
        }
    });
    $('swap').onclick = idle(() => {
        if (pick === 'swap')
            setPick('');
        else if (jammed())
            full();
        else if (afford('swap')) {
            setPick('swap');
            if (document.querySelector('.can'))
                say('Pick a vehicle to swap.', 'ask');
            else {
                setPick('');
                say('No two vehicles of the same size can swap.');
            }
        }
    });
    $('valet').onclick = idle(() => {
        if (pick === 'valet')
            setPick('');
        else if (jammed())
            full();
        else if (!R.won(level, s) && afford('valet')) {
            setPick('valet');
            if (document.querySelector('.can'))
                say('Pick a vehicle to move.', 'ask');
            else {
                setPick('');
                say('Nothing here has room to move.');
            }
        }
    });
// A click outside the list of achievements closes it, and does nothing else. The press has to be outside too, or selecting text
// in the list and letting go beside it would count.
    let outside = false;
    addEventListener('pointerdown', e => {
        outside = !$('box').contains(e.target);
    }, true);
    addEventListener('click', e => {
        const pressed = outside || !e.detail;        // no detail: from the keyboard
        if ($('over').hidden || !$('ak') || $('box').contains(e.target) || !pressed)
            return;
        e.preventDefault();
        e.stopPropagation();
        $('ak').onclick();
    }, true);
    $('achs').onclick = () => {
        if (!$('box').dataset.panel || $('over').hidden || save.ended)
            achievements();
    };
    $('sound').onclick = () => {
        save.sound = !save.sound;
        hud();
        sound('click');
        store();
    };
    $('fast').onclick = () => {
        save.fast = !save.fast;
        hud();
        store();
    };

    function boot() {
        let from;
        try { from = JSON.parse(localStorage.getItem(KEY)); }
        catch { /* no storage */ }
        if (from && !from.mode) {                    // saved before difficulties: 4 spaces
            from.mode = 'hard';
            const g = from.game;
            const extra = g?.s ? g.s.bays.length - 4 - (g.s.temp >= 0 ? 1 : 0) : 0;
            if (extra > 0)
                from.coins += 120 * extra;   // extra spaces are gone: refund, and leave them open for this level
        }
        if (from && !from.v) {                       // before version 2: bonuses, replays, and an Easy with 6 spaces
            from.v = 2;
            from.spoiled = !!from.mark?.[from.n];
            delete from.mark;
            delete from.done;
            if (from.mode === 'easy' && !from.ended)
                from.coins += 100;
        }
        const old = from?.game?.s;
        if (old && 'temp' in old) {                  // before paid spaces: a pop-up space, which was 0 when closed
            if (old.bays[old.temp] === null)
                from.coins += 50;    // paid for but not used
            old.bays = old.bays.map(b => b || null);
            delete old.temp;
        }
        if (from) {
            delete from.rate;
            if (!('trail' in from))
                from.trail = null;                   // its start is missing
            if (!('restarts' in from))
                from.restarts = null;                // not counted before they were free
            save = {...save, ...from};
        }
        else
            save.ended = 1;      // first visit: start with the new game form
        try { scores = JSON.parse(localStorage.getItem(BOARD)) || []; }
        catch { /* no storage */ }
        try { stats = {...stats, ...JSON.parse(localStorage.getItem(STATS))}; }
        catch { /* no storage */ }
        storeStats();                                // so that the date they start from stays
        load(save.n, save.game);
        if (save.ended)
            board();
    }

    const DIAL = '<span class="dial"><span></span></span>';
    for (const k in PRICE)
        $(k).querySelector('.price').insertAdjacentHTML('beforeend', DIAL);
    $('quick').innerHTML = QUICK.map(k => `<button type="button" data-for="${k}" aria-label="${$(k).querySelector('b').textContent}">${$(k).querySelector('svg').outerHTML}<b class="price"><i class="coin"></i>${DIAL}</b></button>`).join('')
        + '<button type="button" id="menu" aria-label="More" aria-expanded="false" aria-controls="more-menu"><svg viewBox="0 0 34 34"><path d="M7 17h.01M17 17h.01M27 17h.01" stroke="currentColor" stroke-width="6" stroke-linecap="round"/></svg></button>';
    $('quick').onclick = e => {
        const b = e.target.closest('[data-for]');
        if (b)
            quick(b.dataset.for);
    };
// Any tap closes the menu, except on sound and speed, which show their new setting there.
    addEventListener('click', e => {
        if (e.target.closest('#menu'))
            menu($('menu').getAttribute('aria-expanded') !== 'true');
        else if (!e.target.closest('#sound, #fast'))
            menu(false);
    });
    addEventListener('keydown', e => {
        if (e.key === 'Escape')
            menu(false);
    });
    boot();
// Turning a phone changes the size of the board, and may turn the lot.
    for (const screen of [SMALL_SCREEN, UPRIGHT])
        screen.addEventListener('change', () => {
            sizeUp();
            menu(false);
            setPick('');
            setLevel();
            render();
        });
    addEventListener('resize', () => {
        if ($('box').classList.contains('jam'))
            aboveLot();
        if (parading)
            parade(0);
    });
}

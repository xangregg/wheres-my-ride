// Where's My Ride? sounds, all made on the spot with Web Audio, so there are no files to load. ui.js says what happened,
// and whether sound is on. The numbers were set by measuring loudness and pitch, not by ear, so adjust them freely.
// Laptop and phone speakers play little below 300 Hz, so even a bus needs some sound above that.
'use strict';
{
    const MASTER = .9;                 // overall loudness, 0 to 1
    // The engine of each vehicle length, as it sets off. hz: idle, revved and rolling. bright: the same for the filter, in Hz.
    // rough: how much a big diesel's separate strokes can be heard, 0 to 1. air: seconds of brake hiss first.
    const ENGINES = {
        2: {hz: [96, 196, 146], bright: [1000, 2800, 1300], secs: .6, loud: .07, rough: 0, air: 0},
        2.5: {hz: [68, 128, 98], bright: [1000, 2400, 1200], secs: .8, loud: .085, rough: .3, air: 0},
        3: {hz: [46, 82, 64], bright: [1000, 2200, 1200], secs: 1.15, loud: .11, rough: .65, air: .2}
    };
    // The bell when a full vehicle leaves: smaller ones ring higher.
    const BELLS = {2: [784, 1047], 2.5: [659, 880], 3: [523, 698]};
    const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568];   // Hz, five notes to the octave, so any mix of them sounds fine
    const QUIET = .0001;               // Web Audio can't fade all the way to 0

    let ac;                            // the audio context
    let out;                           // what everything plays into
    let hiss;                          // two seconds of noise

    function attach(ctx) {
        ac = ctx;
        const all = ac.createGain();
        const limit = ac.createDynamicsCompressor();
        limit.threshold.value = -10;               // dB. Leave single sounds alone; hold back many at once
        limit.knee.value = 6;
        limit.ratio.value = 8;
        all.gain.value = MASTER;
        all.connect(limit).connect(ac.destination);
        out = all;
        hiss = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const d = hiss.getChannelData(0);
        for (let i = 0; i < d.length; i++)
            d[i] = Math.random() * 2 - 1;
    }

// Rise to a level quickly, then die away by the end.
    function fade(t, secs, loud, attack = .005) {
        const g = ac.createGain();
        g.gain.setValueAtTime(QUIET, t);
        g.gain.exponentialRampToValueAtTime(loud, t + attack);
        g.gain.exponentialRampToValueAtTime(QUIET, t + secs);
        g.connect(out);
        return g;
    }

    function tone(to, type, hz, t, secs, end = hz) {
        const o = ac.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(hz, t);
        if (end !== hz)
            o.frequency.exponentialRampToValueAtTime(end, t + secs);
        o.connect(to);
        o.start(t);
        o.stop(t + secs);
        return o;
    }

    function noise(to, type, hz, t, secs, end = hz, q = .8) {
        const n = ac.createBufferSource();
        const f = ac.createBiquadFilter();
        n.buffer = hiss;
        n.loop = true;
        f.type = type;
        f.Q.value = q;
        f.frequency.setValueAtTime(hz, t);
        f.frequency.exponentialRampToValueAtTime(end, t + secs);
        n.connect(f).connect(to);
        n.start(t, Math.random());
        n.stop(t + secs);
    }

// A small bell: the note, and two overtones that fade sooner.
    function bell(hz, t, secs = .7, loud = .16) {
        tone(fade(t, secs, loud), 'sine', hz, t, secs);
        tone(fade(t, secs * .5, loud * .35), 'sine', hz * 2.76, t, secs * .5);
        tone(fade(t, secs * .3, loud * .2), 'sine', hz * 5.4, t, secs * .3);
    }

    function pluck(hz, t, loud = .3) {
        tone(fade(t, .22, loud, .003), 'triangle', hz * 1.5, t, .22, hz);
    }

    function engine(len, t, amount = 1) {
        const {hz, bright, secs, loud, rough, air} = ENGINES[len];
        if (air)
            noise(fade(t, air, .1 * amount), 'highpass', 2500, t, air, 4500);
        t += air * .6;
        const g = ac.createGain();
        const f = ac.createBiquadFilter();
        const up = t + secs * .35;
        const end = t + secs;
        g.gain.setValueAtTime(QUIET, t);
        g.gain.exponentialRampToValueAtTime(loud * amount, t + .05);
        g.gain.setValueAtTime(loud * amount, up);
        g.gain.exponentialRampToValueAtTime(QUIET, end);
        f.type = 'lowpass';
        f.Q.value = 1.5;
        const glide = (p, [a, b, c]) => {
            p.setValueAtTime(a, t);
            p.exponentialRampToValueAtTime(b, up);
            p.exponentialRampToValueAtTime(c, end);
        };
        glide(f.frequency, bright);
        const beat = ac.createGain();                   // the strokes
        beat.gain.value = 1 - rough / 2;
        f.connect(beat).connect(g).connect(out);
        for (const [type, tune] of [['sawtooth', 1], ['sawtooth', 1.012], ['square', 2]]) {
            const o = tone(f, type, hz[0] * tune, t, secs);
            glide(o.frequency, hz.map(h => h * tune));
        }
        if (rough) {
            const depth = ac.createGain();
            const o = tone(depth, 'sine', hz[0] / 3, t, secs);
            depth.gain.value = rough / 2;
            depth.connect(beat.gain);
            glide(o.frequency, hz.map(h => h / 3));
        }
        noise(fade(t, secs, loud * amount * .6, .08), 'bandpass', 700, t, secs, 1200);      // tires
    }

// What can happen. t: when, on the audio clock.
    const SOUNDS = {
        go: (t, len) => engine(len, t),
        back: (t, len) => {                                          // backing out: a few beeps
            for (let k = 0; k < 3; k++)
                tone(fade(t + k * .26, .13, .09, .01), 'square', 1180, t + k * .26, .13);
            engine(len, t, .8);
        },
        roll: (t, len) => engine(len, t, .6),                        // a valet moves it a little
        board: (t, seat) => pluck(SCALE[(seat - 1) % SCALE.length], t),
        full: (t, len) => {                                          // everyone is aboard
            BELLS[len].forEach((hz, k) => bell(hz, t + k * .12, .6, .13));
            engine(len, t + .16, .7);
        },
        bump: t => {                                                 // it can't get out
            tone(fade(t, .26, .7, .003), 'triangle', 190, t, .26, 70);
            noise(fade(t, .12, .6, .003), 'lowpass', 1400, t, .12, 400);
        },
        lift: t => {                                                 // rotor blades, passing over
            for (let k = 0; k < 15; k++) {
                const near = Math.sin(Math.PI * (k + 1) / 16);
                const at = t + k * .075;
                noise(fade(at, .07, 0.1 + .8 * near, .012), 'bandpass', 420, at, .07, 260, 1.2);
            }
            tone(fade(t, 1.15, .05, .3), 'sawtooth', 88, t, 1.15, 104);
        },
        deck: t => {                                                 // the deck is lifted away
            noise(fade(t, .7, .2, .25), 'bandpass', 400, t, .7, 2600);
            [523, 784, 1047].forEach((hz, k) => bell(hz, t + .1 + k * .1, .8, .12));
        },
        paint: (t, k) => {                                           // a puff of spray, a little higher each time
            noise(fade(t, .1, .25), 'bandpass', 2600, t, .09, 3600);
            pluck(SCALE[k % SCALE.length], t, .2);
        },
        stuck: t => {                                                // gridlock: two tired horns
            for (const [hz, at] of [[311, 0], [233, .26]])
                for (const tune of [1, 1.26]) {
                    const f = ac.createBiquadFilter();
                    f.type = 'lowpass';
                    f.frequency.value = 1100;
                    f.connect(fade(t + at, .4, .16, .02));
                    tone(f, 'sawtooth', hz * tune, t + at, .4, hz * tune * .94);
                }
        },
        win: t => {
            [523, 659, 784, 1047].forEach((hz, k) => bell(hz, t + k * .11, .7, .17));
            [523, 659, 784, 1319].forEach(hz => bell(hz, t + .5, 1.4, .12));
        },
        click: t => pluck(784, t)
    };

// Browsers only allow sound after a click, and phones may pause it, so wake it up each time.
    function play(name, detail, wait = 0) {        // wait: ms
        try {
            if (!ac)
                attach(new AudioContext());
            if (ac.state !== 'running')
                ac.resume();
            SOUNDS[name](ac.currentTime + .01 + wait / 1000, detail);
        }
        catch { /* no audio here */ }
    }

    globalThis.Sound = {play, attach, SOUNDS};
}

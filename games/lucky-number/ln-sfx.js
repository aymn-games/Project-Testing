/** «رقم الحظ» — مؤثرات مولّدة بالكود (Web Audio، بدون ملفات). LNSfx.cue(الاسم) · LNSfx.volume(0..1) */
(function () {
    'use strict';
    var ctx = null, master = null, vol = 0.5;
    function init() {
        if (ctx) return ctx; var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
        ctx = new AC(); master = ctx.createGain(); master.gain.value = vol; master.connect(ctx.destination); return ctx;
    }
    function tone(type, f, at, peak, d, f2) {
        var t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
        if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + d + 0.05);
    }
    /** حفيف ناعم للماكينة وهي تلف (ضجيج مفلتر). ينادى مع كل فريم، ويهدى لحاله أول ما يوقف النداء (وقفت أو توقفت المباراة) */
    var air = null;
    function whirl(p) {
        var t = ctx.currentTime;
        if (!air) {
            var n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), c = b.getChannelData(0), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), l = 0;
            for (var i = 0; i < n; i++) { l += 0.06 * (Math.random() * 2 - 1 - l); c[i] = l * 2.2 * Math.min(1, i / 2000, (n - i) / 2000); }
            s.buffer = b; s.loop = true; f.type = 'lowpass'; f.Q.value = 0.4; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(master); s.start(); air = { f: f, g: g.gain };
        }
        air.f.frequency.setTargetAtTime(1100 - 750 * p, t, 0.08); air.g.cancelScheduledValues(t); air.g.setTargetAtTime(0.3 * (1 - 0.65 * p), t, 0.07); air.g.setTargetAtTime(0, t + 0.12, 0.09);
    }
    var step = 0;
    function run(list, type, step, peak, d) { list.forEach(function (f, i) { tone(type, f, i * step, peak, d); }); }
    var FX = {
        join: function () { run([660, 990], 'sine', 0.07, 0.2, 0.18); },
        start: function () { run([392, 523, 659, 784], 'triangle', 0.1, 0.25, 0.35); },
        turn: function () { tone('sine', 740, 0, 0.14, 0.16); },
        tick: function () { tone('square', 1100, 0, 0.05, 0.05); },
        open: function () { tone('sawtooth', 140, 0, 0.07, 0.5, 900); run([392, 587, 880], 'triangle', 0.1, 0.2, 0.4); },   // انتقال لشاشة الاختيار
        choose: function () { run([523, 784], 'triangle', 0.08, 0.24, 0.2); },
        spin: function () { tone('sine', [523, 587, 659, 784, 659, 587][step++ % 6], 0, 0.055, 0.13); },   // نغمة ناعمة لكل حركة
        land: function () { tone('sine', 262, 0, 0.24, 0.26, 196); tone('sine', 523, 0, 0.09, 0.3); },   // خانة وقفت
        seven: function () { tone('sine', 262, 0, 0.24, 0.26, 196); run([784, 1175, 1568], 'sine', 0.07, 0.22, 0.5); },
        jackpot: function () { run([523, 659, 784, 1047, 1319, 1568, 2093], 'triangle', 0.08, 0.28, 0.6); },
        pair: function () { run([587, 880], 'triangle', 0.09, 0.2, 0.25); },
        again: function () { run([784, 1047, 1319, 1047, 1568], 'triangle', 0.09, 0.26, 0.4); tone('sine', 196, 0, 0.35, 0.3, 98); },   // «باقي لك دور»
        miss: function () { run([330, 262], 'sine', 0.14, 0.2, 0.3); },
        out: function () { tone('sawtooth', 300, 0, 0.16, 0.45, 60); tone('sine', 110, 0, 0.45, 0.4, 40); },
        sub: function () { run([440, 660], 'sine', 0.08, 0.18, 0.2); },
        win: function () { run([523, 659, 784, 1047, 784, 1047, 1319], 'triangle', 0.13, 0.3, 0.6); }
    };
    ['pointerdown', 'keydown'].forEach(function (e) { addEventListener(e, function () { if (init() && ctx.state === 'suspended') ctx.resume(); }); });
    window.LNSfx = {
        cue: function (k) { if (vol > 0 && ctx && ctx.state === 'running' && FX[k]) FX[k](); },
        whirl: function (p) { if (vol > 0 && ctx && ctx.state === 'running') whirl(p); },   // p = كم خلص من اللفة (0..1)
        volume: function (v) { vol = v; if (master) master.gain.value = v; }
    };
}());

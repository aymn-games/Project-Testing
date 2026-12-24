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
    /** نقرة خشب (ماريمبا): نغمة قصيرة مع طبقة أعلى تختفي بسرعة */
    function wood(f, peak, d) { tone('sine', f, 0, peak, d); tone('sine', f * 3.9, 0, peak * 0.22, d * 0.3); }
    function run(list, type, step, peak, d) { list.forEach(function (f, i) { tone(type, f, i * step, peak, d); }); }
    var FX = {
        join: function () { run([660, 990], 'sine', 0.07, 0.2, 0.18); },
        start: function () { run([392, 523, 659, 784], 'triangle', 0.1, 0.25, 0.35); },
        turn: function () { tone('sine', 740, 0, 0.14, 0.16); },
        tick: function () { tone('square', 1100, 0, 0.05, 0.05); },
        open: function () { tone('sawtooth', 140, 0, 0.07, 0.5, 900); run([392, 587, 880], 'triangle', 0.1, 0.2, 0.4); },   // انتقال لشاشة الاختيار
        choose: function () { run([523, 784], 'triangle', 0.08, 0.24, 0.2); },
        spin: function () { wood(392 + Math.random() * 24, 0.13, 0.08); },   // رقم يمر بالبكرة
        land0: function () { wood(262, 0.34, 0.4); },   // الخانات توقف بنغمات تطلع: دو، مي، صول
        land1: function () { wood(330, 0.34, 0.4); },
        land2: function () { wood(392, 0.36, 0.55); },
        seven: function () { wood(262, 0.3, 0.3); [523, 784, 1047].forEach(function (f, i) { tone('sine', f, 0.07 + i * 0.08, 0.22, 0.6); }); },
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
        volume: function (v) { vol = v; if (master) master.gain.value = v; }
    };
}());

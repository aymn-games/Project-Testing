/**
 * «برا السالفة» — مؤثرات شاشة البث (Web Audio، كلها مولّدة بالكود بدون ملفات، نفس أسلوب mafia-sfx.js).
 * بدون موسيقى خلفية: كل مرحلة ولقطة لها صوتها القصير، فالمشهد ما يكون صامت.
 *
 * OCSfx.cue(k)
 *   اللوبي:      join · leave · start
 *   الافتتاحية:  intro (افتتاحية) · phrase (كل عبارة تطلع)
 *   التوزيع:     deal (ورق ينسحب، كل لقطة) · secret (لمعة السر)
 *   التلميحات:   batch (الدفعة تطلع) · sent · timeup · hintPop (بطاقة تلميح) · hintNone · next (زر التالي)
 *   التصويت:     vote · cast (ختم صوت) · allVoted · lock (إنهاء التصويت) · runoff
 *   الكشف:       drum · sweep (الكشاف) · count (عدد أصوات) · hit (ضربة اللقطة) · caught · innocent · static
 *   التخمين:     guess · picked · guessOk · guessFail
 *   الفوز:       win · cheer · firework
 *   الوقت:       tick · tock
 * OCSfx.volume(v?) · OCSfx.toggleMute() · OCSfx.needsUnlock()
 * كل حدث مهم واضح بالصورة كمان، فاللعبة ما تعتمد على الصوت.
 */
(function () {
    'use strict';
    var ctx = null, master = null, wet = null, noise = null, muted = false, VOL = 0.7;
    try { var sv = parseFloat(localStorage.getItem('oc-vol')); if (sv >= 0 && sv <= 1) VOL = sv; muted = localStorage.getItem('oc-mute') === '1'; } catch (e) { }

    function init() {
        if (ctx) return ctx;
        var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = muted ? 0 : VOL;
        var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
        master.connect(comp); comp.connect(ctx.destination);
        // صدى خفيف (تأخير بتغذية راجعة) يعطي الأصوات فخامة بدون ما تصير موسيقى
        wet = ctx.createGain(); wet.gain.value = 0.22;
        var dl = ctx.createDelay(1), fb = ctx.createGain(), lp = ctx.createBiquadFilter();
        dl.delayTime.value = 0.19; fb.gain.value = 0.32; lp.type = 'lowpass'; lp.frequency.value = 2600;
        wet.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(master);
        var len = ctx.sampleRate, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        noise = buf;
        return ctx;
    }
    function out(g, rv) { g.connect(master); if (rv) g.connect(wet); }
    function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
    function tone(type, f, t, a, peak, d, f2, rv) {
        var o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
        if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d);
        o.connect(g); out(g, rv); env(g, t, a, peak, d); o.start(t); o.stop(t + a + d + 0.05);
    }
    function hiss(t, dur, f, peak, type, f2, rv, q) {
        var s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
        s.buffer = noise; s.loop = true; b.type = type || 'bandpass'; b.frequency.setValueAtTime(f, t); b.Q.value = q || 0.8;
        if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + dur);
        s.connect(b); b.connect(g); out(g, rv); env(g, t, 0.01, peak, dur); s.start(t, Math.random()); s.stop(t + dur + 0.05);
    }
    /** نفخة هوا تكبر وتصغر (whoosh) */
    function swoosh(t, dur, f1, f2, peak) {
        var s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
        s.buffer = noise; s.loop = true; b.type = 'bandpass'; b.Q.value = 1.4;
        b.frequency.setValueAtTime(f1, t); b.frequency.exponentialRampToValueAtTime(f2, t + dur);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        s.connect(b); b.connect(g); out(g, true); s.start(t, Math.random()); s.stop(t + dur + 0.05);
    }
    function notes(list, type, t0, step, peak, d, rv) { list.forEach(function (f, i) { tone(type, f, t0 + i * step, 0.01, peak, d, null, rv); }); }
    /** ضربة عميقة (بوم) */
    function boom(t, peak) { tone('sine', 120, t, 0.004, peak || 0.5, 0.9, 38, true); hiss(t, 0.35, 180, (peak || 0.5) * 0.5, 'lowpass'); }

    var FX = {
        // ---- اللوبي
        join: function (t) { notes([660, 990], 'sine', t, 0.07, 0.18, 0.18, true); },
        leave: function (t) { notes([660, 440], 'sine', t, 0.08, 0.12, 0.2); },
        start: function (t) { notes([392, 523, 659, 784], 'triangle', t, 0.1, 0.2, 0.35, true); hiss(t, 0.5, 3000, 0.05, 'highpass'); },
        // ---- الافتتاحية: ضربة + صعود، وكل عبارة نفخة هوا وبوب
        intro: function (t) { boom(t, 0.45); swoosh(t, 1.1, 300, 4200, 0.16); notes([523, 659, 784, 1047], 'triangle', t + 0.5, 0.09, 0.14, 0.5, true); },
        phrase: function (t) { swoosh(t, 0.42, 900, 3800, 0.13); tone('sine', 520, t + 0.3, 0.005, 0.16, 0.16, 880, true); },
        // ---- توزيع الكلمات
        deal: function (t) { for (var i = 0; i < 3; i++) hiss(t + i * 0.07, 0.08, 2400 + i * 400, 0.13, 'bandpass', 5200); },
        secret: function (t) { notes([1319, 1568, 1976, 2637], 'sine', t, 0.06, 0.07, 0.5, true); },
        // ---- التلميحات
        batch: function (t) { tone('sine', 80, t, 0.004, 0.32, 0.4, 50); notes([523, 784], 'sine', t + 0.08, 0.1, 0.18, 0.3, true); hiss(t, 0.5, 1200, 0.05, 'bandpass', 3000); },
        sent: function (t) { tone('sine', 700, t, 0.005, 0.18, 0.14, 1400, true); },
        timeup: function (t) { tone('square', 330, t, 0.005, 0.07, 0.18); tone('square', 247, t + 0.2, 0.005, 0.07, 0.28); },
        hintPop: function (t) { tone('sine', 380, t, 0.004, 0.22, 0.12, 900); hiss(t, 0.06, 3500, 0.06, 'highpass'); tone('triangle', 1175, t + 0.05, 0.005, 0.06, 0.3, null, true); },
        hintNone: function (t) { tone('sawtooth', 160, t, 0.01, 0.07, 0.3, 120); },
        next: function (t) { swoosh(t, 0.38, 600, 3000, 0.15); tone('triangle', 660, t + 0.22, 0.005, 0.12, 0.15, 990); },
        // ---- التصويت
        vote: function (t) { tone('sine', 98, t, 0.01, 0.3, 1.4, null, true); tone('sine', 196, t, 0.01, 0.12, 1.2, null, true); tone('triangle', 392, t + 0.02, 0.01, 0.08, 0.9, null, true); },
        cast: function (t) { tone('sine', 150, t, 0.003, 0.3, 0.12, 70); hiss(t, 0.05, 1800, 0.1); },
        allVoted: function (t) { notes([784, 988, 1175], 'sine', t, 0.08, 0.15, 0.4, true); },
        lock: function (t) { tone('square', 200, t, 0.003, 0.12, 0.08, 120); tone('sine', 90, t + 0.06, 0.003, 0.35, 0.3, 50); hiss(t + 0.06, 0.12, 900, 0.1); },
        runoff: function (t) { for (var i = 0; i < 3; i++) tone('sawtooth', 220 + i * 30, t + i * 0.18, 0.01, 0.07, 0.25, null, true); boom(t + 0.55, 0.35); },
        // ---- الكشف
        drum: function (t) { for (var i = 0; i < 18; i++) { var tt = t + i * (0.16 - i * 0.005); tone('sine', 90, tt, 0.004, 0.2 + i * 0.014, 0.1, 50); hiss(tt, 0.05, 900, 0.05); } },
        sweep: function (t) { swoosh(t, 1.4, 200, 1600, 0.09); tone('sine', 55, t, 0.4, 0.15, 1.4); },
        count: function (t) { tone('triangle', 880, t, 0.003, 0.09, 0.08); },
        hit: function (t) { boom(t, 0.6); hiss(t, 0.9, 4000, 0.06, 'highpass', 800, true); },
        caught: function (t) { boom(t, 0.55); notes([392, 494, 587, 784], 'square', t + 0.12, 0.08, 0.08, 0.3, true); hiss(t + 0.1, 0.8, 2500, 0.08, 'bandpass', 600, false, 0.5); },
        innocent: function (t) { notes([392, 370, 349], 'triangle', t, 0.24, 0.16, 0.3); tone('triangle', 262, t + 0.72, 0.01, 0.16, 0.9, 247); },
        static: function (t) { for (var i = 0; i < 5; i++) hiss(t + i * 0.09 + Math.random() * 0.03, 0.06, 1500 + Math.random() * 3000, 0.09, 'bandpass'); },
        // ---- التخمين
        guess: function (t) { notes([440, 523, 659, 523, 440, 523], 'sine', t, 0.14, 0.1, 0.4, true); tone('sine', 110, t, 0.3, 0.1, 1.6); },
        picked: function (t) { tone('square', 1200, t, 0.002, 0.06, 0.04); tone('sine', 600, t + 0.03, 0.003, 0.15, 0.12, 900); },
        guessOk: function (t) { boom(t, 0.35); notes([523, 659, 784, 1047, 1319], 'triangle', t + 0.05, 0.08, 0.18, 0.4, true); },
        guessFail: function (t) { tone('sawtooth', 200, t, 0.01, 0.12, 0.5, 90); tone('sine', 70, t, 0.01, 0.25, 0.5, 40); },
        // ---- الفوز
        win: function (t) { boom(t, 0.4); notes([523, 659, 784, 659, 784, 1047, 1319], 'triangle', t + 0.05, 0.12, 0.2, 0.4, true); notes([262, 330, 392], 'sine', t + 0.05, 0.36, 0.12, 0.8); },
        cheer: function (t) {
            // تصفيق وهتاف: نبضات ضوضاء عشوائية فوق ضجة تكبر وتصغر
            hiss(t, 2.6, 1400, 0.09, 'bandpass', 1100, true, 0.4);
            for (var i = 0; i < 46; i++) hiss(t + Math.random() * 2.4, 0.03, 2000 + Math.random() * 2500, 0.05 + Math.random() * 0.05, 'bandpass', null, false, 1.5);
        },
        firework: function (t) { tone('sine', 300 + Math.random() * 300, t, 0.01, 0.06, 0.5, 1800); boom(t + 0.55, 0.25); for (var i = 0; i < 8; i++) hiss(t + 0.6 + Math.random() * 0.6, 0.03, 4000 + Math.random() * 3000, 0.04, 'highpass'); },
        // ---- الوقت
        tick: function (t) { tone('sine', 1400, t, 0.002, 0.07, 0.04); },
        tock: function (t) { tone('sine', 900, t, 0.002, 0.035, 0.05); }
    };

    function cue(k) {
        if (muted || !FX[k]) return;
        if (!init() || ctx.state !== 'running') { if (ctx) ctx.resume().catch(function () { }); if (!ctx || ctx.state !== 'running') return; }
        try { FX[k](ctx.currentTime + 0.01); } catch (e) { }
    }
    function unlock() { if (init() && ctx.state !== 'running') ctx.resume().catch(function () { }); }
    ['pointerdown', 'keydown'].forEach(function (ev) { window.addEventListener(ev, unlock, { passive: true }); });

    function apply() { if (master) master.gain.value = muted ? 0 : VOL; try { localStorage.setItem('oc-vol', String(VOL)); localStorage.setItem('oc-mute', muted ? '1' : '0'); } catch (e) { } }
    window.OCSfx = {
        cue: cue, unlock: unlock,
        volume: function (v) { if (arguments.length) { VOL = Math.max(0, Math.min(1, v)); muted = false; apply(); } return VOL; },
        muted: function () { return muted; },
        toggleMute: function () { muted = !muted; apply(); return muted; },
        needsUnlock: function () { return !ctx || ctx.state !== 'running'; }
    };
})();

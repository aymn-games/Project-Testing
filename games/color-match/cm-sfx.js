/**
 * «طابق اللون» — مؤثرات شاشة البث (Web Audio، كلها مولّدة بالكود بدون ملفات، نفس أسلوب
 * out-of-coverage/oc-sfx.js). بدون موسيقى خلفية: كل مرحلة ولحظة لها صوت قصير.
 *
 * CMSfx.cue(k)
 *   اللوبي:   join · leave · start
 *   الجولة:   count (كل رقم بالعد) · go (بداية الحفظ) · paint (بداية التلوين) · done (لاعب خلص)
 *   الوقت:    tick (آخر 5 ثواني) · tock · timeup (خلص وقت التلوين)
 *   الكشف:    reveal (الشعار الأصلي يطلع) · card (بطاقة لاعب، مقيّد بالعدد) · type (حرف بالتقييم، مقيّد)
 *             great (تقييم 80+) · crown (الأول) · next (الجولة الجاية)
 *   النهاية:  win · cheer
 * CMSfx.volume(v?) · CMSfx.muted() · CMSfx.toggleMute() · CMSfx.unlock()
 * كل حدث واضح بالصورة كمان، فاللعبة ما تعتمد على الصوت.
 */
(function () {
    'use strict';
    var ctx = null, master = null, wet = null, noise = null, muted = false, VOL = 0.7;
    try { var sv = parseFloat(localStorage.getItem('cm-vol')); if (sv >= 0 && sv <= 1) VOL = sv; muted = localStorage.getItem('cm-mute') === '1'; } catch (e) { }

    function init() {
        if (ctx) return ctx;
        var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = muted ? 0 : VOL;
        var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
        master.connect(comp); comp.connect(ctx.destination);
        // صدى خفيف يعطي الأصوات فخامة
        wet = ctx.createGain(); wet.gain.value = 0.2;
        var dl = ctx.createDelay(1), fb = ctx.createGain(), lp = ctx.createBiquadFilter();
        dl.delayTime.value = 0.17; fb.gain.value = 0.3; lp.type = 'lowpass'; lp.frequency.value = 2800;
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
    /** نفخة هوا (whoosh) */
    function swoosh(t, dur, f1, f2, peak) {
        var s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
        s.buffer = noise; s.loop = true; b.type = 'bandpass'; b.Q.value = 1.4;
        b.frequency.setValueAtTime(f1, t); b.frequency.exponentialRampToValueAtTime(f2, t + dur);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        s.connect(b); b.connect(g); out(g, true); s.start(t, Math.random()); s.stop(t + dur + 0.05);
    }
    function notes(list, type, t0, step, peak, d, rv) { list.forEach(function (f, i) { tone(type, f, t0 + i * step, 0.01, peak, d, null, rv); }); }
    function boom(t, peak) { tone('sine', 120, t, 0.004, peak || 0.5, 0.9, 38, true); hiss(t, 0.35, 180, (peak || 0.5) * 0.5, 'lowpass'); }
    /** ضربة فرشاة على قماش: ضجة قصيرة تنزل */
    function brush(t, peak) { hiss(t, 0.22, 3200, peak || 0.12, 'bandpass', 900, false, 0.7); }

    var FX = {
        // ---- اللوبي
        join: function (t) { notes([660, 990], 'sine', t, 0.07, 0.18, 0.18, true); },
        leave: function (t) { notes([660, 440], 'sine', t, 0.08, 0.12, 0.2); },
        start: function (t) { notes([392, 523, 659, 784], 'triangle', t, 0.1, 0.2, 0.35, true); brush(t + 0.05, 0.08); },
        // ---- الجولة
        count: function (t) { tone('sine', 880, t, 0.004, 0.2, 0.22, null, true); tone('sine', 440, t, 0.004, 0.08, 0.2); },
        go: function (t) { notes([784, 1047, 1319], 'triangle', t, 0.07, 0.2, 0.45, true); hiss(t, 0.5, 5000, 0.04, 'highpass'); },   // الشعار بألوانه: احفظوا
        paint: function (t) { boom(t, 0.3); brush(t + 0.05, 0.16); brush(t + 0.24, 0.12); notes([523, 659, 784], 'sine', t + 0.1, 0.08, 0.14, 0.4, true); },
        done: function (t) { tone('sine', 900, t, 0.004, 0.11, 0.12, 1350, true); },
        // ---- الوقت
        tick: function (t) { tone('sine', 1400, t, 0.002, 0.08, 0.05); },
        tock: function (t) { tone('sine', 900, t, 0.002, 0.03, 0.05); },
        timeup: function (t) { tone('square', 330, t, 0.005, 0.08, 0.18); tone('square', 247, t + 0.2, 0.005, 0.08, 0.3); tone('sine', 70, t + 0.2, 0.01, 0.25, 0.4, 40); },
        // ---- الكشف
        reveal: function (t) { swoosh(t, 0.6, 400, 4200, 0.15); boom(t + 0.42, 0.35); notes([659, 880, 1175], 'triangle', t + 0.45, 0.06, 0.12, 0.5, true); },
        card: function (t) { swoosh(t, 0.26, 1200, 3600, 0.08); tone('sine', 300, t + 0.16, 0.004, 0.1, 0.1, 600); },
        type: function (t) { tone('square', 1800 + Math.random() * 400, t, 0.001, 0.025, 0.02); },
        great: function (t) { notes([1047, 1319, 1568], 'sine', t, 0.05, 0.09, 0.35, true); },
        crown: function (t) { boom(t, 0.3); notes([784, 988, 1175, 1568], 'triangle', t + 0.03, 0.07, 0.16, 0.5, true); hiss(t + 0.1, 0.6, 6000, 0.05, 'highpass'); },
        next: function (t) { swoosh(t, 0.4, 3000, 500, 0.14); tone('triangle', 660, t + 0.22, 0.005, 0.1, 0.15, 990); },
        // ---- النهاية
        win: function (t) { boom(t, 0.45); notes([523, 659, 784, 659, 784, 1047, 1319], 'triangle', t + 0.05, 0.12, 0.2, 0.4, true); notes([262, 330, 392], 'sine', t + 0.05, 0.36, 0.12, 0.8); },
        cheer: function (t) {
            hiss(t, 2.6, 1400, 0.09, 'bandpass', 1100, true, 0.4);
            for (var i = 0; i < 46; i++) hiss(t + Math.random() * 2.4, 0.03, 2000 + Math.random() * 2500, 0.05 + Math.random() * 0.05, 'bandpass', null, false, 1.5);
        }
    };
    // أصوات تتكرر كثير (بطاقات 100 لاعب، حروف التقييم): حد أدنى بين كل مرة والثانية
    var GAP = { card: 0.09, type: 0.045, done: 0.08, join: 0.12, great: 0.25 }, last = {};

    function cue(k) {
        if (muted || !FX[k]) return;
        if (!init() || ctx.state !== 'running') { if (ctx) ctx.resume().catch(function () { }); if (!ctx || ctx.state !== 'running') return; }
        var t = ctx.currentTime;
        if (GAP[k] && last[k] && t - last[k] < GAP[k]) return;
        last[k] = t;
        try { FX[k](t + 0.01); } catch (e) { }
    }
    function unlock() { if (init() && ctx.state !== 'running') ctx.resume().catch(function () { }); }
    ['pointerdown', 'keydown'].forEach(function (ev) { window.addEventListener(ev, unlock, { passive: true }); });

    function apply() { if (master) master.gain.value = muted ? 0 : VOL; try { localStorage.setItem('cm-vol', String(VOL)); localStorage.setItem('cm-mute', muted ? '1' : '0'); } catch (e) { } }
    window.CMSfx = {
        cue: cue, unlock: unlock,
        volume: function (v) { if (arguments.length) { VOL = Math.max(0, Math.min(1, v)); muted = false; apply(); } return VOL; },
        muted: function () { return muted; },
        toggleMute: function () { muted = !muted; apply(); return muted; }
    };
})();

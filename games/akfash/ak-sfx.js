/**
 * «أكفش» — مؤثرات صوتية قصيرة (Web Audio، كلها مولّدة بالكود بدون ملفات).
 *
 * AKSfx.cue(k): join · start · tick · go (بداية البحث) · correct · wrong · lost (سبقك أحد)
 *               reveal · win · over · locked
 * AKSfx.enabled(bool)  ← إعداد المضيف «المؤثرات الصوتية»
 * AKSfx.toggleMute()   ← كتم محلي بالجهاز (ينحفظ)
 * كل حدث واضح بالصورة كمان، فاللعبة ما تعتمد على الصوت.
 */
(function () {
    'use strict';
    var ctx = null, master = null, muted = false, on = true;
    try { muted = localStorage.getItem('ak-mute') === '1'; } catch (e) { }

    function init() {
        if (ctx) return ctx;
        var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = 0.55;
        master.connect(ctx.destination);
        return ctx;
    }
    // المتصفحات تمنع الصوت قبل أول لمسة
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
        window.addEventListener(ev, function () { var c = init(); if (c && c.state === 'suspended') c.resume(); }, { passive: true });
    });

    function tone(freq, at, dur, type, vol, slideTo) {
        var c = init(); if (!c) return;
        var t = c.currentTime + (at || 0), o = c.createOscillator(), g = c.createGain();
        o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol || 0.3, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
    }
    var CUES = {
        join: function () { tone(660, 0, 0.12, 'triangle', 0.2); tone(990, 0.08, 0.14, 'triangle', 0.18); },
        start: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.09, 0.22, 'triangle', 0.22); }); },
        tick: function () { tone(1200, 0, 0.05, 'square', 0.08); },
        go: function () { tone(440, 0, 0.12, 'sawtooth', 0.12, 880); tone(880, 0.1, 0.18, 'triangle', 0.22); },
        correct: function () { tone(784, 0, 0.1, 'triangle', 0.3); tone(1175, 0.08, 0.22, 'triangle', 0.3); },
        wrong: function () { tone(220, 0, 0.18, 'square', 0.12, 140); },
        locked: function () { tone(180, 0, 0.08, 'square', 0.08); },
        lost: function () { tone(523, 0, 0.12, 'triangle', 0.18, 392); },
        reveal: function () { tone(988, 0, 0.3, 'sine', 0.16); tone(1319, 0.05, 0.35, 'sine', 0.12); },
        win: function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone(f, i * 0.07, 0.3, 'triangle', 0.24); }); },
        over: function () { [392, 523, 659, 784].forEach(function (f, i) { tone(f, i * 0.12, 0.4, 'triangle', 0.22); }); tone(1047, 0.5, 0.6, 'sine', 0.2); }
    };

    window.AKSfx = {
        cue: function (k) { if (!on || muted || !CUES[k]) return; try { CUES[k](); } catch (e) { } },
        enabled: function (v) { if (arguments.length) on = !!v; return on; },
        muted: function () { return muted; },
        toggleMute: function () { muted = !muted; try { localStorage.setItem('ak-mute', muted ? '1' : '0'); } catch (e) { } return muted; }
    };
})();

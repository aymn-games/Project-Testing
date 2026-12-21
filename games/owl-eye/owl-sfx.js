/**
 * «عين الحارس» — المؤثرات الصوتية (Web Audio، كلها مولّدة بالكود بدون ملفات ولا ألحان جاهزة).
 * OwlSFX.play(name): join · step · run · go (البومة لفّت ظهرها) · tick (تكّة ترس) · hoot (العيون ولّعت)
 *   · chime (عيون الدمية) · gong (عيون الحارسة نجمة) · charge (شحن الليزر) · caught (ضربة الليزر) · shock (صدمة خفيفة أول ما يلف الحارس راسه) · home · win · lose.
 * OwlSFX.music(name): choose (صندوق موسيقى هادي ومتوتر وقت الكتابة) · walk (مارش ألعاب سريع وقت الحركة) · hold (همهمة وقت لف الراس) · '' (سكوت).  hurry(bool): آخر 5 ثواني.
 *   الألحان أصلية للعبة، مكتوبة أرقام MIDI بـ SONGS تحت.
 * unlock()/needsUnlock(): المتصفح ما يسمح بالصوت قبل أول ضغطة.
 */
(function () {
    'use strict';
    var ctx = null, master = null, bus = null, out = null, noise = null, last = {};
    function init() {
        if (ctx) return ctx;
        var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
        try { ctx = new AC(); } catch (e) { return null; }
        master = ctx.createGain(); master.gain.value = .7;
        var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; master.connect(comp); comp.connect(ctx.destination); out = master;
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); var d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        return ctx;
    }
    function env(t, a, peak, d) { var g = ctx.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); g.connect(out); return g; }
    function tone(type, f0, f1, t, a, peak, d) { var o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + a + d); o.connect(env(t, a, peak, d)); o.start(t); o.stop(t + a + d + .05); }
    function hiss(type, f0, f1, t, a, peak, d) { var s = ctx.createBufferSource(), b = ctx.createBiquadFilter(); s.buffer = noise; s.loop = true; b.type = type; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + a + d); s.connect(b); b.connect(env(t, a, peak, d)); s.start(t, Math.random() * .5); s.stop(t + a + d + .05); }
    var FX = {
        join: function (t) { tone('sine', 480, 820, t, .01, .18, .12); },
        step: function (t) { hiss('lowpass', 700, 260, t, .004, .16, .07); },
        run: function (t) { hiss('lowpass', 1100, 300, t, .004, .22, .07); hiss('lowpass', 1100, 300, t + .11, .004, .2, .07); },
        go: function (t) { tone('triangle', 330, 340, t, .01, .18, .16); tone('triangle', 495, 500, t + .13, .01, .18, .24); },
        tick: function (t) { tone('square', 240, 110, t, .002, .16, .05); hiss('bandpass', 2600, 1400, t, .002, .25, .06); },
        hoot: function (t) { tone('sine', 300, 235, t, .05, .5, .22); tone('sine', 330, 190, t + .36, .06, .6, .6); hiss('bandpass', 420, 260, t + .36, .06, .16, .6); },
        chime: function (t) { [[1310, 0], [1244, .09], [880, .2]].forEach(function (n) { tone('triangle', n[0], n[0] * .99, t + n[1], .004, .22, .9); }); tone('sine', 110, 82, t, .01, .55, 1.3); hiss('bandpass', 3200, 900, t, .003, .2, .18); },
        gong: function (t) { [98, 196.5, 271, 402].forEach(function (f, i) { tone('sine', f, f * .985, t, .008, [.6, .3, .18, .1][i], 2.2 - i * .4); }); hiss('lowpass', 900, 200, t, .004, .3, .25); },
        shock: function (t) { tone('sine', 105, 36, t, .004, .6, .75); hiss('lowpass', 1500, 160, t, .003, .26, .4); [311, 330, 466].forEach(function (f) { tone('sawtooth', f, f * .97, t, .006, .045, .6); }); },
        charge: function (t) { tone('sine', 180, 1150, t, .3, .16, .12); },
        caught: function (t) { tone('sawtooth', 1900, 130, t, .004, .2, .3); tone('square', 2600, 320, t, .004, .07, .2); hiss('bandpass', 4200, 500, t, .004, .34, .34); tone('sine', 120, 46, t + .05, .006, .5, .32); },
        home: function (t) { [523, 698, 880].forEach(function (f, i) { tone('triangle', f, f, t + i * .09, .01, .22, .2); }); },
        win: function (t) { [392, 523, 587, 784, 1047].forEach(function (f, i) { tone('triangle', f, f, t + i * .14, .01, .26, .4); tone('sine', f / 2, f / 2, t + i * .14, .01, .18, .4); }); },
        lose: function (t) { tone('sine', 260, 200, t, .08, .5, .5); tone('sine', 200, 120, t + .6, .08, .5, 1); }
    };
    // ---------------------------------------------------------------- الموسيقى: لحن أصلي (ري مينور). كل خانة = نغمة MIDI أو 0 سكوت
    var SONGS = {
        choose: { step: .29, lead: [81, 0, 77, 0, 76, 0, 77, 0, 0, 0, 74, 0, 79, 0, 76, 0, 73, 0, 74, 0, 0, 0, 0, 0, 82, 0, 81, 0, 77, 0, 79, 80, 81, 0, 0, 0, 77, 0, 75, 0, 73, 0, 74, 0, 0, 0, 69, 0], bar: 6, roots: [38, 38, 33, 38, 34, 41, 33, 38], third: [15, 15, 16, 15, 16, 16, 16, 15] },
        walk: { step: .135, lead: [74, 0, 77, 76, 74, 0, 81, 0, 79, 0, 77, 76, 73, 0, 76, 0, 74, 0, 77, 79, 81, 0, 82, 0, 81, 79, 77, 76, 74, 0, 74, 0], bar: 8, roots: [38, 33, 34, 38], third: [15, 16, 16, 15] }
    };
    function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
    function box(m, t, v) { tone('sine', hz(m), hz(m), t, .004, v, 1.7); tone('sine', hz(m) * 3.01, hz(m) * 3, t, .002, v * .22, .22); } // صندوق موسيقى
    function pluck(m, t, v) { tone('triangle', hz(m), hz(m) * .995, t, .004, v, .5); }
    function whistle(m, t, v, d) { tone('triangle', hz(m) * .985, hz(m), t, .02, v, d); hiss('bandpass', hz(m) * 2, hz(m) * 2, t, .015, v * .18, d * .6); } // صفارة ألعاب
    var song = '', pos = 0, next = 0, fast = false;
    function note(name, i, t) {
        var g = SONGS[name], m = g.lead[i % g.lead.length], b = Math.floor(i / g.bar) % g.roots.length, s = i % g.bar, root = g.roots[b];
        if (name === 'choose') {
            if (m) box(m, t, .2);
            if (!s) { pluck(root, t, .34); tone('sine', 62, 40, t, .006, .28, .25); } else if (s === 2 || s === 4) { pluck(root + 24, t, .09); pluck(root + 12 + g.third[b], t, .09); }
            if (s === 1) tone('sine', 58, 40, t, .006, .22, .16); // دقة قلب
            if (fast) hiss('bandpass', s % 2 ? 2100 : 2900, 1500, t, .002, .22, .04);
        } else {
            if (m) whistle(m, t, .16, .24);
            if (s % 4 === 0) { pluck(s ? root + 7 : root, t, .36); tone('sine', 120, 48, t, .003, .42, .12); } else if (s % 2 === 0) { pluck(root + 24, t, .1); pluck(root + 12 + g.third[b], t, .1); hiss('highpass', 2600, 1800, t, .002, .12, .05); }
        }
    }
    function pump() { // يجهّز النغمات قبل وقتها بشوي، عشان الإيقاع ما يتأثر بثقل المشهد
        if (!ctx || ctx.state !== 'running' || !SONGS[song]) return;
        if (next < ctx.currentTime) next = ctx.currentTime + .05;
        out = bus; try { while (next < ctx.currentTime + .4) { note(song, pos++, next); next += SONGS[song].step * (fast ? .72 : 1); } } catch (e) { /* الصوت اختياري */ } out = master;
    }
    setInterval(pump, 80);
    function music(name) {
        if (name === song) return; song = name; pos = 0; next = 0; fast = false; if (!init()) return;
        if (bus) { var old = bus, t = ctx.currentTime; old.gain.setValueAtTime(old.gain.value, t); old.gain.linearRampToValueAtTime(0, t + (name === 'hold' ? .04 : .3)); setTimeout(function () { old.disconnect(); }, 700); } // عند اللفة تنقطع فجأة
        bus = ctx.createGain(); bus.gain.value = 1.25; bus.connect(master);
        if (name === 'hold' && ctx.state === 'running') { out = bus; try { tone('sine', 73.4, 77.8, ctx.currentTime, .5, .2, 4); tone('triangle', 110, 116.5, ctx.currentTime, .6, .08, 4); } catch (e) { /* اختياري */ } out = master; }
        pump();
    }
    var api = {
        music: music, hurry: function (on) { fast = !!on; },
        play: function (n) {
            if (!FX[n] || !init() || ctx.state !== 'running') return;
            var now = Date.now(); if (last[n] && now - last[n] < 60) return; last[n] = now; // عدد كبير بنفس اللحظة ما يصير ضجيج
            try { FX[n](ctx.currentTime + .01); } catch (e) { /* الصوت اختياري */ }
        },
        unlock: function () { if (init() && ctx.state !== 'running') return ctx.resume(); },
        needsUnlock: function () { return !!init() && ctx.state !== 'running'; }
    };
    addEventListener('pointerdown', function () { api.unlock(); });
    window.OwlSFX = api;
}());

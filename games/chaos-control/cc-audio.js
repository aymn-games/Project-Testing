/**
 * CHAOS CONTROL — الصوت (WebAudio بالكود).
 * كل الأصوات والموسيقى مولّدة بالكود (مذبذبات + ضوضاء) — ما فيه ملفات صوت محمية أو تحتاج ترخيص.
 * ثلاث قنوات مستقلة: الموسيقى / المؤثرات / أصوات الأحداث (القسم 11).
 * المتصفح يمنع الصوت قبل أول تفاعل: unlock() ينادى مع أول ضغطة زر.
 */
(function (AGP) {
    'use strict';
    if (!AGP) return;
    var ctx = null, master = null, bus = {}, noiseBuf = null;
    var vol = { music: 0.5, sfx: 0.8, events: 0.8 };
    var music = { on: false, step: 0, next: 0, timer: null, intensity: 0 };

    function ensure() {
        if (ctx) return ctx;
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
        ['music', 'sfx', 'events'].forEach(function (k) { var g = ctx.createGain(); g.gain.value = vol[k]; g.connect(master); bus[k] = g; });
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        return ctx;
    }
    function tone(ch, type, f0, f1, dur, gain, when) {
        if (!ensure()) return;
        var t = (when || ctx.currentTime), o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(bus[ch]); o.start(t); o.stop(t + dur + 0.05);
    }
    function noise(ch, dur, gain, freq, q, when) {
        if (!ensure()) return;
        var t = when || ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq || 1000; f.Q.value = q || 0.8;
        g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        s.connect(f); f.connect(g); g.connect(bus[ch]); s.start(t); s.stop(t + dur + 0.05);
    }
    var SFX = {
        jump: function () { tone('sfx', 'square', 300, 620, 0.14, 0.08); },
        djump: function () { tone('sfx', 'square', 420, 900, 0.16, 0.08); tone('sfx', 'sine', 900, 1400, 0.12, 0.05); },
        land: function () { noise('sfx', 0.12, 0.25, 300, 1); tone('sfx', 'sine', 140, 60, 0.12, 0.15); },
        hit: function () { noise('sfx', 0.25, 0.5, 900, 0.6); tone('sfx', 'sawtooth', 220, 70, 0.25, 0.15); },
        blocked: function () { tone('sfx', 'sine', 900, 1500, 0.2, 0.12); tone('sfx', 'triangle', 1500, 2200, 0.25, 0.06); },
        fall: function () { tone('sfx', 'triangle', 700, 120, 0.7, 0.12); },
        orb: function () { tone('sfx', 'sine', 1200, 1800, 0.09, 0.07); },
        time: function () { [880, 1175, 1568].forEach(function (f, i) { tone('sfx', 'triangle', f, 0, 0.18, 0.08, ctx.currentTime + i * 0.06); }); },
        checkpoint: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone('sfx', 'triangle', f, 0, 0.22, 0.09, ctx.currentTime + i * 0.08); }); },
        boost: function () { tone('sfx', 'sawtooth', 200, 900, 0.3, 0.06); noise('sfx', 0.3, 0.12, 2500, 0.5); },
        button: function () { tone('sfx', 'square', 660, 0, 0.06, 0.06); tone('sfx', 'square', 990, 0, 0.08, 0.06, ctx.currentTime + 0.07); },
        countdown: function () { tone('sfx', 'square', 660, 0, 0.18, 0.1); },
        go: function () { tone('sfx', 'square', 1320, 0, 0.4, 0.12); tone('sfx', 'sawtooth', 660, 0, 0.4, 0.05); },
        // أصوات الأحداث (قناة مستقلة)
        warn: function () { tone('events', 'square', 880, 0, 0.1, 0.07); tone('events', 'square', 880, 0, 0.1, 0.07, ctx.currentTime + 0.16); },
        giftChaos: function () { tone('events', 'sawtooth', 330, 165, 0.3, 0.08); noise('events', 0.2, 0.12, 600, 1); },
        giftHero: function () { [784, 988, 1319].forEach(function (f, i) { tone('events', 'sine', f, 0, 0.25, 0.08, ctx.currentTime + i * 0.05); }); },
        shield: function () { tone('events', 'sine', 400, 1200, 0.4, 0.09); tone('events', 'triangle', 800, 1600, 0.4, 0.05); },
        heal: function () { [659, 880, 1047].forEach(function (f, i) { tone('events', 'sine', f, 0, 0.3, 0.07, ctx.currentTime + i * 0.07); }); },
        impact: function () { noise('events', 0.6, 0.7, 180, 0.5); tone('events', 'sine', 90, 35, 0.6, 0.3); },
        wind: function () { noise('events', 1.2, 0.2, 500, 0.3); },
        meter: function () { [523, 784, 1047, 1568].forEach(function (f, i) { tone('events', 'triangle', f, 0, 0.3, 0.08, ctx.currentTime + i * 0.05); }); },
        victory: function () { [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) { tone('sfx', 'square', f, 0, 0.28, 0.08, ctx.currentTime + i * 0.13); }); },
        defeat: function () { [392, 349, 311, 262].forEach(function (f, i) { tone('sfx', 'triangle', f, 0, 0.45, 0.1, ctx.currentTime + i * 0.25); }); }
    };

    // ---- موسيقى تصاعدية: تيمبو وطبقات تزيد مع التقدّم (intensity 0..1)
    var BASS = [0, 0, 7, 0, 5, 5, 3, 5];
    var LEAD = [12, 15, 19, 15, 17, 15, 12, 10, 12, 15, 19, 22, 19, 17, 15, 17];
    function schedule() {
        if (!music.on || !ctx) return;
        var bpm = 112 + music.intensity * 40, spb = 60 / bpm / 2;
        while (music.next < ctx.currentTime + 0.25) {
            var st = music.step, t = music.next, root = 110;
            if (st % 2 === 0) tone('music', 'triangle', root * Math.pow(2, BASS[(st >> 1) % 8] / 12), 0, spb * 1.8, 0.09, t);
            if (st % 4 === 0) { tone('music', 'sine', 120, 45, 0.18, 0.22, t); }
            if (st % 4 === 2 && music.intensity > 0.15) noise('music', 0.08, 0.08, 3000, 0.6, t);
            if (st % 8 === 4) noise('music', 0.14, 0.12, 1500, 0.8, t);
            if (music.intensity > 0.35) tone('music', 'square', root * 2 * Math.pow(2, LEAD[st % 16] / 12), 0, spb * 0.9, 0.025 + music.intensity * 0.02, t);
            if (music.intensity > 0.75 && st % 2 === 1) noise('music', 0.04, 0.06, 6000, 1, t);
            music.step++; music.next += spb;
        }
    }

    AGP.chaosControl = AGP.chaosControl || {};
    AGP.chaosControl.audio = {
        unlock: function () { if (ensure() && ctx.state === 'suspended') ctx.resume(); },
        play: function (name) { try { if (!ensure() || ctx.state !== 'running') return; var f = SFX[name]; if (f) f(); } catch (e) { /* الصوت ما يكسر اللعبة */ } },
        setVolumes: function (v) {
            vol.music = v.music != null ? v.music : vol.music; vol.sfx = v.sfx != null ? v.sfx : vol.sfx; vol.events = v.events != null ? v.events : vol.events;
            if (ctx) ['music', 'sfx', 'events'].forEach(function (k) { bus[k].gain.setTargetAtTime(vol[k], ctx.currentTime, 0.05); });
        },
        music: function (on) {
            if (!ensure()) return;
            if (on && !music.on) { music.on = true; music.next = ctx.currentTime + 0.05; music.timer = setInterval(schedule, 90); }
            else if (!on && music.on) { music.on = false; clearInterval(music.timer); }
        },
        setIntensity: function (x) { music.intensity = Math.max(0, Math.min(1, x)); }
    };
}(window.AymanGamesPlatform));

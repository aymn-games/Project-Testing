/**
 * «قلّدها» — الصوت المشترك بين شاشة البث والجوال: تشغيل الصوت الأصلي بوقته، وتشغيل التسجيلات، والتسجيل من المايك.
 *
 * التسجيل PCM خام (مو MediaRecorder): الآيفون يسجّل mp4 والأندرويد webm، ومتصفح OBS ما يفتحهم كلهم.
 * فالجوال يرسل عينات 16-bit بـ 24kHz، والخادم يقيّمها على طول، وشاشة البث تشغّلها بأي متصفح.
 */
(function () {
    'use strict';
    var SR = 24000, ctx = null, out = null, an = null, wet = null, bufs = {}, cur = null, vol = 1;
    var AC = window.AudioContext || window.webkitAudioContext;

    function ac() {
        if (ctx) return ctx;
        ctx = new AC(); out = ctx.createGain(); out.gain.value = vol; an = ctx.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = 0.55; out.connect(an); an.connect(ctx.destination);
        // صدى خفيف يحسسك إنه على مسرح (للتقليد بس)
        var n = Math.floor(ctx.sampleRate * 1.1), ir = ctx.createBuffer(2, n, ctx.sampleRate);
        for (var c = 0; c < 2; c++) { var d = ir.getChannelData(c); for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
        wet = ctx.createConvolver(); wet.buffer = ir; var g = ctx.createGain(); g.gain.value = 0.16; wet.connect(g); g.connect(out);
        return ctx;
    }
    /** لازم من ضغطة: المتصفح يقفل الصوت لين يضغط المستخدم */
    function unlock() { var c = ac(); if (c.state !== 'running') { try { var b = c.createBufferSource(); b.buffer = c.createBuffer(1, 1, 22050); b.connect(c.destination); b.start(0); } catch (e) { } return c.resume().catch(function () { }); } return Promise.resolve(); }
    function ready() { return !!ctx && ctx.state === 'running'; }
    function session(t) { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch (e) { } }   // آيفون: مايك + سماعة عالية

    function load(id) {
        if (bufs[id]) return bufs[id];
        return (bufs[id] = fetch(/^u_/.test(id) ? window.SMNet.apiUrl('/api/sound-mimic/sound?id=' + encodeURIComponent(id)) : 'sounds/' + encodeURIComponent(id) + '.mp3').then(function (r) { if (!r.ok) throw new Error('sound ' + r.status); return r.arrayBuffer(); })
            .then(function (a) { return new Promise(function (ok, no) { ac().decodeAudioData(a, ok, no); }); }).catch(function (e) { delete bufs[id]; throw e; }));
    }
    function stop() { if (cur) { var c = cur; cur = null; c.forEach(function (s) { try { s.onended = null; s.stop(); } catch (e) { } }); } }
    // تشغيل بعد delay ثانية؛ لو فات جزء من الوقت يبدأ من مكانه، فكل الأجهزة تسمعه سوا
    function start(buf, delay, opt) {
        opt = opt || {}; var c = ac(), s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; g.gain.value = opt.gain || 1; s.connect(g); g.connect(out); if (opt.stage) g.connect(wet);
        if (delay >= 0) s.start(c.currentTime + delay); else if (-delay < buf.duration - 0.05) s.start(0, -delay); else return null;
        if (opt.onend) s.onended = opt.onend; (cur = cur || []).push(s); return s;
    }
    /** الصوت الأصلي: plays مرات تبدأ من وقت الخادم at. now() = وقت الخادم */
    function playRef(snd, at, plays, gap, now) {
        stop(); var tk = playRef.tk = {};
        return load(snd.id).then(function (b) { if (playRef.tk !== tk) return; for (var i = 0; i < plays; i++) start(b, (at + i * (snd.dur * 1000 + gap) - now()) / 1000); });
    }
    function playOnce(id, onend) { stop(); playRef.tk = null; return load(id).then(function (b) { start(b, 0, { onend: onend }); }); }
    function stopAll() { playRef.tk = null; stop(); }

    /**
     * تصفيق الجمهور: يتلاشى لين يوقف بعد sec ثانية. ما يمر على المحلّل (level/bars)، فما يحرّك فم اللاعب.
     * Web Audio مو <audio>: الآيباد يمنع <audio> بدون ضغطة، وما يسمح بتغيير علوّه
     */
    var clapB = null, clapS = null;
    function clap(v, sec) {
        clapB = clapB || fetch('fx/applause.mp3').then(function (r) { if (!r.ok) throw new Error('clap ' + r.status); return r.arrayBuffer(); }).then(function (a) { return new Promise(function (ok, no) { ac().decodeAudioData(a, ok, no); }); });
        return clapB.then(function (b) {
            if (!(v > 0)) return; var c = ac(), t = c.currentTime, s = c.createBufferSource(), g = c.createGain(), n = Math.min(sec || 9, b.duration - 0.5);
            if (clapS) try { clapS.stop(); } catch (e) { }
            s.buffer = b; g.gain.setValueAtTime(v, t); g.gain.setValueAtTime(v, t + Math.max(0, n - 1.2)); g.gain.linearRampToValueAtTime(0, t + n);
            s.connect(g); g.connect(c.destination); s.start(t, 0.5, n); clapS = s;   // أول نص ثانية بالملف شبه ساكتة
        }).catch(function () { clapB = null; });
    }

    // ---- PCM
    function toBuffer(f32) {
        var pk = 0, e = 0, i; for (i = 0; i < f32.length; i++) { pk = Math.max(pk, Math.abs(f32[i])); e += f32[i] * f32[i]; }
        // توحيد العلو: اللي مايكه واطي ينسمع زي الباقين
        var g = Math.min(0.95 / (pk || 1), 0.16 / (Math.sqrt(e / (f32.length || 1)) || 1), 14), b = ac().createBuffer(1, Math.max(1, f32.length), SR), d = b.getChannelData(0);
        for (i = 0; i < f32.length; i++) d[i] = f32[i] * g; return b;
    }
    function fromB64(s) { var bin = atob(s), n = bin.length >> 1, o = new Float32Array(n); for (var i = 0; i < n; i++) { var v = bin.charCodeAt(i * 2) | bin.charCodeAt(i * 2 + 1) << 8; o[i] = (v > 32767 ? v - 65536 : v) / 32768; } return o; }
    /** قطع base64 (كل قطعة 24KB) جاهزة للإرسال */
    function toChunks(f32) {
        var by = new Uint8Array(f32.length * 2), i; for (i = 0; i < f32.length; i++) { var v = Math.max(-1, Math.min(1, f32[i])) * 32767 | 0; by[i * 2] = v & 255; by[i * 2 + 1] = v >> 8 & 255; }
        var out2 = []; for (i = 0; i < by.length; i += 24576) { var part = by.subarray(i, i + 24576), s = ''; for (var j = 0; j < part.length; j += 4096) s += String.fromCharCode.apply(null, part.subarray(j, j + 4096)); out2.push(btoa(s)); }
        return out2;
    }
    function playPcm(f32, delay, opt) { stopAll(); return start(toBuffer(f32), delay || 0, opt); }

    // ---- المايك
    var WORKLET = 'class R extends AudioWorkletProcessor{process(i){if(i[0]&&i[0][0])this.port.postMessage(i[0][0].slice(0));return true}}registerProcessor("sm-rec",R)', wk = null;
    // بدون عزل ضجيج ولا إلغاء صدى: يمسحون صوت التقليد (صفير، نباح...) لأنه مو كلام
    function mic() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject({ name: 'NoMic' });
        session('play-and-record');
        return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } });
    }
    function resample(x, from) {
        if (from === SR) return Promise.resolve(x);
        var n = Math.max(1, Math.round(x.length * SR / from));
        try {
            var OC = window.OfflineAudioContext || window.webkitOfflineAudioContext, o = new OC(1, n, SR), b = o.createBuffer(1, x.length, from); b.getChannelData(0).set(x);
            var s = o.createBufferSource(); s.buffer = b; s.connect(o.destination); s.start(0);
            return new Promise(function (ok) { o.oncomplete = function (e) { ok(e.renderedBuffer.getChannelData(0)); }; var p = o.startRendering(); if (p && p.catch) p.catch(function () { ok(linear()); }); });
        } catch (e) { return Promise.resolve(linear()); }
        function linear() { var r = from / SR, y = new Float32Array(n); for (var i = 0; i < n; i++) { var a = Math.floor(i * r), z = Math.max(a + 1, Math.floor((i + 1) * r)), t = 0; for (var j = a; j < z; j++) t += x[Math.min(j, x.length - 1)]; y[i] = t / (z - a); } return y; }
    }
    /**
     * يبدأ التسجيل. onLevel(0..1, ms) مع كل دفعة، وينتهي لحاله بعد maxMs.
     * يرجع Promise ← { stop(), done: Promise<Float32Array 24kHz> }. المايك ينقفل بعد كل تسجيل (عشان الآيفون يرجّع صوت السماعة عالي)
     */
    function record(maxMs, onLevel) {
        stopAll();
        return Promise.all([mic(), unlock()]).then(function (r) {
            var st = r[0], c = ac(), src = c.createMediaStreamSource(st), parts = [], n = 0, node = null, ended = false, fin, max = Math.round(maxMs / 1000 * c.sampleRate), mute = c.createGain(); mute.gain.value = 0;
            var done = new Promise(function (ok) { fin = ok; });
            function feed(x) { if (ended) return; parts.push(x); n += x.length; var e = 0; for (var i = 0; i < x.length; i++) e += x[i] * x[i]; if (onLevel) onLevel(Math.min(1, Math.sqrt(e / x.length) * 5), n / c.sampleRate * 1000); if (n >= max) end(); }
            function end() {
                if (ended) return; ended = true; try { src.disconnect(); if (node) node.disconnect(); } catch (e) { }
                st.getTracks().forEach(function (t) { t.stop(); }); session('playback');
                var all = new Float32Array(Math.min(n, max)), o = 0; parts.forEach(function (p) { if (o < all.length) { var q = p.subarray(0, all.length - o); all.set(q, o); o += q.length; } });
                resample(all, c.sampleRate).then(fin);
            }
            st.getTracks().forEach(function (t) { t.onended = end; });   // المايك انسحب (مكالمة مثلاً)
            function old() { node = c.createScriptProcessor(2048, 1, 1); node.onaudioprocess = function (e) { feed(new Float32Array(e.inputBuffer.getChannelData(0))); }; src.connect(node); node.connect(mute); mute.connect(c.destination); }
            var go = !c.audioWorklet ? Promise.resolve(old()) : (wk = wk || c.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })))).then(function () {
                if (ended) return;
                node = new AudioWorkletNode(c, 'sm-rec'); var acc = [], an2 = 0;
                node.port.onmessage = function (e) { acc.push(e.data); an2 += e.data.length; if (an2 < 1024) return; var j = new Float32Array(an2), o = 0; acc.forEach(function (a) { j.set(a, o); o += a.length; }); acc = []; an2 = 0; feed(j); };
                src.connect(node); node.connect(mute); mute.connect(c.destination);
            }).catch(function () { wk = null; if (!node && !ended) old(); });
            return go.then(function () { return { stop: end, done: done }; });
        });
    }
    /** طلب إذن المايك (ويفتح الصوت): من ضغطة زر */
    function askMic() { unlock(); return mic().then(function (s) { s.getTracks().forEach(function (t) { t.stop(); }); session('playback'); }); }

    var td = null, fd = null;
    function level() { if (!an) return 0; td = td || new Uint8Array(an.fftSize); an.getByteTimeDomainData(td); var e = 0; for (var i = 0; i < td.length; i++) { var v = (td[i] - 128) / 128; e += v * v; } return Math.min(1, Math.sqrt(e / td.length) * 4.2 / (vol || 1)); }
    function bars(n) { var o = []; if (!an) return o; fd = fd || new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(fd); for (var i = 0; i < n; i++) { var a = Math.floor(2 + Math.pow(i / n, 1.7) * 150), b = Math.max(a + 1, Math.floor(2 + Math.pow((i + 1) / n, 1.7) * 150)), t = 0; for (var j = a; j < b; j++) t = Math.max(t, fd[j]); o.push(Math.max(0.04, t / 255)); } return o; }

    window.SMAudio = { SR: SR, unlock: unlock, ready: ready, load: load, playRef: playRef, playOnce: playOnce, playPcm: playPcm, stop: stopAll, fromB64: fromB64, toChunks: toChunks, record: record, askMic: askMic, level: level, bars: bars, clap: clap,
        volume: function (v) { vol = v; if (out) out.gain.value = v; } };
})();

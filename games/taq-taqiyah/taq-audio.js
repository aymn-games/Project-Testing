/**
 * صوت «طاق طاق طاقية»: أهزوجة دور صاحب الطاقية (song.mp3 — تسجيل صوتي بعد التنظيف وضبط الإيقاع، مع عود وطار)،
 * وطبول السباق والمؤثرات مولّدة بالكود. لو ما تحمّل الملف تشتغل موسيقى مولّدة بداله.
 * song.mp3: 124 نبضة بالدقيقة، ومازورة زيادة قبل اللفة ومازورة بعدها عشان التكرار يكون بدون قطع.
 */
export const SONG = { bpm: 124, from: 60 / 124 * 4, len: 60 / 124 * 48 };
async function songBytes() {
    if (window.TAQ_SONG) { const s = atob(window.TAQ_SONG), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); return b.buffer; }
    const r = await fetch(new URL('./song.mp3', import.meta.url)); if (!r.ok) throw new Error('song ' + r.status); return r.arrayBuffer();
}
export function createAudio() {
    let ac = null, out, music, muted = false, vol = .4, timer = 0, next = 0, step = 0, mode = null, noise, song = null, src = null, t0 = 0; const plucks = {};
    const BPM = { walk: 108, race: 168 };
    // لحن من 32 خطوة (نص نبضة لكل خطوة) على مقام البياتي من الري: الدرجة الثانية ربع تون
    const D = 146.83, S = [0, 150, 300, 500, 700, 800, 1000, 1200], MEL = [0, -1, 0, 1, 2, -1, 3, 2, 1, 2, 1, 0, 1, -1, -1, -1, 3, -1, 3, 4, 5, 4, 3, 2, 3, 2, 1, 2, 0, -1, 0, -1];
    function start() {
        if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
        const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
        ac = new C(); out = ac.createGain(); out.gain.value = muted ? 0 : vol; const cp = ac.createDynamicsCompressor(); out.connect(cp); cp.connect(ac.destination); music = ac.createGain(); music.connect(out);
        noise = ac.createBuffer(1, ac.sampleRate * .5, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        if (ac.state === 'suspended') ac.resume();
        songBytes().then(b => ac.decodeAudioData(b)).then(b => { song = b; if (mode === 'song' && !src) playSong(); }).catch(e => console.warn('taq song', e));
    }
    function playSong() { src = ac.createBufferSource(); src.buffer = song; src.loop = true; src.loopStart = SONG.from; src.loopEnd = SONG.from + SONG.len; const g = ac.createGain(); g.gain.value = 1.25; src.connect(g); g.connect(music); t0 = ac.currentTime + .03; src.start(t0, SONG.from); }
    function endSong() { if (src) { try { src.stop(ac.currentTime + .15); } catch (e) { /* وقف قبل */ } src = null; } }
    /** وتر عود (Karplus–Strong) */
    function pluckBuf(f) {
        if (plucks[f]) return plucks[f]; const sr = ac.sampleRate, n = Math.round(sr / f), b = ac.createBuffer(1, sr * 1.1, sr), d = b.getChannelData(0), q = new Float32Array(n); let lp = 0;
        for (let i = 0; i < n; i++) { lp += ((Math.random() * 2 - 1) - lp) * .55; q[i] = lp; }
        for (let i = 0; i < d.length; i++) { const j = i % n, v = q[j]; q[j] = (v + q[(j + 1) % n]) * .4965; d[i] = v; } return (plucks[f] = b);
    }
    function pluck(f, t, v) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = pluckBuf(f); g.gain.value = v; s.connect(g); g.connect(music); s.start(t); }
    function hit(t, f, dur, v, dest) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(f * 1.7, t); o.frequency.exponentialRampToValueAtTime(f, t + .05); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g); g.connect(dest || music); o.start(t); o.stop(t + dur); }
    function nz(t, f, q, dur, v, dest) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(b); b.connect(g); g.connect(dest || music); s.start(t, Math.random() * .2, dur + .02); }
    const dum = (t, v = .8) => hit(t, 78, .28, v), tak = (t, v = .3) => { nz(t, 2600, 1.4, .07, v); hit(t, 330, .06, v * .35); }, clap = (t, v = .4) => { for (const d of [0, .012, .024]) nz(t + d, 1300, 1.1, .08, v * .7); };
    function tick() {
        if (!ac || !mode || src) return; const M = mode === 'song' ? 'walk' : mode, st = 60 / BPM[M] / 2;
        while (next < ac.currentTime + .15) {
            const t = next, k = step % 8;
            if (M === 'walk') { if (k === 0 || k === 4) dum(t, k ? .6 : .85); if (k === 1 || k === 3 || k === 6) tak(t); if (k === 7) tak(t, .16); if (k === 2 || k === 6) clap(t); const m = MEL[step % 32]; if (m >= 0) { const f = D * 2 ** (S[m] / 1200); pluck(f * 2, t, .5); if (k === 0) pluck(f, t, .5); } }
            else { if (k % 2 === 0) dum(t, k % 4 ? .5 : .9); tak(t, k % 2 ? .34 : .2); if (k === 3 || k === 6 || k === 7) tak(t + st / 2, .26); if (k % 4 === 2) clap(t, .5); if (step % 4 === 0) pluck(D * 2 ** (S[[0, 1, 2, 1][(step >> 2) % 4]] / 1200), t, .55); }
            next += st; step++;
        }
    }
    setInterval(tick, 40);
    return {
        start, get muted() { return muted; },
        mute(v) { muted = v; if (ac) out.gain.setTargetAtTime(v ? 0 : vol, ac.currentTime, .02); },
        /** مستوى الصوت العام للعبة كلها: من 0 إلى 100 */
        volume(v) { vol = v / 100; if (ac && !muted) out.gain.setTargetAtTime(vol, ac.currentTime, .02); },
        play(m) { if (!ac) { mode = m; return; } endSong(); mode = m; step = 0; next = ac.currentTime + .05; music.gain.cancelScheduledValues(0); music.gain.setValueAtTime(1, ac.currentTime); if (m === 'song' && song) playSong(); },
        /** كم ثانية مرّت من الأهزوجة (أو null لو ما هي شغّالة) */
        songTime() { return src ? Math.max(0, ac.currentTime - t0) : null; },
        /** نبضة التصفيق من الأهزوجة نفسها (أو null لو ما هي شغّالة) */
        songBeat() { return src ? Math.max(0, ac.currentTime - t0) * SONG.bpm / 60 : null; },
        stop() { mode = null; if (ac) music.gain.setTargetAtTime(0, ac.currentTime, .03); endSong(); },
        sfx(k, delay = 0) {
            if (!ac) return; const t = ac.currentTime;
            if (k === 'drop') { hit(t, 160, .16, .5, out); nz(t, 700, 1, .1, .3, out); }
            if (k === 'tick') { hit(t, 210, .22, .8, out); nz(t, 1800, 1, .06, .3, out); }
            if (k === 'pick') hit(t, 620, .1, .22, out);
            if (k === 'go') { hit(t, 60, .5, 1, out); nz(t, 4200, .6, .45, .35, out); }
            if (k === 'catch') { hit(t, 95, .3, .9, out); clapOut(t); }
            if (k === 'sad') {   // زعل: الأولاد يقولون «أووه» نازلة، ومعها السمسمية نغمات نازلة بطيئة
                const o = t + delay, voice = ac.createGain(); voice.gain.setValueAtTime(0, o); voice.gain.linearRampToValueAtTime(.5, o + .12); voice.gain.setValueAtTime(.5, o + .55); voice.gain.linearRampToValueAtTime(0, o + 1.35); voice.connect(out);
                const F = [[480, 5, 1], [900, 7, .55], [2700, 9, .1]].map(([f, q, v]) => { const b = ac.createBiquadFilter(), g = ac.createGain(); b.type = 'bandpass'; b.frequency.setValueAtTime(f * 1.25, o); b.frequency.linearRampToValueAtTime(f * .8, o + 1.1); b.Q.value = q; g.gain.value = v; b.connect(g); g.connect(voice); return b; });
                [1, 1.012, .985, 1.26, .75].forEach((m, i) => { const s = ac.createOscillator(), g = ac.createGain(), q = o + i * .025; s.type = 'sawtooth'; s.frequency.setValueAtTime(392 * m, q); s.frequency.setValueAtTime(392 * m, q + .2); s.frequency.exponentialRampToValueAtTime(247 * m, q + 1.15); g.gain.value = .32; s.connect(g); F.forEach(b => g.connect(b)); s.start(q); s.stop(o + 1.45); });
                [7, 4, 2, 0].forEach((n, i) => { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = pluckBuf(D * 2 ** (S[n] / 1200)); g.gain.value = .5; s.connect(g); g.connect(out); s.start(o + .1 + i * .27); });
            }
            if (k === 'win') [0, 2, 4, 7, 4, 7].forEach((n, i) => { const o = ac.createBufferSource(), g = ac.createGain(); o.buffer = pluckBuf(D * 2 * 2 ** (S[n] / 1200)); g.gain.value = .6; o.connect(g); g.connect(out); o.start(t + i * .13); });
            function clapOut(q) { for (let i = 0; i < 5; i++) nz(q + .1 + i * .11, 1300, 1.1, .08, .3, out); }
        },
        bps: (m) => BPM[m || 'walk'] / 60,
    };
}

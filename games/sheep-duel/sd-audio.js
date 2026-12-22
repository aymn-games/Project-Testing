// «نطحة» — الأصوات، كلها مولّدة بالكود (WebAudio) بدون ملفات: ثغاء، حوافر، نطحة، طبول، هتاف.
const K = 'sheep-duel:volume';
let vol = 1, last = 1, ac = null, master = null, enabled = true;
try { const x = parseFloat(localStorage.getItem(K)); if (isFinite(x)) vol = Math.max(0, Math.min(1, x)); } catch (e) { } if (vol > 0) last = vol;

function ctx() { if (!enabled) return null; if (ac) return ac; try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } master = ac.createDynamicsCompressor(); const g = ac.createGain(); g.gain.value = vol; master.connect(g); g.connect(ac.destination); master.vol = g; return ac; }
function out(pan) { if (!pan || !ac.createStereoPanner) return master; const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); p.connect(master); return p; }
function env(t, v, a, d) { const g = ac.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); return g; }
let NB = null; function noise(t, d, type, f, q, v, a = .005, pan = 0, f2) { if (!NB) { NB = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const c = NB.getChannelData(0); for (let i = 0; i < c.length; i++) c[i] = Math.random() * 2 - 1; }
    const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = env(t, v, a, d); s.buffer = NB; b.type = type; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + a + d); b.Q.value = q; s.connect(b); b.connect(g); g.connect(out(pan)); s.start(t, Math.random()); s.stop(t + a + d + .05); }
function tone(t, type, f, f2, d, v, a = .005, pan = 0) { const o = ac.createOscillator(), g = env(t, v, a, d); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d); o.connect(g); g.connect(out(pan)); o.start(t); o.stop(t + a + d + .05); }
const play = fn => (...a) => { const c = ctx(); if (c) try { fn(c.currentTime, ...a); } catch (e) { } };

export const SFX = {
    get volume() { return vol; },
    set volume(v) { vol = Math.round(Math.max(0, Math.min(1, v)) * 10) / 10; if (vol > 0) last = vol; try { localStorage.setItem(K, String(vol)); } catch (e) { } if (master) master.vol.gain.setTargetAtTime(vol, ac.currentTime, .03); },
    toggle() { SFX.volume = vol > 0 ? 0 : last || 1; },
    enable(on) { enabled = !!on; if (!on && ac) { ac.suspend(); } else if (on && ac) ac.resume(); },
    unlock() { const c = ctx(); if (c && c.state === 'suspended') c.resume(); },
    // «ماااع»: موجة منشارية تهتز وتمر بمرشّحين مثل الحلق
    bleat: play((t, pan = 0, deep = false) => { const d = .85 + Math.random() * .3, f = (deep ? 175 : 235) * (1 + Math.random() * .08), o = ac.createOscillator(), lfo = ac.createOscillator(), lg = ac.createGain(), am = ac.createGain(), al = ac.createGain(), g = env(t, .5, .05, d); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * .9, t); o.frequency.linearRampToValueAtTime(f * 1.12, t + .15); o.frequency.linearRampToValueAtTime(f * .86, t + d);
        lfo.frequency.value = 9 + Math.random() * 2; lg.gain.value = f * .05; lfo.connect(lg); lg.connect(o.frequency); am.gain.value = .7; al.gain.value = .3; lfo.connect(al); al.connect(am.gain);
        for (const [q, w, v] of [[720, 6, .8], [1350, 7, .55], [2600, 5, .2]]) { const b = ac.createBiquadFilter(), bg = ac.createGain(); b.type = 'bandpass'; b.frequency.value = q * (deep ? .85 : 1); b.Q.value = w; bg.gain.value = v; o.connect(b); b.connect(bg); bg.connect(am); } am.connect(g); g.connect(out(pan)); o.start(t); lfo.start(t); o.stop(t + d + .15); lfo.stop(t + d + .15); }),
    hoof: play((t, pan) => { tone(t, 'sine', 120, 48, .1, .5, .003, pan); noise(t, .06, 'lowpass', 900, 1, .3, .002, pan); }),
    paw: play((t, pan) => noise(t, .2, 'bandpass', 700, .8, .22, .03, pan, 380)),
    snort: play((t, pan) => { noise(t, .28, 'bandpass', 1500, 1.4, .6, .02, pan, 600); tone(t, 'sine', 95, 60, .2, .3, .02, pan); }),
    hop: play((t, k = 0) => tone(t, 'triangle', 420 + k * 420, 0, .08, .28)),
    pick: play(t => [523, 659, 784].forEach((f, i) => tone(t + i * .08, 'triangle', f, 0, .3, .3))),
    ok: play(t => { tone(t, 'triangle', 660, 0, .12, .3); tone(t + .09, 'triangle', 990, 0, .2, .3); }),
    tick: play(t => tone(t, 'square', 1500, 0, .035, .06)),
    // طبلة قبل النطحة، تتسارع
    tabl: play((t, v = .7) => { tone(t, 'sine', 135, 55, .22, v, .003); noise(t, .05, 'lowpass', 1200, 1, v * .3, .002); }),
    charge: play(t => { for (let i = 0, g = .16, x = 0; i < 9; i++, x += g, g *= .86) { tone(t + x, 'sine', 130, 52, .16, .55, .003); } noise(t, 1.1, 'bandpass', 300, 1.5, .4, .8, 0, 1500); }),
    slow: play(t => { tone(t, 'sawtooth', 70, 32, .9, .25, .05); noise(t, .8, 'lowpass', 1800, 1, .22, .02, 0, 160); }),
    impact: play(t => { tone(t, 'sine', 160, 30, .6, 1.1, .002); tone(t, 'square', 340, 120, .07, .35, .001); noise(t, .4, 'lowpass', 5200, .8, 1, .001, 0, 240); noise(t, .09, 'bandpass', 1900, 3, .9, .001); }),
    blow: play(t => { tone(t, 'sine', 120, 28, .7, 1.1, .002); noise(t, .55, 'lowpass', 4200, .8, .95, .001, 0, 180); noise(t + .05, .6, 'bandpass', 500, 1.2, .3, .1, 0, 1700); }),
    fall: play((t, pan) => { tone(t, 'sine', 90, 34, .3, .8, .003, pan); noise(t, .35, 'lowpass', 700, 1, .45, .005, pan); }),
    cheer: play(t => { for (let i = 0; i < 5; i++) noise(t + i * .07, 1.5, 'bandpass', 700 + i * 380, 1.1, .14, .25); [0, .16, .32, .48].forEach(x => tone(t + x, 'sine', 140, 60, .16, .4, .003)); }),
    win: play(t => [392, 523, 659, 784, 1047].forEach((f, i) => { tone(t + i * .12, 'triangle', f, 0, i === 4 ? 1.2 : .3, .32); tone(t + i * .12, 'sawtooth', f / 2, 0, i === 4 ? 1 : .22, .07); })),
    out: play(t => [330, 294, 247, 196].forEach((f, i) => tone(t + i * .16, 'triangle', f, 0, .3, .3)))
};

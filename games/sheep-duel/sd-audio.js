// «نطحة» — الأصوات: تسجيلات حقيقية من مكتبة Mixkit المجانية (رخصة Mixkit Sound Effects Free License) — sounds/*.mp3
// مقصوصة وموزونة المستوى. الجو (قطيع بالسوق) حلقة خفيفة ورا المباراة.
// music.mp3: عزف عود بمقام حجاز، تأليف أصلي مولّد بالكود (مو تسجيل لأحد)، فما عليه حقوق بالبث. حلقة بصوت منخفض جداً (MUSIC).
const MUSIC = .03, PICK = .7;   // مستوى الموسيقى، ومستوى أصوات القرعة (تنقّل النور والاختيار)
const K = 'sheep-duel:volume', FILES = ['bleat1', 'bleat2', 'bleat3', 'snort', 'gallop', 'walk', 'fall', 'drum', 'tap', 'pop', 'bell', 'swoosh', 'gain', 'lose', 'cheer', 'crowd', 'fanfare', 'impact', 'blow', 'market', 'music'];
let vol = .4, last = .4, ac = null, master = null, enabled = true, amb = null, mus = null, held = false;
try { const x = parseFloat(localStorage.getItem(K)); if (isFinite(x)) vol = Math.max(0, Math.min(1, x)); } catch (e) { } if (vol > 0) last = vol;

const raw = {}, buf = {};
function preload() { for (const n of FILES) raw[n] = raw[n] || fetch('sounds/' + n + '.mp3').then(r => r.ok ? r.arrayBuffer() : null).catch(() => null); }
function ctx() {
    if (!enabled || held) return null; if (ac) return ac; try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
    master = ac.createDynamicsCompressor(); master.threshold.value = -10; master.ratio.value = 6; master.attack.value = .002; const g = ac.createGain(); g.gain.value = vol; master.connect(g); g.connect(ac.destination); master.vol = g;
    preload(); for (const n of FILES) raw[n].then(a => a && ac.decodeAudioData(a, b => { buf[n] = b; if (n === 'market' || n === 'music') ambience(); }, () => { })); return ac;
}
/** يشغّل ملف: v المستوى · rate السرعة والطبقة · pan يمين/يسار · at تأخير بالثواني */
function hit(n, { v = 1, rate = 1, pan = 0, at = 0, loop = false } = {}) {
    const c = ctx(); if (!c || !buf[n] || c.state !== 'running') return null; const s = c.createBufferSource(), g = c.createGain(); s.buffer = buf[n]; s.playbackRate.value = rate; s.loop = loop; g.gain.value = v; s.connect(g);
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(master); } else g.connect(master); s.start(c.currentTime + at); return { s, g };
}
function ambience() { if (!ac || ac.state !== 'running') return; amb = amb || hit('market', { v: .16, loop: true }); mus = mus || hit('music', { v: MUSIC, loop: true }); }
const near = () => .96 + Math.random() * .08;   // فرق بسيط بالطبقة عشان ما يتكرر نفس الصوت بالضبط

export const SFX = {
    get volume() { return vol; },
    set volume(v) { vol = Math.round(Math.max(0, Math.min(1, v)) * 10) / 10; if (vol > 0) last = vol; try { localStorage.setItem(K, String(vol)); } catch (e) { } if (master) master.vol.gain.setTargetAtTime(vol, ac.currentTime, .03); },
    toggle() { SFX.volume = vol > 0 ? 0 : last || .4; },
    enable(on) { enabled = !!on; if (on) preload(); if (!on && ac) ac.suspend(); else if (on && ac && !held) ac.resume().then(ambience, () => { }); },
    pause(on) { held = on; if (ac && enabled) { if (on) ac.suspend(); else ac.resume().then(ambience, () => { }); } },
    unlock() { const c = ctx(); if (c && c.state !== 'running') c.resume().then(ambience, () => { }); else ambience(); },
    bleat: (pan = 0, deep = false) => hit(deep ? 'bleat2' : Math.random() < .6 ? 'bleat1' : 'bleat3', { v: .75, rate: near(), pan }),
    walk: () => hit('walk', { v: .5 }),
    snort: pan => hit('snort', { v: .9, rate: near(), pan }),
    hop: (k = 0) => hit('tap', { v: (.55 + k * .3) * PICK, rate: .9 + k * .5 }),
    pick: () => { hit('drum', { v: .8 * PICK }); hit('bell', { v: .55 * PICK, at: .04 }); },
    ok: () => hit('pop', { v: .8 }),
    tick: () => hit('pop', { v: .5, rate: 1.3 }),
    tabl: (v = .7) => hit('drum', { v, rate: near() }),
    call: () => { hit('drum', { v: .9 }); hit('drum', { v: .9, at: .17 }); hit('drum', { v: 1, rate: .8, at: .36 }); },
    charge: () => hit('gallop', { v: .95 }),
    slow: () => hit('swoosh', { v: .8, rate: .75 }),
    impact: () => hit('impact', { v: 1 }),
    blow: () => { hit('blow', { v: 1 }); hit('swoosh', { v: .5, at: .06 }); },
    fall: pan => hit('fall', { v: .9, pan }),
    cheer: () => hit('cheer', { v: .6, rate: near() }),
    gain: () => hit('gain', { v: .7 }),
    out: () => hit('lose', { v: .65 }),
    champ: () => { hit('fanfare', { v: .75 }); hit('crowd', { v: .6, at: .15 }); }
};

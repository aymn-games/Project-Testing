// «غارة الدجاج» — منطق اللعبة (القواعد، الشات، الهدايا، المؤقت، النقاط).
// المشهد الثري دي (barn3d.js) عرض فقط.
//
// القواعد:
//  - الدجاج يطلع من القن على دفعات، وعلى كل دجاجة رقم من 10 إلى 99.
//  - أول لاعب يكتب الرقم تركض شخصيته وتشيلها، وما تنحسب إلا لما يوصلها لحظيرة فريقه.
//  - حرف حظيرة ثانية (A–D) = يركض لها ويسرق دجاجة (لو فيها) ويرجعها لحظيرته.
//  - كل لاعب يشيل دجاجة وحدة (إلا مع «العربة»: 3 دجاجات).
//  - رقم مو على الشاشة = يجلس 3 ثوانٍ. اللي سبقه غيره على الرقم ما يتعاقب.
//  - نص الوقت: الدجاجة الذهبية (5 نقاط). وقت السرقة (آخر 30/45/60 ثانية من الإعدادات): القن ينقفل وما يبقى إلا السرقة.
//  - تعادل بالنهاية = تمديد 30 ثانية (يتكرر لين يتصدر فريق).
//  - النهاية: AGPAuth.reportMatchPoints كلعبة فريقين (القاعدة الثابتة بـ CLAUDE.md).
import { mountBarn } from './barn3d.js';

const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pick = a => a[Math.floor(Math.random() * a.length)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const B = window.BARN, A = window.AymanGamesPlatform || {};

const SIT_MS = 3000;            // عقوبة الرقم الغلط
let CLOSE_MS = 30000;           // وقت السرقة بآخر الجولة (القن مقفل) — من الإعدادات
const OVERTIME_MS = 30000;      // تمديد التعادل
const RECENT_MS = 10000;        // رقم انأخذ قبل شوي = اللي كتبه ما يتعاقب
const REUSE_MS = 25000;         // الرقم ما يرجع يطلع قبل هالمدة
const GOLD_PTS = 5;
// قدرات الهدايا: ولا هدية تروح على الفاضي (ما فيه مؤقتات ترفضها).
// الحذاء والعربة: هدية فوق هدية تمدد الوقت (لين BUFF_MAX_S). المضاعف: ينحفظ للحمولات الجاية.
// الذهبية: لو فيه ذهبية بالساحة تنتظر دورها، وبعد قفل القن تنحط بحظيرة فريقه مباشرة.
const ABIL = {
    shoe: { name: 'حذاء سريع', sec: 20 },
    double: { name: 'مضاعف', sec: 0 },
    cart: { name: 'عربة', sec: 30 },
    gold: { name: 'دجاجة ذهبية', sec: 0 }
};
const BUFF_MAX_S = 60;
const LETTERS = { a: 0, b: 1, c: 2, d: 3, 'ａ': 0, 'ｂ': 1, 'ｃ': 2, 'ｄ': 3 };

// ---------------------------------------------------------------- الإعدادات واللاعبين
let BS = B.readJSON(B.keys.setup, null);
if (!BS || !Array.isArray(BS.teams) || BS.teams.length < 2) {
    location.replace('index.html'); throw new Error('no settings');
}
BS.minutes = Math.max(3, Math.min(5, +BS.minutes || 3));   // أقل من 3 دقائق ما تنحسب بالنقاط (إعدادات قديمة فيها دقيقتان)
BS.raid = Math.max(30, Math.min(60, +BS.raid || 30));      // الإعدادات القديمة بدون الخيار = 30 ثانية
CLOSE_MS = BS.raid * 1000;
const GOLD_N = BS.teams.length >= 4 ? 2 : 1;                 // عدد الذهبيات بنص الوقت: بـ4 فرق ثنتين
const giftIds = Object.assign({ shoe: 'ice-cream', double: 'rosa', cart: 'hat-and-mustache', gold: 'corgi' }, BS.giftIds || {});
const roster = B.readJSON(B.keys.roster, null);
const playersData = B.readJSON(B.keys.players, {}) || {};
if (!Array.isArray(roster) || !roster.some(l => l && l.length)) { location.replace('lobby.html'); throw new Error('no roster'); }
const reg = B.createRegistry(playersData);

const G = {
    phase: 'loading', teams: BS.teams.map((t, i) => ({ ...t, i, score: 0 })),
    players: new Map(),   // id → {id, name, team, state:'idle'|'go'|'back'|'sit', carry:[], token, buffs}
    chickens: new Map(),  // num → {num, golden, by|null}
    recent: new Map(),    // num → وقت آخر مرة انأخذ/اختفى
    pending: [],          // هدايا وصلت قبل بداية الجولة (تشتغل أول ما تبدأ)
    goldQ: [],            // ذهبيات هدايا تنتظر لين تنأخذ اللي بالساحة
    endAt: 0, startedAt: 0, closed: false, goldenOut: false, overtime: false, reported: false, round: 0, lastSpawn: 0
};
let slot = 0;
roster.forEach((list, ti) => (list || []).forEach((name, k) => {
    const d = playersData[name] || {};
    const id = d.id || ('name:' + name);
    G.players.set(id, { id, name, team: ti, avatar: d.avatar || null, winCard: d.winCard || null, look: d.look || null, character: d.character || null, n: hashN(id), slot: k, state: 'idle', carry: [], token: 0, sitUntil: 0, buffs: {}, pts: 0, steals: 0 });
    slot++;
}));
function hashN(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) | 0; return Math.abs(h) % 10000; }
const realPlayers = () => [...G.players.values()];

// ---------------------------------------------------------------- التفضيلات (لوحة المضيف)
const PREF_KEY = 'barn-war:prefs';
const PREF = Object.assign({ quality: 'auto', sfx: true, music: true, vol: 70, hideUi: false }, B.readJSON(PREF_KEY, {}) || {});
// نسخة 2: الرسوم صار افتراضيها «تلقائي» (حسب قوة الجهاز)، فالمحفوظ من قبل يرجع تلقائي مرة وحدة
if (PREF.v !== 2) { PREF.quality = 'auto'; PREF.v = 2; }
const savePref = () => B.writeJSON(PREF_KEY, PREF);

// ---------------------------------------------------------------- الصوت (WebAudio مولّد بالكود — بدون ملفات)
const SFX = (() => {
    let ac = null, master = null, sfxG = null, musG = null, musT = null, step = 0;
    function ctx() {
        if (ac) return ac;
        try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
        master = ac.createGain(); master.gain.value = PREF.vol / 100; master.connect(ac.destination);
        sfxG = ac.createGain(); sfxG.gain.value = PREF.sfx ? 1 : 0; sfxG.connect(master);
        musG = ac.createGain(); musG.gain.value = PREF.music ? .16 : 0; musG.connect(master);
        return ac;
    }
    function tone(f, t, d, type = 'sine', v = .2, out = sfxG, f2) {
        const a = ctx(); if (!a) return; const o = a.createOscillator(), g = a.createGain();
        o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
        g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + d);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + d + .02);
    }
    function noise(t, d, f, v = .2) {
        const a = ctx(); if (!a) return; const b = a.createBuffer(1, a.sampleRate * d, a.sampleRate), c = b.getChannelData(0);
        for (let i = 0; i < c.length; i++) c[i] = Math.random() * 2 - 1;
        const s = a.createBufferSource(), bp = a.createBiquadFilter(), g = a.createGain(); s.buffer = b; bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 1.2;
        g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(bp); bp.connect(g); g.connect(sfxG); s.start(t);
    }
    // لحن ريفي خفيف متكرر (أصلي) — بانجو منتوف + باص
    const MEL = [523, 0, 659, 0, 784, 659, 587, 0, 523, 0, 440, 0, 392, 440, 523, 0, 587, 0, 659, 0, 784, 0, 880, 784, 659, 0, 587, 523, 587, 0, 0, 0];
    const BASS = [131, 196, 131, 196, 110, 165, 98, 147];
    function musicStep() {
        const a = ctx(); if (!a || a.state !== 'running') return; const t = a.currentTime + .05;
        const f = MEL[step % MEL.length]; if (f) tone(f, t, .28, 'triangle', .22, musG);
        if (step % 4 === 0) tone(BASS[(step / 4) % BASS.length], t, .4, 'sine', .35, musG);
        if (step % 2 === 1) noise(t, .04, 6000, .03);
        step++;
    }
    return {
        unlock() { const a = ctx(); if (a && a.state === 'suspended') a.resume(); },
        apply() { if (!ac) return; master.gain.setTargetAtTime(PREF.vol / 100, ac.currentTime, .05); sfxG.gain.setTargetAtTime(PREF.sfx ? 1 : 0, ac.currentTime, .05); musG.gain.setTargetAtTime(PREF.music ? .16 : 0, ac.currentTime, .05); },
        music(on) { clearInterval(musT); musT = null; if (on && ctx()) musT = setInterval(musicStep, 140); },
        cluck() { const a = ctx(); if (!a) return; const t = a.currentTime; tone(900, t, .07, 'square', .05, sfxG, 600); tone(1100, t + .09, .08, 'square', .05, sfxG, 700); },
        pick() { const a = ctx(); if (!a) return; const t = a.currentTime; tone(520, t, .1, 'triangle', .25, sfxG, 900); },
        score(k = 1) { const a = ctx(); if (!a) return; const t = a.currentTime; [659, 784, 1047].concat(k > 1 ? [1319] : []).forEach((f, i) => tone(f, t + i * .07, .22, 'triangle', .22)); },
        steal() { const a = ctx(); if (!a) return; const t = a.currentTime; noise(t, .3, 1200, .25); tone(700, t, .25, 'sawtooth', .08, sfxG, 260); },
        wrong() { const a = ctx(); if (!a) return; const t = a.currentTime; tone(180, t, .3, 'square', .12, sfxG, 120); },
        gold() { const a = ctx(); if (!a) return; const t = a.currentTime; [1047, 1319, 1568, 2093, 1568, 2093].forEach((f, i) => tone(f, t + i * .06, .3, 'sine', .16)); },
        whistle() { const a = ctx(); if (!a) return; const t = a.currentTime; tone(2200, t, .25, 'sine', .2); tone(2200, t + .32, .5, 'sine', .2, sfxG, 2000); },
        tick() { const a = ctx(); if (!a) return; tone(1600, a.currentTime, .05, 'square', .06); },
        gift() { const a = ctx(); if (!a) return; const t = a.currentTime; [784, 988, 1175].forEach((f, i) => tone(f, t + i * .05, .25, 'triangle', .18)); },
        win() { const a = ctx(); if (!a) return; const t = a.currentTime; [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, t + i * .12, .4, 'triangle', .22)); }
    };
})();

// ---------------------------------------------------------------- مقاس الواجهة
function uiZoom() { const w = innerWidth, h = innerHeight; return Math.max(.6, Math.min(2.4, Math.min(w / 1280, h / 760))); }
function applyZoom() { document.documentElement.style.setProperty('--z', uiZoom().toFixed(3)); }
applyZoom(); addEventListener('resize', applyZoom);

// ---------------------------------------------------------------- المشهد
const world = mountBarn($('#stage'), { teams: G.teams, quality: PREF.quality, playerCount: G.players.size });
G.players.forEach(p => world.addPlayer(p));
G.teams.forEach(t => world.setBarnCount(t.i, 0));

// ---------------------------------------------------------------- الواجهة
const letters = G.teams.map(t => t.L);
const lettersTxt = letters.length === 2 ? letters.join(' أو ') : letters.slice(0, -1).join(' أو ') + ' أو ' + letters[letters.length - 1];
// شريط الهدايا الثابت (لو الهدايا مفعّلة): أيقونة كل هدية ووش تسوي
const GIFT_INFO = { shoe: ['حذاء سريع', 'يركض أسرع'], double: ['مضاعف', 'حمولتك ×2'], cart: ['عربة', 'تشيل 3 دجاجات'], gold: ['ذهبية', `دجاجة بـ${GOLD_PTS} لفريقك`] };
(function giftBar() {
    if (!BS.gifts || !A.tiktokGifts) return;
    const items = Object.keys(GIFT_INFO).map(k => [k, A.tiktokGifts.byId(giftIds[k])]).filter(([, g]) => g);
    if (!items.length) return;
    const el = $('#gbar');
    el.innerHTML = '<h4>🎁 هدايا الدعم</h4>' + items.map(([k, g]) => `<div class="gi" data-ab="${k}"><img src="${A.tiktokGifts.iconUrl(g)}" alt=""><b>${esc(g.label)}</b><small>${GIFT_INFO[k][1]}</small></div>`).join('');
    el.hidden = false;
}());
// لما توصل هدية يلمع كرتها بالشريط
function flashGift(ab) { const c = document.querySelector(`#gbar .gi[data-ab="${ab}"]`); if (!c) return; c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); setTimeout(() => c.classList.remove('on'), 1300); }
$('#hintLetters').textContent = lettersTxt; $('#pLetters').textContent = lettersTxt; $('#pRaid').textContent = BS.raid === 60 ? 'آخر دقيقة' : 'آخر ' + BS.raid + ' ثانية';
function teamPlayers(i) { return [...G.players.values()].filter(p => p.team === i); }
function renderScore() {
    const max = Math.max(...G.teams.map(t => t.score)), leaders = G.teams.filter(t => t.score === max);
    const lead = max > 0 && leaders.length === 1 ? leaders[0].i : -1;
    const left = Math.max(0, G.endAt - Date.now()), mm = Math.floor(left / 60000), ss = Math.floor(left / 1000) % 60;
    const tm = G.phase === 'play' || G.phase === 'over' ? `${mm}:${String(ss).padStart(2, '0')}` : `${BS.minutes}:00`;
    // الفرق تتوزع يمين ويسار الساعة، وتحت كل فريق شريط حصته من الدجاج
    const total = G.teams.reduce((n, t) => n + t.score, 0);
    const chip = t => `<div class="tchip${t.i === lead ? ' lead' : ''}" style="--c:${t.color}">${t.i === lead ? '<span class="crown">👑</span>' : ''}<span class="L">${t.L}</span><span class="v"><b>${t.score}</b><small>${teamPlayers(t.i).length} لاعب</small><span class="bar"><i style="width:${total ? Math.round(t.score / total * 100) : 0}%"></i></span></span></div>`;
    const p = G.phase === 'play' ? Math.min(1, left / (BS.minutes * 60000)) : G.phase === 'over' ? 0 : 1, half = Math.ceil(G.teams.length / 2);
    const timer = `<div class="timer${G.overtime ? ' ot' : G.phase === 'play' && left <= 10000 ? ' hot' : ''}" style="--p:${p.toFixed(3)}"><span class="in"><b>${tm}</b><small>${G.overtime ? 'تمديد' : 'متبقٍ'}</small></span></div>`;
    $('#scorebar').innerHTML = G.teams.slice(0, half).map(chip).join('') + timer + G.teams.slice(half).map(chip).join('');
}
// لافتة بسطرين (عنوان + سطر صغير، واختياري صورة لاعب). sub ممكن تكون دالة تتحدث كل ربع ثانية (عدّ تنازلي)
function banner(title, sub = '', cls = '', ms = 2800, who = null) {
    const el = $('#banner');
    const av = who ? `<span class="bav" style="--c:${G.teams[who.team].color}">${who.avatar ? `<img src="${esc(who.avatar)}" alt="">` : esc(String(who.name).trim().charAt(0))}</span>` : '';
    const paint = () => { const t = typeof sub === 'function' ? sub() : sub; el.innerHTML = `${av}<span class="bt"><b>${esc(title)}</b>${t ? `<small>${esc(t)}</small>` : ''}</span>`; };
    paint(); el.className = cls; void el.offsetWidth; el.classList.add('in');
    clearTimeout(banner.t); clearInterval(banner.iv);
    if (typeof sub === 'function') banner.iv = setInterval(paint, 250);
    banner.t = setTimeout(() => { el.classList.remove('in'); clearInterval(banner.iv); }, ms);
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('in'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('in'), 2400); }
// بطاقة الهدية بالزاوية: اسم المرسل + القدرة + وش صار فيها (عشان يشوف إن هديته انحسبت)
function feed(p, ab, gid, note = '') {
    const g = A.tiktokGifts && A.tiktokGifts.byId(gid), el = document.createElement('div'); el.className = 'gcard';
    el.innerHTML = `${g ? `<img src="${A.tiktokGifts.iconUrl(g)}" alt="">` : '🎁'}<div>${esc(p.name)}<small>${esc(ABIL[ab].name + (note ? ' · ' + note : ''))}</small></div>`;
    flashGift(ab);
    $('#feed').appendChild(el); setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 3600);
}
function setHints() {
    // القن المقفل: يبقى تلميح السرقة بس
    $('#hintNum').style.display = G.closed ? 'none' : '';
    $('#hintNum').innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><span>اكتب <em>رقم الدجاجة</em> لتأخذها إلى حظيرتك</span>';
}

// ---------------------------------------------------------------- الدجاج
function chickenTarget() { const n = G.players.size; return Math.max(6, Math.min(14, 5 + Math.ceil(n * .5))); }
function freeNumber() {
    const now = Date.now(), pool = [];
    for (let n = 10; n <= 99; n++) if (!G.chickens.has(n) && !(G.recent.has(n) && now - G.recent.get(n) < REUSE_MS)) pool.push(n);
    return pool.length ? pick(pool) : null;
}
function spawn(golden = false) {
    const num = freeNumber(); if (num == null) return null;
    G.chickens.set(num, { num, golden, by: null });
    world.addChicken(num, golden);
    if (Math.random() < .5) SFX.cluck();
    return num;
}
function closeCoop() {
    G.closed = true; world.setCoop(false); setHints();
    // الدجاج اللي محد أخذه يرجع للقن
    G.chickens.forEach((c, n) => { if (!c.by) { world.sendChickenHome(n); G.chickens.delete(n); G.recent.set(n, Date.now()); } });
    banner('الغارة الأخيرة', () => `القن مغلق · اسرقوا من الحظائر · ${Math.max(0, Math.ceil((G.endAt - Date.now()) / 1000))} ثانية`, 'red', 4200);
}

// ---------------------------------------------------------------- اللاعبين (الأوامر)
const now = () => Date.now();
function speedOf(p) { return p.buffs.speedUntil > now() ? 1.6 : 1; }
function cartOn(p) { return p.buffs.cartUntil > now(); }
function syncBuffs(p) { world.setBuffs(p.id, { speed: p.buffs.speedUntil > now(), double: (p.buffs.double || 0) > 0, cart: cartOn(p) }); }

function command(p, text) {
    if (G.phase !== 'play' || !p) return;
    if (p.state === 'sit') return;
    const raw = String(text || '').normalize('NFKC').trim().toLowerCase();
    // حرف حظيرة (A–D) = سرقة
    if (raw.length === 1 && raw in LETTERS) {
        const ti = LETTERS[raw];
        // حظيرة فاضية = ما فيه شي ينسرق (ما يركض لها على الفاضي)
        if (ti >= G.teams.length || ti === p.team || p.state !== 'idle' || G.teams[ti].score <= 0) return;
        steal(p, ti);
        return;
    }
    const num = B.chatNumber(raw);
    if (num == null) return;
    const busyOk = p.state === 'back' && cartOn(p) && p.carry.length < 3;
    if (p.state !== 'idle' && !busyOk) return;
    const c = G.chickens.get(num);
    if (c && !c.by) { claim(p, c); return; }
    // سبقه غيره على الرقم (أو اختفى قبل شوي) = بدون عقوبة
    if (c || (G.recent.has(num) && now() - G.recent.get(num) < RECENT_MS)) return;
    if (p.state !== 'idle') return;
    sitDown(p);
}
function sitDown(p) {
    p.state = 'sit'; p.token++; world.sit(p.id, SIT_MS / 1000); SFX.wrong();
    const tk = p.token;
    setTimeout(() => { if (p.token === tk && p.state === 'sit') { p.state = 'idle'; } }, SIT_MS);
}
async function claim(p, c) {
    const tk = ++p.token, round = G.round;
    p.state = 'go'; c.by = p.id; world.holdChicken(c.num);
    const pos = world.chickenPos(c.num);
    const ok = pos && await world.goTo(p.id, pos.x, pos.z, speedOf(p));
    if (round !== G.round || p.token !== tk || !ok) { if (G.chickens.get(c.num) === c) c.by = null; return; }
    G.chickens.delete(c.num); G.recent.set(c.num, now()); world.removeChicken(c.num);
    p.carry.push({ golden: c.golden }); world.setCarry(p.id, p.carry); SFX.pick();
    bringHome(p);
}
async function steal(p, ti) {
    const tk = ++p.token, round = G.round;
    p.state = 'go';
    const ok = await world.goDoor(p.id, ti, speedOf(p));
    if (round !== G.round || p.token !== tk || !ok) return;
    const t = G.teams[ti];
    if (t.score > 0) {
        t.score--; t.golds = Math.min(t.golds || 0, t.score); world.setBarnCount(ti, t.score, t.golds); world.popup(ti, '−1', '#ef4444'); SFX.steal();
        p.carry.push({ golden: false }); p.steals++; world.setCarry(p.id, p.carry); renderScore();
    }
    bringHome(p);
}
async function bringHome(p) {
    const tk = ++p.token, round = G.round;
    p.state = 'back';
    const ok = await world.goDoor(p.id, p.team, speedOf(p));
    if (round !== G.round || p.token !== tk || !ok) return;
    if (p.carry.length && G.phase === 'play') {
        let pts = p.carry.reduce((s, c) => s + (c.golden ? GOLD_PTS : 1), 0);
        if (p.buffs.double > 0) { pts *= 2; p.buffs.double--; syncBuffs(p); }
        const t = G.teams[p.team]; t.score += pts;
        const gotGold = p.carry.some(c => c.golden);
        t.golds = (t.golds || 0) + p.carry.filter(c => c.golden).length;   // الدجاج الذهبي يبان ذهبي بالحوش
        p.pts += pts;
        if (gotGold) banner(`${p.name} أوصل الدجاجة الذهبية!`, `+${pts} · ${t.name} · حظيرة ${t.L}`, 'goldfill', 3800, p);
        world.setBarnCount(p.team, t.score, t.golds); world.popup(p.team, '+' + pts); SFX.score(pts);
        renderScore();
    }
    p.carry = []; world.setCarry(p.id, []);
    p.state = 'idle';
    world.goHome(p.id, 1);
}

// ---------------------------------------------------------------- الهدايا
function onGift(pl) {
    if (!BS.gifts) return;
    // اللي يرسل لازم يكون لاعب باللوبي (له شخصية بالساحة تاخذ القدرة)
    const name = reg.nameOf(pl.id); if (!name) return;
    const p = [...G.players.values()].find(x => x.name === name); if (!p) return;
    const ab = Object.keys(ABIL).find(k => B.giftMatches(giftIds[k], pl.giftName, pl.giftValue));
    if (!ab) return;
    if (G.phase === 'play') useGift(p, ab);
    else { G.pending.push({ p, ab }); feed(p, ab, giftIds[ab], 'تشتغل أول ما تبدأ الجولة'); SFX.gift(); }
}
const secLeft = until => Math.max(0, Math.ceil((until - now()) / 1000));
// وقت القدرة: هدية فوقها تمدد (من نهاية الحالية)، لين BUFF_MAX_S من الحين
function extend(until, sec) { const n = now(); return Math.min(n + BUFF_MAX_S * 1000, Math.max(n, until || 0) + sec * 1000); }
const goldInField = () => [...G.chickens.values()].some(c => c.golden);
function giftGold(p) {
    const team = G.teams[p.team];
    SFX.gold();
    banner('الدجاجة الذهبية · ' + team.name, `هدية من ${p.name} · +${GOLD_PTS} بحظيرة ${team.L}`, 'goldfill', 3800, p);
    team.score += GOLD_PTS; team.golds = (team.golds || 0) + 1; p.pts += GOLD_PTS;
    world.setBarnCount(team.i, team.score, team.golds); world.popup(team.i, '+' + GOLD_PTS); SFX.score(GOLD_PTS);
    renderScore();
}
function spawnGiftGold(p) {
    const num = spawn(true); SFX.gold();
    if (num != null) banner('الدجاجة الذهبية · ' + num, `هدية من ${p.name} · اكتب رقمها قبل الجميع`, 'goldfill', 4000, p);
    return num != null;
}
function useGift(p, ab) {
    let note = '';
    if (ab === 'shoe') {
        p.buffs.speedUntil = extend(p.buffs.speedUntil, ABIL.shoe.sec); world.setSpeed(p.id, speedOf(p));
        note = `${secLeft(p.buffs.speedUntil)} ثانية`;
    } else if (ab === 'cart') {
        p.buffs.cartUntil = extend(p.buffs.cartUntil, ABIL.cart.sec);
        note = `${secLeft(p.buffs.cartUntil)} ثانية`;
    } else if (ab === 'double') {
        p.buffs.double = (p.buffs.double || 0) + 1;
        note = p.buffs.double > 1 ? `محفوظ لـ${p.buffs.double} حمولات` : 'الحمولة الجاية ×2';
    } else if (ab === 'gold') {
        if (G.closed) { giftGold(p); note = `+${GOLD_PTS} بالحظيرة`; }
        else if (goldInField()) { G.goldQ.push(p); note = 'بالانتظار'; }
        else if (spawnGiftGold(p)) note = 'طلعت بالساحة';
        else { G.goldQ.push(p); note = 'بالانتظار'; }
    }
    syncBuffs(p); feed(p, ab, giftIds[ab], note); SFX.gift();
    return true;
}
// الذهبيات المنتظرة: وحدة وحدة بالساحة، وبعد قفل القن تنحط بالحظائر مباشرة
function flushGold() {
    if (!G.goldQ.length) return;
    if (G.closed) { G.goldQ.splice(0).forEach(giftGold); return; }
    if (!goldInField()) { const p = G.goldQ.shift(); if (!spawnGiftGold(p)) G.goldQ.unshift(p); }
}

// ---------------------------------------------------------------- الجولة
function resetRound() {
    G.round++;
    G.chickens.forEach((c, n) => world.removeChicken(n)); G.chickens.clear(); G.recent.clear();
    G.teams.forEach(t => { t.score = 0; t.golds = 0; world.setBarnCount(t.i, 0); });
    G.players.forEach(p => { p.state = 'idle'; p.carry = []; p.token++; p.buffs = {}; p.pts = 0; p.steals = 0; });
    G.goldQ = [];
    world.resetPlayers(); world.setCoop(true);
    G.closed = false; G.goldenOut = false; G.goldWarn = false; G.overtime = false; G.reported = false;
    setHints(); renderScore();
}
function showIntro() {
    G.phase = 'intro';
    const withPlayers = G.teams.filter(t => teamPlayers(t.i).length).length;
    const mins = BS.minutes + ' دقائق';
    $('#introSum').textContent = `اللاعبون: ${G.players.size} · الفرق: ${withPlayers} من ${G.teams.length} · ${mins}`;
    $('#result').classList.remove('in'); $('#intro').classList.add('in'); $('#startBtn').hidden = true;
}
// «فهمت» يسكّر الشرح بس، ويطلع زر البداية
function closeIntro() { if (G.phase !== 'intro') return; $('#intro').classList.remove('in'); $('#startBtn').hidden = false; }
function start() {
    if (G.phase !== 'intro') return;
    SFX.unlock(); SFX.music(PREF.music);
    $('#intro').classList.remove('in'); $('#startBtn').hidden = true;
    G.phase = 'play'; G.startedAt = now(); G.endAt = G.startedAt + BS.minutes * 60000; G.lastSpawn = 0;
    G.totalMs = BS.minutes * 60000; G.closeMs = CLOSE_MS;
    SFX.whistle(); banner('يلا! اجمعوا الدجاج', 'أول من يكتب رقم الدجاجة يأخذها', '', 2400);
    for (let i = 0; i < 4; i++) setTimeout(() => G.phase === 'play' && !G.closed && spawn(), i * 350);
    G.lastSpawn = now();
    renderScore();
    // هدايا وصلت قبل البداية: تشتغل الحين (بعد أول دفعة دجاج)
    setTimeout(() => { if (G.phase === 'play') G.pending.splice(0).forEach(({ p, ab }) => useGift(p, ab)); }, 1600);
}
let lastSec = -1;
function loop() {
    if (G.phase !== 'play') return;
    const n = now(), left = G.endAt - n;
    // دفعات الدجاج
    if (!G.closed && n - G.lastSpawn > 1800) {
        G.lastSpawn = n;
        const free = [...G.chickens.values()].filter(c => !c.by).length, want = chickenTarget() - free;
        for (let i = 0; i < Math.min(3, want); i++) setTimeout(() => G.phase === 'play' && !G.closed && spawn(), i * 300);
    }
    // الدجاجة الذهبية بنص الوقت
    const goldAt = G.startedAt + G.totalMs / 2;
    if (!G.goldenOut && !G.overtime && !G.closed && !G.goldWarn && goldAt - n <= 3000) {   // تنبيه قبلها بثلاث ثواني
        G.goldWarn = true; banner(GOLD_N > 1 ? 'دجاجتين ذهبيتين قادمة' : 'الدجاجة الذهبية قادمة', () => `تخرج${GOLD_N > 1 ? ' اثنتين' : ''} بعد ${Math.max(1, Math.ceil((goldAt - Date.now()) / 1000))} ثانية · قيمتها ${GOLD_PTS} دجاجات`, 'gold', Math.max(800, goldAt - n));
    }
    if (!G.goldenOut && !G.overtime && n >= goldAt) { G.goldenOut = true; if (!G.closed) {
        // بـ4 فرق تطلع دجاجتين ذهبيتين مع بعض
        const nums = []; for (let k = 0; k < GOLD_N; k++) { const num = spawn(true); if (num != null) nums.push(num); }
        SFX.gold();
        if (nums.length > 1) banner('دجاجتين ذهبيتين · ' + nums.join(' و '), `اكتبوا أرقامها قبل الجميع · كل وحدة بـ${GOLD_PTS}`, 'goldfill', 4500);
        else if (nums.length) banner('الدجاجة الذهبية · ' + nums[0], `اكتب رقمها قبل الجميع · قيمتها ${GOLD_PTS}`, 'goldfill', 4500);
    } }
    // وقت السرقة
    if (!G.closed && left <= CLOSE_MS) closeCoop();
    flushGold();
    // الشحن الخاص (الحذاء) يخلص
    G.players.forEach(p => { if (p.buffs.speedUntil && p.buffs.speedUntil <= n) { p.buffs.speedUntil = 0; world.setSpeed(p.id, 1); syncBuffs(p); } if (p.buffs.cartUntil && p.buffs.cartUntil <= n) { p.buffs.cartUntil = 0; syncBuffs(p); } });
    const sec = Math.ceil(left / 1000); if (sec !== lastSec) { lastSec = sec; if (sec <= 10 && sec > 0) SFX.tick(); renderScore(); }
    if (left <= 0) timeUp();
}
setInterval(loop, 200);
function leaders() { const max = Math.max(...G.teams.map(t => t.score)); return G.teams.filter(t => t.score === max); }
function timeUp() {
    const top = leaders();
    // كل الفرق صفر = تعادل وتنتهي (القن مقفل والحظائر فاضية، فالتمديد ما يغيّر شي)
    if (top.length > 1 && top[0].score === 0) { finish(null); return; }
    if (top.length > 1) {   // تعادل = تمديد
        G.overtime = true; G.endAt = now() + OVERTIME_MS; SFX.whistle();
        banner('تعادل!', 'تمديد 30 ثانية · ' + (G.closed ? 'السرقة بس' : 'كمّلوا الجمع'), 'gold', 3200); renderScore(); return;
    }
    finish(top[0]);
}
function finish(winner) {
    if (G.phase !== 'play') return;
    G.phase = 'over'; SFX.music(false); SFX.whistle(); setTimeout(() => SFX.win(), 500);
    G.players.forEach(p => { p.token++; p.state = 'idle'; world.stop(p.id); p.carry = []; world.setCarry(p.id, []); });   // الدجاج المحمول يختفي (ما يبقى فوق الرؤوس بشاشة الفوز)
    G.chickens.forEach((c, n) => world.sendChickenHome(n)); G.chickens.clear();
    if (winner) world.cheer(teamPlayers(winner.i).map(p => p.id));
    renderScore();
    const scores = [...G.teams].sort((a, b) => b.score - a.score).map(t => t.score);
    $('#wLab').textContent = winner ? '🏆 الفريق الفائز في لعبة "غارة الدجاج"' : '🏆 انتهت لعبة "غارة الدجاج"';
    $('#wTitle').textContent = winner ? winner.name : 'تعادل!';
    $('#wTitle').style.setProperty('--c', winner ? winner.color : '#fff');
    $('#wSub').textContent = `${scores[0]} دجاجة مقابل ${scores.slice(1).join(' مقابل ')}`;
    $('#wCards').innerHTML = winCards(winner);
    { const n = $('#wCards').children.length; $('#wCards').style.setProperty('--n', innerWidth < 700 ? Math.min(2, n) : n); }
    $('#wPts').textContent = '';
    setTimeout(() => $('#result').classList.add('in'), 1200);
    report(winner);
}
// بطاقات الفوز (تنسيق روليت الإقصاء): لاعبين الفريق الفائز مرتبين بنقاطهم، أفضل لاعب أول وعليه التاج.
// مين ياخذ بطاقة: اللي ساهم فعلاً (جاب نقاط أو سرق) من الفريق الفائز، مرتبين بالنقاط ثم السرقات،
// وأقصى 6 بطاقات بالشاشة العريضة (صف واحد) و4 بالجوال — وباقي الفريق الفائز تنكتب أسماؤهم تحت البطاقات.
// لو محد ساهم: يطلع أول لاعب بالفريق بس. بالتعادل: أفضل لاعب من كل فريق.
const CROWN = '<svg viewBox="0 0 60 40"><polygon points="6,36 4,15 15,25 30,5 45,25 56,15 54,36" stroke-width="1.5"></polygon><circle cx="6" cy="13" r="4" stroke-width="1.5"></circle><circle cx="30" cy="4" r="4.5" stroke-width="1.5"></circle><circle cx="54" cy="13" r="4" stroke-width="1.5"></circle><rect x="6" y="32" width="48" height="6" rx="1.5" stroke-width="1.5"></rect></svg>';
const byPts = (a, b) => b.pts - a.pts || b.steals - a.steals;
function winCards(winner) {
    const cap = innerWidth < 700 ? 4 : 6;
    const team = winner ? teamPlayers(winner.i).sort(byPts) : G.teams.map(t => teamPlayers(t.i).sort(byPts)[0]).filter(Boolean).sort(byPts);
    let list = (winner ? team.filter(p => p.pts || p.steals) : team).slice(0, cap);
    if (!list.length) list = team.slice(0, 1);
    const rest = winner ? team.filter(p => !list.includes(p)) : [];
    $('#wRest').textContent = rest.length ? 'ومع الفريق: ' + rest.slice(0, 12).map(p => p.name).join('، ') + (rest.length > 12 ? ` و${rest.length - 12} لاعبين ثانيين` : '') : '';
    const WC = A.winCard;
    return list.map((p, k) => {
        const t = G.teams[p.team], mvp = k === 0 && (p.pts || p.steals);
        const lines = [`${p.pts} نقطة للفريق · ${p.steals} سرقات`, mvp ? 'أفضل لاعب' : t.name, 'غارة الدجاج'];
        const me = { id: p.id, name: p.name, avatarUrl: p.avatar, winCard: p.winCard };
        if (WC && WC.canShow && WC.canShow(me)) return `<div class="wc own">${WC.renderHtml(me, lines, { pop: false })}</div>`;
        const ini = esc([...String(p.name)].filter(c => /[^\s_\d]/.test(c)).slice(0, 2).join(''));
        const k1 = mvp ? '#fbbf24' : '#a78bfa', k2 = mvp ? '#b45309' : '#6d28d9';
        return `<div class="wc" style="--k:${k1};--kd:${k2};--c:${t.color}">${mvp ? `<div class="crown">${CROWN}</div>` : ''}<div class="box"><div class="shine"></div><div class="in">
            <span class="lbl">${mvp ? 'MVP' : 'WINNER'}</span>
            <span class="av">${ini}${p.avatar ? `<img src="${esc(p.avatar)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>
            <span class="nm">${esc(p.name)}</span><span class="tm">${esc(t.name)}</span>
            <div class="ft"><b>${p.pts}</b><small>نقطة للفريق · ${p.steals} سرقات</small></div></div></div></div>`;
    }).join('');
}
// نقاط المنصة (القاعدة الثابتة بـ CLAUDE.md): كل المشاركين + لاعبين الفريق الفائز، لعبة فريقين
function report(winner) {
    if (G.reported) return; G.reported = true;
    const players = realPlayers().map(p => ({ id: p.id, name: p.name }));
    const Auth = window.AGPAuth;
    if (!players.length || !Auth || typeof Auth.reportMatchPoints !== 'function') return;
    try {
        Auth.reportMatchPoints({
            players, teamGame: true, game: 'barn-war', durationMs: now() - G.startedAt,
            winnerIds: winner ? realPlayers().filter(p => p.team === winner.i).map(p => p.id) : []
        }).then(res => { if (res && res.qualified === false) $('#wPts').textContent = 'المباراة ما تنحسب بالنقاط (أقل من 4 لاعبين أو 3 دقائق)'; }).catch(() => { });
    } catch (e) { }
}
function endNow() {
    if (G.phase !== 'play') return;
    const top = leaders();
    finish(top.length === 1 ? top[0] : null);
}
function newRound() { $('#result').classList.remove('in'); if (G.phase === 'play') { G.phase = 'over'; SFX.music(false); } resetRound(); showIntro(); }

// ---------------------------------------------------------------- الشات والهدايا
B.connect();
B.onComment(pl => {
    const name = reg.nameOf(pl.id); if (!name) return;
    const p = [...G.players.values()].find(x => x.name === name);
    command(p, pl.text);
});
B.onGift(onGift);
// حالة الاتصال بالبث
function setLive() { const on = !!B.getSavedConnection(); $('#live').classList.toggle('off', !on); $('#live span').textContent = on ? 'متصل بالبث' : 'غير متصل بالبث'; }
setLive(); addEventListener('agp:stream-ended', setLive); addEventListener('focus', setLive);

// ---------------------------------------------------------------- لوحة المضيف
const body = document.body;
function panel(open) { body.classList.toggle('panel', open); }
$('#hdrAdmin').onclick = () => { paintPrefs(); panel(true); };
// الهيدر: اللوقو (لو ما انحمل يبقى مكانه المنقّط)، والخروج بتأكيد
$('#hdrLogo').onload = () => { $('#hdrLogo').style.opacity = 1; $('#hdrPh').style.opacity = 0; $('#hdrLogoBox').style.borderColor = 'transparent'; };
if ($('#hdrLogo').complete && $('#hdrLogo').naturalWidth) $('#hdrLogo').onload();
const exitOv = $('#exitOv');
$('#hdrExit').onclick = () => { exitOv.style.display = 'grid'; };
$('#exitNo').onclick = () => { exitOv.style.display = 'none'; };
exitOv.onclick = e => { if (e.target === exitOv) exitOv.style.display = 'none'; };
$('#exitYes').onclick = () => { if (G.phase === 'play') { G.phase = 'over'; SFX.music(false); } location.href = B.libraryUrl; }; $('#panelX').onclick = () => panel(false); $('#panelBg').onclick = () => panel(false);
$('#pEnd').onclick = () => { panel(false); endNow(); };
$('#pNew').onclick = () => { panel(false); newRound(); };
function paintPrefs() {
    document.querySelectorAll('#pQuality button').forEach(b => b.classList.toggle('on', b.dataset.q === PREF.quality));
    const QN = { low: 'خفيف', mid: 'متوازن', high: 'عالي' };
    $('#pAutoLbl').textContent = PREF.quality === 'auto' && world.getQuality ? 'الحين: ' + QN[world.getQuality()] : 'حسب جهازك';
    [['#pSfx', PREF.sfx], ['#pMusic', PREF.music], ['#pHide', PREF.hideUi]].forEach(([s, v]) => { $(s).classList.toggle('on', !!v); $(s).setAttribute('aria-checked', String(!!v)); });
    $('#pVol').value = PREF.vol; $('#pVolV').textContent = PREF.vol;
    body.classList.toggle('noui', !!PREF.hideUi);
}
document.querySelectorAll('#pQuality button').forEach(b => b.onclick = () => { PREF.quality = b.dataset.q; world.setQuality(PREF.quality); savePref(); paintPrefs(); });
$('#pSfx').onclick = () => { PREF.sfx = !PREF.sfx; SFX.unlock(); SFX.apply(); savePref(); paintPrefs(); };
$('#pMusic').onclick = () => { PREF.music = !PREF.music; SFX.unlock(); SFX.apply(); SFX.music(PREF.music && G.phase === 'play'); savePref(); paintPrefs(); };
$('#pHide').onclick = () => { PREF.hideUi = !PREF.hideUi; savePref(); paintPrefs(); };
$('#pVol').oninput = e => { PREF.vol = +e.target.value; SFX.apply(); savePref(); paintPrefs(); };
paintPrefs();
$('#startBtn').onclick = start;
$('#introOk').onclick = closeIntro;
$('#again').onclick = newRound;
$('#toLobby').onclick = () => { location.href = 'lobby.html'; };
$('#toSettings').onclick = () => { location.href = 'index.html'; };
$('#toGames').onclick = () => { location.href = B.libraryUrl; };
$('#pQuit').onclick = () => { location.href = B.libraryUrl; };

// ---------------------------------------------------------------- التحكم عن بعد (js/agp-remote-control.js)
(function attachRemote() {
    const RC = A.remoteControl; if (!RC || typeof RC.attach !== 'function') return;
    RC.attach({
        game: 'barn-war', page: 'المباراة',
        status: () => G.phase === 'play' ? G.teams.map(t => t.L + ': ' + t.score).join(' — ') : G.phase === 'over' ? 'انتهت الجولة' : 'بانتظار البداية',
        commands: [
            { names: ['ابدأ', 'ابدا', 'بدء'], label: 'ابدأ اللعبة', tone: 'primary', icon: '▶', run: () => { if (G.phase !== 'intro') return { ok: false, msg: 'اللعبة بدأت' }; start(); return 'بدأت الجولة'; } },
            { names: ['انهاء', 'إنهاء'], label: 'إنهاء الآن', tone: 'danger', icon: '■', run: () => { if (G.phase !== 'play') return { ok: false, msg: 'ما فيه جولة شغّالة' }; endNow(); return 'انتهت الجولة'; } },
            { names: ['جولة جديدة', 'اعادة'], label: 'جولة جديدة', icon: '↻', run: () => { newRound(); return 'جولة جديدة'; } }
        ]
    });
}());

// ---------------------------------------------------------------- البداية
renderScore(); setHints();
setTimeout(() => { $('#loading').classList.add('done'); showIntro(); }, 600);

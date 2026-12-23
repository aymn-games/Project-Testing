/**
 * «طاق طاق طاقية» — قوانين النموذج الأولي (لاعبين آليين + أنت). ما هو مربوط بالمنصة ولا بالبث للحين.
 *
 * الجولة: لاعب واحد يدور بالطاقية والباقي جالسين ← يختار رقمين ← يحط الطاقية وراهم ← توقف الموسيقى
 *   (مدة اللف = مدة الأهزوجة؛ لو خلصت وما اختار ينقصي لحاله، والستريمر يقدر يقصيه بالزر لو مو موجود)
 *   ← الثلاثة يصطفون عند «الأمان» (الهارب على السجادة والاثنين وراه) ← عد 3 ← لفة كاملة حول الدائرة لين يرجع للأمان:
 *   - وصل «الأمان» قبل لا ينمسك: يفوز، والاثنين يطلعون.
 *   - واحد مسكه: الماسك يبقى، والمطارد الثاني والممسوك يطلعون.
 * دائرة الزون تصغر مرتين بس بالمباراة: لما يبقى ثلثين اللاعبين، ولما يبقى الثلث.
 * الركض كله من التكبيس: كل لايك يوصل من صاحبه ('stream:likeReceived') يدخل رصيده، وكل ما كبّس أسرع ركض أسرع. بدون تكبيس يمشي مشي.
 * كل سباق يطلّع اثنين. لو بقى اثنين بس: طاقية وحدة ومطارد واحد. آخر واحد هو الفائز.
 */
import { createScene, seatRadius, LANE } from './taq-scene.js';
import { createAudio, SONG } from './taq-audio.js';
import { gfxHint } from './taq-gfx.js';
import { loadCfg, saveCfg, settingsGrid, fx, toast, askExit, lobbyCard, perRow, winCard, fitWin, wideZoom, norm } from './taq-screens.js';

const TAU = Math.PI * 2, $ = (id) => document.getElementById(id), wait = (ms) => new Promise(r => setTimeout(r, ms));
export const RULES = { WALK: 3.7, SLOW: 1.7, FAST: 7.8, CATCH: 1.25, EDGE: .035, GRACE: 2.5, BEHIND: 4.4, SIDE: 1.05, WALK_IN: .8, MIN: 3 };
const GIRLS = ['نورة', 'حصة', 'موضي', 'شيخة', 'لولوة', 'دانة', 'وضحى', 'منيرة', 'هيا', 'العنود', 'سارة', 'ريم'];
const NAMES = ['سعود', 'نورة', 'فهد', 'حصة', 'راشد', 'موضي', 'جاسم', 'شيخة', 'خالد', 'لولوة', 'ناصر', 'دانة', 'مبارك', 'وضحى', 'سلطان', 'منيرة', 'عبدالله', 'هيا', 'تركي', 'العنود', 'بدر', 'سارة', 'ماجد', 'ريم'];
const ARC = (a) => ((a % TAU) + TAU) % TAU;

/** نفس الشخص بشكلين: 'tiktok:user' من البث و'user' من الإحصائيات */
const idKey = (id) => String(id == null ? '' : id).trim().toLowerCase().replace(/^tiktok:/, '').replace(/^@/, '');

/** أرجل اللاعب: التكبيس يوصل دفعات، فيدخل رصيد يتصرف خلال ثانية تقريباً ← e (0..1) = سرعة التكبيس الحالية.
 *  الآلي يحاكي مشاهد يكبّس من جواله (دفعة كل 0.3 ثانية، مثل الخادم) */
export class Legs {
    constructor(bot) { this.bot = bot; this.bank = 0; this.total = 0; this.e = 0; this.t = 0; this.rate = 4.5 + Math.random() * 4; }
    like(n) { n = Math.max(1, Math.min(60, Number(n) || 1)); this.total += n; this.bank = Math.min(20, this.bank + n); }
    step(dt) {
        if (this.bot && (this.t -= dt) < 0) { this.t += .3; const n = Math.round(this.rate * .3 * (.4 + Math.random() * 1.2)); if (n) this.like(n); }
        this.e += (1 - Math.exp(-this.bank / 7) - this.e) * Math.min(1, dt * 5); this.bank *= Math.exp(-dt); return RULES.SLOW + (RULES.FAST - RULES.SLOW) * this.e;
    }
}

/** السباق كحساب بحت (بدون رسم): مسافات بالمتر من مكان بداية الهارب. المطارد يعطى سرعة تعوّض تأخره عند البداية */
export class Race {
    constructor(dist, gaps, legs) {
        this.dist = dist; this.t = 0; this.done = null; this.run = { s: 0, legs: legs[0], v: 0 };
        this.ch = gaps.map((g, i) => { return { s: -g, v: 0, k: 1 + (g - RULES.CATCH) / dist - RULES.EDGE, legs: legs[i + 1] }; });
    }
    step(dt) {
        if (this.done) return; this.t += dt; const r = this.run; r.v = r.legs.step(dt); r.s += r.v * dt;
        if (r.s >= this.dist) { this.done = { safe: true }; return; }
        this.ch.forEach((c, i) => { c.v = c.k * c.legs.step(dt); c.s += c.v * dt; if (this.t < RULES.GRACE) c.s = Math.min(c.s, r.s - RULES.CATCH - 1.4);   // لايكات البث توصل متأخرة: محد ينمسك بأول لحظات
            if (!this.done && r.s - c.s <= RULES.CATCH) this.done = { by: i }; });
    }
}

export function boot() {
    let CFG = loadCfg(); const S = createScene($('stage'), CFG.quality), A = createAudio();
    let game = 0, roster = [], joined = 0, filling = 0, P = [], alive = [], me = null, carrier = null, run = 0, phase = 'lobby', walk = null, picks = [], need = 2, race = null, beat = 0, canPick = false, moving = [], line = null, zone = 4, shrinks = 0, kicked = false, legs = null, last = performance.now();
    const by = (id) => P.find(p => p.id === id), kid = (p) => S.kids.get(p.id), seated = () => alive.filter(p => p !== carrier);
    const say = (h, sub = '') => { $('say').textContent = h; $('sub').textContent = sub; $('cap').classList.toggle('on', !!h); };
    const who = (l) => l.slice().sort((a, b) => (b === me) - (a === me)).map(p => p.name).join(' و');
    const show = (id, v) => { $(id).hidden = !v; };

    // ---- اللاعبين باللوبي: يدخلون بكلمة الدخول من الشات (stream:commentReceived)، أو آليين للتجربة
    const cells = new Map(), pics = new Map(), pic = (p) => { if (!pics.has(p.id)) pics.set(p.id, S.portrait(p)); return pics.get(p.id); };
    function join(id, name, x = {}) {
        if (phase !== 'lobby' || roster.some(p => p.id === id)) return false; if (roster.length >= CFG.maxPlayers) { toast('اكتمل العدد'); return false; }
        const L = window.MafiaLooks, i = joined++; let look = x.look, girl = look ? !!look.girl : GIRLS.includes(name);
        if (!look) { look = L.randomLook(); look.girl = girl ? 1 : 0; look.skin = (i * 3 + 1) % 5; look.hairC = i % 3 ? 0 : 1; look.face = 0; }
        roster.push({ id, name, avatar: x.avatar || null, bot: !!x.bot, look: L.fitGender(look), seed: i * 7 + (girl ? i : 3) + (i >> 1) }); lobbyUI(); return true;
    }
    async function fill() {
        const f = ++filling; if (CFG.play) join('p0', 'أنت');
        for (const n of NAMES.slice(0, CFG.bots)) { if (roster.length >= CFG.maxPlayers) return; await wait(130); if (f !== filling || phase !== 'lobby') return; join('bot:' + n, n, { bot: true }); }
    }
    function lobbyUI() {
        const box = $('roster'), ids = new Set(roster.map(p => p.id)); for (const [id, e] of cells) if (!ids.has(id)) { e.remove(); cells.delete(id); pics.delete(id); }
        for (const p of roster) if (!cells.has(p.id)) { const e = lobbyCard(p, pic(p)); cells.set(p.id, e); box.append(e); }
        box.style.setProperty('--n', perRow()); box.hidden = !roster.length; $('lobEmpty').hidden = !!roster.length; $('lobbyCount').textContent = roster.length; $('lobbyMax').textContent = CFG.maxPlayers; $('kwWord').textContent = CFG.keyword; $('start').disabled = roster.length < RULES.MIN;
    }
    function makePlayers() {
        P = roster.map((p, i) => ({ ...p, num: i + 1 }));
        me = P.find(p => p.id === 'p0') || null; alive = P.slice(); S.reset(P, me && me.id);
    }
    function seats(now) {
        const s = seated(), n = s.length; const R = zone; S.setRadius(R, now);
        s.forEach((p, i) => { const a = (i + 1) * TAU / (n + 1), k = kid(p); p.a = a; if (now) { S.place(p.id, a, R, a + Math.PI); k.sit = k.sitTo = 1; k.speed = 0; } else moving.push({ k, a, R, sit: true }); k.act = 'idle'; k.look = 0; k.tag.userData.draw('sit'); });
    }
    function board() { $('left').textContent = alive.length; $('num').textContent = run || 1; }
    /** يوقف أي مباراة شغّالة ويفتح شاشة: setup | lobby | null (اللعب) */
    function screen(name) {
        game++; filling++; covered = false; phase = name || 'game'; A.stop(); race = legs = walk = line = null; moving = []; canPick = false; say(''); S.safeGlow(0);
        for (const i of ['hud', 'picker', 'dash', 'kick', 'bar', 'count', 'likes', 'hint', 'champ', 'champBg']) show(i, false); show('setup', name === 'setup'); show('lobby', name === 'lobby'); if (name) $(name).scrollTop = 0;
    }
    function toLobby() { screen('lobby'); roster = []; joined = 0; lobbyUI(); fill(); }
    function quit() { screen('setup'); sets.tips(); roster = []; lobbyUI(); }
    /** مكتبة الألعاب موجودة بس لما اللعبة تنفتح من الموقع نفسه */
    function library() { if (/\/games\/taq-taqiyah\//.test(location.pathname)) location.href = '../../games.html'; else { quit(); toast('مكتبة الألعاب تفتح من الموقع، وهذا ملف تجربة'); } }
    function soundUI() { $('snd').setAttribute('aria-pressed', A.muted); $('snd').textContent = A.muted ? 'الصوت مقفل' : 'الصوت شغّال'; }

    /** لايكات من البث (أو من الشاشة بالنموذج): تنحسب بس للثلاثة اللي بالسباق، من بداية العد */
    function like(id, n = 1) { if (!legs || (phase !== 'count' && phase !== 'race')) return; const key = idKey(id); for (const [p, l] of legs) if (idKey(p.id) === key) l.like(n); }
    function likesUI(build) {
        const w = $('likes'); if (build) { w.textContent = ''; for (const p of legs.keys()) { const d = document.createElement('div'), n = document.createElement('span'), b = document.createElement('b'), h = document.createElement('i'); n.textContent = p.name; h.textContent = '♥'; d.append(n, h, b); w.append(d); } }
        let i = 0; for (const l of legs.values()) { const b = w.children[i++].lastChild; if (b.textContent !== String(l.total)) b.textContent = l.total; }
    }

    let covered = false;
    async function start() {
        if (roster.length < RULES.MIN) return; A.start(); screen(null); const g = game; show('hud', true); makePlayers(); run = 0; zone = seatRadius(P.length - 1); shrinks = 0; S.clearCaps(); S.cut();
        carrier = me || P[Math.floor(Math.random() * P.length)]; seats(true); S.place(carrier.id, .2, zone + LANE, .2 + Math.PI / 2); kid(carrier).sit = 0;
        while (alive.length > 1 && g === game) await round(g);
        if (g === game) finish();
    }

    async function round(g) {
        run++; board(); need = alive.length === 2 ? 1 : 2; picks = []; race = legs = null; show('likes', false); const c = kid(carrier); c.act = 'idle'; c.sitTo = 0; c.tag.userData.draw('runner'); S.giveCaps(carrier.id, need); S.view('walk', carrier.id);
        const mine = carrier === me; walk = { on: true }; phase = 'music'; A.play('song'); seated().forEach(p => { kid(p).act = 'clap'; });
        say('طاق طاق طاقية', mine ? (need === 2 ? 'دورك! اختر رقمين تحط الطاقية وراهم' : 'دورك! باقي لاعب واحد قدامك') : carrier.name + ' يدور بالطاقية... على مين بيحطها؟');
        show('bar', true); canPick = mine; if (mine) buildPicker(); show('picker', mine); kicked = false; $('kick').textContent = 'إقصاء ' + (mine ? 'اللاعب (أنت)' : carrier.name); show('kick', true);
        // مدة اللف = مدة الأهزوجة مرة وحدة: لو خلصت وما كمّل اختياره ينقصي، أو يقصيه الستريمر بالزر قبلها
        const total = SONG.len, began = performance.now(), botAt = 5 + Math.random() * 9; let spent = 0;
        while (picks.length < need && !kicked && g === game) { await wait(60); const clock = (performance.now() - began) / 1000, st = A.songTime(); spent = st != null && clock < total + 4 ? st : clock; if (spent >= total) break; $('time').style.transform = `scaleX(${1 - spent / total})`; $('bar').classList.toggle('late', total - spent < 6); if (!mine && spent > botAt) autoPick(); }
        show('kick', false); if (g !== game) return; if (picks.length < need) { await timeUp(g); return; }
        canPick = false; await wait(mine ? 350 : 0); show('picker', false); show('bar', false);
        if (mine) say('طاق طاق طاقية', 'الحين حطها وراهم بهدوء...');

        // يحط الطاقية ورا الأول ثم الثاني، بترتيب يخلي المسافة بينهم أقل من نص الدائرة
        let [x, y] = picks.map(by); if (y && ARC(y.a - x.a) > Math.PI) [x, y] = [y, x]; const order = y ? [x, y] : [x];
        for (const p of order) { let gap = ARC(p.a - c.a); if (gap < .12) gap += TAU; const goal = c.a + gap; walk.fast = true; while (c.a < goal && g === game) await wait(16); if (g !== game) return; c.act = 'drop'; S.dropCap(carrier.id, p.a); A.sfx('drop'); setTimeout(() => { if (c.act === 'drop') c.act = 'idle'; }, 380); }
        walk.fast = false; await wait(420 + Math.random() * 750); if (g !== game) return;

        // توقف الموسيقى ← يكتشفون ← يبدأ السباق
        A.stop(); walk = null; c.speed = 0; seated().forEach(p => { const k = kid(p); k.act = 'peek'; k.look = Math.random() < .5 ? 1.1 : -1.1; }); say('وقفت الموسيقى!', 'مين اللي وراه الطاقية؟'); await wait(900); if (g !== game) return;
        const inRace = me && (mine || order.includes(me)), L = S.laneR(), slot = (i) => order.length < 2 ? 0 : i ? -RULES.SIDE : RULES.SIDE;
        order.forEach(p => { const k = kid(p); k.tag.userData.draw('chaser'); k.sitTo = 0; k.act = 'idle'; k.look = 0; }); seated().forEach(p => { if (!order.includes(p)) { kid(p).act = 'cheer'; kid(p).look = 0; } });
        // يصطفون: صاحب الطاقية على سجادة الأمان، والمطاردين وراه بنفس المسافة
        phase = 'lineup'; S.view('line', carrier.id); S.safeGlow(1); say(who(order) + (mine ? ' وراك!' : ' ورا ' + carrier.name + '!'), 'كل واحد على مكانه عند الأمان');
        const near = (a) => { const d = ARC(a + Math.PI) - Math.PI; return d; };
        line = [{ k: c, a: 0, d: L }, ...order.map((p, i) => ({ k: kid(p), a: -RULES.BEHIND / L, d: L + slot(i) }))].map(m => { const a0 = near(m.k.a), da = near(m.a - a0); return { ...m, a0, d0: m.k.d, da, t: 0, T: Math.max(1.3, Math.min(2.6, Math.abs(da) * L / 7)) }; });
        while (line.some(m => m.t < 1) && g === game) await wait(16); if (g !== game) return; await wait(250); if (g !== game) return;
        // عد 3
        phase = 'count'; legs = new Map([carrier, ...order].map(p => [p, new Legs(p.bot)])); likesUI(true); show('likes', true); show('dash', !!inRace); say('استعدوا', inRace ? (mine ? 'كبّس على الشاشة بسرعة عشان تركض وترجع للأمان!' : 'كبّس على الشاشة بسرعة عشان تركض وتمسكه!') : 'كبّسوا على البث، الأسرع بالتكبيس هو الأسرع بالركض');
        for (const n of [3, 2, 1]) { const q = $('count'); q.textContent = n; show('count', true); q.style.animation = 'none'; void q.offsetWidth; q.style.animation = ''; A.sfx('tick'); await wait(850); if (g !== game) { show('count', false); return; } } show('count', false); line = null;
        race = new Race(TAU * L, order.map(() => RULES.BEHIND), [...legs.values()]); const ch = order; Object.assign(race, { a0: 0, L, ch2: ch, side: order.map((p, i) => slot(i)) });
        A.sfx('go'); A.play('race'); phase = 'race'; S.view('race', carrier.id); say(who(order) + (mine ? (order.length > 1 ? ' يلاحقونك!' : ' يلاحقك!') : (order.length > 1 ? ' يلاحقون ' : order[0] === me ? ' تلاحق ' : ' يلاحق ') + carrier.name + '!'), inRace ? (mine ? 'كبّس بسرعة قبل لا يمسكونك!' : 'كبّس بسرعة وامسكه!') : 'كبّسوا! يوصل الأمان ولا ينمسك؟');
        while (!race.done && g === game) await wait(16); if (g !== game) return;

        // النتيجة
        const res = race.done; phase = 'result'; show('dash', false); S.safeGlow(0); A.stop(); let out, keep; const gone = (l) => who(l) + (l.length > 1 ? (l.includes(me) ? ' طلعتوا' : ' طلعوا') : l[0] === me ? ' طلعت' : ' طلع') + ' من اللعبة';
        [carrier, ...ch].forEach(p => { kid(p).speed = 0; });
        if (res.safe) { keep = carrier; out = ch; A.sfx('win'); say(mine ? 'وصلت الأمان!' : carrier.name + ' وصل الأمان!', gone(out)); }
        else { keep = ch[res.by]; out = [carrier, ...ch.filter(p => p !== keep)]; A.sfx('catch'); kid(keep).act = 'reach'; S.puff(c.g.position.x, c.g.position.z, 12, .5, 1.2); say(keep === me ? 'مسكت ' + carrier.name + '!' : mine ? keep.name + ' مسكك!' : keep.name + ' مسك ' + carrier.name + '!', gone(out)); }
        await wait(550); if (g !== game) return; kid(keep).act = 'win'; out.forEach(p => { kid(p).act = 'sad'; kid(p).mood('sad'); }); seated().forEach(p => { if (p !== keep && !out.includes(p)) kid(p).act = 'cheer'; }); await wait(1700); if (g !== game) return;
        await settle(g, out, res.safe ? null : keep, keep);
    }
    /** انتهت الأهزوجة وما اختار، أو أقصاه الستريمر: صاحب الطاقية يطلع لحاله والطاقية تروح لغيره */
    async function timeUp(g) {
        const p = carrier, k = kid(p); canPick = false; show('picker', false); show('bar', false); A.stop(); A.sfx('catch'); phase = 'result'; walk = null; k.speed = 0; k.act = 'sad'; k.mood('sad');
        seated().forEach(q => { kid(q).act = 'peek'; kid(q).tag.userData.draw('sit'); }); say(kicked ? 'إقصاء ' + (p === me ? 'اللاعب' : p.name) : 'انتهى الوقت!', (p === me ? 'طلعت من اللعبة' : p.name + ' طلع من اللعبة') + (kicked ? '' : ' لأن الأهزوجة خلصت بدون اختيار')); await wait(2100); if (g !== game) return;
        await settle(g, [p], null, null);
    }
    /** يطلّع المقصيين ويجهّز الجولة الجاية. next = صاحب الطاقية الجاي (أو null: عشوائي غير skip) */
    async function settle(g, out, next, skip) {
        race = legs = null; show('likes', false); out.forEach(p => { const k = kid(p); moving.push({ k, a: k.a, R: k.d + 6, gone: true, p }); }); alive = alive.filter(p => !out.includes(p)); S.clearCaps(); board();
        if (me && out.includes(me)) $('hint').hidden = false;
        if (alive.length < 2) { await wait(900); if (g === game) out.forEach(p => S.remove(p.id)); return; }

        // اللي مسك يصير هو صاحب الطاقية، ولو الهارب نجا يجلس ويجي غيره
        phase = 'reseat'; const rest = alive.filter(p => p !== skip); carrier = next || (me && rest.includes(me) && Math.random() < .4 ? me : rest[Math.floor(Math.random() * rest.length)]);
        say('الجولة الجاية', carrier === me ? 'الطاقية عندك' : 'الطاقية عند ' + carrier.name); S.view('walk'); alive.forEach(p => { kid(p).act = 'idle'; });
        while (shrinks < 2 && alive.length <= P.length * (2 - shrinks) / 3) { shrinks++; zone = Math.min(zone, seatRadius(seated().length)); }
        seats(false); const R = zone + LANE, k = kid(carrier); k.sitTo = 0; moving.push({ k, a: .25, R, stand: true }); await wait(2100);
        for (const m of moving.splice(0)) if (!m.gone) { S.place(m.k.p.id, m.a, m.R, m.sit ? m.a + Math.PI : m.a + Math.PI / 2); m.k.sitTo = m.sit ? 1 : 0; m.k.speed = 0; }
        for (const p of out) S.remove(p.id);
    }
    function autoPick() { const s = seated().filter(p => !picks.includes(p.id)); while (picks.length < need && s.length) { let i = Math.floor(Math.random() * s.length); const m = s.indexOf(me); if (m >= 0 && Math.random() < .3) i = m; picks.push(s.splice(i, 1)[0].id); } }
    function choose(id) { if (!canPick) return; const i = picks.indexOf(id); if (i >= 0) picks.splice(i, 1); else if (picks.length < need) picks.push(id); A.sfx('pick'); seated().forEach(p => kid(p).tag.userData.draw(picks.includes(p.id) ? 'pick' : 'sit')); document.querySelectorAll('#nums button').forEach(b => b.setAttribute('aria-pressed', picks.includes(b.dataset.id))); }
    function buildPicker() { $('ask').textContent = need === 2 ? 'اختر رقمين' : 'اختر الرقم'; const w = $('nums'); w.textContent = ''; seated().slice().sort((a, b) => a.num - b.num).forEach(p => { const b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('span'); n.textContent = p.num; s.textContent = p.name; b.append(n, s); b.dataset.id = p.id; b.setAttribute('aria-pressed', 'false'); b.onclick = () => choose(p.id); w.append(b); }); }
    function finish() { const w = alive[0], k = kid(w); phase = 'win'; moving = []; k.act = 'win'; k.sitTo = 0; k.speed = 0; k.tag.userData.draw('pick'); S.view('win', w.id); S.cut(); A.sfx('win'); A.play('walk'); S.confetti(k.g.position.x, k.g.position.z); say(w === me ? 'فزت!' : 'الفائز ' + w.name, 'آخر من بقى بالدائرة'); show('hud', false); show('hint', false); k.g.rotation.y = Math.atan2(k.g.position.x, k.g.position.z);
        // الاحتفال بالساحة شوي، وبعدها شاشة الفوز
        const g = game; setTimeout(() => { if (g !== game) return; say(''); winCard($('champCard'), w, pic(w), 'المركز الأول من ' + P.length + ' لاعبين'); show('champBg', true); show('champ', true); fitWin(); setTimeout(() => { if (g === game) covered = true; }, 400); }, 2800); }

    const turnTo = (g, y, k) => { let d = y - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); g.rotation.y += d * k; };
    function tick(now) {
        requestAnimationFrame(tick); if (document.hidden) { last = now; return; } if (S.fps && now - last < 31) return; const raw = (now - last) / 1000, dt = Math.min(.1, raw); last = now; advance(dt); if (!covered && phase !== 'setup' && phase !== 'lobby') { S.gfx.hold = !!(line || race); S.gfx.frame(raw); S.render(dt, beat); }   // شاشة كاملة فوق المشهد: ما ينرسم وراها
    }
    function advance(dt) {
        beat += dt * A.bps('walk') * (phase === 'race' ? 1.5 : 1); const sb = A.songBeat(); if (sb != null) beat = (sb - 1) / 2;   // تصفيق الجالسين على تصفيق الأهزوجة
        if (walk && carrier) { const k = kid(carrier), L = S.laneR(), v = RULES.WALK * (walk.fast ? 1.25 : 1) * Math.max(1, L / 6.5); k.speed += (v - k.speed) * Math.min(1, dt * 6); k.a += k.speed / L * dt; S.place(carrier.id, k.a, L - RULES.WALK_IN, k.a + Math.PI / 2 - .12); k.look = .5; }
        if (line) for (const m of line) {
            const u0 = m.t; m.t = Math.min(1, m.t + dt / m.T); const e = m.t * m.t * (3 - 2 * m.t), a = m.a0 + m.da * e, q = Math.min(1, m.t / .35); S.place(m.k.p.id, a, m.d0 + (m.d - m.d0) * q * q * (3 - 2 * q), null);
            const go = m.t < .93 && Math.abs(m.da) > .05; turnTo(m.k.g, a + (go && m.da < 0 ? -1 : 1) * Math.PI / 2, Math.min(1, dt * 11)); m.k.speed = u0 < 1 && m.t < 1 ? Math.max(1.2, Math.abs(m.da) * S.laneR() / m.T) : 0;
        }
        if (race) {
            if (!race.done) { race.step(dt); likesUI(); } const put = (k, s, off, v) => { const a = race.a0 + s / race.L; S.place(k.p.id, a, race.L + off, null); turnTo(k.g, a + Math.PI / 2, Math.min(1, dt * 14)); k.speed = v; if (Math.random() < dt * v * 1.4) S.puff(k.g.position.x, k.g.position.z); };
            const c = kid(carrier); c.look = 0; if (!race.done) { put(c, race.run.s, 0, race.run.v);
                race.ch.forEach((q, i) => { const k = kid(race.ch2[i]), near = Math.max(0, 1 - (race.run.s - q.s) / 3); put(k, q.s, race.side[i], q.v); k.act = near > .3 ? 'reach' : 'idle'; });
            }
        }
        if (legs && me && legs.has(me)) { if (phase === 'count') likesUI(); $('pow').style.transform = `scaleX(${phase === 'count' ? 1 - Math.exp(-legs.get(me).bank / 7) : legs.get(me).e})`; }
        for (const m of moving) {
            const k = m.k, tx = Math.sin(m.a) * m.R, tz = Math.cos(m.a) * m.R, dx = tx - k.g.position.x, dz = tz - k.g.position.z, d = Math.hypot(dx, dz), v = Math.min(m.gone ? 2.4 : 5.5, d * 5);
            if (d > .06) { k.sitTo = d > .5 ? 0 : m.sit ? 1 : 0; k.speed = v; k.g.position.x += dx / d * v * dt; k.g.position.z += dz / d * v * dt; if (d > .4) turnTo(k.g, Math.atan2(dx, dz), Math.min(1, dt * 9)); else if (!m.gone) turnTo(k.g, m.sit ? m.a + Math.PI : m.a + Math.PI / 2, Math.min(1, dt * 9)); } else { k.speed = 0; k.sitTo = m.sit ? 1 : 0; if (!m.gone) turnTo(k.g, m.sit ? m.a + Math.PI : m.a + Math.PI / 2, Math.min(1, dt * 9)); }
            if (m.gone) k.vis = Math.max(0, k.vis - dt * .55);
        }
    }

    // ---- التحكم
    // بالنموذج: الضغط على أي مكان بالشاشة = لايك منك، مثل التكبيس على شاشة البث
    const racing = () => phase === 'count' || phase === 'race', tap = () => { if (me && racing()) like(me.id, 1); };
    addEventListener('pointerdown', (e) => { if (!racing() || !me || !legs || !legs.has(me) || e.target.closest('#hud,.sexit')) return; e.preventDefault(); A.start(); tap(); });
    addEventListener('keydown', (e) => { if (e.code === 'Space' && racing()) { e.preventDefault(); if (!e.repeat) tap(); } });
    let drag = null; $('stage').addEventListener('pointerdown', (e) => { if (!racing()) drag = { x: e.clientX, y: e.clientY, m: 0 }; }); addEventListener('pointermove', (e) => { if (!drag) return; const d = e.clientX - drag.x; drag.m += Math.abs(d); drag.x = e.clientX; if (drag.m > 8) S.turn(-d * .006); });
    addEventListener('pointerup', (e) => { if (drag && drag.m < 8 && canPick) { const id = S.pick(e.clientX, e.clientY, seated().map(p => p.id)); if (id) choose(id); } drag = null; }); addEventListener('pointercancel', () => { drag = null; });
    for (const id of ['setup', 'lobby', 'champBg']) $(id).prepend(fx()); wideZoom(); addEventListener('resize', () => { wideZoom(); fitWin(); $('roster').style.setProperty('--n', perRow()); });
    const sets = settingsGrid($('grid'), CFG, { quality: (v) => gfxHint(v, S.gfx) });
    $('toLobby').onclick = () => { if (!String(sets.values.keyword).trim()) return toast('اكتب كلمة الدخول'); CFG = saveCfg(sets.values); A.mute(!CFG.sound); soundUI(); if (CFG.quality !== S.gfx.choice) S.gfx.set(CFG.quality); toLobby(); };
    $('exitBtn').onclick = () => askExit('بترجع لمكتبة الألعاب وما راح تنحفظ الإعدادات', library); $('goLive').onclick = (e) => { e.preventDefault(); toast('ربط البث يجي بعد اعتماد اللعبة'); };
    $('lobExit').onclick = () => askExit('بترجع للإعدادات واللاعبين اللي باللوبي يطلعون', quit); $('roster').onclick = (e) => { const b = e.target.closest('[data-kick]'); if (b) { roster = roster.filter(p => p.id !== b.dataset.kick); lobbyUI(); } };
    $('start').onclick = start; $('againBtn').onclick = start; $('newBtn').onclick = toLobby; $('winExit').onclick = library; $('back').onclick = () => askExit('بتنتهي المباراة وترجع للإعدادات', quit);
    $('kick').onclick = () => { if (phase === 'music' && picks.length < need) kicked = true; };
    $('snd').onclick = () => { A.start(); A.mute(!A.muted); soundUI(); };
    const AGP = window.AymanGamesPlatform; if (AGP && AGP.events) {
        AGP.events.on('stream:likeReceived', (p) => { if (p && p.id) like(p.id, p.count ?? p.likeCount ?? 1); });
        AGP.events.on('stream:commentReceived', (p) => { if (p && p.id && norm(p.text) === norm(CFG.keyword) && !(CFG.who === 'followers' && !p.isFollower)) join(String(p.id), p.name || 'لاعب', { avatar: p.avatarUrl, look: p.characterLook }); });
    }
    screen('setup'); requestAnimationFrame(tick);
    window.__taq = { S, choose, tap, like, Legs, get legs() { return legs && [...legs].map(([p, l]) => [p.id, l.total, +l.e.toFixed(2)]); }, get st() { return { phase, alive: alive.length, picks, carrier: carrier && carrier.id, me: me && alive.includes(me), run }; }, seated: () => seated().map(p => p.id), Race,
        /** للفحص: مباراة بعدد معيّن مباشرة */
        quick(n, play) { CFG = { ...CFG, maxPlayers: 24, play, bots: 0 }; toLobby(); NAMES.slice(0, n - (play ? 1 : 0)).forEach(x => join('bot:' + x, x, { bot: true })); start(); } };
}

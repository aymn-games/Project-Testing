/**
 * «طاق طاق طاقية» — القوانين. شاشة عرض للبث: كل اللاعبين يلعبون من بث الستريمر:
 *   يدخلون بكلمة الدخول، ويختارون الأرقام بالشات (chat)، ويركضون بالتكبيس (like). الكلام على الشاشة موجّه للمشاهدين وبدون تذكير أو تأنيث.
 *   للتجربة بدون بث: لاعبين آليين، و«مشاهد تجريبي» (me) يلعب من نفس الشاشة. للتجربة: ‎index.html?demo=1.
 *
 * الجولة: لاعب واحد يدور بالطاقية والباقي جالسين ← يختار رقمين (أو 3 أو 4 من الإعدادات: picks) ← يحط الطاقية وراهم ← توقف الموسيقى
 *   (مدة اللف = مدة الأهزوجة؛ لو خلصت وما اختار ينقصي لحاله، والستريمر يقدر يقصيه بالزر لو مو موجود)
 *   ← المتسابقين يصطفون عند «الأمان» (الهارب على السجادة والمطاردين وراه) ← عد 3 ← لفة كاملة حول الدائرة لين يرجع للأمان:
 *   - وصل «الأمان» قبل لا ينمسك: يفوز، والمطاردين كلهم يطلعون.
 *   - واحد مسكه: الماسك يبقى، والممسوك وباقي المطاردين يطلعون.
 * دائرة الزون تصغر مرتين بس بالمباراة: لما يبقى ثلثين اللاعبين، ولما يبقى الثلث.
 * الركض كله من التكبيس: كل لايك يوصل من صاحبه ('stream:likeReceived') يدخل رصيده، وكل ما كبّس أسرع ركض أسرع. بدون تكبيس يمشي مشي.
 * بعد كل إقصاء تطلع بطاقة بالمقصيين، والجولة الجاية تبدأ بزر «التالي»، أو لحالها لو «اللعب التلقائي» بالهيدر شغّال.
 * كل سباق يطلّع بعدد الأرقام المختارة. ولو الباقين أقل من كذا، يختار كل الجالسين (بقى اثنين: مطارد واحد). آخر واحد هو الفائز.
 */
import { createScene, seatRadius, LANE } from './taq-scene.js';
import { createAudio, SONG } from './taq-audio.js';
import { gfxHint } from './taq-gfx.js';
import { DEMO, S as SETS, norm, hints } from './taq-settings.js';

const TAU = Math.PI * 2, $ = (id) => document.getElementById(id), wait = (ms) => new Promise(r => setTimeout(r, ms));
export const RULES = { WALK: 3.7, SLOW: 1.7, FAST: 7.8, CATCH: 1.25, EDGE: .035, CROWD: .02, GRACE: 2.5, BEHIND: 4.4, WALK_IN: .8, MIN: 3 };
const GIRLS = ['نورة', 'حصة', 'موضي', 'شيخة', 'لولوة', 'دانة', 'وضحى', 'منيرة', 'هيا', 'العنود', 'سارة', 'ريم', 'مريم', 'عائشة', 'فاطمة', 'لطيفة', 'أمل', 'جواهر', 'هند', 'مشاعل'];
const NAMES = ['سعود', 'نورة', 'فهد', 'حصة', 'راشد', 'موضي', 'جاسم', 'شيخة', 'خالد', 'لولوة', 'ناصر', 'دانة', 'مبارك', 'وضحى', 'سلطان', 'منيرة', 'عبدالله', 'هيا', 'تركي', 'العنود', 'بدر', 'سارة', 'ماجد', 'ريم', 'حمد', 'مريم', 'يوسف', 'عائشة', 'علي', 'فاطمة', 'سالم', 'لطيفة', 'منصور', 'أمل', 'عمر', 'جواهر', 'صالح', 'هند', 'طلال', 'مشاعل'];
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

/** السباق كحساب بحت (بدون رسم): مسافات بالمتر من مكان بداية الهارب. المطارد يعطى سرعة تعوّض تأخره عند البداية.
 *  CROWD: مع 3 أو 4 مطاردين كل واحد أبطأ شوي، فتبقى فرصة الهارب قريبة من النص (بدونها تنزل للثلث) */
export class Race {
    constructor(dist, gaps, legs) {
        this.dist = dist; this.t = 0; this.done = null; this.run = { s: 0, legs: legs[0], v: 0 };
        this.ch = gaps.map((g, i) => { return { s: -g, v: 0, k: 1 + (g - RULES.CATCH) / dist - RULES.EDGE - Math.max(0, gaps.length - 2) * RULES.CROWD, legs: legs[i + 1] }; });
    }
    step(dt) {
        if (this.done) return; this.t += dt; const r = this.run; r.v = r.legs.step(dt); r.s += r.v * dt;
        if (r.s >= this.dist) { this.done = { safe: true }; return; }
        this.ch.forEach((c, i) => { c.v = c.k * c.legs.step(dt); c.s += c.v * dt; if (this.t < RULES.GRACE) c.s = Math.min(c.s, r.s - RULES.CATCH - 1.4);   // لايكات البث توصل متأخرة: محد ينمسك بأول لحظات
            if (!this.done && r.s - c.s <= RULES.CATCH) this.done = { by: i }; });
    }
}

export function boot() {
    let CFG = SETS.load(); const X = window.AGPScreens, S = createScene($('stage'), CFG.quality), A = createAudio();
    let game = 0, roster = [], joined = 0, filling = 0, P = [], alive = [], me = null, carrier = null, run = 0, phase = 'lobby', walk = null, picks = [], need = 2, race = null, beat = 0, canPick = false, moving = [], line = null, zone = 4, shrinks = 0, kicked = false, legs = null, last = performance.now();
    const by = (id) => P.find(p => p.id === id), kid = (p) => S.kids.get(p.id), seated = () => alive.filter(p => p !== carrier);
    /** لوحة الكلام فوق. p: اللاعب اللي عنه الكلام (تطلع صورته ورقمه جنب اسمه) */
    const say = (h, sub = '', p = null) => { $('say').textContent = h; $('sub').textContent = sub; $('cap').classList.toggle('on', !!h); const f = $('face'); f.hidden = !p; f.textContent = ''; if (p) f.append(badge(p, p === carrier ? 'run' : '')); };
    /** صورة اللاعب ومعها رقمه */
    const badge = (p, c) => { const w = document.createElement('span'), n = document.createElement('b'), src = pic(p); w.className = 'bdg ' + c; if (src) { const m = new Image(); m.src = src; m.alt = ''; w.append(m); } n.textContent = p.num; w.append(n); return w; };
    const nm = (p) => '\u2068' + p.name + '\u2069', who = (l) => l.length > 2 ? 'الأرقام ' + l.map(p => p.num).join(' و ') : l.map(nm).join(' و ');   // عزل الاتجاه: الاسم الإنجليزي ما يخربط الجملة. وفوق اثنين بالأرقام بس، عشان ما يطول السطر
    const nums = (n, one) => n === 1 ? one : n === 2 ? 'رقمين' : n + ' أرقام';
    const show = (id, v) => { $(id).hidden = !v; };

    // ---- الشاشات المعتمدة (js/agp-screens.js): الإعدادات واللوبي والفوز
    const GAME = 'طاق طاق طاقية', leave = (sub, go) => X.askExit(sub, () => { document.querySelector('.sexit .n').click(); go(); });   // نقفل النافذة أول، لأننا نبقى بنفس الصفحة
    const toast = (m) => (phase === 'setup' ? SET : LOB).toast(m);
    const saved = () => { try { const d = JSON.parse(localStorage.getItem('agp:agp-stream-connection') || 'null'); return d && d.username ? d : null; } catch (e) { return null; } };
    let ui = null; const tips = { maxPlayers: (v) => hints.maxPlayers(v, (ui ? ui.values : CFG).picks), picks: hints.picks };
    /** العدد ينكتب باليد: الشرح يتحدّث بمكانه بدون إعادة رسم الصف */
    const retip = () => { const n = SET.root.querySelector('[data-n=maxPlayers]'), h = n && n.closest('.agps-row').querySelector('.agps-hint'); if (h) h.textContent = tips.maxPlayers(SET.ui.values.maxPlayers); };
    const SET = X.mountSettings({ title: GAME, S: SETS, values: CFG, demo: DEMO, live: () => !!saved(), startLabel: 'الدخول للوبي', hint: { ...tips, quality: (v) => gfxHint(v, S.gfx) },
        change: () => { SETS.save(SET.ui.values); retip(); }, onStart: enter, onExit: () => leave('بترجع لمكتبة الألعاب', library) }); ui = SET.ui;
    const LOB = X.mountLobby({ title: GAME, keyword: CFG.keyword, max: CFG.maxPlayers, startLabel: 'ابدأ المباراة', alt: (p) => pic(p), onStart: start,
        onKick: (id) => { roster = roster.filter(p => p.id !== id); lobbyUI(); }, onExit: () => leave('بترجع للإعدادات واللاعبين اللي باللوبي يطلعون', quit) });
    const WIN = X.mountWin({ game: GAME, clear: true, onAgain: start, onNew: toLobby, onExit: library });

    // ---- اللاعبين باللوبي: يدخلون بكلمة الدخول من الشات (stream:commentReceived)، أو آليين للتجربة
    const pics = new Map(), pic = (p) => { if (!pics.has(p.id)) pics.set(p.id, S.portrait(p)); return pics.get(p.id); };
    /** لون شعر اللي ما خصّص شخصيته: أقل لون مستخدم باللوبي، فتتنوع الألوان */
    function hairFor(i) { const used = window.MafiaLooks.HAIR_C.map(() => 0); for (const p of roster) used[p.look.hairC]++; const m = Math.min(...used), L = used.map((u, j) => j).filter(j => used[j] === m); return L[i * 5 % L.length]; }
    function join(id, name, x = {}) {
        if (phase !== 'lobby' || roster.some(p => p.id === id)) return false; if (roster.length >= CFG.maxPlayers) { toast('اكتمل العدد'); return false; }
        const L = window.MafiaLooks, i = joined++; let look = x.look, girl = look ? !!look.girl : GIRLS.includes(name);
        if (!look) { look = L.randomLook(); look.girl = girl ? 1 : 0; look.skin = (i * 3 + 1) % 5; look.hairC = hairFor(i); look.face = 0; }
        roster.push({ id, name, avatar: x.avatar || null, frame: x.frame || null, winCard: x.winCard || null, bot: !!x.bot, look: L.fitGender(look), seed: i * 7 + (girl ? i : 3) + (i >> 1) }); lobbyUI(); return true;
    }
    async function fill() {
        const f = ++filling; if (!DEMO) return; if (CFG.guest) join('p0', 'مشاهد تجريبي');
        for (const n of NAMES.slice(0, CFG.bots)) { if (roster.length >= CFG.maxPlayers) return; await wait(130); if (f !== filling || phase !== 'lobby') return; join('bot:' + n, n, { bot: true }); }
    }
    function lobbyUI() {
        for (const id of [...pics.keys()]) if (!roster.some(p => p.id === id)) pics.delete(id);
        LOB.render(roster); LOB.setMax(CFG.maxPlayers); LOB.setKeyword(CFG.keyword); LOB.setStart(roster.length >= RULES.MIN);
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
        game++; filling++; phase = name || 'game'; A.stop(); race = legs = walk = line = null; moving = []; canPick = false; say(''); S.safeGlow(0);
        for (const i of ['hud', 'begin', 'picker', 'dash', 'kick', 'bar', 'count', 'likes', 'out']) show(i, false); SET.root.hidden = name !== 'setup'; LOB.show(name === 'lobby'); WIN.hide(); const r = name === 'setup' ? SET.root : LOB.root; if (name) r.scrollTop = 0;
    }
    function toLobby() { screen('lobby'); roster = []; joined = 0; lobbyUI(); fill(); }
    function quit() { screen('setup'); SET.ui.render(); roster = []; lobbyUI(); }
    /** مكتبة الألعاب موجودة بس لما اللعبة تنفتح من الموقع نفسه */
    function library() { if (/\/games\/taq-taqiyah\//.test(location.pathname)) location.href = '../../games.html'; else { quit(); toast('مكتبة الألعاب تفتح من الموقع، وهذا ملف تجربة'); } }
    /** مستوى الصوت العام (الأهزوجة والطبول والمؤثرات)، يبدأ من 40 وينحفظ على الجهاز */
    const VOL = 'taq-taqiyah:volume'; let vol = 40; try { const v = parseInt(localStorage.getItem(VOL), 10); if (v >= 0 && v <= 100) vol = v; } catch (e) { /* بدون تخزين */ }
    function setVol(v) { vol = Math.max(0, Math.min(100, v)); A.start(); A.volume(vol); if (A.muted) A.mute(false); try { localStorage.setItem(VOL, vol); } catch (e) { /* بدون تخزين */ } soundUI(); }
    function soundUI() { const off = A.muted || !vol; $('snd').setAttribute('aria-pressed', off); $('volVal').textContent = A.muted ? 0 : vol; $('volDn').disabled = !vol; $('volUp').disabled = vol > 99 && !A.muted; }

    /** اللعب التلقائي: الجولات تكمل لحالها بدون زر «التالي». ينحفظ على الجهاز */
    const AUTO = 'taq-taqiyah:auto'; let auto = false; try { auto = localStorage.getItem(AUTO) === '1'; } catch (e) { /* بدون تخزين */ }
    function setAuto(v) { auto = v; $('auto').setAttribute('aria-checked', v); try { localStorage.setItem(AUTO, v ? '1' : '0'); } catch (e) { /* بدون تخزين */ } }

    /** لايكات من البث (أو من الشاشة بالنموذج): تنحسب بس للي بالسباق، من بداية العد */
    function like(id, n = 1) { if (!legs || (phase !== 'count' && phase !== 'race')) return; const key = idKey(id); for (const [p, l] of legs) if (idKey(p.id) === key) l.like(n); }
    /** بطاقات التكبيس: لكل واحد من المتسابقين صورته ورقمه وعدد تكبيساته، والشريط تحته سرعته الحين */
    let cards = [];
    function likesUI(build) {
        if (build) { const w = $('likes'); w.textContent = ''; $('cap').classList.toggle('many', legs.size > 3); cards = [...legs].map(([p, l]) => { const d = document.createElement('div'), n = document.createElement('span'), t = document.createElement('strong'), b = document.createElement('b'), h = document.createElement('i'), s = document.createElement('u'); d.className = 'lk ' + (p === carrier ? 'run' : 'ch'); n.className = 'nm'; n.textContent = p.name; h.textContent = '♥'; b.textContent = '0'; t.append(b, h); d.append(badge(p, p === carrier ? 'run' : 'ch'), n, t, s); w.append(d); return { l, b, h, s }; }); }
        for (const c of cards) { c.s.style.transform = `scaleX(${phase === 'count' ? 1 - Math.exp(-c.l.bank / 7) : c.l.e})`; if (c.b.textContent !== String(c.l.total)) { c.b.textContent = c.l.total; if (c.h.animate) c.h.animate([{ transform: 'scale(1.5)' }, { transform: 'none' }], 200); } }
    }

    async function start() {
        if (roster.length < RULES.MIN) return; A.start(); screen(null); const g = game; show('hud', true); makePlayers(); run = 0; zone = seatRadius(P.length - 1); shrinks = 0; S.clearCaps(); S.cut();
        carrier = me || P[Math.floor(Math.random() * P.length)]; seats(true); S.place(carrier.id, 1.1, zone + LANE, 1.1 + Math.PI / 2); kid(carrier).sit = 0;
        // الساحة تفتح واللاعبين جالسين، والمباراة ما تبدأ إلا بزر «ابدأ»
        board(); S.view('ready'); phase = 'ready'; say('طاق طاق طاقية', 'عدد اللاعبين ' + P.length + '، جاهزين؟'); show('begin', true); await new Promise(ok => { $('begin').onclick = () => { A.start(); ok(); }; }); show('begin', false); if (g !== game) return; matchAt = Date.now();
        while (alive.length > 1 && g === game) await round(g);
        if (g === game) finish();
    }

    async function round(g) {
        run++; board(); need = Math.min(CFG.picks, alive.length - 1); picks = []; race = legs = null; show('likes', false); const c = kid(carrier); c.act = 'idle'; c.sitTo = 0; c.tag.userData.draw('runner'); S.giveCaps(carrier.id, need); S.view('walk', carrier.id);
        const mine = carrier === me; walk = { on: true }; phase = 'music'; A.play('song'); seated().forEach(p => { kid(p).act = 'clap'; });
        say(nm(carrier), ask(), carrier);
        show('bar', true); canPick = mine; if (mine) buildPicker(); show('picker', mine); kicked = false; $('kick').textContent = $('kick').title = 'إقصاء ' + nm(carrier); show('kick', true);
        // مدة اللف = مدة الأهزوجة مرة وحدة: لو خلصت وما كمّل اختياره ينقصي، أو يقصيه الستريمر بالزر قبلها
        const total = SONG.len, began = performance.now(), botAt = 5 + Math.random() * 9; let spent = 0;
        while (picks.length < need && !kicked && g === game) { await wait(60); const clock = (performance.now() - began) / 1000, st = A.songTime(); spent = st != null && clock < total + 4 ? st : clock; if (spent >= total) break; $('time').style.transform = `scaleX(${1 - spent / total})`; $('bar').classList.toggle('late', total - spent < 6); if (carrier.bot && spent > botAt) autoPick(); }
        show('kick', false); if (g !== game) return; if (picks.length < need) { await timeUp(g); return; }
        canPick = false; await wait(700); if (g !== game) return; show('picker', false); show('bar', false);

        // يحط الطاقية وراهم بالترتيب: الاثنين تكون المسافة بينهم أقل من نص الدائرة، والأكثر حسب طريقه بلفة وحدة
        const order = picks.map(by), ahead = (p) => { const d = ARC(p.a - c.a); return d < .12 ? d + TAU : d; };
        if (order.length > 2) order.sort((x, y) => ahead(x) - ahead(y)); else if (order[1] && ARC(order[1].a - order[0].a) > Math.PI) order.reverse();
        for (const p of order) { let gap = ARC(p.a - c.a); if (gap < .12) gap += TAU; const goal = c.a + gap; walk.fast = true; while (c.a < goal && g === game) await wait(16); if (g !== game) return; c.act = 'drop'; S.dropCap(carrier.id, p.a); A.sfx('drop'); setTimeout(() => { if (c.act === 'drop') c.act = 'idle'; }, 380); }
        walk.fast = false; await wait(420 + Math.random() * 750); if (g !== game) return;

        // توقف الموسيقى ← يكتشفون ← يبدأ السباق
        A.stop(); walk = null; c.speed = 0; seated().forEach(p => { const k = kid(p); k.act = 'peek'; k.look = Math.random() < .5 ? 1.1 : -1.1; }); say('وقفت الموسيقى!', 'مين اللي وراه الطاقية؟'); await wait(900); if (g !== game) return;
        const inRace = me && (mine || order.includes(me)), L = S.laneR(), slot = (i) => [[0], [1.05, -1.05], [1.25, 0, -1.25], [1.65, .55, -.55, -1.65]][order.length - 1][i];
        order.forEach(p => { const k = kid(p); k.tag.userData.draw('chaser'); k.sitTo = 0; k.act = 'idle'; k.look = 0; }); seated().forEach(p => { if (!order.includes(p)) { kid(p).act = 'cheer'; kid(p).look = 0; } });
        // يصطفون: صاحب الطاقية على سجادة الأمان، والمطاردين وراه بنفس المسافة
        phase = 'lineup'; S.view('line', carrier.id, [carrier, ...order].map(p => p.id)); S.safeGlow(1); say(who(order) + ' ورا ' + nm(carrier) + '!', 'كبّسوا من أول ما يبدأ العد التنازلي، ينحسب لكم وتنطلقون أسرع');
        const near = (a) => { const d = ARC(a + Math.PI) - Math.PI; return d; };
        line = [{ k: c, a: 0, d: L }, ...order.map((p, i) => ({ k: kid(p), a: -RULES.BEHIND / L, d: L + slot(i) }))].map(m => { const a0 = near(m.k.a), da = near(m.a - a0); return { ...m, a0, d0: m.k.d, da, t: 0, T: Math.max(1.3, Math.min(2.6, Math.abs(da) * L / 7)) }; });
        while (g === game && line.some(m => m.t < 1)) await wait(16); if (g !== game) return; await wait(250); if (g !== game) return;
        // عد 3
        phase = 'count'; legs = new Map([carrier, ...order].map(p => [p, new Legs(p.bot)])); likesUI(true); show('likes', true); show('dash', !!inRace); say('كبّسوا من الحين، ينحسب لكم!');
        for (const n of [3, 2, 1]) { const q = $('count'); q.textContent = n; show('count', true); q.style.animation = 'none'; void q.offsetWidth; q.style.animation = ''; A.sfx('tick'); await wait(850); if (g !== game) { show('count', false); return; } } show('count', false); line = null;
        race = new Race(TAU * L, order.map(() => RULES.BEHIND), [...legs.values()]); const ch = order; Object.assign(race, { a0: 0, L, ch2: ch, side: order.map((p, i) => slot(i)) });
        A.sfx('go'); A.play('race'); phase = 'race'; S.view('race', carrier.id, [carrier, ...order].map(p => p.id)); say('كبّسوا كبّسوا!', who(order) + ' ورا ' + nm(carrier));
        while (g === game && !race.done) await wait(16); if (g !== game) return;

        // النتيجة
        const res = race.done; phase = 'result'; S.view('hold', carrier.id, [carrier, ...ch].map(p => p.id)); show('dash', false); show('likes', false); S.safeGlow(0); A.stop(); let out, keep; const gone = (l) => 'خروج ' + who(l) + ' من اللعبة';
        [carrier, ...ch].forEach(p => { kid(p).speed = 0; });
        if (res.safe) { keep = carrier; out = ch; A.sfx('win'); say(nm(carrier) + ' بالأمان!', gone(out), carrier); }
        else { keep = ch[res.by]; out = [carrier, ...ch.filter(p => p !== keep)]; A.sfx('catch'); kid(keep).act = 'reach'; S.puff(c.g.position.x, c.g.position.z, 12, .5, 1.2); say('مسكة ' + nm(keep) + '!', gone(out), keep); }
        await wait(550); if (g !== game) return; A.sfx('sad', res.safe ? .45 : .1); kid(keep).act = 'win'; out.forEach(p => { kid(p).act = 'sad'; kid(p).mood('sad'); }); seated().forEach(p => { if (p !== keep && !out.includes(p)) kid(p).act = 'cheer'; }); await wait(1100); if (g !== game) return;
        await notice(g, out, res.safe ? 'وصول ' + nm(carrier) + ' للأمان' : 'مسكة ' + nm(keep)); if (g !== game) return;
        await settle(g, out, res.safe ? null : keep, keep);
    }
    /** انتهت الأهزوجة وما اختار، أو أقصاه الستريمر: صاحب الطاقية يطلع لحاله والطاقية تروح لغيره */
    async function timeUp(g) {
        const p = carrier, k = kid(p); canPick = false; show('picker', false); show('bar', false); A.stop(); A.sfx('catch'); A.sfx('sad', .3); phase = 'result'; walk = null; k.speed = 0; k.act = 'sad'; k.mood('sad');
        seated().forEach(q => { kid(q).act = 'peek'; kid(q).tag.userData.draw('sit'); }); say(kicked ? 'إقصاء ' + nm(p) : 'انتهى الوقت!', kicked ? 'الطاقية تنتقل للاعب ثاني' : 'خروج ' + nm(p) + ': خلصت الأهزوجة بدون اختيار ' + nums(need, 'الرقم'), p); await wait(1100); if (g !== game) return;
        await notice(g, [p], kicked ? 'بقرار من الستريمر' : 'خلصت الأهزوجة بدون اختيار ' + nums(need, 'الرقم')); if (g !== game) return;
        await settle(g, [p], null, null);
    }
    /** بطاقة الإقصاء بنص الساحة: تبقى لين زر «التالي»، أو HOLD بس لو اللعب تلقائي أو كان هذا آخر إقصاء (ما بعده جولة) */
    const HOLD = 2600;
    async function notice(g, out, why) {
        race = legs = null; say(''); const last = alive.length - out.length < 2, w = $('outs'); w.textContent = '';
        $('outH').textContent = out.length > 2 ? 'إقصاء ' + out.length + ' لاعبين' : out.length > 1 ? 'إقصاء لاعبين' : 'إقصاء لاعب'; w.className = out.length > 2 ? 'many' : ''; $('outWhy').textContent = why; $('left').textContent = alive.length - out.length;
        for (const p of out) { const d = document.createElement('div'), n = document.createElement('span'); n.textContent = p.name; d.append(badge(p, 'run'), n); w.append(d); }
        // الزر يطلع بعد شوي عشان اللي يكبّس بسرعة ما يضغطه بالغلط
        let go = false; const t0 = Date.now(), nx = $('next'); nx.style.visibility = 'hidden'; nx.onclick = () => { go = true; }; show('next', !last && !auto); show('out', true);
        while (g === game && !go) { const t = Date.now() - t0; if ((last || auto) && t >= HOLD) break; show('next', !last && !auto); if (t > 700) nx.style.visibility = ''; await wait(60); }
        if (g !== game) return; show('out', false); matchAt += Math.max(0, Date.now() - t0 - HOLD);   // انتظار الستريمر ما ينحسب من مدة اللعب بالنقاط
    }
    /** يطلّع المقصيين ويجهّز الجولة الجاية. next = صاحب الطاقية الجاي (أو null: عشوائي غير skip) */
    async function settle(g, out, next, skip) {
        race = legs = null; show('likes', false); out.forEach(p => { const k = kid(p); moving.push({ k, a: k.a, R: k.d + 6, gone: true, p }); }); alive = alive.filter(p => !out.includes(p)); S.clearCaps(); board();
        if (alive.length < 2) { await wait(900); if (g === game) out.forEach(p => S.remove(p.id)); return; }

        // اللي مسك يصير هو صاحب الطاقية، ولو الهارب نجا يجلس ويجي غيره
        phase = 'reseat'; const rest = alive.filter(p => p !== skip); carrier = next || (me && rest.includes(me) && Math.random() < .4 ? me : rest[Math.floor(Math.random() * rest.length)]);
        say('الجولة الجاية', 'الطاقية عند ' + nm(carrier), carrier); S.view('walk'); alive.forEach(p => { kid(p).act = 'idle'; });
        while (shrinks < 2 && alive.length <= P.length * (2 - shrinks) / 3) { shrinks++; zone = Math.min(zone, seatRadius(seated().length)); }
        seats(false); const R = zone + LANE, k = kid(carrier); k.sitTo = 0; moving.push({ k, a: .25, R, stand: true }); await wait(2100);
        for (const m of moving.splice(0)) if (!m.gone) { S.place(m.k.p.id, m.a, m.R, m.sit ? m.a + Math.PI : m.a + Math.PI / 2); m.k.sitTo = m.sit ? 1 : 0; m.k.speed = 0; }
        for (const p of out) S.remove(p.id);
    }
    /** السطر الموجّه لصاحب الدور */
    function ask() {
        const got = picks.map(id => by(id).num);
        return got.length >= need ? 'الاختيار: ' + got.join(' و ') : got.length ? 'وصل رقم ' + got.join(' و ') + '، باقي ' + nums(need - got.length, need > 2 ? 'رقم واحد' : 'رقم ثاني') : need === 1 ? 'اكتب الرقم ' + seated()[0].num + ' بالشات' : 'اكتب ' + nums(need) + ' من الجالسين بالشات';
    }
    function setPicks(l) { picks = l; A.sfx('pick'); seated().forEach(p => kid(p).tag.userData.draw(picks.includes(p.id) ? 'pick' : 'sit')); document.querySelectorAll('#nums button').forEach(b => b.setAttribute('aria-pressed', picks.includes(b.dataset.id))); $('sub').textContent = ask(); }
    function autoPick() { const s = seated().filter(p => !picks.includes(p.id)), l = picks.slice(); while (l.length < need && s.length) l.push(s.splice(Math.floor(Math.random() * s.length), 1)[0].id); setPicks(l); }
    function choose(id) { if (!canPick) return; if (picks.includes(id)) setPicks(picks.filter(x => x !== id)); else if (picks.length < need) setPicks([...picks, id]); }
    /** أرقام ملزوقة «36» = 3 و6: تنقسم بس إذا ما فيه لاعب موجود بهذا الرقم ولها تقسيمة وحدة صحيحة (الأولوية للي بعدد الأرقام المطلوبة).
     *  «123» والمطلوب رقمين لها أكثر من معنى فتبقى كما هي وما تنحسب، والمطلوب 3 = 1 و2 و3 */
    function unglue(n) {
        if (n.length > 8 || alive.some(p => p.num === +n)) return [n]; const on = (x) => x[0] !== '0' && seated().some(p => p.num === +x), cuts = [];
        const cut = (s, l) => { if (!s) { if (l.length > 1) cuts.push(l); return; } if (l.length < need) for (const k of [1, 2]) { const a = s.slice(0, k); if (a.length === k && on(a) && !l.includes(a)) cut(s.slice(k), [...l, a]); } }; cut(n, []);
        const full = cuts.filter(l => l.length === need), l = full.length ? full : cuts; return l.length === 1 ? l[0] : [n];
    }
    /** تعليق من الشات: كلمة الدخول باللوبي، والأرقام من صاحب الدور (مع بعض «3 5» أو ملزوقة «35» أو كل رقم بتعليق) */
    function chat(p) {
        const id = String(p.id), text = String(p.text == null ? '' : p.text);
        if (phase === 'lobby') { const k = norm(CFG.keyword), hit = k ? norm(text) === k : text.trim() === CFG.keyword; if (hit && !(CFG.who === 'followers' && !p.isFollower)) join(id, String(p.name || '').trim() || 'لاعب', { avatar: p.avatarUrl, look: p.characterLook, frame: p.frame, winCard: p.winCard }); return; }
        if (phase !== 'music' || kicked || idKey(id) !== idKey(carrier.id)) return; const l = picks.slice();
        let got = text.replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6F0).match(/\d+/g) || [];
        if (got.length === 1 && need > 1 && !l.length) got = unglue(got[0]);
        for (const n of got) { const q = seated().find(x => x.num === +n); if (q && l.length < need && !l.includes(q.id)) l.push(q.id); }
        if (l.length > picks.length) setPicks(l);
    }
    function buildPicker() { $('ask').textContent = 'تجربة: اختر ' + nums(need, 'الرقم'); const w = $('nums'); w.textContent = ''; seated().slice().sort((a, b) => a.num - b.num).forEach(p => { const b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('span'); n.textContent = p.num; s.textContent = p.name; b.append(n, s); b.dataset.id = p.id; b.setAttribute('aria-pressed', 'false'); b.onclick = () => choose(p.id); w.append(b); }); }
    function finish() { const w = alive[0], k = kid(w); phase = 'win'; moving = []; k.act = 'win'; k.sitTo = 0; k.speed = 0; k.tag.visible = false; S.view('win', w.id); S.cut(); A.sfx('win'); A.play('walk'); S.confetti(k.g.position.x, k.g.position.z); say('مبروك ' + nm(w) + '!', 'آخر من بقى بالدائرة'); k.g.rotation.y = .3;
        // الاحتفال بالساحة شوي، وبعدها شاشة الفوز الشفافة فوقها
        const g = game; setTimeout(() => { if (g !== game) return; say(''); WIN.show({ player: { id: w.id, name: w.name, avatar: w.avatar, winCard: w.winCard }, alt: pic(w), total: P.length, points: pts }); }, 3200);
        report(w);
    }

    // ---- نقاط المنصة وإحصائيات اللاعبين والستريمر: ترسل مرة وحدة بنهاية كل مباراة (القيم والشروط بـ backend/points/points-service.js)
    let matchAt = 0, pts = null;
    function report(w) {
        const g = game, auth = window.AGPAuth, real = P.filter(p => String(p.id).startsWith('tiktok:')); pts = null;   // الآليين ولاعبين الجوالات وكيك/تويتش ما لهم نقاط تيك توك
        if (DEMO || !real.length || !auth || typeof auth.reportMatchPoints !== 'function') return; pts = 'pending';
        const done = (v) => { if (g !== game) return; pts = v; if (WIN.isOpen()) WIN.setPoints(v); };
        auth.reportMatchPoints({ players: real.map(p => ({ id: p.id, name: p.name })), winnerIds: [w.id], teamGame: false, durationMs: Date.now() - matchAt }).then(r => done(X.awarded(r, [w.id])), () => done(null));
    }
    const cine = new Set(['lineup', 'count', 'race', 'win']);   // شريطين سود فوق وتحت بلقطات السباق والفوز
    const turnTo = (g, y, k) => { let d = y - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); g.rotation.y += d * k; };
    function tick(now) {
        requestAnimationFrame(tick); if (document.hidden) { last = now; return; } if (now - last < (S.fps || WIN.isOpen() ? 31 : 14)) return;   // 60 إطار بالكثير (شاشات 120 ما تحتاج أكثر)، و30 بالدرجة الضعيفة وورا شاشة الفوز
        const raw = (now - last) / 1000, dt = Math.min(.1, raw); last = now; advance(dt); $('film').classList.toggle('cine', cine.has(phase)); if (phase !== 'setup' && phase !== 'lobby') { S.gfx.hold = !!(line || race); if (!WIN.isOpen()) S.gfx.frame(raw); S.render(dt, beat); }   // الإعدادات واللوبي شاشات كاملة: ما ينرسم وراها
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
        if (legs && phase === 'count') likesUI(); if (legs && me && legs.has(me)) { $('pow').style.transform = `scaleX(${phase === 'count' ? 1 - Math.exp(-legs.get(me).bank / 7) : legs.get(me).e})`; }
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
    function enter() {
        if (!String(SET.ui.values.keyword).trim()) return toast('اكتب كلمة الدخول'); if (!live() && !DEMO) return toast('ابدأ البث على حساب تيك توك المربوط بحسابك، ونتصل تلقائياً');
        connect(); CFG = SETS.save(SET.ui.values); SET.ui.reset(CFG); A.mute(!CFG.sound); soundUI(); if (CFG.quality !== S.gfx.choice) S.gfx.set(CFG.quality); toLobby();
    }
    if (window.TAQ_DEMO) SET.root.querySelector('.agps-golive').onclick = (e) => { e.preventDefault(); toast('الاتصال بالبث من الموقع نفسه، وهذا ملف تجربة'); };
    $('back').onclick = () => leave('بتنتهي المباراة وترجع للإعدادات', quit);
    $('kick').onclick = () => { if (phase === 'music' && picks.length < need) kicked = true; };
    $('auto').onclick = () => setAuto(!auto); setAuto(auto);
    $('snd').onclick = () => { A.start(); A.mute(!A.muted); soundUI(); }; $('volDn').onclick = () => setVol(vol - 10); $('volUp').onclick = () => setVol(vol + 10); A.volume(vol); soundUI();
    const AGP = window.AymanGamesPlatform; if (AGP && AGP.events) {
        AGP.events.on('stream:likeReceived', (p) => { if (p && p.id) like(p.id, p.count ?? p.likeCount ?? 1); });
        AGP.events.on('stream:commentReceived', (p) => { if (p && p.id) chat(p); });
    }
    // ---- التحكم عن بعد (js/agp-remote-control.js): الإعدادات بنفس صفوفها، واللوبي، وأزرار المباراة من جوال المتحكم
    const RC = AGP && AGP.remoteControl; if (RC && typeof RC.attach === 'function') {
        const inGame = () => phase !== 'setup' && phase !== 'lobby', findP = (a) => { const q = RC.norm(a); return roster.find(p => RC.norm(p.name) === q) || roster.find(p => RC.norm(p.name).indexOf(q) === 0); };
        const cmd = (names, label, desc, when, run, x = {}) => ({ names, label, desc, when, run: (a) => when() ? run(a) : { ok: false, msg: 'مو وقته' }, ...x });
        const vis = (id) => { const e = $(id); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; };   // ظاهر فعلاً (هو وأبوه مو مخفيين)
        RC.attach({ game: 'taq-taqiyah', page: GAME, connect: () => { connect(); live(); },
            status: () => phase === 'setup' ? (saved() ? '🟢 متصل بالبث' : '🔴 غير متصل بالبث — الستريمر يبدأ البث ونتصل تلقائياً') : phase === 'lobby' ? 'باللوبي ' + roster.length + ' من ' + CFG.maxPlayers + ' · كلمة الدخول «' + CFG.keyword + '»' : 'باقي ' + alive.length + ' لاعب',
            commands: RC.fieldSettings(SETS, { skip: DEMO ? [] : ['bots', 'guest'], when: () => phase === 'setup', get: (k) => SET.ui.values[k], set: (k, v) => {
                if (k === 'keyword' && !String(v).trim()) return 'اكتب كلمة الدخول';
                SET.ui.reset({ ...SET.ui.values, [k]: v }); SETS.save(SET.ui.values); retip(); } }).concat([
                cmd(['ابدأ', 'ابدا', 'اللوبي'], 'الدخول للوبي', 'يحفظ الإعدادات ويفتح اللوبي', () => phase === 'setup', () => { let err = ''; const t = SET.toast; SET.toast = (m) => { err = m; t(m); }; try { enter(); } finally { SET.toast = t; } return err ? { ok: false, msg: err } : 'تم — جارٍ فتح اللوبي'; }, { tone: 'primary', icon: '▶' }),
                cmd(['ابدأ المباراة', 'بدء'], 'ابدأ المباراة', 'يبدأ بلاعبين اللوبي', () => phase === 'lobby', () => { if (roster.length < RULES.MIN) return { ok: false, msg: 'يبي ' + RULES.MIN + ' لاعبين على الأقل' }; start(); return 'بدأت المباراة'; }, { tone: 'primary', icon: '▶' }),
                cmd(['طرد', 'اطرد', 'شيل'], 'طرد لاعب', 'يشيله من اللوبي', () => phase === 'lobby' && roster.length > 0, (a) => { const p = findP(a); if (!p) return { ok: false, msg: 'ما لقيت هاللاعب' }; roster = roster.filter((x) => x !== p); lobbyUI(); return 'انطرد ' + p.name; }, { args: '<اسم>', tone: 'danger', icon: '✕', pick: () => roster.map((p) => p.name) }),
                cmd(['جاهزين', 'يلا'], 'يلا نبدأ', 'زر البداية بعد ما يجلسون', () => vis('begin'), () => { $('begin').click(); return 'بدأت الأهزوجة'; }, { tone: 'primary' }),
                cmd(['التالي'], 'التالي', 'الجولة الجاية', () => vis('next'), () => { $('next').click(); return 'التالي'; }, { tone: 'primary' }),
                cmd(['اقص', 'إقصاء'], 'إقصاء اللي ما اختار', 'نفس زر الإقصاء بالهيدر', () => vis('kick'), () => { $('kick').click(); return 'تم'; }, { tone: 'danger' }),
                { names: ['تلقائي'], args: '[تشغيل / ايقاف]', label: 'اللعب التلقائي', desc: 'الجولات تكمل لحالها بدون «التالي»', section: 'المباراة', ui: { type: 'toggle', get: () => auto }, when: inGame, run: (a) => { const v = String(a || '').trim() ? RC.parseBool(a) : !auto; if (v == null) return { ok: false, msg: 'تلقائي: تشغيل أو ايقاف' }; setAuto(v); return 'اللعب التلقائي: ' + (v ? 'تشغيل' : 'ايقاف'); } },
                { names: ['الصوت'], args: '<0–100>', label: 'مستوى الصوت', desc: 'الأهزوجة والطبول', section: 'المباراة', ui: { type: 'number', min: 0, max: 100, step: 10, get: () => (A.muted ? 0 : vol) }, when: inGame, run: (a) => { const n = RC.toInt(a); if (n == null || n < 0 || n > 100) return { ok: false, msg: 'الصوت من 0 إلى 100' }; setVol(n); return 'الصوت: ' + n; } },
                cmd(['رجوع', 'للاعدادات'], 'رجوع للإعدادات', 'يقفل اللوبي أو المباراة ويرجع للإعدادات', () => phase !== 'setup', () => { quit(); return 'رجعت للإعدادات'; }, { tone: 'danger', confirm: 'ترجع للإعدادات؟ اللاعبين يطلعون' }),
                cmd(['خروج', 'المكتبة'], 'رجوع لمكتبة الألعاب', 'يطلع من اللعبة', () => phase === 'setup', () => { setTimeout(library, 600); return 'رجوع لمكتبة الألعاب'; })
            ]) });
    }
    // ---- البث: الاتصال من صفحة اللعبة نفسها يطلّعها بـ«البثوث النشطة» ويحسب إحصائيات البث (اسمها من مسار الصفحة: GAME_NAMES بـ backend/websocket/ws-server.js)
    let linked = null, status = '';
    function connect() { const s = saved(), key = s && (s.platform || 'tiktok') + ':' + s.username; if (!s || key === linked || !AGP || !AGP.streamConnector) return; linked = key; status = ''; AGP.streamConnector.connect('tiktok', { username: s.username }); }   // الأدابتر يعرف المنصة من الاتصال المحفوظ
    function live() {
        const on = !!saved(), bad = on && linked && (status === 'error' || status === 'disconnected'), t = !on ? 'غير متصل بالبث' : bad ? 'انقطع الاتصال بالبث' : linked && status !== 'connected' ? 'جارٍ الاتصال بالبث' : 'متصل بالبث';
        $('air').hidden = DEMO; $('air').className = on && status === 'connected' ? 'on' : ''; $('air').title = t; return on;
    }
    for (const e of ['storage', 'focus', 'agp:stream-connected']) addEventListener(e, () => { if (phase !== 'setup') connect(); live(); });   // البث رجع بعد انقطاع والمباراة شغّالة: نكمل عليه
    addEventListener('agp:stream-ended', () => { linked = null; status = ''; live(); });
    if (AGP && AGP.events) AGP.events.on('stream:statusChanged', (p) => { if (p && p.platform === 'tiktok') { status = p.status; live(); } });
    live(); screen('setup'); requestAnimationFrame(tick);
    window.__taq = { S, choose, tap, like, chat, Legs, get legs() { return legs && [...legs].map(([p, l]) => [p.id, l.total, +l.e.toFixed(2)]); }, get st() { return { phase, alive: alive.length, picks, carrier: carrier && carrier.id, me: me && alive.includes(me), run }; }, seated: () => seated().map(p => p.id), Race,
        /** للفحص: مباراة بعدد معيّن مباشرة */
        quick(n, play, picks = 2) { CFG = { ...CFG, maxPlayers: 40, picks, guest: play, bots: 0 }; toLobby(); NAMES.slice(0, n - (play ? 1 : 0)).forEach(x => join('bot:' + x, x, { bot: true })); start(); $('begin').click(); } };
}

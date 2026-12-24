// «نطحة» — الأدوار والواجهة والشات والنقاط. القواعد بـ sd-rules.js، والمشهد بـ sheep-scene.js (عرض بس).
// الدورة: قرعة على لاعب ← يكتب كم غنمة يساوم ← يكتب رقم خصمه ← الاثنين يكتبون «نطح» ← الأقوى ياخذ الأغنام.
import { createScene } from './sheep-scene.js';
import { SFX } from './sd-audio.js';
import * as R from './sd-rules.js';

const $ = s => document.querySelector(s), body = document.body;
// وقت اللعبة: يوقف مع الإيقاف المؤقت (now) ومؤقّتاته تكمل من مكانها بعد الاستئناف (after)
const T = { on: false, at: 0, off: 0, set: new Set() }, now = () => (T.on ? T.at : performance.now()) - T.off;
function after(fn, ms) { const t = { fn, end: now() + ms, id: 0 }; t.arm = () => { t.id = setTimeout(() => { T.set.delete(t); fn(); }, Math.max(0, t.end - now())); }; T.set.add(t); if (!T.on) t.arm(); return t; }
function cancel(t) { if (t) { clearTimeout(t.id); T.set.delete(t); } }
const sleep = ms => new Promise(r => after(r, ms)), rnd = (a, b) => a + Math.random() * (b - a);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const P = window.SDPlatform, AGP = window.AymanGamesPlatform || {};
const BOTS = ['أبو فهد', 'سعود', 'نورة', 'ريم', 'خالد', 'مشاري', 'جود', 'تركي', 'لمى', 'فيصل', 'هيا', 'بندر', 'العنود', 'سلطان', 'مها', 'راكان'];
const SHEEP = '<svg viewBox="0 0 34 26" aria-hidden="true"><path fill="#4a2a16" d="M11 17h3v8h-3zm11 0h3v8h-3z"/><path fill="#fff" stroke="#b99e70" stroke-width="1.4" d="M12 4a5 5 0 0 1 8-1 5 5 0 0 1 8 4 5 5 0 0 1 0 9 5 5 0 0 1-8 3 5 5 0 0 1-8-1 5 5 0 0 1-3-7 5 5 0 0 1 3-7z"/><ellipse cx="7" cy="9" rx="4.6" ry="5.6" fill="#7a4526"/></svg>';
const sh = n => `<span class="sh">${SHEEP}${n}</span>`;

const G = { phase: 'loading', players: [], settings: SDSettings.load(), scene: null, bots: false, turn: null, foe: null, bet: 0, wait: null, butt: null, duels: 0, lastId: null, startedAt: 0, endAt: 0, champ: null, pts: null, ev: [], res: null };

// ---------- الواجهة
function show(...t) { body.className = body.className.split(' ').filter(c => c && !/^t-/.test(c)).concat(t.map(x => 't-' + x)).join(' '); }
const cine = on => { body.dataset.cine = on ? 1 : ''; };
function applyZoom() { const w = innerWidth, h = innerHeight; document.documentElement.style.setProperty('--z', Math.max(.62, Math.min(2.6, w < h ? Math.min(w / 430, h / 860) : Math.min(w / 1280, h / 720))).toFixed(3)); }
applyZoom();
const who = p => `<span class="who">${av(p)}<span>${esc(p.name)}</span></span>`;   // الاسم ومعه صورته، لأي نص فيه اسم لاعب
/** t: HTML (الأسماء بـ who). */
function notice(t, ms = 2400) { const e = $('#notice'); e.innerHTML = t; e.classList.add('in'); clearTimeout(notice.t); notice.t = setTimeout(() => e.classList.remove('in'), ms); }
function flash(o, ms) { $('#flash').animate([{ opacity: o }, { opacity: 0 }], { duration: ms, easing: 'ease-out' }); }
function av(p) { const alt = G.scene ? G.scene.portrait(p.id, p) || '' : '', src = p.avatar || alt; return src ? `<img class="av" src="${esc(src)}" alt="" referrerpolicy="no-referrer"${p.avatar && alt ? ` onerror="this.onerror=null;this.src='${alt}'"` : ''}>` : `<span class="av">${esc([...p.name][0] || '؟')}</span>`; }
function bar(ms) { const b = $('.tbar'); b.classList.remove('run'); if (ms) { b.style.setProperty('--ms', ms + 'ms'); void b.offsetWidth; b.classList.add('run'); } }
function log(t) { const d = new Date(); G.ev.unshift({ k: 'out', t, at: String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') }); G.ev.length = Math.min(G.ev.length, 40); }
function renderTop() {
    const A = R.alive(G.players).sort((a, b) => b.sheep - a.sheep || a.num - b.num);
    $('#topList').innerHTML = A.slice(0, 5).map(p => `<li><span class="num">${p.num}</span>${av(p)}<span class="nm">${esc(p.name)}</span>${sh(p.sheep)}</li>`).join('');
    $('#stat').hidden = $('#hPause').hidden = G.phase === 'lobby' || G.phase === 'champ'; renderStat(A.length);
}
const clock = () => { const s = Math.max(0, Math.ceil((G.endAt - now()) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function renderStat(n = R.alive(G.players).length) { const S = G.settings; $('#stat').textContent = `باقي ${n} · ` + (S.end === 'target' ? `الفوز بـ${S.target}` : S.end === 'time' ? clock() : 'النطحة ' + (G.duels + 1)); }
setInterval(() => { if (G.settings.end === 'time' && inMatch()) renderStat(); }, 500);

// ---------- اللوبي (التنسيق المعتمد: البطاقات من SDPlatform.lobbyCard)
const cells = new Map();
function toast(t, set) { const e = $('#toast'); (set ? $('#setScr') : $('#lobby')).append(e); e.textContent = t; e.classList.add('in'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('in'), 2400); }
function lobbyView(on) { G.scene.hide(on); $('#rules').classList.toggle('in', !on); }   // اللوبي يغطي الشاشة، فالمشهد ما ينرسم وراه
function renderLobby() {
    const box = $('#roster'), ids = new Set(G.players.map(p => p.id)); for (const [id, e] of cells) if (!ids.has(id)) { e.remove(); cells.delete(id); }
    for (const p of G.players) if (!cells.has(p.id)) { const e = P.lobbyCard(p, G.scene.portrait(p.id)); cells.set(p.id, e); box.appendChild(e); if (e.fit) e.fit(); }
    box.style.setProperty('--n', P.perRow()); P.alignLobby(box); $('#lobEmpty').hidden = G.players.length > 0; box.hidden = !G.players.length;
    $('#kwWord').textContent = G.settings.keyword; $('#lobbyCount').textContent = G.players.length; $('#lobbyMax').textContent = G.settings.maxPlayers;
}
const BLANK = { bot: false, avatar: null, frame: null, winCard: null, winVideo: null, look: null, character: null };
const sync = snap => G.scene.setPlayers(R.alive(G.players), snap);
/** لون شعر للي ما خصّص شخصيته: أقل لون مستخدم بين اللاعبين، فالألوان تتوزّع بالتساوي. */
function hairFor(id) {
    const n = window.MafiaLooks.HAIR_C.length, used = Array(n).fill(0); for (const p of G.players.concat(G.queue)) if (!p.look) used[p.hairC]++;
    const L = used.map((u, i) => i).filter(i => used[i] === Math.min(...used)); return L[[...String(id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % L.length];
}
/** شكل البروفايل يوصل مع كل تعليق: لو اللاعب غيّره وهو داخل يتغيّر بالمشهد على طول. */
function syncLook(id, look, character) {
    const p = G.players.concat(G.queue).find(x => x.id === id); if (!p || JSON.stringify(p.look) === JSON.stringify(look || null)) return;
    p.look = look || null; p.character = character || null; if (G.queue.includes(p)) return G.scene.relook(p); const old = G.scene.portrait(id); G.scene.relook(p); const pic = G.scene.portrait(id);
    if (old && pic) for (const im of document.querySelectorAll('img')) if (im.src === old) im.src = pic;   // صورته باللوبي وبلوحة السؤال والبطاقات
}
function renumber() { G.players.forEach((p, i) => { p.num = i + 1; }); }
function addPlayer(p) {
    if (G.phase !== 'lobby' || G.players.some(x => x.id === p.id)) return false;
    if (G.players.length >= G.settings.maxPlayers) { if (!addPlayer.full) { addPlayer.full = true; toast('اكتمل العدد'); } return false; }
    G.players.push({ ...BLANK, ...p, hairC: hairFor(p.id), num: G.players.length + 1, sheep: G.settings.startSheep });
    try { if (p.winCard && AGP.winCard) AGP.winCard.preloadFor({ name: p.name, avatarUrl: p.avatar, winCard: p.winCard }); } catch (e) { }
    sync(); renderLobby(); return true;
}
// للتجربة بس: ثلاثة لاعبين معهم إطار، واثنين منهم دخولية (بالبث تجي من حساب اللاعب)
const DEMO = { 'أبو فهد': { frame: { imageFilename: 'frame-al-ahli.png' }, entrance: { templateKey: 'storm', entranceText: 'وصل أبو فهد' } }, 'نورة': { frame: { imageFilename: 'frame-girls-kitty-hilal.png' }, entrance: { templateKey: 'notes', entranceText: 'هلا والله' } }, 'خالد': { frame: { imageFilename: 'frame-level-5.png' } } };
function addBot() { const used = new Set(G.players.map(p => p.name)), name = BOTS.find(n => !used.has(n)) || 'لاعب ' + (G.players.length + 1); const x = DEMO[name] || {}; addPlayer({ id: 'bot:' + name, name, bot: true, frame: x.frame || null }); if (x.entrance && !x.shown && AGP.entrance) { x.shown = true; AGP.entrance.preview({ id: 'bot:' + name, name, avatarUrl: G.scene.portrait('bot:' + name), ...x }); } }
function kick(id) { if (G.phase !== 'lobby') return; G.players = G.players.filter(p => p.id !== id); addPlayer.full = false; renumber(); sync(); renderLobby(); }

// ---------- إدخال لاعب جديد وقت المباراة (سويتش الهيدر): يدخل من النطحة الجاية، واللي سبق ودخل ما يرجع
G.join = false; G.queue = [];
function renderJoin() { $('#hJoin').setAttribute('aria-checked', G.join); $('#hKw').hidden = !G.join; $('#hKwWord').textContent = G.settings.keyword; }
function setJoin(on) { G.join = !!on; renderJoin(); if (on && P.demo) after(() => { if (G.join && inMatch()) { const u = new Set(G.players.concat(G.queue).map(p => p.name)), name = BOTS.find(n => !u.has(n)) || 'لاعب جديد'; joinLate({ id: 'bot:' + name + G.players.length, name, bot: true }); } }, 1500); }
function joinLate(p) {
    if (!G.join || !inMatch() || G.players.concat(G.queue).some(x => x.id === p.id)) return false;
    if (R.alive(G.players).length + G.queue.length >= G.settings.maxPlayers) { notice('اكتمل العدد'); return false; }
    p.hairC = hairFor(p.id); G.queue.push(p); notice(`${who(p)} دخل، ويلعب من النطحة الجاية`); log(`${p.name} دخل المباراة`); return true;
}
function admit() {   // بين النطحات: المنتظرين ياخذون أرقامهم وأغنامهم
    if (!G.queue.length) return; for (const p of G.queue.splice(0)) G.players.push({ ...BLANK, ...p, num: Math.max(0, ...G.players.map(x => x.num)) + 1, sheep: G.settings.startSheep }); sync(true); renderTop();
}

function openRules() {
    if (G.phase !== 'lobby') return; if (G.players.length < 2) return toast('تحتاج لاعبين اثنين على الأقل'); SFX.unlock(); const S = G.settings;
    $('#rulesList').innerHTML = [`كل لاعب يبدأ بـ${S.startSheep} ${S.startSheep > 10 ? 'غنمة' : 'أغنام'}، وله رقم فوق راسه.`, 'القرعة تختار لاعب: يكتب <b>كم غنمة</b> يساوم عليها، وبعدها <b>رقم</b> اللي يبي يتحداه.', 'الاثنين يكتبون <b>«نطح»</b>، والنطحة الأقوى تاخذ أغنام الرهان.', `يطلع اللي تخلص أغنامه، واللي ما يكتب خلال ${R.ANSWER_SEC} ثانية.`, S.end === 'target' ? `أول واحد يجمع <b>${R.sheepTxt(S.target)}</b> يفوز.` : S.end === 'time' ? `بعد <b>${S.minutes} ${S.minutes > 10 ? 'دقيقة' : 'دقائق'}</b> يفوز صاحب أكبر قطيع.` : 'آخر لاعب يبقى معه قطيع يفوز.'].map(t => `<li><span>${t}</span></li>`).join('');
    lobbyView(false);
}

// ---------- انتظار إجابة من الشات: { id صاحبها, test(نص) ← قيمة أو null } أو انتهاء الوقت ← null
function ask(id, ms, test, bot) { return new Promise(res => {
    const done = v => { if (G.wait !== w) return; G.wait = null; cancel(t); cancel(b); bar(0); res(v); }, w = G.wait = { id, test, done, until: now() + ms, ms }, t = after(() => done(null), ms); let b = 0;
    bar(ms); const p = G.players.find(x => x.id === id); if (G.bots && p && p.bot) b = after(() => done(bot()), G.fast ? 60 : rnd(1600, 3600));
}); }
function onChat(id, text) {
    if (T.on) return;   // متوقفة مؤقتاً: الكتابة ما تنحسب
    const w = G.wait; if (w && w.id === id) { const v = w.test(text); if (v != null) { SFX.ok(); w.done(v); } return; }
    if (G.butt && R.isButt(text)) G.butt(id);
}

// ---------- المباراة
async function startMatch() {
    if (G.phase !== 'lobby' || G.players.length < 2) return; closeSettings(); SFX.unlock(); G.scene.hide(false); $('#rules').classList.remove('in');
    Object.assign(G, { phase: 'draw', duels: 0, lastId: null, queue: [], startedAt: now(), endAt: now() + G.settings.minutes * 60000, ev: [] }); body.dataset.view = 'match'; sync(true); renderTop(); show('top');
    try { for (;;) {
        const f = R.finish(G.players, { end: G.settings.end, target: G.settings.target, timeUp: now() >= G.endAt }); if (f.done && !(G.queue.length && R.alive(G.players).length < 2)) return crown(f.winner);   // باقي واحد وفيه منتظرين: تكمل
        if (G.queue.length) { admit(); continue; }
        await (f.tie ? decider(f.tie) : turn());
    } } catch (e) { console.error(e); notice('صار خلل بالمباراة. اضغط «خروج» وافتح اللعبة من جديد', 9000); }
}
function setTurn(p, tag, askTxt, sub) { $('#tPic').innerHTML = av(p); $('#tName').innerHTML = `<span class="num">${p.num}</span> ${esc(p.name)}`; $('#tTag').innerHTML = tag; $('#tAsk').textContent = askTxt || ''; $('#tSub').textContent = sub || ''; }
/** ما كتب خلال 20 ثانية: يطلع من المباراة ومعه أغنامه. */
async function timeout(p) { p.sheep = 0; G.wait = null; G.phase = 'draw'; show('top'); renderTop(); SFX.out(); log(`${p.name} ما كتب وطلع`); notice(`${who(p)} ما كتب خلال ${R.ANSWER_SEC} ثانية، وطلع من المباراة`, 2600); await sleep(G.fast ? 60 : 1500); G.scene.endDuel(R.alive(G.players)); await sleep(250); }
async function turn() {
    const me = R.pickTurn(G.players, G.lastId); G.phase = 'draw'; G.turn = me; G.foe = null; G.bet = 0; G.lastId = me.id; renderTop(); show('top');
    await G.scene.draw(R.alive(G.players).map(p => p.id), me.id); SFX.pick();
    // كم يساوم؟
    G.phase = 'bet'; const max = R.maxBet(G.players, me), ms = R.ANSWER_SEC * 1000, tag = `عنده ${R.sheepTxt(me.sheep)}`;
    setTurn(me, tag, 'اكتب كم غنمة تساوم عليها', max < me.sheep ? `أكثر شي ${max}، لأن أغنى خصم عنده ${max}` : max > 1 ? `من 1 إلى ${max}` : 'ما عنده إلا وحدة، اكتب 1');
    $('#bets').innerHTML = max <= 8 ? Array.from({ length: max }, (_, i) => `<div class="bet">${i + 1}<small>${i ? i + 1 > 2 ? 'أغنام' : 'غنمتين' : 'غنمة'}</small></div>`).join('') : `<div class="bet range">1 - ${max}<small>اكتب أي رقم بينهم</small></div>`;
    show('top', 'turn', 'bet');
    const bet = await ask(me.id, ms, t => { const n = R.readNumber(t); if (n == null) return null; if (n < 1 || n > max) { notice(`الرقم لازم يكون من 1 إلى ${max}`); return null; } return n; }, () => R.autoBet(max));
    if (bet == null) return timeout(me); G.bet = bet;
    // مين يتحدى؟
    G.phase = 'rival'; const L = R.rivals(G.players, me, bet), ok = new Set(L.map(p => p.id)); let foe = L[0];
    if (L.length > 1) {
        G.scene.board(); setTurn(me, `يساوم على ${R.sheepTxt(bet)}`, 'اكتب رقم اللي تبي تتحداه', ok.size < R.alive(G.players).length - 1 ? 'الباهتين أغنامهم أقل من الرهان' : '');
        $('#board').innerHTML = R.alive(G.players).filter(p => p !== me).map(p => `<div class="rv${ok.has(p.id) ? '' : ' no'}"><span class="num">${p.num}</span>${av(p)}<div><b>${esc(p.name)}</b>${sh(p.sheep)}</div></div>`).join(''); fitBoard(); show('turn', 'rival');
        foe = await ask(me.id, ms, t => { const n = R.readNumber(t); if (n == null) return null; const p = G.players.find(x => x.num === n); if (p && ok.has(p.id)) return p; notice(p === me ? 'ما تقدر تتحدى نفسك' : p && p.sheep > 0 ? `${who(p)} عنده ${R.sheepTxt(p.sheep)} بس` : `ما فيه لاعب برقم ${n}`); return null; }, () => R.autoRival(G.players, me, bet));
        if (!foe) return timeout(me);
    }
    await duel(me, foe, bet);
}
function fitBoard() { // كل الخصوم بشاشة وحدة وبأكبر مقاس يتسع
    const n = $('#board').children.length, z = +getComputedStyle(document.documentElement).getPropertyValue('--z'), W = Math.min(innerWidth - 24, 1180 * z), H = innerHeight * (innerWidth < innerHeight ? .58 : n > 40 ? .66 : .5), g = (n > 40 ? 5 : 10) * z; let best = null;
    for (let c = innerWidth < innerHeight ? 2 : Math.min(3, n); c <= (n > 40 ? 12 : 8); c++) { const rows = Math.ceil(n / c), ch = Math.min((H - g * (rows - 1)) / rows, (W - g * (c - 1)) / c / (n > 40 ? 2.5 : 3.1), 96 * z); if (!best || ch >= best.ch) best = { c, ch }; if (c >= n) break; }
    $('#board').classList.toggle('tight', n > 40); const s = $('#board').style; s.setProperty('--cols', best.c); s.setProperty('--ch', best.ch + 'px'); s.setProperty('--gap', g + 'px'); s.setProperty('--w', Math.min(W, best.c * best.ch * 3.7 + g * (best.c - 1)) + 'px');
}
/** خلص الوقت والصدارة متعادلة: نطحة فاصلة بين اثنين من المتصدرين على غنمة. */
async function decider(tie) { const L = tie.slice().sort(() => Math.random() - .5); G.phase = 'draw'; show('top'); G.scene.board(); notice('تعادل بالصدارة! نطحة فاصلة على غنمة', 1800); await sleep(1700); await duel(L[0], L[1], 1); }

const card = (k, p) => { const e = $('#f' + k); e.className = 'fighter ' + k.toLowerCase(); e.innerHTML = `${av(p)}<div class="fi"><b><span class="num">${p.num}</span><span>${esc(p.name)}</span></b><span class="st">${R.sheepTxt(p.sheep)}</span><div class="meter"><i></i></div></div><span class="pow"></span>`; };
const st = (k, t) => { $('#f' + k + ' .st').textContent = t; };
async function duel(a, b, bet) {
    G.phase = 'intro'; G.turn = a; G.foe = b; G.bet = bet; G.res = null; card('A', a); card('B', b);
    $('#dBet').textContent = `الرهان ${R.sheepTxt(bet)} من كل واحد`; $('#dCall').textContent = 'المواجهة'; cine(true); show('duel');
    await G.scene.duelIntro(a.id, b.id, bet); cine(false);
    // الاثنين يكتبون «نطح»
    G.phase = 'butt'; $('#dCall').textContent = 'اكتبوا «نطح»'; st('A', 'ننتظر نطحته'); st('B', 'ننتظر نطحته'); show('duel', 'butt'); SFX.call();
    const pow = await butts(a, b), last2 = R.alive(G.players).length <= 2;
    if (pow.a == null && pow.b == null && !last2) {   // محد كتب: الاثنين يطلعون
        a.sheep = b.sheep = 0; G.duels++; G.phase = 'draw'; st('A', 'ما كتب وطلع'); st('B', 'ما كتب وطلع'); renderTop(); SFX.out(); log(`${a.name} و${b.name} ما كتبوا وطلعوا`); notice(`محد كتب «نطح» خلال ${R.ANSWER_SEC} ثانية، وطلع ${who(a)} و${who(b)}`, 2600); await sleep(G.fast ? 60 : 1500);
        show('top'); G.scene.endDuel(R.alive(G.players)); return sleep(250);
    }
    G.phase = 'clash'; show('duel'); $('#dCall').textContent = 'نطح!';
    const res = R.resolve(pow.a, pow.b), win = res.winner === 'a' ? a : b, lose = win === a ? b : a; G.res = { ...res, win, lose };
    if (pow.a == null) st('A', res.lazy ? 'كبشه ينطح لحاله' : 'ما كتب «نطح»'); if (pow.b == null) st('B', res.lazy ? 'كبشه ينطح لحاله' : 'ما كتب «نطح»');
    const push = .8 + (1 - Math.abs(res.a - res.b) / 100) * .6;   // كل ما تقاربت القوتين طال التلاحم
    await sleep(80); await G.scene.clash(res.winner, push, sec => count(res, sec * 1000));
    // الأغنام تروح للفايز
    const n = R.transfer(win, lose, bet), silent = pow[win === a ? 'b' : 'a'] == null && lose.sheep > 0; if (silent || res.lazy) lose.sheep = 0; G.duels++; G.scene.setSheep(win); G.scene.setSheep(lose); renderTop(); SFX.gain(); G.phase = 'result'; log(`${win.name} نطح ${lose.name} وكسب ${R.sheepTxt(n)}`);
    const out = lose.sheep <= 0;
    $('#rPic').innerHTML = av(win); $('#rName').textContent = win.name; $('#rTxt').textContent = `كسب ${R.sheepTxt(n)} وصار عنده ${win.sheep}`;
    $('#rSub').innerHTML = `قوة نطحته ${Math.max(res.a, res.b)} ضد ${Math.min(res.a, res.b)}` + (silent ? `. ${who(lose)} ما كتب «نطح» وطلع` : out ? `. ${who(lose)} خلصت أغنامه وطلع` : `. باقي عند ${who(lose)} ${R.sheepTxt(lose.sheep)}`);
    show('result', 'top'); await G.scene.payout(win.id, lose.id); if (out) SFX.out(); await next(G.fast ? 60 : 2200);
    show('top'); G.scene.endDuel(R.alive(G.players)); await sleep(200);
}
function next(ms) { return new Promise(res => { const b = $('#nextBtn'), go = () => { cancel(t); b.onclick = null; res(); }, t = after(go, ms); b.onclick = go; }); }
/** يجمع نطحات الاثنين. أول «نطح» لكل واحد هي اللي تنحسب، وقوتها تنكشف وقت التلاحم. */
function butts(a, b) { return new Promise(res => {
    $('#dTime').textContent = R.ANSWER_SEC; const pow = { a: null, b: null }, ms = R.ANSWER_SEC * 1000, end = now() + ms, L = []; G.buttEnd = end; let sec = -1;
    const fin = () => { if (!G.butt) return; G.butt = null; clearInterval(iv); L.forEach(cancel); after(() => res(pow), G.fast ? 20 : 300); };
    G.butt = id => { const k = id === a.id ? 'a' : id === b.id ? 'b' : null; if (!k || pow[k] != null) return; pow[k] = R.rollPower(k === 'a' ? pow.b : pow.a); G.scene.snort(k); const K = k.toUpperCase(); $('#f' + K).classList.add('done'); st(K, 'نطح! كبشه جاهز'); if (pow.a != null && pow.b != null) fin(); };
    const iv = setInterval(() => { const s = Math.max(0, Math.ceil((end - now()) / 1000)); if (s !== sec) { sec = s; $('#dTime').textContent = s; if (s <= 5) SFX.tabl(.5 + (5 - s) * .1); } if (now() >= end) fin(); }, 100);
    if (G.bots) for (const p of [a, b]) if (p.bot) L.push(after(() => G.butt && G.butt(p.id), G.fast ? 60 : rnd(1200, 4500)));
}); }
/** عدّاد القوة وقت التلاحم: الاثنين يصعدون سوا، والأضعف يوقف قبل. */
function count(res, ms) { const t0 = now(), A = $('#fA'), B = $('#fB'), max = Math.max(res.a, res.b); A.classList.add('count'); B.classList.add('count');
    const f = () => { const k = Math.min(1, (now() - t0) / (ms * .86)), v = Math.round(max * (1 - Math.pow(1 - k, 2))); for (const [e, x] of [[A, res.a], [B, res.b]]) { const n = Math.min(v, x); e.querySelector('.pow').textContent = n; e.querySelector('.meter i').style.transform = `scaleX(${n / 100})`; }
        if (k < 1) return requestAnimationFrame(f); A.classList.add(res.a > res.b ? 'won' : 'lose'); B.classList.add(res.b > res.a ? 'won' : 'lose'); }; f(); }

// ---------- الإعدادات داخل اللعبة: كلها على طول قبل المباراة، ووسطها خيارات الأغنام والفوز من المباراة الجاية
let setUI = null, setPaused = false;
const early = () => G.phase === 'lobby', NOW = ['quality', 'sound', 'keyword', 'maxPlayers', 'who'];   // تتطبّق حتى وسط المباراة
/** يطبّق تعديل واحد. ترجع نص الخطأ لو ما ينفع. */
function change(k, v) {
    if (k === 'keyword' && !String(v).trim()) return 'اكتب كلمة الدخول'; if (k === 'maxPlayers' && early() && v < G.players.length) return `فيه ${G.players.length} لاعب باللوبي`;
    const S = SDSettings.save({ ...(G.next || G.settings), [k]: v });
    if (early()) Object.assign(G.settings, S); else { G.next = S; for (const q of NOW) G.settings[q] = S[q]; }
    if (k === 'keyword' && window.AGPSharedPrefs) AGPSharedPrefs.bind({ keyword: 'keyword' }).save(S);
    if (k === 'quality') G.scene.gfx.set(v); if (k === 'sound') { SFX.enable(v); $('#hVol').hidden = !v; }
    if (early()) { if (k === 'startSheep') { G.players.forEach(p => { p.sheep = v; }); sync(true); } renderLobby(); if ($('#rules').classList.contains('in')) openRules(); } renderTop(); renderJoin();
}
const setOpen = () => !$('#setScr').hidden && !$('#setScr').classList.contains('out');
function openSettings() {
    if (setOpen()) return; clearTimeout(closeSettings.t); $('#setScr').classList.remove('out'); const vals = G.next || G.settings; setPaused = inMatch() && !T.on; if (setPaused) setPause(true); $('#pause').hidden = true;
    $('#setNote').textContent = early() ? 'التعديل يتطبّق على طول.' : 'المباراة متوقفة وأنت هنا. خيارات الأغنام والفوز من المباراة الجاية، والباقي على طول.';
    if (setUI) setUI.reset(vals); else setUI = P.settingsGrid($('#setGrid'), SDSettings, vals, { hint: { quality: v => AGPGfx.hint(v, G.scene.gfx) }, change(k) { const e = change(k, setUI.values[k]); if (e) toast(e, true); setUI.values = { ...(G.next || G.settings) }; if (e) setUI.render(); } });
    $('#setScr').hidden = false; $('#setScr').scrollTop = 0; $('#setX').focus({ preventScroll: true });
}
function closeSettings() { if (!setOpen()) return; $('#setScr').classList.add('out'); closeSettings.t = setTimeout(() => { $('#setScr').hidden = true; $('#setScr').classList.remove('out'); }, 260); G.scene.hide(early() && !$('#rules').classList.contains('in')); $('#pause').hidden = !T.on; if (setPaused) setPause(false); setPaused = false; $('#hSet').focus({ preventScroll: true }); }

// ---------- إيقاف مؤقت وملء الشاشة (أزرار الهيدر، أو P وF)
function setPause(on) {
    on = !!on && inMatch(); if (on === T.on) return; if (!on) { setPaused = false; closeSettings(); }
    if (on) { T.at = performance.now(); T.on = true; T.set.forEach(t => clearTimeout(t.id)); } else { T.off += performance.now() - T.at; T.on = false; T.set.forEach(t => t.arm()); }
    G.scene.pause(on); SFX.pause(on); body.classList.toggle('paused', on); $('#pause').hidden = !on; const b = $('#hPause'); b.setAttribute('aria-pressed', on); b.title = (on ? 'استئناف' : 'إيقاف مؤقت') + ' (P)'; b.setAttribute('aria-label', on ? 'استئناف' : 'إيقاف مؤقت'); if (on) $('#pzGo').focus({ preventScroll: true });
}
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
function fullscreen() {
    const d = document, e = d.documentElement, no = () => notice('المتصفح ما يسمح بملء الشاشة هنا'); if (fsEl()) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
    const f = e.requestFullscreen || e.webkitRequestFullscreen; if (!f) return no(); try { const r = f.call(e); if (r && r.catch) r.catch(no); } catch (x) { no(); }
}

// ---------- الفوز + نقاط المنصة
function renderChamp() {   // شاشة الفوز الموحّدة: الفيديو (لو عنده) ← MVP ← الفائز بحلقته، أو بطاقة فوزه من المتجر ← الأزرار
    const p = G.champ; if (!p) return; const W = AGP.winCard, own = { name: p.name, avatarUrl: p.avatar || G.scene.portrait(p.id), winCard: p.winCard }, w = G.pts === 'pending', n = typeof G.pts === 'number', box = $('#champCard'), who = p.id + G.duels;
    const line = w ? 'جارٍ احتساب النقاط' : n ? `+${G.pts} نقطة` : G.pts ? `النقاط للمباراة اللي فيها ${G.pts.minPlayers} لاعبين وتطول ${G.pts.minMinutes} دقائق على الأقل` : 'النقاط للحسابات الموثّقة في الموقع', card = W && p.winCard && W.canShow(own), html = card ? W.renderHtml(own, [line, `المركز الأول من ${G.players.length} لاعب`, 'نطحة'], { pop: false }) : `<b${n ? ' class="num"' : ''}>${w ? '…' : n ? line : '—'}</b><span class="ws-dot">·</span>${w || !n ? line : 'تظهر في بروفايلك'}`;
    if (box.dataset.who === who) { box.querySelector(card ? '.ws-own' : '.ws-pts').innerHTML = html; return; } box.dataset.who = who;   // النقاط وصلت بعد الظهور: تتحدّث بدون إعادة الحركة
    const alt = G.scene.portrait(p.id) || '', src = p.avatar || alt, ini = [...p.name].filter(c => /[^\s_\d]/.test(c)).slice(0, 2).join('');
    box.innerHTML = card ? `<div class="ws-own">${html}</div>` : `<div class="ws-ring pop"><div class="ws-seal"><span class="ws-av"><span class="ws-av-in">${esc(ini)}${src ? `<img src="${esc(src)}" alt="" referrerpolicy="no-referrer">` : ''}</span></span><span class="ws-rank" dir="ltr">#1</span></div><b class="ws-name">${esc(p.name)}</b><div class="ws-pts">${html}</div></div>`;
    const im = box.querySelector('.ws-av img'); if (im) im.onerror = () => { if (p.avatar && alt && im.src !== alt) im.src = alt; else im.remove(); };
}
/** الشاشة القصيرة: بطاقة الفوز أو الحلقة تصغر بقد الزايد، فالأزرار تبقى باينة بدون سكرول. */
function fitWin() {
    const o = $('#champ'), c = o.querySelector('.ws-own'), r = o.querySelector('.ws-ring'); if (o.hidden) return; if (c) c.style.width = ''; if (r) r.style.removeProperty('--seal');
    const x = o.scrollHeight - o.clientHeight; if (x <= 0) return; if (c) c.style.width = Math.max(96, Math.floor(c.offsetWidth * (1 - (x + 2) / c.offsetHeight))) + 'px'; else if (r) r.style.setProperty('--seal', Math.max(110, r.firstChild.offsetWidth - x - 2) + 'px');
}
function winVideo(p) {   // يحاول بالصوت، ولو منعه المتصفح يكمل بدون صوت
    const b = $('#wsVid'); b.textContent = ''; b.hidden = !(p && p.winVideo); if (b.hidden) return; const v = document.createElement('video'); v.loop = v.playsInline = true; v.src = p.winVideo; v.onerror = () => { b.hidden = true; fitWin(); }; b.append(v);
    const r = v.play(); if (r && r.catch) r.catch(() => { v.muted = true; v.play().catch(() => { }); });
}
function crown(p) {
    G.phase = 'champ'; G.champ = p; G.pts = null; show(); cine(false); renderTop(); body.dataset.view = 'champ'; G.scene.champion(p.id); SFX.champ(); log(`${p.name} فاز بالمباراة`);
    const real = G.players.filter(x => String(x.id).startsWith('tiktok:')), A = window.AGPAuth;
    if (real.length && A && typeof A.reportMatchPoints === 'function') { G.pts = 'pending'; const set = v => { if (G.champ === p) { G.pts = v; if (!$('#champ').hidden) renderChamp(); } };
        try { A.reportMatchPoints({ players: real.map(x => ({ id: x.id, name: x.name })), winnerIds: [p.id], teamGame: false, durationMs: Math.round(now() - G.startedAt) }).then(r => { const u = String(p.id).slice(7), w = r && r.success && Array.isArray(r.awarded) ? r.awarded.find(a => a.tiktokUsername === u) : null; set(w ? w.added : r && r.qualified === false ? r : null); }, () => set(null)); } catch (e) { G.pts = null; } }
    setTimeout(() => { if (G.champ !== p) return; $('#champCard').dataset.who = ''; $('#champ').hidden = $('#champBg').hidden = false; after(() => { if (G.champ === p) G.scene.hide(true); }, 350); $('#champ').scrollTop = 0; renderChamp(); winVideo(p); fitWin(); }, G.fast ? 50 : 1000);
}
function toLobby(keep) {
    if (G.phase !== 'champ') return; $('#champ').hidden = $('#champBg').hidden = true; winVideo(null); G.champ = null; if (G.next) { Object.assign(G.settings, G.next); G.next = null; } G.scene.clearChampion(); G.phase = 'lobby'; body.dataset.view = 'lobby'; show(); addPlayer.full = false; renderTop();
    G.players = keep ? G.players.concat(G.queue.map(p => ({ ...BLANK, ...p }))) : []; G.queue = []; G.players.forEach(p => { p.sheep = G.settings.startSheep; }); renumber(); sync(true); G.scene.lobby(); if (!keep && P.demo) for (let i = 0; i < 8; i++) addBot(); renderLobby(); lobbyView(true);
}

// ---------- الشات
const vidOf = c => { let v = c.winVideo || c.winVideoUrl || null; if (v && typeof v === 'object') v = v.url || v.src; return typeof v === 'string' && v ? v : null; };   // فيديو الفوز من حساب اللاعب
function hookStream() {
    P.connect();
    P.onComment(c => { const id = String(c.id), name = c.name || c.nickname || 'لاعب', t = R.norm(c.text);
        if (c.characterLook !== undefined) syncLook(id, c.characterLook, c.character);
        const ok = t === R.norm(G.settings.keyword) && !(G.settings.who === 'followers' && !c.isFollower), lob = G.phase === 'lobby';
        if (!lob && !(ok && G.join && !G.players.some(p => p.id === id))) return onChat(id, c.text); if (!ok) return;
        if ((lob ? addPlayer : joinLate)({ id, name, avatar: c.avatarUrl || null, frame: c.frame || null, winCard: c.winCard || null, winVideo: vidOf(c), look: c.characterLook || null, character: c.character || null }) && AGP.entrance) AGP.entrance.play({ ...c, name, avatarUrl: c.avatarUrl || G.scene.portrait(id, G.queue.find(p => p.id === id)) }, { rejoin: true }); });
    P.onStatus(s => $('#live').classList.toggle('on', s === 'connected'));
}

// ---------- التشغيل
const leave = t => P.askExit(t, () => { location.href = P.libraryUrl; });
(async function boot() {
    // اللوبي يطلع على طول، والمشهد يتحمّل وراه؛ زر البداية يفتح لما يجهز
    $('#lobby').prepend(P.fx()); $('#champBg').append(P.fx()); $('#kwWord').textContent = G.settings.keyword; $('#lobbyMax').textContent = G.settings.maxPlayers; $('#roster').hidden = true; $('#lobExit').onclick = () => leave('بترجع لمكتبة الألعاب واللاعبين اللي باللوبي يطلعون');
    try { G.scene = await createScene($('#stage'), { quality: G.settings.quality, emit(e, x, y) {
        if (e === 'bleat') SFX.bleat(x, y === 'b'); else if (SFX[e]) SFX[e](x);
        if (e === 'impact') flash(.9, 260); else if (e === 'blow') flash(.55, 200); else if (e === 'charge') cine(true); else if (e === 'cheer') cine(false);
    } }); } catch (e) { console.error(e); }
    if (!G.scene) { $('#fallback').hidden = false; return; }
    G.phase = 'lobby'; body.dataset.view = 'lobby'; G.bots = P.demo; SFX.enable(G.settings.sound); $('#hVol').hidden = !G.settings.sound; $('#startBtn').disabled = false;
    if (P.demo) { $('#demo').hidden = false; for (let i = 0; i < 8; i++) addBot(); } renderLobby(); lobbyView(true);
    $('#roster').onclick = e => { const b = e.target.closest('[data-kick]'); if (b) kick(b.dataset.kick); };
    $('#startBtn').onclick = openRules; $('#rulesGo').onclick = startMatch; $('#rules').onclick = e => { if (e.target.id === 'rules') lobbyView(true); }; $('#newBtn').onclick = () => toLobby(false); $('#againBtn').onclick = () => { toLobby(true); openRules(); }; $('#exitBtn').onclick = () => { location.href = P.libraryUrl; };
    $('#botsTgl').onchange = e => { G.bots = e.target.checked; };
    $('#demo').onsubmit = e => { e.preventDefault(); const i = $('#demoIn'), v = i.value.trim(); i.value = ''; if (!v) return; if (G.wait) onChat(G.wait.id, v); else if (G.butt && R.isButt(v)) { const id = $('#fA').classList.contains('done') ? G.foe.id : G.turn.id; onChat(id, v); } };
    $('#hSet').onclick = () => setOpen() ? closeSettings() : openSettings(); $('#setX').onclick = $('#setBg').onclick = closeSettings; $('#hExit').onclick = () => leave('بتنتهي المباراة وترجع لمكتبة الألعاب'); $('#hJoin').onclick = () => setJoin(!G.join); renderJoin();
    const paint = () => { const v = SFX.volume; $('#volVal').textContent = Math.round(v * 100) + '%'; $('#hVol').classList.toggle('muted', !v); $('#volDown').disabled = v <= 0; $('#volUp').disabled = v >= 1; };
    $('#volUp').onclick = () => { SFX.volume += .1; SFX.unlock(); paint(); SFX.tick(); }; $('#volDown').onclick = () => { SFX.volume -= .1; paint(); SFX.tick(); }; $('#volMute').onclick = () => { SFX.toggle(); SFX.unlock(); paint(); }; paint();
    addEventListener('resize', () => { applyZoom(); fitWin(); if (G.phase === 'lobby') renderLobby(); if (G.phase === 'rival') fitBoard(); }); addEventListener('pointerdown', () => SFX.unlock(), { once: true });
    $('#hPause').onclick = () => setPause(!T.on); $('#pzGo').onclick = () => setPause(false); $('#hFull').onclick = fullscreen;
    for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => { const on = !!fsEl(); $('#hFull').setAttribute('aria-pressed', on); $('#hFull').setAttribute('aria-label', on ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'); });
    addEventListener('keydown', e => { if (setOpen()) { if (e.key === 'Escape') closeSettings(); return; } if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA/.test(e.target.tagName)) return; if (e.code === 'KeyP') setPause(!T.on); else if (e.code === 'KeyF') fullscreen(); });
    window.__sheep = G; hookStream(); attachRemote();
}());
const inMatch = () => !['lobby', 'champ', 'loading'].includes(G.phase);

// ---------- التحكم عن بعد (js/agp-remote-control.js)
function attachRemote() {
    const RC = AGP.remoteControl; if (!RC || typeof RC.attach !== 'function') return; const PH = { draw: 'القرعة', bet: 'كم يساوم؟', rival: 'مين يتحدى؟', intro: 'المواجهة', butt: 'اكتبوا «نطح»', clash: 'النطحة', result: 'النتيجة', champ: 'الفائز' };
    const showing = () => !T.on && G.phase === 'result' && !!$('#nextBtn').onclick;
    function board() {
        if (G.phase === 'lobby' || G.phase === 'loading') return null; const c = G.champ, tm = now(), r = G.res, A = G.turn, B = G.foe, d = !c && A && B;
        return { kind: 'duels', phaseName: 'النطحة ' + (G.duels + (G.phase === 'result' || c ? 0 : 1)) + ' · ' + (T.on ? 'متوقفة مؤقتاً' : PH[G.phase] || ''), chip: c ? 'over' : 'live', strip: false,
            timer: G.wait ? { left: Math.max(0, G.wait.until - tm), total: G.wait.ms } : G.butt ? { left: Math.max(0, G.buttEnd - tm), total: R.ANSWER_SEC * 1000 } : null,
            players: G.players.map(p => ({ n: p.name, img: p.avatar || '', out: p.sheep <= 0, badge: p.sheep > 0 ? '🐑 ' + p.sheep : 'طلع' })), events: G.ev.slice(0, 30),
            cover: c ? { icon: '🏆', title: c.name, sub: 'جمع ' + R.sheepTxt(c.sheep) } : G.phase === 'bet' ? { icon: '🐑', title: A.name, sub: 'يختار كم غنمة يساوم عليها' } : G.phase === 'rival' ? { icon: '🐏', title: A.name, sub: 'يختار خصمه على ' + R.sheepTxt(G.bet) } : null,
            main: T.on ? { cmd: 'استئناف', label: 'استئناف', icon: 'play' } : showing() ? { cmd: 'التالي', label: 'التالي', icon: 'play' } : c ? { cmd: 'اعادة', label: 'إعادة بنفس اللاعبين', icon: 'play' } : null, exit: c ? null : 'انهاء',
            data: { duels: d ? [{ sides: [[A, '#c4202b', 'a'], [B, '#1c6fb5', 'b']].map(([p, col, k]) => ({ n: p.name, c: col, out: G.phase === 'result' && r && r.lose === p, sub: G.phase === 'result' && r ? 'القوة ' + r[k] : R.sheepTxt(p.sheep) })), done: G.phase === 'result', w: G.phase === 'result' && r ? (r.win === A ? 0 : 1) : null }] : [], note: PH[G.phase] || '' } };
    }
    const cmd = (names, label, desc, when, run, x = {}) => ({ names, label, desc, when, run: a => when() ? run(a) : { ok: false, msg: 'مو وقته' }, ...x });
    RC.attach({ game: 'sheep-duel', page: 'نطحة', connect: P.connect, board, status: () => G.phase === 'lobby' ? `باللوبي ${G.players.length} من ${G.settings.maxPlayers} · كلمة الدخول «${G.settings.keyword}»` : '', commands: [
        cmd(['ابدأ', 'ابدا', 'ابدأ المباراة'], 'ابدأ المباراة', 'تبدأ القرعة بلاعبين اللوبي', () => G.phase === 'lobby', () => { if (G.players.length < 2) return { ok: false, msg: 'يبي لاعبين على الأقل' }; startMatch(); return 'بدأت المباراة'; }, { tone: 'primary', icon: '▶' }),
        cmd(['طرد', 'اطرد', 'شيل'], 'طرد لاعب', 'يشيله من اللوبي', () => G.phase === 'lobby' && G.players.length > 0, a => { const q = RC.norm(a), p = G.players.find(x => RC.norm(x.name) === q) || G.players.find(x => RC.norm(x.name).indexOf(q) === 0); if (!p) return { ok: false, msg: 'ما لقيت هاللاعب' }; kick(p.id); return 'انطرد ' + p.name; }, { args: '<اسم>', tone: 'danger', pick: () => G.players.map(p => p.name) }),
        cmd(['التالي'], 'التالي', 'القرعة الجاية', showing, () => { $('#nextBtn').onclick(); return 'التالي'; }, { tone: 'primary' }),
        { names: ['ايقاف', 'استئناف'], get label() { return T.on ? 'استئناف' : 'إيقاف مؤقت'; }, desc: 'يوقف الوقت والمشهد ويكمل من مكانه', when: inMatch, run: () => { if (!inMatch()) return { ok: false, msg: 'مو وقته' }; setPause(!T.on); return T.on ? 'توقفت اللعبة' : 'رجعت اللعبة'; } },
        cmd(['اعادة', 'إعادة'], 'إعادة بنفس اللاعبين', 'نفس اللاعبين من جديد', () => G.phase === 'champ', () => { toLobby(true); startMatch(); return 'إعادة بنفس اللاعبين'; }, { tone: 'primary' }),
        cmd(['جديدة', 'مباراة جديدة'], 'مباراة جديدة', 'لوبي فاضي من جديد', () => G.phase === 'champ', () => { toLobby(false); return 'مباراة جديدة'; }),
        { names: ['دخول', 'ادخال'], args: '[تشغيل / ايقاف]', label: 'إدخال لاعب جديد', desc: 'أي لاعب جديد يكتب كلمة الدخول يدخل المباراة', section: 'المباراة', ui: { type: 'toggle', get: () => G.join }, when: inMatch, run: a => { const v = String(a || '').trim() ? RC.parseBool(a) : !G.join; if (v == null) return { ok: false, msg: 'دخول: تشغيل أو ايقاف' }; setJoin(v); return v ? 'إدخال لاعب جديد مفتوح — كلمة الدخول: ' + G.settings.keyword : 'إدخال لاعب جديد مقفول'; } },
        cmd(['انهاء', 'خروج'], 'إنهاء المباراة', 'يطلع لمكتبة الألعاب', inMatch, () => { setTimeout(() => { location.href = P.libraryUrl; }, 600); return 'خروج من المباراة'; }, { tone: 'danger', confirm: 'تنهي المباراة وتطلع؟' })
    ].concat(RC.fieldSettings(SDSettings, { when: k => NOW.includes(k) || early(), get: k => G.settings[k], set(k, v) { const e = change(k, v); if (!e && setUI) setUI.reset(G.next || G.settings); return e;
    } })) });
}

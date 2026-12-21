/**
 * «أنا الذيب باكلكم» — نموذج تجربة: منطق الجولة وتسلسل المشاهد والواجهة.
 * اللاعبين هنا وهميين (ومعهم «أنت»). للربط بالبث لاحقاً تكفي دالتين:
 *   WolfGame.pick(playerId, رقم اللون 1-10)   ← تعليق اللاعب وقت الاختيار
 *   WolfGame.like(playerId, عدد)              ← تكبيس (لايكات) اللاعب وقت المطاردة
 */
import { createStage, COLORS, R, LAP, clamp } from './wolf-scene.js';
import { createAudio, LINES, BEAT, BAR } from './wolf-audio.js';

const $ = s => document.querySelector(s), el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), pickOf = a => a[Math.random() * a.length | 0], shuffle = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(v => v[1]);
const NAMES = ['سارة', 'فهد', 'نورة', 'خالد', 'ريم', 'سلطان', 'لمى', 'تركي', 'هيا', 'بدر', 'جود', 'ماجد', 'دانة', 'راكان', 'شهد', 'نايف', 'غلا', 'مشاري', 'وعد', 'سعود', 'ليان', 'عمر', 'رغد'];
const CFG = Object.assign({ pick: 15, level: 1, me: true, demo: true, keyword: 'ذيب', max: 24 }, (() => { try { return JSON.parse(localStorage.getItem('wolf-settings') || '{}'); } catch (e) { return {}; } })());
const save = () => { try { localStorage.setItem('wolf-settings', JSON.stringify(CFG)); } catch (e) { } };

const A = createAudio(); let ST = null, S = null, run = 0, players = [], lobby = [], round = 0, phase = 'menu', chase = null, emptyCount = 0, demoStep = 0;
const alive = () => players.filter(p => p.alive), byId = id => players.find(p => p.id === id), kid = p => ST.kids.get(p.id), me = () => players.find(p => p.me);
class Stop extends Error { }
/** كل تشغيل له رقم؛ أي مشهد قديم يوقف لحاله لما يبدأ واحد جديد */
const guard = id => { if (id !== run) throw new Stop(); };
const until = (t, id) => new Promise((ok, no) => { const f = () => { if (id !== run) return no(new Stop()); const d = t - A.now(); d <= 0 ? ok() : setTimeout(f, Math.min(60, d * 1000)); }; f(); });
const wait = (s, id) => until(A.now() + s, id);

// ================================================================ الواجهة
const ui = {
    phase(p) { phase = p; document.body.dataset.phase = p; },
    big(html, cls = '', ms = 1600) { const b = $('#big'); b.innerHTML = html; b.className = 'big show ' + cls; clearTimeout(ui.bt); if (ms) ui.bt = setTimeout(() => b.className = 'big', ms); },
    stats() { $('#alive').textContent = alive().length; $('#round').textContent = round || 1; },
    chat(p, text, cls = '') { const c = $('#chat'), hex = '#8d97c4'; /* بدون لون اللاعب: الذيب (المذيع) ما يعرف مين اختار وش */ c.appendChild(el('div', 'msg ' + cls, `<b style="--c:${hex}">${esc(p.name)}</b><span>${esc(text)}</span>`)); while (c.children.length > 6) c.firstChild.remove(); },
    sub(key, t0) { // كلمات الأغنية تضوي مع كل ضربة
        const [who, words, ck] = LINES[key], box = $('#sub'), hex = ck ? COLORS.find(c => c.k === ck).hex : ''; box.className = 'sub show ' + who;
        box.innerHTML = `<i>${who === 'wolf' ? 'الذيب' : 'الأم'}</i><p>${words.map(([w], i) => `<span${hex && i === (who === 'wolf' ? 2 : 1) ? ` style="--c:${hex}" class="col"` : ''}>${w}</span>`).join(' ')}</p>`;
        const id = run; words.forEach(([, b], i) => setTimeout(() => { if (id === run && box.querySelectorAll('p span')[i]) box.querySelectorAll('p span')[i].classList.add('on'); }, Math.max(0, (t0 + b * BEAT - A.now()) * 1000)));
    },
    noSub() { $('#sub').className = 'sub'; },
    board() {
        const g = $('#tiles'); g.innerHTML = '';
        COLORS.forEach((c, i) => { const b = el('button', 'tile', `<em>${i + 1}</em><strong>${c.n.replace('ال', '')}</strong><div class="who"></div>`); b.style.setProperty('--c', c.hex); b.type = 'button'; if ([3, 7, 9].includes(i)) b.classList.add('light'); b.onclick = () => me() && pick(me().id, i + 1); g.appendChild(b); });
    },
    boardFill() { document.querySelectorAll('#tiles .tile').forEach((t, i) => { t.classList.toggle('mine', !!me() && me().alive && me().color === i); }); /* ما نعرض مين اختار أي لون: المذيع هو الذيب */ $('#picked').textContent = `${alive().filter(p => p.color != null).length} / ${alive().length}`; },
    race() {
        const box = $('#lanes'); box.innerHTML = ''; chase.runners.forEach(r => { const d = el('div', 'lane' + (r.p.me ? ' me' : ''), `<b>${esc(r.p.name)}</b><div class="bar"><i class="w"></i><i class="k"></i></div><small></small>`); d.style.setProperty('--c', COLORS[r.p.color].hex); box.appendChild(d); r.ui = { d, k: d.querySelector('.k'), w: d.querySelector('.w'), s: d.querySelector('small') }; });
        $('#tap').hidden = true;
    },
};

// ================================================================ اللاعبين
/** اللاعبين من اللوبي (ولو اللوبي فاضي — مثل أزرار التجربة — يتعبّى بأسماء تجريبية) */
function makePlayers() {
    const L = window.MafiaLooks, names = shuffle(NAMES); players = [];
    const roster = lobby.length ? lobby.slice(0, CFG.max) : names.slice(0, 11).map((n, i) => ({ id: 'bot' + i, name: n }));
    if (CFG.me) players.push({ id: 'me', name: 'أنت', me: true });
    roster.forEach(r => players.push({ id: r.id, name: r.name, look: r.look || null }));
    players = players.map((p, i) => ({ id: p.id, num: i + 1, name: p.name, me: !!p.me, bot: /^bot/.test(p.id), alive: true, color: null, look: p.look || (L ? L.randomLook() : null), skill: .75 + Math.random() * .5 }));
    round = 0; emptyCount = 0; ST.setKids(players); ui.stats(); $('#out').innerHTML = '';
}
function kill(p, why) { p.alive = false; const o = $('#out'); o.prepend(el('div', 'gone', `<b>${esc(p.name)}</b><span>${why}</span>`)); while (o.children.length > 5) o.lastChild.remove(); ui.stats(); }
/** اختيار لون (من الشات أو من اللوحة): يقدر يغيّره لين يخلص الوقت */
function pick(id, n) {
    const p = byId(id) || players.find(x => idKey(x.id) === idKey(id)), c = n - 1; if (phase !== 'pick' || !p || !p.alive || !COLORS[c] || p.color === c) return false;
    const k = kid(p); if (p.color == null && k) { ST.poof(k.g, ['#ffffff', '#8d97c4']); k.tag.visible = false; k.scaleTo = 0; k.spin = 10; }
    p.color = c; ui.chat(p, 'تخبّى ✓'); ui.boardFill(); A.sfx('tick', { gain: .8, rate: .8 + c * .05 }); return true;
}
/** تكبيس اللاعب (لايك أو أكثر) */
const idKey = id => String(id == null ? '' : id).trim().toLowerCase().replace(/^tiktok:/, '').replace(/^@/, '');
function like(id, n = 1) { if (!chase) return; n = Math.max(1, Math.min(60, Number(n) || 1)); const k = idKey(id), r = chase.runners.find(x => x.p.id === id || idKey(x.p.id) === k); if (r && r.state === 'run') { r.energy = Math.min(12, r.energy + n); r.taps += n; } }

// ================================================================ المشاهد
const shots = {
    room: { p: [1.3, 2.5, 8.1], l: [1.1, 1.05, 0], f: 42 },
    momDoor: { p: [-2.75, 1.5, 3.3], l: [-3.95, 1.22, .1], f: 40 },
    wolfDoor: t => ({ p: [3.0 - t * .05, 1.75, 6.05], l: [0, 1.72, 4.5], f: 36 }),
    crayon: i => { const x = -1.35 + i * .74; return { p: [x + .25, 1.35, 3.3], l: [x, .85, -1.5], f: 34 }; },
    window: { p: [-1.5, 1.9, 1.6], l: [-2.95, 2.1, -3.3], f: 42 },
};
const FRONT = { x: 0, z: 4.62 };
function wolfAt(x, z, ry, pose) { ST.wolf.root.position.set(x, 0, z); ST.wolf.root.rotation.y = ry; if (pose) ST.wolf.play(pose); }
function wolfWalk(x0, z0, x1, z1, dur, pose = 'sneak') { ST.wolf.play(pose); let t = 0, st = 0; const ry = Math.atan2(x1 - x0, z1 - z0); S.move = dt => { t += dt; const u = Math.min(1, t / dur); wolfAt(x0 + (x1 - x0) * u, z0 + (z1 - z0) * u, ry); S.focus.set(ST.wolf.root.position.x, 0, ST.wolf.root.position.z); if ((st += dt) > .56) { st = 0; A.sfx('step', { gain: .7 }); } if (u >= 1) S.move = null; }; }
function momHome() { ST.int.group.add(ST.mom.root); ST.mom.root.position.set(-3.75, 0, .25); ST.mom.root.rotation.y = -.62; ST.mom.play(0); S.momPose = 'listen'; S.momMood = 'focus'; }
function resetSet() { $('#skip').hidden = true; S.move = null; S.scan = -1; S.danger = 0; S.slowTo = S.slow = 1; S.doorTo = S.doorNow = 0; S.inDoorTo = S.inDoorNow = 0; ST.int.win.open = ST.int.win.wind = 0; ST.claw.material.opacity = 0; ST.wolf.st.talk = 0; ST.wolf.st.look = ST.wolf.st.lookY = 0; ST.wolf.root.visible = ST.ext.gate.visible = true; S.momTalk = 0; chase = null; $('#tap').hidden = true; ST.int.crayons.forEach(c => { c.dropTo = c.litTo = 0; }); momHome(); ui.noSub(); }

/** 1) لوحة الألوان: كل لاعب يكتب رقم لونه، واللي ما يختار يقصى */
async function scenePick(id) {
    round++; players.forEach(p => { p.color = null; ST.setColor(p.id, null); }); resetSet(); ui.stats(); ui.board(); ui.boardFill(); $('#chat').innerHTML = '';
    ST.lineUp(alive().map(kid)); players.filter(p => !p.alive).forEach(p => { kid(p).g.visible = false; }); S.momPose = null; ST.mom.root.position.set(-1.9, 0, 1.6); ST.mom.root.rotation.y = .5; ST.mom.play(3); S.momMood = 'smile';
    ST.view('int'); ST.cut('int', { p: [1.3, 3.4, 9.4], l: [1.1, .8, 0], f: 40 }); ST.glide('int', { p: [1.25, 3.05, 7.9], l: [1.2, .28, 0], f: 44 }, 1.4); A.loop('walk_loop', .45);
    ui.phase('pick'); ui.big(`الجولة ${round}<small>اختر لونك وتخبّى!</small>`, '', 1500);
    const t1 = A.now() + CFG.pick, demo = CFG.demo && round === 1;
    for (const p of alive()) if (p.bot) { // لاعبين البث يختارون بأنفسهم من الشات
        if (Math.random() < (alive().length > 4 ? .07 : 0)) continue; // ينسى يختار
        const c = demo ? pickOf([0, 1, 2, 3, 5, 6, 7, 8]) : Math.random() * 10 | 0; setTimeout(() => id === run && pick(p.id, c + 1), (1 + Math.random() * (CFG.pick - 3)) * 1000);
    }
    let last = -1; while (A.now() < t1) { const s = Math.ceil(t1 - A.now()); if (s !== last) { last = s; $('#clock').textContent = s; $('#clock').classList.toggle('hot', s <= 5); if (s <= 5) A.sfx('beep', { gain: .5 }); } $('#timebar').style.transform = `scaleX(${clamp((t1 - A.now()) / CFG.pick)})`; await wait(.08, id); if (alive().every(p => p.color != null) && t1 - A.now() > 2.4) break; }
    ui.phase('scene'); await wait(.9, id); const lazy = alive().filter(p => p.color == null);
    if (lazy.length) {
        A.loop('', 0); S.danger = 1; S.momMood = 'scared'; S.momPose = 'shield'; ST.cut('int', { p: [1.6, 1.35, 5.9], l: [1.75, 1.0, 1.4], f: 40 }); lazy.forEach(p => { kid(p).mode = 'shock'; kid(p).rig.mood('scared'); });
        ui.big(`ما اختاروا لون!<small>${lazy.map(p => esc(p.name)).join('، ')}</small>`, 'bad', 2600); A.sfx('howl', { gain: .5, rate: 1.15 }); let t = 0; S.move = dt => { t += dt; ST.claw.material.opacity = clamp(t * .9) * .82; ST.claw.position.set(4.8 - t * 2.1, 2.5 - Math.sin(t * 1.6) * .5, -3.22); };
        await wait(1.7, id); A.sfx('whoosh'); for (const p of lazy) { ST.poof(kid(p).g); A.sfx('poof', { gain: .7 }); S.shake = .12; kid(p).scaleTo = 0; kid(p).spin = 16; kill(p, 'ما اختار لون'); await wait(.22, id); } A.play('wolf_laugh', { gain: .9 }); await wait(1.5, id); S.move = null; S.danger = 0; ST.claw.material.opacity = 0;
    }
    alive().forEach(p => { if (p.color != null) { ST.setColor(p.id, p.color); kid(p).g.visible = false; } });
}
/** المذيع (الذيب) يختار اللون بنفسه من الشاشة أو برقمه من الكيبورد */
function askWolf(id) {
    const box = $('#wolfpick'), g = $('#wpTiles'); let res = null; g.innerHTML = '';
    COLORS.forEach((c, i) => { const b = el('button', 'tile', `<em>${i + 1}</em><strong>${c.n.replace('ال', '')}</strong>`); b.type = 'button'; b.style.setProperty('--c', c.hex); if ([3, 7, 9].includes(i)) b.classList.add('light'); b.disabled = !!ST.int.crayons[i].dropTo; b.onclick = () => { res = i; }; g.appendChild(b); });
    ui.noSub(); box.hidden = false; A.sfx('beep', { gain: .6 });
    return new Promise((ok, no) => { const f = () => { if (id !== run) { box.hidden = true; return no(new Stop()); } if (res != null) { box.hidden = true; return ok(res); } setTimeout(f, 50); }; f(); });
}
/** 2) الذيب جاي */
async function sceneArrive(id) {
    ui.phase('scene'); ui.noSub(); S.doorTo = S.doorNow = 0; momHome(); A.loop('walk_loop', .9); const n = A.play('night_loop', { loop: true, gain: .3 });
    const W = ST.wolf; ST.view('ext'); wolfAt(-5.2, 25, 2.75, 'howl'); S.focus.set(-5, 0, 25); ST.cut('ext', t => ({ p: [-2.6 + t * .12, .55, 29.6 - t * .1], l: [-5.6, 2.6, 23], f: 40 })); A.sfx('howl', { gain: .9, at: A.now() + .25 }); await wait(3.1, id);
    wolfWalk(-1.4, 21, 0, 14.6, 4.6); ST.cut('ext', t => ({ p: [1.15, .34, 14.6 - t * .32], l: [-.3, .62 + t * .12, 18.6 - t * 1.15], f: 38 })); await wait(2.9, id);
    ST.cut('ext', t => ({ p: [-7.2 + t * .5, 3.6 - t * .16, 21.5 - t * .3], l: [0, 1.9, 6], f: 42 })); wolfWalk(0, 15.2, 0, 9, 3.6); await wait(3.2, id);
    wolfWalk(0, 8.4, FRONT.x, FRONT.z, 2.7); ST.cut('ext', () => { const z = W.root.position.z; return { p: [.95, 2.75, z + 2.7], l: [-.1, 1.95, z - 2.5], f: 44 }; }); await wait(2.75, id);
    W.play('idle'); wolfAt(FRONT.x, FRONT.z, Math.PI); S.focus.set(0, 0, 4); A.loop('', 0); n.stop(1); await wait(.35, id);
}
/** يغنّي جملة على مازورتها */
function sing(key, t0, bar) {
    A.play(bar, { at: t0 }); A.play(key, { at: t0 }); ui.sub(key, t0); const wolf = LINES[key][0] === 'wolf'; ST.wolf.st.talk = wolf ? 1 : 0; S.momTalk = wolf ? 0 : 1; const id = run;
    setTimeout(() => { if (id === run) { ST.wolf.st.talk = 0; S.momTalk = 0; } }, (t0 - A.now() + BEAT * 3.6) * 1000);
}
/** 3) الأغنية عند الباب واختيار اللون. ترجع رقم اللون اللي فيه لاعبين */
async function sceneSong(id) {
    const W = ST.wolf; ST.view('ext'); wolfAt(FRONT.x, FRONT.z, Math.PI); S.focus.set(0, 0, 4); ST.cut('ext', shots.wolfDoor); ST.cut('int', shots.momDoor); W.play('idle');
    let T = A.now() + .12, skip = false; const next = async () => { T += BAR; while (!skip && A.now() < T - .03) await wait(.04, id); guard(id); };
    // زر «تخطي الأغنية»: الذيب يروح على طول لاختيار اللون
    const sk = $('#skip'); sk.hidden = false; sk.onclick = () => { skip = true; sk.hidden = true; A.stopAll(); ui.noSub(); ST.wolf.st.talk = 0; S.momTalk = 0; };
    A.play('bar_am', { at: T, gain: .8 }); await next();
    if (!skip) { W.play('knock', 18); sing('wolf_knock', T, 'bar_am'); for (let i = 0; i < 3; i++) { A.sfx('knock', { at: T + i * BEAT, gain: 1.2 }); setTimeout(() => { if (id === run) S.shake = .05; }, (T + i * BEAT - A.now()) * 1000); } await next(); }
    if (!skip) { ST.view('split', .3); S.momPose = 'listen'; W.play('idle'); wolfAt(FRONT.x, FRONT.z, 2.65); W.st.look = -.1; sing('mom_who', T, 'bar_am2'); await next(); }
    if (!skip) { ST.view('split', .66); wolfAt(FRONT.x, FRONT.z, 2.25); W.play('speak'); W.st.look = -.3; sing('wolf_iam', T, 'bar_dm'); S.momMood = 'scared'; await next(); }
    if (!skip) { ST.view('split', .34); S.momPose = 'brave'; S.momMood = 'focus'; W.play('angry'); sing('mom_iam', T, 'bar_am2'); await next(); }
    if (!skip) { ST.view('split', .66); W.play('speak'); sing('wolf_box', T, 'bar_dm2'); await next(); }
    if (!skip) { ST.view('split', .34); S.momPose = 'call'; W.play('think'); W.st.look = .3; sing('mom_which', T, 'bar_e2'); await next(); }
    sk.hidden = true;
    for (let tries = 0; ; tries++) {
        const full = COLORS.map((_, i) => i).filter(i => alive().some(p => p.color === i)), none = COLORS.map((_, i) => i).filter(i => !full.includes(i) && !ST.int.crayons[i].dropTo);
        // «اممم»: وجه الذيب، وبعده النور يمر على الأقلام
        if (skip && !tries) { ST.view('int'); S.momPose = 'shield'; S.momMood = 'scared'; ST.cut('int', { p: [2, 1.75, 5.4], l: [2, .8, -1.4], f: 46 }); } else {
        ST.view('ext'); W.play('think'); wolfAt(FRONT.x, FRONT.z, 1.9); W.st.look = -.25; ST.cut('ext', t => ({ p: [2.15, 1.95, 4.95], l: [0, 1.93, 4.5], f: 37 - t * 1.2 })); sing(tries ? 'wolf_ok' : 'wolf_hmm', T, tries ? 'bar_dm' : 'bar_f'); await until(T + BEAT * 2, id);
        ST.view('int'); S.momPose = 'shield'; S.momMood = 'scared'; ST.cut('int', { p: [2, 1.75, 5.4], l: [2, .8, -1.4], f: 46 }); let u = 0; S.move = dt => { u += dt; S.scan = 4.5 + Math.sin(u * 3.3 - 1.2) * 4.5; ST.int.crayons.forEach((k, i) => k.litTo = Math.abs(i - S.scan) < .6 ? 1 : 0); }; await next(); }
        const c = await askWolf(id); T = A.now() + .08;
        sing('wolf_pick_' + COLORS[c].k, T, 'bar_am'); await until(T + BEAT * 1.9, id);
        S.move = null; S.scan = c; ST.int.crayons.forEach((k, i) => k.litTo = i === c ? 1 : 0); ST.glide('int', shots.crayon(c), 7); A.sfx('whoosh', { gain: .6 }); await next();
        ST.int.crayons[c].dropTo = 1; A.sfx('drop'); const out = alive().filter(p => p.color === c);
        if (out.length) {
            emptyCount = 0; out.forEach((p, i) => { const k = kid(p); k.g.visible = true; k.scale = k.scaleTo = 1; k.spin = 0; k.g.rotation.y = 0; k.mode = 'shock'; k.rig.mood('scared'); k.tag.visible = true; k.g.position.z = -1.0 - (i / 4 | 0) * .55; k.g.position.x = -1.35 + c * .74 + ((i % 4) - (Math.min(4, out.length) - 1) / 2) * .62; });
            sing('mom_go_' + COLORS[c].k, T, 'bar_am2'); S.momPose = 'call'; ui.big(`<span style="color:${COLORS[c].hex}">${COLORS[c].n}</span><small>${out.map(p => esc(p.name)).join('، ')}</small>`, 'low', 2100); await next(); ui.noSub(); return c;
        }
        // اللون فاضي: «نط من الدريشة»
        sing('mom_window', T, 'bar_f2'); ST.poof(ST.int.crayons[c].g, [COLORS[c].hex, '#ffffff']); await until(T + BEAT * 1.4, id); ST.cut('int', shots.window); ST.glide('int', { p: [-2, 1.95, .5], l: [-2.95, 2.2, -3.3], f: 42 }, 2); S.scan = -1; let w = 0; S.move = dt => { w += dt; ST.int.win.open = clamp(w * 3.2); ST.int.win.wind = clamp(w * 2.6); }; A.sfx('whoosh', { gain: .9 }); A.sfx('door', { gain: .4, rate: 1.5 });
        ui.big(`اللون ${COLORS[c].n} فاضي!`, 'low', 1500); await next(); S.move = dt => { ST.int.win.open *= 1 - dt * 4; ST.int.win.wind *= 1 - dt * 4; }; ST.int.crayons[c].litTo = 0; W.play('angry');
    }
}
/** 4) المطاردة: لفة كاملة حول البيت، والذيب وراهم */
async function sceneChase(c, id) {
    S.move = null; S.scan = -1; const out = alive().filter(p => p.color === c), n = out.length, W = ST.wolf; ST.view('ext'); S.doorTo = 1; A.sfx('door', { gain: .7 }); S.inDoorTo = 0;
    ST.ext.group.add(ST.mom.root); ST.mom.root.position.set(.25, .12, 3.75); ST.mom.root.rotation.y = 0; S.momPose = 'call'; S.momMood = 'scared';
    chase = { wolf: -6.2, wv: 0, live: false, t: 0, eat: 0, target: null, runners: out.map((p, i) => ({ p, s: .2 - (i / 4 | 0) * .8, v: 0, energy: 0, taps: 0, state: 'run', lane: n === 1 ? 0 : ((i % 4) - (Math.min(4, n) - 1) / 2) * .82, botRate: 0, k: kid(p) })) };
    chase.runners.forEach(r => { ST.put(r.k, 'ext', 0, 0, 0); r.k.mode = 'ready'; r.k.tag.visible = true; r.k.rig.mood('scared'); ST.onTrack(r.k.g, r.s, r.lane); }); ST.onTrack(W.root, chase.wolf); W.play('idle'); W.st.look = 0; S.focus.set(0, 0, R); ui.phase('chase'); ui.race();
    ST.cut('ext', t => ({ p: [6.6 - t * .35, 1.3, R + 1.3 - t * .2], l: [-1.4, .95, R], f: 42 })); await wait(.5, id); ui.big('جهّز إصبعك!<small>كبّس عشان تهرب من الذيب</small>', 'btm', 1500); await wait(1.5, id);
    ST.cut('ext', t => { const p = W.root.position; return { p: [p.x + 2.6, 1.6, p.z + 1.7], l: [p.x, 1.9, p.z], f: 34 - t * 2 }; }); W.play('laugh'); A.play('wolf_laugh'); await wait(1.5, id);
    ST.cut('ext', { p: [4.6, .9, R + 1.4], l: [-1, .85, R], f: 44 }); W.play('point', 14);
    $('#tap').hidden = !chase.runners.some(r => r.p.me); for (const k of [3, 2, 1]) { ui.big(String(k), 'cnt', 640); A.sfx('beep'); await wait(.66, id); } ui.big('اهرب!', 'cnt go', 800); A.sfx('go'); A.loop('chase_loop', .95); chase.live = true; W.play('run', 14); chase.runners.forEach(r => { r.k.mode = 'run'; });
    // لقطات تتبدّل طول المطاردة
    const at = (s, lane, y) => { const a = s / R; return [Math.sin(a) * (R + lane), y, Math.cos(a) * (R + lane)]; }, foc = () => chase.focus || chase.runners[0],
        pack = f => chase.runners.reduce((m, r) => r.state === 'run' && r.s < f.s + 7 && r.s > m ? r.s : m, f.s); // أبعد واحد قريب، عشان الكاميرا ما تدخل بأحد
    const cams = [
        () => { const f = foc(); return { p: at(pack(f) + 4.6, .9, 1.45), l: at(f.s - 1.2, 0, 1.05), f: 46 }; },               // قدامهم والذيب وراهم
        () => ({ p: at(chase.wolf - 4.3, 1, 3.1), l: at(chase.wolf + 4, 0, .8), f: 50 }),                                 // من ورا الذيب
        () => { const f = foc(), m = (f.s + Math.max(chase.wolf, f.s - 6)) / 2; return { p: at(m + .8, 5.6, 2.1), l: at(m, 0, 1), f: 52 }; }, // من الجنب
        () => { const f = foc(), m = f.s - 1.5; return { p: at(m - 2.5, 5.5, 8.2), l: at(m + 1.2, -.6, .3), f: 46 }; },    // من فوق
        () => { const f = foc(); return { p: at(pack(f) + 2.7, -.75, .55), l: at(f.s - 2, .2, 1.25), f: 52 }; },               // عند الأرض
    ]; let ci = 0, ct = 0; ST.cut('ext', cams[0]);
    while (chase.runners.some(r => r.state === 'run')) { await wait(.1, id); if (!chase.eat && (ct += .1) > 3.6) { ct = 0; ci = (ci + 1) % cams.length; ST.cut('ext', cams[ci]); } if (chase.back) { chase.back = false; ct = 0; ST.cut('ext', cams[ci = 0]); } }
    chase.live = false; chase.over = true; ST.ext.gate.visible = false; S.slowTo = 1; $('#tap').hidden = true; const won = chase.runners.filter(r => r.state === 'safe'), ate = chase.runners.filter(r => r.state === 'eaten'); A.loop('', 0); await wait(.5, id); ui.phase('scene');
    if (won.length) {
        const P = [2.2, 0, R - 2.9]; won.forEach((r, i) => { ST.put(r.k, 'ext', P[0] + ((i % 4) - (Math.min(4, won.length) - 1) / 2) * .95 - 1.6, P[2] - (i / 4 | 0) * .8, .2); r.k.mode = 'idle'; r.k.rig.mood('laugh'); r.k.rig.play([6, 4, 10, 2][i % 4]); }); S.momPose = null; ST.mom.play(4); S.momMood = 'laugh'; S.focus.set(0, 0, 8);
        W.root.visible = false; ST.cut('ext', t => ({ p: [2.7 - t * .25, 1.5, R + 3.4], l: [.45, 1.05, R - 4.6], f: 42 })); A.sfx('win'); A.play('mom_bravo', { at: A.now() + .3 }); ui.big(`${won.length > 1 ? 'نجوا' : 'نجا'} من الذيب!<small>${won.map(r => esc(r.p.name)).join('، ')}</small>`, 'good btm', 2700); ST.confetti(ST.wpos(won[0].k.g, 1)); await wait(1, id); ST.confetti(ST.wpos(won[0].k.g, 1.4)); await wait(2, id);
    }
    W.root.visible = true; wolfAt(-1.6, R + 3.2, .75, ate.length ? 'chew' : 'tired'); S.focus.set(-1.6, 0, R + 3); ST.cut('ext', t => ({ p: [.5 + t * .1, 1.75, R + 6.3], l: [-1.65, 1.6, R + 3.1], f: 36 }));
    if (ate.length) { A.play('wolf_yum'); ui.big(`${ate.length > 1 ? 'أكلهم' : 'أكله'} الذيب<small>${ate.map(r => esc(r.p.name)).join('، ')}</small>`, 'bad btm', 2500); await wait(1.7, id); W.play('laugh'); await wait(1.1, id); } else { A.sfx('lose'); ui.big('الذيب جاع!<small>كلهم وصلوا للأمان</small>', 'good btm', 2300); await wait(2.4, id); }
    for (const r of chase.runners) { r.k.rig.play(0); if (r.state === 'eaten') kill(r.p, 'أكله الذيب'); } chase = null; ST.ext.gate.visible = true; S.doorTo = 0; momHome();
}
/** حساب المطاردة كل إطار */
function chaseTick(dt) {
    const C = chase, W = ST.wolf; if (!C) return; const hard = [3.75, 4.15, 4.6][CFG.level]; let lead = null, near = null;
    if (C.live) {
        C.t += dt; const base = hard + Math.min(.9, C.t * .035);
        C.wv += ((C.eat > 0 ? 0 : base) - C.wv) * (1 - Math.exp(-dt * 3)); C.wolf += C.wv * dt;
        for (const r of C.runners) if (r.state === 'run') {
            if (r.p.bot) { r.botT = (r.botT || 0) - dt; if (r.botT <= 0) { r.botT = .5 + Math.random(); r.botRate = 5.4 * r.p.skill * (.55 + Math.random() * .85); } r.acc = (r.acc || 0) + r.botRate * dt; while (r.acc >= 1) { r.acc--; like(r.p.id, 1); } }
            r.energy *= Math.exp(-dt * 1.25); r.v += ((1.9 + 3.3 * Math.tanh(r.energy / 4.3)) - r.v) * (1 - Math.exp(-dt * 4)); r.s += r.v * dt; if (!lead || r.s < lead.s) lead = r;
        }
        const mine = C.runners.find(r => r.p.me && r.state === 'run'); C.focus = mine || lead || C.focus;
        for (const r of C.runners) if (r.state === 'run') { if (r.s >= LAP) { r.state = 'safe'; r.k.mode = 'idle'; r.k.rig.play(6); r.k.rig.mood('laugh'); A.sfx('win', { gain: .7 }); ST.confetti(ST.wpos(r.k.g, .8), 26); } else if (r.s - C.wolf < 1.15 && !C.eat) { near = r; } }
        if (near) catchKid(near);
        if (C.eat > 0) { C.eat -= dt; if (C.eat <= 0) { C.eat = 0; C.back = true; S.slowTo = 1; if (C.runners.some(r => r.state === 'run')) W.play('run', 12); } }
        const gap = lead ? lead.s - C.wolf : 9; if (!C.eat) S.slowTo = lead && gap < 1.9 && lead.v < C.wv ? .55 : 1; W.st.lookY = 0;
    }
    if (!C.over) ST.onTrack(W.root, C.wolf, C.focus && C.live ? C.focus.lane * .6 : 0); if (C.live) S.focus.copy(C.focus ? C.focus.k.g.position : W.root.position);
    for (const r of C.runners) {
        const k = r.k; if (r.state === 'run') { ST.onTrack(k.g, r.s, r.lane); k.speed = r.v; k.fear = r.s - C.wolf < 4.2 ? 1 : 0; if (C.live && (r.dust = (r.dust || 0) + dt * r.v) > 1.5) { r.dust = 0; ST.dust(ST.wpos(k.g)); } }
        else if (r.state === 'grab') { const h = ST.wpos(W.bones.Jaw); k.g.position.lerp(h, 1 - Math.exp(-dt * 9)); }
        if (r.ui) { r.ui.k.style.right = clamp(r.s / LAP) * 100 + '%'; r.ui.w.style.right = clamp(C.wolf / LAP, 0, .97) * 100 + '%'; r.ui.s.textContent = r.state === 'safe' ? 'نجا' : r.state === 'run' ? Math.max(0, Math.round(r.s - C.wolf)) + ' م' : 'أُكل'; r.ui.d.classList.toggle('hot', r.state === 'run' && r.s - C.wolf < 3); r.ui.d.dataset.state = r.state; }
    }
    const m = C.runners.find(r => r.p.me); if (m) { $('#power').style.transform = `scaleX(${clamp(m.energy / 8)})`; if (m.state !== 'run') $('#tap').hidden = true; }
}
function catchKid(r) {
    const W = ST.wolf, id = run; chase.eat = 1.5; r.state = 'grab'; W.play('pounce', 20); S.slowTo = .32; r.k.mode = 'shock'; r.k.rig.mood('scared'); r.k.tag.visible = false; A.sfx('whoosh');
    ST.cut('ext', () => { const a = chase ? chase.wolf / R : 0, q = (l, s, y) => [Math.sin(a + s / R) * (R + l), y, Math.cos(a + s / R) * (R + l)]; return { p: q(2.4, 3.1, 1.15), l: q(0, .55, 1.45), f: 42 }; });
    setTimeout(() => { if (id !== run) return; ST.poof(r.k.g); A.sfx('chomp', { gain: 1.2 }); A.sfx('poof'); S.shake = .22; r.k.scaleTo = 0; r.k.spin = 18; r.state = 'eaten'; S.slowTo = .8; W.play('chew'); ui.big(`أكل ${esc(r.p.name)}!`, 'bad low', 1100); }, 620);
}
/** 5) الفايز */
async function sceneWin(p, id) {
    resetSet(); ST.ext.gate.visible = false; ui.phase('win'); const k = kid(p); if (p.color == null) { p.color = 0; } ST.setColor(p.id, p.color); k.g.visible = true; k.scale = k.scaleTo = 1; k.spin = 0; ST.view('ext'); ST.put(k, 'ext', 0, R - 1.6, 0); k.mode = 'idle'; k.speed = 0; k.rig.play('win'); k.rig.mood('laugh'); k.tag.visible = true; S.doorTo = 1; S.focus.set(0, 0, R - 2);
    ST.ext.group.add(ST.mom.root); ST.mom.root.position.set(-1.7, 0, R - 2.6); ST.mom.root.rotation.y = .35; S.momPose = null; ST.mom.play(4); S.momMood = 'laugh'; wolfAt(2.5, R - 3.6, -.3, 'tired');
    ST.cut('ext', t => ({ p: [Math.sin(t * .28) * 2.6, 1.7, R + 4.2], l: [0, 1.05, R - 2], f: 40 })); A.loop('party_loop', 1); A.sfx('win'); A.play('mom_bravo', { at: A.now() + .5 });
    $('#winner').innerHTML = `<small>آخر واحد غلب الذيب</small><b>${esc(p.name)}</b>`; for (let i = 0; i < 6; i++) { ST.confetti(ST.wpos(k.g, 1.2)); await wait(1.4, id); }
}

/** 5ب) فوز الذيب: ما بقى ولا لاعب */
async function sceneWolfWin(id) {
    resetSet(); ST.ext.gate.visible = false; ui.phase('win'); S.doorTo = 0; momHome(); ST.view('ext'); const W = ST.wolf; W.root.visible = true;
    wolfAt(0, R + 2.6, 0, 'laugh'); W.st.look = 0; S.focus.set(0, 0, R + 2.6);
    ST.cut('ext', t => ({ p: [Math.sin(t * .25) * 2.4, 1.6, R + 8.6], l: [0, 2.1, R + 2.6], f: 40 })); A.sfx('howl'); A.play('wolf_laugh', { at: A.now() + 1.4 }); A.play('wolf_yum', { at: A.now() + 3.4 });
    $('#winner').innerHTML = '<small>أكلهم كلهم</small><b>الذيب فاز!</b>'; await wait(1.4, id); W.play('laugh');
    for (let i = 0; i < 4; i++) { await wait(2, id); W.play(i % 2 ? 'laugh' : 'chew'); }
}

// ================================================================ تسلسل اللعبة
async function play(from = 'pick') {
    const id = ++run; A.stopAll(); await A.resume(); document.body.classList.add('playing'); $('#winner').innerHTML = ''; $('#big').className = 'big'; resetSet(); ui.phase('scene');
    try {
        if (from === 'pick' || !players.length || alive().length < 2) makePlayers();
        if (from === 'win') { round = Math.max(1, round); return await sceneWin(me() && me().alive ? me() : alive()[0], id); }
        if (from !== 'pick') { round = Math.max(1, round); resetSet(); alive().forEach((p, i) => { p.color = p.color ?? (i * 3) % 9; const k = kid(p); k.g.visible = true; k.scale = k.scaleTo = 1; k.spin = 0; ST.put(k, 'int', 0, 0, 0); ST.goHide(p.id, p.color); k.g.position.set(k.to.x, 0, k.to.z); }); ui.stats(); }
        if (from === 'arrive') await sceneArrive(id);
        if (from === 'arrive' || from === 'song') await sceneChase(await sceneSong(id), id);
        if (from === 'chase') await sceneChase((me() && me().alive ? me() : alive()[0]).color, id);
        for (; ;) {
            const a = alive(); if (a.length === 1) return await sceneWin(a[0], id);
            if (!a.length) return await sceneWolfWin(id); // انقصوا كلهم (آخر اللي باقين أكلهم بنفس المطاردة) ← يفوز الذيب
            const before = a.slice(); await scenePick(id); if (alive().length < 2) continue;
            before.forEach(p => p.last = round); await sceneArrive(id); await sceneChase(await sceneSong(id), id);
        }
    } catch (e) { if (!(e instanceof Stop)) { console.error(e); throw e; } }
}
function menu() { run++; A.stopAll(); document.body.classList.remove('playing'); resetSet(); ui.phase('menu'); $('#big').className = 'big'; ST.view('ext'); wolfAt(.2, R + 3.1, .5, 'idle'); S.focus.set(0, 0, R); ST.wolf.st.look = 0; ST.cut('ext', t => ({ p: [3.4 + Math.sin(t * .15) * .5, 1.2, R + 8.2], l: [-2, 2.35, R - 2], f: 42 })); }

// ================================================================ شاشة الإعدادات (بتنسيق روليت الإقصاء)
const SETS = [
    { t: 'اللعبة', rows: [
        { k: 'pick', type: 'pill', l: 'وقت اختيار اللون', d: 'كم ثانية يختارون لونهم ويتخبّون', opts: [[10, '10 ث'], [15, '15 ث'], [25, '25 ث']] },
        { k: 'level', type: 'pill', l: 'سرعة الذيب', d: 'بالمطاردة: كل ما زادت صعب الهروب', opts: [[0, 'هادي'], [1, 'سريع'], [2, 'مسعور']] }] },
    { t: 'الدخول', rows: [
        { k: 'keyword', type: 'text', l: 'كلمة الدخول', d: 'يكتبها المشاهد بالشات عشان يدخل' },
        { k: 'max', type: 'step', l: 'الحد الأقصى للاعبين', d: 'من 4 إلى 24 لاعب', min: 4, max: 24 }] },
    { t: 'التجربة', rows: [
        { k: 'me', type: 'tog', l: 'ألعب معهم', d: 'تضيف لاعب «أنت» تختار لونه بالأرقام' },
        { k: 'demo', type: 'tog', l: 'أول جولة استعراض', d: 'لون رقم 5 يبقى فاضي، عشان تجرّب «نط من الدريشة»' }] }];
function renderSets() {
    const box = $('#sets'); box.innerHTML = '';
    SETS.forEach((sec, si) => {
        const S2 = el('section', 'sec', `<h2><span>${si + 1}</span>${sec.t}</h2>`); S2.style.animationDelay = si * .07 + 's';
        sec.rows.forEach(r => {
            const row = el('div', 'srow', `<div class="sl"><b>${r.l}</b>${r.d ? `<small>${r.d}</small>` : ''}</div>`); let c;
            if (r.type === 'pill') { c = el('div', 'pill'); r.opts.forEach(([v, n]) => { const b = el('button', CFG[r.k] === v ? 'on' : '', n); b.type = 'button'; b.onclick = () => { CFG[r.k] = v; save(); c.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); }; c.append(b); }); }
            else if (r.type === 'step') { c = el('div', 'stp', `<button type="button" aria-label="زيادة">+</button><output>${CFG[r.k]}</output><button type="button" aria-label="نقص">−</button>`); const [up, , dn] = c.children; const set = v => { CFG[r.k] = clamp(v, r.min, r.max); c.querySelector('output').textContent = CFG[r.k]; save(); lobbyUI(); }; up.onclick = () => set(CFG[r.k] + 1); dn.onclick = () => set(CFG[r.k] - 1); }
            else if (r.type === 'tog') { c = el('button', 'sw'); c.type = 'button'; c.setAttribute('role', 'switch'); c.setAttribute('aria-label', r.l); c.setAttribute('aria-checked', !!CFG[r.k]); c.onclick = () => { CFG[r.k] = !CFG[r.k]; c.setAttribute('aria-checked', CFG[r.k]); save(); }; }
            else { c = el('input', 'txt'); c.value = CFG[r.k]; c.maxLength = 16; c.oninput = () => { CFG[r.k] = c.value.trim() || 'ذيب'; save(); lobbyUI(); }; }
            row.prepend(c); S2.append(row);
        });
        box.append(S2);
    });
}

// ================================================================ اللوبي
/** يدخل لاعب للوبي (من الشات أو التجربة). يرجع false لو مكرر أو اللوبي ممتلئ */
function join(id, name, look) { if (!id || lobby.some(p => p.id === id) || lobby.length >= CFG.max) return false; lobby.push({ id, name: String(name || id).slice(0, 24), look: look || null }); lobbyUI(true); return true; }
function kick(id) { lobby = lobby.filter(p => p.id !== id); lobbyUI(); }
function lobbyUI(added) {
    $('#lKey').textContent = CFG.keyword; $('#lMax').textContent = CFG.max; $('#lCount').textContent = lobby.length;
    $('.lob').classList.toggle('has', lobby.length > 0); const n = lobby.length + (CFG.me ? 1 : 0);
    $('#start').disabled = n < 2; $('#start').textContent = n < 2 ? 'يحتاج لاعبين على الأقل' : 'ابدأ اللعبة';
    const L = $('#lList'), have = new Set([...L.children].map(x => x.dataset.id));
    [...L.children].forEach(x => { if (!lobby.some(p => p.id === x.dataset.id)) x.remove(); });
    lobby.forEach(p => { if (have.has(p.id)) return; const d = el('div', 'pl', `<span class="av">${esc([...p.name][0] || '؟')}</span><span class="nm">${esc(p.name)}</span><button type="button" aria-label="طرد ${esc(p.name)}">×</button>`); d.dataset.id = p.id; d.querySelector('button').onclick = () => kick(p.id); L.append(d); });
}
function toLobby() { ui.phase('lobby'); lobbyUI(); }

// ================================================================ الأزرار
function bindUI() {
    renderSets(); lobbyUI();
    $('#toLobby').onclick = toLobby; document.querySelector('[data-back]').onclick = menu;
    document.querySelector('[data-exit]').onclick = () => { if (history.length > 1) history.back(); else location.href = '../../games.html'; };
    $('#addBots').onclick = () => { const free = shuffle(NAMES.filter(n => !lobby.some(p => p.name === n))); free.slice(0, 5).forEach(n => join('bot:' + n, n)); };
    $('#clearLobby').onclick = () => { lobby = []; lobbyUI(); };
    $('#start').onclick = () => play('pick'); document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { b.blur(); play(b.dataset.go); }); $('#exit').onclick = menu; $('#again').onclick = () => play('pick');
    let mute = false; $('#mute').onclick = e => { mute = !mute; A.volume(mute ? 0 : 1); e.currentTarget.setAttribute('aria-pressed', mute); };
    const tap = () => { if (me() && chase && chase.live) { like(me().id, 1); const t = $('#tap'); t.classList.remove('hit'); void t.offsetWidth; t.classList.add('hit'); } };
    $('#tap').addEventListener('pointerdown', e => { e.preventDefault(); tap(); });
    addEventListener('keydown', e => { if (e.repeat) return; if (e.code === 'Space' && phase === 'chase') { e.preventDefault(); tap(); } else if (phase === 'pick' && /^[0-9]$/.test(e.key) && me()) pick(me().id, +e.key || 10); else if (!$('#wolfpick').hidden && /^[0-9]$/.test(e.key)) { const b = $('#wpTiles').children[(+e.key || 10) - 1]; if (b && !b.disabled) b.click(); } });
}
// ================================================================ البث (تيك توك / غرفة الجوالات)
// تطبيع نص الشات قبل المقارنة (نفس فكرة norm بروليت الإقصاء): الأرقام العربية، الهمزات، التشكيل، "ال"
const norm = t => String(t == null ? '' : t).normalize('NFKC').trim().replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6F0)
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/).map(w => w.replace(/^ال/, '')).join('');
function stream() {
    const AGP = window.AymanGamesPlatform, KEY = 'agp:agp-stream-connection'; if (!AGP || !AGP.events) return;
    let on = false, liveLikes = false, poll = 0;
    const live = () => { let st = null; try { st = AGP.streamConnector && AGP.streamConnector.getStatus('tiktok'); } catch (e) { } const b = $('#live'); b.classList.toggle('on', st === 'connected'); b.querySelector('b').textContent = st === 'connected' ? 'متصل بالبث' : on ? 'جاري الاتصال…' : 'البث غير متصل'; };
    const takeLike = p => { if (p && p.id) like(p.id, p.count ?? p.likeCount ?? 1); };
    // احتياط: لو الخادم ما يرسل التكبيس لحظياً، نقرأ عدّاد المكبّسين كل ثانية (نفس شد الحبل وفورمولا)
    const startPoll = () => { if (poll || liveLikes) return; let base = null, busy = false; poll = setInterval(() => { const AU = window.AGPAuth; if (liveLikes) { clearInterval(poll); poll = 0; return; } if (busy || !AU || typeof AU.request !== 'function') return; busy = true;
        AU.request('/api/stream/session-stats?sections=likers:20').then(d => { busy = false; if (liveLikes || !d || !d.success || !d.stats || !d.stats.sections) return; const list = d.stats.sections.likers || [], next = {}; list.forEach(r => { if (r && r.username) next[r.username] = +r.count || 0; });
            if (base) list.forEach(r => { if (!r || !r.username) return; const dl = next[r.username] - (base[r.username] ?? 0); if (dl > 0) takeLike({ id: r.username, count: dl }); }); base = Object.assign(base || {}, next); }, () => { busy = false; }); }, 1000); };
    const connect = () => { let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { } if (on || !saved || !saved.username || !AGP.streamConnector) return live(); on = true; startPoll(); try { AGP.streamConnector.connect('tiktok', { username: saved.username }); } catch (e) { console.warn('wolf: connect failed', e); } live(); };
    AGP.events.on('stream:commentReceived', p => {
        if (!p || !p.id || typeof p.text !== 'string') return; const t = norm(p.text);
        if (phase === 'lobby' && t === norm(CFG.keyword)) join(p.id, p.name || p.id);                 // كلمة الدخول ← اللوبي
        else if (phase === 'pick' && /^(10|[1-9])$/.test(t)) pick(p.id, +t);                           // رقم اللون ← يتخبّى
    });
    AGP.events.on('stream:likeReceived', p => { liveLikes = true; if (poll) { clearInterval(poll); poll = 0; } takeLike(p); }); // التكبيس ← يهرب من الذيب
    AGP.events.on('stream:statusChanged', live); addEventListener('storage', e => { if (e.key === KEY) connect(); }); addEventListener('agp:stream-connected', connect); connect();
}
(async () => {
    try {
        await document.fonts.load('700 40px "IBM Plex Sans Arabic"').catch(() => { }); await document.fonts.load('60px Lalezar', 'الأمان').catch(() => { });
        ST = await createStage($('#stage')); S = ST.S; S.onSplit = x => { $('#split').style.left = x + 'px'; }; S.frame = dt => { if (S.move) S.move(dt); chaseTick(dt); };
        bindUI(); try { stream(); } catch (e) { console.warn('wolf: stream', e); } await A.ready; menu(); document.body.classList.add('ready');
        window.WolfGame = { pick, like, play, menu, join, kick, get lobby() { return lobby; }, get players() { return players; }, get chase() { return chase; }, stage: ST, audio: A, CFG };
    } catch (e) { console.error(e); $('#load').textContent = 'تعذّر تشغيل المشهد الثري دي. حدّث الصفحة أو جرّب متصفح ثاني.'; }
})();

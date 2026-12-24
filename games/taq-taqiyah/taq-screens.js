/**
 * «طاق طاق طاقية» — شاشات الإعدادات واللوبي والفوز، بنفس تنسيق «نطحة» (games/sheep-duel: sd-settings.js وsd-platform.js).
 * هنا التعريفات ورسم الصفوف والبطاقات بس، والتنقّل بينها بـ taq-game.js. الأساس من css/agp-settings-screen.css + taq-screens.css.
 */
/** وضع التجربة (‎?demo=1 أو ملف التجربة المستقل): لاعبين آليين ومشاهد تجريبي بدل البث */
export const DEMO = !!window.TAQ_DEMO || /[?&]demo=1\b/.test(location.search);
const FIELDS = [
    { key: 'keyword', type: 'text', section: 1, label: 'كلمة الدخول', default: 'طاقية', desc: 'المشاهد يكتبها بالشات عشان يدخل ويجلس بالدائرة.' },
    { key: 'maxPlayers', type: 'number', section: 1, label: 'الحد الأقصى للاعبين', min: 5, max: 24, default: 24, desc: 'الدائرة تكبر وتصغر على عددهم.' },
    { key: 'who', type: 'choice', section: 1, label: 'من يمكنه الانضمام؟', default: 'all', options: [['all', 'الجميع'], ['followers', 'المتابعون فقط']] },
    { key: 'quality', type: 'choice', section: 2, label: 'جودة الرسومات', default: 'auto', options: [['auto', 'تلقائي'], ['high', 'عالية'], ['mid', 'متوازنة'], ['low', 'ضعيفة'], ['min', 'ضعيفة جداً']], desc: ' ' },
    { key: 'sound', type: 'toggle', section: 2, label: 'الأصوات', default: true, desc: 'الأهزوجة والطبول وأصوات السباق.' },
    { key: 'bots', type: 'number', section: 3, label: 'عدد اللاعبين الآليين', min: 0, max: 23, default: 9, desc: 'يدخلون اللوبي لحالهم عشان تجرّب اللعبة.' },
    { key: 'guest', type: 'toggle', section: 3, label: 'ادخل كمشاهد تجريبي', default: false, desc: 'تختار الأرقام وتكبّس من هنا بدل شات البث.' }
];
const SECTIONS = [{ n: 1, title: 'الدخول', full: true }, { n: 2, title: 'العرض والصوت', full: !DEMO }, { n: 3, title: 'تجربة اللعب بدون بث' }].filter(s => DEMO || s.n < 3), KEY = 'taq-taqiyah:settings';

function sanitize(v) {
    const out = {}; v = v || {};
    for (const f of FIELDS) {
        let x = v[f.key];
        if (f.type === 'number') { x = Math.round(+x); out[f.key] = v[f.key] !== '' && isFinite(x) ? Math.min(f.max, Math.max(f.min, x)) : f.default; }
        else if (f.type === 'text') out[f.key] = typeof x === 'string' && x.trim() ? x.trim().slice(0, 40) : f.default;
        else if (f.type === 'toggle') out[f.key] = typeof x === 'boolean' ? x : f.default;
        else out[f.key] = f.options.some(o => o[0] === x) ? x : f.default;
    }
    return out;
}
export function loadCfg() { try { return sanitize(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return sanitize(); } }
export function saveCfg(v) { v = sanitize(v); try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { } return v; }

export const esc = (x) => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
/** تطبيع كلمة الشات قبل المقارنة: الهمزات والتشكيل والتاء المربوطة و«ال» */
export const norm = (t) => String(t == null ? '' : t).normalize('NFKC').trim().replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).map(w => w.replace(/^ال/, '')).join('');

/** خلفية المؤثرات: توهّج خفيف تحت ونجوم ومربعات */
export function fx() {
    const r = (a, b) => a + Math.random() * (b - a);
    let h = '<i class="g" style="top:30%;left:-15%;width:800px;height:800px;background:radial-gradient(circle,rgba(139,92,246,.12),transparent 65%)"></i><i class="g" style="bottom:-30%;left:35%;width:1000px;height:700px;background:radial-gradient(circle,rgba(168,85,247,.1),transparent 65%)"></i>';
    for (let i = 0; i < 90; i++) { const z = i % 9 ? 1.5 : 3; h += `<i style="left:${r(0, 100).toFixed(1)}%;top:${r(0, 100).toFixed(1)}%;width:${z}px;height:${z}px;border-radius:50%;background:rgba(255,255,255,${r(.12, .35).toFixed(2)})"></i>`; }
    for (const q of [[88, 14, 14, 1], [73, 82, 18, 0], [16, 66, 10, 1]]) h += `<i style="left:${q[0]}%;top:${q[1]}%;width:${q[2]}px;height:${q[2]}px;${q[3] ? 'background:rgba(139,92,246,.45)' : 'border:1.5px solid rgba(139,92,246,.35)'}"></i>`;
    return el(`<div class="sfx" aria-hidden="true">${h}</div>`);
}
export function toast(t) { const e = document.getElementById('toast'); e.textContent = t; e.classList.add('in'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('in'), 2400); }

const OUT = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>';
/** نافذة «الخروج؟» */
export function askExit(sub, go) {
    if (document.querySelector('.sexit')) return;
    const back = document.activeElement, d = el(`<div class="sexit" role="dialog" aria-modal="true" aria-label="الخروج؟"><div><span class="ic">${OUT}</span><b>الخروج؟</b><p>${esc(sub)}</p><div class="bs"><button type="button" class="n">إلغاء</button><button type="button" class="y">خروج</button></div></div></div>`);
    const key = (e) => { if (e.key === 'Escape') shut(); }, shut = () => { d.classList.add('out'); removeEventListener('keydown', key); setTimeout(() => d.remove(), 260); if (back && back.focus) back.focus({ preventScroll: true }); };
    d.onclick = (e) => { if (e.target === d || e.target.closest('.n')) shut(); else if (e.target.closest('.y')) { shut(); go(); } };
    addEventListener('keydown', key); document.body.appendChild(d); d.querySelector('.n').focus({ preventScroll: true });
}

/** صفوف الإعدادات: العنوان يمين والتحكم يسار. values ينقرا من ui.values */
export function settingsGrid(grid, start, hints = {}) {
    const ui = { values: { ...start } }, field = (k) => FIELDS.find(f => f.key === k);
    const control = (f) => {
        const v = ui.values[f.key], L = ` aria-label="${esc(f.label)}"`;
        if (f.type === 'text') return `<input class="agps-input" data-k="${f.key}" value="${esc(v)}" placeholder="اكتب كلمة الدخول" maxlength="40"${L}>`;
        if (f.type === 'number') return `<div class="agps-stepper"><button type="button" class="agps-step" data-step="-1" data-f="${f.key}" aria-label="إنقاص">−</button><input class="agps-num" type="text" inputmode="numeric" data-n="${f.key}" value="${v}"${L}><button type="button" class="agps-step" data-step="1" data-f="${f.key}" aria-label="زيادة">+</button></div>`;
        if (f.type === 'toggle') return `<button type="button" class="agps-switch${v ? ' on' : ''}" role="switch" aria-checked="${v}" data-t="${f.key}"${L}><span class="agps-knob"></span></button>`;
        return `<div class="agps-seg" role="group"${L}>${f.options.map((o, i) => `<button type="button" data-o="${f.key}" data-i="${i}" aria-pressed="${v === o[0]}" class="agps-seg-btn${v === o[0] ? ' on' : ''}">${esc(o[1])}</button>`).join('')}</div>`;
    };
    grid.innerHTML = SECTIONS.map((s, i) => `<section class="agps-card" style="grid-column:${s.full ? '1 / -1' : 'auto'};animation-delay:${i * .07}s"><div class="agps-card-head"><span class="agps-card-ico" data-t="${s.title}" aria-hidden="true"></span><span class="agps-card-title">${s.title}</span></div><div>${FIELDS.filter(f => f.section === s.n).map(f => `<div class="agps-row" data-row="${f.key}"><div class="agps-label"><div class="agps-label-text"><span class="agps-name">${esc(f.label)}</span>${f.desc ? `<span class="agps-hint">${esc(f.desc)}</span>` : ''}</div></div>${control(f)}</div>`).join('')}</div></section>`).join('');
    const tip = (k) => { if (hints[k]) grid.querySelector(`[data-row="${k}"] .agps-hint`).textContent = hints[k](ui.values[k]); };
    ui.tips = () => Object.keys(hints).forEach(tip); ui.tips();
    const set = (k, v) => {
        ui.values[k] = v; const row = grid.querySelector(`[data-row="${k}"]`), f = field(k);
        if (f.type === 'number') row.querySelector('.agps-num').value = v;
        else if (f.type === 'toggle') { const b = row.querySelector('.agps-switch'); b.classList.toggle('on', v); b.setAttribute('aria-checked', v); }
        else row.querySelectorAll('[data-i]').forEach((b, i) => { const on = f.options[i][0] === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
        tip(k);
    };
    grid.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
        if (d.o) set(d.o, field(d.o).options[+d.i][0]); else if (d.t) set(d.t, !ui.values[d.t]);
        else if (d.f) { const f = field(d.f); set(d.f, Math.max(f.min, Math.min(f.max, +ui.values[d.f] + +d.step))); }
    });
    grid.addEventListener('input', (e) => { const t = e.target; if (t.dataset.k) ui.values[t.dataset.k] = t.value; else if (t.dataset.n) t.value = t.value.replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/\D/g, ''); });
    grid.addEventListener('change', (e) => { const k = e.target.dataset.n; if (k) set(k, sanitize({ ...ui.values, [k]: e.target.value })[k]); });
    return ui;
}

/** عدد البطاقات بالصف: كمبيوتر 4، آيباد (لمس) 3، والأصغر 2 ثم 1 */
export const perRow = () => { const w = innerWidth; return matchMedia('(pointer: coarse)').matches ? (w >= 1000 ? 3 : w >= 600 ? 2 : 1) : (w >= 1280 ? 4 : w >= 900 ? 3 : w >= 600 ? 2 : 1); };
const KICK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.6"></circle><path d="M2.5 20c.6-3.6 3.3-5.6 6.5-5.6s5.9 2 6.5 5.6"></path><line x1="16.5" y1="11" x2="22" y2="11"></line></svg>';
const initial = (n) => [...n].find(c => /[^\s_\d]/.test(c)) || '';
/** صورة الحساب، ولو ما فتحت أو ما عنده: صورة شخصيته */
function face(box, p, alt) { const src = p.avatar || alt; if (!src) return; const im = new Image(); im.alt = ''; im.referrerPolicy = 'no-referrer'; im.onerror = () => { if (alt && im.src !== alt) im.src = alt; else im.remove(); }; im.src = src; box.append(im); }
export function lobbyCard(p, alt) {
    const c = el(`<div class="lob-cell"><div class="lob-p"><div class="lob-pill"><span class="lob-av">${esc(initial(p.name))}</span><span class="lob-name">${esc(p.name)}</span></div><button type="button" class="lob-kick" data-kick="${esc(p.id)}" aria-label="إقصاء ${esc(p.name)}" title="إقصاء">${KICK}</button></div></div>`);
    face(c.querySelector('.lob-av'), p, alt); return c;
}
/** الفائز: صورته بحلقة مضيئة وشارة ‎#1 */
export function winCard(box, p, alt, line, pts) {
    box.innerHTML = `<div class="ws-ring pop"><div class="ws-seal"><span class="ws-av"><span class="ws-av-in">${esc(initial(p.name))}</span></span><span class="ws-rank" dir="ltr">#1</span></div><b class="ws-name">${esc(p.name)}</b><div class="ws-pts">${esc(line)}</div>${pts ? `<div class="ws-pts" id="wsPts">${esc(pts)}</div>` : ''}</div>`;
    face(box.querySelector('.ws-av-in'), p, alt);
}
/** الشاشة القصيرة: الحلقة تصغر بقد الزايد، فالأزرار تبقى باينة بدون سكرول */
export function fitWin() {
    const o = document.getElementById('champ'), r = o.querySelector('.ws-ring'); if (o.hidden || !r) return; r.style.removeProperty('--seal');
    const x = o.scrollHeight - o.clientHeight; if (x > 0) r.style.setProperty('--seal', Math.max(110, r.firstChild.offsetWidth - x - 2) + 'px');
}
/** الشاشات الأعرض من 1920: نفس تكبير js/agp-wide-scale.js، للشاشات الثلاث بس (مو مشهد اللعب) */
export function wideZoom() { const w = innerWidth, z = w <= 1920 ? 1 : Math.min(2, 1 + (w - 1920) / 1280, Math.max(1, innerHeight / 900)); document.documentElement.style.setProperty('--agp-wide-zoom', z.toFixed(2)); }

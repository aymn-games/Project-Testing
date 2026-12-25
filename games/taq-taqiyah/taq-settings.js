/**
 * «طاق طاق طاقية» — تعريف الإعدادات وحفظها. الشاشات نفسها (الإعدادات واللوبي والفوز) من الملف المشترك
 * js/agp-screens.js (docs/SETTINGS_LOBBY_STYLE.md)، وربطها باللعبة بـ taq-game.js.
 */
/** وضع التجربة (‎?demo=1 أو ملف التجربة المستقل): لاعبين آليين ومشاهد تجريبي بدل البث */
export const DEMO = !!window.TAQ_DEMO || /[?&]demo=1\b/.test(location.search);
const FIELDS = [
    { key: 'keyword', type: 'text', section: 1, label: 'كلمة الدخول', default: 'طاقية', placeholder: 'اكتب كلمة الدخول', desc: 'المشاهد يكتبها بالشات عشان يدخل ويجلس بالدائرة.' },
    { key: 'maxPlayers', type: 'number', section: 1, label: 'الحد الأقصى للاعبين', min: 5, max: 24, default: 24, desc: 'الدائرة تكبر وتصغر على عددهم.' },
    { key: 'who', type: 'choice', section: 1, label: 'من يمكنه الانضمام؟', default: 'all', options: [['all', 'الجميع'], ['followers', 'المتابعون فقط']] },
    { key: 'quality', type: 'choice', section: 2, label: 'جودة الرسومات', default: 'auto', options: window.AGPGfx.OPTIONS },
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
function load() { try { return sanitize(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return sanitize(); } }
function save(v) { v = sanitize(v); try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* بدون تخزين */ } return v; }
export const S = { FIELDS, SECTIONS, sanitize, defaults: () => sanitize(), load, save };

/** تطبيع كلمة الشات قبل المقارنة: الهمزات والتشكيل والتاء المربوطة و«ال» */
export const norm = (t) => String(t == null ? '' : t).normalize('NFKC').trim().replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).map(w => w.replace(/^ال/, '')).join('');

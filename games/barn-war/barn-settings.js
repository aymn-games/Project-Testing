/**
 * غارة الدجاج — تعريف الإعدادات (شاشة الإعدادات الموحّدة js/agp-screens.js — docs/SETTINGS_LOBBY_STYLE.md).
 *
 * الحفظ بـ localStorage 'barn-settings' بنفس الشكل اللي يقراه اللوبي وشاشة اللعب:
 *   { teams:[{L,color,name,kw}], minutes, raid, max, who:'all'|'followers', gifts, giftIds:{shoe,double,cart,gold}, quality, raw }
 * raw = قيم الشاشة نفسها (فيها أسماء وكلمات كل الفرق حتى المخفية) عشان ترجع كما هي.
 */
(function (root) {
    'use strict';
    var KEY = 'barn-settings', V = 3;
    // الفرق: حرف الحظيرة ولونها ثابتين (نفس ألوان المشهد بـ barn3d.js)
    var TEAMS = [
        { L: 'A', c: '#3b82f6', color: 'الأزرق', kw: 'مثلاً: أزرق' }, { L: 'B', c: '#ec4899', color: 'الوردي', kw: 'مثلاً: وردي' },
        { L: 'C', c: '#22c55e', color: 'الأخضر', kw: 'مثلاً: أخضر' }, { L: 'D', c: '#f97316', color: 'البرتقالي', kw: 'مثلاً: برتقالي' }
    ];
    // قدرات الهدايا (المفتاح بـ giftIds ← الهدية الافتراضية من assets/tiktok-gifts/tiktok-gifts.js)
    var ABILITIES = [
        { key: 'gShoe', id: 'shoe', label: 'حذاء سريع', desc: 'ركض أسرع 20 ثانية (تتجمّع لين دقيقة)', default: 'ice-cream' },
        { key: 'gDouble', id: 'double', label: 'مضاعف', desc: 'الحمولة التالية تُحسب مرتين (تنحفظ لو تكررت)', default: 'rosa' },
        { key: 'gCart', id: 'cart', label: 'عربة', desc: 'حمل 3 دجاجات 30 ثانية (تتجمّع لين دقيقة)', default: 'hat-and-mustache' },
        { key: 'gGold', id: 'gold', label: 'دجاجة ذهبية', desc: 'تخرج بخمس نقاط، وبعد قفل القن تدخل حظيرة فريقه', default: 'corgi' }
    ];
    function giftList() {
        var G = root.AymanGamesPlatform && root.AymanGamesPlatform.tiktokGifts;
        return G ? G.list.map(function (g) { return { id: g.id, name: g.label, coins: g.coins, img: G.iconUrl(g) }; }) : [];
    }
    var Q = (root.AGPGfx && root.AGPGfx.OPTIONS) || [['auto', 'تلقائي'], ['min', 'ضعيفة جداً'], ['low', 'ضعيفة'], ['mid', 'متوازنة'], ['high', 'قوية']];

    var FIELDS = [];
    TEAMS.forEach(function (t, i) {
        var show = function (v) { return i < v.teams; };
        FIELDS.push({ key: 'name' + t.L, type: 'text', section: i + 1, label: 'اسم الفريق', placeholder: 'فريق ' + t.L, default: 'فريق ' + t.L, desc: 'حظيرة ' + t.L + ' باللون ' + t.color, dot: t.c, showIf: show });
        FIELDS.push({ key: 'kw' + t.L, type: 'text', section: i + 1, label: 'كلمة الدخول', placeholder: t.kw, default: '', desc: 'يكتبها المشاهد بالشات عشان ينضم للفريق', showIf: show });
    });
    FIELDS.push(
        { key: 'teams', type: 'choice', section: 5, label: 'عدد الفرق', default: 2, desc: 'من فريقين إلى 4 فرق. حظائر الفرق تحمل الحروف من A إلى D.', options: [[2, 'فريقان'], [3, '3 فرق'], [4, '4 فرق']] },
        { key: 'minutes', type: 'choice', section: 5, label: 'مدة الجولة', default: 3, desc: 'تخرج الدجاجة الذهبية في منتصف الوقت (ومع 4 فرق دجاجتين ذهبيتين).', options: [[3, '3 دقائق'], [4, '4 دقائق'], [5, '5 دقائق']] },
        { key: 'raid', type: 'choice', section: 5, label: 'وقت السرقة', default: 30, desc: 'آخر وقت الجولة يُغلق فيه القن ولا يبقى إلا السرقة بين الحظائر.', options: [[30, '30 ثانية'], [45, '45 ثانية'], [60, 'دقيقة']] },
        { key: 'max', type: 'number', section: 5, label: 'الحد الأقصى للاعبين', min: 4, max: 200, step: 4, default: 200, desc: 'يتوزّع بالتساوي على الفرق.' },
        { key: 'who', type: 'choice', section: 5, label: 'من يمكنه الانضمام؟', default: 'all', options: [['all', 'الجميع'], ['followers', 'المتابعون فقط']] },
        { key: 'quality', type: 'choice', section: 5, label: 'جودة الرسومات', default: 'auto', options: Q,
          descs: { auto: 'يختار اللي يناسب جهازك، ويخفف لحاله لو صار تقطيع.', min: 'لأضعف الأجهزة: أقل دقة وبدون ظلال.', low: 'للأجهزة الضعيفة: دقة أقل وبدون ظلال.', mid: 'مناسبة لأغلب الأجهزة.', high: 'أوضح صورة وظلال ناعمة. للأجهزة القوية.' } },
        { key: 'gifts', type: 'toggle', section: 6, label: 'تفعيل الهدايا', default: false, desc: 'كل هدية من لاعب باللوبي تنحسب: تكرارها يمدد وقتها، واللي توصل قبل بداية الجولة تشتغل أول ما تبدأ.' }
    );
    ABILITIES.forEach(function (a) { FIELDS.push({ key: a.key, type: 'gift', section: 6, label: a.label, desc: a.desc, default: a.default, gifts: giftList, showIf: ['gifts', true] }); });
    var SECTIONS = TEAMS.map(function (t, i) { return { n: i + 1, title: 'حظيرة ' + t.L }; }).concat([{ n: 5, title: 'المباراة', full: true }, { n: 6, title: 'الهدايا', full: true }]);

    function field(k) { return FIELDS.find(function (f) { return f.key === k; }); }
    function defaults() { var o = {}; FIELDS.forEach(function (f) { if (f.type !== 'info') o[f.key] = f.default; }); return o; }
    function sanitize(v) {
        var d = defaults(), out = {}; v = v || {};
        FIELDS.forEach(function (f) {
            var x = v[f.key];
            if (f.type === 'number') { x = Math.round(+x); out[f.key] = isFinite(x) ? Math.min(f.max, Math.max(f.min, x)) : d[f.key]; }
            else if (f.type === 'text') out[f.key] = typeof x === 'string' ? x.slice(0, 40) : d[f.key];
            else if (f.type === 'toggle') out[f.key] = typeof x === 'boolean' ? x : d[f.key];
            else if (f.type === 'gift') out[f.key] = typeof x === 'string' && x ? x : d[f.key];
            else out[f.key] = f.options.some(function (o) { return o[0] === x; }) ? x : d[f.key];
        });
        return out;
    }
    /** قيم الشاشة ← الشكل اللي يقراه اللوبي وشاشة اللعب. */
    function toGame(v) {
        v = sanitize(v);
        var giftIds = {}; ABILITIES.forEach(function (a) { giftIds[a.id] = v[a.key]; });
        return {
            teams: TEAMS.slice(0, v.teams).map(function (t) { return { L: t.L, color: t.c, name: String(v['name' + t.L] || '').trim() || 'فريق ' + t.L, kw: String(v['kw' + t.L] || '').trim() }; }),
            minutes: v.minutes, raid: v.raid, max: v.max, who: v.who, gifts: !!v.gifts, giftIds: giftIds, quality: v.quality, raw: Object.assign({ v: V }, v)
        };
    }
    /** المحفوظ ← قيم الشاشة. الحفظ القديم (قبل الشاشة الموحّدة) ينقرى من الشكل نفسه. */
    function load() {
        var s = null; try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { }
        if (!s) return defaults();
        if (s.raw && s.raw.v === V) return sanitize(s.raw);
        var v = defaults(), teams = Array.isArray(s.teams) ? s.teams : [];
        if (teams.length) v.teams = Math.max(2, Math.min(4, teams.length));
        teams.forEach(function (t) { if (t && t.L) { v['name' + t.L] = t.name || v['name' + t.L]; v['kw' + t.L] = t.kw || ''; } });
        ['minutes', 'raid', 'max'].forEach(function (k) { if (s[k] != null) v[k] = +s[k]; });
        if (s.who) v.who = s.who; if (s.gifts != null) v.gifts = !!s.gifts; if (s.quality) v.quality = s.quality;
        ABILITIES.forEach(function (a) { if (s.giftIds && s.giftIds[a.id]) v[a.key] = s.giftIds[a.id]; });
        return sanitize(v);
    }
    function save(v) { v = sanitize(v); try { localStorage.setItem(KEY, JSON.stringify(toGame(v))); } catch (e) { } return v; }
    root.BarnSettings = { FIELDS: FIELDS, SECTIONS: SECTIONS, TEAMS: TEAMS, ABILITIES: ABILITIES, field: field, defaults: defaults, sanitize: sanitize, toGame: toGame, load: load, save: save, giftList: giftList };
}(window));

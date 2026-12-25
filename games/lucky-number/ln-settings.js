/**
 * «رقم الحظ» — تعريف الإعدادات لشاشة الإعدادات المعتمدة (AGPScreens.mountSettings بـjs/agp-screens.js).
 * الحفظ بـlocalStorage 'lucky-number-settings' بنفس شكله القديم، ومعه الصوت (vol) من نافذة الإيقاف.
 */
(function (root) {
    'use strict';
    var KEY = 'lucky-number-settings', TIMES = [[10, '10'], [15, '15'], [20, '20'], [30, '30']];
    var FIELDS = [
        { key: 'name1', type: 'text', section: 1, label: 'اسم الفريق', default: 'الفريق الأول', len: 18 },
        { key: 'kw1', type: 'text', section: 1, label: 'كلمة الدخول', desc: 'يكتبها المشاهد بالشات ويدخل هالفريق', default: '1', len: 16 },
        { key: 'name2', type: 'text', section: 2, label: 'اسم الفريق', default: 'الفريق الثاني', len: 18 },
        { key: 'kw2', type: 'text', section: 2, label: 'كلمة الدخول', desc: 'يكتبها المشاهد بالشات ويدخل هالفريق', default: '2', len: 16 },
        { key: 'size', type: 'choice', section: 3, label: 'عدد اللاعبين بكل فريق', desc: 'هذولا الأساسيين ويلعبون بالدور، والباقين احتياط', default: 8, options: [[4, '4'], [6, '6'], [8, '8']] },
        { key: 'max', type: 'number', section: 3, label: 'الحد الأقصى لكل فريق', desc: 'الأساسيين مع الاحتياط', min: 4, max: 50, default: 30 },
        { key: 'turn', type: 'choice', section: 4, label: 'وقت الدور (ثانية)', default: 15, options: TIMES },
        { key: 'mins', type: 'choice', section: 4, label: 'مدة المواجهة (دقيقة)', desc: 'لو خلص الوقت يفوز الفريق اللي باقي له لاعبين أكثر', default: 15, options: TIMES }
    ];
    var SECTIONS = [{ n: 1, title: 'الفريق الأول' }, { n: 2, title: 'الفريق الثاني' }, { n: 3, title: 'اللاعبين' }, { n: 4, title: 'المباراة' }];

    function sanitize(v) {
        var out = {}; v = v || {};
        FIELDS.forEach(function (f) {
            var x = v[f.key];
            if (f.type === 'text') out[f.key] = (typeof x === 'string' ? x.trim().slice(0, f.len) : '') || f.default;
            else if (f.type === 'number') { x = Math.round(+x); out[f.key] = x > 0 ? Math.min(f.max, Math.max(f.min, x)) : f.default; }
            else out[f.key] = f.options.some(function (o) { return o[0] === x; }) ? x : f.default;
        });
        out.max = Math.max(out.max, out.size); // الحد ما يقل عن عدد الأساسيين
        var vol = v.vol == null ? 50 : +v.vol; out.vol = vol >= 0 && vol <= 100 ? vol : 50;
        return out;
    }
    function load() { try { return sanitize(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return sanitize(); } }
    function save(v) { v = sanitize(v); try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} return v; }
    root.LNSettings = { FIELDS: FIELDS, SECTIONS: SECTIONS, sanitize: sanitize, load: load, save: save };
}(window));

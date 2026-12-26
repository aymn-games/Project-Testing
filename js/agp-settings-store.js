/**
 * حفظ إعدادات المباراة لكل لعبة — window.AGPSettingsStore
 *
 * أي خيار يغيّره الستريمر بشاشة الإعدادات ينحفظ على طول بالمتصفح (نفس الجهاز)،
 * ويرجع له كل مرة يفتح اللعبة، حتى لو طلع ورجع أو سكّر المتصفح.
 * كل لعبة لها مفتاحها (agp:settings:<اللعبة>) من مسار الصفحة games/<اللعبة>/.
 *
 * القيمة المحفوظة ما تنقبل إلا إذا كانت صالحة لتعريف الخيار الحالي:
 *   - رقم (type:'number') بين min وmax، وإلا يرجع الافتراضي.
 *   - خيارات (options) رقم خيار موجود.
 *   - غيرها: نفس نوع القيمة الافتراضية.
 * فلو تغيّرت خيارات لعبة بتحديث، القديم الغلط ما يخرّب الشاشة.
 *
 * الاستخدام (قالب شاشة الإعدادات x-dc):
 *   values: AGPSettingsStore.load(SETTINGS.flatMap(s=>s.rows))
 *   componentDidUpdate(){ if (this._savedVals !== this.state.values) { this._savedVals = this.state.values; AGPSettingsStore.save(this.state.values); } }
 *
 * كلمة الدخول وأسماء الفرق المشتركة بين الألعاب تبقى بـjs/agp-shared-prefs.js (تُطبَّق فوق هذي).
 */
(function () {
    'use strict';

    var PREFIX = 'agp:settings:';

    function gameId() {
        var m = /\/games\/([^/]+)\//.exec(location.pathname);
        return m ? m[1] : location.pathname.replace(/[^a-z0-9_-]+/gi, '-');
    }
    function key() { return PREFIX + gameId(); }

    function readSaved() {
        try {
            var d = JSON.parse(localStorage.getItem(key()) || 'null');
            return d && typeof d === 'object' ? d : {};
        } catch (e) { return {}; }
    }

    function valid(row, v) {
        var d = row.default;
        if (v === undefined) return false;
        if (row.type === 'number') {
            var n = Number(v);
            if (v === '' || v === null || !isFinite(n)) return false;
            if (row.min != null && n < row.min) return false;
            if (row.max != null && n > row.max) return false;
            return true;
        }
        if (Array.isArray(row.options) && typeof d === 'number') {
            return typeof v === 'number' && v >= 0 && v < row.options.length && Math.floor(v) === v;
        }
        if (d === null || d === undefined) return v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
        if (Array.isArray(d)) return Array.isArray(v);
        return typeof v === typeof d;
    }

    /** rows = تعريفات الخيارات [{key, default, type?, min?, max?, options?}] → القيم (المحفوظ الصالح، وإلا الافتراضي). */
    function load(rows) {
        var saved = readSaved(), out = {};
        (rows || []).forEach(function (r) {
            if (!r || !r.key) return;
            out[r.key] = valid(r, saved[r.key]) ? (r.type === 'number' ? Number(saved[r.key]) : saved[r.key]) : r.default;
        });
        return out;
    }

    var _t = null, _pending = null;
    function flush() {
        if (!_pending) return;
        try { localStorage.setItem(key(), JSON.stringify(_pending)); } catch (e) {}
        _pending = null;
    }
    /** يحفظ القيم (يجمع الضغطات المتتالية بحفظة وحدة). */
    function save(values) {
        if (!values || typeof values !== 'object') return;
        _pending = Object.assign({}, values);
        clearTimeout(_t); _t = setTimeout(flush, 150);
    }
    addEventListener('pagehide', flush);

    window.AGPSettingsStore = { load: load, save: save, flush: flush, key: key };
})();

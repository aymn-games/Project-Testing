/**
 * الوضع الفاتح/الغامق لشاشة إعدادات المباراة (css/agp-settings-screen.css).
 * الفاتح = ألوان المنصة الحالية، والغامق = نفسها بدرجة أعمق.
 * يُحمَّل بالـ<head> قبل الرسم عشان ما يومض، ويحفظ اختيار المستخدم
 * (localStorage: agp-theme) فيطلع نفس الوضع بكل الألعاب.
 * أي زر فيه data-agps-theme-toggle يبدّل الوضع (تفويض نقرات على document،
 * فيشتغل حتى لو انرسم الزر بعدين داخل قالب x-dc).
 */
(function () {
    'use strict';
    var KEY = 'agp-theme';
    var root = document.documentElement;
    function read() { try { var t = localStorage.getItem(KEY); return t === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; } }
    function apply(t) { root.setAttribute('data-agps-theme', t); }
    apply(read());
    document.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest && e.target.closest('[data-agps-theme-toggle]');
        if (!btn) return;
        var t = root.getAttribute('data-agps-theme') === 'dark' ? 'light' : 'dark';
        apply(t);
        try { localStorage.setItem(KEY, t); } catch (err) {}
    });
    // تبويب ثاني غيّر الوضع → نطبقه هنا بعد
    window.addEventListener('storage', function (e) { if (e.key === KEY) apply(read()); });
})();

/**
 * «برا السالفة» — شكل شخصية كل لاعب.
 *
 * الشخصيات هي شخصيات البروفايل المشتركة (docs/CHARACTERS.md): ملامحها وصورتها
 * الثنائية من games/mafia/mafia-looks.js (window.MafiaLooks)، والثلاثية الأبعاد من
 * js/agp-vrm-characters.js (makeVrmRig) بنفس الشكل.
 *   - صاحب الحساب: شكله المحفوظ بالبروفايل (الخادم يرسله بـ cl).
 *   - بدون حساب: شخصية جاهزة ثابتة من اسمه و«رقم شكله» (p.look) — زر «غيّر شكلي» بالجوال يغيّر الرقم.
 *
 * window.OCLooks = { full(p), avatarSvg(p, size), fromProfile(p) }
 * يحتاج mafia-looks.js قبله بالصفحة.
 */
(function () {
    'use strict';
    var L = function () { return window.MafiaLooks; };
    var cache = new Map();

    function hash(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

    /** وحدة من الشخصيات الجاهزة (MafiaLooks.defaultLook — نفس seededLook بـ agp-vrm-characters.js، والجنس كمان من البذرة) */
    function seeded(seed) { return L().defaultLook(seed); }

    /** الشكل الكامل للاعب ({id, name, look, cl}) */
    function full(p) {
        if (p == null) return seeded('x');
        if (typeof p === 'number') p = { look: p, name: '' };
        var key = p.cl ? 'cl:' + JSON.stringify(p.cl) : 's:' + (p.name || '') + ':' + (p.look | 0);
        var v = cache.get(key);
        if (!v) {
            v = p.cl ? L().fitGender(JSON.parse(JSON.stringify(p.cl))) : seeded((p.name || '') + ':' + (p.look | 0));
            cache.set(key, v); if (cache.size > 400) cache.delete(cache.keys().next().value);
        }
        return v;
    }
    function avatarSvg(p, size) { return L().avatarSVG(full(p), size || 40); }
    function fromProfile(p) { return !!(p && p.cl); }

    window.OCLooks = { full: full, avatarSvg: avatarSvg, fromProfile: fromProfile };
})();

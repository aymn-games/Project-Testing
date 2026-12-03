/**
 * «خارج التغطية» — شكل شخصية كل لاعب.
 *
 * الشخصيات هي شخصيات البروفايل المشتركة (docs/CHARACTERS.md): ملامحها وصورتها
 * الثنائية من games/mafia/mafia-looks.js (window.MafiaLooks)، والثلاثية الأبعاد من
 * js/agp-vrm-characters.js (makeVrmRig) بنفس الشكل.
 *   - صاحب الحساب: شكله المحفوظ بالبروفايل (الخادم يرسله بـ cl).
 *   - بدون حساب: شكل ثابت من اسمه و«رقم شكله» (p.look) — زر «غيّر شكلي» بالجوال يغيّر الرقم.
 *
 * window.OCLooks = { full(p), avatarSvg(p, size), fromProfile(p) }
 * يحتاج mafia-looks.js قبله بالصفحة.
 */
(function () {
    'use strict';
    var L = function () { return window.MafiaLooks; };
    var cache = new Map();

    function hash(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

    /** نفس طريقة seededLook بـ agp-vrm-characters.js (الجنس كمان من البذرة) */
    function seeded(seed) {
        var M = L(), x = hash(seed) || 1;
        var r = function (n) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
        var girl = r(2) === 1, o = girl ? M.GENDER.girl : M.GENDER.boy, hair = o.hair[r(o.hair.length)];
        var look = { girl: girl ? 1 : 0, skin: r(M.SKIN.length), hair: hair, hairC: r(M.HAIR_C.length), shirt: r(M.SHIRT.length), pants: r(M.PANTS.length), outfit: (girl ? [0, 4, 2, 3] : [1, 2, 3])[r(girl ? 4 : 3)], accs: 0, accC: M.ACC_DEF.slice() };
        if (girl && r(3)) { var a = o.acc.filter(function (i) { return i < 8 && i !== 6; }); if (a.length) look.accs = 1 << a[r(a.length)]; }
        return M.fitGender(look);
    }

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

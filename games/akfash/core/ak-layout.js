/**
 * «صِدها» — توزيع الرموز الثمانية داخل الكرت الدائري.
 *
 * الكرت دائرة نصف قطرها 1 ومركزها (0,0). كل رمز يرجع { id, x, y, h, rot }:
 *   (x, y) مركز الرمز · h نص عرض مربع الصورة (نسبة من نصف قطر الكرت) · rot زاوية التدوير.
 * رسومات الرموز كلها داخل دائرة نصف قطرها 0.89 من نص عرض مربعها (tools/akfash-symbols)،
 * فنعتبر «دائرة الرمز» = ART_R · h، وهي اللي نمنع تداخلها وخروجها من الكرت — والتدوير
 * بأي زاوية ما يطلّع شي من هالدائرة، فما يصير قص.
 *
 * التوزيع حتمي من بذرة (seed): نفس البذرة = نفس المواضع والأحجام والزوايا، فالكرت
 * يتوزع مرة وحدة لما يطلع، ويبقى بنفس شكله مهما انعاد رسم الشاشة.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else { root.AKFASH = root.AKFASH || {}; root.AKFASH.Layout = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var ART_R = 0.9;        // دائرة الرسمة من مربعها (الفعلي 0.89)
    var EDGE = 0.92;        // أبعد نقطة يوصلها أي رمز من مركز الكرت (يبقى هامش للإطار)
    var GAP = 0.025;        // أقل مسافة بين رمزين
    var MIN_H = 0.19;       // أصغر رمز (قطره ≈ 17% من قطر الكرت) — عشان ما يصير صغير لدرجة ما ينعرف
    var MAX_H = 0.4;

    function hashSeed(s) {
        var h = 2166136261 >>> 0, str = String(s);
        for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
        return h;
    }
    /** مولّد أرقام عشوائية حتمي (mulberry32) */
    function rng(seed) {
        var a = hashSeed(seed);
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            var t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function fits(items, k, x, y, h) {
        var r = ART_R * h;
        if (Math.sqrt(x * x + y * y) + r > EDGE - 0.001) return false;   // هامش صغير يغطي تقريب الأرقام
        for (var i = 0; i < items.length; i++) {
            if (i === k) continue;
            var o = items[i], dx = o.x - x, dy = o.y - y;
            if (Math.sqrt(dx * dx + dy * dy) < r + ART_R * o.h + GAP) return false;
        }
        return true;
    }

    /** أحجام متنوعة: رمز كبير، 2-3 متوسطة، والباقي صغيرة — بترتيب تنازلي */
    function pickSizes(rand, n, shrink) {
        var out = [];
        for (var i = 0; i < n; i++) {
            var base = i === 0 ? 0.33 + rand() * 0.05 : i < 3 + Math.floor(rand() * 2) ? 0.26 + rand() * 0.05 : 0.2 + rand() * 0.04;
            out.push(Math.max(MIN_H, base * shrink));
        }
        return out.sort(function (a, b) { return b - a; });
    }

    /**
     * @param {number[]} ids رموز الكرت (8)
     * @param {string|number} seed
     * @returns {{id:number,x:number,y:number,h:number,rot:number}[]}
     */
    function layoutCard(ids, seed) {
        var rand = rng(seed), n = ids.length;
        for (var attempt = 0; attempt < 400; attempt++) {
            var shrink = Math.max(0.72, 1 - attempt * 0.004);
            var sizes = pickSizes(rand, n, shrink), items = [], ok = true;
            for (var i = 0; i < n && ok; i++) {
                var h = sizes[i], placed = false, lim = EDGE - ART_R * h;
                for (var tries = 0; tries < 250 && !placed; tries++) {
                    // نقطة عشوائية منتظمة داخل الدائرة المسموحة
                    var rr = lim * Math.sqrt(rand()), th = rand() * Math.PI * 2;
                    var x = rr * Math.cos(th), y = rr * Math.sin(th);
                    if (fits(items, -1, x, y, h)) { items.push({ x: x, y: y, h: h }); placed = true; }
                }
                ok = placed;
            }
            if (!ok) continue;
            // تكبير تدريجي يملأ الفراغات بدون تداخل
            for (var pass = 0; pass < 30; pass++) {
                var grew = false;
                for (var k = 0; k < n; k++) {
                    var nh = Math.min(MAX_H, items[k].h + 0.006);
                    if (nh > items[k].h && fits(items, k, items[k].x, items[k].y, nh)) { items[k].h = nh; grew = true; }
                }
                if (!grew) break;
            }
            // الرموز تتوزع على الأحجام عشوائياً (مو دايم أول رمز هو الكبير)
            var order = ids.slice();
            for (var j = order.length - 1; j > 0; j--) { var z = Math.floor(rand() * (j + 1)), t = order[j]; order[j] = order[z]; order[z] = t; }
            return items.map(function (it, q) {
                return { id: order[q], x: round(it.x), y: round(it.y), h: round(it.h, true), rot: Math.floor(rand() * 360) };
            });
        }
        // احتياطي (ما يوصل له عملياً): حلقة ثابتة مضمونة
        return fallback(ids, rand);
    }
    function round(v, down) { var f = 10000; return (down ? Math.floor(v * f) : Math.round(v * f)) / f; }

    function fallback(ids, rand) {
        var n = ids.length, h = MIN_H, ring = EDGE - ART_R * h - 0.01;
        return ids.map(function (id, i) {
            if (i === 0) return { id: id, x: 0, y: 0, h: 0.3, rot: Math.floor(rand() * 360) };
            var a = (i - 1) / (n - 1) * Math.PI * 2;
            return { id: id, x: round(ring * Math.cos(a)), y: round(ring * Math.sin(a)), h: h, rot: Math.floor(rand() * 360) };
        });
    }

    /** يتحقق من توزيع: داخل الكرت، بدون تداخل، وبدون رمز أصغر من الحد. يرجع مصفوفة أخطاء (فاضية = سليم). */
    function verifyLayout(items) {
        var errs = [];
        items.forEach(function (it, i) {
            if (it.h < MIN_H - 1e-9) errs.push('symbol ' + it.id + ' too small (' + it.h + ')');
            if (Math.sqrt(it.x * it.x + it.y * it.y) + ART_R * it.h > EDGE + 1e-6) errs.push('symbol ' + it.id + ' leaves the card');
            for (var j = i + 1; j < items.length; j++) {
                var o = items[j], d = Math.sqrt(Math.pow(o.x - it.x, 2) + Math.pow(o.y - it.y, 2));
                if (d < ART_R * (it.h + o.h) - 1e-6) errs.push('symbols ' + it.id + ',' + o.id + ' overlap');
            }
        });
        return errs;
    }

    return { layoutCard: layoutCard, verifyLayout: verifyLayout, rng: rng, ART_R: ART_R, EDGE: EDGE, MIN_H: MIN_H, GAP: GAP };
});

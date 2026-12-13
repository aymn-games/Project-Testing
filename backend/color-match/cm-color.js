/**
 * «طابق اللون» — حساب نسبة التطابق بين لون اللاعب واللون الصحيح.
 *
 * المقارنة بالفرق اللوني كما تشوفه العين (CIEDE2000 بفضاء Lab)، مو بأرقام RGB:
 * لونين متقاربين بالعين ياخذون نسبة عالية حتى لو أرقامهم بعيدة، والعكس.
 *
 * نسبة المنطقة = 100 × e^-(ΔE/SOFT)^POW
 *   ΔE 2 (ما يبان الفرق) ≈ 98% · ΔE 5 ≈ 92% · ΔE 10 ≈ 79% · ΔE 20 ≈ 50% · ΔE 30 ≈ 26%
 * نسبة الشعار = متوسط المناطق موزون بمساحتها (مع حد أدنى عشان التفاصيل الصغيرة لها وزن).
 * المنطقة اللي ما تلوّنت = 0%.
 */
'use strict';

var SOFT = 25, POW = 1.6;
var AREA_SHARE = 0.7;   // 70% من وزن المنطقة من مساحتها، و30% بالتساوي بين المناطق

function parseHex(hex) {
    var s = String(hex || '').trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(s)) s = s.replace(/./g, function (c) { return c + c; });
    if (!/^[0-9a-f]{6}$/i.test(s)) return null;
    var n = parseInt(s, 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
function normHex(hex) {
    var c = parseHex(hex);
    return c ? '#' + c.map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join('') : null;
}

function toLab(rgb) {
    var lin = rgb.map(function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    var x = (lin[0] * 0.4124564 + lin[1] * 0.3575761 + lin[2] * 0.1804375) / 0.95047;
    var y = (lin[0] * 0.2126729 + lin[1] * 0.7151522 + lin[2] * 0.0721750);
    var z = (lin[0] * 0.0193339 + lin[1] * 0.1191920 + lin[2] * 0.9503041) / 1.08883;
    var f = function (t) { return t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116; };
    var fx = f(x), fy = f(y), fz = f(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** CIEDE2000 (Sharma 2005). */
function deltaE(lab1, lab2) {
    var rad = Math.PI / 180, deg = 180 / Math.PI;
    var L1 = lab1[0], a1 = lab1[1], b1 = lab1[2], L2 = lab2[0], a2 = lab2[1], b2 = lab2[2];
    var C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cb = (C1 + C2) / 2;
    var G = 0.5 * (1 - Math.sqrt(Math.pow(Cb, 7) / (Math.pow(Cb, 7) + Math.pow(25, 7))));
    var a1p = (1 + G) * a1, a2p = (1 + G) * a2;
    var C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
    var h = function (b, a) { if (b === 0 && a === 0) return 0; var v = Math.atan2(b, a) * deg; return v < 0 ? v + 360 : v; };
    var h1p = h(b1, a1p), h2p = h(b2, a2p);
    var dLp = L2 - L1, dCp = C2p - C1p, dhp = 0;
    if (C1p * C2p !== 0) { dhp = h2p - h1p; if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360; }
    var dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(dhp / 2 * rad);
    var Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2, hbp = h1p + h2p;
    if (C1p * C2p !== 0) { if (Math.abs(h1p - h2p) > 180) hbp += h1p + h2p < 360 ? 360 : -360; hbp /= 2; }
    var T = 1 - 0.17 * Math.cos((hbp - 30) * rad) + 0.24 * Math.cos(2 * hbp * rad) + 0.32 * Math.cos((3 * hbp + 6) * rad) - 0.20 * Math.cos((4 * hbp - 63) * rad);
    var dTheta = 30 * Math.exp(-Math.pow((hbp - 275) / 25, 2));
    var Rc = 2 * Math.sqrt(Math.pow(Cbp, 7) / (Math.pow(Cbp, 7) + Math.pow(25, 7)));
    var Sl = 1 + 0.015 * Math.pow(Lbp - 50, 2) / Math.sqrt(20 + Math.pow(Lbp - 50, 2));
    var Sc = 1 + 0.045 * Cbp, Sh = 1 + 0.015 * Cbp * T;
    var Rt = -Math.sin(2 * dTheta * rad) * Rc;
    return Math.sqrt(Math.pow(dLp / Sl, 2) + Math.pow(dCp / Sc, 2) + Math.pow(dHp / Sh, 2) + Rt * (dCp / Sc) * (dHp / Sh));
}

/** نسبة تطابق لونين (0–100). لون غير صالح = 0. */
function colorScore(target, guess, soft) {
    var t = parseHex(target), g = parseHex(guess);
    if (!t || !g) return 0;
    var d = deltaE(toLab(t), toLab(g));
    return 100 * Math.exp(-Math.pow(d / (soft || SOFT), POW));
}

/** سماحية الحساب لكل مستوى صعوبة: كل ما صغرت لازم اللون يكون أقرب عشان ياخذ نسبة عالية. */
var LEVELS = { easy: 36, normal: SOFT, hard: 16 };

/** وزن كل منطقة (مجموعها 1). */
function weights(regions) {
    var n = regions.length || 1;
    var sumA = regions.reduce(function (s, r) { return s + (r.a || 0); }, 0) || 1;
    return regions.map(function (r) { return AREA_SHARE * (r.a || 0) / sumA + (1 - AREA_SHARE) / n; });
}

/**
 * نسبة تطابق الشعار كامل.
 * @param {{c:string,a:number}[]} regions الألوان الصحيحة ومساحاتها
 * @param {Object<number,string>} painted لون اللاعب لكل منطقة (اللي ما تلوّنت ما تكون موجودة)
 * @param {number} [soft] سماحية الفرق (من LEVELS)، الافتراضي SOFT
 * @returns {{score:number, parts:number[]}} النسبة الكلية (منزلة عشرية وحدة) ونسبة كل منطقة
 */
function logoScore(regions, painted, soft) {
    var w = weights(regions), total = 0, parts = [];
    regions.forEach(function (r, i) {
        var g = painted && painted[i];
        var s = g ? colorScore(r.c, g, soft) : 0;
        parts.push(Math.round(s));
        total += s * w[i];
    });
    return { score: Math.round(total * 10) / 10, parts: parts };
}

/** درجة رمادية بنفس سطوع اللون (تلميح «رمادي بدرجات»). */
function grayOf(hex) {
    var c = parseHex(hex); if (!c) return '#808080';
    var y = Math.round(0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]);
    var h = (y < 16 ? '0' : '') + y.toString(16);
    return '#' + h + h + h;
}

module.exports = { LEVELS: LEVELS, parseHex: parseHex, normHex: normHex, toLab: toLab, deltaE: deltaE, colorScore: colorScore, weights: weights, logoScore: logoScore, grayOf: grayOf };

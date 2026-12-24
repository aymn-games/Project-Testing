/**
 * «قلّدها» — تقييم التشابه بين الصوت الأصلي وتقليد اللاعب (بدون مكتبات خارجية).
 *
 * extract(pcm) ← بصمة الصوت كل 20ms بعد قص السكوت من الطرفين:
 *   m = معاملات MFCC (شكل الصوت والنطق) بدون متوسطها، فاختلاف المايك والحنجرة ما يأثر كثير
 *   e = قوة الصوت (0..1) · p = النغمة بأنصاف الدرجات (0 = ما فيه نغمة)
 * compare(ref, att, level) ← {score, tone, pitch, rhythm} كلها 0..100:
 *   tone   النطق/شكل الصوت: مسافة MFCC على مسار DTW (يمطّ الزمن عشان يقارن كل مقطع بمقطعه)
 *   pitch  النغمة: طلوع ونزول الصوت بعد حذف فرق الطبقة (الرجال يقلّد صوت عالي بطبقته ما ينظلم)
 *   rhythm الإيقاع: الطول، وتوزيع القوة على الزمن، وكم انحرف مسار DTW عن الخط المستقيم
 * score للجمل من الثلاثة فوق، وللمؤثرات من sfxDiff بأوزان محسوبة من تقليدات ناس حقيقيين. ما فيه أي عشوائية:
 * نفس التسجيل = نفس النسبة دائماً (sm-game.test.js). اللي ما سجّل صوت = null ويصير 0.
 */
'use strict';

var SR = 24000, HOP = 480, WIN = 1024, NMEL = 28, NC = 12;
var MAX_SEC = 9;

// ---------------------------------------------------------------- جداول جاهزة
var HANN = new Float64Array(WIN), COS = new Float64Array(WIN / 2), SIN = new Float64Array(WIN / 2), REV = new Uint16Array(WIN);
(function () {
    var bits = Math.log2(WIN);
    for (var i = 0; i < WIN; i++) {
        HANN[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (WIN - 1));
        var r = 0; for (var b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
        REV[i] = r;
    }
    for (i = 0; i < WIN / 2; i++) { COS[i] = Math.cos(2 * Math.PI * i / WIN); SIN[i] = -Math.sin(2 * Math.PI * i / WIN); }
})();
var MEL = (function () {
    var mel = function (f) { return 2595 * Math.log10(1 + f / 700); }, inv = function (m) { return 700 * (Math.pow(10, m / 2595) - 1); };
    var lo = mel(90), hi = mel(7600), pts = [], out = [];
    for (var i = 0; i < NMEL + 2; i++) pts.push(inv(lo + (hi - lo) * i / (NMEL + 1)) * WIN / SR);
    for (i = 0; i < NMEL; i++) {
        var a = pts[i], c = pts[i + 1], b = pts[i + 2], w = [];
        for (var k = Math.floor(a); k <= Math.ceil(b); k++) { var v = k <= c ? (k - a) / (c - a) : (b - k) / (b - c); if (v > 0) w.push([k, v]); }
        out.push(w);
    }
    return out;
})();
var DCT = (function () {
    var out = []; for (var c = 1; c <= NC; c++) { var row = []; for (var i = 0; i < NMEL; i++) row.push(Math.cos(Math.PI * c * (i + 0.5) / NMEL) * Math.sqrt(2 / NMEL)); out.push(row); } return out;
})();

function powerSpec(re, im) {
    var n = WIN, i, j, size;
    for (size = 2; size <= n; size <<= 1) {
        var half = size >> 1, step = n / size;
        for (i = 0; i < n; i += size) for (j = 0; j < half; j++) {
            var t = j * step, a = i + j, b = a + half;
            var xr = re[b] * COS[t] - im[b] * SIN[t], xi = re[b] * SIN[t] + im[b] * COS[t];
            re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
    }
}

/** النغمة بطريقة الارتباط الذاتي على نص معدل العينات: يرجع التردد أو 0 */
function pitchAt(x, start) {
    var N = 440, minLag = 10, maxLag = 170, i, l;                 // 12000/10=1200Hz .. 12000/170≈70Hz
    if (start + N + maxLag >= x.length) return 0;
    var e0 = 0; for (i = 0; i < N; i++) e0 += x[start + i] * x[start + i];
    if (e0 < 1e-7 * N) return 0;
    var r = new Float64Array(maxLag + 2), el = 0, best = 0;
    for (i = 0; i < N; i++) el += x[start + minLag - 1 + i] * x[start + minLag - 1 + i];
    for (l = minLag - 1; l <= maxLag; l++) {
        var s = 0; for (i = 0; i < N; i++) s += x[start + i] * x[start + l + i];
        r[l] = s / Math.sqrt(e0 * el + 1e-12);
        var o = x[start + l], n = x[start + l + N]; el += n * n - o * o;
    }
    for (l = minLag; l < maxLag; l++) if (r[l] > best && r[l] >= r[l - 1] && r[l] >= r[l + 1]) best = r[l];
    if (best < 0.55) return 0;
    // أصغر دورة قريبة من الأفضل (بدون هذا يغلط بأوكتاف كامل)
    for (l = minLag; l < maxLag; l++) if (r[l] >= best * 0.9 && r[l] >= r[l - 1] && r[l] >= r[l + 1]) {
        var d = r[l - 1] - 2 * r[l] + r[l + 1], off = d ? 0.5 * (r[l - 1] - r[l + 1]) / d : 0;
        return SR / 2 / (l + off);
    }
    return 0;
}
function median(a) { if (!a.length) return 0; var b = Array.prototype.slice.call(a).sort(function (x, y) { return x - y; }); return b[b.length >> 1]; }

/** @param {Float32Array|Float64Array} pcm عينات -1..1 بمعدل SR. @returns {{m,e,p}|null} null = ما فيه صوت واضح */
function extract(pcm) {
    var len = Math.min(pcm.length, SR * MAX_SEC), i, f;
    if (len < SR * 0.12) return null;
    // فلتر يشيل الهمهمة الواطية (تحت ~80Hz)
    var x = new Float64Array(len + WIN), px = 0, py = 0, a = 0.979;
    for (i = 0; i < len; i++) { var y = a * (py + pcm[i] - px); px = pcm[i]; py = y; x[i] = y; }
    var nf = Math.floor(len / HOP), db = new Float64Array(nf);
    for (f = 0; f < nf; f++) { var s = 0; for (i = 0; i < HOP; i++) s += x[f * HOP + i] * x[f * HOP + i]; db[f] = 10 * Math.log10(s / HOP + 1e-10); }
    var sorted = Array.prototype.slice.call(db).sort(function (p, q) { return p - q; });
    var peak = sorted[Math.max(0, nf - 3)], floor = sorted[Math.floor(nf * 0.1)];
    if (peak < -48) return null;
    var thr = Math.min(Math.max(peak - 34, floor + 8), peak - 12), on = [];
    // البداية والنهاية: إطارين ورا بعض فوق الحد (نقرة إصبع على الزر ما تنحسب)
    var st = -1, en = -1;
    for (f = 0; f < nf - 2; f++) if (db[f] > thr && db[f + 1] > thr && db[f + 2] > thr) { st = f; break; }
    for (f = nf - 1; f >= 2; f--) if (db[f] > thr && db[f - 1] > thr && db[f - 2] > thr) { en = f; break; }
    if (st < 0 || en - st < 4) return null;
    var n = en - st + 1, M = [], E = [], P = [];
    var half = new Float64Array(len >> 1); for (i = 0; i < half.length; i++) half[i] = (x[2 * i] + x[2 * i + 1]) / 2;
    var re = new Float64Array(WIN), im = new Float64Array(WIN), lm = new Float64Array(NMEL);
    for (f = st; f <= en; f++) {
        var b = Math.max(0, f * HOP - (WIN - HOP) / 2 | 0);
        im.fill(0); for (i = 0; i < WIN; i++) re[REV[i]] = (x[b + i] - 0.95 * (b + i ? x[b + i - 1] || 0 : 0)) * HANN[i];
        powerSpec(re, im);
        for (i = 0; i < NMEL; i++) { var w = MEL[i], v = 0; for (var k = 0; k < w.length; k++) { var q = w[k][0]; v += w[k][1] * (re[q] * re[q] + im[q] * im[q]); } lm[i] = v; }
        // أرضية نسبية: ضجيج الغرفة الواطي ما يصير له شكل
        var mx = 0; for (i = 0; i < NMEL; i++) mx = Math.max(mx, lm[i]);
        for (i = 0; i < NMEL; i++) lm[i] = Math.log(lm[i] + mx * 1e-4 + 1e-7);
        M.push(DCT.map(function (row) { var t = 0; for (var j = 0; j < NMEL; j++) t += row[j] * lm[j]; return t; }));
        E.push(Math.max(0, Math.min(1, (db[f] - (peak - 40)) / 40)));
        P.push(db[f] > thr ? pitchAt(half, Math.max(0, (f * HOP >> 1) - 100)) : 0);
        on.push(db[f] > thr);
    }
    // حذف متوسط كل معامل (على الإطارات اللي فيها صوت بس)
    var avg = [];
    for (var c = 0; c < NC; c++) {
        var sum = 0, cnt = 0; for (i = 0; i < n; i++) if (on[i]) { sum += M[i][c]; cnt++; }
        sum /= cnt || 1; avg.push(sum); for (i = 0; i < n; i++) M[i][c] = on[i] ? M[i][c] - sum : 0;
    }
    var pit = P.map(function (v, j) { var w3 = P.slice(Math.max(0, j - 2), j + 3).filter(Boolean); return w3.length < 3 ? 0 : v ? 12 * Math.log2(median(w3) / 55) : 0; });
    var r2 = function (v) { return Math.round(v * 100) / 100; };
    return { a: avg.map(r2), m: M.map(function (r) { return r.map(r2); }), e: E.map(r2), p: pit.map(r2) };
}

function mdist(a, b) { var s = 0; for (var i = 0; i < NC; i++) { var d = a[i] - b[i]; s += d * d; } return Math.sqrt(s); }

function dtw(A, B) {
    var n = A.m.length, m = B.m.length, INF = 1e12, D = new Float64Array((n + 1) * (m + 1)).fill(INF), W = m + 1, i, j;
    var from = new Uint8Array((n + 1) * (m + 1));
    var band = Math.max(12, 0.3 * m, Math.abs(n - m) * 0.2);
    D[0] = 0;
    for (i = 1; i <= n; i++) {
        var cj = i * m / n, lo = Math.max(1, Math.floor(cj - band)), hi = Math.min(m, Math.ceil(cj + band));
        for (j = lo; j <= hi; j++) {
            var c = mdist(A.m[i - 1], B.m[j - 1]) + 4 * Math.abs(A.e[i - 1] - B.e[j - 1]);
            var d = D[(i - 1) * W + j - 1] + c, u = D[(i - 1) * W + j] + c * 1.05 + 0.15, l = D[i * W + j - 1] + c * 1.05 + 0.15;
            var best = d, k = 1; if (u < best) { best = u; k = 2; } if (l < best) { best = l; k = 3; }
            D[i * W + j] = best; from[i * W + j] = k;
        }
    }
    var path = []; i = n; j = m;
    while (i > 0 && j > 0) { path.push([i - 1, j - 1]); var g = from[i * W + j]; if (g === 1) { i--; j--; } else if (g === 2) i--; else if (g === 3) j--; else break; }
    return path.reverse();
}
function resample(a, n) { var o = []; for (var i = 0; i < n; i++) { var x = i * (a.length - 1) / (n - 1), k = Math.floor(x), t = x - k; o.push(a[k] * (1 - t) + (a[Math.min(a.length - 1, k + 1)]) * t); } return o; }
function corr(a, b) {
    var n = a.length, ma = 0, mb = 0, i, sab = 0, sa = 0, sb = 0;
    for (i = 0; i < n; i++) { ma += a[i] / n; mb += b[i] / n; }
    for (i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) * (a[i] - ma); sb += (b[i] - mb) * (b[i] - mb); }
    return sa && sb ? sab / Math.sqrt(sa * sb) : 0;
}

// معايرة: من [قيمة خام ← نسبة] بالاستكمال الخطي. الجمل والمؤثرات لكل واحد مقياسه:
//   speech = المسافة على قد تنوّع الكلام (نفس الجملة من شخص ثاني ≈ 0.8، وجملة غيرها ≈ 1.15)
//   sfx    = معها فرق لون الصوت العام (تقليد قريب ≈ 1.3، صوت ثاني ≈ 1.75، «آآآ» ثابتة ≈ 2.5)
var CAL = {
    speech: [[0.4, 99], [0.6, 92], [0.8, 77], [0.95, 56], [1.05, 36], [1.2, 14], [1.4, 0]],
    sfx: [[0.55, 99], [1, 88], [1.4, 72], [1.8, 48], [2.2, 24], [2.7, 8], [3.3, 0]],
    pitch: [[0.2, 100], [0.6, 96], [1.4, 84], [2.4, 68], [3.5, 42], [5, 18], [7, 0]]
};
function interp(t, v) {
    if (v <= t[0][0]) return t[0][1];
    for (var i = 1; i < t.length; i++) if (v <= t[i][0]) { var a = t[i - 1], b = t[i]; return a[1] + (b[1] - a[1]) * (v - a[0]) / (b[0] - a[0]); }
    return t[t.length - 1][1];
}
// الصعوبة: أس على النسبة (سهل يرفع المتوسط، صعب ينزله)، و0 و100 ما يتغيرون
var LEVELS = { easy: 0.65, normal: 1, hard: 1.55 };

/** تشابه توزيع القوة على الزمن: الارتباط، أو الفرق المباشر (صوت قوته ثابتة مثل السرينة ما له ارتباط) */
function envSim(a, b) { var d = 0; for (var i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]) / a.length; return Math.max(0, corr(a, b), 1 - d / 0.22); }

/** كم يتغيّر شكل الصوت داخل المقطع نفسه (صوت ثابت مثل «آآآ» قيمته واطية) */
var ZERO = []; for (var z = 0; z < NC; z++) ZERO.push(0);
function spread(X) { var s = 0, w = 0; X.m.forEach(function (r, i) { var k = 0.15 + X.e[i]; s += k * mdist(r, ZERO); w += k; }); return s / (w || 1); }

function raw(ref, att) {
    var path = dtw(ref, att), n = ref.m.length, m = att.m.length, i;
    var ts = 0, tw = 0, dev = 0, diffs = [], refV = 0, attV = 0, both = 0;
    path.forEach(function (q) {
        var w = 0.15 + ref.e[q[0]]; ts += w * mdist(ref.m[q[0]], att.m[q[1]]); tw += w;
        dev += Math.abs(q[0] / n - q[1] / m);
        var a = ref.p[q[0]], b = att.p[q[1]]; if (a) refV++; if (b) attV++; if (a && b) { both++; diffs.push(b - a); }
    });
    var off = median(diffs), err = 0;
    diffs.forEach(function (d) { err += Math.min(8, Math.abs(d - off)); });
    return {
        tone: ts / (tw || 1), sr: spread(ref), sa: spread(att), mean: mdist(ref.a, att.a), dev: dev / path.length, perr: diffs.length ? err / diffs.length : 8, off: off,
        voiced: refV / path.length, cover: refV + attV ? 2 * both / (refV + attV) : 0,
        dur: Math.abs(Math.log(m / n)), env: envSim(resample(ref.e, 48), resample(att.e, 48))
    };
}

// ---- نسبة المؤثرات والحيوانات (غير الجمل)
// الأوزان مو تخمين: محسوبة من 528 تقليد سجّلوه ناس حقيقيين لـ153 صوت (VimSketch)، بحيث التقليد الصح
// يغلب تقليد صوت ثاني. ما فيها طبقة الصوت نفسها، فالرجال والبنت سوا. التفاصيل والأرقام بـCHANGELOG.
var W = { tone: 1.779, mean: 0.105, cover: 0.638, dur: 1.255, dev: 3.333, env: 0.876, spread: 0.26, voiced: 1.462, wobble: 0.06, ecorr: 0.645, emean: 0.709, esd: 2.507, beats: 0.163, mod: 1.69 };
// مجموع الفروق ← النسبة (تقليد حقيقي صح وسطه ≈ 6، وتقليد صوت ثاني وسطه ≈ 7.8)
CAL.sim = [[0, 100], [1, 97], [2.5, 92], [3.8, 86], [5, 78], [6, 64], [7, 43], [7.8, 28], [8.8, 14], [10.5, 0]];
function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; }
function sdev(a) { var u = mean(a); return Math.sqrt(mean(a.map(function (v) { return (v - u) * (v - u); }))); }
function smooth(e, k) { return e.map(function (_, i) { return mean(e.slice(Math.max(0, i - k), i + k + 1)); }); }
/** كم دقّة/نبحة/ضحكة بالصوت */
function beats(e) { var x = smooth(e, 2), mx = Math.max.apply(null, x), c = 0, hi = false; x.forEach(function (v) { if (!hi && v > 0.55 * mx) { hi = true; c++; } else if (hi && v < 0.35 * mx) hi = false; }); return c; }
/** سرعة تكرار الصوت: كم من اهتزاز القوة عند كل تردد من 1 لـ18 بالثانية */
function modspec(e) {
    var x = smooth(e, 1), u = mean(x), t = 0;
    var o = [1, 2, 3, 4.5, 6.5, 9, 13, 18].map(function (f) { var c = 0, s = 0; x.forEach(function (v, i) { var w = 2 * Math.PI * f * i * HOP / SR; c += (v - u) * Math.cos(w); s += (v - u) * Math.sin(w); }); var a = Math.sqrt(c * c + s * s) / x.length; t += a * a; return a; });
    t = Math.sqrt(t) || 1; return o.map(function (v) { return v / t; });
}
function sfxDiff(ref, att, R) {
    var vr = ref.p.filter(Boolean), va = att.p.filter(Boolean), re = resample(ref.e, 48), ae = resample(att.e, 48), mr = modspec(ref.e), ma = modspec(att.e), dot = 0;
    mr.forEach(function (v, i) { dot += v * ma[i]; });
    return W.tone * R.tone / ((R.sr + R.sa) / 2 + 2) + W.mean * R.mean + W.cover * (1 - R.cover) + W.dur * R.dur + W.dev * R.dev + W.env * (1 - R.env)
        + W.spread * Math.abs(Math.log((R.sr + 0.01) / (R.sa + 0.01))) + W.voiced * Math.abs(vr.length / ref.p.length - va.length / att.p.length)
        + W.wobble * (vr.length > 4 && va.length > 4 ? Math.min(8, Math.abs(sdev(vr) - sdev(va))) : 3) + W.ecorr * (1 - corr(re, ae))
        + W.emean * Math.abs(mean(re) - mean(ae)) + W.esd * Math.abs(sdev(re) - sdev(ae)) + W.beats * Math.abs(Math.log((beats(ref.e) + 0.5) / (beats(att.e) + 0.5))) + W.mod * (1 - dot);
}

/** الأصل بدون أطرافه الهادية (نهاية التثاؤب مثلاً): بمايك الجوال تضيع تحت صوت الغرفة. null = ما يفرق */
function loudPart(ref) {
    var a = 0, b = ref.e.length - 1; while (a < b && ref.e[a] < 0.5) a++; while (b > a && ref.e[b] < 0.5) b--;
    b++; if (b - a < 8 || b - a > ref.e.length * 0.9) return null;
    return { a: ref.a, m: ref.m.slice(a, b), e: ref.e.slice(a, b), p: ref.p.slice(a, b) };
}
/** @param {boolean} speech الصوت الأصلي جملة (مو مؤثر) */
function compare(ref, att, level, speech) {
    if (!ref || !att) return { score: 0, tone: 0, pitch: 0, rhythm: 0 };
    var one = compareOne(ref, att, level, speech), cut = loudPart(ref), two = cut && compareOne(cut, att, level, speech);
    return two && two.score > one.score ? two : one;
}
function compareOne(ref, att, level, speech) {
    var R = raw(ref, att), sp = (R.sr + R.sa) / 2;
    var tone = speech ? interp(CAL.speech, R.tone / Math.max(1, sp)) : interp(CAL.sfx, (R.tone + 0.5 * R.mean) / (sp + 2));
    var pitch = interp(CAL.pitch, R.perr) * Math.min(1, 0.15 + R.cover);
    var rhythm = 100 * (0.6 * Math.exp(-Math.pow(R.dur / 0.55, 1.6)) + 0.4 * Math.max(0, 1 - R.dev / 0.16)) * (0.4 + 0.6 * R.env);
    // صوت ما له نغمة واضحة (زئير، محرّك): النغمة وزنها يخف والباقي ياخذ مكانها. والنطق أهم بالجمل
    var wp = (speech ? 0.22 : 0.34) * Math.min(1, R.voiced / 0.45), wr = speech ? 0.2 : 0.26, wt = 1 - wp - wr;
    var s = wt * tone + wp * pitch + wr * rhythm;
    // لازم شكل الصوت نفسه يكون قريب: إيقاع مضبوط بصوت ثاني تماماً ما ياخذ نسبة عالية
    s *= 0.4 + 0.6 * Math.min(1, tone / 45);
    if (!speech) {
        s = interp(CAL.sim, sfxDiff(ref, att, R));
        s *= 0.5 + 0.5 * Math.min(1, tone / 45);                                                        // «آآآ» ثابتة مكان صوت له شكل
        s *= 1 - 0.45 * Math.min(1, R.voiced / 0.6) * Math.min(1, R.cover) * (1 - interp(CAL.pitch, R.perr) / 100); // نغمة ماشية عكس الأصل
    }
    var g = LEVELS[level] || 1, k = function (v) { return Math.round(100 * Math.pow(Math.max(0, Math.min(100, v)) / 100, g)); };
    return { score: k(s), tone: k(tone), pitch: k(pitch), rhythm: k(rhythm) };
}

/** PCM 16-bit little endian ← Float32 */
function fromPcm16(buf) { var n = buf.length >> 1, o = new Float32Array(n); for (var i = 0; i < n; i++) o[i] = buf.readInt16LE(i * 2) / 32768; return o; }

module.exports = { SR: SR, HOP: HOP, MAX_SEC: MAX_SEC, LEVELS: LEVELS, extract: extract, compare: compare, raw: raw, fromPcm16: fromPcm16 };

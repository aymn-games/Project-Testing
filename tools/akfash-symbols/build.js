/**
 * يكتب رسومات «صِدها» كملفات SVG مستقلة: games/akfash/assets/symbols/<key>.svg
 * المصدر: tools/akfash-symbols/art.js. التشغيل: node tools/akfash-symbols/build.js
 */
'use strict';
var fs = require('fs'), path = require('path');
var ART = require('./art').ART;
// fit.json: لكل رمز مركز رسمته الفعلي (cx,cy) ومعامل تكبير s، عشان كل الرموز تتوسّط وتملأ
// دائرة نصف قطرها 44.5 بالضبط (حجم بصري متقارب، وما ينقص شي لما تتدوّر). ينحسب من الرسمة
// نفسها بالمتصفح (أداة القياس موصوفة بـ docs/AKFASH.md).
var FIT = {};
if (!process.env.AKFASH_NOFIT) { try { FIT = require('./fit.json'); } catch (e) { FIT = {}; } }
var out = path.join(__dirname, '..', '..', 'games', 'akfash', 'assets', 'symbols');
fs.mkdirSync(out, { recursive: true });
function wrap(body, f) {
    if (!f) return body;
    return '<g transform="translate(50 50) scale(' + f.s + ') translate(' + (-f.cx) + ' ' + (-f.cy) + ')">' + body + '</g>';
}
Object.keys(ART).forEach(function (k) {
    var a = ART[k];
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">' +
        (a.defs ? '<defs>' + a.defs + '</defs>' : '') + wrap(a.body, FIT[k]) + '</svg>\n';
    fs.writeFileSync(path.join(out, k + '.svg'), svg);
});
console.log('akfash: wrote ' + Object.keys(ART).length + ' symbols to ' + out);

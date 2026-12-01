/**
 * يبني نسخة تجربة مستقلة من CHAOS CONTROL (وضع DEMO فقط، بدون ملفات المنصة ولا حساب):
 *   node games/chaos-control/tools/build-play.js <مجلد الإخراج>
 * الناتج مجلد ملفات ثابتة: index.html + ملفات اللعبة + شخصيات الأنمي (كنص base64 — نفس الملف).
 * يُستخدم لرابط تجربة سريع أو لرفعه على أي استضافة ثابتة. الربط بتيك توك يبقى بصفحة اللعبة بالموقع.
 */
'use strict';
var fs = require('fs'), path = require('path');
var GAME = path.resolve(__dirname, '..'), ROOT = path.resolve(GAME, '../..');
var OUT = path.resolve(process.argv[2] || path.join(GAME, 'dist-play'));
function copy(src, dst, transform) {
    fs.mkdirSync(path.dirname(path.join(OUT, dst)), { recursive: true });
    var buf = fs.readFileSync(path.join(ROOT, src));
    fs.writeFileSync(path.join(OUT, dst), transform ? transform(buf.toString('utf8')) : buf);
}
var GAME_FILES = ['cc-engine.js', 'cc-adapters.js', 'cc-physics.js', 'cc-quality.js', 'cc-audio.js', 'cc-app.js', 'cc-scene.js'];
GAME_FILES.forEach(function (f) { copy('games/chaos-control/' + f, 'games/chaos-control/' + f); });
// موديلات VRM كنص base64 (بعض الاستضافات ما تخدم امتدادات .vrm/.glb) — الملف نفسه بدون أي تعديل بالمحتوى
copy('js/agp-vrm-characters.js', 'js/agp-vrm-characters.js', function (s) {
    var old = "const gltf = await loader.loadAsync(base + kind + '.vrm'), vrm = gltf.userData.vrm;";
    if (s.indexOf(old) < 0) throw new Error('agp-vrm-characters.js changed — update build-play.js');
    return s.replace(old, "const b64 = await (await fetch(base + kind + '.vrm.txt')).text(), bin = Uint8Array.from(atob(b64.trim()), (c) => c.charCodeAt(0)), gltf = await loader.parseAsync(bin.buffer, base), vrm = gltf.userData.vrm;");
});
['rig3d.js', 'crowd-common.js', 'gown3d.js'].forEach(function (f) { copy('games/birthday-party/' + f, 'games/birthday-party/' + f); });
['girl', 'boy'].forEach(function (k) {
    fs.mkdirSync(path.join(OUT, 'assets/characters'), { recursive: true });
    fs.writeFileSync(path.join(OUT, 'assets/characters/' + k + '.vrm.txt'), fs.readFileSync(path.join(ROOT, 'assets/characters/' + k + '.vrm')).toString('base64'));
});
// الصفحة: بدون ملفات المنصة (الحساب/الحارس/الموصّل)، والسكربتات من مسار اللعبة
var html = fs.readFileSync(path.join(GAME, 'index.html'), 'utf8');
html = html.replace(/<script src="\.\.\/\.\.\/[^"]+"><\/script>\n/g, '');
GAME_FILES.forEach(function (f) { html = html.split('<script src="' + f + '">').join('<script src="games/chaos-control/' + f + '">'); });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log('built →', OUT);

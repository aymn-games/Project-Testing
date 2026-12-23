/**
 * «قلّدها» — يحسب بصمة كل صوت بالمكتبة (المقارنة بالخادم تستخدمها بدون ما تفتح mp3).
 * إضافة صوت جديد: حط games/sound-mimic/sounds/<id>.mp3، وأضف سطره بـ backend/sound-mimic/sm-library.json، ثم:
 *   node tools/sound-mimic-build.js        (يحتاج ffmpeg)
 * يكتب backend/sound-mimic/sm-features.json، ويحدّث dur (الطول) وenv (شكل الموجة للعرض) بالمكتبة.
 */
'use strict';
var fs = require('fs'), path = require('path'), cp = require('child_process');
var ROOT = path.join(__dirname, '..'), DIR = path.join(ROOT, 'backend/sound-mimic');
var Score = require(path.join(DIR, 'sm-score.js'));
var libFile = path.join(DIR, 'sm-library.json'), lib = JSON.parse(fs.readFileSync(libFile, 'utf8')), feats = {};
var envOf = require(path.join(DIR, 'sm-bank.js')).envOf;
lib.forEach(function (s) {
    var pcm = cp.execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(ROOT, 'games/sound-mimic/sounds', s.id + '.mp3'), '-ac', '1', '-ar', String(Score.SR), '-f', 's16le', '-'], { maxBuffer: 1 << 26 });
    var x = Score.fromPcm16(pcm), f = Score.extract(x);
    if (!f) throw new Error('صوت فاضي: ' + s.id);
    feats[s.id] = f; s.dur = Math.round(x.length / Score.SR * 100) / 100;
    s.env = envOf(x);
});
fs.writeFileSync(path.join(DIR, 'sm-features.json'), JSON.stringify(feats));
fs.writeFileSync(libFile, '[\n' + lib.map(function (s) { return '  ' + JSON.stringify(s); }).join(',\n') + '\n]\n');
console.log(lib.length + ' صوت، ' + Math.round(fs.statSync(path.join(DIR, 'sm-features.json')).size / 1024) + 'KB');

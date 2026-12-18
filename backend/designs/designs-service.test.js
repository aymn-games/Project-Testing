'use strict';

// التصاميم المرفوعة: الإنشاء والتحقق، ظهورها بكتالوج البطاقات والإطارات،
// وصول قالبها مع التعليق، ومنع الحذف لو أحد يملكها. يستخدم القاعدة المحلية
// ويحذف اللي أضافه.

process.env.CLOUDINARY_CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME || 'agptest';
process.env.CLOUDINARY_API_KEY = process.env.CLOUDINARY_API_KEY || 'k';
process.env.CLOUDINARY_API_SECRET = process.env.CLOUDINARY_API_SECRET || 's';

var test = require('node:test');
var assert = require('node:assert/strict');
var config = require('../config');
var db = require('../db/database');
var designs = require('./designs-service');
var collectibles = require('../collectibles/collectibles-service');

var CLOUD = 'https://res.cloudinary.com/' + config.cloudinaryCloudName + '/';
var tag = 'designtest_' + Date.now();
function makeUser(suffix) {
  var info = db.prepare('INSERT INTO users (username, email, created_at) VALUES (?, ?, ?)').run(tag + suffix, tag + suffix + '@test.local', Date.now());
  return Number(info.lastInsertRowid);
}
function cleanup(ids, users) {
  ids.forEach(function (id) {
    var row = db.prepare('SELECT custom_frame_id FROM uploaded_designs WHERE id = ?').get(id);
    db.prepare('DELETE FROM uploaded_designs WHERE id = ?').run(id);
    if (row && row.custom_frame_id) db.prepare('DELETE FROM custom_frames WHERE id = ?').run(row.custom_frame_id);
  });
  users.forEach(function (u) { db.prepare('DELETE FROM users WHERE id = ?').run(u); });
  designs._invalidate();
}

var ELIM = {
  kind: 'elim', nameAr: 'بطاقة تجربة', imageUrl: CLOUD + 'image/upload/v1/agp-designs/a.png', soundUrl: CLOUD + 'video/upload/v1/agp-designs/sounds/a.wav',
  width: 1600, height: 900,
  layout: { still: true, actor: { x: 1100, y: 300, w: 300, h: 300 }, target: { x: 200, y: 300, w: 300, h: 300 }, text: { x: 500, y: 700, w: 600, h: 90 }, textColor: '#FFD27A' },
  effects: { glow: '#ff0000', shine: true, butterflies: false }
};

test('إنشاء بطاقة إقصاء مرفوعة: تطلع بالكتالوج وقالبها يوصل مع التعليق', function () {
  var ids = [], users = [];
  try {
    var r = designs.create(ELIM, 1);
    assert.equal(r.success, true, JSON.stringify(r));
    ids.push(r.design.id);
    var key = 'up-' + r.design.id;
    assert.equal(r.design.cardKey, key);
    var entry = collectibles.getElimCardCatalog().filter(function (c) { return c.key === key; })[0];
    assert.ok(entry && entry.limited, 'منح محدود');
    assert.ok(!collectibles.getWinCardCatalog().some(function (c) { return c.key === key; }), 'ما تطلع ببطاقات الفوز');

    var u = makeUser('a'); users.push(u);
    db.prepare('UPDATE users SET tiktok_verified = 1, tiktok_username = ? WHERE id = ?').run(tag + 'tt', u);
    assert.equal(collectibles.grantElimCard(u, key, 'admin_manual').success, true);
    var card = collectibles.getElimCardForVerifiedTikTok(tag + 'tt');
    assert.equal(card.cardKey, key);
    // الصورة الثابتة تنقدّم مضغوطة (f_auto,q_auto) والصوت WAV ينقدّم MP3.
    assert.equal(card.tpl.image, CLOUD + 'image/upload/f_auto,q_auto/v1/agp-designs/a.png');
    assert.equal(card.tpl.sound, CLOUD + 'video/upload/v1/agp-designs/sounds/a.mp3');
    assert.deepEqual(card.tpl.actorHole, ELIM.layout.actor);
    assert.equal(card.tpl.up.glow, '255,0,0');
    assert.equal(card.tpl.up.shine, true);
    assert.equal(collectibles.getElimCards(u)[0].tpl.image, CLOUD + 'image/upload/f_auto,q_auto/v1/agp-designs/a.png');

    // الأكواد تشتغل عليها
    var codes = collectibles.generateCardCodes('elim', key, 1, 'test');
    assert.equal(codes.success, true);
    // الحذف ممنوع لأن فيه مالك وكود
    var del = designs.remove({ id: r.design.id }, 1);
    assert.equal(del.success, false);
    assert.equal(del.error, 'design_in_use');
    db.prepare('DELETE FROM card_codes WHERE card_key = ?').run(key);
    db.prepare('DELETE FROM user_elim_cards WHERE card_key = ?').run(key);
    assert.equal(designs.remove({ id: r.design.id }, 1).success, true);
    ids = [];
    assert.ok(!collectibles.getElimCardCatalog().some(function (c) { return c.key === key; }), 'بعد الحذف ما تنقبل');
  } finally { cleanup(ids, users); }
});

test('إطار مرفوع = إطار حصري عادي، وقالبه مع الإطار المفعّل', function () {
  var ids = [], users = [];
  try {
    var r = designs.create({
      kind: 'frame', nameAr: 'إطار تجربة', imageUrl: CLOUD + 'image/upload/v1/agp-designs/f.webp', width: 1536, height: 1024,
      layout: { avatar: { x: 120, y: 300, w: 340, h: 340 }, name: { x: 520, y: 400, w: 900, h: 160 }, content: { x: 0, y: 200, w: 1536, h: 600 } },
      effects: { glow: '#00ff88', shine: false, butterflies: true }
    }, 1);
    assert.equal(r.success, true, JSON.stringify(r));
    ids.push(r.design.id);
    var cf = r.design.customFrameId;
    assert.ok(cf);
    assert.ok(collectibles.listCustomFrames().some(function (f) { return f.id === cf; }));
    var u = makeUser('f'); users.push(u);
    db.prepare('UPDATE users SET tiktok_verified = 1, tiktok_username = ? WHERE id = ?').run(tag + 'ff', u);
    collectibles.grantFrame(u, 'custom', String(cf), { grantedBy: 'admin_manual' });
    collectibles.setEquipped(u, 'custom', String(cf));
    var f = collectibles.getEquippedFrameForVerifiedTikTok(tag + 'ff');
    assert.equal(f.imageFilename, r.design.imageUrl);
    assert.equal(f.tpl.canvasW, 1536);
    assert.equal(f.tpl.contentTop, 200);
    assert.equal(f.tpl.avatarTopPct, 16.67);
    assert.equal(f.tpl.edgeGlow, '0,255,136');
    assert.equal(f.tpl.butterflies, 'red-lily');
    assert.equal(designs.remove({ id: r.design.id }, 1).error, 'design_in_use');
    db.prepare("DELETE FROM user_frames WHERE user_id = ?").run(u);
  } finally { cleanup(ids, users); }
});

test('التحقق: رابط خارجي، أماكن ناقصة، ونوع غلط ترفض', function () {
  assert.equal(designs.create(Object.assign({}, ELIM, { imageUrl: 'https://evil.example/a.png' })).error, 'invalid_image_url');
  assert.equal(designs.create(Object.assign({}, ELIM, { soundUrl: 'https://evil.example/a.mp3' })).error, 'invalid_sound_url');
  assert.equal(designs.create(Object.assign({}, ELIM, { layout: { actor: ELIM.layout.actor } })).error, 'invalid_layout');
  assert.equal(designs.create(Object.assign({}, ELIM, { kind: 'x' })).error, 'unknown_kind');
  assert.equal(designs.create(Object.assign({}, ELIM, { nameAr: '  ' })).error, 'empty_name');
  assert.equal(designs.uploadSignature({ type: 'image', fileName: 'a.exe', fileSize: 10 }).error, 'file_type_not_allowed');
  var sig = designs.uploadSignature({ type: 'audio', fileName: 'a.wav', fileSize: 1000 });
  assert.equal(sig.success, true);
  assert.ok(/\/video\/upload$/.test(sig.uploadUrl));
});

test('قوالب عامة: الإطارات برابط الصورة والبطاقات بالمفتاح', function () {
  var ids = [];
  try {
    var r = designs.create(Object.assign({}, ELIM, { kind: 'win', layout: { photo: { x: 300, y: 200, w: 400, h: 400 }, name: { x: 300, y: 650, w: 600, h: 90 } } }), 1);
    assert.equal(r.success, true, JSON.stringify(r));
    ids.push(r.design.id);
    var t = designs.publicTemplates();
    var w = t.win['up-' + r.design.id];
    assert.ok(w);
    assert.equal(w.maxLines, 0);
    assert.equal(w.up.glow, '255,0,0');
  } finally { cleanup(ids, []); }
});

test('المصمّم (صلاحية upload_designs): يرفع بانتظار الموافقة، وتعديله على المنشور ما يطلع إلا بموافقة الأدمن', function () {
  var ids = [], users = [];
  try {
    var u = makeUser('designer'); users.push(u);
    var other = makeUser('designer2'); users.push(other);
    var me = { id: u, role: 'user', permissions: { upload_designs: true } };
    assert.equal(designs.canDesign(me), true);
    assert.equal(designs.canDesign({ id: other, role: 'user', permissions: {} }), false);
    assert.equal(designs.canDesign({ id: 1, role: 'admin', permissions: {} }), true);

    var r = designs.create(ELIM, me);
    assert.equal(r.success, true, JSON.stringify(r));
    assert.equal(r.pending, true);
    ids.push(r.design.id);
    var key = 'up-' + r.design.id;
    assert.ok(!collectibles.getElimCardCatalog().some(function (c) { return c.key === key; }), 'المعلّق ما يطلع بالكتالوج');
    assert.ok(!designs.publicTemplates().elim[key], 'ولا بالقوالب العامة');
    assert.equal(designs.generateCodes({ id: r.design.id, count: 1 }, me).error, 'not_approved');
    assert.equal(designs.approve({ id: r.design.id }, me).error, 'forbidden');

    // رفض ثم تعديل = يرجع بانتظار الموافقة
    assert.equal(designs.reject({ id: r.design.id, note: 'كبّر الدوائر' }, 1).design.status, 'rejected');
    var again = designs.update({ id: r.design.id, nameAr: 'بعد التعديل' }, me);
    assert.equal(again.design.status, 'pending');
    assert.equal(again.design.reviewNote, null);

    assert.equal(designs.approve({ id: r.design.id }, 1).success, true);
    assert.ok(collectibles.getElimCardCatalog().some(function (c) { return c.key === key; }), 'بعد الموافقة يطلع');

    // تعديل المصمّم على المنشور: معلّق، والمنشور ما يتغيّر
    var up = designs.update({ id: r.design.id, nameAr: 'اسم جديد', effects: { glow: null, shine: false, butterflies: true } }, me);
    assert.equal(up.pending, true);
    assert.equal(designs.cardTemplate('elim', key).up.butterflies, null, 'المنشور ما تغيّر');
    var listed = designs.adminList(me).designs.filter(function (d) { return d.id === r.design.id; })[0];
    assert.equal(listed.pending.nameAr, 'اسم جديد');
    assert.equal(listed.mine, true);
    assert.equal(designs.remove({ id: r.design.id }, me).error, 'forbidden', 'المنشور ما يحذفه المصمّم');
    assert.equal(designs.approve({ id: r.design.id }, 1).success, true);
    assert.ok(designs.cardTemplate('elim', key).up.butterflies, 'بعد الموافقة تطبّق التعديل');
    assert.equal(collectibles.getElimCardCatalog().filter(function (c) { return c.key === key; })[0].displayNameAr, 'اسم جديد');

    // الأكواد: صاحب التصميم بس
    var codes = designs.generateCodes({ id: r.design.id, count: 2 }, me);
    assert.equal(codes.success, true, JSON.stringify(codes));
    assert.equal(codes.codes.length, 2);
    assert.equal(designs.listCodes({ id: r.design.id }, me).codes.length, 2);
    assert.equal(designs.generateCodes({ id: r.design.id, count: 1 }, { id: other, role: 'user', permissions: { upload_designs: true } }).error, 'forbidden');
    db.prepare('DELETE FROM card_codes WHERE card_key = ?').run(key);
  } finally {
    cleanup(ids, users);
  }
});

test('إطار المصمّم: صف custom_frames ينضاف بس بعد الموافقة', function () {
  var ids = [], users = [];
  try {
    var u = makeUser('fdesigner'); users.push(u);
    var me = { id: u, role: 'user', permissions: { upload_designs: true } };
    var r = designs.create({
      kind: 'frame', nameAr: 'إطار مصمّم', imageUrl: CLOUD + 'image/upload/v1/agp-designs/f.png', width: 1536, height: 1024,
      layout: { avatar: { x: 100, y: 300, w: 400, h: 400 }, name: { x: 600, y: 450, w: 800, h: 120 } }
    }, me);
    assert.equal(r.success, true, JSON.stringify(r));
    ids.push(r.design.id);
    assert.equal(r.design.customFrameId, null);
    var a = designs.approve({ id: r.design.id }, 1);
    assert.ok(a.design.customFrameId, 'انضاف بعد الموافقة');
    assert.ok(designs.frameTemplateByCustomId(a.design.customFrameId));
  } finally {
    cleanup(ids, users);
  }
});

test('اسم تحت كل دائرة (الإقصاء) واختيار أسطر الفوز وترتيبها يوصلون للقالب', function () {
  var ids = [];
  try {
    var e = designs.create(Object.assign({}, ELIM, { layout: Object.assign({}, ELIM.layout, {
      actorName: { x: 1080, y: 620, w: 340, h: 60 }, targetName: { x: 180, y: 620, w: 340, h: 60 } }) }), 1);
    assert.equal(e.success, true, JSON.stringify(e));
    ids.push(e.design.id);
    var et = designs.cardTemplate('elim', 'up-' + e.design.id);
    assert.deepEqual(et.actorNameBox, { x: 1080, y: 620, w: 340, h: 60 });
    assert.deepEqual(et.targetNameBox, { x: 180, y: 620, w: 340, h: 60 });

    var base = { kind: 'win', nameAr: 'فوز', imageUrl: CLOUD + 'image/upload/v1/agp-designs/w.png', width: 1024, height: 1536 };
    var lay = { photo: { x: 280, y: 360, w: 460, h: 460 }, name: { x: 200, y: 930, w: 620, h: 90 }, detail: { x: 180, y: 1150, w: 660, h: 200 } };
    var w = designs.create(Object.assign({}, base, { layout: Object.assign({ lines: [1, 0, 1, 7] }, lay) }), 1);
    assert.equal(w.success, true, JSON.stringify(w));
    ids.push(w.design.id);
    assert.deepEqual(designs.cardTemplate('win', 'up-' + w.design.id).lineOrder, [1, 0], 'بدون تكرار ولا أرقام غلط');
    var w2 = designs.create(Object.assign({}, base, { layout: lay }), 1);
    ids.push(w2.design.id);
    assert.equal(designs.cardTemplate('win', 'up-' + w2.design.id).lineOrder, undefined, 'الترتيب الافتراضي ما ينحفظ');
  } finally {
    cleanup(ids, []);
  }
});

test('بطاقة الإقصاء تظل لين تخلص حركتها أو صوتها (durationMs)', function () {
  var ids = [];
  try {
    var snd = CLOUD + 'video/upload/v1/agp-designs/sounds/s.wav';
    var a = designs.create(Object.assign({}, ELIM, { soundUrl: snd, layout: Object.assign({}, ELIM.layout, { animMs: 6800, soundMs: 5200 }) }), 1);
    assert.equal(a.success, true, JSON.stringify(a));
    ids.push(a.design.id);
    assert.equal(designs.cardTemplate('elim', 'up-' + a.design.id).durationMs, 6800, 'الأطول = الحركة');
    var b = designs.create(Object.assign({}, ELIM, { soundUrl: snd, layout: Object.assign({}, ELIM.layout, { soundMs: 7300 }) }), 1);
    ids.push(b.design.id);
    assert.equal(designs.cardTemplate('elim', 'up-' + b.design.id).durationMs, 7300, 'الصوت أطول');
    var c = designs.create(Object.assign({}, ELIM, { layout: Object.assign({}, ELIM.layout, { soundMs: 9000, animMs: 99999 }) }), 1);
    ids.push(c.design.id);
    assert.equal(designs.cardTemplate('elim', 'up-' + c.design.id).durationMs, 15000, 'حد أعلى 15 ثانية، وبدون صوت ما ينحسب طوله');
    var d = designs.create(ELIM, 1);
    ids.push(d.design.id);
    assert.equal(designs.cardTemplate('elim', 'up-' + d.design.id).durationMs, undefined);
    // الحركة أقصر من الصوت: المدة طول الحركة (الصوت ما يطوّل البطاقة المتحركة).
    var e = designs.create(Object.assign({}, ELIM, { soundUrl: snd, layout: Object.assign({}, ELIM.layout, { animMs: 4000, soundMs: 9000 }) }), 1);
    ids.push(e.design.id);
    assert.equal(designs.cardTemplate('elim', 'up-' + e.design.id).durationMs, 4000, 'طول الحركة');
    // مدة يحددها المصمّم بالشريط.
    var f = designs.create(Object.assign({}, ELIM, { soundUrl: snd, layout: Object.assign({}, ELIM.layout, { animMs: 4000, soundMs: 9000, holdMs: 8500 }) }), 1);
    ids.push(f.design.id);
    assert.equal(designs.cardTemplate('elim', 'up-' + f.design.id).durationMs, 8500, 'مدة المصمّم');
  } finally {
    cleanup(ids, []);
  }
});

test('حجم العرض (zoom) يوصل للقالب، والإطار المرفوع ما ينقص (overflowTop)', function () {
  var ids = [];
  try {
    var e = designs.create(Object.assign({}, ELIM, { layout: Object.assign({}, ELIM.layout, { zoom: 1.25 }) }), 1);
    ids.push(e.design.id);
    assert.equal(designs.cardTemplate('elim', 'up-' + e.design.id).zoom, 1.25);
    var big = designs.create(Object.assign({}, ELIM, { layout: Object.assign({}, ELIM.layout, { zoom: 9 }) }), 1);
    ids.push(big.design.id);
    assert.equal(designs.cardTemplate('elim', 'up-' + big.design.id).zoom, 1.5, 'حد أعلى 150%');
    var plain = designs.create(ELIM, 1);
    ids.push(plain.design.id);
    assert.equal(designs.cardTemplate('elim', 'up-' + plain.design.id).zoom, undefined);
    var f = designs.create({ kind: 'frame', nameAr: 'إطار', imageUrl: CLOUD + 'image/upload/v1/agp-designs/f.png', width: 1536, height: 1024,
      layout: { avatar: { x: 110, y: 350, w: 330, h: 330 }, name: { x: 520, y: 440, w: 880, h: 160 }, content: { x: 0, y: 256, w: 1536, h: 512 }, zoom: 1.2 } }, 1);
    assert.equal(f.success, true, JSON.stringify(f));
    ids.push(f.design.id);
    var ft = designs.frameTemplateByCustomId(f.design.customFrameId);
    assert.equal(ft.overflowTop, true);
    assert.equal(ft.zoom, 1.2);
  } finally {
    cleanup(ids, []);
  }
});

test('كود واحد لعدد من الناس، وباكج من أكثر من تصميم بكود واحد', function () {
  var ids = [], users = [], bundles = [];
  try {
    var dz = makeUser('pkgdesigner'); users.push(dz);
    var me = { id: dz, role: 'user', permissions: { upload_designs: true } };
    var e = designs.create(ELIM, 1); ids.push(e.design.id);
    var w = designs.create({ kind: 'win', nameAr: 'فوز', imageUrl: CLOUD + 'image/upload/v1/agp-designs/w.png', width: 1024, height: 1536,
      layout: { photo: { x: 280, y: 360, w: 460, h: 460 }, name: { x: 200, y: 930, w: 620, h: 90 } } }, 1); ids.push(w.design.id);
    var mine = designs.create(ELIM, me); ids.push(mine.design.id);
    designs.approve({ id: mine.design.id }, 1);

    // كود مشترك لتصميم واحد: 3 ناس، كل واحد مرة وحدة، والرابع ينرفض
    var sc = designs.sharedCode({ id: e.design.id, uses: 3, note: 'بث' }, 1);
    assert.equal(sc.success, true, JSON.stringify(sc));
    assert.equal(sc.maxUses, 3);
    var single = db.prepare('SELECT bundle_id FROM bundle_codes WHERE code = ?').get(sc.code).bundle_id;
    bundles.push(single);
    var people = [makeUser('r1'), makeUser('r2'), makeUser('r3'), makeUser('r4')]; users = users.concat(people);
    assert.equal(collectibles.redeemFrameCode(people[0], sc.code).success, true);
    assert.equal(collectibles.redeemFrameCode(people[0], sc.code).error, 'already_redeemed');
    assert.equal(collectibles.redeemFrameCode(people[1], sc.code).success, true);
    assert.equal(collectibles.redeemFrameCode(people[2], sc.code).success, true);
    assert.equal(collectibles.redeemFrameCode(people[3], sc.code).error, 'code_full');
    var again = designs.sharedCode({ id: e.design.id, uses: 1 }, 1);
    assert.equal(db.prepare('SELECT bundle_id FROM bundle_codes WHERE code = ?').get(again.code).bundle_id, single, 'نفس باكج التصميم');
    assert.equal(designs.listCodes({ id: e.design.id }, 1).shared.length, 2);
    assert.equal(designs.sharedCode({ id: e.design.id, uses: 2 }, me).error, 'forbidden', 'المصمّم لتصاميمه بس');

    // الباكج
    assert.equal(designs.createPackage({ name: 'بكج', ids: [e.design.id] }, 1).error, 'too_few_items');
    assert.equal(designs.createPackage({ name: 'بكج', ids: [e.design.id, mine.design.id] }, me).error, 'forbidden');
    var p = designs.createPackage({ name: 'بكج الذهب', ids: [e.design.id, w.design.id, e.design.id] }, 1);
    assert.equal(p.success, true, JSON.stringify(p));
    bundles.push(p.package.id);
    assert.equal(p.package.items.length, 2);
    assert.equal(p.package.items[0].designId, e.design.id);
    var pc = designs.packageCode({ bundleId: p.package.id, uses: 2 }, 1);
    assert.equal(pc.success, true, JSON.stringify(pc));
    var fan = makeUser('fan'); users.push(fan);
    var red = collectibles.redeemFrameCode(fan, pc.code);
    assert.equal(red.success, true, JSON.stringify(red));
    assert.ok(db.prepare('SELECT 1 FROM user_win_cards WHERE user_id = ? AND card_key = ?').get(fan, 'up-' + w.design.id), 'أخذ بطاقة الفوز');
    assert.equal(designs.packageCode({ bundleId: p.package.id, uses: 2 }, me).error, 'forbidden');
    var listed = designs.listPackages(1).packages.filter(function (x) { return x.id === p.package.id; })[0];
    assert.ok(listed && listed.codes.length === 1 && listed.codes[0].uses === 1 && listed.codes[0].maxUses === 2);
    assert.ok(!designs.listPackages(1).packages.some(function (x) { return x.id === single; }), 'باكج التصميم الواحد ما يطلع بالباكجات');
    assert.equal(designs.listPackages(me).packages.length, 0);
  } finally {
    bundles.forEach(function (b) {
      db.prepare('DELETE FROM bundle_code_uses WHERE code IN (SELECT code FROM bundle_codes WHERE bundle_id = ?)').run(b);
      db.prepare('DELETE FROM bundle_codes WHERE bundle_id = ?').run(b);
      db.prepare('DELETE FROM bundles WHERE id = ?').run(b);
    });
    ids.forEach(function (id) {
      ['user_elim_cards', 'user_win_cards'].forEach(function (t) { db.prepare('DELETE FROM ' + t + ' WHERE card_key = ?').run('up-' + id); });
    });
    cleanup(ids, users);
  }
});

test('التقديم المضغوط: الثابتة f_auto,q_auto، المتحركة والقديمة مثل ما هي، والإطار يحتفظ بمفتاحه', function () {
  var ids = [];
  try {
    var anim = designs.create(Object.assign({}, ELIM, { layout: Object.assign({}, ELIM.layout, { animMs: 5000, still: false }) }), 1);
    ids.push(anim.design.id);
    assert.equal(designs.cardTemplate('elim', 'up-' + anim.design.id).image, ELIM.imageUrl, 'المتحركة بدون تحويل');
    var f = designs.create({ kind: 'frame', nameAr: 'إطار مضغوط', imageUrl: CLOUD + 'image/upload/v1/agp-designs/fz.png', width: 1536, height: 1024,
      layout: { avatar: { x: 100, y: 300, w: 300, h: 300 }, name: { x: 500, y: 400, w: 800, h: 150 }, still: true } }, 1);
    assert.equal(f.success, true, JSON.stringify(f));
    ids.push(f.design.id);
    var all = designs.publicTemplates();
    var ft = all.frames[CLOUD + 'image/upload/v1/agp-designs/fz.png'];
    assert.ok(ft, 'المفتاح = رابط الملف الأصلي');
    assert.equal(ft.src, CLOUD + 'image/upload/f_auto,q_auto/v1/agp-designs/fz.png');
    // تصميم قديم بدون still بالـlayout (ما نعرف هل متحرك): بدون تحويل.
    db.prepare('UPDATE uploaded_designs SET layout = ? WHERE id = ?').run(JSON.stringify({ avatar: { x: 100, y: 300, w: 300, h: 300 }, name: { x: 500, y: 400, w: 800, h: 150 }, content: { x: 0, y: 0, w: 1536, h: 1024 }, textColor: '#ffffff' }), f.design.id);
    designs._invalidate();
    assert.equal(designs.publicTemplates().frames[CLOUD + 'image/upload/v1/agp-designs/fz.png'].src, undefined);
    // الإيقاف من الإعدادات يرجّع الروابط الأصلية.
    config.designsOptimizeDelivery = false;
    designs._invalidate();
    var st = designs.create(ELIM, 1);
    ids.push(st.design.id);
    assert.equal(designs.cardTemplate('elim', 'up-' + st.design.id).image, ELIM.imageUrl);
    assert.equal(designs.cardTemplate('elim', 'up-' + st.design.id).sound, ELIM.soundUrl);
  } finally {
    config.designsOptimizeDelivery = true;
    cleanup(ids, []);
  }
});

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
  layout: { actor: { x: 1100, y: 300, w: 300, h: 300 }, target: { x: 200, y: 300, w: 300, h: 300 }, text: { x: 500, y: 700, w: 600, h: 90 }, textColor: '#FFD27A' },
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
    assert.equal(card.tpl.image, ELIM.imageUrl);
    assert.equal(card.tpl.sound, ELIM.soundUrl);
    assert.deepEqual(card.tpl.actorHole, ELIM.layout.actor);
    assert.equal(card.tpl.up.glow, '255,0,0');
    assert.equal(card.tpl.up.shine, true);
    assert.equal(collectibles.getElimCards(u)[0].tpl.image, ELIM.imageUrl);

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

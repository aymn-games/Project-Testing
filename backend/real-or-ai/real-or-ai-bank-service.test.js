'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('fs');
var os = require('os');
var path = require('path');
var Readable = require('stream').Readable;
// better-sqlite3 بالإنتاج؛ لو ما انبنى محلياً (ويندوز بدون أدوات بناء) نستخدم node:sqlite المدمج — نفس الواجهة اللي تحتاجها الخدمة
var Database;
try { Database = require('better-sqlite3'); } catch (e) { Database = require('node:sqlite').DatabaseSync; }
var bank = require('./real-or-ai-bank-service');

function setup() {
    var db = new Database(':memory:');
    db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT)');
    db.prepare('INSERT INTO users (id, username) VALUES (1, ?), (2, ?)').run('ayman', 'sara');
    var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roa-'));
    return { svc: bank.createService(db, dir), dir: dir };
}
var JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
function body(buf) { return Readable.from([buf]); }
async function img(svc) { var r = await svc.uploadImage(1, body(JPEG), JPEG.length); assert.equal(r.success, true); return r.id; }

test('sniff accepts jpeg/png/webp only', function () {
    assert.equal(bank.sniff(JPEG.subarray(0, 16)), 'image/jpeg');
    assert.equal(bank.sniff(Buffer.from('\x89PNG\r\n\x1a\n0000', 'binary')), 'image/png');
    assert.equal(bank.sniff(Buffer.from('RIFF0000WEBPVP8 ')), 'image/webp');
    assert.equal(bank.sniff(Buffer.from('<svg xmlns="x">aaaa')), null);
});

test('upload rejects non-images and oversize files', async function () {
    var s = setup().svc;
    assert.equal((await s.uploadImage(1, body(Buffer.from('<html>hello world</html>')), 24)).error, 'unsupported_type');
    assert.equal((await s.uploadImage(1, body(JPEG), bank.MAX_IMAGE_BYTES + 1)).error, 'file_too_large');
});

test('create, list with version, update and delete', async function () {
    var t = setup(), s = t.svc;
    var a = await img(s), b = await img(s);
    assert.ok(fs.existsSync(path.join(t.dir, a)));
    var c = s.create(1, { text: '  أي صورة حقيقية؟ ', kind: 'real', answer: 'B', a: a, b: b });
    assert.equal(c.success, true);
    var l = s.list(null);
    assert.equal(l.questions.length, 1);
    assert.equal(l.questions[0].text, 'أي صورة حقيقية؟');
    assert.equal(l.questions[0].createdBy, 'ayman');
    assert.equal(s.list(l.version).changed, false);

    var a2 = await img(s);
    assert.equal(s.update(2, c.id, { text: 'وين المزيّفة؟', kind: 'ai', answer: 'A', a: a2, b: b }).success, true);
    var l2 = s.list(l.version);
    assert.equal(l2.changed, true);
    assert.equal(l2.questions[0].updatedBy, 'sara');
    assert.equal(s.findImage(a), null, 'replaced image is removed');
    assert.ok(s.findImage(a2));

    assert.equal(s.remove(c.id).success, true);
    assert.equal(s.list(null).questions.length, 0);
    assert.equal(s.findImage(a2), null);
    assert.equal(s.findImage(b), null);
});

test('create validates fields and image ids', async function () {
    var s = setup().svc;
    var a = await img(s);
    assert.equal(s.create(1, { text: '', kind: 'real', answer: 'A', a: a, b: a }).error, 'empty_text');
    assert.equal(s.create(1, { text: 'x', kind: 'fake', answer: 'A', a: a, b: a }).error, 'invalid_kind');
    assert.equal(s.create(1, { text: 'x', kind: 'real', answer: 'C', a: a, b: a }).error, 'invalid_answer');
    assert.equal(s.create(1, { text: 'x', kind: 'real', answer: 'A', a: a, b: a }).error, 'same_image');
    assert.equal(s.create(1, { text: 'x', kind: 'real', answer: 'A', a: a, b: 'f'.repeat(32) }).error, 'missing_image');
    assert.equal(s.findImage('../etc/passwd'), null);
});

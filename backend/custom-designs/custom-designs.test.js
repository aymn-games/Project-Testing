'use strict';

// طلب التصميم الخاص من النموذج للتسليم، وتنبيهات تيليجرام. يستخدم قاعدة البيانات
// المحلية ويحذف اللي أضافه.

var test = require('node:test');
var assert = require('node:assert/strict');
var db = require('../db/database');
var config = require('../config');
var zero = require('../store/zero-client');
var store = require('../store/store-service');
var designs = require('../designs/designs-service');
var telegram = require('./telegram');
var svc = require('./custom-designs-service');

var HOUR = 3600 * 1000, DAY = 24 * HOUR;
var set = { zeroApiKey: 'sk_live_x', zeroMode: 'production', paymentGateway: 'zero', cloudinaryCloudName: 'demo', cloudinaryApiKey: 'k', cloudinaryApiSecret: 's', telegramBotToken: '1:TOKEN', resendApiKey: '', supportAdminEmail: '' };
var old = {}; Object.keys(set).forEach(function (k) { old[k] = config[k]; config[k] = set[k]; });
var KEYS = ['custom_designs', 'telegram_chat_id', 'telegram_link'];
var oldSettings = KEYS.map(function (k) { return db.prepare('SELECT * FROM app_settings WHERE key = ?').get(k); });
KEYS.forEach(function (k) { db.prepare('DELETE FROM app_settings WHERE key = ?').run(k); });

var tag = 'cdtest_' + Date.now();
function addUser(n) { var id = Number(db.prepare('INSERT INTO users (username, email, is_streamer, created_at) VALUES (?, ?, 0, ?)').run(tag + n, tag + n + '@test.local', Date.now()).lastInsertRowid); return { id: id, username: tag + n, email: tag + n + '@test.local', role: 'user' }; }
var user = addUser('a'), other = addUser('b'), admin = { id: 0, role: 'admin' };

var links = {}, n = 0;
zero._setFetch(function (url, o) {
    var data;
    if (o.method === 'POST') { var b = JSON.parse(o.body), id = 'cd' + tag.slice(-12) + (++n); links[id] = { paylinkId: id, paymentStatus: 'unpaid', amount: b.amount, currency: b.currency }; data = { paylinkId: id, url: 'https://00pays.com/paylink/' + id }; }
    else data = links[url.split('/').slice(-2)[0]];
    return Promise.resolve({ ok: !!data, status: data ? 200 : 404, text: function () { return Promise.resolve(JSON.stringify({ data: data })); } });
});
var sent = [], down = false;
telegram._setFetch(function (url, o) {
    if (down) return Promise.reject(new Error('offline ' + url));
    var m = url.split('/').pop(), b = JSON.parse(o.body);
    sent.push({ m: m, b: b });
    return Promise.resolve({ status: 200, json: function () { return Promise.resolve({ ok: true, result: m === 'getMe' ? { username: 'agp_test_bot' } : true }); } });
});
function texts() { return sent.filter(function (s) { return s.m === 'sendMessage'; }).map(function (s) { return s.b.text; }); }

var made = [];
function design(kind) {
    var L = { frame: { content: { x: 0, y: 0, w: 800, h: 300 }, avatar: { x: 20, y: 20, w: 200, h: 200 }, name: { x: 300, y: 50, w: 400, h: 100 }, textColor: '#ffffff' },
        elim: { actor: { x: 10, y: 10, w: 200, h: 200 }, target: { x: 400, y: 10, w: 200, h: 200 }, text: { x: 100, y: 220, w: 400, h: 60 }, textColor: '#ffffff', avatarBg: '#000000' },
        win: { photo: { x: 100, y: 10, w: 200, h: 200 }, name: { x: 100, y: 220, w: 300, h: 60 }, textColor: '#ffffff', detailColor: '#ffffff', avatarBg: '#000000' } }[kind];
    var r = designs.create({ kind: kind, nameAr: tag + kind, imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/agp-designs/' + require('crypto').randomBytes(12).toString('hex') + '.png', width: 800, height: 300, layout: L, effects: {} }, admin);
    assert.ok(r.success, r.error); made.push(r.design); return r.design.id;
}
async function pay(id, u) {
    var r = await store.checkout(u || user, { items: ['design:' + id] });
    assert.ok(r.success, r.error);
    links[r.redirectUrl.split('/').pop()].paymentStatus = 'paid';
    await store.getOrderStatus(u || user, r.orderId);
    return r.orderId;
}
function req(kinds, x) { return Object.assign({ items: kinds.map(function (k) { return { kind: k }; }), tiktok: '@aymn.g', idea: 'فكرة طويلة كفاية' }, x); }
function draft(kinds, people) { var r = svc.save(user, { items: kinds.split('+').map(function (k) { return { kind: k }; }), people: people, tiktok: '@aymn.g', name: 'أيمن', colors: 'ذهبي', idea: 'صقر ذهبي فوق الإطار' }); assert.ok(r.success, r.error); return r.id; }
function status(id) { return db.prepare('SELECT * FROM custom_designs WHERE id = ?').get(id); }

test.after(async function () {
    await telegram.flush();
    [user.id, other.id].forEach(function (id) {
        db.prepare('DELETE FROM custom_design_messages WHERE request_id IN (SELECT id FROM custom_designs WHERE user_id = ?)').run(id);
        db.prepare('SELECT gift_codes FROM custom_designs WHERE user_id = ? AND gift_codes IS NOT NULL').all(id).forEach(function (r) { JSON.parse(r.gift_codes).forEach(function (c) { var b = db.prepare('SELECT bundle_id FROM bundle_codes WHERE code = ?').get(c); db.prepare('DELETE FROM bundle_codes WHERE code = ?').run(c); if (b) db.prepare('DELETE FROM bundles WHERE id = ?').run(b.bundle_id); }); });
        ['custom_designs', 'store_orders', 'user_frames', 'user_elim_cards', 'user_win_cards'].forEach(function (t) { db.prepare('DELETE FROM ' + t + ' WHERE user_id = ?').run(id); });
        db.prepare('DELETE FROM users WHERE id = ?').run(id);
    });
    made.forEach(function (d) { designs.remove({ id: d.id }, admin); });
    db.prepare('DELETE FROM telegram_outbox').run();
    KEYS.forEach(function (k, i) { db.prepare('DELETE FROM app_settings WHERE key = ?').run(k); if (oldSettings[i]) db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?)').run(k, oldSettings[i].value); });
    Object.keys(old).forEach(function (k) { config[k] = old[k]; });
    zero._setFetch(null); telegram._setFetch(null);
});

test('تيليجرام: الربط بالرمز المؤقت بس، والرمز السري لازم', async function () {
    var l = await svc.adminList({}) && await telegram.createLink();
    assert.match(l.url, /^https:\/\/t\.me\/agp_test_bot\?start=[a-f0-9]{32}$/);
    var code = l.url.split('=')[1], msg = function (t, c) { return { message: { chat: { id: c || 77, type: 'private' }, text: t } }; };
    assert.equal(await telegram.handleUpdate('wrong', msg('/start ' + code)), false);
    assert.equal(await telegram.handleUpdate(telegram._secret(), msg('/start ' + 'a'.repeat(32), 66)), false);
    assert.equal(telegram.linked(), false);
    assert.equal(await telegram.handleUpdate(telegram._secret(), msg('/start ' + code)), true);
    assert.equal(telegram.linked(), true);
    assert.equal(await telegram.handleUpdate(telegram._secret(), msg('/start ' + code, 88)), false, 'الرمز لمرة وحدة');
});

test('الأسعار: كل عنصر بسعره + عدد الأشخاص، واللي بدون سعر ما ينطلب', function () {
    var o = svc.overview(null);
    assert.deepEqual(o.kinds.map(function (k) { return k.key + k.price; }), ['frame14.95', 'elim10', 'win10']);
    assert.equal(o.person, 9.95);
    var price = function (b) { var r = svc.save(user, b); assert.ok(r.success, r.error); var p = svc.getMine(user, r.id).request; svc.removeDraft(user, r.id); return p; };
    assert.equal(price(req(['win', 'frame', 'win'], { people: 3 })).price, 54.8);
    assert.equal(price(req(['elim'], { people: 47 })).price, 477.65);
    assert.equal(price(req(['elim'], { people: 2 })).title, 'بطاقة إقصاء لك وشخصين');
    [-1, 1.5, 1001, 'x'].forEach(function (n) { var r = svc.save(user, req(['frame'], { people: n })); assert.equal(r.error, n === 'x' ? undefined : 'invalid_people'); if (r.id) svc.removeDraft(user, r.id); });
    assert.equal(price(req(['frame', 'elim', 'win'], { people: 0 })).title, 'إطار + بطاقة إقصاء + بطاقة فوز');
    assert.equal(price(req(['elim'])).price, 10);
    assert.equal(svc.save(user, req([])).error, 'no_items');
    assert.equal(svc.save(user, req(['frame'], { tiktok: 'لا يوجد' })).error, 'invalid_tiktok');
    assert.equal(svc.saveSettings({ prices: { frame: 0.5 }, days: 3, revisions: 2 }).error, 'invalid_price');
    assert.ok(svc.saveSettings({ prices: { frame: 14.95, elim: 10, win: '' }, person: '', days: 3, revisions: 1 }).success);
    assert.equal(svc.save(user, req(['win'])).error, 'kind_unavailable');
    assert.equal(svc.save(user, req(['frame'], { people: 3 })).error, 'kind_unavailable');
    assert.ok(svc.saveSettings({ prices: { frame: 14.95, elim: 10, win: 10 }, person: 9.95, days: 3, revisions: 1 }).success);
});

test('المرفقات: من مجلد نفس المستخدم وبالأنواع المسموحة بس', function () {
    var f = function (u, t, e) { return [{ url: 'https://res.cloudinary.com/demo/' + t + '/upload/v1/agp-custom/u' + u + '/' + 'a'.repeat(24) + '.' + e, name: 'x' }]; };
    var s = function (files) { return svc.save(user, req([], { items: [{ kind: 'elim', files: files }] })); };
    assert.equal(s(f(other.id, 'image', 'png')).error, 'invalid_files');
    assert.equal(s(f(user.id, 'image', 'svg')).error, 'invalid_files');
    assert.equal(s([{ url: 'https://evil.test/a.png' }]).error, 'invalid_files');
    var ok = s(f(user.id, 'image', 'png').concat(f(user.id, 'video', 'mp3')));
    assert.ok(ok.success);
    assert.equal(svc.save(user, req([], { items: [{ kind: 'frame', files: f(user.id, 'video', 'mp3') }] })).error, 'invalid_files', 'الإطار بدون صوت');
    assert.deepEqual(svc.getMine(user, ok.id).request.items[0].files.map(function (x) { return x.type; }), ['image', 'audio']);
    assert.equal(svc.uploadSignature(user, { type: 'audio', fileName: 'a.exe', fileSize: 5 }).error, 'file_type_not_allowed');
    assert.equal(svc.uploadSignature(user, { type: 'image', fileName: 'a.png', fileSize: 11 * 1024 * 1024 }).error, 'file_too_large');
    assert.ok(svc.uploadSignature(user, { type: 'audio', fileName: 'a.mp3', fileSize: 5 }).success);
    assert.ok(svc.removeDraft(user, ok.id).success);
});

test('الدفع: ما يوصل الأدمن إلا بعد الدفع، ولصاحب الطلب بس، ولحاله', async function () {
    var id = draft('frame');
    assert.equal(svc.adminGet(id).error, 'not_found');
    assert.equal((await store.checkout(other, { items: ['design:' + id] })).error, 'product_unavailable');
    var b = draft('frame');
    assert.equal((await store.checkout(user, { items: ['design:' + id, 'design:' + b] })).error, 'design_alone');
    svc.removeDraft(user, b);
    var orderId = await pay(id), r = status(id);
    assert.equal(r.status, 'new'); assert.equal(r.order_id, orderId); assert.equal(r.paid, 14.95); assert.equal(r.due_at - r.paid_at, 3 * DAY);
    assert.equal((await store.checkout(user, { items: ['design:' + id] })).error, 'design_paid');
    assert.equal(svc.getMine(other, id).error, 'not_found');
    await telegram.flush();
    var t = texts().pop();
    assert.match(t, /طلب تصميم جديد/); assert.ok(t.indexOf(user.username) === -1 && t.indexOf('صقر') === -1, 'بدون تفاصيل العميل');
});

test('التذكير كل ساعة لين «استلمت» من تيليجرام، ثم قبل الموعد وبعده', async function () {
    var id = db.prepare("SELECT id FROM custom_designs WHERE user_id = ? AND status = 'new'").get(user.id).id, t0 = status(id).paid_at;
    var run = async function (dt) { sent = []; svc._tick(t0 + dt); await telegram.flush(); return texts().filter(function (x) { return x.indexOf('طلب ' + id + ' ') !== -1; }); };
    assert.equal((await run(30 * 60000)).length, 0);
    assert.match((await run(HOUR))[0], /تذكير/);
    assert.equal((await run(HOUR + 60000)).length, 0);
    assert.match((await run(2 * HOUR))[0], /تذكير/);
    var press = function (chat) { return telegram.handleUpdate(telegram._secret(), { callback_query: { id: 'q', data: 'ack:' + id, message: { chat: { id: chat } } } }); };
    assert.equal(await press(99), false); assert.equal(status(id).acked_at, null);
    assert.equal(await press(77), true); assert.ok(status(id).acked_at);
    assert.equal((await run(5 * HOUR)).length, 0);
    assert.match((await run(2 * DAY + HOUR))[0], /24 ساعة/);
    assert.equal((await run(2 * DAY + 2 * HOUR)).length, 0);
    assert.match((await run(3 * DAY + HOUR))[0], /تأخر/);
    assert.equal((await run(3 * DAY + 2 * HOUR)).length, 0);
    assert.equal((await run(4 * DAY + HOUR)).length, 1);
});

test('تيليجرام متعطل: التنبيه يبقى وينرسل بعدها، والتوكن ما يطلع بالسجل', async function () {
    var logger = require('../utils/logger'), e = logger.error, logs = []; logger.error = function () { logs.push([].join.call(arguments, ' ')); };
    sent = []; down = true; telegram.notify('مهم'); await telegram.flush(); down = false; logger.error = e;
    assert.ok(logs.length && logs.join().indexOf('1:TOKEN') === -1);
    await telegram.flush();
    assert.deepEqual(texts(), ['مهم']);
});

test('التصميم: معاينة، تعديل بحد أقصى، اعتماد، وينضاف للحساب مرة وحدة', async function () {
    var id = draft('win+frame+elim', 1); await pay(id);
    var f = design('frame'), e = design('elim'), w = design('win');
    assert.equal(svc.approve(user, id).error, 'wrong_status');
    assert.equal(svc.sendPreview({ id: id, designIds: [f, e] }).error, 'designs_mismatch');
    assert.ok(svc.begin(id).success);
    assert.equal(svc.getMine(user, id).request.preview.length, 0);
    assert.ok(svc.sendPreview({ id: id, designIds: [f, e, w] }).success);
    assert.equal(svc.getMine(user, id).request.preview.length, 3);
    assert.ok(svc.revise(user, { id: id, body: 'كبّر الاسم شوي' }).success);
    assert.equal(status(id).status, 'working');
    assert.ok(svc.sendPreview({ id: id, designIds: [f, e, w] }).success);
    assert.equal(svc.revise(user, { id: id, body: 'تعديل ثاني' }).error, 'no_revisions_left');
    assert.equal(svc.approve(other, id).error, 'not_found');
    assert.ok(svc.approve(user, id).success);
    assert.equal(svc.approve(user, id).error, 'wrong_status');
    var c = function (t) { return db.prepare('SELECT COUNT(*) AS c FROM ' + t + ' WHERE user_id = ?').get(user.id).c; };
    assert.deepEqual([c('user_frames'), c('user_elim_cards'), c('user_win_cards')], [1, 1, 1]);
    assert.equal(svc.message(user, { id: id, body: 'شكرا' }).error, 'closed');
    // دفع لشخص واحد: كود واحد فيه القطع كلها
    var col = require('../collectibles/collectibles-service'), gifts = function () { return svc.getMine(user, id).request.gifts; };
    assert.equal(gifts().length, 1); assert.equal(gifts()[0].used, false);
    assert.equal(col.redeemFrameCode(user.id, gifts()[0].code).error, 'already_owned', 'صاحب الطلب ما يحرق الكود بالغلط');
    assert.ok(col.redeemFrameCode(other.id, gifts()[0].code).success);
    var co = function (t) { return db.prepare('SELECT COUNT(*) AS c FROM ' + t + ' WHERE user_id = ?').get(other.id).c; };
    assert.deepEqual([co('user_frames'), co('user_elim_cards'), co('user_win_cards')], [1, 1, 1]);
    assert.equal(gifts()[0].used, true);
    assert.equal(col.redeemFrameCode(admin.id, gifts()[0].code).error, 'code_used');
    // بدون أشخاص: ما فيه أكواد
    var many = draft('win', 620); await pay(many); svc.sendPreview({ id: many, designIds: [w] });
    assert.equal(new Set(svc.approve(user, many).request.gifts.map(function (g) { return g.code; })).size, 620, 'أكثر من دفعة أكواد');
    var solo = draft('win'); await pay(solo); svc.sendPreview({ id: solo, designIds: [w] });
    assert.deepEqual(svc.approve(user, solo).request.gifts, []);
});

test('الإلغاء قبل بدء التصميم بس، ويقفل الطلب بعد إرجاع المبلغ', async function () {
    var id = draft('frame'), orderId = await pay(id);
    assert.ok(svc.requestCancel(user, id).success);
    assert.equal(svc.begin(id).error, 'wrong_status');
    assert.ok(svc.confirmCancel(id).success);
    assert.equal(db.prepare('SELECT status FROM store_orders WHERE id = ?').get(orderId).status, 'failed');
    var b = draft('frame'); await pay(b); svc.begin(b);
    assert.equal(svc.requestCancel(user, b).error, 'already_started');
});

test('دفعة ثانية لنفس الطلب: ما تنعاد، والأدمن ينتبه', async function () {
    var id = draft('frame');
    var a = await store.checkout(user, { items: ['design:' + id] }), b = await store.checkout(user, { items: ['design:' + id] });
    assert.equal(svc.removeDraft(user, id).error, 'payment_open');
    assert.equal(svc.save(user, req(['frame', 'elim'], { id: id })).error, 'payment_open_edit', 'ما يزيد عناصر على رابط بسعر قديم');
    assert.ok(svc.save(user, req(['frame'], { id: id })).success);
    [a, b].forEach(function (r) { links[r.redirectUrl.split('/').pop()].paymentStatus = 'paid'; });
    sent = [];
    await store.getOrderStatus(user, a.orderId); await store.handleZeroWebhook({ id: b.redirectUrl.split('/').pop() });
    assert.equal(status(id).order_id, a.orderId);
    await telegram.flush();
    assert.ok(texts().some(function (t) { return /دفعة مكررة/.test(t); }));
});

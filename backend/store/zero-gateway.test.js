'use strict';

// بوابة زيرو: رابط لكل طلب، والتسليم لحساب المشتري بعد تأكيد زيرو نفسها فقط.
// يستخدم قاعدة البيانات المحلية ويحذف اللي أضافه.

var test = require('node:test');
var assert = require('node:assert/strict');
var db = require('../db/database');
var config = require('../config');
var zero = require('./zero-client');
var store = require('./store-service');

var KEYS = ['zeroApiKey', 'zeroMode', 'paymentGateway', 'storeMockPayments'];
var old = {};
KEYS.forEach(function (k) { old[k] = config[k]; });
config.zeroApiKey = 'sk_live_x'; config.zeroMode = 'production'; config.paymentGateway = 'zero'; config.storeMockPayments = false;

var tag = 'zerotest_' + Date.now();
var uid = Number(db.prepare('INSERT INTO users (username, email, is_streamer, created_at) VALUES (?, ?, 1, ?)').run(tag, tag + '@test.local', Date.now()).lastInsertRowid);
var user = { id: uid, username: tag, email: tag + '@test.local', role: 'user' };
var catId = db.prepare('SELECT id FROM store_categories LIMIT 1').get().id;
function product(price, delivery) {
    return Number(db.prepare("INSERT INTO store_products (category_id, name, price, badge, image_url, hidden, delivery, created_at) VALUES (?, ?, ?, '', '', 0, ?, ?)")
        .run(catId, tag + delivery, price, delivery, Date.now()).lastInsertRowid);
}
var frameKey = store.adminGetData().deliveryOptions.filter(function (o) { return o.value.indexOf('catalog:') === 0; })[0].value;
var frame = product(10, frameKey), sub = product(24.99, 'subscription:1');

var links = {}, calls = [], n = 0;
zero._setFetch(function (url, o) {
    calls.push({ url: url, o: o });
    var data;
    if (o.method === 'POST') {
        var b = JSON.parse(o.body), id = 'zz' + tag.slice(-12) + (++n);
        links[id] = { paylinkId: id, paymentStatus: 'unpaid', amount: b.amount, currency: b.currency };
        data = { paylinkId: id, url: 'https://00pays.com/paylink/' + id };
    } else data = links[url.split('/').slice(-2)[0]];
    return Promise.resolve({ ok: !!data, status: data ? 200 : 404, text: function () { return Promise.resolve(JSON.stringify({ status: 'ok', data: data })); } });
});

function buy(items) { return store.checkout(user, { items: items, mobile: '0512345678' }); }
function linkOf(r) { return r.redirectUrl.split('/').pop(); }
function count(sql) { return db.prepare(sql).get(uid).c; }
function frames() { return count('SELECT COUNT(*) AS c FROM user_frames WHERE user_id = ?'); }
function subs() { return count('SELECT COUNT(*) AS c FROM streamer_subscriptions WHERE user_id = ?'); }

test.after(function () {
    KEYS.forEach(function (k) { config[k] = old[k]; });
    zero._setFetch(null);
    db.prepare('DELETE FROM premium_id_codes WHERE owner_user_id = ?').run(uid);
    ['user_owned_entrances', 'user_entrances', 'user_elim_cards', 'user_win_cards', 'store_inventory', 'store_orders', 'user_frames', 'streamer_subscriptions', 'subscription_events'].forEach(function (t) {
        db.prepare('DELETE FROM ' + t + ' WHERE user_id = ?').run(uid);
    });
    db.prepare('DELETE FROM store_products WHERE id IN (?, ?)').run(frame, sub);
    db.prepare('DELETE FROM users WHERE id = ?').run(uid);
});

test('الإشعار قبل الدفع ما يسلّم، وبعده يسلّم الإطار والاشتراك مرة وحدة', async function () {
    var r = await buy([frame, sub]);
    assert.equal(r.success, true);
    var sent = calls[0];
    assert.equal(sent.url, 'https://00pays.com/api/v1/paylinks/quick');
    assert.equal(sent.o.headers.Authorization, 'Bearer sk_live_x');
    var body = JSON.parse(sent.o.body);
    assert.equal(body.amount, 34.99);
    assert.equal(body.customer.phone, '+966512345678');
    assert.equal(body.metadata.order_id, String(r.orderId));

    var hook = { event: 'order.paid', data: { order: { paylinkId: linkOf(r) } } };
    await store.handleZeroWebhook(hook); // مزوّر: زيرو تقول «غير مدفوع»
    assert.equal(frames() + subs(), 0);

    links[linkOf(r)].paymentStatus = 'paid';
    assert.equal((await store.handleZeroWebhook(hook)).status, 'completed');
    assert.equal(frames(), 1);
    assert.equal(subs(), 1);
    var end = JSON.stringify(db.prepare('SELECT * FROM streamer_subscriptions WHERE user_id = ?').all(uid));
    await store.handleZeroWebhook(hook);
    await store.getOrderStatus(user, r.orderId);
    assert.equal(count('SELECT COUNT(*) AS c FROM store_inventory WHERE user_id = ?'), 2);
    assert.equal(JSON.stringify(db.prepare('SELECT * FROM streamer_subscriptions WHERE user_id = ?').all(uid)), end);
});

test('إشعار بدون رقم الرابط: فحص الطلبات المعلّقة يسلّم المدفوع بس', async function () {
    var a = await buy([sub]), b = await buy([sub]);
    links[linkOf(a)].paymentStatus = 'paid';
    assert.equal((await store.handleZeroWebhook({ event: 'order.paid', data: {} })).success, true);
    await store._sweepZeroOrders();
    var st = db.prepare('SELECT status FROM store_orders WHERE id = ?');
    assert.equal(st.get(a.orderId).status, 'completed');
    assert.equal(st.get(b.orderId).status, 'pending');
});

test('مبلغ أو عملة مختلفة ما تسلّم', async function () {
    var r = await buy([sub]), l = links[linkOf(r)];
    l.paymentStatus = 'paid'; l.amount = 1;
    var hook = { data: { paylinkId: linkOf(r) } };
    assert.equal((await store.handleZeroWebhook(hook)).status, 'pending');
    l.amount = 24.99; l.currency = 'USD';
    assert.equal((await store.handleZeroWebhook(hook)).status, 'pending');
});

test('صفحات الانتظار: مرة كل 15 ثانية للطلب، و30 بالدقيقة للكل، والإشعار ما يتأثر', async function () {
    var r = await buy([sub]), start = calls.length;
    for (var i = 0; i < 5; i++) assert.equal((await store.getOrderStatus(user, r.orderId)).order.status, 'pending');
    assert.equal(calls.length - start, 1);

    var ids = [];
    for (i = 0; i < 40; i++) ids.push((await buy([sub])).orderId);
    start = calls.length;
    for (i = 0; i < ids.length; i++) await store.getOrderStatus(user, ids[i]);
    assert.equal(calls.length - start, 29);

    links[linkOf(r)].paymentStatus = 'paid';
    assert.equal((await store.handleZeroWebhook({ data: { paylinkId: linkOf(r) } })).status, 'completed');
});

test('بدون ZERO_MODE=production الدفع للأدمن فقط', async function () {
    config.zeroMode = '';
    assert.equal(zero.env(), 'live-admin');
    assert.equal((await buy([sub])).error, 'payments_not_configured');
    config.zeroApiKey = 'sk_test_x';
    assert.equal(zero.env(), 'test');
    assert.equal((await buy([sub])).error, 'payments_not_configured');
    config.zeroApiKey = 'sk_live_x'; config.zeroMode = 'production';
});

/* ---------- الشراء المباشر (direct-products.js) ---------- */

var DIRECT = require('./direct-products');
function buyDirect(sku) { return store.directCheckout(user, [].concat(sku)); }
async function payDirect(sku) {
    var r = await buyDirect(sku);
    assert.equal(r.success, true, sku);
    var l = links[linkOf(r)];
    assert.equal(l.amount, DIRECT[sku].price);
    l.paymentStatus = 'paid';
    assert.equal((await store.handleZeroWebhook({ data: { paylinkId: linkOf(r) } })).status, 'completed');
    return r;
}

test('كل منتجات المتجر والباقات توصل لحساب المشتري', async function () {
    // الجداول تنحذف مع الحساب بعد الفحص
    var valid = store.adminGetData().deliveryOptions.map(function (o) { return o.value; });
    Object.keys(DIRECT).forEach(function (sku) {
        DIRECT[sku].deliveries.forEach(function (d) { assert.ok(d === 'frame' || /:spider$/.test(d) || valid.indexOf(d) !== -1, d); });
    });
    var has = function (table, col, v) { return db.prepare('SELECT COUNT(*) AS c FROM ' + table + ' WHERE user_id = ? AND ' + col + ' = ?').get(uid, v).c; };
    for (var key of ['royal', 'nitro', 'princess', 'storm']) {
        await payDirect('entrance:' + key);
        assert.equal(has('user_owned_entrances', 'entrance_key', key), 1);
        assert.equal((await buyDirect('entrance:' + key)).error, 'already_owned');
    }
    for (var t = 1; t <= 5; t++) {
        var o = await payDirect('pid:' + t);
        assert.equal(db.prepare('SELECT tier FROM premium_id_codes WHERE owner_user_id = ? AND order_id = ?').get(uid, o.orderId).tier, t);
    }
    var before = frames();
    await payDirect('bundle:spider');
    assert.equal(frames(), before + 1);
    assert.equal(has('user_elim_cards', 'card_key', 'spider'), 1);
    assert.equal(has('user_win_cards', 'card_key', 'spider'), 1);
    assert.equal((await buyDirect('bundle:spider')).error, 'already_owned');

    var end = function () { return JSON.stringify(db.prepare('SELECT * FROM streamer_subscriptions WHERE user_id = ?').all(uid)); };
    var e0 = end(); await payDirect('plan:month');
    var e1 = end(); await payDirect('plan:two');
    assert.notEqual(e0, e1); assert.notEqual(e1, end());
});

test('الشراء المباشر: منتج غلط، حساب مو ستريمر، وغير الأدمن قبل الفتح', async function () {
    assert.equal((await buyDirect('pid:9')).error, 'not_found');
    assert.equal((await buyDirect('constructor')).error, 'not_found');
    db.prepare('UPDATE users SET is_streamer = 0 WHERE id = ?').run(uid);
    assert.equal((await buyDirect('plan:month')).error, 'not_streamer');
    db.prepare('UPDATE users SET is_streamer = 1 WHERE id = ?').run(uid);
    assert.equal(store.getDirectStore(null).enabled, true);
    config.zeroMode = '';
    assert.equal(store.getDirectStore(null).enabled, false);
    assert.equal(store.getDirectStore(user).enabled, false);
    assert.equal(store.getDirectStore({ id: uid, role: 'admin' }).enabled, true);
    assert.equal((await buyDirect('plan:month')).error, 'payments_not_configured');
    config.zeroMode = 'production';
});

test('السلة: عدة منتجات بدفعة وحدة، والمكرر ينحسب مرة', async function () {
    db.prepare('DELETE FROM user_owned_entrances WHERE user_id = ?').run(uid);
    var r = await buyDirect(['entrance:royal', 'pid:5', 'pid:5', 'plan:month']);
    var l = links[linkOf(r)];
    assert.equal(l.amount, 100.94);
    l.paymentStatus = 'paid';
    assert.equal((await store.handleZeroWebhook({ data: { paylinkId: linkOf(r) } })).status, 'completed');
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM user_owned_entrances WHERE user_id = ?').get(uid).c, 1);
    var st = await store.getOrderStatus(user, r.orderId);
    assert.equal(st.premiumCodes.length, 1);
    assert.match(st.premiumCodes[0], /^PID-/);
    var bad = await buyDirect(['pid:4', 'entrance:royal']);
    assert.equal(bad.error, 'already_owned');
    assert.equal(bad.sku, 'entrance:royal');
    assert.equal((await buyDirect(['plan:month', 'plan:two'])).error, 'one_plan_only');
    assert.equal((await buyDirect([])).error, 'empty_cart');
});

test('تعطل التسليم: ما ينقفل الطلب ولا ينضاف نصه، والفحص الدوري يكمّله', async function () {
    var collectibles = require('../collectibles/collectibles-service');
    db.prepare('DELETE FROM user_owned_entrances WHERE user_id = ?').run(uid);
    var status = function (id) { return db.prepare('SELECT status FROM store_orders WHERE id = ?').get(id).status; };
    var pids = function () { return db.prepare('SELECT COUNT(*) AS c FROM premium_id_codes WHERE owner_user_id = ?').get(uid).c; };
    var before = pids(), real = collectibles.grantEntrance;
    var r = await buyDirect(['pid:5', 'entrance:storm']);
    links[linkOf(r)].paymentStatus = 'paid';
    for (var broken of [function () { throw new Error('x'); }, function () { return { success: false, error: 'unknown_user' }; }]) {
        collectibles.grantEntrance = broken;
        try { assert.equal((await store.handleZeroWebhook({ data: { paylinkId: linkOf(r) } })).status, 'pending'); } finally { collectibles.grantEntrance = real; }
        assert.equal(status(r.orderId), 'pending');
        assert.equal(pids(), before);
    }
    await store._sweepZeroOrders();
    await store._sweepZeroOrders();
    assert.equal(status(r.orderId), 'completed');
    assert.equal(pids(), before + 1);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM user_owned_entrances WHERE user_id = ?').get(uid).c, 1);
});

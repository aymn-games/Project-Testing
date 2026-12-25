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
    db.prepare('DELETE FROM store_affiliate_payouts WHERE coupon_id IN (SELECT id FROM store_coupons WHERE code LIKE ?)').run('ZT%');
    db.prepare('DELETE FROM store_coupons WHERE code LIKE ?').run('ZT%');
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
function buyDirect(sku) { return store.checkout(user, { items: [].concat(sku) }); }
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

test('الآيدي المميز: يوقف البيع لما تخلص الفئة، ويحجز آخر رقم للي يدفع', async function () {
    var pid = require('../premium-id/premium-id-service');
    var buyer2 = Number(db.prepare('INSERT INTO users (username, email, created_at) VALUES (?, ?, ?)').run(tag + '_2', tag + '_2@test.local', Date.now()).lastInsertRowid);
    var two = { id: buyer2, username: tag + '_2', email: tag + '_2@test.local', role: 'user' };
    var soldOut = function (u) { return store.getPublicStore(u).products.filter(function (p) { return p.key === 'pid:1'; })[0].soldOut; };
    var reserved = [], bundleId;
    try {
        assert.ok(pid.sellableCount(1) >= 1);
        for (var i = 1; i <= 9 && pid.sellableCount(1) > 1; i++) {
            if (db.prepare('SELECT 1 FROM users WHERE custom_id = ?').get(String(i)) || db.prepare('SELECT 1 FROM premium_id_reserved WHERE custom_id = ?').get(String(i))) continue;
            assert.ok(pid.reserve(String(i), tag).success); reserved.push(String(i));
        }
        assert.equal(pid.sellableCount(1), 1);
        assert.equal(soldOut(two), false);
        // باكج فيه نفس الفئة + الآيدي بسلة وحدة = رقمين والباقي واحد
        var pidRow = db.prepare("SELECT id FROM store_products WHERE sku = 'pid:1'").get().id;
        bundleId = product(20, ''); db.prepare('UPDATE store_products SET bundle_items = ? WHERE id = ?').run(JSON.stringify([pidRow, frame]), bundleId);
        assert.equal((await buy(['pid:1', bundleId])).error, 'sold_out');

        var o = await buyDirect('pid:1');
        assert.equal(o.success, true);
        assert.equal(soldOut(user), false, 'صاحب الطلب يقدر يعيد المحاولة');
        assert.equal(soldOut(two), true);
        var r = await store.checkout(two, { items: ['pid:1'] });
        assert.deepEqual([r.error, r.key], ['sold_out', 'pid:1']);
        assert.equal(store.getPublicStore(two).products.filter(function (p) { return p.key === 'pid:5'; })[0].soldOut, false);
        db.prepare('UPDATE store_orders SET created_at = ? WHERE id = ?').run(Date.now() - 31 * 60000, o.orderId);
        assert.equal(soldOut(two), false, 'الحجز انتهى');

        links[linkOf(o)].paymentStatus = 'paid';
        assert.equal((await store.handleZeroWebhook({ data: { paylinkId: linkOf(o) } })).status, 'completed');
        assert.equal(pid.sellableCount(1), 0);
        assert.equal(soldOut(user), true); assert.equal(soldOut(two), true);
        pid.unreserve(reserved.pop());
        assert.equal(soldOut(two), false, 'رجع البيع لحاله');
    } finally {
        reserved.forEach(function (x) { pid.unreserve(x); });
        if (bundleId) db.prepare('DELETE FROM store_products WHERE id = ?').run(bundleId);
        db.prepare('DELETE FROM store_orders WHERE user_id = ?').run(buyer2);
        db.prepare('DELETE FROM users WHERE id = ?').run(buyer2);
    }
});

test('أي اشتراك مدفوع يحوّل حساب اللاعب لستريمر، وغير الاشتراك لا', async function () {
    var veyro = product(20, 'veyro:month'), type = function () { return db.prepare('SELECT is_streamer AS s FROM users WHERE id = ?').get(uid).s; };
    var plan = db.prepare("SELECT id FROM store_products WHERE plan = 'basic'").get().id;
    try {
        for (var x of [['pid:5', 0], ['plan:month', 1], [plan, 1], [veyro, 1]]) {
            db.prepare('UPDATE users SET is_streamer = 0 WHERE id = ?').run(uid);
            var r = await buy([x[0]]);
            assert.equal(r.success, true, x[0] + ' ' + r.error);
            assert.equal(type(), 0, 'قبل الدفع');
            links[linkOf(r)].paymentStatus = 'paid';
            assert.equal((await store.handleZeroWebhook({ data: { paylinkId: linkOf(r) } })).status, 'completed');
            assert.equal(type(), x[1], String(x[0]));
        }
    } finally {
        db.prepare('UPDATE users SET is_streamer = 1 WHERE id = ?').run(uid);
        db.prepare('DELETE FROM store_products WHERE id = ?').run(veyro);
        db.prepare('DELETE FROM veyro_store_grants WHERE user_id = ?').run(uid);
    }
});

test('الشراء المباشر: منتج غلط، وغير الأدمن قبل الفتح', async function () {
    assert.equal((await buyDirect('pid:9')).error, 'product_unavailable');
    assert.equal((await buyDirect('constructor')).error, 'product_unavailable');
    assert.equal(store.getPublicStore(null).enabled, true);
    config.zeroMode = '';
    assert.equal(store.getPublicStore(null).enabled, false);
    assert.equal(store.getPublicStore(user).enabled, false);
    assert.equal(store.getPublicStore({ id: uid, role: 'admin' }).enabled, true);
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
    assert.equal(bad.key, 'entrance:royal');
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

var admin = store.adminActions;
function ok(r) { assert.equal(r.success, true, r.error); return r; }
async function pay(r) {
    ok(r);
    links[linkOf(r)].paymentStatus = 'paid';
    assert.equal((await store.handleZeroWebhook({ data: { paylinkId: linkOf(r) } })).status, 'completed');
    return db.prepare('SELECT * FROM store_orders WHERE id = ?').get(r.orderId);
}

test('العروض من اللوحة تشتغل على المنتجات الثابتة، وما تنحذف', async function () {
    var p = store.getPublicStore(user).products.filter(function (x) { return x.key === 'pid:5'; })[0];
    ok(admin['offer/apply']({ productId: p.id, pct: 10 }));
    try {
        var r = ok(await buyDirect('pid:5'));
        assert.equal(links[linkOf(r)].amount, 14.37);
        assert.equal(admin['product/delete']({ id: p.id }).error, 'builtin_product');
        assert.equal(admin['category/delete']({ id: p.categoryId }).error, 'builtin_product');
        ok(admin['product/update']({ id: p.id, hidden: true }));
        assert.equal((await buyDirect('pid:5')).error, 'product_unavailable');
        ok(admin['product/update']({ id: p.id, hidden: false }));
    } finally { admin['offer/remove']({ productId: p.id }); }
});

test('باكج من اللوحة: يسلّم كل قطعه حتى لو انحذف المنتج بعد إنشاء الرابط', async function () {
    db.prepare('DELETE FROM user_owned_entrances WHERE user_id = ?').run(uid);
    db.prepare('DELETE FROM user_frames WHERE user_id = ?').run(uid);
    var a = product(10, 'entrance:nitro'), b = product(20, frameKey);
    var bundle = ok(admin['bundle/create']({ name: tag + 'b', price: 25, items: [a, b] })).id;
    var r = await store.checkout(user, { items: ['p' + bundle] });
    [bundle, a, b].forEach(function (id) { ok(admin['product/delete']({ id: id })); });
    await pay(r);
    assert.equal(count('SELECT COUNT(*) AS c FROM user_owned_entrances WHERE user_id = ?'), 1);
    assert.equal(frames(), 1);
});

test('كود المسوّق: خصم للعميل، وعمولة من المدفوع بدون الاشتراكات، ودفعات', async function () {
    var c = ok(admin['coupon/create']({ code: 'ZTAFF', pct: 10, affiliateName: 'مسوّق', commissionPct: 20, commissionSubs: false }));
    assert.equal(admin['coupon/create']({ code: 'ZTBAD', pct: 10, affiliateName: 'x', commissionPct: 0 }).error, 'invalid_commission');
    var o = await pay(await store.checkout(user, { items: ['pid:5', 'plan:month'], coupon: 'ztaff' }));
    assert.equal(o.total, 36.86);                    // 40.96 - 10%
    assert.equal(o.commission, 2.87);                // 15.97 × 0.9 × 20%
    var row = store.adminGetData().coupons.filter(function (x) { return x.id === c.id; })[0];
    assert.equal(row.due, 2.87);
    assert.equal(store.getAffiliateStats(c.id, 'x'.repeat(24), null).error, 'forbidden');
    var s = ok(store.getAffiliateStats(c.id, row.affiliate.token, null));
    assert.equal(s.orders.length, 1);
    assert.equal(JSON.stringify(s).indexOf(tag), -1); // ما فيه معلومات المشتري
    assert.equal(admin['affiliate/payout']({ id: c.id, amount: 5 }).error, 'invalid_amount');
    ok(admin['affiliate/payout']({ id: c.id, amount: 2.87 }));
    assert.equal(store.getAffiliateStats(c.id, row.affiliate.token, null).due, 0);
    assert.equal(admin['coupon/delete']({ id: c.id }).error, 'coupon_has_commission');
});

test('بحث الطلبات للأدمن، والتحقق من طلب معلّق', async function () {
    var r = ok(await buyDirect('pid:4'));
    var find = function (q, status) { return store.adminListOrders({ q: q, status: status }).orders; };
    assert.equal(find('#' + r.orderId)[0].status, 'pending');
    assert.equal(find(tag, 'pending')[0].user.username, tag);
    assert.ok(find('ztaff').length >= 1);
    assert.equal(find(tag, 'completed').some(function (o) { return o.id === r.orderId; }), false);
    links[linkOf(r)].paymentStatus = 'paid';
    assert.equal((await admin['order/verify']({ id: r.orderId })).status, 'completed');
    assert.equal(find(String(r.orderId), 'completed').length, 1);
});

test('التجربة قبل الشراء: كل قطعة يوصل نوعها وصورتها للواجهة بدون قيمة التسليم', function () {
    var elim = product(10, 'elim:phoenix'), frame = product(10, frameKey);
    var get = function (id) { return store.getPublicStore(user).products.filter(function (p) { return p.id === id; })[0]; };
    assert.deepEqual(get(elim).try, { kind: 'elim', ref: 'phoenix', image: 'assets/elim-cards/elim-card-phoenix.png' });
    assert.equal(get(elim).group, 'frame');
    assert.equal(get(elim).cardType, 'elim');
    assert.equal(get(frame).try.kind, 'frame');
    assert.match(get(frame).try.ref, /^frame-/);
    assert.equal(get(elim).delivery, undefined);
});

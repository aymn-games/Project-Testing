/**
 * AGP STORE SERVICE — المتجر (frames.html و pricing.html) ولوحة إدارته (admin-store.html)
 * وصفحات إحصائيات مبيعات كل استريمر (streamer-stats.html) وكل مسوّق (affiliate.html).
 *
 * كل الحسابات المالية هنا بالسيرفر (الأسعار، الخصومات، أكواد الخصم،
 * الإجمالي، إنشاء الطلب، توزيع سعر الباكج على منتجاته) — الواجهة تعرض فقط.
 *
 * الدفع: ميسّر أو بيلينك أو زيرو (activeGateway). checkout ينشئ طلباً 'pending'
 * ويرجّع رابط صفحة الدفع، والطلب ما يكتمل إلا بعد التحقق من البوابة نفسها
 * (verifyOrder). بدون بوابة مفعّلة: دفع تجريبي مقفول لغير الأدمن
 * (راجع config.storeMockPayments).
 *
 * التسليم: بعد اكتمال الطلب كل منتج (وكل منتج داخل باكج) ينضاف لجدول
 * store_inventory، وحسب delivery المنتج ينضاف لمقتنيات المستخدم الفعلية
 * (إطار/بطاقة إقصاء/بطاقة فوز) عبر collectibles-service.
 */

'use strict';

var crypto = require('crypto');
var db = require('../db/database');
var config = require('../config');
var logger = require('../utils/logger');
var subscriptionService = require('../subscriptions/subscription-service');
var collectiblesService = require('../collectibles/collectibles-service');
// كود آيدي مميز حسب الفئة (تسليم 'premium-id:<1-5>') — backend/premium-id/premium-id-service.js
var premiumIdService = require('../premium-id/premium-id-service');
var paylink = require('./paylink-client');
var moyasar = require('./moyasar-client');
var zero = require('./zero-client');
var emailService = require('../email/email-service');
// المنتجات الثابتة بـ frames.html و pricing.html
var DIRECT = require('./direct-products');
// اشتراكات فيرو بالمتجر (تسليم 'veyro:<خطة>') وخصم مشتركي الألعاب عليها — store/veyro-link.js
var veyroLink = require('./veyro-link');
// طلبات التصميم الخاص (المفتاح والتسليم 'design:<رقم الطلب>') — custom-designs/custom-designs-service.js
var customDesigns = require('../custom-designs/custom-designs-service');

var FIRST_ORDER_ID = 482100;
var MAX_NAME_LENGTH = 80;
var MAX_BADGE_LENGTH = 24;
var MAX_CART_ITEMS = 50;
var MAX_PRICE = 100000;
var PAY_METHODS = ['mada', 'applepay', 'card', 'stcpay'];
var PLAN_KEYS = ['basic', 'mid', 'full'];
var PLAN_CATEGORY_NAME = 'اشتراك متجر الاستريمر';
var AUTO_OFFER_BADGE_PREFIX = 'وفّر';

function now() { return Date.now(); }

function cleanText(value, maxLength) {
    return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLength);
}

function toPrice(value) {
    var n = Number(value);
    if (!isFinite(n) || n < 0) return null;
    return Math.min(MAX_PRICE, Math.round(n * 100) / 100);
}

function toId(value) {
    var n = Number(value);
    return Number.isInteger(n) && n > 0 ? n : null;
}

function round2(n) { return Math.round(n * 100) / 100; }

/**
 * صور المنتجات/الاستريمرز: إما ملف داخل المستودع (مسار نسبي بسيط مثل
 * assets/win-cards/x.png) أو رابط Cloudinary مرفوع من لوحة الأدمن لمجلد
 * المتجر. أي شيء غير ذلك يُرفض. SVG مسموح لملفات المستودع فقط (إطارات
 * متحركة مثل frame-joker-circus.svg)، مو للرفع، لأن SVG مرفوع ممكن يحمل سكربت.
 */
function isAllowedImageUrl(url) {
    if (url === '') return true;
    if (/^[A-Za-z0-9_\-]+(\/[A-Za-z0-9_\-.]+)*\.(png|jpe?g|webp|gif|svg)$/i.test(url) && url.indexOf('..') === -1) return true;
    if (!config.cloudinaryCloudName) return false;
    var prefix = 'https://res.cloudinary.com/' + config.cloudinaryCloudName + '/image/upload/';
    return url.indexOf(prefix) === 0 && /\/agp-store\//.test(url) && /^[A-Za-z0-9_\-.\/:]+$/.test(url);
}

/* ----------------------------------------------------------------------
 * القراءة وتحويل الصفوف
 * ---------------------------------------------------------------------- */

function parseJsonArray(raw) {
    try { var v = JSON.parse(raw || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
}

function mapCategory(row) {
    return { id: row.id, name: row.name, kind: row.kind };
}

function cardTypeOf(delivery) {
    delivery = delivery || '';
    if (delivery.indexOf('elim:') === 0) return 'elim';
    if (delivery.indexOf('win:') === 0) return 'win';
    return null;
}

function mapProduct(row) {
    return {
        id: row.id,
        categoryId: row.category_id,
        name: row.name,
        price: row.price,
        oldPrice: row.old_price != null ? row.old_price : null,
        offPct: row.off_pct != null ? row.off_pct : null,
        badge: row.badge || '',
        imageUrl: row.image_url || '',
        streamerId: row.streamer_id || null,
        subcatId: row.streamer_subcat_id || null,
        items: row.bundle_items ? parseJsonArray(row.bundle_items) : null,
        plan: row.plan || null,
        // نوع البطاقة بس (مو قيمة التسليم كاملة) — عشان المتجر يعرض
        // «بطاقات الإقصاء» و«بطاقات الفوز» كتبويبات مستقلة تحت الإطارات.
        cardType: cardTypeOf(row.delivery),
        sku: row.sku || null,
        hidden: !!row.hidden
    };
}

function listCategories() {
    return db.prepare('SELECT * FROM store_categories ORDER BY sort_order, id').all().map(mapCategory);
}

function listStreamers() {
    var subcats = db.prepare('SELECT * FROM store_streamer_subcats ORDER BY id').all();
    return db.prepare('SELECT * FROM store_streamers ORDER BY id').all().map(function (s) {
        return {
            id: s.id,
            name: s.name,
            user: s.tiktok_user,
            avatarUrl: s.avatar_url || '',
            subcats: subcats.filter(function (b) { return b.streamer_id === s.id; }).map(function (b) { return { id: b.id, name: b.name }; })
        };
    });
}

function listProductRows() {
    // الأحدث أولاً — نفس ترتيب البروتوتايب (المنتج الجديد يظهر بالبداية).
    return db.prepare('SELECT * FROM store_products ORDER BY created_at DESC, id DESC').all();
}

function getProductRow(id) {
    return db.prepare('SELECT * FROM store_products WHERE id = ?').get(id);
}

function getCategoryRow(id) {
    return id ? db.prepare('SELECT * FROM store_categories WHERE id = ?').get(id) : null;
}

function getCategoryByKind(kind) {
    return db.prepare('SELECT * FROM store_categories WHERE kind = ? ORDER BY id LIMIT 1').get(kind);
}

function categoryNameOf(row, categoriesById) {
    if (row.plan) return PLAN_CATEGORY_NAME;
    var cat = categoriesById[row.category_id];
    return cat ? cat.name : '';
}

/** مفتاح المنتج بالصفحات والسلة: sku للثابت، و'p<رقم>' لباقي المنتجات. */
function keyOf(row) { return row.sku || 'p' + row.id; }

function getRowByKey(key) {
    var design = /^design:(\d+)$/.exec(String(key));
    if (design) return customDesigns.storeRow(design[1]);
    var m = /^p?(\d+)$/.exec(String(key));
    return m ? getProductRow(Number(m[1])) : db.prepare('SELECT * FROM store_products WHERE sku = ?').get(String(key));
}

/**
 * وين ينعرض المنتج: 'fixed' ثابت بالصفحة، 'plan' برنامج الاستريمرز، 'bundle' باكج من
 * اللوحة، 'frame' الإطارات والمقتنيات، وnull = ما ينعرض.
 */
function groupOf(row, categoriesById) {
    if (row.plan) return 'plan';
    if (row.sku) return 'fixed';
    if (row.bundle_items) return 'bundle';
    var cat = categoriesById[row.category_id];
    return cardTypeOf(row.delivery) || (cat && (cat.kind === 'streamers' || cat.name.indexOf('إطار') !== -1)) ? 'frame' : null;
}

/**
 * القطعة اللي يقدر العميل يجربها بالمتجر قبل الشراء (رسمها بنفس كود الألعاب بالمتصفح).
 * @returns {{kind: 'frame'|'elim'|'win'|'entrance', ref: string, image: string}|null}
 */
function tryOf(row) {
    var m = /^(catalog|elim|win|entrance):(.+)$/.exec(row.delivery || '');
    if (row.delivery === 'frame') return row.image_url ? { kind: 'frame', ref: row.image_url, image: row.image_url } : null;
    if (!m) return null;
    if (m[1] === 'entrance') return { kind: 'entrance', ref: m[2], image: 'assets/entrances/' + m[2] + '/poster.webp' };
    if (m[1] === 'catalog') {
        var frame = collectiblesService.getCatalogEntry(m[2]);
        return frame && frame.image_filename ? { kind: 'frame', ref: frame.image_filename, image: frame.image_filename } : null;
    }
    var card = (m[1] === 'elim' ? collectiblesService.getElimCardCatalog() : collectiblesService.getWinCardCatalog()).filter(function (c) { return c.key === m[2]; })[0];
    return card ? { kind: m[1], ref: card.key, image: card.imageFilename } : null;
}

/**
 * بيانات المتجر العامة — بدون أي معلومة حساسة (لا delivery ولا مبيعات).
 * enabled = الدفع بالموقع مفتوح لهذا الزائر (غيره يشوف أزرار سلة).
 * @param {Object|null} user - من الجلسة لو موجودة
 */
function getPublicStore(user) {
    var categories = listCategories();
    var byId = {};
    categories.forEach(function (c) { byId[c.id] = c; });
    var products = [];
    listProductRows().forEach(function (row) {
        if (row.hidden && !row.plan) return;
        var p = mapProduct(veyroLink.priceRowFor(row, user));
        p.key = keyOf(row);
        p.group = groupOf(row, byId);
        p.try = tryOf(row);
        p.soldOut = !pidStock(user)(row);
        if (!p.imageUrl && p.try) p.imageUrl = p.try.image;
        products.push(p);
    });
    return {
        success: true,
        enabled: activeGateway() === 'zero' && useGatewayFor(user),
        categories: categories,
        streamers: listStreamers(),
        products: products,
        favorites: user
            ? db.prepare('SELECT product_id FROM store_favorites WHERE user_id = ?').all(user.id).map(function (x) { return x.product_id; })
            : []
    };
}

function isAdmin(user) { return !!(user && user.role === 'admin'); }

var GATEWAYS = { moyasar: moyasar, paylink: paylink, zero: zero };

/** البوابة المستخدمة: PAYMENT_GATEWAY لو محددة ومفعّلة، وإلا ميسّر ثم بيلينك ثم زيرو. */
function activeGateway() {
    var wanted = String(config.paymentGateway || '').toLowerCase();
    if (GATEWAYS[wanted]) return GATEWAYS[wanted].isEnabled() ? wanted : null;
    if (moyasar.isEnabled()) return 'moyasar';
    if (paylink.isEnabled()) return 'paylink';
    if (zero.isEnabled()) return 'zero';
    return null;
}

function gatewayEnv() {
    var g = activeGateway();
    return g ? GATEWAYS[g].env() : null;
}

/**
 * البوابة لهذا المستخدم؟ بيئة التجربة (test) للأدمن فقط — البطاقات
 * التجريبية تنجح بدون فلوس حقيقية، فلو انفتحت للكل ياخذون منتجات مجاناً.
 */
function useGatewayFor(user) {
    var e = gatewayEnv();
    if (e === 'production') return true;
    if (e === 'live-admin') return isAdmin(user); // دفع حقيقي — للأدمن فقط
    return e === 'test' && (isAdmin(user) || config.storeMockPayments);
}

function canPay(user) {
    var e = gatewayEnv();
    if (e === 'live-admin') return isAdmin(user); // ولا حتى الدفع التجريبي لغير الأدمن
    return !!(e === 'production' || config.storeMockPayments || isAdmin(user));
}

/* ----------------------------------------------------------------------
 * أكواد الخصم
 * ---------------------------------------------------------------------- */

function findActiveCoupon(code) {
    code = cleanText(code, 40);
    if (!code) return null;
    return db.prepare('SELECT * FROM store_coupons WHERE code = ? COLLATE NOCASE AND active = 1').get(code) || null;
}

// حد بسيط بالذاكرة ضد تجربة الأكواد عشوائياً (يُصفَّر مع إعادة التشغيل).
var couponHits = new Map();
var COUPON_WINDOW_MS = 10 * 60 * 1000;
var MAX_COUPON_TRIES = 30;
function allowCouponTry(key) {
    var t = now();
    var list = (couponHits.get(key) || []).filter(function (ts) { return t - ts < COUPON_WINDOW_MS; });
    if (list.length >= MAX_COUPON_TRIES) { couponHits.set(key, list); return false; }
    list.push(t);
    couponHits.set(key, list);
    if (couponHits.size > 5000) couponHits.clear();
    return true;
}

function checkCoupon(code, rateKey) {
    if (!allowCouponTry(rateKey || 'anon')) return { success: false, error: 'rate_limited' };
    var coupon = findActiveCoupon(code);
    if (!coupon) return { success: false, error: 'invalid_coupon' };
    return { success: true, code: coupon.code, pct: coupon.pct };
}

/* ----------------------------------------------------------------------
 * الطلبات
 * ---------------------------------------------------------------------- */

/**
 * القطع اللي تنضاف للحساب: المنتج الثابت من direct-products.js، والباكج قطع منتجاته.
 * تنحفظ مع الطلب، فتعديل المنتج أو حذفه بعد إنشاء رابط الدفع ما يأثر على التسليم.
 * @returns {Array<{productId: number, name: string, imageUrl: string, delivery: string}>}
 */
function piecesOf(row, rowsById) {
    if (row.bundle_items) {
        return parseJsonArray(row.bundle_items).reduce(function (a, id) {
            var x = rowsById ? rowsById[id] : getProductRow(id);
            return x && !x.bundle_items ? a.concat(piecesOf(x, rowsById)) : a;
        }, []);
    }
    var fixed = row.sku && DIRECT[row.sku];
    return (fixed ? fixed.deliveries : row.delivery ? [row.delivery] : []).map(function (d) {
        return { productId: row.id, name: (fixed && fixed.frameName) || row.name, imageUrl: fixed ? fixed.frameImage || '' : row.image_url || '', delivery: d };
    });
}

function ownsPiece(userId, piece) {
    var d = piece.delivery, key = d.slice(d.indexOf(':') + 1);
    if (d === 'frame') {
        return !!db.prepare("SELECT 1 FROM user_frames f JOIN custom_frames c ON c.id = CAST(f.frame_ref AS INTEGER) WHERE f.user_id = ? AND f.frame_type = 'custom' AND c.image_filename = ?").get(userId, piece.imageUrl);
    }
    if (d.indexOf('catalog:') === 0) return !!db.prepare("SELECT 1 FROM user_frames WHERE user_id = ? AND frame_type = 'catalog' AND frame_ref = ?").get(userId, key);
    if (d.indexOf('entrance:') === 0) return !!db.prepare('SELECT 1 FROM user_owned_entrances WHERE user_id = ? AND entrance_key = ?').get(userId, key);
    if (d.indexOf('elim:') === 0) return !!db.prepare('SELECT 1 FROM user_elim_cards WHERE user_id = ? AND card_key = ?').get(userId, key);
    if (d.indexOf('win:') === 0) return !!db.prepare('SELECT 1 FROM user_win_cards WHERE user_id = ? AND card_key = ?').get(userId, key);
    return false; // الاشتراك والآيدي ينشرون أكثر من مرة عادي
}

/* ---------- كمية الآيدي المميز: كل فئة أرقامها محدودة ---------- */

// اللي فتح صفحة الدفع ينحجز له رقم هالمدة، عشان ما يدفع اثنين على آخر رقم
var PID_HOLD_MS = 30 * 60 * 1000;

function pidTiers(pieces) {
    return pieces.map(function (p) { var m = /^premium-id:(\d)$/.exec(p.delivery || ''); return m && m[1]; }).filter(Boolean);
}

/** يرجع دالة take(row): true لو الكمية تكفي (وتنقص منها)، وfalse لو نفدت. */
function pidStock(user) {
    var left = {}, held = null;
    function leftOf(tier) {
        if (left[tier] !== undefined) return left[tier];
        if (!held) {
            held = {};
            db.prepare("SELECT items FROM store_orders WHERE status = 'pending' AND created_at > ? AND user_id != ? AND items LIKE '%\"premium-id:%'")
                .all(now() - PID_HOLD_MS, user ? user.id : 0).forEach(function (o) {
                    parseJsonArray(o.items).forEach(function (i) { pidTiers(i.pieces || []).forEach(function (t) { held[t] = (held[t] || 0) + 1; }); });
                });
        }
        return (left[tier] = premiumIdService.sellableCount(tier) - (held[tier] || 0));
    }
    return function take(row) {
        var need = {};
        pidTiers(piecesOf(row)).forEach(function (t) { need[t] = (need[t] || 0) + 1; });
        var tiers = Object.keys(need);
        if (tiers.some(function (t) { return leftOf(t) < need[t]; })) return false;
        tiers.forEach(function (t) { left[t] -= need[t]; });
        return true;
    };
}

function isDesign(row) { return /^design:/.test(row.delivery || ''); }

function isSubscription(piece) { return /^subscription/.test(piece.delivery); }

/** سبب منع المستخدم من شراء المنتج قبل الدفع، أو null. */
function blockReason(user, row) {
    if (isDesign(row)) return customDesigns.payBlock(user, row.delivery.slice(7));
    var pieces = piecesOf(row);
    if (pieces.some(function (p) { return p.delivery === 'frame' && !p.imageUrl; })) return 'product_unavailable';
    if (pieces.length && pieces.every(function (p) { return ownsPiece(user.id, p); })) return 'already_owned';
    return null;
}

/**
 * نسخة ثابتة من منتج داخل الطلب. الباكج يُوزَّع سعره على منتجاته بنسبة
 * (oldPrice || price) لكل منتج — لإحصائيات الاستريمرز.
 */
function buildOrderItem(row, rowsById, categoriesById) {
    var item = {
        productId: row.id,
        name: row.name,
        price: row.price,
        categoryName: categoryNameOf(row, categoriesById),
        streamerId: row.streamer_id || null,
        pieces: piecesOf(row, rowsById)
    };
    // كود آيدي مميز: الواجهة تعرض زر «اختر آيديك» بعد الدفع (الكود بصفحة الاسترداد)
    if (/^premium-id:/.test(row.delivery || '')) item.premiumId = true;
    if (row.plan) item.plan = row.plan; // باقة الاستريمرز ما لها تسليم
    if (row.bundle_items) {
        var parts = parseJsonArray(row.bundle_items).map(function (id) { return rowsById[id]; }).filter(Boolean);
        var base = parts.reduce(function (a, x) { return a + (x.old_price || x.price); }, 0) || 1;
        item.parts = parts.map(function (x) {
            if (/^premium-id:/.test(x.delivery || '')) item.premiumId = true;
            return { productId: x.id, name: x.name, streamerId: x.streamer_id || null, amount: round2(row.price * (x.old_price || x.price) / base) };
        });
    }
    return item;
}

/**
 * يحسب السلة بالسيرفر من مفاتيح المنتجات (keyOf) أو أرقامها فقط (الأسعار من قاعدة البيانات،
 * مو من المتصفح).
 * @returns {{success: boolean, error?: string, rows?: Array, subtotal?: number, discount?: number, total?: number, coupon?: Object}}
 */
function priceCart(keys, couponCode, user) {
    if (!Array.isArray(keys)) return { success: false, error: 'invalid_items' };
    keys = keys.map(String).filter(function (k, i, a) { return a.indexOf(k) === i; });
    if (keys.length === 0) return { success: false, error: 'empty_cart' };
    if (keys.length > MAX_CART_ITEMS) return { success: false, error: 'too_many_items' };

    var rows = [], take = pidStock(user);
    for (var i = 0; i < keys.length; i++) {
        var row = getRowByKey(keys[i]);
        var error = !row || (row.hidden && !row.plan) ? 'product_unavailable' : user ? blockReason(user, row) : null;
        if (!error && !take(row)) error = 'sold_out';
        if (error) return { success: false, error: error, key: keys[i] };
        // خصم مشتركي الألعاب على اشتراك فيرو (ينحسب هنا بالسيرفر)
        rows.push(veyroLink.priceRowFor(row, user));
    }
    // التصميم الخاص يندفع لحاله، عشان إلغاؤه يرجّع طلب كامل
    if (rows.length > 1 && rows.some(isDesign)) return { success: false, error: 'design_alone' };
    if (rows.filter(function (r) { return r.plan; }).length > 1 ||
        rows.filter(function (r) { return piecesOf(r).some(isSubscription); }).length > 1) return { success: false, error: 'one_plan_only' };

    var subtotal = round2(rows.reduce(function (a, r) { return a + r.price; }, 0));
    var coupon = null;
    var discount = 0;
    if (couponCode) {
        coupon = findActiveCoupon(couponCode);
        if (!coupon) return { success: false, error: 'invalid_coupon' };
        discount = round2(subtotal * coupon.pct / 100);
    }
    return { success: true, rows: rows, subtotal: subtotal, discount: discount, total: round2(subtotal - discount), coupon: coupon };
}

function nextOrderId() {
    var row = db.prepare('SELECT MAX(id) AS m FROM store_orders').get();
    return Math.max(row && row.m ? row.m : 0, FIRST_ORDER_ID - 1) + 1;
}

/** يربط منتج 'frame' بصف custom_frames بنفس صورة المنتج (يعيد استخدامه لو موجود). */
function ensureCustomFrameForProduct(row) {
    if (row.custom_frame_id) {
        var existing = db.prepare('SELECT id, image_filename FROM custom_frames WHERE id = ?').get(row.custom_frame_id);
        if (existing && existing.image_filename === row.image_url) return existing.id;
    }
    var sameImage = db.prepare('SELECT id FROM custom_frames WHERE image_filename = ? ORDER BY id LIMIT 1').get(row.image_url);
    var frameId = sameImage ? sameImage.id : collectiblesService.createCustomFrame(row.image_url, row.name).id;
    db.prepare('UPDATE store_products SET custom_frame_id = ? WHERE id = ?').run(frameId, row.id);
    return frameId;
}

/**
 * يضيف المنتج لمقتنيات المستخدم الفعلية حسب delivery. لا يرمي أخطاء.
 * 'subscription:<أشهر>' = اشتراك ستريمر (يمدّد لو فعّال)، ويُسجَّل برقم الطلب.
 * 'subscription-veyro:<أشهر>' = نفسه + اشتراك فيرو بنفس المدة (veyroLink.grantBundle).
 */
function grantDelivery(userId, row, orderId, amount) {
    var delivery = row.delivery || '';
    if (delivery === 'frame') {
        if (!row.image_url) return null;
        return collectiblesService.grantFrame(userId, 'custom', String(ensureCustomFrameForProduct(row)), { grantedBy: 'store' });
    } else if (delivery.indexOf('catalog:') === 0) {
        return collectiblesService.grantFrame(userId, 'catalog', delivery.slice(8), { grantedBy: 'store' });
    } else if (delivery.indexOf('elim:') === 0) {
        return collectiblesService.grantElimCard(userId, delivery.slice(5), 'store');
    } else if (delivery.indexOf('win:') === 0) {
        return collectiblesService.grantWinCard(userId, delivery.slice(4), 'store');
    } else if (delivery.indexOf('entrance:') === 0) {
        return collectiblesService.grantEntrance(userId, delivery.slice(9), 'store');
    } else if (delivery.indexOf('subscription:') === 0) {
        return subscriptionService.grantFromStore(userId, Number(delivery.slice(13)), orderId);
    } else if (delivery.indexOf('subscription-veyro:') === 0) {
        var bundleMonths = Number(delivery.slice(19));
        var sub = subscriptionService.grantFromStore(userId, bundleMonths, orderId);
        if (sub.success) {
            veyroLink.grantBundle(userId, bundleMonths * 30, 'store:' + orderId + ':' + row.id, orderId, 'باقة ألعاب + فيرو #' + orderId);
        }
        return sub;
    } else if (delivery.indexOf('design:') === 0) {
        return customDesigns.markPaid(delivery.slice(7), orderId, amount);
    } else if (delivery.indexOf('premium-id:') === 0) {
        // كود آيدي مميز للمشتري — يطلع له بصفحة الاسترداد ويختار رقمه من فئته
        var pidCode = premiumIdService.grantFromStore(userId, Number(delivery.slice(11)), orderId);
        // دفع متأخر من رابط قديم بعد ما خلصت الفئة: يحتاج استرجاع أو رقم من فئة ثانية
        if (premiumIdService.sellableCount(delivery.slice(11)) < 0) logger.error('Store: order #' + orderId + ' paid for ' + delivery + ' but the tier is sold out');
        return pidCode;
    } else if (delivery.indexOf('veyro:') === 0) {
        subscriptionService.makeStreamer(userId);
        // اشتراك فيرو: ينرسل لسيرفر فيرو (بطابور يعيد المحاولة) مع المبلغ المدفوع فعلاً
        veyroLink.grant(userId, delivery, amount, orderId, row.id);
        return OK;
    }
    return null;
}

/**
 * يسلّم قطع منتج مدفوع. لو قطعة ما وصلت يرمي خطأ: finalizeOrder تتراجع كاملة والطلب
 * يبقى 'pending'، والفحص الدوري يعيد التسليم (بدل طلب «مكتمل» والعميل ما وصله شي).
 */
function deliverItem(userId, item, orderId, paidF) {
    // طلب قديم بدون pieces: من المنتج الحالي
    var row = item.pieces ? null : getRowByKey(item.sku || item.productId);
    if (!item.pieces && !row) { logger.error('Store: order #' + orderId + ' has a deleted product ' + item.productId); return; }
    (item.pieces || piecesOf(row)).forEach(function (p) {
        var part = (item.parts || []).filter(function (x) { return x.productId === p.productId; })[0];
        var amount = round2((part ? part.amount : item.price) * paidF);
        var r = grantDelivery(userId, { id: p.productId, name: p.name, image_url: p.imageUrl, delivery: p.delivery }, orderId, amount);
        if (r && r.error === 'already_owned') logger.error('Store: order #' + orderId + ' paid for ' + p.delivery + ' that user ' + userId + ' already owns');
        else if (!r || !r.success) throw new Error('delivery ' + p.delivery + ' failed: ' + (r && r.error));
    });
}

/**
 * يكمّل طلباً: ينشئه + يسلّم المنتجات. معاملة واحدة.
 * @returns {Object} الطلب بعد الإنشاء
 */
/** عمولة المسوّق من المدفوع فعلاً (بعد الخصم)، وبدون الاشتراكات لو كوده ما يشملها. */
function commissionOf(priced) {
    var c = priced.coupon;
    if (!c || !c.commission_pct || !priced.subtotal) return 0;
    var base = priced.rows.reduce(function (a, row) {
        return !c.commission_subs && piecesOf(row).some(isSubscription) ? a : a + row.price;
    }, 0);
    return round2(base * (priced.total / priced.subtotal) * c.commission_pct / 100);
}

/** ينشئ الطلب بنسخة ثابتة من المنتجات وأسعارها وقت الشراء. */
function insertOrder(userId, priced, paymentMethod, status, extra) {
    var categoriesById = {};
    listCategories().forEach(function (c) { categoriesById[c.id] = c; });
    var rowsById = {};
    listProductRows().forEach(function (r) { rowsById[r.id] = r; });

    var items = priced.rows.map(function (r) { return buildOrderItem(r, rowsById, categoriesById); });
    var id = nextOrderId();
    extra = extra || {};
    db.prepare(
        'INSERT INTO store_orders (id, user_id, created_at, subtotal, discount, total, coupon_code, payment_method, payment_ref, status, items, customer_mobile, coupon_id, commission) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, userId, now(), priced.subtotal, priced.discount, priced.total,
        priced.coupon ? priced.coupon.code : null, paymentMethod, extra.paymentRef || null, status, JSON.stringify(items), extra.mobile || null,
        priced.coupon ? priced.coupon.id : null, commissionOf(priced));
    return id;
}

/**
 * يحوّل طلباً من 'pending' إلى 'completed' ويسلّم منتجاته — مرة وحدة فقط
 * (لو وصل تأكيد الدفع أكثر من مرة، الثانية ما تسوي شي).
 * @returns {boolean} true لو هذا الاستدعاء هو اللي أكمل الطلب
 */
var finalizeOrder = db.transaction(function (orderId) {
    var info = db.prepare("UPDATE store_orders SET status = 'completed' WHERE id = ? AND status = 'pending'").run(orderId);
    if (info.changes === 0) return false;
    var order = db.prepare('SELECT * FROM store_orders WHERE id = ?').get(orderId);
    var createdAt = now();
    var addInventory = db.prepare('INSERT INTO store_inventory (user_id, product_id, order_id, created_at) VALUES (?, ?, ?, ?)');
    var items = parseJsonArray(order.items);
    // المدفوع فعلاً لكل منتج (بعد كود الخصم) — نفس نسبة إحصائيات الاستريمرز
    var paidF = order.total / (items.reduce(function (a, i) { return a + i.price; }, 0) || 1);
    items.forEach(function (item) {
        if (typeof item.productId === 'number') addInventory.run(order.user_id, item.productId, orderId, createdAt);
        (item.parts || []).forEach(function (pt) { addInventory.run(order.user_id, pt.productId, orderId, createdAt); });
        if (item.plan) subscriptionService.makeStreamer(order.user_id);
        deliverItem(order.user_id, item, orderId, paidF);
    });
    return true;
});

/** يكمّل الطلب المدفوع ويرسل إيميل للأدمن (مرة وحدة). @returns {boolean} مثل finalizeOrder */
function completeOrder(orderId) {
    if (!finalizeOrder(orderId)) return false;
    if (config.supportAdminEmail) {
        var o = mapOrder(db.prepare('SELECT * FROM store_orders WHERE id = ?').get(orderId));
        var u = db.prepare('SELECT u.username, u.custom_id FROM users u JOIN store_orders s ON s.user_id = u.id WHERE s.id = ?').get(orderId) || {};
        emailService.sendStoreOrderAdminNotification({
            toEmail: config.supportAdminEmail, orderId: orderId, total: o.total, coupon: o.coupon,
            userName: (u.username || '—') + (u.custom_id ? ' #' + u.custom_id : ''),
            items: o.items.map(function (i) { return i.name; }),
            link: String(config.frontendBaseUrl || '').replace(/\/+$/, '') + '/admin-store.html#orders'
        }).catch(function (err) { logger.error('Store: order email failed:', err); });
    }
    return true;
}

/** رقم جوال سعودي → بصيغة 05xxxxxxxx، أو null لو غير صالح. */
function normalizeMobile(raw) {
    var digits = String(raw || '').replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); }).replace(/[^\d]/g, '');
    if (/^9665\d{8}$/.test(digits)) digits = '0' + digits.slice(3);
    else if (/^5\d{8}$/.test(digits)) digits = '0' + digits;
    return /^05\d{8}$/.test(digits) ? digits : null;
}

function storeUrl(query) {
    return String(config.frontendBaseUrl || '').replace(/\/+$/, '') + '/frames.html' + query;
}

/**
 * الدفع + إنشاء الطلب.
 * - بيلينك مفعّل: طلب معلّق + فاتورة بيلينك، ويرجّع رابط الدفع (redirectUrl).
 *   الطلب ما يكتمل إلا بعد التحقق من بيلينك نفسه (verifyOrder).
 * - بيلينك غير مفعّل: الدفع التجريبي القديم (للأدمن أو STORE_MOCK_PAYMENTS).
 * @param {Object} user - من الجلسة
 * @param {{items: Array<string|number>, coupon?: string, method?: string, mobile?: string}} input
 * @returns {Promise<Object>}
 */
function checkout(user, input) {
    input = input || {};
    var method = PAY_METHODS.indexOf(input.method) !== -1 ? input.method : PAY_METHODS[0];

    if (!canPay(user)) return Promise.resolve(fail('payments_not_configured'));
    if (!useGatewayFor(user)) {
        var mockPriced = priceCart(input.items, input.coupon ? cleanText(input.coupon, 40) : '', user);
        if (!mockPriced.success) return Promise.resolve(mockPriced);
        var mockId = db.transaction(function () {
            var id = insertOrder(user.id, mockPriced, method, 'pending', { paymentRef: 'mock-' + crypto.randomBytes(6).toString('hex') });
            return id;
        })();
        completeOrder(mockId);
        logger.log('Store: order #' + mockId + ' completed for user ' + user.id + ' (' + mockPriced.total + ' SAR, mock payment)');
        return Promise.resolve({ success: true, order: getOrderForUser(user, mockId) });
    }

    var gateway = activeGateway();
    // زيرو تطلب بيانات العميل بصفحتها؛ ميسّر وبيلينك يحتاجون الجوال مع الطلب
    var mobile = normalizeMobile(input.mobile);
    if (!mobile && gateway !== 'zero') return Promise.resolve(fail('invalid_mobile'));
    var priced = priceCart(input.items, input.coupon ? cleanText(input.coupon, 40) : '', user);
    if (!priced.success) return Promise.resolve(priced);
    if (!(priced.total >= 1)) return Promise.resolve(fail('invalid_total')); // أقل مبلغ عند البوابات ريال

    var orderId = insertOrder(user.id, priced, method, 'pending', { mobile: mobile });
    var names = priced.rows.map(function (r) { return r.name; }).join('، ');
    db.prepare('UPDATE store_orders SET payment_gateway = ? WHERE id = ?').run(gateway, orderId);
    var created = gateway === 'moyasar' ? createMoyasarInvoice(user, orderId, priced, names, mobile)
        : gateway === 'zero' ? createZeroPaylink(user, orderId, priced, names, mobile)
        : createPaylinkInvoice(user, orderId, priced, names, mobile);
    return created.then(function (redirectUrl) {
        return { success: true, orderId: orderId, redirectUrl: redirectUrl };
    }, function (err) { return gatewayFailed(user, orderId, gateway, err); });
}

function gatewayFailed(user, orderId, gateway, err) {
    db.prepare("UPDATE store_orders SET status = 'failed' WHERE id = ? AND status = 'pending'").run(orderId);
    logger.error('Store: ' + gateway + ' invoice failed for order #' + orderId + ':', err && err.message, err && err.detail);
    var out = fail('payment_gateway_error');
    // سبب رفض البوابة بالضبط — للأدمن فقط (للتشخيص)، العميل يشوف الرسالة العامة.
    if (isAdmin(user)) out.detail = (err && (err.detail || err.message)) || 'unknown';
    return out;
}

function createMoyasarInvoice(user, orderId, priced, names, mobile) {
    return moyasar.createInvoice({
        amount: priced.total,
        description: ('طلب متجر ألعاب أيمن #' + orderId + ' — ' + names).slice(0, 250),
        callbackUrl: String(config.publicApiBaseUrl || '').replace(/\/+$/, '') + '/api/store/moyasar/webhook',
        successUrl: storeUrl('?order=' + orderId),
        backUrl: storeUrl('?order=' + orderId),
        metadata: { order_id: String(orderId), user_id: String(user.id), mobile: mobile }
    }).then(function (inv) {
        db.prepare('UPDATE store_orders SET moyasar_invoice_id = ?, payment_ref = ? WHERE id = ?').run(inv.id, inv.id, orderId);
        logger.log('Store: order #' + orderId + ' pending Moyasar payment (' + priced.total + ' SAR, ' + moyasar.env() + ')');
        return inv.url;
    });
}

function createPaylinkInvoice(user, orderId, priced, names, mobile) {
    return paylink.addInvoice({
        amount: priced.total,
        orderNumber: String(orderId),
        clientName: cleanText(user.tiktok_display_name || user.username || 'عميل', 60),
        clientMobile: mobile,
        clientEmail: user.email || undefined,
        callBackUrl: storeUrl('?order=' + orderId),
        cancelUrl: storeUrl('?order=' + orderId),
        note: 'طلب متجر ألعاب أيمن #' + orderId,
        // سطر واحد بالمبلغ النهائي (بعد كود الخصم) عشان مجموع المنتجات = مبلغ الفاتورة.
        products: [{ title: 'طلب #' + orderId, price: priced.total, qty: 1, description: names.slice(0, 250), isDigital: true }]
    }).then(function (inv) {
        db.prepare('UPDATE store_orders SET paylink_transaction_no = ?, payment_ref = ? WHERE id = ?').run(inv.transactionNo, inv.transactionNo, orderId);
        logger.log('Store: order #' + orderId + ' pending Paylink payment (' + priced.total + ' SAR, ' + paylink.env() + ')');
        return inv.url;
    });
}

function createZeroPaylink(user, orderId, priced, names, mobile) {
    return zero.createPaylink({
        title: ('طلب #' + orderId + ' — ' + names).slice(0, 200),
        amount: priced.total,
        customer: {
            name: cleanText(user.tiktok_display_name || user.username || 'عميل', 60),
            email: user.email || undefined,
            phone: mobile ? '+966' + mobile.slice(1) : undefined
        },
        metadata: { order_id: String(orderId) }
    }).then(function (link) {
        db.prepare('UPDATE store_orders SET zero_paylink_id = ?, payment_ref = ? WHERE id = ?').run(link.id, link.id, orderId);
        logger.log('Store: order #' + orderId + ' pending Zero payment (' + priced.total + ' SAR, ' + zero.env() + ')');
        return link.url;
    });
}

/**
 * يتأكد من بيلينك مباشرة (ما نثق بأي بيانات جاية من المتصفح أو الإشعار):
 * الفاتورة مدفوعة وبنفس مبلغ الطلب → نكمل الطلب ونسلّم المنتجات.
 * @returns {Promise<string>} حالة الطلب بعد التحقق
 */
function verifyOrder(orderId) {
    var order = db.prepare('SELECT * FROM store_orders WHERE id = ?').get(orderId);
    if (!order) return Promise.resolve('not_found');
    if (order.moyasar_invoice_id) return verifyMoyasarOrder(order);
    if (order.zero_paylink_id) return verifyZeroOrder(order);
    if (order.status !== 'pending' || !order.paylink_transaction_no || !paylink.isEnabled()) return Promise.resolve(order.status);
    return paylink.getInvoice(order.paylink_transaction_no).then(function (inv) {
        var status = inv.orderStatus.toLowerCase();
        if (status === 'paid') {
            if (Math.abs(inv.amount - order.total) > 0.01) {
                logger.error('Store: Paylink amount mismatch for order #' + orderId + ' (paid ' + inv.amount + ', expected ' + order.total + ')');
                return 'pending';
            }
            if (completeOrder(orderId)) logger.log('Store: order #' + orderId + ' paid via Paylink and delivered');
            return 'completed';
        }
        if (status === 'cancelled' || status === 'canceled' || status === 'declined') {
            db.prepare("UPDATE store_orders SET status = 'failed' WHERE id = ? AND status = 'pending'").run(orderId);
            return 'failed';
        }
        return 'pending';
    }, function (err) {
        logger.error('Store: Paylink verify failed for order #' + orderId + ':', err && err.message);
        return 'pending';
    });
}

/** نفس verifyOrder لكن من ميسّر: الفاتورة 'paid' وبنفس المبلغ والعملة. */
function verifyMoyasarOrder(order) {
    var orderId = order.id;
    if (order.status !== 'pending' || !moyasar.isEnabled()) return Promise.resolve(order.status);
    return moyasar.getInvoice(order.moyasar_invoice_id).then(function (inv) {
        if (inv.status === 'paid') {
            if (Math.abs(inv.amount - order.total) > 0.01 || inv.currency !== 'SAR') {
                logger.error('Store: Moyasar amount mismatch for order #' + orderId + ' (paid ' + inv.amount + ' ' + inv.currency + ', expected ' + order.total + ')');
                return 'pending';
            }
            if (completeOrder(orderId)) logger.log('Store: order #' + orderId + ' paid via Moyasar and delivered');
            return 'completed';
        }
        if (inv.status === 'canceled' || inv.status === 'cancelled' || inv.status === 'expired' || inv.status === 'failed') {
            db.prepare("UPDATE store_orders SET status = 'failed' WHERE id = ? AND status = 'pending'").run(orderId);
            return 'failed';
        }
        return 'pending';
    }, function (err) {
        logger.error('Store: Moyasar verify failed for order #' + orderId + ':', err && err.message);
        return 'pending';
    });
}

/** نفس verifyOrder لكن من زيرو. الرابط إما مدفوع أو لا — ما فيه حالة «فشل». */
function verifyZeroOrder(order) {
    var orderId = order.id;
    if (order.status !== 'pending' || !zero.isEnabled()) return Promise.resolve(order.status);
    return zero.getPaylink(order.zero_paylink_id).then(function (link) {
        if (link.status !== 'paid') return 'pending';
        if (!(Math.abs(link.amount - order.total) <= 0.01) || link.currency !== 'SAR') {
            logger.error('Store: Zero amount mismatch for order #' + orderId + ' (paid ' + link.amount + ' ' + link.currency + ', expected ' + order.total + ')');
            return 'pending';
        }
        if (completeOrder(orderId)) logger.log('Store: order #' + orderId + ' paid via Zero and delivered');
        return 'completed';
    }, function (err) {
        logger.error('Store: Zero verify failed for order #' + orderId + ':', err && err.message);
        return 'pending';
    }).catch(function (err) {
        logger.error('Store: PAID order #' + orderId + ' not delivered yet, will retry:', err);
        return 'pending';
    });
}

function getOrderForUser(user, orderId) {
    var row = db.prepare('SELECT * FROM store_orders WHERE id = ? AND user_id = ?').get(orderId, user.id);
    return row ? mapOrder(row) : null;
}

// حد زيرو 60 طلب بالدقيقة لكل الموقع. صفحات الانتظار تاخذ نصفه بالكثير، ومرة
// كل 15 ثانية لكل طلب، والباقي لإنشاء الروابط والإشعارات (الإشعار ما ينتظر).
var ZERO_POLL_GAP_MS = 15000;
var ZERO_POLLS_PER_MIN = 30;
var zeroPolls = []; // [{id, at}] آخر دقيقة

function allowZeroPoll(orderId) {
    var t = now();
    zeroPolls = zeroPolls.filter(function (p) { return t - p.at < 60000; });
    if (zeroPolls.length >= ZERO_POLLS_PER_MIN) return false;
    if (zeroPolls.some(function (p) { return p.id === orderId && t - p.at < ZERO_POLL_GAP_MS; })) return false;
    zeroPolls.push({ id: orderId, at: t });
    return true;
}

/** صفحة المتجر بعد الرجوع من بيلينك تسأل عن طلبها. */
function getOrderStatus(user, orderId) {
    var id = toId(orderId);
    var order = id ? getOrderForUser(user, id) : null;
    if (!order) return Promise.resolve(fail('not_found'));
    var viaZero = order.status === 'pending' && db.prepare('SELECT zero_paylink_id AS z FROM store_orders WHERE id = ?').get(id).z;
    if (viaZero && !allowZeroPoll(id)) return Promise.resolve({ success: true, order: order });
    return verifyOrder(id).then(function () {
        // أكواد الآيدي المميز حقت الطلب: زر «اختر رقمك» يفتح الاختيار مباشرة بدون نسخ كود
        var codes = db.prepare('SELECT code FROM premium_id_codes WHERE order_id = ? AND owner_user_id = ? AND redeemed_at IS NULL AND burned_at IS NULL').all(id, user.id);
        return { success: true, order: getOrderForUser(user, id), premiumCodes: codes.map(function (c) { return c.code; }) };
    });
}

/**
 * إشعار بيلينك (Webhook). محتواه نفسه ما يُعتمد عليه — نستخرج منه رقم
 * الطلب أو رقم الفاتورة بس، ونتحقق من بيلينك مباشرة.
 */
function handlePaylinkWebhook(body) {
    body = body || {};
    var orderId = toId(body.merchantOrderNumber || body.orderNumber || body.order_number);
    var tx = cleanText(body.transactionNo || body.transaction_no || '', 60);
    var row = orderId ? db.prepare('SELECT id FROM store_orders WHERE id = ?').get(orderId)
        : (tx ? db.prepare('SELECT id FROM store_orders WHERE paylink_transaction_no = ?').get(tx) : null);
    if (!row) return Promise.resolve({ success: true, ignored: true });
    return verifyOrder(row.id).then(function (status) { return { success: true, status: status }; });
}

/**
 * إشعار ميسّر (callback_url للفاتورة أو Webhook من لوحة ميسّر). نفس الفكرة:
 * نستخرج رقم الفاتورة/الطلب فقط ونتحقق من ميسّر مباشرة.
 */
function handleMoyasarWebhook(body) {
    body = body || {};
    var data = body.data && typeof body.data === 'object' ? body.data : body;
    var meta = data.metadata || {};
    var invoiceId = cleanText(data.invoice_id || (body.type ? '' : data.id) || '', 80);
    var orderId = toId(meta.order_id);
    var row = invoiceId ? db.prepare('SELECT id FROM store_orders WHERE moyasar_invoice_id = ?').get(invoiceId) : null;
    if (!row && orderId) row = db.prepare('SELECT id FROM store_orders WHERE id = ? AND moyasar_invoice_id IS NOT NULL').get(orderId);
    if (!row) return Promise.resolve({ success: true, ignored: true });
    return verifyOrder(row.id).then(function (status) { return { success: true, status: status }; });
}

/**
 * إشعار زيرو (حدث order.paid). توثيقها ما يحدد محتوى data، فما نعتمد عليه:
 * لو لقينا فيه رقم رابط من روابطنا نتحقق منه، وإلا نفحص آخر الطلبات المعلّقة.
 * بالحالتين التأكيد من زيرو نفسها، فإشعار مزوّر ما يسلّم شي.
 */
function handleZeroWebhook(body) {
    var ids = (JSON.stringify(body || {}).match(/[A-Za-z0-9_-]{12,40}/g) || []).slice(0, 200);
    var find = db.prepare('SELECT id FROM store_orders WHERE zero_paylink_id = ?');
    for (var i = 0; i < ids.length; i++) {
        var row = find.get(ids[i]);
        if (row) return verifyOrder(row.id).then(function (status) { return { success: true, status: status }; });
    }
    scheduleZeroSweep();
    return Promise.resolve({ success: true });
}

var ZERO_SWEEP_DELAY_MS = 5000;
var ZERO_SWEEP_WINDOW_MS = 24 * 60 * 60 * 1000;
var ZERO_SWEEP_EVERY_MS = 5 * 60 * 1000;
var ZERO_SWEEP_MAX = 20;
var zeroSweepTimer = null;

/** إشعارات كثيرة ورا بعض = فحص واحد بعد 5 ثواني (عشان حد طلبات زيرو). */
function scheduleZeroSweep() {
    if (zeroSweepTimer) return;
    zeroSweepTimer = setTimeout(function () {
        zeroSweepTimer = null;
        sweepZeroOrders();
    }, ZERO_SWEEP_DELAY_MS);
    if (zeroSweepTimer.unref) zeroSweepTimer.unref();
}

/** يفحص الطلبات المعلّقة، الأحدث أول. @returns {Promise<number|null>} آخر رقم انفحص لو فيه باقي */
function sweepZeroOrders(beforeId) {
    var rows = db.prepare("SELECT id FROM store_orders WHERE status = 'pending' AND zero_paylink_id IS NOT NULL AND created_at > ? AND id < ? ORDER BY id DESC LIMIT ?")
        .all(now() - ZERO_SWEEP_WINDOW_MS, beforeId || Number.MAX_SAFE_INTEGER, ZERO_SWEEP_MAX);
    return rows.reduce(function (p, r) { return p.then(function () { return verifyOrder(r.id); }); }, Promise.resolve())
        .then(function () { return rows.length === ZERO_SWEEP_MAX ? rows[rows.length - 1].id : null; });
}

/**
 * فحص عند تشغيل السيرفر وكل 5 دقايق: يسلّم اللي اندفع وضاع إشعاره (السيرفر كان يعيد
 * التشغيل مثلاً) أو تعطل تسليمه، حتى لو العميل سكّر الصفحة. كل مرة 20 طلب.
 */
var zeroTimer = null;
function startZeroSweep() {
    if (zeroTimer) return;
    var cursor = null;
    var run = function () {
        if (!zero.isEnabled()) return;
        sweepZeroOrders(cursor).then(function (next) { cursor = next; }, function (err) { logger.error('Store: Zero sweep failed:', err); });
    };
    zeroTimer = setInterval(run, ZERO_SWEEP_EVERY_MS);
    if (zeroTimer.unref) zeroTimer.unref();
    run();
}

function mapOrder(row) {
    return {
        id: row.id,
        createdAt: row.created_at,
        subtotal: row.subtotal,
        discount: row.discount,
        total: row.total,
        coupon: row.coupon_code || null,
        paymentMethod: row.payment_method,
        status: row.status,
        items: parseJsonArray(row.items).map(function (i) { delete i.pieces; return i; })
    };
}

var ORDERS_PAGE = 50;

/**
 * طلبات المتجر للأدمن مع صاحب كل طلب. البحث: رقم الطلب، اليوزر، الآيدي، تيك توك، الإيميل، أو كود الخصم.
 * @param {{q?: string, status?: string, before?: string}} input - before: آخر رقم طلب بالصفحة السابقة
 */
function adminListOrders(input) {
    var q = cleanText(input.q, 80).replace(/^[#@]/, '').toLowerCase();
    var status = ['completed', 'pending', 'failed'].indexOf(input.status) !== -1 ? input.status : '';
    var rows = db.prepare(
        'SELECT o.*, u.username, u.custom_id, u.tiktok_username FROM store_orders o LEFT JOIN users u ON u.id = o.user_id ' +
        "WHERE o.id < ? AND (? = '' OR o.status = ?) AND (? = '' OR CAST(o.id AS TEXT) = ? OR instr(lower(COALESCE(u.username, '')), ?) OR CAST(u.custom_id AS TEXT) = ? " +
        "OR instr(lower(COALESCE(u.tiktok_username, '')), ?) OR lower(COALESCE(u.email, '')) = ? OR lower(COALESCE(o.coupon_code, '')) = ?) ORDER BY o.id DESC LIMIT ?"
    ).all(toId(input.before) || Number.MAX_SAFE_INTEGER, status, status, q, q, q, q, q, q, q, ORDERS_PAGE + 1);
    return {
        success: true,
        more: rows.length > ORDERS_PAGE,
        orders: rows.slice(0, ORDERS_PAGE).map(function (r) {
            var o = mapOrder(r);
            o.user = r.username ? { username: r.username, customId: r.custom_id, tiktok: r.tiktok_username || null } : null;
            return o;
        })
    };
}

/** يسأل البوابة عن طلب معلّق الحين، ويسلّمه لو مدفوع. */
function adminVerifyOrder(input) {
    return verifyOrder(toId(input.id)).then(function (status) {
        return status === 'not_found' ? fail('not_found') : { success: true, status: status };
    });
}

function listMyOrders(user) {
    var rows = db.prepare("SELECT * FROM store_orders WHERE user_id = ? AND status = 'completed' ORDER BY created_at DESC, id DESC").all(user.id);
    var images = {};
    db.prepare('SELECT id, image_url FROM store_products').all().forEach(function (r) { images[r.id] = r.image_url; });
    return {
        success: true,
        orders: rows.map(function (r) {
            var o = mapOrder(r);
            o.items.forEach(function (i) { i.imageUrl = images[i.productId] || ''; });
            return o;
        })
    };
}

/* ----------------------------------------------------------------------
 * المفضلة
 * ---------------------------------------------------------------------- */

function setFavorite(user, productId, on) {
    var id = toId(productId);
    if (!id || !getProductRow(id)) return { success: false, error: 'not_found' };
    if (on) db.prepare('INSERT OR IGNORE INTO store_favorites (user_id, product_id, created_at) VALUES (?, ?, ?)').run(user.id, id, now());
    else db.prepare('DELETE FROM store_favorites WHERE user_id = ? AND product_id = ?').run(user.id, id);
    return { success: true };
}

/* ----------------------------------------------------------------------
 * إحصائيات الاستريمر (رابط موقَّع قابل للمشاركة)
 * ---------------------------------------------------------------------- */

/**
 * مفتاح التوقيع: STORE_STATS_SECRET لو مضبوط، وإلا مفتاح عشوائي يُولَّد مرة
 * وحدة ويُحفظ بقاعدة البيانات (عشان الروابط المنسوخة تبقى صالحة بعد إعادة التشغيل).
 */
var statsSecret = null;
function getStatsSecret() {
    if (statsSecret) return statsSecret;
    if (config.storeStatsSecret) return (statsSecret = config.storeStatsSecret);
    db.prepare("INSERT OR IGNORE INTO app_settings (key, value) VALUES ('store_stats_secret', ?)").run(crypto.randomBytes(32).toString('hex'));
    statsSecret = db.prepare("SELECT value FROM app_settings WHERE key = 'store_stats_secret'").get().value;
    return statsSecret;
}

function statsToken(streamerId) {
    return crypto.createHmac('sha256', getStatsSecret()).update('store-stats:' + streamerId).digest('hex').slice(0, 32);
}

function isValidStatsToken(streamerId, token) {
    var expected = Buffer.from(statsToken(streamerId));
    var given = Buffer.from(String(token || ''));
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

/**
 * سطور مبيعات استريمر: منتجاته المباشرة + حصته من الباكجات. كل سطر
 * مضروب بنسبة (المدفوع ÷ مجموع أسعار الطلب) عشان خصم الكود ينعكس.
 */
function streamerLines(streamerId) {
    var out = [];
    db.prepare("SELECT * FROM store_orders WHERE status = 'completed' ORDER BY created_at").all().forEach(function (row) {
        var items = parseJsonArray(row.items);
        var sum = items.reduce(function (a, i) { return a + i.price; }, 0) || 1;
        var f = row.total / sum;
        items.forEach(function (i) {
            if (i.parts) {
                i.parts.forEach(function (pt) {
                    if (pt.streamerId === streamerId) out.push({ order: row.id, t: row.created_at, productId: pt.productId, name: pt.name, amount: round2(pt.amount * f), via: i.name });
                });
            } else if (i.streamerId === streamerId) {
                out.push({ order: row.id, t: row.created_at, productId: i.productId, name: i.name, amount: round2(i.price * f), via: null });
            }
        });
    });
    return out;
}

/**
 * @param {number} streamerId
 * @param {string} token - من رابط المشاركة (غير مطلوب للأدمن)
 * @param {Object|null} user
 */
function getStreamerStats(streamerId, token, user) {
    var isAdmin = !!(user && user.role === 'admin');
    var id = toId(streamerId);
    if (!id && !isAdmin) return { success: false, error: 'forbidden' };
    var streamers = listStreamers();
    if (!id && isAdmin && streamers.length) id = streamers[0].id;
    var streamer = streamers.filter(function (s) { return s.id === id; })[0];
    if (!streamer) return { success: false, error: 'not_found' };
    if (!isAdmin && !isValidStatsToken(id, token)) return { success: false, error: 'forbidden' };

    var images = {};
    db.prepare('SELECT id, image_url FROM store_products WHERE streamer_id = ?').all(id).forEach(function (r) { images[r.id] = r.image_url; });

    return {
        success: true,
        streamer: { id: streamer.id, name: streamer.name, user: streamer.user, avatarUrl: streamer.avatarUrl },
        // قائمة الاستريمرز للتنقّل بينهم — للأدمن فقط
        streamers: isAdmin ? streamers.map(function (s) { return { id: s.id, name: s.name }; }) : null,
        lines: streamerLines(id),
        images: images
    };
}

/* ----------------------------------------------------------------------
 * الأدمن — قراءة كل البيانات
 * ---------------------------------------------------------------------- */

function deliveryOptions() {
    var frames = collectiblesService.getCatalog().map(function (c) {
        return { value: 'catalog:' + c.slug, label: 'إطار: ' + (c.display_name_ar || c.slug) };
    });
    var elims = collectiblesService.getElimCardCatalog().filter(function (c) { return !c.limited; }).map(function (c) { return { value: 'elim:' + c.key, label: c.displayNameAr }; });
    var wins = collectiblesService.getWinCardCatalog().filter(function (c) { return !c.limited; }).map(function (c) { return { value: 'win:' + c.key, label: c.displayNameAr }; });
    var entrances = collectiblesService.getEntranceCatalog().map(function (e) { return { value: 'entrance:' + e.key, label: 'دخولية: ' + e.displayNameAr }; });
    var subs = subscriptionService.listPlans(false).map(function (p) { return { value: 'subscription:' + p.months, label: 'اشتراك ستريمر: ' + p.name }; });
    var bundles = subscriptionService.listPlans(false).map(function (p) { return { value: 'subscription-veyro:' + p.months, label: 'اشتراك ستريمر + فيرو: ' + p.name }; });
    var premiumIds = premiumIdService.tiersList().map(function (t) { return { value: 'premium-id:' + t.tier, label: 'كود آيدي مميز: ' + t.name + ' (' + t.min + '–' + t.max + ')' }; });
    return [{ value: '', label: 'بدون تسليم تلقائي' }, { value: 'frame', label: 'إطار بروفايل (صورة المنتج)' }]
        .concat(frames, elims, wins, entrances, subs, bundles, premiumIds, veyroLink.deliveryOptions());
}

/** منتجات اشتراك الستريمر الظاهرة بالمتجر (لأزرار «اشترك/جدّد» بالبروفايل). veyro = باقة «ألعاب + فيرو». */
function subscriptionProducts() {
    return listProductRows().filter(function (r) { return !r.hidden && (r.sku || /-veyro/.test(r.delivery)) && /^subscription(-veyro)?:\d+$/.test(r.delivery || ''); })
        .map(function (r) {
            var m = /^subscription(-veyro)?:(\d+)$/.exec(r.delivery);
            return { id: r.id, name: r.name, price: r.price, months: Number(m[2]), veyro: Boolean(m[1]) };
        })
        .sort(function (a, b) { return (a.veyro - b.veyro) || (a.months - b.months); });
}

function isValidDelivery(value) {
    return deliveryOptions().some(function (o) { return o.value === value; });
}

function adminGetData() {
    var streamers = listStreamers().map(function (s) { s.statsToken = statsToken(s.id); return s; });
    var deliveries = {};
    listProductRows().forEach(function (r) { deliveries[r.id] = r.delivery || ''; });
    var products = listProductRows().map(mapProduct).map(function (p) { p.delivery = deliveries[p.id]; return p; });
    return {
        success: true,
        categories: listCategories(),
        streamers: streamers,
        products: products,
        coupons: listCoupons(),
        orders: db.prepare("SELECT * FROM store_orders WHERE status = 'completed' ORDER BY created_at").all().map(mapOrder),
        deliveryOptions: deliveryOptions(),
        cloudinaryReady: Boolean(config.cloudinaryCloudName && config.cloudinaryApiKey && config.cloudinaryApiSecret)
    };
}

/* ----------------------------------------------------------------------
 * الأدمن — التعديلات (كل دالة ترجع {success, error?})
 * ---------------------------------------------------------------------- */

var OK = { success: true };

function fail(error) { return { success: false, error: error }; }

function createCategory(input) {
    var name = cleanText(input.name, MAX_NAME_LENGTH);
    if (!name) return fail('empty_name');
    if (db.prepare('SELECT id FROM store_categories WHERE name = ?').get(name)) return fail('name_taken');
    var maxOrder = db.prepare('SELECT MAX(sort_order) AS m FROM store_categories').get().m || 0;
    var info = db.prepare("INSERT INTO store_categories (name, kind, sort_order, created_at) VALUES (?, 'normal', ?, ?)").run(name, maxOrder + 1, now());
    return { success: true, id: Number(info.lastInsertRowid) };
}

function updateCategory(input) {
    var cat = getCategoryRow(toId(input.id));
    if (!cat) return fail('not_found');
    var name = cleanText(input.name, MAX_NAME_LENGTH);
    if (!name) return fail('empty_name');
    if (db.prepare('SELECT id FROM store_categories WHERE name = ? AND id != ?').get(name, cat.id)) return fail('name_taken');
    db.prepare('UPDATE store_categories SET name = ? WHERE id = ?').run(name, cat.id);
    return OK;
}

var deleteCategory = db.transaction(function (input) {
    var cat = getCategoryRow(toId(input.id));
    if (!cat) return fail('not_found');
    if (db.prepare('SELECT 1 FROM store_products WHERE category_id = ? AND sku IS NOT NULL').get(cat.id)) return fail('builtin_product');
    db.prepare('DELETE FROM store_products WHERE category_id = ?').run(cat.id);
    db.prepare('DELETE FROM store_categories WHERE id = ?').run(cat.id);
    return OK;
});

function createStreamer(input) {
    var name = cleanText(input.name, MAX_NAME_LENGTH);
    var user = cleanText(input.user, 40).replace(/@/g, '');
    if (!name || !user) return fail('missing_fields');
    var info = db.prepare('INSERT INTO store_streamers (name, tiktok_user, created_at) VALUES (?, ?, ?)').run(name, user, now());
    return { success: true, id: Number(info.lastInsertRowid) };
}

function updateStreamer(input) {
    var id = toId(input.id);
    var s = id && db.prepare('SELECT * FROM store_streamers WHERE id = ?').get(id);
    if (!s) return fail('not_found');
    var name = input.name !== undefined ? cleanText(input.name, MAX_NAME_LENGTH) : s.name;
    var user = input.user !== undefined ? cleanText(input.user, 40).replace(/@/g, '') : s.tiktok_user;
    var avatar = input.avatarUrl !== undefined ? cleanText(input.avatarUrl, 500) : s.avatar_url;
    if (!name) return fail('empty_name');
    if (!isAllowedImageUrl(avatar)) return fail('invalid_image');
    db.prepare('UPDATE store_streamers SET name = ?, tiktok_user = ?, avatar_url = ? WHERE id = ?').run(name, user, avatar, id);
    return OK;
}

var deleteStreamer = db.transaction(function (input) {
    var id = toId(input.id);
    if (!id || !db.prepare('SELECT id FROM store_streamers WHERE id = ?').get(id)) return fail('not_found');
    db.prepare('DELETE FROM store_products WHERE streamer_id = ?').run(id);
    db.prepare('DELETE FROM store_streamer_subcats WHERE streamer_id = ?').run(id);
    db.prepare('DELETE FROM store_streamers WHERE id = ?').run(id);
    return OK;
});

function createSubcat(input) {
    var streamerId = toId(input.streamerId);
    var name = cleanText(input.name, MAX_NAME_LENGTH);
    if (!streamerId || !db.prepare('SELECT id FROM store_streamers WHERE id = ?').get(streamerId)) return fail('not_found');
    if (!name) return fail('empty_name');
    if (db.prepare('SELECT id FROM store_streamer_subcats WHERE streamer_id = ? AND name = ?').get(streamerId, name)) return fail('name_taken');
    var info = db.prepare('INSERT INTO store_streamer_subcats (streamer_id, name, created_at) VALUES (?, ?, ?)').run(streamerId, name, now());
    return { success: true, id: Number(info.lastInsertRowid) };
}

var deleteSubcat = db.transaction(function (input) {
    var id = toId(input.id);
    if (!id) return fail('not_found');
    db.prepare('UPDATE store_products SET streamer_subcat_id = NULL WHERE streamer_subcat_id = ?').run(id);
    db.prepare('DELETE FROM store_streamer_subcats WHERE id = ?').run(id);
    return OK;
});

function firstStreamerId() {
    var row = db.prepare('SELECT id FROM store_streamers ORDER BY id LIMIT 1').get();
    return row ? row.id : null;
}

function validSubcatFor(streamerId, subcatId) {
    if (!streamerId || !subcatId) return null;
    return db.prepare('SELECT id FROM store_streamer_subcats WHERE id = ? AND streamer_id = ?').get(subcatId, streamerId) ? subcatId : null;
}

function createProduct(input) {
    var name = cleanText(input.name, MAX_NAME_LENGTH);
    var price = toPrice(input.price);
    var cat = getCategoryRow(toId(input.categoryId));
    if (!name) return fail('empty_name');
    if (!(price > 0)) return fail('invalid_price');
    if (!cat || cat.kind === 'bundles') return fail('invalid_category');
    var streamerId = null;
    var subcatId = null;
    if (cat.kind === 'streamers') {
        streamerId = toId(input.streamerId) || firstStreamerId();
        if (!streamerId || !db.prepare('SELECT id FROM store_streamers WHERE id = ?').get(streamerId)) return fail('invalid_streamer');
        subcatId = validSubcatFor(streamerId, toId(input.subcatId));
    }
    var delivery = input.delivery !== undefined ? String(input.delivery) : (cat.kind === 'streamers' || /إطار/.test(cat.name) ? 'frame' : '');
    if (!isValidDelivery(delivery)) delivery = '';
    var info = db.prepare(
        'INSERT INTO store_products (category_id, name, price, badge, streamer_id, streamer_subcat_id, delivery, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(cat.id, name, price, cleanText(input.badge, MAX_BADGE_LENGTH), streamerId, subcatId, delivery, now());
    return { success: true, id: Number(info.lastInsertRowid) };
}

/** مجموع أسعار منتجات الباكج الحالية. */
function bundleSum(items) {
    return round2(items.reduce(function (a, id) { var r = getProductRow(id); return a + (r ? r.price : 0); }, 0));
}

function updateProduct(input) {
    var row = getProductRow(toId(input.id));
    if (!row) return fail('not_found');
    var next = {
        name: row.name, category_id: row.category_id, price: row.price, old_price: row.old_price, off_pct: row.off_pct,
        badge: row.badge, image_url: row.image_url, streamer_id: row.streamer_id, streamer_subcat_id: row.streamer_subcat_id,
        delivery: row.delivery, hidden: row.hidden
    };

    if (input.name !== undefined) {
        next.name = cleanText(input.name, MAX_NAME_LENGTH);
        if (!next.name) return fail('empty_name');
    }
    if (input.badge !== undefined) next.badge = cleanText(input.badge, MAX_BADGE_LENGTH);
    if (input.imageUrl !== undefined) {
        next.image_url = cleanText(input.imageUrl, 500);
        if (!isAllowedImageUrl(next.image_url)) return fail('invalid_image');
    }
    // إخفاء/إظهار من المتجر (باقات الاستريمرز hidden دايماً ولها عرضها)
    if (input.hidden !== undefined && !row.plan) next.hidden = input.hidden ? 1 : 0;
    if (input.delivery !== undefined) {
        if (row.sku) return fail('builtin_product');
        if (!isValidDelivery(String(input.delivery))) return fail('invalid_delivery');
        next.delivery = String(input.delivery);
    }
    if (input.categoryId !== undefined && !row.bundle_items && !row.plan) {
        var cat = getCategoryRow(toId(input.categoryId));
        if (!cat || cat.kind === 'bundles') return fail('invalid_category');
        next.category_id = cat.id;
        if (cat.kind === 'streamers') {
            next.streamer_id = row.streamer_id || firstStreamerId();
        } else {
            next.streamer_id = null;
            next.streamer_subcat_id = null;
        }
    }
    if (input.streamerId !== undefined && next.streamer_id) {
        var sid = toId(input.streamerId);
        if (!sid || !db.prepare('SELECT id FROM store_streamers WHERE id = ?').get(sid)) return fail('invalid_streamer');
        if (sid !== next.streamer_id) next.streamer_subcat_id = null;
        next.streamer_id = sid;
    }
    if (input.subcatId !== undefined) {
        next.streamer_subcat_id = validSubcatFor(next.streamer_id, toId(input.subcatId));
    }
    if (input.price !== undefined) {
        var price = toPrice(input.price);
        if (price === null) return fail('invalid_price');
        next.price = price;
        if (row.bundle_items) {
            var sum = bundleSum(parseJsonArray(row.bundle_items));
            next.old_price = sum > price ? sum : null;
        }
    }
    if (input.offPct !== undefined && !row.bundle_items) {
        // نفس قاعدة "العروض": old = السعر الأساسي، السعر = مقرّب بعد الخصم.
        var pct = Math.min(90, Math.max(0, Math.round(Number(input.offPct) || 0)));
        var base = next.old_price || next.price;
        var autoBadge = !next.badge || next.badge.indexOf(AUTO_OFFER_BADGE_PREFIX) === 0;
        if (pct > 0) {
            next.old_price = base;
            next.price = round2(base * (1 - pct / 100));
            next.off_pct = pct;
            if (autoBadge) next.badge = AUTO_OFFER_BADGE_PREFIX + ' ' + pct + '٪';
        } else {
            next.price = base;
            next.old_price = null;
            next.off_pct = null;
            if (autoBadge) next.badge = '';
        }
    }

    db.prepare(
        'UPDATE store_products SET name = ?, category_id = ?, price = ?, old_price = ?, off_pct = ?, badge = ?, image_url = ?, ' +
        'streamer_id = ?, streamer_subcat_id = ?, delivery = ?, hidden = ? WHERE id = ?'
    ).run(next.name, next.category_id, next.price, next.old_price, next.off_pct, next.badge, next.image_url,
        next.streamer_id, next.streamer_subcat_id, next.delivery, next.hidden, row.id);

    // صورة جديدة لمنتج "إطار بروفايل" سبق بيعه: نحدّث صورة الإطار عند كل من اشتراه.
    if (row.custom_frame_id && next.image_url && next.image_url !== row.image_url) {
        var shared = db.prepare('SELECT COUNT(*) AS n FROM store_products WHERE custom_frame_id = ?').get(row.custom_frame_id).n;
        if (shared === 1) db.prepare('UPDATE custom_frames SET image_filename = ? WHERE id = ?').run(next.image_url, row.custom_frame_id);
        else db.prepare('UPDATE store_products SET custom_frame_id = NULL WHERE id = ?').run(row.id);
    }
    return OK;
}

function deleteProduct(input) {
    var row = getProductRow(toId(input.id));
    if (!row) return fail('not_found');
    if (row.plan) return fail('cannot_delete_plan');
    if (row.sku) return fail('builtin_product'); // تقدر تخفيه بدل الحذف
    db.prepare('DELETE FROM store_products WHERE id = ?').run(row.id);
    db.prepare('DELETE FROM store_favorites WHERE product_id = ?').run(row.id);
    return OK;
}

function applyOffer(input) {
    var row = getProductRow(toId(input.productId));
    if (!row || row.bundle_items) return fail('not_found');
    if (row.old_price) return fail('offer_exists');
    var pct = Math.round(Number(input.pct));
    if (!(pct >= 1 && pct <= 90)) return fail('invalid_pct');
    var badge = cleanText(input.badge, MAX_BADGE_LENGTH) || (AUTO_OFFER_BADGE_PREFIX + ' ' + pct + '٪');
    db.prepare('UPDATE store_products SET old_price = price, price = ?, off_pct = ?, badge = ? WHERE id = ?')
        .run(round2(row.price * (1 - pct / 100)), pct, badge, row.id);
    return OK;
}

function removeOffer(input) {
    var row = getProductRow(toId(input.productId));
    if (!row || !row.old_price || row.bundle_items) return fail('not_found');
    var badge = row.badge && row.badge.indexOf(AUTO_OFFER_BADGE_PREFIX) === 0 ? '' : row.badge;
    db.prepare('UPDATE store_products SET price = old_price, old_price = NULL, off_pct = NULL, badge = ? WHERE id = ?').run(badge, row.id);
    return OK;
}

function ensureBundlesCategory() {
    var cat = getCategoryByKind('bundles');
    if (cat) return cat.id;
    var maxOrder = db.prepare('SELECT MAX(sort_order) AS m FROM store_categories').get().m || 0;
    return Number(db.prepare("INSERT INTO store_categories (name, kind, sort_order, created_at) VALUES ('الباكجات', 'bundles', ?, ?)").run(maxOrder + 1, now()).lastInsertRowid);
}

var createBundle = db.transaction(function (input) {
    var name = cleanText(input.name, MAX_NAME_LENGTH);
    var price = toPrice(input.price);
    if (!name) return fail('empty_name');
    var items = [];
    (Array.isArray(input.items) ? input.items : []).forEach(function (raw) {
        var id = toId(raw);
        var r = id && getProductRow(id);
        if (r && !r.bundle_items && !r.hidden && items.indexOf(id) === -1) items.push(id);
    });
    if (items.length < 2) return fail('min_two_items');
    if (!(price > 0)) return fail('invalid_price');
    var sum = bundleSum(items);
    var info = db.prepare(
        'INSERT INTO store_products (category_id, name, price, old_price, badge, bundle_items, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(ensureBundlesCategory(), name, price, sum > price ? sum : null, cleanText(input.badge, MAX_BADGE_LENGTH) || 'باكج', JSON.stringify(items), now());
    return { success: true, id: Number(info.lastInsertRowid) };
});

function createCoupon(input) {
    var code = cleanText(input.code, 40).toUpperCase().replace(/\s/g, '');
    var pct = Math.round(Number(input.pct));
    if (!code) return fail('empty_code');
    if (!/^[A-Z0-9_\-]+$/.test(code)) return fail('invalid_code');
    if (!(pct >= 1 && pct <= 90)) return fail('invalid_pct');
    if (db.prepare('SELECT id FROM store_coupons WHERE code = ? COLLATE NOCASE').get(code)) return fail('code_taken');
    // كود مسوّق: اسم + نسبة عمولة
    var affiliate = cleanText(input.affiliateName, MAX_NAME_LENGTH);
    var commission = affiliate ? Math.round(Number(input.commissionPct)) : 0;
    if (affiliate && !(commission >= 1 && commission <= 90)) return fail('invalid_commission');
    var info = db.prepare('INSERT INTO store_coupons (code, pct, active, created_at, affiliate_name, commission_pct, commission_subs) VALUES (?, ?, 1, ?, ?, ?, ?)')
        .run(code, pct, now(), affiliate || null, commission, input.commissionSubs === false ? 0 : 1);
    return { success: true, id: Number(info.lastInsertRowid) };
}

function toggleCoupon(input) {
    var id = toId(input.id);
    var info = db.prepare('UPDATE store_coupons SET active = 1 - active WHERE id = ?').run(id || 0);
    return info.changes ? OK : fail('not_found');
}

function deleteCoupon(input) {
    var id = toId(input.id) || 0;
    // كود مسوّق انباع فيه: يتوقف بس، عشان حساب عمولته ما يضيع
    if (db.prepare("SELECT 1 FROM store_orders WHERE coupon_id = ? AND commission > 0 AND status != 'failed'").get(id)) return fail('coupon_has_commission');
    var info = db.prepare('DELETE FROM store_coupons WHERE id = ?').run(id);
    return info.changes ? OK : fail('not_found');
}

/* ----------------------------------------------------------------------
 * التسويق بالعمولة
 * ---------------------------------------------------------------------- */

function affiliateTotals(couponId) {
    var s = db.prepare("SELECT COUNT(*) AS uses, COALESCE(SUM(total), 0) AS sales, COALESCE(SUM(commission), 0) AS earned FROM store_orders WHERE coupon_id = ? AND status = 'completed'").get(couponId);
    var paid = db.prepare('SELECT COALESCE(SUM(amount), 0) AS paid FROM store_affiliate_payouts WHERE coupon_id = ?').get(couponId).paid;
    return { uses: s.uses, sales: round2(s.sales), earned: round2(s.earned), paid: round2(paid), due: round2(s.earned - paid) };
}

function affiliateToken(couponId) {
    return crypto.createHmac('sha256', getStatsSecret()).update('affiliate:' + couponId).digest('hex').slice(0, 24);
}

function listCoupons() {
    return db.prepare('SELECT * FROM store_coupons ORDER BY created_at DESC, id DESC').all().map(function (c) {
        return Object.assign({ id: c.id, code: c.code, pct: c.pct, active: !!c.active }, affiliateTotals(c.id), c.affiliate_name
            ? { affiliate: { name: c.affiliate_name, pct: c.commission_pct, subs: !!c.commission_subs, token: affiliateToken(c.id) } } : null);
    });
}

/** صفحة المسوّق (affiliate.html?c=<id>&t=<token>): مبيعاته وعمولته، بدون أي معلومة عن المشترين. */
function getAffiliateStats(couponId, token, user) {
    var c = db.prepare('SELECT * FROM store_coupons WHERE id = ? AND affiliate_name IS NOT NULL').get(toId(couponId) || 0);
    var given = Buffer.from(String(token || '')), real = Buffer.from(c ? affiliateToken(c.id) : '');
    if (!c || (!isAdmin(user) && !(given.length === real.length && crypto.timingSafeEqual(given, real)))) return fail('forbidden');
    return Object.assign({
        success: true, name: c.affiliate_name, code: c.code, active: !!c.active, pct: c.pct, commissionPct: c.commission_pct, subs: !!c.commission_subs,
        orders: db.prepare("SELECT * FROM store_orders WHERE coupon_id = ? AND status = 'completed' ORDER BY id DESC LIMIT 200").all(c.id).map(function (o) {
            return { t: o.created_at, items: parseJsonArray(o.items).map(function (i) { return i.name; }), total: o.total, commission: o.commission };
        }),
        payouts: db.prepare('SELECT amount, created_at AS t FROM store_affiliate_payouts WHERE coupon_id = ? ORDER BY id DESC').all(c.id)
    }, affiliateTotals(c.id));
}

/** تسجيل مبلغ حوّله الأدمن للمسوّق (التحويل نفسه برّا الموقع). */
function recordPayout(input) {
    var c = db.prepare('SELECT id FROM store_coupons WHERE id = ? AND affiliate_name IS NOT NULL').get(toId(input.id) || 0);
    if (!c) return fail('not_found');
    var amount = round2(Number(input.amount));
    if (!(amount > 0) || amount > affiliateTotals(c.id).due) return fail('invalid_amount');
    db.prepare('INSERT INTO store_affiliate_payouts (coupon_id, amount, created_at) VALUES (?, ?, ?)').run(c.id, amount, now());
    return OK;
}

/* ----------------------------------------------------------------------
 * رفع الصور (Cloudinary — توقيع فقط، الملف يُرفع مباشرة من المتصفح)
 * ---------------------------------------------------------------------- */

var MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function getUploadSignature(input) {
    if (!(config.cloudinaryCloudName && config.cloudinaryApiKey && config.cloudinaryApiSecret)) return fail('uploads_not_configured');
    input = input || {};
    var ext = String(input.fileName || '').split('.').pop().toLowerCase();
    if (['png', 'jpg', 'jpeg', 'webp', 'gif'].indexOf(ext) === -1) return fail('file_type_not_allowed');
    var size = Number(input.fileSize);
    if (!isFinite(size) || size <= 0) return fail('invalid_file_size');
    if (size > MAX_IMAGE_BYTES) return fail('file_too_large');
    var params = {
        allowed_formats: 'png,jpg,jpeg,webp,gif',
        public_id: 'agp-store/' + crypto.randomBytes(12).toString('hex'),
        timestamp: Math.floor(now() / 1000)
    };
    var toSign = Object.keys(params).sort().map(function (k) { return k + '=' + params[k]; }).join('&');
    return {
        success: true,
        apiKey: config.cloudinaryApiKey,
        uploadUrl: 'https://api.cloudinary.com/v1_1/' + encodeURIComponent(config.cloudinaryCloudName) + '/image/upload',
        params: params,
        signature: crypto.createHash('sha1').update(toSign + config.cloudinaryApiSecret).digest('hex')
    };
}

/* ----------------------------------------------------------------------
 * البيانات الأولية (أول تشغيل فقط — لو جدول التصنيفات فاضي)
 * ---------------------------------------------------------------------- */

// التصنيفات + الاستريمر «الريس» بإطاراته الثلاثة (صورها موجودة أصلاً
// بالمستودع، ومربوطة بنفس مقتنياتها: بطاقة الفوز/بطاقة الإقصاء/الإطار) +
// باقات برنامج الاستريمرز + كودا الخصم من ملف التسليم. باقي المنتجات
// والاستريمرز في البروتوتايب كانت أمثلة وهمية، فما تنضاف.
(function ensureStoreSeed() {
    if (db.prepare('SELECT COUNT(*) AS n FROM store_categories').get().n > 0) return;
    var t = now();
    var seed = db.transaction(function () {
        var catIds = {};
        [
            ['إطارات الأندية', 'normal'], ['إطارات عامة', 'normal'], ['إطارات الاستريمرز', 'streamers'],
            ['باقات ألعاب', 'normal'], ['تأثيرات البث', 'normal'], ['اشتراكات', 'normal'], ['الباكجات', 'bundles']
        ].forEach(function (c, i) {
            catIds[c[1] === 'normal' ? c[0] : c[1]] = Number(db.prepare('INSERT INTO store_categories (name, kind, sort_order, created_at) VALUES (?, ?, ?, ?)').run(c[0], c[1], i + 1, t).lastInsertRowid);
        });

        var rayes = Number(db.prepare('INSERT INTO store_streamers (name, tiktok_user, created_at) VALUES (?, ?, ?)').run('الريس', 'alrayes', t).lastInsertRowid);
        var subBroadcast = Number(db.prepare('INSERT INTO store_streamer_subcats (streamer_id, name, created_at) VALUES (?, ?, ?)').run(rayes, 'إطارات البث', t).lastInsertRowid);
        var subBattles = Number(db.prepare('INSERT INTO store_streamer_subcats (streamer_id, name, created_at) VALUES (?, ?, ?)').run(rayes, 'إطارات المعارك', t).lastInsertRowid);

        var insertProduct = db.prepare(
            'INSERT INTO store_products (category_id, name, price, old_price, badge, image_url, streamer_id, streamer_subcat_id, plan, hidden, delivery, created_at) ' +
            'VALUES (@category_id, @name, @price, @old_price, @badge, @image_url, @streamer_id, @streamer_subcat_id, @plan, @hidden, @delivery, @created_at)'
        );
        function product(p) {
            return insertProduct.run(Object.assign({
                category_id: null, old_price: null, badge: '', image_url: '', streamer_id: null, streamer_subcat_id: null,
                plan: null, hidden: 0, delivery: '', created_at: t
            }, p));
        }
        // created_at تنازلي بسيط عشان يحافظ على ترتيب العرض بالبروتوتايب.
        product({ category_id: catIds.streamers, name: 'إطار فوز الريس', price: 59, badge: 'الأكثر طلباً', image_url: 'assets/win-cards/win-card-rais-blue.png', streamer_id: rayes, streamer_subcat_id: subBroadcast, delivery: 'win:rais-blue', created_at: t + 3 });
        product({ category_id: catIds.streamers, name: 'إطار عملية إقصاء', price: 69, badge: 'جديد', image_url: 'assets/elim-cards/elim-card-crystal-crown.png', streamer_id: rayes, streamer_subcat_id: subBattles, delivery: 'elim:crystal-crown', created_at: t + 2 });
        product({ category_id: catIds.streamers, name: 'إطار الريس الكريستالي', price: 49, old_price: 65, image_url: 'frame-rais-sapphire.png', streamer_id: rayes, streamer_subcat_id: subBroadcast, delivery: 'frame', created_at: t + 1 });

        product({ name: 'الباقة الأساسية', price: 39, plan: 'basic', hidden: 1 });
        product({ name: 'الباقة المتوسطة', price: 49, plan: 'mid', hidden: 1 });
        product({ name: 'الباقة المتكاملة', price: 59, plan: 'full', hidden: 1 });

        var insertCoupon = db.prepare('INSERT INTO store_coupons (code, pct, active, created_at) VALUES (?, ?, 1, ?)');
        insertCoupon.run('WELCOME10', 10, t);
        insertCoupon.run('RAYES20', 20, t + 1);
    });
    seed();
    logger.log('Store: seeded default categories, streamer, plans and coupons');
}());

// تحديث الكتالوج (مرة وحدة لكل قاعدة بيانات): حذف منتجات الريس الثلاثة،
// إضافة إطارات التصميم الموجودة صورها بالمستودع في «إطارات الأندية» و«إطارات
// عامة»، وتوحيد سعر كل المنتجات القابلة للبيع على 17.95 (الباقات والباكجات
// ما تتغير).
var CATALOG_V2_PRICE = 17.95;
var CATALOG_V2_FRAMES = [
    ['إطارات الأندية', 'إطار الأهلي', 'frame-al-ahli.png'],
    ['إطارات الأندية', 'إطار الأهلي الجوهرة', 'frame-club-ahli-jawahara.png'],
    ['إطارات الأندية', 'إطار الهلال المدينة', 'frame-club-hilal-city.png'],
    ['إطارات الأندية', 'إطار الهلال التاج', 'frame-club-hilal-crown.png'],
    ['إطارات الأندية', 'إطار الهلال الراية', 'frame-club-hilal-flag.png'],
    ['إطارات الأندية', 'إطار الهلال النجوم', 'frame-club-hilal-stars.png'],
    ['إطارات الأندية', 'إطار الهلال الكأس', 'frame-club-hilal-trophy.png'],
    ['إطارات الأندية', 'إطار الهلال الذيب', 'frame-club-hilal-wolf.png'],
    ['إطارات الأندية', 'إطار الاتحاد التاج', 'frame-club-ittihad-crown.png'],
    ['إطارات الأندية', 'إطار النصر التاج', 'frame-club-nassr-crown.png'],
    ['إطارات الأندية', 'إطار النصر النسر', 'frame-club-nassr-eagle.png'],
    ['إطارات الأندية', 'إطار النصر النخلة', 'frame-club-nassr-palm.png'],
    ['إطارات عامة', 'إطار السعودية الدلة', 'frame-country-ksa-dallah.png'],
    ['إطارات عامة', 'إطار السعودية الصقر', 'frame-country-ksa-falcon.png'],
    ['إطارات عامة', 'إطار الملعب', 'frame-general-stadium.png'],
    ['إطارات عامة', 'إطار ملاك القمر', 'frame-girls-angel-moon.png'],
    ['إطارات عامة', 'إطار الأرنب الأزرق', 'frame-girls-bunny-blue.png'],
    ['إطارات عامة', 'إطار تاج الورد', 'frame-girls-crown-rose.png'],
    ['إطارات عامة', 'إطار كيتي القلوب', 'frame-girls-kitty-hearts.png'],
    ['إطارات عامة', 'إطار كيتي الهلال', 'frame-girls-kitty-hilal.png'],
    ['إطارات عامة', 'إطار كيتي', 'frame-girls-kitty.png'],
    ['إطارات عامة', 'إطار التنين', 'frame-rare-dragon.png']
];
var CATALOG_V2_REMOVED_IMAGES = ['assets/win-cards/win-card-rais-blue.png', 'assets/elim-cards/elim-card-crystal-crown.png', 'frame-rais-sapphire.png'];
var CATALOG_V2_REMOVED_NAMES = ['إطار فوز الريس', 'إطار عملية إقصاء', 'إطار الريس الكريستالي'];

(function ensureCatalogV2() {
    if (db.prepare("SELECT 1 FROM app_settings WHERE key = 'store_catalog_v2'").get()) return;
    var t = now();
    db.transaction(function () {
        db.prepare('SELECT id, name, image_url FROM store_products').all().forEach(function (r) {
            if (CATALOG_V2_REMOVED_IMAGES.indexOf(r.image_url) === -1 && CATALOG_V2_REMOVED_NAMES.indexOf(r.name) === -1) return;
            db.prepare('DELETE FROM store_products WHERE id = ?').run(r.id);
            db.prepare('DELETE FROM store_favorites WHERE product_id = ?').run(r.id);
        });

        var catIds = {};
        function categoryId(name) {
            if (catIds[name]) return catIds[name];
            var row = db.prepare("SELECT id FROM store_categories WHERE name = ? AND kind = 'normal'").get(name);
            if (!row) {
                var order = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM store_categories').get().n;
                row = { id: Number(db.prepare("INSERT INTO store_categories (name, kind, sort_order, created_at) VALUES (?, 'normal', ?, ?)").run(name, order, t).lastInsertRowid) };
            }
            return (catIds[name] = row.id);
        }
        var insert = db.prepare(
            "INSERT INTO store_products (category_id, name, price, badge, image_url, hidden, delivery, created_at) VALUES (?, ?, ?, '', ?, 0, 'frame', ?)"
        );
        // created_at تنازلي عشان يطلع أول إطار بالقائمة أول واحد بالمتجر.
        CATALOG_V2_FRAMES.forEach(function (f, i) {
            if (db.prepare('SELECT 1 FROM store_products WHERE image_url = ?').get(f[2])) return;
            insert.run(categoryId(f[0]), f[1], CATALOG_V2_PRICE, f[2], t + CATALOG_V2_FRAMES.length - i);
        });

        var bundlesCat = getCategoryByKind('bundles');
        db.prepare('UPDATE store_products SET price = ?, old_price = NULL, off_pct = NULL WHERE plan IS NULL AND bundle_items IS NULL' +
            (bundlesCat ? ' AND (category_id IS NULL OR category_id != ' + Number(bundlesCat.id) + ')' : '')).run(CATALOG_V2_PRICE);

        db.prepare("INSERT INTO app_settings (key, value) VALUES ('store_catalog_v2', ?)").run(String(t));
    })();
    logger.log('Store: catalog v2 applied (design frames at ' + CATALOG_V2_PRICE + ')');
}());

// دفعة إطارات جديدة للمتجر (مرة وحدة لكل قاعدة بيانات) — نفس قسم «إطارات
// عامة» ونفس سعر CATALOG_V2_PRICE وتسليم 'frame'. ما يضيف منتج صورته موجودة.
var STORE_FRAMES_BATCH_3 = [
    ['إطار الثلج الكريستالي', 'frame-ice-crystal.png'],
    ['إطار الدبدوب', 'frame-cute-bear.png'],
    ['إطار القط الخفاش', 'frame-bat-cat.png'],
    ['إطار البطة الوردية', 'frame-pink-duck.png'],
    ['إطار الولد الكول', 'frame-cool-boy.png'],
    ['إطار الكاوبوي', 'frame-cowboy.png'],
    ['إطار النار والماء', 'frame-fire-water.png']
];

(function ensureStoreFramesBatch3() {
    if (db.prepare("SELECT 1 FROM app_settings WHERE key = 'store_frames_batch_3'").get()) return;
    var t = now();
    db.transaction(function () {
        var cat = db.prepare("SELECT id FROM store_categories WHERE name = 'إطارات عامة' AND kind = 'normal'").get();
        if (!cat) {
            var order = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM store_categories').get().n;
            cat = { id: Number(db.prepare("INSERT INTO store_categories (name, kind, sort_order, created_at) VALUES ('إطارات عامة', 'normal', ?, ?)").run(order, t).lastInsertRowid) };
        }
        var insert = db.prepare(
            "INSERT INTO store_products (category_id, name, price, badge, image_url, hidden, delivery, created_at) VALUES (?, ?, ?, '', ?, 0, 'frame', ?)"
        );
        // created_at أحدث من كل الموجود عشان تطلع أول المتجر بنفس ترتيب القائمة.
        STORE_FRAMES_BATCH_3.forEach(function (f, i) {
            if (db.prepare('SELECT 1 FROM store_products WHERE image_url = ?').get(f[1])) return;
            insert.run(cat.id, f[0], CATALOG_V2_PRICE, f[1], t + STORE_FRAMES_BATCH_3.length - i);
        });
        db.prepare("INSERT INTO app_settings (key, value) VALUES ('store_frames_batch_3', ?)").run(String(t));
    })();
    logger.log('Store: frames batch 3 added (' + STORE_FRAMES_BATCH_3.length + ' frames)');
}());

// حذف الاستريمر «الريس» من المتجر (مرة وحدة) — نفس حذفه من لوحة الإدارة.
(function removeRayesStreamer() {
    if (db.prepare("SELECT 1 FROM app_settings WHERE key = 'store_rayes_removed'").get()) return;
    db.prepare("SELECT id FROM store_streamers WHERE tiktok_user = 'alrayes' OR name = 'الريس'").all().forEach(function (s) {
        deleteStreamer({ id: s.id });
    });
    db.prepare("INSERT INTO app_settings (key, value) VALUES ('store_rayes_removed', ?)").run(String(now()));
}());

// كل الإطارات بـ9.95 (مرة وحدة، وبعدها السعر من لوحة الأدمن). البطاقات والدخوليات والباقي
// ما تتغير، والباكج يبقى بسعره وينحسب «السعر قبل» من أسعار قطعه الجديدة.
(function framesAt995() {
    if (db.prepare("SELECT 1 FROM app_settings WHERE key = 'store_frames_995'").get()) return;
    db.transaction(function () {
        db.prepare("UPDATE store_products SET price = 9.95, old_price = NULL, off_pct = NULL, badge = CASE WHEN badge LIKE ? THEN '' ELSE badge END " +
            "WHERE plan IS NULL AND bundle_items IS NULL AND (delivery = 'frame' OR delivery LIKE 'catalog:%')").run(AUTO_OFFER_BADGE_PREFIX + '%');
        db.prepare('SELECT * FROM store_products WHERE bundle_items IS NOT NULL').all().forEach(function (b) {
            var sum = bundleSum(parseJsonArray(b.bundle_items));
            db.prepare('UPDATE store_products SET old_price = ? WHERE id = ?').run(sum > b.price ? sum : null, b.id);
        });
        db.prepare("INSERT INTO app_settings (key, value) VALUES ('store_frames_995', ?)").run(String(now()));
    })();
    logger.log('Store: all frames priced at 9.95');
}());

// المنتجات الثابتة (direct-products.js): كل واحد ينضاف مرة وحدة، وبعدها يتعدل من لوحة الأدمن.
(function ensureFixedProducts() {
    var missing = Object.keys(DIRECT).filter(function (sku) { return !db.prepare('SELECT 1 FROM store_products WHERE sku = ?').get(sku); });
    if (!missing.length) return;
    var t = now();
    db.transaction(function () {
        missing.forEach(function (sku, i) {
            var p = DIRECT[sku];
            var cat = db.prepare("SELECT id FROM store_categories WHERE name = ? AND kind = 'normal'").get(p.category);
            var catId = cat ? cat.id : createCategory({ name: p.category }).id;
            db.prepare("INSERT INTO store_products (category_id, name, price, badge, image_url, hidden, delivery, sku, created_at) VALUES (?, ?, ?, '', ?, 0, ?, ?, ?)")
                .run(catId, p.name, p.price, p.imageUrl, p.deliveries.length === 1 ? p.deliveries[0] : '', sku, t - i);
        });
    })();
    logger.log('Store: added ' + missing.length + ' fixed products');
}());

module.exports = {
    subscriptionProducts: subscriptionProducts,
    PLAN_KEYS: PLAN_KEYS,
    getPublicStore: getPublicStore,
    checkCoupon: checkCoupon,
    priceCart: priceCart,
    checkout: checkout,
    getOrderStatus: getOrderStatus,
    handlePaylinkWebhook: handlePaylinkWebhook,
    handleMoyasarWebhook: handleMoyasarWebhook,
    handleZeroWebhook: handleZeroWebhook,
    startZeroSweep: startZeroSweep,
    _sweepZeroOrders: sweepZeroOrders,
    listMyOrders: listMyOrders,
    setFavorite: setFavorite,
    getStreamerStats: getStreamerStats,
    statsToken: statsToken,
    getAffiliateStats: getAffiliateStats,
    adminGetData: adminGetData,
    adminListOrders: adminListOrders,
    getUploadSignature: getUploadSignature,
    adminActions: {
        'category/create': createCategory,
        'category/update': updateCategory,
        'category/delete': deleteCategory,
        'streamer/create': createStreamer,
        'streamer/update': updateStreamer,
        'streamer/delete': deleteStreamer,
        'subcat/create': createSubcat,
        'subcat/delete': deleteSubcat,
        'product/create': createProduct,
        'product/update': updateProduct,
        'product/delete': deleteProduct,
        'offer/apply': applyOffer,
        'offer/remove': removeOffer,
        'bundle/create': createBundle,
        'coupon/create': createCoupon,
        'coupon/toggle': toggleCoupon,
        'coupon/delete': deleteCoupon,
        'affiliate/payout': recordPayout,
        'order/verify': adminVerifyOrder
    }
};

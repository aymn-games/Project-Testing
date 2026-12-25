/**
 * AGP STORE ROUTES — مسارات المتجر (/api/store/*) ولوحة إدارته
 * (/api/admin/store/*). تُدمج بجدول المسارات في http/auth-router.js، فتمر
 * بنفس فحص Auth/Admin وتحليل الجسم و CORS.
 */

'use strict';

var storeService = require('../store/store-service');
var premiumIdService = require('../premium-id/premium-id-service');
var response = require('./response');

var sendJson = response.sendJson;

var ERROR_STATUS = {
  not_found: 404,
  forbidden: 403,
  rate_limited: 429,
  payments_not_configured: 503,
  payment_gateway_error: 502,
  uploads_not_configured: 503
};

function send(res, result) {
  // بعض العمليات (الدفع عبر بيلينك) ترجّع Promise
  return Promise.resolve(result).then(function (r) {
    sendJson(res, r.success ? 200 : (ERROR_STATUS[r.error] || 400), r);
  });
}

function getQueryParam(req, key) {
  var queryString = (req.url || '').split('?')[1] || '';
  var value = '';
  queryString.split('&').forEach(function (pair) {
    var kv = pair.split('=');
    if (decodeURIComponent(kv[0] || '') === key) value = decodeURIComponent(kv[1] || '');
  });
  return value;
}

function clientKey(req, user) {
  if (user) return 'u' + user.id;
  var fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return 'ip' + (fwd || (req.socket && req.socket.remoteAddress) || '');
}

var routes = [
  { method: 'GET', path: '/api/store', requireAuth: false, handler: function (req, res, body, user) {
    send(res, storeService.getPublicStore(user));
  } },
  // البحث عن آيدي مميز متوفر قبل الشراء: ?id=<رقم> أو ?tier=<1-5>
  { method: 'GET', path: '/api/store/premium-ids', requireAuth: false, handler: function (req, res, body, user) {
    send(res, premiumIdService.lookup(clientKey(req, user), { id: getQueryParam(req, 'id'), tier: getQueryParam(req, 'tier') }));
  } },
  { method: 'POST', path: '/api/store/coupon', requireAuth: false, handler: function (req, res, body, user) {
    send(res, storeService.checkCoupon(body.code, clientKey(req, user)));
  } },
  { method: 'POST', path: '/api/store/checkout', requireAuth: true, handler: function (req, res, body, user) {
    return send(res, storeService.checkout(user, { items: body.items, coupon: body.coupon, method: body.method, mobile: body.mobile }));
  } },
  // صفحة المتجر بعد الرجوع من بوابة الدفع: تتحقق من حالة الطلب (والسيرفر يسأل بيلينك مباشرة)
  { method: 'GET', path: '/api/store/order', requireAuth: true, handler: function (req, res, body, user) {
    return send(res, storeService.getOrderStatus(user, getQueryParam(req, 'id')));
  } },
  // إشعارات البوابات (Webhook). دائماً 200 عشان ما تعيد المحاولة بلا داعي.
  { method: 'POST', path: '/api/store/moyasar/webhook', requireAuth: false, handler: function (req, res, body) {
    return storeService.handleMoyasarWebhook(body).then(function (r) { sendJson(res, 200, r); }, function () { sendJson(res, 200, { success: true }); });
  } },
  { method: 'POST', path: '/api/store/paylink/webhook', requireAuth: false, handler: function (req, res, body) {
    return storeService.handlePaylinkWebhook(body).then(function (r) { sendJson(res, 200, r); }, function () { sendJson(res, 200, { success: true }); });
  } },
  { method: 'POST', path: '/api/store/zero/webhook', requireAuth: false, handler: function (req, res, body) {
    return storeService.handleZeroWebhook(body).then(function (r) { sendJson(res, 200, r); }, function () { sendJson(res, 200, { success: true }); });
  } },
  { method: 'GET', path: '/api/store/orders', requireAuth: true, handler: function (req, res, body, user) {
    send(res, storeService.listMyOrders(user));
  } },
  { method: 'POST', path: '/api/store/favorite', requireAuth: true, handler: function (req, res, body, user) {
    send(res, storeService.setFavorite(user, body.productId, !!body.on));
  } },
  { method: 'GET', path: '/api/store/streamer-stats', requireAuth: false, handler: function (req, res, body, user) {
    send(res, storeService.getStreamerStats(getQueryParam(req, 's'), getQueryParam(req, 't'), user));
  } },
  { method: 'GET', path: '/api/store/affiliate', requireAuth: false, handler: function (req, res, body, user) {
    send(res, storeService.getAffiliateStats(getQueryParam(req, 'c'), getQueryParam(req, 't'), user));
  } },
  { method: 'GET', path: '/api/admin/store/orders', requireAuth: true, requireAdmin: true, handler: function (req, res) {
    send(res, storeService.adminListOrders({ q: getQueryParam(req, 'q'), status: getQueryParam(req, 'status'), before: getQueryParam(req, 'before') }));
  } },
  { method: 'GET', path: '/api/admin/store/data', requireAuth: true, requireAdmin: true, handler: function (req, res) {
    send(res, storeService.adminGetData());
  } },
  { method: 'POST', path: '/api/admin/store/upload-signature', requireAuth: true, requireAdmin: true, handler: function (req, res, body) {
    send(res, storeService.getUploadSignature({ fileName: body.fileName, fileSize: body.fileSize }));
  } }
];

// كل تعديلات الأدمن: POST /api/admin/store/<entity>/<action> بجسم JSON.
Object.keys(storeService.adminActions).forEach(function (key) {
  var action = storeService.adminActions[key];
  routes.push({ method: 'POST', path: '/api/admin/store/' + key, requireAuth: true, requireAdmin: true, handler: function (req, res, body) {
    send(res, action(body || {}));
  } });
});

module.exports = { routes: routes };

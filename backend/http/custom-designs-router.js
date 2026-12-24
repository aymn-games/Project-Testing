/** AGP CUSTOM DESIGNS ROUTES — طلبات التصميم الخاص. المنطق بـbackend/custom-designs/. */
'use strict';

var svc = require('../custom-designs/custom-designs-service');
var telegram = require('../custom-designs/telegram');
var sendJson = require('./response').sendJson;

var STATUS = { not_found: 404, rate_limited: 429, wrong_status: 409, uploads_not_configured: 503, telegram_not_configured: 503, telegram_failed: 502 };

function send(res, r) {
  return Promise.resolve(r).then(function (x) { sendJson(res, x.success ? 200 : (STATUS[x.error] || 400), x); });
}
function query(req, key) { return new URLSearchParams((req.url || '').split('?')[1] || '').get(key) || ''; }

var routes = [
  { method: 'GET', path: '/api/custom-designs', requireAuth: false, handler: function (req, res, b, user) { return send(res, svc.overview(user)); } },
  // تيليجرام ينادي هذا المسار؛ الرمز السري بالهيدر يتأكد إنه هو. دائماً 200 عشان ما يعيد.
  { method: 'POST', path: '/api/telegram/webhook', requireAuth: false, handler: function (req, res, b) {
    return telegram.handleUpdate(req.headers['x-telegram-bot-api-secret-token'], b).then(function () { sendJson(res, 200, { success: true }); });
  } }
];

function add(method, path, admin, fn) {
  routes.push({ method: method, path: path, requireAuth: true, requireAdmin: admin, handler: function (req, res, b, user) { return send(res, fn(b || {}, user, req)); } });
}
var P = '/api/custom-designs/', A = '/api/admin/custom-designs';
add('GET', P + 'item', false, function (b, u, req) { return svc.getMine(u, query(req, 'id')); });
add('POST', P + 'save', false, function (b, u) { return svc.save(u, b); });
add('POST', P + 'delete', false, function (b, u) { return svc.removeDraft(u, b.id); });
add('POST', P + 'upload-signature', false, function (b, u) { return svc.uploadSignature(u, b); });
add('POST', P + 'message', false, function (b, u) { return svc.message(u, b); });
add('POST', P + 'approve', false, function (b, u) { return svc.approve(u, b.id); });
add('POST', P + 'revise', false, function (b, u) { return svc.revise(u, b); });
add('POST', P + 'cancel', false, function (b, u) { return svc.requestCancel(u, b.id); });
add('POST', P + 'gift', false, function (b, u) { return svc.gift(u, b); });
add('GET', A, true, function (b, u, req) { return svc.adminList({ view: query(req, 'view') }); });
add('GET', A + '/item', true, function (b, u, req) { return svc.adminGet(query(req, 'id')); });
add('POST', A + '/ack', true, function (b) { return svc.ack(b.id); });
add('POST', A + '/start', true, function (b) { return svc.begin(b.id); });
add('POST', A + '/preview', true, function (b) { return svc.sendPreview(b); });
add('POST', A + '/message', true, function (b) { return svc.adminMessage(b); });
add('POST', A + '/cancelled', true, function (b) { return svc.confirmCancel(b.id); });
add('POST', A + '/keep', true, function (b) { return svc.keepOrder(b.id); });
add('POST', A + '/settings', true, function (b) { return svc.saveSettings(b); });
add('POST', A + '/telegram-link', true, function () { return telegram.createLink(); });
add('POST', A + '/telegram-unlink', true, function () { return telegram.unlink(); });

module.exports = { routes: routes };

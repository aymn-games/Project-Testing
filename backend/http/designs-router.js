/**
 * AGP DESIGNS ROUTES — التصاميم المرفوعة (إطارات/بطاقات إقصاء/بطاقات فوز)
 * من صفحة admin-designs.html. تُدمج بجدول المسارات في http/auth-router.js،
 * فتمر بنفس فحص Auth/Admin وتحليل الجسم و CORS. المنطق كله بـbackend/designs/.
 */

'use strict';

var designs = require('../designs/designs-service');
var response = require('./response');

var sendJson = response.sendJson;

var ERROR_STATUS = { not_found: 404, uploads_not_configured: 503, design_in_use: 409 };

function send(res, r) {
  sendJson(res, r.success ? 200 : (ERROR_STATUS[r.error] || 400), r);
}

var routes = [
  // عام: قوالب كل التصاميم المرفوعة — الألعاب تحمّلها مرة وحدة (js/agp-uploaded-designs.js).
  { method: 'GET', path: '/api/designs/templates', requireAuth: false, handler: function (req, res) {
    res.setHeader('Cache-Control', 'public, max-age=60');
    sendJson(res, 200, { success: true, templates: designs.publicTemplates() });
  } },
  { method: 'GET', path: '/api/admin/designs', requireAuth: true, requireAdmin: true, handler: function (req, res) {
    send(res, designs.adminList());
  } },
  { method: 'POST', path: '/api/admin/designs/upload-signature', requireAuth: true, requireAdmin: true, handler: function (req, res, body) {
    send(res, designs.uploadSignature({ type: body.type, fileName: body.fileName, fileSize: body.fileSize }));
  } },
  { method: 'POST', path: '/api/admin/designs/create', requireAuth: true, requireAdmin: true, handler: function (req, res, body, user) {
    send(res, designs.create(body, user && user.id));
  } },
  { method: 'POST', path: '/api/admin/designs/update', requireAuth: true, requireAdmin: true, handler: function (req, res, body, user) {
    send(res, designs.update(body, user && user.id));
  } },
  { method: 'POST', path: '/api/admin/designs/delete', requireAuth: true, requireAdmin: true, handler: function (req, res, body, user) {
    send(res, designs.remove(body, user && user.id));
  } }
];

module.exports = { routes: routes };

/**
 * AGP DESIGNS ROUTES — التصاميم المرفوعة (إطارات/بطاقات إقصاء/بطاقات فوز)
 * من صفحة admin-designs.html. تُدمج بجدول المسارات في http/auth-router.js،
 * فتمر بنفس فحص Auth/Admin وتحليل الجسم و CORS. المنطق كله بـbackend/designs/.
 */

'use strict';

var designs = require('../designs/designs-service');
var response = require('./response');

var sendJson = response.sendJson;

var ERROR_STATUS = { not_found: 404, uploads_not_configured: 503, design_in_use: 409, forbidden: 403, nothing_pending: 409, not_approved: 409 };

function send(res, r) {
  sendJson(res, r.success ? 200 : (ERROR_STATUS[r.error] || 400), r);
}

// صفحة رفع التصاميم: الأدمن أو صاحب صلاحية 'upload_designs' (يمنحها الأدمن يدوياً).
// الفحص هنا بدل requireAdmin لأنها صلاحية جزئية، مثل canManageLettersCell.
function designer(handler) {
  return function (req, res, body, user) {
    if (!designs.canDesign(user)) { sendJson(res, 403, { success: false, error: 'forbidden' }); return; }
    handler(req, res, body || {}, user);
  };
}

function query(req, key) {
  var m = new RegExp('[?&]' + key + '=([^&]*)').exec(req.url || '');
  return m ? decodeURIComponent(m[1]) : '';
}

var routes = [
  // عام: قوالب كل التصاميم المنشورة — الألعاب تحمّلها مرة وحدة (js/agp-uploaded-designs.js).
  { method: 'GET', path: '/api/designs/templates', requireAuth: false, handler: function (req, res) {
    res.setHeader('Cache-Control', 'public, max-age=60');
    sendJson(res, 200, { success: true, templates: designs.publicTemplates() });
  } },
  { method: 'GET', path: '/api/admin/designs', requireAuth: true, handler: designer(function (req, res, body, user) {
    send(res, designs.adminList(user));
  }) },
  { method: 'POST', path: '/api/admin/designs/upload-signature', requireAuth: true, handler: designer(function (req, res, body) {
    send(res, designs.uploadSignature({ type: body.type, fileName: body.fileName, fileSize: body.fileSize }));
  }) },
  { method: 'POST', path: '/api/admin/designs/create', requireAuth: true, handler: designer(function (req, res, body, user) {
    send(res, designs.create(body, user));
  }) },
  { method: 'POST', path: '/api/admin/designs/update', requireAuth: true, handler: designer(function (req, res, body, user) {
    send(res, designs.update(body, user));
  }) },
  { method: 'POST', path: '/api/admin/designs/delete', requireAuth: true, handler: designer(function (req, res, body, user) {
    send(res, designs.remove(body, user));
  }) },
  // أكواد الاسترداد: الأدمن لأي تصميم منشور، والمصمّم لتصاميمه هو (يتحقق بالخدمة).
  { method: 'POST', path: '/api/admin/designs/codes', requireAuth: true, handler: designer(function (req, res, body, user) {
    send(res, designs.generateCodes(body, user));
  }) },
  { method: 'GET', path: '/api/admin/designs/codes', requireAuth: true, handler: designer(function (req, res, body, user) {
    send(res, designs.listCodes({ id: query(req, 'id') }, user));
  }) },
  // كود واحد يستخدمه عدد من الناس، لتصميم واحد.
  { method: 'POST', path: '/api/admin/designs/shared-code', requireAuth: true, handler: designer(function (req, res, body, user) {
    send(res, designs.sharedCode(body, user));
  }) },
  // الباكجات: أكثر من تصميم بكود واحد (الأدمن من أي تصميم منشور، والمصمّم من تصاميمه).
  { method: 'GET', path: '/api/admin/designs/packages', requireAuth: true, handler: designer(function (req, res, body, user) {
    send(res, designs.listPackages(user));
  }) },
  { method: 'POST', path: '/api/admin/designs/packages/create', requireAuth: true, handler: designer(function (req, res, body, user) {
    send(res, designs.createPackage(body, user));
  }) },
  { method: 'POST', path: '/api/admin/designs/packages/code', requireAuth: true, handler: designer(function (req, res, body, user) {
    send(res, designs.packageCode(body, user));
  }) },
  // الموافقة والرفض — الأدمن بس.
  { method: 'POST', path: '/api/admin/designs/approve', requireAuth: true, requireAdmin: true, handler: function (req, res, body, user) {
    send(res, designs.approve(body, user));
  } },
  { method: 'POST', path: '/api/admin/designs/reject', requireAuth: true, requireAdmin: true, handler: function (req, res, body, user) {
    send(res, designs.reject(body, user));
  } }
];

module.exports = { routes: routes };

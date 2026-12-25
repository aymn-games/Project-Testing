/**
 * ZERO CLIENT — بوابة الدفع «صفر/زيرو» (00pays.com) للمتجر. عمليتان فقط:
 * إنشاء رابط دفع لمرة وحدة وقراءة حالته (مدفوع أو لا).
 * التوثيق: https://00pays.com/api/docs — Bearer بمفتاح API، والمبالغ بالريال.
 *
 * ZERO_API_KEY:
 *   sk_test_... → بيئة التجربة — للأدمن فقط.
 *   sk_live_... → دفع حقيقي، و ZERO_MODE يحدد لمين:
 *       production → للكل
 *       غير ذلك (الافتراضي) → live-admin: للأدمن فقط (تجربة قبل الفتح للكل).
 * فارغ = زيرو غير مفعّل.
 *
 * زيرو ما عندها رابط رجوع بعد الدفع (غير موجود بتوثيقها)، فالمتجر يفتح
 * صفحة الدفع بتبويب ثاني وينتظر التأكيد (js/agp-direct-pay.js).
 */

'use strict';

var config = require('../config');
var logger = require('../utils/logger');

var BASE_URL = 'https://00pays.com/api/v1';
var TIMEOUT_MS = 20000;
var fetchImpl = null; // للفحوص فقط (_setFetch)

function env() {
    var key = String(config.zeroApiKey || '');
    if (!key) return null;
    if (key.indexOf('sk_test_') === 0) return 'test';
    return String(config.zeroMode || '').toLowerCase() === 'production' ? 'production' : 'live-admin';
}

function isEnabled() { return env() !== null; }

function call(method, path, body) {
    var headers = { 'Accept': 'application/json', 'Authorization': 'Bearer ' + config.zeroApiKey };
    if (body) headers['Content-Type'] = 'application/json';
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);
    return (fetchImpl || fetch)(BASE_URL + path, {
        method: method,
        headers: headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal
    }).then(function (res) {
        return res.text().then(function (text) {
            var json = null;
            try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
            if (!res.ok || !json || !json.data) {
                var err = new Error('zero_http_' + res.status);
                // نص رد زيرو (للتشخيص — يُعرض للأدمن فقط)
                err.detail = path + ' → HTTP ' + res.status + ': ' + String(text).slice(0, 300);
                logger.error('Zero: ' + method + ' ' + err.detail);
                throw err;
            }
            return json.data;
        });
    }).finally(function () { clearTimeout(timer); });
}

/**
 * @param {{title: string, amount: number (ريال), customer: Object, metadata: Object}} link
 * @returns {Promise<{id: string, url: string}>}
 */
function createPaylink(link) {
    return call('POST', '/paylinks/quick', {
        title: link.title,
        amount: link.amount,
        currency: 'SAR',
        customer: link.customer,
        metadata: link.metadata
    }).then(function (data) {
        if (!data.paylinkId || !/^https:\/\//.test(String(data.url))) {
            var err = new Error('zero_paylink_failed');
            err.detail = '/paylinks/quick → ' + JSON.stringify(data).slice(0, 300);
            throw err;
        }
        return { id: String(data.paylinkId), url: String(data.url) };
    });
}

/**
 * @returns {Promise<{status: string ('paid'|'unpaid'), amount: number (ريال), currency: string}>}
 */
function getPaylink(id) {
    return call('GET', '/paylinks/' + encodeURIComponent(id) + '/status').then(function (data) {
        return {
            status: String(data.paymentStatus || '').toLowerCase(),
            amount: Number(data.amount),
            currency: String(data.currency || '').toUpperCase()
        };
    });
}

module.exports = {
    isEnabled: isEnabled, env: env, createPaylink: createPaylink, getPaylink: getPaylink,
    _setFetch: function (f) { fetchImpl = f; }
};

/**
 * تسليم جلسة دخول تيك توك للمتصفح اللي بدأ الدخول (Login handoff).
 *
 * المشكلة: بالآيفون، الدخول بتيك توك يفتح تطبيق تيك توك للموافقة، والرجوع
 * (callback) أحياناً ينفتح داخل متصفح تيك توك نفسه مو بسفاري. فالجلسة تنحفظ
 * هناك، وسفاري يبقى بدون تسجيل دخول — فكل باركود يفتح بسفاري يطلب دخول من جديد.
 *
 * الحل: المتصفح اللي بدأ الدخول يولّد تذكرة سرية عشوائية (h، 32 خانة hex) ويحفظها
 * عنده، وتمر داخل state الموقّع. لما ينجح الدخول (وين ما انفتح الرجوع) نخزّن
 * التوكن تحت هالتذكرة، والمتصفح الأصلي يستلمه مرة وحدة (auth-client.js claimLoginHandoff).
 * التخزين بالذاكرة فقط، ساعة وحدة، ويُمسح أول ما ينستلم.
 */
'use strict';

var TTL_MS = 60 * 60 * 1000;
var MAX = 5000;
var _store = new Map();

function valid(h) { return typeof h === 'string' && /^[a-f0-9]{32}$/.test(h); }

function sweep() {
    var t = Date.now();
    _store.forEach(function (v, k) { if (v.exp < t) _store.delete(k); });
    while (_store.size > MAX) _store.delete(_store.keys().next().value);
}

/** يخزّن توكن الجلسة تحت التذكرة (لو التذكرة صالحة). */
function put(h, token) {
    if (!valid(h) || !token) return false;
    sweep();
    _store.set(h, { token: token, exp: Date.now() + TTL_MS });
    return true;
}

/** يرجع التوكن مرة وحدة ويمسحه، أو null. */
function take(h) {
    if (!valid(h)) return null;
    var v = _store.get(h);
    if (!v) return null;
    _store.delete(h);
    return v.exp >= Date.now() ? v.token : null;
}

module.exports = { put: put, take: take, valid: valid, _reset: function () { _store.clear(); } };

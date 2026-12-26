/**
 * ==========================================================================
 *  AGP PROTOCOL — أنواع الرسائل السبعة (docs/BACKEND_ARCHITECTURE.md §3-4)
 * ==========================================================================
 *
 * هذا الملف هو "العقد" (Interface) نفسه — سبعة أسماء ثابتة فقط، لا أي
 * منطق تنفيذي. أي كود آخر في backend/ يجب أن يستورد من هنا بدل كتابة
 * النصوص الحرفية ('comment', 'gift'...) في أكثر من مكان.
 *
 *   Browser → Backend (تحكّم فقط):  CONNECT, DISCONNECT
 *   Backend → Browser (بيانات/دورة حياة): STATUS, COMMENT, GIFT, FOLLOW, LIKE, ERROR
 *   GIFT_START = أول ضغطة من هدية متسلسلة قبل ما يخلص التسلسل (إشارة مبكرة فقط — الهدية نفسها تنحسب من GIFT)
 *   (LIKE = تكبيسات مجمّعة كل ~300ms لكل مشاهد — تستخدمها شد الحبل وفورمولا ون)
 * ==========================================================================
 */

'use strict';

var MESSAGE_TYPES = {
    CONNECT: 'connect',
    DISCONNECT: 'disconnect',
    STATUS: 'status',
    COMMENT: 'comment',
    GIFT: 'gift',
    GIFT_START: 'giftStart',
    FOLLOW: 'follow',
    LIKE: 'like',
    ERROR: 'error'
};

// قائمة مساعدة (مصفوفة) لكل القيم الصالحة، تُستخدَم للتحقق السريع في
// protocol/message-schema.js دون تكرار القيم يدوياً هناك.
var ALL_TYPES = Object.keys(MESSAGE_TYPES).map(function (key) {
    return MESSAGE_TYPES[key];
});

module.exports = {
    MESSAGE_TYPES: MESSAGE_TYPES,
    ALL_TYPES: ALL_TYPES
};

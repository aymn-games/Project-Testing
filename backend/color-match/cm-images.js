/**
 * «طابق اللون» — مكتبة الصور كاملة (~600): الشعارات الأولى (cm-logos.js) + cm-library.json.
 *
 * cm-library.json بنفس شكل cm-logos.js بالضبط ({id, name, regions, svg}) وفوقه cat:
 *   logo شعارات · flag أعلام · food أكل · animal حيوانات وطبيعة · object أغراض · sport رياضة ونشاطات · place أماكن ومواصلات
 * الفئات كلها مخلوطة باللعب (ما فيه اختيار فئة)، وcat بس للمرجع.
 *
 * المصادر (كلها مفتوحة، من npm):
 *   الأعلام   @iconify-json/flag (MIT، flag-icons 4x3) — الاسم العربي من Intl.DisplayNames('ar').
 *   الشعارات  @iconify-json/logos (CC0) و simple-icons (CC0، على خلفية بلون العلامة مثل cm-logos.js).
 *   الأشياء   @iconify-json/fluent-emoji-flat (MIT، Fluent Emoji من مايكروسوفت) — الأسماء العربية مكتوبة يدوياً.
 * التحويل انعمل مرة وحدة بسكربت بالمتصفح: لون التعبئة لكل عنصر ← منطقة، الألوان المتقاربة جداً
 * (CIE76 < ~10) تندمج، والمنطقة الصغيرة جداً (< ~1% من المساحة، ما تنضغط بالجوال) تندمج بأقرب لون،
 * ومساحة كل منطقة بعدّ البكسلات. انقبلت بس الصور اللي طلعت 2–6 مناطق وبدون تدرّجات/شفافية.
 * انشالت أعلام الأقاليم المكررة والمناطق غير الدول والأعلام الحساسة سياسياً، والأشياء غير المناسبة
 * للجمهور (مشروبات كحولية، تمائم، قمار...).
 */
'use strict';

var OLD = require('./cm-logos');
var LIB = require('./cm-library.json');

module.exports = OLD.map(function (l) { return { id: l.id, cat: 'logo', name: l.name, regions: l.regions, svg: l.svg }; }).concat(LIB);

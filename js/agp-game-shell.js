/**
 * AGP GAME SHELL — reusable settings/connect/lobby/round-start UI shared
 * across games. Each game loads this file itself (with full AGP Core
 * before it) and drives its own settings/connect/lobby/round-start flow.
 * Uses only AGP Core's existing public interfaces.
 *
 * Icons are passed as relative paths from each game's own icons/ folder
 * (icon: 'icons/xxx.png') — none are embedded here, keeping this file
 * game-agnostic.
 *
 * Settings field types: 'pill-choice' (2 options), 'pill-group' (more),
 * 'counter' (+/-), 'slider', 'toggle', 'modal-trigger' (game-built modal).
 * Each field accepts icon (image path) and showWhen:{key,equals}
 * (conditional visibility).
 */

window.AymanGamesPlatform = window.AymanGamesPlatform || {};

(function (AGP) {
    'use strict';

    if (!AGP.gameManager || !AGP.streamConnector || !AGP.keywordManager) {
        console.error('[AGP Game Shell] AGP Core not loaded yet — load js/agp-core.js and friends first.');
        return;
    }

    var _config = null;
    var _overlayEl = null;
    var _settingsValues = {};
    var _lastKeyword = '';

    // State of the optional generic auto-play toggle button (see
    // _config.midMatchToggleButton in renderSettingsScreen); reset via
    // AGP.gameShell.setMidMatchToggleActive(false) by the game itself.
    var _midMatchToggleActive = false;

    // True once the round starts (see handleStartRoundClick), only reset
    // by a page reload — see the stream:statusChanged listener below.
    var _roundStarted = false;

    function el(id) { return document.getElementById(id); }

    function injectStyles() {
        var fontLink1 = document.createElement('link');
        fontLink1.rel = 'preconnect';
        fontLink1.href = 'https://fonts.googleapis.com';
        document.head.appendChild(fontLink1);

        var fontLink2 = document.createElement('link');
        fontLink2.rel = 'preconnect';
        fontLink2.href = 'https://fonts.gstatic.com';
        fontLink2.crossOrigin = 'anonymous';
        document.head.appendChild(fontLink2);

        var fontLink3 = document.createElement('link');
        fontLink3.rel = 'stylesheet';
        fontLink3.href = 'https://fonts.googleapis.com/css2?family=Cairo+Play:wght@200..1000&display=swap';
        document.head.appendChild(fontLink3);

        var style = document.createElement('style');
        style.textContent = [
            /* Matches the platform's official accent colors from index.html
             * (--accent/--accent-2/--accent-pink) — see docs/UI_GUIDELINES.md. */
            ':root{--agp-accent:#7c3aed;--agp-accent-2:#00c2ff;--agp-accent-pink:#ff4dff;}',

            'body.agp-shell-active{background:linear-gradient(170deg,#0b0616 0%,#2a0e3d 55%,#6d1fb0 100%);',
            'background-attachment:fixed;background-size:cover;min-height:100vh;}',

            '#agp-persistent-header{position:fixed;top:0;left:0;right:0;z-index:99998;display:flex;',
            'align-items:center;justify-content:space-between;padding:10px 20px;',
            'background:linear-gradient(90deg,rgba(20,8,35,0.9),rgba(60,15,90,0.85));',
            'border-bottom:1px solid rgba(124,58,237,0.35);font-family:Cairo,sans-serif;direction:rtl;}',
            '.agp-header-icon-btn{width:34px;height:34px;border-radius:50%;border:1px solid rgba(124,58,237,0.45);',
            'background:rgba(255,255,255,0.06);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;}',
            '.agp-header-icon-btn img{width:16px;height:16px;filter:invert(1);}',
            '#agp-header-title{background:rgba(0,0,0,0.35);border-radius:999px;padding:6px 22px;color:#e9d3ff;',
            'font-weight:700;font-size:0.9em;font-family:"Cairo Play",Cairo,sans-serif;}',
            '#agp-header-brand{color:#fff;font-weight:800;display:flex;align-items:center;gap:8px;}',
            '#agp-header-brand .agp-brand-badge{width:28px;height:28px;border-radius:8px;',
            'background:linear-gradient(90deg,var(--agp-accent-2),var(--agp-accent-pink));display:inline-flex;align-items:center;justify-content:center;',
            'color:#0b0616;font-weight:800;}',
            '#agp-header-brand .agp-brand-logo-img{height:46px;width:auto;}',
            '#agp-sponsor-banner{position:fixed;top:64px;right:20px;z-index:99997;width:300px;height:90px;',
            'border:1px dashed rgba(124,58,237,0.45);border-radius:10px;display:none;',
            'align-items:center;justify-content:center;color:#c9a8e0;font-size:0.8em;background:rgba(20,8,35,0.5);}',

            /* شاشة الإعدادات — ⚠️ [0.45.0] حجم 900×800 كحد أقصى (كان
             * 1300×800)، خلفية غامقة بتدرّج (884B98 → 2D1932، من فوق
             * لتحت) بدل التدرّج الفاتح القديم — بألوان محدَّدة صراحة،
             * ونصوص بيضاء تناسبها. height تبقى auto مع سقف 800px (نفس
             * إصلاح الفراغ الفارغ من [0.44.0]) بدل ثابتة، حتى لا يرجع نفس
             * الفراغ الفارغ. نفس الصندوق الأساسي (بدون كلاس إضافي) يُستخدم
             * أيضاً لشاشة الشرح ولوبي منتصف المباراة الجديد — فيرثان نفس
             * المظهر الغامق تلقائياً. */
            '#agp-shell-overlay{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;',
            'padding:80px 16px 16px;background:rgba(8,4,16,0.55);font-family:Cairo,sans-serif;color:#fff;direction:rtl;}',
            '#agp-shell-box{width:900px;max-width:96vw;height:auto;max-height:800px;max-height:min(800px,92vh);overflow-y:auto;',
            'background:linear-gradient(180deg,#884B98,#2D1932);border:2px solid var(--agp-accent);border-radius:18px;padding:30px 34px;',
            'box-shadow:0 0 40px rgba(124,58,237,0.5);box-sizing:border-box;}',
          '#agp-shell-box h2{margin:6px 0 20px;font-size:1.15em;text-align:center;color:#fff;font-weight:900;}',

            // Row/field container — card style (adopted from
            // elimination-roulette as the base format for every game using
            // this shared field system): no divider lines, a rounded
            // translucent "glass" card per row instead. Colors here stay
            // neutral/accent-agnostic so each game keeps its own
            // --agp-accent identity instead of all looking alike.
            '.agp-shell-field,.agp-shell-row{display:flex;align-items:center;justify-content:space-between;',
            'flex-wrap:wrap;gap:12px;width:100%;box-sizing:border-box;margin:0 0 12px;padding:14px 16px;',
            'border-radius:16px;border:1px solid rgba(255,255,255,.09);',
            'background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.02));}',
            '.agp-shell-field:last-child,.agp-shell-row:last-child{margin-bottom:0;}',

            // Universal layout rule (all games): row label always pinned to
            // the far right, its input/control always pinned to the far
            // left. The HTML below always emits the control markup before
            // the label span (control, then <span class="agp-shell-row-label">),
            // so with order:-1 the label — the last DOM child — becomes the
            // first flex item, landing at the RTL row's main-start (right)
            // while the control settles at main-end (left). Flex-column lets
            // an optional .agp-field-desc line stack under the title instead
            // of squeezing beside it (order:-1 is a no-op for
            // .agp-shell-field, whose label is already first in the DOM —
            // harmless to share the same rule).
            '.agp-shell-field label,.agp-shell-row-label{display:flex;flex-direction:column;',
            'align-items:flex-end;gap:3px;font-weight:700;font-size:0.92em;color:#fff;text-align:right;',
            'flex-shrink:0;order:-1;}',
            '.agp-shell-field label img,.agp-field-icon{width:18px;height:18px;}',
            // Optional small gray explanation line under a field's title —
            // opt in per field via field.description in settingsFields;
            // renderField() appends it automatically when present.
            '.agp-field-desc{font-size:0.72em;font-weight:400;color:rgba(255,255,255,.55);',
            'white-space:normal;text-align:right;}',

            '.agp-shell-field input[type=text]{max-width:240px;padding:12px 16px;border-radius:999px;',
            'border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#fff;',
            'font-size:0.9em;font-weight:600;text-align:center;box-sizing:border-box;}',
            '.agp-shell-field input[type=text]:focus{border-color:var(--agp-accent);outline:none;}',

            '.agp-pill-group{display:flex;gap:6px;flex-wrap:wrap;padding:4px;border-radius:999px;',
            'background:linear-gradient(180deg,rgba(255,255,255,.06),rgba(255,255,255,.02));',
            'border:1px solid rgba(255,255,255,.12);}',
            '.agp-pill-btn{border:none;background:transparent;color:rgba(255,255,255,.65);border-radius:999px;',
            'padding:8px 15px;font-family:inherit;font-size:0.8em;cursor:pointer;font-weight:600;',
            'white-space:nowrap;transition:background .2s,color .2s;}',
            '.agp-pill-btn.agp-pill-active{background:var(--agp-accent);color:#fff;',
            'box-shadow:0 4px 10px -4px rgba(0,0,0,.5);}',

            // Compact 50x50 icon-only variant of the modal-trigger button
            // (field.formatIcon) — e.g. the currently-picked gift's artwork,
            // instead of a wide text pill. Not outside the card/row: it's
            // just this one control, sized like a small square tab.
            '.agp-modal-trigger-icon-btn{width:50px;height:50px;flex:0 0 auto;padding:0;',
            'border-radius:14px;display:flex;align-items:center;justify-content:center;',
            'overflow:hidden;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);}',
            '.agp-modal-trigger-icon-btn:hover{border-color:var(--agp-accent);}',
            '.agp-modal-trigger-icon{width:30px;height:30px;object-fit:contain;pointer-events:none;}',

            // Real ON/OFF button pair for 'toggle' fields (replaces the old
            // small iOS-style switch) — two explicit buttons, the active one
            // lit up green (on) or red (off) instead of the generic accent
            // color, so the current state reads clearly at a glance.
            '.agp-toggle-on-btn.agp-pill-active{background:linear-gradient(180deg,#3ad17e,#1f8a52) !important;',
            'border-color:#1f8a52 !important;color:#fff !important;}',
            '.agp-toggle-off-btn.agp-pill-active{background:linear-gradient(180deg,#ff6161,#c81452) !important;',
            'border-color:#c81452 !important;color:#fff !important;}',

            '.agp-shell-counter-row{display:flex;align-items:center;gap:8px;}',
            '.agp-shell-counter-row button{width:28px;height:28px;border-radius:999px;',
            'border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#fff;',
            'cursor:pointer;font-weight:800;font-size:1em;}',
            '.agp-shell-counter-row button:hover{border-color:var(--agp-accent);}',
            '.agp-shell-counter-row span.agp-count-val{min-width:24px;text-align:center;font-weight:800;color:#fff;}',
            '.agp-count-input{width:56px;text-align:center;font-weight:700;color:#fff;',
            'border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);',
            'border-radius:999px;padding:6px 4px;font-family:inherit;}',

            /* ⚠️ [0.45.0] شريط تمرير (slider) — يستبدل عداد +/- لمستوى الصوت. */
            '.agp-slider-wrap{display:flex;align-items:center;gap:10px;width:60%;}',
            '.agp-slider-input{flex:1;-webkit-appearance:none;appearance:none;height:6px;border-radius:999px;',
            'background:linear-gradient(90deg,var(--agp-accent-2),var(--agp-accent));outline:none;cursor:pointer;}',
            '.agp-slider-input::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:18px;height:18px;',
            'border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,#e5d8f5);',
            'box-shadow:0 2px 5px rgba(0,0,0,0.45);cursor:pointer;}',
            '.agp-slider-input::-moz-range-thumb{width:18px;height:18px;border-radius:50%;border:none;',
            'background:radial-gradient(circle at 35% 30%,#fff,#e5d8f5);box-shadow:0 2px 5px rgba(0,0,0,0.45);cursor:pointer;}',
            '.agp-slider-val{min-width:22px;text-align:center;font-weight:800;color:#fff;font-size:0.85em;}',

            '.agp-shell-btn-connect{width:100%;padding:13px;border:none;border-radius:999px;font-weight:800;',
            'cursor:pointer;background:linear-gradient(90deg,var(--agp-accent-2),var(--agp-accent));color:#0b0616;',
            'font-family:inherit;font-size:1em;margin-top:8px;}',
            /* ⚠️ [0.48.0] زر "اتصال بالبث وبدء الإعدادات" تحديداً (شاشة
             * الإعدادات الأولى فقط — #agp-connect-btn لا يُرسَم إطلاقاً
             * بشاشة منتصف المباراة المُعاد فتحها) صار أصغر — عرض تلقائي
             * بدل 100% وحشو أقل، بطلب صريح. بقية الأزرار المشتركة بنفس
             * الكلاس (إضافة لوبي جديد، العب التلقائي...) بقيت بحجمها. */
            '#agp-connect-btn{width:auto;min-width:190px;max-width:80%;padding:9px 22px;',
            'margin:10px auto 0;display:block;font-size:0.85em;}',
            '#agp-connect-btn:disabled{opacity:0.5;cursor:not-allowed;}',

            /* شارة حالة الاتصال بالبث — تحل محل حقل كتابة اليوزر بشاشة
             * الإعدادات الأولى لكل الألعاب المبنية على هذا الملف المشترك:
             * الاتصال الحقيقي يصير مرة وحدة من ودجت "اتصل بالبث" بصفحة
             * مكتبة الألعاب (games.html)، وكل لعبة تعيد استخدامه من هنا. */
            '.agp-shell-conn-badge{display:flex;align-items:center;justify-content:center;gap:8px;',
            'flex-wrap:wrap;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);',
            'border-radius:999px;padding:8px 16px;margin-bottom:14px;font-size:0.85em;color:#f3eefc;',
            'text-align:center;}',
            '.agp-shell-conn-dot{flex-shrink:0;width:9px;height:9px;border-radius:50%;background:#ef4444;}',
            '.agp-shell-conn-badge.agp-shell-conn-yes .agp-shell-conn-dot{background:#22c55e;}',
            '.agp-shell-conn-badge.agp-shell-conn-yes{border-color:rgba(34,197,94,0.4);}',
            '.agp-shell-conn-badge.agp-shell-conn-no{border-color:rgba(239,68,68,0.4);}',
            '.agp-shell-conn-link{color:var(--agp-accent-2);font-weight:800;text-decoration:none;}',
            '.agp-shell-conn-link:hover{text-decoration:underline;}',

            /* شاشة "جاري الاتصال" — ⚠️ [تحديث معايير الواجهة الموحّدة]
             * استُبدل التصميم الفاتح المتعمّد سابقاً بتصميم غامق موحّد
             * (سبينر دوّار + نص مبسّط)، بقرار صريح يلغي الاستثناء القديم.
             * حالة الخطأ تبقى نصها الحقيقي كامل (وظيفياً مهم للمستخدم). */
            '#agp-shell-box.agp-connecting-box{width:min(420px,94vw);height:auto;',
            'background:linear-gradient(180deg,#2D1932,#0a0612);border:2px solid var(--agp-accent);',
            'text-align:center;padding:38px 28px;}',
            '#agp-shell-box.agp-connecting-box h2{color:var(--agp-accent-2);font-size:1.15em;margin:0 0 8px;}',
            '#agp-shell-box.agp-connecting-box .agp-shell-status{color:#e9d3ff;font-size:0.9em;margin-bottom:0;}',
            '.agp-conn-spinner{width:52px;height:52px;margin:0 auto 18px;border-radius:50%;',
            'border:4px solid rgba(255,255,255,0.15);border-top-color:var(--agp-accent-2);',
            'animation:agp-conn-spin 0.9s linear infinite;}',
            '@keyframes agp-conn-spin{to{transform:rotate(360deg);}}',
            '#agp-shell-box.agp-connecting-box.agp-conn-error{border-color:#ef4444;}',
            '#agp-shell-box.agp-connecting-box.agp-conn-error h2{color:#ef4444;}',
            '.agp-conn-error-icon{width:52px;height:52px;margin:0 auto 18px;border-radius:50%;',
            'background:rgba(220,38,38,0.16);border:2px solid #ef4444;color:#ef4444;font-size:1.6em;',
            'display:flex;align-items:center;justify-content:center;}',
            '.agp-shell-status{text-align:center;color:#fff;font-size:0.9em;margin-bottom:12px;}',

            /* شاشة اللوبي — ⚠️ [0.44.0] خط Almarai أبرز، بدون شرطة طويلة
             * بالعنوان، شارة كلمة مفتاحية مميزة، عداد لاعبين X/الحد الأقصى. */
            '#agp-shell-box.agp-lobby-box{background:linear-gradient(170deg,#3a1560,#7a1fb8);',
            'border:2px solid var(--agp-accent-2);width:1440px;max-width:96vw;height:800px;max-height:90vh;',
            'display:flex;flex-direction:column;position:relative;padding-bottom:0;}', // ⚠️ [0.44.4] position:relative لتثبيت بانر الدخولية (#agp-entrance-stage) بداخل الصندوق نفسه
            '#agp-shell-box.agp-lobby-box .agp-shell-btn-connect{flex-shrink:0;margin-top:14px;}',
            '#agp-shell-box.agp-lobby-box h2{color:#f3eefc;font-family:Almarai,Cairo,sans-serif;font-weight:800;font-size:1.8em;}',
            '#agp-shell-box.agp-lobby-box .agp-shell-status{color:#e9d3ff;}',
            '.agp-join-hint{display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;',
            'margin-bottom:14px;font-family:Almarai,Cairo,sans-serif;}',
            '.agp-join-hint-text{color:#e9d3ff;font-size:1em;}',
            '.agp-join-keyword-badge{display:inline-block;background:linear-gradient(90deg,var(--agp-accent-2),var(--agp-accent-pink));',
            'color:#0b0616;font-weight:900;font-size:1.35em;padding:6px 22px;border-radius:12px;',
            'box-shadow:0 0 18px rgba(0,194,255,0.55);letter-spacing:0.5px;}',
            /* ⚠️ [0.45.0] لوبي منتصف المباراة الجديد: نص التعليمة يحتوي
             * الكلمة المفتاحية بلون أصفر عادي داخل الجملة (بدل الشارة
             * المتدرّجة أعلاه — طلب صريح لهذا السياق تحديداً فقط). */
            '.agp-join-keyword-plain{color:#ffd400;font-weight:900;font-size:1.15em;}',
            '.agp-player-count-badge{display:inline-block;margin-inline-start:8px;background:rgba(0,0,0,0.3);',
            'color:#fff;font-weight:800;font-size:0.85em;padding:4px 12px;border-radius:999px;',
            'border:1px solid rgba(255,255,255,0.25);}',
            /* ⚠️ [0.45.0] قائمة اللاعبين: من صف كامل لكل لاعب (سطر مستقل)
             * لتخطيط أفقي متلاصق (شرائح/chips تلتف تلقائياً) — نفس الكلاس
             * مشترك بين اللوبي الأول واللوبي الجديد. */
            '.agp-shell-player-list{list-style:none;margin:0 0 16px;padding:0;display:flex;flex-wrap:wrap;',
            'gap:8px;overflow-y:auto;}',
            /* ⚠️ [تحديث معايير الواجهة الموحّدة] شبكة ٣ أعمدة ثابتة
             * (لوبي-قياسي-v1) للوبي فقط — بدون لمس القائمة المضغوطة
             * بشاشة الإعدادات وسط المباراة (تبقى flex-wrap زي ما هي).
             * ⚠️ [استثناء موافَق عليه صراحةً — تعديل مؤقّت للمعاينة] طلب
             * المستخدم صراحةً تغيير عدد الأعمدة من 3 إلى 4 والمسافة من
             * 0.5cm إلى 0.1cm، بدون أي تغيير على حجم صندوق اللوبي نفسه
             * (#agp-shell-box.agp-lobby-box) — هذا تعديل محدود ومباشر على
             * ملف مشترك بموافقة صريحة لهذا التغيير تحديداً فقط، وليس
             * إذناً عاماً لباقي التصميم الجديد (المخطط 1684×109 لسا
             * ينتظر موافقة منفصلة). */
            '#agp-shell-box.agp-lobby-box .agp-shell-player-list{display:grid;',
            'grid-template-columns:repeat(4,1fr);gap:0.1cm;justify-items:center;align-items:end;',
            'align-content:start;overflow-y:auto;',
            'flex-wrap:unset;max-height:none;flex:1;min-height:0;}',
            '#agp-shell-box.agp-lobby-box .agp-shell-player-list li{flex-direction:column;padding:0;position:relative;}',
            /* ⚠️ [0.47.0] خلفية الشريحة البيضاوية خلف كل عنصر لاعب أُلغيت
             * بالكامل بطلب صريح ("شيل التبويب اللي خلف بطاقة الاسماء") —
             * التخطيط والتباعد بقيا كما هما، فقط بدون الخلفية/الحواف. */
            '.agp-shell-player-list li{display:flex;align-items:center;gap:6px;flex:0 0 auto;',
            'padding:4px 2px;text-align:right;color:#f3eefc;}',
            '#agp-shell-box.agp-lobby-box .agp-player-remove-btn{position:absolute;top:-6px;left:-6px;',
            'background:rgba(220,38,38,0.92);border:2px solid rgba(10,6,18,0.9);color:#fff;border-radius:50%;',
            'width:20px;height:20px;flex-shrink:0;cursor:pointer;font-weight:900;font-size:0.75em;',
            'line-height:1;z-index:10;padding:0;}',
            '.agp-player-remove-btn{background:rgba(255,77,77,0.18);border:1px solid rgba(255,77,77,0.55);',
            'color:#ffb3b3;border-radius:8px;width:22px;height:22px;flex-shrink:0;cursor:pointer;font-weight:800;',
            'font-size:0.8em;line-height:1;}',

            /* ⚠️ [0.45.0] قائمة اللاعبين أثناء المباراة (بشاشة الإعدادات
             * المُعاد فتحها): صندوق فرعي مستقل صغير 250×250 بدل قائمة
             * ممتدة داخل الصندوق الرئيسي — نفس تخطيط الشرائح أعلاه بداخله. */
            '.agp-settings-player-box{width:250px;height:250px;box-sizing:border-box;overflow-y:auto;',
            'border:1px solid rgba(255,255,255,0.3);flex-shrink:0;',
            'border-radius:12px;padding:8px;background:rgba(0,0,0,0.18);margin:6px 0 10px;}',
            '.agp-settings-player-box .agp-shell-player-list{margin:0;}',
            /* ⚠️ [0.46.0] الصندوق وزر "إضافة لوبي جديد" (+ زر التشغيل
             * التلقائي الاختياري تحته) يصيران بجانب بعض بصف أفقي واحد،
             * بدل الترتيب العمودي القديم — طلب صريح. */
            '.agp-settings-player-row{display:flex;gap:14px;align-items:flex-start;justify-content:center;flex-wrap:wrap;}',
            '.agp-settings-player-actions{display:flex;flex-direction:column;gap:8px;width:220px;padding-top:6px;}',
            '.agp-settings-player-actions .agp-shell-btn-connect{margin-top:0;}',
            /* ⚠️ [0.46.0] زر التشغيل التلقائي العام (يبنيه إعداد اللعبة
             * midMatchToggleButton — هذا الملف لا يعرف شيئاً عن معناه
             * الفعلي، فقط يعرض زراً يبدّل حالته ويستدعي onToggle). */
            '.agp-midmatch-toggle-btn{background:linear-gradient(90deg,#2fbf71,#1f8a52);color:#fff;}',
            '.agp-midmatch-toggle-btn.agp-midmatch-toggle-active{background:linear-gradient(90deg,#ff6161,#c81452);}',

            '.agp-relocated-into-settings{position:fixed !important;top:90px !important;left:50% !important;',
            'transform:translateX(-50%);z-index:100000 !important;}'
        ].join('');
        document.head.appendChild(style);
        document.body.classList.add('agp-shell-active');
    }

    function injectPersistentHeader() {
        if (el('agp-persistent-header')) return;

        var gearIcon = _config.headerGearIcon ? '<img src="' + _config.headerGearIcon + '" alt="">' : '⚙️';

        // Falls back to the "A" text badge if no logo image is configured.
        var brandHtml = _config.logoImage ?
            '<img class="agp-brand-logo-img" src="' + _config.logoImage + '" alt="ألعاب أيمن">' :
            '<span class="agp-brand-badge">A</span>';

        var header = document.createElement('div');
        header.id = 'agp-persistent-header';
        header.innerHTML =
            '<div style="display:flex;gap:8px;align-items:center;">' +
            '<button class="agp-header-icon-btn" id="agp-header-home-btn" title="العودة للمنصة">🏠</button>' +
            '<button class="agp-header-icon-btn" id="agp-header-info-btn" title="شرح اللعبة">!</button>' +
            '<button class="agp-header-icon-btn" id="agp-header-settings-btn" title="الإعدادات">' + gearIcon + '</button>' +
            '</div>' +
            '<div id="agp-header-title">' + (_config.gameTitle || '') + '</div>' +
            '<div id="agp-header-brand">' + brandHtml + '</div>';
        document.body.appendChild(header);

        // homeUrl is relative, set per-game based on folder depth.
        document.getElementById('agp-header-home-btn').onclick = function () {
            window.location.href = _config.homeUrl || '../../games.html';
        };

        var banner = document.createElement('div');
        banner.id = 'agp-sponsor-banner';
        banner.textContent = 'بانر الراعي';
        document.body.appendChild(banner);

        document.getElementById('agp-header-settings-btn').onclick = function () {
            renderSettingsScreen(true); // true = أُعيد فتحها أثناء اللعب — بدون يوزرنيم/كلمة مفتاحية
            _overlayEl.style.display = 'flex';
        };

        document.getElementById('agp-header-info-btn').onclick = function () {
            renderInfoScreen();
            _overlayEl.style.display = 'flex';
        };
    }

    function renderInfoScreen() {
        var box = el('agp-shell-box');
        box.className = '';
        box.innerHTML =
            '<h2>شرح اللعبة</h2>' +
            '<p class="agp-shell-status" style="text-align:right;">' + (_config.gameExplanation || 'لا يوجد شرح متاح لهذه اللعبة حالياً.') + '</p>' +
            '<button class="agp-shell-btn-connect" id="agp-info-close-btn">إغلاق</button>';
        document.getElementById('agp-info-close-btn').onclick = hideOverlay;
    }

    /* ==================================================================
     *  شاشة الإعدادات
     * ================================================================== */
    // خيار يخص منصات معيّنة: settingsFields[].platforms = ['tiktok'] مثلاً —
    // ينخفي لما منصة البث المختارة غيرها (AGP.streamPlatform بـ
    // adapters/agp-tiktok-adapter.js). «المتابعين فقط» (followersOnly) لتيك
    // توك تلقائياً: كيك ما يرسل هل صاحب التعليق متابع.
    var PLATFORM_ONLY_KEYS = { followersOnly: ['tiktok'] };
    function isFieldForCurrentPlatform(field) {
        var platforms = field.platforms || PLATFORM_ONLY_KEYS[field.key];
        if (!platforms || !AGP.streamPlatform || typeof AGP.streamPlatform.get !== 'function') return true;
        return platforms.indexOf(AGP.streamPlatform.get()) !== -1;
    }

    function isFieldVisible(field) {
        // onlyMidMatch: only shown when settings are reopened mid-match
        // (e.g. volume, meaningless before the game's sounds start).
        if (field.onlyMidMatch && !_lastIsReopened) return false;
        if (!isFieldForCurrentPlatform(field)) return false;
        if (!field.showWhen) return true;
        return _settingsValues[field.showWhen.key] === field.showWhen.equals;
    }

    function iconImg(src) {
        return src ? '<img class="agp-field-icon" src="' + src + '" alt="">' : '';
    }

    // Optional small gray explanation line under a field's title, opt-in
    // per field via settingsFields[].description — renders as .agp-field-desc
    // (see its CSS) inside the row's label column.
    function fieldDescHtml(field) {
        return field.description ? '<span class="agp-field-desc">' + escapeHtml(field.description) + '</span>' : '';
    }

    function renderField(field) {
        if (!isFieldVisible(field)) return '';
        var descHtml = fieldDescHtml(field);

        if (field.type === 'pill-choice' || field.type === 'pill-group') {
            var buttons = (field.options || []).map(function (opt) {
                var active = _settingsValues[field.key] === opt.value ? 'agp-pill-active' : '';
                return '<button type="button" class="agp-pill-btn ' + active + '" data-key="' + field.key + '" data-value="' + opt.value + '">' + opt.label + '</button>';
            }).join('');
            return '<div class="agp-shell-row"><div class="agp-pill-group">' + buttons + '</div>' +
                '<span class="agp-shell-row-label">' + iconImg(field.icon) + field.label + descHtml + '</span></div>';
        }

        if (field.type === 'counter') {
            return '<div class="agp-shell-row">' +
                '<div class="agp-shell-counter-row"><button data-key="' + field.key + '" data-delta="-1">−</button>' +
                '<input type="number" class="agp-count-input" data-key="' + field.key + '" id="agp-field-' + field.key + '" value="' + _settingsValues[field.key] + '" min="' + (field.min || 0) + '">' +
                '<button data-key="' + field.key + '" data-delta="1">+</button></div>' +
                '<span class="agp-shell-row-label">' + iconImg(field.icon) + field.label + descHtml + '</span></div>';
        }

        if (field.type === 'slider') {
            var sliderMin = typeof field.min === 'number' ? field.min : 0;
            var sliderMax = typeof field.max === 'number' ? field.max : 10;
            var sliderVal = _settingsValues[field.key];
            return '<div class="agp-shell-row">' +
                '<div class="agp-slider-wrap"><input type="range" class="agp-slider-input" data-key="' + field.key + '" ' +
                'min="' + sliderMin + '" max="' + sliderMax + '" value="' + sliderVal + '">' +
                '<span class="agp-slider-val" id="agp-slider-val-' + field.key + '">' + sliderVal + '</span></div>' +
                '<span class="agp-shell-row-label">' + iconImg(field.icon) + field.label + descHtml + '</span></div>';
        }

        if (field.type === 'toggle') {
            var isOn = Boolean(_settingsValues[field.key]);
            return '<div class="agp-shell-row">' +
                '<div class="agp-pill-group agp-toggle-btn-group">' +
                '<button type="button" class="agp-pill-btn agp-toggle-on-btn' + (isOn ? ' agp-pill-active' : '') + '" data-key="' + field.key + '" data-value="true">تشغيل</button>' +
                '<button type="button" class="agp-pill-btn agp-toggle-off-btn' + (isOn ? '' : ' agp-pill-active') + '" data-key="' + field.key + '" data-value="false">إيقاف</button>' +
                '</div>' +
                '<span class="agp-shell-row-label">' + iconImg(field.icon) + field.label + descHtml + '</span></div>';
        }

        // Opens a game-built modal on click; this file knows nothing about
        // its content (gift lists, icons, etc. are all game-specific). Game
        // calls AGP.gameShell.setSetting(key, value) to update and trigger
        // a re-render.
        if (field.type === 'modal-trigger') {
            var currentVal = _settingsValues[field.key];
            var displayVal = (typeof field.formatValue === 'function') ? field.formatValue(currentVal) : currentVal;
            // Optional field.formatIcon(value) → icon URL: renders a compact
            // 50x50 icon-only button (e.g. the picked gift's artwork)
            // instead of a text pill, while still opening the same
            // game-built picker on click and keeping the current value as
            // its title/tooltip.
            var iconUrl = (typeof field.formatIcon === 'function') ? field.formatIcon(currentVal) : null;
            var triggerHtml = iconUrl ?
                '<button type="button" class="agp-pill-btn agp-modal-trigger-btn agp-modal-trigger-icon-btn" ' +
                'data-trigger-key="' + field.key + '" title="' + escapeHtml(displayVal) + '">' +
                '<img class="agp-modal-trigger-icon" src="' + iconUrl + '" alt="" loading="lazy" onerror="this.style.display=\'none\';">' +
                '</button>' :
                '<button type="button" class="agp-pill-btn agp-modal-trigger-btn" data-trigger-key="' + field.key + '">' + escapeHtml(displayVal) + '</button>';
            return '<div class="agp-shell-row">' + triggerHtml +
                '<span class="agp-shell-row-label">' + iconImg(field.icon) + field.label + descHtml + '</span></div>';
        }

        return '';
    }

    var _lastIsReopened = false;

    /**
     * يقرأ الاتصال بالبث اللي اتحقق منه المضيف مرة وحدة بصفحة مكتبة
     * الألعاب (games.html، ودجت "اتصل بالبث") -- عشان شاشة إعدادات أي
     * لعبة مبنية على هذا الملف المشترك ما تحتاج حقل يوزر خاص فيها.
     * games.html يكتب هذا المفتاح مباشرة بـlocalStorage (هو نفسه ما
     * يحمّل سكربتات AGP.*)، بنفس بادئة 'agp:' وصيغة JSON.stringify اللي
     * يستخدمها js/agp-storage-manager.js، فالطرفين متفقين على الصيغة
     * بدون ما يعتمد أي وحد على الثاني.
     */
    var STREAM_CONNECTION_STORAGE_KEY = 'agp:agp-stream-connection';
    function getSavedStreamConnection() {
        try {
            var raw = window.localStorage.getItem(STREAM_CONNECTION_STORAGE_KEY);
            if (!raw) return null;
            var data = JSON.parse(raw);
            if (!data || typeof data.username !== 'string' || !data.username) return null;
            return data;
        } catch (e) { return null; }
    }

    function connectionBadgeHtml(savedConn) {
        if (savedConn && savedConn.platform === 'phone') {
            // «غرفة الجوالات» (اللعب بدون بث — phone-room.html)
            return '<div class="agp-shell-conn-badge agp-shell-conn-yes"><span class="agp-shell-conn-dot"></span>' +
                'غرفة الجوالات <b dir="ltr">' + escapeHtml(savedConn.username) + '</b>' +
                '<a href="../../phone-room.html" target="_blank" class="agp-shell-conn-link">الباركود ↗</a></div>';
        }
        if (savedConn) {
            return '<div class="agp-shell-conn-badge agp-shell-conn-yes"><span class="agp-shell-conn-dot"></span>' +
                (savedConn.platform === 'kick' || savedConn.platform === 'twitch'
                    ? 'متصل ببث ' + (savedConn.platform === 'kick' ? 'كيك' : 'تويتش') + ' <b dir="ltr">' + escapeHtml(savedConn.username) + '</b></div>'
                    : 'متصل بالبث <b>@' + escapeHtml(savedConn.username) + '</b></div>');
        }
        return '<div class="agp-shell-conn-badge agp-shell-conn-no"><span class="agp-shell-conn-dot"></span>' +
            'لم يتم الاتصال بالبث بعد' +
            '<a href="../../games.html" class="agp-shell-conn-link">ابدأ البث ونتصل تلقائياً ↗</a></div>';
    }

    // يحدّث شارة حالة الاتصال فوراً لو المضيف اتصل من تبويب مكتبة الألعاب
    // وشاشة إعدادات اللعبة الأولى (غير المُعاد فتحها) مفتوحة أصلاً بتبويب
    // ثاني -- بدون ما ينتظر تحديث الصفحة. #agp-connect-btn ما يُرسَم إلا
    // بالشاشة الأولى (isReopened=false)، فوجوده كافٍ للتأكد إننا فعلاً
    // بشاشة الإعدادات الأولى قبل إعادة الرسم.
    window.addEventListener('storage', function (e) {
        if (e.key !== STREAM_CONNECTION_STORAGE_KEY) return;
        if (!_lastIsReopened && document.getElementById('agp-connect-btn')) renderSettingsScreen(false);
    });

    function renderSettingsScreen(isReopened) {
        _lastIsReopened = Boolean(isReopened);
        // Preserve username/keyword field values across the full re-render
        // triggered by any toggle click (conditional field visibility).
        var preservedUsername = (el('agp-tiktok-username') && el('agp-tiktok-username').value) || '';
        // أول عرض: كلمة الدخول المحفوظة من آخر لعبة (js/agp-shared-prefs.js)
        var sharedPrefs = window.AGPSharedPrefs ? window.AGPSharedPrefs.bind({ keyword: 'keyword' }) : null;
        var preservedKeyword = el('agp-keyword') ? el('agp-keyword').value :
            (sharedPrefs ? (sharedPrefs.fill({ keyword: '' }).keyword || '') : '');

        var fieldsHtml = (_config.settingsFields || []).map(renderField).join('');
        var box = el('agp-shell-box');
        box.className = '';

        var closeBtnHtml = isReopened ?
            '<button type="button" id="agp-settings-close-btn" style="position:absolute;top:14px;left:18px;background:none;border:none;font-size:1.3em;cursor:pointer;color:#5a2585;">✕</button>' : '';

        var savedConn = getSavedStreamConnection();
        // احتياط: يبقى يقبل يوزر قديم محفوظ محلياً (agp-last-username) لو
        // ما فيه اتصال متحقَّق منه حالياً -- مثلاً جلسة قديمة قبل ميزة
        // "اتصل من مكتبة الألعاب" -- بدون ما يعرض حقل كتابة فعلي إطلاقاً.
        var savedUsername = savedConn ? savedConn.username :
            (preservedUsername || (AGP.storageManager ? AGP.storageManager.get('agp-last-username', '') : ''));

        var connBadgeHtml = isReopened ? '' : connectionBadgeHtml(savedConn);

        var baseFieldsHtml = isReopened ? '' :
            '<div class="agp-shell-field" style="display:none !important;"><label>' + iconImg(_config.usernameIcon) + 'اكتب يوزر البث بالتيك توك</label><input type="text" id="agp-tiktok-username" placeholder="ayman_live" value="' + escapeHtml(savedUsername) + '"></div>' +
            '<div class="agp-shell-field"><label>' + iconImg(_config.keywordIcon) + 'الكلمه المفتاحية للدخول</label><input type="text" id="agp-keyword" placeholder="JOIN" value="' + escapeHtml(preservedKeyword) + '"></div>';

        var connectBtnHtml = isReopened ? '' :
            '<button class="agp-shell-btn-connect" id="agp-connect-btn"' + (savedUsername ? '' : ' disabled') + '>' + (_config.connectButtonLabel || 'اتصال بالبث') + '</button>';

        // Optional generic auto-play toggle button, configured by the game
        // via _config.midMatchToggleButton — this file just renders a
        // two-state button and calls onToggle.
        var midMatchToggleHtml = '';
        if (isReopened && _config.midMatchToggleButton) {
            var btnCfg = _config.midMatchToggleButton;
            var toggleLabel = _midMatchToggleActive ? (btnCfg.activeLabel || 'إيقاف') : (btnCfg.label || 'تشغيل');
            var toggleIcon = _midMatchToggleActive ? (btnCfg.activeIcon || '⏸️') : (btnCfg.icon || '▶️');
            midMatchToggleHtml = '<button type="button" class="agp-shell-btn-connect agp-midmatch-toggle-btn' +
                (_midMatchToggleActive ? ' agp-midmatch-toggle-active' : '') + '" id="agp-midmatch-toggle-btn">' +
                toggleIcon + ' ' + toggleLabel + '</button>';
        }

        var playerManagementHtml = isReopened ?
            '<div class="agp-shell-field"><label>👥 قائمة اللاعبين <span id="agp-settings-player-count"></span></label>' +
            '<div class="agp-settings-player-row">' +
            '<div class="agp-settings-player-box"><ul class="agp-shell-player-list" id="agp-settings-player-list"></ul></div>' +
            '<div class="agp-settings-player-actions">' +
            '<button type="button" class="agp-shell-btn-connect" id="agp-reopen-registration-btn">➕ إضافة لوبي جديد</button>' +
            midMatchToggleHtml +
            '</div></div></div>' : '';

        box.style.position = 'relative';
        box.innerHTML =
            closeBtnHtml +
            '<h2>' + (_config.settingsTitle || 'إعدادات المبارة') + '</h2>' +
            connBadgeHtml +
            baseFieldsHtml +
            fieldsHtml +
            playerManagementHtml +
            connectBtnHtml;

        wireFieldEvents();
        if (!isReopened) {
            document.getElementById('agp-connect-btn').onclick = handleConnectClick;
            hideRelocatedControls();
            // لو وصلت كلمة أحدث من حساب الستريمر والحقل ما انلمس — نحدّثه
            if (sharedPrefs) {
                sharedPrefs.watch(function () {
                    return { keyword: el('agp-keyword') ? el('agp-keyword').value : null };
                }, function (patch) {
                    if (el('agp-keyword') && patch.keyword) el('agp-keyword').value = patch.keyword;
                });
            }
        } else {
            renderSettingsPlayerList();
            document.getElementById('agp-reopen-registration-btn').onclick = handleReopenRegistrationClick;
            document.getElementById('agp-settings-close-btn').onclick = function () { hideRelocatedControls(); hideOverlay(); };
            var toggleBtn = document.getElementById('agp-midmatch-toggle-btn');
            if (toggleBtn && _config.midMatchToggleButton) {
                toggleBtn.onclick = function () {
                    _midMatchToggleActive = !_midMatchToggleActive;
                    if (typeof _config.midMatchToggleButton.onToggle === 'function') {
                        _config.midMatchToggleButton.onToggle(_midMatchToggleActive);
                    }
                    renderSettingsScreen(_lastIsReopened);
                };
            }
            showRelocatedControls();
        }
    }

    /** Controls stay in their original DOM position (not actually moved,
     * to avoid losing them on re-render) — only visually pinned above the
     * open settings screen via CSS class. */
    function showRelocatedControls() {
        var controls = document.getElementById('left-controls');
        var streamerName = document.getElementById('streamer-name-wrapper');
        if (controls) { controls.classList.remove('hidden'); controls.classList.add('agp-relocated-into-settings'); }
        if (streamerName) { streamerName.style.display = ''; streamerName.classList.add('agp-relocated-into-settings'); }
    }

    function hideRelocatedControls() {
        var controls = document.getElementById('left-controls');
        var streamerName = document.getElementById('streamer-name-wrapper');
        if (controls) controls.classList.remove('agp-relocated-into-settings');
        if (streamerName) streamerName.classList.remove('agp-relocated-into-settings');
    }

    /** Shared player card (avatar + name [+ frame], js/agp-player-card.js).
     * showFrame is always true here since all three callers are lobby
     * screens (frames are shown in the lobby only, by design).
     * opts.removable adds a delete button per row (used only in the
     * mid-match reopened settings list); deletion goes through
     * AGP.player.removePlayer, which emits player:removed. */
    function renderPlayerListItemsHtml(players, opts) {
        opts = opts || {};
        if (!AGP.playerCard) return players.map(function (p) { return '<li>' + escapeHtml(p.name || p.id) + '</li>'; }).join('');
        var basePath = (_config && _config.assetBasePath) || '';
        return players.map(function (p) {
            var removeBtn = opts.removable ?
                '<button type="button" class="agp-player-remove-btn" data-remove-player-id="' + escapeHtml(p.id) + '" title="حذف نهائي من المباراة">🗑️</button>' : '';
            return '<li>' + removeBtn + AGP.playerCard.renderHtml(p, { showFrame: true, basePath: basePath }) + '</li>';
        }).join('');
    }

    function wireRemovePlayerButtons(container) {
        if (!container) return;
        container.querySelectorAll('[data-remove-player-id]').forEach(function (btn) {
            btn.onclick = function () {
                var id = btn.getAttribute('data-remove-player-id');
                if (AGP.player && typeof AGP.player.removePlayer === 'function') {
                    AGP.player.removePlayer(id); // list re-renders via the player:removed listener below
                }
            };
        });
    }

    /** Shown only if the game defines a maxPlayers settings field. */
    function playerCountBadgeHtml() {
        var max = _settingsValues.maxPlayers;
        if (!max) return '';
        var current = AGP.gameManager.getPlayers().length;
        return '<span class="agp-player-count-badge">' + current + ' / ' + max + '</span>';
    }

    function renderSettingsPlayerList() {
        var list = el('agp-settings-player-list');
        if (!list) return;
        var players = AGP.gameManager.getPlayers();
        list.innerHTML = renderPlayerListItemsHtml(players, { removable: true });
        wireRemovePlayerButtons(list);
        if (AGP.playerCard) AGP.playerCard.fitAllNames(list);
        var countEl = el('agp-settings-player-count');
        if (countEl) countEl.innerHTML = playerCountBadgeHtml();
    }

    /** "Add new lobby" reactivates the join keyword only — doesn't touch
     * session/round state, so current players are unaffected. Previously
     * eliminated players never come back through this path; it only adds
     * new players via the normal player:joined flow. */
    var _miniLobbyKnownIds = null;

    function handleReopenRegistrationClick() {
        var max = _settingsValues.maxPlayers;
        if (max && AGP.gameManager.getPlayers().length >= max) {
            var box0 = el('agp-shell-box');
            box0.innerHTML = '<h2>وصلنا الحد الأقصى</h2>' +
                '<p class="agp-shell-status">عدد اللاعبين وصل الحد الأقصى المحدَّد بإعدادات المباراة (' + max + ') — احذف لاعباً أولاً لو تبي تضيف غيره.</p>' +
                '<button class="agp-shell-btn-connect" id="agp-mini-lobby-back-btn">رجوع</button>';
            document.getElementById('agp-mini-lobby-back-btn').onclick = function () { renderSettingsScreen(true); };
            return;
        }

        AGP.keywordManager.activate();
        _miniLobbyKnownIds = {};
        AGP.gameManager.getPlayers().forEach(function (p) { _miniLobbyKnownIds[p.id] = true; });

        var box = el('agp-shell-box');
        box.innerHTML =
            '<h2>إضافة لوبي جديد</h2>' +
            '<div class="agp-join-hint"><span class="agp-join-hint-text">لدخول المبارة للاعبين الجدد اكتب ' +
            '<span class="agp-join-keyword-plain">' + escapeHtml(_lastKeyword) + '</span>' +
            ' في شات البث</span>' +
            '<span id="agp-mini-lobby-count"></span></div>' +
            '<ul class="agp-shell-player-list" id="agp-mini-lobby-list"></ul>' +
            '<button class="agp-shell-btn-connect" id="agp-mini-lobby-done-btn">✅ إكمال المباراة</button>';
        renderMiniLobbyList();
        document.getElementById('agp-mini-lobby-done-btn').onclick = handleMiniLobbyDone;
    }

    function renderMiniLobbyList() {
        var list = el('agp-mini-lobby-list');
        if (!list || !_miniLobbyKnownIds) return;
        var newPlayers = AGP.gameManager.getPlayers().filter(function (p) { return !_miniLobbyKnownIds[p.id]; });
        list.innerHTML = renderPlayerListItemsHtml(newPlayers);
        if (AGP.playerCard) AGP.playerCard.fitAllNames(list);
        var countEl = el('agp-mini-lobby-count');
        if (countEl) countEl.innerHTML = playerCountBadgeHtml();

        // Hit maxPlayers while the mini-lobby window is still open — deactivate
        // the join keyword immediately (in sync with the game's enforceMaxPlayers).
        var max = _settingsValues.maxPlayers;
        if (max && AGP.gameManager.getPlayers().length >= max && AGP.keywordManager.isActive()) {
            AGP.keywordManager.deactivate();
        }
    }

    function handleMiniLobbyDone() {
        AGP.keywordManager.deactivate();
        _miniLobbyKnownIds = null;
        renderSettingsScreen(true);
    }

    function wireFieldEvents() {
        // All these listeners must pass _lastIsReopened to renderSettingsScreen —
        // otherwise re-rendering after a mid-match setting change would show
        // the screen as if opened fresh (username/keyword fields, connect button).
        _overlayEl.querySelectorAll('.agp-pill-btn').forEach(function (btn) {
            btn.onclick = function () {
                var key = btn.getAttribute('data-key');
                var raw = btn.getAttribute('data-value');
                var parsed = raw === 'true' ? true : (raw === 'false' ? false : (isNaN(Number(raw)) ? raw : Number(raw)));
                _settingsValues[key] = parsed;
                renderSettingsScreen(_lastIsReopened);
            };
        });
        _overlayEl.querySelectorAll('.agp-shell-counter-row button').forEach(function (btn) {
            btn.onclick = function () {
                var key = btn.getAttribute('data-key');
                var delta = Number(btn.getAttribute('data-delta'));
                var fieldConfig = (_config.settingsFields || []).filter(function (f) { return f.key === key; })[0];
                var min = fieldConfig && typeof fieldConfig.min === 'number' ? fieldConfig.min : 0;
                _settingsValues[key] = Math.max(min, (_settingsValues[key] || 0) + delta);
                renderSettingsScreen(_lastIsReopened);
            };
        });
        _overlayEl.querySelectorAll('.agp-count-input').forEach(function (input) {
            input.onchange = function () {
                var key = input.getAttribute('data-key');
                var fieldConfig = (_config.settingsFields || []).filter(function (f) { return f.key === key; })[0];
                var min = fieldConfig && typeof fieldConfig.min === 'number' ? fieldConfig.min : 0;
                var typed = parseInt(input.value, 10);
                _settingsValues[key] = isNaN(typed) ? min : Math.max(min, typed);
                renderSettingsScreen(_lastIsReopened);
            };
        });
        _overlayEl.querySelectorAll('.agp-slider-input').forEach(function (input) {
            input.oninput = function () {
                var key = input.getAttribute('data-key');
                _settingsValues[key] = Number(input.value);
                var valEl = el('agp-slider-val-' + key);
                if (valEl) valEl.textContent = input.value;
            };
            input.onchange = function () { renderSettingsScreen(_lastIsReopened); };
        });
        _overlayEl.querySelectorAll('.agp-modal-trigger-btn').forEach(function (btn) {
            btn.onclick = function () {
                var key = btn.getAttribute('data-trigger-key');
                var fieldConfig = (_config.settingsFields || []).filter(function (f) { return f.key === key; })[0];
                if (fieldConfig && typeof fieldConfig.onOpen === 'function') fieldConfig.onOpen(_settingsValues[key]);
            };
        });
    }

    function renderConnectingScreen(message) {
        var box = el('agp-shell-box');
        var isError = Boolean(message && message.indexOf('تعذّر') !== -1);
        box.className = 'agp-connecting-box' + (isError ? ' agp-conn-error' : '');
        var iconHtml = isError
            ? '<div class="agp-conn-error-icon">⚠️</div>'
            : '<div class="agp-conn-spinner"></div>';
        var title = isError ? 'تعذّر الاتصال' : 'جاري الاتصال بالبث';
        var sub = isError ? (message || 'يرجى الانتظار') : 'انتظر قليلاً...';
        box.innerHTML = iconHtml + '<h2>' + title + '</h2><p class="agp-shell-status">' + escapeHtml(sub) + '</p>';
    }

    /* اللوبي الموحّد (js/agp-screens.js — نفس لوبي روليت الإقصاء): يشتغل بس للعبة اللي تحمّل
     * agp-screens.js قبل هذا الملف؛ غيرها يبقى على لوبي الشل القديم تحت بدون أي تغيير.
     * الدخول والطرد وبدء الجولة كلها نفس دوال الشل (handleStartRoundClick / AGP.player.removePlayer). */
    var _uLob = null;
    function unifiedLobbyOn() { return !!(window.AGPScreens && window.AGPScreens.mountLobby); }
    function renderUnifiedLobby() {
        var S = window.AGPScreens, max = _settingsValues.maxPlayers;
        if (!_uLob) {
            _uLob = S.mountLobby({
                title: _config.lobbyTitle || String(document.title || '').split(' — ')[0],
                keyword: _lastKeyword, max: max ? String(max) : '∞', startLabel: 'ابدأ المباراة',
                onStart: handleStartRoundClick,
                onKick: function (id) { if (AGP.player && typeof AGP.player.removePlayer === 'function') AGP.player.removePlayer(id); },
                onExit: function () { S.askExit('ترجع للإعدادات؟', function () { _uLob.show(false); renderSettingsScreen(false); if (_overlayEl) _overlayEl.style.display = ''; }); }
            });
            _uLob.root.style.zIndex = '99999'; // فوق هيدر الشل الثابت (#agp-persistent-header = 99998)
        }
        if (_uLob.setKeyword) _uLob.setKeyword(_lastKeyword);
        if (_uLob.setMax) _uLob.setMax(max ? String(max) : '∞');
        // الألعاب تخفي طبقة «جاري الاتصال» حقتها لما يصير الصندوق agp-lobby-box (تراقبه بـMutationObserver على المحتوى)
        var box = el('agp-shell-box');
        if (box) { box.className = 'agp-lobby-box'; box.innerHTML = ''; }
        hideOverlay(); _uLob.show(true); renderUnifiedLobbyPlayers();
    }
    function renderUnifiedLobbyPlayers() {
        if (!_uLob || _roundStarted) return;
        var players = AGP.gameManager.getPlayers();
        _uLob.render(players.map(function (p) { return { id: p.id, name: p.name || p.username || p.id, avatar: p.avatarUrl || p.avatar || null, frame: p.frame && p.frame.imageFilename ? p.frame : null }; }));
        _uLob.setStart(players.length >= (_config.minPlayersToStart || 1));
    }

    function renderLobbyScreen() {
        if (unifiedLobbyOn()) return renderUnifiedLobby();
        var box = el('agp-shell-box');
        box.className = 'agp-lobby-box';
        box.innerHTML =
            '<h2>اللوبي بانتظار اللاعبين</h2>' +
            '<div class="agp-join-hint"><span class="agp-join-hint-text">عشان تدخل المباراة اكتب بالشات:</span>' +
            '<span class="agp-join-keyword-badge">' + escapeHtml(_lastKeyword) + '</span>' +
            '<span id="agp-lobby-count"></span></div>' +
            // Entrance containers (intro banner + settled badges), filled by
            // js/agp-entrance.js only for players with an active entrance.
            '<div id="agp-entrance-stage"></div>' +
            '<div id="agp-entrance-settled-list"></div>' +
            '<ul class="agp-shell-player-list" id="agp-lobby-list"></ul>' +
            '<button class="agp-shell-btn-connect" id="agp-start-round-btn">انهاء وبدء الجولة</button>';

        renderLobbyPlayerList();
        if (AGP.playerEntrance) AGP.playerEntrance.syncSettled(AGP.gameManager.getPlayers());
        document.getElementById('agp-start-round-btn').onclick = handleStartRoundClick;
    }

    function renderLobbyPlayerList() {
        if (_uLob) renderUnifiedLobbyPlayers();
        var list = el('agp-lobby-list');
        if (!list) return;
        var players = AGP.gameManager.getPlayers();
        list.innerHTML = renderPlayerListItemsHtml(players, { removable: true });
        wireRemovePlayerButtons(list);
        if (AGP.playerCard) AGP.playerCard.fitAllNames(list);
        var countEl = el('agp-lobby-count');
        if (countEl) countEl.innerHTML = playerCountBadgeHtml();
    }

    function escapeHtml(text) {
        var div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    function hideOverlay() {
        if (_overlayEl) _overlayEl.style.display = 'none';
    }

    function handleConnectClick() {
        var username = document.getElementById('agp-tiktok-username').value.trim();
        var keyword = document.getElementById('agp-keyword').value.trim();

        if (!username) { document.getElementById('agp-tiktok-username').focus(); return; }
        if (!keyword) { document.getElementById('agp-keyword').focus(); return; }

        if (AGP.storageManager) AGP.storageManager.set('agp-last-username', username);
        _lastKeyword = keyword;
        renderConnectingScreen();

        AGP.gameManager.loadGame(_config.gameId);
        AGP.roomsManager.createRoom(_config.gameId);
        AGP.gameManager.openRegistration();
        AGP.keywordManager.setKeyword(keyword);
        AGP.keywordManager.activate();
        // تنحفظ لباقي الألعاب (js/agp-shared-prefs.js)
        if (window.AGPSharedPrefs) window.AGPSharedPrefs.save({ keyword: keyword });

        var connectOptions = { username: username };
        if (_settingsValues.followersOnly !== undefined) connectOptions.followersOnly = _settingsValues.followersOnly;

        AGP.streamConnector.connect('tiktok', connectOptions);
    }

    function handleStartRoundClick() {
        var minPlayers = _config.minPlayersToStart || 1;
        if (AGP.gameManager.getPlayers().length < minPlayers) {
            if (_uLob) { _uLob.toast('محتاج ' + minPlayers + ' لاعبين على الأقل قبل بدء الجولة'); return; }
            renderLobbyScreen();
            var status = el('agp-lobby-list');
            if (status) {
                var warning = document.createElement('li');
                warning.style.color = '#ffb3b3';
                warning.textContent = 'محتاج ' + minPlayers + ' لاعبين على الأقل قبل بدء الجولة';
                status.insertBefore(warning, status.firstChild);
            }
            return;
        }

        AGP.gameManager.closeRegistration();
        AGP.keywordManager.deactivate();
        _roundStarted = true;
        if (_uLob) _uLob.show(false);
        AGP.events.emit('game:roundStarted', { id: _config.gameId });
        hideOverlay();
        if (typeof _config.onStartRound === 'function') {
            _config.onStartRound(Object.assign({}, _settingsValues));
        }
    }

    function init(config) {
        _config = config || {};
        _settingsValues = {};
        (_config.settingsFields || []).forEach(function (field) {
            if (field.type === 'toggle') _settingsValues[field.key] = Boolean(field.default);
            else if (field.type === 'pill-choice' || field.type === 'pill-group') {
                _settingsValues[field.key] = (field.default !== undefined) ? field.default : (field.options && field.options[0] && field.options[0].value);
            } else _settingsValues[field.key] = field.default || 0;
        });

        injectStyles();
        injectPersistentHeader();

        _overlayEl = el('agp-shell-overlay') || document.body.appendChild((function () {
            var d = document.createElement('div');
            d.id = 'agp-shell-overlay';
            d.innerHTML = '<div id="agp-shell-box"></div>';
            return d;
        }()));

        renderSettingsScreen();

        AGP.events.on('stream:statusChanged', function (payload) {
            if (payload.platform !== 'tiktok') return;

            // Ignore connection status changes entirely once the round has
            // started: a "connected" event can legitimately re-fire mid-match
            // (TikTok auto-reconnect, or our own WebSocket reconnecting to the
            // backend) — reacting to it would replace whatever screen is open
            // (e.g. settings, opened to add a player) with the initial lobby
            // screen, and pressing its "start round" button again would reset
            // the whole match.
            if (_roundStarted) {
                AGP.log('Game Shell: ignoring stream:statusChanged("' + payload.status + '") — round already started.');
                return;
            }

            if (payload.status === 'connecting') renderConnectingScreen('جارِ الاتصال بالبث...');
            else if (payload.status === 'connected') renderLobbyScreen();
            // payload.message = سبب منع من الخادم (مثلاً حساب تيك توك غير
            // مربوط) — نفس بادئة "تعذّر" اللي تعتمد عليها الألعاب لتمييز الخطأ.
            else if (payload.status === 'error') renderConnectingScreen('تعذّر الاتصال — ' + (payload.message || 'تحقّق من اليوزرنيم وحاول مرة أخرى.'));
        });

        AGP.events.on('player:joined', function () {
            renderLobbyPlayerList();
            renderSettingsPlayerList();
            renderMiniLobbyList();
        });
        AGP.events.on('player:removed', function () {
            renderLobbyPlayerList();
            renderSettingsPlayerList();
            renderMiniLobbyList();
        });
    }

    AGP.gameShell = {
        init: init,
        getSettings: function () { return Object.assign({}, _settingsValues); },

        /** إعدادات init() (قراءة فقط) — «التحكم عن بعد» (js/agp-remote-control.js)
         * يقرأ منها settingsFields ويطلّعها بجوال المتحكم. */
        getConfig: function () { return _config; },

        /** Lets a game update a setting from outside this file (e.g. after a
         * modal-trigger field's custom modal), re-rendering settings to match. */
        setSetting: function (key, value) {
            _settingsValues[key] = value;
            if (_overlayEl && _overlayEl.style.display !== 'none') {
                renderSettingsScreen(_lastIsReopened);
            }
        },

        /** Called by the game on match end/reset so the toggle button
         * doesn't stay stuck showing "stop" once auto-play has actually stopped. */
        setMidMatchToggleActive: function (active) {
            _midMatchToggleActive = Boolean(active);
            if (_overlayEl && _overlayEl.style.display !== 'none' && _lastIsReopened) {
                renderSettingsScreen(_lastIsReopened);
            }
        }
    };

}(window.AymanGamesPlatform));

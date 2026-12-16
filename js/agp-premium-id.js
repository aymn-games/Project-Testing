/**
 * ألعاب أيمن — شكل الآيدي المميز (window.AGPPremiumId).
 *
 * الآيدي العادي 8 خانات. أي آيدي من 1 لين 5 خانات (بدون صفر بالبداية) هو
 * آيدي مميز انشرى بكود (backend/premium-id/premium-id-service.js)، وفئته =
 * عدد خاناته. الشكل يُحسب من الرقم نفسه، فما يحتاج أي بيانات إضافية:
 *
 *   AGPPremiumId.tierOf('42')          → 2   (null للآيدي العادي)
 *   AGPPremiumId.info(2)               → { tier, key, name, title, min, max }
 *   AGPPremiumId.decorate(el, id)      → يضيف شكل الفئة لعنصر موجود (زر/سبان)
 *   AGPPremiumId.badge(id, {label})    → عنصر جاهز: أيقونة + #الرقم (+ اسم الفئة)
 *
 * الـCSS (وخط Readex Pro) ينحقن مرة وحدة تلقائياً. يحترم prefers-reduced-motion.
 */
(function () {
  'use strict';
  if (window.AGPPremiumId) return;

  var TIERS = {
    1: { tier: 1, key: 'single', name: 'فردي', title: 'أسطوري', min: 1, max: 9 },
    2: { tier: 2, key: 'double', name: 'ثنائي', title: 'ملكي', min: 10, max: 99 },
    3: { tier: 3, key: 'triple', name: 'ثلاثي', title: 'ماسي', min: 100, max: 999 },
    4: { tier: 4, key: 'quad', name: 'رباعي', title: 'زمردي', min: 1000, max: 9999 },
    5: { tier: 5, key: 'penta', name: 'خماسي', title: 'فضي', min: 10000, max: 99999 }
  };

  // شكل «الشارة السميكة» (اختيار صاحب المنصة): زوايا مدوّرة خفيف، حافة مصمتة تحت
  // تعطي سماكة. كل الفئات بنفس اللون الرمادي، والتمييز بالبريق والحركة بس (الأندر أقوى):
  //   ref انعكاس ثابت، shine قوة الوميض، cycle كل كم يمر، gleam نوعه (مرتين/مرة/بدون)،
  //   aura هالة ضوء تنبض حول الشارة (فردي وثنائي).
  // --pid-a و--pid-glow تستخدمها لوحة الفئة بصفحة الاسترداد (css/agp-site.css).
  var TONES = {
    1: { t1: '#dcdfe5', t2: '#adb2bc', t3: '#7d8391', edge: '#4c515d', ink: '#191c23', ref: .7, shine: 1, cycle: '3.2s', gleam: 'agp-pid-gleam2', aura: '10px', glow: 'rgba(225,230,240,.5)' },
    2: { t1: '#dcdfe5', t2: '#adb2bc', t3: '#7d8391', edge: '#4c515d', ink: '#191c23', ref: .6, shine: .9, cycle: '3.6s', gleam: 'agp-pid-gleam', aura: '6px', glow: 'rgba(215,220,232,.42)' },
    3: { t1: '#dcdfe5', t2: '#adb2bc', t3: '#7d8391', edge: '#4c515d', ink: '#191c23', ref: .5, shine: .75, cycle: '5s', gleam: 'agp-pid-gleam', aura: '0px', glow: 'rgba(205,210,222,.36)' },
    4: { t1: '#dcdfe5', t2: '#adb2bc', t3: '#7d8391', edge: '#4c515d', ink: '#191c23', ref: .4, shine: .5, cycle: '8s', gleam: 'agp-pid-gleam', aura: '0px', glow: 'rgba(195,200,214,.3)' },
    5: { t1: '#dcdfe5', t2: '#adb2bc', t3: '#7d8391', edge: '#4c515d', ink: '#191c23', ref: .34, shine: 0, cycle: '1s', gleam: 'none', aura: '0px', glow: 'rgba(190,195,208,.26)' }
  };
  var FONT = "'Readex Pro','Tajawal',system-ui,sans-serif";

  var CSS = [
    '.agp-pid{position:relative;display:inline-flex;align-items:center;gap:8px;padding:4px 12px 3px;margin-bottom:3px;border:0;border-radius:7px;',
    'font-family:' + FONT + ';font-weight:700;letter-spacing:.01em;line-height:1.35;font-variant-numeric:tabular-nums;color:var(--pid-ink);direction:ltr;unicode-bidi:isolate;overflow:hidden;isolation:isolate;',
    'background:linear-gradient(180deg,var(--pid-t1) 0%,var(--pid-t2) 48%,var(--pid-t3) 100%);',
    'box-shadow:inset 0 1.5px 0 rgba(255,255,255,.7),inset 0 -1px 0 rgba(0,0,0,.08),0 3px 0 var(--pid-edge),0 6px 10px -4px rgba(0,0,0,.55)}',
    '.agp-pid>span,.agp-pid .agp-pid-num{color:var(--pid-ink);text-shadow:0 1px 0 rgba(255,255,255,.45)}',
    '.agp-pid svg{color:var(--pid-ink)}',
    // اللمعان الواقعي (نفس الشكل، البريق بس):
    // ١) انعكاس ثابت: ضوء منحني على النص الفوقي مثل سطح المينا اللامع.
    // ٢) وميض متحرك: شريط ضوء ناعم يمر على السطح (mix-blend screen مثل انعكاس الضوء على الكروم)
    //    ووسطه خط لمعة حاد خفيف — أقوى وأكثر تكراراً للأندر (--pid-shine و--pid-cycle).
    '.agp-pid::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;border-radius:inherit;',
    'background:radial-gradient(150% 95% at 50% -38%,rgba(255,255,255,var(--pid-ref)) 0%,rgba(255,255,255,calc(var(--pid-ref) * .35)) 60%,rgba(255,255,255,0) 61.5%)}',
    '.agp-pid::after{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;mix-blend-mode:screen;',
    'background:linear-gradient(105deg,rgba(255,255,255,0) 30%,rgba(255,255,255,calc(var(--pid-shine) * .55)) 44%,rgba(255,255,255,var(--pid-shine)) 49.5%,rgba(255,255,255,1) 50%,rgba(255,255,255,var(--pid-shine)) 50.5%,rgba(255,255,255,calc(var(--pid-shine) * .55)) 56%,rgba(255,255,255,0) 70%) no-repeat;',
    'background-size:300% 100%;background-position:150% 0;animation:var(--pid-gleam) var(--pid-cycle) cubic-bezier(.45,0,.2,1) infinite}',
    // هالة تنبض حول الفردي والثنائي (drop-shadow ما يغيّر الشكل ولا السماكة)
    '.agp-pid-t1,.agp-pid-t2{animation:agp-pid-aura var(--pid-cycle) ease-in-out infinite}',
    '.agp-pid-tag{font-size:.62em;font-weight:600;color:var(--pid-edge);text-shadow:none;direction:rtl}',
    '.agp-pid-lg{font-size:1.55em;padding:7px 18px 6px;gap:12px;border-radius:9px;margin-bottom:5px;box-shadow:inset 0 2px 0 rgba(255,255,255,.7),inset 0 -1px 0 rgba(0,0,0,.08),0 5px 0 var(--pid-edge),0 9px 14px -4px rgba(0,0,0,.55)}',
    '@keyframes agp-pid-gleam{0%{background-position:150% 0}32%,100%{background-position:-50% 0}}',
    // الفردي: وميضين ورا بعض ثم وقفة
    '@keyframes agp-pid-gleam2{0%{background-position:150% 0}24%{background-position:-50% 0}24.1%{background-position:150% 0}48%,100%{background-position:-50% 0}}',
    '@keyframes agp-pid-aura{0%,100%{filter:drop-shadow(0 0 0 rgba(255,255,255,0))}50%{filter:drop-shadow(0 0 var(--pid-aura) rgba(235,240,255,.6))}}',
    '@media (prefers-reduced-motion:reduce){.agp-pid::after{animation:none;opacity:0}.agp-pid-t1,.agp-pid-t2{animation:none}}'
  ].join('') + Object.keys(TONES).map(function (t) {
    var c = TONES[t];
    return '.agp-pid-t' + t + '{--pid-t1:' + c.t1 + ';--pid-t2:' + c.t2 + ';--pid-t3:' + c.t3 + ';--pid-edge:' + c.edge + ';--pid-ink:' + c.ink +
      ';--pid-ref:' + c.ref + ';--pid-shine:' + c.shine + ';--pid-cycle:' + c.cycle + ';--pid-gleam:' + c.gleam + ';--pid-aura:' + c.aura + ';--pid-a:' + c.t3 + ';--pid-glow:' + c.glow + '}';
  }).join('');

  function injectCss() {
    if (document.getElementById('agp-pid-css')) return;
    // خط الأرقام: Readex Pro (نفس خطوط الموقع) — يُحمَّل لو الصفحة ما حمّلته
    if (!document.getElementById('agp-pid-font')) {
      var ln = document.createElement('link');
      ln.id = 'agp-pid-font'; ln.rel = 'stylesheet';
      ln.href = 'https://fonts.googleapis.com/css2?family=Readex+Pro:wght@600;700&display=swap';
      (document.head || document.documentElement).appendChild(ln);
    }
    var st = document.createElement('style');
    st.id = 'agp-pid-css';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  function tierOf(id) {
    var s = String(id == null ? '' : id);
    return /^[1-9][0-9]{0,4}$/.test(s) ? s.length : null;
  }
  function info(tier) { return TIERS[tier] || null; }

  /** يضيف شكل الفئة لعنصر موجود. يرجع الفئة أو null (ما يغيّر شي للآيدي العادي). */
  function decorate(el, id) {
    var t = tierOf(id);
    if (!el || !t) return null;
    injectCss();
    el.classList.add('agp-pid', 'agp-pid-t' + t);
    el.setAttribute('data-pid-tier', TIERS[t].key);
    if (!el.title || /الـID/.test(el.title)) el.title = 'آيدي مميز ' + TIERS[t].name + ' — ' + TIERS[t].title;
    return t;
  }

  /** عنصر جاهز للآيدي. opts.label = يعرض اسم الفئة جنبه، opts.large = حجم كبير. */
  function badge(id, opts) {
    opts = opts || {};
    var el = document.createElement('span');
    var num = document.createElement('span');
    num.className = 'agp-pid-num';
    num.textContent = '#' + id;
    el.appendChild(num);
    var t = decorate(el, id);
    if (t && opts.label) {
      var tag = document.createElement('span');
      tag.className = 'agp-pid-tag';
      tag.textContent = TIERS[t].name;
      el.appendChild(tag);
    }
    if (opts.large) el.classList.add('agp-pid-lg');
    return el;
  }

  window.AGPPremiumId = { TIERS: TIERS, tierOf: tierOf, info: info, decorate: decorate, badge: badge, injectCss: injectCss };
})();

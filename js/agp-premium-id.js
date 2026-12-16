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
  // تعطي سماكة، كل فئة لون واحد بدرجاته (t1 أفتح ← t3 أغمق، edge الحافة، ink الرقم).
  // تمييز الخلفية للفئات النادرة بنسب: نقشة خطوط مائلة (pat) فردي 100% ← ثنائي 66% ←
  // ثلاثي 33% ← الرباعي والخماسي بدون. والبريق نجوم صغيرة تلمع على الزوايا (أكثر للأندر).
  // --pid-a و--pid-glow تستخدمها لوحة الفئة بصفحة الاسترداد (css/agp-site.css).
  var TONES = {
    1: { t1: '#fff0c2', t2: '#f5cf6a', t3: '#e0a73a', edge: '#a8701f', ink: '#5a3608', pat: .30, shine: .55, glow: 'rgba(240,190,80,.45)' },
    2: { t1: '#ffdce5', t2: '#f2a9bc', t3: '#dc7f98', edge: '#a85171', ink: '#631f39', pat: .20, shine: .45, glow: 'rgba(230,130,160,.4)' },
    3: { t1: '#e9e0ff', t2: '#c6b2f3', t3: '#a28ae0', edge: '#6f58b0', ink: '#33246e', pat: .10, shine: .35, glow: 'rgba(160,135,225,.38)' },
    4: { t1: '#d8f3e6', t2: '#a6dfc4', t3: '#78c3a0', edge: '#4a8f72', ink: '#1b4f3b', pat: 0, shine: .25, glow: 'rgba(110,195,155,.32)' },
    5: { t1: '#f2f4f9', t2: '#dbe0ec', t3: '#bcc3d6', edge: '#858ea7', ink: '#343a4f', pat: 0, shine: .2, glow: 'rgba(190,198,220,.3)' }
  };
  var FONT = "'Readex Pro','Tajawal',system-ui,sans-serif";

  // نجمة بريق رباعية بيضاء
  var STAR = 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#fff" d="M12 0C13 8 16 11 24 12C16 13 13 16 12 24C11 16 8 13 0 12C8 11 11 8 12 0Z"/></svg>') + '")';
  function stars(list) { // [[x%, y%, حجم em], ...]
    return 'background:' + list.map(function () { return STAR + ' no-repeat'; }).join(',') + ';background-position:' +
      list.map(function (p) { return p[0] + '% ' + p[1] + '%'; }).join(',') + ';background-size:' + list.map(function (p) { return p[2] + 'em ' + p[2] + 'em'; }).join(',');
  }

  var CSS = [
    '.agp-pid{position:relative;display:inline-flex;align-items:center;gap:8px;padding:4px 12px 3px;margin-bottom:3px;border:0;border-radius:7px;',
    'font-family:' + FONT + ';font-weight:700;letter-spacing:.01em;line-height:1.35;font-variant-numeric:tabular-nums;color:var(--pid-ink);direction:ltr;unicode-bidi:isolate;overflow:hidden;isolation:isolate;',
    'background:repeating-linear-gradient(135deg,rgba(255,255,255,var(--pid-pat)) 0 2px,transparent 2px 7px),linear-gradient(180deg,var(--pid-t1) 0%,var(--pid-t2) 48%,var(--pid-t3) 100%);',
    'box-shadow:inset 0 1.5px 0 rgba(255,255,255,.7),inset 0 -1px 0 rgba(0,0,0,.08),0 3px 0 var(--pid-edge),0 6px 10px -4px rgba(0,0,0,.55)}',
    '.agp-pid>span,.agp-pid .agp-pid-num{color:var(--pid-ink);text-shadow:0 1px 0 rgba(255,255,255,.45)}',
    '.agp-pid svg{color:var(--pid-ink)}',
    // البريق: نجوم صغيرة تلمع وتطفي على زوايا الشارة — فردي 3، ثنائي 2، ثلاثي 1، رباعي وخماسي 1 أخف
    '.agp-pid::before,.agp-pid-t1::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:1;opacity:0;filter:drop-shadow(0 0 2px rgba(255,255,255,.9));animation:agp-pid-twinkle 3.6s ease-in-out infinite}',
    '.agp-pid-t1::before{' + stars([[4, 10, .62], [96, 90, .48]]) + '}',
    '.agp-pid-t1::after{' + stars([[70, 6, .5]]) + ';animation-delay:1.8s}',
    '.agp-pid-t2::before{' + stars([[4, 10, .55], [96, 90, .42]]) + ';animation-duration:4.2s}',
    '.agp-pid-t3::before{' + stars([[4, 10, .5]]) + ';animation-duration:4.8s}',
    '.agp-pid-t4::before,.agp-pid-t5::before{' + stars([[4, 10, .42]]) + ';animation-duration:6s;filter:drop-shadow(0 0 1px rgba(255,255,255,.6))}',
    '.agp-pid-tag{font-size:.62em;font-weight:600;color:var(--pid-edge);text-shadow:none;direction:rtl}',
    '.agp-pid-lg{font-size:1.55em;padding:7px 18px 6px;gap:12px;border-radius:9px;margin-bottom:5px;box-shadow:inset 0 2px 0 rgba(255,255,255,.7),inset 0 -1px 0 rgba(0,0,0,.08),0 5px 0 var(--pid-edge),0 9px 14px -4px rgba(0,0,0,.55)}',
    '@keyframes agp-pid-twinkle{0%,50%,100%{opacity:0}66%{opacity:1}74%{opacity:.35}82%{opacity:.9}}',
    '@media (prefers-reduced-motion:reduce){.agp-pid::before,.agp-pid::after{animation:none;opacity:.85}}'
  ].join('') + Object.keys(TONES).map(function (t) {
    var c = TONES[t];
    return '.agp-pid-t' + t + '{--pid-t1:' + c.t1 + ';--pid-t2:' + c.t2 + ';--pid-t3:' + c.t3 + ';--pid-edge:' + c.edge + ';--pid-ink:' + c.ink +
      ';--pid-pat:' + c.pat + ';--pid-shine:' + c.shine + ';--pid-a:' + c.t3 + ';--pid-glow:' + c.glow + '}';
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

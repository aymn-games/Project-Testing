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
 * الـCSS ينحقن مرة وحدة تلقائياً. يحترم prefers-reduced-motion.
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

  // أيقونة لكل فئة (mask SVG): تاج، ماسة مزدوجة، جوهرة، نجمة، شارة
  function svg(path) { return 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="' + path + '"/></svg>') + '")'; }
  var ICONS = {
    1: svg('M3 8l4.5 3.5L12 4l4.5 7.5L21 8l-2 11H5L3 8zm2.6 12.5h12.8V22H5.6z'),
    2: svg('M6 3h12l4 6-10 13L2 9l4-6zm1.1 2L4.6 9h4.2l1.6-4H7.1zm6.5 0l1.6 4h4.2l-2.5-4h-3.3zM9 9h6l-1.6-4h-2.8L9 9z'),
    3: svg('M12 2l7 7-7 13L5 9l7-7zm0 3.2L8.2 9h7.6L12 5.2z'),
    4: svg('M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 21l1.6-7L2 9.2l7.1-.6L12 2z'),
    5: svg('M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5l8-3z')
  };

  var CSS = [
    '.agp-pid{--pid-a:#f5c542;--pid-b:#ff9f1c;--pid-c:#fff3b0;--pid-bg1:#9a6400;--pid-bg2:#3f2700;--pid-glow:rgba(245,197,66,.55);position:relative;display:inline-flex;align-items:center;gap:6px;',
    // حواف مستقيمة (زوايا حادة) + إطار سميك + خلفية مصمتة بلون الفئة
    'padding:4px 11px 4px 10px;border-radius:2px;border:2px solid var(--pid-a);',
    'background:linear-gradient(180deg,var(--pid-bg1),var(--pid-bg2));',
    'box-shadow:inset 0 1px 0 rgba(255,255,255,.28),inset 0 -2px 0 rgba(0,0,0,.35),0 0 12px var(--pid-glow);overflow:hidden;isolation:isolate;font-weight:800;letter-spacing:.03em;direction:ltr;unicode-bidi:isolate}',
    '.agp-pid>span,.agp-pid .agp-pid-num{color:var(--pid-c);text-shadow:0 1px 0 rgba(0,0,0,.55),0 0 8px var(--pid-glow)}',
    '.agp-pid::before{content:"";flex:0 0 auto;width:1.05em;height:1.05em;background:linear-gradient(180deg,#fff,var(--pid-a));-webkit-mask:var(--pid-ic) center/contain no-repeat;mask:var(--pid-ic) center/contain no-repeat;filter:drop-shadow(0 0 4px var(--pid-glow))}',
    '.agp-pid::after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(110deg,transparent 30%,rgba(255,255,255,.28) 48%,transparent 66%);transform:translateX(-120%);animation:agp-pid-shine 3.2s ease-in-out infinite}',
    '.agp-pid svg{color:var(--pid-a)}',
    '.agp-pid-t1{--pid-a:#ffd34d;--pid-b:#ff8a00;--pid-c:#fff3c4;--pid-bg1:#9a6400;--pid-bg2:#3f2700;--pid-glow:rgba(255,196,0,.6)}',
    '.agp-pid.agp-pid-t1{animation:agp-pid-pulse 2.4s ease-in-out infinite}',
    '.agp-pid-t2{--pid-a:#ff4f7b;--pid-b:#b620e0;--pid-c:#ffe0ec;--pid-bg1:#9a1758;--pid-bg2:#3b0a30;--pid-glow:rgba(255,64,128,.5)}',
    '.agp-pid-t3{--pid-a:#4fd8ff;--pid-b:#3a6bff;--pid-c:#e4f8ff;--pid-bg1:#0f5a9e;--pid-bg2:#082342;--pid-glow:rgba(64,190,255,.5)}',
    '.agp-pid-t4{--pid-a:#3ef0a0;--pid-b:#0f9f6e;--pid-c:#dcffee;--pid-bg1:#0c7a50;--pid-bg2:#053221;--pid-glow:rgba(40,220,140,.42)}',
    '.agp-pid-t5{--pid-a:#dfe4ff;--pid-b:#9aa3c7;--pid-c:#ffffff;--pid-bg1:#5d6487;--pid-bg2:#252937;--pid-glow:rgba(200,210,255,.35)}',
    '.agp-pid.agp-pid-t2::after,.agp-pid.agp-pid-t3::after{animation-duration:4s}.agp-pid.agp-pid-t4::after{animation-duration:5s}.agp-pid.agp-pid-t5::after{animation-duration:6s}',
    '.agp-pid-tag{font-size:.78em;font-weight:600;opacity:.9;padding-inline-start:6px;margin-inline-start:2px;border-inline-start:2px solid var(--pid-a);direction:rtl}',
    '.agp-pid-lg{font-size:1.6em;padding:8px 20px 8px 16px;gap:10px;border-width:3px}',
    '@keyframes agp-pid-shine{0%,55%{transform:translateX(-120%)}100%{transform:translateX(120%)}}',
    '@keyframes agp-pid-pulse{0%,100%{box-shadow:inset 0 1px 0 rgba(255,255,255,.28),inset 0 -2px 0 rgba(0,0,0,.35),0 0 10px var(--pid-glow)}50%{box-shadow:inset 0 1px 0 rgba(255,255,255,.28),inset 0 -2px 0 rgba(0,0,0,.35),0 0 22px var(--pid-glow)}}',
    '@media (prefers-reduced-motion:reduce){.agp-pid,.agp-pid::after{animation:none}}'
  ].join('');

  function injectCss() {
    if (document.getElementById('agp-pid-css')) return;
    var st = document.createElement('style');
    st.id = 'agp-pid-css';
    st.textContent = CSS + Object.keys(ICONS).map(function (t) { return '.agp-pid-t' + t + '{--pid-ic:' + ICONS[t] + '}'; }).join('');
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

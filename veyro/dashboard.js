/* ==========================================================================
   Veyro — لوحة التحكم الجديدة (منطق الواجهة)
   - راوتر بسيط على ?view= (pushState + popstate) مع حارس الاشتراك (requiresPlan)
   - مكونات مشتركة (القسم 13.0 بالمواصفات): PageHeader, SourceLinkRow, AlertStyleForm,
     PositionControls, RoleChoices, DesignPickerModal, SubTabs, DesktopOnlyNotice, SaveFooter, EmptyState
   - كل البيانات حالياً تجريبية ومحفوظة بالمتصفح (localStorage) — ما فيه اتصال بسيرفر فيرو للحين.
     أي صفحة نربطها بالسيرفر لاحقاً: نبدّل قراءة/حفظ state الخاص فيها بطلبات API.
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------------------------------------------------------------- */
  /* الحالة والتخزين                                                         */
  /* ---------------------------------------------------------------------- */
  var STORE_KEY = 'veyro.dash.state';
  var PREFS_KEY = 'veyro.dash.prefs';
  var DAY = 86400000;

  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v && typeof v === 'object' ? v : fallback; } catch (e) { return fallback; }
  }
  function persist() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }
  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ }
  }

  var defaults = {
    user: { name: 'أيمن', email: 'demo@veyro.app', role: 'صانع محتوى', plan: 'trial', expiresAt: Date.now() + 5 * DAY + 4 * 3600000 },
    tiktok: { username: '', connected: false },
    kick: { linked: false },
    stats: { shares: 0, coins: 0, follows: 0, likes: 0, comments: 0, events: 0 },
    history: [],            // [{t, type, name, value}]
    supporters: {},         // name -> coins
    tickets: [
      { id: 1042, title: 'الأليرت ما يظهر في OBS', type: 'مشكلة تقنية', status: 'waiting', updated: Date.now() - 2 * 3600000, unread: true },
      { id: 1031, title: 'استفسار عن الباقة البلاتينية', type: 'الاشتراكات', status: 'solved', updated: Date.now() - 3 * DAY, unread: false }
    ],
    actions: [],
    library: [],
    forms: {},
    music: { queue: [], current: null, pos: 0, playing: false },
    subathon: { remaining: 3 * 3600, running: false, startedAt: null },
    poll: { status: 'idle', question: '', options: ['', ''] },
    scene: { res: 'h', items: [
      { id: 'a1', type: 'تصنيف المتفاعلين', x: 3, y: 6, w: 22, h: 44 },
      { id: 'a2', type: 'الأهداف', x: 30, y: 4, w: 40, h: 12 },
      { id: 'a3', type: 'التعليقات', x: 72, y: 40, w: 25, h: 55 }
    ] },
    sel: { goalDesign: 0, badgeDesign: 0, socialAnim: 0 }
  };
  var state = load(STORE_KEY, null) || JSON.parse(JSON.stringify(defaults));
  Object.keys(defaults).forEach(function (k) { if (state[k] === undefined) state[k] = JSON.parse(JSON.stringify(defaults[k])); });
  var prefs = load(PREFS_KEY, { theme: 'lavender', noMotion: false, noGlass: false });

  /* ---------------------------------------------------------------------- */
  /* أدوات صغيرة                                                             */
  /* ---------------------------------------------------------------------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return Number(n || 0).toLocaleString('en-US'); }
  function ago(t) {
    var s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 60) return 'الآن';
    if (s < 3600) return 'قبل ' + Math.round(s / 60) + ' د';
    if (s < 86400) return 'قبل ' + Math.round(s / 3600) + ' س';
    return 'قبل ' + Math.round(s / 86400) + ' يوم';
  }
  function initial(name) { return esc((String(name || '؟').trim()[0] || '؟').toUpperCase()); }
  function uid() { return Math.random().toString(36).slice(2, 9); }
  function isActive() { return state.user && state.user.expiresAt > Date.now(); }

  /* ---------------------------------------------------------------------- */
  /* الأيقونات (SVG خطية 24×24)                                               */
  /* ---------------------------------------------------------------------- */
  var P = {
    home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
    library: 'M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    store: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
    kick: 'M5 4h4v5h2V7h2V5h6v5h-2v2h-2v0h2v2h2v5h-6v-2h-2v-2H9v5H5z',
    actions: 'M13 2 4 14h7l-1 8 9-12h-7z',
    goals: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
    ranks: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3',
    music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
    games: 'M6 11h4M8 9v4M15 12h.01M18 10h.01M17.3 5H6.7a4 4 0 0 0-3.96 3.43l-.7 5.03A3 3 0 0 0 5 17c1 0 1.5-.5 2-1l1.4-1.4A2 2 0 0 1 9.8 14h4.4a2 2 0 0 1 1.4.6L17 16c.5.5 1 1 2 1a3 3 0 0 0 2.96-3.54l-.7-5.03A4 4 0 0 0 17.3 5z',
    subathon: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2 2M10 2h4',
    interactions: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01',
    badges: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.2 13.9 7 22l5-3 5 3-1.2-8.1',
    poll: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
    guardian: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4',
    chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
    bot: 'M12 8V4H8M4 8h16v12H4zM2 14h2M20 14h2M9 13v2M15 13v2',
    widgets: 'M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
    donationWidgets: 'M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z',
    streamlabs: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
    streamlabsDonations: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
    latest: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
    stats: 'M3 3v18h18M7 15l4-4 3 3 6-6',
    socialMedia: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
    tts: 'M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14',
    videoCutout: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12',
    scene: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
    orders: 'M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 10h20M6 15h4',
    guides: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
    support: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.9 4.9l4.3 4.3M14.8 14.8l4.3 4.3M14.8 9.2l4.3-4.3M4.9 19.1l4.3-4.3',
    world: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
    arena: 'M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M9.5 6.5 14 2h3v3l-4.5 4.5M5 14l4 4M3 21l2-2',
    repair: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
    search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
    motion: 'M5 12h4M3 7h6M5 17h4M13 5l6 7-6 7',
    glass: 'M12 2.7 4 7v10l8 4.3 8-4.3V7zM4 7l8 4.5L20 7M12 11.5V21',
    theme: 'M12 22a10 10 0 1 0 0-20zM12 2a10 10 0 0 1 0 20',
    play: 'M6 4l14 8-14 8z',
    pause: 'M7 4h4v16H7zM13 4h4v16h-4z',
    logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
    close: 'M18 6 6 18M6 6l12 12',
    menu: 'M3 6h18M3 12h18M3 18h18',
    settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
    power: 'M18.4 6.6a9 9 0 1 1-12.8 0M12 2v10',
    copy: 'M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
    external: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3',
    plus: 'M12 5v14M5 12h14',
    heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z',
    coin: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.8 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2',
    user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    share: 'M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13',
    send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
    sparkle: 'M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2z',
    lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
    download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
    trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
    up: 'M12 19V5M5 12l7-7 7 7',
    down: 'M12 5v14M19 12l-7 7-7-7',
    next: 'M5 4l10 8-10 8zM19 5v14',
    refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
    eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    desktop: 'M2 4h20v13H2zM8 21h8M12 17v4'
  };
  function icon(name, cls) {
    return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (cls ? ' class="' + cls + '"' : '') + '><path d="' + (P[name] || P.sparkle) + '"/></svg>';
  }

  /* ---------------------------------------------------------------------- */
  /* خريطة الصفحات (القائمة الجانبية بـ5 أقسام)                                */
  /* ---------------------------------------------------------------------- */
  var NAV = [
    { label: 'الاستوديو', items: ['home', 'library', 'store'] },
    { label: 'أدوات البث', items: ['kick', 'actions', 'goals', 'ranks', 'music', 'games', 'subathon'] },
    { label: 'المجتمع والتفاعل', items: ['interactions', 'badges', 'poll', 'guardian', 'chat', 'bot'] },
    { label: 'أدوات الاستوديو', items: ['widgets', 'donationWidgets', 'streamlabs', 'streamlabsDonations', 'latest', 'stats', 'socialMedia', 'tts', 'videoCutout', 'scene'] },
    { label: 'الحساب والمساعدة', items: ['orders', 'guides', 'support'] }
  ];
  var TITLES = {
    home: 'الرئيسية', library: 'مكتبتي', store: 'متجر الأليرتات',
    kick: 'قسم الكيك', actions: 'الإجراءات', goals: 'الأهداف', ranks: 'تصنيف المتفاعلين', music: 'مشغل الأغاني', games: 'ألعاب البث', subathon: 'السباثون',
    interactions: 'ستيكرات ورياكشنات', badges: 'الأوسمة وقاعة الشرف', poll: 'التصويت', guardian: 'حارس البث', chat: 'التعليقات', bot: 'بوت الشات',
    widgets: 'التركيبات', donationWidgets: 'ويدجت', streamlabs: 'ربط ستريم لابز', streamlabsDonations: 'دونيشن ستريم لابز', latest: 'آخر الأحداث', stats: 'إحصائيات البث', socialMedia: 'حسابات السوشل ميديا', tts: 'القارئ الصوتي', videoCutout: 'تفريغ الفيديوهات', scene: 'تجميع الروابط',
    orders: 'اشتراكاتي', guides: 'الشروحات', support: 'الدعم الفني'
  };
  var FREE_VIEWS = { home: 1, orders: 1, guides: 1, support: 1 };
  var VIEWS = {};   // key -> { render(params) => html, mount(root, params) }

  /* ---------------------------------------------------------------------- */
  /* المكونات المشتركة (13.0)                                                 */
  /* ---------------------------------------------------------------------- */
  var C = {
    pageHeader: function (o) {
      return '<header class="page-header"><div><span class="eyebrow">VEYRO / ' + esc(o.eyebrow) + '</span><h1>' + esc(o.title) + '</h1>' +
        (o.desc ? '<p>' + esc(o.desc) + '</p>' : '') + '</div>' + (o.action || '') + '</header>';
    },
    panel: function (title, body, o) {
      o = o || {};
      return '<section class="panel' + (o.cls ? ' ' + o.cls : '') + '"' + (o.attrs || '') + '>' +
        (title ? '<div class="panel-head"><div><h2>' + esc(title) + '</h2>' + (o.desc ? '<p>' + esc(o.desc) + '</p>' : '') + '</div>' + (o.action || '') + '</div>' : '') +
        body + '</section>';
    },
    empty: function (text) { return '<div class="empty">◌ ' + esc(text) + '</div>'; },
    field: function (label, inner, hint) {
      return '<label class="field"><span>' + esc(label) + '</span>' + inner + (hint ? '<small class="hint">' + esc(hint) + '</small>' : '') + '</label>';
    },
    input: function (name, value, attrs) { return '<input class="input" name="' + name + '" value="' + esc(value == null ? '' : value) + '"' + (attrs || '') + '>'; },
    textarea: function (name, value, attrs) { return '<textarea class="input" name="' + name + '"' + (attrs || '') + '>' + esc(value || '') + '</textarea>'; },
    select: function (name, options, value, attrs) {
      return '<select class="input" name="' + name + '"' + (attrs || '') + '>' + options.map(function (o) {
        var v = typeof o === 'string' ? o : o[0], l = typeof o === 'string' ? o : o[1];
        return '<option value="' + esc(v) + '"' + (String(v) === String(value) ? ' selected' : '') + '>' + esc(l) + '</option>';
      }).join('') + '</select>';
    },
    range: function (name, min, max, value, step, unit) {
      return '<span class="range-row"><input type="range" name="' + name + '" min="' + min + '" max="' + max + '" step="' + (step || 1) + '" value="' + value + '" data-out="' + (unit || '') + '"><output>' + value + (unit || '') + '</output></span>';
    },
    color: function (label, name, value) { return C.field(label, '<input type="color" name="' + name + '" value="' + value + '">'); },
    toggle: function (label, name, checked, desc) {
      return '<label class="row-field"><span class="lbl">' + esc(label) + (desc ? '<small>' + esc(desc) + '</small>' : '') + '</span>' +
        '<span class="switch"><input type="checkbox" name="' + name + '"' + (checked ? ' checked' : '') + '><i></i></span></label>';
    },
    check: function (label, name, checked) {
      return '<label class="chip"><input type="checkbox" name="' + name + '"' + (checked ? ' checked' : '') + '>' + esc(label) + '</label>';
    },
    sourceLink: function (label, key, size) {
      var url = location.origin + location.pathname.replace(/dashboard\.html$/, '') + 'screen.html?k=demo-' + key;
      return '<div class="source-link"><span class="lbl">' + esc(label || 'رابط المصدر') + '</span>' +
        '<div class="flex-row"><input class="input" readonly value="' + esc(url) + '" aria-label="' + esc(label || 'رابط المصدر') + '">' +
        '<button type="button" class="btn sm" data-copy="' + esc(url) + '">' + icon('copy') + 'نسخ</button>' +
        '<a class="btn sm ghost" href="' + esc(url) + '" target="_blank" rel="noopener">' + icon('external') + 'فتح</a></div>' +
        '<small>المقاس المقترح في OBS: ' + esc(size || '1920×1080') + '</small><small class="warn">⚠ لا تشارك الرابط علنًا، فيه مفتاح حسابك.</small></div>';
    },
    subTabs: function (tabs, active) {
      return '<nav class="tabs" role="tablist">' + tabs.map(function (t) {
        return '<button type="button" role="tab" data-tab="' + t[0] + '" class="' + (t[0] === active ? 'active' : '') + '" aria-selected="' + (t[0] === active) + '">' + esc(t[1]) + '</button>';
      }).join('') + '</nav>';
    },
    pane: function (key, active, html) { return '<div class="tab-pane" data-pane="' + key + '"' + (key === active ? '' : ' hidden') + '>' + html + '</div>'; },
    roleChoices: function (legend, name, selected) {
      selected = selected || ['all'];
      var roles = [['all', 'الجميع'], ['followers', 'المتابعون'], ['subs', 'المشتركون'], ['mods', 'المشرفون'], ['team', 'مستوى الفريق'], ['top3', 'أفضل 3 داعمين'], ['users', 'مستخدمون محددون'], ['owner', 'صاحب البث فقط']];
      return '<fieldset><legend>' + esc(legend) + '</legend><div class="chips">' + roles.map(function (r) {
        return '<label class="chip"><input type="checkbox" name="' + name + '_' + r[0] + '"' + (selected.indexOf(r[0]) > -1 ? ' checked' : '') + '>' + r[1] + '</label>';
      }).join('') + '</div><div class="grid g2">' +
        C.field('أسماء مسموحة (مفصولة بفاصلة)', C.input(name + '_names', '', ' placeholder="user1, user2"')) +
        C.field('الحد الأدنى لمستوى الفريق', C.input(name + '_team', 1, ' type="number" min="1" max="50"')) + '</div></fieldset>';
    },
    positionControls: function (p) {
      p = p || 'pos';
      var pos = [['tr', 'أعلى يمين'], ['tc', 'أعلى وسط'], ['tl', 'أعلى يسار'], ['mr', 'وسط يمين'], ['mc', 'الوسط'], ['ml', 'وسط يسار'], ['br', 'أسفل يمين'], ['bc', 'أسفل وسط'], ['bl', 'أسفل يسار']];
      return '<div class="grid g2">' + C.field('الموضع', C.select(p + '_at', pos, 'mc')) +
        C.field('العرض (px)', C.range(p + '_w', 100, 1920, 600, 10, 'px')) +
        C.field('الارتفاع (px)', C.range(p + '_h', 60, 1080, 300, 10, 'px')) +
        C.field('إزاحة أفقية', C.range(p + '_x', -500, 500, 0, 5, 'px')) +
        C.field('إزاحة رأسية', C.range(p + '_y', -500, 500, 0, 5, 'px')) + '</div>';
    },
    alertStyleForm: function (p, o) {
      o = o || {};
      var anims = ['ارتفاع ناعم', 'تقريب', 'انزلاق', 'دوران', 'تلاشي', 'بدون حركة'];
      var fonts = ['القاهرة', 'تجوّل', 'المراعي', 'ريم الكوفي', 'آميري', 'IBM Plex'];
      return '<div class="panel"><div class="panel-head"><div><h3>' + esc(o.title || 'شكل التنبيه') + '</h3><p>' + esc(o.desc || 'نص الرسالة يدعم المتغيرات {name} {amount} {gift}') + '</p></div></div>' +
        C.toggle('تفعيل هذا التنبيه', p + '_on', true) +
        '<div class="grid g2">' +
        C.field('مدة الظهور (ثوانٍ)', C.input(p + '_dur', 6, ' type="number" min="1" max="60"')) +
        C.field('تأخير الرسالة (ثوانٍ)', C.input(p + '_delay', 0, ' type="number" min="0" max="30"')) +
        C.field('الشكل', C.select(p + '_shape', ['بطاقة زجاجية', 'شريط', 'فقاعة', 'بدون خلفية'], 'بطاقة زجاجية')) +
        C.field('حركة الدخول', C.select(p + '_anim', anims, anims[0])) +
        '<div class="span-all">' + C.field('نص الرسالة', C.input(p + '_msg', o.msg || '{name} شكرًا على الدعم!', ' data-bind=".ad-msg"')) + '</div>' +
        C.field('الخط', C.select(p + '_font', fonts, fonts[0])) +
        C.field('شفافية الخلفية', C.range(p + '_bga', 0, 1, .55, .05)) +
        C.field('حجم الاسم', C.range(p + '_ns', 12, 96, 28, 1, 'px')) +
        C.field('حجم الرسالة', C.range(p + '_ms', 12, 96, 18, 1, 'px')) +
        '</div><div class="color-grid">' +
        C.color('الاسم', p + '_cn', '#cfc3dc') + C.color('الرسالة', p + '_cm', '#f3eff8') + C.color('التأثير', p + '_ce', '#a99bb8') + C.color('الخلفية', p + '_cb', '#14121a') +
        '</div>' + C.toggle('إظهار الاسم', p + '_showname', true) + C.toggle('إظهار صورة المشارك', p + '_showava', true) + '</div>' +
        '<div class="panel"><div class="panel-head"><div><h3>الوسائط والصوت</h3><p>الصيغ المدعومة: PNG, GIF, WEBP, MP4, WEBM — والصوت MP3, WAV, OGG.</p></div></div><div class="grid g2">' +
        C.field('ملف التنبيه (من المكتبة)', C.select(p + '_file', ['الافتراضي', 'نجوم لافندر', 'ستارة', 'وميض'].concat(state.library.map(function (l) { return l.name; })), 'الافتراضي')) +
        C.field('الصوت', C.select(p + '_snd', ['جرس ناعم', 'تصفيق', 'كريستال', 'بدون صوت'], 'جرس ناعم')) +
        C.field('رفع صورة/فيديو', '<input class="input" type="file" accept="image/*,video/mp4,video/webm">') +
        C.field('رفع صوت', '<input class="input" type="file" accept="audio/*">') + '</div></div>';
    },
    preview: function (o) {
      o = o || {};
      return '<aside class="preview"><div class="panel"><div class="panel-head"><div><h3>المعاينة المباشرة</h3><p>المقاس المقترح: ' + esc(o.size || '1920×1080') + '</p></div></div>' +
        '<div class="stage' + (o.tall ? ' tall' : '') + '">' + (o.inner || '<div class="alert-demo"><div class="ad-ava"></div><div class="ad-name">' + esc(state.user ? state.user.name : 'ضيف') + '</div><div class="ad-msg">' + esc(o.msg || '{name} شكرًا على الدعم!') + '</div></div>') + '</div>' +
        '<div class="row-btns"><button type="button" class="btn primary sm" data-preview-play>' + icon('play') + 'تشغيل المعاينة</button><button type="button" class="btn sm" data-preview-play data-sound>تجربة مع الصوت</button></div></div>' +
        (o.after || '') + '</aside>';
    },
    saveFooter: function (label, form) {
      return '<div class="save-footer"><span><i class="status-dot on"></i><span data-save-state>الإعدادات محفوظة</span></span><button type="button" class="btn primary" data-save="' + (form || '') + '">' + esc(label || 'حفظ') + '</button></div>';
    },
    desktopOnly: function (feature, desc) {
      return '<section class="panel access-locked"><div class="lock-ico">' + icon('desktop') + '</div><h2>' + esc(feature) + ' متاح على الكمبيوتر فقط</h2>' +
        '<p>' + esc(desc || 'هذي الميزة تشتغل من تطبيق فيرو لسطح المكتب لأنها تحتاج وصول مباشر لجهازك. حمّل التطبيق وسجّل دخولك بنفس الحساب.') + '</p>' +
        '<button type="button" class="btn primary lg" data-download>' + icon('download') + 'تحميل تطبيق فيرو</button><small style="font-size:10px;color:var(--muted-2)">يتطلب الإصدار 1.4.0 أو أحدث · Windows 64 بت</small></section>';
    },
    designButton: function (title, count) {
      return '<button type="button" class="btn" data-designs="' + esc(title) + '" data-count="' + (count || 12) + '">' + icon('sparkle') + 'تغيير التصميم</button>';
    }
  };

  /* ---------------------------------------------------------------------- */
  /* Toast + Modal                                                           */
  /* ---------------------------------------------------------------------- */
  var toastTimer;
  function toast(msg, ico) {
    var t = $('#toast');
    t.innerHTML = (ico ? icon(ico) : '') + '<span>' + esc(msg) + '</span>';
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  var modal = {
    el: null,
    open: function (o) {
      var d = this.el;
      d.className = o.size || '';
      d.innerHTML = '<div class="modal-head"><h2 id="modal-title">' + esc(o.title) + '</h2><button type="button" class="icon-btn" data-close aria-label="إغلاق">' + icon('close') + '</button></div>' +
        (o.desc ? '<p class="modal-desc">' + esc(o.desc) + '</p>' : '') + '<div class="modal-body">' + o.body + '</div>';
      if (!d.open) d.showModal();
      d.scrollTop = 0;
      if (o.mount) o.mount(d);
      var f = d.querySelector('input:not([type=hidden]):not([readonly]), select, textarea');
      if (f && !o.noFocus) f.focus();
    },
    close: function () { if (this.el.open) this.el.close(); }
  };

  function openDesignPicker(title, count, onPick) {
    var names = ['لافندر الزجاجي', 'نيون ناعم', 'ريشة اللانهاية', 'دخان', 'كريستال', 'شريط ذهبي', 'فقاعة', 'مدينة الليل', 'نجوم', 'حافة مشطوفة', 'هلال', 'موجة', 'كلاسيك', 'مينيمال', 'هولوغرام', 'غيمة', 'ورق', 'سحابة وردية', 'برق', 'زمرد', 'ليل'];
    var items = [];
    for (var i = 0; i < count; i++) items.push(names[i % names.length] + (i >= names.length ? ' ' + (Math.floor(i / names.length) + 1) : ''));
    modal.open({
      title: title || 'اختر التصميم', desc: 'اختر تصميمًا ويتطبّق على المعاينة فورًا. الشفاف يناسب البث فوق اللعب.',
      body: '<div class="design-grid">' + items.map(function (n, i) {
        return '<button type="button" class="design-card" data-pick="' + i + '"><div class="thumb">' + (i + 1) + '</div>' + (i < 3 ? '<span class="badge new">جديد</span>' : '') +
          '<b>' + esc(n) + '</b><small>' + (i % 3 ? 'بطبقة خلفية' : 'شفاف') + '</small></button>';
      }).join('') + '</div>',
      noFocus: true,
      mount: function (d) {
        d.addEventListener('click', function h(e) {
          var b = e.target.closest('[data-pick]');
          if (!b) return;
          d.removeEventListener('click', h);
          modal.close();
          toast('تم اختيار تصميم «' + items[+b.dataset.pick] + '»', 'sparkle');
          if (onPick) onPick(+b.dataset.pick, items[+b.dataset.pick]);
        });
      }
    });
  }

  /* ---------------------------------------------------------------------- */
  /* الراوتر                                                                 */
  /* ---------------------------------------------------------------------- */
  var current = { view: 'home', params: {} };
  function readRoute() {
    var q = new URLSearchParams(location.search);
    var v = q.get('view') || 'home';
    if (!TITLES[v]) v = 'home';
    var params = {};
    q.forEach(function (val, k) { if (k !== 'view') params[k] = val; });
    return { view: v, params: params };
  }
  function go(view, params, replace) {
    var q = new URLSearchParams();
    q.set('view', view);
    Object.keys(params || {}).forEach(function (k) { if (params[k] != null && params[k] !== '') q.set(k, params[k]); });
    var url = location.pathname + '?' + q.toString();
    try { history[replace ? 'replaceState' : 'pushState']({}, '', url); } catch (e) { /* file:// */ }
    render({ view: view, params: params || {} });
  }

  function render(route) {
    var changed = route.view !== current.view;
    current = route;
    var root = $('#content');
    var v = VIEWS[route.view];
    if (!FREE_VIEWS[route.view] && !isActive()) {
      root.innerHTML = renderLocked();
    } else {
      root.innerHTML = v.render(route.params) + '<footer class="site-foot">Veyro فيرو · شاشات البث وأدوات التفاعل من منظومة ألعاب أيمن</footer>';
      restoreForms(root, route.view);
      if (v.mount) v.mount(root, route.params);
    }
    root.classList.remove('enter'); void root.offsetWidth; root.classList.add('enter');
    document.title = 'Veyro — ' + TITLES[route.view];
    renderNav();
    renderTopbar();
    $('#layout').classList.remove('drawer-open');
    if (changed) { window.scrollTo(0, 0); }
  }

  function renderLocked() {
    return '<div class="panel access-locked"><div class="lock-ico">' + icon('lock') + '</div><h1>فعّل اشتراكك للمتابعة</h1>' +
      '<p>انتهت الفترة المتاحة لحسابك. إعداداتك محفوظة، وتعود الميزات والمصادر بعد التفعيل.</p>' +
      '<button type="button" class="btn primary lg" data-go="orders">اشتراكاتي · اختيار الباقة</button></div>';
  }

  /* حفظ واسترجاع أي نموذج بالصفحة تلقائياً (حسب name) */
  function collect(scope) {
    var out = {};
    $$('input[name], select[name], textarea[name]', scope).forEach(function (f) {
      if (f.type === 'file') return;
      out[f.name] = f.type === 'checkbox' ? f.checked : f.type === 'radio' ? (f.checked ? f.value : out[f.name]) : f.value;
      if (f.type === 'radio' && !f.checked && out[f.name] === undefined) delete out[f.name];
    });
    return out;
  }
  function restoreForms(root, view) {
    var saved = state.forms[view];
    if (!saved) return;
    $$('input[name], select[name], textarea[name]', root).forEach(function (f) {
      if (!(f.name in saved) || f.type === 'file') return;
      if (f.type === 'checkbox') f.checked = !!saved[f.name];
      else if (f.type === 'radio') f.checked = saved[f.name] === f.value;
      else f.value = saved[f.name];
      if (f.type === 'range') syncRange(f);
    });
  }
  function syncRange(r) {
    var o = r.nextElementSibling;
    if (o && o.tagName === 'OUTPUT') o.textContent = r.value + (r.dataset.out || '');
  }

  /* ---------------------------------------------------------------------- */
  /* القائمة الجانبية                                                         */
  /* ---------------------------------------------------------------------- */
  function renderNav() {
    var unread = state.tickets.filter(function (t) { return t.unread; }).length;
    $('#nav').innerHTML = NAV.map(function (sec) {
      return '<section class="nav-category"><h2>' + esc(sec.label) + '</h2>' + sec.items.map(function (k) {
        var on = current.view === k;
        return '<a href="?view=' + k + '" class="nav-btn' + (on ? ' active' : '') + '" data-view-link="' + k + '"' + (on ? ' aria-current="page"' : '') + '>' + icon(k) +
          '<span class="lbl">' + esc(TITLES[k]) + '</span>' + (k === 'support' && unread ? '<span class="nav-badge" aria-label="' + unread + ' غير مقروءة">' + unread + '</span>' : '') +
          (!FREE_VIEWS[k] && !isActive() ? icon('lock') : '') + '</a>';
      }).join('') + '</section>';
    }).join('');
    $('#nav-links').innerHTML =
      '<a class="btn ghost block" href="../games.html">' + icon('world') + 'عالم ألعاب أيمن</a>' +
      '<a class="btn ghost block" href="../discord-games.html">' + icon('arena') + 'ساحة اللعب</a>' +
      '<button type="button" class="btn block" data-go="support">' + icon('repair') + 'إصلاح المصادر</button>';
    $('#drawer-close').innerHTML = icon('close');
    var note = $('#account-note');
    note.innerHTML = isActive() ? '<b>إعداداتك محفوظة</b>كل تعديل يتحفظ لحسابك تلقائيًا.' : '<b>فعّل اشتراكك للمتابعة</b>إعداداتك محفوظة وترجع بعد التفعيل.';
  }

  /* ---------------------------------------------------------------------- */
  /* الشريط العلوي                                                           */
  /* ---------------------------------------------------------------------- */
  function renderTopbar() {
    var u = state.user, tt = state.tiktok;
    var bar = $('#topbar');
    var keepSearch = bar.querySelector('.search input');
    var q = keepSearch ? keepSearch.value : '';
    var hadFocus = keepSearch && document.activeElement === keepSearch;
    bar.innerHTML =
      '<div class="tb-tools">' +
        '<button type="button" class="icon-btn menu-btn" data-drawer aria-label="القائمة">' + icon('menu') + '</button>' +
        '<button type="button" class="icon-btn" data-pref="noMotion" aria-pressed="' + !prefs.noMotion + '" title="حركة الأزرار" aria-label="حركة الأزرار">' + icon('motion') + '</button>' +
        '<button type="button" class="icon-btn" data-pref="noGlass" aria-pressed="' + !prefs.noGlass + '" title="الشفافية" aria-label="الشفافية">' + icon('glass') + '</button>' +
        '<button type="button" class="icon-btn text" data-theme-modal title="الثيم">' + icon('theme') + '<span>الثيم</span></button>' +
        '<button type="button" class="icon-btn text" data-simulate title="محاكاة أحداث للاختبار">' + icon('play') + '<span>محاكاة</span></button>' +
      '</div>' +
      '<form class="search" role="search" autocomplete="off"><input type="search" name="q" placeholder="ابحث عن أداة، تصميم، أو إعداد…" aria-label="بحث في اللوحة" value="' + esc(q) + '"><kbd>/</kbd>' + icon('grid') + '<div class="search-results" hidden></div></form>' +
      '<div class="user-card"><span class="avatar">' + initial(u.name) + '</span><span class="who"><b>' + esc(u.name) + '</b><small>' + esc(u.role) + '</small></span>' +
        '<button type="button" class="icon-btn" data-logout title="تسجيل خروج" aria-label="تسجيل خروج">' + icon('logout') + '</button></div>' +
      '<div class="connbar">' +
        '<span class="crumb">فيرو ‹ <b>' + esc(TITLES[current.view]) + '</b></span>' +
        '<div class="conn-group tiktok"><i class="status-dot' + (tt.connected ? ' on' : '') + '"></i><span>TikTok · <span class="muted">' + (tt.connected ? 'متصل @' + esc(tt.username) : 'غير متصل') + '</span></span>' +
          '<button type="button" class="btn sm ghost" data-tiktok-link>ربط حساب TikTok</button>' +
          '<input name="tt_user" placeholder="يوزر البث" value="' + esc(tt.username) + '" aria-label="يوزر بث TikTok" dir="ltr">' +
          '<button type="button" class="btn sm" data-tiktok-connect>اتصال</button>' +
          '<button type="button" class="icon-btn" data-tiktok-power aria-pressed="' + tt.connected + '" title="تشغيل/إيقاف" aria-label="تشغيل أو إيقاف الاتصال" style="width:28px;height:28px">' + icon('power') + '</button></div>' +
        '<div class="conn-group"><i class="status-dot' + (state.kick.linked ? ' on' : '') + '"></i><b>Kick</b><span class="muted">' + (state.kick.linked ? 'مربوط' : 'غير مربوط') + '</span>' +
          '<button type="button" class="btn sm" data-kick-link>' + (state.kick.linked ? 'فك الربط' : 'ربط') + '</button>' +
          '<button type="button" class="icon-btn" data-go="kick" title="إعدادات Kick" aria-label="إعدادات Kick" style="width:28px;height:28px">' + icon('settings') + '</button></div>' +
      '</div>';
    if (hadFocus) { var i = bar.querySelector('.search input'); i.focus(); i.setSelectionRange(q.length, q.length); }
    renderCountdown();
  }

  function renderCountdown() {
    var el = $('#access-countdown');
    var left = state.user.expiresAt - Date.now();
    if (left <= 0) {
      el.className = 'expired';
      el.innerHTML = '<span>انتهت صلاحية الحساب</span><span class="bar"><i style="width:100%"></i></span><a href="?view=orders" data-view-link="orders">تجديد</a>';
    } else {
      var d = Math.floor(left / DAY), h = Math.floor((left % DAY) / 3600000);
      var total = state.user.plan === 'trial' ? 7 * DAY : 30 * DAY;
      el.className = '';
      el.innerHTML = '<span>' + (state.user.plan === 'trial' ? 'الفترة التجريبية' : 'اشتراكك') + ' · باقي ' + d + ' يوم و' + h + ' ساعة</span><span class="bar"><i style="width:' + Math.max(3, Math.min(100, left / total * 100)).toFixed(1) + '%"></i></span>';
    }
  }

  /* البحث الشامل: يفلتر الصفحات والشروحات ويقفز لها */
  function searchIndex() {
    var list = Object.keys(TITLES).map(function (k) { return { label: TITLES[k], hint: 'صفحة', view: k }; });
    GUIDES.forEach(function (g) { list.push({ label: g.title, hint: 'شرح', view: 'guides', params: { guide: g.slug } }); });
    [['التنبيهات', 'actions'], ['أليرت', 'store'], ['تصميم', 'store'], ['ثيم', 'theme'], ['OBS', 'scene'], ['رابط المصدر', 'scene'], ['تيك توك', 'home'], ['اشتراك', 'orders'], ['تذكرة', 'support'], ['شات', 'chat'], ['صوت', 'tts'], ['أغاني', 'music'], ['تايمر', 'subathon']]
      .forEach(function (a) { list.push({ label: a[0], hint: TITLES[a[1]] || 'الثيم', view: a[1] }); });
    return list;
  }
  function norm(s) { return String(s).toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ـ/g, ''); }
  function updateSearch(input) {
    var box = input.parentNode.querySelector('.search-results');
    var q = norm(input.value.trim());
    if (!q) { box.hidden = true; return; }
    var seen = {};
    var hits = searchIndex().filter(function (it) {
      var key = it.view + (it.params ? it.params.guide : '') + it.label;
      if (seen[key]) return false;
      seen[key] = 1;
      return norm(it.label).indexOf(q) > -1 || norm(it.hint).indexOf(q) > -1;
    }).slice(0, 8);
    box.innerHTML = hits.length ? hits.map(function (h, i) {
      return '<button type="button" class="' + (i === 0 ? 'on' : '') + '" data-hit=\'' + esc(JSON.stringify({ v: h.view, p: h.params || {} })) + '\'>' + icon(h.view === 'theme' ? 'theme' : h.view) + esc(h.label) + '<small>' + esc(h.hint) + '</small></button>';
    }).join('') : '<div class="none">ما فيه نتائج لـ«' + esc(input.value) + '»</div>';
    box.hidden = false;
  }
  function useHit(btn) {
    var d = JSON.parse(btn.getAttribute('data-hit'));
    var input = $('.search input');
    input.value = '';
    input.parentNode.querySelector('.search-results').hidden = true;
    if (d.v === 'theme') openThemeModal(); else go(d.v, d.p);
  }

  /* ---------------------------------------------------------------------- */
  /* المحاكاة: أحداث بث وهمية للاختبار                                        */
  /* ---------------------------------------------------------------------- */
  var NAMES = ['نوره', 'فهد', 'ريم', 'سلطان', 'لمى', 'عبدالله', 'جود', 'تركي', 'سارة', 'مشعل'];
  var GIFTS = [['وردة', 1], ['قلب', 5], ['نجمة', 10], ['تاج', 99], ['أسد', 299]];
  var simTimer = null;
  function simEvent(type) {
    var name = NAMES[Math.floor(Math.random() * NAMES.length)];
    var ev = { t: Date.now(), type: type, name: name, value: 1 };
    var s = state.stats;
    if (type === 'like') { ev.value = 5 + Math.floor(Math.random() * 40); s.likes += ev.value; }
    if (type === 'gift') { var g = GIFTS[Math.floor(Math.random() * GIFTS.length)]; ev.value = g[1]; ev.gift = g[0]; s.coins += g[1]; state.supporters[name] = (state.supporters[name] || 0) + g[1]; }
    if (type === 'follow') s.follows += 1;
    if (type === 'share') s.shares += 1;
    if (type === 'comment') { s.comments += 1; ev.text = ['هلا والله', 'أسطوري 🔥', 'كم الهدف؟', 'سلام عليكم'][Math.floor(Math.random() * 4)]; }
    s.events += 1;
    state.history.unshift(ev);
    if (state.history.length > 400) state.history.length = 400;
    persist();
    if (current.view === 'home' || current.view === 'latest') render(current);
  }
  function setAutoSim(on) {
    clearInterval(simTimer);
    simTimer = on ? setInterval(function () {
      var r = Math.random();
      simEvent(r < .45 ? 'like' : r < .65 ? 'comment' : r < .8 ? 'gift' : r < .92 ? 'follow' : 'share');
    }, 1600) : null;
  }
  function openSimulate() {
    modal.open({
      title: 'محاكاة الأحداث', size: 'sm', noFocus: true,
      desc: 'أحداث تجريبية تظهر باللوحة فقط (الإحصائيات، النشاط الأخير، الرسم البياني) — ما توصل لشاشات OBS.',
      body: '<div class="grid g2">' +
        [['like', 'heart', 'تكبيس لايكات'], ['gift', 'coin', 'دعم بهدية'], ['follow', 'user', 'متابعة جديدة'], ['comment', 'chat', 'تعليق'], ['share', 'share', 'مشاركة']].map(function (b) {
          return '<button type="button" class="btn" data-sim="' + b[0] + '">' + icon(b[1]) + b[2] + '</button>';
        }).join('') + '</div>' +
        C.toggle('بث تجريبي تلقائي', 'autosim', !!simTimer, 'يرسل حدث عشوائي كل ثانية ونص') +
        C.toggle('محاكاة انتهاء الاشتراك', 'expire', !isActive(), 'لتجربة شكل الصفحات المقفلة') +
        '<button type="button" class="btn danger" data-sim-reset>' + icon('trash') + 'تصفير بيانات المحاكاة</button>',
      mount: function (d) {
        d.querySelector('[name=autosim]').onchange = function () { setAutoSim(this.checked); toast(this.checked ? 'بدأ البث التجريبي' : 'توقف البث التجريبي'); };
        d.querySelector('[name=expire]').onchange = function () {
          state.user.expiresAt = this.checked ? Date.now() - 1000 : Date.now() + 5 * DAY;
          persist(); render(current);
        };
      }
    });
  }

  /* ---------------------------------------------------------------------- */
  /* الثيم                                                                   */
  /* ---------------------------------------------------------------------- */
  var THEMES = [
    ['lavender', 'لافندر دخاني', 'هوية فيرو الأساسية — داكن بلمسة لافندر', ['#14121a', '#42394f', '#6e617f', '#cfc3dc']],
    ['midnight', 'منتصف الليل', 'أغمق وأهدأ للبث الليلي', ['#07070b', '#2c2a3d', '#545072', '#d6d3f0']],
    ['light', 'فاتح', 'خلفية فاتحة للنهار', ['#f4f1f8', '#d9d0e4', '#8d7fa3', '#42394f']]
  ];
  function applyPrefs() {
    var r = document.documentElement;
    r.setAttribute('data-theme', prefs.theme || 'lavender');
    r.classList.toggle('no-motion', !!prefs.noMotion);
    r.classList.toggle('no-glass', !!prefs.noGlass);
  }
  function openThemeModal() {
    modal.open({
      title: 'ثيم لوحة التحكم', size: 'md', noFocus: true,
      desc: 'يُحفظ اختيارك لحسابك ويتطبّق فورًا. يغيّر مظهر لوحة التحكم فقط، وما يأثر على شاشات البث.',
      body: '<div class="radio-cards">' + THEMES.map(function (t) {
        return '<label class="radio-card' + (prefs.theme === t[0] ? ' active' : '') + '"><input type="radio" name="theme" value="' + t[0] + '"' + (prefs.theme === t[0] ? ' checked' : '') + '>' +
          '<span class="theme-swatch" style="background:' + t[3][0] + '">' + t[3].slice(1).map(function (c, i) { return '<i style="background:' + c + ';height:' + (40 + i * 20) + '%"></i>'; }).join('') + '</span>' +
          '<b>' + t[1] + '</b><small>' + t[2] + '</small></label>';
      }).join('') + '</div>',
      mount: function (d) {
        $$('input[name=theme]', d).forEach(function (r) {
          r.onchange = function () {
            prefs.theme = r.value; savePrefs(); applyPrefs();
            $$('.radio-card', d).forEach(function (c) { c.classList.toggle('active', c.contains(r)); });
            toast('تم تطبيق ثيم «' + THEMES.filter(function (t) { return t[0] === r.value; })[0][1] + '»', 'theme');
          };
        });
      }
    });
  }

  /* ====================================================================== */
  /* الصفحات                                                                */
  /* ====================================================================== */

  /* ---------- 4) الرئيسية ---------- */
  var chartWindow = 30;
  function sparkline(seed) {
    var pts = [], hist = state.history.slice(0, 40).reverse(), n = 16;
    for (var i = 0; i < n; i++) {
      var v = hist.length ? hist.filter(function (e, j) { return Math.floor(j / Math.max(1, hist.length / n)) === i && (seed === 'all' || e.type === seed); }).length : 0;
      pts.push(v);
    }
    var max = Math.max.apply(null, pts.concat([1]));
    return '<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke" points="' +
      pts.map(function (p, i) { return (i * 100 / (n - 1)).toFixed(1) + ',' + (27 - p / max * 22).toFixed(1); }).join(' ') + '"/></svg>';
  }
  function chartSvg() {
    var now = Date.now(), win = chartWindow * 60000, buckets = 20;
    var likes = new Array(buckets).fill(0), gifts = new Array(buckets).fill(0), total = 0;
    state.history.forEach(function (e) {
      var age = now - e.t;
      if (age > win) return;
      var b = buckets - 1 - Math.floor(age / (win / buckets));
      if (e.type === 'like') { likes[b]++; total++; }
      if (e.type === 'gift') { gifts[b]++; total++; }
    });
    var max = Math.max.apply(null, likes.concat(gifts, [1]));
    function line(arr) { return arr.map(function (v, i) { return (i * 600 / (buckets - 1)).toFixed(1) + ',' + (150 - v / max * 130).toFixed(1); }).join(' '); }
    var grid = [30, 70, 110, 150].map(function (y) { return '<line x1="0" x2="600" y1="' + y + '" y2="' + y + '" stroke="var(--line)" stroke-dasharray="3 4"/>'; }).join('');
    return {
      total: total,
      svg: '<svg viewBox="0 0 600 175" preserveAspectRatio="none" role="img" aria-label="رسم التفاعل">' + grid +
        '<polyline fill="none" stroke="var(--lav-l)" stroke-width="2" vector-effect="non-scaling-stroke" points="' + line(likes) + '"/>' +
        '<polyline fill="none" stroke="var(--warn)" stroke-width="2" vector-effect="non-scaling-stroke" points="' + line(gifts) + '"/>' +
        '<text x="596" y="170" font-size="10" fill="var(--muted-2)" text-anchor="end">' + chartWindow + ' دقيقة</text>' +
        '<text x="300" y="170" font-size="10" fill="var(--muted-2)" text-anchor="middle">' + (chartWindow / 2) + '</text>' +
        '<text x="4" y="170" font-size="10" fill="var(--muted-2)">الآن</text></svg>'
    };
  }
  VIEWS.home = {
    render: function () {
      var s = state.stats, u = state.user, tt = state.tiktok, ch = chartSvg();
      var tops = Object.keys(state.supporters).map(function (n) { return [n, state.supporters[n]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 5);
      var recent = state.history.slice(0, 6);
      var evLabel = { like: 'كبّس لايكات', gift: 'دعم بهدية', follow: 'تابعك', comment: 'علّق', share: 'شارك البث' };
      return '<section class="hero" aria-label="ترحيب">' +
          '<div class="hero-quote"><img src="brand/veyro-icon.png" alt=""><p>«البث الحلو ما يعتمد على المعدّات، يعتمد على إن جمهورك يحس إنه جزء منه.»</p><b>— فريق فيرو</b></div>' +
          '<div class="hero-art"><img src="brand/veyro-logo.webp" alt=""></div>' +
          '<div class="hero-text"><span class="hello">مرحبًا بك ' + esc(u.name) + ' 👋</span><h1>Veyro <span>Studio</span></h1>' +
            '<h2>شاشات البث وأدوات التفاعل في مكان واحد</h2><p>اربط بثك، اختر أدواتك، وانسخ رابط المصدر إلى OBS أو TikTok LIVE Studio.</p>' +
            '<div class="row-btns"><button type="button" class="btn primary lg" data-focus-conn>' + icon('play') + 'جهّز اتصال البث</button><button type="button" class="btn ghost lg" data-go="scene">← مصادر البث</button></div></div>' +
        '</section>' +
        '<section class="metrics" aria-label="الإحصائيات">' +
          [['share', 'إجمالي المشاركات', s.shares, 'share'], ['coin', 'إجمالي عملات الدعم', s.coins, 'gift'], ['user', 'إجمالي المتابعات', s.follows, 'follow'], ['heart', 'إجمالي الإعجابات', s.likes, 'like']].map(function (m) {
            return '<article class="metric glass"><div class="m-top"><span class="m-ico">' + icon(m[0]) + '</span><div><h3>' + m[1] + '</h3><div class="m-val">' + fmt(m[2]) + '</div><small>من سجل بثك الفعلي</small></div></div>' + sparkline(m[3]) + '</article>';
          }).join('') +
        '</section>' +
        '<section class="desktop-callout glass"><img src="brand/veyro-icon.png" alt=""><div><h2>تطبيق فيرو لسطح المكتب</h2><p>حارس البث، بوت الشات، دونيشن ستريم لابز، وتفريغ الفيديوهات تشتغل من التطبيق. نفس حسابك ونفس إعداداتك.</p></div>' +
          '<div class="dl-box"><button type="button" class="btn primary lg" data-download>' + icon('download') + 'تحميل التطبيق</button><small>Windows · 64 بت</small><small>الإصدار 1.4.0</small></div>' +
          '<details><summary>معلومات تنزيل التطبيق</summary><ul><li>يتطلب Windows 10 أو أحدث.</li><li>سجّل دخولك بنفس حساب فيرو وتنتقل إعداداتك تلقائيًا.</li><li>لو ظهر تحذير SmartScreen اختر «مزيد من المعلومات» ثم «تشغيل على أي حال».</li></ul></details></section>' +
        '<div class="middle-grid">' +
          C.panel('نظرة عامة على التفاعل', '<div class="chart-wrap">' + ch.svg + (ch.total ? '' : '<div class="empty">بانتظار أحداث بثك الفعلية</div>') + '</div>' +
            '<div class="legend"><span><i style="background:var(--lav-l)"></i>أحداث الإعجاب</span><span><i style="background:var(--warn)"></i>أحداث الدعم</span><span class="count">' + ch.total + ' حدث</span></div>',
            { action: '<div class="seg" role="tablist">' + [5, 15, 30].map(function (m) { return '<button type="button" data-window="' + m + '" class="' + (chartWindow === m ? 'active' : '') + '">' + m + ' دقيقة</button>'; }).join('') + '</div>' }) +
          C.panel('اتصال البث', '<div class="conn-banner"></div><div class="mini-stats">' +
              '<div class="mini-stat">' + icon('latest') + '<b>' + fmt(s.events) + '</b><small>حدث مستلم</small></div>' +
              '<div class="mini-stat">' + icon('heart') + '<b>' + fmt(s.likes) + '</b><small>إعجاب</small></div>' +
              '<div class="mini-stat">' + icon('chat') + '<b>' + fmt(s.comments) + '</b><small>تعليق</small></div></div>' +
              '<button type="button" class="btn block" data-focus-conn>' + icon('settings') + 'إدارة اتصال البث</button>',
            { action: '<span class="chip-status"><i class="status-dot' + (tt.connected ? ' on' : '') + '"></i>' + (tt.connected ? 'متصل' : 'غير متصل') + '</span>' }) +
        '</div>' +
        '<div class="bottom-grid">' +
          C.panel('أدوات سريعة', '<div class="quick-tools">' +
            '<button type="button" class="btn" data-go="scene">' + icon('scene') + 'تجميع مصادر البث</button>' +
            '<button type="button" class="btn" data-go="library">' + icon('library') + 'فتح مكتبتي</button>' +
            '<button type="button" class="btn" data-go="ranks">' + icon('ranks') + 'تصنيف المتفاعلين</button>' +
            '<button type="button" class="btn" data-go="goals">' + icon('goals') + 'إعداد الأهداف</button>' +
            '<a class="btn" href="../discord-games.html">' + icon('arena') + 'افتح ساحة الألعاب</a></div>', { cls: 'span-all' }) +
          C.panel('أعلى الداعمين', tops.length ? '<div class="list">' + tops.map(function (t, i) {
            return '<div class="list-item"><span class="avatar">' + initial(t[0]) + '</span><div><b>' + esc(t[0]) + '</b><br><small>المركز ' + (i + 1) + '</small></div><span class="end">' + fmt(t[1]) + ' 🪙</span></div>';
          }).join('') + '</div>' : C.empty('ما فيه داعمين للحين'), { action: '<button type="button" class="btn sm ghost" data-go="ranks">عرض الكل</button>' }) +
          C.panel('النشاط الأخير', recent.length ? '<div class="list">' + recent.map(function (e) {
            return '<div class="list-item"><span class="avatar">' + initial(e.name) + '</span><div><b>' + esc(e.name) + '</b> <small>' + evLabel[e.type] + (e.gift ? ' «' + esc(e.gift) + '»' : '') + (e.text ? ': ' + esc(e.text) : '') + '</small><br><small>' + ago(e.t) + '</small></div>' + (e.type === 'gift' ? '<span class="end">+' + e.value + '</span>' : '') + '</div>';
          }).join('') + '</div>' : C.empty('محاكاة الأحداث متاحة من الشريط العلوي'), { action: '<button type="button" class="btn sm ghost" data-go="latest">عرض الكل</button>' }) +
        '</div>';
    },
    mount: function (root) {
      $$('[data-window]', root).forEach(function (b) { b.onclick = function () { chartWindow = +b.dataset.window; render(current); }; });
    }
  };

  /* ---------- 6) اشتراكاتي ---------- */
  var PLANS = [
    { key: 'pro', name: 'فيرو برو', desc: 'كل أدوات البث الأساسية لستريمر واحد', price: '39 ر.س', period: 'شهريًا', features: ['كل الأليرتات والإجراءات', 'الأهداف وتصنيف المتفاعلين', 'مشغل الأغاني والتصويت', 'رابط مصدر موحّد لـOBS', '5 شاشات بث', 'دعم فني بالتذاكر'] },
    { key: 'platinum', name: 'فيرو بلاتينيوم', desc: 'للستريمر المحترف: كل شي بدون حدود', price: '79 ر.س', period: 'شهريًا', features: ['كل مميزات برو', 'شاشات بث غير محدودة', 'السباثون والأوسمة وقاعة الشرف', 'تطبيق سطح المكتب: حارس البث وبوت الشات', 'تفريغ الفيديوهات وQR الدونيشن', 'أليرتات المتجر المدفوعة مجانًا', 'أولوية بالدعم الفني'] }
  ];
  VIEWS.orders = {
    render: function () {
      var active = isActive(), u = state.user;
      var planName = u.plan === 'trial' ? 'الفترة التجريبية' : (PLANS.filter(function (p) { return p.key === u.plan; })[0] || {}).name;
      return '<section class="billing-hero glass ' + (active ? 'is-active' : 'is-expired') + '"><div><h2>' + (active ? esc(planName) + ' فعّالة' : 'لا توجد باقة فعّالة') + '</h2>' +
          '<p>' + (active ? 'تنتهي في ' + new Date(u.expiresAt).toLocaleDateString('ar-SA-u-nu-latn') + '. التجديد يضيف المدة فوق المتبقي.' : 'اختر الباقة المناسبة وتتفعّل كل الأدوات فورًا. إعداداتك محفوظة.') + '</p></div>' +
          '<span class="badge ' + (active ? 'ok' : 'bad') + '">' + (active ? 'فعّال' : 'غير فعّال') + '</span><a class="btn primary" href="#plans">اختر باقة</a></section>' +
        '<div class="plans" id="plans">' + PLANS.map(function (p) {
          return '<article class="plan glass' + (p.key === 'platinum' ? ' platinum' : '') + '"><div class="card-head"><h3>' + esc(p.name) + (p.key === 'platinum' ? ' <span class="badge new">الأكثر طلبًا</span>' : '') + '</h3><p>' + esc(p.desc) + '</p>' +
            '<div class="price">' + esc(p.price) + ' <small>/ ' + esc(p.period) + '</small></div></div><ul class="features">' + p.features.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>' +
            '<div class="card-foot"><button type="button" class="btn ' + (p.key === 'platinum' ? 'primary' : '') + ' lg block" data-buy="' + p.key + '">اشترِ ' + esc(p.name) + ' · ' + esc(p.price) + '</button><small>تُفعّل تلقائيًا فور نجاح الدفع</small></div></article>';
        }).join('') + '</div>' +
        C.panel('خدمات إضافية', '<div class="grid g2">' +
          [['تصميم أليرت خاص', 'نصمم لك أليرت فيديو باسمك وهويتك، بصوت وحركة خاصة فيك.', '149 ر.س'], ['تجهيز مشهد OBS كامل', 'نركّب لك كل المصادر والمشاهد وننسقها مع بثك عن بعد.', '199 ر.س']].map(function (s) {
            return '<article class="svc glass"><h3>' + s[0] + '</h3><p>' + s[1] + '</p><div class="price-row"><b>' + s[2] + '</b><small>خدمة مستقلة</small><button type="button" class="btn sm" style="margin-inline-start:auto" data-new-ticket="' + s[0] + '">طلب الخدمة</button></div></article>';
          }).join('') + '</div>', { desc: 'خدمات تنفذها لك فرقة فيرو مرة وحدة.' }) +
        C.panel('طلباتي ومدفوعاتي', u.plan !== 'trial' ? '<div class="table-wrap"><table class="data"><thead><tr><th>الطلب</th><th>الباقة</th><th>المبلغ</th><th>الحالة</th></tr></thead><tbody><tr><td>#V-' + String(u.expiresAt).slice(-5) + '</td><td>' + esc(planName) + '</td><td>' + esc((PLANS.filter(function (p) { return p.key === u.plan; })[0] || {}).price) + '</td><td><span class="badge ok">مدفوع</span></td></tr></tbody></table></div>' : C.empty('ما عندك طلبات أو مدفوعات للحين'), { desc: 'سجل الفواتير والطلبات السابقة.' }) +
        '<details class="panel"><summary>لديك كود تفعيل؟</summary><form class="flex-row" data-redeem style="margin-top:10px"><input class="input" name="code" placeholder="XXX-XXXXXXXX-XXXX" dir="ltr" aria-label="كود التفعيل"><button class="btn primary" aria-label="تفعيل الكود">' + icon('send') + '</button></form><small style="font-size:10px;color:var(--muted-2)">للتجربة: VEYRO-DEMO-2026</small></details>' +
        '<nav class="legal"><a href="../terms.html">شروط الاستخدام</a><a href="../privacy-policy.html">سياسة الخصوصية</a><a href="../refund-policy.html">سياسة الاسترداد</a><a href="?view=support" data-view-link="support">الدعم الفني</a></nav>';
    },
    mount: function (root) {
      $$('[data-buy]', root).forEach(function (b) {
        b.onclick = function () {
          var p = PLANS.filter(function (x) { return x.key === b.dataset.buy; })[0];
          modal.open({
            title: 'تأكيد الاشتراك', size: 'sm', noFocus: true,
            desc: 'هذي نسخة تجريبية من اللوحة: ما فيه دفع حقيقي، والضغط يفعّل الباقة على جهازك فقط.',
            body: '<div class="row-field"><span class="lbl">' + esc(p.name) + '<small>' + esc(p.period) + '</small></span><b>' + esc(p.price) + '</b></div><button type="button" class="btn primary lg block" data-confirm-buy>تفعيل تجريبي</button>',
            mount: function (d) {
              d.querySelector('[data-confirm-buy]').onclick = function () {
                state.user.plan = p.key;
                state.user.expiresAt = Math.max(Date.now(), state.user.expiresAt) + 30 * DAY;
                persist(); modal.close(); render(current); toast('تم تفعيل ' + p.name, 'check');
              };
            }
          });
        };
      });
      $('[data-redeem]', root).onsubmit = function (e) {
        e.preventDefault();
        var code = this.elements.code.value.trim().toUpperCase();
        if (code === 'VEYRO-DEMO-2026') {
          state.user.expiresAt = Math.max(Date.now(), state.user.expiresAt) + 7 * DAY;
          persist(); render(current); toast('تم تفعيل الكود: +7 أيام', 'check');
        } else toast('الكود غير صحيح أو مستخدم', 'close');
      };
    }
  };

  /* ---------- 7) الشروحات ---------- */
  var GUIDE_CATS = [['all', 'الكل'], ['start', 'بدء البث'], ['alerts', 'التنبيهات'], ['display', 'أدوات العرض'], ['audio', 'الصوت والتفاعل'], ['account', 'الحساب والدعم']];
  var GUIDES = [
    ['connect', 'start', 'ربط بث TikTok', 'اكتب يوزرك واضغط اتصال، وتوصلك الأحداث خلال ثواني.'],
    ['browser-source', 'start', 'إضافة رابط المصدر في OBS', 'Browser Source بالمقاس الصحيح وبدون خلفية.'],
    ['sources-help', 'start', 'المصدر ما يظهر؟ حلول سريعة', 'تحديث الكاش، المقاس، والصوت في OBS.'],
    ['kick', 'start', 'ربط حساب Kick', 'تفعيل الاشتراكات والفولو وشات الشاشة من كيك.'],
    ['like-alert', 'alerts', 'أليرت تكبيس اللايكات', 'حدد عدد اللايكات اللي يشغّل الأليرت.'],
    ['follow-alert', 'alerts', 'أليرت المتابعة', 'رسالة ترحيب لكل متابع جديد.'],
    ['gift-alert', 'alerts', 'أليرت الهدايا', 'أليرت خاص لهدية معينة أو أي دعم.'],
    ['streamlabs-link', 'alerts', 'ربط ستريم لابز', 'استقبال الدونيشن من ستريم لابز داخل فيرو.'],
    ['widgets', 'display', 'التركيبات والويدجت', 'نافورة القلوب، الشريط الإخباري، آخر داعم.'],
    ['goals', 'display', 'أهداف البث', 'هدف التكبيسات والمتابعين والعملات.'],
    ['ranks', 'display', 'تصنيف المتفاعلين', 'منصة التتويج وأفضل الداعمين على الشاشة.'],
    ['subathon', 'display', 'السباثون', 'تايمر يزيد مع كل دعم أو اشتراك.'],
    ['music', 'audio', 'مشغل الأغاني', 'طلب الأغاني من الشات بأمر واحد.'],
    ['tts', 'audio', 'القارئ الصوتي', 'قراءة التعليقات بصوت عربي أو إنجليزي.'],
    ['poll', 'audio', 'التصويت', 'جولة تصويت بالأرقام من الشات.'],
    ['chat', 'audio', 'تعليقات الشاشة', 'عرض الشات فوق البث بستايلك.'],
    ['account', 'account', 'الحساب والاشتراك', 'التجديد، كود التفعيل، والفواتير.']
  ].map(function (g) { return { slug: g[0], cat: g[1], title: g[2], desc: g[3] }; });
  VIEWS.guides = {
    render: function (p) {
      if (p.guide) {
        var g = GUIDES.filter(function (x) { return x.slug === p.guide; })[0];
        if (g) {
          var cat = GUIDE_CATS.filter(function (c) { return c[0] === g.cat; })[0][1];
          return '<button type="button" class="btn ghost sm" data-go="guides" style="align-self:flex-start">→ كل الشروحات</button>' +
            C.panel(g.title, '<span class="badge">' + esc(cat) + '</span><p style="font-size:13px;color:var(--muted)">' + esc(g.desc) + '</p>' +
              '<ol><li>افتح الصفحة المرتبطة من القائمة الجانبية.</li><li>اضبط الإعدادات واضغط «تشغيل المعاينة» للتأكد.</li><li>انسخ رابط المصدر وأضفه في OBS كـ Browser Source.</li><li>جرّب بـ«محاكاة» من الشريط العلوي قبل ما تبدأ البث.</li></ol>' +
              '<div class="row-btns"><button type="button" class="btn primary" data-go="' + ({ 'like-alert': 'actions', 'follow-alert': 'actions', 'gift-alert': 'actions', connect: 'home', 'browser-source': 'scene', 'sources-help': 'support', 'streamlabs-link': 'streamlabs', account: 'orders' }[g.slug] || g.slug) + '">افتح الأداة</button></div>',
              { cls: 'guide-article' });
        }
      }
      var q = p.q || '', cat = p.cat || 'all';
      var list = GUIDES.filter(function (g) { return (cat === 'all' || g.cat === cat) && (!q || norm(g.title + g.desc).indexOf(norm(q)) > -1); });
      return C.pageHeader({ eyebrow: 'GUIDES', title: 'الشروحات', desc: 'كل اللي تحتاجه عشان تجهّز بثك خطوة بخطوة.' }) +
        '<label class="guide-search"><span aria-hidden="true">⌕</span><span class="sr-only">ابحث في الشروحات</span><input type="search" data-guide-q placeholder="ابحث في الشروحات…" value="' + esc(q) + '"></label>' +
        '<h2 style="font-size:14px">ابدأ من هنا</h2><div class="grid g2">' +
          ['connect', 'browser-source'].map(function (s) { var g = GUIDES.filter(function (x) { return x.slug === s; })[0]; return guideCard(g, true); }).join('') + '</div>' +
        '<div class="panel-head"><h2 style="font-size:14px">كل الشروحات <small style="font-size:11px;color:var(--muted-2);font-weight:400">' + list.length + ' من الشروحات</small></h2></div>' +
        '<div class="chips">' + GUIDE_CATS.map(function (c) { return '<button type="button" class="chip' + (cat === c[0] ? ' active' : '') + '" data-guide-cat="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div>' +
        (list.length ? '<div class="grid g2">' + list.map(function (g) { return guideCard(g); }).join('') + '</div>' : C.empty('ما فيه شروحات تطابق بحثك'));
    },
    mount: function (root, p) {
      var qi = $('[data-guide-q]', root);
      if (qi) {
        qi.oninput = function () { clearTimeout(qi._t); qi._t = setTimeout(function () { go('guides', { q: qi.value, cat: p.cat }, true); var n = $('[data-guide-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 220); };
      }
      $$('[data-guide-cat]', root).forEach(function (b) { b.onclick = function () { go('guides', { q: p.q, cat: b.dataset.guideCat }, true); }; });
    }
  };
  function guideCard(g, featured) {
    var cat = GUIDE_CATS.filter(function (c) { return c[0] === g.cat; })[0][1];
    return '<a class="guide-card glass' + (featured ? ' featured' : '') + '" href="?view=guides&guide=' + g.slug + '" data-view-link="guides" data-guide="' + g.slug + '"><div class="gc-body"><span class="badge">' + esc(cat) + '</span><h3>' + esc(g.title) + '</h3><p>' + esc(g.desc) + '</p></div><span class="arrow">‹</span></a>';
  }

  /* ---------- 8) الدعم الفني ---------- */
  var T_STATUS = { open: 'مفتوحة', progress: 'قيد المعالجة', waiting: 'بانتظار ردك', solved: 'تم الحل', closed: 'مغلقة' };
  var supportQ = { q: '', status: '', page: 1 };
  VIEWS.support = {
    render: function () {
      var per = 6;
      var list = state.tickets.filter(function (t) {
        return (!supportQ.status || t.status === supportQ.status) && (!supportQ.q || norm(t.title).indexOf(norm(supportQ.q)) > -1 || String(t.id).indexOf(supportQ.q) > -1);
      }).sort(function (a, b) { return b.updated - a.updated; });
      var pages = Math.max(1, Math.ceil(list.length / per));
      supportQ.page = Math.min(supportQ.page, pages);
      var rows = list.slice((supportQ.page - 1) * per, supportQ.page * per);
      return C.pageHeader({ eyebrow: 'SUPPORT', title: 'الدعم الفني', desc: 'تابع تذاكرك أو افتح تذكرة جديدة، ونرد عليك بأسرع وقت.' }) +
        C.panel(null, '<form class="toolbar" data-support-form><input class="input" type="search" name="sq" placeholder="ابحث بالعنوان أو رقم التذكرة" value="' + esc(supportQ.q) + '" aria-label="بحث في التذاكر">' +
          C.select('sstatus', [['', 'كل الحالات']].concat(Object.keys(T_STATUS).map(function (k) { return [k, T_STATUS[k]]; })), supportQ.status, ' aria-label="الحالة"') +
          '<button class="btn">بحث</button><button type="button" class="btn ghost" data-refresh>' + icon('refresh') + 'تحديث</button><button type="button" class="btn primary" data-new-ticket>' + icon('plus') + 'تذكرة جديدة</button></form>' +
          (rows.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>التذكرة</th><th>النوع</th><th>الحالة</th><th>آخر تحديث</th><th><span class="sr-only">إجراءات</span></th></tr></thead><tbody>' + rows.map(function (t) {
            return '<tr><td><b>#' + t.id + '</b> ' + esc(t.title) + (t.unread ? ' <span class="badge new">جديد</span>' : '') + '</td><td>' + esc(t.type) + '</td><td><span class="badge' + (t.status === 'solved' ? ' ok' : t.status === 'waiting' ? ' bad' : '') + '">' + T_STATUS[t.status] + '</span></td><td>' + ago(t.updated) + '</td><td><button type="button" class="btn sm" data-ticket="' + t.id + '">فتح</button></td></tr>';
          }).join('') + '</tbody></table></div>' : C.empty('ما فيه تذاكر تطابق البحث')) +
          '<div class="pager"><span>' + list.length + ' تذكرة · صفحة ' + supportQ.page + ' من ' + pages + '</span><span class="row-btns"><button type="button" class="btn sm" data-page="-1"' + (supportQ.page <= 1 ? ' disabled' : '') + '>السابق</button><button type="button" class="btn sm" data-page="1"' + (supportQ.page >= pages ? ' disabled' : '') + '>التالي</button></span></div>');
    },
    mount: function (root) {
      $('[data-support-form]', root).onsubmit = function (e) { e.preventDefault(); supportQ.q = this.elements.sq.value.trim(); supportQ.status = this.elements.sstatus.value; supportQ.page = 1; render(current); };
      $('[data-support-form] [name=sstatus]', root).onchange = function () { supportQ.status = this.value; supportQ.page = 1; render(current); };
      $('[data-refresh]', root).onclick = function () { render(current); toast('تم تحديث التذاكر', 'refresh'); };
      $$('[data-page]', root).forEach(function (b) { b.onclick = function () { supportQ.page += +b.dataset.page; render(current); }; });
      $$('[data-ticket]', root).forEach(function (b) {
        b.onclick = function () {
          var t = state.tickets.filter(function (x) { return x.id === +b.dataset.ticket; })[0];
          t.unread = false; persist();
          modal.open({ title: '#' + t.id + ' · ' + t.title, size: 'md', noFocus: true, desc: t.type + ' · ' + T_STATUS[t.status],
            body: '<div class="list"><div class="msg bot">' + (t.status === 'waiting' ? 'أهلًا! جرّب تحدّث المصدر في OBS (كليك يمين ← Refresh cache of current page) وعلّمنا إذا ضبط.' : 'تم حل الطلب. شكرًا لتواصلك مع فيرو.') + '</div></div>' +
              C.field('ردّك', C.textarea('reply', '', ' placeholder="اكتب ردك هنا…"')) + '<div class="row-btns"><button type="button" class="btn primary" data-reply>إرسال الرد</button><button type="button" class="btn ghost" data-close-ticket>إغلاق التذكرة</button></div>',
            mount: function (d) {
              d.querySelector('[data-reply]').onclick = function () { t.status = 'progress'; t.updated = Date.now(); persist(); modal.close(); render(current); toast('تم إرسال ردك', 'send'); };
              d.querySelector('[data-close-ticket]').onclick = function () { t.status = 'closed'; t.updated = Date.now(); persist(); modal.close(); render(current); toast('تم إغلاق التذكرة'); };
            } });
          renderNav();
        };
      });
    }
  };
  function openNewTicket(prefill) {
    modal.open({
      title: 'تذكرة جديدة', size: 'md', desc: 'اشرح المشكلة بالتفصيل، وأرفق صورة إذا تقدر. نرد عادةً خلال ساعات.',
      body: '<form class="modal-body" data-ticket-form>' + C.field('العنوان', C.input('title', prefill || '', ' required maxlength="120"')) +
        C.field('النوع', C.select('type', ['مشكلة تقنية', 'المصادر وOBS', 'الاشتراكات', 'طلب خدمة', 'اقتراح'], prefill ? 'طلب خدمة' : 'مشكلة تقنية')) +
        C.field('الوصف', C.textarea('body', '', ' required placeholder="وش صار؟ ووش جرّبت؟"')) +
        C.field('مرفقات (اختياري)', '<input class="input" type="file" multiple accept="image/*,video/*">') +
        '<button class="btn primary lg">' + icon('send') + 'إرسال التذكرة</button></form>',
      mount: function (d) {
        d.querySelector('[data-ticket-form]').onsubmit = function (e) {
          e.preventDefault();
          var id = 1000 + state.tickets.length + 43;
          state.tickets.unshift({ id: id, title: this.elements.title.value.trim(), type: this.elements.type.value, status: 'open', updated: Date.now(), unread: false });
          persist(); modal.close(); toast('تم إرسال التذكرة #' + id, 'check');
          if (current.view === 'support') render(current); else go('support');
        };
      }
    });
  }

  /* ---------- 13.1 مكتبتي ---------- */
  VIEWS.library = {
    render: function () {
      return C.pageHeader({ eyebrow: 'MY COLLECTION', title: 'مكتبتي', desc: 'الأليرتات اللي رفعتها أو أضفتها من المتجر، جاهزة للإجراءات.', action: '<button type="button" class="btn primary" data-upload>' + icon('plus') + 'رفع أليرت</button>' }) +
        (state.library.length ? '<div class="alert-grid">' + state.library.map(function (a) {
          return '<article class="alert-product glass"><div class="thumb"><span class="glyph">' + initial(a.name) + '</span></div><div class="meta"><span>' + esc(a.src || 'مرفوع') + '</span><span>' + a.dur + ' ث</span></div><h3>' + esc(a.name) + '</h3>' +
            '<div class="row-btns"><button type="button" class="btn sm" data-use-alert="' + esc(a.name) + '">استخدام</button><button type="button" class="btn sm danger" data-del-lib="' + a.id + '" aria-label="حذف">' + icon('trash') + '</button></div></article>';
        }).join('') + '</div>' : C.panel(null, C.empty('ارفع أول أليرت من جهازك، أو أضف واحد من المتجر') + '<div class="row-btns" style="justify-content:center"><button type="button" class="btn" data-upload>' + icon('plus') + 'رفع أليرت</button><button type="button" class="btn ghost" data-go="store">' + icon('store') + 'تصفح المتجر</button></div>'));
    },
    mount: function (root) {
      $$('[data-upload]', root).forEach(function (b) { b.onclick = openUpload; });
      $$('[data-del-lib]', root).forEach(function (b) { b.onclick = function () { state.library = state.library.filter(function (l) { return l.id !== b.dataset.delLib; }); persist(); render(current); toast('تم حذف الأليرت'); }; });
    }
  };
  function openUpload() {
    modal.open({
      title: 'رفع أليرت من جهازك', desc: 'الصيغ: MP4 أو WEBM حتى 50MB. يفضّل فيديو بخلفية شفافة (WEBM).',
      body: '<form class="modal-body" data-up-form><div class="grid g3">' + C.field('اسم الأليرت', C.input('name', '', ' required maxlength="40"')) +
        C.field('استعراض فيديو', '<input class="input" type="file" name="file" accept="video/mp4,video/webm" required>') +
        C.field('مدة الفيديو بالثواني', C.input('dur', 5, ' type="number" min="1" max="60"')) + '</div>' +
        '<button class="btn primary lg" style="align-self:flex-start">' + icon('download') + 'رفع وحفظ</button></form>',
      mount: function (d) {
        d.querySelector('[data-up-form]').onsubmit = function (e) {
          e.preventDefault();
          var f = this.elements.file.files[0];
          if (f && f.size > 50 * 1024 * 1024) { toast('الملف أكبر من 50MB', 'close'); return; }
          state.library.unshift({ id: uid(), name: this.elements.name.value.trim(), dur: +this.elements.dur.value || 5, src: 'مرفوع' });
          persist(); modal.close(); render(current); toast('تم حفظ الأليرت بمكتبتك', 'check');
        };
      }
    });
  }

  /* ---------- 13.2 متجر الأليرتات ---------- */
  var STORE_CATS = [['all', 'الكل', 'grid'], ['new', 'جديد', 'sparkle'], ['free', 'مجاني', 'heart'], ['paid', 'مدفوع', 'coin'], ['likes', 'تكبيس', 'heart'], ['countries', 'دول', 'world'], ['boys', 'شباب', 'user'], ['girls', 'بنات', 'user'], ['follow', 'فولو', 'user'], ['anime', 'أنمي', 'sparkle'], ['arabic', 'عربية', 'chat'], ['entry', 'دخوليات', 'play'], ['general', 'اليرتات عامة', 'latest'], ['love', 'احبني', 'heart'], ['tribes', 'قبائل', 'badges']];
  var CATALOG = (function () {
    var names = ['هلال لافندر', 'نجوم الليل', 'ستارة ذهبية', 'صقر', 'دخولية ملكية', 'قلب كريستال', 'موجة نيون', 'تاج الداعم', 'فولو سريع', 'أنمي سحري', 'خط عربي', 'نخلة', 'برق', 'فراشة', 'دخان', 'قمر', 'شهاب', 'عاصفة', 'زهرة', 'درع القبيلة'];
    var cats = ['new', 'likes', 'general', 'countries', 'entry', 'love', 'general', 'paid', 'follow', 'anime', 'arabic', 'countries', 'likes', 'girls', 'boys', 'girls', 'new', 'boys', 'love', 'tribes'];
    return names.map(function (n, i) { return { id: 's' + i, name: n, cat: cats[i], dur: 4 + (i % 6), price: i % 3 === 0 ? 0 : (i % 4 + 1) * 5 }; });
  })();
  var storeQ = { cat: 'all', q: '' };
  VIEWS.store = {
    render: function () {
      var list = CATALOG.filter(function (a) {
        var c = storeQ.cat;
        var okCat = c === 'all' || a.cat === c || (c === 'free' && !a.price) || (c === 'paid' && a.price);
        return okCat && (!storeQ.q || norm(a.name).indexOf(norm(storeQ.q)) > -1);
      });
      function count(c) { return CATALOG.filter(function (a) { return c === 'all' || a.cat === c || (c === 'free' && !a.price) || (c === 'paid' && a.price); }).length; }
      return C.pageHeader({ eyebrow: 'ALERT STORE', title: 'متجر الأليرتات', desc: 'اختر أليرت جاهز، اسمعه بالصوت، واستخدمه بإجراء بضغطة.', action: '<button type="button" class="btn" data-go="library">' + icon('library') + 'مكتبتي</button>' }) +
        '<div class="store-toolbar"><div class="chips">' + STORE_CATS.map(function (c) {
          return '<button type="button" class="chip' + (storeQ.cat === c[0] ? ' active' : '') + '" data-store-cat="' + c[0] + '">' + icon(c[2]) + c[1] + ' <small>' + count(c[0]) + '</small></button>';
        }).join('') + '</div><label class="guide-search"><span aria-hidden="true">⌕</span><input type="search" data-store-q placeholder="ابحث عن الأليرت المناسب…" value="' + esc(storeQ.q) + '" aria-label="بحث في المتجر"></label>' +
        '<small style="font-size:10px;color:var(--muted-2)">اضغط «شاهد واسمع» لمعاينة كبيرة بالصوت قبل الاستخدام.</small></div>' +
        (list.length ? '<div class="alert-grid">' + list.map(function (a) {
          var cat = STORE_CATS.filter(function (c) { return c[0] === a.cat; })[0][1];
          return '<article class="alert-product glass"><div class="thumb"><span class="glyph">' + initial(a.name) + '</span><button type="button" class="btn sm" data-watch="' + a.id + '">' + icon('play') + 'شاهد واسمع الأليرت</button></div>' +
            '<div class="meta"><span>' + esc(cat) + '</span><span>' + a.dur + ' ثوانٍ</span></div><h3>' + esc(a.name) + '<small>' + (a.price ? a.price + ' ر.س' : 'مجاني') + '</small></h3>' +
            '<button type="button" class="btn primary block" data-use-alert="' + esc(a.name) + '">استخدام الأليرت ↗</button></article>';
        }).join('') + '</div>' : C.empty('ما فيه أليرتات تطابق البحث'));
    },
    mount: function (root) {
      $$('[data-store-cat]', root).forEach(function (b) { b.onclick = function () { storeQ.cat = b.dataset.storeCat; render(current); }; });
      var qi = $('[data-store-q]', root);
      qi.oninput = function () { storeQ.q = qi.value; clearTimeout(qi._t); qi._t = setTimeout(function () { render(current); var n = $('[data-store-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 220); };
      $$('[data-watch]', root).forEach(function (b) {
        b.onclick = function () {
          var a = CATALOG.filter(function (x) { return x.id === b.dataset.watch; })[0];
          modal.open({ title: a.name, size: 'md', noFocus: true, desc: 'معاينة تقريبية — الفيديو الأصلي يتشغّل بالصوت بعد ربط مكتبة الأليرتات بالسيرفر.',
            body: '<div class="stage play"><div class="alert-demo"><div class="ad-ava"></div><div class="ad-name">' + esc(state.user.name) + '</div><div class="ad-msg">' + esc(a.name) + '</div></div></div>' +
              '<button type="button" class="btn primary" data-use-alert="' + esc(a.name) + '">استخدام الأليرت ↗</button>' });
        };
      });
    }
  };

  /* ---------- 13.4 الإجراءات ---------- */
  var TRIGGERS = [['likes', 'تكبيس لايكات', 'عدد اللايكات المطلوب', 100], ['coins', 'دعم عملات', 'أقل عدد عملات', 1], ['follow', 'متابعة جديدة', '', 0], ['join', 'دخولية', 'يوزر المشاهد (اختياري)', ''], ['share', 'مشاركة', '', 0], ['comment', 'تعليق', 'الكلمة المطلوبة في التعليق', '!هلا'], ['love', 'أحبني', '', 0], ['topfan', 'أفضل معجب', '', 0], ['goal', 'اكتمال هدف البث', 'الهدف', 'هدف التكبيسات'], ['gift', 'دعم بهدية معينة', 'اسم الهدية', 'وردة']];
  VIEWS.actions = {
    render: function () {
      return C.pageHeader({ eyebrow: 'ACTIONS', title: 'كل تفاعل له ردّة فعل', desc: 'اربط أي تفاعل من بثك بأليرت يظهر على شاشتك.', action: '<button type="button" class="btn primary" data-new-action>' + icon('plus') + 'إنشاء إجراء</button>' }) +
        '<div class="grid g2">' +
          C.panel('قائمة الإجراءات (' + state.actions.length + ')', '<div class="row-btns"><button type="button" class="btn sm" data-stop-all>إيقاف الكل</button><button type="button" class="btn sm ghost" data-stop-now>إيقاف الأليرتات الحالية</button></div>' +
            (state.actions.length ? '<div class="list">' + state.actions.map(function (a) {
              var tr = TRIGGERS.filter(function (t) { return t[0] === a.trigger; })[0];
              return '<div class="list-item"><span class="m-ico" style="width:28px;height:28px;display:grid;place-items:center">' + icon('actions') + '</span><div><b>' + esc(a.name) + '</b><br><small>' + esc(tr[1]) + (a.value ? ' · ' + esc(a.value) : '') + ' · ' + esc(a.alert) + (a.group ? ' · ' + esc(a.group) : '') + '</small></div>' +
                '<span class="switch" style="margin-inline-start:auto"><input type="checkbox" data-act-toggle="' + a.id + '"' + (a.on ? ' checked' : '') + ' aria-label="تفعيل"><i></i></span><button type="button" class="icon-btn" data-act-del="' + a.id + '" aria-label="حذف">' + icon('trash') + '</button></div>';
            }).join('') + '</div>' : C.empty('ما عندك إجراءات. أنشئ أول إجراء من الزر فوق.'))) +
          C.panel('روابط شاشات البث', [1, 2, 3, 4, 5].map(function (n) {
            return '<details class="row-field" style="display:block"' + (n === 1 ? ' open' : '') + '><summary>شاشة ' + n + '</summary><div style="margin-top:10px">' + C.sourceLink('رابط شاشة ' + n, 'screen' + n) + '</div></details>';
          }).join(''), { desc: 'كل شاشة تشغّل أليرت واحد بالمرة، والباقي ينتظر بالدور (حتى 10).' }) +
        '</div>';
    },
    mount: function (root) {
      $('[data-new-action]', root).onclick = function () { openActionModal(); };
      $('[data-stop-all]', root).onclick = function () { state.actions.forEach(function (a) { a.on = false; }); persist(); render(current); toast('تم إيقاف كل الإجراءات'); };
      $('[data-stop-now]', root).onclick = function () { toast('تم إيقاف الأليرتات المعروضة الحين'); };
      $$('[data-act-toggle]', root).forEach(function (c) { c.onchange = function () { state.actions.filter(function (a) { return a.id === c.dataset.actToggle; })[0].on = c.checked; persist(); }; });
      $$('[data-act-del]', root).forEach(function (b) { b.onclick = function () { state.actions = state.actions.filter(function (a) { return a.id !== b.dataset.actDel; }); persist(); render(current); toast('تم حذف الإجراء'); }; });
    }
  };
  function openActionModal(alertName) {
    var alerts = ['الافتراضي'].concat(state.library.map(function (l) { return l.name; }), CATALOG.map(function (a) { return a.name; }));
    if (alertName && alerts.indexOf(alertName) < 0) alerts.unshift(alertName);
    modal.open({
      title: 'إعداد الإجراء', desc: 'اختر الأليرت ونوع التفاعل اللي يشغّله.',
      body: '<form class="modal-body" data-action-form><div class="grid g2">' +
        C.field('الأليرت', C.select('alert', alerts, alertName || 'الافتراضي')) + C.field('اسم الإجراء', C.input('name', alertName ? 'إجراء ' + alertName : '', ' required maxlength="40"')) +
        C.field('نوع التفاعل', C.select('trigger', TRIGGERS.map(function (t) { return [t[0], t[1]]; }), 'likes')) +
        '<label class="field" data-cond><span>' + TRIGGERS[0][2] + '</span>' + C.input('value', TRIGGERS[0][3]) + '</label>' +
        C.field('الشاشة', C.select('screen', ['شاشة 1', 'شاشة 2', 'شاشة 3', 'شاشة 4', 'شاشة 5'], 'شاشة 1')) +
        C.field('المجموعة', C.input('group', '', ' placeholder="مثلاً: دخوليات VIP"')) + '</div>' +
        '<details class="panel"><summary>استوديو تصميم الأليرت · معاينة مباشرة</summary><div style="margin-top:12px;display:flex;flex-direction:column;gap:10px" data-tabs-scope>' +
          C.subTabs([['colors', 'ألوان وتنسيق الأليرت'], ['logo', 'ضع شعارك']], 'colors') +
          '<div class="editor-preview"><div class="editor">' +
            C.pane('colors', 'colors', C.toggle('تغيير الألوان', 'recolor', false) + '<button type="button" class="btn sm ghost" style="align-self:flex-start">استعادة الأصل</button>' +
              C.toggle('صورة المتفاعل', 'ava', true) + C.toggle('الاسم', 'shown', true) + C.toggle('الرسالة', 'showm', true) +
              C.field('تأخير الظهور (ثوانٍ)', C.range('appear', 0, 10, 0, .5, 'ث')) +
              '<div class="field"><span>إطار الصورة</span><div class="chips">' + ['بدون', 'دائري', 'متوهّج', 'مزدوج'].map(function (x, i) { return '<label class="chip"><input type="radio" name="frame" value="' + x + '"' + (i === 1 ? ' checked' : '') + '>' + x + '</label>'; }).join('') + '</div></div>' +
              '<div class="field"><span>حركة الدخول</span><div class="chips">' + ['ارتفاع ناعم', 'تقريب', 'انزلاق', 'دوران'].map(function (x, i) { return '<label class="chip"><input type="radio" name="anim" value="' + x + '"' + (!i ? ' checked' : '') + '>' + x + '</label>'; }).join('') + '</div></div>' +
              C.field('مستوى الصوت', C.range('vol', 0, 100, 80, 1, '%')) + '<div class="grid g3">' + C.field('حجم الصورة', C.range('avs', 20, 200, 80)) + C.field('حجم الاسم', C.range('ns', 12, 96, 28)) + C.field('حجم الرسالة', C.range('ms', 12, 96, 18)) + '</div>') +
            C.pane('logo', 'colors', C.field('شعارك (PNG شفاف)', '<input class="input" type="file" accept="image/png,image/webp">') + C.field('مكان الشعار', C.select('logo_at', ['أعلى يمين', 'أعلى يسار', 'أسفل يمين', 'أسفل يسار'], 'أعلى يمين')) + C.field('حجم الشعار', C.range('logo_s', 20, 200, 60, 1, 'px'))) +
          '</div>' + C.preview({ msg: 'شكرًا {name}!' }) + '</div></div></details>' +
        '<button class="btn primary lg" style="align-self:flex-start">' + icon('check') + 'حفظ الإجراء</button></form>',
      mount: function (d) {
        var form = d.querySelector('[data-action-form]');
        form.elements.trigger.onchange = function () {
          var t = TRIGGERS.filter(function (x) { return x[0] === form.elements.trigger.value; })[0];
          var cond = form.querySelector('[data-cond]');
          cond.hidden = !t[2];
          cond.querySelector('span').textContent = t[2];
          form.elements.value.value = t[3];
        };
        form.onsubmit = function (e) {
          e.preventDefault();
          var name = form.elements.name.value.trim();
          if (!name) return;
          state.actions.unshift({ id: uid(), name: name, alert: form.elements.alert.value, trigger: form.elements.trigger.value, value: form.querySelector('[data-cond]').hidden ? '' : form.elements.value.value, group: form.elements.group.value.trim(), on: true });
          persist(); modal.close(); toast('تم حفظ الإجراء «' + name + '»', 'check');
          if (current.view === 'actions') render(current); else go('actions');
        };
      }
    });
  }

  /* ---------- 13.3 قسم الكيك ---------- */
  var KICK_TABS = [['link', 'الربط'], ['subs', 'الاشتراكات'], ['gifted', 'القفت سب'], ['chat', 'شات الشاشة'], ['host', 'الهوست'], ['poll', 'التصويت'], ['kicks', 'KICKs'], ['follow', 'الفولو'], ['bot', 'أوامر البوت'], ['source', 'المصدر والأحداث']];
  VIEWS.kick = {
    render: function (p) {
      var tab = p.tab || 'link';
      var k = state.kick.linked;
      var body = {
        link: C.panel('اربط حسابك في Kick', '<p style="font-size:12px;color:var(--muted)">الربط يعطي فيرو صلاحية قراءة أحداث قناتك (اشتراكات، فولو، شات) وإرسال ردود البوت.</p><button type="button" class="btn primary lg" data-kick-link style="align-self:flex-start">' + (k ? 'فك ربط Kick' : 'ربط Kick ↗') + '</button>') +
          C.panel('طريقة البدء', '<ol style="margin:0;padding-inline-start:20px;font-size:12px;line-height:2"><li>اضغط «ربط Kick» ووافق على الصلاحيات.</li><li>فعّل التنبيهات اللي تبيها من التبويبات فوق.</li><li>انسخ «المصدر الموحّد» وأضفه في OBS.</li><li>جرّب بـ«تشغيل المعاينة» قبل البث.</li></ol>') +
          C.panel('ملاحظات', '<ul style="margin:0;padding-inline-start:20px;font-size:12px;line-height:2;color:var(--muted)"><li>الهوست يدوي — كيك ما يرسل حدثه تلقائيًا.</li><li>أي تعديل يوصل للمصدر بدون ما تحدّث OBS.</li></ul>'),
        subs: '<div class="chips"><button type="button" class="chip active">اشتراك جديد</button><button type="button" class="chip">تجديد الاشتراك</button></div>' + C.alertStyleForm('ksub', { msg: '{name} اشترك! 🎉' }),
        gifted: C.alertStyleForm('kgift', { msg: '{name} أهدى {amount} اشتراكات!' }),
        host: '<p class="chip-status" style="align-self:flex-start">⚠ الهوست يدوي: تشغّله من زر المعاينة أو من الشات.</p>' + C.alertStyleForm('khost', { msg: '{name} يستضيفك مع {amount} مشاهد' }),
        kicks: C.alertStyleForm('kkicks', { msg: '{name} أرسل {amount} KICKs' }),
        follow: C.alertStyleForm('kfollow', { msg: 'أهلًا {name}! شكرًا على الفولو' }),
        chat: C.panel('شات الشاشة', '<div class="grid g2">' + C.field('الخط', C.select('kc_font', ['القاهرة', 'IBM Plex', 'تجوّل'], 'القاهرة')) + C.field('أقصى رسائل ظاهرة', C.input('kc_max', 8, ' type="number" min="1" max="30"')) +
            C.field('حجم الاسم', C.range('kc_ns', 10, 40, 16, 1, 'px')) + C.field('حجم الرسالة', C.range('kc_ms', 10, 40, 15, 1, 'px')) +
            C.field('إخفاء بعد (ثانية، 0 = إبقاء)', C.input('kc_hide', 0, ' type="number" min="0"')) + C.field('حركة الرسائل', C.select('kc_anim', ['انزلاق', 'تلاشي', 'بدون'], 'انزلاق')) + '</div>' +
            '<div class="chips">' + C.check('الصور', 'kc_img', true) + C.check('الشارات', 'kc_badges', true) + C.check('الوقت', 'kc_time', false) + '</div>' +
            '<div class="color-grid">' + C.color('الرسالة', 'kc_c1', '#f3eff8') + C.color('الاسم', 'kc_c2', '#cfc3dc') + C.color('المشترك', 'kc_c3', '#a99bb8') + C.color('VIP', 'kc_c4', '#e9c27a') + C.color('المشرف', 'kc_c5', '#74d6a1') + C.color('الخلفية', 'kc_c6', '#14121a') + '</div>' +
            C.field('الشفافية', C.range('kc_a', 0, 1, .6, .05))) +
          C.panel('مكان الشات وحجمه', C.positionControls('kc') + '<button type="button" class="btn sm danger" style="align-self:flex-start" data-toast="تم مسح رسائل المصدر">مسح رسائل المصدر</button>'),
        poll: C.panel('التصويت', C.field('السؤال', C.input('kp_q', '', ' placeholder="مين يفوز الليلة؟"')) + C.field('الخيارات (سطر لكل خيار)', C.textarea('kp_opts', 'الخيار الأول\nالخيار الثاني')) + C.field('المدة (ثانية)', C.input('kp_dur', 60, ' type="number" min="15"')) +
            '<div class="row-btns"><button type="button" class="btn primary" data-toast="بدأ التصويت على Kick">بدء التصويت</button><button type="button" class="btn sm">إيقاف مؤقت</button><button type="button" class="btn sm">استئناف</button><button type="button" class="btn sm">إنهاء</button><button type="button" class="btn sm ghost">إزالة النتيجة</button></div>') +
          C.panel('مظهر التصويت', '<div class="grid g2">' + C.field('الخط', C.select('kp_font', ['القاهرة', 'IBM Plex'], 'القاهرة')) + C.field('الحجم', C.range('kp_size', 10, 40, 18, 1, 'px')) + '</div>' + C.positionControls('kp') + '<div class="color-grid">' + C.color('الشريط', 'kp_c1', '#8d7fa3') + C.color('النص', 'kp_c2', '#f3eff8') + C.color('الخلفية', 'kp_c3', '#14121a') + '</div>' + C.field('الشفافية', C.range('kp_a', 0, 1, .7, .05))),
        bot: C.panel('أوامر البوت', '<div class="row-field"><span class="lbl">حالة الصلاحية<small>' + (k ? 'البوت يقدر يرسل بالشات' : 'اربط Kick أولًا') + '</small></span><i class="status-dot' + (k ? ' on' : '') + '"></i></div>' + C.toggle('تشغيل الردود', 'kb_on', true) +
            '<div class="list" data-cmds><div class="list-item"><b dir="ltr">!discord</b><small>→ رابط الديسكورد: discord.gg/… يا {user}</small></div><div class="list-item"><b dir="ltr">!rules</b><small>→ احترم الكل يا {user} 🙏</small></div></div>' +
            '<button type="button" class="btn sm" style="align-self:flex-start" data-toast="أضف الأمر من التطبيق بعد ربط السيرفر">+ إضافة أمر</button>' +
            '<div class="mini-stats"><div class="mini-stat"><b>0</b><small>مرسلة</small></div><div class="mini-stat"><b>0</b><small>فشلت</small></div><div class="mini-stat"><b>0</b><small>قيد الإرسال</small></div></div>'),
        source: C.panel('ما يظهر في المصدر الموحّد', '<div class="chips">' + ['الاشتراكات', 'القفت سب', 'الهوست', 'KICKs', 'الفولو', 'شات الشاشة', 'التصويت', 'أوامر البوت'].map(function (x, i) { return C.check(x, 'ks_' + i, i < 6); }).join('') + '</div>') +
          C.panel('آخر الأحداث', C.empty('بانتظار أول حدث من قناتك على Kick')) + C.panel('مكتبة الوسائط', C.empty('ارفع صور وأصوات تستخدمها بتنبيهات كيك'))
      }[tab];
      return '<header class="page-header"><div><span class="eyebrow">VEYRO / KICK</span><h1>قسم الكيك</h1><p>كل تنبيهات وأدوات Kick في مصدر واحد.</p></div><div class="row-btns">' +
          '<span class="chip-status"><i class="status-dot' + (k ? ' on' : '') + '"></i>Kick · ' + (k ? 'متصل' : 'غير متصل') + '</span><span class="chip-status"><i class="status-dot' + (state.tiktok.connected ? ' on' : '') + '"></i>TikTok · ' + (state.tiktok.connected ? 'متصل' : 'غير متصل') + '</span></div></header>' +
        '<nav class="tabs">' + KICK_TABS.map(function (t) { return '<button type="button" class="' + (t[0] === tab ? 'active' : '') + '" data-kick-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</nav>' +
        '<section class="panel source-bar"><div class="panel-head"><div><h3>مصدر موحّد لكل القسم</h3><p>رابط واحد في OBS يعرض كل تنبيهات Kick.</p></div></div>' + C.sourceLink('رابط مصدر Kick', 'kick') + '</section>' +
        '<div class="editor-preview" data-form><div class="editor">' + body + '</div>' + C.preview({ msg: tab === 'follow' ? 'أهلًا {name}! شكرًا على الفولو' : '{name} اشترك! 🎉' }) + '</div>' +
        C.saveFooter('حفظ إعدادات القسم');
    },
    mount: function (root) {
      $$('[data-kick-tab]', root).forEach(function (b) { b.onclick = function () { go('kick', { tab: b.dataset.kickTab }, true); }; });
    }
  };

  /* ---------- 13.5 الأهداف ---------- */
  var GOAL_DESIGNS = ['شريط زجاجي', 'كبسولة', 'دائري', 'نبض', 'موجة', 'هلال', 'نجمة', 'قلب', 'بطارية', 'سلّم', 'ترمومتر', 'كأس', 'شمعة', 'نخلة', 'قمر', 'كريستال', 'شعلة', 'برج', 'سحابة', 'ماسة', 'حافة مشطوفة'];
  VIEWS.goals = {
    render: function () {
      var fill = (state.forms.goals && state.forms.goals.fill) || 45;
      return C.pageHeader({ eyebrow: 'GOALS', title: 'الأهداف', desc: 'ثلاث أهداف لبثك بتصميم واحد يناسب هويتك.' }) +
        '<section class="panel goal-settings" data-form><div class="grid g3">' + C.field('الشكل', C.select('design', GOAL_DESIGNS.map(function (d, i) { return [i, d]; }), state.sel.goalDesign)) +
          C.color('لون الهدف', 'gcolor', '#a99bb8') + C.field('موضع الأرقام', C.select('numpos', ['يمين الشكل', 'يسار الشكل', 'أسفل الشكل'], 'أسفل الشكل')) + '</div></section>' +
        '<div class="design-grid">' + GOAL_DESIGNS.map(function (d, i) { return '<button type="button" class="design-card' + (state.sel.goalDesign === i ? ' active' : '') + '" data-goal-design="' + i + '"><div class="thumb" style="aspect-ratio:3/1"><span class="progress" style="width:70%"><i style="width:' + (30 + i * 3) + '%"></i></span></div><b>' + d + '</b></button>'; }).join('') + '</div>' +
        C.panel('معاينة نسبة الامتلاء', C.range('fill', 0, 100, fill, 1, '%') + '<small style="font-size:10px;color:var(--muted-2)">للمعاينة فقط — ما يغيّر الأرقام الحقيقية.</small>', { attrs: ' data-form' }) +
        '<div class="grid g3">' + [['likes', 'هدف التكبيسات', 'heart', 10000], ['follows', 'هدف المتابعين', 'user', 1000], ['coins', 'هدف العملات', 'coin', 5000]].map(function (g) {
          return '<section class="panel goal-card" data-form><div class="goal-preview"><div class="top"><span style="display:flex;gap:6px;align-items:center">' + icon(g[2]) + g[1] + '</span><span data-goal-text>' + fmt(Math.round(g[3] * fill / 100)) + ' / ' + fmt(g[3]) + '</span></div><div class="progress"><i data-goal-bar style="width:' + fill + '%"></i></div><small style="font-size:10px;color:var(--muted-2)" data-goal-pct>' + fill + '%</small></div>' +
            '<div class="flex-row">' + C.field('قيمة الهدف', C.input('target_' + g[0], g[3], ' type="number" min="1" data-target')) + '<button type="button" class="btn sm" style="align-self:flex-end" data-toast="تم تصفير ' + g[1] + '">↺ تصفير</button></div>' + C.sourceLink('رابط ' + g[1], 'goal-' + g[0], '900×200') + '</section>';
        }).join('') + '</div>' + C.saveFooter('حفظ الأهداف والتصميم');
    },
    mount: function (root) {
      $$('[data-goal-design]', root).forEach(function (b) { b.onclick = function () { state.sel.goalDesign = +b.dataset.goalDesign; persist(); render(current); }; });
      function upd() {
        var f = +$('[name=fill]', root).value;
        $$('.goal-card', root).forEach(function (c) {
          var t = +$('[data-target]', c).value || 1;
          $('[data-goal-bar]', c).style.width = f + '%';
          $('[data-goal-pct]', c).textContent = f + '%';
          $('[data-goal-text]', c).textContent = fmt(Math.round(t * f / 100)) + ' / ' + fmt(t);
        });
      }
      root.addEventListener('input', function (e) { if (e.target.name === 'fill' || e.target.hasAttribute('data-target')) upd(); });
      $('[name=gcolor]', root).oninput = function () { root.style.setProperty('--grad', 'linear-gradient(90deg,' + this.value + ',' + this.value + 'aa)'); };
      upd();
    }
  };

  /* ---------- 13.6 تصنيف المتفاعلين ---------- */
  VIEWS.ranks = {
    render: function () {
      var tops = Object.keys(state.supporters).map(function (n) { return [n, state.supporters[n]]; }).sort(function (a, b) { return b[1] - a[1]; });
      var pod = [tops[1] || ['—', 0], tops[0] || ['—', 0], tops[2] || ['—', 0]];
      return C.pageHeader({ eyebrow: 'LEADERBOARD', title: 'تصنيف المتفاعلين', desc: 'منصة تتويج تتبدّل بين التكبيس والعملات والمشاركة والتعليقات.', action: '<button type="button" class="btn" data-designs="تصاميم التصنيف" data-count="16">' + icon('sparkle') + 'استكشف التصاميم</button>' }) +
        '<div class="editor-preview" style="grid-template-columns:minmax(0,1fr) 300px"><div class="editor">' +
          C.panel('معاينة منصة التتويج', '<div class="podium">' + pod.map(function (p, i) {
            var place = [2, 1, 3][i];
            return '<div class="place glass p' + place + '"><span aria-hidden="true">' + (place === 1 ? '👑' : '') + '</span><span class="avatar">' + initial(p[0]) + '</span><span class="rank">' + place + '</span><b style="font-size:12px">' + esc(p[0]) + '</b><small style="font-size:10px;color:var(--muted-2)">' + fmt(p[1]) + ' 🪙</small></div>';
          }).join('') + '</div>' + (tops.length ? '' : '<small style="font-size:10px;color:var(--muted-2);text-align:center">جرّب «محاكاة» من الشريط العلوي وأرسل هدايا عشان تمتلي المنصة.</small>')) +
          C.panel('رابط التصنيف للبث', C.sourceLink('رابط التصنيف', 'ranks', '800×600')) +
        '</div><form class="panel" data-form><h3 style="font-size:14px">هوية التصميم</h3>' +
          C.field('الحركة', C.select('motion', ['متحرك', 'ثابت'], 'متحرك')) + '<div class="color-grid">' + C.color('الأساسي', 'c1', '#a99bb8') + C.color('التاج', 'c2', '#e9c27a') + '</div>' +
          C.field('حجم التصميم', C.range('size', 50, 150, 100, 1, '%')) + C.field('المسافة بين المراكز', C.range('gap', 0, 60, 16, 1, 'px')) +
          '<fieldset><legend>التصنيفات بالتتابع</legend><div class="chips">' + C.check('التكبيس', 'r_likes', true) + C.check('العملات', 'r_coins', true) + C.check('المشاركة', 'r_shares', false) + C.check('التعليقات', 'r_comments', false) + '</div></fieldset>' +
          C.field('مدة كل تصنيف (ثانية)', C.input('each', 15, ' type="number" min="5"')) + '<button type="button" class="btn primary" data-save>حفظ</button></form></div>';
    }
  };

  /* ---------- 13.7 مشغل الأغاني ---------- */
  var musicTimer = null;
  function mmss(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  VIEWS.music = {
    render: function () {
      var m = state.music, cur = m.current;
      return C.pageHeader({ eyebrow: 'MUSIC', title: 'مشغل الأغاني', desc: 'المشاهدين يطلبون أغانيهم من الشات، وأنت تتحكم بكل شي.', action: '<span class="chip-status">' + icon('play') + 'YouTube PLAYER</span>' }) +
        '<div class="grid g2">' +
          C.panel('غرفة التحكم', '<form class="flex-row" data-music-add><input class="input" name="song" placeholder="اسم الأغنية أو رابط YouTube" aria-label="أغنية"><button class="btn primary">' + icon('plus') + 'إضافة إلى الانتظار</button></form>' +
            '<div class="music-now"><div class="cover"></div><div><b style="font-size:13px">' + esc(cur ? cur.title : 'ما فيه أغنية') + '</b><br><small style="font-size:10px;color:var(--muted-2)">' + esc(cur ? 'طلب: ' + cur.by : 'أضف أغنية أو انتظر طلبات الشات') + '</small>' +
              '<div class="progress" style="margin-top:8px;height:6px"><i data-mprog style="width:' + (cur ? m.pos / cur.len * 100 : 0) + '%"></i></div><div class="legend"><span data-mpos>' + mmss(m.pos) + '</span><span class="count">' + mmss(cur ? cur.len : 0) + '</span></div></div></div>' +
            '<div class="row-btns"><button type="button" class="btn" data-mplay>' + icon(m.playing ? 'pause' : 'play') + (m.playing ? 'إيقاف مؤقت' : 'استئناف') + '</button><button type="button" class="btn" data-mnext>' + icon('next') + 'التالي</button><button type="button" class="btn danger" data-mclear>إفراغ القائمة</button></div>' +
            C.field('مستوى الصوت', C.range('vol', 0, 100, 70, 1, '%')) +
            '<h3 style="font-size:12px">قائمة الانتظار (' + m.queue.length + ')</h3>' + (m.queue.length ? '<div class="list">' + m.queue.map(function (s, i) { return '<div class="list-item"><b>' + (i + 1) + '</b><div>' + esc(s.title) + '<br><small>' + esc(s.by) + '</small></div><span class="end">' + mmss(s.len) + '</span></div>'; }).join('') + '</div>' : C.empty('القائمة فاضية')) +
            '<details><summary>رابط مصدر الصوت</summary><div style="margin-top:8px">' + C.sourceLink('مصدر الصوت', 'music-audio', 'أي مقاس (صوت فقط)') + '</div></details>', { attrs: ' data-form' }) +
          C.panel('ويدجت الأغنية الحالية', C.designButton('تصاميم ويدجت الأغنية', 12) +
            '<div class="stage" style="aspect-ratio:3/1"><div class="music-now" style="width:86%;background:rgba(14,13,19,.6);color:#f3eff8"><div class="cover"></div><div><canvas data-waves height="34"></canvas><b style="font-size:12px">' + esc(cur ? cur.title : 'اسم الأغنية') + '</b><br><small style="font-size:10px;color:#a99bb8">' + esc(cur ? cur.by : 'الفنان') + ' · ' + mmss(cur ? cur.len : 200) + '</small></div></div></div>' +
            C.field('العنوان الفرعي', C.select('sub', ['اسم طالب الأغنية', 'اسم الفنان', 'بدون'], 'اسم طالب الأغنية')) + C.toggle('إظهار في المصدر', 'show', true) +
            '<fieldset><legend>الألوان</legend><div class="color-grid">' + ['الخلفية', 'العنوان', 'النص', 'الموجات', 'الشريط', 'الإطار', 'الظل'].map(function (l, i) { return C.color(l, 'mc' + i, ['#14121a', '#f3eff8', '#a99bb8', '#cfc3dc', '#8d7fa3', '#42394f', '#000000'][i]); }).join('') + '</div><button type="button" class="btn sm ghost" style="align-self:flex-start">استعادة الأصل</button></fieldset>' + C.sourceLink('رابط الويدجت', 'music', '600×200'), { attrs: ' data-form' }) +
        '</div>' +
        C.panel('صلاحيات الشات', C.toggle('تفعيل أوامر الشات', 'cmds', true) + '<div class="grid g2">' + C.roleChoices('من يطلب أغنية؟', 'req', ['all']) + C.roleChoices('من يتحكم؟', 'ctl', ['mods', 'owner']) + '</div>' +
          '<div class="grid g3">' + C.field('الفاصل لكل مستخدم (ثانية)', C.input('cool', 60, ' type="number" min="0"')) + C.field('سعة الانتظار', C.input('cap', 20, ' type="number" min="1"')) + C.field('أقصى مدة للأغنية (دقيقة)', C.input('maxlen', 6, ' type="number" min="1"')) + '</div><button type="button" class="btn primary" data-save style="align-self:flex-start">حفظ</button>', { attrs: ' data-form' }) +
        '<details class="panel"><summary>أوامر الشات</summary><div class="table-wrap" style="margin-top:10px"><table class="data"><thead><tr><th>الأمر</th><th>الوصف</th></tr></thead><tbody>' +
          [['!sr اسم الأغنية', 'طلب أغنية'], ['!skip', 'تخطي (للمتحكمين)'], ['!song', 'وش الأغنية الحين'], ['!queue', 'عدد الأغاني بالانتظار'], ['!vol 50', 'تغيير الصوت (للمتحكمين)']].map(function (r) { return '<tr><td dir="ltr" style="text-align:right"><code>' + r[0] + '</code></td><td>' + r[1] + '</td></tr>'; }).join('') + '</tbody></table></div></details>';
    },
    mount: function (root) {
      var m = state.music;
      $('[data-music-add]', root).onsubmit = function (e) {
        e.preventDefault();
        var v = this.elements.song.value.trim();
        if (!v) return;
        var s = { title: /youtu/.test(v) ? 'أغنية من YouTube' : v, by: state.user.name, len: 150 + Math.floor(Math.random() * 120) };
        if (!m.current) { m.current = s; m.pos = 0; m.playing = true; } else m.queue.push(s);
        persist(); render(current); toast('تمت الإضافة', 'music');
      };
      $('[data-mplay]', root).onclick = function () { if (!m.current) return toast('أضف أغنية أول'); m.playing = !m.playing; persist(); render(current); };
      $('[data-mnext]', root).onclick = function () { m.current = m.queue.shift() || null; m.pos = 0; m.playing = !!m.current; persist(); render(current); };
      $('[data-mclear]', root).onclick = function () { m.queue = []; persist(); render(current); toast('تم إفراغ القائمة'); };
      clearInterval(musicTimer);
      var cv = $('[data-waves]', root), ctx = cv.getContext('2d'), phase = 0;
      cv.width = cv.clientWidth || 200;
      musicTimer = setInterval(function () {
        if (current.view !== 'music') { clearInterval(musicTimer); return; }
        ctx.clearRect(0, 0, cv.width, 34);
        ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--lav-l') || '#cfc3dc';
        for (var i = 0; i < cv.width; i += 5) {
          var h = m.playing ? 4 + Math.abs(Math.sin(i * .09 + phase) * Math.cos(i * .03 - phase * .7)) * 26 : 3;
          ctx.fillRect(i, 34 - h, 3, h);
        }
        phase += .12;
        if (m.playing && m.current) {
          m.pos += .1;
          if (m.pos >= m.current.len) { m.current = m.queue.shift() || null; m.pos = 0; m.playing = !!m.current; persist(); render(current); return; }
          var bar = $('[data-mprog]', root), pos = $('[data-mpos]', root);
          if (bar) bar.style.width = (m.pos / m.current.len * 100) + '%';
          if (pos) pos.textContent = mmss(m.pos);
        }
      }, 100);
    }
  };

  /* ---------- 13.8 ألعاب البث ---------- */
  VIEWS.games = {
    render: function () {
      var games = [['روليت الإقصاء', '../elimination-roulette-cover.png', '../games.html'], ['كود نيمز', '../codenames-cover.png', '../games.html'], ['خلية الحروف', '../letters-cell-cover.png', '../games.html'], ['توب تن', '../top-ten-cover.png', '../games.html']];
      return C.pageHeader({ eyebrow: 'STREAM GAMES', title: 'ألعاب البث', desc: 'ألعاب جماعية يتفاعل معها جمهورك بالتعليقات والهدايا — من منظومة ألعاب أيمن.', action: '<div class="row-btns"><a class="btn primary" href="../discord-games.html">' + icon('arena') + 'فتح ساحة الألعاب</a><a class="btn" href="../profile.html">' + icon('user') + 'ملفي الشخصي</a></div>' }) +
        '<div class="grid g2">' + games.map(function (g) {
          return '<article class="panel game-card"><div class="cover" style="background-image:url(\'' + g[1] + '\')"></div><div class="body"><h3>' + g[0] + '</h3><a class="btn sm primary" href="' + g[2] + '">' + icon('play') + 'العب</a></div></article>';
        }).join('') + '</div>';
    }
  };

  /* ---------- 13.9 السباثون ---------- */
  var subTimer = null;
  function hms(s) { s = Math.max(0, Math.floor(s)); return [Math.floor(s / 3600), Math.floor(s % 3600 / 60), s % 60].map(function (x) { return ('0' + x).slice(-2); }).join(' : '); }
  VIEWS.subathon = {
    render: function () {
      var sb = state.subathon;
      return C.pageHeader({ eyebrow: 'SUBATHON', title: 'السباثون', desc: 'تايمر يزيد وقت بثك مع كل دعم أو متابعة.', action: '<span class="chip-status"><i class="status-dot' + (sb.running ? ' on' : ' warn') + '"></i>' + (sb.running ? 'يعمل الآن' : 'جاهز للبدء') + '</span>' }) +
        '<div class="grid g2">' +
          C.panel('تايمر البث', '<div class="timer" data-timer>' + hms(sb.remaining) + '</div>' +
            '<div class="row-btns"><button type="button" class="btn primary" data-sb="start">▶ ' + (sb.startedAt ? 'استئناف' : 'بدء') + '</button><button type="button" class="btn" data-sb="pause">Ⅱ إيقاف</button><button type="button" class="btn danger" data-sb="reset">↺ إعادة ضبط</button></div>' +
            '<div class="flex-row"><input class="input" type="number" min="1" value="5" data-adj-n aria-label="المقدار" style="max-width:90px">' + C.select('unit', [['1', 'ثانية'], ['60', 'دقيقة'], ['3600', 'ساعة']], '60', ' data-adj-u aria-label="الوحدة" style="max-width:110px"') + '<button type="button" class="btn" data-adj="1">＋</button><button type="button" class="btn" data-adj="-1">−</button></div>' +
            '<div class="legend"><span>الوقت الحالي: <b data-now>' + new Date().toLocaleTimeString('ar-SA-u-nu-latn', { hour: '2-digit', minute: '2-digit' }) + '</b></span><span class="count">وقت البداية: ' + (sb.startedAt ? new Date(sb.startedAt).toLocaleTimeString('ar-SA-u-nu-latn', { hour: '2-digit', minute: '2-digit' }) : '—') + '</span></div>') +
          '<div style="display:flex;flex-direction:column;gap:12px">' + C.panel('رابط مصدر التايمر', C.sourceLink('رابط التايمر', 'subathon', '900×450')) +
          C.panel('كرت القواعد', '<button type="button" class="btn" style="align-self:flex-start" data-designs="تصاميم كرت القواعد" data-count="10">' + icon('sparkle') + 'تغيير تصميم الكرت</button>' +
            '<div class="rules-card"><div class="r h"><span>نوع التفاعل</span><span>المقدار</span><span>الوقت المضاف</span></div>' +
            [['متابعة', '1', '+30 ث'], ['هدية', '1 عملة', '+10 ث'], ['هدية', '100 عملة', '+20 د'], ['مشاركة', '1', '+15 ث'], ['تكبيس', '1000', '+1 د']].map(function (r) { return '<div class="r"><span>' + r[0] + '</span><span>' + r[1] + '</span><span>' + r[2] + '</span></div>'; }).join('') + '</div>' + C.sourceLink('رابط الكرت', 'subathon-card', '520×900')) + '</div>' +
        '</div>' +
        C.panel('قواعد الوقت والتصميم', '<div class="grid g3">' +
          [['متابعة جديدة', 'f', 30], ['كل عملة دعم', 'c', 10], ['مشاركة', 's', 15], ['كل 1000 تكبيس', 'l', 60], ['اشتراك Kick', 'k', 300], ['دونيشن (لكل 1$)', 'd', 60]].map(function (r) { return C.field(r[0] + ' (ثانية)', C.input('add_' + r[1], r[2], ' type="number" min="0"')); }).join('') +
          C.field('أقصى وقت (ساعة، 0 = بدون)', C.input('cap', 0, ' type="number" min="0"')) + C.field('خط العداد', C.select('font', ['القاهرة', 'IBM Plex', 'رقمي'], 'القاهرة')) + C.color('لون العداد', 'color', '#cfc3dc') + '</div>' +
          C.toggle('إظهار الوقت المضاف كتنبيه صغير', 'pop', true) + C.toggle('إيقاف التايمر تلقائيًا عند انقطاع البث', 'autopause', false) + '<button type="button" class="btn primary" data-save style="align-self:flex-start">حفظ القواعد</button>', { attrs: ' data-form' });
    },
    mount: function (root) {
      var sb = state.subathon;
      $$('[data-sb]', root).forEach(function (b) {
        b.onclick = function () {
          var a = b.dataset.sb;
          if (a === 'start') { sb.running = true; if (!sb.startedAt) sb.startedAt = Date.now(); }
          if (a === 'pause') sb.running = false;
          if (a === 'reset') { sb.running = false; sb.remaining = 3 * 3600; sb.startedAt = null; }
          persist(); render(current);
        };
      });
      $$('[data-adj]', root).forEach(function (b) {
        b.onclick = function () { sb.remaining = Math.max(0, sb.remaining + (+b.dataset.adj) * (+$('[data-adj-n]', root).value || 0) * (+$('[data-adj-u]', root).value)); persist(); $('[data-timer]', root).textContent = hms(sb.remaining); };
      });
      clearInterval(subTimer);
      subTimer = setInterval(function () {
        if (current.view !== 'subathon') { clearInterval(subTimer); return; }
        if (sb.running && sb.remaining > 0) { sb.remaining--; persist(); var t = $('[data-timer]', root); if (t) t.textContent = hms(sb.remaining); }
      }, 1000);
    }
  };

  /* ---------- 13.10 ستيكرات ورياكشنات ---------- */
  VIEWS.interactions = {
    render: function (p) {
      var tab = p.tab || 'stickers';
      var stickers = ['😂', '🔥', '❤️', '👏', '😍', '🥲', '😎', '💜', '🎉', '👑'];
      return C.pageHeader({ eyebrow: 'INTERACTIONS', title: 'ستيكرات ورياكشنات', desc: 'كل ستيكر يرسله جمهورك يقدر يشغّل صوت خاص فيه.' }) +
        '<div data-tabs-scope style="display:flex;flex-direction:column;gap:12px">' + C.subTabs([['stickers', 'ستيكرات'], ['reactions', 'رياكشنات'], ['perms', 'الصلاحيات']], tab) +
        '<section class="panel" data-form><div class="grid g3" style="align-items:end">' + C.toggle('تفعيل الأصوات', 'snd', true) + C.field('فترة الانتظار (ثانية)', C.input('cool', 3, ' type="number" min="0"')) + '<button type="button" class="btn primary" data-save>حفظ</button></div></section>' +
        '<div class="flex-row" style="flex-wrap:wrap"><span class="chip-status"><i class="status-dot' + (state.tiktok.connected ? ' on' : '') + '"></i>' + (state.tiktok.connected ? 'نستقبل الستيكرات' : 'اتصل ببثك عشان نكتشف ستيكراتك') + '</span><span class="chip-status">' + stickers.length + ' ستيكر</span><span class="chip-status">0 صوت مضاف</span><span class="row-btns" style="margin-inline-start:auto"><button type="button" class="btn sm" data-toast="تم التحديث">' + icon('refresh') + 'تحديث</button><button type="button" class="btn sm ghost" data-toast="التقرير يحتاج ربط السيرفر">' + icon('download') + 'تنزيل تقرير</button></span></div>' +
        C.pane('stickers', tab, C.panel('ستيكراتك المكتشفة', '<div class="grid g5">' + stickers.map(function (s) { return '<div class="panel" style="align-items:center;padding:12px"><span style="font-size:30px">' + s + '</span><button type="button" class="btn sm" data-toast="اختر ملف صوت بعد ربط السيرفر">' + icon('plus') + 'إضافة صوت</button></div>'; }).join('') + '</div>')) +
        C.pane('reactions', tab, C.panel('الرياكشنات', '<div class="grid g4">' + ['قلب', 'ضحك', 'تصفيق', 'نار'].map(function (r) { return '<div class="row-field"><span class="lbl">' + r + '</span><button type="button" class="btn sm">إضافة صوت</button></div>'; }).join('') + '</div>')) +
        C.pane('perms', tab, C.panel('من يقدر يشغّل الأصوات؟', C.roleChoices('الصلاحيات', 'who', ['all']), { attrs: ' data-form' })) +
        C.panel('مصدر الستيكرات', C.sourceLink('رابط مصدر الستيكرات', 'stickers', '1920×1080') + '<div class="row-btns"><button type="button" class="btn" data-toast="تم إرسال ستيكر تجريبي للمصدر">اختبار المصدر</button><span class="chip-status"><i class="status-dot"></i>المصدر غير متصل</span></div>') + '</div>';
    }
  };

  /* ---------- 13.11 الأوسمة ---------- */
  var BADGE_DESIGNS = ['هلال', 'نجمة', 'درع', 'تاج', 'ماسة', 'جناح', 'شعلة', 'قمر', 'صقر', 'نخلة', 'كريستال', 'برق', 'وردة', 'سيف', 'قلب', 'دائرة', 'سداسي', 'لؤلؤ', 'أسد', 'غيمة'];
  VIEWS.badges = {
    render: function (p) {
      var tab = p.tab || 'design';
      return C.pageHeader({ eyebrow: 'BADGES', title: 'الأوسمة وقاعة الشرف', desc: 'أوسمة بمستويات يكسبها جمهورك مع تفاعلهم.' }) +
        '<div data-tabs-scope style="display:flex;flex-direction:column;gap:12px">' + C.subTabs([['design', '✦ تخصيص الوسام'], ['order', 'ترتيب الأوسمة على البث'], ['viewers', 'قائمة المشاهدين']], tab) +
        C.pane('design', tab, '<div class="editor-preview" style="grid-template-columns:350px minmax(0,1fr)"><aside class="preview"><div class="panel badge-preview"><div class="badge-medal spin" data-medal>LV 3</div><b>' + esc(state.user.name) + '</b><small style="font-size:10px;color:var(--muted-2)">#1 · ' + BADGE_DESIGNS[state.sel.badgeDesign] + '</small>' +
          '<div class="row-btns"><button type="button" class="btn sm" data-medal-spin>إيقاف الحركة</button><button type="button" class="btn sm ghost" data-toast="الدخولية تشتغل على المصدر">معاينة الدخولية</button></div></div></aside>' +
          '<div class="editor"><section class="panel"><span class="step-no">01</span><h3 style="font-size:14px">اختر شكل الوسام</h3><div class="row-btns"><button type="button" class="btn sm primary">+ وسام جديد</button><span style="font-size:11px;color:var(--muted-2)">أوسمتي المحفوظة:</span><span class="chip active">الوسام الأساسي</span></div>' +
            '<div class="design-grid" style="grid-template-columns:repeat(auto-fill,minmax(96px,1fr))">' + BADGE_DESIGNS.map(function (d, i) { return '<button type="button" class="design-card' + (state.sel.badgeDesign === i ? ' active' : '') + '" data-badge-design="' + i + '"><div class="thumb" style="aspect-ratio:1">' + (i + 1) + '</div><b>' + d + '</b></button>'; }).join('') + '</div></section>' +
          '<section class="panel" data-form><span class="step-no">02</span><h3 style="font-size:14px">الاسم وشروط الاستحقاق</h3><div class="grid g3">' + C.field('مسمى الوسام', C.input('title', 'داعم فيرو')) +
            C.field('نوع التفاعل', C.select('kind', ['عملات', 'كومنت', 'أيام دخول', 'تكبيس'], 'عملات')) + C.field('العدد لكل لفل', C.input('per', 100, ' type="number" min="1"')) + '</div>' +
            '<fieldset><legend>ألوان خاصة</legend>' + C.toggle('تفعيل الألوان الخاصة', 'own', false) + '<div class="color-grid">' + C.color('الأول', 'b1', '#cfc3dc') + C.color('الثاني', 'b2', '#8d7fa3') + C.color('الثالث', 'b3', '#42394f') + '</div><button type="button" class="btn sm ghost" style="align-self:flex-start">إرجاع</button></fieldset>' +
            C.toggle('دخولية لحامل الوسام', 'entry', true, 'تظهر على الشاشة لما يعلّق أول مرة') + '<button type="button" class="btn primary" data-save style="align-self:flex-start">حفظ الوسام</button></section></div></div>') +
        C.pane('order', tab, C.panel('ترتيب الأوسمة على البث', C.positionControls('bo') + C.sourceLink('رابط قاعة الشرف', 'badges', '600×800'), { attrs: ' data-form' })) +
        C.pane('viewers', tab, C.panel('قائمة المشاهدين', Object.keys(state.supporters).length ? '<div class="list">' + Object.keys(state.supporters).map(function (n) { return '<div class="list-item"><span class="avatar">' + initial(n) + '</span><b>' + esc(n) + '</b><span class="end">LV ' + Math.max(1, Math.floor(state.supporters[n] / 100)) + '</span></div>'; }).join('') + '</div>' : C.empty('المشاهدين يظهرون هنا بعد أول تفاعل'))) + '</div>';
    },
    mount: function (root) {
      $$('[data-badge-design]', root).forEach(function (b) { b.onclick = function () { state.sel.badgeDesign = +b.dataset.badgeDesign; persist(); render(current); }; });
      var spin = $('[data-medal-spin]', root);
      if (spin) spin.onclick = function () { var m = $('[data-medal]', root); m.classList.toggle('spin'); spin.textContent = m.classList.contains('spin') ? 'إيقاف الحركة' : 'تشغيل الحركة'; };
    }
  };

  /* ---------- 13.12 التصويت ---------- */
  VIEWS.poll = {
    render: function () {
      var pl = state.poll;
      var opts = pl.options.length ? pl.options : ['', ''];
      var stat = { idle: 'ما فيه جولة', running: 'جولة جارية', paused: 'متوقفة مؤقتًا', ended: 'انتهت' }[pl.status];
      return C.pageHeader({ eyebrow: 'POLL', title: 'التصويت', desc: 'جمهورك يصوّت بكتابة رقم الخيار بالشات.' }) +
        C.panel('مصدر البث', C.sourceLink('رابط التصويت', 'poll', '1920×1080') + '<span class="chip-status" style="align-self:flex-start"><i class="status-dot"></i>المصدر غير متصل</span>') +
        '<div class="grid g2"><div style="display:flex;flex-direction:column;gap:12px">' +
          C.panel('الجولة', '<div class="row-field"><span class="lbl">الحالة<small>' + esc(pl.question || 'بدون سؤال') + '</small></span><span class="badge' + (pl.status === 'running' ? ' ok' : '') + '">' + stat + '</span></div><div class="row-btns">' +
            [['paused', 'إيقاف مؤقت'], ['running', 'استئناف'], ['ended', 'إنهاء'], ['idle', 'إخفاء النتيجة']].map(function (b) { return '<button type="button" class="btn sm" data-poll-st="' + b[0] + '"' + (pl.status === 'idle' && b[0] !== 'idle' ? ' disabled' : '') + '>' + b[1] + '</button>'; }).join('') + '</div>') +
          '<form class="panel" data-poll-form data-form><h3 style="font-size:14px">إعداد الجولة</h3>' + C.field('السؤال', C.input('question', pl.question, ' required placeholder="مين أقوى لاعب الليلة؟"')) +
            '<div class="field"><span>الخيارات (2–4)</span><div class="list" data-opts>' + opts.map(function (o, i) { return pollOpt(i, o, opts.length); }).join('') + '</div><button type="button" class="btn sm" data-opt-add style="align-self:flex-start"' + (opts.length >= 4 ? ' disabled' : '') + '>＋ خيار</button></div>' +
            '<div class="grid g2">' + C.field('المدة (15–1800 ثانية)', C.input('dur', 60, ' type="number" min="15" max="1800" data-dur')) + C.field('مدة بقاء النتيجة (ثانية)', C.input('keep', 10, ' type="number" min="0"')) + '</div>' +
            '<div class="chips">' + [30, 60, 90, 180, 300].map(function (s) { return '<button type="button" class="chip" data-quick-dur="' + s + '">' + (s < 60 ? s + 'ث' : (s / 60) + 'د') + '</button>'; }).join('') + '</div>' +
            '<div class="radio-cards" style="grid-template-columns:repeat(3,1fr)">' + ['زجاجي', 'أشرطة', 'بطاقات'].map(function (d, i) { return '<label class="radio-card"><input type="radio" name="design" value="' + d + '"' + (!i ? ' checked' : '') + '><b>' + d + '</b></label>'; }).join('') + '</div>' +
            C.toggle('الأصوات', 'sounds', true) + '<div class="row-btns"><button class="btn primary">▶ بدء جولة جديدة</button><button type="button" class="btn" data-save>حفظ الإعداد فقط</button></div></form></div>' +
          C.panel('معاينة المصدر الحقيقي', C.select('orient', [['h', 'أفقي 16:9'], ['v', 'عمودي 9:16']], 'h', ' data-orient aria-label="الاتجاه"') +
            '<div class="stage" data-poll-stage><div class="alert-demo" style="min-width:60%;text-align:right"><div class="ad-name" style="margin-bottom:8px">' + esc(pl.question || 'سؤال التصويت') + '</div>' + opts.map(function (o, i) { var pct = [46, 31, 15, 8][i]; return '<div style="font-size:12px;margin:4px 0">' + (i + 1) + '. ' + esc(o || 'خيار ' + (i + 1)) + ' <small style="color:var(--muted-2)">' + pct + '%</small><div class="progress" style="height:6px"><i style="width:' + pct + '%"></i></div></div>'; }).join('') + '</div></div>' +
            '<div class="chips">' + ['جولة جارية', 'فائز', 'تعادل', 'بلا أصوات', 'إخفاء'].map(function (c, i) { return '<button type="button" class="chip' + (!i ? ' active' : '') + '" data-pv-state>' + c + '</button>'; }).join('') + '</div>' + C.toggle('صوت المعاينة', 'pvsnd', false)) +
        '</div>';
    },
    mount: function (root) {
      var pl = state.poll, form = $('[data-poll-form]', root);
      function readOpts() { return $$('[data-opt]', root).map(function (i) { return i.value; }); }
      $('[data-opt-add]', root).onclick = function () { pl.question = form.elements.question.value; pl.options = readOpts().concat(['']).slice(0, 4); persist(); render(current); };
      $$('[data-opt-del]', root).forEach(function (b) { b.onclick = function () { var o = readOpts(); o.splice(+b.dataset.optDel, 1); pl.question = form.elements.question.value; pl.options = o; persist(); render(current); }; });
      $$('[data-quick-dur]', root).forEach(function (b) { b.onclick = function () { $('[data-dur]', root).value = b.dataset.quickDur; }; });
      form.onsubmit = function (e) {
        e.preventDefault();
        var o = readOpts().filter(function (x) { return x.trim(); });
        if (o.length < 2) { toast('أضف خيارين على الأقل', 'close'); return; }
        pl.question = form.elements.question.value.trim(); pl.options = o; pl.status = 'running';
        persist(); render(current); toast('بدأت جولة التصويت', 'poll');
      };
      $$('[data-poll-st]', root).forEach(function (b) { b.onclick = function () { pl.status = b.dataset.pollSt; persist(); render(current); }; });
      $('[data-orient]', root).onchange = function () { $('[data-poll-stage]', root).classList.toggle('tall', this.value === 'v'); };
      $$('[data-pv-state]', root).forEach(function (b) { b.onclick = function () { $$('[data-pv-state]', root).forEach(function (x) { x.classList.toggle('active', x === b); }); }; });
    }
  };
  function pollOpt(i, val, n) {
    return '<div class="flex-row"><b style="width:20px;text-align:center">' + (i + 1) + '</b><input class="input" data-opt value="' + esc(val) + '" placeholder="خيار ' + (i + 1) + '" aria-label="خيار ' + (i + 1) + '"><button type="button" class="icon-btn" data-opt-del="' + i + '" aria-label="حذف الخيار"' + (n <= 2 ? ' disabled' : '') + '>' + icon('close') + '</button></div>';
  }

  /* ---------- 13.13 ميزات سطح المكتب ---------- */
  VIEWS.guardian = { render: function () { return C.pageHeader({ eyebrow: 'GUARDIAN', title: 'حارس البث', desc: 'يحمي بثك من الكلمات المسيئة والسبام تلقائيًا.' }) + C.desktopOnly('حارس البث'); } };
  VIEWS.bot = { render: function () { return C.pageHeader({ eyebrow: 'CHAT BOT', title: 'بوت الشات', desc: 'ردود تلقائية وأوامر مخصصة بشات بثك.' }) + C.desktopOnly('بوت الشات'); } };
  VIEWS.streamlabsDonations = { render: function () { return C.pageHeader({ eyebrow: 'STREAMLABS', title: 'دونيشن ستريم لابز', desc: 'عرض الدونيشن وQR الدعم على بثك.' }) + C.desktopOnly('دونيشن ستريم لابز'); } };
  VIEWS.videoCutout = { render: function () { return C.pageHeader({ eyebrow: 'CUTOUT', title: 'تفريغ الفيديوهات', desc: 'إزالة خلفية فيديوهات الأليرت محليًا على جهازك.' }) + C.desktopOnly('تفريغ الفيديوهات'); } };

  /* ---------- 13.14 التعليقات ---------- */
  VIEWS.chat = {
    render: function () {
      var msgs = [['نوره', 'مشرف', 'نورتوا البث 💜'], ['فهد', 'مشترك', 'كم باقي على الهدف؟'], ['ريم', '', 'أسطوري والله 🔥']];
      return C.pageHeader({ eyebrow: 'CHAT', title: 'التعليقات', desc: 'اعرض شات بثك فوق الشاشة بستايلك.' }) +
        '<div class="editor-preview" style="grid-template-columns:320px minmax(0,1fr)"><form class="panel" data-form><h3 style="font-size:14px">الإعدادات</h3>' +
          C.field('شكل الرسائل', C.select('style', ['زجاج', 'شريط جانبي', 'فقاعات'], 'زجاج')) + C.field('الخط', C.select('font', ['القاهرة', 'IBM Plex', 'تجوّل'], 'القاهرة')) + C.field('الحجم', C.range('size', 10, 32, 14, 1, 'px')) +
          '<div class="color-grid">' + C.color('الاسم', 'cn', '#cfc3dc') + C.color('النص', 'ct', '#f3eff8') + '</div>' + C.toggle('تمييز المشرفين', 'mods', true) + C.toggle('تمييز المشتركين', 'subs', true) +
          C.field('يوزرات مميزة', C.input('vip', '', ' placeholder="user1, user2"')) + C.color('الخلفية', 'bg', '#14121a') + C.field('الشفافية', C.range('alpha', 0, 1, .55, .05)) +
          C.field('عدد الرسائل', C.input('count', 8, ' type="number" min="1" max="30"')) + C.toggle('الصور', 'imgs', true) + '<button type="button" class="btn primary" data-save>حفظ</button></form>' +
        '<div class="editor">' + C.panel('المعاينة', '<div class="stage" style="place-items:end start;padding:16px"><div class="list" style="width:min(340px,90%)">' + msgs.map(function (m) {
          return '<article class="chat-message"><span class="avatar">' + initial(m[0]) + '</span><div><b>' + m[0] + '</b>' + (m[1] ? '<span class="role">' + m[1] + '</span>' : '') + '<p>' + m[2] + '</p></div></article>';
        }).join('') + '</div></div>') +
        C.panel('تعليقات بثك', state.history.filter(function (e) { return e.type === 'comment'; }).length ? '<div class="list">' + state.history.filter(function (e) { return e.type === 'comment'; }).slice(0, 8).map(function (e) { return '<div class="list-item"><span class="avatar">' + initial(e.name) + '</span><div><b>' + esc(e.name) + '</b><br><small>' + esc(e.text) + '</small></div><small class="end">' + ago(e.t) + '</small></div>'; }).join('') + '</div>' : C.empty('بانتظار أول تعليق من بثك.')) +
        C.panel('رابط المصدر', C.sourceLink('رابط التعليقات', 'chat', '500×800')) + '</div></div>';
    }
  };

  /* ---------- 13.15 التركيبات ---------- */
  VIEWS.widgets = {
    render: function () {
      var els = [['نافورة القلوب', '💜'], ['نافورة التكبيس', '👍'], ['مطر الهدايا', '🎁'], ['ألعاب نارية', '🎆'], ['فقاعات', '🫧'], ['نجوم', '✨'], ['ورود', '🌹'], ['برق', '⚡']];
      return C.pageHeader({ eyebrow: 'WIDGETS', title: 'التركيبات', desc: 'تأثيرات وعناصر متحركة تتفاعل مع بثك.' }) +
        '<section class="panel" data-form><div class="grid g3" style="align-items:end">' + C.field('حساب التواصل', C.input('handle', '', ' placeholder="@username" dir="ltr"')) + C.color('اللون العام', 'color', '#a99bb8') + '<button type="button" class="btn primary" data-save>حفظ</button></div></section>' +
        C.panel('الشريط الإخباري', '<div class="ticker"><span>أهلًا بكم في بث ' + esc(state.user.name) + ' · تابعوا الحساب · الهدف اليوم 1,000 متابع 💜</span></div><button type="button" class="btn" style="align-self:flex-start" data-designs="ألوان وإعدادات الشريط" data-count="8">تغيير الألوان والإعدادات</button>' + C.sourceLink('رابط الشريط', 'ticker', '1920×80')) +
        '<div class="grid g4">' + els.map(function (e, i) {
          return '<section class="panel" data-form><div class="stage" data-fx><span style="font-size:40px">' + e[1] + '</span></div><h3 style="font-size:13px">' + e[0] + '</h3><button type="button" class="btn sm" data-fx-play>▶ معاينة الحركة</button>' +
            '<div class="grid g2">' + C.color('اللون', 'w' + i + '_c', '#cfc3dc') + C.field('المدة (ث)', C.input('w' + i + '_d', 4, ' type="number" min="1"')) + '</div>' + C.toggle('تفعيل', 'w' + i + '_on', i < 2) +
            '<button type="button" class="btn primary sm" data-save>حفظ التركيبة</button>' + C.sourceLink('الرابط', 'fx-' + i, '1920×1080') + '</section>';
        }).join('') + '</div>';
    },
    mount: function (root) {
      $$('[data-fx-play]', root).forEach(function (b) {
        b.onclick = function () {
          var s = b.parentNode.querySelector('[data-fx] span');
          s.animate([{ transform: 'translateY(40px) scale(.6)', opacity: 0 }, { transform: 'translateY(-10px) scale(1.2)', opacity: 1 }, { transform: 'translateY(-50px) scale(.8)', opacity: 0 }], { duration: 1400, easing: 'cubic-bezier(.16,1,.3,1)' });
        };
      });
    }
  };

  /* ---------- 13.16 ويدجت ---------- */
  VIEWS.donationWidgets = {
    render: function (p) {
      var tab = p.tab || 'link';
      var tabs = [['link', 'رابط الدونيشن'], ['last', 'آخر داعم'], ['prayer', 'الصلاة'], ['blood', 'FAKE BLOOD']];
      var sample = { link: 'ادعمني: veyro.app/' + esc(state.user.name), last: 'آخر داعم: نوره · 50 🪙', prayer: 'باقي على صلاة العصر 00:42', blood: '🩸 FAKE BLOOD' };
      return C.pageHeader({ eyebrow: 'WIDGETS', title: 'ويدجت', desc: 'ويدجت صغيرة ثابتة على شاشتك.' }) +
        '<div data-tabs-scope style="display:flex;flex-direction:column;gap:12px">' + C.subTabs(tabs, tab) +
        tabs.map(function (t) {
          return C.pane(t[0], tab, '<div class="grid g2">' + C.panel('المعاينة', '<div class="stage" style="aspect-ratio:3/1"><div class="alert-demo"><div class="ad-msg">' + sample[t[0]] + '</div></div></div>' +
              '<button type="button" class="btn" style="align-self:flex-start" data-designs="تصاميم ' + t[1] + '" data-count="21">' + icon('sparkle') + 'تغيير التصميم</button>' + C.sourceLink('رابط ' + t[1], 'dw-' + t[0], '600×200')) +
            '<form class="panel" data-form>' + C.field('العبارة', C.input(t[0] + '_text', sample[t[0]].replace(/<[^>]+>/g, ''), ' data-bind-scope')) + '<div class="color-grid">' + C.color('النص', t[0] + '_c1', '#f3eff8') + C.color('الخلفية', t[0] + '_c2', '#14121a') + C.color('التمييز', t[0] + '_c3', '#a99bb8') + '</div>' +
              C.field('الحجم', C.range(t[0] + '_s', 10, 60, 20, 1, 'px')) + C.field('سرعة الحركة', C.range(t[0] + '_sp', 1, 10, 5)) + C.toggle('الحركة', t[0] + '_anim', true) + C.field('الخط', C.select(t[0] + '_f', ['القاهرة', 'IBM Plex'], 'القاهرة')) + '<button type="button" class="btn primary" data-save>حفظ</button></form></div>');
        }).join('') + '</div>';
    }
  };

  /* ---------- 13.17 ربط ستريم لابز ---------- */
  VIEWS.streamlabs = {
    render: function () {
      var linked = !!(state.forms.streamlabs && state.forms.streamlabs.linked);
      return C.pageHeader({ eyebrow: 'STREAMLABS', title: 'ربط ستريم لابز', desc: 'استقبل دونيشن ستريم لابز داخل فيرو وشغّل عليها أليرتات وأهداف.' }) +
        '<div class="grid g2">' + C.panel('حالة الربط', '<span class="badge ' + (linked ? 'ok' : 'bad') + '" style="align-self:flex-start">' + (linked ? 'مربوط' : 'غير مربوط') + '</span><button type="button" class="btn primary lg" style="align-self:flex-start" data-sl-link>' + (linked ? 'فك الربط' : 'ربط حساب Streamlabs') + '</button><small style="font-size:10px;color:var(--muted-2)">نطلب صلاحية قراءة الدونيشن فقط. ما نقدر نسحب أو نحوّل أي مبلغ.</small>') +
        C.panel('قبل الربط', '<ol style="margin:0;padding-inline-start:20px;font-size:12px;line-height:2"><li>سجّل دخولك في streamlabs.com بنفس حساب البث.</li><li>اضغط «ربط حساب Streamlabs» ووافق.</li><li>جرّب دونيشن تجريبي من لوحة ستريم لابز.</li><li>اربط الدونيشن بإجراء أو هدف من فيرو.</li></ol>') + '</div>';
    },
    mount: function (root) {
      $('[data-sl-link]', root).onclick = function () { var f = state.forms.streamlabs = state.forms.streamlabs || {}; f.linked = !f.linked; persist(); render(current); toast(f.linked ? 'تم الربط (تجريبي)' : 'تم فك الربط'); };
    }
  };

  /* ---------- 13.18 آخر الأحداث ---------- */
  VIEWS.latest = {
    render: function () {
      var lbl = { like: 'تكبيس', gift: 'هدية', follow: 'متابعة', comment: 'تعليق', share: 'مشاركة' };
      return C.pageHeader({ eyebrow: 'EVENTS', title: 'آخر الأحداث', desc: 'سجل كل تفاعلات بثك لحظة بلحظة.' }) +
        C.panel('سجل التفاعلات', state.history.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>المتفاعل</th><th>النوع</th><th>التفاصيل</th><th>الوقت</th></tr></thead><tbody>' + state.history.slice(0, 40).map(function (e) {
          return '<tr><td>' + esc(e.name) + '</td><td><span class="badge">' + lbl[e.type] + '</span></td><td>' + (e.gift ? esc(e.gift) + ' · ' + e.value + ' 🪙' : e.text ? esc(e.text) : e.type === 'like' ? e.value + ' لايك' : '—') + '</td><td>' + ago(e.t) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : C.empty('ما فيه أحداث للحين — جرّب «محاكاة» من الشريط العلوي.')) +
        C.panel('رابط المصدر', C.sourceLink('رابط آخر الأحداث', 'latest', '400×600'));
    }
  };

  /* ---------- 13.19 إحصائيات البث ---------- */
  VIEWS.stats = {
    render: function () {
      var s = state.stats;
      var tops = Object.keys(state.supporters).sort(function (a, b) { return state.supporters[b] - state.supporters[a]; }).slice(0, 5);
      return C.pageHeader({ eyebrow: 'STREAM STATS', title: 'إحصائيات البث', desc: 'بطاقة ختام البث: شكر لجمهورك بأرقام بثك الحقيقية.' }) +
        '<div class="editor-preview"><form class="panel" data-form><div class="field"><span>الخلفية</span><div class="radio-cards" style="grid-template-columns:repeat(5,1fr)">' +
          [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (i) { return '<label class="radio-card" style="padding:6px"><input type="radio" name="bg" value="' + i + '"' + (i === 1 ? ' checked' : '') + '><span class="theme-swatch" style="height:36px;background:var(--hero-bg);filter:hue-rotate(' + (i * 30) + 'deg)"></span></label>'; }).join('') + '</div></div>' +
          '<div class="grid g2">' + C.field('رفع خلفية', '<input class="input" type="file" accept="image/*">') + C.field('الاسم أو اليوزر', C.input('name', state.user.name, ' data-bind=".end-name"')) +
          '<div class="span-all">' + C.field('رسالة الشكر', C.input('thanks', 'شكرًا لكل من حضر الليلة 💜', ' data-bind=".end-thanks"')) + '</div>' +
          C.field('عدد الأشخاص', C.select('people', ['3', '5', '10'], '5')) + C.field('أطول مشاهدة', C.select('watch', ['هذا البث', 'الأسبوع', 'الشهر'], 'هذا البث')) + '</div>' +
          '<button type="button" class="btn sm" style="align-self:flex-start" data-toast="تم تحديث صورتك من تيك توك">تحديث صورة صاحب البث</button>' +
          '<fieldset><legend>المتفاعلون في البطاقة</legend><div class="chips">' + C.check('أعلى الداعمين', 'p_top', true) + C.check('أكثر تكبيس', 'p_likes', true) + C.check('أكثر تعليق', 'p_comments', false) + C.check('أطول مشاهدة', 'p_watch', false) + '</div></fieldset>' +
          '<div class="chips">' + C.check('إخفاء الأرقام', 'hide_nums', false) + C.check('إظهار المدة', 'show_dur', true) + '</div>' +
          '<div class="color-grid">' + C.color('النص', 'c1', '#f3eff8') + C.color('التمييز', 'c2', '#cfc3dc') + '</div><button type="button" class="btn primary" data-save>حفظ</button></form>' +
        '<aside class="preview"><div class="panel"><h3 style="font-size:14px">معاينة بطاقة ختام البث</h3><div class="end-card"><span class="avatar" style="margin:0 auto;width:56px;height:56px;font-size:20px">' + initial(state.user.name) + '</span><b class="end-name" style="font-family:var(--font-head);font-size:18px">' + esc(state.user.name) + '</b><p class="end-thanks" style="font-size:12px;color:#cfc3dc">شكرًا لكل من حضر الليلة 💜</p>' +
          '<div class="mini-stats"><div class="mini-stat"><b>' + fmt(s.likes) + '</b><small>إعجاب</small></div><div class="mini-stat"><b>' + fmt(s.coins) + '</b><small>عملة</small></div><div class="mini-stat"><b>' + fmt(s.follows) + '</b><small>متابعة</small></div></div>' +
          '<div class="people">' + (tops.length ? tops.map(function (n) { return '<span class="avatar" title="' + esc(n) + '" style="width:32px;height:32px;font-size:12px">' + initial(n) + '</span>'; }).join('') : '<small style="font-size:10px;color:#a99bb8">المتفاعلون يظهرون هنا</small>') + '</div></div>' +
          '<button type="button" class="btn" data-toast="التنزيل كصورة يشتغل بعد ربط stats-card.js">' + icon('download') + 'تنزيل البطاقة</button></div></aside></div>';
    }
  };

  /* ---------- 13.20 حسابات السوشل ميديا ---------- */
  var SOCIALS = [['snap', 'سناب'], ['yt', 'يوتيوب'], ['tt', 'تيك توك'], ['ig', 'إنستغرام'], ['x', 'إكس'], ['twitch', 'تويتش'], ['discord', 'ديسكورد'], ['tg', 'تلقرام'], ['fb', 'فيسبوك'], ['kick', 'كيك']];
  VIEWS.socialMedia = {
    render: function () {
      var accs = (state.forms._social || [['tt', '@' + (state.tiktok.username || 'username')]]);
      var anims = ['انزلاق', 'تقريب', 'تلاشي', 'دوران', 'نطّة', 'موجة', 'كتابة', 'وميض', 'سحب', 'طي', 'لمعة'];
      return C.pageHeader({ eyebrow: 'SOCIAL', title: 'حسابات السوشل ميديا', desc: 'حساباتك تظهر بالتناوب على شاشتك بحركة ناعمة.' }) +
        '<div class="grid g2">' + C.panel('المعاينة', '<div class="stage play" data-social-stage><div class="social-preview"><span class="ico">' + esc((SOCIALS.filter(function (s) { return s[0] === accs[0][0]; })[0] || ['', '؟'])[1][0]) + '</span><b>' + esc(accs[0][1]) + '</b></div></div><button type="button" class="btn" style="align-self:flex-start" data-replay>↻ إعادة المعاينة</button>') +
          C.panel('اختر حركة الظهور', '<div class="design-grid" style="grid-template-columns:repeat(auto-fill,minmax(90px,1fr))">' + anims.map(function (a, i) { return '<button type="button" class="design-card' + (state.sel.socialAnim === i ? ' active' : '') + '" data-social-anim="' + i + '"><div class="thumb" style="aspect-ratio:2/1">' + (i + 1) + '</div><b>' + a + '</b></button>'; }).join('') + '</div>') + '</div>' +
        C.panel('رابط المصدر', C.sourceLink('رابط السوشل ميديا', 'social', '800×120')) +
        C.panel('حساباتك وترتيب ظهورها', '<div class="chips">' + SOCIALS.map(function (s) { return '<button type="button" class="chip" data-add-social="' + s[0] + '">＋ ' + s[1] + '</button>'; }).join('') + '</div>' +
          '<div class="list">' + accs.map(function (a, i) {
            var s = SOCIALS.filter(function (x) { return x[0] === a[0]; })[0];
            return '<div class="flex-row"><span class="chip active" style="min-width:90px">' + s[1] + '</span><input class="input" value="' + esc(a[1]) + '" data-social-val="' + i + '" dir="ltr" aria-label="حساب ' + s[1] + '"><button type="button" class="icon-btn" data-social-mv="' + i + ',-1" aria-label="أعلى"' + (!i ? ' disabled' : '') + '>' + icon('up') + '</button><button type="button" class="icon-btn" data-social-mv="' + i + ',1" aria-label="أسفل"' + (i === accs.length - 1 ? ' disabled' : '') + '>' + icon('down') + '</button><button type="button" class="icon-btn" data-social-del="' + i + '" aria-label="حذف">' + icon('trash') + '</button></div>';
          }).join('') + '</div>' +
          '<div class="grid g3" data-form>' + C.field('مدة كل حساب (ثانية)', C.input('each', 6, ' type="number" min="2"')) + C.field('الفاصل (ثانية)', C.input('gap', 30, ' type="number" min="0"')) + C.field('الحجم', C.range('size', 50, 200, 100, 1, '%')) + '</div>' +
          C.toggle('الحركة', 'anim', true) + C.toggle('الإظهار', 'show', true) + '<button type="button" class="btn primary" data-save-social style="align-self:flex-start">حفظ</button>');
    },
    mount: function (root) {
      var accs = state.forms._social || [['tt', '@' + (state.tiktok.username || 'username')]];
      function sync() { $$('[data-social-val]', root).forEach(function (i) { accs[+i.dataset.socialVal][1] = i.value; }); state.forms._social = accs; persist(); }
      $$('[data-add-social]', root).forEach(function (b) { b.onclick = function () { sync(); accs.push([b.dataset.addSocial, '@']); persist(); render(current); }; });
      $$('[data-social-del]', root).forEach(function (b) { b.onclick = function () { sync(); accs.splice(+b.dataset.socialDel, 1); if (!accs.length) accs.push(['tt', '@']); persist(); render(current); }; });
      $$('[data-social-mv]', root).forEach(function (b) { b.onclick = function () { sync(); var p = b.dataset.socialMv.split(','), i = +p[0], j = i + (+p[1]); var t = accs[i]; accs[i] = accs[j]; accs[j] = t; persist(); render(current); }; });
      $$('[data-social-anim]', root).forEach(function (b) { b.onclick = function () { state.sel.socialAnim = +b.dataset.socialAnim; persist(); render(current); }; });
      $('[data-replay]', root).onclick = function () { var s = $('[data-social-stage]', root); s.classList.remove('play'); void s.offsetWidth; s.classList.add('play'); };
      $('[data-save-social]', root).onclick = function () { sync(); saveForm(root, 'socialMedia'); };
    }
  };

  /* ---------- 13.21 القارئ الصوتي ---------- */
  VIEWS.tts = {
    render: function () {
      return C.pageHeader({ eyebrow: 'TEXT TO SPEECH', title: 'القارئ الصوتي', desc: 'يقرأ تعليقات جمهورك بصوت على البث.' }) +
        '<section class="panel" data-form><div class="flex-row" style="justify-content:space-between;flex-wrap:wrap">' + C.toggle('تفعيل قراءة التعليقات', 'on', true) + '<button type="button" class="btn primary" data-tts-test>▶ حفظ واختبار الصوت</button></div></section>' +
        '<div class="steps-grid" data-form>' +
          C.panel('', '<span class="step-no">01</span><h3 style="font-size:14px">شخصية الصوت</h3>' + C.field('اللغة', C.select('lang', [['ar', 'عربي'], ['en', 'English']], 'ar')) + C.field('مكتبة الأصوات', C.select('voice', ['صوت المتصفح الافتراضي', 'رجالي هادئ', 'نسائي واضح'], 'صوت المتصفح الافتراضي')) +
            C.field('السرعة', C.range('rate', .5, 2, 1, .1, 'x')) + C.field('النبرة', C.range('pitch', .5, 2, 1, .1)) + C.field('مستوى الصوت', C.range('volume', 0, 1, .9, .05))) +
          C.panel('', '<span class="step-no">02</span><h3 style="font-size:14px">من يستطيع التحدث؟</h3>' + C.roleChoices('الأدوار', 'who', ['all'])) +
          C.panel('', '<span class="step-no">03</span><h3 style="font-size:14px">قواعد التعليقات</h3>' + C.field('أي تعليقات تنقرأ؟', C.select('rule', ['أي تعليق', 'يبدأ بنقطة', 'يبدأ بشرطة', 'أمر مخصص'], 'أي تعليق')) + C.field('الأمر المخصص', C.input('cmd', '!say', ' dir="ltr"')) +
            '<div class="chips">' + C.check('تجاهل @', 'no_at', true) + C.check('تجاهل الإيموجي', 'no_emoji', true) + C.check('تجاهل الأرقام', 'no_nums', false) + '</div>') +
        '</div>' +
        '<section class="panel" data-form>' + C.field('قالب الرسالة', C.input('tpl', '{nickname} يقول: {comment}'), 'المتغيرات: {comment} {nickname} {username}') + '<button type="button" class="btn primary" data-save style="align-self:flex-start">حفظ</button></section>' +
        C.panel('مصدر الصوت', C.sourceLink('رابط مصدر الصوت', 'tts', 'أي مقاس (صوت فقط)'));
    },
    mount: function (root) {
      $('[data-tts-test]', root).onclick = function () {
        saveForm(root, 'tts');
        var f = state.forms.tts || {};
        if (!('speechSynthesis' in window)) return toast('متصفحك ما يدعم القراءة الصوتية');
        var u = new SpeechSynthesisUtterance((f.tpl || '{nickname} يقول: {comment}').replace('{nickname}', 'نوره').replace('{username}', 'noura').replace('{comment}', f.lang === 'en' ? 'hello from Veyro' : 'أهلًا من فيرو'));
        u.lang = f.lang === 'en' ? 'en-US' : 'ar-SA'; u.rate = +f.rate || 1; u.pitch = +f.pitch || 1; u.volume = f.volume == null ? .9 : +f.volume;
        speechSynthesis.cancel(); speechSynthesis.speak(u);
      };
    }
  };

  /* ---------- 13.22 تجميع الروابط (محرر مشهد) ---------- */
  var SCENE_TYPES = ['تصنيف المتفاعلين', 'الأهداف', 'التعليقات', 'آخر داعم', 'الأليرتات', 'الشريط الإخباري', 'السباثون', 'التصويت', 'مشغل الأغاني', 'السوشل ميديا', 'الستيكرات', 'آخر الأحداث', 'قاعة الشرف', 'نافورة القلوب', 'رابط الدونيشن', 'شات Kick', 'القارئ الصوتي', 'نص حر'];
  var sceneSel = null;
  VIEWS.scene = {
    render: function () {
      var sc = state.scene;
      return C.pageHeader({ eyebrow: 'SCENE', title: 'تجميع الروابط', desc: 'رتّب كل أدواتك في مشهد واحد، وانسخ رابط واحد بس لـOBS.' }) +
        '<section class="panel"><div class="flex-row" style="flex-wrap:wrap">' + C.select('res', [['h', 'أفقي 1920×1080'], ['v', 'طولي 1080×1920']], sc.res, ' data-scene-res aria-label="الدقة" style="max-width:200px"') +
          '<button type="button" class="btn primary" data-scene-save>حفظ التوزيع</button></div>' + C.sourceLink('المصدر الموحّد', 'scene', sc.res === 'v' ? '1080×1920' : '1920×1080') + '</section>' +
        '<div class="scene-editor"><aside class="panel"><h3 style="font-size:13px">الطبقات</h3><div class="row-btns"><button type="button" class="icon-btn" data-layer="del" aria-label="حذف">' + icon('close') + '</button><button type="button" class="icon-btn" data-layer="down" aria-label="للخلف">' + icon('down') + '</button><button type="button" class="icon-btn" data-layer="up" aria-label="للأمام">' + icon('up') + '</button></div>' +
          C.select('type', SCENE_TYPES, SCENE_TYPES[0], ' data-scene-type aria-label="نوع العنصر"') + '<button type="button" class="btn" data-scene-add>' + icon('plus') + 'إضافة عنصر</button>' +
          '<div class="list layer-list">' + sc.items.slice().reverse().map(function (it) { return '<div class="list-item' + (sceneSel === it.id ? ' sel' : '') + '" data-layer-pick="' + it.id + '">' + icon('scene') + esc(it.type) + '</div>'; }).join('') + '</div></aside>' +
        '<div class="scene-canvas' + (sc.res === 'v' ? ' tall' : '') + '" data-canvas>' + sc.items.map(function (it) {
          return '<div class="scene-item' + (sceneSel === it.id ? ' sel' : '') + '" data-item="' + it.id + '" style="left:' + it.x + '%;top:' + it.y + '%;width:' + it.w + '%;height:' + it.h + '%">' + esc(it.type) +
            ['nw', 'ne', 'sw', 'se'].map(function (h) { return '<span class="handle ' + h + '" data-h="' + h + '"></span>'; }).join('') + '</div>';
        }).join('') + '</div></div>';
    },
    mount: function (root) {
      var sc = state.scene, canvas = $('[data-canvas]', root);
      function find(id) { return sc.items.filter(function (i) { return i.id === id; })[0]; }
      $('[data-scene-res]', root).onchange = function () { sc.res = this.value; persist(); render(current); };
      $('[data-scene-save]', root).onclick = function () { persist(); toast('تم حفظ التوزيع', 'check'); };
      $('[data-scene-add]', root).onclick = function () { var it = { id: uid(), type: $('[data-scene-type]', root).value, x: 35, y: 35, w: 30, h: 22 }; sc.items.push(it); sceneSel = it.id; persist(); render(current); };
      $$('[data-layer-pick]', root).forEach(function (r) { r.onclick = function () { sceneSel = r.dataset.layerPick; render(current); }; });
      $$('[data-layer]', root).forEach(function (b) {
        b.onclick = function () {
          var i = sc.items.findIndex(function (x) { return x.id === sceneSel; });
          if (i < 0) return toast('اختر طبقة أول');
          var a = b.dataset.layer;
          if (a === 'del') { sc.items.splice(i, 1); sceneSel = null; }
          if (a === 'up' && i < sc.items.length - 1) sc.items.splice(i + 1, 0, sc.items.splice(i, 1)[0]);
          if (a === 'down' && i > 0) sc.items.splice(i - 1, 0, sc.items.splice(i, 1)[0]);
          persist(); render(current);
        };
      });
      // السحب وتغيير الحجم بالنسب المئوية (Pointer Events — يشتغل باللمس كمان)
      canvas.addEventListener('pointerdown', function (e) {
        var el = e.target.closest('[data-item]');
        if (!el) { sceneSel = null; $$('.scene-item', canvas).forEach(function (n) { n.classList.remove('sel'); }); return; }
        e.preventDefault();
        var it = find(el.dataset.item), handle = e.target.dataset.h;
        sceneSel = it.id;
        $$('.scene-item', canvas).forEach(function (n) { n.classList.toggle('sel', n === el); });
        $$('[data-layer-pick]', root).forEach(function (n) { n.classList.toggle('sel', n.dataset.layerPick === it.id); });
        var r = canvas.getBoundingClientRect(), sx = e.clientX, sy = e.clientY, o = { x: it.x, y: it.y, w: it.w, h: it.h };
        el.setPointerCapture(e.pointerId);
        function move(ev) {
          var dx = (ev.clientX - sx) / r.width * 100, dy = (ev.clientY - sy) / r.height * 100;
          if (!handle) { it.x = Math.min(100 - it.w, Math.max(0, o.x + dx)); it.y = Math.min(100 - it.h, Math.max(0, o.y + dy)); }
          else {
            if (handle.indexOf('e') > -1) it.w = Math.max(5, Math.min(100 - o.x, o.w + dx));
            if (handle.indexOf('s') > -1) it.h = Math.max(5, Math.min(100 - o.y, o.h + dy));
            if (handle.indexOf('w') > -1) { var nw = Math.max(5, o.w - dx); it.x = Math.max(0, o.x + o.w - nw); it.w = o.x + o.w - it.x; }
            if (handle.indexOf('n') > -1) { var nh = Math.max(5, o.h - dy); it.y = Math.max(0, o.y + o.h - nh); it.h = o.y + o.h - it.y; }
          }
          el.style.left = it.x + '%'; el.style.top = it.y + '%'; el.style.width = it.w + '%'; el.style.height = it.h + '%';
        }
        function up() { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); persist(); }
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
      });
    }
  };

  /* ---------------------------------------------------------------------- */
  /* الحفظ العام للنماذج                                                       */
  /* ---------------------------------------------------------------------- */
  function saveForm(root, view) {
    var prev = state.forms[view] || {};
    var data = {};
    $$('[data-form]', root).forEach(function (f) { Object.assign(data, collect(f)); });
    if (!$$('[data-form]', root).length) data = collect(root);
    state.forms[view] = Object.assign({}, prev, data);
    persist();
    $$('[data-save-state]', root).forEach(function (s) { s.textContent = 'الإعدادات محفوظة'; });
    toast('تم الحفظ', 'check');
  }

  /* ---------------------------------------------------------------------- */
  /* صفحة الدخول / التسجيل                                                    */
  /* ---------------------------------------------------------------------- */
  function renderAuth(mode) {
    mode = mode || 'login';
    var el = $('#auth-screen');
    el.innerHTML = '<div class="auth"><section class="auth-hero"><span class="eyebrow">VEYRO / LIVE STUDIO</span><h1>بثّك.<br>جمهورك.<br>شاشتك.</h1>' +
      '<p>أليرتات، أهداف، تصويت، وتصنيف المتفاعلين — كلها برابط واحد تضيفه لـOBS أو TikTok LIVE Studio.</p>' +
      '<div class="chips"><span class="chip active">أليرتات فيديو</span><span class="chip active">ربط TikTok وKick</span><span class="chip active">عربي بالكامل</span></div></section>' +
      '<div class="auth-side"><form class="auth-box glass" data-auth-form novalidate><img class="logo" src="brand/veyro-logo.webp" alt="Veyro">' +
      (mode === 'login'
        ? '<h2>أهلًا بعودتك</h2><p>سجّل دخولك بحساب ألعاب أيمن.</p>' + C.field('البريد الإلكتروني', C.input('email', '', ' type="email" required autocomplete="email" dir="ltr"')) + C.field('كلمة المرور', C.input('password', '', ' type="password" required autocomplete="current-password"')) +
          '<button class="btn primary lg block">تسجيل الدخول</button><a href="../login.html" style="font-size:12px;text-align:center">نسيت كلمة المرور؟</a><p class="switch-mode">ليس لديك حساب؟ <button type="button" data-auth-mode="signup">سجّل الآن</button></p>'
        : '<h2>حسابك يبدأ من هنا</h2><p>حساب واحد لفيرو وألعاب أيمن.</p>' + C.field('الاسم', C.input('name', '', ' required autocomplete="name"')) + C.field('نوع الحساب', C.select('kind', [['streamer', 'ستريمر'], ['player', 'لاعب']], 'streamer')) +
          C.field('البريد الإلكتروني', C.input('email', '', ' type="email" required autocomplete="email" dir="ltr"')) + C.field('كلمة المرور', C.input('password', '', ' type="password" required minlength="8" autocomplete="new-password"')) +
          '<button class="btn primary lg block">إنشاء الحساب</button><p class="switch-mode">لديك حساب؟ <button type="button" data-auth-mode="login">تسجيل الدخول</button></p>') +
      '</form><a class="promo-card" href="../games.html" style="max-width:439px;margin:0 auto;width:100%"><b>ألعاب البث</b><small>العب مع جمهورك من منظومة ألعاب أيمن ←</small></a>' +
      '<p class="auth-note">نسخة تجريبية: الدخول هنا محلي على جهازك فقط وما يرسل بياناتك لأي مكان. الربط الحقيقي بحساب ألعاب أيمن يجي بعد اعتماد التصميم.</p></div></div>';
    $$('[data-auth-mode]', el).forEach(function (b) { b.onclick = function () { renderAuth(b.dataset.authMode); }; });
    $('[data-auth-form]', el).onsubmit = function (e) {
      e.preventDefault();
      if (!this.checkValidity()) { this.reportValidity(); return; }
      var fe = this.elements;
      var name = fe.name && fe.name.value ? fe.name.value.trim() : (fe.email.value.split('@')[0] || 'ستريمر');
      state.user = { name: name, email: this.elements.email.value, role: this.elements.kind && this.elements.kind.value === 'player' ? 'لاعب' : 'صانع محتوى', plan: 'trial', expiresAt: Date.now() + 7 * DAY };
      persist(); showApp(); toast('أهلًا ' + name + '!', 'check');
    };
  }

  /* ---------------------------------------------------------------------- */
  /* المساعد العائم                                                           */
  /* ---------------------------------------------------------------------- */
  var ANSWERS = [
    [/obs|مصدر|يظهر|ما يطلع/i, 'تأكد إنك أضفت الرابط كـ Browser Source بالمقاس 1920×1080، وفعّل «Shutdown source when not visible» مطفي. إذا ما ظهر: كليك يمين على المصدر ← Refresh cache of current page.', 'scene'],
    [/تيك|tiktok|اتصال|ربط/i, 'اكتب يوزر البث في الشريط العلوي واضغط «اتصال». لازم تكون في بث مباشر فعلًا عشان يتصل.', 'home'],
    [/اشتراك|باق|سعر|دفع/i, 'تقدر تشوف الباقات وتفعّل كود من صفحة «اشتراكاتي».', 'orders'],
    [/اليرت|أليرت|تنبيه/i, 'روح «الإجراءات» ← «إنشاء إجراء»، اختر الأليرت ونوع التفاعل، وانسخ رابط الشاشة.', 'actions'],
    [/صوت|قارئ|tts/i, 'القارئ الصوتي من «أدوات الاستوديو ← القارئ الصوتي». جرّب «حفظ واختبار الصوت».', 'tts']
  ];
  function renderAssistant(open) {
    var a = $('#assistant');
    a.innerHTML = (open ? '<section class="assistant-panel" role="dialog" aria-label="مساعد فيرو"><header><img src="brand/veyro-icon.png" alt=""><div><b>مساعد فيرو</b><small>إعداد البث وحل مشاكل المصادر</small></div><button type="button" class="icon-btn" data-asst-close aria-label="إغلاق">' + icon('close') + '</button></header>' +
      '<div class="thread" data-thread><div class="msg bot">هلا ' + esc(state.user ? state.user.name : '') + '! وش تحتاج؟ اختر من الاقتراحات أو اكتب سؤالك.</div><div class="quick-replies">' +
      ['المصدر ما يظهر في OBS', 'كيف أربط تيك توك؟', 'كيف أسوي أليرت؟', 'الاشتراكات'].map(function (q) { return '<button type="button" class="chip" data-qr>' + q + '</button>'; }).join('') + '</div></div>' +
      '<form class="composer" data-composer><textarea class="input" name="m" rows="1" placeholder="اكتب سؤالك…" aria-label="رسالة للمساعد"></textarea><button class="btn primary" aria-label="إرسال">' + icon('send') + '</button></form></section>' : '') +
      '<button type="button" class="assistant-fab" data-asst-toggle aria-expanded="' + !!open + '">✦ <span>مساعد فيرو</span></button>';
    if (!open) return;
    var thread = $('[data-thread]', a);
    function ask(text) {
      thread.insertAdjacentHTML('beforeend', '<div class="msg me">' + esc(text) + '</div>');
      var hit = ANSWERS.filter(function (x) { return x[0].test(text); })[0];
      setTimeout(function () {
        thread.insertAdjacentHTML('beforeend', '<div class="msg bot">' + esc(hit ? hit[1] : 'ما لقيت جواب جاهز لسؤالك. افتح تذكرة دعم وفريقنا يرد عليك.') + '<br><button type="button" class="btn sm" style="margin-top:6px" data-go="' + (hit ? hit[2] : 'support') + '">' + (hit ? 'افتح ' + TITLES[hit[2]] : 'الدعم الفني') + '</button></div>');
        thread.scrollTop = thread.scrollHeight;
      }, 350);
      thread.scrollTop = thread.scrollHeight;
    }
    $$('[data-qr]', a).forEach(function (b) { b.onclick = function () { ask(b.textContent); }; });
    var form = $('[data-composer]', a);
    form.onsubmit = function (e) { e.preventDefault(); var v = form.elements.m.value.trim(); if (v) { ask(v); form.elements.m.value = ''; } };
    form.elements.m.onkeydown = function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } };
    form.elements.m.focus();
  }

  /* ---------------------------------------------------------------------- */
  /* أحداث عامة (Event delegation)                                            */
  /* ---------------------------------------------------------------------- */
  function bindGlobal() {
    document.addEventListener('click', function (e) {
      var t = e.target;
      var link = t.closest('[data-view-link]');
      if (link && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
        e.preventDefault();
        var params = link.dataset.guide ? { guide: link.dataset.guide } : {};
        go(link.dataset.viewLink, params);
        return;
      }
      var b;
      if ((b = t.closest('[data-go]'))) { if (modal.el.open) modal.close(); go(b.dataset.go); return; }
      if ((b = t.closest('[data-copy]'))) {
        var v = b.dataset.copy;
        (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(function () { toast('تم نسخ الرابط', 'copy'); }, function () {
          var inp = b.parentNode.querySelector('input'); inp.select(); try { document.execCommand('copy'); toast('تم نسخ الرابط', 'copy'); } catch (er) { toast('انسخ الرابط يدويًا'); }
        });
        return;
      }
      if ((b = t.closest('[data-close]'))) { modal.close(); return; }
      if ((b = t.closest('[data-save]'))) { saveForm($('#content'), current.view); return; }
      if ((b = t.closest('[data-toast]'))) { toast(b.dataset.toast); return; }
      if ((b = t.closest('[data-designs]'))) { openDesignPicker(b.dataset.designs, +b.dataset.count || 12); return; }
      if ((b = t.closest('[data-use-alert]'))) { if (modal.el.open) modal.close(); openActionModal(b.dataset.useAlert); return; }
      if ((b = t.closest('[data-new-ticket]'))) { openNewTicket(b.dataset.newTicket); return; }
      if ((b = t.closest('[data-download]'))) { toast('رابط تحميل التطبيق يتفعّل مع أول إصدار', 'download'); return; }
      if ((b = t.closest('[data-preview-play]'))) {
        var stage = b.closest('.preview, .panel').querySelector('.stage');
        stage.classList.remove('play'); void stage.offsetWidth; stage.classList.add('play');
        if (b.hasAttribute('data-sound')) beep();
        return;
      }
      if ((b = t.closest('.tabs [data-tab]'))) {
        var scope = b.closest('[data-tabs-scope]') || b.closest('.modal-body') || $('#content');
        $$('.tabs [data-tab]', scope).forEach(function (x) { x.classList.toggle('active', x === b); x.setAttribute('aria-selected', x === b); });
        $$('[data-pane]', scope).forEach(function (p) { p.hidden = p.dataset.pane !== b.dataset.tab; });
        return;
      }
      if ((b = t.closest('[data-hit]'))) { useHit(b); return; }
      if ((b = t.closest('[data-sim]'))) { simEvent(b.dataset.sim); toast('تم إرسال حدث تجريبي'); return; }
      if ((b = t.closest('[data-sim-reset]'))) {
        state.stats = JSON.parse(JSON.stringify(defaults.stats)); state.history = []; state.supporters = {};
        persist(); modal.close(); render(current); toast('تم تصفير بيانات المحاكاة'); return;
      }
      // الشريط العلوي
      if ((b = t.closest('[data-drawer]'))) { $('#layout').classList.add('drawer-open'); $('#drawer-close').focus(); return; }
      if (t.closest('#drawer-close') || t.closest('#nav-shade')) { $('#layout').classList.remove('drawer-open'); return; }
      if ((b = t.closest('[data-pref]'))) { var k = b.dataset.pref; prefs[k] = !prefs[k]; savePrefs(); applyPrefs(); renderTopbar(); toast(k === 'noMotion' ? (prefs.noMotion ? 'تم إيقاف الحركة' : 'تم تشغيل الحركة') : (prefs.noGlass ? 'تم إطفاء الشفافية' : 'تم تشغيل الشفافية')); return; }
      if (t.closest('[data-theme-modal]')) { openThemeModal(); return; }
      if (t.closest('[data-simulate]')) { openSimulate(); return; }
      if (t.closest('[data-logout]')) { state.user = null; persist(); setAutoSim(false); showAuth(); return; }
      if (t.closest('[data-tiktok-connect]')) { connectTikTok(); return; }
      if (t.closest('[data-tiktok-power]')) { if (state.tiktok.connected) { state.tiktok.connected = false; persist(); render(current); toast('تم قطع الاتصال'); } else connectTikTok(); return; }
      if (t.closest('[data-tiktok-link]')) { toast('ربط حساب TikTok يتم عبر توثيق ألعاب أيمن (قريبًا هنا)'); return; }
      if (t.closest('[data-kick-link]')) { state.kick.linked = !state.kick.linked; persist(); render(current); toast(state.kick.linked ? 'تم ربط Kick (تجريبي)' : 'تم فك ربط Kick'); return; }
      if (t.closest('[data-focus-conn]')) { var i = $('[name=tt_user]'); i.focus(); i.closest('.conn-group').animate([{ boxShadow: '0 0 0 0 var(--lav)' }, { boxShadow: '0 0 0 6px transparent' }], { duration: 900, iterations: 2 }); return; }
      if (t.closest('[data-asst-toggle]')) { renderAssistant(!$('.assistant-panel')); return; }
      if (t.closest('[data-asst-close]')) { renderAssistant(false); $('[data-asst-toggle]').focus(); return; }
      // إغلاق نتائج البحث عند الضغط برا
      if (!t.closest('.search')) { var sr = $('.search-results'); if (sr) sr.hidden = true; }
    });

    document.addEventListener('input', function (e) {
      var t = e.target;
      if (t.type === 'range') syncRange(t);
      if (t.matches('.search input')) updateSearch(t);
      // ربط بسيط بين حقل ونص المعاينة: data-bind=".selector"
      if (t.dataset.bind) {
        var scope = t.closest('.editor-preview') || t.closest('.modal-body') || $('#content');
        $$(t.dataset.bind, scope).forEach(function (n) { n.textContent = t.value.replace('{name}', state.user ? state.user.name : ''); });
      }
      if (t.closest('[data-form]')) $$('[data-save-state]').forEach(function (s) { s.textContent = 'تعديلات غير محفوظة'; });
    });

    document.addEventListener('keydown', function (e) {
      var si = $('.search input');
      if (e.key === '/' && si && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); si.focus(); return; }
      if (e.key === 'Escape') {
        if ($('#layout').classList.contains('drawer-open')) $('#layout').classList.remove('drawer-open');
        if ($('.assistant-panel') && !modal.el.open) renderAssistant(false);
        if (si && document.activeElement === si) { si.value = ''; $('.search-results').hidden = true; }
      }
      if (si && document.activeElement === si && /ArrowDown|ArrowUp|Enter/.test(e.key)) {
        var hits = $$('.search-results [data-hit]');
        if (!hits.length) { if (e.key === 'Enter') e.preventDefault(); return; }
        var on = hits.findIndex(function (h) { return h.classList.contains('on'); });
        if (e.key === 'Enter') { e.preventDefault(); useHit(hits[Math.max(0, on)]); return; }
        e.preventDefault();
        var n = (on + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
        hits.forEach(function (h, i) { h.classList.toggle('on', i === n); });
      }
    });
    document.addEventListener('submit', function (e) { if (e.target.matches('.search')) e.preventDefault(); });

    // إغلاق النافذة بالنقر على الخلفية
    modal.el.addEventListener('click', function (e) {
      if (e.target !== modal.el) return;
      var r = modal.el.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
    });
    window.addEventListener('popstate', function () { if (state.user) render(readRoute()); });
    setInterval(function () { if (state.user) renderCountdown(); }, 60000);
  }

  function connectTikTok() {
    var i = $('[name=tt_user]');
    var u = (i.value || '').trim().replace(/^@/, '');
    if (!u) { toast('اكتب يوزر البث أول'); i.focus(); return; }
    if (!/^[A-Za-z0-9._]{2,24}$/.test(u)) { toast('اليوزر فيه رموز غير مسموحة'); i.focus(); return; }
    state.tiktok = { username: u, connected: true };
    persist(); render(current); toast('متصل ببث @' + u + ' (تجريبي)', 'check');
  }

  var audioCtx;
  function beep() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(880, audioCtx.currentTime); o.frequency.exponentialRampToValueAtTime(1320, audioCtx.currentTime + .15);
      g.gain.setValueAtTime(.12, audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(.001, audioCtx.currentTime + .5);
      o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + .5);
    } catch (e) { /* ignore */ }
  }

  /* ---------------------------------------------------------------------- */
  /* التشغيل                                                                 */
  /* ---------------------------------------------------------------------- */
  function showAuth() {
    $('#layout').hidden = true;
    $('#assistant').innerHTML = '';
    $('#auth-screen').hidden = false;
    document.title = 'Veyro — تسجيل الدخول';
    renderAuth('login');
  }
  function showApp() {
    $('#auth-screen').hidden = true;
    $('#auth-screen').innerHTML = '';
    $('#layout').hidden = false;
    renderAssistant(false);
    render(readRoute());
  }

  modal.el = $('#modal');
  applyPrefs();
  bindGlobal();
  if (state.user) showApp(); else showAuth();
})();

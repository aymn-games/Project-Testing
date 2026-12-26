/**
 * متجر الإطارات (frames.html): بطاقات المنتجات بتصنيفات (الكل / الباكجات /
 * الدخوليات)، ونافذة تفاصيل لكل منتج، وتجربة الدخولية الحقيقية (js/agp-entrance.js
 * — نفس اللي يطلع باللوبي) باللون اللي يختاره الزائر.
 *
 * الشراء المباشر (js/agp-direct-pay.js): لو مفعّل للزائر، كل بطاقة فيها «شراء مباشر»
 * و«أضف للسلة» بدون وصف ولا نافذة تفاصيل، والمنتج ينضاف لحسابه بدون كود. السعر من
 * لوحة الأدمن (admin-store.html). لو مو مفعّل: نافذة التفاصيل وزرها يفتح صفحة المنتج بمتجر سلة (aymn.store) مباشرة، وبعد
 * الدفع يوصل كود استرداد AGP-XXXX-XXXX. منتج بدون رابط (url فاضي) يطلع «قريبًا».
 * السعر الفعلي يتحدد بسلة: لما ينتهي العرض (saleEnd) يختفي العدّاد والخصم ويرجع
 * السعر المعروض للسعر الأصلي، فلازم سعر سلة يرجع بنفس الوقت.
 *
 * البطاقات كلها بنفس المقاس (نفس شبكة بطاقات الألعاب .lib-grid).
 */
(function () {
  'use strict';

  /* ---------------------------------------------------------------- البيانات */

  // ألوان الدخوليات الجاهزة (نفس أسماء ومفاتيح backend ENTRANCE_CATALOG وبروفايل اللاعب).
  var COLORS = {
    blue: ['أزرق', '#3d8bff'], red: ['أحمر', '#ff4d4d'], green: ['أخضر', '#2fd47a'], purple: ['بنفسجي', '#9b6bff'],
    gold: ['ذهبي', '#e8b13c'], silver: ['فضي', '#c9d1dc'], rose: ['ذهبي وردي', '#e59a82'], pink: ['وردي', '#ff6fb4'],
    sky: ['سماوي', '#5ec2ff'], white: ['أبيض', '#f2f4f8']
  };

  // الدخوليات — url: رابط المنتج بسلة، price/oldPrice بالريال (null = ما ينعرض سعر).
  // hidden: true = ما تنعرض بالمتجر (الدخولية نفسها باقية تشتغل لمن يملكها).
  var ENTRANCES = [
    { key: 'royal', name: 'دخولية ملكي', short: 'عمود ضوء ذهبي ينزل عليك، ولمعات ذهبية تتساقط حول إطارك.',
      colors: ['gold', 'silver', 'rose'], text: 'حيّوا الملك', hue: 45, url: '', price: 59.98, oldPrice: null,
      feats: ['عمود ضوء ذهبي ينزل من فوق', 'غبار ذهبي ومطر لمعات', 'إطارك يطلع وسط الضوء'] },
    { key: 'nitro', name: 'دخولية نيترو', short: 'جزيئات زرقاء ولهب ينفجر وكرة نار، بصوت محرّك وانفجار.',
      colors: ['blue', 'red', 'green', 'purple'], text: 'وصل… افسحوا الطريق', hue: 215, sound: 'محرّك وانفجار', url: '', price: 59.98, oldPrice: null,
      feats: ['جزيئات تتجمّع ولهب ينفجر', 'كرة نار وجمر يتطاير', 'صوت محرّك وانفجار'] },
    { key: 'princess', name: 'دخولية الأميرة', short: 'أضواء ولمعات وردية ودخان ناعم، وفراشات مضيئة تطير حول إطارك.',
      colors: ['pink', 'purple', 'sky'], text: 'نوّرت الأميرة', hue: 330, url: '', price: 49.98, oldPrice: null,
      feats: ['أضواء ولمعات وردية', 'دخان ناعم', 'فراشات مضيئة تطير حولك'] },
    { key: 'storm', name: 'دخولية العاصفة', short: 'غيوم سوداء وصواعق حقيقية، وإطارك يطلع مع الصاعقة، بصوت رعد.',
      colors: ['white', 'blue', 'purple', 'red'], text: 'العاصفة وصلت', hue: 230, sound: 'رعد وكهرباء', url: '', price: 59.98, oldPrice: null,
      feats: ['غيوم سوداء تتحرك', 'صواعق حقيقية', 'صوت رعد وكهرباء'] },
    { key: 'notes', name: 'دخولية النوتات', short: 'موجة نوتات موسيقية مضيئة، وإطارك يركب الموجة ويستقر بالنص.',
      colors: ['gold', 'silver', 'pink', 'sky'], text: 'دخل على أنغام', hue: 280, url: '', price: null, hidden: true, oldPrice: null,
      feats: ['موجة نوتات موسيقية مضيئة', 'خطوط المدرج الموسيقي', 'إطارك يركب الموجة'] }
  ];

  var BUNDLES = [
    { key: 'spider', name: 'باكج سبايدر المتحرك', short: 'إطار اسم + بطاقة إقصاء + بطاقة فوز، بكود واحد.',
      img: 'assets/store/spider-bundle.webp', ribbon: 'إصدار محدود', hue: 355,
      url: 'https://aymn.store/ar/payment/p1222912956', price: 19.96, oldPrice: null,
      gallery: [['assets/store/spider-bundle.webp', 'صورة الباكج'], ['assets/elim-cards/elim-card-spider.webp', 'بطاقة الإقصاء المتحركة'],
        ['assets/win-cards/win-card-spider.webp', 'بطاقة الفوز المتحركة'], ['frame-spider-hero.png', 'إطار الاسم']],
      // tries: قطع الباكج: تنعرض كلها بالبطاقة، وزر «جرّب» يرسمها بصورة العميل واسمه — الثالث بكل عنصر من items نوع تجربته.
      tries: [{ kind: 'frame', ref: 'frame-spider-hero.png', image: 'frame-spider-hero.png', name: 'إطار سبايدر' },
        { kind: 'elim', ref: 'spider', image: 'assets/elim-cards/elim-card-spider.webp', name: 'بطاقة إقصاء متحركة' },
        { kind: 'win', ref: 'spider', image: 'assets/win-cards/win-card-spider.webp', name: 'بطاقة فوز متحركة' }],
      items: [['إطار سبايدر', 'إطار حصري لاسمك وصورتك في اللوبي، وتخصص الاسم اللي يطلع عليه: النص والخط واللون والحجم', 'frame'],
        ['بطاقة إقصاء متحركة', 'سبايدر يرمي شبكته على اللاعب اللي تقصيه، مع صوت خاص', 'elim'],
        ['بطاقة فوز متحركة', 'سبايدر يركض حول صورتك وينط فوقها لما تفوز', 'win']] }
  ];

  // الآيدي المميز — كل فئة منتج بسلة (التسليم «كود آيدي مميز: <الفئة>»، backend/premium-id).
  // salla: رقم المنتج بسلة (زر «اشتري الآن» يفتح صفحة الدفع p<الرقم>)، أو url: رابط المنتج — بدونهم «قريبًا بالمتجر». price بالريال.
  var PIDS = [
    { key: '1', tier: 1, name: 'آيدي مميز فردي', title: 'أسطوري', range: ['1', '9'], digits: 'خانة وحدة', ex: '7', hue: 70, url: '', salla: 766581356, price: 69.97, oldPrice: null,
      short: 'أندر آيدي بالمنصة: رقم من خانة وحدة، 9 أرقام بس.' },
    { key: '2', tier: 2, name: 'آيدي مميز ثنائي', title: 'ملكي', range: ['10', '99'], digits: 'خانتين', ex: '77', hue: 300, url: '', salla: 1665346801, price: 49.97, oldPrice: null,
      short: 'آيدي من خانتين بشارة «ملكي» تلمع وتنبض.' },
    { key: '3', tier: 3, name: 'آيدي مميز ثلاثي', title: 'ماسي', range: ['100', '999'], digits: 'ثلاث خانات', ex: '777', hue: 220, url: '', salla: 1138857950, price: 33.97, oldPrice: null,
      short: 'آيدي من ثلاث خانات بشارة «ماسي» اللامعة.' },
    { key: '4', tier: 4, name: 'آيدي مميز رباعي', title: 'زمردي', range: ['1,000', '9,999'], digits: 'أربع خانات', ex: '7777', hue: 155, url: '', salla: 1534656884, price: 23.97, oldPrice: null,
      short: 'آيدي من أربع خانات بشارة «زمردي».' },
    { key: '5', tier: 5, name: 'آيدي مميز خماسي', title: 'فضي', range: ['10,000', '99,999'], digits: 'خمس خانات', ex: '77777', hue: 260, url: '', salla: 1509988588, price: 15.97, oldPrice: null,
      short: 'آيدي من خمس خانات بدل الآيدي العادي (8 خانات).' }
  ];

  // ترتيب العرض: الدخوليات ثم الآيدي المميز ثم البكجات (نفس ترتيب بطاقات الأقسام فوق).
  var TABS = [['all', 'الكل'], ['entrances', 'الدخوليات'], ['ids', 'الآيدي المميز'], ['bundles', 'البكجات']];

  // بطاقات الأقسام فوق المنتجات (نفس أسماء أقسام متجر سلة aymn.store، و«الكل» أولها).
  // tab = تصنيف بهالصفحة، href = صفحة ثانية. النص (title/desc) يطلع بعنوان المنتجات تحت.
  var SECTIONS = [
    { key: 'all', title: 'الكل', desc: 'كل منتجات المتجر في مكان واحد', btn: 'عرض الكل', tab: 'all', hue: 265 },
    { key: 'frames', title: 'الإطارات والمقتنيات', desc: 'إطارات ومقتنيات تميّز حسابك وبثّك', btn: 'تصفّح الإطارات', href: 'https://aymn.store/', ext: true, hue: 215 },
    { key: 'entrances', title: 'الدخوليات', desc: 'دخوليات تظهر لحظة دخولك البث', btn: 'تصفّح الدخوليات', tab: 'entrances', hue: 30 },
    { key: 'ids', title: 'الآيدي المميز', desc: 'آيديات مميزة سهلة الحفظ', btn: 'تصفّح الآيديات', tab: 'ids', hue: 50 },
    { key: 'bundles', title: 'البكجات', desc: 'بكجات متكاملة بتصميم موحّد', btn: 'تصفّح البكجات', tab: 'bundles', hue: 345 },
    { key: 'subs', title: 'الاشتراكات', desc: 'اشتراكات ألعاب المنصة التفاعلية لبثّك', btn: 'تصفّح الاشتراكات', href: 'pricing.html', hue: 285 }
  ];
  function secOf(tab) { return SECTIONS.filter(function (c) { return c.tab === tab; })[0]; }
  function countTxt(n) { return n === 1 ? 'منتج واحد' : n === 2 ? 'منتجين' : n + (n <= 10 ? ' منتجات' : ' منتج'); }


  // طرق الدفع بمتجر سلة — الشعارات مرسومة هنا (بدون صور خارجية).
  var PAY = [
    ['mada', 'مدى', '<svg viewBox="0 0 64 24"><rect width="64" height="24" rx="5" fill="#fff"/><rect x="6" y="6" width="14" height="5" rx="1" fill="#84b740"/><rect x="6" y="13" width="14" height="5" rx="1" fill="#259bd6"/><text x="42" y="17" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="#27272a">mada</text></svg>'],
    ['applepay', 'Apple Pay', '<svg viewBox="0 0 64 24"><rect width="64" height="24" rx="5" fill="#000" stroke="rgba(255,255,255,.35)"/><path transform="translate(9 4) scale(.62)" fill="#fff" d="M16.4 12.7c0-2.8 2.3-4.1 2.4-4.2-1.3-1.9-3.3-2.2-4-2.2-1.7-.2-3.3 1-4.2 1-.9 0-2.2-1-3.6-.9-1.9 0-3.6 1.1-4.5 2.7-1.9 3.4-.5 8.3 1.4 11 .9 1.3 2 2.8 3.4 2.8 1.4-.1 1.9-.9 3.6-.9 1.7 0 2.1.9 3.6.9 1.5 0 2.4-1.3 3.3-2.7 1-1.5 1.5-3 1.5-3.1-.1 0-2.9-1.1-2.9-4.4zM13.7 4.6c.8-.9 1.3-2.2 1.1-3.5-1.1 0-2.4.7-3.2 1.7-.7.8-1.3 2.1-1.2 3.4 1.3.1 2.5-.6 3.3-1.6z"/><text x="40" y="16.5" text-anchor="middle" font-family="-apple-system,Arial,sans-serif" font-size="11.5" font-weight="600" fill="#fff">Pay</text></svg>'],
    ['visa', 'فيزا', '<svg viewBox="0 0 64 24"><rect width="64" height="24" rx="5" fill="#fff"/><text x="32" y="17.5" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" font-style="italic" font-weight="900" fill="#1a1f71">VISA</text></svg>'],
    ['mastercard', 'ماستركارد', '<svg viewBox="0 0 64 24"><rect width="64" height="24" rx="5" fill="#fff"/><circle cx="27" cy="12" r="7" fill="#eb001b"/><circle cx="37" cy="12" r="7" fill="#f79e1b" fill-opacity=".9"/></svg>'],
    ['stcpay', 'STC Pay', '<svg viewBox="0 0 64 24"><rect width="64" height="24" rx="5" fill="#4f008c"/><text x="32" y="16.5" text-anchor="middle" font-family="Arial,sans-serif" font-size="11.5" font-weight="700" fill="#fff">stc pay</text></svg>']
  ];

  var IC = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.6-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
    sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    palette: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.9 1.7-1.8 0-1.4-1.2-1.6-1.2-2.7 0-.9.7-1.5 1.6-1.5H16a5 5 0 0 0 5-5C21 6.3 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2" fill="currentColor"/><circle cx="10" cy="7" r="1.2" fill="currentColor"/><circle cx="15" cy="7.5" r="1.2" fill="currentColor"/></svg>',
    text: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 6h14M12 6v13M8.5 19h7"/></svg>',
    gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>'
  };

  /* ---------------------------------------------------------------- أدوات */

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return (Math.round(n * 100) / 100).toFixed(2); }
  function toast(t) { if (window.AGPSite && window.AGPSite.toast) window.AGPSite.toast(t); }
  function saleOn(p) { var end = Date.parse(p.saleEnd || ''); return !!(end && end > Date.now()); }
  // السعر الحالي: بعد انتهاء العرض يرجع للسعر الأصلي.
  function nowPrice(p) { return p.oldPrice && p.saleEnd && !saleOn(p) ? p.oldPrice : p.price; }
  function oldPrice(p) { return p.oldPrice && (!p.saleEnd || saleOn(p)) ? p.oldPrice : null; }
  function all() {
    return BUNDLES.map(function (b) { return { type: 'bundle', p: b }; })
      .concat(ENTRANCES.filter(function (e) { return !e.hidden; }).map(function (e) { return { type: 'entrance', p: e }; }))
      .concat(PIDS.map(function (d) { return { type: 'pid', p: d }; }))
      // الدفع بالموقع مفتوح: منتج أخفاه الأدمن ما ينعرض، وتنضاف منتجات اللوحة
      .concat(dbItems).filter(function (x) { return !store || DP.has(skuOf(x.p)); });
  }
  function inTab(x, tab) { return tab === 'all' || (tab === 'bundles' && (x.type === 'bundle' || x.type === 'dbundle')) || (tab === 'entrances' && x.type === 'entrance') || (tab === 'ids' && x.type === 'pid') || (tab === 'frames' && x.type === 'frame' && !x.p.s.cardType) || (tab === 'cards' && x.type === 'frame' && Boolean(x.p.s.cardType)) || (tab === 'favs' && store && favs.indexOf(DP.get(skuOf(x.p)).id) !== -1); }

  // متجر الخادم (js/agp-direct-pay.js) لو الدفع بالموقع مفتوح لهذا الزائر.
  var DP = window.AGPDirectPay, store = null, dbItems = [], favs = [];
  var state = { tab: 'all', color: {}, frame: 'all', sub: null, card: 'all' };   // color[key] = مفتاح جاهز أو #rrggbb
  ENTRANCES.forEach(function (e) { state.color[e.key] = e.colors[0]; });
  function colorHex(c) { return COLORS[c] ? COLORS[c][1] : c; }
  function colorName(c) { return COLORS[c] ? COLORS[c][0] : 'لون حر'; }

  /* ---------------------------------------------------------------- تجربة الدخولية */

  function tryEntrance(e) {
    var A = window.AymanGamesPlatform;
    if (!A || !A.entrance) { toast('التجربة ما تحمّلت، حدّث الصفحة.'); return; }
    var u = window.AGPAuth && window.AGPAuth.getToken && window.AGPAuth.getToken() && window.AGPAuth.getCachedUser ? window.AGPAuth.getCachedUser() : null;
    var girl = e.key === 'princess' || e.key === 'notes';
    A.entrance.preview({
      id: 'store-try-' + e.key + '-' + Date.now(),
      name: (u && (u.tiktok_display_name || u.username)) || 'اسمك هنا',
      avatarUrl: (u && u.tiktok_avatar_url) || ('assets/store/try-avatar-' + (girl ? 'girl' : 'boy') + '.webp'),
      frame: { imageFilename: 'frame-founder.png' },
      quality: 'full', unlockAudio: true,   // المتجر يعرض الدخولية كاملة، وتخف لحالها لو الجهاز يعلّق
      entrance: { templateKey: e.key, entranceText: e.text, color: state.color[e.key], volume: 100 }
    });
  }

  /* ---------------------------------------------------------------- تجربة الإطارات والبطاقات والباكجات */

  // نافذة وحدة فيها كل قطع المنتج مع بعض (إطار، بطاقة إقصاء، بطاقة فوز، دخولية)، وكل
  // قطعة تنرسم بنفس كود الألعاب (agp-player-card / agp-elim-card / agp-win-card)
  // بصورة العميل واسمه لو مسجّل، وإلا بصورة تجريبية.
  var KIND = { frame: 'إطار', elim: 'بطاقة إقصاء', win: 'بطاقة فوز', entrance: 'دخولية' };
  var tryState = null;

  // صورة العميل مثل البروفايل: الصورة المحفوظة بالمنصة، وإلا صورة تيك توك الحالية من الخادم (رابط tiktok_avatar_url المحفوظ ينتهي بعد فترة)،
  // وإلا الرابط المحفوظ. تنجاب مرة وحدة وتنحفظ بـ_meAv.
  var _meAv = null, _meAvFor = null;
  function cachedUser() {
    var Au = window.AGPAuth;
    return Au && Au.getToken && Au.getToken() && Au.getCachedUser ? Au.getCachedUser() : null;
  }
  function me() {
    var u = cachedUser();
    var av = u && _meAvFor === u.custom_id ? _meAv : null;
    return {
      real: !!u,
      name: (u && (u.tiktok_display_name || u.display_name || u.username)) || 'اسمك هنا',
      avatarUrl: av || (u && u.tiktok_avatar_url) || 'assets/store/try-avatar-boy.webp'
    };
  }
  function loadMyAvatar(done) {
    var u = cachedUser(), Au = window.AGPAuth;
    if (!u || !u.custom_id || _meAvFor === u.custom_id) return;
    _meAvFor = u.custom_id;
    var id = u.custom_id;
    // /api/public/user-ranks يرجع صورة الحساب نفسها اللي بالبروفايل (حتى لو الحساب خاص)،
    // والبروفايل العام احتياط.
    Promise.resolve(Au.getUserWeeklyRanks ? Au.getUserWeeklyRanks(id) : null).then(function (x) {
      if (x && x.avatar) return x.avatar;
      return Promise.resolve(Au.getPublicProfile ? Au.getPublicProfile(id) : null).then(function (r) {
        var p = r && (r.profile || r);
        return p && p.avatar_image_base64;
      });
    }).then(function (src) {
      if (!src || _meAvFor !== id) return;
      _meAv = src;
      done();
    }).catch(function () {});
  }

  var FULL_SIZE = 93;   // حجم الصورة اللي يطلّع الإطار بعرض 460 بكسل
  function tryBox() {
    var el = $('#fs-try');
    if (el) return el;
    el = document.createElement('div');
    el.className = 'fs-try'; el.id = 'fs-try'; el.hidden = true;
    el.innerHTML = '<div class="fs-sheet-bg" data-tryx></div>' +
      '<div class="fs-try-box" role="dialog" aria-modal="true" aria-labelledby="fs-try-title">' +
        '<button type="button" class="fs-x" data-tryx aria-label="إغلاق">✕</button>' +
        '<h2 class="fs-try-title" id="fs-try-title"></h2>' +
        '<p class="fs-try-sub" id="fs-try-sub"></p><p class="fs-try-snd" id="fs-try-snd"></p>' +
        '<div class="fs-try-stage" id="fs-try-stage"></div>' +
      '</div>';
    document.body.appendChild(el);
    return el;
  }

  /** قطع منتج: ثابت بالصفحة (باكج سبايدر) أو من اللوحة. @returns {{name: string, pieces: Array}|null} */
  function piecesOf(key) {
    var b = BUNDLES.filter(function (x) { return skuOf(x) === key; })[0];
    if (b) return { name: b.name, pieces: b.tries || [] };
    var s = store && DP.get(key);
    if (!s) return null;
    var parts = (s.items || [s.id]).map(function (id) { return store.products.filter(function (y) { return y.id === id; })[0] || (id === s.id ? s : null); }).filter(Boolean);
    return { name: s.name, pieces: parts.map(function (y) { return Object.assign({ name: y.name }, y.try || { image: y.imageUrl }); }) };
  }

  // kind (اختياري): قطعة وحدة بس من الباكج.
  function openTry(key, kind) {
    var it = piecesOf(key);
    var list = it ? it.pieces.filter(function (p) { return p.kind && (!kind || p.kind === kind); }) : [];
    if (!list.length) return;
    var A = window.AymanGamesPlatform;
    if (!A || !A.playerCard || !A.elimCard || !A.winCard) { toast('التجربة ما تحمّلت، حدّث الصفحة.'); return; }
    if (list.length === 1 && list[0].kind === 'entrance') { tryEntrance(entranceOf(list[0].ref)); return; }
    tryState = { list: list, last: document.activeElement };
    var el = tryBox(), m = me();
    $('#fs-try-title').textContent = 'جرّب ' + (list.length === 1 ? list[0].name : it.name);
    var loud = list.filter(hasSnd).map(function (p) { return p.name; });
    $('#fs-try-snd').innerHTML = list.length > 1 ? IC.sound + (loud.length ? 'الصوت من: <b>' + esc(loud.join('، ')) + '</b>' : 'هذا الباكج بدون صوت') : '';
    $('#fs-try-sub').textContent = m.real ? 'كذا يطلع بصورتك واسمك في البث.'
      : 'هذي صورة تجريبية. سجّل دخولك بحساب مربوط بتيك توك عشان تشوف صورتك واسمك.';
    el.hidden = false;
    document.documentElement.classList.add('fs-lock');
    requestAnimationFrame(function () { el.classList.add('show'); });
    renderTry();
    // صوت أول بطاقة فيها صوت بس، عشان ما تتداخل الأصوات. الباقي من زره.
    list.some(function (p) { return playPiece(p); });
    loadMyAvatar(function () { if (tryState) renderTry(); });
    var x = $('.fs-x', el); if (x) x.focus();
  }
  function entranceOf(key) { return ENTRANCES.filter(function (x) { return x.key === key; })[0]; }

  /** لاعب التجربة لابس القطعة. */
  function wearer(p) {
    var m = me(), u = { id: 'store-try-me', name: m.name, avatarUrl: m.avatarUrl };
    if (p.kind === 'frame') u.frame = { imageFilename: p.ref };
    if (p.kind === 'elim') u.elimCard = { cardKey: p.ref };
    if (p.kind === 'win') u.winCard = { cardKey: p.ref };
    return u;
  }
  function soundApi(p) {
    var A = window.AymanGamesPlatform || {}, c = p.kind === 'elim' ? A.elimCard : p.kind === 'win' ? A.winCard : null;
    return c && c.hasSound && c.hasSound(wearer(p)) ? c : null;
  }
  function hasSnd(p) {
    var e = p.kind === 'entrance' && entranceOf(p.ref);
    return Boolean(e ? e.sound : soundApi(p));
  }

  // صوت واحد بس بكل لحظة، والقطعة اللي يطلع منها الصوت تنوّر لين يخلص.
  var sounding = null;
  function stopSound() { if (sounding) sounding.pause(); }
  function playPiece(p) {
    var c = soundApi(p), a = c && c.soundEl(wearer(p));
    stopSound();
    if (!a) return false;
    a.onplaying = function () { sounding = a; markSound(p); };
    a.onpause = a.onended = function () { if (sounding === a) { sounding = null; markSound(null); } };
    sounding = a;
    c.playSound(wearer(p), 1);
    return true;
  }
  function markSound(p) {
    if (!tryState) return;
    tryState.playing = p;
    [].forEach.call($('#fs-try-stage').children, function (el, i) {
      var on = tryState.list[i] === p;
      el.classList.toggle('is-sounding', on);
      var tag = $('.fs-stag.has', el);
      if (tag) tag.innerHTML = on ? '<i class="fs-eq" aria-hidden="true"><i></i><i></i><i></i></i>الصوت من هنا' : IC.sound + 'فيها صوت';
    });
  }

  // one: القطعة لحالها بالنافذة. مع باكج نختصر عشان تطلع كل القطع بشاشة وحدة.
  function pieceHtml(p, one) {
    var A = window.AymanGamesPlatform, u = wearer(p);
    if (p.kind === 'frame') {
      // العرض بالبكسل من حجم الصورة (size)، فنحسبه من عرض النافذة
      var iw = window.innerWidth, w = Math.min(460, Math.max(220, !one && iw >= 760 ? (Math.min(940, iw - 40) - 110) * 0.6 : iw - 110));
      return '<div class="fs-try-full">' + A.playerCard.renderHtml(u, { showFrame: true, fullFrame: true, size: Math.round(FULL_SIZE * w / 460) }) + '</div>' +
        (!one ? '' : '<div class="fs-try-lbl">بحجمه في اللوبي</div><div class="fs-try-lobby">' + A.playerCard.renderHtml(u, { showFrame: true }) + '</div>');
    }
    if (p.kind === 'elim') return '<div class="fs-try-card">' + A.elimCard.renderHtml(u, { id: 'store-try-other', name: 'لاعب', avatarUrl: 'assets/store/try-avatar-girl.webp' }) + '</div>';
    if (p.kind === 'win') return '<div class="fs-try-card fs-try-win">' + A.winCard.renderHtml(u, ['+14 نقطة', 'المركز الأول', 'روليت الإقصاء'], { silent: true }) + '</div>';
    return '<img class="fs-try-ent" src="' + esc(p.image) + '" alt="">';
  }
  var CAP = {
    frame: 'الاسم اللي على الإطار تقدر تغيّر نصه وخطه ولونه وحجمه من ملفك.',
    elim: 'تطلع لما تقصي لاعب: صورتك يمين، واللي أقصيته يسار.',
    win: 'تطلع لما تفوز، وتحتها نقاطك وترتيبك واسم اللعبة.',
    entrance: 'تطلع بشاشة البث أول ما تدخل اللوبي.'
  };

  function renderTry() {
    var st = $('#fs-try-stage'), many = tryState.list.length > 1;
    st.className = 'fs-try-stage' + (many ? ' is-many' + pcsClass(tryState.list) : '');
    st.style.setProperty('--n', Math.max(1, tryState.list.length - 1));
    st.innerHTML = tryState.list.map(function (p, i) {
      return '<section class="fs-tp fs-tp-' + p.kind + '"><div class="fs-tp-h"><div><h3>' + esc(many ? p.name : KIND[p.kind]) + '</h3>' + sndTag(p) + '</div>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-tryre="' + i + '">' + (p.kind === 'entrance' ? IC.play + 'شغّل الدخولية' : soundApi(p) ? IC.play + 'شغّل الصوت' : '↻ أعد الحركة') + '</button></div>' +
        '<div class="fs-tp-b">' + pieceHtml(p, !many) + '</div>' + (many ? '' : '<p class="fs-try-cap">' + CAP[p.kind] + '</p>') + '</section>';
    }).join('');
    fitNames(st);
    if (tryState.playing) markSound(tryState.playing);
  }
  function fitNames(el) { var c = window.AymanGamesPlatform.playerCard; if (c.fitAllNames) c.fitAllNames(el); }

  function replay(i) {
    var p = tryState && tryState.list[i];
    if (!p) return;
    if (p.kind === 'entrance') { tryEntrance(entranceOf(p.ref)); return; }
    var b = $('#fs-try-stage').children[i].querySelector('.fs-tp-b');
    b.innerHTML = pieceHtml(p, tryState.list.length === 1);
    fitNames(b);
    playPiece(p);
  }

  function closeTry() {
    var el = $('#fs-try');
    if (!el || el.hidden) return false;
    el.classList.remove('show');
    stopSound();
    var last = tryState && tryState.last;
    tryState = null;
    setTimeout(function () { if (!tryState) { el.hidden = true; $('#fs-try-stage').innerHTML = ''; } }, 200);
    if (!open) document.documentElement.classList.remove('fs-lock');
    if (last && last.focus) last.focus();
    return true;
  }

  /* ---------------------------------------------------------------- الواجهة */

  function swatches(e, compact) {
    var cur = state.color[e.key];
    var custom = !COLORS[cur];
    return '<div class="fs-sw' + (compact ? ' fs-sw-c' : '') + '" role="radiogroup" aria-label="لون ' + esc(e.name) + '">' +
      (compact ? '<span class="fs-sw-lbl">' + IC.palette + 'عدّل اللون</span>' : '') +
      e.colors.map(function (c) {
        var on = c === cur;
        return '<button type="button" class="fs-dot' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-color="' + c + '" data-key="' + e.key + '" style="--c:' + COLORS[c][1] + '" title="' + esc(COLORS[c][0]) + '" aria-label="' + esc(COLORS[c][0]) + '"></button>';
      }).join('') +
      '<label class="fs-dot fs-dot-free' + (custom ? ' on' : '') + '" title="لون حر" style="' + (custom ? '--c:' + cur : '') + '"><input type="color" value="' + (custom ? cur : colorHex(e.colors[0])) + '" data-key="' + e.key + '" aria-label="اختر أي لون"><span aria-hidden="true">+</span></label>' +
      '<span class="fs-sw-name">' + esc(colorName(cur)) + '</span></div>';
  }

  function priceHtml(p) {
    var n = nowPrice(p), o = oldPrice(p);
    if (n == null) return '<span class="fs-soon">قريبًا</span>';
    return '<span class="fs-price"><b>' + money(n) + '</b> ر.س</span>' + (o ? '<s class="fs-old">' + money(o) + '</s><span class="fs-off">-' + Math.round((1 - n / o) * 100) + '%</span>' : '');
  }

  // الشراء: صفحة الدفع بمتجر سلة مباشرة. ودجت الدفع السريع (salla-mini-checkout-widget)
  // ممنوع هنا: نافذته تفتح وتعلق على التحميل بسفاري (انشال قبل كذا وانرجع بالغلط).
  function payUrl(p) { return p.salla ? 'https://aymn.store/ar/payment/p' + Number(p.salla) : p.url; }

  // الشراء المباشر مفعّل لهذا المنتج؟ dbKey لمنتجات اللوحة، والثابت مفتاحه بـ backend/store/direct-products.js.
  function skuOf(p) { return p.dbKey || (p.tier ? 'pid:' : p.gallery ? 'bundle:' : 'entrance:') + p.key; }
  function direct(p) { return Boolean(DP && DP.has(skuOf(p))); }
  var checking = Boolean(DP);   // لين نعرف الشراء المباشر مفعّل أو لا: السعر بس بدون أزرار

  // أسفل البطاقة. الشراء المباشر: السعر وزرين (بدون وصف ولا نافذة تفاصيل). غيره: زر «التفاصيل» وسلة.
  function footHtml(type, p) {
    var price = '<div class="fs-prices">' + priceHtml(p) + '</div>';
    if (direct(p)) return '<div class="fs-foot fs-foot-d">' + '<div class="fs-row">' + price + favHtml(p) + '</div><div class="fs-acts">' +
      (DP.get(skuOf(p)).soldOut ? '<button type="button" class="btn fs-buy fs-soldout" disabled>نفدت الكمية</button></div></div>' :
      '<button type="button" class="btn fs-buy" data-direct="' + skuOf(p) + '" aria-label="شراء مباشر: ' + esc(p.name) + '">شراء مباشر</button>' +
      '<button type="button" class="btn btn-ghost fs-add" data-cart="' + skuOf(p) + '">أضف للسلة</button></div></div>');
    return '<div class="fs-foot">' + price + (checking ? '' : '<button type="button" class="btn btn-ghost btn-sm fs-more" data-open="' + type + ':' + p.key + '">التفاصيل</button>') + '</div>';
  }
  function favHtml(p) {
    var id = DP.get(skuOf(p)).id, on = favs.indexOf(id) !== -1;
    return '<button type="button" class="fs-fav' + (on ? ' on' : '') + '" data-fav="' + id + '" aria-pressed="' + on + '" aria-label="المفضلة: ' + esc(p.name) + '">' + (on ? '♥' : '♡') + '</button>';
  }
  function descHtml(p) { return direct(p) ? '' : '<p class="fs-desc">' + esc(p.short) + '</p>'; }

  function buyBtn(p, big) {
    var url = payUrl(p);
    if (!url) return '<button type="button" class="btn fs-buy' + (big ? ' btn-lg' : '') + '" disabled>قريبًا بالمتجر</button>';
    return '<a class="btn fs-buy' + (big ? ' btn-lg' : '') + '" href="' + esc(url) + '" rel="noopener">اشتري الآن</a>';
  }

  function pidCard(p, i) {
    return '<article class="fs-card" style="--hue:' + p.hue + ';--i:' + i + '" data-type="pid" data-key="' + p.key + '"' + (direct(p) ? ' data-nosheet' : '') + '>' +
      '<div class="fs-media fs-media-pid"><img src="assets/store/premium-id-' + p.tier + '.webp" alt="" loading="lazy" decoding="async">' +
        '<span class="fs-type">آيدي مميز</span></div>' +
      '<div class="fs-body">' +
        '<h3 class="fs-title">' + esc(p.name) + '</h3>' +
        descHtml(p) +
        '<div class="fs-chips"><span class="fs-chip">من <b>' + esc(p.range[0]) + '</b> إلى <b>' + esc(p.range[1]) + '</b></span><span class="fs-chip">' + esc(p.title) + '</span></div>' +
      '</div>' +
      footHtml('pid', p) +
    '</article>';
  }

  function playBtn(p) { return '<button type="button" class="fs-play" data-btry="' + skuOf(p) + '" aria-label="جرّب ' + esc(p.name) + '">' + IC.play + '<span>جرّب</span></button>'; }

  /** علامة الصوت على كل قطعة، عشان يبان الصوت من أي عنصر. */
  function sndTag(c) {
    if (!c.kind) return '';
    return hasSnd(c) ? '<span class="fs-stag has">' + IC.sound + 'فيها صوت</span>' : '<span class="fs-stag">بدون صوت</span>';
  }
  function pcsClass(list) { return list.length > 1 && list.filter(function (c) { return c.kind === 'win'; }).length === 1 ? ' has-win' : ''; }

  // الباكج بطاقة بالشبكة زي غيره: الاسم، كل القطع، زر التجربة، ثم السعر والشراء.
  function bundleCard(x, i) {
    var p = x.p, list = piecesOf(skuOf(p)).pieces, fixed = x.type === 'bundle';
    return '<article class="fs-card fs-bundle" style="--hue:' + p.hue + ';--i:' + Math.min(i, 12) + '"' + (fixed ? ' data-type="bundle" data-key="' + p.key + '"' : '') + (direct(p) ? ' data-nosheet' : '') + '>' +
      '<div class="fs-bn-h"><div class="fs-bn-t"><span class="fs-type fs-type-in">باكج · ' + list.length + ' قطع</span>' + (p.ribbon && p.ribbon !== 'باكج' ? '<span class="fs-ribbon">' + esc(p.ribbon) + '</span>' : '') + '</div>' +
        '<h3 class="fs-title">' + esc(p.name) + '</h3>' + (fixed ? descHtml(p) : '') + '</div>' +
      '<ul class="fs-pcs">' + list.map(function (c) {
        return '<li class="fs-pc fs-pc-' + (c.kind || 'none') + '"><div class="fs-pc-m">' + thumb(c.image) + '</div><div class="fs-pc-f"><b>' + esc(c.name) + '</b>' + sndTag(c) + '</div></li>';
      }).join('') + '</ul>' +
      (list.some(function (c) { return c.kind; }) ? '<button type="button" class="fs-try-btn fs-try-all" data-btry="' + skuOf(p) + '">' + IC.play + 'جرّب الباكج كامل</button>' : '') +
      footHtml(x.type, p) +
    '</article>';
  }

  function card(x, i) {
    if (x.type === 'pid') return pidCard(x.p, i);
    if (x.type === 'frame') return dbCard(x, i);
    if (x.type === 'dbundle') return bundleCard(x, i);
    if (x.type === 'bundle') return bundleCard(x, i);
    var p = x.p;
    return '<article class="fs-card" style="--hue:' + p.hue + ';--i:' + i + '" data-type="' + x.type + '" data-key="' + p.key + '"' + (direct(p) ? ' data-nosheet' : '') + '>' +
      '<div class="fs-media">' +
        '<img src="assets/entrances/' + p.key + '/poster.webp" alt="" loading="lazy" decoding="async">' +
        '<span class="fs-type">دخولية</span>' +
        (p.ribbon ? '<span class="fs-ribbon">' + esc(p.ribbon) + '</span>' : '') +
        (p.sound ? '<span class="fs-snd" title="فيها صوت: ' + esc(p.sound) + '" aria-label="فيها صوت">' + IC.sound + '</span>' : '') +
        '<button type="button" class="fs-play" data-try="' + p.key + '" aria-label="جرّب ' + esc(p.name) + '">' + IC.play + '<span>جرّب</span></button>' +
      '</div>' +
      '<div class="fs-body">' +
        '<h3 class="fs-title">' + esc(p.name) + (p.sound ? '<span class="fs-t-snd" title="فيها صوت ' + esc(p.sound) + '">' + IC.sound + 'بصوت</span>' : '') + '</h3>' +
        descHtml(p) +
        swatches(p, true) +
      '</div>' +
      footHtml(x.type, p) +
    '</article>';
  }

  /* ---------------------------------------------------------------- منتجات اللوحة (admin-store.html) */

  /** يفعّل متجر الخادم: أسماء وأسعار وعروض المنتجات من اللوحة، وأقسام الإطارات والمفضلة وبرنامج الاستريمرز. */
  function useStore(hash) {
    store = DP.store(); favs = store.favorites.slice();
    BUNDLES.concat(ENTRANCES, PIDS).forEach(function (p) {
      var s = DP.get(skuOf(p));
      if (s) { p.name = s.name; p.price = s.price; p.oldPrice = s.oldPrice; p.saleEnd = null; if (s.badge) p.ribbon = s.badge; }
    });
    dbItems = store.products.filter(function (s) { return s.group === 'frame' || s.group === 'bundle'; }).map(function (s) {
      return { type: s.group === 'frame' ? 'frame' : 'dbundle', p: { dbKey: s.key, key: s.key, name: s.name, price: s.price, oldPrice: s.oldPrice, ribbon: s.badge, hue: s.group === 'frame' ? 215 : 345, s: s } };
    });
    var fr = SECTIONS.filter(function (c) { return c.key === 'frames'; })[0];
    delete fr.href; delete fr.ext; fr.tab = 'frames';
    TABS.splice(1, 0, ['frames', 'الإطارات']);
    fr.title = 'الإطارات'; fr.desc = 'إطارات ثابتة ومتحركة، جرّبها باسمك وصورتك قبل ما تشتري';
    // قسم البطاقات يطلع أول ما تنضاف بطاقة من اللوحة
    if (dbItems.some(function (x) { return x.p.s.cardType; })) {
      TABS.splice(2, 0, ['cards', 'بطاقات الإقصاء والفوز']);
      SECTIONS.splice(SECTIONS.indexOf(fr) + 1, 0, { key: 'cards', title: 'بطاقات الإقصاء والفوز', desc: 'تطلع بصورتك لما تقصي لاعب أو تفوز', btn: 'تصفّح البطاقات', tab: 'cards', hue: 0 });
    }
    SECTIONS.splice(SECTIONS.length - 1, 0, { key: 'custom', title: 'تصميم خاص', desc: 'إطارك أو بطاقتك بفكرتك وألوانك، نصممها لك', btn: 'اطلب تصميمك', note: 'حسب طلبك', href: 'custom-design.html', hue: 45 });
    if (TABS.some(function (x) { return x[0] === hash; }) || hash === 'favs' || (hash === 'sell' && plans().length)) state.tab = hash;
  }

  function plans() { return store ? store.products.filter(function (p) { return p.group === 'plan'; }).sort(function (a, b) { return a.price - b.price; }) : []; }

  // صور الإطارات والبطاقات الأصلية كبيرة: نعرض المضغوطة store/thumbs، ولو ناقصة نرجع للأصلية.
  function thumb(url) {
    var m = /^(?:assets\/(?:elim|win)-cards\/)?((?:frame|elim-card|win-card)-[\w-]+)\.(?:png|webp)$/.exec(url || '');
    if (!url) return '<span class="fs-noimg">بدون صورة</span>';
    return '<img src="' + esc(m ? 'store/thumbs/' + m[1] + '.webp' : url) + '"' + (m ? ' data-full="' + esc(url) + '"' : '') + ' alt="" loading="lazy" decoding="async">';
  }

  function dbCard(x, i) {
    var p = x.p, s = p.s, k = s.try && s.try.kind, A = window.AymanGamesPlatform;
    var st = store.streamers.filter(function (y) { return y.id === s.streamerId; })[0];
    var moves = k === 'frame' && A && A.playerCard && A.playerCard.isAnimated(s.try.ref);
    var chips = (st ? [st.name] : []).concat(moves ? ['متحرك'] : [], k && hasSnd(s.try) ? ['فيها صوت'] : []);
    return '<article class="fs-card" style="--hue:' + p.hue + ';--i:' + Math.min(i, 12) + '" data-nosheet>' +
      '<div class="fs-media fs-media-db' + (k ? ' has-try' : '') + '">' + thumb(moves ? s.try.ref : s.imageUrl) +
        '<span class="fs-type">' + (KIND[k || s.cardType] || 'إطار') + '</span>' +
        (p.ribbon ? '<span class="fs-ribbon">' + esc(p.ribbon) + '</span>' : '') + (k ? playBtn(p) : '') + '</div>' +
      '<div class="fs-body"><h3 class="fs-title">' + esc(p.name) + '</h3>' +
        (chips.length ? '<div class="fs-chips">' + chips.map(function (c) { return '<span class="fs-chip">' + esc(c) + '</span>'; }).join('') + '</div>' : '') + '</div>' +
      footHtml('frame', p) + '</article>';
  }

  // تصفية قسم الإطارات: تصنيفات اللوحة، وصفحة كل استريمر بتصنيفاتها (وفيها بطاقاته).
  function inFrame(x) {
    var s = x.p.s, f = state.frame;
    if (f === 'all') return !s.cardType;
    if (f.charAt(0) === 's') return s.streamerId === Number(f.slice(1)) && (!state.sub || s.subcatId === state.sub);
    return !s.cardType && s.categoryId === Number(f);
  }
  function chipBtn(attr, val, on, label) { return '<button type="button" class="fs-tab' + (on ? ' on' : '') + '" aria-pressed="' + on + '" ' + attr + '="' + val + '">' + esc(label) + '</button>'; }
  function cardFilters() {
    return '<div class="fs-filters" role="group" aria-label="نوع البطاقة">' + [['all', 'الكل'], ['elim', 'بطاقات الإقصاء'], ['win', 'بطاقات الفوز']].map(function (o) { return chipBtn('data-card', o[0], state.card === o[0], o[1]); }).join('') + '</div>';
  }
  function frameFilters() {
    var list = dbItems.filter(function (x) { return x.type === 'frame'; });
    var opts = [['all', 'الكل']].concat(
      store.categories.filter(function (c) { return c.kind !== 'streamers'; }).map(function (c) { return [String(c.id), c.name]; }),
      store.streamers.map(function (s) { return ['s' + s.id, s.name]; })
    ).filter(function (o) {
      var keep = state.frame, sub = state.sub; state.frame = o[0]; state.sub = null;
      var any = list.some(inFrame); state.frame = keep; state.sub = sub; return any;
    });
    var st = store.streamers.filter(function (s) { return 's' + s.id === state.frame; })[0];
    return '<div class="fs-filters" role="group" aria-label="تصنيفات الإطارات">' + opts.map(function (o) { return chipBtn('data-frame', o[0], state.frame === o[0], o[1]); }).join('') + '</div>' +
      (st && st.subcats.length ? '<div class="fs-filters" role="group" aria-label="تصنيفات ' + esc(st.name) + '">' + chipBtn('data-sub', '', !state.sub, 'كل منتجات ' + st.name) +
        st.subcats.map(function (b) { return chipBtn('data-sub', b.id, state.sub === b.id, b.name); }).join('') + '</div>' : '');
  }

  // برنامج الاستريمرز: متجرك الخاص (باقات basic/mid/full من اللوحة).
  var PLAN_FEATURES = { basic: ['إطاران'], mid: ['إطاران', 'بطاقة إقصاء'], full: ['إطاران', 'بطاقة إقصاء', 'بطاقة فوز'] };
  var FAQ = [
      ['كيف أبدأ؟', ['اختر الباقة المناسبة لك، وبعد إتمام الدفع نبدأ بتجهيز 3 نماذج لتصميم منتجاتك بناءً على فكرتك ووصفك. تختار نموذجًا واحدًا للتنفيذ، ولا يشمل الطلب تقديم نماذج إضافية.']],
      ['متى يبدأ تجهيز التصاميم؟', ['يبدأ تجهيز النماذج بعد تأكيد الدفع واستلام تفاصيل فكرتك. مدة التجهيز تُوضّح لك عند تقديم الطلب.']],
      ['هل يوجد اشتراك شهري؟', ['نعم، يشمل أول اشتراك شهرين، وبعدها يتجدد شهريًا حسب الباقة. رسوم التجديد مقابل استمرار إتاحة متجرك للبيع.']],
      ['هل يوجد شهر مجاني؟', ['نعم، عند اشتراكك لأول مرة تحصل على شهر إضافي مجاني. تدفع قيمة الباقة مرة واحدة، وتحصل على شهرين من الاشتراك بدل شهر واحد.', 'بعد انتهاء الشهرين، يتجدد اشتراكك شهريًا بنفس سعر الباقة التي اخترتها.']],
      ['هل يتغير سعر التجديد؟', ['لا، سعر التجديد ثابت حسب باقتك، ولا توجد زيادة على السعر المعلن إلا إذا تم إبلاغك بأي تغيير قبل تطبيقه.']],
      ['هل أقدر أغيّر باقتي؟', ['نعم، يمكنك الترقية إلى باقة أعلى مقابل فرق السعر المعلن، وستظهر لك تفاصيل الترقية قبل الدفع.']],
      ['كيف أحدد سعر منتجاتي؟', ['استخدم حاسبة الأسعار واختر:'], [['سعر البيع:', 'أدخل السعر الذي سيدفعه العميل، وستظهر لك الأرباح المتوقعة.'], ['صافي الربح:', 'أدخل المبلغ الذي ترغب في استلامه، وستقترح الحاسبة سعر البيع المناسب.']]],
      ['وش الرسوم التي تُخصم من المبيعات؟', ['تُحتسب رسوم البيع وتشغيل المتجر، بالإضافة إلى رسوم معالجة الدفع والضريبة حسب الرسوم الفعلية. تعرض الحاسبة صافي المبلغ المتوقع قبل اعتماد السعر.']],
      ['هل أضمن تحقيق مبيعات؟', ['لا، تجهيز متجرك يتيح لك عرض منتجاتك، لكن المبيعات تعتمد على إقبال جمهورك.']],
      ['هل أقدر أضيف منتجات؟', ['نعم، يمكنك طلب منتجات إضافية مقابل رسوم يتم تحديدها حسب نوع المنتج ومتطلبات تصميمه.']]
  ];
  function sellHtml() {
    return '<div class="fs-grid fs-plans">' + plans().map(function (p, i) {
      return '<article class="fs-card" style="--hue:' + [265, 215, 45][i % 3] + ';--i:' + i + '" data-nosheet><div class="fs-body"><h3 class="fs-title">' + esc(p.name) + '</h3>' +
        '<div class="fs-chips"><span class="fs-chip">أول اشتراك: شهرين بسعر شهر</span></div>' +
        '<ul class="fs-list fs-list-plain">' + (PLAN_FEATURES[p.plan] || []).map(function (f) { return '<li>' + f + '</li>'; }).join('') + '<li>التجديد الشهري: ' + money(p.price) + ' ر.س</li></ul></div>' +
        '<div class="fs-foot fs-foot-d"><div class="fs-prices">' + priceHtml(p) + '</div><div class="fs-acts"><button type="button" class="btn fs-buy" data-direct="' + p.key + '">اشترك الآن</button>' +
        '<button type="button" class="btn btn-ghost fs-add" data-cart="' + p.key + '">أضف للسلة</button></div></div></article>';
    }).join('') + '</div><div class="fs-faq"><h2>الأسئلة الشائعة</h2>' + FAQ.map(function (f) {
      return '<details><summary>' + f[0] + '</summary>' + f[1].map(function (x) { return '<p>' + x + '</p>'; }).join('') +
        (f[2] ? '<ul>' + f[2].map(function (b) { return '<li><b>' + b[0] + '</b> ' + b[1] + '</li>'; }).join('') + '</ul>' : '') + '</details>';
    }).join('') + '</div>';
  }

  var EXTRA = { favs: { title: 'المفضلة', desc: 'المنتجات اللي حفظتها', hue: 345 }, sell: { title: 'متجرك الخاص في ألعاب أيمن', desc: 'صمّم منتجاتك الخاصة، واعرضها لجمهورك، وحدد صافي ربحك بنفسك', hue: 45 } };

  // عنوان التصنيف المختار فوق المنتجات: اسمه ووصفه وعدد منتجاته.
  function renderTabs() {
    var list = all(), c = EXTRA[state.tab] || secOf(state.tab) || SECTIONS[0];
    var n = list.filter(function (x) { return inTab(x, state.tab); }).length;
    $('#fs-tabs').innerHTML = '<div class="fs-cur-t"><h2>' + (state.tab === 'all' ? 'كل المنتجات' : c.title) + '</h2><p>' + c.desc + '</p></div>' +
      '<span class="fs-cur-e">' + (store ? '<button type="button" class="btn btn-ghost btn-sm" data-tab="favs" aria-pressed="' + (state.tab === 'favs') + '">♥ المفضلة</button>' : '') +
      (state.tab === 'sell' ? '' : '<span class="fs-cur-n">' + countTxt(n) + '</span>') + '</span>';
    $('#fs-tabs').style.setProperty('--hue', c.hue);
  }

  function sellBanner() {
    return plans().length ? '<div class="fs-sell"><div><h2>عندك جمهور؟ سوّ متجرك الخاص</h2><p>نصمّم لك إطاراتك وبطاقاتك وتبيعها لجمهورك هنا.</p></div><button type="button" class="btn btn-primary" data-tab="sell" data-scroll>شوف الباقات</button></div>' : '';
  }

  /* ---------------------------------------------------------------- البحث عن آيدي متوفر قبل الشراء */

  // r = رد الخادم، text = رسالة (تحميل أو خطأ)
  var find = { v: '', r: null, text: '', seq: 0 };
  var FIND_ERR = { invalid_id: 'اكتب رقم من خانة وحدة لين 5 خانات.', leading_zero: 'الرقم ما يبدأ بصفر.', rate_limited: 'بحثت كثير، انتظر دقيقة وجرّب.' };

  function finderHtml() {
    return '<form class="fs-find" id="fs-find" novalidate>' +
      '<label for="fs-find-in">دوّر رقمك قبل ما تشتري</label>' +
      '<div class="fs-find-row"><span class="fs-find-in"><span aria-hidden="true">#</span><input id="fs-find-in" inputmode="numeric" autocomplete="off" dir="ltr" maxlength="8" placeholder="777" value="' + esc(find.v) + '"></span>' +
        '<button type="submit" class="btn btn-primary">ابحث</button></div>' +
      '<div class="fs-filters fs-find-t" role="group" aria-label="شوف المتوفر بكل فئة"><span>أو شوف المتوفر:</span>' + PIDS.map(function (p) {
        return chipBtn('data-findtier', p.tier, Boolean(find.r && !find.r.id && find.r.tier === p.tier), p.name.replace('آيدي مميز ', ''));
      }).join('') + '</div>' +
      '<div id="fs-find-out" aria-live="polite">' + foundHtml() + '</div></form>';
  }

  function pidBadge(id) { return window.AGPPremiumId ? window.AGPPremiumId.badge(id).outerHTML : '#' + id; }

  function foundHtml() {
    var r = find.r;
    if (!r) return find.text ? '<p class="fs-find-msg">' + find.text + '</p>' : '';
    var p = PIDS.filter(function (x) { return x.tier === r.tier; })[0], h = '';
    if (r.id && r.available) {
      var out = direct(p) && DP.get(skuOf(p)).soldOut;
      h = '<div class="fs-find-hit"><div class="fs-find-id">' + pidBadge(r.id) + '<b>متوفر</b></div><div class="fs-prices">' + priceHtml(p) + '</div>' +
        (checking ? '' : out ? '<button type="button" class="btn fs-buy" disabled>نفدت الكمية</button>'
          : direct(p) ? '<button type="button" class="btn fs-buy" data-direct="' + skuOf(p) + '" aria-label="شراء ' + esc(p.name) + '">شراء مباشر</button>' : buyBtn(p)) +
        '<p>' + (out ? 'الرقم فاضي، بس باقي أرقام الفئة محجوزة لناس اشتروا وما اختاروا للحين.' : 'اشتر «' + esc(p.name) + '»، ' + (direct(p) ? 'وبعد الدفع اختر الرقم على طول.' : 'ويوصلك كود تختار فيه الرقم من <a href="redeem.html">استرداد كود</a>.') + ' البحث ما يحجزه لك.') + '</p></div>';
    } else if (r.id) h = '<p class="fs-find-msg"><b dir="ltr">#' + r.id + '</b> مو متوفر.' + (r.groups.length ? ' اضغط على رقم من المتوفرة:' : '') + '</p>';
    else if (!r.groups.length) h = '<p class="fs-find-msg">ما بقى أرقام مميزة بهالفئة.</p>';
    return h + (r.groups || []).map(function (g) {
      return '<div class="fs-find-g"><small>' + esc(g.title) + '</small><div>' + g.ids.map(function (id) {
        return '<button type="button" data-find="' + id + '" aria-label="ابحث عن ' + id + '">' + pidBadge(id) + '</button>';
      }).join('') + '</div></div>';
    }).join('');
  }

  function paintFind() {
    var f = $('#fs-find'); if (!f) return;
    $('#fs-find-in').value = find.v;
    f.querySelectorAll('[data-findtier]').forEach(function (b) {
      var on = Boolean(find.r && !find.r.id && String(find.r.tier) === b.getAttribute('data-findtier'));
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    });
    $('#fs-find-out').innerHTML = foundHtml();
  }

  function lookup(id, tier) {
    var seq = ++find.seq, done = function (r, text) { if (seq !== find.seq) return; find.r = r; find.text = text || ''; paintFind(); };
    find.v = String(id || '').replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 1632; }).replace(/[۰-۹]/g, function (d) { return d.charCodeAt(0) - 1776; }).replace(/\D/g, '');
    if (!tier && !/^[1-9]\d{0,4}$/.test(find.v)) { done(null, FIND_ERR[find.v.charAt(0) === '0' ? 'leading_zero' : 'invalid_id']); return; }
    done(null, 'جاري البحث…');
    window.AGPAuth.request('/api/store/premium-ids?' + (tier ? 'tier=' + tier : 'id=' + find.v), { method: 'GET' }).then(function (r) {
      if (r && r.success) done(r); else done(null, FIND_ERR[r && r.error] || 'تعذّر البحث، حاول مرة ثانية.');
    }, function () { done(null, 'تعذّر الاتصال، حاول مرة ثانية.'); });
  }

  // «الكل»: المنتجات مقسّمة تحت عنوان كل قسم. باقي التبويبات: شبكة وحدة.
  function renderGrid() {
    var list = all();
    if (state.tab === 'sell') { $('#fs-grid').innerHTML = sellHtml(); return; }
    if (state.tab !== 'all') {
      var shown = list.filter(function (x) {
        if (state.tab === 'frames') return x.type === 'frame' && inFrame(x);
        return inTab(x, state.tab) && (state.tab !== 'cards' || state.card === 'all' || x.p.s.cardType === state.card);
      });
      $('#fs-grid').innerHTML = (state.tab === 'frames' ? frameFilters() : state.tab === 'cards' ? cardFilters() : state.tab === 'ids' ? finderHtml() : '') + (shown.length ? '<div class="fs-grid">' + shown.map(card).join('') + '</div>'
        : '<p class="fs-empty">' + (state.tab === 'favs' ? 'اضغط ♡ على أي منتج ويطلع لك هنا.' : 'ما فيه منتجات هنا للحين.') + '</p>') + (state.tab === 'frames' ? sellBanner() : '');
      return;
    }
    var i = 0;
    $('#fs-grid').innerHTML = TABS.slice(1).map(function (t) {
      var items = list.filter(function (x) { return inTab(x, t[0]); });
      if (!items.length) return '';
      return '<section class="fs-group" aria-labelledby="fs-g-' + t[0] + '"><div class="fs-g-head"><h2 id="fs-g-' + t[0] + '">' + t[1] + '</h2>' +
        '<button type="button" class="fs-g-all" data-tab="' + t[0] + '">عرض الكل<span class="fs-cnt">' + items.length + '</span></button></div>' + (t[0] === 'ids' ? finderHtml() : '') +
        '<div class="fs-grid">' + items.slice(0, 8).map(function (x) { return card(x, i++); }).join('') + '</div></section>';
    }).join('');
  }

  function renderSecs() {
    var list = all();
    var ext = '<svg class="fs-sec-ext" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
    $('#fs-secs').innerHTML = SECTIONS.map(function (c) {
      var n = c.tab ? list.filter(function (x) { return inTab(x, c.tab); }).length : 0;
      var cnt = c.tab ? '<span class="fs-sec-n">' + countTxt(n) + '</span>' : '<span class="fs-sec-n">' + (c.note || (c.ext ? 'بمتجر سلة' : 'صفحة الاشتراكات')) + '</span>';
      var on = c.tab && state.tab === c.tab;
      var inner = '<span class="fs-sec-t">' + c.title + (c.ext ? ext : '') + '</span><span class="fs-sec-d">' + c.desc + '</span>' + cnt + '<span class="fs-sec-btn">' + (on ? 'معروض الحين' : c.btn) + '</span>';
      var cls = 'fs-sec' + (on ? ' on' : '');
      return c.tab
        ? '<button type="button" class="' + cls + '" style="--hue:' + c.hue + '" data-tab="' + c.tab + '" data-scroll aria-pressed="' + !!on + '">' + inner + '</button>'
        : '<a class="' + cls + '" style="--hue:' + c.hue + '" href="' + c.href + '"' + (c.ext ? ' target="_blank" rel="noopener"' : '') + '>' + inner + '</a>';
    }).join('');
  }

  function render() { renderSecs(); renderTabs(); renderGrid(); if (DP) DP.sync(); }

  function renderPay() {
    $('#fs-pay-list').innerHTML = PAY.map(function (m) {
      return '<li class="fs-pm" title="' + esc(m[1]) + '">' + m[2] + '<span class="sr">' + esc(m[1]) + '</span></li>';
    }).join('');
  }

  /* ---------------------------------------------------------------- نافذة التفاصيل */

  var STEPS = [
    'بعد الدفع يوصلك كود الاسترداد <b dir="ltr">AGP-XXXX-XXXX</b>',
    'سجّل دخولك في الموقع أو أنشئ حساب جديد',
    'افتح <a href="redeem.html">استرداد كود</a> والصق الكود (أو من ملفك ← أكوادي)'
  ];

  function entranceSheet(e) {
    return '<div class="fs-sh-media"><img src="assets/entrances/' + e.key + '/poster.webp" alt="">' +
        '<button type="button" class="fs-play fs-play-lg" data-try="' + e.key + '">' + IC.play + '<span>جرّب الدخولية</span></button>' +
        (e.sound ? '<span class="fs-snd" title="فيها صوت">' + IC.sound + '</span>' : '') + '</div>' +
      '<div class="fs-sh-info">' +
        '<span class="fs-type fs-type-in">دخولية</span>' +
        '<h2 class="fs-sh-title" id="fs-sheet-title">' + esc(e.name) + '</h2>' +
        '<p class="fs-sh-sub">' + esc(e.short) + '</p>' +
        '<div class="fs-sh-buy"><div class="fs-prices">' + priceHtml(e) + '</div>' + buyBtn(e, true) + '</div>' +
        '<h3 class="fs-h">اختر اللون وجرّبه</h3>' + swatches(e) +
        '<h3 class="fs-h">المميزات</h3>' +
        '<ul class="fs-list">' + e.feats.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') +
          '<li><b>' + IC.palette + 'تعديل اللون</b>: ' + e.colors.map(function (c) { return COLORS[c][0]; }).join('، ') + '، أو أي لون تبيه</li>' +
          '<li><b>' + IC.text + 'نصك الخاص</b>: تكتب نص الدخول بنفسك (لين 40 حرف)</li>' +
          (e.sound ? '<li><b>' + IC.sound + 'بصوت ' + esc(e.sound) + '</b>: تتحكم بعلو الصوت أو تطفيه</li>' : '<li>بدون صوت</li>') +
        '</ul>' +
        '<h3 class="fs-h">طريقة العمل</h3>' +
        '<ul class="fs-list fs-list-plain"><li>تطلع بشاشة البث 4 ثواني أول ما تدخل لوبي أي لعبة بالمنصة، مرة وحدة لكل دخول.</li>' +
          '<li>يطلع فيها إطارك المفعّل كامل واسمك، وتحته نص دخولك.</li>' +
          '<li>تخف لحالها على أجهزة الستريمرز الضعيفة، فما تثقّل البث.</li></ul>' +
        '<h3 class="fs-h">طريقة الاستلام والتفعيل</h3>' +
        '<ol class="fs-steps">' + STEPS.map(function (s) { return '<li>' + s + '</li>'; }).join('') +
          '<li>تنضاف الدخولية لحسابك وتتفعّل لو ما عندك دخولية ثانية</li>' +
          '<li>من <a href="profile.html#entrance">ملفك ← المقتنيات ← الدخولية</a>: اختر الدخولية، عدّل لونها ونصها' + (e.sound ? ' وصوتها' : '') + '، وشغّلها أو أوقفها</li></ol>' +
        '<p class="fs-note">الكود يُستخدم مرة وحدة. عشان تطلع الدخولية في البث لازم حسابك يكون مربوط بتيك توك.</p>' +
      '</div>';
  }

  function bundleSheet(b) {
    var timer = saleOn(b) ? '<div class="pd-timer" id="pd-timer" data-end="' + esc(b.saleEnd) + '"><span class="pd-timer-lbl">ينتهي العرض خلال</span><span class="pd-cd" dir="ltr"><span><b data-u="d">0</b><i>يوم</i></span><span><b data-u="h">00</b><i>ساعة</i></span><span><b data-u="m">00</b><i>دقيقة</i></span><span><b data-u="s">00</b><i>ثانية</i></span></span></div>' : '';
    return '<div class="fs-sh-gal"><div class="pd-main">' + (b.ribbon ? '<span class="pd-ribbon">' + esc(b.ribbon) + '</span>' : '') + '<img id="pd-img" src="' + esc(b.gallery[0][0]) + '" alt="' + esc(b.name) + '"></div>' +
        '<div class="pd-thumbs" role="list">' + b.gallery.map(function (g, i) {
          return '<button type="button" class="pd-th' + (i ? '' : ' on') + '" role="listitem" data-src="' + esc(g[0]) + '" aria-label="' + esc(g[1]) + '"><img src="' + esc(g[0]) + '" alt="" loading="lazy"></button>';
        }).join('') + '</div></div>' +
      '<div class="fs-sh-info">' +
        '<span class="fs-type fs-type-in">باكج</span>' +
        '<h2 class="fs-sh-title" id="fs-sheet-title">' + esc(b.name) + '</h2>' +
        '<p class="fs-sh-sub">' + esc(b.short) + '</p>' +
        '<div class="fs-sh-buy"><div class="fs-prices">' + priceHtml(b) + '</div>' + buyBtn(b, true) + '</div>' + timer +
        '<h3 class="fs-h">محتويات الباكج' + (b.tries ? '<span class="fs-h-sub">جرّب أي قطعة بصورتك</span>' : '') + '</h3>' +
        '<ul class="pd-list">' + b.items.map(function (it) {
          var t = b.tries && b.tries.some(function (c) { return c.kind === it[2]; });
          return '<li' + (t ? ' class="pd-li-try"' : '') + '><div class="pd-li-t"><b>' + esc(it[0]) + '</b><span>' + esc(it[1]) + '</span></div>' +
            (t ? '<button type="button" class="fs-try-btn" data-btry="' + skuOf(b) + '" data-kind="' + it[2] + '">' + IC.play + 'جرّب</button>' : '') + '</li>';
        }).join('') + '</ul>' +
        '<h3 class="fs-h">طريقة الاستلام والتفعيل</h3>' +
        '<ol class="fs-steps">' + STEPS.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '<li>ينضاف الباكج لحسابك على طول، وفعّله من ملفك ← المقتنيات</li></ol>' +
        '<p class="fs-note">الكود يُستخدم مرة وحدة. عشان تطلع القطع في البث لازم حسابك يكون مربوط بتيك توك.</p>' +
      '</div>';
  }

  function pidSheet(d) {
    return '<div class="fs-sh-gal"><div class="pd-main"><img src="assets/store/premium-id-' + d.tier + '.webp" alt="' + esc(d.name) + '"></div></div>' +
      '<div class="fs-sh-info">' +
        '<span class="fs-type fs-type-in">آيدي مميز</span>' +
        '<h2 class="fs-sh-title" id="fs-sheet-title">' + esc(d.name) + ' — ' + esc(d.title) + '</h2>' +
        '<p class="fs-sh-sub">' + esc(d.short) + '</p>' +
        '<div class="fs-sh-buy"><div class="fs-prices">' + priceHtml(d) + '</div>' + buyBtn(d, true) + '</div>' +
        '<h3 class="fs-h">المميزات</h3>' +
        '<ul class="fs-list fs-list-plain">' +
          '<li>تختار رقمك بنفسك من <b>' + esc(d.range[0]) + '</b> إلى <b>' + esc(d.range[1]) + '</b> (' + esc(d.digits) + ')، مثل <b dir="ltr">#' + esc(d.ex) + '</b>.</li>' +
          '<li>يطلع آيديك بشارة «' + esc(d.title) + '» اللامعة بالبروفايل والتوب وبطاقات البث.</li>' +
          '<li>ما يتغيّر شي من حسابك: نقاطك ومقتنياتك وألقاب التوب تبقى زي ما هي.</li></ul>' +
        '<h3 class="fs-h">طريقة الاستلام والتفعيل</h3>' +
        '<ol class="fs-steps">' +
          '<li>بعد الدفع يوصلك كود الآيدي <b dir="ltr">PID-XXXX-XXXX</b></li>' +
          '<li>سجّل دخولك في الموقع أو أنشئ حساب جديد</li>' +
          '<li>افتح <a href="redeem.html">استرداد كود</a> والصق الكود</li>' +
          '<li>اكتب الرقم اللي تبيه واضغط «ابحث عن التوفر». لو مأخوذ يقترح عليك أرقام قريبة</li>' +
          '<li>اضغط «خذ الآيدي» وأكّد، ويصير آيديك على طول</li></ol>' +
        '<p class="fs-note">الكود لفئة ' + esc(d.digits) + ' بس، ويُستخدم مرة وحدة. أخذ الآيدي نهائي، فتأكد من الرقم قبل ما تأكّد.</p>' +
      '</div>';
  }

  var open = null, lastFocus = null, timerIv = null;
  function openSheet(type, key) {
    var p = (type === 'bundle' ? BUNDLES : type === 'pid' ? PIDS : ENTRANCES).filter(function (x) { return x.key === key; })[0];
    if (!p) return;
    open = { type: type, key: key };
    lastFocus = document.activeElement;
    var sh = $('#fs-sheet'), inner = $('#fs-sheet-in');
    inner.className = 'fs-sheet-in fs-sh-' + type;
    inner.style.setProperty('--hue', p.hue);
    inner.innerHTML = type === 'bundle' ? bundleSheet(p) : type === 'pid' ? pidSheet(p) : entranceSheet(p);
    sh.hidden = false;
    document.documentElement.classList.add('fs-lock');
    requestAnimationFrame(function () { sh.classList.add('show'); });
    var x = $('.fs-x', sh); if (x) x.focus();
    if (type === 'bundle') startTimer();
  }
  function closeSheet() {
    var sh = $('#fs-sheet');
    if (sh.hidden) return;
    sh.classList.remove('show');
    clearInterval(timerIv);
    open = null;
    document.documentElement.classList.remove('fs-lock');
    setTimeout(function () { if (!open) { sh.hidden = true; $('#fs-sheet-in').innerHTML = ''; } }, 200);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function startTimer() {
    var t = $('#pd-timer'); if (!t) return;
    var end = Date.parse(t.getAttribute('data-end')), u = {};
    t.querySelectorAll('[data-u]').forEach(function (b) { u[b.getAttribute('data-u')] = b; });
    function tick() {
      var left = Math.floor((end - Date.now()) / 1000);
      if (left <= 0) { clearInterval(timerIv); render(); if (open) openSheet(open.type, open.key); return; }
      u.d.textContent = Math.floor(left / 86400); u.h.textContent = pad(Math.floor(left % 86400 / 3600));
      u.m.textContent = pad(Math.floor(left % 3600 / 60)); u.s.textContent = pad(left % 60);
    }
    tick(); clearInterval(timerIv); timerIv = setInterval(tick, 1000);
  }

  /* ---------------------------------------------------------------- الأحداث */

  function setColor(key, c) {
    state.color[key] = c;
    // نحدّث اللون بالبطاقة وبالنافذة بدون ما نعيد رسم الصفحة كلها
    var e = ENTRANCES.filter(function (x) { return x.key === key; })[0];
    document.querySelectorAll('.fs-sw').forEach(function (sw) {
      if (!sw.querySelector('[data-key="' + key + '"]')) return;
      var tmp = document.createElement('div'); tmp.innerHTML = swatches(e, sw.classList.contains('fs-sw-c')); sw.replaceWith(tmp.firstChild);
    });
  }

  function toggleFav(id) {
    var A = window.AGPAuth;
    if (!A.getToken()) { if (window.AGPSite) window.AGPSite.openAuth(); return; }
    var on = favs.indexOf(id) === -1;
    favs = on ? favs.concat(id) : favs.filter(function (x) { return x !== id; });
    if (state.tab === 'favs') render();
    else document.querySelectorAll('[data-fav="' + id + '"]').forEach(function (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.textContent = on ? '♥' : '♡'; });
    A.request('/api/store/favorite', { method: 'POST', body: { productId: id, on: on } }).catch(function () { toast('ما انحفظت المفضلة، حاول مرة ثانية'); });
  }

  function bind() {
    // صورة مضغوطة ناقصة ← الأصلية
    document.addEventListener('error', function (ev) { var i = ev.target; if (i.dataset && i.dataset.full) { i.src = i.dataset.full; delete i.dataset.full; } }, true);
    document.addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-tryx],[data-tryre],[data-btry],[data-fav],[data-frame],[data-card],[data-find],[data-findtier],[data-sub],[data-tab],[data-try],[data-open],[data-color],[data-close],.pd-th,.fs-card');
      if (!t) return;
      if (t.hasAttribute('data-tryx')) { closeTry(); return; }
      if (t.hasAttribute('data-tryre')) { replay(Number(t.getAttribute('data-tryre'))); return; }
      if (t.hasAttribute('data-btry')) { ev.stopPropagation(); openTry(t.getAttribute('data-btry'), t.getAttribute('data-kind')); return; }
      if (t.hasAttribute('data-fav')) { toggleFav(Number(t.getAttribute('data-fav'))); return; }
      if (t.hasAttribute('data-frame')) { state.frame = t.getAttribute('data-frame'); state.sub = null; render(); return; }
      if (t.hasAttribute('data-find')) { lookup(t.getAttribute('data-find')); $('#fs-find').scrollIntoView({ block: 'nearest' }); return; }
      if (t.hasAttribute('data-findtier')) { lookup('', t.getAttribute('data-findtier')); return; }
      if (t.hasAttribute('data-card')) { state.card = t.getAttribute('data-card'); render(); return; }
      if (t.hasAttribute('data-sub')) { state.sub = Number(t.getAttribute('data-sub')) || null; render(); return; }
      if (t.hasAttribute('data-tab')) {
        state.tab = t.getAttribute('data-tab'); try { history.replaceState(null, '', state.tab === 'all' ? location.pathname : '#' + state.tab); } catch (e) {} render();
        // من بطاقة القسم أو «عرض الكل»: ننزل للمنتجات
        if (t.hasAttribute('data-scroll') || t.classList.contains('fs-g-all')) { var tb = $('#fs-tabs'); if (tb) tb.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
        return;
      }
      if (t.hasAttribute('data-try')) { ev.stopPropagation(); tryEntrance(ENTRANCES.filter(function (x) { return x.key === t.getAttribute('data-try'); })[0]); return; }
      if (t.hasAttribute('data-color')) { setColor(t.getAttribute('data-key'), t.getAttribute('data-color')); return; }
      if (t.hasAttribute('data-close')) { closeSheet(); return; }
      if (t.hasAttribute('data-open')) { var o = t.getAttribute('data-open').split(':'); openSheet(o[0], o[1]); return; }
      if (t.classList.contains('pd-th')) {
        if (t.classList.contains('on')) return;
        document.querySelectorAll('.pd-th.on').forEach(function (x) { x.classList.remove('on'); });
        t.classList.add('on');
        var img = $('#pd-img'); img.style.opacity = '0';
        setTimeout(function () { img.src = t.getAttribute('data-src'); img.style.opacity = '1'; }, 150);
        return;
      }
      // الضغط على البطاقة نفسها (مو على زر أو لون) يفتح التفاصيل
      if (t.classList.contains('fs-card') && !checking && !t.hasAttribute('data-nosheet') && !ev.target.closest('a,button,label,input')) openSheet(t.getAttribute('data-type'), t.getAttribute('data-key'));
    });
    document.addEventListener('input', function (ev) {
      var i = ev.target;
      if (i.matches && i.matches('.fs-dot-free input')) {
        var lab = i.closest('.fs-dot-free'); lab.style.setProperty('--c', i.value); lab.classList.add('on');
        state.color[i.getAttribute('data-key')] = i.value.toLowerCase();
        var sw = i.closest('.fs-sw');
        sw.querySelectorAll('.fs-dot[data-color]').forEach(function (d) { d.classList.remove('on'); d.setAttribute('aria-checked', 'false'); });
        sw.querySelector('.fs-sw-name').textContent = 'لون حر';
      }
    });
    document.addEventListener('change', function (ev) {
      if (ev.target.matches && ev.target.matches('.fs-dot-free input')) setColor(ev.target.getAttribute('data-key'), ev.target.value.toLowerCase());
    });
    document.addEventListener('submit', function (ev) { if (ev.target.id === 'fs-find') { ev.preventDefault(); lookup($('#fs-find-in').value); } });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !closeTry()) closeSheet(); });
  }

  function init() {
    var h = (location.hash || '').slice(1);
    if (TABS.some(function (t) { return t[0] === h; })) state.tab = h;
    renderPay();
    render();
    bind();
    if (DP) DP.ready.then(function (on) {
      checking = false;
      if (on) useStore(h);
      render();
      if (on && h === state.tab && h !== 'all') $('#fs-tabs').scrollIntoView();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

/**
 * سلة المتجر ودفعه (frames.html و pricing.html): الدفع عبر زيرو بتبويب ثاني، والمنتج
 * ينضاف لحساب المشتري تلقائياً بدون كود. ومعها كود الخصم و«طلباتي».
 *
 * data-direct="<key>" = شراء مباشر، data-cart="<key>" = أضف للسلة، data-orders = طلباتي.
 * المنتجات وأسعارها من GET /api/store (backend/store/store-service.js). لو الدفع مو مفتوح
 * لهذا الزائر ready ترجع false والصفحة تبقى على أزرار سلة.
 * frames.html?ref=CODE = رابط مسوّق: كود الخصم ينحفظ وينطبق لحاله.
 * يعتمد على auth/auth-client.js و js/agp-site.js.
 */
(function () {
  'use strict';
  var A = window.AGPAuth;
  var POLL_MS = 5000, MAX_POLLS = 120;   // 10 دقايق والصفحة ظاهرة، وبعدها الإشعار يسلّم لحاله
  var ERR = {
    unauthorized: 'سجّل دخولك أول عشان ينضاف المنتج لحسابك.',
    design_paid: 'هذا الطلب مدفوع من قبل، حدّث الصفحة.',
    already_owned: 'هذا المنتج موجود بحسابك من قبل.',
    one_plan_only: 'اختر باقة اشتراك وحدة بس.',
    not_streamer: 'الاشتراك لحسابات الستريمر. حوّل حسابك لستريمر من صفحة حسابك وارجع اشترك.',
    sold_out: 'نفدت الكمية.',
    product_unavailable: 'المنتج ما عاد متوفر، حدّث الصفحة.',
    invalid_coupon: 'كود الخصم غير صحيح أو موقوف، وشلناه. جرّب مرة ثانية.',
    invalid_total: 'أقل مبلغ للدفع ريال واحد.',
    payments_not_configured: 'الدفع غير متاح حالياً.',
    payment_gateway_error: 'تعذّر فتح صفحة الدفع، حاول مرة ثانية بعد شوي.'
  };
  var CART_KEY = 'agp-direct-cart', PENDING_KEY = 'agp-direct-pending', PENDING_MS = 24 * 3600 * 1000;
  var COUPON_KEY = 'agp-direct-coupon';
  var store = null, products = null, box = null, cur = null, busy = false, lastFocus = null, fab = null;

  function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function save(k, v) { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch (e) { /* التخزين مقفول */ } }
  function cart() { return [].concat(load(CART_KEY, [])).filter(function (s) { return products && products[s]; }); }
  function setCart(list) { save(CART_KEY, list.length ? list : null); sync(); }
  function removeSkus(skus) { setCart(cart().filter(function (s) { return skus.indexOf(s) === -1; })); }
  function names(skus) { return skus.map(function (s) { return '«' + products[s].name + '»'; }).join(' و'); }
  function money(n) { return (Math.round(n * 100) / 100).toFixed(2) + ' ر.س'; }

  function req(path, body) { return A.request('/api/store' + path, body ? { method: 'POST', body: body } : { method: 'GET' }); }
  function coupon() { return load(COUPON_KEY, null); }   // {code, pct} — pct ينعرف بعد التحقق من الخادم
  function checkCoupon(code) {
    return req('/coupon', { code: code }).then(function (r) {
      if (r && r.success) save(COUPON_KEY, { code: r.code, pct: r.pct });
      else if (r && r.error === 'invalid_coupon') save(COUPON_KEY, null);
      return r;
    });
  }

  function signedIn() { return Boolean(A && A.getToken && A.getToken()); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function link(text, href, cls) { var a = el('a', cls, text); a.href = href; return a; }

  /* ---------- النافذة ---------- */

  function show(title, text, actions, orderId, tone) {
    if (!box) {
      box = el('div', 'dp'); box.hidden = true;
      box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'dp-t');
      document.body.appendChild(box);
      document.addEventListener('keydown', function (e) {
        if (box.hidden) return;
        if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); return; }
        if (e.key !== 'Tab') return;
        var f = box.querySelectorAll('a,button,input'), first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }, true);
    }
    if (box.hidden) lastFocus = document.activeElement;
    var card = el('div', 'dp-box' + (tone ? ' is-' + tone : ''));
    var h = el('h2', '', title); h.id = 'dp-t';
    var p = el('p', '', text); p.setAttribute('role', 'status');
    card.append(h, p);
    if (orderId) { var o = el('div', 'dp-no'); o.append(el('span', '', 'رقم الطلب')); var n = el('b', '', '#' + orderId); n.dir = 'ltr'; o.append(n); card.append(o); }
    var acts = el('div', 'dp-acts');
    actions.forEach(function (a) { acts.append(a); });
    card.append(acts);
    box.replaceChildren(card);
    box.hidden = false;
    (acts.firstChild || card).focus();
  }
  function close() { cur = null; if (box) box.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  function closeBtn(text) { var b = el('button', 'btn btn-ghost', text); b.type = 'button'; b.addEventListener('click', close); return b; }
  function fail(code, detail, sku) { show('ما تم الشراء', (sku && products[sku] ? names([sku]) + ': ' : '') + (ERR[code] || 'صار خطأ، حاول مرة ثانية.') + (detail ? ' — ' + detail : ''), [closeBtn('إغلاق')], null, 'err'); }

  /* ---------- الشراء ---------- */

  function needLogin() {
    if (signedIn()) return false;
    if (box && !box.hidden) close();
    if (window.AGPSite) window.AGPSite.openAuth(); else location.href = 'login.html';
    return true;
  }

  function buy(skus) {
    if (busy || !products || !skus.length) return;
    if (needLogin()) return;
    // التبويب ينفتح مع الضغطة نفسها عشان المتصفح ما يحظره
    var tab = window.open('', '_blank');
    busy = true;
    var cp = coupon();
    req('/checkout', { items: skus, coupon: cp ? cp.code : '' }).then(function (r) {
      busy = false;
      if (!r || !r.success || !r.redirectUrl) { if (tab) tab.close(); if (r && r.error === 'invalid_coupon') save(COUPON_KEY, null); fail(r && r.error, r && r.detail, r && r.key); return; }
      if (tab) { tab.opener = null; tab.location.href = r.redirectUrl; }
      cur = { skus: skus, coupon: cp && cp.code, orderId: r.orderId, url: r.redirectUrl, polls: 0 };
      // لو الصفحة تسكّرت أو تحدّثت: ننظّف السلة ونعلمه أول ما يرجع (resume)
      save(PENDING_KEY, { skus: skus, orderId: r.orderId, at: Date.now() });
      waiting();
      poll(cur);
    }, function () { busy = false; if (tab) tab.close(); fail(); });
  }

  function isDesign(skus) { return /^design:/.test(skus[0] || ''); }
  var onPaid = null;

  function waiting() {
    var a = link('افتح صفحة الدفع', cur.url, 'btn btn-primary'); a.target = '_blank'; a.rel = 'noopener noreferrer';
    show('كمّل الدفع بالتبويب الثاني', (isDesign(cur.skus) ? 'أول ما يتأكد الدفع يوصلنا طلبك ونبدأ.' : 'أول ما يتأكد الدفع ينضاف ' + names(cur.skus) + ' لحسابك تلقائياً.') + (cur.coupon ? ' انطبق كود الخصم ' + cur.coupon + '.' : ''), [a, closeBtn('إغلاق')], cur.orderId);
  }

  function poll(c) {
    setTimeout(function () {
      if (cur !== c) return;
      if (document.hidden) { poll(c); return; }
      req('/order?id=' + encodeURIComponent(c.orderId)).then(function (r) {
        if (cur !== c) return;
        if (r && r.success && r.order.status === 'completed') { done(c, r); return; }
        if (++c.polls < MAX_POLLS) { poll(c); return; }
        show('ما وصلنا تأكيد الدفع للحين', 'لو انخصم المبلغ لا تدفع مرة ثانية، طلبك يكتمل لحاله أول ما يتأكد. ولو تأخر تواصل مع الدعم برقم الطلب.', [closeBtn('إغلاق')], c.orderId);
      }, function () { if (cur === c && ++c.polls < MAX_POLLS) poll(c); });
    }, POLL_MS);
  }

  function done(c, r) {
    var codes = r.premiumCodes || [], acts = [];
    if (isDesign(c.skus)) {
      cur = null; save(PENDING_KEY, null);
      var id = c.skus[0].slice(7), go;
      if (onPaid) { go = el('button', 'btn btn-primary', 'شوف طلبك'); go.type = 'button'; go.addEventListener('click', close); onPaid(); }
      else go = link('شوف طلبك', 'custom-design.html?id=' + id, 'btn btn-primary');
      show('تم الدفع ووصلنا طلبك', 'نبدأ تصميمك ونرسل لك أول ما تجهز المعاينة.', [go], c.orderId, 'ok');
      return;
    }
    var plan = c.skus.some(function (s) { return /^plan:/.test(s); });
    var items = c.skus.some(function (s) { return !/^(plan|pid):/.test(s) && products[s].group !== 'plan'; });
    cur = null;
    save(PENDING_KEY, null);
    removeSkus(c.skus);
    // الآيدي: يفتح اختيار الرقم مباشرة (الكود ينقرا من الرابط)
    codes.forEach(function (code, i) { acts.push(link(codes.length > 1 ? 'اختر رقمك ' + (i + 1) : 'اختر رقمك', 'redeem.html?code=' + encodeURIComponent(code), 'btn btn-primary')); });
    if (items) acts.push(link('افتح ملفك', 'profile.html', 'btn ' + (acts.length ? 'btn-secondary' : 'btn-primary')));
    if (plan) { acts.push(link('شوف اشتراكك', 'profile.html#subscription', 'btn ' + (acts.length ? 'btn-secondary' : 'btn-primary'))); if (A.refreshUser) A.refreshUser(); }
    show('تم الدفع بنجاح', 'انضاف ' + names(c.skus) + ' لحسابك.' + (codes.length ? ' باقي تختار رقم آيديك.' : ''), acts.concat(closeBtn('إغلاق')), c.orderId, 'ok');
  }

  /** رجع للصفحة وعنده طلب ما شفنا نتيجته: لو اندفع نعلمه وننظّف السلة. */
  function resume() {
    var p = load(PENDING_KEY, null);
    if (!p || !signedIn()) return;
    if (!Array.isArray(p.skus) || Date.now() - p.at > PENDING_MS) { save(PENDING_KEY, null); return; }
    req('/order?id=' + encodeURIComponent(p.orderId)).then(function (r) {
      if (cur || (box && !box.hidden)) return;
      if (r && r.success && r.order.status === 'completed') done({ skus: p.skus.filter(function (s) { return products[s] || isDesign([s]); }), orderId: p.orderId }, r);
    }, function () {});
  }

  /* ---------- السلة ---------- */

  function openCart() {
    var list = cart();
    if (!list.length) { show('سلتك فاضية', 'أضف منتجات وارجع ادفعها كلها مرة وحدة.', [closeBtn('كمّل تسوّق')]); return; }
    var sum = list.reduce(function (a, s) { return a + products[s].price; }, 0), cp = coupon();
    var off = cp && cp.pct ? Math.round(sum * cp.pct) / 100 : 0;
    var pay = el('button', 'btn btn-primary', 'ادفع ' + money(sum - off));
    pay.type = 'button'; pay.addEventListener('click', function () { buy(cart()); });
    show('سلتك', '', [pay, closeBtn('كمّل تسوّق')]);
    var ul = el('ul', 'dp-list');
    list.forEach(function (s) {
      var li = el('li'), x = el('button', 'dp-rm', 'حذف'); x.type = 'button'; x.setAttribute('aria-label', 'حذف ' + products[s].name);
      x.addEventListener('click', function () { removeSkus([s]); openCart(); });
      li.append(el('span', '', products[s].name), el('b', '', money(products[s].price)), x);
      ul.append(li);
    });
    if (off) {
      var li = el('li', 'dp-off'), rm = el('button', 'dp-rm', 'شيل الكود'); rm.type = 'button';
      rm.addEventListener('click', function () { save(COUPON_KEY, null); openCart(); });
      li.append(el('span', '', 'خصم ' + cp.pct + '% بكود ' + cp.code), el('b', '', '-' + money(off)), rm);
      ul.append(li);
    }
    box.querySelector('p').replaceWith(ul);
    if (!off) ul.after(couponForm());
  }

  function couponForm() {
    var f = el('form', 'dp-coupon'), i = el('input'), b = el('button', 'btn btn-secondary', 'طبّق'), m = el('p', 'dp-cmsg');
    i.placeholder = 'كود الخصم'; i.setAttribute('aria-label', 'كود الخصم'); i.dir = 'ltr'; i.autocomplete = 'off'; i.maxLength = 40;
    m.setAttribute('role', 'alert'); b.type = 'submit';
    f.append(i, b, m);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!i.value.trim() || b.disabled) return;
      b.disabled = true;
      checkCoupon(i.value.trim()).then(function (r) {
        if (!f.isConnected) return;
        if (r && r.success) { openCart(); return; }
        b.disabled = false;
        m.textContent = r && r.error === 'rate_limited' ? 'محاولات كثيرة، انتظر شوي.' : r && r.error === 'invalid_coupon' ? 'الكود غير صحيح أو موقوف.' : 'تعذّر التحقق من الكود، حاول مرة ثانية.';
      }, function () { b.disabled = false; m.textContent = 'تعذّر الاتصال، حاول مرة ثانية.'; });
    });
    return f;
  }

  /* ---------- طلباتي ---------- */

  function openOrders() {
    if (needLogin()) return;
    show('طلباتي', 'جاري التحميل…', [closeBtn('إغلاق')]);
    var card = box.firstChild;
    req('/orders').then(function (r) {
      if (box.firstChild !== card || box.hidden) return;
      var p = card.querySelector('p');
      if (!r || !r.success) { p.textContent = 'تعذّر تحميل طلباتك، حاول مرة ثانية.'; return; }
      if (!r.orders.length) { p.textContent = 'ما عندك طلبات للحين.'; return; }
      var ul = el('ul', 'dp-list dp-orders');
      r.orders.forEach(function (o) {
        var li = el('li'), t = el('span'), no = el('b', '', '#' + o.id); no.dir = 'ltr';
        t.append(no, el('small', '', new Date(o.createdAt).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })),
          el('span', '', o.items.map(function (x) { return x.name; }).join('، ')));
        li.append(t, el('b', '', money(o.total)));
        ul.append(li);
      });
      if (r.orders.length > 5) {
        var q = el('input', 'dp-q'); q.type = 'search'; q.placeholder = 'ابحث برقم الطلب أو المنتج'; q.setAttribute('aria-label', q.placeholder);
        q.addEventListener('input', function () {
          var v = q.value.trim().replace(/^#/, '');
          Array.prototype.forEach.call(ul.children, function (li) { li.hidden = li.textContent.indexOf(v) === -1; });
        });
        p.before(q);
      }
      p.replaceWith(ul);
    }, function () { if (box.firstChild === card) card.querySelector('p').textContent = 'تعذّر الاتصال، حاول مرة ثانية.'; });
  }

  /** يحدّث زر السلة العائم وأزرار «أضف للسلة» (تنادى بعد كل رسم للبطاقات). */
  function sync() {
    var list = cart();
    Array.prototype.forEach.call(document.querySelectorAll('[data-cart]'), function (b) {
      var on = list.indexOf(b.getAttribute('data-cart')) !== -1;
      b.textContent = on ? 'بالسلة ✓' : 'أضف للسلة';
      b.classList.toggle('on', on);
    });
    if (!fab) {
      if (!list.length) return;
      fab = el('button', 'dp-fab'); fab.type = 'button'; fab.addEventListener('click', openCart);
      document.body.appendChild(fab);
    }
    fab.hidden = !list.length;
    fab.replaceChildren(el('span', '', 'السلة'), el('b', '', String(list.length)));
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-orders]')) { e.preventDefault(); openOrders(); return; }
    var b = e.target.closest && e.target.closest('[data-direct],[data-cart]');
    if (!b || !products) return;
    e.preventDefault();
    if (b.hasAttribute('data-direct')) { buy([b.getAttribute('data-direct')]); return; }
    var s = b.getAttribute('data-cart'), list = cart();
    if (list.indexOf(s) !== -1) { openCart(); return; }
    // باقة وحدة من كل نوع بالسلة (اشتراك / متجر استريمر): الجديدة تحل محل القديمة
    var kind = function (k) { return /^plan:/.test(k) ? 'sub' : products[k].group === 'plan' ? 'plan' : ''; };
    if (kind(s)) list = list.filter(function (x) { return kind(x) !== kind(s); });
    setCart(list.concat(s));
    if (window.AGPSite) window.AGPSite.toast('انضاف للسلة');
  });
  window.addEventListener('storage', function (e) { if (e.key === CART_KEY && products) sync(); });

  function applyRef() {
    var ref = /[?&]ref=([^&]+)/.exec(location.search);
    if (!ref) return;
    try { ref = decodeURIComponent(ref[1]).slice(0, 40); } catch (e) { return; }
    checkCoupon(ref).then(function (r) {
      if (r && r.success && window.AGPSite) window.AGPSite.toast('انطبق كود الخصم ' + r.code + ' (' + r.pct + '%)');
    }, function () {});
  }
  if (location.hash === '#orders') setTimeout(openOrders, 0);

  window.AGPDirectPay = {
    /** Promise: true لو الدفع بالموقع مفتوح لهذا الزائر. */
    ready: (A && A.request ? req('') : Promise.resolve(null)).then(function (r) {
      if (r && r.success && r.enabled) {
        store = r; products = {};
        r.products.forEach(function (p) { products[p.key] = p; });
        sync(); resume(); applyRef();
      }
      return Boolean(products);
    }, function () { return false; }),
    sync: function () { if (products) sync(); },
    /** دفع طلب تصميم خاص (المفتاح 'design:<رقم>') — js/agp-custom-design.js */
    pay: function (key, name, done) { products[key] = { key: key, name: name, price: 0, group: 'design' }; onPaid = done; buy([key]); },
    has: function (key) { return Boolean(products && products[key]); },
    get: function (key) { return products && products[key]; },
    /** بيانات المتجر: products, categories, streamers, favorites. */
    store: function () { return store; }
  };
})();

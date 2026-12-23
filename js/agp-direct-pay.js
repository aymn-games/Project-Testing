/**
 * الشراء المباشر من صفحات الموقع (frames.html و pricing.html) عبر زيرو:
 * الدفع بتبويب ثاني، والمنتج ينضاف لحساب المشتري تلقائياً بدون كود.
 *
 * data-direct="<sku>" = شراء مباشر، data-cart="<sku>" = أضف للسلة. المنتجات وأسعارها بالخادم
 * (backend/store/direct-products.js). لو الشراء المباشر مو مفعّل لهذا الزائر
 * enabled() ترجع false والصفحة تبقى على أزرار سلة.
 * يعتمد على auth/auth-client.js و js/agp-site.js.
 */
(function () {
  'use strict';
  var A = window.AGPAuth;
  var POLL_MS = 5000, MAX_POLLS = 120;   // 10 دقايق والصفحة ظاهرة، وبعدها الإشعار يسلّم لحاله
  var ERR = {
    unauthorized: 'سجّل دخولك أول عشان ينضاف المنتج لحسابك.',
    already_owned: 'هذا المنتج موجود بحسابك من قبل.',
    one_plan_only: 'اختر باقة اشتراك وحدة بس.',
    not_streamer: 'الاشتراك لحسابات الستريمر. حوّل حسابك لستريمر من صفحة حسابك وارجع اشترك.',
    payments_not_configured: 'الدفع غير متاح حالياً.',
    payment_gateway_error: 'تعذّر فتح صفحة الدفع، حاول مرة ثانية بعد شوي.'
  };
  var CART_KEY = 'agp-direct-cart', PENDING_KEY = 'agp-direct-pending', PENDING_MS = 24 * 3600 * 1000;
  var products = null, box = null, cur = null, busy = false, lastFocus = null, fab = null;

  function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function save(k, v) { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch (e) { /* التخزين مقفول */ } }
  function cart() { return [].concat(load(CART_KEY, [])).filter(function (s) { return products && products[s]; }); }
  function setCart(list) { save(CART_KEY, list.length ? list : null); sync(); }
  function removeSkus(skus) { setCart(cart().filter(function (s) { return skus.indexOf(s) === -1; })); }
  function names(skus) { return skus.map(function (s) { return '«' + products[s].name + '»'; }).join(' و'); }
  function money(n) { return (Math.round(n * 100) / 100).toFixed(2) + ' ر.س'; }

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
        var f = box.querySelectorAll('a,button'), first = f[0], last = f[f.length - 1];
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

  function buy(skus) {
    if (busy || !products || !skus.length) return;
    if (!signedIn()) {
      if (box && !box.hidden) close();
      if (window.AGPSite) window.AGPSite.openAuth(); else location.href = 'login.html';
      return;
    }
    // التبويب ينفتح مع الضغطة نفسها عشان المتصفح ما يحظره
    var tab = window.open('', '_blank');
    busy = true;
    A.directCheckout(skus).then(function (r) {
      busy = false;
      if (!r || !r.success || !r.redirectUrl) { if (tab) tab.close(); fail(r && r.error, r && r.detail, r && r.sku); return; }
      if (tab) { tab.opener = null; tab.location.href = r.redirectUrl; }
      cur = { skus: skus, orderId: r.orderId, url: r.redirectUrl, polls: 0 };
      // لو الصفحة تسكّرت أو تحدّثت: ننظّف السلة ونعلمه أول ما يرجع (resume)
      save(PENDING_KEY, { skus: skus, orderId: r.orderId, at: Date.now() });
      waiting();
      poll(cur);
    }, function () { busy = false; if (tab) tab.close(); fail(); });
  }

  function waiting() {
    var a = link('افتح صفحة الدفع', cur.url, 'btn btn-primary'); a.target = '_blank'; a.rel = 'noopener noreferrer';
    show('كمّل الدفع بالتبويب الثاني', 'أول ما يتأكد الدفع ينضاف ' + names(cur.skus) + ' لحسابك تلقائياً.', [a, closeBtn('إغلاق')], cur.orderId);
  }

  function poll(c) {
    setTimeout(function () {
      if (cur !== c) return;
      if (document.hidden) { poll(c); return; }
      A.getStoreOrder(c.orderId).then(function (r) {
        if (cur !== c) return;
        if (r && r.success && r.order.status === 'completed') { done(c, r); return; }
        if (++c.polls < MAX_POLLS) { poll(c); return; }
        show('ما وصلنا تأكيد الدفع للحين', 'لو انخصم المبلغ لا تدفع مرة ثانية، بينضاف المنتج لحسابك أول ما يتأكد. ولو تأخر تواصل مع الدعم برقم الطلب.', [closeBtn('إغلاق')], c.orderId);
      }, function () { if (cur === c && ++c.polls < MAX_POLLS) poll(c); });
    }, POLL_MS);
  }

  function done(c, r) {
    var codes = r.premiumCodes || [], acts = [];
    var plan = c.skus.some(function (s) { return /^plan:/.test(s); });
    var items = c.skus.some(function (s) { return !/^(plan|pid):/.test(s); });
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
    A.getStoreOrder(p.orderId).then(function (r) {
      if (cur || (box && !box.hidden)) return;
      if (r && r.success && r.order.status === 'completed') done({ skus: p.skus.filter(function (s) { return products[s]; }), orderId: p.orderId }, r);
    }, function () {});
  }

  /* ---------- السلة ---------- */

  function openCart() {
    var list = cart();
    if (!list.length) { show('سلتك فاضية', 'أضف منتجات وارجع ادفعها كلها مرة وحدة.', [closeBtn('كمّل تسوّق')]); return; }
    var pay = el('button', 'btn btn-primary', 'ادفع ' + money(list.reduce(function (a, s) { return a + products[s].price; }, 0)));
    pay.type = 'button'; pay.addEventListener('click', function () { buy(cart()); });
    show('سلتك', '', [pay, closeBtn('كمّل تسوّق')]);
    var ul = el('ul', 'dp-list');
    list.forEach(function (s) {
      var li = el('li'), x = el('button', 'dp-rm', 'حذف'); x.type = 'button'; x.setAttribute('aria-label', 'حذف ' + products[s].name);
      x.addEventListener('click', function () { removeSkus([s]); openCart(); });
      li.append(el('span', '', products[s].name), el('b', '', money(products[s].price)), x);
      ul.append(li);
    });
    box.querySelector('p').replaceWith(ul);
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
    var b = e.target.closest && e.target.closest('[data-direct],[data-cart]');
    if (!b || !products) return;
    e.preventDefault();
    if (b.hasAttribute('data-direct')) { buy([b.getAttribute('data-direct')]); return; }
    var s = b.getAttribute('data-cart'), list = cart();
    if (list.indexOf(s) !== -1) { openCart(); return; }
    // باقة اشتراك وحدة بالسلة: الجديدة تحل محل القديمة
    if (/^plan:/.test(s)) list = list.filter(function (x) { return !/^plan:/.test(x); });
    setCart(list.concat(s));
    if (window.AGPSite) window.AGPSite.toast('انضاف للسلة');
  });
  window.addEventListener('storage', function (e) { if (e.key === CART_KEY && products) sync(); });

  window.AGPDirectPay = {
    /** Promise: true لو الشراء المباشر مفعّل لهذا الزائر. */
    ready: (A && A.getDirectStore ? A.getDirectStore() : Promise.resolve(null)).then(function (r) {
      if (r && r.success && r.enabled) { products = r.products; sync(); resume(); }
      return Boolean(products);
    }, function () { return false; }),
    sync: function () { if (products) sync(); },
    has: function (sku) { return Boolean(products && products[sku]); },
    price: function (sku) { return products && products[sku] ? products[sku].price : null; }
  };
})();

/**
 * الشراء المباشر من صفحات الموقع (frames.html و pricing.html) عبر زيرو:
 * الدفع بتبويب ثاني، والمنتج ينضاف لحساب المشتري تلقائياً بدون كود.
 *
 * أي زر عليه data-direct="<sku>" يصير زر شراء. المنتجات وأسعارها بالخادم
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
    not_streamer: 'الاشتراك لحسابات الستريمر. حوّل حسابك لستريمر من صفحة حسابك وارجع اشترك.',
    payments_not_configured: 'الدفع غير متاح حالياً.',
    payment_gateway_error: 'تعذّر فتح صفحة الدفع، حاول مرة ثانية بعد شوي.'
  };
  var products = null, box = null, cur = null, busy = false, lastFocus = null;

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
  function fail(code, detail) { show('ما تم الشراء', (ERR[code] || 'صار خطأ، حاول مرة ثانية.') + (detail ? ' — ' + detail : ''), [closeBtn('إغلاق')], null, 'err'); }

  /* ---------- الشراء ---------- */

  function buy(sku) {
    if (busy || !products || !products[sku]) return;
    if (!signedIn()) {
      if (window.AGPSite) window.AGPSite.openAuth(); else location.href = 'login.html';
      return;
    }
    // التبويب ينفتح مع الضغطة نفسها عشان المتصفح ما يحظره
    var tab = window.open('', '_blank');
    busy = true;
    A.directCheckout(sku).then(function (r) {
      busy = false;
      if (!r || !r.success || !r.redirectUrl) { if (tab) tab.close(); fail(r && r.error, r && r.detail); return; }
      if (tab) { tab.opener = null; tab.location.href = r.redirectUrl; }
      cur = { sku: sku, orderId: r.orderId, url: r.redirectUrl, polls: 0 };
      waiting();
      poll(cur);
    }, function () { busy = false; if (tab) tab.close(); fail(); });
  }

  function waiting() {
    var a = link('افتح صفحة الدفع', cur.url, 'btn btn-primary'); a.target = '_blank'; a.rel = 'noopener noreferrer';
    show('كمّل الدفع بالتبويب الثاني', 'أول ما يتأكد الدفع ينضاف «' + products[cur.sku].name + '» لحسابك تلقائياً وتتحدث هذه النافذة. لو دفعت وسكّرتها يوصلك المنتج عادي.', [a, closeBtn('إغلاق')], cur.orderId);
  }

  function poll(c) {
    setTimeout(function () {
      if (cur !== c) return;
      if (document.hidden) { poll(c); return; }
      A.getStoreOrder(c.orderId).then(function (r) {
        if (cur !== c) return;
        if (r && r.success && r.order.status === 'completed') { done(c); return; }
        if (++c.polls < MAX_POLLS) { poll(c); return; }
        show('ما وصلنا تأكيد الدفع للحين', 'لو انخصم المبلغ لا تدفع مرة ثانية، بينضاف المنتج لحسابك أول ما يتأكد. ولو تأخر تواصل مع الدعم برقم الطلب.', [closeBtn('إغلاق')], c.orderId);
      }, function () { if (cur === c && ++c.polls < MAX_POLLS) poll(c); });
    }, POLL_MS);
  }

  function done(c) {
    var name = products[c.sku].name, kind = c.sku.split(':')[0], text, go;
    cur = null;
    if (kind === 'pid') { text = 'صار كود «' + name + '» بحسابك. باقي تختار رقمك.'; go = link('اختر رقمك', 'redeem.html', 'btn btn-primary'); }
    else if (kind === 'plan') { text = 'تفعّل «' + name + '» بحسابك.'; go = link('شوف اشتراكك', 'profile.html#subscription', 'btn btn-primary'); }
    else { text = 'انضاف «' + name + '» لحسابك، وتلقاه بالمقتنيات.'; go = link('افتح ملفك', 'profile.html', 'btn btn-primary'); }
    if (kind === 'plan' && A.refreshUser) A.refreshUser();
    show('تم الدفع بنجاح', text, [go, closeBtn('إغلاق')], c.orderId, 'ok');
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-direct]');
    if (b) { e.preventDefault(); buy(b.getAttribute('data-direct')); }
  });

  window.AGPDirectPay = {
    /** Promise: true لو الشراء المباشر مفعّل لهذا الزائر. */
    ready: (A && A.getDirectStore ? A.getDirectStore() : Promise.resolve(null)).then(function (r) {
      if (r && r.success && r.enabled) products = r.products;
      return Boolean(products);
    }, function () { return false; }),
    has: function (sku) { return Boolean(products && products[sku]); },
    price: function (sku) { return products && products[sku] ? products[sku].price : null; }
  };
})();

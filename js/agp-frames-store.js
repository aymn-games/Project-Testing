/**
 * متجر الإطارات (frames.html): معرض صور المنتج + عدّاد عرض الخصم.
 * الشراء نفسه من ودجت سلة (salla-mini-checkout-widget) بالصفحة.
 * السعر الفعلي يتحدد بسلة: لما ينتهي العرض (data-sale-end) يختفي العدّاد
 * والخصم ويرجع السعر المعروض للسعر الأصلي، فلازم سعر سلة يرجع بنفس الوقت.
 */
(function () {
  'use strict';
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function initProduct(pd) {
    var img = pd.querySelector('#pd-img');
    Array.prototype.forEach.call(pd.querySelectorAll('.pd-th'), function (th) {
      th.addEventListener('click', function () {
        if (th.classList.contains('on')) return;
        pd.querySelectorAll('.pd-th.on').forEach(function (o) { o.classList.remove('on'); });
        th.classList.add('on');
        img.style.opacity = '0';
        setTimeout(function () { img.src = th.getAttribute('data-src'); img.style.opacity = '1'; }, 150);
      });
    });

    // لو ودجت سلة ما تحمّل (حاجب إعلانات أو شبكة) يطلع زر شراء عادي يفتح صفحة الدفع بسلة
    var fb = pd.querySelector('.pd-fallback');
    if (fb) setTimeout(function () {
      var w = pd.querySelector('salla-mini-checkout-widget');
      if (!customElements.get('salla-mini-checkout-widget') || !w || !w.offsetHeight) { fb.hidden = false; if (w) w.style.display = 'none'; }
    }, 6000);

    var end = Date.parse(pd.getAttribute('data-sale-end') || '');
    var timer = pd.querySelector('#pd-timer');
    if (!timer || !end) return;
    var units = {};
    timer.querySelectorAll('[data-u]').forEach(function (b) { units[b.getAttribute('data-u')] = b; });
    function endSale() {
      timer.hidden = true;
      var off = pd.querySelector('.pd-off'), old = pd.querySelector('.pd-old'), now = pd.querySelector('.pd-now b');
      if (off) off.hidden = true;
      if (old && now) { now.textContent = old.querySelector('span').textContent; old.hidden = true; }
    }
    function tick() {
      var left = Math.floor((end - Date.now()) / 1000);
      if (left <= 0) { endSale(); return false; }
      units.d.textContent = Math.floor(left / 86400);
      units.h.textContent = pad(Math.floor(left % 86400 / 3600));
      units.m.textContent = pad(Math.floor(left % 3600 / 60));
      units.s.textContent = pad(left % 60);
      return true;
    }
    if (tick()) { var iv = setInterval(function () { if (!tick()) clearInterval(iv); }, 1000); }
  }

  function init() { document.querySelectorAll('.pd[data-sale-end]').forEach(initProduct); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

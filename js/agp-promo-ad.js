/**
 * إعلان عرض (نافذة صورة) بالرئيسية (index.html) ومكتبة الألعاب (games.html).
 *
 *  - يطلع لكل مستخدم مرة كل EVERY_HOURS ساعة (آخر ظهور بـ localStorage).
 *  - صورة العرض + زر «اشتري الآن» (يفتح صفحة المتجر) + زر «إغلاق».
 *    الإغلاق: الزر أو ✕ أو ESC أو الضغط برا الصورة.
 *  - يوقف تلقائياً بعد ENDS_AT (نهاية العرض) فما يحتاج أحد يشيله يدوياً.
 *  - ينتظر لين تنقفل أي نافذة تنويه ثانية مفتوحة (OTHER_NOTICES) عشان ما يطلعون فوق بعض.
 *  - ما يطلع لو المستخدم قفل كل التنويهات بهالزيارة (window.__agpNoticesDismissed)،
 *    وينقفل مع حدث 'agp:notices:dismiss-all' مثل باقي التنويهات.
 *
 * للمعاينة بدون شرط الوقت وبدون ما ينحفظ: index.html?promo=preview
 * لعرض جديد: غيّر PROMO_ID والصورة والرابط و ENDS_AT.
 */
(function () {
    'use strict';

    var PROMO_ID = 'spider-bundle-dec-2026';
    var IMAGE = 'assets/store/spider-promo.webp';
    var IMAGE_ALT = 'باكج سبايدرمان بـ17.36 ريال بدل 28.95 لمدة 3 أيام';
    var BUY_URL = 'frames.html';
    var EVERY_HOURS = 4;
    var ENDS_AT = Date.parse('2026-12-13T23:59:59+03:00');
    var SHOW_DELAY_MS = 3500;
    // تنويهات ثانية بالموقع: الإعلان ينتظر لين تنقفل، فما تطلع نافذتين فوق بعض.
    var OTHER_NOTICES = '.agp-sn-bg, .agp-ln-bg, .agp-sr-bg, .agp-cn-bg, .agp-chn-bg';

    var STORE_KEY = 'agp:promo:' + PROMO_ID + ':last';
    var preview = /[?&]promo=preview\b/.test(location.search);

    function lastShown() {
        try { return Number(localStorage.getItem(STORE_KEY)) || 0; } catch (e) { return 0; }
    }
    function markShown() {
        if (preview) return;
        try { localStorage.setItem(STORE_KEY, String(Date.now())); } catch (e) {}
    }
    function due() {
        if (preview) return true;
        if (ENDS_AT && Date.now() > ENDS_AT) return false;
        return Date.now() - lastShown() >= EVERY_HOURS * 3600 * 1000;
    }

    var FONT = '"IBM Plex Sans Arabic",Tajawal,system-ui,sans-serif';
    var CSS = '' +
        '.agp-pa-bg{position:fixed;inset:0;z-index:2147482900;display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;direction:rtl;' +
        'background:rgba(4,3,8,.8);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);animation:agpPaFade .25s ease both;transition:opacity .25s ease}' +
        '.agp-pa-bg.is-out{opacity:0}' +
        '.agp-pa-bg *{box-sizing:border-box}' +
        '.agp-pa{position:relative;width:min(460px,100%);border-radius:24px;overflow:hidden;' +
        'background:#050305;border:1px solid rgba(255,70,90,.4);box-shadow:0 0 0 1px rgba(255,70,90,.08),0 30px 80px -20px rgba(0,0,0,.9),0 0 50px -14px rgba(227,38,60,.55);' +
        'animation:agpPaIn .35s cubic-bezier(.2,.9,.3,1.2) both}' +
        '.agp-pa:focus{outline:none}' +
        '.agp-pa-img{display:block;width:100%;height:auto;max-height:calc(100vh - 150px);max-height:calc(100dvh - 150px);object-fit:contain;cursor:pointer;background:#000;margin:0 auto}' +
        '.agp-pa-x{position:absolute;top:10px;left:10px;z-index:2;width:36px;height:36px;border-radius:50%;border:1px solid rgba(255,255,255,.18);' +
        'background:rgba(0,0,0,.55);color:#fff;font:600 18px/1 ' + FONT + ';cursor:pointer;display:grid;place-items:center;transition:background-color .2s}' +
        '.agp-pa-x:hover{background:rgba(227,38,60,.6)}' +
        '.agp-pa-actions{display:flex;gap:10px;padding:14px;background:linear-gradient(180deg,#0b0608,#120609)}' +
        '.agp-pa-btn{flex:1;height:52px;border-radius:14px;font:700 16px/1 ' + FONT + ';cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;text-decoration:none;transition:transform .15s,filter .2s}' +
        '.agp-pa-btn:active{transform:scale(.97)}' +
        '.agp-pa-buy{flex:1.6;color:#fff;border:0;background:linear-gradient(135deg,#ff3b52,#a10f24);box-shadow:0 12px 26px -12px rgba(227,38,60,.9);position:relative;overflow:hidden}' +
        '.agp-pa-buy:hover{filter:brightness(1.1)}' +
        '.agp-pa-buy::after{content:"";position:absolute;inset:0;background:linear-gradient(110deg,transparent 30%,rgba(255,255,255,.35) 50%,transparent 70%);background-size:250% 100%;background-position:130% 0;animation:agpPaSheen 2.8s ease-in-out infinite}' +
        '.agp-pa-close{color:#e9e4ee;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05)}' +
        '.agp-pa-close:hover{background:rgba(255,255,255,.1)}' +
        '@keyframes agpPaFade{from{opacity:0}to{opacity:1}}' +
        '@keyframes agpPaIn{from{opacity:0;transform:translateY(14px) scale(.94)}to{opacity:1;transform:none}}' +
        '@keyframes agpPaSheen{0%,60%{background-position:130% 0}100%{background-position:-30% 0}}' +
        '@media (prefers-reduced-motion:reduce){.agp-pa,.agp-pa-bg{animation:none}.agp-pa-buy::after{animation:none;opacity:0}}';

    var root = null, lastFocus = null;

    function close() {
        if (!root) return;
        var el = root; root = null;
        document.removeEventListener('keydown', onKey);
        el.classList.add('is-out');
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
        if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (e) {}
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    function buy() { markShown(); location.href = BUY_URL; }

    function open() {
        if (root || window.__agpNoticesDismissed) return;
        if (!document.getElementById('agp-pa-css')) {
            var st = document.createElement('style');
            st.id = 'agp-pa-css';
            st.textContent = CSS;
            document.head.appendChild(st);
        }
        lastFocus = document.activeElement;
        root = document.createElement('div');
        root.className = 'agp-pa-bg';
        root.innerHTML =
            '<div class="agp-pa" role="dialog" aria-modal="true" aria-label="' + IMAGE_ALT + '" tabindex="-1">' +
                '<button type="button" class="agp-pa-x" aria-label="إغلاق">✕</button>' +
                '<img class="agp-pa-img" src="' + IMAGE + '" alt="' + IMAGE_ALT + '" width="600" height="600" decoding="async">' +
                '<div class="agp-pa-actions">' +
                    '<a class="agp-pa-btn agp-pa-buy" href="' + BUY_URL + '">اشتري الآن</a>' +
                    '<button type="button" class="agp-pa-btn agp-pa-close">إغلاق</button>' +
                '</div>' +
            '</div>';
        root.addEventListener('click', function (e) {
            var t = e.target;
            if (t === root || t.closest('.agp-pa-x') || t.closest('.agp-pa-close')) { close(); return; }
            if (t.closest('.agp-pa-img')) buy();
        });
        root.querySelector('.agp-pa-buy').addEventListener('click', function () { markShown(); });
        document.addEventListener('keydown', onKey);
        document.body.appendChild(root);
        markShown();
        root.querySelector('.agp-pa').focus();
    }

    document.addEventListener('agp:notices:dismiss-all', close);

    function whenFree() {
        var tries = 0;
        (function check() {
            if (!due() && !preview) return;
            if (document.querySelector(OTHER_NOTICES)) { if (++tries < 1200) setTimeout(check, 1000); return; }
            open();
        }());
    }
    function start() { if (due()) setTimeout(whenFree, SHOW_DELAY_MS); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

    window.AGPPromoAd = { open: open, close: close };
})();

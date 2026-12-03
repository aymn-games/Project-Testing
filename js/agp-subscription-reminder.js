/**
 * تذكير «نظام الاشتراكات» — نافذة صغيرة بمكتبة الألعاب (games.html)، مرة كل يوم.
 *
 *  - ملخص: يبدأ 1 ديسمبر 2026، ليش الاشتراك، ويشمل كل الألعاب والمنصات، والسعرين.
 *  - زر «فهمت» يقفلها، وزر «اقرأ التوضيح كامل» يفتح نافذة الإعلان الكاملة
 *    (window.AGPSubscriptionNotice.open() بـjs/agp-subscription-notice.js).
 *  - تنقفل كمان بـESC أو الضغط برا.
 *  - مرة كل يوم (بتوقيت الجهاز): localStorage STORE_KEY = تاريخ آخر يوم طلعت فيه.
 *  - تنتظر لين تنقفل أي نافذة إعلان ثانية (الاشتراكات .agp-sn-bg، تنبيه المكتبة
 *    .agp-ln-bg، العملات .agp-cn-bg، الشخصيات .agp-chn-bg). ولو نافذة الإعلان الكاملة طلعت تلقائياً
 *    بهالزيارة ينحسب اليوم وما يطلع التذكير فوقها مكرر.
 *    ولو المستخدم قفل كل التنويهات بهالزيارة (window.__agpNoticesDismissed) ما تطلع.
 *
 * للمعاينة بدون ما ينحفظ: games.html?notice=subs-reminder-preview
 */
(function () {
    'use strict';

    var STORE_KEY = 'agp:notice:subs-reminder:day';
    var preview = /[?&]notice=subs-reminder-preview\b/.test(location.search);
    var FONT = '"IBM Plex Sans Arabic",system-ui,sans-serif';

    function today() {
        var d = new Date();
        return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
    }
    function shownToday() {
        if (preview) return false;
        try { return localStorage.getItem(STORE_KEY) === today(); } catch (e) { return false; }
    }
    function markToday() {
        if (preview) return;
        try { localStorage.setItem(STORE_KEY, today()); } catch (e) {}
    }

    if (shownToday()) return;

    var CSS = '' +
        '.agp-sr-bg{position:fixed;inset:0;z-index:2147482990;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;direction:rtl;' +
        'background:rgba(4,4,10,.72);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);animation:agpSrFade .25s ease both;transition:opacity .25s ease}' +
        '.agp-sr-bg.is-out{opacity:0}' +
        '.agp-sr-bg *{box-sizing:border-box}' +
        '.agp-sr{position:relative;width:min(520px,100%);max-height:calc(100vh - 40px);max-height:calc(100dvh - 40px);overflow-y:auto;padding:24px;border-radius:26px;' +
        'color:#f4f2fa;text-align:right;font:500 15px/1.75 ' + FONT + ';' +
        'background:radial-gradient(420px circle at 100% 0%,rgba(124,58,237,.24),transparent 65%),linear-gradient(180deg,#1e1a31 0%,#14111d 100%);' +
        'border:1px solid rgba(178,140,245,.28);box-shadow:0 40px 90px -24px rgba(0,0,0,.9);animation:agpSrIn .3s ease both}' +
        '.agp-sr:focus{outline:none}' +
        '.agp-sr-head{display:flex;align-items:center;gap:12px}' +
        '.agp-sr-ic{flex:0 0 auto;width:46px;height:46px;border-radius:14px;display:grid;place-items:center;color:#fff;' +
        'background:linear-gradient(135deg,#7c3aed,#d878ff);box-shadow:0 10px 24px -10px rgba(124,58,237,.9)}' +
        '.agp-sr-ic svg{width:24px;height:24px}' +
        '.agp-sr-head h2{margin:0;font:800 21px/1.35 ' + FONT + ';color:#fff}' +
        '.agp-sr-head p{margin:2px 0 0;font-size:14px;color:#c9c2e3}' +
        '.agp-sr-head p b{color:#d878ff}' +
        '.agp-sr-list{list-style:none;margin:16px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}' +
        '.agp-sr-list li{position:relative;padding-right:18px;color:#d6d1e6}' +
        '.agp-sr-list li::before{content:"";position:absolute;right:2px;top:.72em;width:7px;height:7px;border-radius:50%;background:#d878ff}' +
        '.agp-sr-tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px}' +
        '.agp-sr-tile{display:flex;flex-direction:column;padding:10px 14px;border-radius:14px;background:rgba(124,58,237,.1);border:1px solid rgba(178,140,245,.3)}' +
        '.agp-sr-tile b{font:800 21px/1.3 ' + FONT + ';color:#fff;font-variant-numeric:tabular-nums}' +
        '.agp-sr-tile b em{font-style:normal;font-size:13px;font-weight:600;color:#c4bdf0;margin-right:4px}' +
        '.agp-sr-tile small{font-size:13px;color:#b9b2d6}' +
        '.agp-sr-foot{display:flex;gap:10px;margin-top:20px}' +
        '.agp-sr-btn{flex:1 1 0;display:inline-flex;align-items:center;justify-content:center;min-height:50px;padding:0 16px;border-radius:15px;cursor:pointer;' +
        'font:800 16px ' + FONT + ';color:#fff;transition:background .15s,box-shadow .15s,transform .12s,border-color .15s}' +
        '.agp-sr-ok{border:1px solid transparent;background:linear-gradient(135deg,#7c3aed 0%,#a855f7 100%);box-shadow:0 14px 30px -12px rgba(124,58,237,.95),inset 0 1px 0 rgba(255,255,255,.22)}' +
        '.agp-sr-ok:hover{background:linear-gradient(135deg,#8b4af0 0%,#b46cf9 100%)}' +
        '.agp-sr-more{border:1px solid rgba(178,140,245,.45);background:rgba(255,255,255,.05)}' +
        '.agp-sr-more:hover{background:rgba(124,58,237,.18);border-color:rgba(216,120,255,.7)}' +
        '.agp-sr-btn:active{transform:scale(.985)}' +
        '.agp-sr :focus-visible{outline:2px solid #d878ff;outline-offset:3px}' +
        '@keyframes agpSrFade{from{opacity:0}to{opacity:1}}' +
        '@keyframes agpSrIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}' +
        '@media (max-width:480px){.agp-sr-bg{padding:12px}.agp-sr{padding:18px;border-radius:22px;font-size:14.5px}.agp-sr-head h2{font-size:19px}' +
            '.agp-sr-foot{flex-direction:column-reverse}.agp-sr-btn{flex:none;width:100%}}' +
        '@media (prefers-reduced-motion:reduce){.agp-sr,.agp-sr-bg{animation:none}}';

    var ICON_CAL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';

    var HTML = '' +
        '<div class="agp-sr" role="dialog" aria-modal="true" aria-labelledby="agpSrTitle" tabindex="-1">' +
            '<div class="agp-sr-head">' +
                '<span class="agp-sr-ic">' + ICON_CAL + '</span>' +
                '<div><h2 id="agpSrTitle">نظام الاشتراكات</h2><p>يبدأ العمل فيه من <b>1 ديسمبر 2026</b></p></div>' +
            '</div>' +
            '<ul class="agp-sr-list">' +
                '<li>اعتمدنا اشتراك رمزي يغطي تكاليف السيرفرات والاستضافات والصيانة والتطوير</li>' +
                '<li>الهدف استدامة المنصة وتطويرها وتقديم ألعاب وميزات أكثر، وليس تحويلها لمشروع تجاري هدفه الربح</li>' +
                '<li>اشتراك واحد يشمل جميع الألعاب ومنصات البث المدعومة (تيك توك، كيك، تويتش) وجميع المميزات</li>' +
            '</ul>' +
            '<div class="agp-sr-tiles">' +
                '<div class="agp-sr-tile"><b>24.99<em>ريال</em></b><small>لمدة شهر</small></div>' +
                '<div class="agp-sr-tile"><b>34.99<em>ريال</em></b><small>لمدة شهرين</small></div>' +
            '</div>' +
            '<div class="agp-sr-foot">' +
                '<button type="button" class="agp-sr-btn agp-sr-ok">فهمت</button>' +
                '<button type="button" class="agp-sr-btn agp-sr-more">اقرأ التوضيح كامل</button>' +
            '</div>' +
        '</div>';

    function show() {
        if (window.__agpNoticesDismissed || document.querySelector('.agp-sr-bg')) return;
        markToday();

        var style = document.createElement('style');
        style.textContent = CSS;
        document.head.appendChild(style);

        var bg = document.createElement('div');
        bg.className = 'agp-sr-bg';
        bg.innerHTML = HTML;
        document.body.appendChild(bg);

        var box = bg.querySelector('.agp-sr');
        var okBtn = bg.querySelector('.agp-sr-ok');
        var moreBtn = bg.querySelector('.agp-sr-more');
        var html = document.documentElement;
        var prevOverflow = html.style.overflow;
        var closed = false;
        html.style.overflow = 'hidden';
        try { okBtn.focus({ preventScroll: true }); } catch (e) {}

        function close() {
            if (closed) return;
            closed = true;
            document.removeEventListener('keydown', onKey, true);
            document.removeEventListener('agp:notices:dismiss-all', close);
            html.style.overflow = prevOverflow;
            bg.classList.add('is-out');
            setTimeout(function () { bg.remove(); style.remove(); }, 260);
        }
        function onKey(e) {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
            if (e.key === 'Tab') {
                var f = [okBtn, moreBtn];
                if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === box)) { e.preventDefault(); f[1].focus(); }
                else if (!e.shiftKey && document.activeElement === f[1]) { e.preventDefault(); f[0].focus(); }
            }
        }

        okBtn.addEventListener('click', close);
        moreBtn.addEventListener('click', function () {
            close();
            if (window.AGPSubscriptionNotice) setTimeout(function () { window.AGPSubscriptionNotice.open(); }, 270);
        });
        bg.addEventListener('click', function (e) { if (e.target === bg) { e.stopPropagation(); close(); } });
        document.addEventListener('keydown', onKey, true);
        document.addEventListener('agp:notices:dismiss-all', close);
    }

    /* تنتظر لين ما يكون فيه نافذة إعلان ثانية مفتوحة. لو الإعلان الكامل طلع بهالزيارة ينحسب اليوم. */
    function start() {
        var tries = 0, sawFull = false;
        (function check() {
            if (window.__agpNoticesDismissed) return;
            if (document.querySelector('.agp-sn-bg')) sawFull = true;
            if (document.querySelector('.agp-sn-bg, .agp-ln-bg, .agp-cn-bg, .agp-chn-bg')) { if (++tries < 1200) setTimeout(check, 500); return; }
            if (sawFull && !preview) { markToday(); return; }
            show();
        }());
    }

    // بعد التنويهات الثانية (تنبيه المكتبة 1.2 ثانية، العملات 2 ثانية) عشان ما تطلع فوقها
    function delayed() { setTimeout(start, 3000); }
    if (document.readyState !== 'loading') delayed(); else document.addEventListener('DOMContentLoaded', delayed);
}());

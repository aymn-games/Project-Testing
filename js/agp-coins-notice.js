/**
 * إعلان «عملات أيمن» — نافذة «مرة وحدة» بمكتبة الألعاب (games.html).
 *
 *  - تعرّف بالميزة باختصار (بدون تفاصيل طريقة الكسب): هدية البداية والحد اليومي للاعب
 *    والستريمر، الاسترداد بمقتنيات (وبتنضاف أكثر)، والستريمر يمنح مجتمعه، وجوائز توب 5
 *    الأسبوعية. وزر «افتح عملات أيمن» يودّي لقسم المحفظة بالبروفايل (profile.html#wallet).
 *  - الأرقام من backend/coins/coins-service.js (OPENING / PLAYER.dailyCap / STREAMER.dailyCap /
 *    WEEKLY_*). لو تغيّرت هناك عدّلها هنا (NUM تحت).
 *  - تطلع مرة وحدة: localStorage 'agp:notice:<KEY>:<user id|guest>'، ومسجّل الدخول
 *    ينحفظ بحسابه بالسيرفر (GET/POST /api/notices/seen) فما تطلع له بجهاز ثاني.
 *  - تنتظر لين تنقفل أي نافذة إعلان ثانية (الاشتراكات .agp-sn-bg، تنبيه المكتبة .agp-ln-bg)،
 *    ولو المستخدم قفل كل التنويهات بهالزيارة (window.__agpNoticesDismissed) ما تطلع (وما تنحسب).
 *  - تنقفل بزر «لاحقاً» أو ESC أو الضغط برا.
 *
 * للمعاينة بدون ما ينحفظ: games.html?notice=coins-preview
 */
(function () {
    'use strict';

    var NOTICE_KEY = 'coins-launch-2026-12';
    var WALLET_URL = 'profile.html#wallet';
    var FONT = '"IBM Plex Sans Arabic",system-ui,sans-serif';
    var A = window.AGPAuth;
    var preview = /[?&]notice=coins-preview\b/.test(location.search);
    // نفس أرقام coins-service.js
    var NUM = { playerGift: 150, playerCap: 150, streamerGift: 200, streamerCap: 200, weeklyTop: 5 };

    function isStreamer() {
        var u = user();
        return Boolean(u && A && A.isStreamerAccount && A.isStreamerAccount(u));
    }
    function user() { try { return A && A.getCachedUser ? A.getCachedUser() : null; } catch (e) { return null; } }
    function loggedIn() { return Boolean(A && A.getToken && A.getToken()); }
    function localKey() { var u = user(); return 'agp:notice:' + NOTICE_KEY + ':' + (u && u.id ? u.id : 'guest'); }
    function seenLocally() { try { return localStorage.getItem(localKey()) === '1'; } catch (e) { return false; } }
    function markSeen() {
        if (preview) return;
        try { localStorage.setItem(localKey(), '1'); } catch (e) {}
        if (loggedIn() && A.request) A.request('/api/notices/seen', { method: 'POST', body: { key: NOTICE_KEY } }).catch(function () {});
    }

    var CSS = '' +
        '.agp-cn-bg{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;direction:rtl;' +
        'background:rgba(4,4,10,.74);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);animation:agpCnFade .25s ease both;transition:opacity .22s ease}' +
        '.agp-cn-bg.is-out{opacity:0}' +
        '.agp-cn-bg *{box-sizing:border-box}' +
        '.agp-cn{display:flex;flex-direction:column;width:min(720px,100%);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);border-radius:26px;overflow:hidden;' +
        'color:#f4f2fa;text-align:right;font:500 15px/1.7 ' + FONT + ';background:linear-gradient(180deg,#221b12 0%,#15121c 38%,#13111a 100%);' +
        'border:1px solid rgba(232,200,120,.28);box-shadow:0 40px 90px -24px rgba(0,0,0,.9);animation:agpCnIn .3s ease both}' +
        '.agp-cn-head{display:flex;align-items:center;gap:16px;padding:22px 26px 14px}' +
        '.agp-cn-coin{flex:none;width:64px;height:64px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:900 26px/1 ' + FONT + ';color:#5c3b0a;' +
        'background:radial-gradient(circle at 35% 30%,#fff1c2,#e9c060 45%,#b8862e 80%,#8a5f17);box-shadow:0 8px 22px -6px rgba(232,192,96,.7),inset 0 -3px 0 rgba(0,0,0,.18)}' +
        '.agp-cn-head h2{margin:0;font:800 24px/1.35 ' + FONT + ';color:#fff}' +
        '.agp-cn-head p{margin:2px 0 0;color:#e6d9b5;font-size:15px}' +
        '.agp-cn-head p b{color:#ffd877;font-weight:800}' +
        '.agp-cn-body{flex:1 1 auto;overflow-y:auto;padding:4px 26px 16px;scrollbar-width:thin}' +
        '.agp-cn-cols{display:grid;grid-template-columns:1fr 1fr;gap:12px}' +
        '.agp-cn-card{padding:14px 16px;border-radius:18px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}' +
        '.agp-cn-card h3{margin:0 0 8px;font:800 16px/1.4 ' + FONT + ';color:#fff;display:flex;align-items:center;gap:8px}' +
        '.agp-cn-card h3 span{font-size:18px}' +
        '.agp-cn-card ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:3px}' +
        '.agp-cn-card li{display:flex;justify-content:space-between;align-items:baseline;gap:10px;color:#d6d1e6;font-size:14px}' +
        '.agp-cn-card li b{flex:none;color:#ffd877;font-weight:800;font-variant-numeric:tabular-nums;direction:ltr;unicode-bidi:isolate}' +
        '.agp-cn-card li b.mx{direction:rtl}' +
        '.agp-cn-cap{margin-top:8px;font-size:13px;color:#cfc9e2}' +
        '.agp-cn-card.is-me{border-color:rgba(255,216,119,.45);background:rgba(255,216,119,.06)}' +
        '.agp-cn-redeem{margin-top:12px;display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:16px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}' +
        '.agp-cn-redeem span{flex:none;font-size:22px}' +
        '.agp-cn-redeem p{margin:0;color:#e6e2f2;font-size:14.5px}' +
        '.agp-cn-redeem p b{color:#fff}' +
        '.agp-cn-foot{display:flex;gap:10px;padding:14px 26px 20px;border-top:1px solid rgba(255,255,255,.06)}' +
        '.agp-cn-go{flex:1;display:inline-flex;align-items:center;justify-content:center;min-height:50px;border-radius:15px;text-decoration:none;font:800 16px ' + FONT + ';color:#2a1a02;' +
        'background:linear-gradient(135deg,#ffe08a,#e2ad3b);box-shadow:0 12px 26px -12px rgba(226,173,59,.9)}' +
        '.agp-cn-go:hover{filter:brightness(1.06)}' +
        '.agp-cn-later{flex:none;min-height:50px;padding:0 20px;border-radius:15px;cursor:pointer;font:700 15px ' + FONT + ';color:#cfc9e2;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1)}' +
        '.agp-cn-later:hover{background:rgba(255,255,255,.09)}' +
        '.agp-cn :focus-visible{outline:2px solid #ffd877;outline-offset:3px}' +
        '@keyframes agpCnFade{from{opacity:0}to{opacity:1}}' +
        '@keyframes agpCnIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}' +
        '@media (max-width:640px){.agp-cn{border-radius:22px;font-size:14px}.agp-cn-head{padding:16px 16px 10px;gap:12px}.agp-cn-coin{width:52px;height:52px;font-size:21px}' +
            '.agp-cn-head h2{font-size:19px}.agp-cn-body{padding:4px 16px 12px}.agp-cn-cols{grid-template-columns:1fr;gap:8px}.agp-cn-card{padding:12px 14px}' +
            '.agp-cn-foot{padding:12px 16px 16px;flex-direction:column-reverse}.agp-cn-later{min-height:44px}}' +
        '@media (prefers-reduced-motion:reduce){.agp-cn,.agp-cn-bg{animation:none}}';

    function rows(list) {
        // r[2] = قيمة فيها كلام عربي (تنكتب من اليمين)
        return '<ul>' + list.map(function (r) { return '<li><span>' + r[0] + '</span><b' + (r[2] ? ' class="mx"' : '') + '>' + r[1] + '</b></li>'; }).join('') + '</ul>';
    }

    function show() {
        if (document.querySelector('.agp-cn-bg')) return;
        var style = document.createElement('style');
        style.textContent = CSS;
        document.head.appendChild(style);
        var bg = document.createElement('div');
        bg.className = 'agp-cn-bg';
        var st = isStreamer(), gift = st ? NUM.streamerGift : NUM.playerGift;
        bg.innerHTML =
            '<div class="agp-cn" role="dialog" aria-modal="true" aria-labelledby="agp-cn-t">' +
              '<div class="agp-cn-head"><div class="agp-cn-coin" aria-hidden="true">A</div><div>' +
                '<h2 id="agp-cn-t">جديد: عملات أيمن 🎉</h2>' +
                (loggedIn() ? '<p>انضاف لحسابك <b>' + gift + ' عملة هدية</b> تبدأ فيها.</p>' : '<p>كل حساب ياخذ <b>عملات هدية</b> يبدأ فيها — سجّل دخولك وشوف رصيدك.</p>') +
              '</div></div>' +
              '<div class="agp-cn-body">' +
                '<div class="agp-cn-cols">' +
                  '<div class="agp-cn-card' + (loggedIn() && !st ? ' is-me' : '') + '"><h3><span aria-hidden="true">🎮</span>للاعب</h3>' +
                    rows([['هدية البداية', NUM.playerGift + ' عملة', true], ['الحد اليومي للكسب', NUM.playerCap + ' عملة', true]]) + '</div>' +
                  '<div class="agp-cn-card' + (st ? ' is-me' : '') + '"><h3><span aria-hidden="true">📡</span>للستريمر</h3>' +
                    rows([['هدية البداية', NUM.streamerGift + ' عملة', true], ['الحد اليومي للكسب', NUM.streamerCap + ' عملة', true]]) +
                    '<div class="agp-cn-cap">ويقدر يمنح عملات للناس اللي بمجتمعه.</div></div>' +
                '</div>' +
                '<div class="agp-cn-redeem"><span aria-hidden="true">🎁</span><p><b>استبدل عملاتك بمقتنيات</b>: إطارات وبطاقات ودخوليات، وبتنضاف مقتنيات أكثر قريب.</p></div>' +
                '<div class="agp-cn-redeem"><span aria-hidden="true">🏆</span><p>كل أسبوع جوائز عملات لأفضل <b>' + NUM.weeklyTop + ' لاعبين</b> وأفضل <b>' + NUM.weeklyTop + ' ستريمرز</b>.</p></div>' +
              '</div>' +
              '<div class="agp-cn-foot">' +
                '<a class="agp-cn-go" href="' + WALLET_URL + '">افتح عملات أيمن</a>' +
                '<button type="button" class="agp-cn-later">لاحقاً</button>' +
              '</div>' +
            '</div>';

        function close() {
            if (!bg.parentNode) return;
            document.removeEventListener('keydown', onKey, true);
            bg.classList.add('is-out');
            setTimeout(function () { bg.remove(); style.remove(); }, 240);
        }
        function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close(); } }
        bg.addEventListener('click', function (e) { if (e.target === bg) close(); });
        bg.querySelector('.agp-cn-later').addEventListener('click', close);
        bg.querySelector('.agp-cn-go').addEventListener('click', function () { markSeen(); });
        document.addEventListener('keydown', onKey, true);
        document.addEventListener('agp:notices:dismiss-all', close);
        document.body.appendChild(bg);
        markSeen(); // أول ما تطلع تنحسب — حتى لو سكّر الصفحة
        try { bg.querySelector('.agp-cn-go').focus({ preventScroll: true }); } catch (e) {}
    }

    /** تنتظر لين ما يكون فيه نافذة إعلان ثانية مفتوحة، بعدين تطلع. */
    function whenFree(fn) {
        var tries = 0;
        (function check() {
            if (window.__agpNoticesDismissed) return;
            if (document.querySelector('.agp-sn-bg, .agp-ln-bg, .agp-sr-bg, .agp-chn-bg')) { if (++tries < 1200) setTimeout(check, 500); return; }
            fn();
        }());
    }

    function start() {
        if (window.__agpNoticesDismissed) return;
        if (preview) { whenFree(show); return; }
        if (seenLocally()) return;
        if (!loggedIn() || !A.request) { whenFree(show); return; }
        A.request('/api/notices/seen?key=' + encodeURIComponent(NOTICE_KEY)).then(function (r) {
            if (r && r.success && !r.seen) { if (!seenLocally()) whenFree(show); }
            else if (r && r.success) { try { localStorage.setItem(localKey(), '1'); } catch (e) {} }
        }).catch(function () {});
    }

    // بعد التنويهات الثانية (تبدأ بعد 1.2 ثانية) عشان ما تطلع فوقها
    function delayed() { setTimeout(start, 2000); }
    if (document.readyState !== 'loading') delayed(); else document.addEventListener('DOMContentLoaded', delayed);
}());

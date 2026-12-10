/**
 * إعلان «تخصيص الشخصيات» — نافذة «مرة وحدة» بمكتبة الألعاب (games.html).
 *
 *  - اعتذار عن تعليق الألعاب، ومعه إن اللاعبين صاروا يخصّصون شخصياتهم أكثر من البروفايل
 *    (البروفايل ← «الشخصيات»). صورتين لشخصيات المنصة (ولد وبنت) من assets/notices/characters-*.webp.
 *  - زر «شوف الشخصيات» يودّي لقسم الشخصيات بالبروفايل (profile.html#character)، وزر «إغلاق» يقفلها.
 *  - تطلع مرة وحدة لكل مستخدم للأبد: localStorage 'agp:notice:<KEY>:<user id|guest>' (اللي شافها زائر
 *    ما تطلع له بعد ما يسجّل دخول)، ومسجّل الدخول ينحفظ بحسابه بالسيرفر (GET/POST /api/notices/seen)
 *    فما تطلع له بأي جهاز ثاني. ما فيها تاريخ انتهاء ولا تتصفّر.
 *  - تنتظر لين تنقفل أي نافذة إعلان ثانية (الاشتراكات، تنبيه المكتبة، عملات أيمن)،
 *    ولو المستخدم قفل كل التنويهات بهالزيارة (window.__agpNoticesDismissed) ما تطلع.
 *
 * للمعاينة بدون ما ينحفظ: games.html?notice=characters-preview
 */
(function () {
    'use strict';

    var NOTICE_KEY = 'characters-custom-2026-12';
    var PROFILE_URL = 'profile.html#character';
    var FONT = '"IBM Plex Sans Arabic",system-ui,sans-serif';
    var A = window.AGPAuth;
    var preview = /[?&]notice=characters-preview\b/.test(location.search);

    function user() { try { return A && A.getCachedUser ? A.getCachedUser() : null; } catch (e) { return null; } }
    function loggedIn() { return Boolean(A && A.getToken && A.getToken()); }
    // للأبد ومرة وحدة لكل مستخدم: تنحفظ بالجهاز (للحساب وللزائر مع بعض، فلو شافها زائر بعدين سجّل
    // دخول ما تطلع له مرة ثانية) وبحسابه بالسيرفر (فما تطلع له بأي جهاز ثاني)
    function keyFor(id) { return 'agp:notice:' + NOTICE_KEY + ':' + id; }
    function localKeys() { var u = user(); return u && u.id ? [keyFor(u.id), keyFor('guest')] : [keyFor('guest')]; }
    function seenLocally() { try { return localKeys().some(function (k) { return localStorage.getItem(k) === '1'; }); } catch (e) { return false; } }
    function saveLocal() { try { localKeys().forEach(function (k) { localStorage.setItem(k, '1'); }); } catch (e) {} }
    function saveServer() { if (loggedIn() && A.request) A.request('/api/notices/seen', { method: 'POST', body: { key: NOTICE_KEY } }).catch(function () {}); }
    function markSeen() {
        if (preview) return;
        saveLocal(); saveServer();
    }

    var CSS = '' +
        '.agp-chn-bg{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;direction:rtl;' +
        'background:rgba(4,4,10,.74);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);animation:agpChnFade .25s ease both;transition:opacity .22s ease}' +
        '.agp-chn-bg.is-out{opacity:0}' +
        '.agp-chn-bg *{box-sizing:border-box}' +
        '.agp-chn{display:flex;flex-direction:column;width:min(520px,100%);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);border-radius:28px;overflow:hidden;' +
        'color:#f4f2fa;text-align:right;font:500 15px/1.75 ' + FONT + ';background:#15121d;' +
        'border:1px solid rgba(196,160,255,.22);box-shadow:0 40px 90px -24px rgba(0,0,0,.9);animation:agpChnIn .32s ease both}' +
        // المسرح: الشخصيتين واقفين على أرضية مضيئة
        '.agp-chn-stage{position:relative;flex:none;height:250px;overflow:hidden;' +
        'background:radial-gradient(120% 90% at 50% 100%,rgba(255,138,200,.38) 0%,rgba(150,110,255,.28) 38%,rgba(21,18,29,0) 72%),linear-gradient(180deg,#2a2045 0%,#1d1730 60%,#15121d 100%)}' +
        '.agp-chn-stage::after{content:"";position:absolute;inset:auto 0 0 0;height:60px;background:linear-gradient(180deg,rgba(21,18,29,0),#15121d)}' +
        '.agp-chn-floor{position:absolute;left:50%;bottom:26px;width:300px;height:40px;transform:translateX(-50%);border-radius:50%;' +
        'background:radial-gradient(closest-side,rgba(255,255,255,.22),rgba(255,255,255,0));filter:blur(2px)}' +
        '.agp-chn-kids{position:absolute;left:0;right:0;bottom:30px;display:flex;justify-content:center;align-items:flex-end;gap:6px;z-index:1}' +
        '.agp-chn-kids img{display:block;height:206px;width:auto;filter:drop-shadow(0 14px 16px rgba(0,0,0,.45));animation:agpChnBob 3.2s ease-in-out infinite}' +
        '.agp-chn-kids img+img{height:196px;animation-delay:-1.6s}' +
        '.agp-chn-spark{position:absolute;color:#ffd6f0;font-size:14px;opacity:.85;animation:agpChnTw 2.4s ease-in-out infinite}' +
        '.agp-chn-tag{position:absolute;top:16px;left:18px;z-index:2;padding:4px 12px;border-radius:999px;font:700 12.5px/1.6 ' + FONT + ';color:#fff;' +
        'background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16)}' +
        '.agp-chn-body{flex:1 1 auto;overflow-y:auto;padding:6px 26px 8px;scrollbar-width:thin}' +
        '.agp-chn-body h2{margin:0 0 6px;font:800 22px/1.45 ' + FONT + ';color:#fff}' +
        '.agp-chn-body p{margin:0;color:#d9d3ea;font-size:15.5px}' +
        '.agp-chn-body p b{color:#ffb8e2;font-weight:800}' +
        '.agp-chn-list{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 0;padding:0;list-style:none}' +
        '.agp-chn-list li img,.agp-chn-body h2 img{width:1.15em;height:1.15em;vertical-align:-.2em;margin:0 0 0 2px}' +
        '.agp-chn-list li{white-space:nowrap;padding:3px 11px;border-radius:999px;font-size:13px;color:#e9e3f8;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.09)}' +
        '.agp-chn-foot{display:flex;gap:10px;padding:18px 26px 22px}' +
        '.agp-chn-go{flex:1;display:inline-flex;align-items:center;justify-content:center;min-height:50px;border-radius:15px;text-decoration:none;font:800 16px ' + FONT + ';color:#fff;' +
        'background:linear-gradient(135deg,#ff7ac0,#8f5cff);box-shadow:0 12px 26px -12px rgba(200,100,255,.9)}' +
        '.agp-chn-go:hover{filter:brightness(1.08)}' +
        '.agp-chn-ok{flex:none;min-height:50px;padding:0 26px;border-radius:15px;cursor:pointer;font:700 15px ' + FONT + ';color:#e6e1f4;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12)}' +
        '.agp-chn-ok:hover{background:rgba(255,255,255,.1)}' +
        '.agp-chn :focus-visible{outline:2px solid #ffb8e2;outline-offset:3px}' +
        '@keyframes agpChnFade{from{opacity:0}to{opacity:1}}' +
        '@keyframes agpChnIn{from{opacity:0;transform:translateY(12px) scale(.98)}to{opacity:1;transform:none}}' +
        '@keyframes agpChnBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}' +
        '@keyframes agpChnTw{0%,100%{opacity:.2;transform:scale(.7)}50%{opacity:1;transform:scale(1)}}' +
        '@media (max-width:640px){.agp-chn{border-radius:24px;font-size:14px}.agp-chn-stage{height:210px}.agp-chn-kids{bottom:24px}' +
            '.agp-chn-kids img{height:150px}.agp-chn-kids img+img{height:143px}.agp-chn-body{padding:4px 18px 6px}.agp-chn-body h2{font-size:19px}' +
            '.agp-chn-body p{font-size:14.5px}.agp-chn-foot{padding:14px 18px 18px;flex-direction:column}.agp-chn-ok{min-height:46px}}' +
        '@media (prefers-reduced-motion:reduce){.agp-chn,.agp-chn-bg,.agp-chn-kids img,.agp-chn-spark{animation:none}}';

    function show() {
        if (document.querySelector('.agp-chn-bg')) return;
        var style = document.createElement('style');
        style.textContent = CSS;
        document.head.appendChild(style);
        var bg = document.createElement('div');
        bg.className = 'agp-chn-bg';
        var sparks = [[14, 22, 0], [30, 70, .8], [62, 14, 1.4], [80, 64, .4], [46, 40, 1.9]].map(function (s) {
            return '<span class="agp-chn-spark" aria-hidden="true" style="right:' + s[0] + '%;top:' + s[1] + 'px;animation-delay:' + s[2] + 's">✦</span>';
        }).join('');
        bg.innerHTML =
            '<div class="agp-chn" role="dialog" aria-modal="true" aria-labelledby="agp-chn-t">' +
              '<div class="agp-chn-stage">' + sparks +
                '<span class="agp-chn-tag">جديد بالبروفايل</span>' +
                '<div class="agp-chn-floor" aria-hidden="true"></div>' +
                '<div class="agp-chn-kids">' +
                  '<img src="assets/notices/characters-girl.webp" alt="شخصية بنت مخصّصة">' +
                  '<img src="assets/notices/characters-boy.webp" alt="شخصية ولد مخصّصة">' +
                '</div>' +
              '</div>' +
              '<div class="agp-chn-body">' +
                '<h2 id="agp-chn-t">معليش، علّقت القيم عليكم 🙏</h2>' +
                '<p>بس الحين من <b>البروفايل</b> تقدرون تخصّصون شخصياتكم أكثر، وتطلع بشكلها بكل الألعاب اللي فيها شخصيات.</p>' +
                '<ul class="agp-chn-list"><li>💇 القصات والألوان</li><li>👕 اللبس</li><li>🎀 الإكسسوارات</li><li>😊 الوجه والمكياج</li></ul>' +
              '</div>' +
              '<div class="agp-chn-foot">' +
                '<a class="agp-chn-go" href="' + PROFILE_URL + '">شوف الشخصيات</a>' +
                '<button type="button" class="agp-chn-ok">إغلاق</button>' +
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
        bg.querySelector('.agp-chn-ok').addEventListener('click', close);
        document.addEventListener('keydown', onKey, true);
        document.addEventListener('agp:notices:dismiss-all', close);
        document.body.appendChild(bg);
        markSeen(); // أول ما تطلع تنحسب — حتى لو سكّر الصفحة
        try { bg.querySelector('.agp-chn-go').focus({ preventScroll: true }); } catch (e) {}
    }

    /** تنتظر لين ما يكون فيه نافذة إعلان ثانية مفتوحة، بعدين تطلع. */
    function whenFree(fn) {
        var tries = 0;
        (function check() {
            if (window.__agpNoticesDismissed) return;
            if (document.querySelector('.agp-sn-bg, .agp-ln-bg, .agp-sr-bg, .agp-cn-bg, .agp-pa-bg')) { if (++tries < 1200) setTimeout(check, 500); return; }
            fn();
        }());
    }

    function start() {
        if (window.__agpNoticesDismissed) return;
        if (preview) { whenFree(show); return; }
        if (seenLocally()) { saveServer(); return; }   // شافها بهالجهاز (حتى قبل ما يسجّل دخول) ← تنحسب لحسابه بعد
        if (!loggedIn() || !A.request) { whenFree(show); return; }
        A.request('/api/notices/seen?key=' + encodeURIComponent(NOTICE_KEY)).then(function (r) {
            if (r && r.success && !r.seen) { if (!seenLocally()) whenFree(show); }
            else if (r && r.success) saveLocal();
        }).catch(function () {});
    }

    // بعد التنويهات الثانية (عملات أيمن تبدأ بعد ثانيتين) عشان ما تطلع فوقها
    function delayed() { setTimeout(start, 2600); }
    if (document.readyState !== 'loading') delayed(); else document.addEventListener('DOMContentLoaded', delayed);
}());

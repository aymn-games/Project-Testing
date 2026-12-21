/**
 * تبويب «لعبة جديدة» — تبويب صغير لاصق بطرف الشاشة اليمين بمكتبة الألعاب (games.html).
 *
 *  - مكتوب فيه «لعبة جديدة، جربوها» واسم اللعبة. الضغط عليه يرجّع الصفحة فوق لبطاقة اللعبة
 *    (.gl-card[data-game-id] — js/agp-games-library.js) ويلمّعها شوي. لو البطاقة مخفية بتصنيف
 *    أو بحث، يرجع لـ«كل الألعاب» ويمسح البحث أول.
 *  - زر ✕ صغير يقفله. بعد الضغط عليه أو قفله ما يطلع مرة ثانية بنفس الجهاز
 *    (localStorage 'agp:notice:<NOTICE_KEY>'). لعبة جديدة ثانية = غيّر GAME_ID وNOTICE_KEY.
 *
 * للمعاينة بدون ما ينحفظ: games.html?notice=new-game-tab-preview
 */
(function () {
    'use strict';

    var GAME_ID = 'wolf';
    var GAME_NAME = 'أنا الذيب باكلكم';
    var NOTICE_KEY = 'new-game-tab-wolf';
    var FONT = '"IBM Plex Sans Arabic",system-ui,sans-serif';
    var preview = /[?&]notice=new-game-tab-preview\b/.test(location.search);
    var STORE = 'agp:notice:' + NOTICE_KEY;

    function seen() { try { return localStorage.getItem(STORE) === '1'; } catch (e) { return false; } }
    function markSeen() { if (preview) return; try { localStorage.setItem(STORE, '1'); } catch (e) {} }
    function card() { return document.querySelector('.gl-card[data-game-id="' + GAME_ID + '"]'); }

    var CSS = '' +
        '.agp-ngt{position:fixed;right:0;top:46%;z-index:9000;direction:rtl;display:flex;align-items:center;' +
        'font:700 14px/1.3 ' + FONT + ';color:#fff;animation:agpNgtIn .45s cubic-bezier(.2,1,.3,1) .6s both;transition:transform .25s ease,opacity .25s ease}' +
        '.agp-ngt.is-out{transform:translateX(110%);opacity:0}' +
        '.agp-ngt-go{all:unset;cursor:pointer;display:flex;align-items:center;gap:10px;padding:10px 14px 10px 12px;' +
        'border-radius:16px 0 0 16px;background:linear-gradient(135deg,#7c3aed,#a855f7);' +
        'box-shadow:0 12px 30px -10px rgba(124,58,237,.85),inset 0 1px 0 rgba(255,255,255,.22);border:1px solid rgba(255,255,255,.18);border-right:none}' +
        '.agp-ngt-go:hover{filter:brightness(1.08)}' +
        '.agp-ngt-dot{width:8px;height:8px;flex:none;border-radius:50%;background:#fde68a;box-shadow:0 0 10px #fde68a;animation:agpNgtPulse 1.4s ease-in-out infinite}' +
        '.agp-ngt-txt{display:flex;flex-direction:column;gap:2px}' +
        '.agp-ngt-txt small{font:600 11.5px/1.2 ' + FONT + ';color:#ede9fe;opacity:.9}' +
        '.agp-ngt-arr{font-size:16px;line-height:1;opacity:.9}' +
        '.agp-ngt-x{all:unset;cursor:pointer;position:absolute;top:-8px;left:-8px;width:20px;height:20px;border-radius:50%;display:grid;place-items:center;' +
        'font:700 11px/1 ' + FONT + ';color:#e9e3f8;background:#1d1730;border:1px solid rgba(255,255,255,.2);box-shadow:0 4px 10px rgba(0,0,0,.4)}' +
        '.agp-ngt-x:hover{background:#2a2045}' +
        '.agp-ngt :focus-visible{outline:2px solid #fde68a;outline-offset:2px}' +
        // لمعة البطاقة لما يوصل لها
        '.gl-card.agp-ngt-hl{outline:3px solid #c4b5fd;outline-offset:4px;animation:agpNgtHl 1.1s ease-in-out 2}' +
        '@keyframes agpNgtIn{from{transform:translateX(110%)}to{transform:none}}' +
        '@keyframes agpNgtPulse{0%,100%{opacity:.45;transform:scale(.8)}50%{opacity:1;transform:scale(1)}}' +
        '@keyframes agpNgtHl{0%,100%{box-shadow:0 0 0 0 rgba(167,139,250,0)}50%{box-shadow:0 0 0 10px rgba(167,139,250,.35)}}' +
        '@media (max-width:640px){.agp-ngt{top:auto;bottom:88px;font-size:13px}.agp-ngt-go{padding:8px 12px 8px 10px}}' +
        '@media (prefers-reduced-motion:reduce){.agp-ngt,.agp-ngt-dot,.gl-card.agp-ngt-hl{animation:none}}';

    function goToCard() {
        var c = card();
        if (!c) return;
        // البطاقة مخفية بتصنيف أو بحث؟ رجّع «كل الألعاب» وامسح البحث
        if (c.hidden) {
            var all = document.querySelector('.lib-cat[data-cat="all"]');
            if (all) all.click();
            var q = document.getElementById('gl-q');
            if (q && q.value) { q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); }
        }
        c.scrollIntoView({ behavior: 'smooth', block: 'center' });
        c.classList.remove('agp-ngt-hl'); void c.offsetWidth; c.classList.add('agp-ngt-hl');
        setTimeout(function () { c.classList.remove('agp-ngt-hl'); }, 2600);
    }

    function show() {
        if (document.querySelector('.agp-ngt') || !card()) return;
        var style = document.createElement('style');
        style.textContent = CSS;
        document.head.appendChild(style);
        var tab = document.createElement('div');
        tab.className = 'agp-ngt';
        tab.innerHTML =
            '<button type="button" class="agp-ngt-go" aria-label="لعبة جديدة: ' + GAME_NAME + '، جربوها">' +
              '<span class="agp-ngt-dot" aria-hidden="true"></span>' +
              '<span class="agp-ngt-txt">لعبة جديدة، جربوها<small>' + GAME_NAME + '</small></span>' +
              '<span class="agp-ngt-arr" aria-hidden="true">↑</span>' +
            '</button>' +
            '<button type="button" class="agp-ngt-x" aria-label="إغلاق">✕</button>';
        function hide() {
            markSeen();
            tab.classList.add('is-out');
            setTimeout(function () { tab.remove(); style.remove(); }, 300);
        }
        tab.querySelector('.agp-ngt-go').addEventListener('click', function () { goToCard(); hide(); });
        tab.querySelector('.agp-ngt-x').addEventListener('click', hide);
        document.body.appendChild(tab);
    }

    // فيه نافذة إعلان مفتوحة (الشخصيات، تنبيه المكتبة، ...)؟ التبويب ينتظر لين تنقفل
    function modalOpen() {
        return Array.prototype.some.call(document.querySelectorAll('[aria-modal="true"]'), function (d) {
            return !d.hidden && d.getClientRects().length > 0 && getComputedStyle(d).visibility !== 'hidden';
        });
    }

    function init() {
        if (!preview && seen()) return;
        // البطاقات تنبني بـjs/agp-games-library.js — ننتظرها، وننتظر لين تنقفل أي نافذة إعلان
        var tries = 0;
        (function wait() {
            if (card() && !modalOpen()) return show();
            if (++tries < 600) setTimeout(wait, 500);   // لين 5 دقايق
        }());
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
}());

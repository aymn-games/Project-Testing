/**
 * نافذة «لعبة جديدة نزلت» — نافذة بنص الشاشة بمكتبة الألعاب (games.html)، مرة وحدة لكل جهاز.
 *
 *  - فيها اسم اللعبة ووصف قصير وزر «جربها». الضغط عليه يسكّر النافذة ويرجّع الصفحة لبطاقة اللعبة
 *    (.gl-card[data-game-id] — js/agp-games-library.js) ويلمّعها شوي. لو البطاقة مخفية بتصنيف
 *    أو بحث، يرجع لـ«كل الألعاب» ويمسح البحث أول.
 *  - تنحسب انشافت من أول ما تطلع (localStorage 'agp:notice:<NOTICE_KEY>')، فما تطلع مرة ثانية.
 *    لعبة جديدة ثانية = غيّر GAME_ID وGAME_NAME وGAME_ICON وGAME_DESC وNOTICE_KEY.
 *
 * للمعاينة بدون ما ينحفظ: games.html?notice=new-game-tab-preview
 *
 *  نافذة «إصلاح نزل» (FIX_*): بنفس الشكل، تطلع مرة وحدة بس للي سبق طلع لهم إعلان اللعبة (NOTICE_KEY
 *  محفوظ عندهم). اللي يشوف اللعبة أول مرة ياخذ إعلان «لعبة جديدة» بس، وتنحسب له الثنتين.
 *  إصلاح ثاني = غيّر FIX_KEY وFIX_DESC وFIX_POINTS (نقاط مختصرة). معاينتها: games.html?notice=game-fix-preview
 */
(function () {
    'use strict';

    var GAME_ID = 'wolf';
    var GAME_NAME = 'أنا الذيب باكلكم';
    var GAME_ICON = '🐺';
    var GAME_DESC = 'المذيع هو الذيب، والمشاهدين يتخبّون ورا الألوان برقمها بالشات.. واللي يختار الذيب لونه يهرب بالتكبيس قبل ما ينأكل!';
    var NOTICE_KEY = 'new-game-tab-wolf';
    var FONT = '"IBM Plex Sans Arabic",system-ui,sans-serif';
    var FIX_KEY = 'game-fix-wolf-1';
    // اللعبة تحت الصيانة: ما نعرض الإعلان لين ترجع (رجّعها false مع شيل maintenance بـjs/agp-games-library.js)
    var PAUSED = true;
    var FIX_CHIP = 'تحديث وإصلاح للعبة';
    var FIX_DESC = 'آسفين على الخلل اللي خرّب القيمات 🙏';
    var FIX_POINTS = [
        ['🐺', 'الذيب صار أسرع ويلحق اللي ما يكبّس'],
        ['🏃', 'اللاعبين: الهروب يبي تكبيس قوي ومستمر'],
        ['🎨', 'الألوان تقل مع اللاعبين، والفاضية تنشال'],
        ['⏱️', 'مدة اختيار اللون 25 ثانية'],
        ['⚡', 'ميزة السرعة للذيب: 3 انطلاقات بكل قيم'],
        ['🖥️', 'جودة رسومات «ضعيفة جداً» للأجهزة الضعيفة']
    ];
    var previewFix = /[?&]notice=game-fix-preview\b/.test(location.search);
    var preview = previewFix || /[?&]notice=new-game-tab-preview\b/.test(location.search);
    var STORE = 'agp:notice:' + NOTICE_KEY, FIX_STORE = 'agp:notice:' + FIX_KEY;
    var mode = 'new';   // 'new' = لعبة جديدة نزلت، 'fix' = إصلاح نزل

    function seenKey(k) { try { return localStorage.getItem(k) === '1'; } catch (e) { return false; } }
    function seen() { return seenKey(STORE); }
    // إعلان اللعبة ينحسب معه الإصلاح (اللي يشوفها أول مرة ياخذها مصلّحة)
    function markSeen() { if (preview) return; try { localStorage.setItem(FIX_STORE, '1'); if (mode === 'new') localStorage.setItem(STORE, '1'); } catch (e) {} }
    function card() { return document.querySelector('.gl-card[data-game-id="' + GAME_ID + '"]'); }

    var CSS = '' +
        '.agp-ngt{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;direction:rtl;' +
        'background:rgba(6,4,14,.72);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);font:600 15px/1.6 ' + FONT + ';color:#fff;animation:agpNgtFade .3s ease both;transition:opacity .25s ease}' +
        '.agp-ngt.is-out{opacity:0}' +
        '.agp-ngt *{box-sizing:border-box}' +
        '.agp-ngt-box{position:relative;width:min(420px,100%);padding:30px 26px 24px;border-radius:26px;text-align:center;overflow:hidden;' +
        'background:radial-gradient(120% 80% at 50% 0%,rgba(168,85,247,.35),transparent 60%),linear-gradient(180deg,#1f1536,#140d24);' +
        'border:1px solid rgba(196,181,253,.28);box-shadow:0 30px 80px -20px rgba(0,0,0,.8),0 0 60px -20px rgba(168,85,247,.6);animation:agpNgtPop .45s cubic-bezier(.2,1.3,.4,1) both}' +
        '.agp-ngt-chip{display:inline-flex;align-items:center;gap:7px;padding:5px 13px;border-radius:999px;font-size:13px;font-weight:700;color:#fde7f3;' +
        'background:linear-gradient(90deg,rgba(244,114,182,.25),rgba(167,139,250,.25));border:1px solid rgba(244,114,182,.55)}' +
        '.agp-ngt-dot{width:7px;height:7px;border-radius:50%;background:#fde68a;box-shadow:0 0 10px #fde68a;animation:agpNgtPulse 1.4s ease-in-out infinite}' +
        '.agp-ngt-ico{display:block;margin:16px auto 6px;font-size:64px;line-height:1;filter:drop-shadow(0 8px 18px rgba(168,85,247,.55))}' +
        '.agp-ngt-box h2{margin:4px 0 8px;font:800 28px/1.25 ' + FONT + ';color:#fff}' +
        '.agp-ngt-box p{margin:0 0 22px;color:#d8d0ee;font-size:14.5px}' +
        '.agp-ngt-list{list-style:none;margin:-10px 0 20px;padding:0;display:grid;gap:7px;text-align:right}' +
        '.agp-ngt-list li{display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:12px;font-size:14px;font-weight:600;color:#ece6fb;background:rgba(255,255,255,.05);border:1px solid rgba(196,181,253,.14)}' +
        '.agp-ngt-list li span{flex:none;font-size:17px;line-height:1}' +
        '.agp-ngt-go{all:unset;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:54px;border-radius:16px;' +
        'font:800 18px/1 ' + FONT + ';color:#fff;background:linear-gradient(135deg,#7c3aed,#a855f7);box-shadow:0 12px 30px -10px rgba(124,58,237,.9),inset 0 1px 0 rgba(255,255,255,.22);transition:transform .15s,filter .2s}' +
        '.agp-ngt-go:hover{filter:brightness(1.08)}.agp-ngt-go:active{transform:scale(.98)}' +
        '.agp-ngt-go:focus-visible{outline:2px solid #fde68a;outline-offset:3px}' +
        // لمعة البطاقة لما يوصل لها
        '.gl-card.agp-ngt-hl{outline:3px solid #c4b5fd;outline-offset:4px;animation:agpNgtHl 1.1s ease-in-out 2}' +
        '@keyframes agpNgtFade{from{opacity:0}}' +
        '@keyframes agpNgtPop{from{opacity:0;transform:translateY(16px) scale(.94)}}' +
        '@keyframes agpNgtPulse{0%,100%{opacity:.45;transform:scale(.8)}50%{opacity:1;transform:scale(1)}}' +
        '@keyframes agpNgtHl{0%,100%{box-shadow:0 0 0 0 rgba(167,139,250,0)}50%{box-shadow:0 0 0 10px rgba(167,139,250,.35)}}' +
        '@media (prefers-reduced-motion:reduce){.agp-ngt,.agp-ngt-box,.agp-ngt-dot,.gl-card.agp-ngt-hl{animation:none}}';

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
        var box = document.createElement('div');
        box.className = 'agp-ngt';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-modal', 'true');
        box.setAttribute('aria-labelledby', 'agp-ngt-title');
        box.innerHTML =
            '<div class="agp-ngt-box">' +
              '<span class="agp-ngt-chip"><span class="agp-ngt-dot" aria-hidden="true"></span>' + (mode === 'fix' ? FIX_CHIP : 'لعبة جديدة نزلت') + '</span>' +
              '<span class="agp-ngt-ico" aria-hidden="true">' + GAME_ICON + '</span>' +
              '<h2 id="agp-ngt-title">' + GAME_NAME + '</h2>' +
              '<p>' + (mode === 'fix' ? FIX_DESC : GAME_DESC) + '</p>' +
              (mode === 'fix' ? '<ul class="agp-ngt-list">' + FIX_POINTS.map(function (x) { return '<li><span aria-hidden="true">' + x[0] + '</span>' + x[1] + '</li>'; }).join('') + '</ul>' : '') +
              '<button type="button" class="agp-ngt-go">جربها</button>' +
            '</div>';
        var prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        function onKey(e) { if (e.key === 'Escape') go(); }
        // الزر الوحيد: يسكّر النافذة (وما تطلع مرة ثانية) ويودّي لبطاقة اللعبة
        function go() {
            markSeen();
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = prevOverflow;
            box.classList.add('is-out');
            setTimeout(function () { box.remove(); goToCard(); setTimeout(function () { style.remove(); }, 2700); }, 250);
        }
        box.querySelector('.agp-ngt-go').addEventListener('click', go);
        document.addEventListener('keydown', onKey);
        document.body.appendChild(box);
        // نحسبها انشافت من أول ما تطلع، فلو سكّر الصفحة بدون ضغط ما ترجع له
        markSeen();
        box.querySelector('.agp-ngt-go').focus();
    }

    // فيه نافذة إعلان مفتوحة (الشخصيات، تنبيه المكتبة، ...)؟ التبويب ينتظر لين تنقفل
    function modalOpen() {
        return Array.prototype.some.call(document.querySelectorAll('[aria-modal="true"]'), function (d) {
            return !d.hidden && d.getClientRects().length > 0 && getComputedStyle(d).visibility !== 'hidden';
        });
    }

    function init() {
        if (PAUSED && !preview && !previewFix) return;
        if (previewFix || (!preview && seen())) mode = 'fix';
        if (!preview && seen() && seenKey(FIX_STORE)) return;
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

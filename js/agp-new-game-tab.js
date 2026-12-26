/**
 * نافذة إعلان بمكتبة الألعاب (games.html) — نافذة بنص الشاشة، مرة وحدة لكل جهاز.
 *
 *  الإعلانات بـNOTICES بالترتيب: يطلع للزائر أول إعلان ما شافه، وواحد بس كل زيارة (الثاني يطلع بالزيارة الجاية).
 *  الحين: اعتذار تعليق الموقع وقت التحديثات (بصورة)، وبعده إعلان «طاق طاق طاقية».
 *  - image اختياري: صورة فوق العنوان. chip اختياري.
 *  - games فاضية = رسالة وزر «تمام» بس.
 *  - كل لعبة بـgames سطر فيه زر «جربها» يسكّر النافذة وينزل لبطاقتها ويلمّعها.
 *    اللعبة اللي بطاقتها مو موجودة بالمكتبة (لسا ما نزلت) سطرها ما يطلع، ولو ولا وحدة موجودة ما تطلع النافذة.
 *  - كل إعلان يطلع مرة وحدة، وينحسب انشاف من أول ما يطلع (localStorage 'agp:notice:<key>').
 *  إعلان ثاني = أضفه بأول NOTICES بمفتاح key جديد (مفتاح جديد = يطلع للكل). ما تبي إعلان = احذفه من القائمة.
 *
 * للمعاينة بدون ما ينحفظ: games.html?notice=preview (الأول) أو games.html?notice=preview&key=<key>
 */
(function () {
    'use strict';

    // games: { id, icon, name, tag, desc } لكل لعبة
    var NOTICES = [
        {
            key: 'updates-lag-1',
            image: { src: 'assets/notices/updates-lag.jpg', w: 828, h: 786 },
            title: 'أدري زودناها حبتين بالتحديثات',
            message: 'والموقع يعلّق عندكم، بس كله عشانكم يا حلوين، نضبط أشياء.',
            games: []
        },
        {
            key: 'taq-taqiyah-1',
            chip: 'لعبة جديدة',
            title: 'من الماضي ونعيد ذكرياته',
            message: 'طاق طاق طاقية صارت موجودة!',
            games: [
                { id: 'taq-taqiyah', icon: '<svg viewBox="0 0 24 24" width="1em" height="1em" style="display:block" aria-hidden="true"><path fill="currentColor" d="M3.5 13.2C3.5 7.6 7 4.2 12 4.2s8.5 3.4 8.5 9z"/><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M3 16.2h18v3.4H3zM6.2 19.4l1.9-3 2 3 1.9-3 1.9 3 2-3 1.9 3"/></svg>', name: 'طاق طاق طاقية', tag: 'جديدة', desc: 'لعبة الحارة القديمة، بالشات والتكبيس.' }
            ]
        }
    ];
    var BTN = 'جربها';
    var CLOSE = 'تمام';
    var FONT = '"IBM Plex Sans Arabic",system-ui,sans-serif';
    var preview = /[?&]notice=preview\b/.test(location.search);
    var previewKey = (/[?&]key=([\w-]+)/.exec(location.search) || [])[1];
    var notice = NOTICES.filter(function (n) { return preview ? (!previewKey || n.key === previewKey) : !seen(n); })[0];

    function seen(n) { try { return localStorage.getItem('agp:notice:' + n.key) === '1'; } catch (e) { return false; } }
    function markSeen() { if (preview) return; try { localStorage.setItem('agp:notice:' + notice.key, '1'); } catch (e) {} }
    function card(id) { return document.querySelector('.gl-card[data-game-id="' + id + '"]'); }
    function ready() { return notice.games.filter(function (g) { return card(g.id); }); }
    function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    // «جربها»: تنزل لبطاقة اللعبة وتلمّعها (ولو مخفية بتصنيف أو بحث ترجع «كل الألعاب»)
    function goToCard(id) {
        var c = card(id); if (!c) return;
        if (c.hidden) {
            var all = document.querySelector('.lib-cat[data-cat="all"]'); if (all) all.click();
            var q = document.getElementById('gl-q'); if (q && q.value) { q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); }
        }
        c.scrollIntoView({ behavior: 'smooth', block: 'center' });
        c.classList.remove('agp-ngt-hl'); void c.offsetWidth; c.classList.add('agp-ngt-hl');
        setTimeout(function () { c.classList.remove('agp-ngt-hl'); }, 2600);
    }

    var CSS = '' +
        '.agp-ngt{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;direction:rtl;' +
        'background:rgba(6,4,14,.72);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);font:600 15px/1.6 ' + FONT + ';color:#fff;animation:agpNgtFade .3s ease both;transition:opacity .25s ease}' +
        '.agp-ngt.is-out{opacity:0}' +
        '.agp-ngt *{box-sizing:border-box}' +
        '.agp-ngt-box{position:relative;width:min(460px,100%);padding:30px 26px 24px;border-radius:26px;text-align:center;max-height:100%;overflow:hidden auto;' +
        'background:radial-gradient(120% 80% at 50% 0%,rgba(168,85,247,.35),transparent 60%),linear-gradient(180deg,#1f1536,#140d24);' +
        'border:1px solid rgba(196,181,253,.28);box-shadow:0 30px 80px -20px rgba(0,0,0,.8),0 0 60px -20px rgba(168,85,247,.6);animation:agpNgtPop .45s cubic-bezier(.2,1.3,.4,1) both}' +
        '.agp-ngt-chip{display:inline-flex;align-items:center;gap:7px;padding:5px 13px;border-radius:999px;font-size:13px;font-weight:700;color:#fde7f3;' +
        'background:linear-gradient(90deg,rgba(244,114,182,.25),rgba(167,139,250,.25));border:1px solid rgba(244,114,182,.55)}' +
        '.agp-ngt-img{display:block;width:100%;height:auto;max-height:42vh;object-fit:cover;border-radius:18px;border:1px solid rgba(196,181,253,.28)}' +
        '.agp-ngt-dot{width:7px;height:7px;border-radius:50%;background:#fde68a;box-shadow:0 0 10px #fde68a;animation:agpNgtPulse 1.4s ease-in-out infinite}' +
        '.agp-ngt-box h2{margin:14px 0 16px;font:800 25px/1.3 ' + FONT + ';color:#fff}' +
        '.agp-ngt-msg{margin:0 0 20px;font:600 16.5px/1.85 ' + FONT + ';color:#e2dcef;text-wrap:pretty}' +
        '.agp-ngt-list{display:flex;flex-direction:column;gap:10px;margin:0 0 16px}' +
        '.agp-ngt-row{display:flex;align-items:center;gap:12px;padding:12px;border-radius:18px;text-align:right;background:linear-gradient(180deg,rgba(255,255,255,.07),rgba(255,255,255,.03));border:1px solid rgba(196,181,253,.2)}' +
        '.agp-ngt-ico{flex:0 0 auto;display:grid;place-items:center;width:54px;height:54px;border-radius:16px;font-size:32px;line-height:1;background:rgba(168,85,247,.18);box-shadow:inset 0 0 0 1px rgba(196,181,253,.25)}' +
        '.agp-ngt-txt{flex:1 1 auto;min-width:0}' +
        '.agp-ngt-txt b{display:flex;align-items:center;gap:7px;font:800 17px/1.35 ' + FONT + ';color:#fff}' +
        '.agp-ngt-tag{font-size:11.5px;font-weight:800;padding:2px 9px;border-radius:999px;color:#14231a;background:#6ee7b7}' +
        '.agp-ngt-tag.is-new{color:#2a1204;background:#fbbf24}' +
        '.agp-ngt-txt small{display:block;margin-top:2px;color:#cfc6e8;font-size:13px;font-weight:600;line-height:1.5}' +
        '.agp-ngt-go{all:unset;cursor:pointer;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:0 16px;border-radius:13px;' +
        'font:800 15px/1 ' + FONT + ';color:#fff;background:linear-gradient(135deg,#7c3aed,#a855f7);box-shadow:0 10px 24px -10px rgba(124,58,237,.9),inset 0 1px 0 rgba(255,255,255,.22);transition:transform .15s,filter .2s}' +
        '.agp-ngt-go:hover{filter:brightness(1.08)}.agp-ngt-go:active{transform:scale(.97)}' +
        '.agp-ngt-close{all:unset;cursor:pointer;display:block;width:100%;min-height:46px;border-radius:14px;font:700 15px/46px ' + FONT + ';color:#e9e3fb;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12)}' +
        '.agp-ngt-close:hover{background:rgba(255,255,255,.12)}' +
        '.agp-ngt-go:focus-visible,.agp-ngt-close:focus-visible{outline:2px solid #fde68a;outline-offset:3px}' +
        '.gl-card.agp-ngt-hl{outline:3px solid #c4b5fd;outline-offset:4px;animation:agpNgtHl 1.1s ease-in-out 2}' +
        '@keyframes agpNgtHl{0%,100%{box-shadow:0 0 0 0 rgba(167,139,250,0)}50%{box-shadow:0 0 0 10px rgba(167,139,250,.35)}}' +
        '@keyframes agpNgtFade{from{opacity:0}}' +
        '@keyframes agpNgtPop{from{opacity:0;transform:translateY(16px) scale(.94)}}' +
        '@keyframes agpNgtPulse{0%,100%{opacity:.45;transform:scale(.8)}50%{opacity:1;transform:scale(1)}}' +
        '@media (prefers-reduced-motion:reduce){.agp-ngt,.agp-ngt-box,.agp-ngt-dot,.gl-card.agp-ngt-hl{animation:none}}' +
        '@media (max-width:380px){.agp-ngt-box{padding:24px 14px 16px}.agp-ngt-row{flex-wrap:wrap}.agp-ngt-go{width:100%}}';

    function show() {
        var list = ready();
        if (document.querySelector('.agp-ngt') || (notice.games.length && !list.length)) return;
        var style = document.createElement('style');
        style.textContent = CSS;
        document.head.appendChild(style);
        var box = document.createElement('div');
        box.className = 'agp-ngt';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-modal', 'true');
        box.setAttribute('aria-labelledby', 'agp-ngt-title');
        if (notice.message) box.setAttribute('aria-describedby', 'agp-ngt-msg');
        box.innerHTML =
            '<div class="agp-ngt-box">' +
              (notice.image ? '<img class="agp-ngt-img" src="' + esc(notice.image.src) + '" width="' + notice.image.w + '" height="' + notice.image.h + '" alt="">' : '') +
              (notice.chip ? '<span class="agp-ngt-chip"><span class="agp-ngt-dot" aria-hidden="true"></span>' + esc(notice.chip) + '</span>' : '') +
              '<h2 id="agp-ngt-title">' + esc(notice.title) + '</h2>' +
              (notice.message ? '<p class="agp-ngt-msg" id="agp-ngt-msg">' + esc(notice.message) + '</p>' : '') +
              (list.length ? '<div class="agp-ngt-list">' + list.map(function (g) {
                  return '<div class="agp-ngt-row">' +
                      '<span class="agp-ngt-ico" aria-hidden="true">' + g.icon + '</span>' +
                      '<span class="agp-ngt-txt"><b>' + esc(g.name) + ' <span class="agp-ngt-tag' + (g.tag === 'جديدة' ? ' is-new' : '') + '">' + esc(g.tag) + '</span></b><small>' + esc(g.desc) + '</small></span>' +
                      '<button type="button" class="agp-ngt-go" data-id="' + esc(g.id) + '" aria-label="' + BTN + ' ' + esc(g.name) + '">' + BTN + '</button>' +
                  '</div>';
              }).join('') + '</div>' : '') +
              '<button type="button" class="agp-ngt-close">' + CLOSE + '</button>' +
            '</div>';
        var prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        function onKey(e) { if (e.key === 'Escape') close(); }
        // أي زر يسكّر النافذة، وما تطلع مرة ثانية. «جربها» بعدها ينزل لبطاقة اللعبة
        function close(id) {
            markSeen();
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = prevOverflow;
            box.classList.add('is-out');
            setTimeout(function () { box.remove(); if (!id) style.remove(); else setTimeout(function () { style.remove(); }, 2700); }, 250);
            if (id) setTimeout(function () { goToCard(id); }, 120);
        }
        Array.prototype.forEach.call(box.querySelectorAll('.agp-ngt-go'), function (b) { b.addEventListener('click', function () { close(b.getAttribute('data-id')); }); });
        box.querySelector('.agp-ngt-close').addEventListener('click', function () { close(); });
        document.addEventListener('keydown', onKey);
        document.body.appendChild(box);
        // نحسبها انشافت من أول ما تطلع، فلو سكّر الصفحة بدون ضغط ما ترجع له
        markSeen();
        (box.querySelector('.agp-ngt-go') || box.querySelector('.agp-ngt-close')).focus();
    }

    // فيه نافذة إعلان مفتوحة (الشخصيات، تنبيه المكتبة، ...)؟ التبويب ينتظر لين تنقفل
    function modalOpen() {
        return Array.prototype.some.call(document.querySelectorAll('[aria-modal="true"]'), function (d) {
            return !d.hidden && d.getClientRects().length > 0 && getComputedStyle(d).visibility !== 'hidden';
        });
    }

    function init() {
        if (!notice) return;
        // البطاقات تنبني بـjs/agp-games-library.js — ننتظرها، وننتظر لين تنقفل أي نافذة إعلان
        var tries = 0;
        (function wait() {
            if ((notice.games.length ? ready().length : document.querySelector('.gl-card')) && !modalOpen()) return show();
            if (++tries < 600) setTimeout(wait, 500);   // لين 5 دقايق
        }());
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
}());

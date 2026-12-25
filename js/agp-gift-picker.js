/**
 * نافذة اختيار هدية تيك توك — window.AGPGiftPicker (نفس تنسيق شاشة الإعدادات .agps)
 *
 * القائمة ممكن توصل ~760 هدية (assets/tiktok-gifts → كتالوج السيرفر)، فالنافذة فيها:
 *   بحث بالاسم (عربي أو إنجليزي) + فلتر حسب السعر بالعملات + عدد النتائج.
 * الشكل من css/agp-settings-screen.css (.agps-gp*)، وتنضاف داخل عنصر .agps بالصفحة
 * عشان تاخذ نفس الألوان والثيم (فاتح/غامق).
 *
 * الاستخدام:
 *   AGPGiftPicker.open({
 *     gifts: [{id, name, coins, img}],   // مرتبة تصاعدياً بالعملات
 *     selected: 'rose',                   // المختارة حالياً (تنعلّم)
 *     title: 'اختر نوع الدعم',
 *     onPick: function (gift) { ... }     // تنقفل النافذة بعدها
 *   });
 */
(function () {
    'use strict';

    var RANGES = [
        { label: 'الكل', min: 0, max: Infinity },
        { label: '1 – 9', min: 1, max: 9 },
        { label: '10 – 99', min: 10, max: 99 },
        { label: '100 – 999', min: 100, max: 999 },
        { label: '+1000', min: 1000, max: Infinity }
    ];
    var current = null;

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
    }
    // بحث بدون تشكيل وبدون فرق بين أشكال الألف والتاء المربوطة والياء
    function norm(s) {
        return String(s == null ? '' : s).toLowerCase()
            .replace(/[\u064B-\u0652\u0640]/g, '')
            .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
            .replace(/[^a-z0-9\u0600-\u06FF]+/g, '');
    }

    function close() {
        if (!current) return;
        var c = current; current = null;
        document.removeEventListener('keydown', c.onKey, true);
        c.root.classList.add('out');
        setTimeout(function () { if (c.root.parentNode) c.root.parentNode.removeChild(c.root); }, 220);
        if (c.prevFocus && c.prevFocus.focus) try { c.prevFocus.focus({ preventScroll: true }); } catch (e) {}
    }

    function open(opt) {
        opt = opt || {};
        close();
        var gifts = (opt.gifts || []).slice();
        var keys = gifts.map(function (g) { return norm(g.name) + ' ' + norm(g.id); });
        var host = document.querySelector('.agps') || document.body;
        var root = document.createElement('div');
        root.className = 'agps-gp';
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'true');
        root.setAttribute('aria-label', opt.title || 'اختر الهدية');
        root.innerHTML =
            '<div class="agps-gp-panel">' +
              '<div class="agps-gp-head">' +
                '<span class="agps-gp-title">' + esc(opt.title || 'اختر الهدية') + '</span>' +
                '<button type="button" class="agps-gp-x" aria-label="إغلاق"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"></line><line x1="18" y1="6" x2="6" y2="18"></line></svg></button>' +
              '</div>' +
              '<div class="agps-gp-tools">' +
                '<label class="agps-gp-search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><line x1="16.5" y1="16.5" x2="21" y2="21"></line></svg>' +
                  '<input type="search" class="agps-gp-q" placeholder="ابحث باسم الهدية" aria-label="ابحث باسم الهدية" autocomplete="off"></label>' +
                '<div class="agps-seg agps-gp-ranges" role="group" aria-label="السعر بالعملات">' +
                  RANGES.map(function (r, i) { return '<button type="button" class="agps-seg-btn' + (i ? '' : ' on') + '" data-r="' + i + '" aria-pressed="' + !i + '">' + r.label + '</button>'; }).join('') +
                '</div>' +
              '</div>' +
              '<div class="agps-gp-count" aria-live="polite"></div>' +
              '<div class="agps-gp-grid" data-noscroll=""></div>' +
            '</div>';
        host.appendChild(root);

        var grid = root.querySelector('.agps-gp-grid'), q = root.querySelector('.agps-gp-q'), count = root.querySelector('.agps-gp-count');
        var range = 0;

        function render() {
            var t = norm(q.value), r = RANGES[range], html = [], n = 0;
            for (var i = 0; i < gifts.length; i++) {
                var g = gifts[i];
                if (g.coins < r.min || g.coins > r.max) continue;
                if (t && keys[i].indexOf(t) === -1) continue;
                n++;
                var on = g.id === opt.selected;
                html.push('<button type="button" class="agps-gp-gift' + (on ? ' on' : '') + '" data-i="' + i + '" aria-pressed="' + on + '">' +
                    '<img src="' + esc(g.img) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' +
                    '<span class="agps-gp-name">' + esc(g.name) + '</span>' +
                    '<span class="agps-gp-coins"><i aria-hidden="true"></i>' + Number(g.coins).toLocaleString('en') + '</span></button>');
            }
            grid.innerHTML = n ? html.join('') : '<div class="agps-gp-empty">ما فيه هدية بهذا الاسم</div>';
            count.textContent = n.toLocaleString('en') + ' هدية';
            grid.scrollTop = 0;
        }

        root.addEventListener('click', function (e) {
            if (e.target === root || e.target.closest('.agps-gp-x')) return close();
            var rb = e.target.closest('[data-r]');
            if (rb) {
                range = +rb.dataset.r;
                root.querySelectorAll('[data-r]').forEach(function (b) { var on = b === rb; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
                return render();
            }
            var gb = e.target.closest('.agps-gp-gift');
            if (gb) { var g = gifts[+gb.dataset.i]; close(); if (opt.onPick) opt.onPick(g); }
        });
        var tq = null;
        q.addEventListener('input', function () { clearTimeout(tq); tq = setTimeout(render, 80); });
        // الصورة اللي ما تفتح: نخفيها ويبقى الاسم
        grid.addEventListener('error', function (e) { if (e.target.tagName === 'IMG') e.target.style.visibility = 'hidden'; }, true);

        var onKey = function (e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
        document.addEventListener('keydown', onKey, true);
        current = { root: root, onKey: onKey, prevFocus: document.activeElement };
        render();
        // المختارة تطلع قدام العين
        var sel = grid.querySelector('.agps-gp-gift.on');
        if (sel) sel.scrollIntoView({ block: 'center' });
        // البحث جاهز للكتابة بالكمبيوتر (بالجوال لا، عشان ما يطلع الكيبورد ويغطي القائمة)
        if (matchMedia('(hover: hover) and (pointer: fine)').matches) q.focus({ preventScroll: true });
    }

    window.AGPGiftPicker = { open: open, close: close };
})();

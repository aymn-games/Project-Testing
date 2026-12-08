/**
 * «أكفش» — رسم الكرت الدائري من التوزيع اللي يرسله الخادم.
 *
 * AKCard.setSymbols(table)          ← جدول {id, key, asset} من رسالة welcome (بدون أسماء)
 * AKCard.render(el, layout, opts)   ← layout: [{id, x, y, h, rot}] (مركز الكرت 0,0 ونصف قطره 1)
 *     opts.onTap(symbolId)          ← ضغط على رمز (جوال اللاعب)
 *     opts.key                      ← لو نفس المفتاح ونفس التوزيع، ما ينعاد الرسم (المواضع ثابتة طول الجولة)
 * AKCard.mark(el, symbolId, cls)    ← hit (الرمز الصح) · miss (جرّبه وطلع غلط)
 * AKCard.clearMarks(el)
 *
 * الصور بدون alt بالاسم (ولا title) عشان اسم الرمز ما ينكشف قبل نهاية الجولة.
 * هوية الرمز من data-id (رقمه)، مو من الصورة.
 */
(function () {
    'use strict';
    var TABLE = {}, ROOT = '../../';

    function assetUrl(s) { return s ? ROOT + s.asset.replace(/^\//, '') : ''; }

    function render(el, layout, opts) {
        opts = opts || {};
        var sig = (opts.key || '') + '|' + JSON.stringify(layout || []);
        if (el.__akSig === sig) return false;
        el.__akSig = sig;
        el.classList.add('akc');
        var face = el.querySelector('.akc-face');
        if (!face) { face = document.createElement('div'); face.className = 'akc-face'; el.appendChild(face); }
        face.innerHTML = '';
        (layout || []).forEach(function (it, i) {
            var b = document.createElement(opts.onTap ? 'button' : 'span');
            if (opts.onTap) { b.type = 'button'; b.setAttribute('aria-label', 'رمز ' + (i + 1)); }
            b.className = 'aks';
            b.setAttribute('data-id', it.id);
            b.style.left = (50 + it.x * 50).toFixed(3) + '%';
            b.style.top = (50 + it.y * 50).toFixed(3) + '%';
            b.style.width = (it.h * 100).toFixed(3) + '%';
            b.style.setProperty('--rot', it.rot + 'deg');
            b.style.setProperty('--d', (i * 0.035).toFixed(3) + 's');
            var img = document.createElement('img');
            img.src = assetUrl(TABLE[it.id]); img.alt = ''; img.draggable = false; img.decoding = 'async';
            b.appendChild(img);
            if (opts.onTap) b.addEventListener('pointerdown', function (e) { e.preventDefault(); opts.onTap(it.id, b); });
            face.appendChild(b);
        });
        return true;
    }
    function mark(el, id, cls) {
        var b = el && el.querySelector('.aks[data-id="' + id + '"]');
        if (b) b.classList.add(cls);
        if (b && cls === 'hit') el.classList.add('revealed');
        return b;
    }
    function clearMarks(el) {
        if (!el) return;
        el.classList.remove('revealed');
        el.querySelectorAll('.aks').forEach(function (b) { b.classList.remove('hit', 'miss', 'shake'); });
    }

    window.AKCard = {
        setSymbols: function (t) { TABLE = {}; (t || []).forEach(function (s) { TABLE[s.id] = s; }); },
        assetUrl: function (id) { return assetUrl(TABLE[id]); },
        render: render, mark: mark, clearMarks: clearMarks
    };
})();

/**
 * AGP DESIGNS STUDIO — منطق صفحة admin-designs.html (رفع التصاميم).
 *
 * تفتحها: الأدمن (لوحة الأدمن ← «التصاميم»)، أو صاحب صلاحية 'upload_designs'
 * (المصمّم — من بروفايله ← «الصلاحيات»). المصمّم: اللي يرفعه أو يعدّله يروح
 * «بانتظار الموافقة» لين يوافق الأدمن، ويولّد أكواد لتصاميمه المنشورة بس.
 * القواعد نفسها بالسيرفر (backend/designs/designs-service.js)، وهنا العرض بس.
 *
 * الخطوات: النوع والاسم ← الصورة (فحص المقاسات) ← تفريغ الخلفية ← الأماكن
 * (محرّر سحب) ← الصوت (ملف أو من فيديو) ← المؤثرات ← معاينة حقيقية ← حفظ.
 *
 * - كل المعالجة (التفريغ، المقاسات، قص الصوت وتحويله WAV) بالمتصفح نفسه.
 * - الحفظ: الملفات تنرفع مباشرة على Cloudinary بتوقيع من السيرفر
 *   (/api/admin/designs/upload-signature)، وبعدها /api/admin/designs/create|update.
 * - المعاينة تستخدم نفس ملفات العرض بالألعاب (agp-elim-card.js وagp-win-card.js
 *   وagp-player-card.js) بقالب مبني هنا بنفس صيغة toTemplate بـ
 *   backend/designs/designs-service.js — أي تغيير بالصيغة لازم بالمكانين.
 */
(function () {
    'use strict';

    var A = window.AGPAuth;
    var AGP = window.AymanGamesPlatform || {};
    var app = document.getElementById('app');

    /* ------------------------------------------------------------------
     * الثوابت
     * ------------------------------------------------------------------ */
    var KINDS = {
        elim: { label: 'بطاقة إقصاء', icon: '⚔️', sub: 'تطلع لما يقصي لاعب', rec: { w: 1640, h: 960 }, sound: true },
        win: { label: 'بطاقة فوز', icon: '🏆', sub: 'تطلع لما يفوز', rec: { w: 1024, h: 1536 }, sound: true },
        frame: { label: 'إطار', icon: '🖼️', sub: 'حول صورة واسم اللاعب', rec: { w: 1536, h: 1024 }, sound: false }
    };
    var BOXES = {
        elim: [
            { k: 'actor', label: 'اللي أقصى', circle: true, c: '#f43f5e' },
            { k: 'target', label: 'اللي انقصى', circle: true, c: '#38bdf8' },
            { k: 'text', label: 'الجملة', c: '#f59e0b', optional: 'نكتب «فلان أقصى فلان» على البطاقة' }
        ],
        win: [
            { k: 'photo', label: 'صورة الفائز', circle: true, c: '#38bdf8' },
            { k: 'name', label: 'الاسم', c: '#f59e0b' },
            { k: 'detail', label: 'النقاط والترتيب', c: '#a3e635', optional: 'أسطر النقاط والمركز تحت الاسم' }
        ],
        frame: [
            { k: 'content', label: 'حدود الإطار', c: '#a3e635', band: true },
            { k: 'avatar', label: 'صورة اللاعب', circle: true, c: '#38bdf8' },
            { k: 'name', label: 'الاسم', c: '#f59e0b' }
        ]
    };
    var MAX_SOUND_SEC = 12;
    var ERR = {
        forbidden: 'هذي الصفحة للأدمن أو لأصحاب صلاحية «رفع التصاميم».',
        not_approved: 'التصميم لازم ينشر (يوافق عليه الأدمن) قبل الأكواد.',
        nothing_pending: 'ما فيه شي ينتظر الموافقة بهالتصميم.',
        invalid_count: 'العدد لازم يكون من 1 إلى 500.',
        uploads_not_configured: 'رفع الملفات مو مفعّل بالسيرفر (إعدادات Cloudinary ناقصة على Render).',
        file_type_not_allowed: 'نوع الملف مو مسموح.',
        file_too_large: 'الملف أكبر من الحد المسموح.',
        invalid_image_url: 'رابط الصورة مو صحيح — ارفعها من جديد.',
        invalid_sound_url: 'رابط الصوت مو صحيح — ارفعه من جديد.',
        invalid_size: 'مقاس الصورة لازم يكون بين 64 و4096 بكسل.',
        invalid_layout: 'الأماكن ناقصة أو برا الصورة — راجع خطوة الأماكن.',
        empty_name: 'اكتب اسم التصميم.',
        unknown_kind: 'اختر نوع التصميم.',
        not_found: 'التصميم غير موجود (يمكن انحذف).',
        design_in_use: 'ما ينحذف: فيه أحد يملكه أو له أكواد أو باكج. تقدر تعدّله بس.'
    };

    /* ------------------------------------------------------------------
     * الحالة
     * ------------------------------------------------------------------ */
    var S = {
        view: 'new',        // new | list | pending
        designs: [],
        isAdmin: false,
        codes: null,        // لوحة أكواد تصميم واحد {id, list, out, busy}
        configured: true,
        kind: 'elim',
        name: '',
        editingId: null,
        img: null,          // {src, file, remoteUrl, w, h, bytes, type, animated, fileName}
        original: null,     // نسخة الصورة قبل أي معالجة (canvas) للرجوع
        layout: null,
        opt: { text: true, detail: true },
        colors: { textColor: '#ffe8a8', detailColor: '#ffffff', avatarBg: '#111216' },
        effects: { glow: false, glowColor: '#ffd166', shine: false, butterflies: false },
        sound: null,        // {blob, src, remoteUrl, seconds}
        audio: null,        // {buffer, start, end, fade, normalize, name}
        bg: { color: '#00ff00', tol: 60, mode: 'edges', soft: true, picking: false },
        previewMode: 'phone',
        busy: false,
        status: ''
    };

    /* ------------------------------------------------------------------
     * أدوات صغيرة
     * ------------------------------------------------------------------ */
    function h(tag, attrs, kids) {
        var el = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k];
            if (v === null || v === undefined || v === false) return;
            if (k === 'class') el.className = v;
            else if (k === 'text') el.textContent = v;
            else if (k === 'style') el.setAttribute('style', v);
            else if (k.indexOf('on') === 0 && typeof v === 'function') el.addEventListener(k.slice(2), v);
            else el.setAttribute(k, v === true ? '' : v);
        });
        [].concat(kids === undefined ? [] : kids).forEach(function (c) {
            if (c === null || c === undefined || c === false) return;
            el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
        });
        return el;
    }
    var _toast = null;
    function toast(text, bad) {
        if (_toast) _toast.remove();
        var t = _toast = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status', text: text });
        document.body.appendChild(t);
        setTimeout(function () { t.remove(); }, 3600);
    }
    function err(r) { return (r && (ERR[r.error] || r.error)) || 'تعذّر التنفيذ — تأكد من النت وحاول مرة ثانية.'; }
    function api(path, body) { return A.request(path, body ? { method: 'POST', body: body } : { method: 'GET' }); }
    function kb(bytes) { return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB'; }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function round(b) { return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) } : null; }

    function row(label, sub, ctl) {
        return h('div', { class: 'row' }, [
            h('div', { class: 'lbl' }, [h('span', { text: label }), sub ? h('small', { text: sub }) : null]),
            h('div', { class: 'ctl' }, ctl)
        ]);
    }
    function toggle(checked, onchange) {
        var inp = h('input', { type: 'checkbox' });
        inp.checked = Boolean(checked);
        inp.addEventListener('change', function () { onchange(inp.checked); });
        return h('label', { class: 'toggle' }, [inp, h('span')]);
    }
    function pills(options, value, onpick) {
        return h('div', { class: 'pills' }, options.map(function (o) {
            return h('button', { type: 'button', class: o[0] === value ? 'on' : '', text: o[1], onclick: function () { onpick(o[0]); } });
        }));
    }
    function colorInput(value, oninput) {
        var c = h('input', { type: 'color', value: value });
        c.addEventListener('input', function () { oninput(c.value); });
        return c;
    }
    function copyText(text) {
        var done = function () { toast('انسخ ✓'); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done, function () { fallback(); });
        } else fallback();
        function fallback() {
            var ta = h('textarea', { style: 'position:fixed;opacity:0' });
            ta.value = text; document.body.appendChild(ta); ta.select();
            try { document.execCommand('copy'); done(); } catch (e) { toast('ما قدرت أنسخ — حدّد النص يدوي.', true); }
            ta.remove();
        }
    }
    function avatar(letter, c1, c2) {
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs>' +
            '<rect width="100" height="100" fill="url(#g)"/><text x="50" y="66" font-size="46" text-anchor="middle" fill="#fff" font-family="Arial" font-weight="700">' + letter + '</text></svg>';
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
    var AV1 = avatar('A', '#7c3aed', '#ec4899');
    var AV2 = avatar('S', '#0ea5e9', '#22c55e');

    /* ------------------------------------------------------------------
     * القالب (نفس toTemplate بـbackend/designs/designs-service.js)
     * ------------------------------------------------------------------ */
    function hexToRgb(hex) { var n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
    function mix(hex, to, t) {
        var a = hexToRgb(hex), b = hexToRgb(to);
        return '#' + a.map(function (v, i) { var c = Math.round(v + (b[i] - v) * t); return (c < 16 ? '0' : '') + c.toString(16); }).join('');
    }
    function gradient(hex) { return 'linear-gradient(180deg,' + mix(hex, '#ffffff', 0.6) + ' 0%,' + hex + ' 50%,' + mix(hex, '#000000', 0.3) + ' 100%)'; }
    function pct(v, total) { return Math.round(v / total * 10000) / 100; }

    function layoutPayload() {
        var L = S.layout, out = {};
        if (S.kind === 'elim') {
            out.actor = round(L.actor); out.target = round(L.target); out.text = S.opt.text ? round(L.text) : null;
            out.textColor = S.colors.textColor; out.avatarBg = S.colors.avatarBg;
        } else if (S.kind === 'win') {
            out.photo = round(L.photo); out.name = round(L.name); out.detail = S.opt.detail ? round(L.detail) : null;
            out.textColor = S.colors.textColor; out.detailColor = S.colors.detailColor; out.avatarBg = S.colors.avatarBg;
        } else {
            out.avatar = round(L.avatar); out.name = round(L.name); out.content = round(L.content);
            out.textColor = S.colors.textColor;
        }
        return out;
    }
    function effectsPayload() {
        return { glow: S.effects.glow ? S.effects.glowColor : null, shine: S.effects.shine, butterflies: S.effects.butterflies };
    }
    function buildTemplate(imageUrl, soundUrl) {
        var L = layoutPayload(), E = effectsPayload(), W = S.img.w, H = S.img.h;
        var rgb = function (hex) { return hexToRgb(hex).join(','); };
        var up = { glow: E.glow ? rgb(E.glow) : null, shine: E.shine, butterflies: E.butterflies ? 'red-lily' : null };
        if (S.kind === 'frame') {
            var top = L.content.y, ch = L.content.h;
            var t = {
                canvasW: W, canvasH: H, contentTop: top, contentHeight: ch,
                avatarLeftPct: pct(L.avatar.x, W), avatarTopPct: pct(L.avatar.y - top, ch), avatarWidthPct: pct(L.avatar.w, W), avatarHeightPct: pct(L.avatar.h, ch),
                nameLeftPct: pct(L.name.x, W), nameTopPct: pct(L.name.y - top, ch), nameWidthPct: pct(L.name.w, W), nameHeightPct: pct(L.name.h, ch),
                textColor: L.textColor
            };
            if (E.glow) t.edgeGlow = rgb(E.glow);
            if (E.shine) t.shine = true;
            if (E.butterflies) t.butterflies = 'red-lily';
            return t;
        }
        if (S.kind === 'elim') {
            var e = { image: imageUrl, width: W, height: H, actorHole: L.actor, targetHole: L.target,
                holeBleed: Math.max(4, Math.round(Math.min(L.actor.w, L.target.w) * 0.025)), textColor: gradient(L.textColor), avatarBg: L.avatarBg, up: up };
            if (L.text) e.textBox = L.text;
            if (soundUrl) e.sound = soundUrl;
            return e;
        }
        var w = { image: imageUrl, width: W, height: H, photoHole: L.photo, holeBleed: Math.max(4, Math.round(L.photo.w * 0.02)),
            nameBox: L.name, detailBox: L.detail || null, textColor: gradient(L.textColor), detailColor: gradient(L.detailColor),
            fallbackBg: L.avatarBg, fallbackColor: mix(L.textColor, '#ffffff', 0.4), up: up };
        if (!L.detail) w.maxLines = 0;
        if (soundUrl) w.sound = soundUrl;
        return w;
    }

    /* ------------------------------------------------------------------
     * الأماكن الافتراضية + الاكتشاف التلقائي للدوائر الشفافة
     * ------------------------------------------------------------------ */
    function defaultLayout(kind, W, H) {
        if (kind === 'elim') {
            var d = Math.round(Math.min(W * 0.2, H * 0.36));
            return {
                actor: { x: Math.round(W * 0.84 - d), y: Math.round(H * 0.42 - d / 2), w: d, h: d },
                target: { x: Math.round(W * 0.16), y: Math.round(H * 0.42 - d / 2), w: d, h: d },
                text: { x: Math.round(W * 0.3), y: Math.round(H * 0.73), w: Math.round(W * 0.4), h: Math.round(H * 0.1) }
            };
        }
        if (kind === 'win') {
            var p = Math.round(Math.min(W * 0.44, H * 0.3));
            return {
                photo: { x: Math.round(W / 2 - p / 2), y: Math.round(H * 0.38 - p / 2), w: p, h: p },
                name: { x: Math.round(W * 0.2), y: Math.round(H * 0.61), w: Math.round(W * 0.6), h: Math.round(H * 0.06) },
                detail: { x: Math.round(W * 0.18), y: Math.round(H * 0.76), w: Math.round(W * 0.64), h: Math.round(H * 0.13) }
            };
        }
        var bandH = Math.round(Math.min(H, W / 3)), top = Math.round((H - bandH) / 2);
        var a = Math.round(bandH * 0.66);
        return {
            content: { x: 0, y: top, w: W, h: bandH },
            avatar: { x: Math.round(W * 0.08), y: Math.round(top + (bandH - a) / 2), w: a, h: a },
            name: { x: Math.round(W * 0.08 + a + W * 0.04), y: Math.round(top + bandH * 0.36), w: Math.round(W * 0.56), h: Math.round(bandH * 0.3) }
        };
    }

    // صورة مصغّرة → مناطق شفافة مقفولة (ما تلمس الحافة) = فتحات الصور.
    function detectHoles() {
        var cv = imageCanvas(480);
        if (!cv) return [];
        var w = cv.width, hh = cv.height, data;
        try { data = cv.getContext('2d').getImageData(0, 0, w, hh).data; } catch (e) { return null; }
        var N = w * hh, clear = new Uint8Array(N), mark = new Int32Array(N), i;
        for (i = 0; i < N; i++) clear[i] = data[i * 4 + 3] < 40 ? 1 : 0;
        var stack = [];
        function flood(seed, id) {
            var minx = w, miny = hh, maxx = 0, maxy = 0, count = 0, touch = false;
            stack.length = 0; stack.push(seed); mark[seed] = id;
            while (stack.length) {
                var p = stack.pop(), x = p % w, y = (p - x) / w;
                count++;
                if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
                if (x === 0 || y === 0 || x === w - 1 || y === hh - 1) touch = true;
                var nb = [p - 1, p + 1, p - w, p + w];
                for (var k = 0; k < 4; k++) {
                    var q = nb[k];
                    if (q < 0 || q >= N) continue;
                    if ((k === 0 && x === 0) || (k === 1 && x === w - 1)) continue;
                    if (clear[q] && !mark[q]) { mark[q] = id; stack.push(q); }
                }
            }
            return { minx: minx, miny: miny, maxx: maxx, maxy: maxy, count: count, touch: touch };
        }
        var regions = [], id = 0;
        for (i = 0; i < N; i++) {
            if (clear[i] && !mark[i]) {
                var r = flood(i, ++id);
                var bw = r.maxx - r.minx + 1, bh = r.maxy - r.miny + 1;
                if (!r.touch && r.count > N * 0.004 && bw / bh > 0.6 && bh / bw > 0.6 && r.count / (bw * bh) > 0.55) regions.push(r);
            }
        }
        var sx = S.img.w / w, sy = S.img.h / hh;
        return regions.sort(function (a, b) { return b.count - a.count; }).map(function (r) {
            return { x: Math.round(r.minx * sx), y: Math.round(r.miny * sy), w: Math.round((r.maxx - r.minx + 1) * sx), h: Math.round((r.maxy - r.miny + 1) * sy) };
        });
    }
    function autoDetect(silent) {
        var holes = detectHoles();
        if (holes === null) { if (!silent) toast('ما قدرت أقرأ الصورة لاكتشاف الدوائر.', true); return false; }
        var L = S.layout, need = S.kind === 'elim' ? 2 : 1;
        if (holes.length < need) { if (!silent) toast(holes.length ? 'لقيت دائرة وحدة بس — حرّك الثانية يدوي.' : 'ما لقيت دوائر شفافة — فرّغ الخلفية أول أو حرّكها يدوي.', !holes.length); if (!holes.length) return false; }
        if (S.kind === 'elim') {
            var two = holes.slice(0, 2).sort(function (a, b) { return b.x - a.x; });
            L.actor = two[0];
            if (two[1]) L.target = two[1];
        } else if (S.kind === 'win') L.photo = holes[0];
        else L.avatar = holes[0];
        if (!silent) toast('حطّيت الدوائر على الفتحات الشفافة ✓');
        return true;
    }

    /* ------------------------------------------------------------------
     * الصورة: التحميل والفحص
     * ------------------------------------------------------------------ */
    function sniffAnimated(buf, type) {
        var b = new Uint8Array(buf), s = function (i, n) { return String.fromCharCode.apply(null, b.subarray(i, i + n)); };
        if (/gif/.test(type) || s(0, 3) === 'GIF') {
            var frames = 0;
            for (var i = 0; i < b.length - 2 && frames < 2; i++) if (b[i] === 0x21 && b[i + 1] === 0xF9 && b[i + 2] === 0x04) frames++;
            return frames > 1;
        }
        if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') {
            for (var j = 12; j < Math.min(b.length - 4, 200); j++) if (s(j, 4) === 'ANIM') return true;
            return false;
        }
        if (b[0] === 0x89 && s(1, 3) === 'PNG') {
            var lim = Math.min(b.length - 4, 4096);
            for (var k = 8; k < lim; k++) { if (s(k, 4) === 'acTL') return true; if (s(k, 4) === 'IDAT') return false; }
        }
        return false;
    }

    function loadImageFile(file) {
        if (!file) return;
        if (!/^image\/(png|webp|gif|jpe?g)$/i.test(file.type)) { toast('الصورة لازم تكون PNG أو WebP أو GIF أو JPG.', true); return; }
        if (file.size > 15 * 1024 * 1024) { toast('الصورة أكبر من 15MB — صغّرها أول.', true); return; }
        var reader = new FileReader();
        reader.onload = function () {
            var animated = sniffAnimated(reader.result, file.type);
            var src = URL.createObjectURL(file);
            var im = new Image();
            im.onload = function () {
                if (S.img && S.img.src && /^blob:/.test(S.img.src)) URL.revokeObjectURL(S.img.src);
                S.img = { src: src, file: file, remoteUrl: null, w: im.naturalWidth, h: im.naturalHeight, bytes: file.size, type: file.type, animated: animated, fileName: file.name, el: im };
                S.original = null;
                S.layout = defaultLayout(S.kind, S.img.w, S.img.h);
                if (!animated) { S.bg.color = guessBg(); S.bg.mode = isChroma(S.bg.color) ? 'all' : 'edges'; }
                autoDetect(true);
                render();
            };
            im.onerror = function () { toast('ما قدرت أفتح الصورة.', true); };
            im.src = src;
        };
        reader.readAsArrayBuffer(file);
    }

    function loadRemoteImage(url, w, h, done) {
        var im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = function () {
            S.img = { src: url, file: null, remoteUrl: url, w: w || im.naturalWidth, h: h || im.naturalHeight, bytes: 0, type: '', animated: /\.gif(\?|$)/i.test(url), fileName: '', el: im };
            done();
        };
        im.onerror = function () { toast('ما قدرت أحمّل صورة التصميم.', true); };
        im.src = url;
    }

    // canvas للصورة الحالية (أول إطار للمتحركة)، بعرض أقصى اختياري.
    function imageCanvas(maxW) {
        if (!S.img || !S.img.el) return null;
        var W = S.img.w, H = S.img.h, sc = maxW && W > maxW ? maxW / W : 1;
        var cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(W * sc)); cv.height = Math.max(1, Math.round(H * sc));
        cv.getContext('2d', { willReadFrequently: true }).drawImage(S.img.el, 0, 0, cv.width, cv.height);
        return cv;
    }

    function alphaStats() {
        var cv = imageCanvas(300);
        if (!cv) return null;
        try {
            var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, n = d.length / 4, clear = 0;
            for (var i = 3; i < d.length; i += 4) if (d[i] < 20) clear++;
            var at = function (x, y) { return d[(y * cv.width + x) * 4 + 3]; };
            var corners = [at(0, 0), at(cv.width - 1, 0), at(0, cv.height - 1), at(cv.width - 1, cv.height - 1)];
            return { clearRatio: clear / n, cornersClear: corners.every(function (a) { return a < 20; }) };
        } catch (e) { return null; }
    }
    function holeClear(box) {
        var cv = imageCanvas(600);
        if (!cv || !box) return null;
        var sc = cv.width / S.img.w;
        try {
            var ctx = cv.getContext('2d'), pts = [[0.5, 0.5], [0.35, 0.5], [0.65, 0.5], [0.5, 0.35], [0.5, 0.65]], clear = 0;
            pts.forEach(function (p) {
                var x = Math.round((box.x + box.w * p[0]) * sc), y = Math.round((box.y + box.h * p[1]) * sc);
                if (ctx.getImageData(clamp(x, 0, cv.width - 1), clamp(y, 0, cv.height - 1), 1, 1).data[3] < 40) clear++;
            });
            return clear >= 4;
        } catch (e) { return null; }
    }

    function checks() {
        var out = [], I = S.img, rec = KINDS[S.kind].rec;
        if (!I) return out;
        var sw = I.w / rec.w, shh = I.h / rec.h, s = Math.min(sw, shh);
        if (I.w > 4096 || I.h > 4096) out.push(['bad', 'المقاس ' + I.w + '×' + I.h + ' أكبر من 4096', 'صغّرها بزر «صغّر للمقاس المقترح».']);
        else if (s < 0.55) out.push(['warn', 'المقاس ' + I.w + '×' + I.h + ' صغير', 'بتطلع مغبّشة بشاشة البث. المقترح ' + rec.w + '×' + rec.h + ' — اطلب من Grok نسخة أكبر.']);
        else if (Math.max(sw, shh) > 1.6) out.push(['warn', 'المقاس ' + I.w + '×' + I.h + ' أكبر من اللازم', 'يبطّئ التحميل على الجوالات. صغّرها للمقترح ' + rec.w + '×' + rec.h + '.']);
        else out.push(['ok', 'المقاس ' + I.w + '×' + I.h + ' مناسب', 'المقترح ' + rec.w + '×' + rec.h + '.']);
        var r = I.w / I.h, rr = rec.w / rec.h;
        if (Math.abs(r - rr) / rr > 0.15) out.push(['info', 'النسبة ' + r.toFixed(2) + ' تختلف عن المقترحة ' + rr.toFixed(2), S.kind === 'frame' ? 'عادي — المهم إن حدود الإطار والأماكن مضبوطة.' : 'عادي — البطاقة تنعرض بنسبتها، بس تأكد إنها مو طويلة أو عريضة زيادة بالمعاينة.']);
        if (I.bytes) {
            if (I.bytes > 15 * 1024 * 1024) out.push(['bad', 'حجم الملف ' + kb(I.bytes), 'الحد 15MB.']);
            else if (I.bytes > 4 * 1024 * 1024) out.push(['warn', 'حجم الملف ' + kb(I.bytes) + ' كبير', I.animated ? 'المتحركة الكبيرة تتأخر بالظهور. قلّل مدتها أو مقاسها.' : 'صغّر المقاس أو فرّغ الخلفية (نحفظها WebP أخف).']);
            else out.push(['ok', 'حجم الملف ' + kb(I.bytes), null]);
        }
        if (I.animated) out.push(['info', 'صورة متحركة ✓', 'الحركة تشتغل بالألعاب. أدوات التفريغ والتصغير توقف للمتحركة — جهّزها مفرّغة قبل الرفع.']);
        var a = alphaStats();
        if (a) {
            if (a.cornersClear) out.push(['ok', 'الخلفية شفافة', null]);
            else out.push([I.animated ? 'warn' : 'warn', 'الخلفية مو شفافة', I.animated ? 'المتحركة لازم تكون مفرّغة من قبل.' : 'استخدم «تفريغ الخلفية» تحت.']);
        }
        if (S.layout) {
            var holes = S.kind === 'elim' ? [['actor', 'اللي أقصى'], ['target', 'اللي انقصى']] : S.kind === 'win' ? [['photo', 'صورة الفائز']] : [['avatar', 'صورة اللاعب']];
            holes.forEach(function (hl) {
                var c = holeClear(S.layout[hl[0]]);
                if (c === false) out.push(['warn', 'داخل دائرة «' + hl[1] + '» مو شفاف', 'صورة اللاعب تنحط ورا التصميم، فلازم الدائرة تكون مفرّغة. استخدم «فرّغ داخل الدوائر».']);
                else if (c === true) out.push(['ok', 'دائرة «' + hl[1] + '» مفرّغة', null]);
            });
        }
        return out;
    }

    /* ------------------------------------------------------------------
     * المعالجة: التصغير، التفريغ، تفريغ الدوائر
     * ------------------------------------------------------------------ */
    function keepOriginal() {
        if (S.original) return;
        S.original = { canvas: imageCanvas(), file: S.img.file, bytes: S.img.bytes, type: S.img.type, w: S.img.w, h: S.img.h, layout: JSON.parse(JSON.stringify(S.layout)) };
    }
    // يحفظ الـcanvas كصورة جديدة (WebP لو المتصفح يدعمه، وإلا PNG).
    function commitCanvas(cv, msg, detect) {
        var finish = function (blob) {
            if (!blob) { toast('ما قدرت أحفظ الصورة.', true); return; }
            var ext = blob.type === 'image/webp' ? 'webp' : 'png';
            var file = new File([blob], 'design.' + ext, { type: blob.type });
            var src = URL.createObjectURL(file), im = new Image();
            im.onload = function () {
                if (S.img.src && /^blob:/.test(S.img.src) && (!S.original || S.img.file !== S.original.file)) URL.revokeObjectURL(S.img.src);
                var sx = cv.width / S.img.w, sy = cv.height / S.img.h;
                if (sx !== 1 || sy !== 1) scaleLayout(sx, sy);
                S.img = { src: src, file: file, remoteUrl: null, w: cv.width, h: cv.height, bytes: blob.size, type: blob.type, animated: false, fileName: file.name, el: im };
                if (msg) toast(msg);
                // بعد التفريغ: الدوائر صارت شفافة — نحط المربعات عليها تلقائياً.
                if (detect) autoDetect(true);
                render();
            };
            im.src = src;
        };
        cv.toBlob(function (b) {
            if (b && b.type === 'image/webp') finish(b);
            else cv.toBlob(finish, 'image/png');
        }, 'image/webp', 0.92);
    }
    function scaleLayout(sx, sy) {
        Object.keys(S.layout).forEach(function (k) {
            var b = S.layout[k];
            if (b) S.layout[k] = { x: b.x * sx, y: b.y * sy, w: b.w * sx, h: b.h * sy };
        });
    }
    function resizeToRec() {
        keepOriginal();
        var rec = KINDS[S.kind].rec, sc = Math.min(rec.w / S.img.w, rec.h / S.img.h);
        var cv = document.createElement('canvas');
        cv.width = Math.round(S.img.w * sc); cv.height = Math.round(S.img.h * sc);
        var ctx = cv.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(S.img.el, 0, 0, cv.width, cv.height);
        commitCanvas(cv, 'صار ' + cv.width + '×' + cv.height + ' ✓');
    }
    function restoreOriginal() {
        var o = S.original;
        if (!o) return;
        S.original = null;
        S.layout = o.layout;
        var src = URL.createObjectURL(o.file), im = new Image();
        im.onload = function () {
            S.img = { src: src, file: o.file, remoteUrl: null, w: o.w, h: o.h, bytes: o.bytes, type: o.type, animated: false, fileName: o.file.name, el: im };
            toast('رجعت الصورة الأصلية');
            render();
        };
        im.src = src;
    }

    function guessBg() {
        var cv = imageCanvas(400);
        if (!cv) return '#00ff00';
        try {
            var ctx = cv.getContext('2d'), w = cv.width, hh = cv.height, samples = [];
            [[2, 2], [w - 3, 2], [2, hh - 3], [w - 3, hh - 3], [w >> 1, 2], [w >> 1, hh - 3], [2, hh >> 1], [w - 3, hh >> 1]].forEach(function (p) {
                var d = ctx.getImageData(p[0], p[1], 1, 1).data;
                if (d[3] > 200) samples.push([d[0], d[1], d[2]]);
            });
            if (!samples.length) return S.bg.color;
            var med = [0, 1, 2].map(function (c) { var v = samples.map(function (s) { return s[c]; }).sort(function (a, b) { return a - b; }); return v[v.length >> 1]; });
            return '#' + med.map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join('');
        } catch (e) { return S.bg.color; }
    }

    // خلفية «كروما» (أخضر/وردي صافي من برومت Grok): نفرّغ اللون من كل مكان،
    // فالدوائر المعبّاة بنفس اللون تتفرّغ معها. غير كذا: من الأطراف بس.
    function isChroma(hex) {
        var c = hexToRgb(hex), mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]);
        return mx - mn > 150 && (c[1] === mx || (c[0] === mx && c[2] > 150));
    }

    function removeBackground() {
        if (!S.img || S.img.animated) return;
        keepOriginal();
        var cv = imageCanvas(), ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
        var im;
        try { im = ctx.getImageData(0, 0, W, H); } catch (e) { toast('المتصفح منع قراءة الصورة — ارفعها من جهازك.', true); return; }
        var d = im.data, N = W * H, bg = hexToRgb(S.bg.color), tol = S.bg.tol;
        var dist = new Uint16Array(N);
        for (var i = 0; i < N; i++) {
            var o = i * 4, dr = d[o] - bg[0], dg = d[o + 1] - bg[1], db = d[o + 2] - bg[2];
            dist[i] = d[o + 3] < 10 ? 0 : Math.min(65535, Math.round(Math.sqrt(dr * dr + dg * dg + db * db)));
        }
        var rm = new Uint8Array(N);
        if (S.bg.mode === 'all') {
            for (i = 0; i < N; i++) if (dist[i] <= tol) rm[i] = 1;
        } else {
            var st = [];
            var seed = function (p) { if (!rm[p] && dist[p] <= tol) { rm[p] = 1; st.push(p); } };
            for (var x = 0; x < W; x++) { seed(x); seed((H - 1) * W + x); }
            for (var y = 0; y < H; y++) { seed(y * W); seed(y * W + W - 1); }
            while (st.length) {
                var p = st.pop(), px = p % W;
                if (px > 0) seed(p - 1);
                if (px < W - 1) seed(p + 1);
                if (p >= W) seed(p - W);
                if (p < N - W) seed(p + W);
            }
        }
        var removed = 0;
        for (i = 0; i < N; i++) if (rm[i]) { d[i * 4 + 3] = 0; removed++; }
        // نعومة الحواف: البكسل اللي جنب المفرّغ وقريب من لون الخلفية يصير شبه شفاف، ونشيل أثر اللون عنه.
        if (S.bg.soft) {
            var soft = tol * 0.9 + 12, dom = bg.indexOf(Math.max(bg[0], bg[1], bg[2]));
            var strong = Math.max(bg[0], bg[1], bg[2]) - Math.min(bg[0], bg[1], bg[2]) > 120;
            for (i = 0; i < N; i++) {
                if (rm[i]) continue;
                var px2 = i % W;
                var edge = (px2 > 0 && rm[i - 1]) || (px2 < W - 1 && rm[i + 1]) || (i >= W && rm[i - W]) || (i < N - W && rm[i + W]);
                if (!edge) continue;
                var o2 = i * 4, f = clamp((dist[i] - tol) / soft, 0, 1);
                d[o2 + 3] = Math.round(d[o2 + 3] * (0.35 + 0.65 * f));
                if (strong) {
                    var others = [0, 1, 2].filter(function (c) { return c !== dom; });
                    var cap = Math.max(d[o2 + others[0]], d[o2 + others[1]]);
                    if (d[o2 + dom] > cap) d[o2 + dom] = cap;
                }
            }
        }
        if (!removed) { toast('ما لقيت بكسلات بهاللون — جرّب لون ثاني أو زوّد الحساسية.', true); return; }
        ctx.putImageData(im, 0, 0);
        commitCanvas(cv, 'تفرّغت الخلفية (' + Math.round(removed / N * 100) + '%) ✓', true);
    }

    function clearHoles() {
        if (!S.img || S.img.animated || !S.layout) return;
        keepOriginal();
        var cv = imageCanvas(), ctx = cv.getContext('2d');
        var keys = S.kind === 'elim' ? ['actor', 'target'] : S.kind === 'win' ? ['photo'] : ['avatar'];
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        keys.forEach(function (k) {
            var b = S.layout[k];
            ctx.beginPath();
            ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, Math.max(1, b.w / 2 - 1), Math.max(1, b.h / 2 - 1), 0, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.restore();
        commitCanvas(cv, 'تفرّغ داخل الدوائر ✓');
    }

    function pickColorAt(ev, imgEl) {
        var r = imgEl.getBoundingClientRect();
        var x = Math.round((ev.clientX - r.left) / r.width * S.img.w), y = Math.round((ev.clientY - r.top) / r.height * S.img.h);
        var cv = document.createElement('canvas'); cv.width = 1; cv.height = 1;
        var ctx = cv.getContext('2d');
        try {
            ctx.drawImage(S.img.el, x, y, 1, 1, 0, 0, 1, 1);
            var d = ctx.getImageData(0, 0, 1, 1).data;
            S.bg.color = '#' + [d[0], d[1], d[2]].map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join('');
        } catch (e) { toast('ما قدرت أقرأ اللون.', true); }
        S.bg.picking = false;
        render();
    }

    /* ------------------------------------------------------------------
     * الصوت: ملف صوت أو فيديو → قص → WAV
     * ------------------------------------------------------------------ */
    var _ctx = null;
    function audioCtx() {
        var C = window.AudioContext || window.webkitAudioContext;
        if (!C) return null;
        if (!_ctx) _ctx = new C();
        return _ctx;
    }
    function loadAudioFile(file, fromVideo) {
        if (!file) return;
        if (file.size > 200 * 1024 * 1024) { toast('الملف كبير مرة (أكثر من 200MB).', true); return; }
        var ctx = audioCtx();
        if (!ctx) { toast('المتصفح ما يدعم معالجة الصوت.', true); return; }
        S.status = fromVideo ? 'أستخرج الصوت من الفيديو…' : 'أقرأ الصوت…'; renderStatus();
        file.arrayBuffer().then(function (buf) {
            return new Promise(function (res, rej) { ctx.decodeAudioData(buf, res, rej); });
        }).then(function (buffer) {
            var end = Math.min(buffer.duration, MAX_SOUND_SEC);
            S.audio = { buffer: buffer, start: 0, end: end, fade: true, normalize: true, name: file.name };
            S.status = '';
            toast((fromVideo ? 'طلع الصوت من الفيديو' : 'انقرأ الصوت') + ' (' + buffer.duration.toFixed(1) + ' ث) — حدد المقطع واعتمده.');
            render();
        }).catch(function () {
            S.status = '';
            toast(fromVideo ? 'ما قدرت أطلع صوت من هالفيديو — تأكد إن فيه صوت، أو جرّب Chrome، أو ارفع ملف صوت.' : 'ما قدرت أقرأ ملف الصوت.', true);
            renderStatus();
        });
    }

    function renderSegment() {
        var a = S.audio, rate = 44100, dur = Math.max(0.2, a.end - a.start);
        var OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        var off = new OC(1, Math.ceil(dur * rate), rate);
        var src = off.createBufferSource(), g = off.createGain();
        src.buffer = a.buffer;
        src.connect(g); g.connect(off.destination);
        g.gain.setValueAtTime(0, 0);
        g.gain.linearRampToValueAtTime(1, 0.01);
        if (a.fade && dur > 0.8) {
            g.gain.setValueAtTime(1, Math.max(0.02, dur - 0.5));
            g.gain.linearRampToValueAtTime(0, dur);
        }
        src.start(0, a.start, dur);
        var p = off.startRendering();
        return (p && p.then ? p : new Promise(function (res) { off.oncomplete = function (e) { res(e.renderedBuffer); }; })).then(function (out) {
            var data = out.getChannelData(0);
            if (a.normalize) {
                var peak = 0;
                for (var i = 0; i < data.length; i++) { var v = Math.abs(data[i]); if (v > peak) peak = v; }
                if (peak > 0.01) { var k = 0.92 / peak; for (i = 0; i < data.length; i++) data[i] *= k; }
            }
            return encodeWav(data, rate);
        });
    }
    function encodeWav(samples, rate) {
        var buf = new ArrayBuffer(44 + samples.length * 2), v = new DataView(buf);
        var w = function (o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
        w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
        v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
        v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples.length * 2, true);
        for (var i = 0, o = 44; i < samples.length; i++, o += 2) { var s = clamp(samples[i], -1, 1); v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7FFF, true); }
        return new Blob([buf], { type: 'audio/wav' });
    }
    var _player = null;
    function stopAudio() { if (_player) { try { _player.stop ? _player.stop() : _player.pause(); } catch (e) { /* ignore */ } _player = null; } }
    function playSelection(phEl) {
        stopAudio();
        var ctx = audioCtx(), a = S.audio;
        if (!ctx || !a) return;
        if (ctx.resume) ctx.resume();
        var src = ctx.createBufferSource();
        src.buffer = a.buffer; src.connect(ctx.destination);
        var dur = a.end - a.start, t0 = ctx.currentTime;
        src.start(0, a.start, dur);
        _player = src;
        if (phEl) {
            phEl.style.display = 'block';
            (function tick() {
                if (_player !== src) { phEl.style.display = 'none'; return; }
                var el = ctx.currentTime - t0;
                if (el > dur) { phEl.style.display = 'none'; return; }
                phEl.style.left = ((a.start + el) / a.buffer.duration * 100) + '%';
                requestAnimationFrame(tick);
            }());
        }
    }
    function approveSegment() {
        S.status = 'أجهّز المقطع…'; renderStatus();
        renderSegment().then(function (blob) {
            if (S.sound && S.sound.src && /^blob:/.test(S.sound.src)) URL.revokeObjectURL(S.sound.src);
            S.sound = { blob: blob, src: URL.createObjectURL(blob), remoteUrl: null, seconds: S.audio.end - S.audio.start };
            S.audio = null; S.status = '';
            toast('اعتمدت الصوت (' + kb(blob.size) + ') ✓');
            render();
        }).catch(function () { S.status = ''; toast('ما قدرت أجهّز المقطع.', true); renderStatus(); });
    }
    function drawWave(canvas, buffer) {
        var dpr = window.devicePixelRatio || 1, W = canvas.clientWidth || 600, H = canvas.clientHeight || 84;
        canvas.width = W * dpr; canvas.height = H * dpr;
        var ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr);
        var data = buffer.getChannelData(0), step = Math.max(1, Math.floor(data.length / W));
        ctx.fillStyle = '#7c6aa8';
        for (var x = 0; x < W; x++) {
            var mn = 1, mx = -1, s = x * step;
            for (var i = 0; i < step; i += 8) { var v = data[s + i] || 0; if (v < mn) mn = v; if (v > mx) mx = v; }
            ctx.fillRect(x, (1 - mx) * H / 2, 1, Math.max(1, (mx - mn) * H / 2));
        }
    }

    /* ------------------------------------------------------------------
     * الرفع على Cloudinary والحفظ
     * ------------------------------------------------------------------ */
    function uploadFile(type, blob, fileName) {
        return api('/api/admin/designs/upload-signature', { type: type, fileName: fileName, fileSize: blob.size }).then(function (sig) {
            if (!sig || !sig.success) throw new Error(err(sig));
            var fd = new FormData();
            fd.append('file', blob, fileName);
            fd.append('api_key', sig.apiKey);
            fd.append('signature', sig.signature);
            Object.keys(sig.params).forEach(function (k) { fd.append(k, sig.params[k]); });
            return fetch(sig.uploadUrl, { method: 'POST', body: fd }).then(function (r) { return r.json(); }).then(function (up) {
                if (!up || !up.secure_url) throw new Error((up && up.error && up.error.message) ? 'Cloudinary: ' + up.error.message : 'تعذّر الرفع على Cloudinary.');
                return up.secure_url;
            });
        });
    }
    function extOf(blob, name) {
        var m = /\.([a-z0-9]+)$/i.exec(name || '');
        if (m) return m[1].toLowerCase();
        return { 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/jpeg': 'jpg', 'audio/wav': 'wav', 'audio/mpeg': 'mp3' }[blob.type] || 'png';
    }
    function validateForSave() {
        if (!S.name.trim()) return 'اكتب اسم التصميم.';
        if (!S.img) return 'ارفع صورة التصميم.';
        if (S.img.w > 4096 || S.img.h > 4096) return 'الصورة أكبر من 4096 — صغّرها.';
        return null;
    }
    function save() {
        if (S.busy) return;
        var bad = validateForSave();
        if (bad) { toast(bad, true); return; }
        S.busy = true; S.status = 'أرفع الصورة…'; renderStatus();
        var imageUrl;
        var imgP = S.img.file ? uploadFile('image', S.img.file, 'design.' + extOf(S.img.file, S.img.fileName)) : Promise.resolve(S.img.remoteUrl);
        imgP.then(function (url) {
            imageUrl = url;
            if (KINDS[S.kind].sound && S.sound && S.sound.blob) { S.status = 'أرفع الصوت…'; renderStatus(); return uploadFile('audio', S.sound.blob, 'sound.wav'); }
            return KINDS[S.kind].sound && S.sound ? S.sound.remoteUrl : null;
        }).then(function (soundUrl) {
            S.status = 'أنشر التصميم…'; renderStatus();
            var body = { kind: S.kind, nameAr: S.name.trim(), imageUrl: imageUrl, width: S.img.w, height: S.img.h, layout: layoutPayload(), effects: effectsPayload(), soundUrl: soundUrl || '' };
            if (S.editingId) body.id = S.editingId;
            return api('/api/admin/designs/' + (S.editingId ? 'update' : 'create'), body);
        }).then(function (r) {
            S.busy = false; S.status = '';
            if (!r || !r.success) { toast(err(r), true); renderStatus(); return; }
            // الملفات صارت على Cloudinary: التعديل الجاي ما يعيد رفعها.
            S.img.file = null; S.img.remoteUrl = r.design.imageUrl;
            if (S.sound) { S.sound.blob = null; S.sound.remoteUrl = r.design.soundUrl; }
            S.editingId = r.design.id;
            toast(r.pending
                ? (body_isNew() ? 'انرسل للأدمن ✓ — يطلع بالموقع بعد الموافقة' : 'انحفظ وانرسل للأدمن ✓ — يطلع بعد الموافقة')
                : (body_isNew() ? 'انرفع التصميم وصار بالموقع ✓' : 'انحفظ التعديل ✓'));
            loadList().then(function () { S.view = r.pending ? 'pending' : 'list'; S.highlight = r.design.id; render(); });
        }).catch(function (e) {
            S.busy = false; S.status = '';
            toast((e && e.message) || 'تعذّر الحفظ.', true);
            renderStatus();
        });
        var wasNew = !S.editingId;
        function body_isNew() { return wasNew; }
    }

    function resetNew(kind) {
        if (S.img && S.img.src && /^blob:/.test(S.img.src)) URL.revokeObjectURL(S.img.src);
        S.kind = kind || S.kind; S.name = ''; S.editingId = null; S.img = null; S.original = null; S.layout = null;
        S.opt = { text: true, detail: true };
        S.colors = { textColor: S.kind === 'elim' ? '#ffe8a8' : '#ffffff', detailColor: '#ffffff', avatarBg: '#111216' };
        S.effects = { glow: false, glowColor: '#ffd166', shine: false, butterflies: false };
        S.sound = null; S.audio = null; S.highlight = null;
    }

    function editDesign(d) {
        // فيه تعديل ينتظر الموافقة؟ نكمل عليه هو (المصمّم يكمل تعديله، والأدمن
        // يراجعه — وحفظ الأدمن ينشره على طول).
        if (d.pending) d = Object.assign({}, d.pending, { id: d.id });
        S.codes = null;
        resetNew(d.kind);
        S.editingId = d.id; S.name = d.nameAr;
        var L = d.layout || {};
        S.colors.textColor = L.textColor || S.colors.textColor;
        S.colors.detailColor = L.detailColor || S.colors.detailColor;
        S.colors.avatarBg = L.avatarBg || S.colors.avatarBg;
        S.effects = { glow: Boolean(d.effects && d.effects.glow), glowColor: (d.effects && d.effects.glow) || '#ffd166', shine: Boolean(d.effects && d.effects.shine), butterflies: Boolean(d.effects && d.effects.butterflies) };
        if (d.soundUrl) S.sound = { blob: null, src: d.soundUrl, remoteUrl: d.soundUrl, seconds: null };
        S.status = 'أحمّل التصميم…'; S.view = 'new'; render();
        loadRemoteImage(d.imageUrl, d.width, d.height, function () {
            var def = defaultLayout(d.kind, d.width, d.height);
            S.layout = {};
            BOXES[d.kind].forEach(function (b) { S.layout[b.k] = L[b.k] || def[b.k]; });
            if (d.kind === 'elim') S.opt.text = Boolean(L.text);
            if (d.kind === 'win') S.opt.detail = Boolean(L.detail);
            S.status = '';
            render();
        });
    }

    function removeDesign(d) {
        if (!window.confirm('تحذف «' + d.nameAr + '» نهائياً؟')) return;
        if (S.codes && S.codes.id === d.id) S.codes = null;
        api('/api/admin/designs/delete', { id: d.id }).then(function (r) {
            if (!r || !r.success) { toast(err(r), true); return; }
            toast('انحذف ✓');
            if (S.editingId === d.id) resetNew();
            loadList().then(render);
        });
    }

    function isPending(d) { return d.status !== 'approved' || Boolean(d.pending); }

    function review(d, ok) {
        var note = '';
        if (!ok) {
            note = window.prompt('سبب الرفض (يطلع للمصمّم — اختياري):', '');
            if (note === null) return;
        }
        api('/api/admin/designs/' + (ok ? 'approve' : 'reject'), { id: d.id, note: note }).then(function (r) {
            if (!r || !r.success) { toast(err(r), true); return; }
            toast(ok ? 'انتشر ✓ — صار بالموقع' : 'انرفض ✓');
            loadList().then(render);
        });
    }

    function openCodes(d) {
        if (S.codes && S.codes.id === d.id) { S.codes = null; render(); return; }
        S.codes = { id: d.id, list: null, out: [], busy: false };
        render();
        loadCodes();
    }
    function loadCodes() {
        var c = S.codes;
        if (!c) return;
        api('/api/admin/designs/codes?id=' + encodeURIComponent(c.id)).then(function (r) {
            if (S.codes !== c) return;
            if (!r || !r.success) { toast(err(r), true); c.list = []; } else c.list = r.codes || [];
            render();
        });
    }
    function generateCodes(count, note) {
        var c = S.codes;
        if (!c || c.busy) return;
        c.busy = true; render();
        api('/api/admin/designs/codes', { id: c.id, count: count, note: note }).then(function (r) {
            c.busy = false;
            if (!r || !r.success) { toast(err(r), true); render(); return; }
            c.out = r.codes || [];
            toast('انولّد ' + c.out.length + ' كود ✓');
            loadCodes();
        });
    }

    function loadList() {
        return api('/api/admin/designs').then(function (r) {
            if (!r || !r.success) return r;
            S.designs = r.designs || [];
            S.isAdmin = Boolean(r.isAdmin);
            S.configured = r.uploadsConfigured !== false;
            return r;
        });
    }

    /* ------------------------------------------------------------------
     * برومتات Grok
     * ------------------------------------------------------------------ */
    var BG_LINE = 'Put the whole design on a perfectly flat, solid pure green background (#00FF00) with no gradient, no texture, no shadow and no glow on the background. Do not use that green anywhere inside the design (if the design must be green, use pure magenta #FF00FF as the background instead).';
    function prompts(kind) {
        var r = KINDS[kind].rec, list = [];
        if (kind === 'elim') {
            list.push(['تصميم بطاقة إقصاء جديدة', 'Design a horizontal "elimination card" overlay for a live-stream game. Exact size ' + r.w + 'x' + r.h + ' px, landscape.\n' +
                'Layout: two large EMPTY circular photo frames with ornate rims, the same size (about 330 px diameter each), vertically centered around 42% of the height: one on the right side (the player who eliminated) and one on the left side (the eliminated player).\n' +
                'Top center: the Arabic title «عملية إقصاء» in a bold decorative style.\n' +
                'Bottom center: a wide EMPTY banner/plate about 680x110 px for a sentence — leave it completely empty, no text.\n' +
                'STYLE: [اكتب الستايل هنا — مثال: luxurious gold and royal blue, crystal details, glowing edges].\n' +
                'Sharp clean edges, high detail, symmetric, nothing touching the image edges (keep at least 40 px margin).\n' +
                'Fill the inside of BOTH circles with the same flat pure green #00FF00 so they can be cut out.\n' + BG_LINE,
                'الصق البرومت بـGrok (توليد صورة). بعدها ارفع الصورة هنا واضغط «فرّغ الخلفية» — الدوائر تتفرّغ معها.']);
        } else if (kind === 'win') {
            list.push(['تصميم بطاقة فوز جديدة', 'Design a vertical "winner card" for a live-stream game. Exact size ' + r.w + 'x' + r.h + ' px, portrait.\n' +
                'Layout from top to bottom: a short decorative title «فوز» at the very top; one large EMPTY circular photo frame with an ornate rim/crown, about 460 px diameter, centered around 38% of the height; under it an EMPTY horizontal name banner about 600x95 px around 63% of the height (no text); under that a larger EMPTY panel about 650x200 px around 82% of the height for points (no text).\n' +
                'STYLE: [اكتب الستايل هنا — مثال: champion trophy theme, gold and deep purple, sparkles].\n' +
                'Sharp clean edges, high detail, centered, nothing touching the image edges (keep at least 40 px margin).\n' +
                'Fill the inside of the circle with the same flat pure green #00FF00 so it can be cut out.\n' + BG_LINE,
                'الصق البرومت بـGrok (توليد صورة). بعدها ارفع الصورة هنا واضغط «فرّغ الخلفية».']);
        } else {
            list.push(['تصميم إطار جديد', 'Design a horizontal player name-plate frame for a live-stream game lobby. Exact canvas ' + r.w + 'x' + r.h + ' px.\n' +
                'The frame itself is a wide band about 1450x480 px, centered vertically on the canvas. On the LEFT side of the band: an EMPTY circular photo ring about 330 px diameter. To its right: a long EMPTY rounded name plate about 880x160 px, vertically centered with the ring (no text, no letters).\n' +
                'Decorations (wings, crown, gems, flames…) may extend a little above and below the band but must stay inside the canvas.\n' +
                'STYLE: [اكتب الستايل هنا — مثال: royal emerald and gold, ornate filigree].\n' +
                'Sharp clean edges, high detail. Fill the inside of the circle with the same flat pure green #00FF00 so it can be cut out.\n' + BG_LINE,
                'الصق البرومت بـGrok. الصورة بتطلع بخلفية خضراء — ارفعها هنا واضغط «فرّغ الخلفية»، وبعدها ظبّط «حدود الإطار».']);
        }
        list.push(['تفريغ: خلّ Grok يحط خلفية خضراء لتصميم جاهز', 'Keep this design exactly the same — same shapes, colors, details, text and size. Only replace the background' + (kind === 'frame' ? ' and the inside of the photo circle' : kind === 'elim' ? ' and the inside of both photo circles' : ' and the inside of the photo circle') + ' with a perfectly flat solid pure green #00FF00. No shadows or glow on the green area. Do not change anything else.',
            'لصورة عندك أصلاً بخلفية مزحومة: ارفعها لـGrok (تعديل صورة) مع البرومت، وبعدها فرّغها هنا بضغطة.']);
        list.push(['تصحيح المقاس والقص', 'Keep this design exactly the same, but recompose it on a ' + r.w + 'x' + r.h + ' px canvas: centered, every part fully visible (nothing cut off), at least 40 px empty margin on all sides, same flat pure green #00FF00 background.',
            'لو طلع التصميم مقصوص أو بمقاس غلط.']);
        list.push(['نسخة متحركة (فيديو Grok)', 'Animate this ' + (kind === 'frame' ? 'frame' : 'card') + ' subtly for 4 seconds: the rims glow and pulse, small sparkles and light shimmer pass over the metal, gentle particles. Camera completely fixed — no zoom, no pan, no rotation. The circles, banners and their positions must not move or change size. Keep the background flat pure green #00FF00 the whole time.' + (kind !== 'frame' ? ' Add a short punchy sound effect that matches the moment (' + (kind === 'elim' ? 'a dramatic knockout hit' : 'a victory fanfare') + ').' : ''),
            'Grok يطلع فيديو MP4. الصوت تقدر تطلعه منه هنا مباشرة (خطوة الصوت ← «من فيديو»). الحركة نفسها تحتاج تحويل الفيديو لـWebP متحرك مفرّغ قبل الرفع (مثلاً ezgif: video to webp ثم remove background) — أو أرسله لي وأجهّزه.']);
        if (kind !== 'frame') {
            list.push(['صوت فقط (فيديو Grok للصوت)', 'Create a 4-second video of ' + (kind === 'elim' ? 'a dramatic knockout moment: a heavy impact hit, a whoosh, then a short echoing boom' : 'a victory moment: a bright short fanfare with sparkles and a cheering crowd') + '. Loud, clear, punchy sound, no music bed after 4 seconds, no voice.',
                'لو تبي صوت بس: ولّد الفيديو، ونزّله، وبعدها «من فيديو» بخطوة الصوت — يطلع الصوت ويتقص ويتحفظ لحاله.']);
        }
        return list;
    }

    /* ------------------------------------------------------------------
     * الرسم
     * ------------------------------------------------------------------ */
    var refs = {};
    function render() {
        stopAudio();
        app.innerHTML = '';
        refs = {};
        app.appendChild(h('div', null, [
            S.standalone ? h('a', { class: 'btn sm', href: 'profile.html', text: '→ رجوع للبروفايل', style: 'margin-bottom:12px' }) : null,
            h('h1', { text: 'رفع التصاميم' }),
            h('p', { class: 'lead', text: S.isAdmin
                ? 'ارفع إطار أو بطاقة إقصاء أو بطاقة فوز، وجهّزها هنا (تفريغ، مقاسات، أماكن، صوت، مؤثرات). «نشر» يخليها بالموقع على طول، وبعدها تمنحها أو تولّد لها أكواد استرداد من الأدمن. اللي يرفعه أصحاب الصلاحية يوصلك بـ«بانتظار الموافقة».'
                : 'ارفع إطار أو بطاقة إقصاء أو بطاقة فوز، وجهّزها هنا (تفريغ، مقاسات، أماكن، صوت، مؤثرات). اللي ترفعه أو تعدّله يوصل للأدمن، ويطلع بالموقع بعد موافقته. بعد النشر تقدر تولّد أكواد استرداد لتصاميمك من «أكواد».' })
        ]));
        var pendingCount = S.designs.filter(isPending).length;
        app.appendChild(h('div', { class: 'tabs', role: 'tablist' }, [
            h('button', { type: 'button', class: S.view === 'new' ? 'on' : '', text: S.editingId ? 'تعديل تصميم' : 'تصميم جديد', onclick: function () { S.view = 'new'; render(); } }),
            h('button', { type: 'button', class: S.view === 'list' ? 'on' : '', text: 'التصاميم المرفوعة (' + S.designs.length + ')', onclick: function () { S.view = 'list'; render(); } }),
            h('button', { type: 'button', class: S.view === 'pending' ? 'on' : '', text: 'بانتظار الموافقة (' + pendingCount + ')', onclick: function () { S.view = 'pending'; render(); } })
        ]));
        if (!S.configured) app.appendChild(h('div', { class: 'chk warn' }, [h('span', { class: 'i', text: '⚠' }), h('span', { class: 't', text: ERR.uploads_not_configured })]));
        if (S.view === 'list' || S.view === 'pending') { app.appendChild(listView(S.view === 'pending')); return; }

        var left = h('div', { class: 'stack' }, [kindCard(), promptsCard(), imageCard()]);
        if (S.img) {
            if (!S.img.animated) left.appendChild(bgCard());
            if (S.layout) left.appendChild(layoutCard());
            if (KINDS[S.kind].sound) left.appendChild(soundCard());
            left.appendChild(effectsCard());
        }
        var right = h('div', { class: 'stack sticky' }, [previewCard()]);
        app.appendChild(h('div', { class: 'cols' }, [left, right]));
        app.appendChild(saveBar());
        renderPreview();
    }

    function kindCard() {
        return h('section', { class: 'card' }, [
            h('h2', null, [h('span', { class: 'n', text: '1' }), 'النوع والاسم']),
            S.editingId ? h('p', { class: 'hint', text: 'تعدّل «' + S.name + '» — النوع ما يتغير بعد النشر.' }) :
                h('div', { class: 'kinds' }, Object.keys(KINDS).map(function (k) {
                    var K = KINDS[k];
                    return h('button', { type: 'button', class: S.kind === k ? 'on' : '', onclick: function () {
                        if (S.kind === k) return;
                        var keepImg = S.img;
                        S.kind = k;
                        S.colors.textColor = k === 'elim' ? '#ffe8a8' : '#ffffff';
                        if (keepImg) { S.layout = defaultLayout(k, keepImg.w, keepImg.h); autoDetect(true); }
                        render();
                    } }, [h('span', { class: 'ic', text: K.icon }), K.label, h('small', { text: K.sub })]);
                })),
            row('اسم التصميم', 'يطلع بالأدمن والبروفايل', [(function () {
                var i = h('input', { type: 'text', maxlength: '60', placeholder: 'مثال: التنين الذهبي', value: S.name, style: 'width:220px;max-width:100%' });
                i.addEventListener('input', function () { S.name = i.value; });
                return i;
            }())])
        ]);
    }

    function promptsCard() {
        var r = KINDS[S.kind].rec;
        var sizes = S.kind === 'elim' ? [['الصورة', r.w + '×' + r.h, 'أفقية. أغلب البطاقات الحالية 1642×958.'], ['الدائرتين', '≈ 330×330', 'نفس الحجم، يمين = اللي أقصى'], ['شريط الجملة', '≈ 680×110', 'تحت بالنص']]
            : S.kind === 'win' ? [['الصورة', r.w + '×' + r.h, 'طولية 2:3 مثل البطاقات الحالية.'], ['الدائرة', '≈ 460×460', 'فوق بالنص'], ['شريط الاسم', '≈ 600×95', ''], ['كرت النقاط', '≈ 650×200', 'اختياري']]
            : [['اللوحة', r.w + '×' + r.h, 'الإطار نفسه شريط بالنص'], ['شريط الإطار', '≈ 1450×480', 'نسبة 3:1 تقريباً — مثل بطاقة اللوبي'], ['الدائرة', '≈ 330×330', 'يسار الشريط'], ['لوح الاسم', '≈ 880×160', 'يمين الدائرة']];
        return h('details', { class: 'card', open: S.img ? null : true }, [
            h('summary', null, [h('span', null, ['📐 المقاسات المناسبة وبرومتات Grok'])]),
            h('div', { class: 'sizes' }, sizes.map(function (s) { return h('div', null, [h('small', { text: s[0] }), h('b', { text: s[1] }), s[2] ? h('small', { text: s[2] }) : null]); })),
            h('p', { class: 'hint', text: 'الصيغ: PNG أو WebP (ثابتة أو متحركة) أو GIF أو JPG، لين 15MB. الأفضل WebP مفرّغ تحت 3MB عشان يطلع بسرعة على الجوالات وبالبث. الخلفية الخضراء الصافية تتفرّغ هنا بضغطة.' })
        ].concat(prompts(S.kind).map(function (p) {
            return h('div', { class: 'prompt' }, [
                h('div', { class: 'hdr' }, [h('b', { text: p[0] }), h('button', { type: 'button', class: 'btn sm', text: 'نسخ', onclick: function () { copyText(p[1]); } })]),
                h('pre', { text: p[1] }),
                h('small', { text: p[2] })
            ]);
        })));
    }

    function imageCard() {
        var input = h('input', { type: 'file', accept: 'image/png,image/webp,image/gif,image/jpeg', style: 'display:none' });
        input.addEventListener('change', function () { loadImageFile(input.files[0]); input.value = ''; });
        var drop = h('div', { class: 'drop', role: 'button', tabindex: '0', onclick: function () { input.click(); } }, [
            h('span', { style: 'font-size:28px', text: '⬆️' }),
            h('b', { text: S.img ? 'بدّل الصورة' : 'اختر صورة التصميم' }),
            h('span', { class: 'hint', text: 'أو اسحبها وأفلتها هنا' })
        ]);
        ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
        ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
        drop.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files[0]) loadImageFile(e.dataTransfer.files[0]); });
        var kids = [h('h2', null, [h('span', { class: 'n', text: '2' }), 'الصورة وفحص المقاسات']), drop, input];
        if (S.img) {
            var rec = KINDS[S.kind].rec;
            kids.push(h('div', { class: 'checks' }, checks().map(function (c) {
                var icon = { ok: '✓', warn: '!', bad: '✕', info: 'i' }[c[0]];
                return h('div', { class: 'chk ' + c[0] }, [h('span', { class: 'i', text: icon }), h('span', { class: 't' }, [c[1], c[2] ? h('small', { text: c[2] }) : null])]);
            })));
            var tools = [];
            if (!S.img.animated && (S.img.w > rec.w * 1.15 || S.img.h > rec.h * 1.15)) tools.push(h('button', { type: 'button', class: 'btn sm', text: 'صغّر للمقاس المقترح', onclick: resizeToRec }));
            if (S.original) tools.push(h('button', { type: 'button', class: 'btn sm danger', text: 'رجّع الصورة الأصلية', onclick: restoreOriginal }));
            if (tools.length) kids.push(h('div', { class: 'btns' }, tools));
        }
        return h('section', { class: 'card' }, kids);
    }

    function bgCard() {
        return h('section', { class: 'card' }, [
            h('h2', null, [h('span', { class: 'n', text: '3' }), 'تفريغ الخلفية']),
            h('p', { class: 'hint', text: 'لون الخلفية ينقرأ تلقائياً من أطراف الصورة. تقدر تختار لون ثاني، أو تضغط «التقط من الصورة» وبعدها تلمس الخلفية بالمعاينة تحت.' }),
            row('لون الخلفية', S.bg.color, [
                h('span', { class: 'swatch', style: 'background:' + S.bg.color }),
                colorInput(S.bg.color, function (v) { S.bg.color = v; }),
                h('button', { type: 'button', class: 'btn sm' + (S.bg.picking ? ' primary' : ''), text: S.bg.picking ? 'المس الخلفية…' : 'التقط من الصورة', onclick: function () { S.bg.picking = !S.bg.picking; render(); } })
            ]),
            row('الحساسية', 'أعلى = يشيل ألوان أقرب للخلفية', [(function () {
                var out = h('b', { text: String(S.bg.tol), style: 'min-width:28px;text-align:center' });
                var r = h('input', { type: 'range', min: '5', max: '160', value: String(S.bg.tol) });
                r.addEventListener('input', function () { S.bg.tol = Number(r.value); out.textContent = r.value; });
                return h('span', { class: 'ctl' }, [r, out]);
            }())]),
            row('طريقة التفريغ', S.bg.mode === 'edges' ? 'من الأطراف: ما يلمس نفس اللون داخل التصميم' : 'كل مكان فيه هاللون (يفرّغ الدوائر الخضراء بعد)', [
                pills([['edges', 'من الأطراف'], ['all', 'كل اللون']], S.bg.mode, function (v) { S.bg.mode = v; render(); })
            ]),
            row('نعومة الحواف', 'يشيل الأثر الأخضر حول التصميم', [toggle(S.bg.soft, function (v) { S.bg.soft = v; })]),
            h('div', { class: 'btns' }, [
                h('button', { type: 'button', class: 'btn primary', text: 'فرّغ الخلفية', onclick: removeBackground }),
                S.layout ? h('button', { type: 'button', class: 'btn', text: 'فرّغ داخل الدوائر', onclick: clearHoles }) : null,
                S.original ? h('button', { type: 'button', class: 'btn danger', text: 'رجوع للأصل', onclick: restoreOriginal }) : null
            ])
        ]);
    }

    function layoutCard() {
        var stage = h('div', { class: 'stage checker' + (S.bg.picking ? ' pick' : '') });
        var img = h('img', { src: S.img.src, alt: '' });
        stage.appendChild(img);
        if (S.bg.picking) img.addEventListener('click', function (e) { pickColorAt(e, img); });
        refs.boxes = {};
        if (!S.bg.picking) {
            BOXES[S.kind].forEach(function (def) {
                if (def.optional && !S.opt[def.k]) return;
                var el = h('div', { class: 'bx' + (def.circle ? ' circle' : '') + (def.band ? ' band' : ''), style: '--c:' + def.c });
                el.appendChild(h('span', { class: 'tag', text: def.label }));
                (def.band ? ['n', 's'] : ['nw', 'ne', 'sw', 'se']).forEach(function (hd) {
                    var handle = h('i', { class: 'hd ' + hd });
                    handle.addEventListener('pointerdown', function (e) { startDrag(e, def, hd, stage); });
                    el.appendChild(handle);
                });
                el.addEventListener('pointerdown', function (e) { if (e.target === el) startDrag(e, def, 'move', stage); });
                stage.appendChild(el);
                refs.boxes[def.k] = el;
                placeBox(def.k);
            });
        }
        var opts = BOXES[S.kind].filter(function (b) { return b.optional; }).map(function (b) {
            return row(b.label, b.optional, [toggle(S.opt[b.k], function (v) { S.opt[b.k] = v; render(); })]);
        });
        var colorRows = [row(S.kind === 'frame' ? 'لون الاسم' : 'لون النص', null, [colorInput(S.colors.textColor, function (v) { S.colors.textColor = v; schedulePreview(); })])];
        if (S.kind === 'win' && S.opt.detail) colorRows.push(row('لون النقاط', null, [colorInput(S.colors.detailColor, function (v) { S.colors.detailColor = v; schedulePreview(); })]));
        if (S.kind !== 'frame') colorRows.push(row('خلفية الصورة', 'تطلع لو اللاعب بدون صورة', [colorInput(S.colors.avatarBg, function (v) { S.colors.avatarBg = v; schedulePreview(); })]));
        return h('section', { class: 'card' }, [
            h('h2', null, [h('span', { class: 'n', text: S.img.animated ? '3' : '4' }), 'أماكن الصور والاسم']),
            h('p', { class: 'hint', text: 'اسحب كل مربع لمكانه، وكبّره أو صغّره من النقاط البيضاء. الدوائر: صورة اللاعب تنحط ورا التصميم بالضبط داخلها.' + (S.kind === 'frame' ? ' «حدود الإطار» = الشريط اللي يبان باللوبي (فوق وتحت).' : '') }),
            h('div', { class: 'legend' }, BOXES[S.kind].filter(function (b) { return !b.optional || S.opt[b.k]; }).map(function (b) { return h('span', null, [h('i', { style: 'background:' + b.c }), b.label]); })),
            stage,
            h('div', { class: 'btns' }, [
                h('button', { type: 'button', class: 'btn sm', text: '🎯 اكتشف الدوائر تلقائياً', onclick: function () { if (autoDetect(false)) render(); } }),
                h('button', { type: 'button', class: 'btn sm', text: 'رجّع الأماكن الافتراضية', onclick: function () { S.layout = defaultLayout(S.kind, S.img.w, S.img.h); render(); } })
            ])
        ].concat(opts, colorRows));
    }

    function placeBox(k) {
        var el = refs.boxes && refs.boxes[k], b = S.layout[k];
        if (!el || !b) return;
        el.style.left = (b.x / S.img.w * 100) + '%';
        el.style.top = (b.y / S.img.h * 100) + '%';
        el.style.width = (b.w / S.img.w * 100) + '%';
        el.style.height = (b.h / S.img.h * 100) + '%';
    }

    function startDrag(e, def, mode, stage) {
        e.preventDefault(); e.stopPropagation();
        var rect = stage.getBoundingClientRect(), sc = S.img.w / rect.width, sy = S.img.h / rect.height;
        var x0 = e.clientX, y0 = e.clientY, b0 = Object.assign({}, S.layout[def.k]), W = S.img.w, H = S.img.h;
        var target = e.currentTarget;
        try { target.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
        function move(ev) {
            var dx = (ev.clientX - x0) * sc, dy = (ev.clientY - y0) * sy, b = Object.assign({}, b0), min = Math.max(12, W * 0.02);
            if (mode === 'move') {
                b.x = def.band ? 0 : clamp(b0.x + dx, -b0.w * 0.1, W - b0.w * 0.9);
                b.y = clamp(b0.y + dy, -b0.h * 0.1, H - b0.h * 0.9);
            } else if (def.band) {
                if (mode === 'n') { b.y = clamp(b0.y + dy, 0, b0.y + b0.h - min); b.h = b0.y + b0.h - b.y; }
                else { b.h = clamp(b0.h + dy, min, H - b0.y); }
            } else {
                var west = mode.indexOf('w') >= 0, north = mode.indexOf('n') >= 0;
                var nw = clamp(b0.w + (west ? -dx : dx), min, W * 1.1), nh = clamp(b0.h + (north ? -dy : dy), min, H * 1.1);
                if (def.circle) { var s = Math.max(nw, nh * (b0.w / b0.h)); nw = s; nh = s * (b0.h / b0.w); }
                b.w = nw; b.h = nh;
                b.x = west ? b0.x + b0.w - nw : b0.x;
                b.y = north ? b0.y + b0.h - nh : b0.y;
            }
            if (def.band) { b.x = 0; b.w = W; }
            S.layout[def.k] = b;
            placeBox(def.k);
            schedulePreview();
        }
        function up() {
            target.removeEventListener('pointermove', move);
            target.removeEventListener('pointerup', up);
            target.removeEventListener('pointercancel', up);
        }
        target.addEventListener('pointermove', move);
        target.addEventListener('pointerup', up);
        target.addEventListener('pointercancel', up);
    }

    function soundCard() {
        var kids = [h('h2', null, [h('span', { class: 'n', text: '★' }), 'الصوت']),
            h('p', { class: 'hint', text: 'يشتغل مرة وحدة لما تطلع البطاقة. ارفع ملف صوت، أو فيديو (مثلاً من Grok) ونطلع صوته مباشرة. الأفضل 2–5 ثواني.' })];
        var audioIn = h('input', { type: 'file', accept: 'audio/*', style: 'display:none' });
        var videoIn = h('input', { type: 'file', accept: 'video/*', style: 'display:none' });
        audioIn.addEventListener('change', function () { loadAudioFile(audioIn.files[0], false); audioIn.value = ''; });
        videoIn.addEventListener('change', function () { loadAudioFile(videoIn.files[0], true); videoIn.value = ''; });
        kids.push(audioIn, videoIn, h('div', { class: 'btns' }, [
            h('button', { type: 'button', class: 'btn', text: '🎵 ملف صوت', onclick: function () { audioIn.click(); } }),
            h('button', { type: 'button', class: 'btn', text: '🎬 من فيديو', onclick: function () { videoIn.click(); } })
        ]));
        if (S.audio) kids.push(trimmer());
        if (S.sound && !S.audio) {
            var au = h('audio', { controls: true, src: S.sound.src, preload: 'auto', style: 'width:100%' });
            kids.push(h('div', { class: 'chk ok' }, [h('span', { class: 'i', text: '✓' }), h('span', { class: 't' }, ['صوت البطاقة جاهز' + (S.sound.seconds ? ' (' + S.sound.seconds.toFixed(1) + ' ث)' : ''), h('small', { text: S.sound.blob ? 'ينرفع مع الحفظ.' : 'محفوظ.' })])]), au,
                h('div', { class: 'btns' }, [h('button', { type: 'button', class: 'btn sm danger', text: 'شيل الصوت', onclick: function () { S.sound = null; render(); } })]));
        }
        return h('section', { class: 'card' }, kids);
    }

    function trimmer() {
        var a = S.audio, D = a.buffer.duration;
        var canvas = h('canvas'), sel = h('div', { class: 'sel' }), ph = h('div', { class: 'ph' });
        var wave = h('div', { class: 'wave' }, [canvas, sel, ph]);
        function upd() {
            sel.style.left = (a.start / D * 100) + '%';
            sel.style.width = ((a.end - a.start) / D * 100) + '%';
            info.textContent = 'من ' + a.start.toFixed(2) + ' لين ' + a.end.toFixed(2) + ' ث — المدة ' + (a.end - a.start).toFixed(2) + ' ث (الحد ' + MAX_SOUND_SEC + ')';
        }
        var info = h('div', { class: 'hint' });
        function slider(label, key) {
            var r = h('input', { type: 'range', min: '0', max: String(D), step: '0.01', value: String(a[key]), class: 'grow', style: 'width:100%' });
            r.addEventListener('input', function () {
                var v = Number(r.value);
                if (key === 'start') { a.start = clamp(v, 0, a.end - 0.2); if (a.end - a.start > MAX_SOUND_SEC) a.end = a.start + MAX_SOUND_SEC; }
                else { a.end = clamp(v, a.start + 0.2, Math.min(D, a.start + MAX_SOUND_SEC)); }
                r.value = String(a[key]);
                upd();
            });
            return row(label, null, [r]);
        }
        setTimeout(function () { drawWave(canvas, a.buffer); upd(); }, 0);
        return h('div', { style: 'display:flex;flex-direction:column;gap:10px' }, [
            h('div', { class: 'hint', text: '«' + a.name + '» — ' + D.toFixed(1) + ' ث' }),
            wave, info,
            slider('البداية', 'start'), slider('النهاية', 'end'),
            row('خفوت بالنهاية', 'ينزل الصوت آخر نص ثانية', [toggle(a.fade, function (v) { a.fade = v; })]),
            row('توحيد الارتفاع', 'يرفع الصوت لمستوى واضح', [toggle(a.normalize, function (v) { a.normalize = v; })]),
            h('div', { class: 'btns' }, [
                h('button', { type: 'button', class: 'btn', text: '▶ اسمع المقطع', onclick: function () { playSelection(ph); } }),
                h('button', { type: 'button', class: 'btn', text: '■ وقف', onclick: stopAudio }),
                h('button', { type: 'button', class: 'btn primary', text: 'اعتمد المقطع', onclick: approveSegment }),
                h('button', { type: 'button', class: 'btn danger', text: 'إلغاء', onclick: function () { S.audio = null; render(); } })
            ])
        ]);
    }

    function effectsCard() {
        return h('section', { class: 'card' }, [
            h('h2', null, [h('span', { class: 'n', text: '✨' }), 'المؤثرات']),
            h('p', { class: 'hint', text: 'تشتغل فوق التصميم بكل الألعاب. شوف المعاينة قبل النشر.' }),
            row('توهج', 'هالة ملونة حول شكل التصميم تتنفس', [
                S.effects.glow ? colorInput(S.effects.glowColor, function (v) { S.effects.glowColor = v; schedulePreview(); }) : null,
                toggle(S.effects.glow, function (v) { S.effects.glow = v; render(); })
            ]),
            row('لمعة', 'ضوء يمر على التصميم', [toggle(S.effects.shine, function (v) { S.effects.shine = v; schedulePreview(); })]),
            row('فراشات', 'فراشات تطير حول ' + (S.kind === 'frame' ? 'الإطار' : 'البطاقة'), [toggle(S.effects.butterflies, function (v) { S.effects.butterflies = v; schedulePreview(); })])
        ]);
    }

    function previewCard() {
        refs.preview = h('div', { class: 'preview' });
        var kids = [
            h('h2', null, [h('span', { class: 'n', text: '👁' }), 'المعاينة (نفس شكلها بالألعاب)']),
            row('الشاشة', null, [pills([['phone', 'جوال'], ['stream', 'شاشة البث']], S.previewMode, function (v) { S.previewMode = v; render(); })]),
            refs.preview,
            h('div', { class: 'btns' }, [
                h('button', { type: 'button', class: 'btn sm', text: '↻ أعد الظهور', onclick: renderPreview }),
                KINDS[S.kind].sound && S.sound ? h('button', { type: 'button', class: 'btn sm', text: '🔊 شغّل الصوت', onclick: function () { stopAudio(); _player = new Audio(S.sound.src); _player.play().catch(function () {}); } }) : null
            ])
        ];
        return h('section', { class: 'card' }, kids);
    }

    var _pv = null;
    function schedulePreview() { clearTimeout(_pv); _pv = setTimeout(renderPreview, 120); }
    function renderPreview() {
        var box = refs.preview;
        if (!box) return;
        box.innerHTML = '';
        if (!S.img || !S.layout) { box.appendChild(h('div', { class: 'hint', text: 'ارفع صورة عشان تشوف المعاينة.' })); return; }
        var tpl = buildTemplate(S.img.src, S.sound ? S.sound.src : null);
        var html = '', note = '';
        var phone = S.previewMode === 'phone';
        if (S.kind === 'elim') {
            var actor = { id: 'pv-a', name: 'أيمن', avatarUrl: AV1, elimCard: { cardKey: 'up-preview', tpl: tpl } };
            var target = { id: 'pv-b', name: 'سارة', avatarUrl: AV2 };
            html = AGP.elimCard && AGP.elimCard.canShow(actor) ? AGP.elimCard.renderHtml(actor, target) : '';
            box.appendChild(frameFor(html, phone ? 300 : 560, phone));
            note = phone ? 'بالجوال البطاقة تاخذ عرض الشاشة تقريباً.' : 'بشاشة البث تطلع بالنص فوق اللعبة.';
        } else if (S.kind === 'win') {
            var winner = { id: 'pv-w', name: 'أيمن', avatarUrl: AV1, winCard: { cardKey: 'up-preview', tpl: tpl } };
            html = AGP.winCard && AGP.winCard.canShow(winner) ? AGP.winCard.renderHtml(winner, ['المركز الأول', '+14 نقطة', 'روليت الإقصاء'], { silent: true }) : '';
            box.appendChild(frameFor(html, phone ? 170 : 240, phone, true));
            note = 'بطاقات الفوز تنعرض أكبر بـ1.5 من مكانها بكل الألعاب (نفس الحاصل هنا).';
        } else {
            var pl = { id: 'pv-f', name: 'أيمن الأول', avatarUrl: AV1, frame: { imageFilename: S.img.src, tpl: tpl } };
            var PC = AGP.playerCard;
            if (PC) {
                var lobby = h('div', { class: 'slot', style: 'flex-direction:column;align-items:center;gap:8px' });
                lobby.innerHTML = PC.renderHtml(pl, { showFrame: true });
                var full = h('div', { class: 'slot' });
                full.innerHTML = PC.renderHtml(pl, { showFrame: true, fullFrame: true });
                var wrap = phone ? h('div', { class: 'phone' }) : h('div', { style: 'display:flex;flex-direction:column;align-items:center;gap:12px;width:100%' });
                wrap.appendChild(h('div', { class: 'lbl2', text: 'باللوبي (نفس حجم بطاقات اللاعبين)' }));
                wrap.appendChild(lobby);
                wrap.appendChild(h('div', { class: 'lbl2', text: 'كامل (الدخولية والبروفايل)' }));
                wrap.appendChild(full);
                box.appendChild(wrap);
            }
            note = 'كل بطاقات اللوبي بنفس الحجم — الإطار يتقص على «حدود الإطار».';
        }
        if (note) box.appendChild(h('div', { class: 'lbl2', text: note }));
    }
    function frameFor(html, width, phone, padded) {
        var slot = h('div', { class: 'slot' });
        var inner = h('div', { style: 'width:' + width + 'px;max-width:' + (padded ? '62%' : '100%') + ';' + (padded ? 'margin:40px 0;' : '') });
        inner.innerHTML = html || '<div class="hint">ما قدرت أرسم المعاينة.</div>';
        slot.appendChild(inner);
        if (!phone) return slot;
        var ph = h('div', { class: 'phone' }, [slot]);
        return ph;
    }

    function saveBar() {
        refs.status = h('div', { class: 'st' });
        refs.save = h('button', { type: 'button', class: 'btn primary', text: S.isAdmin ? (S.editingId ? 'حفظ التعديل' : 'نشر التصميم') : (S.editingId ? 'إرسال التعديل للموافقة' : 'إرسال للموافقة'), onclick: save });
        var bar = h('div', { class: 'savebar' }, [h('div', { class: 'in' }, [
            refs.status,
            h('div', { class: 'btns' }, [
                S.editingId || S.img ? h('button', { type: 'button', class: 'btn', text: S.editingId ? 'إلغاء التعديل' : 'ابدأ من جديد', onclick: function () { resetNew(); render(); } }) : null,
                refs.save
            ])
        ])]);
        renderStatus();
        return bar;
    }
    function renderStatus() {
        if (refs.status) refs.status.textContent = S.status || (S.img ? (S.editingId ? 'تعديل «' + S.name + '»' : (S.isAdmin ? 'جاهز للنشر — راجع المعاينة' : 'جاهز — راجع المعاينة وأرسله للأدمن')) : 'ابدأ باختيار النوع ورفع الصورة');
        if (refs.save) refs.save.disabled = S.busy || !S.img;
    }

    var STATUS = {
        approved: { t: 'منشور', c: '#7ee0a6', bg: '#16221b' },
        pending: { t: 'بانتظار الموافقة', c: '#f5c26b', bg: '#2a2214' },
        rejected: { t: 'مرفوض', c: '#f08aa0', bg: '#2a141a' }
    };
    function statusPill(d) {
        var st = STATUS[d.status] || STATUS.approved;
        var out = [h('span', { class: 'pill', style: 'color:' + st.c + ';background:' + st.bg, text: st.t })];
        if (d.pending) out.push(h('span', { class: 'pill', style: 'color:#f5c26b;background:#2a2214', text: 'تعديل بانتظار الموافقة' }));
        return h('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;margin-top:6px' }, out);
    }

    function codesPanel(d) {
        var c = S.codes;
        var count = h('input', { type: 'number', min: '1', max: '500', value: '10', style: 'width:90px' });
        var note = h('input', { type: 'text', maxlength: '120', placeholder: 'ملاحظة (اختياري)', style: 'flex:1;min-width:140px' });
        var kids = [
            h('div', { class: 'row' }, [
                h('span', { class: 'lbl', text: 'توليد أكواد' }),
                h('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end' }, [
                    note, count,
                    h('button', { type: 'button', class: 'btn sm primary', disabled: c.busy ? 'disabled' : null, text: c.busy ? '…' : 'ولّد', onclick: function () { generateCodes(Number(count.value), note.value); } })
                ])
            ])
        ];
        if (c.out.length) {
            kids.push(h('div', { class: 'row' }, [
                h('span', { class: 'lbl', text: 'الأكواد الجديدة (' + c.out.length + ')' }),
                h('button', { type: 'button', class: 'btn sm', text: 'نسخ الكل', onclick: function () { copyText(c.out.join('\n')); } })
            ]));
            kids.push(h('textarea', { readonly: 'readonly', rows: String(Math.min(8, c.out.length)), style: 'width:100%;direction:ltr;font-family:monospace', text: c.out.join('\n') }));
        }
        if (!c.list) kids.push(h('div', { class: 'meta', text: 'أحمّل الأكواد…' }));
        else {
            var free = c.list.filter(function (x) { return !x.redeemedAt && !x.burnedAt; });
            kids.push(h('div', { class: 'row' }, [
                h('span', { class: 'lbl', text: 'كل الأكواد: ' + c.list.length + ' · استُخدم ' + c.list.filter(function (x) { return x.redeemedAt; }).length + ' · متاح ' + free.length }),
                free.length ? h('button', { type: 'button', class: 'btn sm', text: 'نسخ المتاح', onclick: function () { copyText(free.map(function (x) { return x.code; }).join('\n')); } }) : null
            ]));
        }
        return h('div', { style: 'grid-column:1/-1;display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:1px solid var(--line)' }, kids);
    }

    function listView(onlyPending) {
        var rows = onlyPending ? S.designs.filter(isPending) : S.designs;
        if (!rows.length) return h('div', { class: 'empty', text: onlyPending ? 'ما فيه شي ينتظر الموافقة.' : 'ما فيه تصاميم مرفوعة لين الحين.' });
        return h('div', { class: 'items' }, rows.map(function (d) {
            var u = d.usage || {};
            var shown = d.pending || d;
            var meta = [KINDS[d.kind] ? KINDS[d.kind].label : d.kind, shown.width + '×' + shown.height, shown.soundUrl ? 'فيه صوت' : null,
                (shown.effects && (shown.effects.glow || shown.effects.shine || shown.effects.butterflies)) ? 'مؤثرات' : null].filter(Boolean).join(' · ');
            var use = 'يملكه ' + (u.owners || 0) + ' · أكواد ' + (u.codes || 0) + (u.bundles ? ' · باكجات ' + u.bundles : '');
            var who = [d.createdByName ? 'رفعه ' + d.createdByName + (d.mine ? ' (أنت)' : '') : null,
                d.pending && d.patchByName ? 'التعديل من ' + d.patchByName : null].filter(Boolean).join(' · ');
            var approved = d.status === 'approved';
            var canDelete = S.isAdmin ? !(u.owners || u.codes || u.bundles) : !approved;
            var btns = [
                h('button', { type: 'button', class: 'btn sm', text: d.pending ? (S.isAdmin ? 'مراجعة التعديل' : 'تعديل') : 'تعديل', onclick: function () { editDesign(d); } })
            ];
            if (S.isAdmin && isPending(d)) {
                btns.push(h('button', { type: 'button', class: 'btn sm primary', text: d.pending ? 'موافقة على التعديل' : 'موافقة ونشر', onclick: function () { review(d, true); } }));
                btns.push(h('button', { type: 'button', class: 'btn sm danger', text: 'رفض', onclick: function () { review(d, false); } }));
            }
            if (approved && S.isAdmin) {
                btns.push(h('a', { class: 'btn sm', href: 'admin.html#codes', target: '_top', text: 'أكواد' }));
                btns.push(h('a', { class: 'btn sm', href: 'admin.html#' + (d.kind === 'frame' ? 'grant' : d.kind), target: '_top', text: 'منح' }));
            } else if (approved && d.mine) {
                btns.push(h('button', { type: 'button', class: 'btn sm', text: 'أكواد', onclick: function () { openCodes(d); } }));
            }
            if (canDelete) btns.push(h('button', { type: 'button', class: 'btn sm danger', text: 'حذف', onclick: function () { removeDesign(d); } }));
            return h('div', { class: 'item', style: S.highlight === d.id ? 'border-color:var(--accent-2)' : null }, [
                h('div', { class: 'art checker' }, h('img', { src: shown.imageUrl, alt: '', loading: 'lazy' })),
                h('div', null, [
                    h('div', { class: 'name', text: shown.nameAr + (d.pending && d.pending.nameAr !== d.nameAr ? ' (كان: ' + d.nameAr + ')' : '') }),
                    h('div', { class: 'meta', text: meta }),
                    approved ? h('div', { class: 'meta', text: use }) : null,
                    who ? h('div', { class: 'meta', text: who }) : null,
                    statusPill(d),
                    d.reviewNote ? h('div', { class: 'meta', style: 'color:var(--bad)', text: 'ملاحظة الأدمن: ' + d.reviewNote }) : null
                ]),
                h('div', { class: 'btns' }, btns),
                S.codes && S.codes.id === d.id ? codesPanel(d) : null
            ]);
        }));
    }

    /* ------------------------------------------------------------------
     * البداية
     * ------------------------------------------------------------------ */
    function gate(text) { app.innerHTML = ''; app.appendChild(h('div', { class: 'gate', text: text })); }
    if (!A || !A.getToken()) { gate('سجّل دخول أول.'); return; }
    var params = new URLSearchParams(location.search);
    loadList().then(function (r) {
        if (!r || !r.success) { gate(r && r.__httpStatus === 403 ? ERR.forbidden : 'تعذّر التحميل — تأكد إنك داخل بحسابك.'); return; }
        resetNew('elim');
        if (params.get('view') === 'pending') S.view = 'pending';
        // المصمّم يفتحها من بروفايله (برا لوحة الأدمن): رابط يرجعه.
        S.standalone = !params.get('embed');
        render();
    }, function () { gate('تعذّر الاتصال بالسيرفر.'); });
}());

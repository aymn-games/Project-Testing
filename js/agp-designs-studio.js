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
            { k: 'text', label: 'الجملة', c: '#f59e0b', optional: 'نكتب «فلان أقصى فلان» على البطاقة' },
            { k: 'actorName', label: 'اسم اللي أقصى', c: '#fb7185', opt: 'names', optional: 'اسم كل لاعب تحت دائرته (بمكان تحدده)' },
            { k: 'targetName', label: 'اسم اللي انقصى', c: '#7dd3fc', opt: 'names' }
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
    // مفتاح الخيار اللي يطلّع المربع (مربعين ممكن يشتركون بخيار واحد مثل الأسماء).
    function optKey(def) { return def.opt || def.k; }
    function boxOn(def) { return !def.optional && !def.opt ? true : Boolean(S.opt[optKey(def)]); }
    // أسطر كرت النقاط ببطاقة الفوز — مواقعها بالألعاب (renderHtml lines).
    var WIN_LINES = ['النقاط', 'الترتيب', 'اسم اللعبة'];
    var MAX_SOUND_SEC = 12;
    var ERR = {
        forbidden: 'هذي الصفحة للأدمن أو لأصحاب صلاحية «رفع التصاميم».',
        not_approved: 'التصميم لازم ينشر (يوافق عليه الأدمن) قبل الأكواد.',
        nothing_pending: 'ما فيه شي ينتظر الموافقة بهالتصميم.',
        invalid_count: 'العدد لازم يكون من 1 إلى 500.',
        invalid_uses: 'عدد الاستخدامات لازم يكون من 1 إلى 100000.',
        invalid_max_uses: 'عدد الاستخدامات لازم يكون من 1 إلى 100000.',
        too_few_items: 'الباكج يحتاج تصميمين على الأقل.',
        missing_name: 'اكتب اسم.',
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
        opt: { text: true, detail: true, names: false },
        lines: [{ i: 0, on: true }, { i: 1, on: true }, { i: 2, on: true }],
        sel: null,          // المربع المختار للتحريك بالأرقام والأسهم
        lockRound: true,    // الدوائر تبقى دائرة (غير كذا بيضاوي حر)
        history: [],        // نسخ الصورة قبل كل معالجة — «تراجع»
        brush: null,        // محرر التفريغ اليدوي المفتوح
        colors: { textColor: '#ffe8a8', detailColor: '#ffffff', avatarBg: '#111216' },
        effects: { glow: false, glowColor: '#ffd166', shine: false, butterflies: false },
        sound: null,        // {blob, src, remoteUrl, seconds}
        audio: null,        // {buffer, start, end, fade, normalize, name}
        bg: { color: '#00ff00', tol: 60, mode: 'smart', soft: true, specks: true, picking: false },
        previewMode: 'auto', // auto = شاشة اللعبة المناسبة للنوع · lobby/elim/win = شاشة روليت الإقصاء · phone/stream = البطاقة لحالها
        zoom: 1,            // حجم العرض بالألعاب (1–1.5)
        hold: 0,            // مدة بطاقة الإقصاء بالملّي ثانية (0 = تلقائي: طول الحركة)
        vid: null,          // فيديو قبل تحويله لصورة متحركة (loadVideoFile)
        packages: null,     // الباكجات (تبويب «الباكجات»)
        pkg: null,          // باكج جديد قيد الاختيار {name, ids}
        pkgOut: null,       // آخر كود انولّد لباكج {id, code, maxUses}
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

    // كم تظل بطاقة الإقصاء: اللي يحدده المصمّم بالشريط، وإلا طول حركة الصورة
    // (والصورة الثابتة: طول صوتها). الصوت ما يطوّل بطاقة متحركة. حد أعلى 15 ثانية.
    var MAX_CARD_MS = 15000, MIN_HOLD_MS = 3000;
    function autoCardMs() {
        var a = S.img && S.img.animMs ? S.img.animMs : 0;
        var b = S.sound && S.sound.seconds ? S.sound.seconds * 1000 : 0;
        return Math.min(MAX_CARD_MS, Math.round(a > 0 ? a : b));
    }
    function cardMs() { return S.hold > 0 ? Math.min(MAX_CARD_MS, S.hold) : autoCardMs(); }
    function layoutPayload() {
        var L = S.layout, out = { zoom: S.zoom > 1 ? S.zoom : 1 };
        // ثابتة أكيد (فحصنا الملف): السيرفر يقدّمها مضغوطة من Cloudinary.
        if (S.img && !S.img.animated && S.img.sniffed) out.still = true;
        if (S.kind === 'elim') {
            out.actor = round(L.actor); out.target = round(L.target); out.text = S.opt.text ? round(L.text) : null;
            out.actorName = S.opt.names ? round(L.actorName) : null; out.targetName = S.opt.names ? round(L.targetName) : null;
            out.textColor = S.colors.textColor; out.avatarBg = S.colors.avatarBg;
            out.animMs = S.img && S.img.animMs ? Math.round(S.img.animMs) : 0;
            out.holdMs = S.hold > 0 ? Math.min(MAX_CARD_MS, S.hold) : 0;
            out.soundMs = S.sound && S.sound.seconds ? Math.round(S.sound.seconds * 1000) : 0;
        } else if (S.kind === 'win') {
            out.photo = round(L.photo); out.name = round(L.name); out.detail = S.opt.detail ? round(L.detail) : null;
            out.lines = S.lines.filter(function (l) { return l.on; }).map(function (l) { return l.i; });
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
            t.overflowTop = true;
            if (S.zoom > 1) t.zoom = S.zoom;
            return t;
        }
        if (S.kind === 'elim') {
            var e = { image: imageUrl, width: W, height: H, actorHole: L.actor, targetHole: L.target,
                holeBleed: Math.max(4, Math.round(Math.min(L.actor.w, L.target.w) * 0.025)), textColor: gradient(L.textColor), avatarBg: L.avatarBg, up: up };
            if (L.text) e.textBox = L.text;
            if (L.actorName) e.actorNameBox = L.actorName;
            if (L.targetName) e.targetNameBox = L.targetName;
            if (soundUrl) e.sound = soundUrl;
            if (cardMs()) e.durationMs = cardMs();
            if (S.zoom > 1) e.zoom = S.zoom;
            return e;
        }
        var w = { image: imageUrl, width: W, height: H, photoHole: L.photo, holeBleed: Math.max(4, Math.round(L.photo.w * 0.02)),
            nameBox: L.name, detailBox: L.detail || null, textColor: gradient(L.textColor), detailColor: gradient(L.detailColor),
            fallbackBg: L.avatarBg, fallbackColor: mix(L.textColor, '#ffffff', 0.4), up: up };
        if (!L.detail) w.maxLines = 0;
        else if (L.lines.join() !== '0,1,2') w.lineOrder = L.lines;
        if (soundUrl) w.sound = soundUrl;
        if (S.zoom > 1) w.zoom = S.zoom;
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
                text: { x: Math.round(W * 0.3), y: Math.round(H * 0.73), w: Math.round(W * 0.4), h: Math.round(H * 0.1) },
                actorName: { x: Math.round(W * 0.84 - d * 1.1), y: Math.round(H * 0.42 + d * 0.56), w: Math.round(d * 1.2), h: Math.round(d * 0.2) },
                targetName: { x: Math.round(W * 0.16 - d * 0.1), y: Math.round(H * 0.42 + d * 0.56), w: Math.round(d * 1.2), h: Math.round(d * 0.2) }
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

    // مربعات الأسماء تحت دوائر الإقصاء (أول ما ينفعّل الخيار أو تنكتشف الدوائر).
    function namesUnderHoles() {
        var L = S.layout;
        if (!L || S.kind !== 'elim' || !S.img) return;
        [['actor', 'actorName'], ['target', 'targetName']].forEach(function (p) {
            var c = L[p[0]];
            if (!c) return;
            var w = Math.round(c.w * 1.25), hh = Math.round(Math.max(24, c.h * 0.2));
            L[p[1]] = { x: Math.round(c.x + c.w / 2 - w / 2), y: Math.round(Math.min(S.img.h - hh, c.y + c.h + c.h * 0.04)), w: w, h: hh };
        });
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
            if (!S.opt.names) namesUnderHoles();
        } else if (S.kind === 'win') L.photo = holes[0];
        else L.avatar = holes[0];
        if (!silent) toast('حطّيت الدوائر على الفتحات الشفافة ✓');
        return true;
    }

    /* ------------------------------------------------------------------
     * الصورة: التحميل والفحص
     * ------------------------------------------------------------------ */
    // طول حركة الصورة المتحركة بالملّي ثانية (مجموع مدد الإطارات)، و0 للصورة الثابتة.
    // تنحفظ مع التصميم عشان نافذة الإقصاء تظل لين تخلص الحركة.
    function sniffAnimated(buf, type) {
        var b = new Uint8Array(buf), s = function (i, n) { return String.fromCharCode.apply(null, b.subarray(i, i + n)); };
        var u32le = function (i) { return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0; };
        var u32be = function (i) { return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0; };
        var frames = 0, ms = 0;
        if (/gif/.test(type) || s(0, 3) === 'GIF') {
            // Graphic Control Extension: 21 F9 04 <flags> <delay بالسنتي ثانية LE>
            for (var i = 0; i < b.length - 6; i++) {
                if (b[i] === 0x21 && b[i + 1] === 0xF9 && b[i + 2] === 0x04) {
                    var cs = b[i + 4] | (b[i + 5] << 8);
                    frames++; ms += (cs < 2 ? 10 : cs) * 10; i += 7;
                }
            }
            return frames > 1 ? ms : 0;
        }
        if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') {
            for (var j = 12; j + 8 <= b.length;) {
                var id = s(j, 4), size = u32le(j + 4);
                if (id === 'ANMF' && j + 24 <= b.length) { frames++; ms += b[j + 20] | (b[j + 21] << 8) | (b[j + 22] << 16); }
                j += 8 + size + (size & 1);
            }
            return frames > 1 ? Math.max(ms, 100) : 0;
        }
        if (b[0] === 0x89 && s(1, 3) === 'PNG') {
            var anim = false;
            for (var k = 8; k + 8 <= b.length;) {
                var len = u32be(k), cid = s(k + 4, 4);
                if (cid === 'acTL') anim = true;
                if (cid === 'IDAT' && !anim) return 0;
                if (cid === 'fcTL' && k + 34 <= b.length) {
                    var num = (b[k + 28] << 8) | b[k + 29], den = (b[k + 30] << 8) | b[k + 31] || 100;
                    frames++; ms += num * 1000 / den;
                }
                k += 12 + len;
            }
            return anim && frames > 1 ? Math.max(Math.round(ms), 100) : 0;
        }
        return 0;
    }

    function loadImageFile(file, noCompress) {
        if (!file) return;
        if (!/^image\/(png|webp|gif|jpe?g)$/i.test(file.type)) { toast('الصورة لازم تكون PNG أو WebP أو GIF أو JPG.', true); return; }
        if (file.size > 15 * 1024 * 1024) { toast('الصورة أكبر من 15MB — صغّرها أول.', true); return; }
        var reader = new FileReader();
        reader.onload = function () {
            var animated = sniffAnimated(reader.result, file.type);
            // المتحركة (GIF/APNG، أو WebP كبيرة) تنضغط لـWebP متحركة أخف قبل أي شي.
            if (animated && !noCompress && canTranscode() && (!/webp/i.test(file.type) || file.size > ANIM_TARGET_BYTES)) {
                S.status = 'أضغط الصورة المتحركة…'; renderStatus();
                transcodeAnimated(file, reader.result).then(function (out) {
                    S.status = ''; renderStatus();
                    if (out) toast('انضغطت الصورة المتحركة: ' + kb(file.size) + ' ← ' + kb(out.size) + ' ✓');
                    loadImageFile(out || file, true);
                }).catch(function () { S.status = ''; renderStatus(); loadImageFile(file, true); });
                return;
            }
            var src = URL.createObjectURL(file);
            var im = new Image();
            im.onload = function () {
                if (S.img && S.img.src && /^blob:/.test(S.img.src)) URL.revokeObjectURL(S.img.src);
                S.img = { src: src, file: file, remoteUrl: null, w: im.naturalWidth, h: im.naturalHeight, bytes: file.size, type: file.type, animated: animated > 0, animMs: animated, sniffed: true, fileName: file.name, el: im };
                S.original = null;
                S.layout = defaultLayout(S.kind, S.img.w, S.img.h);
                if (!animated) { S.bg.color = guessBg(); S.bg.mode = isChroma(S.bg.color) ? 'all' : 'smart'; }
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
            var I = S.img = { src: url, file: null, remoteUrl: url, w: w || im.naturalWidth, h: h || im.naturalHeight, bytes: 0, type: '', animated: /\.gif(\?|$)/i.test(url), animMs: 0, fileName: '', el: im };
            done();
            // نفحص الملف نفسه: متحرك ولا ثابت (الثابت ينقدّم مضغوط بالألعاب).
            fetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
                if (S.img !== I) return;
                var ms = sniffAnimated(buf, '');
                I.bytes = buf.byteLength; I.sniffed = true;
                if (ms > 0) { I.animated = true; if (!I.animMs) I.animMs = ms; }
                else if (!I.animMs) I.animated = false;
            }).catch(function () { /* بدون فحص: ينقدّم مثل ما هو */ });
        };
        im.onerror = function () { toast('ما قدرت أحمّل صورة التصميم.', true); };
        im.src = url;
    }

    /* ---- الفيديو ← صورة WebP متحركة شفافة ----
     * الفيديو (مثلاً من Grok) ينقرا إطار إطار، يتشال لون خلفيته بنفس أداة التفريغ
     * (keyPixels)، وينحفظ كصورة WebP متحركة. فيطلع شفاف بكل مكان (حتى الآيفون)
     * ويمشي بنفس مسار الصور المتحركة بالألعاب بدون أي تغيير فيها.
     */
    var MAX_VIDEO_SEC = 15, MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
    // حجم مريح للصورة المتحركة: أكبر منه يتأخر بالظهور بالبث وعند المشاهدين.
    var ANIM_TARGET_BYTES = 6 * 1024 * 1024;
    var VQ = { light: { s: 0.45, q: 0.72, label: 'خفيف' }, mid: { s: 0.6, q: 0.8, label: 'متوسط' }, high: { s: 0.8, q: 0.86, label: 'عالي' } };
    function webpEncodes() {
        try { var c = document.createElement('canvas'); c.width = c.height = 2; return c.toDataURL('image/webp').indexOf('data:image/webp') === 0; } catch (e) { return false; }
    }
    function clearVideo() {
        if (S.vid && S.vid.url) URL.revokeObjectURL(S.vid.url);
        S.vid = null;
    }
    function pickDesignFile(file) {
        if (!file) return;
        if (/^video\//i.test(file.type) || /\.(mp4|webm|mov|m4v)$/i.test(file.name || '')) { loadVideoFile(file); return; }
        clearVideo();
        loadImageFile(file);
    }
    function loadVideoFile(file) {
        if (file.size > 300 * 1024 * 1024) { toast('الفيديو كبير مرة (أكثر من 300MB).', true); return; }
        if (!webpEncodes()) { toast('تحويل الفيديو يحتاج Chrome أو Edge — سفاري ما يقدر يحفظ WebP.', true); return; }
        var url = URL.createObjectURL(file), v = document.createElement('video');
        v.muted = true; v.playsInline = true; v.preload = 'auto';
        var ready = false;
        v.addEventListener('loadeddata', function () {
            if (ready) return;
            ready = true;
            if (!v.videoWidth || !isFinite(v.duration)) { toast('ما قدرت أقرأ الفيديو — جرّب MP4 أو WebM.', true); URL.revokeObjectURL(url); return; }
            clearVideo();
            S.vid = { file: file, url: url, el: v, w: v.videoWidth, h: v.videoHeight, dur: v.duration, start: 0, end: Math.min(v.duration, MAX_VIDEO_SEC),
                fps: 15, q: 'mid', key: true, busy: false, progress: 0 };
            seekTo(v, Math.min(0.05, v.duration / 2)).then(function () {
                var cv = videoFrame(v, 400);
                S.bg.color = guessBg(cv);
                S.bg.mode = isChroma(S.bg.color) ? 'all' : 'smart';
                // لو الأطراف فيها شفافية أصلاً (WebM شفاف) ما نحتاج تفريغ.
                S.vid.key = !edgesTransparent(cv);
                render();
            });
        });
        v.addEventListener('error', function () { if (!ready) toast('ما قدرت أفتح الفيديو — جرّب MP4 أو WebM.', true); });
        v.src = url;
    }
    function seekTo(v, t) {
        return new Promise(function (res) {
            var done = false, fin = function () { if (done) return; done = true; v.removeEventListener('seeked', fin); res(); };
            v.addEventListener('seeked', fin);
            setTimeout(fin, 4000);
            v.currentTime = t;
        });
    }
    function videoFrame(v, maxSide) {
        var sc = maxSide ? Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight)) : 1;
        var cv = document.createElement('canvas');
        cv.width = Math.max(2, Math.round(v.videoWidth * sc)); cv.height = Math.max(2, Math.round(v.videoHeight * sc));
        cv.getContext('2d', { willReadFrequently: true }).drawImage(v, 0, 0, cv.width, cv.height);
        return cv;
    }
    function edgesTransparent(cv) {
        try {
            var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, W = cv.width, H = cv.height;
            return d[3] < 20 && d[(W - 1) * 4 + 3] < 20 && d[((H - 1) * W) * 4 + 3] < 20 && d[(H * W - 1) * 4 + 3] < 20;
        } catch (e) { return false; }
    }
    // retry = كم مرة أعدنا التحويل لأن الملف طلع أكبر من الهدف: كل مرة أصغر وأخف.
    function videoSize(retry) {
        var V = S.vid, Q = VQ[V.q], rec = KINDS[S.kind].rec, k = retry || 0;
        var sc = Math.min(1, rec.w * Q.s / V.w, rec.h * Q.s / V.h) * Math.pow(0.8, k);
        return { w: Math.max(16, Math.round(V.w * sc)), h: Math.max(16, Math.round(V.h * sc)), q: Math.max(0.5, Q.q - 0.1 * k) };
    }
    function videoFrames() { var V = S.vid; return Math.max(2, Math.round((V.end - V.start) * V.fps)); }
    // معاينة التفريغ على إطار من نص المقطع.
    function videoKeyPreview(cv) {
        var V = S.vid;
        if (!V || V.busy) return;
        seekTo(V.el, V.start + (V.end - V.start) / 2).then(function () {
            if (!S.vid || S.vid.busy) return;
            var f = videoFrame(V.el, 480), ctx = f.getContext('2d', { willReadFrequently: true });
            if (V.key) { var im = ctx.getImageData(0, 0, f.width, f.height); keyPixels(im.data, f.width, f.height); ctx.putImageData(im, 0, 0); }
            cv.width = f.width; cv.height = f.height;
            var c2 = cv.getContext('2d'); c2.clearRect(0, 0, cv.width, cv.height); c2.drawImage(f, 0, 0);
        });
    }
    function convertVideo(retry) {
        var V = S.vid;
        if (!V || V.busy) return;
        var sz = videoSize(retry), n = videoFrames(), step = (V.end - V.start) / n, ms = Math.round(1000 / V.fps);
        var cv = document.createElement('canvas'); cv.width = sz.w; cv.height = sz.h;
        var ctx = cv.getContext('2d', { willReadFrequently: true }), frames = [], i = 0;
        V.busy = true; V.progress = 0; render();
        var fail = function () { V.busy = false; toast('وقف التحويل — جرّب فيديو ثاني أو جودة أخف.', true); render(); };
        var next = function () {
            if (S.vid !== V) return;
            if (i >= n) return finish();
            seekTo(V.el, Math.min(V.dur - 0.01, V.start + i * step)).then(function () {
                ctx.clearRect(0, 0, sz.w, sz.h);
                ctx.drawImage(V.el, 0, 0, sz.w, sz.h);
                if (V.key) { var im = ctx.getImageData(0, 0, sz.w, sz.h); keyPixels(im.data, sz.w, sz.h); ctx.putImageData(im, 0, 0); }
                return new Promise(function (res) { cv.toBlob(res, 'image/webp', sz.q); });
            }).then(function (b) {
                if (!b || b.type !== 'image/webp') throw new Error('webp');
                return b.arrayBuffer();
            }).then(function (buf) {
                frames.push(buf); i++;
                V.progress = Math.round(i / n * 100);
                var el = document.getElementById('vidProg');
                if (el) el.textContent = 'أحوّل… ' + V.progress + '% (' + i + '/' + n + ' إطار)';
                next();
            }).catch(fail);
        };
        var finish = function () {
            var blob = muxAnimatedWebp(frames, sz.w, sz.h, ms);
            V.busy = false;
            var k = retry || 0;
            // الهدف ~6MB عشان تطلع بسرعة بالبث وعند المشاهدين: نعيد بمقاس أصغر لين مرتين.
            if (blob.size > ANIM_TARGET_BYTES && k < 2) { toast('طلع ' + kb(blob.size) + ' — أضغطه أكثر…'); return convertVideo(k + 1); }
            if (blob.size > MAX_UPLOAD_BYTES) { toast('حتى بعد الضغط أكبر من 15MB — قصّر المقطع أو اختر «خفيف» أو حركة أقل.', true); render(); return; }
            var base = (V.file.name || 'video').replace(/\.[^.]+$/, '');
            loadImageFile(new File([blob], base + '.webp', { type: 'image/webp' }), true);
            toast('صار الفيديو صورة متحركة (' + kb(blob.size) + ') ✓');
            // صوت الفيديو ما ينضاف (ينكتم): المصمّم يضيف الصوت بنفسه من خطوة «الصوت».
        };
        next();
    }
    /* ---- الضغط التلقائي ----
     * المتحركة (GIF/APNG/WebP كبيرة): تنفك إطار إطار (ImageDecoder) وتنحفظ WebP
     * متحركة بنفس التوقيت، بمقاس لين المقترح. نستخدمها بس لو طلعت أصغر.
     * الثابتة: قبل الرفع تتصغّر للمقاس المقترح وتنحفظ WebP لو هذا أخف.
     */
    function canTranscode() { return typeof window.ImageDecoder === 'function' && webpEncodes(); }
    function transcodeAnimated(file, buf) {
        var dec = new window.ImageDecoder({ data: buf, type: file.type || 'image/gif' });
        return dec.tracks.ready.then(function () { return dec.completed; }).then(function () {
            var track = dec.tracks.selectedTrack, n = track ? track.frameCount : 0;
            if (!(n > 1)) { dec.close(); return null; }
            var rec = KINDS[S.kind].rec, cv = document.createElement('canvas'), ctx = null, frames = [], durs = [], i = 0, sz = null;
            var next = function () {
                if (i >= n) {
                    dec.close();
                    var blob = muxAnimatedWebp(frames, sz.w, sz.h, durs);
                    return blob.size < file.size * 0.9 ? new File([blob], (file.name || 'design').replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' }) : null;
                }
                return dec.decode({ frameIndex: i }).then(function (r) {
                    var vf = r.image, W = vf.displayWidth, H = vf.displayHeight;
                    if (!sz) {
                        var sc = Math.min(1, rec.w / W, rec.h / H);
                        sz = { w: Math.max(2, Math.round(W * sc)), h: Math.max(2, Math.round(H * sc)) };
                        cv.width = sz.w; cv.height = sz.h; ctx = cv.getContext('2d');
                    }
                    var d = vf.duration ? Math.round(vf.duration / 1000) : 100;
                    durs.push(d <= 10 ? 100 : d);
                    ctx.clearRect(0, 0, sz.w, sz.h); ctx.drawImage(vf, 0, 0, sz.w, sz.h); vf.close();
                    return new Promise(function (res) { cv.toBlob(res, 'image/webp', 0.85); });
                }).then(function (b) {
                    if (!b || b.type !== 'image/webp') throw new Error('webp');
                    return b.arrayBuffer();
                }).then(function (ab) {
                    frames.push(ab); i++;
                    S.status = 'أضغط الصورة المتحركة… ' + Math.round(i / n * 100) + '%'; renderStatus();
                    return next();
                });
            };
            return next();
        });
    }
    function compressStatic() {
        var I = S.img;
        if (!I || !I.file || I.animated || !webpEncodes()) return Promise.resolve();
        var rec = KINDS[S.kind].rec, big = I.w > rec.w * 1.15 || I.h > rec.h * 1.15;
        var sc = big ? Math.min(rec.w / I.w, rec.h / I.h) : 1;
        if (!big && I.type === 'image/webp') return Promise.resolve();
        var cv = document.createElement('canvas');
        cv.width = Math.round(I.w * sc); cv.height = Math.round(I.h * sc);
        var ctx = cv.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(I.el, 0, 0, cv.width, cv.height);
        return new Promise(function (res) { cv.toBlob(res, 'image/webp', 0.9); }).then(function (blob) {
            if (!blob || blob.type !== 'image/webp' || S.img !== I) return;
            if (!big && blob.size > I.bytes * 0.9) return; // ما يستاهل
            if (sc !== 1) scaleLayout(cv.width / I.w, cv.height / I.h);
            var file = new File([blob], 'design.webp', { type: 'image/webp' });
            S.img = Object.assign({}, I, { file: file, w: cv.width, h: cv.height, bytes: blob.size, type: 'image/webp', fileName: file.name });
            toast('انضغطت الصورة قبل الرفع: ' + kb(I.bytes) + ' ← ' + kb(blob.size));
        });
    }

    // يجمع إطارات WebP (من canvas.toBlob) بملف WebP متحرك واحد (VP8X + ANIM + ANMF).
    // ms: مدة كل إطار (رقم واحد للكل، أو مصفوفة لكل إطار).
    function muxAnimatedWebp(frames, W, H, ms) {
        var enc = function (str) { return [str.charCodeAt(0), str.charCodeAt(1), str.charCodeAt(2), str.charCodeAt(3)]; };
        var u24 = function (a, o, v) { a[o] = v & 255; a[o + 1] = (v >> 8) & 255; a[o + 2] = (v >> 16) & 255; };
        var u32 = function (a, o, v) { a[o] = v & 255; a[o + 1] = (v >> 8) & 255; a[o + 2] = (v >> 16) & 255; a[o + 3] = (v >>> 24) & 255; };
        var parts = [], total = 0;
        var push = function (u8) { parts.push(u8); total += u8.length; };
        var vp8x = new Uint8Array(18); vp8x.set(enc('VP8X')); u32(vp8x, 4, 10); vp8x[8] = 0x10 | 0x02; u24(vp8x, 12, W - 1); u24(vp8x, 15, H - 1);
        push(vp8x);
        var anim = new Uint8Array(14); anim.set(enc('ANIM')); u32(anim, 4, 6);
        push(anim);
        frames.forEach(function (buf, fi) {
            var b = new Uint8Array(buf), keep = [], len = 0;
            for (var j = 12; j + 8 <= b.length;) {
                var id = String.fromCharCode(b[j], b[j + 1], b[j + 2], b[j + 3]);
                var size = (b[j + 4] | (b[j + 5] << 8) | (b[j + 6] << 16) | (b[j + 7] << 24)) >>> 0, end = Math.min(b.length, j + 8 + size + (size & 1));
                if (id === 'ALPH' || id === 'VP8 ' || id === 'VP8L') { keep.push(b.subarray(j, end)); len += end - j; }
                j = end;
            }
            var hd = new Uint8Array(24); hd.set(enc('ANMF')); u32(hd, 4, 16 + len);
            u24(hd, 14, W - 1); u24(hd, 17, H - 1); u24(hd, 20, Array.isArray(ms) ? ms[fi] : ms); hd[23] = 0x02; // بدون دمج: كل إطار يغطي اللي قبله
            push(hd); keep.forEach(push);
        });
        var head = new Uint8Array(12); head.set(enc('RIFF')); u32(head, 4, total + 4); head.set(enc('WEBP'), 8);
        return new Blob([head].concat(parts), { type: 'image/webp' });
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
        else if (s < 0.55) out.push(['warn', 'المقاس ' + I.w + '×' + I.h + ' صغير', 'بتطلع مغبّشة بشاشة البث. المقترح ' + rec.w + '×' + rec.h + ' — ' + (S.vid ? 'اختر جودة «عالي» وأعد التحويل.' : 'اطلب من Grok نسخة أكبر.')]);
        else if (Math.max(sw, shh) > 1.6) out.push(['warn', 'المقاس ' + I.w + '×' + I.h + ' أكبر من اللازم', 'يبطّئ التحميل على الجوالات. صغّرها للمقترح ' + rec.w + '×' + rec.h + '.']);
        else out.push(['ok', 'المقاس ' + I.w + '×' + I.h + ' مناسب', 'المقترح ' + rec.w + '×' + rec.h + '.']);
        var r = I.w / I.h, rr = rec.w / rec.h;
        if (Math.abs(r - rr) / rr > 0.15) out.push(['info', 'النسبة ' + r.toFixed(2) + ' تختلف عن المقترحة ' + rr.toFixed(2), S.kind === 'frame' ? 'عادي — المهم إن حدود الإطار والأماكن مضبوطة.' : 'عادي — البطاقة تنعرض بنسبتها، بس تأكد إنها مو طويلة أو عريضة زيادة بالمعاينة.']);
        if (I.bytes) {
            if (I.bytes > 15 * 1024 * 1024) out.push(['bad', 'حجم الملف ' + kb(I.bytes), 'الحد 15MB.']);
            else if (I.bytes > 4 * 1024 * 1024) out.push(['warn', 'حجم الملف ' + kb(I.bytes) + ' كبير', I.animated ? 'المتحركة الكبيرة تتأخر بالظهور. قلّل مدتها أو مقاسها.' : 'صغّر المقاس أو فرّغ الخلفية (نحفظها WebP أخف).']);
            else out.push(['ok', 'حجم الملف ' + kb(I.bytes), null]);
        }
        if (I.animated) out.push(['info', 'صورة متحركة ✓' + (I.animMs ? ' (' + (I.animMs / 1000).toFixed(1) + ' ث)' : ''), 'الحركة تشتغل بالألعاب. أدوات التفريغ والتصغير تنطبق على كل الإطارات (تحتاج Chrome أو Edge).']);
        var a = alphaStats();
        if (a) {
            if (a.cornersClear) out.push(['ok', 'الخلفية شفافة', null]);
            else out.push(['warn', 'الخلفية مو شفافة', 'استخدم «تفريغ الخلفية» تحت.']);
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
        S.original = { canvas: imageCanvas(), img: S.img, file: S.img.file, bytes: S.img.bytes, type: S.img.type, w: S.img.w, h: S.img.h, layout: JSON.parse(JSON.stringify(S.layout)) };
    }

    /* ---- تعديل الصور المتحركة (والفيديو بعد تحويله) ----
     * نفس أدوات الصورة الثابتة، بس تنطبق على كل إطار: الإطارات تنفك واحد واحد
     * (ImageDecoder)، تتعدّل، وتنحفظ WebP متحركة بنفس التوقيت. ما نخزن كل
     * الإطارات بالذاكرة — كل إطار ينفك ويتعدّل وينضغط ثم ينرمى.
     */
    function imgBytes(I) {
        if (I.file) return I.file.arrayBuffer();
        return fetch(I.remoteUrl || I.src).then(function (r) { if (!r.ok) throw new Error('fetch'); return r.arrayBuffer(); });
    }
    function bytesType(buf) {
        var b = new Uint8Array(buf, 0, Math.min(12, buf.byteLength)), s4 = function (i) { return String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]); };
        if (s4(0).slice(0, 3) === 'GIF') return 'image/gif';
        if (s4(0) === 'RIFF' && s4(8) === 'WEBP') return 'image/webp';
        if (b[0] === 0x89 && s4(0).slice(1) === 'PNG') return 'image/png';
        return 'image/webp';
    }
    function openDecoder(I) {
        return imgBytes(I).then(function (buf) {
            var dec = new window.ImageDecoder({ data: buf, type: bytesType(buf) });
            return dec.tracks.ready.then(function () { return dec.completed; }).then(function () {
                var t = dec.tracks.selectedTrack;
                return { dec: dec, n: t && t.frameCount > 0 ? t.frameCount : 1 };
            });
        });
    }
    // يرسم الإطار i (بمقاس W×H) بالـcanvas، ويرجّع مدته بالملّي ثانية.
    function drawFrame(D, i, cv, W, H) {
        return D.dec.decode({ frameIndex: Math.min(i, D.n - 1) }).then(function (r) {
            var vf = r.image, c = cv.getContext('2d');
            c.clearRect(0, 0, W, H); c.drawImage(vf, 0, 0, W, H);
            var d = vf.duration ? Math.round(vf.duration / 1000) : 100;
            vf.close();
            return d <= 10 ? 100 : d;
        });
    }
    function closeDecoder(D) { try { if (D) D.dec.close(); } catch (e) { /* ignore */ } }
    function animEditOk() {
        if (canTranscode()) return true;
        toast('تعديل الصور المتحركة يحتاج Chrome أو Edge.', true);
        return false;
    }
    /**
     * o.op(ctx, W, H, i, origCanvas): يعدّل الإطار i. o.w/o.h: مقاس جديد (اختياري).
     * o.needOrig: يحتاج نفس الإطار من الصورة الأصلية (للاسترجاع بالفرشاة).
     */
    function editAnimated(o) {
        if (S.animBusy || !animEditOk()) return;
        var I = S.img, W = Math.round(o.w || I.w), H = Math.round(o.h || I.h);
        var srcImg = o.needOrig && S.original && S.original.img && S.original.img !== I ? S.original.img : null;
        S.animBusy = true; S.status = 'أعدّل كل الإطارات…'; renderStatus();
        var D = null, DO = null, frames = [], durs = [];
        var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        var ctx = cv.getContext('2d', { willReadFrequently: true });
        var ocv = o.needOrig ? document.createElement('canvas') : null;
        if (ocv) { ocv.width = W; ocv.height = H; }
        var done = function () { closeDecoder(D); closeDecoder(DO); S.animBusy = false; S.status = ''; renderStatus(); };
        Promise.all([openDecoder(I), srcImg ? openDecoder(srcImg) : null]).then(function (ds) {
            D = ds[0]; DO = ds[1];
            var i = 0;
            var next = function () {
                if (i >= D.n) return null;
                return drawFrame(D, i, cv, W, H).then(function (ms) {
                    durs.push(ms);
                    if (!ocv) return null;
                    if (DO) return drawFrame(DO, i, ocv, W, H);
                    var oc = ocv.getContext('2d'); oc.clearRect(0, 0, W, H); oc.drawImage(cv, 0, 0);
                    return null;
                }).then(function () {
                    o.op(ctx, W, H, i, ocv);
                    return new Promise(function (res) { cv.toBlob(res, 'image/webp', 0.9); });
                }).then(function (b) {
                    if (!b || b.type !== 'image/webp') throw new Error('webp');
                    return b.arrayBuffer();
                }).then(function (ab) {
                    frames.push(ab); i++;
                    S.status = 'أعدّل كل الإطارات… ' + Math.round(i / D.n * 100) + '%'; renderStatus();
                    return next();
                });
            };
            return next();
        }).then(function () {
            var blob = muxAnimatedWebp(frames, W, H, durs);
            var total = durs.reduce(function (a, b) { return a + b; }, 0);
            done();
            commitAnimated(new File([blob], 'design.webp', { type: 'image/webp' }), W, H, total, o.msg, o.detect);
        }).catch(function () {
            done();
            toast('ما قدرت أعدّل الصورة المتحركة.', true);
        });
    }
    function commitAnimated(file, W, H, animMs, msg, detect) {
        S.history.push({ img: S.img, layout: JSON.parse(JSON.stringify(S.layout)) });
        if (S.history.length > 20) S.history.shift();
        var src = URL.createObjectURL(file), im = new Image();
        im.onload = function () {
            var sx = W / S.img.w, sy = H / S.img.h;
            if (sx !== 1 || sy !== 1) scaleLayout(sx, sy);
            S.img = { src: src, file: file, remoteUrl: null, w: W, h: H, bytes: file.size, type: 'image/webp', animated: true, animMs: animMs, sniffed: true, fileName: file.name, el: im };
            if (msg) toast(msg + ' (' + kb(file.size) + ')');
            if (detect) autoDetect(true);
            render();
        };
        im.src = src;
    }
    // يحفظ الـcanvas كصورة جديدة (WebP لو المتصفح يدعمه، وإلا PNG).
    function commitCanvas(cv, msg, detect) {
        // نسخة قبل التعديل لـ«تراجع» (الملف مضغوط، فالذاكرة خفيفة). آخر 20 خطوة.
        S.history.push({ img: S.img, layout: JSON.parse(JSON.stringify(S.layout)) });
        if (S.history.length > 20) S.history.shift();
        var finish = function (blob) {
            if (!blob) { toast('ما قدرت أحفظ الصورة.', true); return; }
            var ext = blob.type === 'image/webp' ? 'webp' : 'png';
            var file = new File([blob], 'design.' + ext, { type: blob.type });
            var src = URL.createObjectURL(file), im = new Image();
            im.onload = function () {
                var sx = cv.width / S.img.w, sy = cv.height / S.img.h;
                if (sx !== 1 || sy !== 1) scaleLayout(sx, sy);
                S.img = { src: src, file: file, remoteUrl: null, w: cv.width, h: cv.height, bytes: blob.size, type: blob.type, animated: false, sniffed: true, fileName: file.name, el: im };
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
        var rec = KINDS[S.kind].rec, sc = Math.min(rec.w / S.img.w, rec.h / S.img.h);
        if (S.img.animated) {
            if (!animEditOk()) return;
            keepOriginal();
            var nw = Math.round(S.img.w * sc), nh = Math.round(S.img.h * sc);
            editAnimated({ w: nw, h: nh, op: function () {}, msg: 'صار ' + nw + '×' + nh + ' ✓' });
            return;
        }
        keepOriginal();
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
        S.history.push({ img: S.img, layout: JSON.parse(JSON.stringify(S.layout)) });
        S.original = null;
        S.layout = o.layout;
        S.img = o.img;
        toast('رجعت الصورة الأصلية');
        render();
    }

    function guessBg(src) {
        var cv = src || imageCanvas(400);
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
        return Boolean(chromaKey(c)) && mx - mn > 150;
    }

    /* ---- التفريغ الدقيق ----
     * 1) الفرق بين كل بكسل ولون الخلفية يتحسب بنظام ألوان Lab (أقرب لعين الإنسان
     *    من RGB) — فالدرجات القريبة من الخلفية تنفرز بدقة.
     * 2) القلب: «ذكي» = اللي يتصل بالأطراف + أي بكسل بأي مكان قريب جداً من اللون
     *    (الفراغات الصغيرة بين الحروف والزخارف)؛ «من الأطراف» = المتصل بس؛ «كل اللون».
     * 3) حزام الحواف (عدة بكسلات حول المفرّغ): شفافية متدرجة حسب القرب من اللون،
     *    ولخلفية «كروما» (أخضر/وردي/أزرق صافي) نحسب نسبة اللون المخلوط بالبكسل
     *    ونشيل أثره (despill) — فالأطراف الناعمة والتفاصيل الدقيقة تطلع نظيفة.
     * 4) «شيل النقاط الصغيرة»: جزر معتمة صغيرة جداً باقية لحالها بالخلفية.
     */
    var _lab = null;
    function labTables() {
        if (_lab) return _lab;
        var lin = new Float32Array(256);
        for (var i = 0; i < 256; i++) { var c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
        _lab = { lin: lin };
        return _lab;
    }
    function toLab(r, g, b, out) {
        var lin = labTables().lin, R = lin[r], G = lin[g], B = lin[b];
        var x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + G * 0.7152 + B * 0.0722, z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
        var f = function (t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; };
        var fx = f(x), fy = f(y), fz = f(z);
        out[0] = 116 * fy - 16; out[1] = 500 * (fx - fy); out[2] = 200 * (fy - fz);
        return out;
    }
    // قنوات الخلفية «الكروما»: القوية (فوق 160) مقابل الضعيفة (تحت 100).
    function chromaKey(bg) {
        var hi = [], lo = [];
        [0, 1, 2].forEach(function (c) { if (bg[c] >= 160) hi.push(c); else if (bg[c] <= 100) lo.push(c); });
        if (!hi.length || !lo.length || hi.length + lo.length !== 3) return null;
        var strength = Math.min.apply(null, hi.map(function (c) { return bg[c]; })) - Math.max.apply(null, lo.map(function (c) { return bg[c]; }));
        return strength > 120 ? { hi: hi, lo: lo, strength: strength } : null;
    }
    // قد إيش البكسل «فيه» من لون الكروما (0 ما فيه، 1 خلفية صافية).
    function keyAmount(d, o, K) {
        var mh = 255, ml = 0, i;
        for (i = 0; i < K.hi.length; i++) mh = Math.min(mh, d[o + K.hi[i]]);
        for (i = 0; i < K.lo.length; i++) ml = Math.max(ml, d[o + K.lo[i]]);
        return clamp((mh - ml) / K.strength, 0, 1);
    }

    function removeBackground() {
        if (!S.img) return;
        if (S.img.animated) {
            if (!animEditOk()) return;
            keepOriginal();
            editAnimated({ detect: true, msg: 'تفرّغت الخلفية من كل الإطارات ✓', op: function (ctx, W, H) {
                var im = ctx.getImageData(0, 0, W, H);
                keyPixels(im.data, W, H);
                ctx.putImageData(im, 0, 0);
            } });
            return;
        }
        keepOriginal();
        var cv = imageCanvas(), ctx = cv.getContext('2d', { willReadFrequently: true }), W = cv.width, H = cv.height;
        var im;
        try { im = ctx.getImageData(0, 0, W, H); } catch (e) { toast('المتصفح منع قراءة الصورة — ارفعها من جهازك.', true); return; }
        var r = keyPixels(im.data, W, H);
        if (!r.removed) { toast('ما لقيت بكسلات بهاللون — جرّب لون ثاني أو زوّد الحساسية.', true); return; }
        ctx.putImageData(im, 0, 0);
        commitCanvas(cv, 'تفرّغت الخلفية (' + Math.round(r.removed / r.n * 100) + '%)' + (r.specks ? ' وانشالت ' + r.specks + ' نقطة صغيرة' : '') + ' ✓', true);
    }

    // قلب التفريغ: يشيل لون الخلفية (S.bg) من بكسلات RGBA مباشرة.
    // تستخدمه «فرّغ الخلفية» للصورة، وتحويل الفيديو لكل إطار.
    function keyPixels(d, W, H) {
        var N = W * H, bg = hexToRgb(S.bg.color), tol = S.bg.tol, i;
        // الحساسية (5–160) ← مسافة Lab (تقريباً 2–60).
        var T = tol * 0.38, band = T * 0.9 + 6;
        var bl = toLab(bg[0], bg[1], bg[2], [0, 0, 0]), L = [0, 0, 0];
        var dist = new Float32Array(N);
        for (i = 0; i < N; i++) {
            var o = i * 4;
            if (d[o + 3] < 10) { dist[i] = 0; continue; }
            toLab(d[o], d[o + 1], d[o + 2], L);
            var a = L[0] - bl[0], b2 = L[1] - bl[1], c2 = L[2] - bl[2];
            dist[i] = Math.sqrt(a * a + b2 * b2 + c2 * c2);
        }
        var rm = new Uint8Array(N), mode = S.bg.mode;
        if (mode === 'all') {
            for (i = 0; i < N; i++) if (dist[i] <= T) rm[i] = 1;
        } else {
            var st = [];
            var seed = function (p) { if (!rm[p] && dist[p] <= T) { rm[p] = 1; st.push(p); } };
            for (var x = 0; x < W; x++) { seed(x); seed((H - 1) * W + x); }
            for (var y = 0; y < H; y++) { seed(y * W); seed(y * W + W - 1); }
            while (st.length) {
                var p = st.pop(), px = p % W;
                if (px > 0) seed(p - 1);
                if (px < W - 1) seed(p + 1);
                if (p >= W) seed(p - W);
                if (p < N - W) seed(p + W);
            }
            // «ذكي»: الفراغات المقفولة اللي لونها نفس الخلفية بالضبط تقريباً.
            if (mode === 'smart') for (i = 0; i < N; i++) if (dist[i] <= T * 0.55) rm[i] = 1;
        }
        var removed = 0;
        for (i = 0; i < N; i++) if (rm[i]) removed++;
        if (!removed) return { removed: 0, specks: 0, n: N };

        // حزام الحواف: المسافة (بالبكسل) من أقرب بكسل مفرّغ، لين R.
        var R = S.bg.soft ? Math.max(2, Math.round(Math.max(W, H) / 700)) : 0;
        var K = chromaKey(bg);
        var near = new Uint8Array(N);
        if (R) {
            // لخلفية كروما يكمل الحزام على أي بكسل متصل «فيه» من اللون (توهج/دخان
            // مخلوط بالأخضر) لين SP بكسل — والأخضر اللي داخل التصميم ما يوصله.
            var SP = K ? Math.max(R, Math.round(Math.max(W, H) / 40)) : R;
            var q = [];
            for (i = 0; i < N; i++) if (rm[i]) { near[i] = 1; q.push(i); }
            for (var step = 1; step <= SP && q.length; step++) {
                var nq = [];
                for (var j = 0; j < q.length; j++) {
                    var pp = q[j], ppx = pp % W, nb = [ppx > 0 ? pp - 1 : -1, ppx < W - 1 ? pp + 1 : -1, pp - W, pp + W];
                    for (var k = 0; k < 4; k++) {
                        var nn = nb[k];
                        if (nn < 0 || nn >= N || near[nn]) continue;
                        if (step <= R || keyAmount(d, nn * 4, K) > 0.08) { near[nn] = step + 1; nq.push(nn); }
                    }
                }
                q = nq;
            }
        }
        for (i = 0; i < N; i++) {
            var o2 = i * 4;
            if (rm[i]) { d[o2 + 3] = 0; continue; }
            if (!near[i]) continue;
            // شفافية حسب القرب من لون الخلفية (منحنى ناعم)…
            var t = clamp((dist[i] - T) / band, 0, 1), alpha = t * t * (3 - 2 * t);
            if (K) {
                // …ولخلفية كروما: كمية اللون المخلوطة بالبكسل نفسه، وننظّف أثرها.
                var amt = keyAmount(d, o2, K);
                alpha = Math.min(alpha, 1 - amt * 0.92);
                var cap = 0, c;
                for (c = 0; c < K.lo.length; c++) cap = Math.max(cap, d[o2 + K.lo[c]]);
                for (c = 0; c < K.hi.length; c++) if (d[o2 + K.hi[c]] > cap) d[o2 + K.hi[c]] = cap;
            }
            d[o2 + 3] = Math.round(d[o2 + 3] * alpha);
        }
        var specks = S.bg.specks ? removeSpecks(d, W, H) : 0;
        return { removed: removed, specks: specks, n: N };
    }

    // جزر معتمة صغيرة جداً (بقايا خلفية) محاطة بشفاف — تنشال. الحد صغير عشان
    // ما تروح لمعات التصميم الصغيرة المقصودة.
    function removeSpecks(d, W, H) {
        var N = W * H, seen = new Uint8Array(N), limit = Math.max(6, Math.round(N * 0.00002)), count = 0, st = [], comp = [];
        for (var i = 0; i < N; i++) {
            if (seen[i] || d[i * 4 + 3] < 24) continue;
            st.length = 0; comp.length = 0; st.push(i); seen[i] = 1;
            var big = false;
            while (st.length) {
                var p = st.pop(), px = p % W;
                if (!big) comp.push(p);
                if (comp.length > limit) big = true;
                var nb = [px > 0 ? p - 1 : -1, px < W - 1 ? p + 1 : -1, p - W, p + W];
                for (var k = 0; k < 4; k++) { var n2 = nb[k]; if (n2 >= 0 && n2 < N && !seen[n2] && d[n2 * 4 + 3] >= 24) { seen[n2] = 1; st.push(n2); } }
            }
            if (!big) { comp.forEach(function (c) { d[c * 4 + 3] = 0; }); count++; }
        }
        return count;
    }

    function undo() {
        var snap = S.history.pop();
        if (!snap) return;
        S.img = snap.img;
        S.layout = snap.layout;
        toast('رجعت خطوة ↩');
        render();
    }
    /* ---- التفريغ اليدوي: فرشاة مسح + استرجاع ----
     * شاشة كاملة فوق الصفحة: الصورة مكبّرة على خلفية تختارها (مربعات/أسود/أبيض)
     * عشان تبان البقايا الصغيرة. باللمس الفرشاة تشتغل عند «الدبوس» فوق إصبعك
     * (عشان ما يغطي المكان). «استرجاع» يرجّع البكسلات من الصورة قبل أي تفريغ.
     * كل ضربة تنحفظ لـ«تراجع» (Ctrl+Z)، و«تم» يحفظ الكل كخطوة وحدة.
     */
    var PIN_OFFSET = 64;
    function openBrush() {
        if (!S.img) return;
        var anim = S.img.animated;
        if (anim && !animEditOk()) return;
        keepOriginal();
        var W = S.img.w, H = S.img.h;
        var work = document.createElement('canvas'); work.width = W; work.height = H;
        var wctx = work.getContext('2d', { willReadFrequently: true });
        wctx.drawImage(S.img.el, 0, 0, W, H);
        // المتحركة: الضربات تنحفظ كقناعين (مسح/استرجاع) بمقاس الصورة، وتنطبق
        // على كل إطار عند «تم». اللي تشوفه = الإطار المختار بعد القناعين.
        var A = null;
        if (anim) {
            var mk = function () { var c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
            A = { eM: mk(), rM: mk(), eB: mk(), rB: mk(), cur: mk(), orig: mk(), tmp: mk(), k: 0, n: 1, D: null, DO: null, usedRestore: false, raf: 0 };
            var oi = S.original && S.original.img && S.original.img !== S.img ? S.original.img : null;
            Promise.all([openDecoder(S.img), oi ? openDecoder(oi) : null]).then(function (ds) {
                if (!S.brush) { closeDecoder(ds[0]); closeDecoder(ds[1]); return; }
                A.D = ds[0]; A.DO = ds[1]; A.n = A.D.n;
                loadFrame(0); drawBar();
            }).catch(function () { toast('ما قدرت أفك إطارات الصورة.', true); });
        }
        function loadFrame(k) {
            A.k = k;
            drawFrame(A.D, k, A.cur, W, H).then(function () { return drawFrame(A.DO || A.D, k, A.orig, W, H); }).then(redraw);
        }
        // الإطار بعد القناعين (نفس اللي ينطبق على كل إطار بالحفظ).
        function applyMasks(c, origCv) {
            c.save();
            c.globalCompositeOperation = 'destination-out';
            c.drawImage(A.eM, 0, 0);
            if (A.usedRestore) {
                c.drawImage(A.rM, 0, 0);
                var t = A.tmp.getContext('2d');
                t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, W, H); t.drawImage(origCv, 0, 0);
                t.globalCompositeOperation = 'destination-in'; t.drawImage(A.rM, 0, 0);
                t.globalCompositeOperation = 'source-over';
                c.globalCompositeOperation = 'lighter';
                c.drawImage(A.tmp, 0, 0);
            }
            c.restore();
        }
        function redraw() {
            if (!A) return;
            A.raf = 0;
            wctx.save(); wctx.globalCompositeOperation = 'source-over';
            wctx.clearRect(0, 0, W, H); wctx.drawImage(A.cur, 0, 0);
            wctx.restore();
            applyMasks(wctx, A.orig);
        }
        function queueRedraw() { if (A && !A.raf) A.raf = requestAnimationFrame(redraw); }
        // مصدر الاسترجاع: الصورة قبل أي تفريغ (بنفس المقاس الحالي).
        var src = document.createElement('canvas'); src.width = W; src.height = H;
        src.getContext('2d').drawImage(S.original && S.original.canvas ? S.original.canvas : work, 0, 0, W, H);
        var backup = document.createElement('canvas'); backup.width = W; backup.height = H;
        var B = S.brush = { tool: 'erase', size: Math.max(6, Math.round(Math.max(W, H) / 60)), soft: false, zoom: 1, bgv: 'checker', undo: [], work: work, src: src, backup: backup, changed: false };

        var ov = h('div', { class: 'brush-ov', role: 'dialog', 'aria-label': 'التفريغ اليدوي' });
        var view = h('div', { class: 'brush-view checker' });
        var holder = h('div', { class: 'brush-holder' });
        work.className = 'brush-canvas';
        var ring = h('div', { class: 'brush-ring' }), pin = h('div', { class: 'brush-pin' });
        holder.appendChild(work); holder.appendChild(ring); holder.appendChild(pin);
        view.appendChild(holder);
        var bar = h('div', { class: 'brush-bar' });
        ov.appendChild(bar); ov.appendChild(view);
        document.body.appendChild(ov);
        document.body.style.overflow = 'hidden';

        function fit() {
            var base = Math.min(view.clientWidth - 16, (view.clientHeight - 16) * W / H);
            holder.style.width = Math.max(80, base * B.zoom) + 'px';
        }
        function setBg(v) {
            B.bgv = v;
            view.className = 'brush-view' + (v === 'checker' ? ' checker' : '');
            view.style.background = v === 'black' ? '#000' : v === 'white' ? '#fff' : v === 'green' ? '#00ff00' : '';
        }
        function drawBar() {
            bar.innerHTML = '';
            var sizeOut = h('b', { text: String(B.size), style: 'min-width:30px;text-align:center' });
            var size = h('input', { type: 'range', min: '2', max: String(Math.max(40, Math.round(Math.max(W, H) / 8))), value: String(B.size) });
            size.addEventListener('input', function () { B.size = Number(size.value); sizeOut.textContent = size.value; });
            bar.appendChild(h('div', { class: 'brush-row' }, [
                pills([['erase', '🧽 مسح'], ['restore', '🖌️ استرجاع'], ['pan', '✋ تحريك']], B.tool, function (v) { B.tool = v; view.classList.toggle('panning', v === 'pan'); drawBar(); }),
                h('span', { class: 'ctl' }, [h('span', { class: 'blbl', text: 'الحجم' }), size, sizeOut]),
                h('span', { class: 'ctl' }, [h('span', { class: 'blbl', text: 'حافة ناعمة' }), toggle(B.soft, function (v) { B.soft = v; })])
            ]));
            if (A && A.n > 1) {
                var fOut = h('b', { text: (A.k + 1) + '/' + A.n, style: 'min-width:56px;text-align:center' });
                var fr = h('input', { type: 'range', min: '0', max: String(A.n - 1), value: String(A.k) });
                fr.addEventListener('input', function () { fOut.textContent = (Number(fr.value) + 1) + '/' + A.n; });
                fr.addEventListener('change', function () { loadFrame(Number(fr.value)); });
                bar.appendChild(h('div', { class: 'brush-row' }, [
                    h('span', { class: 'ctl' }, [h('span', { class: 'blbl', text: 'الإطار' }), fr, fOut]),
                    h('span', { class: 'hint', text: 'صورة متحركة: اللي تمسحه أو تسترجعه ينطبق على كل الإطارات. قلّب الإطارات وتأكد.' })
                ]));
            }
            bar.appendChild(h('div', { class: 'brush-row' }, [
                h('span', { class: 'ctl' }, [
                    h('button', { type: 'button', class: 'btn sm', text: '−', 'aria-label': 'تصغير', onclick: function () { B.zoom = Math.max(1, B.zoom / 1.5); fit(); drawBar(); } }),
                    h('b', { text: Math.round(B.zoom * 100) + '%', style: 'min-width:48px;text-align:center' }),
                    h('button', { type: 'button', class: 'btn sm', text: '+', 'aria-label': 'تكبير', onclick: function () { B.zoom = Math.min(12, B.zoom * 1.5); fit(); drawBar(); } })
                ]),
                pills([['checker', 'مربعات'], ['black', 'أسود'], ['white', 'أبيض'], ['green', 'أخضر']], B.bgv, function (v) { setBg(v); drawBar(); }),
                h('span', { class: 'ctl' }, [
                    h('button', { type: 'button', class: 'btn sm', text: '↩ تراجع (' + B.undo.length + ')', disabled: B.undo.length ? null : 'disabled', onclick: undoStroke }),
                    h('button', { type: 'button', class: 'btn sm', text: 'إلغاء', onclick: function () { close(false); } }),
                    h('button', { type: 'button', class: 'btn sm primary', text: 'تم ✓', onclick: function () { close(true); } })
                ])
            ]));
            bar.appendChild(h('p', { class: 'hint', text: 'كبّر الصورة وامسح البقايا. باللمس: الفرشاة عند الدبوس فوق إصبعك، و«تحريك» عشان تتنقل بالصورة. غيّر الخلفية (أسود/أبيض) عشان تبان النقاط الصغيرة.' }));
        }

        var _mask = {};
        function maskFor(r) {
            var key = r + (B.soft ? 's' : 'h');
            if (_mask[key]) return _mask[key];
            var m = document.createElement('canvas'), sz = Math.ceil(r * 2) + 2;
            m.width = m.height = sz;
            var c = m.getContext('2d'), g = c.createRadialGradient(sz / 2, sz / 2, 0, sz / 2, sz / 2, r);
            g.addColorStop(0, 'rgba(0,0,0,1)');
            g.addColorStop(B.soft ? 0.45 : 0.92, 'rgba(0,0,0,1)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            c.fillStyle = g; c.fillRect(0, 0, sz, sz);
            _mask = {}; _mask[key] = m;
            return m;
        }
        var tmp = document.createElement('canvas');
        function stamp(x, y) {
            var r = B.size / 2, m = maskFor(r), sz = m.width, x0 = Math.round(x - sz / 2), y0 = Math.round(y - sz / 2);
            if (A) {
                var add = (B.tool === 'restore' ? A.rM : A.eM).getContext('2d'), sub = (B.tool === 'restore' ? A.eM : A.rM).getContext('2d');
                add.globalCompositeOperation = 'source-over'; add.drawImage(m, x0, y0);
                sub.globalCompositeOperation = 'destination-out'; sub.drawImage(m, x0, y0); sub.globalCompositeOperation = 'source-over';
                if (B.tool === 'restore') A.usedRestore = true;
                dirty = dirty ? { x0: Math.min(dirty.x0, x0), y0: Math.min(dirty.y0, y0), x1: Math.max(dirty.x1, x0 + sz), y1: Math.max(dirty.y1, y0 + sz) } : { x0: x0, y0: y0, x1: x0 + sz, y1: y0 + sz };
                queueRedraw();
                return;
            }
            wctx.save();
            wctx.globalCompositeOperation = 'destination-out';
            wctx.drawImage(m, x0, y0);
            if (B.tool === 'restore') {
                // الناتج = الحالي×(1−القناع) + الأصل×القناع
                tmp.width = tmp.height = sz;
                var t = tmp.getContext('2d');
                t.clearRect(0, 0, sz, sz);
                t.drawImage(B.src, x0, y0, sz, sz, 0, 0, sz, sz);
                t.globalCompositeOperation = 'destination-in';
                t.drawImage(m, 0, 0);
                t.globalCompositeOperation = 'source-over';
                wctx.globalCompositeOperation = 'lighter';
                wctx.drawImage(tmp, x0, y0);
            }
            wctx.restore();
            dirty = dirty ? { x0: Math.min(dirty.x0, x0), y0: Math.min(dirty.y0, y0), x1: Math.max(dirty.x1, x0 + sz), y1: Math.max(dirty.y1, y0 + sz) } : { x0: x0, y0: y0, x1: x0 + sz, y1: y0 + sz };
        }
        var drawing = false, last = null, dirty = null, touch = false;
        function toImg(ev) {
            var r = work.getBoundingClientRect(), off = touch ? PIN_OFFSET : 0;
            return { x: (ev.clientX - r.left) / r.width * W, y: (ev.clientY - off - r.top) / r.height * H, cx: ev.clientX - r.left, cy: ev.clientY - off - r.top, scale: r.width / W };
        }
        function showCursor(pt) {
            var d = B.size * pt.scale;
            ring.style.cssText = 'display:block;width:' + d + 'px;height:' + d + 'px;left:' + (pt.cx - d / 2) + 'px;top:' + (pt.cy - d / 2) + 'px;border-color:' + (B.tool === 'restore' ? '#7ee0a6' : '#f08aa0');
            pin.style.cssText = touch ? 'display:block;left:' + pt.cx + 'px;top:' + pt.cy + 'px' : 'display:none';
        }
        work.addEventListener('pointerdown', function (ev) {
            if (B.tool === 'pan') return;
            ev.preventDefault();
            touch = ev.pointerType === 'touch' || ev.pointerType === 'pen';
            try { work.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
            if (A) {
                [[A.eB, A.eM], [A.rB, A.rM]].forEach(function (p) { var c = p[0].getContext('2d'); c.clearRect(0, 0, W, H); c.drawImage(p[1], 0, 0); });
            } else {
                var bc = backup.getContext('2d');
                bc.clearRect(0, 0, W, H); bc.drawImage(work, 0, 0);
            }
            drawing = true; dirty = null;
            last = toImg(ev);
            showCursor(last);
            stamp(last.x, last.y);
        });
        work.addEventListener('pointermove', function (ev) {
            if (B.tool === 'pan') return;
            if (!drawing) touch = ev.pointerType === 'touch';
            var pt = toImg(ev);
            showCursor(pt);
            if (!drawing) return;
            var dx = pt.x - last.x, dy = pt.y - last.y, dist = Math.sqrt(dx * dx + dy * dy), stepPx = Math.max(1, B.size / 5);
            for (var t = stepPx; t <= dist; t += stepPx) stamp(last.x + dx * t / dist, last.y + dy * t / dist);
            if (dist >= stepPx) last = pt;
        });
        function endStroke() {
            if (!drawing) return;
            drawing = false;
            if (dirty) {
                var x0 = clamp(dirty.x0, 0, W), y0 = clamp(dirty.y0, 0, H), x1 = clamp(dirty.x1, 0, W), y1 = clamp(dirty.y1, 0, H);
                if (x1 > x0 && y1 > y0) {
                    if (A) B.undo.push({ x: x0, y: y0, e: A.eB.getContext('2d').getImageData(x0, y0, x1 - x0, y1 - y0), r: A.rB.getContext('2d').getImageData(x0, y0, x1 - x0, y1 - y0) });
                    else B.undo.push({ x: x0, y: y0, data: backup.getContext('2d').getImageData(x0, y0, x1 - x0, y1 - y0) });
                    if (B.undo.length > 60) B.undo.shift();
                    B.changed = true;
                }
            }
            drawBar();
        }
        work.addEventListener('pointerup', endStroke);
        work.addEventListener('pointercancel', endStroke);
        work.addEventListener('pointerleave', function () { if (!drawing) { ring.style.display = 'none'; pin.style.display = 'none'; } });
        function undoStroke() {
            var u = B.undo.pop();
            if (!u) return;
            if (A) { A.eM.getContext('2d').putImageData(u.e, u.x, u.y); A.rM.getContext('2d').putImageData(u.r, u.x, u.y); redraw(); }
            else wctx.putImageData(u.data, u.x, u.y);
            drawBar();
        }
        function onKey(ev) {
            if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'z' || ev.key === 'Z')) { ev.preventDefault(); undoStroke(); }
            else if (ev.key === 'Escape') close(false);
        }
        document.addEventListener('keydown', onKey);
        window.addEventListener('resize', fit);
        function close(save) {
            document.removeEventListener('keydown', onKey);
            window.removeEventListener('resize', fit);
            ov.remove();
            document.body.style.overflow = '';
            S.brush = null;
            if (A) {
                if (A.raf) cancelAnimationFrame(A.raf);
                closeDecoder(A.D); closeDecoder(A.DO);
                if (save && B.changed) {
                    editAnimated({ needOrig: A.usedRestore, msg: 'انحفظ التفريغ اليدوي على كل الإطارات ✓', op: function (c, w, hh, i, ocv) { applyMasks(c, ocv); } });
                }
                return;
            }
            if (save && B.changed) commitCanvas(work, 'انحفظ التفريغ اليدوي ✓');
        }
        drawBar();
        setBg('checker');
        fit();
    }

    function clearHoles() {
        if (!S.img || !S.layout) return;
        var keys = S.kind === 'elim' ? ['actor', 'target'] : S.kind === 'win' ? ['photo'] : ['avatar'];
        var cut = function (ctx) {
            ctx.save();
            ctx.globalCompositeOperation = 'destination-out';
            keys.forEach(function (k) {
                var b = S.layout[k];
                ctx.beginPath();
                ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, Math.max(1, b.w / 2 - 1), Math.max(1, b.h / 2 - 1), 0, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.restore();
        };
        if (S.img.animated) {
            if (!animEditOk()) return;
            keepOriginal();
            editAnimated({ op: cut, msg: 'تفرّغ داخل الدوائر بكل الإطارات ✓' });
            return;
        }
        keepOriginal();
        var cv = imageCanvas(), ctx = cv.getContext('2d');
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
    function loadAudioFile(file, fromVideo, quiet) {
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
            if (quiet) { renderStatus(); return; }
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
        S.busy = true; S.status = 'أجهّز الصورة…'; renderStatus();
        var imageUrl;
        var imgP = compressStatic().catch(function () {}).then(function () {
            S.status = 'أرفع الصورة…'; renderStatus();
            return S.img.file ? uploadFile('image', S.img.file, 'design.' + extOf(S.img.file, S.img.fileName)) : S.img.remoteUrl;
        });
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
        S.kind = kind || S.kind; S.previewMode = 'auto'; S.hold = 0; clearVideo(); S.name = ''; S.editingId = null; S.img = null; S.original = null; S.layout = null; S.zoom = 1;
        S.opt = { text: true, detail: true, names: false };
        S.lines = [{ i: 0, on: true }, { i: 1, on: true }, { i: 2, on: true }];
        S.sel = null; S.history = [];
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
        S.zoom = L.zoom > 1 ? Math.min(1.5, L.zoom) : 1;
        S.hold = L.holdMs > 0 ? Math.min(MAX_CARD_MS, L.holdMs) : 0;
        S.effects = { glow: Boolean(d.effects && d.effects.glow), glowColor: (d.effects && d.effects.glow) || '#ffd166', shine: Boolean(d.effects && d.effects.shine), butterflies: Boolean(d.effects && d.effects.butterflies) };
        if (d.soundUrl) {
            S.sound = { blob: null, src: d.soundUrl, remoteUrl: d.soundUrl, seconds: L.soundMs ? L.soundMs / 1000 : null };
            if (!S.sound.seconds) soundSeconds(S.sound);
        }
        S.status = 'أحمّل التصميم…'; S.view = 'new'; render();
        loadRemoteImage(d.imageUrl, d.width, d.height, function () {
            var def = defaultLayout(d.kind, d.width, d.height);
            S.layout = {};
            BOXES[d.kind].forEach(function (b) { S.layout[b.k] = L[b.k] || def[b.k]; });
            if (L.animMs > 0) { S.img.animMs = L.animMs; S.img.animated = true; }
            if (d.kind === 'elim') { S.opt.text = Boolean(L.text); S.opt.names = Boolean(L.actorName || L.targetName); if (!S.opt.names) namesUnderHoles(); }
            if (d.kind === 'win') {
                S.opt.detail = Boolean(L.detail);
                var order = Array.isArray(L.lines) ? L.lines : [0, 1, 2];
                S.lines = order.map(function (i) { return { i: i, on: true }; })
                    .concat([0, 1, 2].filter(function (i) { return order.indexOf(i) === -1; }).map(function (i) { return { i: i, on: false }; }));
            }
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
            if (!r || !r.success) { toast(err(r), true); c.list = []; c.shared = []; } else { c.list = r.codes || []; c.shared = r.shared || []; }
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
            c.outShared = 0;
            toast('انولّد ' + c.out.length + ' كود ✓');
            loadCodes();
        });
    }

    function makeSharedCode(uses, note) {
        var c = S.codes;
        if (!c || c.busy) return;
        c.busy = true; render();
        api('/api/admin/designs/shared-code', { id: c.id, uses: uses, note: note }).then(function (r) {
            c.busy = false;
            if (!r || !r.success) { toast(err(r), true); render(); return; }
            c.out = [r.code];
            c.outShared = r.maxUses;
            toast('انولّد الكود ✓ (' + r.maxUses + ' استخدام)');
            loadCodes();
        });
    }

    /* الباكجات: أكثر من تصميم بكود واحد */
    function loadPackages() {
        return api('/api/admin/designs/packages').then(function (r) {
            S.packages = r && r.success ? (r.packages || []) : [];
            if (!r || !r.success) toast(err(r), true);
            render();
        });
    }
    function createPackage() {
        var p = S.pkg;
        if (!p || p.busy) return;
        if (!p.name.trim()) { toast('اكتب اسم الباكج.', true); return; }
        if (p.ids.length < 2) { toast('اختر تصميمين على الأقل.', true); return; }
        p.busy = true; render();
        api('/api/admin/designs/packages/create', { name: p.name, ids: p.ids }).then(function (r) {
            p.busy = false;
            if (!r || !r.success) { toast(err(r), true); render(); return; }
            S.pkg = null;
            toast('انسوى الباكج ✓ — ولّد له كود');
            loadPackages();
        });
    }
    function packageCode(pk, uses, note) {
        if (pk.busy) return;
        pk.busy = true; render();
        api('/api/admin/designs/packages/code', { bundleId: pk.id, uses: uses, note: note }).then(function (r) {
            pk.busy = false;
            if (!r || !r.success) { toast(err(r), true); render(); return; }
            S.pkgOut = { id: pk.id, code: r.code, maxUses: r.maxUses };
            toast('انولّد الكود ✓');
            loadPackages();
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
        var holesTxt = kind === 'elim' ? ' and the inside of BOTH photo circles' : ' and the inside of the photo circle';
        var KEEP = 'Keep this design EXACTLY the same — same shapes, colors, details, text, proportions and size. ';
        var CRISP = 'Every edge of the design must be crisp and clean against the background: no drop shadow, no outer glow, no smoke, sparkles or particles floating on the background, no blur, no gradient, no texture, no vignette on the background area.';
        list.push(['تحويل تصميم جاهز لخلفية خضراء (للتفريغ)', KEEP + 'Only replace the background' + holesTxt + ' with a perfectly flat solid pure green #00FF00 (RGB 0,255,0). ' + CRISP + ' Do not use green anywhere inside the design. Do not change anything else.',
            'لتصميم عندك بخلفية مزحومة أو بيضاء أو مربعات: ارفعه لـGrok (تعديل صورة) مع البرومت، وبعدها «فرّغ الخلفية» هنا — أدق نتيجة.']);
        list.push(['نفس الشي بخلفية وردية (لو التصميم فيه أخضر)', KEEP + 'Only replace the background' + holesTxt + ' with a perfectly flat solid pure magenta #FF00FF (RGB 255,0,255). ' + CRISP + ' Do not use pink, magenta or purple anywhere inside the design. Do not change anything else.',
            'لو التصميم أخضر أو فيه زمرد — الأخضر بيتفرّغ معه. الوردي يتفرّغ بنفس الدقة.']);
        list.push(['تفريغ الفتحات بس (الدوائر)', KEEP + 'Fill ONLY the empty inside of ' + (kind === 'elim' ? 'both circular photo frames' : 'the circular photo frame') + ' with flat solid pure green #00FF00, right up to the inner edge of the rim, with no shadow or gradient inside. Keep the background exactly as it is.',
            'لو الخلفية مفرّغة أصلاً بس الدائرة معبّاة (صورة أو لون): بعدها «فرّغ داخل الدوائر» أو «فرّغ الخلفية» بطريقة «كل اللون».']);
        list.push(['تنظيف الحواف (ظل/توهج/دخان على الخلفية)', KEEP + 'Remove every shadow, glow, smoke, light rays, sparkles and particles that spread outside the design onto the background, so the outline of the design is sharp and solid. Put the design on a perfectly flat solid pure green #00FF00 background. Keep all effects that are INSIDE the design.',
            'لما يطلع حول التصميم هالة أو ظل يخرّب التفريغ ويخلي أثر أخضر/أسود.']);
        list.push(['تصميم بأطراف ناعمة (ريش/شعر/نار/أجنحة)', KEEP + 'Make the thin parts (feathers, hair, flames, wings, filigree) solid and opaque with clean defined outlines — no semi-transparent wisps fading into the background, no motion blur. Put the design on a perfectly flat solid pure green #00FF00 background with no green spill on the design edges.',
            'الأجزاء الشفافة الناعمة ما تتفرّغ بدقة — البرومت يخليها حادة وواضحة.']);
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
            h('button', { type: 'button', class: S.view === 'pending' ? 'on' : '', text: 'بانتظار الموافقة (' + pendingCount + ')', onclick: function () { S.view = 'pending'; render(); } }),
            h('button', { type: 'button', class: S.view === 'packages' ? 'on' : '', text: 'الباكجات' + (S.packages ? ' (' + S.packages.length + ')' : ''), onclick: function () { S.view = 'packages'; render(); if (!S.packages) loadPackages(); } })
        ]));
        if (!S.configured) app.appendChild(h('div', { class: 'chk warn' }, [h('span', { class: 'i', text: '⚠' }), h('span', { class: 't', text: ERR.uploads_not_configured })]));
        if (S.view === 'list' || S.view === 'pending') { app.appendChild(listView(S.view === 'pending')); return; }
        if (S.view === 'packages') { app.appendChild(packagesView()); return; }

        var left = h('div', { class: 'stack' }, [kindCard(), sizesCard(), promptsCard(), imageCard()]);
        if (S.img) {
            left.appendChild(bgCard());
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
                        S.kind = k; S.previewMode = 'auto';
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

    // المقاسات بقسم مطوي لحاله.
    function sizesCard() {
        var r = KINDS[S.kind].rec;
        var sizes = S.kind === 'elim' ? [['الصورة', r.w + '×' + r.h, 'أفقية. أغلب البطاقات الحالية 1642×958.'], ['الدائرتين', '≈ 330×330', 'نفس الحجم، يمين = اللي أقصى'], ['شريط الجملة', '≈ 680×110', 'تحت بالنص']]
            : S.kind === 'win' ? [['الصورة', r.w + '×' + r.h, 'طولية 2:3 مثل البطاقات الحالية.'], ['الدائرة', '≈ 460×460', 'فوق بالنص'], ['شريط الاسم', '≈ 600×95', ''], ['كرت النقاط', '≈ 650×200', 'اختياري']]
            : [['اللوحة', r.w + '×' + r.h, 'الإطار نفسه شريط بالنص'], ['شريط الإطار', '≈ 1450×480', 'نسبة 3:1 تقريباً — مثل بطاقة اللوبي'], ['الدائرة', '≈ 330×330', 'يسار الشريط'], ['لوح الاسم', '≈ 880×160', 'يمين الدائرة']];
        return h('details', { class: 'card', open: S.img ? null : true }, [
            h('summary', null, [h('span', null, ['📐 المقاسات المناسبة'])]),
            h('div', { class: 'sizes' }, sizes.map(function (x) { return h('div', null, [h('small', { text: x[0] }), h('b', { text: x[1] }), x[2] ? h('small', { text: x[2] }) : null]); })),
            h('p', { class: 'hint', text: 'الصيغ: PNG أو WebP (ثابتة أو متحركة) أو GIF أو JPG، لين 15MB. الأفضل WebP مفرّغ تحت 3MB عشان يطلع بسرعة على الجوالات وبالبث.' })
        ]);
    }

    // وش الخلفيات اللي تتفرّغ هنا بدقة عالية — يطلع بقسم البرومتات وقسم التفريغ.
    var BG_GUIDE = [
        ['ok', 'أخضر صافي #00FF00', 'الأفضل والأدق. حتى الحواف الناعمة والفراغات الصغيرة بين الحروف تتفرّغ نظيفة.'],
        ['ok', 'وردي (ماجنتا) صافي #FF00FF', 'نفس الدقة. استخدمه لو التصميم فيه أخضر.'],
        ['ok', 'أزرق صافي #0000FF', 'دقيق، لو التصميم ما فيه أزرق.'],
        ['warn', 'أبيض أو أسود سادة', 'يتفرّغ من الأطراف بس، ويخرب لو التصميم فيه نفس اللون عند الحواف (ذهب فاتح، ظلال سودا). حوّله أخضر بالبرومت أفضل.'],
        ['bad', 'تدرّج، أو ظل/توهج على الخلفية، أو نقشة، أو صورة', 'ما يتفرّغ بدقة. استخدم برومت «تحويل لخلفية خضراء» أول.'],
        ['bad', 'مربعات «شفافية» مرسومة', 'Grok أحياناً يرسم مربعات رمادية بدل الشفافية — هذي جزء من الصورة ومو شفافة. اطلب خلفية خضراء بدالها.']
    ];
    function bgGuide(open) {
        return h('details', { class: 'pr', open: open ? true : null }, [
            h('summary', null, [h('b', { text: '🎯 وش الخلفيات اللي تتفرّغ بدقة عالية؟' })]),
            h('div', { class: 'checks' }, BG_GUIDE.map(function (g) {
                return h('div', { class: 'chk ' + g[0] }, [h('span', { class: 'i', text: { ok: '✓', warn: '!', bad: '✕' }[g[0]] }), h('span', { class: 't' }, [g[1], h('small', { text: g[2] })])]);
            }))
        ]);
    }

    // البرومتات بقسم لحاله: كل عنوان مطوي، تضغطه يفتح البرومت تحته.
    function promptsCard() {
        var list = prompts(S.kind);
        return h('details', { class: 'card', open: S.img ? null : true }, [
            h('summary', null, [h('span', null, ['📝 برومتات Grok (' + list.length + ')'])]),
            h('p', { class: 'hint', text: 'اضغط العنوان يفتح البرومت. «نسخ» وألصقه بـGrok، وبعدين ارفع الناتج هنا.' }),
            bgGuide(false)
        ].concat(list.map(function (p) {
            return h('details', { class: 'pr' }, [
                h('summary', null, [h('b', { text: p[0] })]),
                h('div', { class: 'prompt' }, [
                    h('div', { class: 'hdr' }, [h('small', { text: p[2] }), h('button', { type: 'button', class: 'btn sm primary', text: 'نسخ', onclick: function () { copyText(p[1]); } })]),
                    h('pre', { text: p[1] })
                ])
            ]);
        })));
    }
    function videoPanel() {
        var V = S.vid, n = videoFrames(), sz = videoSize(false);
        var shown = h('video', { src: V.url, muted: true, autoplay: true, loop: true, playsinline: true, class: 'vid-src' });
        shown.muted = true;
        var keyCv = h('canvas', { class: 'vid-key checker' });
        var num = function (val, on) {
            var i = h('input', { type: 'number', min: '0', max: String(Math.floor(V.dur * 10) / 10), step: '0.1', value: String(Math.round(val * 10) / 10), style: 'width:72px' });
            i.addEventListener('change', function () { on(Number(i.value) || 0); render(); });
            return i;
        };
        var kids = [
            h('div', { class: 'vid-row' }, [h('div', { class: 'vid-box' }, [shown, h('small', { text: 'الفيديو' })]), h('div', { class: 'vid-box' }, [keyCv, h('small', { text: V.key ? 'بعد التفريغ' : 'بدون تفريغ' })])]),
            h('p', { class: 'hint', text: V.w + '×' + V.h + ' · ' + V.dur.toFixed(1) + ' ث — نحوّله لصورة WebP متحركة شفافة (' + sz.w + '×' + sz.h + '، ' + n + ' إطار). أقصى مدة ' + MAX_VIDEO_SEC + ' ث. صوت الفيديو ينكتم — أضف الصوت من خطوة «الصوت» تحت.' }),
            row('المقطع', 'من ثانية — لين ثانية', [num(V.start, function (v) { V.start = clamp(v, 0, Math.max(0, V.dur - 0.2)); V.end = clamp(V.end, V.start + 0.2, Math.min(V.dur, V.start + MAX_VIDEO_SEC)); }), h('span', { text: '←' }),
                num(V.end, function (v) { V.end = clamp(v, V.start + 0.2, Math.min(V.dur, V.start + MAX_VIDEO_SEC)); })]),
            row('شيل لون الخلفية', 'للفيديو اللي خلفيته لون واحد (أسود/أخضر/أبيض)', [toggle(V.key, function (v) { V.key = v; render(); })])
        ];
        if (V.key) {
            kids.push(row('لون الخلفية', S.bg.color, [h('span', { class: 'swatch', style: 'background:' + S.bg.color }), colorInput(S.bg.color, function (v) { S.bg.color = v; S.bg.mode = isChroma(v) ? 'all' : 'smart'; videoKeyPreview(keyCv); })]));
            kids.push(row('الحساسية', 'أعلى = يشيل ألوان أقرب للخلفية', [(function () {
                var out = h('b', { text: String(S.bg.tol), style: 'min-width:28px;text-align:center' });
                var r = h('input', { type: 'range', min: '5', max: '160', value: String(S.bg.tol) });
                r.addEventListener('input', function () { S.bg.tol = Number(r.value); out.textContent = r.value; });
                r.addEventListener('change', function () { videoKeyPreview(keyCv); });
                return h('span', { class: 'rng' }, [r, out]);
            })()]));
        }
        kids.push(row('الحركة', 'إطار بالثانية — أكثر = أنعم وأثقل', [pills([[10, '10'], [15, '15'], [20, '20']], V.fps, function (v) { V.fps = v; render(); })]));
        kids.push(row('الجودة', 'أعلى = أوضح وأثقل', [pills(Object.keys(VQ).map(function (k) { return [k, VQ[k].label]; }), V.q, function (v) { V.q = v; render(); })]));
        kids.push(V.busy ? h('p', { class: 'hint', id: 'vidProg', text: 'أحوّل… ' + V.progress + '%' }) :
            h('div', { class: 'btns' }, [
                h('button', { type: 'button', class: 'btn primary', text: S.img ? '🎞 أعد التحويل بالإعدادات الجديدة' : '🎞 حوّل لصورة متحركة', onclick: function () { convertVideo(false); } }),
                h('button', { type: 'button', class: 'btn sm danger', text: 'شيل الفيديو', onclick: function () { clearVideo(); render(); } })
            ]));
        setTimeout(function () { videoKeyPreview(keyCv); }, 0);
        return h('div', { class: 'vid-panel' }, kids);
    }

    function imageCard() {
        var input = h('input', { type: 'file', accept: 'image/png,image/webp,image/gif,image/jpeg,video/mp4,video/webm,video/quicktime', style: 'display:none' });
        input.addEventListener('change', function () { pickDesignFile(input.files[0]); input.value = ''; });
        var drop = h('div', { class: 'drop', role: 'button', tabindex: '0', onclick: function () { input.click(); } }, [
            h('span', { style: 'font-size:28px', text: '⬆️' }),
            h('b', { text: S.img || S.vid ? 'بدّل الصورة أو الفيديو' : 'اختر صورة أو فيديو التصميم' }),
            h('span', { class: 'hint', text: 'أو اسحبه وأفلته هنا · الفيديو يتحوّل لصورة متحركة شفافة' })
        ]);
        ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
        ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
        drop.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files[0]) pickDesignFile(e.dataTransfer.files[0]); });
        var kids = [h('h2', null, [h('span', { class: 'n', text: '2' }), 'الصورة أو الفيديو']), drop, input];
        if (S.vid) kids.push(videoPanel());
        if (S.img) {
            var rec = KINDS[S.kind].rec;
            kids.push(h('div', { class: 'checks' }, checks().map(function (c) {
                var icon = { ok: '✓', warn: '!', bad: '✕', info: 'i' }[c[0]];
                return h('div', { class: 'chk ' + c[0] }, [h('span', { class: 'i', text: icon }), h('span', { class: 't' }, [c[1], c[2] ? h('small', { text: c[2] }) : null])]);
            })));
            var tools = [];
            if (S.img.w > rec.w * 1.15 || S.img.h > rec.h * 1.15) tools.push(h('button', { type: 'button', class: 'btn sm', text: 'صغّر للمقاس المقترح', onclick: resizeToRec }));
            if (S.original) tools.push(h('button', { type: 'button', class: 'btn sm danger', text: 'رجّع الصورة الأصلية', onclick: restoreOriginal }));
            if (tools.length) kids.push(h('div', { class: 'btns' }, tools));
        }
        return h('section', { class: 'card' }, kids);
    }

    function bgCard() {
        var modeHint = { smart: 'المتصل بالأطراف + الفراغات الصغيرة اللي لونها نفس الخلفية بالضبط (بين الحروف والزخارف)', edges: 'المتصل بالأطراف بس: ما يلمس نفس اللون داخل التصميم', all: 'كل مكان فيه هاللون (يفرّغ الدوائر الخضراء بعد)' };
        return h('section', { class: 'card' }, [
            h('h2', null, [h('span', { class: 'n', text: '3' }), 'تفريغ الخلفية']),
            h('p', { class: 'hint', text: 'لون الخلفية ينقرأ تلقائياً من أطراف الصورة. تقدر تختار لون ثاني، أو تضغط «التقط من الصورة» وبعدها تلمس الخلفية بالمعاينة تحت. بعد التفريغ نظّف أي بقايا صغيرة بـ«تفريغ يدوي».' }),
            bgGuide(false),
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
            row('طريقة التفريغ', modeHint[S.bg.mode], [
                pills([['smart', 'ذكي'], ['edges', 'من الأطراف'], ['all', 'كل اللون']], S.bg.mode, function (v) { S.bg.mode = v; render(); })
            ]),
            row('نعومة الحواف', 'حواف ناعمة ويشيل الأثر الأخضر حول التصميم', [toggle(S.bg.soft, function (v) { S.bg.soft = v; })]),
            row('شيل النقاط الصغيرة', 'بقايا خلفية صغيرة باقية لحالها', [toggle(S.bg.specks, function (v) { S.bg.specks = v; })]),
            h('div', { class: 'btns' }, [
                h('button', { type: 'button', class: 'btn primary', text: 'فرّغ الخلفية', onclick: removeBackground }),
                h('button', { type: 'button', class: 'btn', text: '🖌️ تفريغ يدوي (فرشاة)', onclick: openBrush }),
                S.layout ? h('button', { type: 'button', class: 'btn', text: 'فرّغ داخل الدوائر', onclick: clearHoles }) : null,
                S.history.length ? h('button', { type: 'button', class: 'btn', text: '↩ تراجع (' + S.history.length + ')', onclick: undo }) : null,
                S.original ? h('button', { type: 'button', class: 'btn danger', text: 'رجوع للأصل', onclick: restoreOriginal }) : null
            ])
        ]);
    }
    function layoutCard() {
        var stage = h('div', { class: 'stage checker' + (S.bg.picking ? ' pick' : ''), tabindex: '0' });
        var img = h('img', { src: S.img.src, alt: '' });
        stage.appendChild(img);
        if (S.bg.picking) img.addEventListener('click', function (e) { pickColorAt(e, img); });
        refs.boxes = {};
        var shown = BOXES[S.kind].filter(boxOn);
        if (S.sel && !shown.some(function (b) { return b.k === S.sel; })) S.sel = null;
        if (!S.bg.picking) {
            shown.forEach(function (def) {
                var el = h('div', { class: 'bx' + (def.circle ? ' circle' : '') + (def.band ? ' band' : '') + (S.sel === def.k ? ' sel' : ''), style: '--c:' + def.c });
                el.appendChild(h('span', { class: 'tag', text: def.label }));
                (def.band ? ['n', 's'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']).forEach(function (hd) {
                    var handle = h('i', { class: 'hd ' + hd });
                    handle.addEventListener('pointerdown', function (e) { selectBox(def.k); startDrag(e, def, hd, stage); });
                    el.appendChild(handle);
                });
                el.addEventListener('pointerdown', function (e) { if (e.target === el) { selectBox(def.k); startDrag(e, def, 'move', stage); } });
                stage.appendChild(el);
                refs.boxes[def.k] = el;
                placeBox(def.k);
            });
        }
        // الأسهم: تحريك المربع المختار بكسل بكسل (Shift = 10).
        stage.addEventListener('keydown', function (e) {
            var dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
            if (!dir || !S.sel) return;
            e.preventDefault();
            nudge(dir[0] * (e.shiftKey ? 10 : 1), dir[1] * (e.shiftKey ? 10 : 1));
        });
        var optRows = [], seenOpt = {};
        BOXES[S.kind].forEach(function (b) {
            if (!b.optional || seenOpt[optKey(b)]) return;
            seenOpt[optKey(b)] = true;
            optRows.push(row(b.opt === 'names' ? 'اسم تحت كل دائرة' : b.label, b.optional, [toggle(S.opt[optKey(b)], function (v) {
                S.opt[optKey(b)] = v;
                if (v && b.opt === 'names') namesUnderHoles();
                render();
            })]));
        });
        var colorRows = [row(S.kind === 'frame' ? 'لون الاسم' : 'لون النص', null, [colorInput(S.colors.textColor, function (v) { S.colors.textColor = v; schedulePreview(); })])];
        if (S.kind === 'win' && S.opt.detail) colorRows.push(row('لون النقاط', null, [colorInput(S.colors.detailColor, function (v) { S.colors.detailColor = v; schedulePreview(); })]));
        if (S.kind !== 'frame') colorRows.push(row('خلفية الصورة', 'تطلع لو اللاعب بدون صورة', [colorInput(S.colors.avatarBg, function (v) { S.colors.avatarBg = v; schedulePreview(); })]));
        return h('section', { class: 'card' }, [
            h('h2', null, [h('span', { class: 'n', text: '4' }), 'أماكن الصور والاسم']),
            h('p', { class: 'hint', text: 'اسحب كل مربع لمكانه، وكبّره أو صغّره من النقاط البيضاء (الزوايا والأطراف). اضغط على مربع عشان تظبطه بالأرقام أو بالأسهم. الدوائر: صورة اللاعب تنحط ورا التصميم بالضبط داخلها.' + (S.kind === 'frame' ? ' «حدود الإطار» = الشريط اللي يبان باللوبي (فوق وتحت).' : '') }),
            h('div', { class: 'legend' }, shown.map(function (b) {
                return h('button', { type: 'button', class: 'lg' + (S.sel === b.k ? ' on' : ''), onclick: function () { selectBox(b.k); } }, [h('i', { style: 'background:' + b.c }), b.label]);
            })),
            stage,
            numbersPanel(),
            row('الدوائر تبقى دائرة', S.lockRound ? 'السحب يحافظ على دائرة كاملة' : 'حر: تقدر تخليها بيضاوية', [toggle(S.lockRound, function (v) { S.lockRound = v; })]),
            h('div', { class: 'btns' }, [
                h('button', { type: 'button', class: 'btn sm', text: '🎯 اكتشف الدوائر تلقائياً', onclick: function () { if (autoDetect(false)) render(); } }),
                h('button', { type: 'button', class: 'btn sm', text: 'رجّع الأماكن الافتراضية', onclick: function () { S.layout = defaultLayout(S.kind, S.img.w, S.img.h); render(); } })
            ])
        ].concat(optRows, S.kind === 'win' && S.opt.detail ? [linesPanel()] : [], colorRows));
    }

    function selectBox(k) {
        if (S.sel === k) return;
        S.sel = k;
        Object.keys(refs.boxes || {}).forEach(function (key) { refs.boxes[key].classList.toggle('sel', key === k); });
        document.querySelectorAll('.legend .lg').forEach(function (b, i) { b.classList.toggle('on', BOXES[S.kind].filter(boxOn)[i].k === k); });
        if (refs.nums) refs.nums.replaceWith(numbersPanel());
    }
    function defOf(k) { return BOXES[S.kind].filter(function (b) { return b.k === k; })[0]; }
    function setBox(k, b) {
        var def = defOf(k), W = S.img.w, H = S.img.h;
        b = { x: b.x, y: b.y, w: Math.max(4, b.w), h: Math.max(4, b.h) };
        if (def.band) { b.x = 0; b.w = W; }
        b.x = clamp(b.x, -b.w * 0.1, W - b.w * 0.9);
        b.y = clamp(b.y, -b.h * 0.1, H - b.h * 0.9);
        S.layout[k] = b;
        placeBox(k);
        syncNumbers();
        schedulePreview();
    }
    function nudge(dx, dy) {
        var b = S.layout[S.sel];
        if (b) setBox(S.sel, { x: b.x + dx, y: b.y + dy, w: b.w, h: b.h });
    }
    function resizeBy(d) {
        var b = S.layout[S.sel], def = defOf(S.sel);
        if (!b) return;
        var dw = def.band ? 0 : d, dh = d * (def.circle && S.lockRound ? 1 : b.h / b.w);
        setBox(S.sel, { x: b.x - dw / 2, y: b.y - dh / 2, w: b.w + dw, h: b.h + dh });
    }
    // خانات X/Y/العرض/الطول + أسهم للمربع المختار.
    function numbersPanel() {
        var k = S.sel, b = k && S.layout[k], def = k && defOf(k);
        if (!b) return (refs.nums = h('div', { class: 'nums hint', text: 'اضغط على أي مربع (أو اسمه فوق) عشان تحرّكه بالأسهم أو تكتب مكانه بالأرقام.' }));
        var inputs = {};
        var field = function (key, label) {
            var i = h('input', { type: 'number', step: '1', value: String(Math.round(b[key])), 'aria-label': label });
            i.addEventListener('change', function () {
                var v = Number(i.value);
                if (!isFinite(v)) return;
                var nb = Object.assign({}, S.layout[k]);
                nb[key] = v;
                if (def.circle && S.lockRound && (key === 'w' || key === 'h')) { nb.w = v; nb.h = v; }
                setBox(k, nb);
            });
            inputs[key] = i;
            return h('label', { class: 'num' }, [h('span', { text: label }), i]);
        };
        var step = function (dx, dy, t) { return h('button', { type: 'button', class: 'btn sm', text: t, onclick: function () { nudge(dx, dy); } }); };
        var panel = h('div', { class: 'nums', style: '--c:' + def.c }, [
            h('div', { class: 'nums-h' }, [h('b', { text: def.label }), h('span', { class: 'hint', text: 'الأسهم: بكسل · Shift: 10' })]),
            h('div', { class: 'nums-row' }, [field('x', 'X'), field('y', 'Y'), def.band ? null : field('w', 'العرض'), field('h', 'الطول')]),
            h('div', { class: 'nums-row' }, [
                h('span', { class: 'pad' }, [step(0, -1, '↑'), step(1, 0, '→'), step(-1, 0, '←'), step(0, 1, '↓')]),
                h('span', { class: 'pad' }, [
                    h('button', { type: 'button', class: 'btn sm', text: 'كبّر', onclick: function () { resizeBy(Math.max(2, Math.round(S.img.w / 200))); } }),
                    h('button', { type: 'button', class: 'btn sm', text: 'صغّر', onclick: function () { resizeBy(-Math.max(2, Math.round(S.img.w / 200))); } })
                ])
            ])
        ]);
        refs.numInputs = inputs;
        return (refs.nums = panel);
    }
    function syncNumbers() {
        var b = S.sel && S.layout[S.sel], inp = refs.numInputs;
        if (!b || !inp) return;
        Object.keys(inp).forEach(function (key) { if (document.activeElement !== inp[key]) inp[key].value = String(Math.round(b[key])); });
    }

    // بطاقة الفوز: أي أسطر تطلع بكرت النقاط وبأي ترتيب.
    function linesPanel() {
        var move = function (idx, d) {
            var j = idx + d;
            if (j < 0 || j >= S.lines.length) return;
            var t = S.lines[idx]; S.lines[idx] = S.lines[j]; S.lines[j] = t;
            render();
        };
        return h('div', { class: 'lines' }, [
            h('div', { class: 'nums-h' }, [h('b', { text: 'أسطر كرت النقاط' }), h('span', { class: 'hint', text: 'شيل أي سطر، ورتّبها بالأسهم. أول سطر يطلع أكبر.' })])
        ].concat(S.lines.map(function (l, idx) {
            return h('div', { class: 'row' }, [
                h('span', { class: 'lbl' }, [h('b', { text: (idx + 1) + '. ' + WIN_LINES[l.i], style: l.on ? null : 'opacity:.45;text-decoration:line-through' })]),
                h('span', { class: 'ctl' }, [
                    h('button', { type: 'button', class: 'btn sm', text: '↑', 'aria-label': 'فوق', disabled: idx ? null : 'disabled', onclick: function () { move(idx, -1); } }),
                    h('button', { type: 'button', class: 'btn sm', text: '↓', 'aria-label': 'تحت', disabled: idx < S.lines.length - 1 ? null : 'disabled', onclick: function () { move(idx, 1); } }),
                    toggle(l.on, function (v) { l.on = v; schedulePreview(); })
                ])
            ]);
        })).concat([h('p', { class: 'hint', text: 'ملاحظة: بعض الألعاب ما ترسل سطر «اسم اللعبة»، واللاعب بدون حساب يطلع له «الترتيب» أول بدل النقاط.' })]));
    }
    function placeBox(k) {
        var el = refs.boxes && refs.boxes[k], b = S.layout[k];
        if (!el || !b) return;
        el.style.left = (b.x / S.img.w * 100) + '%';
        el.style.top = (b.y / S.img.h * 100) + '%';
        el.style.width = (b.w / S.img.w * 100) + '%';
        el.style.height = (b.h / S.img.h * 100) + '%';
        // مربع صغير بالشاشة: نخفي مقابض الأطراف عشان ما تتزاحم (الزوايا تكفي).
        var fitHandles = function () {
            var r = el.getBoundingClientRect();
            if (!r.width) return;
            el.classList.toggle('short', r.height < 60);
            el.classList.toggle('narrow', r.width < 60);
        };
        if (el.isConnected) fitHandles(); else requestAnimationFrame(fitHandles);
    }

    function startDrag(e, def, mode, stage) {
        e.preventDefault(); e.stopPropagation();
        try { stage.focus({ preventScroll: true }); } catch (er) { /* ignore */ }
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
                // 8 مقابض: الزوايا تكبّر بالاتجاهين، والأطراف باتجاه واحد.
                var west = mode.indexOf('w') >= 0, east = mode.indexOf('e') >= 0, north = mode.indexOf('n') >= 0, south = mode.indexOf('s') >= 0;
                var nw = b0.w, nh = b0.h;
                if (west) nw = b0.w - dx; else if (east) nw = b0.w + dx;
                if (north) nh = b0.h - dy; else if (south) nh = b0.h + dy;
                nw = clamp(nw, min, W * 1.1); nh = clamp(nh, min, H * 1.1);
                if (def.circle && S.lockRound) {
                    var sz = (west || east) && (north || south) ? Math.max(nw, nh) : (west || east) ? nw : nh;
                    nw = nh = sz;
                }
                b.w = nw; b.h = nh;
                b.x = west ? b0.x + b0.w - nw : (east ? b0.x : b0.x + (b0.w - nw) / 2);
                b.y = north ? b0.y + b0.h - nh : (south ? b0.y : b0.y + (b0.h - nh) / 2);
            }
            if (def.band) { b.x = 0; b.w = W; }
            S.layout[def.k] = b;
            placeBox(def.k);
            syncNumbers();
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
    // مدة صوت محفوظ (للتصاميم القديمة اللي ما انحفظ فيها طول الصوت).
    function soundSeconds(snd) {
        if (typeof Audio === 'undefined') return;
        var a = new Audio(); a.preload = 'metadata';
        a.onloadedmetadata = function () { if (S.sound === snd && isFinite(a.duration) && a.duration > 0) { snd.seconds = a.duration; render(); } };
        a.src = snd.src;
    }
    function soundCard() {
        var kids = [h('h2', null, [h('span', { class: 'n', text: '★' }), 'الصوت']),
            h('p', { class: 'hint', text: 'يشتغل مرة وحدة لما تطلع البطاقة. ارفع ملف صوت، أو فيديو (مثلاً من Grok) ونطلع صوته مباشرة. لين ' + MAX_SOUND_SEC + ' ثانية.' })];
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
        if (S.kind === 'elim' && S.sound && S.sound.seconds && S.img && S.img.animMs && S.sound.seconds * 1000 > cardMs() + 300) {
            kids.push(h('p', { class: 'hint', text: '⏱ الصوت (' + S.sound.seconds.toFixed(1) + ' ث) أطول من مدة البطاقة (' + (cardMs() / 1000).toFixed(1) + ' ث) — يكمل بعد ما تنقفل النافذة. تبيه ينتهي معها؟ طوّل «مدة البطاقة» تحت أو قصّ الصوت.' }));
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

    // حجم العرض بالألعاب: 100–150%، يكبر من الوسط والزخارف اللي تطلع برا ما تنقص.
    function zoomRow() {
        var val = h('b', { text: Math.round(S.zoom * 100) + '%' });
        var r = h('input', { type: 'range', min: '100', max: '150', step: '5', value: String(Math.round(S.zoom * 100)) });
        r.addEventListener('input', function () { S.zoom = Number(r.value) / 100; val.textContent = r.value + '%'; schedulePreview(); });
        return row('حجم العرض', S.kind === 'frame'
            ? 'يكبّر الإطار باللوبي بدون قص. خانة اللاعب باللوبي عرضها ثابت، فالكبير (فوق ~115%) يغطي طرف الإطار اللي جنبه — جرّبه بـ«جرّب بلعبة حقيقية»'
            : 'يكبّر البطاقة بالألعاب بدون قص — شوفه بالمعاينة و«جرّب بلعبة حقيقية»', [val, r]);
    }
    // مدة بطاقة الإقصاء: تبدأ بطول حركة الصورة/الفيديو، والمصمّم يغيّرها (3–15 ث).
    function holdRow() {
        var auto = autoCardMs(), cur = cardMs() || MIN_HOLD_MS;
        var val = h('b', { text: (cur / 1000).toFixed(1) + ' ث' });
        var r = h('input', { type: 'range', min: String(MIN_HOLD_MS), max: String(MAX_CARD_MS), step: '500', value: String(clamp(cur, MIN_HOLD_MS, MAX_CARD_MS)) });
        r.addEventListener('input', function () { S.hold = Number(r.value); val.textContent = (S.hold / 1000).toFixed(1) + ' ث'; });
        r.addEventListener('change', function () { render(); });
        var sub = S.hold > 0 ? 'مدة تحددها أنت' + (auto ? ' (طول الحركة ' + (auto / 1000).toFixed(1) + ' ث)' : '')
            : auto ? 'تلقائي: طول ' + (S.img && S.img.animMs ? 'الحركة' : 'الصوت') + '. الصوت ما يطوّل البطاقة المتحركة.' : 'تلقائي: 3 ثواني (مدة اللعبة العادية).';
        return row('مدة البطاقة', sub, [val, r, S.hold > 0 ? h('button', { type: 'button', class: 'btn sm', text: 'تلقائي', onclick: function () { S.hold = 0; render(); } }) : null]);
    }
    function effectsCard() {
        return h('section', { class: 'card' }, [
            h('h2', null, [h('span', { class: 'n', text: '✨' }), 'المؤثرات']),
            h('p', { class: 'hint', text: 'تشتغل فوق التصميم بكل الألعاب. شوف المعاينة قبل النشر.' }),
            zoomRow(),
            S.kind === 'elim' ? holdRow() : null,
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
            row('الشاشة', null, [pills([['lobby', 'اللوبي'], ['elim', 'الإقصاء'], ['win', 'الفوز'], ['phone', 'البطاقة بالجوال'], ['stream', 'البطاقة بالبث']], pvMode(), function (v) { S.previewMode = v; render(); })]),
            refs.preview,
            h('div', { class: 'btns' }, [
                h('button', { type: 'button', class: 'btn sm', text: '↻ أعد الظهور', onclick: function () { _gf = null; renderPreview(); } }),
                KINDS[S.kind].sound && S.sound ? h('button', { type: 'button', class: 'btn sm', text: '🔊 شغّل الصوت', onclick: function () { stopAudio(); _player = new Audio(S.sound.src); _player.play().catch(function () {}); } }) : null,
                S.img && S.layout ? h('button', { type: 'button', class: 'btn sm primary', text: '🎮 جرّب بلعبة حقيقية', onclick: openGameTest }) : null
            ]),
            S.img && S.layout ? h('p', { class: 'hint', text: 'يفتح روليت الإقصاء بتبويب جديد بلاعبين وهميين لابسين تصميمك، فتشوف حجمه وشكله وحركته' + (KINDS[S.kind].sound ? ' وصوته' : '') + ' بشاشة اللعب نفسها. ما يتصل بالبث وما تنحسب نقاط. خلّ هالصفحة مفتوحة وقت التجربة.' }) : null
        ];
        return h('section', { class: 'card' }, kids);
    }

    // «جرّب بلعبة حقيقية»: التصميم الحالي (قبل الحفظ) → روليت الإقصاء بوضع التجربة (js/agp-design-test.js).
    // التصميم الحالي (قبل الحفظ) بالصيغة اللي توصل مع اللاعب — للتجربة والمعاينة (js/agp-design-test.js).
    function gamePayload() {
        var sound = KINDS[S.kind].sound && S.sound ? S.sound.src : null;
        var tpl = buildTemplate(S.img.src, sound);
        var data = { kind: S.kind, name: S.name.trim() || 'تصميمك' };
        if (S.kind === 'frame') data.frame = { frameType: 'custom', frameRef: 'test', imageFilename: S.img.src, tpl: tpl };
        else data.card = { cardKey: 'up-test', tpl: tpl };
        return data;
    }
    function openGameTest() {
        if (!S.img || !S.layout) return;
        var data = gamePayload();
        try { localStorage.setItem('agp:design-test-payload', JSON.stringify(data)); }
        catch (e) { toast('ما قدرت أجهّز التجربة.', true); return; }
        var w = window.open(new URL('games/elimination-roulette/lobby.html?designTest=1', location.href).href, '_blank');
        if (!w) toast('المتصفح منع فتح تبويب جديد — اسمح بالنوافذ المنبثقة وجرّب مرة ثانية.', true);
    }

    var _pv = null;
    function pvMode() { return S.previewMode === 'auto' ? (S.kind === 'frame' ? 'lobby' : S.kind) : S.previewMode; }
    function isGameMode() { var m = pvMode(); return m === 'lobby' || m === 'elim' || m === 'win'; }
    function schedulePreview() { clearTimeout(_pv); _pv = setTimeout(renderPreview, isGameMode() ? 700 : 120); }

    // شاشة روليت الإقصاء الحقيقية مصغّرة (iframe بـ1600×900): اللوبي مليان بلاعبين لابسين إطارات
    // من الموقع وتصميمك بينهم، أو نافذة الإقصاء، أو شاشة الفائز — js/agp-design-test.js (?preview=).
    // ما تنعاد تحميلها إلا لو تغيّر التصميم أو الشاشة.
    var GW = 1600, GH = 900, _gf = null;
    function gamePreview(box) {
        var mode = pvMode();
        var data = gamePayload();
        var json = JSON.stringify(data);
        var key = mode + '|' + json;
        if (_gf && _gf.key === key && box.contains(_gf.wrap)) return;
        try { localStorage.setItem('agp:design-test-payload', json); } catch (e) { /* ignore */ }
        box.innerHTML = '';
        var page = mode === 'lobby' ? 'lobby.html' : 'game.html';
        var frame = h('iframe', { title: 'معاينة روليت الإقصاء', src: new URL('games/elimination-roulette/' + page + '?designTest=1&preview=' + mode + '&t=' + Date.now(), location.href).href,
            style: 'position:absolute;top:0;left:0;width:' + GW + 'px;height:' + GH + 'px;border:0;transform-origin:0 0;background:#0b0a14' });
        var wrap = h('div', { style: 'position:relative;width:100%;overflow:hidden;border-radius:12px;border:1px solid var(--line);background:#0b0a14' }, [frame]);
        var fit = function () {
            var k = (wrap.clientWidth || 480) / GW;
            frame.style.transform = 'scale(' + k + ')';
            wrap.style.height = Math.round(GH * k) + 'px';
        };
        box.appendChild(wrap);
        fit();
        if (window.ResizeObserver) new ResizeObserver(fit).observe(wrap);
        box.appendChild(h('div', { class: 'lbl2', text: mode === 'lobby'
            ? (S.kind === 'frame' ? 'لوبي روليت الإقصاء: «سارة» لابسة إطارك، والباقين إطارات من الموقع.' : 'لوبي روليت الإقصاء — تصميمك يطلع بـ«الإقصاء» أو «الفوز».')
            : mode === 'elim' ? (S.kind === 'elim' ? 'نافذة الإقصاء بالحجم الحقيقي — «↻ أعد الظهور» يعيد حركتها.' : 'نافذة الإقصاء (بطاقتك تطلع هنا لو كانت بطاقة إقصاء).')
            : (S.kind === 'win' ? 'شاشة الفائز بالحجم الحقيقي.' : 'شاشة الفائز (بطاقتك تطلع هنا لو كانت بطاقة فوز).') }));
        _gf = { key: key, wrap: wrap };
    }

    function renderPreview() {
        var box = refs.preview;
        if (!box) return;
        if (S.img && S.layout && isGameMode()) { gamePreview(box); return; }
        _gf = null;
        box.innerHTML = '';
        if (!S.img || !S.layout) { box.appendChild(h('div', { class: 'hint', text: 'ارفع صورة عشان تشوف المعاينة.' })); return; }
        var tpl = buildTemplate(S.img.src, S.sound ? S.sound.src : null);
        var html = '', note = '';
        var phone = pvMode() === 'phone';
        if (S.kind === 'elim') {
            var actor = { id: 'pv-a', name: 'أيمن', avatarUrl: AV1, elimCard: { cardKey: 'up-preview', tpl: tpl } };
            var target = { id: 'pv-b', name: 'سارة', avatarUrl: AV2 };
            html = AGP.elimCard && AGP.elimCard.canShow(actor) ? AGP.elimCard.renderHtml(actor, target) : '';
            box.appendChild(frameFor(html, phone ? 300 : 560, phone));
            note = phone ? 'بالجوال البطاقة تاخذ عرض الشاشة تقريباً.' : 'بشاشة البث تطلع بالنص فوق اللعبة.';
        } else if (S.kind === 'win') {
            var winner = { id: 'pv-w', name: 'أيمن', avatarUrl: AV1, winCard: { cardKey: 'up-preview', tpl: tpl } };
            html = AGP.winCard && AGP.winCard.canShow(winner) ? AGP.winCard.renderHtml(winner, ['+14 نقطة', 'المركز الأول', 'روليت الإقصاء'], { silent: true }) : '';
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

    // صف «كود»: عدد الاستخدامات + ملاحظة + زر. uses = 1 لشخص واحد، أكثر = كود واحد مشترك.
    function codeForm(busy, onmake, label) {
        var uses = h('input', { type: 'number', min: '1', max: '100000', value: '50', style: 'width:100px', 'aria-label': 'عدد الاستخدامات' });
        var note = h('input', { type: 'text', maxlength: '120', placeholder: 'ملاحظة (اختياري)', style: 'flex:1;min-width:140px' });
        return h('div', { class: 'row' }, [
            h('div', { class: 'lbl' }, [h('span', { text: label }), h('small', { text: 'كود واحد يستخدمه هالعدد من الناس، كل حساب مرة وحدة' })]),
            h('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end' }, [
                note, uses, h('span', { class: 'meta', text: 'شخص' }),
                h('button', { type: 'button', class: 'btn sm primary', disabled: busy ? 'disabled' : null, text: busy ? '…' : 'ولّد الكود', onclick: function () { onmake(Number(uses.value), note.value); } })
            ])
        ]);
    }
    function sharedList(list) {
        if (!list || !list.length) return null;
        return h('div', { class: 'codes' }, list.map(function (x) {
            var left = x.burnedAt ? 'ملغي' : (x.uses + ' من ' + x.maxUses + ' استخدموه');
            return h('div', { class: 'row' }, [
                h('div', { class: 'lbl' }, [h('span', { text: x.code, style: 'direction:ltr;font-family:monospace' }), h('small', { text: left + (x.note ? ' · ' + x.note : '') })]),
                h('button', { type: 'button', class: 'btn sm', text: 'نسخ', onclick: function () { copyText(x.code); } })
            ]);
        }));
    }
    function codesPanel(d) {
        var c = S.codes;
        var count = h('input', { type: 'number', min: '1', max: '500', value: '10', style: 'width:90px' });
        var note = h('input', { type: 'text', maxlength: '120', placeholder: 'ملاحظة (اختياري)', style: 'flex:1;min-width:140px' });
        var kids = [
            codeForm(c.busy, makeSharedCode, 'كود واحد لعدد'),
            h('div', { class: 'row' }, [
                h('div', { class: 'lbl' }, [h('span', { text: 'أكواد منفصلة' }), h('small', { text: 'كل كود لشخص واحد' })]),
                h('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end' }, [
                    note, count,
                    h('button', { type: 'button', class: 'btn sm', disabled: c.busy ? 'disabled' : null, text: c.busy ? '…' : 'ولّد', onclick: function () { generateCodes(Number(count.value), note.value); } })
                ])
            ])
        ];
        if (c.out.length) {
            kids.push(h('div', { class: 'row' }, [
                h('span', { class: 'lbl', text: c.outShared ? 'الكود الجديد (' + c.outShared + ' استخدام)' : 'الأكواد الجديدة (' + c.out.length + ')' }),
                h('button', { type: 'button', class: 'btn sm', text: c.out.length > 1 ? 'نسخ الكل' : 'نسخ', onclick: function () { copyText(c.out.join('\n')); } })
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
        if (c.shared && c.shared.length) kids.push(h('div', { class: 'meta', text: 'الأكواد المشتركة' }), sharedList(c.shared));
        return h('div', { style: 'grid-column:1/-1;display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:1px solid var(--line)' }, kids);
    }

    var KIND_ICON = { frame: '🖼', elim: '⚔', win: '🏆' };
    function packagesView() {
        var kids = [h('p', { class: 'hint', text: 'جمّع أكثر من تصميم منشور (إطار + بطاقة إقصاء + بطاقة فوز…) بباكج واحد، وولّد له كود واحد يستخدمه العدد اللي تبيه. اللي يسترده ياخذ كل اللي بالباكج.' + (S.isAdmin ? '' : ' تقدر تجمع تصاميمك المنشورة بس.') })];
        // باكج جديد
        var pick = S.designs.filter(function (d) { return d.status === 'approved' && (S.isAdmin || d.mine); });
        if (!S.pkg) {
            kids.push(h('div', { class: 'btns' }, [h('button', { type: 'button', class: 'btn primary', text: '+ باكج جديد', disabled: pick.length < 2 ? 'disabled' : null, onclick: function () { S.pkg = { name: '', ids: [], busy: false }; render(); } })]));
            if (pick.length < 2) kids.push(h('p', { class: 'meta', text: 'تحتاج تصميمين منشورين على الأقل.' }));
        } else {
            var p = S.pkg;
            var name = h('input', { type: 'text', maxlength: '80', placeholder: 'اسم الباكج', value: p.name, style: 'width:100%' });
            name.addEventListener('input', function () { p.name = name.value; });
            kids.push(h('section', { class: 'card' }, [
                h('h2', null, [h('span', { class: 'n', text: '📦' }), 'باكج جديد']),
                row('الاسم', null, [name]),
                h('div', { class: 'meta', text: 'اختر التصاميم (' + p.ids.length + ' مختار):' }),
                h('div', { class: 'items' }, pick.map(function (d) {
                    var on = p.ids.indexOf(d.id) !== -1;
                    return h('button', { type: 'button', class: 'item', style: 'text-align:right;cursor:pointer;' + (on ? 'border-color:var(--accent-2);box-shadow:0 0 0 2px var(--accent-2) inset' : ''),
                        onclick: function () { if (on) p.ids = p.ids.filter(function (x) { return x !== d.id; }); else p.ids.push(d.id); render(); } }, [
                        h('div', { class: 'art checker' }, h('img', { src: d.imageUrl, alt: '', loading: 'lazy' })),
                        h('div', { class: 'meta', text: (on ? '✓ ' : '') + KIND_ICON[d.kind] + ' ' + d.nameAr })
                    ]);
                })),
                h('div', { class: 'btns' }, [
                    h('button', { type: 'button', class: 'btn primary', disabled: p.busy ? 'disabled' : null, text: p.busy ? '…' : 'سوّ الباكج', onclick: createPackage }),
                    h('button', { type: 'button', class: 'btn', text: 'إلغاء', onclick: function () { S.pkg = null; render(); } })
                ])
            ]));
        }
        if (!S.packages) { kids.push(h('div', { class: 'meta', text: 'أحمّل الباكجات…' })); return h('div', { class: 'stack' }, kids); }
        if (!S.packages.length) kids.push(h('div', { class: 'empty', text: 'ما فيه باكجات لين الحين.' }));
        S.packages.forEach(function (pk) {
            var out = S.pkgOut && S.pkgOut.id === pk.id ? S.pkgOut : null;
            kids.push(h('section', { class: 'card' }, [
                h('h2', null, [h('span', { class: 'n', text: '📦' }), pk.name]),
                h('div', { class: 'meta', text: pk.items.map(function (it) { return KIND_ICON[it.kind] + ' ' + it.name; }).join(' · ') + (pk.createdByName && !pk.mine ? ' — سوّاه ' + pk.createdByName : '') }),
                h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap' }, pk.items.filter(function (it) { return it.imageUrl; }).map(function (it) {
                    return h('div', { class: 'art checker', style: 'width:140px;height:90px;flex:none' }, h('img', { src: it.imageUrl, alt: '', loading: 'lazy' }));
                })),
                (S.isAdmin || pk.mine) ? codeForm(pk.busy, function (uses, note) { packageCode(pk, uses, note); }, 'كود للباكج') : null,
                out ? h('div', { class: 'row' }, [
                    h('div', { class: 'lbl' }, [h('span', { text: out.code, style: 'direction:ltr;font-family:monospace;font-size:1.1em' }), h('small', { text: 'الكود الجديد — ' + out.maxUses + ' استخدام' })]),
                    h('button', { type: 'button', class: 'btn sm primary', text: 'نسخ', onclick: function () { copyText(out.code); } })
                ]) : null,
                pk.codes.length ? h('div', { class: 'meta', text: 'الأكواد (' + pk.codes.length + ')' }) : null,
                sharedList(pk.codes)
            ]));
        });
        return h('div', { class: 'stack' }, kids);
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
                btns.push(h('button', { type: 'button', class: 'btn sm', text: 'أكواد', onclick: function () { openCodes(d); } }));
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

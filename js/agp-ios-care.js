/**
 * عناية الآيفون والآيباد (AGP iOS Care) — يُحمَّل أول شي بـ<head> كل صفحات الموقع والألعاب
 * (قبل أي سكربت ثاني، عشان يلحق يغلّف الصوت قبل ما تنشئه اللعبة).
 *
 * يحل مشاكل Safari على الآيفون/الآيباد تلقائياً بدون أي تعديل بالألعاب:
 *
 * 1) الصوت (iOS بس):
 *    - محرك صوت الويب (AudioContext) يوقف لما Safari يروح للخلفية أو تجي مكالمة أو
 *      يفتح الستريمر تطبيق ثاني، وما يرجع لحاله ← نرجّعه تلقائياً (لما ترجع الصفحة،
 *      مع أي لمسة، وفحص كل 3 ثواني). اللعبة اللي توقف الصوت بنفسها (suspend) نحترمها.
 *    - الجوال على الصامت كان يكتم أصوات الألعاب المبنية على AudioContext ← نخلي جلسة
 *      الصوت «playback» (مثل عنصر <audio>) فتطلع حتى على الصامت.
 *    - iOS يرفض تشغيل <audio> جديد من غير لمسة (أصوات الإقصاء والبطاقات تشتغل من تعليقات
 *      البث، مو من لمسة) ← لو رفض، نشغّل نفس الملف عبر AudioContext المفتوح بأول لمسة.
 *    - iOS يسمح بعدد محدود من AudioContext بالصفحة؛ اللعبة اللي تنشئ وحدة لكل صوت يختفي
 *      صوتها بعد شوي ← بعد الحد نعطيها الموجودة بدل جديدة.
 *
 * 2) خفة الرسم (iOS بس): ضبابية الخلفية (backdrop-filter) والتوهجات المضببة الكبيرة يرسمها
 *    Safari بطبقات ضخمة تاكل الذاكرة، والصفحة تنقفل («A problem repeatedly occurred»)
 *    وتعيد تحميل نفسها واللعبة ترجع من أول ← نشيل ضبابية الخلفية، والتوهجات الكبيرة
 *    تصير ناعمة بقناع خفيف بدل الضبابية. الشكل يبقى تقريباً نفسه.
 *
 * 3) آخر نسخة من الموقع (أجهزة اللمس): الصفحة المفتوحة أيام بسفاري تبقى على كود قديم.
 *    نفحص agp-version.txt (تاريخ آخر نشر من Render) لما ترجع الصفحة وكل 15 دقيقة:
 *    - صفحات الموقع العادية: لو فيه نسخة جديدة تتحدث لحالها (لما ترجع للصفحة، أو بعد دقيقة
 *      بدون لمس، وما فيه كتابة بخانة). ولو بقت مخفية 6 ساعات تتحدث وقت الرجوع لتفريغ الذاكرة.
 *    - صفحات الألعاب والبث: ما نقاطع مباراة أبداً؛ تتحدث بس لو كانت مخفية 30 دقيقة وأكثر.
 *
 * الإيقاف للتجربة: ?ioscare=0 بالرابط، أو localStorage 'agp:ios-care' = 'off'.
 * ملف مستقل بدون اعتماد على AGP (يُحمَّل قبل agp-core.js)، وما يضيف أي متغير عام.
 */
(function () {
    'use strict';

    var W = window, D = document, N = navigator;
    try {
        if (/[?&]ioscare=0\b/.test(location.search) || W.localStorage.getItem('agp:ios-care') === 'off') return;
    } catch (e) { /* التخزين مقفول: نكمل عادي */ }

    var IOS = /iP(hone|ad|od)/.test(N.userAgent) || (N.platform === 'MacIntel' && N.maxTouchPoints > 1);
    var TOUCH = IOS || !!(W.matchMedia && W.matchMedia('(pointer:coarse)').matches);
    if (!TOUCH) return;

    var SCRIPT = D.currentScript;
    var ROOT = (SCRIPT && SCRIPT.src) ? SCRIPT.src.replace(/js\/agp-ios-care\.js(\?.*)?$/, '') : (location.origin + '/');
    function noop() {}
    function visible() { return D.visibilityState !== 'hidden'; }

    /* ───────────────────────── 1) الصوت ───────────────────────── */
    if (IOS) (function audio() {
        var Native = W.AudioContext || W.webkitAudioContext;
        var ctxs = [];          // كل AudioContext حي بالصفحة
        var MAX_CTX = 4;        // iOS يبدأ يرفض/يكتم بعد عدد قليل
        var shared = null;      // سياقنا لتشغيل <audio> المرفوض

        function useSession() {
            try { if (N.audioSession && N.audioSession.type !== 'playback') N.audioSession.type = 'playback'; } catch (e) {}
        }
        function alive(c) { return c && c.state !== 'closed'; }
        function prune() { ctxs = ctxs.filter(alive); }

        function track(c) {
            ctxs.push(c);
            var nSuspend = c.suspend, nResume = c.resume, nClose = c.close;
            c.__agpRefs = 1;
            c.close = function () { if (--c.__agpRefs > 0) return Promise.resolve(); return nClose.apply(c, arguments); };
            // اللعبة توقف الصوت بنفسها (كتم) ← ما نرجّعه غصب عنها
            c.suspend = function () { c.__agpHeld = true; return nSuspend.apply(c, arguments); };
            c.resume = function () { c.__agpHeld = false; return nResume.apply(c, arguments); };
            try {
                c.addEventListener('statechange', function () {
                    if (c.state !== 'running' && c.state !== 'closed' && !c.__agpHeld && visible()) setTimeout(kick, 300);
                });
            } catch (e) {}
            return c;
        }

        if (Native) {
            var Patched = function (opts) {
                prune();
                useSession();
                if (ctxs.length >= MAX_CTX) {
                    // فوق الحد: نرجّع آخر سياق حي (يتقفل فعلياً بس لما يقفله كل اللي أخذوه)
                    var reuse = ctxs[ctxs.length - 1];
                    reuse.__agpRefs++;
                    return reuse;
                }
                var c = opts !== undefined ? new Native(opts) : new Native();
                return track(c);
            };
            Patched.prototype = Native.prototype;
            try { W.AudioContext = Patched; } catch (e) {}
            try { W.webkitAudioContext = Patched; } catch (e) {}
        }

        function kick() {
            prune();
            for (var i = 0; i < ctxs.length; i++) {
                var c = ctxs[i];
                if (c.state !== 'running' && !c.__agpHeld) {
                    try { var p = Native.prototype.resume.call(c); if (p && p.catch) p.catch(noop); } catch (e) {}
                }
            }
        }

        // أول لمسة: نفتح سياقنا ونشغّل صمت قصير (iOS يفتح الصوت بس داخل لمسة)
        function unlock() {
            if (!Native) return;
            try {
                if (!shared || shared.state === 'closed') shared = track(new Native());
                useSession();
                if (shared.state !== 'running') Native.prototype.resume.call(shared).catch(noop);
                var b = shared.createBuffer(1, 1, 22050), s = shared.createBufferSource();
                s.buffer = b; s.connect(shared.destination); s.start(0);
            } catch (e) {}
        }

        function onGesture() { unlock(); kick(); }
        ['pointerdown', 'touchend', 'click', 'keydown'].forEach(function (t) {
            D.addEventListener(t, onGesture, { capture: true, passive: true });
        });
        D.addEventListener('visibilitychange', function () { if (visible()) setTimeout(kick, 150); });
        W.addEventListener('pageshow', function () { setTimeout(kick, 150); });
        W.addEventListener('focus', function () { setTimeout(kick, 150); });
        setInterval(function () { if (visible() && ctxs.length) kick(); }, 3000);

        /* ── <audio> اللي يرفضه iOS: نشغّله عبر AudioContext ── */
        var MP = W.HTMLMediaElement && W.HTMLMediaElement.prototype;
        if (!MP || !Native) return;
        var nPlay = MP.play, nPause = MP.pause;
        var buffers = {};   // url ← Promise<AudioBuffer>

        function decode(url) {
            if (!buffers[url]) {
                buffers[url] = fetch(url).then(function (r) {
                    if (!r.ok) throw new Error('http ' + r.status);
                    return r.arrayBuffer();
                }).then(function (ab) {
                    return new Promise(function (res, rej) { shared.decodeAudioData(ab, res, rej); });
                });
                buffers[url].catch(function () { delete buffers[url]; });
            }
            return buffers[url];
        }
        function stopFallback(el) {
            var f = el.__agpFb; el.__agpFb = null;
            if (f) { try { f.s.onended = null; f.s.stop(); } catch (e) {} }
        }
        function fire(el, type) { try { el.dispatchEvent(new Event(type)); } catch (e) {} }

        function fallbackPlay(el) {
            var url = el.currentSrc || el.src;
            if (!url || !shared || shared.state === 'closed') return Promise.resolve(false);
            if (shared.state !== 'running') { try { Native.prototype.resume.call(shared).catch(noop); } catch (e) {} }
            var token = el.__agpTok = (el.__agpTok || 0) + 1;
            return decode(url).then(function (buf) {
                if (token !== el.__agpTok || shared.state !== 'running') return false; // انوقف أو انلغى بالانتظار
                stopFallback(el);
                var g = shared.createGain(), s = shared.createBufferSource();
                g.gain.value = el.muted ? 0 : el.volume;
                s.buffer = buf; s.loop = !!el.loop;
                try { s.playbackRate.value = el.playbackRate || 1; } catch (e) {}
                s.connect(g); g.connect(shared.destination);
                var off = +el.currentTime || 0; if (off >= buf.duration) off = 0;
                s.start(0, off);
                el.__agpFb = { s: s, g: g };
                s.onended = function () { if (el.__agpFb && el.__agpFb.s === s) { el.__agpFb = null; fire(el, 'ended'); } };
                if (!el.__agpVol) {
                    el.__agpVol = true;
                    el.addEventListener('volumechange', function () { var f = el.__agpFb; if (f) f.g.gain.value = el.muted ? 0 : el.volume; });
                }
                fire(el, 'play'); fire(el, 'playing');
                return true;
            }).catch(function () { return false; });
        }

        MP.play = function () {
            var el = this;
            useSession();
            var p;
            try { p = nPlay.apply(el, arguments); } catch (e) { p = Promise.reject(e); }
            if (!(el instanceof W.HTMLAudioElement) || !p || typeof p.then !== 'function') return p;
            stopFallback(el);
            return p.catch(function (err) {
                if (!err || err.name !== 'NotAllowedError') throw err;
                return fallbackPlay(el).then(function (ok) { if (!ok) throw err; });
            });
        };
        MP.pause = function () {
            this.__agpTok = (this.__agpTok || 0) + 1;
            stopFallback(this);
            return nPause.apply(this, arguments);
        };
    }());

    /* ───────────────────────── 2) خفة الرسم ───────────────────────── */
    if (IOS) (function lite() {
        D.documentElement.classList.add('agp-lite');
        var st = D.createElement('style');
        st.id = 'agp-ios-lite';
        // !important يغلب حتى الستايل المكتوب داخل العنصر
        st.textContent = 'html.agp-lite *,html.agp-lite *::before,html.agp-lite *::after{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}';
        (D.head || D.documentElement).appendChild(st);

        var MASK = 'radial-gradient(closest-side,#000,transparent)';
        var BLUR = /blur\(\s*([\d.]+)px\s*\)/gi;
        function maxBlur(f) { var m, r = 0; BLUR.lastIndex = 0; while ((m = BLUR.exec(f || ''))) r = Math.max(r, +m[1]); return r; }
        function soften(style) {
            var rest = String(style.filter).replace(BLUR, '').trim();
            style.setProperty('filter', rest || 'none', 'important');
            style.setProperty('-webkit-mask-image', MASK, 'important');
            style.setProperty('mask-image', MASK, 'important');
        }

        // توهج مضبب بستايل العنصر: كبير (20px+) وبدون أي محتوى ← قناع ناعم بدل الضبابية
        function scanInline() {
            var els = D.querySelectorAll('[style*="blur("]');
            for (var i = 0; i < els.length; i++) {
                var el = els[i];
                if (el.children.length || (el.textContent || '').trim()) continue;
                if (maxBlur(el.style.filter) >= 20) soften(el.style);
            }
        }
        // قواعد CSS فيها ضبابية كبيرة جداً (40px+) = توهجات زينة
        var seen = typeof WeakSet === 'function' ? new WeakSet() : null;
        function walk(rules) {
            for (var i = 0; rules && i < rules.length; i++) {
                var r = rules[i];
                if (r.style && r.style.filter && maxBlur(r.style.filter) >= 40) soften(r.style);
                else if (r.cssRules && !r.keyText) walk(r.cssRules);
            }
        }
        function scanSheets() {
            var sh = D.styleSheets;
            for (var i = 0; i < sh.length; i++) {
                var s = sh[i];
                if (seen && seen.has(s)) continue;
                try { walk(s.cssRules); if (seen) seen.add(s); } catch (e) { /* ملف من دومين ثاني */ }
            }
        }
        var t = 0;
        function scan() { t = 0; try { scanSheets(); scanInline(); } catch (e) {} }
        function later() { if (!t) t = setTimeout(scan, 400); }
        function start() {
            scan();
            try { new MutationObserver(later).observe(D.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] }); } catch (e) {}
            W.addEventListener('load', later);
        }
        if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else start();
    }());

    /* ───────────────────────── 3) آخر نسخة ───────────────────────── */
    (function freshness() {
        if (!W.fetch || location.protocol.indexOf('http') !== 0) return;
        var PATH = location.pathname;
        var GAME = /\/(games|discord-games|veyro|overlay|phone)\//.test(PATH) ||
            /\/(phone-room|control|stream-studio|challenge|character-lab)\.html$/.test(PATH);
        var CHECK_EVERY = 15 * 60 * 1000;
        var GAME_AWAY = 30 * 60 * 1000;      // صفحة لعبة: تتحدث بس بعد غياب 30 دقيقة
        var LONG_AWAY = 6 * 60 * 60 * 1000;  // صفحة عادية: تتحدث بعد غياب 6 ساعات حتى بدون نسخة جديدة
        var IDLE = 60 * 1000;

        var base = null, latest = null, lastCheck = 0, hiddenAt = 0, lastTouch = Date.now(), pending = false;

        function check() {
            lastCheck = Date.now();
            return fetch(ROOT + 'agp-version.txt?t=' + Date.now(), { method: 'HEAD', cache: 'no-store' }).then(function (r) {
                var v = r.ok ? (r.headers.get('last-modified') || r.headers.get('etag')) : null;
                if (!v) return false;
                if (base === null) base = v;
                latest = v;
                pending = latest !== base;
                return pending;
            }).catch(function () { return false; });
        }
        function typing() {
            var a = D.activeElement;
            if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return true;
            var ta = D.querySelectorAll('textarea');
            for (var i = 0; i < ta.length; i++) if (ta[i].value) return true;
            return false;
        }
        function reload() {
            // ما نعيد التحميل مرتين لنفس النسخة (لو صار شي غريب ما ندخل بحلقة)
            var key = 'agp:ios-care:reloaded', mark = PATH + '|' + (latest || 'away');
            try { if (W.sessionStorage.getItem(key) === mark) return; W.sessionStorage.setItem(key, mark); } catch (e) { return; }
            location.reload();
        }

        D.addEventListener('visibilitychange', function () {
            if (!visible()) { hiddenAt = Date.now(); return; }
            var away = hiddenAt ? Date.now() - hiddenAt : 0;
            hiddenAt = 0;
            if (GAME) {
                if (away >= GAME_AWAY) check().then(function (n) { if (n) reload(); });
                return;
            }
            if (away >= LONG_AWAY && !typing()) { latest = latest || 'away'; return reload(); }
            check().then(function (n) { if (n && !typing()) reload(); });
        });
        W.addEventListener('pageshow', function (e) {
            // صفحة رجعت من ذاكرة سفاري (زر الرجوع أو استعادة تبويب)
            if (e.persisted && !GAME) check().then(function (n) { if (n && !typing()) reload(); });
        });
        ['pointerdown', 'keydown', 'scroll'].forEach(function (t) {
            D.addEventListener(t, function () { lastTouch = Date.now(); }, { capture: true, passive: true });
        });
        setInterval(function () {
            if (!visible()) return;
            if (Date.now() - lastCheck >= CHECK_EVERY) check();
            if (pending && !GAME && Date.now() - lastTouch >= IDLE && !typing()) reload();
        }, 20 * 1000);

        check();
    }());
}());

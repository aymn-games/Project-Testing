/**
 * AGP HIDE AVATARS — «إخفاء صور اللاعبين» (window.AGPHideAvatars)
 *
 * زر يفعّله الستريمر فتختفي صور حسابات اللاعبين (تيك توك/كيك/تويتش) من
 * لوبي الألعاب كلها — وتظهر بدالها صورة ثابتة عادية للجميع
 * (assets/avatars/default-player.svg). يتطبّق مباشرة بدون إعادة تحميل:
 * بنفس الصفحة فوراً، وبباقي التبويبات المفتوحة عبر حدث storage.
 *
 * اللوبي بس: أثناء اللعب (وشاشة الفوز) الصور الحقيقية ترجع.
 *  - الألعاب اللي لوبيها صفحة مستقلة (lobby.html): الملف يُحمَّل باللوبي
 *    وما يُحمَّل بصفحة اللعب (game.html).
 *  - الألعاب اللي كلها بصفحة وحدة: اللعبة تبلّغ عن مرحلتها بـ
 *    AGPHideAvatars.setLobby(true/false) — js/agp-game-shell.js يسويها
 *    تلقائياً لكل الألعاب المبنية عليه. الافتراضي true (الصفحة كلها لوبي).
 *
 * ليش هنا وما هو بكل لعبة: كل لعبة تعرض الصورة بطريقتها (<img> من innerHTML،
 * new Image() للكانفس/ثري دي، background-image). فبدل تعديل 40 لعبة، الملف
 * يشتغل على مستوى المتصفح: أي رابط صورة «صورة حساب» يتبدّل بالصورة الثابتة
 * لحظة تحميله، والرابط الأصلي ينحفظ عشان يرجع لو الستريمر طفّى الخيار.
 *  - HTMLImageElement.src و setAttribute('src') → للصور اللي ينشئها الكود.
 *  - MutationObserver → للصور والخلفيات اللي تجي من innerHTML.
 *  - عند التبديل: نمر على كل الصور الموجودة (بالصفحة + صور الكانفس المتتبّعة).
 *  ملاحظة: صورة انرسمت كـ texture بمشهد ثري دي قبل التفعيل ما تتغير إلا لما
 *  اللعبة تحمّلها من جديد (اللاعبين الجدد يطلعون بالصورة الثابتة).
 *
 * صور الهدايا والإطارات ما تتأثر: نطابق بس روابط صور الحسابات (avt/aweme
 * بتيك توك، user pictures بتويتش، صور المستخدمين بكيك).
 *
 * الإعداد بالمتصفح (localStorage 'agp:hide-avatars' = '1') — جهاز الستريمر.
 * يُحمَّل بكل صفحة لعبة للستريمر بعد agp-core.js (وبدري قدر الإمكان، قبل
 * ملف اللعبة). زر التبديل يظهر بالزاوية لما تتحرك الماوس ويختفي بعدها
 * عشان ما يطلع بالبث. مكتبة الألعاب (games.html) فيها زر ثابت يستخدم
 * AGPHideAvatars.mountButton(el).
 *
 * API: AGPHideAvatars.isOn() / set(bool) / toggle() / onChange(fn) /
 *      setLobby(bool) / mark(url) / DEFAULT_SRC / isAvatarUrl(url) / mountButton(el)
 *  mark(url): رابط صورة لاعب ما نقدر نعرفه من شكله (Data URL أو رابط من
 *  خادمنا) — اللعبة تسجّله وترجع نفس الرابط: photo = AGPHideAvatars.mark(url).
 */
(function () {
    'use strict';
    if (window.AGPHideAvatars) return;

    var KEY = 'agp:hide-avatars';
    var ROOT = (function () {
        var sc = document.currentScript;
        return sc && sc.src ? sc.src.replace(/js\/agp-hide-avatars\.js(\?.*)?$/, '') : '../../';
    }());
    var DEFAULT_SRC = new URL('assets/avatars/default-player.svg', ROOT.indexOf('//') === -1 ? new URL(ROOT, location.href).href : ROOT).href;

    // صور الحسابات فقط — مو صور الهدايا (webcast) ولا الإطارات.
    var AVATAR_RE = [
        /^https?:\/\/[^/]*(tiktokcdn|ibyteimg|byteimg|muscdn|tiktokv)[^/]*\/.*(-avt-|\/aweme\/|musically-maliva-obj|avatar)/i,
        /^https?:\/\/static-cdn\.jtvnw\.net\/(jtv_user_pictures|user-default-pictures)/i,
        /^https?:\/\/[^/]*kick\.com\/images\/user\//i
    ];
    var _marked = new Set();
    function mark(u) {
        if (typeof u === 'string' && u && u !== DEFAULT_SRC) {
            _marked.add(u);
            if (_marked.size > 800) _marked.delete(_marked.values().next().value);
        }
        return u;
    }
    function isAvatarUrl(u) {
        if (typeof u !== 'string' || !u || u === DEFAULT_SRC) return false;
        if (_marked.has(u)) return true;
        for (var i = 0; i < AVATAR_RE.length; i++) if (AVATAR_RE[i].test(u)) return true;
        return false;
    }

    function read() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
    var _on = read();
    var _lobby = true;   // مرحلة اللوبي؟ (setLobby)
    var _listeners = [];
    function active() { return _on && _lobby; }
    // الاستبدال يشتغل بصفحات الألعاب بس؛ بمكتبة الألعاب الملف يوفّر الزر والحالة فقط.
    var APPLY = /\/(games|discord-games)\//.test(location.pathname);

    // ── اعتراض تحميل الصور ──────────────────────────────────────────────
    var ORIG = '__agpOrigAvatar';
    var imgProto = window.HTMLImageElement && HTMLImageElement.prototype;
    var srcDesc = imgProto && Object.getOwnPropertyDescriptor(imgProto, 'src');
    var nativeSetAttr = Element.prototype.setAttribute;
    var nativeGetAttr = Element.prototype.getAttribute;

    // صور الكانفس/ثري دي (خارج الصفحة) اللي حملت صورة حساب — عشان نبدّلها لحظة التبديل.
    var _tracked = [];
    function track(img) {
        if (img.__agpTracked || img.isConnected) return;
        img.__agpTracked = true;
        _tracked.push(typeof WeakRef === 'function' ? new WeakRef(img) : img);
        if (_tracked.length > 600) _tracked.splice(0, _tracked.length - 600);
    }

    function rawSetSrc(img, v) {
        if (srcDesc && srcDesc.set) srcDesc.set.call(img, v); else nativeSetAttr.call(img, 'src', v);
    }

    /** يحط الصورة المناسبة حسب الحالة لعنصر <img>/Image عنده رابط حساب أصلي. */
    function applyImg(img) {
        var orig = img[ORIG];
        if (!orig) return;
        var want = active() ? DEFAULT_SRC : orig;
        var cur = srcDesc && srcDesc.get ? srcDesc.get.call(img) : nativeGetAttr.call(img, 'src');
        if (cur !== want) rawSetSrc(img, want);
    }

    function handleSrc(img, v) {
        if (isAvatarUrl(v)) {
            img[ORIG] = v;
            track(img);
            rawSetSrc(img, active() ? DEFAULT_SRC : v);
            return;
        }
        if (img[ORIG] && v !== DEFAULT_SRC) img[ORIG] = null;
        rawSetSrc(img, v);
    }

    if (APPLY && srcDesc && srcDesc.set && srcDesc.configurable) {
        Object.defineProperty(imgProto, 'src', {
            configurable: true,
            enumerable: srcDesc.enumerable,
            get: function () {
                // الكود يشوف الرابط الأصلي (مقارنات «نفس الصورة؟» ما تنكسر).
                return this[ORIG] || srcDesc.get.call(this);
            },
            set: function (v) { handleSrc(this, String(v)); }
        });
    }
    if (APPLY) Element.prototype.setAttribute = function (name, value) {
        if (this instanceof HTMLImageElement && typeof name === 'string' && name.toLowerCase() === 'src') {
            handleSrc(this, String(value));
            return;
        }
        return nativeSetAttr.apply(this, arguments);
    };

    // ── خلفيات inline (background-image:url(...)) ─────────────────────
    var URL_IN_STYLE = /url\((['"]?)([^'")]+)\1\)/i;
    function scanStyle(el) {
        var s = el.style && el.style.backgroundImage;
        if (!s) return;
        var m = URL_IN_STYLE.exec(s);
        var u = m && m[2];
        if (u && isAvatarUrl(u)) el.__agpOrigBg = s;
        if (!el.__agpOrigBg) return;
        var want = active() ? 'url("' + DEFAULT_SRC + '")' : el.__agpOrigBg;
        if (s !== want && (u === DEFAULT_SRC || isAvatarUrl(u))) el.style.backgroundImage = want;
    }

    function scanImg(img) {
        var a = nativeGetAttr.call(img, 'src');
        if (a && isAvatarUrl(a)) img[ORIG] = a;
        applyImg(img);
    }

    function scanTree(root) {
        if (!root || root.nodeType !== 1) return;
        if (root.tagName === 'IMG') scanImg(root);
        if (root.hasAttribute && root.hasAttribute('style')) scanStyle(root);
        if (!root.querySelectorAll) return;
        var imgs = root.querySelectorAll('img');
        for (var i = 0; i < imgs.length; i++) scanImg(imgs[i]);
        var st = root.querySelectorAll('[style*="url("]');
        for (var j = 0; j < st.length; j++) scanStyle(st[j]);
    }

    function applyAll() {
        if (!APPLY) return;
        if (document.documentElement) scanTree(document.documentElement);
        _tracked = _tracked.filter(function (r) {
            var img = typeof WeakRef === 'function' && r instanceof WeakRef ? r.deref() : r;
            if (!img) return false;
            applyImg(img);
            return true;
        });
    }

    function startObserver() {
        if (!APPLY || !window.MutationObserver || !document.documentElement) return;
        new MutationObserver(function (list) {
            for (var i = 0; i < list.length; i++) {
                var m = list[i];
                if (m.type === 'childList') {
                    for (var k = 0; k < m.addedNodes.length; k++) scanTree(m.addedNodes[k]);
                } else if (m.attributeName === 'style') {
                    scanStyle(m.target);
                } else if (m.attributeName === 'src' && m.target.tagName === 'IMG') {
                    var a = nativeGetAttr.call(m.target, 'src');
                    if (a !== DEFAULT_SRC && isAvatarUrl(a)) scanImg(m.target);
                }
            }
        }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'style'] });
    }

    // ── الحالة ─────────────────────────────────────────────────────────
    function setState(on, persist) {
        on = !!on;
        if (persist) { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) {} }
        if (on === _on) return;
        _on = on;
        applyAll();
        _listeners.forEach(function (fn) { try { fn(_on); } catch (e) {} });
        try { window.dispatchEvent(new CustomEvent('agp:hide-avatars', { detail: { on: _on } })); } catch (e) {}
        var AGP = window.AymanGamesPlatform;
        if (AGP && AGP.events && typeof AGP.events.emit === 'function') AGP.events.emit('ui:hideAvatarsChanged', { on: _on });
    }

    var _fab = null;
    function setLobby(v) {
        v = !!v;
        if (v === _lobby) return;
        _lobby = v;
        applyAll();
        if (_fab) _fab.hidden = !_lobby;
    }

    window.addEventListener('storage', function (e) {
        if (e.key === KEY || e.key === null) setState(read(), false);
    });

    // ── الأزرار ────────────────────────────────────────────────────────
    var ICON_ON = '<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M53.92,34.62A8,8,0,1,0,42.08,45.38L61.32,66.55C25,88.84,9.38,123.2,8.69,124.76a8,8,0,0,0,0,6.5c.35.79,8.82,19.57,27.65,38.4C61.43,194.74,93.12,208,128,208a127.11,127.11,0,0,0,52.07-10.83l22,24.21a8,8,0,1,0,11.84-10.76Zm47.33,75.84,41.67,45.85a32,32,0,0,1-41.67-45.85ZM128,192c-30.78,0-57.67-11.19-79.93-33.25A133.16,133.16,0,0,1,25,128c4.69-8.79,19.66-33.39,47.35-49.38l18,19.75a48,48,0,0,0,63.66,70l14.73,16.2A112,112,0,0,1,128,192Zm6-95.43a8,8,0,0,1,3-15.72,48.16,48.16,0,0,1,38.77,42.64,8,8,0,0,1-7.22,8.71,6.39,6.39,0,0,1-.75,0,8,8,0,0,1-8-7.26A32.09,32.09,0,0,0,134,96.57Zm113.28,34.69c-.42.94-10.55,23.37-33.36,43.8a8,8,0,1,1-10.67-11.92A132.77,132.77,0,0,0,231.05,128a133.15,133.15,0,0,0-23.12-30.77C185.67,75.19,158.78,64,128,64a118.37,118.37,0,0,0-19.36,1.57A8,8,0,1,1,106,49.79,134,134,0,0,1,128,48c34.88,0,66.57,13.26,91.66,38.35,18.83,18.83,27.3,37.62,27.65,38.41A8,8,0,0,1,247.31,131.26Z"/></svg>';
    var ICON_OFF = '<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M247.31,124.76c-.35-.79-8.82-19.58-27.65-38.41C194.57,61.26,162.88,48,128,48S61.43,61.26,36.34,86.35C17.51,105.18,9,124,8.69,124.76a8,8,0,0,0,0,6.5c.35.79,8.82,19.57,27.65,38.4C61.43,194.74,93.12,208,128,208s66.57-13.26,91.66-38.34c18.83-18.83,27.3-37.61,27.65-38.4A8,8,0,0,0,247.31,124.76ZM128,192c-30.78,0-57.67-11.19-79.93-33.25A133.47,133.47,0,0,1,25,128,133.33,133.33,0,0,1,48.07,97.25C70.33,75.19,97.22,64,128,64s57.67,11.19,79.93,33.25A133.46,133.46,0,0,1,231.05,128C223.84,141.46,192.43,192,128,192Zm0-112a48,48,0,1,0,48,48A48.05,48.05,0,0,0,128,80Zm0,80a32,32,0,1,1,32-32A32,32,0,0,1,128,160Z"/></svg>';
    var LABEL_ON = 'صور اللاعبين مخفية';
    var LABEL_OFF = 'إخفاء صور اللاعبين';

    function paint(btn) {
        btn.setAttribute('aria-pressed', _on ? 'true' : 'false');
        btn.setAttribute('title', _on ? 'صور اللاعبين مخفية — اضغط لإظهارها' : 'إخفاء صور اللاعبين واستخدام صورة ثابتة للجميع');
        btn.innerHTML = (_on ? ICON_ON : ICON_OFF) + '<span>' + (_on ? LABEL_ON : LABEL_OFF) + '</span>';
    }

    /** يحوّل أي زر موجود (مكتبة الألعاب مثلاً) لزر تبديل. */
    function mountButton(btn) {
        if (!btn || btn.__agpHideAv) return btn;
        btn.__agpHideAv = true;
        paint(btn);
        btn.addEventListener('click', function () { setState(!_on, true); });
        _listeners.push(function () { paint(btn); });
        return btn;
    }

    // زر عائم بصفحات الألعاب — للستريمر فقط (جهاز فيه اتصال بث محفوظ)، يظهر مع حركة الماوس.
    function isStreamerDevice() {
        try { return !!localStorage.getItem('agp:agp-stream-connection') || _on; } catch (e) { return _on; }
    }
    function mountFloating() {
        if (!APPLY) return;
        if (/(join|play|spymaster|admin|mockup|demo)[^/]*\.html$/i.test(location.pathname)) return;
        if (!document.body || !isStreamerDevice()) return;
        var css = document.createElement('style');
        css.textContent =
            '.agp-hav-fab{position:fixed;left:14px;bottom:14px;z-index:2147483000;display:inline-flex;align-items:center;gap:8px;direction:rtl;' +
            'height:40px;padding:0 14px 0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:rgba(15,12,24,.82);' +
            'color:#fff;font:700 13px/1 Tajawal,Cairo,system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 24px -10px rgba(0,0,0,.7);' +
            'opacity:0;pointer-events:none;transform:translateY(6px);transition:opacity .25s,transform .25s,background .2s;}' +
            '.agp-hav-fab.show{opacity:1;pointer-events:auto;transform:none;}' +
            '.agp-hav-fab:hover{background:rgba(40,32,62,.95);}' +
            '.agp-hav-fab[aria-pressed="true"]{border-color:rgba(167,139,250,.75);background:rgba(76,50,140,.9);}' +
            '.agp-hav-fab svg{width:18px;height:18px;flex:none;}' +
            '.agp-hav-fab[hidden]{display:none;}' +
            '.agp-hav-fab:focus-visible{outline:2px solid #a78bfa;outline-offset:3px;opacity:1;pointer-events:auto;}';
        document.head.appendChild(css);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'agp-hav-fab';
        btn.hidden = !_lobby;
        _fab = btn;
        mountButton(btn);
        document.body.appendChild(btn);
        var t = null;
        function show() {
            btn.classList.add('show');
            clearTimeout(t);
            t = setTimeout(function () { if (!btn.matches(':hover')) btn.classList.remove('show'); }, 2500);
        }
        document.addEventListener('mousemove', show, { passive: true });
        btn.addEventListener('mouseleave', show);
    }

    window.AGPHideAvatars = {
        DEFAULT_SRC: DEFAULT_SRC,
        isOn: function () { return _on; },
        /** الصور مخفية الحين فعلياً؟ (مفعّل + مرحلة لوبي) */
        isActive: active,
        setLobby: setLobby,
        mark: mark,
        set: function (on) { setState(on, true); },
        toggle: function () { setState(!_on, true); return _on; },
        onChange: function (fn) { if (typeof fn === 'function') _listeners.push(fn); },
        isAvatarUrl: isAvatarUrl,
        mountButton: mountButton
    };
    if (window.AymanGamesPlatform) window.AymanGamesPlatform.hideAvatars = window.AGPHideAvatars;

    startObserver();
    function onReady() { applyAll(); mountFloating(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onReady);
    else onReady();
}());

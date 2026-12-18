/**
 * استحواذ — ربط شاشات اللعبة (.dc.html) بالمنصة.
 *
 * الشاشات الثلاث (index.html الإعدادات، lobby.html اللوبي، game.html
 * اللعبة) منقولة من ملفات التصميم المعتمدة كما هي وتشتغل عبر support.js.
 * هذا الملف هو طبقة الربط الوحيدة بينها وبين المنصة:
 *  - حالة الاتصال بالبث: من الاتصال الموثّق المحفوظ بمكتبة الألعاب
 *    (games.html → localStorage 'agp:agp-stream-connection').
 *  - الشات: AGP.streamConnector + adapters/agp-tiktok-adapter.js
 *    (الحدث 'stream:commentReceived').
 *  - الهدايا (الرجوع عن طريق الدعم): الحدث 'stream:giftReceived'.
 *  - بيانات اللاعبين (id/صورة/إطار) تُحفظ بـ 'bw-players' بجانب 'bw-roster'
 *    (أسماء فقط، كما في عقد البيانات بملف التصميم).
 *  - قواعد الانضمام (JOIN-RULES.md بملف التسليم): BW.join() وحدة مشتركة
 *    يستخدمها اللوبي ونافذة "دخول لاعبين جدد" داخل المباراة.
 *  - بطاقة اللاعب صاحب الإطار: BW.frameCard() عبر AGP.playerCard المشترك.
 * يحتاج تحميل ملفات js/agp-*.js + الأدابتر + auth/auth-client.js +
 * js/agp-player-card.js قبله.
 */
(function () {
    'use strict';

    var AGP = window.AymanGamesPlatform || {};
    var STREAM_CONNECTION_STORAGE_KEY = 'agp:agp-stream-connection';

    function readJSON(key, fallback) {
        try {
            var raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (e) { return fallback; }
    }
    function writeJSON(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
    }

    function getSavedConnection() {
        var data = readJSON(STREAM_CONNECTION_STORAGE_KEY, null);
        return data && typeof data.username === 'string' && data.username ? data : null;
    }

    // تطبيع النص قبل المقارنة — كلمة الدخول ورقم المربع بالشات.
    // نفس قواعد أسرع إجابة (نسخة موسَّعة من norm() في JOIN-RULES.md — تشمل كل حالاتها):
    // التشكيل والتطويل والرموز غير المرئية والترقيم · أ إ آ ٱ ← ا · ة ← ه · ى ← ي · ؤ ← و · ئ ← ي · حذف ء
    // الحروف الفارسية (ی ک ہ) · الأرقام العربية والفارسية · "ال" أول كل كلمة · المسافات · تكرار الحرف.
    function norm(s) {
        return String(s == null ? '' : s).normalize('NFKC').trim()
            .replace(/[ً-ٰٟۖ-ۭـ]/g, '').replace(/[​-‏‪-‮⁦-⁩﻿]/g, '')
            .replace(/[أإآٱٲٳ]/g, 'ا').replace(/[ةۃہە]/g, 'ه')
            .replace(/[ىیېۍ]/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '').replace(/ک/g, 'ك')
            .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
            .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
            .toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '')
            .split(/\s+/).map(function (w) { return w.replace(/^ال/, ''); }).join('')
            .replace(/(\p{L})\1+/gu, '$1');
    }

    /**
     * قواعد الانضمام وتبديل الفريق (JOIN-RULES.md §1–2) لكل شاشات الدخول.
     * teams: [{name, keyword, max, members:[أسماء]}] — members هي العضوية
     * الفعلية الحالية (في نافذة المباراة تشمل المنضمين المعلّقين).
     * ترجع null لو الرسالة مو كلمة دخول، وإلا {k, cur, ok, toast}:
     * k فريق الكلمة، cur فريق اللاعب الحالي (-1 لو جديد)، ok هل يُنفَّذ.
     */
    function join(teams, user, text, opts) {
        var t = norm(text);
        var k = -1;
        for (var i = 0; i < teams.length; i++) if (teams[i].keyword && norm(teams[i].keyword) === t) { k = i; break; }
        if (k < 0) return null;
        var cur = -1;
        for (var j = 0; j < teams.length; j++) if (teams[j].members.indexOf(user) >= 0) { cur = j; break; }
        if (opts && opts.followersOnly && !opts.isFollower) return { k: k, cur: cur, ok: false, toast: null };
        if (cur === k) return { k: k, cur: cur, ok: false, toast: null };
        // «منع التنقل بين الفرق» من الإعدادات: اللاعب يثبت بأول فريق دخله، وكلمة الفريق الثاني تتجاهل بصمت
        if (opts && opts.lockTeams && cur >= 0) return { k: k, cur: cur, ok: false, toast: null };
        if (teams[k].members.length >= teams[k].max) return { k: k, cur: cur, ok: false, toast: teams[k].name + ' ممتلئ' };
        return { k: k, cur: cur, ok: true, toast: cur >= 0 ? user + ' انتقل إلى ' + teams[k].name : null };
    }

    /**
     * بطاقة لاعب بإطاره من المنصة (عنصر React يُمرَّر للقالب) — تُرسم عبر
     * AGP.playerCard.renderHtml(showFrame) المشترك مع باقي الألعاب، ويُحسب
     * حجمها من عرض الخانة الفعلي حتى تتوافق مع شبكة بطاقات اللعبة.
     * onKick (اختياري): زر الإقصاء × داخل حدود الإطار نفسه، بنفس مواصفات
     * × في JOIN-RULES.md §4، على الطرف الداخلي للوح الاسم (يُقاس موضع اللوح
     * بعد الرسم بكل إطار) مع مسافة للاسم حتى ما يتداخل معه.
     */
    var FRAME_CARD_HEIGHT = 100; // نفس LOBBY_CARD_HEIGHT_PX في js/agp-player-card.js
    var FRAME_CARD_WIDTH_RATIO = 4.96; // عرض البطاقة ≈ 4.95 × حجم الصورة (basicCardTotalWidth)
    // زر × (طرد اللاعب) بالبطاقات المؤطّرة: مكان ثابت لكل الإطارات — نهاية الإطار (طرفه اليمين)
    // بنص ارتفاعه، داخل دائرة غامقة عشان يبان فوق أي رسمة. لو لون الإطار هناك أحمر،
    // الـ× يصير أبيض بدل الأحمر (kickTone).
    var X_SIZE = 22;
    var _toneCache = {};
    // يقرأ لون صورة الإطار عند مكان × (آخر 18% من العرض، نص الارتفاع) — cb('red') لو أحمر/برتقالي/وردي غالب.
    // صورة من دومين ثاني بدون CORS ما تنقرا → نرجع للون الافتراضي.
    function kickTone(url, cb) {
        if (!url) return cb('');
        if (_toneCache[url] !== undefined) {
            if (typeof _toneCache[url] === 'string') return cb(_toneCache[url]);
            return _toneCache[url].push(cb);
        }
        var waiting = _toneCache[url] = [cb];
        var done = function (t) { _toneCache[url] = t; waiting.forEach(function (f) { f(t); }); };
        var img = new Image();
        if (/^https?:/i.test(url) && url.indexOf(location.origin) !== 0) img.crossOrigin = 'anonymous';
        img.onload = function () {
            try {
                var W = 40, H = 20, c = document.createElement('canvas');
                c.width = W; c.height = H;
                var g = c.getContext('2d');
                g.drawImage(img, 0, 0, W, H);
                var d = g.getImageData(Math.floor(W * 0.82), Math.floor(H * 0.3), Math.ceil(W * 0.18), Math.ceil(H * 0.4)).data;
                var red = 0, seen = 0;
                for (var i = 0; i < d.length; i += 4) {
                    if (d[i + 3] < 80) continue;
                    seen++;
                    var r = d[i], gg = d[i + 1], b = d[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
                    if (r === mx && mx > 90 && (mx - mn) / mx > 0.35 && r - Math.max(gg, b) > 40) red++;
                }
                done(seen && red / seen > 0.3 ? 'red' : '');
            } catch (e) { done(''); }
        };
        img.onerror = function () { done(''); };
        img.src = url;
    }
    var _FrameCard = null;
    // scale (اختياري، 1 افتراضياً): تكبير البطاقة كاملة (الإطار والاسم و×) بنفس نسبها —
    // البطاقة تنرسم بعرض الخانة ÷ scale ثم تتكبّر، فالقص الثابت حق اللوبي (100px) يبقى نفسه.
    function frameCard(player, onKick, scale) {
        var React = window.React;
        if (!React || !AGP.playerCard) return null;
        if (!_FrameCard) {
            _FrameCard = function (props) {
                var ref = React.useRef(null), boxRef = React.useRef(null);
                var st = React.useState(0), w = st[0], setW = st[1];
                var xs = React.useState(null), xPos = xs[0], setXPos = xs[1];
                var ts = React.useState(''), tone = ts[0], setTone = ts[1];
                var ds = React.useState(0), dy = ds[0], setDy = ds[1];
                React.useLayoutEffect(function () {
                    var node = ref.current;
                    if (!node) return;
                    var measure = function () { setW(Math.floor(node.clientWidth / S)); };
                    measure();
                    if (!window.ResizeObserver) return;
                    var ro = new ResizeObserver(measure);
                    ro.observe(node);
                    return function () { ro.disconnect(); };
                }, []);
                // خط الاسم يتبع ارتفاع لوح الاسم بكل إطار، ثم الأسماء الطويلة تتحرك داخل اللوح (fitAllNames).
                React.useEffect(function () {
                    if (!w || !ref.current || !boxRef.current) return;
                    var plates = ref.current.querySelectorAll('[data-agp-pcard-name="1"]');
                    // مكان × ثابت: طرف البطاقة اليمين، بنص الارتفاع (إحداثيات الصندوق نفسه قبل التكبير)
                    var bw = boxRef.current.offsetWidth, bh = boxRef.current.offsetHeight;
                    var next = { left: bw - X_SIZE - 2, top: Math.round((bh - X_SIZE) / 2) };
                    for (var i = 0; i < plates.length; i++) {
                        var ph = plates[i].clientHeight;
                        if (ph) { plates[i].style.fontSize = Math.max(9, Math.min(14, Math.round(ph * 0.65))) + 'px'; plates[i].style.lineHeight = '1.2'; }
                        // لوح اسم يوصل لين مكان × → ينقص من آخره عشان الاسم ما يدخل تحت الدائرة
                        var pl = plates[i];
                        if (!pl.dataset.w) pl.dataset.w = pl.style.width;
                        pl.style.width = pl.dataset.w;
                        var over = props.onKick ? pl.offsetLeft + pl.offsetWidth - (next.left - 4) : 0;
                        if (over > 0) pl.style.width = 'calc(' + pl.dataset.w + ' - ' + over + 'px)';
                    }
                    AGP.playerCard.fitAllNames(ref.current);
                    // صورة اللاعب تختلف من إطار لإطار (بعضها أنزل من نص القص بسبب زخرفة فوق):
                    // نحرّك البطاقة لين تصير الصورة بنص الخانة بالضبط، فتنصف على نفس الخط مع
                    // الإطارات الثانية والبطاقات اللي بدون إطار بنفس الصف.
                    var av = boxRef.current.querySelector('.agp-pcard-tpl-avatar');
                    if (av) {
                        var br = boxRef.current.getBoundingClientRect(), ar = av.getBoundingClientRect();
                        var off = Math.round(((ar.top + ar.height / 2) - (br.top + br.height / 2)) / S);
                        if (off !== dy) setDy(off);
                    }
                    if (props.onKick && (!xPos || xPos.left !== next.left || xPos.top !== next.top)) setXPos(next);
                });
                // لون × حسب لون الإطار عند مكانه
                React.useEffect(function () {
                    if (!props.onKick || !ref.current) return;
                    var fi = ref.current.querySelector('.agp-pcard-tpl-frame-img');
                    var m = fi && /url\(["']?([^"')]+)["']?\)/.exec(fi.style.backgroundImage || '');
                    var url = m ? new URL(m[1], location.href).href : null;
                    kickTone(url, function (t) { setTone(t); });
                }, [w, props.player.frame && props.player.frame.imageFilename]);
                var p = props.player;
                var S = props.scale > 0 ? props.scale : 1;
                var H = Math.round(FRAME_CARD_HEIGHT * S);
                var html = w ? AGP.playerCard.renderHtml(
                    { id: p.id, name: p.name, avatarUrl: p.avatar || null, frame: p.frame },
                    { showFrame: true, basePath: '../../', size: Math.max(20, Math.floor(w / FRAME_CARD_WIDTH_RATIO)) }
                ) : '';
                var h = React.createElement;
                var hov = React.useState(false), hover = hov[0], setHover = hov[1];
                var kick = props.onKick && xPos ? h('button', {
                    key: 'x', type: 'button', 'aria-label': 'إقصاء ' + p.name, onClick: props.onKick,
                    onMouseEnter: function () { setHover(true); }, onMouseLeave: function () { setHover(false); },
                    style: { position: 'absolute', top: xPos.top, left: xPos.left, zIndex: 10, width: X_SIZE, height: X_SIZE, boxSizing: 'border-box', borderRadius: '50%', padding: 0,
                        border: '1.5px solid ' + (tone === 'red' ? 'rgba(255,255,255,.7)' : 'rgba(248,113,113,.55)'), background: hover ? 'rgba(127,29,29,.92)' : 'rgba(10,8,16,.82)',
                        color: tone === 'red' ? '#ffffff' : '#f87171', cursor: 'pointer', display: 'grid', placeItems: 'center',
                        transform: hover ? 'scale(1.15)' : 'none', transition: 'background .2s, transform .2s', boxShadow: '0 1px 4px rgba(0,0,0,.6)' }
                }, h('svg', { width: 11, height: 11, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round', 'aria-hidden': true },
                    h('line', { x1: 6, y1: 6, x2: 18, y2: 18 }), h('line', { x1: 18, y1: 6, x2: 6, y2: 18 }))) : null;
                return h('div', {
                    ref: ref,
                    style: { width: '100%', minWidth: 0, height: H, display: 'flex', justifyContent: 'center', alignItems: 'center', direction: 'ltr', overflow: 'visible' }
                }, h('div', { ref: boxRef, style: { position: 'relative', lineHeight: 0, flexShrink: 0, transform: ((dy ? 'translateY(' + (-dy * S) + 'px) ' : '') + (S !== 1 ? 'scale(' + S + ')' : '')) || undefined } }, [
                    h('div', { key: 'card', dangerouslySetInnerHTML: { __html: html } }),
                    kick
                ]));
            };
        }
        return React.createElement(_FrameCard, { key: 'fc-' + player.name, player: player, onKick: onKick, scale: scale });
    }

    /**
     * بطاقة الإقصاء المملوكة (js/agp-elim-card.js) كعنصر React — تظهر بدل
     * تبويب الإقصاء العادي فقط لو المُقصي يملك بطاقة مفعّلة.
     * actor/target: {name, avatarUrl, elimCard}. ترجع null لو ما يملك بطاقة.
     */
    /**
     * بطاقة الفوز المملوكة (js/agp-win-card.js) كعنصر React بعرض 240px —
     * تحل محل بطاقة الفائز العادية بنفس مكانها بشاشة الفوز، فقط لو الفائز
     * يملك بطاقة مفعّلة. player: {name, avatarUrl, winCard}. lines: أسطر
     * الكرت السفلي (الترتيب/النقاط). ترجع null لو ما يملك بطاقة.
     */
    /**
     * بطاقة الإقصاء المملوكة (js/agp-elim-card.js) كعنصر React — تظهر بدل
     * نافذة الإقصاء العادية فقط لو المُقصي (فائز الجولة) يملك بطاقة مفعّلة.
     * actor/target: {name, avatarUrl, elimCard}. ترجع null لو ما يملك بطاقة.
     */
    // reason (اختياري): 'self' أقصى نفسه · 'timeout' طلع بانتهاء الوقت — شوف js/agp-elim-card.js.
    function elimCard(actor, target, key, reason) {
        var React = window.React;
        if (!React || !AGP.elimCard || !actor || !AGP.elimCard.canShow(actor)) return null;
        return React.createElement('div', { key: key || 'ec', style: { width: '100%', lineHeight: 0 }, dangerouslySetInnerHTML: { __html: AGP.elimCard.renderHtml(actor, target, reason ? { reason: reason } : null) } });
    }
    function hasElimCard(actor) {
        return !!(actor && AGP.elimCard && AGP.elimCard.canShow(actor));
    }

    function winCard(player, lines, key, width) {
        var React = window.React;
        if (!React || !AGP.winCard || !player || !AGP.winCard.canShow(player)) return null;
        // الحركة على الغلاف (مرة وحدة عند الظهور) — المحتوى يتحدّث بدونها لما توصل النقاط.
        return React.createElement('div', { key: key || 'wc', style: { width: width || 240, maxWidth: '100%', lineHeight: 0, animation: 'agpWinCardPop .55s cubic-bezier(.2,1.3,.4,1) both' }, dangerouslySetInnerHTML: { __html: AGP.winCard.renderHtml(player, lines, { pop: false }) } });
    }
    function hasWinCard(player) {
        return !!(player && AGP.winCard && AGP.winCard.canShow(player));
    }

    var _connected = false;
    function connect() {
        var saved = getSavedConnection();
        if (_connected || !saved || !AGP.streamConnector) return false;
        _connected = true;
        AGP.streamConnector.connect('tiktok', { username: saved.username });
        return true;
    }

    /** cb(payload) لكل تعليق من شات البث. ترجع دالة لإلغاء الاستماع. */
    function onComment(cb) {
        if (!AGP.events || typeof AGP.events.on !== 'function') return function () {};
        return AGP.events.on('stream:commentReceived', function (payload) {
            if (!payload || typeof payload.text !== 'string' || !payload.id) return;
            cb(payload);
        });
    }

    // هدايا قائمة الإعدادات (GIFTS في index.html) ← اسم الهدية كما يرسله تيك توك (giftName).
    var GIFT_NAMES = {
        rose: ['Rose'], tiktok: ['TikTok'], icecream: ['Ice Cream Cone', 'Ice Cream'],
        fingerheart: ['Finger Heart'], perfume: ['Perfume'], doughnut: ['Doughnut'],
        cap: ['Cap'], handhearts: ['Hand Hearts'], corgi: ['Corgi'],
        moneygun: ['Money Gun'], galaxy: ['Galaxy'], jet: ['Private Jet'],
        car: ['Sports Car'], lion: ['Lion'], universe: ['TikTok Universe', 'Universe']
    };
    function giftKey(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
    /**
     * هل الهدية القادمة من البث تطابق هدية الإعدادات (id)؟ بالاسم، أو بقيمة
     * العملات (giftValue من تيك توك = coins هدية الإعدادات) لأن أسماء تيك توك
     * الإنجليزية ما تطابق دائماً الأسماء المحفوظة هنا.
     */
    function giftMatches(giftId, giftName, giftValue, coins) {
        var got = giftKey(giftName);
        if (got && got === giftKey(giftId)) return true;
        if (got && (GIFT_NAMES[giftId] || []).some(function (n) { return giftKey(n) === got; })) return true;
        var c = Number(coins), v = Number(giftValue);
        return c > 0 && v > 0 && c === v;
    }

    /** cb(payload) لكل هدية من البث ({id, name, giftName, ...}). ترجع دالة لإلغاء الاستماع. */
    function onGift(cb) {
        if (!AGP.events || typeof AGP.events.on !== 'function') return function () {};
        return AGP.events.on('stream:giftReceived', function (payload) {
            if (!payload || !payload.id) return;
            cb(payload);
        });
    }

    /**
     * سجل اللاعبين: الشاشات تتعامل بالأسماء (كما في التصميم)، وهنا نربط كل
     * اسم بـ id ثابت من المنصة (tiktok:<username>) وصورته. لو تكرر اسم
     * العرض لحسابين مختلفين يُضاف رقم للاسم الثاني حتى يبقى كل اسم فريداً.
     */
    function createRegistry(initial) {
        var byName = Object.assign({}, initial || {});
        var byId = {};
        Object.keys(byName).forEach(function (n) { if (byName[n] && byName[n].id) byId[byName[n].id] = n; });
        return {
            nameFor: function (payload) {
                if (byId[payload.id]) {
                    var known = byId[payload.id];
                    if (payload.avatarUrl && !byName[known].avatar) byName[known].avatar = payload.avatarUrl;
                    if (payload.frame) byName[known].frame = payload.frame;
                    if (payload.elimCard !== undefined) byName[known].elimCard = payload.elimCard || null;
                    if (payload.winCard !== undefined) byName[known].winCard = payload.winCard || null;
                    return known;
                }
                var base = String(payload.name || payload.id).trim() || String(payload.id);
                var name = base, k = 2;
                while (byName[name]) name = base + ' ' + (k++);
                byName[name] = { id: payload.id, avatar: payload.avatarUrl || null, frame: payload.frame || null, elimCard: payload.elimCard || null, winCard: payload.winCard || null };
                byId[payload.id] = name;
                return name;
            },
            avatar: function (name) { return (byName[name] && byName[name].avatar) || null; },
            id: function (name) { return (byName[name] && byName[name].id) || null; },
            // اللاعب بصيغة AGP ({id, name, avatarUrl, elimCard, winCard}) — لبطاقتي الإقصاء والفوز
            player: function (name) {
                var p = byName[name] || {};
                return { id: p.id || name, name: name, avatarUrl: p.avatar || null, elimCard: p.elimCard || null, winCard: p.winCard || null };
            },
            // لاعب عنده إطار مفعّل من المنصة → بيانات بطاقته، وإلا null
            framed: function (name) {
                var p = byName[name];
                return p && p.frame && p.frame.imageFilename ? { name: name, id: p.id, avatar: p.avatar, frame: p.frame } : null;
            },
            all: function () { return byName; }
        };
    }

    window.BW = {
        libraryUrl: new URL('../../games.html', location.href).href, // نفس الدومين (مكتبة الألعاب)
        keys: { setup: 'bw-setup', roster: 'bw-roster', players: 'bw-players' },
        readJSON: readJSON,
        writeJSON: writeJSON,
        getSavedConnection: getSavedConnection,
        norm: norm,
        join: join,
        frameCard: frameCard,
        elimCard: elimCard,
        hasElimCard: hasElimCard,
        winCard: winCard,
        hasWinCard: hasWinCard,
        connect: connect,
        onComment: onComment,
        onGift: onGift,
        giftMatches: giftMatches,
        createRegistry: createRegistry
    };
}());

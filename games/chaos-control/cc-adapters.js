// @ts-check
/**
 * CHAOS CONTROL — طبقة Adapters لمنصات البث (قابلة للتبديل).
 *
 * interface LivePlatformAdapter {
 *   connect(config): Promise<void>; disconnect(): Promise<void>;
 *   onGift(h): Unsubscribe; onLike(h): Unsubscribe; onShare(h): Unsubscribe; onComment?(h): Unsubscribe;
 *   onStatus(h): Unsubscribe; getStatus(): ConnectionStatus; capabilities(): {gifts, likes, shares}
 * }
 *
 * 1) MockTikTokAdapter — الافتراضي (DEMO MODE): يولّد أحداث تجريبية (هدايا بمعرّفات demo-*،
 *    تكبيس، مشاركة، سلاسل هدايا متكررة، وإعادة إرسال مكررة لاختبار منع التكرار).
 * 2) AgpTikTokAdapter — الربط الحقيقي: يستخدم موصّل تيك توك الموجود بالمنصة
 *    (backend/platforms/tiktok/tiktok-connector.js ← WebSocket ← adapters/agp-tiktok-adapter.js).
 *    ما يطلب كلمة مرور ولا كوكيز ولا توكن: الخادم يتصل فقط بحساب تيك توك الموثّق
 *    على حساب الموقع (OAuth)، وما فيه أي سر بالواجهة. هذا الموصّل يعتمد على مكتبة غير رسمية
 *    (tiktok-live-connector) — شوف README: ممكن تتوقف أو تتغير بأي وقت، واللعبة تكمل بوضع DEMO.
 *
 * الأحداث تنمرّر خام للمحرك (cc-engine.js) وهو اللي يوحّدها ويقرر.
 */
(function (/** @type {any} */ root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) { module.exports = api; return; }
    /** @type {any} */ var AGP = root.AymanGamesPlatform = root.AymanGamesPlatform || {};
    AGP.chaosControl = AGP.chaosControl || {};
    AGP.chaosControl.adapters = api;
}(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    var STATUS = { DEMO: 'DEMO MODE', CONNECTING: 'CONNECTING', LIVE: 'LIVE CONNECTED', DISCONNECTED: 'DISCONNECTED', RECONNECTING: 'RECONNECTING' };

    /** مجموعة مستمعين بسيطة ترجع دالة إلغاء */
    function hub() {
        /** @type {Array<(p:any)=>void>} */ var fns = [];
        return {
            /** @param {(p:any)=>void} fn */
            add: function (fn) { fns.push(fn); return function () { fns = fns.filter(function (f) { return f !== fn; }); }; },
            /** @param {any} p */
            emit: function (p) { fns.slice().forEach(function (f) { try { f(p); } catch (e) { /* مستمع معطوب ما يوقف الباقي */ } }); }
        };
    }

    // =====================================================================
    // MockTikTokAdapter
    // =====================================================================
    /** هدايا تجريبية — معرّفات وهمية واضحة (demo-*) وليست معرّفات تيك توك */
    var DEMO_GIFTS = [
        { giftId: 'demo-1', giftName: 'Demo Spark', diamonds: 1 },
        { giftId: 'demo-2', giftName: 'Demo Star', diamonds: 5 },
        { giftId: 'demo-3', giftName: 'Demo Bolt', diamonds: 10 },
        { giftId: 'demo-4', giftName: 'Demo Crown', diamonds: 30 },
        { giftId: 'demo-5', giftName: 'Demo Rocket', diamonds: 99 },
        { giftId: 'demo-6', giftName: 'Demo Planet', diamonds: 299 },
        { giftId: 'demo-7', giftName: 'Demo Comet', diamonds: 500 },
        { giftId: 'demo-8', giftName: 'Demo Galaxy', diamonds: 1000 }
    ];
    var DEMO_NAMES = ['نورة', 'سلطان', 'Lama', 'خالد', 'ريم', 'فيصل', 'جود', 'تركي', 'سارا', 'ماجد', 'هيا', 'بندر', 'Dana', 'عزوز', 'مشاعل', 'Omar'];

    /** @param {{ random?: () => number, now?: () => number, setInterval?: any, clearInterval?: any }} [opts] */
    function createMockAdapter(opts) {
        opts = opts || {};
        var random = opts.random || Math.random, now = opts.now || function () { return Date.now(); };
        var gifts = hub(), likes = hub(), shares = hub(), comments = hub(), statuses = hub();
        var status = STATUS.DEMO, seq = 0, totalLikes = 0, autoTimer = /** @type {any} */ (null);
        /** @type {Array<{kind:string, payload:any}>} */ var sent = [];
        var setI = opts.setInterval || (typeof setInterval !== 'undefined' ? setInterval : null);
        var clrI = opts.clearInterval || (typeof clearInterval !== 'undefined' ? clearInterval : null);

        function viewer() { var i = Math.floor(random() * DEMO_NAMES.length); return { id: 'demo-user:' + i, name: DEMO_NAMES[i] }; }
        /** @param {string} kind @param {any} p */
        function remember(kind, p) { sent.push({ kind: kind, payload: p }); if (sent.length > 50) sent.shift(); }

        var api = {
            id: 'mock', label: 'Demo Simulator',
            /** @param {any} [_cfg] */
            connect: function (_cfg) { status = STATUS.DEMO; statuses.emit(status); return Promise.resolve(); },
            disconnect: function () { api.stopAuto(); return Promise.resolve(); },
            onGift: gifts.add, onLike: likes.add, onShare: shares.add, onComment: comments.add, onStatus: statuses.add,
            getStatus: function () { return status; },
            capabilities: function () { return { gifts: 'supported', likes: 'supported', shares: 'supported' }; },
            catalog: function () { return DEMO_GIFTS.slice(); },
            /**
             * يرسل هدية تجريبية. repeatCount > 1 = هدية متكررة (combo) بحدث نهائي واحد يحمل العدد.
             * @param {{ giftId?: string, repeatCount?: number, user?: {id:string,name:string} }} [o]
             */
            emitGift: function (o) {
                o = o || {};
                var g = DEMO_GIFTS.filter(function (x) { return x.giftId === o.giftId; })[0] || DEMO_GIFTS[Math.floor(random() * DEMO_GIFTS.length)];
                var u = o.user || viewer();
                var p = { eventId: 'mock-' + (++seq), id: u.id, name: u.name, giftId: g.giftId, giftName: g.giftName, diamondCount: g.diamonds, repeatCount: Math.max(1, o.repeatCount || 1), repeatEnd: true, timestamp: now() };
                remember('gift', p); gifts.emit(p); return p;
            },
            /** دفعة تكبيس (فرق) @param {number} count @param {{id:string,name:string}} [user] */
            emitLikes: function (count, user) {
                var u = user || viewer(); totalLikes += count;
                var p = { id: u.id, name: u.name, count: count, totalLikes: undefined, timestamp: now() };
                delete p.totalLikes;
                remember('like', p); likes.emit(p); return p;
            },
            /** @param {{id:string,name:string}} [user] */
            emitShare: function (user) {
                var u = user || viewer();
                var p = { eventId: 'mock-share-' + (++seq), id: u.id, name: u.name, timestamp: now() };
                remember('share', p); shares.emit(p); return p;
            },
            /** يعيد إرسال آخر n أحداث كما هي — يحاكي إعادة callback بعد reconnect (المفروض تنرفض كمكررة) @param {number} n */
            replayLast: function (n) {
                var list = sent.slice(-n);
                list.forEach(function (e) { var p = Object.assign({}, e.payload); if (e.kind === 'gift') gifts.emit(p); else if (e.kind === 'share') shares.emit(p); else likes.emit(p); });
                return list.length;
            },
            /** يحاكي انقطاع ورجوع الاتصال (لعرض حالات الموصّل) */
            simulateDrop: function () {
                status = STATUS.DISCONNECTED; statuses.emit(status);
                setTimeout(function () { status = STATUS.RECONNECTING; statuses.emit(status); }, 800);
                setTimeout(function () { status = STATUS.DEMO; statuses.emit(status); }, 2200);
            },
            /** مولّد عشوائي مستمر للتجربة @param {number} perSec */
            startAuto: function (perSec) {
                api.stopAuto();
                if (!setI) return;
                var rate = Math.max(0.2, Math.min(50, perSec || 1));
                autoTimer = setI(function () {
                    var r = random();
                    if (r < 0.45) api.emitGift({ repeatCount: random() < 0.15 ? 1 + Math.floor(random() * 5) : 1 });
                    else if (r < 0.9) api.emitLikes(5 + Math.floor(random() * 60));
                    else api.emitShare();
                }, 1000 / rate);
            },
            stopAuto: function () { if (autoTimer && clrI) clrI(autoTimer); autoTimer = null; },
            isAuto: function () { return !!autoTimer; }
        };
        return api;
    }

    // =====================================================================
    // AgpTikTokAdapter — جسر لموصّل تيك توك الحقيقي بالمنصة
    // =====================================================================
    /**
     * @param {any} AGP window.AymanGamesPlatform
     */
    function createAgpTikTokAdapter(AGP) {
        var gifts = hub(), likes = hub(), shares = hub(), comments = hub(), statuses = hub();
        var status = STATUS.DISCONNECTED, everConnected = false, wanted = false, bound = false;
        var sharesSeen = false;
        /** @type {Array<() => void>} */ var offs = [];

        /** @param {string} s */
        function setStatus(s) { if (s === status) return; status = s; statuses.emit(s); }
        /** حالة موصّل المنصة ← حالات الوثيقة @param {string} raw */
        function mapStatus(raw) {
            if (raw === 'connected') { everConnected = true; return STATUS.LIVE; }
            if (raw === 'connecting') return everConnected ? STATUS.RECONNECTING : STATUS.CONNECTING;
            return wanted && everConnected ? STATUS.RECONNECTING : STATUS.DISCONNECTED;
        }
        function bind() {
            if (bound || !AGP || !AGP.events || typeof AGP.events.on !== 'function') return;
            bound = true;
            /** @param {string} name @param {(p:any)=>void} fn */
            var on = function (name, fn) { var u = AGP.events.on(name, fn); if (typeof u === 'function') offs.push(u); };
            on('stream:giftReceived', function (/** @type {any} */ p) { if (p) gifts.emit(p); });
            on('stream:likeReceived', function (/** @type {any} */ p) { if (p) likes.emit(p); });
            // المشاركة: الخادم يرسلها كـ 'share' (backend/websocket/ws-server.js) — لين ما يوصل أول حدث
            // نعرضها "غير مؤكدة" بلوحة الستريمر بدل ما نفترض إنها شغالة.
            on('stream:shareReceived', function (/** @type {any} */ p) { if (p) { sharesSeen = true; shares.emit(p); } });
            on('stream:commentReceived', function (/** @type {any} */ p) { if (p) comments.emit(p); });
            on('stream:statusChanged', function (/** @type {any} */ p) {
                if (!p || (p.platform && p.platform !== 'tiktok')) return;
                setStatus(mapStatus(String(p.status || '')));
            });
        }
        function savedUsername() {
            try { var d = JSON.parse(root.localStorage.getItem('agp:agp-stream-connection') || 'null'); return d && d.username ? String(d.username) : ''; } catch (e) { return ''; }
        }

        var api = {
            id: 'tiktok', label: 'TikTok LIVE (موصّل المنصة)',
            /** @param {{ username?: string }} [cfg] */
            connect: function (cfg) {
                bind();
                var username = (cfg && cfg.username) || savedUsername();
                if (!AGP || !AGP.streamConnector || typeof AGP.streamConnector.connect !== 'function') {
                    setStatus(STATUS.DISCONNECTED);
                    return Promise.reject(new Error('stream connector unavailable'));
                }
                if (!username) { setStatus(STATUS.DISCONNECTED); return Promise.reject(new Error('no_username')); }
                wanted = true; setStatus(everConnected ? STATUS.RECONNECTING : STATUS.CONNECTING);
                try { AGP.streamConnector.connect('tiktok', { username: username }); }
                catch (e) { setStatus(STATUS.DISCONNECTED); return Promise.reject(e); }
                // إعادة المحاولة (exponential backoff + jitter) يتولاها adapters/agp-tiktok-adapter.js
                return Promise.resolve();
            },
            disconnect: function () {
                wanted = false;
                try { if (AGP && AGP.streamConnector && AGP.streamConnector.disconnect) AGP.streamConnector.disconnect('tiktok'); } catch (e) { /* تجاهل */ }
                setStatus(STATUS.DISCONNECTED);
                return Promise.resolve();
            },
            onGift: gifts.add, onLike: likes.add, onShare: shares.add, onComment: comments.add, onStatus: statuses.add,
            getStatus: function () {
                try { var raw = AGP && AGP.streamConnector && AGP.streamConnector.getStatus ? AGP.streamConnector.getStatus('tiktok') : null; if (raw) { var m = mapStatus(String(raw)); if (m !== status) setStatus(m); } } catch (e) { /* تجاهل */ }
                return status;
            },
            /** health check: هل الموصّل متصل فعلاً الآن؟ */
            healthy: function () { return api.getStatus() === STATUS.LIVE; },
            capabilities: function () { return { gifts: 'supported', likes: 'supported', shares: sharesSeen ? 'supported' : 'unverified' }; },
            savedUsername: savedUsername,
            dispose: function () { offs.forEach(function (f) { try { f(); } catch (e) { /* */ } }); offs = []; bound = false; }
        };
        return api;
    }

    return { STATUS: STATUS, DEMO_GIFTS: DEMO_GIFTS, createMockAdapter: createMockAdapter, createAgpTikTokAdapter: createAgpTikTokAdapter };
}));

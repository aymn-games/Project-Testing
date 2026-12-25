/**
 * AGP TIKTOK ADAPTER (frontend) — WebSocket bridge only; this file has no
 * idea whether the data is mocked or real (that's the backend's decision
 * in backend/platforms/connector-router.js). It opens one WebSocket to
 * the backend, sends connect/disconnect on request, and routes incoming
 * status/comment/gift/follow/like/error messages to the same AGP entry points
 * documented in docs/BACKEND_ARCHITECTURE.md §10-12 — meaning once the
 * backend's tiktok-connector.js goes from stub to real implementation,
 * this file needs no changes at all.
 *
 * Mutates the existing AGP.services.TikTokService object in place rather
 * than replacing it.
 *
 * Requires js/agp-core.js, js/agp-events.js, js/agp-services.js,
 * js/agp-stream-connector.js, js/agp-keyword-manager.js,
 * js/agp-queue-manager.js loaded first.
 */

window.AymanGamesPlatform = window.AymanGamesPlatform || {};

(function (AGP) {
    'use strict';

    if (!AGP.log) { AGP.log = function () {}; }
    if (!AGP.events) { AGP.events = { emit: function () {}, on: function () { return function () {}; } }; }

    if (!AGP.services || !AGP.services.TikTokService) {
        AGP.log('TikTok Adapter: AGP.services.TikTokService not found, cannot attach.');
        return;
    }

    var PLATFORM_KEY = 'tiktok';

    var BACKEND_WS_URL = 'wss://project-testing-akds.onrender.com';

    var _socket = null;
    var _connecting = false;
    var _commentCallback = null;
    var _giftCallback = null;
    var _pendingConnectOptions = null;

    /* Auto-reconnect for the browser<->backend socket itself (separate from
     * the backend's own reconnect to TikTok). No attempt cap — exponential
     * backoff capped at WS_RECONNECT_MAX_DELAY_MS, retried until success or
     * manual disconnect. Reuses _connecting as the "should we be connected
     * right now?" flag, set false by disconnectFromLiveStream(). */
    var WS_RECONNECT_BASE_DELAY_MS = 1000;
    var WS_RECONNECT_MAX_DELAY_MS = 30000;
    var _wsReconnectAttempts = 0;
    var _wsReconnectTimer = null;

    function clearWsReconnectTimer() {
        if (_wsReconnectTimer !== null) {
            clearTimeout(_wsReconnectTimer);
            _wsReconnectTimer = null;
        }
    }

    function scheduleWsReconnect() {
        if (!_connecting) return; // manually disconnected — no retry

        var delay = Math.min(WS_RECONNECT_BASE_DELAY_MS * Math.pow(2, _wsReconnectAttempts), WS_RECONNECT_MAX_DELAY_MS);
        delay += Math.floor(Math.random() * 500); // jitter
        _wsReconnectAttempts++;

        AGP.log('TikTok Adapter: backend connection lost, retrying in ' + delay + 'ms (attempt ' + _wsReconnectAttempts + ')…');
        if (AGP.streamConnector) AGP.streamConnector.reportStatus(PLATFORM_KEY, 'connecting');

        clearWsReconnectTimer();
        _wsReconnectTimer = setTimeout(function () {
            _wsReconnectTimer = null;
            if (!_connecting) return; // disconnected while waiting
            openSocketAndConnect();
        }, delay);
    }

    function handleIncomingComment(payload) {
        if (_commentCallback) _commentCallback(payload);

        // Broadcast every comment regardless of keyword/followers filtering,
        // so games and console diagnostics (?agpDebug=1) can react to raw chat.
        AGP.events.emit('stream:commentReceived', payload);

        // "Followers only" filtering lives here (moved from the backend,
        // where it couldn't be verified reliably).
        if (AGP.gameShell && typeof AGP.gameShell.getSettings === 'function') {
            var shellSettings = AGP.gameShell.getSettings();
            if (shellSettings.followersOnly && !payload.isFollower) {
                return;
            }
        }

        // avatarUrl/frame/entrance feed the player card (agp-player-card.js)
        // and the entrance intro animation (agp-entrance.js); elimCard feeds
        // the owned elimination card (agp-elim-card.js); winCard the owned win
        // card (agp-win-card.js); character the chosen anime character ('girl'|'boy'|null — docs/CHARACTERS.md).
        var playerData = { id: payload.id, name: payload.name, avatarUrl: payload.avatarUrl || null, frame: payload.frame || null, entrance: payload.entrance || null, elimCard: payload.elimCard || null, winCard: payload.winCard || null, character: payload.character || null, characterLook: payload.characterLook || null };
        var keywordActive = AGP.keywordManager && AGP.keywordManager.isActive();

        if (keywordActive) {
            AGP.keywordManager.checkKeyword(payload.text, playerData);
        } else if (AGP.queueManager && typeof AGP.queueManager.enqueue === 'function') {
            AGP.queueManager.enqueue(PLATFORM_KEY, playerData);
        }
    }

    function handleIncomingGift(payload) {
        if (_giftCallback) _giftCallback(payload);
        AGP.events.emit('stream:giftReceived', payload);
    }

    // تكبيسات مشاهد (مجمّعة من الخادم): {id, name, count, avatarUrl} — شد الحبل وفورمولا ون
    function handleIncomingLike(payload) {
        AGP.events.emit('stream:likeReceived', payload);
    }

    function handleIncomingFollow(payload) {
        AGP.events.emit('stream:followReceived', payload);
    }

    function handleIncomingStatus(payload) {
        if (!AGP.streamConnector || typeof AGP.streamConnector.reportStatus !== 'function') return;
        // Only access-denial messages (they carry a reason code) are meant for
        // the user; connector errors stay behind each game's own generic text.
        AGP.streamConnector.reportStatus(PLATFORM_KEY, payload.status, payload.reason ? payload.message : undefined);
        // البث انتهى فعلياً في تيك توك (الخادم أوقف الموصِّل) — js/agp-live-watch.js
        // يمسح الاتصال المحفوظ ويعرض الرسالة.
        if (payload.reason === 'stream_ended') AGP.events.emit('stream:liveEnded', { platform: PLATFORM_KEY, message: payload.message || null });
    }

    // Same storage key as auth/auth-client.js (read directly so games that
    // don't load auth-client still send it).
    function getSiteAuthToken() {
        try {
            if (window.AGPAuth && typeof window.AGPAuth.getToken === 'function') return window.AGPAuth.getToken();
            return localStorage.getItem('agp_auth_token') || null;
        } catch (e) { return null; }
    }

    // الاتصال المحفوظ بمكتبة الألعاب (games.html) — نفس صيغة js/agp-storage-manager.js.
    function readSavedConnection() {
        try {
            var d = JSON.parse(localStorage.getItem('agp:agp-stream-connection') || 'null');
            return d && typeof d.username === 'string' && d.username ? d : null;
        } catch (e) { return null; }
    }
    function readSelectedPlatform() {
        try { return JSON.parse(localStorage.getItem('agp:agp-stream-platform') || 'null'); } catch (e) { return null; }
    }

    // [AGP.streamPlatform] المنصة الحالية للألعاب والأدوات: من الاتصال
    // المحفوظ، وإلا اختيار مكتبة الألعاب، وإلا تيك توك. supports(feature)
    // يخلّي أي لعبة/أداة تخفي اللي ما ينفع للمنصة (js/agp-game-shell.js).
    var PLATFORM_FEATURES = {
        tiktok: { likes: true, followersOnly: true, tiktokGifts: true, shares: true },
        kick: { subscriptions: true },
        twitch: { subscriptions: true },
        // «غرفة الجوالات» (اللعب بدون بث — phone-room.html): اللاعبين يرسلون
        // من جوالاتهم تعليقات وهدايا تيك توك وتكبيس، بنفس شكل أحداث البث.
        phone: { likes: true, tiktokGifts: true }
    };
    var PLATFORM_LABELS = { tiktok: 'تيك توك', kick: 'كيك', twitch: 'تويتش', phone: 'غرفة الجوالات' };
    function currentPlatform() {
        var saved = readSavedConnection();
        if (saved && PLATFORM_FEATURES[saved.platform]) return saved.platform;
        var sel = readSelectedPlatform();
        return PLATFORM_FEATURES[sel] ? sel : 'tiktok';
    }
    AGP.streamPlatform = {
        get: currentPlatform,
        label: function () { return PLATFORM_LABELS[currentPlatform()] || PLATFORM_LABELS.tiktok; },
        supports: function (feature) { return Boolean((PLATFORM_FEATURES[currentPlatform()] || {})[feature]); }
    };

    function handleIncomingError(payload) {
        AGP.log('TikTok Adapter: backend reported error —', payload.code, payload.message);
    }

    function handleSocketMessage(rawMessage) {
        var envelope;
        try {
            envelope = JSON.parse(rawMessage);
        } catch (err) {
            AGP.log('TikTok Adapter: received non-JSON message, ignored.');
            return;
        }
        if (!envelope || !envelope.type || !envelope.payload) return;

        switch (envelope.type) {
            case 'status': handleIncomingStatus(envelope.payload); break;
            case 'comment': handleIncomingComment(envelope.payload); break;
            case 'gift': handleIncomingGift(envelope.payload); break;
            case 'giftStart': if (envelope.payload) AGP.events.emit('stream:giftStart', envelope.payload); break;
            case 'follow': handleIncomingFollow(envelope.payload); break;
            case 'like': handleIncomingLike(envelope.payload); break;
            case 'error': handleIncomingError(envelope.payload); break;
            default: AGP.log('TikTok Adapter: unknown message type from backend:', envelope.type);
        }
    }

    function sendToBackend(type, payload) {
        if (!_socket || _socket.readyState !== 1 /* OPEN */) return;
        _socket.send(JSON.stringify({ type: type, payload: payload || {}, timestamp: Date.now() }));
    }

    function ensureSocketOpen(onOpenSendConnect) {
        if (_socket && (_socket.readyState === 0 /* CONNECTING */ || _socket.readyState === 1 /* OPEN */)) {
            if (_socket.readyState === 1) onOpenSendConnect();
            return;
        }

        _socket = new WebSocket(BACKEND_WS_URL);

        _socket.onopen = function () {
            AGP.log('TikTok Adapter: WebSocket connected to backend.');
            _wsReconnectAttempts = 0;
            clearWsReconnectTimer();
            onOpenSendConnect();
        };
        _socket.onmessage = function (event) { handleSocketMessage(event.data); };
        _socket.onerror = function (err) {
            AGP.log('TikTok Adapter: WebSocket error.', err);
            if (AGP.streamConnector) AGP.streamConnector.reportStatus(PLATFORM_KEY, 'error');
        };
        _socket.onclose = function () {
            AGP.log('TikTok Adapter: WebSocket closed.');
            _socket = null;
            scheduleWsReconnect(); // no-ops if _connecting is already false
        };
    }

    // منصة البث عند الخادم: 'tiktok' افتراضياً، أو 'kick'. اللعبة تقدر تحددها
    // (options.platform)، وإلا تنقرأ من الاتصال المحفوظ بمكتبة الألعاب
    // (games.html → {platform, username}) لو هو نفس اليوزر — فكل الألعاب
    // تعرف المنصة تلقائياً بدون أي تعديل فيها. الواجهة تبقى تعامل الاتصال
    // كاتصال بث واحد بنفس المفتاح PLATFORM_KEY، والأحداث بنفس الشكل.
    function backendPlatform() {
        var opts = _pendingConnectOptions || {};
        if (PLATFORM_FEATURES[opts.platform]) return opts.platform;
        var saved = readSavedConnection();
        if (saved && saved.platform && saved.platform !== PLATFORM_KEY && PLATFORM_FEATURES[saved.platform] && opts.username &&
            String(saved.username).toLowerCase() === String(opts.username).toLowerCase()) return saved.platform;
        return PLATFORM_KEY;
    }

    function openSocketAndConnect() {
        ensureSocketOpen(function () {
            if (!_connecting) return; // disconnected before the socket finished opening
            sendToBackend('connect', {
                platform: backendPlatform(),
                username: (_pendingConnectOptions && _pendingConnectOptions.username) || null,
                followersOnly: Boolean(_pendingConnectOptions && _pendingConnectOptions.followersOnly),
                // مسار صفحة اللعبة — يظهر بصفحة «البثوث الشغّالة» بلوحة الأدمن.
                page: (typeof location !== 'undefined' && location.pathname) || null,
                // The backend only connects to the TikTok account verified on
                // the logged-in site account (see ws-server.js
                // checkStreamConnectAllowed) — it needs the session token.
                authToken: getSiteAuthToken()
            });
        });
    }

    AGP.services.TikTokService.connectToLiveStream = function (options) {
        _connecting = true;
        _pendingConnectOptions = options || {};
        _wsReconnectAttempts = 0;
        clearWsReconnectTimer();

        openSocketAndConnect();
    };

    AGP.services.TikTokService.disconnectFromLiveStream = function () {
        _connecting = false;
        clearWsReconnectTimer();
        sendToBackend('disconnect', { platform: backendPlatform() });
        if (_socket) {
            _socket.close();
            _socket = null;
        }
    };

    AGP.services.TikTokService.onComment = function (callback) {
        _commentCallback = (typeof callback === 'function') ? callback : null;
    };

    AGP.services.TikTokService.onGift = function (callback) {
        _giftCallback = (typeof callback === 'function') ? callback : null;
    };

    /**
     * «تجربة حية» (rc-sim.html — للأدمن): رسالة بث وهمية بنفس شكل رسائل الخادم
     * ({type:'comment'|'gift'|'like'|'follow', payload}) تمر بنفس مسار الرسائل الحقيقية
     * (كلمة الدخول، فلتر المتابعين، الأحداث). ما تفتح أي اتصال.
     */
    AGP.services.TikTokService._simulate = function (envelope) {
        if (envelope && envelope.type && envelope.payload) handleSocketMessage(JSON.stringify(envelope));
    };

    AGP.log('AGP TikTok Adapter attached to AGP.services.TikTokService (WebSocket bridge — backend decides mock vs. real).');

}(window.AymanGamesPlatform));

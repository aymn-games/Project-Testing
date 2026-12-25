/**
 * غارة الدجاج — ربط شاشات اللعبة بالمنصة (منسوخ من games/team-war/tw-platform.js).
 *
 * الإعدادات (index.html + barn-settings.js) واللوبي (lobby.html) وشاشة الفوز بالشاشات الموحّدة
 * (js/agp-screens.js)، وشاشة اللعب (game.html) ثري دي بـ barn-game.js + barn3d.js.
 * هذا الملف هو طبقة الربط الوحيدة بينها وبين المنصة:
 *  - حالة الاتصال بالبث: من الاتصال الموثّق المحفوظ بمكتبة الألعاب
 *    (games.html → localStorage 'agp:agp-stream-connection').
 *  - الشات: AGP.streamConnector + adapters/agp-tiktok-adapter.js
 *    (الحدث 'stream:commentReceived').
 *  - الهدايا (قدرات اللعب): 'stream:giftReceived' (onGift/giftMatches).
 *  - بيانات اللاعبين (id/صورة/إطار/شكل الشخصية) تُحفظ بـ 'barn-players' بجانب
 *    'barn-roster' ([[أسماء الفريق A], [B], ...]) و'barn-settings'.
 * يحتاج تحميل ملفات js/agp-*.js + الأدابتر + auth/auth-client.js قبله.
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

    // تطبيع النص قبل المقارنة — كلمة الدخول ورقم اللاعب بالشات.
    // التشكيل والتطويل والرموز غير المرئية والترقيم · أ إ آ ٱ ← ا · ة ← ه · ى ← ي · ؤ ← و · ئ ← ي · حذف ء
    // الحروف الفارسية (ی ک ہ) · الأرقام العربية والفارسية · "ال" أول كل كلمة · المسافات · تكرار الحرف.
    function norm(s) {
        // الأرقام العربية/الفارسية تتحول قبل حذف التشكيل (مداها داخل مدى التشكيل ً-ٰ فكانت تنحذف)
        return String(s == null ? '' : s).normalize('NFKC').trim()
            .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
            .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
            .replace(/[ً-ٰٟۖ-ۭـ]/g, '').replace(/[​-‏‪-‮⁦-⁩﻿]/g, '')
            .replace(/[أإآٱٲٳ]/g, 'ا').replace(/[ةۃہە]/g, 'ه')
            .replace(/[ىیېۍ]/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '').replace(/ک/g, 'ك')
            .toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '')
            .split(/\s+/).map(function (w) { return w.replace(/^ال/, ''); }).join('')
            .replace(/(\p{L})\1+/gu, '$1');
    }

    /** رقم لاعب مكتوب بالشات (أرقام عربية/فارسية/إنجليزية، مع مسافات أو رموز حوله) أو null. */
    function chatNumber(text) {
        // كل أشكال الأرقام: إنجليزية 0-9، عربية ٠-٩، فارسية ۰-۹، وعريضة ０-９ (عبر NFKC)
        var s = String(text == null ? '' : text).normalize('NFKC').trim()
            .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
            .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
        if (s.replace(/[\s0-9#.\-]/g, '').length) return null;
        var t = s.replace(/[^0-9]/g, '');
        if (!t || t.length > 4) return null;
        var n = parseInt(t, 10);
        return n > 0 ? n : null;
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

    /**
     * سجل اللاعبين: الشاشات تتعامل بالأسماء (كما في التصميم)، وهنا نربط كل
     * اسم بـ id ثابت من المنصة (tiktok:<username>) وصورته وإطاره وبطاقة
     * (صورته وإطاره). لو تكرر اسم العرض لحسابين مختلفين يُضاف رقم
     * للاسم الثاني حتى يبقى كل اسم فريداً.
     */
    function createRegistry(initial) {
        var byName = Object.assign({}, initial || {});
        var byId = {};
        Object.keys(byName).forEach(function (n) { if (byName[n] && byName[n].id) byId[byName[n].id] = n; });
        return {
            nameFor: function (payload) {
                if (byId[payload.id]) {
                    var known = byName[byId[payload.id]];
                    if (payload.avatarUrl) known.avatar = payload.avatarUrl;
                    if (payload.frame !== undefined) known.frame = payload.frame || null;
                    if (payload.winCard !== undefined) known.winCard = payload.winCard || null;
                    if (payload.characterLook !== undefined) known.look = payload.characterLook || null;
                    if (payload.character !== undefined) known.character = payload.character || null;
                    return byId[payload.id];
                }
                var base = String(payload.name || payload.id).trim() || String(payload.id);
                var name = base, k = 2;
                while (byName[name]) name = base + ' ' + (k++);
                byName[name] = { id: payload.id, avatar: payload.avatarUrl || null, frame: payload.frame || null, winCard: payload.winCard || null, look: payload.characterLook || null, character: payload.character || null };
                byId[payload.id] = name;
                return name;
            },
            has: function (name) { return !!byName[name]; },
            // اسم اللاعب المسجّل لحساب البث (payload.id) أو null — بدون تسجيل حساب جديد
            nameOf: function (id) { return byId[id] || null; },
            avatar: function (name) { return (byName[name] && byName[name].avatar) || null; },
            id: function (name) { return (byName[name] && byName[name].id) || null; },
            // اللاعب بصيغة AGP ({id, name, avatarUrl, winCard}) — لنقاط المنصة وبطاقة الفوز (js/agp-win-card.js)
            player: function (name) {
                var p = byName[name] || {};
                return { id: p.id || name, name: name, avatarUrl: p.avatar || null, winCard: p.winCard || null };
            },
            // لاعب عنده إطار مفعّل من المنصة → بيانات بطاقته، وإلا null
            framed: function (name) {
                var p = byName[name];
                return p && p.frame && p.frame.imageFilename ? { name: name, id: p.id, avatar: p.avatar, frame: p.frame } : null;
            },
            all: function () { return byName; }
        };
    }

    // هدايا الإعدادات (AymanGamesPlatform.tiktokGifts) ← اسم الهدية كما يرسله تيك توك (giftName) — نفس games/survival-ship/sh-platform.js
    var GIFT_NAMES = {
        'rose': ['Rose'], 'tiktok': ['TikTok'], 'finger-heart': ['Finger Heart'],
        'heart-in-your-hands-a': ['Heart In Your Hands', 'Heart in Your Hands'], 'heart-in-your-hands-b': ['Heart In Your Hands', 'Heart in Your Hands'],
        'love-saudi': ['Love Saudi', 'I Love Saudi'], 'saudi-in-heart': ['Saudi In Heart', 'Saudi in My Heart'], 'rosa': ['Rosa'],
        'ice-cream': ['Ice Cream Cone', 'Ice Cream'], 'donut': ['Doughnut', 'Donut'], 'cake-slice': ['Cake Slice'],
        'paper-crane': ['Paper Crane'], 'butterfly': ['Butterfly'], 'hat-and-mustache': ['Hat and Mustache'],
        'kiss': ['Kiss'], 'hearts': ['Hearts'], 'corgi': ['Corgi'], 'kings-scepter': ["King's Scepter", 'Kings Scepter'],
        'lion': ['Lion'], 'galaxy': ['Galaxy'], 'diving-with-whales': ['Diving with Whales', 'Diving With Whales']
    };
    function giftKey(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
    /** هل هدية البث تطابق هدية الإعدادات (id)؟ بالاسم، أو بعدد العملات لو الاسم ما تطابق. */
    function giftMatches(giftId, giftName, giftValue) {
        var got = giftKey(giftName);
        if (got && got === giftKey(giftId)) return true;
        if (got && (GIFT_NAMES[giftId] || []).some(function (n) { return giftKey(n) === got; })) return true;
        var g = AGP.tiktokGifts && AGP.tiktokGifts.byId(giftId);
        var c = Number(g && g.coins), v = Number(giftValue);
        return !got && c > 0 && v > 0 && c === v;
    }
    /** cb(payload) لكل هدية من البث ({id, name, giftName, giftValue, repeatCount}). ترجع دالة لإلغاء الاستماع. */
    function onGift(cb) {
        if (!AGP.events || typeof AGP.events.on !== 'function') return function () {};
        return AGP.events.on('stream:giftReceived', function (payload) { if (payload && payload.id) cb(payload); });
    }

    // مرحلة اختبار (مخفية من المكتبة، تنفتح برابطها المباشر): أي حساب مسجّل غير الأدمن يرجع لمكتبة الألعاب
    // برسالة «مرحلة اختبار» (نفس games/luck-color/lc-platform.js). لما تنفتح للكل: احذف هذا وأضف بطاقتها بـ js/agp-games-library.js.
    (function adminOnly() {
        var auth = window.AGPAuth, u = auth && auth.getCachedUser ? auth.getCachedUser() : null;
        if (u && u.role !== 'admin') {
            var url = new URL('../../games.html?locked=testing', location.href).href;
            try { if (window.top !== window) { window.top.location.href = url; return; } } catch (e) {}
            location.href = url;
        }
    }());

    window.BARN = {
        libraryUrl: new URL('../../games.html', location.href).href, // نفس الدومين (مكتبة الألعاب)
        keys: { setup: 'barn-settings', roster: 'barn-roster', players: 'barn-players' },
        readJSON: readJSON,
        writeJSON: writeJSON,
        getSavedConnection: getSavedConnection,
        norm: norm,
        chatNumber: chatNumber,
        connect: connect,
        onComment: onComment,
        createRegistry: createRegistry,
        giftMatches: giftMatches,
        onGift: onGift
    };
}());

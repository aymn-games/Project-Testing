// @ts-check
/**
 * CHAOS CONTROL — محرك أحداث البث وقواعد الجولة (المنطق الموثوق).
 *
 * هذا الملف هو "الحَكَم": هو اللي يقرر هل حدث البث مقبول، وش تأثيره، ومتى ينطبق،
 * وهو اللي يملك الصحة والدرع والوقت ونتيجة الجولة. عالم اللعبة ثلاثي الأبعاد
 * (cc-scene.js) والفيزياء (cc-physics.js) ينفّذون الأوامر اللي يطلعها المحرك بس،
 * وما يقررون نتيجة هجوم أو درع بنفسهم: الضربة تمر على engine.damage() والمحرك
 * يقرر (درع؟ حماية؟ كم تنقص الصحة؟ خسارة؟).
 *
 * المسار (القسم 12 من وثيقة المنتج):
 *   Adapter → normalize → validate → dedupe → rate limit → queue → rules (tick) → state → العرض
 *
 * ليش بالمتصفح وما هو بخادم منفصل؟ المنصة تشغّل الألعاب على جهاز الستريمر نفسه،
 * والمشاهدين ما يوصلون لهذي الصفحة أبداً: أحداثهم تجي من خادم المنصة
 * (backend/platforms/tiktok) عبر WebSocket مقروء فقط. فما فيه أي طريق لمشاهد يزوّر حدث.
 * الملف مكتوب نقي (بدون DOM) ويشتغل بـ Node كما هو، فنقدر ننقله للخادم لاحقاً بدون تعديل.
 *
 * يشتغل كسكربت عادي بالمتصفح (يضيف AGP.chaosControl.engine) وكوحدة CommonJS بالاختبارات.
 */
(function (/** @type {any} */ root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) { module.exports = api; return; }
    /** @type {any} */ var AGP = root.AymanGamesPlatform = root.AymanGamesPlatform || {};
    AGP.chaosControl = AGP.chaosControl || {};
    AGP.chaosControl.engine = api;
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // =====================================================================
    // أنواع (JSDoc — يفحصها tsc --checkJs)
    // =====================================================================
    /**
     * @typedef {'chaos'|'hero'} Team
     * @typedef {'gift'|'like'|'share'} EventKind
     * @typedef {{
     *   kind: EventKind, source: string, eventId: string|null, userKey: string, rawUserId: string,
     *   displayName: string, giftId: string|null, giftName: string|null, repeatCount: number,
     *   diamonds: number|null, likeDelta: number, ts: number|null, receivedAt: number
     * }} NormalizedEvent
     * @typedef {{ enabled: boolean, cooldownSec: number, durationSec: number, strength: number, priority: number, maxStack: number }} EffectSettings
     * @typedef {{ giftId: string, giftName: string, effect: string, enabled: boolean }} GiftMapping
     * @typedef {{ at: number, hero: string, chaos: string }} Tier
     * @typedef {{
     *   id: number, effect: string, team: Team|'neutral', stack: number, priority: number, source: 'gift'|'meter',
     *   senders: Array<{ key: string, name: string }>, enqueuedAt: number
     * }} QueueItem
     * @typedef {{
     *   id: number, effect: string, team: Team|'neutral', stack: number, strength: number, durationSec: number,
     *   senders: string[], senderKeys: string[], label: string, at: number, source: string
     * }} Command
     * @typedef {{ accepted: boolean, reason: string, effect?: string, merged?: boolean }} IngestResult
     */

    // =====================================================================
    // كتالوج التأثيرات — المعرّفات داخلية، والهدايا تنربط فيها من لوحة الستريمر
    // =====================================================================
    /** @type {Record<string, {team: Team|'neutral', ar: string, en: string, icon: string, weight: number, defaults: EffectSettings, meterOnly?: boolean}>} */
    var EFFECTS = {
        // ---- تخريب (Team Chaos)
        obstacle:   { team: 'chaos', ar: 'حاجز مفاجئ', en: 'Small Obstacle', icon: '🧱', weight: 1, defaults: { enabled: true, cooldownSec: 3, durationSec: 6, strength: 1, priority: 1, maxStack: 3 } },
        ice:        { team: 'chaos', ar: 'بقعة جليد', en: 'Ice Patch', icon: '🧊', weight: 1, defaults: { enabled: true, cooldownSec: 4, durationSec: 4, strength: 1, priority: 1, maxStack: 2 } },
        wind:       { team: 'chaos', ar: 'دفعة رياح', en: 'Wind Blast', icon: '🌪️', weight: 2, defaults: { enabled: true, cooldownSec: 4, durationSec: 1.2, strength: 1, priority: 2, maxStack: 2 } },
        hammer:     { team: 'chaos', ar: 'ضربة مطرقة', en: 'Hammer Slam', icon: '🔨', weight: 3, defaults: { enabled: true, cooldownSec: 5, durationSec: 1.2, strength: 15, priority: 3, maxStack: 2 } },
        boulder:    { team: 'chaos', ar: 'صخرة متدحرجة', en: 'Rolling Boulder', icon: '🪨', weight: 3, defaults: { enabled: true, cooldownSec: 5, durationSec: 6, strength: 12, priority: 3, maxStack: 3 } },
        meteor:     { team: 'chaos', ar: 'نيزك', en: 'Meteor Strike', icon: '☄️', weight: 5, defaults: { enabled: true, cooldownSec: 10, durationSec: 2, strength: 25, priority: 5, maxStack: 1 } },
        darkness:   { team: 'chaos', ar: 'ظلام مؤقت', en: 'Temporary Darkness', icon: '🌑', weight: 2, defaults: { enabled: true, cooldownSec: 12, durationSec: 4, strength: 0.7, priority: 2, maxStack: 1 } },
        fakeRoute:  { team: 'chaos', ar: 'مسار مزيّف', en: 'Fake Route', icon: '👻', weight: 1, defaults: { enabled: true, cooldownSec: 10, durationSec: 6, strength: 1, priority: 1, maxStack: 1 } },
        // ---- مساعدة (Team Hero)
        shield:     { team: 'hero', ar: 'درع', en: 'Shield', icon: '🛡️', weight: 3, defaults: { enabled: true, cooldownSec: 3, durationSec: 20, strength: 1, priority: 4, maxStack: 2 } },
        heal:       { team: 'hero', ar: 'علاج', en: 'Heal', icon: '💚', weight: 2, defaults: { enabled: true, cooldownSec: 1, durationSec: 0, strength: 15, priority: 3, maxStack: 4 } },
        speed:      { team: 'hero', ar: 'سرعة إضافية', en: 'Speed Boost', icon: '⚡', weight: 2, defaults: { enabled: true, cooldownSec: 6, durationSec: 6, strength: 0.2, priority: 2, maxStack: 2 } },
        doubleJump: { team: 'hero', ar: 'قفزة مزدوجة', en: 'Double Jump', icon: '🦘', weight: 2, defaults: { enabled: true, cooldownSec: 6, durationSec: 8, strength: 1, priority: 2, maxStack: 2 } },
        bridge:     { team: 'hero', ar: 'جسر أمان', en: 'Safety Bridge', icon: '🌉', weight: 3, defaults: { enabled: true, cooldownSec: 8, durationSec: 8, strength: 1, priority: 3, maxStack: 1 } },
        slowmo:     { team: 'hero', ar: 'تبطيء العقبات', en: 'Slow Motion', icon: '🐢', weight: 2, defaults: { enabled: true, cooldownSec: 10, durationSec: 5, strength: 0.5, priority: 2, maxStack: 1 } },
        rescue:     { team: 'hero', ar: 'إنقاذ', en: 'Rescue', icon: '🚁', weight: 4, defaults: { enabled: true, cooldownSec: 15, durationSec: 0, strength: 1, priority: 5, maxStack: 1 } },
        magnet:     { team: 'hero', ar: 'مغناطيس', en: 'Magnet', icon: '🧲', weight: 1, defaults: { enabled: true, cooldownSec: 8, durationSec: 8, strength: 10, priority: 1, maxStack: 1 } },
        // ---- أحداث جماعية (عدّادات التكبيس والمشاركة)
        bonusBox:   { team: 'hero', ar: 'صناديق مكافأة', en: 'Bonus Boxes', icon: '🎁', weight: 1, meterOnly: true, defaults: { enabled: true, cooldownSec: 0, durationSec: 20, strength: 3, priority: 2, maxStack: 1 } },
        shortcut:   { team: 'hero', ar: 'منصة اختصار', en: 'Shortcut Pad', icon: '🚀', weight: 3, meterOnly: true, defaults: { enabled: true, cooldownSec: 0, durationSec: 12, strength: 1, priority: 3, maxStack: 1 } },
        teamPower:  { team: 'hero', ar: 'قوة الفريق', en: 'Team Power', icon: '🦸', weight: 4, meterOnly: true, defaults: { enabled: true, cooldownSec: 0, durationSec: 8, strength: 1, priority: 4, maxStack: 1 } },
        coinRain:   { team: 'hero', ar: 'مطر النقاط', en: 'Bonus Rain', icon: '✨', weight: 2, meterOnly: true, defaults: { enabled: true, cooldownSec: 0, durationSec: 10, strength: 14, priority: 2, maxStack: 1 } },
        trapWave:   { team: 'chaos', ar: 'موجة فخاخ', en: 'Trap Wave', icon: '🌊', weight: 4, meterOnly: true, defaults: { enabled: true, cooldownSec: 0, durationSec: 6, strength: 1, priority: 4, maxStack: 1 } },
        lowGravity: { team: 'neutral', ar: 'جاذبية منخفضة', en: 'Low Gravity Arena', icon: '🪐', weight: 3, meterOnly: true, defaults: { enabled: true, cooldownSec: 0, durationSec: 10, strength: 0.55, priority: 3, maxStack: 1 } }
    };
    var EFFECT_IDS = Object.keys(EFFECTS);
    /** تأثيرات تتحول لأكثر من أمر عند التطبيق */
    var COMPOSITE = { teamPower: ['shield', 'speed'], trapWave: ['obstacle', 'wind', 'ice'] };
    /** تأثيرات يبقى أثرها بحالة المحرك (العالم يقرأها كل إطار) */
    var BUFFS = { speed: 1, doubleJump: 1, slowmo: 1, magnet: 1, darkness: 1, lowGravity: 1 };

    // =====================================================================
    // الإعدادات الافتراضية + التحقق منها
    // =====================================================================
    function defaultConfig() {
        /** @type {Record<string, EffectSettings>} */
        var effects = {};
        EFFECT_IDS.forEach(function (id) { effects[id] = Object.assign({}, EFFECTS[id].defaults); });
        return {
            round: {
                durationSec: 180, lobbySec: 15, countdownSec: 3, maxHealth: 100, speedMul: 1, difficulty: 'normal',
                zeroHealth: 'lose', penaltySec: 15, fallDamage: 15, maxStunSec: 1.5, respawnSec: 2.5, protectSec: 2,
                hitInvulnSec: 1, autoRun: false
            },
            sources: { gifts: true, likes: true, shares: true },
            privacy: { hideNames: false },
            limits: { maxEventsPerSec: 8, maxPerUserPerSec: 3, queueMax: 40, queueTtlSec: 10, dedupWindowMs: 2500, maxRepeatPerGift: 10, applyGapMs: 250, staleSkewMs: 3000 },
            effects: effects,
            /** @type {GiftMapping[]} */
            giftMap: [],
            likes: {
                mode: 'support', // support | chaos | vote | dual
                voteSide: 'hero',
                consume: 'tiers', // tiers (كل عتبة مرة) | reset (الشريط يتصفّر بعد كل عتبة)
                /** @type {Tier[]} */
                tiers: [
                    { at: 1000, hero: 'speed', chaos: 'obstacle' },
                    { at: 5000, hero: 'shield', chaos: 'wind' },
                    { at: 10000, hero: 'teamPower', chaos: 'trapWave' },
                    { at: 25000, hero: 'bridge', chaos: 'meteor' },
                    { at: 50000, hero: 'lowGravity', chaos: 'lowGravity' }
                ]
            },
            shares: {
                team: 'hero',
                consume: 'tiers',
                /** @type {Tier[]} */
                tiers: [
                    { at: 5, hero: 'bonusBox', chaos: 'obstacle' },
                    { at: 10, hero: 'bridge', chaos: 'ice' },
                    { at: 25, hero: 'shortcut', chaos: 'boulder' },
                    { at: 50, hero: 'teamPower', chaos: 'trapWave' },
                    { at: 100, hero: 'coinRain', chaos: 'meteor' }
                ]
            },
            audio: { music: 0.5, sfx: 0.8, events: 0.8 },
            display: { quality: 'auto', camDistance: 1, camSensitivity: 1, character: 'girl', accent: '#ff3d7f', hudScale: 1 }
        };
    }

    /** @param {any} v @param {number} lo @param {number} hi @param {number} d */
    function num(v, lo, hi, d) { var n = Number(v); if (!isFinite(n)) return d; return Math.min(hi, Math.max(lo, n)); }
    /** @param {any} v @param {string[]} allowed @param {string} d */
    function pick(v, allowed, d) { return allowed.indexOf(v) >= 0 ? v : d; }
    /** @param {any} tiers @param {Tier[]} fallback @returns {Tier[]} */
    function cleanTiers(tiers, fallback) {
        if (!Array.isArray(tiers)) return fallback.map(function (t) { return Object.assign({}, t); });
        var out = tiers.map(function (t) {
            return { at: Math.round(num(t && t.at, 1, 1e9, 0)), hero: EFFECTS[t && t.hero] ? t.hero : 'speed', chaos: EFFECTS[t && t.chaos] ? t.chaos : 'obstacle' };
        }).filter(function (t) { return t.at > 0; });
        out.sort(function (a, b) { return a.at - b.at; });
        return out.slice(0, 12);
    }

    /**
     * يدمج إعدادات جزئية فوق الافتراضية ويقصّ كل رقم لنطاق آمن — إعدادات تالفة أو
     * من نسخة قديمة ما تقدر تكسر اللعبة.
     * @param {any} input
     */
    function sanitizeConfig(input) {
        var d = defaultConfig();
        var c = input && typeof input === 'object' ? input : {};
        var r = c.round || {}, L = c.limits || {};
        d.round.durationSec = Math.round(num(r.durationSec, 30, 900, d.round.durationSec));
        d.round.lobbySec = Math.round(num(r.lobbySec, 0, 60, d.round.lobbySec));
        d.round.countdownSec = Math.round(num(r.countdownSec, 0, 10, d.round.countdownSec));
        d.round.maxHealth = Math.round(num(r.maxHealth, 10, 500, d.round.maxHealth));
        d.round.speedMul = num(r.speedMul, 0.6, 1.5, d.round.speedMul);
        d.round.difficulty = pick(r.difficulty, ['easy', 'normal', 'hard'], d.round.difficulty);
        d.round.zeroHealth = pick(r.zeroHealth, ['lose', 'penalty'], d.round.zeroHealth);
        d.round.penaltySec = Math.round(num(r.penaltySec, 0, 60, d.round.penaltySec));
        d.round.fallDamage = Math.round(num(r.fallDamage, 0, 100, d.round.fallDamage));
        d.round.maxStunSec = num(r.maxStunSec, 0, 1.5, d.round.maxStunSec); // سقف إلزامي: لا فقدان تحكم أطول من 1.5ث
        d.round.respawnSec = num(r.respawnSec, 2, 3, d.round.respawnSec);
        d.round.protectSec = num(r.protectSec, 0.5, 5, d.round.protectSec);
        d.round.hitInvulnSec = num(r.hitInvulnSec, 0.5, 3, d.round.hitInvulnSec);
        d.round.autoRun = Boolean(r.autoRun);
        var s = c.sources || {};
        ['gifts', 'likes', 'shares'].forEach(function (k) { if (typeof s[k] === 'boolean') /** @type {any} */ (d.sources)[k] = s[k]; });
        d.privacy.hideNames = Boolean(c.privacy && c.privacy.hideNames);
        d.limits.maxEventsPerSec = num(L.maxEventsPerSec, 1, 50, d.limits.maxEventsPerSec);
        d.limits.maxPerUserPerSec = num(L.maxPerUserPerSec, 1, 20, d.limits.maxPerUserPerSec);
        d.limits.queueMax = Math.round(num(L.queueMax, 5, 200, d.limits.queueMax));
        d.limits.queueTtlSec = num(L.queueTtlSec, 2, 60, d.limits.queueTtlSec);
        d.limits.dedupWindowMs = Math.round(num(L.dedupWindowMs, 0, 30000, d.limits.dedupWindowMs));
        d.limits.maxRepeatPerGift = Math.round(num(L.maxRepeatPerGift, 1, 100, d.limits.maxRepeatPerGift));
        d.limits.applyGapMs = Math.round(num(L.applyGapMs, 0, 3000, d.limits.applyGapMs));
        d.limits.staleSkewMs = Math.round(num(L.staleSkewMs, 0, 60000, d.limits.staleSkewMs));
        var e = c.effects || {};
        EFFECT_IDS.forEach(function (id) {
            var src = e[id] || {}, dst = d.effects[id];
            if (typeof src.enabled === 'boolean') dst.enabled = src.enabled;
            dst.cooldownSec = num(src.cooldownSec, 0, 120, dst.cooldownSec);
            dst.durationSec = num(src.durationSec, 0, 60, dst.durationSec);
            dst.strength = num(src.strength, 0, 200, dst.strength);
            dst.priority = Math.round(num(src.priority, 1, 9, dst.priority));
            dst.maxStack = Math.round(num(src.maxStack, 1, 10, dst.maxStack));
        });
        if (Array.isArray(c.giftMap)) {
            var seen = {};
            d.giftMap = c.giftMap.map(function (/** @type {any} */ g) {
                return { giftId: String(g && g.giftId != null ? g.giftId : '').trim().slice(0, 64), giftName: String((g && g.giftName) || '').slice(0, 60), effect: EFFECTS[g && g.effect] ? g.effect : '', enabled: g ? g.enabled !== false : false };
            }).filter(function (/** @type {GiftMapping} */ g) {
                if (!g.giftId || !g.effect || /** @type {any} */ (seen)[g.giftId]) return false;
                /** @type {any} */ (seen)[g.giftId] = 1; return true;
            }).slice(0, 200);
        }
        var lk = c.likes || {};
        d.likes.mode = pick(lk.mode, ['support', 'chaos', 'vote', 'dual'], d.likes.mode);
        d.likes.voteSide = pick(lk.voteSide, ['hero', 'chaos'], d.likes.voteSide);
        d.likes.consume = pick(lk.consume, ['tiers', 'reset'], d.likes.consume);
        d.likes.tiers = cleanTiers(lk.tiers, d.likes.tiers);
        var sh = c.shares || {};
        d.shares.team = pick(sh.team, ['hero', 'chaos'], d.shares.team);
        d.shares.consume = pick(sh.consume, ['tiers', 'reset'], d.shares.consume);
        d.shares.tiers = cleanTiers(sh.tiers, d.shares.tiers);
        var au = c.audio || {};
        d.audio.music = num(au.music, 0, 1, d.audio.music); d.audio.sfx = num(au.sfx, 0, 1, d.audio.sfx); d.audio.events = num(au.events, 0, 1, d.audio.events);
        var di = c.display || {};
        d.display.quality = pick(di.quality, ['auto', 'low', 'medium', 'high', 'ultra'], d.display.quality);
        d.display.camDistance = num(di.camDistance, 0.7, 1.5, d.display.camDistance);
        d.display.camSensitivity = num(di.camSensitivity, 0.3, 2, d.display.camSensitivity);
        d.display.character = pick(di.character, ['girl', 'boy'], d.display.character);
        d.display.accent = /^#[0-9a-f]{6}$/i.test(String(di.accent)) ? String(di.accent) : d.display.accent;
        d.display.hudScale = num(di.hudScale, 0.7, 1.4, d.display.hudScale);
        return d;
    }

    // =====================================================================
    // Presets — رقع فوق الإعدادات (القسم 16)
    // =====================================================================
    /** @param {Record<string, Partial<EffectSettings>>} patch */
    function fx(patch) { return patch; }
    var PRESETS = {
        balanced: { ar: 'متوازن', en: 'Balanced', patch: {} },
        chaosNight: {
            ar: 'ليلة الفوضى', en: 'Chaos Night',
            patch: { likes: { mode: 'chaos' }, shares: { team: 'chaos' }, effects: fx({ obstacle: { cooldownSec: 2, maxStack: 4 }, hammer: { cooldownSec: 3 }, boulder: { cooldownSec: 3 }, meteor: { cooldownSec: 7 }, heal: { cooldownSec: 3 }, shield: { cooldownSec: 6 } }) }
        },
        heroNight: {
            ar: 'ليلة الأبطال', en: 'Hero Night',
            patch: { likes: { mode: 'support' }, shares: { team: 'hero' }, effects: fx({ heal: { strength: 20 }, shield: { maxStack: 3, cooldownSec: 2 }, speed: { strength: 0.3 }, hammer: { cooldownSec: 7 }, meteor: { cooldownSec: 15 } }) }
        },
        hardcore: {
            ar: 'هاردكور', en: 'Hardcore',
            patch: { round: { maxHealth: 80, difficulty: 'hard', fallDamage: 25, zeroHealth: 'lose', durationSec: 150 }, effects: fx({ hammer: { strength: 20 }, meteor: { strength: 35 }, boulder: { strength: 16 }, heal: { strength: 10 } }) }
        },
        casual: {
            ar: 'خفيف', en: 'Casual',
            patch: { round: { difficulty: 'easy', fallDamage: 8, zeroHealth: 'penalty', durationSec: 240, speedMul: 1.05 }, effects: fx({ hammer: { strength: 8 }, meteor: { strength: 14 }, boulder: { strength: 7 }, wind: { strength: 0.7 }, darkness: { enabled: false } }) }
        }
    };

    /** @param {any} base @param {any} patch */
    function deepMerge(base, patch) {
        if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return patch === undefined ? base : patch;
        var out = Object.assign({}, base);
        Object.keys(patch).forEach(function (k) { out[k] = deepMerge(base ? base[k] : undefined, patch[k]); });
        return out;
    }
    /** @param {any} config @param {string} presetId */
    function applyPreset(config, presetId) {
        var p = /** @type {any} */ (PRESETS)[presetId];
        if (!p) return sanitizeConfig(config);
        // الـ Preset يغيّر قواعد اللعب، ويحافظ على ربط الهدايا والصوت والعرض الخاصة بالستريمر
        var keep = sanitizeConfig(config), fresh = defaultConfig();
        fresh.giftMap = keep.giftMap; fresh.audio = keep.audio; fresh.display = keep.display; fresh.privacy = keep.privacy; fresh.sources = keep.sources;
        fresh.likes.tiers = keep.likes.tiers; fresh.shares.tiers = keep.shares.tiers;
        return sanitizeConfig(deepMerge(fresh, p.patch));
    }

    // =====================================================================
    // أدوات: هاش للمعرّفات (ما نعرض ولا نخزّن معرف تيك توك الداخلي)
    // =====================================================================
    /** FNV-1a 32bit @param {string} s */
    function hash(s) {
        var h = 0x811c9dc5;
        for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
        return ('0000000' + h.toString(16)).slice(-8);
    }
    /** @param {any} v */
    function str(v) { return v == null ? '' : String(v); }
    /** يشيل محارف التحكم ويقصّ الاسم — الاسم يُعرض كنص فقط (textContent) @param {any} v */
    function cleanName(v) { return str(v).replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, '').trim().slice(0, 32); }

    // =====================================================================
    // EventNormalizer — يوحّد شكل الأحداث من أي Adapter
    // =====================================================================
    /**
     * @param {EventKind} kind
     * @param {any} raw
     * @param {{ source?: string, now: number, salt: string, likeTotals: Record<string, number> }} ctx
     * @returns {NormalizedEvent|null}
     */
    function normalizeEvent(kind, raw, ctx) {
        if (!raw || typeof raw !== 'object') return null;
        if (kind !== 'gift' && kind !== 'like' && kind !== 'share') return null;
        var rawUser = str(raw.senderId != null ? raw.senderId : (raw.id != null ? raw.id : raw.userId)).slice(0, 128);
        if (!rawUser) return null;
        var ts = raw.timestamp != null ? Number(raw.timestamp) : (raw.ts != null ? Number(raw.ts) : NaN);
        /** @type {NormalizedEvent} */
        var ev = {
            kind: kind, source: str(ctx.source || raw.platform || 'unknown').slice(0, 24),
            eventId: raw.eventId != null ? str(raw.eventId).slice(0, 128) : (raw.msgId != null ? str(raw.msgId).slice(0, 128) : null),
            userKey: hash(ctx.salt + '|' + rawUser), rawUserId: rawUser,
            displayName: cleanName(raw.senderDisplayName != null ? raw.senderDisplayName : (raw.name != null ? raw.name : raw.nickname)) || 'مشاهد',
            giftId: null, giftName: null, repeatCount: 1, diamonds: null, likeDelta: 0,
            ts: isFinite(ts) && ts > 0 ? ts : null, receivedAt: ctx.now
        };
        if (kind === 'gift') {
            var gid = raw.giftId != null ? raw.giftId : raw.gift_id;
            if (gid == null || str(gid) === '') return null; // بدون معرف هدية ما نقدر نربطها بأمان
            ev.giftId = str(gid).slice(0, 64);
            ev.giftName = cleanName(raw.giftName || raw.gift_name) || null;
            var rc = Math.floor(Number(raw.repeatCount != null ? raw.repeatCount : raw.repeat_count));
            ev.repeatCount = isFinite(rc) && rc > 0 ? Math.min(rc, 10000) : 1;
            var dm = Number(raw.diamondCount != null ? raw.diamondCount : (raw.giftValue != null ? raw.giftValue : raw.diamonds));
            ev.diamonds = isFinite(dm) && dm >= 0 ? dm : null;
            // أحداث وسيطة من سلسلة هدية متكررة (repeatEnd=false) ما تُحتسب — الحدث النهائي يحمل العدد الكامل
            if (raw.isRepeatEnd === false || raw.repeatEnd === false) { if (raw.giftType === 1 || raw.streakable === true) return null; }
        } else if (kind === 'like') {
            // الموصل يرسل إما فرق (count/likeCount بهذي الدفعة) أو مجموع تراكمي (totalLikes)
            if (raw.totalLikes != null) {
                var total = Math.floor(Number(raw.totalLikes));
                if (!isFinite(total) || total < 0) return null;
                var prev = ctx.likeTotals[ev.source] || 0;
                if (total <= prev) { ev.likeDelta = 0; } else { ev.likeDelta = total - prev; ctx.likeTotals[ev.source] = total; }
                if (prev === 0 && raw.firstTotal === true) ev.likeDelta = 0; // أول قراءة تراكمية = خط أساس فقط
            } else {
                var c = Math.floor(Number(raw.count != null ? raw.count : raw.likeCount));
                ev.likeDelta = isFinite(c) && c > 0 ? Math.min(c, 100000) : 1;
            }
        }
        return ev;
    }

    // =====================================================================
    // Deduplicator — مفتاح idempotency لو موجود، وإلا بصمة مركّبة بنافذة زمنية
    // =====================================================================
    function createDeduper() {
        /** @type {Map<string, number>} */
        var seen = new Map();
        return {
            /** @param {NormalizedEvent} ev @param {number} windowMs @param {number} now */
            isDuplicate: function (ev, windowMs, now) {
                var key, ttl;
                if (ev.eventId) { key = 'id|' + ev.source + '|' + ev.eventId; ttl = 10 * 60 * 1000; }
                else if (ev.kind === 'gift') { key = 'fp|' + ev.userKey + '|' + ev.giftId + '|' + ev.repeatCount + '|' + (ev.ts || ''); ttl = ev.ts ? 10 * 60 * 1000 : windowMs; }
                else return false; // اللايكات تُضبط بالفرق، والمشاركة بدون معرف ما نقدر نميّزها بأمان
                if (ttl <= 0) return false;
                var at = seen.get(key);
                if (at != null && now - at < ttl) return true;
                seen.set(key, now);
                if (seen.size > 5000) { var cut = now - 10 * 60 * 1000; seen.forEach(function (t, k) { if (t < cut) seen.delete(k); }); if (seen.size > 5000) seen.clear(); }
                return false;
            },
            clear: function () { seen.clear(); },
            size: function () { return seen.size; }
        };
    }

    // =====================================================================
    // RateLimiter — نافذة ثانية عامة ولكل مشاهد
    // =====================================================================
    function createRateLimiter() {
        /** @type {number[]} */ var global = [];
        /** @type {Map<string, number[]>} */ var perUser = new Map();
        /** @param {number[]} arr @param {number} now */
        function prune(arr, now) { while (arr.length && now - arr[0] >= 1000) arr.shift(); }
        return {
            /** @param {string} userKey @param {number} now @param {{maxEventsPerSec:number, maxPerUserPerSec:number}} lim */
            allow: function (userKey, now, lim) {
                prune(global, now);
                if (global.length >= lim.maxEventsPerSec) return 'global';
                var u = perUser.get(userKey); if (!u) { u = []; perUser.set(userKey, u); }
                prune(u, now);
                if (u.length >= lim.maxPerUserPerSec) return 'user';
                global.push(now); u.push(now);
                if (perUser.size > 2000) perUser.forEach(function (a, k) { prune(a, now); if (!a.length) perUser.delete(k); });
                return '';
            },
            clear: function () { global.length = 0; perUser.clear(); }
        };
    }

    // =====================================================================
    // EventQueue — أولوية، دمج المتشابه عند الزحمة، سقف للحجم وعمر للعنصر
    // =====================================================================
    function createQueue() {
        /** @type {QueueItem[]} */ var items = [];
        var seq = 0;
        return {
            items: items,
            /**
             * @param {Omit<QueueItem,'id'>} item @param {number} max @param {number} maxStack
             * @returns {{ ok: boolean, merged: boolean, dropped?: QueueItem }}
             */
            push: function (item, max, maxStack) {
                for (var i = 0; i < items.length; i++) {
                    var it = items[i];
                    if (it.effect === item.effect && it.team === item.team && it.source === item.source && it.stack < maxStack) {
                        it.stack = Math.min(maxStack, it.stack + item.stack);
                        item.senders.forEach(function (s) { if (it.senders.length < 8 && !it.senders.some(function (x) { return x.key === s.key; })) it.senders.push(s); });
                        return { ok: true, merged: true };
                    }
                }
                /** @type {QueueItem} */
                var full = /** @type {any} */ (Object.assign({ id: ++seq }, item));
                if (items.length >= max) {
                    // الطابور ممتلئ: نشيل أقل أولوية وأقدم عنصر — لو الجديد هو الأضعف يُرفض هو
                    var worst = 0;
                    for (var j = 1; j < items.length; j++) if (items[j].priority < items[worst].priority || (items[j].priority === items[worst].priority && items[j].enqueuedAt < items[worst].enqueuedAt)) worst = j;
                    if (items[worst].priority > full.priority) return { ok: false, merged: false };
                    var dropped = items.splice(worst, 1)[0];
                    items.push(full);
                    return { ok: true, merged: false, dropped: dropped };
                }
                items.push(full);
                return { ok: true, merged: false };
            },
            /** الأعلى أولوية ثم الأقدم */
            sorted: function () { return items.slice().sort(function (a, b) { return b.priority - a.priority || a.enqueuedAt - b.enqueuedAt; }); },
            /** @param {QueueItem} it */
            remove: function (it) { var i = items.indexOf(it); if (i >= 0) items.splice(i, 1); },
            clear: function () { items.length = 0; }
        };
    }

    // =====================================================================
    // Meter — عدّاد اللايكات/المشاركات بعتبات قابلة للتعديل
    // =====================================================================
    function createMeter() {
        var m = { total: 0, charge: 0, tierIndex: 0, fired: 0 };
        return {
            state: m,
            reset: function () { m.total = 0; m.charge = 0; m.tierIndex = 0; m.fired = 0; },
            /**
             * يضيف مقدار ويرجع العتبات اللي انعبرت (كل عتبة تنفّذ مرة وحدة)
             * @param {number} amount @param {Tier[]} tiers @param {'tiers'|'reset'|string} consume @returns {Tier[]}
             */
            add: function (amount, tiers, consume) {
                /** @type {Tier[]} */ var hits = [];
                if (!(amount > 0) || !tiers.length) { m.total += Math.max(0, amount || 0); return hits; }
                m.total += amount;
                if (consume === 'reset') {
                    m.charge += amount;
                    var guard = 0;
                    while (guard++ < 20) {
                        var t = tiers[Math.min(m.tierIndex, tiers.length - 1)];
                        if (m.charge < t.at) break;
                        m.charge -= t.at; hits.push(t); m.fired++;
                        if (m.tierIndex < tiers.length - 1) m.tierIndex++;
                    }
                } else {
                    while (m.tierIndex < tiers.length && m.total >= tiers[m.tierIndex].at) { hits.push(tiers[m.tierIndex]); m.tierIndex++; m.fired++; }
                    m.charge = m.total;
                }
                return hits;
            },
            /** نسبة الشحن للعتبة الجاية (0..1) @param {Tier[]} tiers @param {string} consume */
            progress: function (tiers, consume) {
                if (!tiers.length) return 0;
                if (consume === 'reset') { var t = tiers[Math.min(m.tierIndex, tiers.length - 1)]; return Math.min(1, m.charge / t.at); }
                if (m.tierIndex >= tiers.length) return 1;
                var lo = m.tierIndex ? tiers[m.tierIndex - 1].at : 0, hi = tiers[m.tierIndex].at;
                return Math.max(0, Math.min(1, (m.total - lo) / (hi - lo)));
            },
            /** @param {Tier[]} tiers @param {string} consume */
            next: function (tiers, consume) {
                if (!tiers.length) return null;
                if (consume === 'reset') return tiers[Math.min(m.tierIndex, tiers.length - 1)];
                return m.tierIndex < tiers.length ? tiers[m.tierIndex] : null;
            }
        };
    }

    // =====================================================================
    // GameRulesEngine — حالة الجولة + قبول الأحداث + تنفيذها بالترتيب
    // =====================================================================
    var CONNECTION = { DEMO: 'DEMO MODE', CONNECTING: 'CONNECTING', LIVE: 'LIVE CONNECTED', DISCONNECTED: 'DISCONNECTED', RECONNECTING: 'RECONNECTING' };
    var PHASES = ['idle', 'prelobby', 'countdown', 'running', 'paused', 'result'];

    /**
     * @param {{ config?: any, now?: () => number, random?: () => number }} [opts]
     */
    function createEngine(opts) {
        opts = opts || {};
        var now = opts.now || function () { return Date.now(); };
        var random = opts.random || Math.random;
        var config = sanitizeConfig(opts.config);
        var salt = hash(String(now()) + ':' + random());
        var dedupe = createDeduper(), limiter = createRateLimiter(), queue = createQueue();
        var likeMeter = createMeter(), shareMeter = createMeter();
        /** @type {Record<string, number>} */ var likeTotals = {};
        /** @type {Record<string, Array<(p:any)=>void>>} */ var listeners = {};
        var cmdSeq = 0;
        /** @type {Map<number, Command>} */ var commandLog = new Map();

        var S = newState();
        function newState() {
            return {
                phase: 'idle', phaseEndsAt: 0, _lastTick: 0, roundStartedAt: 0, runStartedAt: 0, pausedAt: 0, timeLeftMs: config.round.durationSec * 1000,
                health: config.round.maxHealth, maxHealth: config.round.maxHealth,
                shield: 0, shieldUntil: 0, invulnUntil: 0, rescueUsed: false,
                /** @type {Record<string, number>} */ buffs: {},
                /** @type {Record<string, number>} */ buffStrength: {},
                /** @type {Record<string, number>} */ lastApplied: {},
                lastApplyAt: 0,
                progress: 0, checkpoint: 0, score: 0,
                winner: /** @type {Team|null} */ (null), endReason: '',
                connection: CONNECTION.DEMO, connectionEpoch: 0,
                dualSide: /** @type {Team} */ ('hero'),
                chaosPoints: 0, heroPoints: 0,
                /** @type {Record<string, {name:string, team:Team, events:number, impact:number, rawId:string}>} */ contributors: {},
                totals: { received: 0, accepted: 0, rejected: 0, gifts: 0, likes: 0, shares: 0, applied: 0 },
                /** @type {Record<string, number>} */ rejects: {},
                bestSabotage: /** @type {null|{effect:string, sender:string, value:number}} */ (null),
                bestSupport: /** @type {null|{effect:string, sender:string, value:number}} */ (null),
                /** @type {Record<string, {id:string, name:string, diamonds:number|null, count:number, lastAt:number}>} */ discoveredGifts: {},
                capabilities: { gifts: 'supported', likes: 'supported', shares: 'unverified' },
                perf: { ingestCount: 0, ingestMsTotal: 0, ingestMsMax: 0 }
            };
        }

        /** @param {string} name @param {any} payload */
        function emit(name, payload) {
            (listeners[name] || []).slice().forEach(function (fn) { try { fn(payload); } catch (e) { /* مستمع معطوب ما يوقف المحرك */ } });
        }
        /** @param {string} reason */
        function reject(reason) {
            S.totals.rejected++; S.rejects[reason] = (S.rejects[reason] || 0) + 1;
            return { accepted: false, reason: reason };
        }
        /** @param {string} name */
        function displayName(name) { return config.privacy.hideNames ? 'مشاهد' : name; }

        /** @param {NormalizedEvent} ev @param {Team} team @param {number} impact */
        function credit(ev, team, impact) {
            var c = S.contributors[ev.userKey];
            if (!c) c = S.contributors[ev.userKey] = { name: ev.displayName, team: team, events: 0, impact: 0, rawId: ev.rawUserId };
            c.events++; c.impact += impact; c.team = team; c.name = ev.displayName;
            if (team === 'chaos') S.chaosPoints += impact; else S.heroPoints += impact;
        }

        /** @param {Tier} tier @param {Team} side */
        function meterEffect(tier, side) { return side === 'chaos' ? tier.chaos : tier.hero; }

        /**
         * @param {string} effect @param {Team|'neutral'} team @param {number} stack @param {Array<{key:string,name:string}>} senders @param {'gift'|'meter'} source
         */
        function enqueue(effect, team, stack, senders, source) {
            var set = config.effects[effect];
            var r = queue.push({ effect: effect, team: team, stack: Math.max(1, Math.min(stack, set.maxStack)), priority: set.priority + (source === 'meter' ? 1 : 0), source: source, senders: senders, enqueuedAt: now() }, config.limits.queueMax, set.maxStack);
            if (r.dropped) { S.rejects.queue_evicted = (S.rejects.queue_evicted || 0) + 1; }
            return r;
        }

        /**
         * المدخل الوحيد لأحداث البث.
         * @param {EventKind} kind @param {any} raw @param {string} [source]
         * @returns {IngestResult}
         */
        function ingest(kind, raw, source) {
            var t0 = now();
            S.totals.received++;
            var res;
            try { res = ingestInner(kind, raw, source); }
            catch (e) { res = reject('internal_error'); }
            var dt = now() - t0; S.perf.ingestCount++; S.perf.ingestMsTotal += dt; if (dt > S.perf.ingestMsMax) S.perf.ingestMsMax = dt;
            emit('ingest', { kind: kind, result: res });
            return res;
        }

        /** @param {EventKind} kind @param {any} raw @param {string|undefined} source @returns {IngestResult} */
        function ingestInner(kind, raw, source) {
            var t = now();
            var ev = normalizeEvent(kind, raw, { source: source, now: t, salt: salt, likeTotals: likeTotals });
            if (!ev) return reject('malformed');
            if (kind === 'share' && S.capabilities.shares !== 'supported' && source !== 'mock') { S.capabilities.shares = 'supported'; emit('capabilities', S.capabilities); }
            if (kind === 'gift') {
                // نسجّل أي هدية نشوفها (حتى خارج الجولة) عشان الستريمر يقدر يربطها من اللوحة
                var dg = S.discoveredGifts[/** @type {string} */ (ev.giftId)];
                if (!dg) {
                    if (Object.keys(S.discoveredGifts).length < 300) S.discoveredGifts[/** @type {string} */ (ev.giftId)] = { id: /** @type {string} */ (ev.giftId), name: ev.giftName || '', diamonds: ev.diamonds, count: ev.repeatCount, lastAt: t };
                } else { dg.count += ev.repeatCount; dg.lastAt = t; if (ev.giftName) dg.name = ev.giftName; if (ev.diamonds != null) dg.diamonds = ev.diamonds; }
            }
            var srcKey = kind === 'gift' ? 'gifts' : kind === 'like' ? 'likes' : 'shares';
            if (!/** @type {any} */ (config.sources)[srcKey]) return reject('source_disabled');
            if (dedupe.isDuplicate(ev, config.limits.dedupWindowMs, t)) return reject('duplicate');
            // بعد إعادة الاتصال: أي حدث وقته أقدم من لحظة الرجوع = إعادة إرسال قديمة
            if (ev.ts != null && S.connectionEpoch && ev.ts < S.connectionEpoch - config.limits.staleSkewMs) return reject('stale_replay');
            if (S.phase !== 'running') return reject(S.phase === 'paused' ? 'paused' : (S.phase === 'result' ? 'round_over' : 'not_running'));

            if (kind === 'like') {
                if (ev.likeDelta <= 0) return reject('like_no_delta');
                S.totals.likes += ev.likeDelta;
                var side = likeSide();
                var hits = likeMeter.add(ev.likeDelta, config.likes.tiers, config.likes.consume);
                credit(ev, side, Math.min(ev.likeDelta, 50) * 0.02);
                hits.forEach(function (tier) {
                    var s = config.likes.mode === 'dual' ? S.dualSide : side;
                    var eff = meterEffect(tier, s);
                    if (config.effects[eff] && config.effects[eff].enabled) enqueue(eff, EFFECTS[eff].team === 'neutral' ? 'neutral' : s, 1, [{ key: 'likes', name: 'التكبيس ' + tier.at.toLocaleString('en') }], 'meter');
                    if (config.likes.mode === 'dual') S.dualSide = S.dualSide === 'hero' ? 'chaos' : 'hero';
                });
                S.totals.accepted++;
                emit('meter', { kind: 'like', hits: hits });
                return { accepted: true, reason: hits.length ? 'meter_fired' : 'meter_charged' };
            }
            if (kind === 'share') {
                S.totals.shares++;
                var team = /** @type {Team} */ (config.shares.team);
                var sh = shareMeter.add(1, config.shares.tiers, config.shares.consume);
                credit(ev, team, 0.5);
                sh.forEach(function (tier) {
                    var eff = meterEffect(tier, team);
                    if (config.effects[eff] && config.effects[eff].enabled) enqueue(eff, EFFECTS[eff].team === 'neutral' ? 'neutral' : team, 1, [{ key: 'shares', name: 'المشاركات ' + tier.at }], 'meter');
                });
                S.totals.accepted++;
                emit('meter', { kind: 'share', hits: sh });
                return { accepted: true, reason: sh.length ? 'meter_fired' : 'meter_charged' };
            }
            // ---- gift
            S.totals.gifts++;
            var map = null;
            for (var i = 0; i < config.giftMap.length; i++) if (config.giftMap[i].giftId === ev.giftId) { map = config.giftMap[i]; break; }
            if (!map) return reject('unmapped_gift'); // هدية غير مربوطة = لا فعل أبداً
            if (!map.enabled) return reject('mapping_disabled');
            var set = config.effects[map.effect];
            if (!set || !set.enabled) return reject('effect_disabled');
            var why = limiter.allow(ev.userKey, t, config.limits);
            var units = Math.min(ev.repeatCount, config.limits.maxRepeatPerGift);
            var effTeam = EFFECTS[map.effect].team;
            var team2 = /** @type {Team} */ (effTeam === 'neutral' ? 'hero' : effTeam);
            var sender = { key: ev.userKey, name: displayName(ev.displayName) };
            if (why) {
                // تجاوز الحد: لو فيه نفس التأثير بالطابور ندمجه (بدون ما يكبر الطابور)، وإلا نرفض
                var pending = queue.items.filter(function (q) { return q.effect === map.effect && q.source === 'gift' && q.stack < set.maxStack; })[0];
                if (!pending) return reject(why === 'global' ? 'rate_limited' : 'user_rate_limited');
            }
            var r = enqueue(map.effect, effTeam, units, [sender], 'gift');
            if (!r.ok) return reject('queue_full');
            credit(ev, team2, EFFECTS[map.effect].weight * Math.min(units, set.maxStack));
            S.totals.accepted++;
            return { accepted: true, reason: r.merged ? 'merged' : 'queued', effect: map.effect, merged: r.merged };
        }

        /**
         * زر تجربة من لوحة الستريمر (موثوقة — نفس صفحة المالك): يطلق تأثير مباشرة عبر نفس الطابور
         * والقيود (cooldown / maxStack / الجولة شغالة)، بدون ما يحتاج ربط هدية.
         * @param {string} effect @param {number} [stack]
         * @returns {IngestResult}
         */
        function simulateEffect(effect, stack) {
            S.totals.received++;
            if (!EFFECTS[effect]) return reject('unknown_effect');
            if (S.phase !== 'running') return reject(S.phase === 'paused' ? 'paused' : (S.phase === 'result' ? 'round_over' : 'not_running'));
            if (!config.effects[effect].enabled) return reject('effect_disabled');
            var team = EFFECTS[effect].team;
            var r = enqueue(effect, team, Math.max(1, stack || 1), [{ key: 'test', name: 'تجربة' }], EFFECTS[effect].meterOnly ? 'meter' : 'gift');
            if (!r.ok) return reject('queue_full');
            S.totals.accepted++;
            return { accepted: true, reason: r.merged ? 'merged' : 'queued', effect: effect, merged: r.merged };
        }

        /** @returns {Team} */
        function likeSide() {
            var m = config.likes.mode;
            if (m === 'chaos') return 'chaos';
            if (m === 'vote') return /** @type {Team} */ (config.likes.voteSide);
            if (m === 'dual') return S.dualSide;
            return 'hero';
        }

        /** @param {string} effect @param {number} t */
        function activeCount(effect, t) {
            var n = 0;
            commandLog.forEach(function (c) { if (c.effect === effect && c.durationSec > 0 && t < c.at + c.durationSec * 1000) n += c.stack; });
            return n;
        }

        /**
         * يطبّق عنصر من الطابور ويرجع الأوامر للعالم
         * @param {QueueItem} it @param {number} t @returns {Command[]}
         */
        function apply(it, t) {
            var list = /** @type {any} */ (COMPOSITE)[it.effect] || [it.effect];
            /** @type {Command[]} */ var out = [];
            list.forEach(function (/** @type {string} */ eff) {
                var set = config.effects[eff] || config.effects[it.effect];
                var base = config.effects[it.effect];
                var dur = list.length > 1 ? base.durationSec || set.durationSec : set.durationSec;
                /** @type {Command} */
                var cmd = {
                    id: ++cmdSeq, effect: eff, team: it.team, stack: it.stack, strength: set.strength, durationSec: dur,
                    senders: it.senders.map(function (s) { return s.name; }), senderKeys: it.senders.map(function (s) { return s.key; }),
                    label: EFFECTS[it.effect].ar, at: t, source: it.source
                };
                // تأثيرات حالة يملكها المحرك
                if (eff === 'shield') { S.shield = Math.min(config.effects.shield.maxStack, S.shield + it.stack); S.shieldUntil = t + dur * 1000; }
                else if (eff === 'heal') {
                    var before = S.health; S.health = Math.min(S.maxHealth, S.health + set.strength * it.stack);
                    noteSupport(cmd, S.health - before);
                } else if (eff === 'rescue') {
                    if (S.rescueUsed && it.source === 'gift') { cmd.strength = 0; } else { S.rescueUsed = true; S.invulnUntil = Math.max(S.invulnUntil, t + config.round.protectSec * 1000); }
                }
                if (/** @type {any} */ (BUFFS)[eff]) {
                    var until = Math.max(S.buffs[eff] || 0, t) + dur * 1000 * (eff === 'darkness' ? 1 : Math.min(it.stack, set.maxStack));
                    if (eff === 'darkness' || eff === 'slowmo' || eff === 'lowGravity') until = t + dur * 1000;
                    S.buffs[eff] = until; S.buffStrength[eff] = set.strength * (eff === 'speed' ? Math.min(it.stack, 2) : 1);
                }
                commandLog.set(cmd.id, cmd);
                out.push(cmd);
            });
            S.lastApplied[it.effect] = t; S.lastApplyAt = t; S.totals.applied++;
            if (commandLog.size > 400) { var cut = t - 120000; commandLog.forEach(function (c, k) { if (c.at < cut) commandLog.delete(k); }); }
            return out;
        }

        /** @param {Command} cmd @param {number} value */
        function noteSupport(cmd, value) {
            if (!(value > 0)) return;
            if (!S.bestSupport || value > S.bestSupport.value) S.bestSupport = { effect: cmd.effect, sender: cmd.senders[0] || '', value: value };
            cmd.senderKeys.forEach(function (k) { var c = S.contributors[k]; if (c) c.impact += value / 10; });
        }

        /**
         * يتقدّم بالوقت: مراحل الجولة، انتهاء التأثيرات، وتطبيق الطابور بالترتيب.
         * @returns {Command[]}
         */
        function tick() {
            var t = now();
            /** @type {Command[]} */ var out = [];
            try {
                if (S.phase === 'prelobby' && t >= S.phaseEndsAt) setPhase('countdown', config.round.countdownSec * 1000);
                if (S.phase === 'countdown' && t >= S.phaseEndsAt) { setPhase('running', 0); S.runStartedAt = t; S.timeLeftMs = config.round.durationSec * 1000; S.invulnUntil = t + config.round.protectSec * 1000; S._lastTick = t; }
                if (S.phase === 'running') {
                    S.timeLeftMs -= Math.max(0, t - (S._lastTick || t)); S._lastTick = t;
                    if (S.timeLeftMs <= 0) { S.timeLeftMs = 0; endRound('timeout'); return out; }
                    if (S.shield > 0 && t > S.shieldUntil) S.shield = 0;
                    for (var k in S.buffs) if (t >= S.buffs[k]) { delete S.buffs[k]; delete S.buffStrength[k]; }
                    var ttl = config.limits.queueTtlSec * 1000;
                    var list = queue.sorted();
                    for (var i = 0; i < list.length; i++) {
                        var it = list[i];
                        if (t - it.enqueuedAt > ttl) { queue.remove(it); S.rejects.expired = (S.rejects.expired || 0) + 1; continue; }
                        if (t - S.lastApplyAt < config.limits.applyGapMs) break;
                        var set = config.effects[it.effect];
                        if (it.source !== 'meter' && S.lastApplied[it.effect] && t - S.lastApplied[it.effect] < set.cooldownSec * 1000) continue;
                        if (set.durationSec > 0 && !BUFFS.hasOwnProperty(it.effect) && it.effect !== 'shield' && activeCount(it.effect, t) >= set.maxStack) continue;
                        queue.remove(it);
                        var cmds = apply(it, t);
                        cmds.forEach(function (c) { out.push(c); emit('command', c); });
                        break; // أمر واحد لكل tick (يتوزع على الإطارات بدل ما يتكدّس بلحظة وحدة)
                    }
                }
            } catch (e) { /* أي خطأ هنا ما يوقف الجولة */ }
            return out;
        }

        /** @param {string} phase @param {number} ms */
        function setPhase(phase, ms) {
            S.phase = phase; S.phaseEndsAt = now() + ms;
            emit('phase', { phase: phase });
        }

        function resetRoundState() {
            var keep = { connection: S.connection, connectionEpoch: S.connectionEpoch, discoveredGifts: S.discoveredGifts, capabilities: S.capabilities };
            S = newState(); Object.assign(S, keep);
            queue.clear(); limiter.clear(); likeMeter.reset(); shareMeter.reset(); commandLog.clear();
        }

        /** يبدأ جولة جديدة: شاشة تعليمات (PRE-LOBBY) → عد تنازلي → جري */
        function startRound() {
            resetRoundState();
            S.roundStartedAt = now();
            setPhase('prelobby', config.round.lobbySec * 1000);
            emit('round', { type: 'start' });
        }
        function skipLobby() { if (S.phase === 'prelobby') S.phaseEndsAt = now(); }
        function pause() { if (S.phase !== 'running') return false; S.pausedAt = now(); setPhase('paused', 0); return true; }
        function resume() {
            if (S.phase !== 'paused') return false;
            var gap = now() - S.pausedAt;
            // الوقت المتوقف ما ينحسب على أي مؤقت
            Object.keys(S.buffs).forEach(function (k) { S.buffs[k] += gap; });
            S.shieldUntil += gap; S.invulnUntil += gap; S._lastTick = now();
            queue.items.forEach(function (q) { q.enqueuedAt += gap; });
            setPhase('running', 0); return true;
        }
        /** @param {string} reason */
        function endRound(reason) {
            if (S.phase === 'result' || S.phase === 'idle') return false;
            S.endReason = reason;
            S.winner = reason === 'finish' ? 'hero' : 'chaos';
            queue.clear();
            setPhase('result', 0);
            emit('round', { type: 'end', winner: S.winner, reason: reason });
            return true;
        }
        function resetRound() { resetRoundState(); setPhase('idle', 0); }

        /**
         * العالم يبلّغ عن ضربة (عقبة الخريطة، هجوم، سقوط) — المحرك يقرر النتيجة.
         * @param {number} amount @param {{ cause?: string, commandId?: number, ignoreShield?: boolean, ignoreInvuln?: boolean }} [info]
         */
        function damage(amount, info) {
            info = info || {};
            var t = now();
            var r = { applied: 0, blocked: false, protectedHit: false, health: S.health, dead: false, penalty: false };
            if (S.phase !== 'running' || !(amount > 0)) return r;
            if (!info.ignoreInvuln && t < S.invulnUntil) { r.protectedHit = true; return r; }
            if (!info.ignoreShield && S.shield > 0) {
                S.shield--; r.blocked = true;
                S.invulnUntil = t + config.round.hitInvulnSec * 1000;
                emit('shieldBlock', { cause: info.cause });
                return r;
            }
            var applied = Math.min(S.health, Math.round(amount));
            S.health -= applied; r.applied = applied; r.health = S.health;
            S.invulnUntil = t + config.round.hitInvulnSec * 1000;
            var cmd = info.commandId != null ? commandLog.get(info.commandId) : null;
            if (cmd && cmd.team === 'chaos') {
                if (!S.bestSabotage || applied > S.bestSabotage.value) S.bestSabotage = { effect: cmd.effect, sender: cmd.senders[0] || '', value: applied };
                cmd.senderKeys.forEach(function (k) { var c = S.contributors[k]; if (c) c.impact += applied / 10; });
            }
            if (S.health <= 0) {
                r.dead = true;
                if (config.round.zeroHealth === 'penalty') {
                    S.health = S.maxHealth; r.health = S.health; r.penalty = true;
                    S.timeLeftMs = Math.max(0, S.timeLeftMs - config.round.penaltySec * 1000);
                    S.invulnUntil = t + (config.round.respawnSec + config.round.protectSec) * 1000;
                } else endRound('health');
            }
            emit('damage', r);
            return r;
        }
        /** حماية مؤقتة (بعد الرجوع لنقطة الحفظ) @param {number} sec */
        function protect(sec) { S.invulnUntil = Math.max(S.invulnUntil, now() + sec * 1000); }
        /** @param {number} p @param {number} checkpoint */
        function reportProgress(p, checkpoint) { if (S.phase !== 'running') return; S.progress = Math.max(0, Math.min(1, p)); if (checkpoint > S.checkpoint) S.checkpoint = checkpoint; }
        function reportFinish() { if (S.phase !== 'running') return false; S.progress = 1; return endRound('finish'); }
        /** @param {number} pts */
        function addScore(pts) { if (S.phase === 'running') S.score += Math.max(0, Math.round(pts)); }
        /** @param {number} sec */
        function addTime(sec) { if (S.phase === 'running') S.timeLeftMs = Math.min(config.round.durationSec * 1000 * 1.5, S.timeLeftMs + sec * 1000); }

        /** @param {string} status */
        function setConnection(status) {
            var prev = S.connection;
            S.connection = status;
            // رجعنا متصلين بعد انقطاع: أي حدث مختوم بوقت قبل هذي اللحظة = إعادة قديمة
            if (status === CONNECTION.LIVE && prev !== CONNECTION.LIVE) S.connectionEpoch = now();
            emit('connection', { status: status, prev: prev });
        }
        /** @param {Partial<{gifts:string, likes:string, shares:string}>} caps */
        function setCapabilities(caps) { Object.assign(S.capabilities, caps); emit('capabilities', S.capabilities); }

        /** يرتّب المساهمين حسب الأثر الفعلي (عدد الأحداث المقبولة وتأثيرها) — مو حسب الصرف @param {Team} team @param {number} n */
        function topContributors(team, n) {
            return Object.keys(S.contributors).map(function (k) { return S.contributors[k]; })
                .filter(function (c) { return c.team === team; })
                .sort(function (a, b) { return b.impact - a.impact || b.events - a.events; })
                .slice(0, n).map(function (c) { return { name: displayName(c.name), events: c.events, impact: Math.round(c.impact * 10) / 10 }; });
        }

        function snapshot() {
            var t = now();
            return {
                phase: S.phase, phaseLeftMs: Math.max(0, S.phaseEndsAt - t), timeLeftMs: Math.max(0, S.timeLeftMs), durationMs: config.round.durationSec * 1000,
                health: S.health, maxHealth: S.maxHealth, shield: S.shield, invulnerable: t < S.invulnUntil,
                buffs: Object.keys(S.buffs).reduce(function (/** @type {Record<string,{leftMs:number,strength:number}>} */ o, k) { o[k] = { leftMs: Math.max(0, S.buffs[k] - t), strength: S.buffStrength[k] }; return o; }, {}),
                progress: S.progress, checkpoint: S.checkpoint, score: S.score,
                winner: S.winner, endReason: S.endReason,
                connection: S.connection, capabilities: Object.assign({}, S.capabilities),
                chaosPoints: Math.round(S.chaosPoints * 10) / 10, heroPoints: Math.round(S.heroPoints * 10) / 10,
                likes: { total: likeMeter.state.total, progress: likeMeter.progress(config.likes.tiers, config.likes.consume), next: likeMeter.next(config.likes.tiers, config.likes.consume), side: config.likes.mode === 'dual' ? S.dualSide : likeSide(), fired: likeMeter.state.fired },
                shares: { total: shareMeter.state.total, progress: shareMeter.progress(config.shares.tiers, config.shares.consume), next: shareMeter.next(config.shares.tiers, config.shares.consume), fired: shareMeter.state.fired },
                queue: queue.sorted().map(function (q) { return { effect: q.effect, stack: q.stack, team: q.team }; }),
                totals: Object.assign({}, S.totals), rejects: Object.assign({}, S.rejects),
                perf: { avgIngestMs: S.perf.ingestCount ? S.perf.ingestMsTotal / S.perf.ingestCount : 0, maxIngestMs: S.perf.ingestMsMax, events: S.perf.ingestCount }
            };
        }

        function highlights() {
            return {
                winner: S.winner, reason: S.endReason,
                topChaos: topContributors('chaos', 3), topHero: topContributors('hero', 3),
                bestSabotage: S.bestSabotage ? Object.assign({}, S.bestSabotage, { sender: displayName(S.bestSabotage.sender) }) : null,
                bestSupport: S.bestSupport ? Object.assign({}, S.bestSupport, { sender: displayName(S.bestSupport.sender) }) : null,
                totals: Object.assign({}, S.totals), likes: likeMeter.state.total, shares: shareMeter.state.total,
                durationMs: S.runStartedAt ? now() - S.runStartedAt : 0
            };
        }

        /** المشاركين بالمعرّف الخام — لنظام نقاط المنصة فقط، ما ينعرض أبداً */
        function participantsForPoints() {
            return Object.keys(S.contributors).map(function (k) { var c = S.contributors[k]; return { id: c.rawId, name: c.name, team: c.team }; });
        }

        return {
            ingest: ingest, tick: tick, simulateEffect: simulateEffect,
            startRound: startRound, skipLobby: skipLobby, pause: pause, resume: resume, endRound: endRound, resetRound: resetRound,
            damage: damage, protect: protect, reportProgress: reportProgress, reportFinish: reportFinish, addScore: addScore, addTime: addTime,
            setConnection: setConnection, setCapabilities: setCapabilities,
            snapshot: snapshot, highlights: highlights, participantsForPoints: participantsForPoints,
            discoveredGifts: function () { return Object.keys(S.discoveredGifts).map(function (k) { return Object.assign({}, S.discoveredGifts[k]); }); },
            getConfig: function () { return JSON.parse(JSON.stringify(config)); },
            /** @param {any} c */
            setConfig: function (c) { config = sanitizeConfig(c); if (S.phase === 'idle') { S.health = S.maxHealth = config.round.maxHealth; S.timeLeftMs = config.round.durationSec * 1000; } emit('config', config); return config; },
            /** @param {string} name @param {(p:any)=>void} fn */
            on: function (name, fn) { (listeners[name] = listeners[name] || []).push(fn); return function () { listeners[name] = (listeners[name] || []).filter(function (f) { return f !== fn; }); }; },
            /** @param {string} name */
            buffActive: function (name) { return (S.buffs[name] || 0) > now(); },
            get phase() { return S.phase; }
        };
    }

    return {
        EFFECTS: EFFECTS, EFFECT_IDS: EFFECT_IDS, PRESETS: PRESETS, CONNECTION: CONNECTION, PHASES: PHASES,
        defaultConfig: defaultConfig, sanitizeConfig: sanitizeConfig, applyPreset: applyPreset,
        normalizeEvent: normalizeEvent, createDeduper: createDeduper, createRateLimiter: createRateLimiter,
        createQueue: createQueue, createMeter: createMeter, createEngine: createEngine, hash: hash
    };
}));

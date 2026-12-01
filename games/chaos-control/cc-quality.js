// @ts-check
/**
 * CHAOS CONTROL — جودة رسومات تتكيّف مع قوة الجهاز.
 *
 * 1) أول ما تفتح اللعبة: نقدّر قوة الجهاز (كرت الشاشة، عدد الأنوية، الذاكرة، دقة الشاشة) ونختار مستوى بداية.
 * 2) وقت اللعب: نقيس الإطارات بالثانية كل 1.5 ثانية.
 *    - لو نزلت تحت 50 FPS ننزل مستوى (وتحت 35 ننزل مستويين) — بسرعة عشان اللعب يبقى ناعم.
 *    - لو ثابتة فوق 57 FPS لمدة 4.5 ثواني نرفع مستوى — ببطء، والمستوى اللي فشل ينقفل 45 ثانية
 *      (عشان ما تتذبذب الجودة طالع نازل).
 * 3) الستريمر يقدر يثبّت الجودة يدوياً (خفيفة / متوسطة / عالية / فائقة) من لوحة التحكم.
 *
 * نقي (بدون DOM) — يشتغل بالمتصفح (AGP.chaosControl.quality) ومختبر بـ Node.
 */
(function (/** @type {any} */ root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) { module.exports = api; return; }
    /** @type {any} */ var AGP = root.AymanGamesPlatform = root.AymanGamesPlatform || {};
    AGP.chaosControl = AGP.chaosControl || {};
    AGP.chaosControl.quality = api;
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    /**
     * @typedef {{ id: number, ar: string, pixelRatio: number, shadows: number, particles: number, fogFar: number }} Level
     */
    /** @type {Level[]} من الأخف للأثقل. pixelRatio = دقة الرسم نسبةً لبكسلات الصفحة */
    var LEVELS = [
        { id: 0, ar: 'خفيفة جداً', pixelRatio: 0.5, shadows: 0, particles: 0.3, fogFar: 120 },
        { id: 1, ar: 'خفيفة', pixelRatio: 0.65, shadows: 0, particles: 0.5, fogFar: 150 },
        { id: 2, ar: 'متوسطة-', pixelRatio: 0.8, shadows: 0, particles: 0.7, fogFar: 170 },
        { id: 3, ar: 'متوسطة', pixelRatio: 1, shadows: 1024, particles: 1, fogFar: 190 },
        { id: 4, ar: 'عالية-', pixelRatio: 1.25, shadows: 1024, particles: 1, fogFar: 200 },
        { id: 5, ar: 'عالية', pixelRatio: 1.5, shadows: 2048, particles: 1, fogFar: 210 },
        { id: 6, ar: 'فائقة', pixelRatio: 2, shadows: 2048, particles: 1.2, fogFar: 230 }
    ];
    var MANUAL = { low: 1, medium: 3, high: 5, ultra: 6 };
    var MODES = ['auto', 'low', 'medium', 'high', 'ultra'];

    var LOW_GPU = /swiftshader|llvmpipe|software|basic render|mali|powervr|adreno.{0,3}[1-5]\d\d\b|intel.{0,12}(hd|uhd) graphics|intel\(r\) (hd|uhd)|gma/i;
    var HIGH_GPU = /rtx|radeon rx ?[5-7]\d{3}|rx ?[67]\d{3}|apple m[1-9]|gtx ?(10[6-8]0|16[5-6]0)|arc a7|radeon pro/i;

    /**
     * يقدّر مستوى البداية من معلومات الجهاز.
     * @param {{ gpu?: string, cores?: number, memory?: number, dpr?: number, width?: number, height?: number }} d
     * @returns {{ level: number, tier: 'low'|'mid'|'high', reason: string }}
     */
    function profileDevice(d) {
        var gpu = String(d.gpu || ''), cores = d.cores || 4, mem = d.memory || 4;
        var tier = /** @type {'low'|'mid'|'high'} */ ('mid'), reason = 'كرت شاشة متوسط/غير معروف';
        if (LOW_GPU.test(gpu)) { tier = 'low'; reason = 'كرت شاشة مدمج/ضعيف'; }
        else if (HIGH_GPU.test(gpu)) { tier = 'high'; reason = 'كرت شاشة قوي'; }
        var level = tier === 'low' ? 1 : tier === 'high' ? 5 : 3;
        if (cores <= 4 || mem <= 4) { level -= 1; reason += '، معالج/ذاكرة محدودة'; }
        // شاشات كبيرة جداً (4K) تكلّف أكثر لكل بكسل
        var px = (d.width || 1920) * (d.height || 1080) * Math.pow(Math.min(d.dpr || 1, 2), 2);
        if (px > 3840 * 2160 * 0.9 && level > 2) { level -= 1; reason += '، دقة شاشة عالية جداً'; }
        return { level: Math.max(0, Math.min(LEVELS.length - 1, level)), tier: tier, reason: reason };
    }

    /**
     * @param {{ mode?: string, start?: number, now?: () => number }} [opts]
     */
    function createController(opts) {
        opts = opts || {};
        var now = opts.now || function () { return Date.now(); };
        var mode = MODES.indexOf(String(opts.mode)) >= 0 ? String(opts.mode) : 'auto';
        var autoStart = opts.start == null ? 3 : opts.start;
        var level = mode === 'auto' ? autoStart : /** @type {any} */ (MANUAL)[mode];
        var win = { frames: 0, ms: 0, startedAt: now() };
        var goodWindows = 0, lastChange = now(), blockedAbove = LEVELS.length, blockedUntil = 0;
        var fps = 0;
        /** @type {Array<{at:number, from:number, to:number, fps:number}>} */ var history = [];

        /** @param {number} to @param {number} t */
        function change(to, t) {
            to = Math.max(0, Math.min(LEVELS.length - 1, to));
            if (to === level) return -1;
            history.push({ at: t, from: level, to: to, fps: fps }); if (history.length > 20) history.shift();
            if (to < level) { blockedAbove = level; blockedUntil = t + 45000; }
            level = to; lastChange = t; goodWindows = 0;
            return level;
        }

        return {
            LEVELS: LEVELS,
            /**
             * سجّل إطار. يرجع رقم المستوى الجديد لو تغيّر، وإلا -1.
             * @param {number} frameMs زمن الإطار الحقيقي
             */
            sample: function (frameMs) {
                var t = now();
                if (!(frameMs > 0) || frameMs > 250) { win = { frames: 0, ms: 0, startedAt: t }; return -1; } // تبويب مخفي/تعليقة: نتجاهلها
                win.frames++; win.ms += frameMs;
                if (win.ms < 1500) return -1;
                fps = win.frames * 1000 / win.ms;
                win = { frames: 0, ms: 0, startedAt: t };
                if (mode !== 'auto') return -1;
                if (t - lastChange < 2500) return -1; // نخلي القياس يستقر بعد كل تغيير
                if (fps < 35) return change(level - 2, t);
                if (fps < 50) return change(level - 1, t);
                if (fps >= 57) {
                    goodWindows++;
                    var cap = t < blockedUntil ? blockedAbove - 1 : LEVELS.length - 1;
                    if (goodWindows >= 3 && level < cap) return change(level + 1, t);
                } else goodWindows = 0;
                return -1;
            },
            /** @param {string} m */
            setMode: function (m) {
                mode = MODES.indexOf(m) >= 0 ? m : 'auto';
                blockedUntil = 0; goodWindows = 0; lastChange = now();
                var to = mode === 'auto' ? autoStart : /** @type {any} */ (MANUAL)[mode];
                if (to !== level) { level = to; return level; }
                return -1;
            },
            get level() { return level; },
            get mode() { return mode; },
            get fps() { return fps; },
            get history() { return history.slice(); },
            current: function () { return LEVELS[level]; }
        };
    }

    return { LEVELS: LEVELS, MODES: MODES, profileDevice: profileDevice, createController: createController };
}));

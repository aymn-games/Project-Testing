/**
 * شاشة الفوز بمباريات «العب ضد ستريمر» — مشتركة بين ألعاب البثين (ركلات الترجيح، أسرع إجابة، اختبار العملات).
 *
 * صارت شاشة فوز الفريق المعتمدة نفسها (AGPScreens.mountTeamWin بـjs/agp-screens.js): فوق الستريمر الفائز
 * بصورته الكبيرة بحلقة لون فريقه وتاج، ثم اسم الفريق وسطر النتيجة، وتحت كل لاعب بالفريق بصورته ورقمه
 * (أهداف/نقاط) مرتبين من الأعلى، ونجم المباراة MVP. ولستريمر الفريق الفائز بس: كود جائزة الفوز مغبّش
 * (الكود الحقيقي ما يوصل للشاشة أصلاً) مع زر يفتح بروفايله. وزر «العودة لمكتبة الألعاب».
 * لو الصفحة ما حمّلت agp-screens.js وتنسيقاته، هذا الملف يحمّلها بنفسه.
 *
 * AGPChallengeWin.show({ color, teamName, streamer:{name, tiktok, avatar},
 *   scoreHtml, players:[{name, avatar, value}], unit: function(n) → 'هدف',
 *   backLabel, onBack, reward:{href} })
 * AGPChallengeWin.hide()
 */
(function () {
    'use strict';

    var me = document.currentScript;
    var ROOT = me && me.src ? me.src.replace(/js\/agp-challenge-win\.js(\?.*)?$/, '') : '../../';
    var scr = null, scrBack = null, pending = null, loading = false, shownKey = null;

    // تحميل الشاشة المعتمدة لو الصفحة ما حمّلتها
    function ensure(cb) {
        if (window.AGPScreens) { cb(); return; }
        pending = cb; if (loading) return; loading = true;
        ['css/agp-settings-screen.css', 'css/agp-screens.css'].forEach(function (h) {
            if (document.querySelector('link[href$="' + h + '"]')) return;
            var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = ROOT + h; document.head.appendChild(l);
        });
        var sc = document.createElement('script'); sc.src = ROOT + 'js/agp-screens.js';
        sc.onload = function () { if (pending) { var f = pending; pending = null; f(); } };
        document.head.appendChild(sc);
    }

    function show(o) {
        var players = (o.players || []).slice().sort(function (a, b) { return (b.value || 0) - (a.value || 0); });
        var key = JSON.stringify([o.teamName, o.scoreHtml, players.map(function (p) { return [p.name, p.value, Boolean(p.avatar)]; }), o.reward ? o.reward.href : null]);
        if (shownKey === key) return;
        shownKey = key;
        scrBack = o.onBack;
        ensure(function () {
            if (shownKey !== key) return;   // انخفت أو تغيّرت قبل ما يخلص التحميل
            if (!scr) scr = window.AGPScreens.mountTeamWin({ game: o.game || '', exitLabel: o.backLabel || 'العودة لمكتبة الألعاب', onExit: function () { if (scrBack) scrBack(); } });
            var top = players.length && players[0].value ? players[0].name : null;
            scr.show({
                team: { name: o.teamName, color: o.color || '#a78bfa' },
                streamer: o.streamer || null,
                scoreHtml: o.scoreHtml || '',
                unit: o.unit || null,
                reward: o.reward || null,
                mvpId: top,
                players: players.map(function (p) { return { id: p.name, name: p.name, avatar: p.avatar || null, value: p.value || 0 }; })
            });
        });
    }

    function hide() {
        shownKey = null; pending = null;
        if (scr) scr.hide();
    }

    /** وحدة عربية للعدد: 1 هدف، 2 هدفين، 3-10 أهداف، 11+ هدف. */
    function arabicUnit(one, two, few) {
        return function (n) { return n === 2 ? two : n >= 3 && n <= 10 ? few : one; };
    }

    window.AGPChallengeWin = { show: show, hide: hide, arabicUnit: arabicUnit };
})();

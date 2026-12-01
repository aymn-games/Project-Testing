/**
 * CHAOS CONTROL — ربط الطبقات + الواجهة (HUD) + لوحة تحكم الستريمر.
 *
 *   Adapter (Mock أو موصّل تيك توك) → engine.ingest()  (الحَكَم: cc-engine.js)
 *   engine.tick() → أوامر → sim.spawn() (الفيزياء) + scene.command() (العرض) + Feed + صوت
 *   sim.step() → ضربة/سقوط/نقطة حفظ/نهاية → engine.damage()/reportFinish() → النتيجة
 *
 * الإعدادات تنحفظ بـ localStorage (بدون أي أسرار: لا توكن ولا كوكيز — الربط الحقيقي يمر عبر
 * خادم المنصة بحساب الموقع الموثّق).
 */
(function (AGP) {
    'use strict';
    if (!AGP) return;
    if (!AGP.log) { AGP.log = function () {}; }
    var CC = AGP.chaosControl, E = CC.engine, AD = CC.adapters, PH = CC.physics, AU = CC.audio;
    var LS_CFG = 'agp:chaos-control:config', LS_PRESETS = 'agp:chaos-control:presets';
    var params = new URLSearchParams(location.search);
    var OBS = params.get('obs') === '1';
    var $ = function (id) { return document.getElementById(id); };
    function readJSON(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
    function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* تخزين ممنوع: اللعبة تكمل بالإعدادات الحالية */ } }
    function el(tag, attrs, kids) {
        var n = document.createElement(tag);
        if (attrs) Object.keys(attrs).forEach(function (k) {
            if (k === 'text') n.textContent = attrs[k]; else if (k === 'class') n.className = attrs[k];
            else if (k.indexOf('on') === 0) n.addEventListener(k.slice(2), attrs[k]); else n.setAttribute(k, attrs[k]);
        });
        (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
        return n;
    }
    function fmtTime(ms) { var s = Math.ceil(ms / 1000), m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); }

    // ================================================================ الإعدادات الافتراضية
    // ربط الهدايا التجريبية (معرّفات demo-* وهمية — ما تتعارض مع معرّفات تيك توك الحقيقية).
    // هدايا تيك توك الحقيقية يربطها الستريمر بنفسه من اللوحة (من القائمة أو بالمعرّف).
    var DEMO_MAP = [['demo-1', 'obstacle'], ['demo-2', 'heal'], ['demo-3', 'ice'], ['demo-4', 'shield'], ['demo-5', 'hammer'], ['demo-6', 'speed'], ['demo-7', 'meteor'], ['demo-8', 'bridge']];
    function initialConfig() {
        var saved = readJSON(LS_CFG, null);
        if (saved) return E.sanitizeConfig(saved);
        var c = E.defaultConfig();
        c.giftMap = DEMO_MAP.map(function (m) { var g = AD.DEMO_GIFTS.filter(function (x) { return x.giftId === m[0]; })[0]; return { giftId: m[0], giftName: g.giftName, effect: m[1], enabled: true }; });
        return E.sanitizeConfig(c);
    }

    var engine = E.createEngine({ config: initialConfig() });
    var cfg = engine.getConfig();
    var mock = AD.createMockAdapter(), live = AD.createAgpTikTokAdapter(AGP);
    var active = 'mock';
    var everLive = false;
    var logLines = [];

    function log(cls, text) {
        var t = new Date(); var stamp = String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0') + ':' + String(t.getSeconds()).padStart(2, '0');
        logLines.push({ cls: cls, text: stamp + '  ' + text }); if (logLines.length > 200) logLines.shift();
        if (dashOpen && currentTab === 'log') renderLog();
    }
    /** كل الأحداث تمر من هنا للمحرك — السجل يعرض نوع الحدث والنتيجة بدون معرّفات حساسة */
    function feedIn(kind, raw, src) {
        var r = engine.ingest(kind, raw, src);
        var what = kind === 'gift' ? ('gift ' + String(raw && raw.giftName || '') + ' #' + String(raw && raw.giftId || '?') + (raw && raw.repeatCount > 1 ? ' x' + raw.repeatCount : ''))
            : kind === 'like' ? ('likes +' + (raw && (raw.count || raw.likeCount) || '?')) : 'share';
        log(r.accepted ? 'ok' : 'no', '[' + src + '] ' + what + ' → ' + (r.accepted ? 'ACCEPTED' : 'REJECTED') + ' (' + r.reason + (r.effect ? ': ' + r.effect : '') + ')');
        if (kind === 'gift' && r.reason === 'unmapped_gift' && dashOpen && currentTab === 'gifts') renderGifts();
        return r;
    }
    [['mock', mock], ['tiktok', live]].forEach(function (pair) {
        var src = pair[0], a = pair[1];
        a.onGift(function (p) { feedIn('gift', p, src); });
        a.onLike(function (p) { feedIn('like', p, src); });
        a.onShare(function (p) { feedIn('share', p, src); });
        a.onStatus(function (s) {
            if (src !== active) return;
            if (s === AD.STATUS.LIVE) everLive = true;
            engine.setConnection(s); log('info', 'connection: ' + s);
            engine.setCapabilities(a.capabilities());
            if (dashOpen) renderPane();
        });
    });
    engine.setConnection(AD.STATUS.DEMO);
    engine.setCapabilities(mock.capabilities());
    if (AGP.events && AGP.events.on) AGP.events.on('stream:statusChanged', function (p) {
        if (p && p.platform === 'tiktok' && p.message) { connMessage = String(p.message); log('no', 'TikTok: ' + connMessage); if (dashOpen) renderPane(); }
    });
    var connMessage = '';

    function connectLive(username) {
        connMessage = '';
        active = 'tiktok';
        engine.setCapabilities(live.capabilities());
        live.connect({ username: username }).catch(function (e) {
            connMessage = e && e.message === 'no_username' ? 'اكتب يوزر تيك توك (أو اربط البث من مكتبة الألعاب).' : 'تعذّر بدء الاتصال — تحقق من تسجيل الدخول وربط تيك توك.';
            log('no', 'connect failed: ' + (e && e.message));
            renderPane();
        });
        engine.setConnection(live.getStatus());
        log('info', 'connecting to TikTok LIVE via platform connector…');
    }
    function disconnectLive() {
        live.disconnect();
        active = 'mock'; engine.setConnection(AD.STATUS.DEMO); engine.setCapabilities(mock.capabilities());
        log('info', 'back to DEMO MODE');
    }

    // ================================================================ الفيزياء والعرض
    var sim = PH.createSim({ difficulty: cfg.round.difficulty, speedMul: cfg.round.speedMul, maxStunSec: cfg.round.maxStunSec });
    var scene = null, no3d = false;
    var stage = $('stage');
    // المسار نسبةً لهذا الملف (يشتغل بصفحة اللعبة وبنسخة التجربة المستقلة)
    var HERE = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/[^/]*$/, '') : './';
    import(HERE + 'cc-scene.js').then(function (m) {
        try {
            scene = m.createScene(stage, sim, { quality: cfg.display.quality, character: cfg.display.character, accent: cfg.display.accent });
            scene.setCamera({ distance: cfg.display.camDistance, sensitivity: cfg.display.camSensitivity });
            var qi = scene.qualityInfo();
            log('info', 'graphics: ' + (qi.gpu || 'unknown GPU') + ' → ' + qi.tier + ' tier, start level ' + qi.level + '/' + qi.max + ' (' + qi.mode + ')');
            scene.onQuality(function (q) {
                log('info', 'graphics level → ' + q.level + '/' + q.max + ' ' + q.label + ' @ ' + q.fps + ' FPS (pixelRatio ' + q.pixelRatio.toFixed(2) + ', shadows ' + (q.shadows || 'off') + ')');
                if (dashOpen && currentTab === 'display') renderPane();
            });
        } catch (e) { fail3d(e); }
    }).catch(fail3d);
    function fail3d(e) {
        no3d = true; document.body.classList.add('no3d');
        AGP.log('chaos-control: 3D failed, 2D fallback', e);
        log('no', '3D renderer unavailable → 2D fallback view (' + (e && e.message ? e.message : e) + ')');
    }

    // ================================================================ الإدخال
    var keys = {}, input = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, jumpPressed: false, autoRun: false };
    var GAME_KEYS = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Space: 1, ShiftLeft: 1, ShiftRight: 1, KeyE: 1 };
    function typing(e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA'); }
    addEventListener('keydown', function (e) {
        AU.unlock();
        if (e.code === 'F2') { e.preventDefault(); toggleDash(); return; }
        if (typing(e)) return;
        if (e.code === 'Escape') {
            e.preventDefault();
            if (dashOpen) { toggleDash(false); return; }
            // الإيقاف بـ ESC بوضع التجربة فقط. بالبث المباشر الإيقاف من لوحة الستريمر (صاحب البث).
            if (engine.snapshot().connection === AD.STATUS.DEMO) { if (engine.phase === 'running') engine.pause(); else if (engine.phase === 'paused') engine.resume(); }
            else toggleDash(true);
            return;
        }
        if (GAME_KEYS[e.code]) e.preventDefault();
        if (e.repeat) return;
        keys[e.code] = true;
        if (e.code === 'Space') input.jumpPressed = true;
        if (e.code === 'KeyE' && engine.phase === 'running') { var b = sim.interact(); if (b) { AU.play('button'); toast('hero', '🔧 ' + b.label, b.holdSec + ' ثواني'); } }
    });
    addEventListener('keyup', function (e) { keys[e.code] = false; });
    // أزرار اللمس (جوال/تابلت): نفس مفاتيح الكيبورد
    if ((window.matchMedia && matchMedia('(pointer: coarse)').matches) || params.get('touch') === '1') {
        document.body.classList.add('touch');
        Array.prototype.forEach.call(document.querySelectorAll('#touch button'), function (b) {
            var code = b.getAttribute('data-k');
            var down = function (e) { e.preventDefault(); AU.unlock(); b.classList.add('on'); if (!keys[code]) { keys[code] = true; if (code === 'Space') input.jumpPressed = true; if (code === 'KeyE' && engine.phase === 'running') { var bt = sim.interact(); if (bt) { AU.play('button'); toast('hero', '🔧 ' + bt.label, bt.holdSec + ' ثواني'); } } } };
            var up = function (e) { e.preventDefault(); b.classList.remove('on'); keys[code] = false; };
            b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
        });
    }
    addEventListener('blur', function () { keys = {}; });
    function readInput() {
        input.forward = !!(keys.KeyW || keys.ArrowUp); input.back = !!(keys.KeyS || keys.ArrowDown);
        input.left = !!(keys.KeyA || keys.ArrowLeft); input.right = !!(keys.KeyD || keys.ArrowRight);
        input.jump = !!keys.Space; input.sprint = !!(keys.ShiftLeft || keys.ShiftRight); input.autoRun = cfg.round.autoRun;
        return input;
    }

    // ================================================================ أوامر المحرك → العالم
    var WARN = {
        meteor: ['☄️ نيزك قادم!', 'ابعد عن الدائرة الحمراء'], hammer: ['🔨 مطرقة!', 'انتبه للدائرة'], boulder: ['🪨 صخرة متدحرجة!', 'تحرّك يمين أو يسار'],
        wind: ['🌪️ رياح جانبية!', 'قاوم بالاتجاه المعاكس'], darkness: ['🌑 ظلام!', 'المسار المضيء يبقى ظاهر'], trapWave: ['🌊 موجة فخاخ!', 'من التكبيس'],
        fakeRoute: ['👻 مسار مزيّف!', 'الأسهم البنفسجية خدعة'], lowGravity: ['🪐 جاذبية منخفضة!', 'قفزات أعلى'], teamPower: ['🦸 قوة الفريق!', 'درع + سرعة'],
        rescue: ['🚁 إنقاذ!', 'رجعناك لمكان آمن'], bridge: ['🌉 جسر أمان!', 'قدامك مباشرة'], shortcut: ['🚀 منصة اختصار!', 'نط عليها'], coinRain: ['✨ مطر النقاط!', ''], bonusBox: ['🎁 صناديق مكافأة!', '']
    };
    function handleCommand(cmd) {
        try {
            var spatial = sim.spawn(cmd);
            if (scene) scene.command(cmd);
            var info = E.EFFECTS[cmd.effect] || { icon: '❔', ar: cmd.effect };
            addFeed(cmd.team, info.icon, (cmd.label !== info.ar ? cmd.label + ' · ' : '') + info.ar, cmd.senders.join('، '), cmd.stack);
            if (WARN[cmd.effect]) toast(cmd.team, WARN[cmd.effect][0], WARN[cmd.effect][1]);
            AU.play(cmd.team === 'chaos' ? 'giftChaos' : 'giftHero');
            if (cmd.effect === 'shield') AU.play('shield');
            if (cmd.effect === 'heal') AU.play('heal');
            if (cmd.effect === 'wind') setTimeout(function () { AU.play('wind'); }, 700);
            if (cmd.effect === 'meteor' || cmd.effect === 'hammer') AU.play('warn');
            if (cmd.source === 'meter') AU.play('meter');
            void spatial;
        } catch (e) { log('no', 'command error ' + cmd.effect + ': ' + e.message); }
    }

    function buffsFor(s) {
        var b = s.buffs;
        return {
            speed: b.speed ? b.speed.strength : 0, doubleJump: !!b.doubleJump,
            slowmo: b.slowmo ? Math.max(0.2, b.slowmo.strength) : 1, magnet: b.magnet ? b.magnet.strength : 0,
            lowGravity: b.lowGravity ? b.lowGravity.strength : 1
        };
    }

    function handleSimEvents(list) {
        for (var i = 0; i < list.length; i++) {
            var e = list[i];
            switch (e.type) {
                case 'jump': AU.play(e.double ? 'djump' : 'jump'); break;
                case 'land': if (e.impact > 12) AU.play('land'); break;
                case 'hit': {
                    var res = engine.damage(e.amount, { cause: e.cause, commandId: e.commandId });
                    sim.applyHit(e, res);
                    if (res.protectedHit) break;
                    AU.play(res.blocked ? 'blocked' : 'hit');
                    if (scene) scene.hitFx(res.blocked ? 'blocked' : 'hit');
                    if (res.blocked) addFeed('hero', '🛡️', 'الدرع صدّ الضربة!', '', 0);
                    if (res.dead && res.penalty) { sim.respawn(cfg.round.respawnSec); toast('chaos', '💀 الصحة خلصت!', 'رجوع لنقطة الحفظ −' + cfg.round.penaltySec + 'ث'); }
                    break;
                }
                case 'strike': if (scene) scene.impact(e); AU.play('impact'); break;
                case 'fell': {
                    AU.play('fall');
                    var r2 = engine.damage(cfg.round.fallDamage, { cause: e.lava ? 'lava' : 'fall', ignoreShield: true, ignoreInvuln: true });
                    toast('chaos', e.lava ? '🔥 سقط بالحمم!' : '😵 سقوط!', r2.penalty ? 'عقوبة −' + cfg.round.penaltySec + 'ث' : 'رجوع لآخر نقطة حفظ');
                    break;
                }
                case 'respawned': engine.protect(cfg.round.protectSec); break;
                case 'checkpoint': AU.play('checkpoint'); addFeed('neutral', '🚩', 'نقطة حفظ ' + e.idx + ' / ' + (sim.map.checkpoints.length - 1), '', 0); break;
                case 'finish': engine.reportFinish(); break;
                case 'orb':
                    if (e.kind === 'time') { engine.addTime(e.value); AU.play('time'); toast('hero', '⏱️ +' + e.value + ' ثواني', 'كريستالة الوقت (المسار الأصعب)'); }
                    else { engine.addScore(e.value); AU.play('orb'); }
                    break;
                case 'boost': case 'launch': AU.play('boost'); break;
            }
        }
    }

    // ================================================================ مراحل الجولة
    var roundStartedAt = 0, reported = false, resultTimer = null;
    function startRound() {
        AU.unlock();
        cfg = engine.getConfig();
        sim.reset(cfg.round.difficulty);
        sim.setOptions({ speedMul: cfg.round.speedMul, maxStunSec: cfg.round.maxStunSec });
        if (scene) scene.snapCamera();
        reported = false; clearTimeout(resultTimer);
        $('feed').innerHTML = '';
        engine.startRound();
        if (cfg.round.lobbySec === 0) engine.skipLobby();
    }
    engine.on('phase', function (p) {
        var ph = p.phase;
        ['startScreen', 'lobbyScreen', 'pauseScreen', 'resultScreen'].forEach(function (id) { $(id).classList.remove('show'); });
        $('bigCount').style.display = 'none';
        if (ph === 'idle') $('startScreen').classList.add('show');
        if (ph === 'prelobby') { fillLobby(); $('lobbyScreen').classList.add('show'); AU.music(true); AU.setIntensity(0); }
        if (ph === 'paused') $('pauseScreen').classList.add('show');
        if (ph === 'running') { roundStartedAt = Date.now(); AU.play('go'); flashCount('GO!'); }
        if (ph === 'result') onResult();
        $('btnPauseFloat').textContent = ph === 'paused' ? '▶ كمّل' : '⏸ إيقاف';
    });
    var lastCount = -1;
    function flashCount(t) { var b = $('bigCount'); b.textContent = t; b.style.display = 'block'; clearTimeout(flashCount._t); flashCount._t = setTimeout(function () { b.style.display = 'none'; }, 700); }
    function fillLobby() {
        var chaos = [], hero = [];
        cfg.giftMap.filter(function (g) { return g.enabled; }).forEach(function (g) {
            var fx = E.EFFECTS[g.effect]; if (!fx) return;
            (fx.team === 'chaos' ? chaos : hero).push((g.giftName || ('#' + g.giftId)) + ' ← ' + fx.icon + ' ' + fx.ar);
        });
        $('lobbyChaos').textContent = chaos.slice(0, 5).join(' · ') || 'التكبيس يشحن قدرات الفريق المختار';
        $('lobbyHero').textContent = hero.slice(0, 5).join(' · ') || 'التكبيس والمشاركة يشحنون المساعدة';
    }
    function onResult() {
        var hl = engine.highlights();
        AU.music(false);
        AU.play(hl.winner === 'hero' ? 'victory' : 'defeat');
        if (hl.winner === 'hero') toast('hero', '🏁 وصل خط النهاية!', 'TEAM HERO يفوز'); else toast('chaos', hl.reason === 'timeout' ? '⏰ انتهى الوقت!' : '💀 الصحة خلصت!', 'TEAM CHAOS يفوز');
        reportPoints(hl);
        resultTimer = setTimeout(function () { renderResult(hl); $('resultScreen').classList.add('show'); }, 2600);
    }
    function renderResult(hl) {
        var t = $('resultTitle');
        t.className = hl.winner;
        t.textContent = hl.winner === 'hero' ? '🦸 TEAM HERO يفوز!' : '😈 TEAM CHAOS يفوز!';
        $('resultSub').textContent = hl.winner === 'hero' ? 'الستريمر وصل خط النهاية خلال ' + fmtTime(hl.durationMs) : (hl.reason === 'timeout' ? 'انتهى الوقت قبل خط النهاية' : 'الصحة خلصت قبل خط النهاية');
        var box = $('highlights'); box.innerHTML = '';
        function list(title, arr) {
            var ol = el('ol'); arr.forEach(function (c) { ol.appendChild(el('li', { text: c.name + ' — ' + c.events + ' حدث · أثر ' + c.impact })); });
            if (!arr.length) ol.appendChild(el('li', { text: '—' }));
            return el('div', { class: 'box' }, [el('h5', { text: title }), ol]);
        }
        box.appendChild(list('😈 أكثر المساهمين بالفوضى', hl.topChaos));
        box.appendChild(list('🦸 أكثر المساهمين بالمساعدة', hl.topHero));
        box.appendChild(el('div', { class: 'box' }, [el('h5', { text: 'أقوى تخريب' }), el('div', { text: hl.bestSabotage ? (E.EFFECTS[hl.bestSabotage.effect].icon + ' ' + E.EFFECTS[hl.bestSabotage.effect].ar + ' — ' + hl.bestSabotage.sender + ' (−' + hl.bestSabotage.value + ' صحة)') : '—' })]));
        box.appendChild(el('div', { class: 'box' }, [el('h5', { text: 'أكبر مساعدة' }), el('div', { text: hl.bestSupport ? (E.EFFECTS[hl.bestSupport.effect].icon + ' ' + E.EFFECTS[hl.bestSupport.effect].ar + ' — ' + hl.bestSupport.sender + ' (+' + hl.bestSupport.value + ')') : '—' })]));
        var s = engine.snapshot();
        box.appendChild(el('div', { class: 'box wide' }, [
            el('div', {}, [el('b', { class: 'num', text: String(hl.totals.accepted) }), 'تفاعل مقبول']),
            el('div', {}, [el('b', { class: 'num', text: String(hl.likes) }), 'تكبيسة']),
            el('div', {}, [el('b', { class: 'num', text: String(hl.shares) }), 'مشاركة']),
            el('div', {}, [el('b', { class: 'num', text: String(s.score) }), 'نقاط الستريمر'])
        ]));
    }
    /** نظام نقاط المنصة (إلزامي لكل لعبة): المشاركين = المشاهدين اللي انقبلت تفاعلاتهم، والفريق الفائز */
    function reportPoints(hl) {
        if (reported) return; reported = true;
        var note = $('pointsNote'); note.textContent = '';
        if (active !== 'tiktok' || !everLive) { note.textContent = 'وضع التجربة — ما تنحسب نقاط المنصة.'; return; }
        var A = window.AGPAuth;
        if (!A || typeof A.reportMatchPoints !== 'function') return;
        var players = engine.participantsForPoints().filter(function (p) { return String(p.id).indexOf('demo-user:') !== 0; });
        if (!players.length) return;
        Promise.resolve(A.reportMatchPoints({
            players: players.map(function (p) { return { id: p.id, name: p.name }; }),
            winnerIds: players.filter(function (p) { return p.team === hl.winner; }).map(function (p) { return p.id; }),
            teamGame: true,
            durationMs: Date.now() - roundStartedAt
        })).then(function (res) {
            if (res && res.qualified === false) note.textContent = 'نقاط المنصة: المباراة ما انحسبت (تحتاج 7 مشاركين و5 دقائق على الأقل).';
            else if (res && res.success) note.textContent = 'تم إرسال النتيجة لنظام نقاط المنصة ✓';
        }).catch(function () { /* reportMatchPoints ما يرمي، احتياط */ });
    }

    // ================================================================ HUD
    var feedEl = $('feed');
    function addFeed(team, icon, title, sub, stack) {
        var row = el('div', { class: 'fe ' + (team || 'neutral') }, [
            el('span', { class: 'ic', text: icon }),
            el('div', { class: 'tx' }, [el('b', { text: title }), sub ? el('small', { text: sub }) : null]),
            stack > 1 ? el('span', { class: 'st', text: '×' + stack }) : null
        ]);
        feedEl.insertBefore(row, feedEl.firstChild);
        while (feedEl.children.length > 7) feedEl.removeChild(feedEl.lastChild);
    }
    var warnTimer = null;
    function toast(team, title, sub) {
        var w = $('warning'); w.className = team || 'neutral'; w.innerHTML = '';
        w.appendChild(document.createTextNode(title)); if (sub) w.appendChild(el('small', { text: sub }));
        void w.offsetWidth; w.classList.add('show');
        clearTimeout(warnTimer); warnTimer = setTimeout(function () { w.classList.remove('show'); }, 1700);
    }
    (function buildProgress() {
        var p = $('progress'), f = sim.map.finishZ;
        sim.map.zones.forEach(function (z) {
            var a = Math.max(0, z.z0) / f, b = Math.min(f, z.z1) / f;
            p.appendChild(el('div', { class: 'seg', style: 'right:' + (a * 100) + '%;width:' + ((b - a) * 100) + '%;background:' + z.color }));
        });
        sim.map.checkpoints.forEach(function (c) { if (c.idx) p.appendChild(el('div', { class: 'cp', 'data-cp': String(c.idx), style: 'right:' + (c.z / f * 100) + '%' })); });
        p.appendChild(el('div', { class: 'me', id: 'meDot' }));
    }());
    var CONN_CLASS = { 'DEMO MODE': 'demo', 'LIVE CONNECTED': 'live', 'DISCONNECTED': 'bad', 'CONNECTING': 'wait', 'RECONNECTING': 'wait' };
    var prevHud = {};
    function setText(id, v) { if (prevHud[id] === v) return; prevHud[id] = v; $(id).textContent = v; }
    function setWidth(node, f) { var v = (Math.max(0, Math.min(1, f)) * 100).toFixed(1) + '%'; if (node.style.width !== v) node.style.width = v; }
    function renderHud(s) {
        setText('timer', fmtTime(s.phase === 'idle' ? s.durationMs : s.timeLeftMs));
        $('timer').classList.toggle('low', s.phase === 'running' && s.timeLeftMs < 30000);
        var pct = sim.progress(); $('meDot').style.right = (pct * 100) + '%';
        setText('pctLbl', Math.round(pct * 100) + '%');
        var z = sim.zoneAt(sim.player.z); setText('zoneLbl', 'ZONE ' + z.id + ' · ' + z.ar);
        var c = $('conn'); setText('conn', s.connection); c.className = CONN_CLASS[s.connection] || 'wait';
        // العدادات
        var total = s.chaosPoints + s.heroPoints || 1;
        setWidth($('chaosBar'), s.chaosPoints / total); setWidth($('heroBar'), s.heroPoints / total);
        setText('chaosPts', String(Math.round(s.chaosPoints))); setText('heroPts', String(Math.round(s.heroPoints)));
        var likesOn = cfg.sources.likes && s.capabilities.likes !== 'unsupported';
        var side = s.likes.side, next = s.likes.next;
        var likeTxt = !likesOn ? 'التكبيس: متوقف' : next ? ('❤️ ' + s.likes.total.toLocaleString('en') + ' / ' + next.at.toLocaleString('en')) : ('❤️ ' + s.likes.total.toLocaleString('en') + ' (اكتملت)');
        setText('chaosLikeLbl', side === 'chaos' ? likeTxt : ''); setText('heroLikeLbl', side === 'hero' ? likeTxt : '');
        $('chaosLikeBarW').hidden = !(likesOn && side === 'chaos'); $('heroLikeBarW').hidden = !(likesOn && side === 'hero');
        setWidth($('chaosLikeBar'), s.likes.progress); setWidth($('heroLikeBar'), s.likes.progress);
        // المشاركة: تنعرض بس لو المصدر يرسلها فعلاً
        var shareCap = s.capabilities.shares;
        var shareTxt = !cfg.sources.shares ? 'متوقفة' : shareCap === 'unsupported' ? 'غير متاحة' : shareCap === 'unverified' ? 'بانتظار أول حدث (غير مؤكدة)' : (s.shares.total + (s.shares.next ? ' / ' + s.shares.next.at : ''));
        setText('shareLbl', shareTxt);
        $('shareLbl').className = shareCap === 'supported' && cfg.sources.shares ? '' : 'unavail';
        $('shareBarW').style.visibility = shareCap === 'supported' && cfg.sources.shares ? 'visible' : 'hidden';
        setWidth($('shareBar'), s.shares.progress);
        // الصحة والطاقة والدرع
        setWidth($('hpBar').firstChild, s.health / s.maxHealth); setText('hpVal', String(Math.round(s.health)));
        setWidth($('stBar').firstChild, sim.player.stamina / sim.P.STAMINA_MAX); setText('stVal', String(Math.round(sim.player.stamina)));
        setText('shieldPips', s.shield > 0 ? '🛡️'.repeat(s.shield) + ' درع يمتص ' + (s.shield > 1 ? s.shield + ' ضربات' : 'ضربة') : (s.invulnerable && s.phase === 'running' ? '✨ حماية مؤقتة' : ''));
        // القدرات
        var keysB = Object.keys(s.buffs), sig = keysB.map(function (k) { return k + Math.ceil(s.buffs[k].leftMs / 1000); }).join(',');
        if (prevHud.buffs !== sig) {
            prevHud.buffs = sig; var bl = $('buffList'); bl.innerHTML = '';
            keysB.forEach(function (k) { var fx = E.EFFECTS[k]; bl.appendChild(el('span', { class: 'buff ' + fx.team }, [fx.icon + ' ' + fx.ar, el('em', { text: Math.ceil(s.buffs[k].leftMs / 1000) + 'ث' })])); });
            if (!keysB.length) bl.appendChild(el('span', { class: 'buff', text: '—' }));
        }
        setText('queueInfo', s.queue.length ? ('بالطابور: ' + s.queue.length) : '');
        setText('cpVal', sim.player.checkpoint + '/' + (sim.map.checkpoints.length - 1));
        setText('scoreVal', String(s.score));
        var cps = $('progress').querySelectorAll('.cp'); for (var i = 0; i < cps.length; i++) cps[i].classList.toggle('on', +cps[i].getAttribute('data-cp') <= sim.player.checkpoint);
        var nb = sim.player.nearButton; $('prompt').style.display = nb && s.phase === 'running' ? 'block' : 'none'; if (nb) setText('promptTxt', nb.label);
        // شاشة التعليمات والعد التنازلي
        if (s.phase === 'prelobby') setText('lobbyTimer', String(Math.ceil(s.phaseLeftMs / 1000)));
        if (s.phase === 'countdown') { var n = Math.ceil(s.phaseLeftMs / 1000); if (n !== lastCount && n > 0) { lastCount = n; flashCount(String(n)); AU.play('countdown'); } } else lastCount = -1;
    }

    // ================================================================ عرض بديل 2D (لو WebGL ما اشتغل)
    function drawFallback() {
        var cv = $('fallback2d'), g = cv.getContext('2d'); if (!g) return;
        var w = cv.width = innerWidth, h = cv.height = innerHeight;
        g.fillStyle = '#0f172a'; g.fillRect(0, 0, w, h);
        var pl = sim.player, sc = Math.min(w / 26, h / 40), cx = w / 2, cy = h * 0.72;
        function X(x) { return cx - x * sc; } function Y(z) { return cy - (z - pl.z) * sc; }
        sim.map.colliders.forEach(function (c) {
            if (!c.solid) return; var b = sim.bounds(c);
            g.fillStyle = c.kind === 'piston' ? (c.oy < 1 ? '#ef4444' : '#7f1d1d') : c.style === 'ice' ? '#7dd3fc' : c.kind === 'wall' || c.kind === 'door' ? '#94a3b8' : c.kind === 'spawned' ? '#f59e0b' : '#334155';
            g.fillRect(X(b.x1), Y(b.z1), (b.x1 - b.x0) * sc, (b.z1 - b.z0) * sc);
        });
        g.fillStyle = '#f472b6'; g.beginPath(); g.arc(X(pl.x), Y(pl.z), sc * 0.5, 0, 6.3); g.fill();
        g.fillStyle = '#fff'; g.font = '16px sans-serif'; g.fillText('عرض مبسّط (WebGL غير متاح)', 20, h - 20);
    }

    // ================================================================ الحلقة الرئيسية
    var last = performance.now(), hudAcc = 0, fpsAcc = 0, fpsN = 0, fps = 0;
    function loop(now) {
        requestAnimationFrame(loop);
        var dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
        fpsAcc += dt; fpsN++; if (fpsAcc > 1) { fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
        try {
            var cmds = engine.tick();
            for (var i = 0; i < cmds.length; i++) handleCommand(cmds[i]);
            var s = engine.snapshot();
            var running = s.phase === 'running';
            sim.player.frozen = !running;
            if (s.phase !== 'paused') handleSimEvents(sim.step(dt, running ? readInput() : {}, buffsFor(s)));
            if (running) { engine.reportProgress(sim.progress(), sim.player.checkpoint); AU.setIntensity(0.15 + sim.progress() * 0.85); }
            var anim = s.phase === 'result' ? (s.winner === 'hero' ? 'victory' : 'defeat') : (s.phase === 'prelobby' ? 'wave' : null);
            if (scene && s.phase !== 'paused') scene.frame(dt, { anim: anim, invulnerable: s.invulnerable, shield: s.shield, buffs: s.buffs });
            else if (no3d) drawFallback();
            hudAcc += dt; if (hudAcc > 1 / 15) { hudAcc = 0; renderHud(s); if (dashOpen && currentTab === 'log' && Math.random() < 0.2) renderStats(); }
        } catch (e) { AGP.log('chaos-control loop error', e); log('no', 'loop error: ' + e.message); }
    }
    requestAnimationFrame(loop);

    // ================================================================ لوحة الستريمر
    var dashOpen = false, currentTab = 'conn';
    var TABS = [['conn', '📡 البث'], ['round', '🎮 الجولة'], ['gifts', '🎁 الهدايا'], ['effects', '⚙️ التأثيرات والحدود'], ['meters', '❤️ التكبيس والمشاركة'], ['sim', '🧪 المحاكي'], ['log', '📋 السجل'], ['display', '🖥️ العرض والصوت']];
    TABS.forEach(function (t) {
        $('tabs').appendChild(el('button', { 'data-tab': t[0], text: t[1], onclick: function () { currentTab = t[0]; renderPane(); } }));
        $('panes').appendChild(el('div', { class: 'pane', id: 'pane-' + t[0] }));
    });
    function toggleDash(on) {
        dashOpen = on == null ? !dashOpen : on;
        $('dash').classList.toggle('open', dashOpen);
        if (dashOpen) renderPane();
    }
    $('dashClose').onclick = function () { toggleDash(false); };
    $('btnDash').onclick = function () { toggleDash(); };
    $('btnOpenDash').onclick = function () { toggleDash(true); };
    $('btnResultDash').onclick = function () { toggleDash(true); };
    $('btnStart').onclick = startRound;
    $('btnAgain').onclick = startRound;
    $('btnSkipLobby').onclick = function () { engine.skipLobby(); };
    $('btnResume').onclick = function () { engine.resume(); };
    $('btnEndFromPause').onclick = function () { engine.resume(); engine.endRound('ended_by_streamer'); };
    $('btnPauseFloat').onclick = function () { if (engine.phase === 'running') engine.pause(); else if (engine.phase === 'paused') engine.resume(); };

    function updateConfig(mut, silent) {
        var c = engine.getConfig(); mut(c);
        engine.setConfig(c); cfg = engine.getConfig();
        writeJSON(LS_CFG, cfg);
        applyDisplay();
        if (!silent && dashOpen) renderPane();
    }
    function applyDisplay() {
        AU.setVolumes(cfg.audio);
        document.documentElement.style.setProperty('--hud-scale', String(cfg.display.hudScale));
        document.documentElement.style.setProperty('--agp-accent', cfg.display.accent);
        if (scene) { scene.setCharacter(cfg.display.character); scene.setAccent(cfg.display.accent); scene.setCamera({ distance: cfg.display.camDistance, sensitivity: cfg.display.camSensitivity }); }
        sim.setOptions({ speedMul: cfg.round.speedMul, maxStunSec: cfg.round.maxStunSec });
    }
    var lastQuality = cfg.display.quality;

    // ---- عناصر تحكم (صف: العنوان يمين، العنصر يسار)
    function row(label, desc, ctl) { return el('div', { class: 'row' }, [el('div', { class: 'lbl' }, [label, desc ? el('small', { text: desc }) : null]), el('div', { class: 'ctl' }, [].concat(ctl))]); }
    function sw(on, set) { return el('button', { class: 'sw' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(!!on), onclick: function () { set(!on); } }); }
    function numIn(v, min, max, step, set) { var n = el('input', { type: 'number', value: String(v), min: String(min), max: String(max), step: String(step || 1) }); n.addEventListener('change', function () { set(Number(n.value)); }); return n; }
    function sel(options, v, set) { var s = el('select'); options.forEach(function (o) { var op = el('option', { value: o[0], text: o[1] }); if (o[0] === v) op.selected = true; s.appendChild(op); }); s.addEventListener('change', function () { set(s.value); }); return s; }
    function range(v, min, max, step, set) { var r = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(v) }); r.addEventListener('input', function () { set(Number(r.value)); }); return r; }
    function btn(text, cls, fn) { return el('button', { class: 'pill ' + (cls || ''), text: text, onclick: fn }); }
    function effectOptions(filter) { return E.EFFECT_IDS.filter(filter || function () { return true; }).map(function (id) { var f = E.EFFECTS[id]; return [id, f.icon + ' ' + f.ar + (f.team === 'chaos' ? ' (تخريب)' : f.team === 'hero' ? ' (مساعدة)' : '')]; }); }

    function renderPane() {
        Array.prototype.forEach.call($('tabs').children, function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === currentTab); });
        Array.prototype.forEach.call($('panes').children, function (p) { p.classList.toggle('on', p.id === 'pane-' + currentTab); });
        ({ conn: renderConn, round: renderRound, gifts: renderGifts, effects: renderEffects, meters: renderMeters, sim: renderSim, log: renderLog, display: renderDisplay })[currentTab]();
    }

    function renderConn() {
        var p = $('pane-conn'); p.innerHTML = '';
        var s = engine.snapshot();
        p.appendChild(row('حالة الاتصال', 'DEMO MODE / CONNECTING / LIVE CONNECTED / DISCONNECTED / RECONNECTING', el('span', { id: 'connPane', class: 'cap ' + (s.connection === 'LIVE CONNECTED' ? 'supported' : s.connection === 'DEMO MODE' ? 'unverified' : 'unsupported'), text: s.connection })));
        var caps = el('div', { class: 'caps' });
        [['gifts', 'الهدايا'], ['likes', 'التكبيس'], ['shares', 'المشاركة']].forEach(function (k) {
            var v = s.capabilities[k[0]];
            caps.appendChild(el('span', { class: 'cap ' + v, text: k[1] + ': ' + (v === 'supported' ? 'مدعوم' : v === 'unverified' ? 'غير مؤكد' : 'غير متاح') }));
        });
        p.appendChild(row('الأحداث المتاحة من المصدر', 'تنعرض حسب الموصّل الفعلي — ما نخترع أرقام', caps));
        if (!AGP.streamConnector) {
            p.appendChild(el('div', { class: 'help', text: 'هذي نسخة تجربة مستقلة (بدون ملفات المنصة): وضع DEMO والمحاكي يشتغلون كامل. الربط ببث تيك توك من صفحة اللعبة على الموقع.' }));
            return;
        }
        var uname = el('input', { type: 'text', placeholder: 'يوزر تيك توك', value: live.savedUsername() || '', dir: 'ltr', style: 'width:170px' });
        p.appendChild(row('Connect TikTok LIVE', 'يمر عبر موصّل المنصة وبحساب تيك توك الموثّق على حسابك — بدون كلمة مرور أو كوكيز', [uname,
            active === 'tiktok' ? btn('قطع الاتصال', 'red', function () { disconnectLive(); renderPane(); }) : btn('اتصال', 'green', function () { connectLive(uname.value.trim()); renderPane(); })]));
        if (connMessage) p.appendChild(el('div', { class: 'help', style: 'border-color:rgba(248,113,113,.4);color:#fecaca', text: connMessage }));
        p.appendChild(row('وضع التجربة (DEMO)', 'اللعبة كاملة بدون تيك توك — المحاكي يولّد الأحداث', btn(active === 'mock' ? 'مفعّل' : 'رجوع للتجربة', active === 'mock' ? 'on' : '', function () { if (active !== 'mock') disconnectLive(); renderPane(); })));
        p.appendChild(el('h3', { text: 'ما هو حقيقي وما هو تجريبي' }));
        p.appendChild(el('div', { class: 'help' }, [
            el('div', { text: '• الهدايا والتكبيس: تجي من موصّل تيك توك الموجود بالمنصة (backend/platforms/tiktok). يعتمد على مكتبة غير رسمية (tiktok-live-connector)، وممكن تتوقف أو تتغير بأي وقت — اللعبة تكمل بوضع DEMO.' }),
            el('div', { text: '• المشاركة (Shares): الخادم يرسلها للعبة بعد تحديث هذي النسخة؛ تبقى «غير مؤكدة» بلوحتك لين يوصل أول حدث مشاركة حقيقي.' }),
            el('div', { text: '• الاتصال المباشر يحتاج: حساب ستريمر مسجّل دخول + تيك توك موثّق + بث شغّال. الخادم يرفض أي يوزر غير الموثّق على حسابك.' }),
            el('div', { text: '• المحاكي يرسل أحداث بمعرّفات demo-* واضحة، وما تنحسب لها نقاط منصة.' })
        ]));
    }

    function renderRound() {
        var p = $('pane-round'); p.innerHTML = '';
        var ph = engine.phase;
        p.appendChild(row('التحكم بالجولة', 'الحالة: ' + ph, [
            btn('Start', 'green', function () { startRound(); renderPane(); }),
            ph === 'paused' ? btn('Resume', '', function () { engine.resume(); renderPane(); }) : btn('Pause', '', function () { engine.pause(); renderPane(); }),
            btn('End', 'red', function () { engine.endRound('ended_by_streamer'); renderPane(); }),
            btn('Reset', '', function () { clearTimeout(resultTimer); sim.reset(cfg.round.difficulty); engine.resetRound(); AU.music(false); renderPane(); })
        ]));
        p.appendChild(row('الخريطة', 'خريطة واحدة حالياً', sel([['factory', 'THE CHAOS FACTORY — مصنع الفوضى']], 'factory', function () {})));
        p.appendChild(row('مدة الجولة (ثانية)', '30 – 900', numIn(cfg.round.durationSec, 30, 900, 10, function (v) { updateConfig(function (c) { c.round.durationSec = v; }); })));
        p.appendChild(row('شاشة التعليمات قبل الجولة (ثانية)', '0 = تبدأ مباشرة', numIn(cfg.round.lobbySec, 0, 60, 1, function (v) { updateConfig(function (c) { c.round.lobbySec = v; }); })));
        p.appendChild(row('صعوبة الخريطة', 'سرعة المكابس والمطارق والجسور (تنطبق بالجولة الجاية)', sel([['easy', 'سهلة'], ['normal', 'عادية'], ['hard', 'صعبة']], cfg.round.difficulty, function (v) { updateConfig(function (c) { c.round.difficulty = v; }); })));
        p.appendChild(row('صحة الستريمر', '', numIn(cfg.round.maxHealth, 10, 500, 10, function (v) { updateConfig(function (c) { c.round.maxHealth = v; }); })));
        p.appendChild(row('سرعة الشخصية', '0.6 – 1.5', numIn(cfg.round.speedMul, 0.6, 1.5, 0.05, function (v) { updateConfig(function (c) { c.round.speedMul = v; }); })));
        p.appendChild(row('ضرر السقوط', '', numIn(cfg.round.fallDamage, 0, 100, 1, function (v) { updateConfig(function (c) { c.round.fallDamage = v; }); })));
        p.appendChild(row('لما تخلص الصحة', '', sel([['lose', 'خسارة (يفوز Team Chaos)'], ['penalty', 'رجوع لنقطة الحفظ + خصم وقت']], cfg.round.zeroHealth, function (v) { updateConfig(function (c) { c.round.zeroHealth = v; }); })));
        p.appendChild(row('أقصى مدة فقدان تحكم (ثانية)', 'سقف 1.5 — ما فيه Stun Lock', numIn(cfg.round.maxStunSec, 0, 1.5, 0.1, function (v) { updateConfig(function (c) { c.round.maxStunSec = v; }); })));
        p.appendChild(row('جري تلقائي (Auto-run)', 'اختياري — الحركة للأمام بدون W', sw(cfg.round.autoRun, function (v) { updateConfig(function (c) { c.round.autoRun = v; }); })));
        p.appendChild(el('h3', { text: 'Presets' }));
        var presetSel = sel(Object.keys(E.PRESETS).map(function (k) { return [k, E.PRESETS[k].ar + ' — ' + E.PRESETS[k].en]; }), 'balanced', function () {});
        p.appendChild(row('قالب جاهز', 'يغيّر القواعد ويحافظ على ربط الهدايا والعرض', [presetSel, btn('تطبيق', 'on', function () { var c = E.applyPreset(engine.getConfig(), presetSel.value); engine.setConfig(c); cfg = engine.getConfig(); writeJSON(LS_CFG, cfg); applyDisplay(); log('info', 'preset applied: ' + presetSel.value); renderPane(); })]));
        var mine = readJSON(LS_PRESETS, {});
        var nameIn = el('input', { type: 'text', placeholder: 'اسم القالب', style: 'width:140px' });
        p.appendChild(row('حفظ الإعدادات الحالية كقالب', '', [nameIn, btn('حفظ', '', function () { var n = nameIn.value.trim().slice(0, 30); if (!n) return; mine[n] = engine.getConfig(); writeJSON(LS_PRESETS, mine); renderPane(); })]));
        Object.keys(mine).forEach(function (n) {
            p.appendChild(row('📁 ' + n, '', [btn('تحميل', '', function () { engine.setConfig(mine[n]); cfg = engine.getConfig(); writeJSON(LS_CFG, cfg); applyDisplay(); renderPane(); }), btn('حذف', 'red', function () { delete mine[n]; writeJSON(LS_PRESETS, mine); renderPane(); })]));
        });
        p.appendChild(row('إعادة ضبط كل الإعدادات', 'يرجع الافتراضي (مع ربط الهدايا التجريبية)', btn('إعادة ضبط', 'red', function () {
            if (!confirm('ترجع كل الإعدادات للافتراضي؟')) return;
            try { localStorage.removeItem(LS_CFG); } catch (e) { /* */ }
            engine.setConfig(initialConfig()); cfg = engine.getConfig(); applyDisplay(); renderPane();
        })));
    }

    var catalog = null, catalogErr = '';
    function loadCatalog() {
        var A = window.AGPAuth;
        if (!A || typeof A.request !== 'function') { catalogErr = 'قائمة هدايا تيك توك تحتاج تسجيل الدخول بالموقع.'; renderGifts(); return; }
        catalogErr = 'جاري التحميل…'; renderGifts();
        A.request('/api/tiktok/gifts').then(function (r) {
            if (r && r.success && Array.isArray(r.gifts)) { catalog = r.gifts; catalogErr = ''; } else catalogErr = 'ما قدرنا نجيب القائمة (سجّل دخولك بالموقع). تقدر تكتب معرّف الهدية يدوياً.';
            renderGifts();
        }).catch(function () { catalogErr = 'تعذّر الاتصال بالخادم. تقدر تكتب معرّف الهدية يدوياً.'; renderGifts(); });
    }
    function addMapping(id, name, effect) {
        id = String(id || '').trim(); if (!id) return;
        updateConfig(function (c) { c.giftMap = c.giftMap.filter(function (g) { return g.giftId !== id; }); c.giftMap.push({ giftId: id, giftName: name || '', effect: effect, enabled: true }); });
    }
    function renderGifts() {
        var p = $('pane-gifts'); if (!p) return; p.innerHTML = '';
        p.appendChild(row('تفعيل الهدايا', '', sw(cfg.sources.gifts, function (v) { updateConfig(function (c) { c.sources.gifts = v; }); })));
        p.appendChild(el('div', { class: 'help', text: 'كل هدية تنربط بمعرّفها (Gift ID) — مو باسمها. هدية غير مربوطة ما تسوي أي شي. الهدية المتكررة (combo) تنحسب بعدد التكرار بحد أقصى «أقصى تكرار للهدية» و«أقصى تكديس» للتأثير.' }));
        p.appendChild(el('h3', { text: 'ربط الهدايا (Gift Mapping) — ' + cfg.giftMap.length }));
        cfg.giftMap.forEach(function (g, i) {
            var eff = sel(effectOptions(), g.effect, function (v) { updateConfig(function (c) { c.giftMap[i].effect = v; }); });
            p.appendChild(el('div', { class: 'maprow' }, [
                el('div', {}, [el('b', { text: g.giftName || '(بدون اسم)' }), el('small', { text: 'ID ' + g.giftId })]), eff,
                sw(g.enabled, function (v) { updateConfig(function (c) { c.giftMap[i].enabled = v; }); }),
                el('button', { class: 'del', text: '✕', title: 'حذف', onclick: function () { updateConfig(function (c) { c.giftMap.splice(i, 1); }); } })
            ]));
        });
        p.appendChild(el('h3', { text: 'إضافة ربط يدوي' }));
        var idIn = el('input', { type: 'text', placeholder: 'Gift ID', dir: 'ltr', style: 'width:110px' }), nmIn = el('input', { type: 'text', placeholder: 'الاسم (للعرض)', style: 'width:110px' });
        var effSel = sel(effectOptions(function (id) { return !E.EFFECTS[id].meterOnly; }), 'heal', function () {});
        p.appendChild(row('معرّف الهدية', 'اكتب المعرّف كما يوصل من البث', [idIn, nmIn, effSel, btn('إضافة', 'on', function () { addMapping(idIn.value, nmIn.value, effSel.value); })]));
        var disc = engine.discoveredGifts().filter(function (d) { return !cfg.giftMap.some(function (g) { return g.giftId === d.id; }); });
        p.appendChild(el('h3', { text: 'هدايا وصلت بالبث وما هي مربوطة (' + disc.length + ')' }));
        if (!disc.length) p.appendChild(el('div', { class: 'help', text: 'أي هدية توصل وهي غير مربوطة تطلع هنا عشان تربطها بضغطة.' }));
        disc.forEach(function (d) {
            var s2 = sel(effectOptions(function (id) { return !E.EFFECTS[id].meterOnly; }), 'heal', function () {});
            p.appendChild(row((d.name || '?') + ' · ' + (d.diamonds != null ? d.diamonds + '💎' : ''), 'ID ' + d.id + ' — وصلت ' + d.count + ' مرة', [s2, btn('ربط', 'on', function () { addMapping(d.id, d.name, s2.value); })]));
        });
        p.appendChild(el('h3', { text: 'قائمة هدايا تيك توك (من المنصة)' }));
        if (!catalog) p.appendChild(row('تحميل القائمة', catalogErr || 'الاسم والسعر والمعرّف الحقيقي لكل هدية', btn('تحميل', '', loadCatalog)));
        else {
            var filt = el('input', { type: 'text', placeholder: 'بحث…', style: 'width:150px' });
            var listBox = el('div');
            var draw = function () {
                listBox.innerHTML = ''; var q = filt.value.trim().toLowerCase();
                catalog.filter(function (g) { return !q || String(g.name).toLowerCase().indexOf(q) >= 0 || String(g.nameAr || '').indexOf(q) >= 0 || String(g.id) === q; }).slice(0, 60).forEach(function (g) {
                    var s3 = sel(effectOptions(function (id) { return !E.EFFECTS[id].meterOnly; }), 'heal', function () {});
                    listBox.appendChild(row((g.nameAr || g.name) + ' · ' + g.diamonds + '💎', 'ID ' + g.id, [s3, btn('ربط', 'on', function () { addMapping(g.id, g.nameAr || g.name, s3.value); })]));
                });
            };
            filt.addEventListener('input', draw);
            p.appendChild(row('بحث بالقائمة (' + catalog.length + ')', '', filt)); p.appendChild(listBox); draw();
        }
        if (catalogErr && catalog == null) p.appendChild(el('div', { class: 'help', text: catalogErr }));
    }

    function renderEffects() {
        var p = $('pane-effects'); p.innerHTML = '';
        p.appendChild(el('h3', { text: 'حدود الأحداث (Anti-spam)' }));
        p.appendChild(row('أقصى أحداث بالثانية (عام)', '', numIn(cfg.limits.maxEventsPerSec, 1, 50, 1, function (v) { updateConfig(function (c) { c.limits.maxEventsPerSec = v; }); })));
        p.appendChild(row('أقصى أحداث بالثانية لكل مشاهد', '', numIn(cfg.limits.maxPerUserPerSec, 1, 20, 1, function (v) { updateConfig(function (c) { c.limits.maxPerUserPerSec = v; }); })));
        p.appendChild(row('حجم الطابور', 'عند الزحمة يندمج المتشابه ويطلع الأضعف', numIn(cfg.limits.queueMax, 5, 200, 1, function (v) { updateConfig(function (c) { c.limits.queueMax = v; }); })));
        p.appendChild(row('عمر الحدث بالطابور (ثانية)', '', numIn(cfg.limits.queueTtlSec, 2, 60, 1, function (v) { updateConfig(function (c) { c.limits.queueTtlSec = v; }); })));
        p.appendChild(row('أقصى تكرار للهدية الواحدة', 'repeatCount أكبر منه ما ينحسب', numIn(cfg.limits.maxRepeatPerGift, 1, 100, 1, function (v) { updateConfig(function (c) { c.limits.maxRepeatPerGift = v; }); })));
        p.appendChild(row('نافذة منع التكرار (ms)', 'للأحداث بدون معرّف', numIn(cfg.limits.dedupWindowMs, 0, 30000, 100, function (v) { updateConfig(function (c) { c.limits.dedupWindowMs = v; }); })));
        p.appendChild(el('h3', { text: 'إعداد كل تأثير' }));
        var t = el('table', { class: 'fx' });
        t.appendChild(el('tr', {}, ['التأثير', 'مفعّل', 'Cooldown', 'المدة', 'القوة', 'الأولوية', 'Max Stack'].map(function (h) { return el('th', { text: h }); })));
        E.EFFECT_IDS.forEach(function (id) {
            var f = E.EFFECTS[id], s = cfg.effects[id];
            function cell(key, min, max, step) { var n = el('input', { type: 'number', value: String(s[key]), min: String(min), max: String(max), step: String(step) }); n.addEventListener('change', function () { updateConfig(function (c) { c.effects[id][key] = Number(n.value); }, true); }); return el('td', {}, [n]); }
            t.appendChild(el('tr', {}, [el('td', { text: f.icon + ' ' + f.ar }), el('td', {}, [sw(s.enabled, function (v) { updateConfig(function (c) { c.effects[id].enabled = v; }); })]),
                cell('cooldownSec', 0, 120, 0.5), cell('durationSec', 0, 60, 0.5), cell('strength', 0, 200, id === 'speed' || id === 'darkness' || id === 'slowmo' || id === 'lowGravity' ? 0.05 : 1), cell('priority', 1, 9, 1), cell('maxStack', 1, 10, 1)]));
        });
        p.appendChild(t);
        p.appendChild(el('div', { class: 'help', text: 'القوة = الضرر للهجمات (مطرقة/صخرة/نيزك)، مقدار العلاج، نسبة السرعة (0.2 = +20%)، شدة الظلام، معامل التبطيء/الجاذبية، ونصف قطر المغناطيس.' }));
    }

    function tierEditor(list, onChange) {
        var box = el('div');
        list.forEach(function (tier, i) {
            var at = el('input', { type: 'number', value: String(tier.at), min: '1' });
            at.addEventListener('change', function () { list[i].at = Number(at.value); onChange(); });
            var h = sel(effectOptions(function (id) { return E.EFFECTS[id].team !== 'chaos'; }), tier.hero, function (v) { list[i].hero = v; onChange(); });
            var c = sel(effectOptions(function (id) { return E.EFFECTS[id].team !== 'hero'; }), tier.chaos, function (v) { list[i].chaos = v; onChange(); });
            box.appendChild(el('div', { class: 'tierrow' }, [at, h, c, el('button', { class: 'del', text: '✕', onclick: function () { list.splice(i, 1); onChange(); } })]));
        });
        box.appendChild(btn('+ عتبة', '', function () { var lastT = list[list.length - 1]; list.push({ at: lastT ? lastT.at * 2 : 100, hero: 'speed', chaos: 'obstacle' }); onChange(); }));
        return box;
    }
    function renderMeters() {
        var p = $('pane-meters'); p.innerHTML = '';
        var s = engine.snapshot();
        p.appendChild(el('h3', { text: 'التكبيس (Likes / Tap)' }));
        p.appendChild(row('تفعيل التكبيس', 'المصدر: ' + (s.capabilities.likes === 'supported' ? 'مدعوم' : 'غير متاح'), sw(cfg.sources.likes, function (v) { updateConfig(function (c) { c.sources.likes = v; }); })));
        p.appendChild(row('نمط التكبيس', 'ما نستنتج فريق من اللايك وحده', sel([['support', 'Support — يشحن المساعدة'], ['chaos', 'Chaos — يشحن التخريب'], ['vote', 'Community Vote — تختار قبل الجولة'], ['dual', 'Dual — بالتناوب بين الفريقين']], cfg.likes.mode, function (v) { updateConfig(function (c) { c.likes.mode = v; }); })));
        if (cfg.likes.mode === 'vote') p.appendChild(row('اختيار الجولة', '', sel([['hero', 'للمساعدة'], ['chaos', 'للتخريب']], cfg.likes.voteSide, function (v) { updateConfig(function (c) { c.likes.voteSide = v; }); })));
        p.appendChild(row('بعد العتبة', '', sel([['tiers', 'مراحل تراكمية (كل عتبة مرة)'], ['reset', 'الشريط يتصفّر ويخصم الشحن']], cfg.likes.consume, function (v) { updateConfig(function (c) { c.likes.consume = v; }); })));
        p.appendChild(el('div', { class: 'help', text: 'العتبة · تأثير المساعدة · تأثير التخريب — الأرقام تجريبية وقابلة للتعديل، وتعتمد على فرق العدّاد (delta).' }));
        var lt = cfg.likes.tiers.map(function (t) { return Object.assign({}, t); });
        p.appendChild(tierEditor(lt, function () { updateConfig(function (c) { c.likes.tiers = lt; }); }));
        p.appendChild(el('h3', { text: 'المشاركة (Shares)' }));
        p.appendChild(row('تفعيل المشاركة', s.capabilities.shares === 'supported' ? 'المصدر يرسل أحداث مشاركة' : 'المصدر الحالي: غير مؤكد — العداد يبدأ لما يوصل أول حدث حقيقي', sw(cfg.sources.shares, function (v) { updateConfig(function (c) { c.sources.shares = v; }); })));
        p.appendChild(row('المشاركة لأي فريق', '', sel([['hero', 'Team Hero'], ['chaos', 'Team Chaos']], cfg.shares.team, function (v) { updateConfig(function (c) { c.shares.team = v; }); })));
        var st = cfg.shares.tiers.map(function (t) { return Object.assign({}, t); });
        p.appendChild(tierEditor(st, function () { updateConfig(function (c) { c.shares.tiers = st; }); }));
    }

    var autoRate = 2;
    function renderSim() {
        var p = $('pane-sim'); p.innerHTML = '';
        p.appendChild(el('div', { class: 'help', text: 'كل زر هنا يرسل حدث تجريبي يمر بنفس مسار أحداث البث الحقيقية (توحيد → منع تكرار → حدود → طابور → قواعد). الأحداث تنقبل فقط والجولة شغّالة.' }));
        p.appendChild(el('h3', { text: 'هدايا تجريبية (عبر ربط الهدايا)' }));
        var g = el('div', { class: 'grid-btns' });
        AD.DEMO_GIFTS.forEach(function (d) {
            var m = cfg.giftMap.filter(function (x) { return x.giftId === d.giftId; })[0], fx = m && E.EFFECTS[m.effect];
            g.appendChild(el('button', { class: fx ? fx.team : '', onclick: function () { mock.emitGift({ giftId: d.giftId }); } }, [d.giftName + ' (' + d.diamonds + '💎)', el('small', { text: fx ? fx.icon + ' ' + fx.ar : 'غير مربوطة ← تنرفض' })]));
        });
        g.appendChild(el('button', { onclick: function () { mock.emitGift({ giftId: 'demo-2', repeatCount: 5 }); } }, ['Combo ×5', el('small', { text: 'repeatCount = 5' })]));
        p.appendChild(g);
        p.appendChild(el('h3', { text: 'تشغيل كل تأثير مباشرة' }));
        var g2 = el('div', { class: 'grid-btns' });
        E.EFFECT_IDS.forEach(function (id) {
            var f = E.EFFECTS[id];
            g2.appendChild(el('button', { class: f.team, onclick: function () { var r = engine.simulateEffect(id, 1); log(r.accepted ? 'ok' : 'no', '[test] ' + id + ' → ' + r.reason); if (!r.accepted) toast('neutral', '⛔ ' + f.ar, r.reason === 'not_running' ? 'ابدأ الجولة أولاً' : r.reason); } }, [f.icon + ' ' + f.ar, el('small', { text: f.en })]));
        });
        p.appendChild(g2);
        p.appendChild(el('h3', { text: 'تكبيس ومشاركة' }));
        var g3 = el('div', { class: 'grid-btns' });
        [[50, 'تكبيس +50'], [500, 'تكبيس +500'], [1000, 'تكبيس +1000'], [5000, 'تكبيس +5000']].forEach(function (l) { g3.appendChild(el('button', { text: l[1], onclick: function () { mock.emitLikes(l[0]); } })); });
        g3.appendChild(el('button', { text: 'مشاركة +1', onclick: function () { mock.emitShare(); } }));
        g3.appendChild(el('button', { text: 'مشاركة +5', onclick: function () { for (var i = 0; i < 5; i++) mock.emitShare(); } }));
        p.appendChild(g3);
        p.appendChild(el('h3', { text: 'اختبارات الضغط والموثوقية' }));
        var g4 = el('div', { class: 'grid-btns' });
        [[100, 'دفعة 100 حدث'], [500, 'دفعة 500 حدث'], [1000, 'دفعة 1000 حدث']].forEach(function (b) {
            g4.appendChild(el('button', { text: b[1], onclick: function () {
                var t0 = performance.now(), before = engine.snapshot().totals;
                for (var i = 0; i < b[0]; i++) { var r = Math.random(); if (r < 0.55) mock.emitGift({ repeatCount: Math.random() < 0.2 ? 3 : 1 }); else if (r < 0.92) mock.emitLikes(1 + Math.floor(Math.random() * 40)); else mock.emitShare(); }
                var after = engine.snapshot().totals, ms = (performance.now() - t0).toFixed(1);
                log('info', 'burst ' + b[0] + ': ' + ms + 'ms, accepted +' + (after.accepted - before.accepted) + ', rejected +' + (after.rejected - before.rejected));
                toast('neutral', '📦 ' + b[0] + ' حدث بـ ' + ms + 'ms', 'مقبول ' + (after.accepted - before.accepted) + ' · مرفوض ' + (after.rejected - before.rejected));
            } }));
        });
        g4.appendChild(el('button', { onclick: function () { var n = mock.replayLast(5); log('info', 'replayed last ' + n + ' events (expect duplicates rejected)'); } }, ['إعادة إرسال آخر 5', el('small', { text: 'المفروض تنرفض كمكررة' })]));
        g4.appendChild(el('button', { onclick: function () { if (active === 'mock') mock.simulateDrop(); } }, ['محاكاة انقطاع', el('small', { text: 'DISCONNECTED ← RECONNECTING' })]));
        p.appendChild(g4);
        p.appendChild(row('مولّد عشوائي مستمر', 'أحداث بالثانية: ' + autoRate, [range(autoRate, 0.5, 20, 0.5, function (v) { autoRate = v; if (mock.isAuto()) mock.startAuto(v); }), btn(mock.isAuto() ? 'إيقاف' : 'تشغيل', mock.isAuto() ? 'red' : 'green', function () { if (mock.isAuto()) mock.stopAuto(); else mock.startAuto(autoRate); renderPane(); })]));
    }

    function renderStats() {
        var box = $('statsBox'); if (!box) return;
        var s = engine.snapshot();
        box.textContent = 'received ' + s.totals.received + ' · accepted ' + s.totals.accepted + ' · rejected ' + s.totals.rejected + ' · applied ' + s.totals.applied +
            '\ngifts ' + s.totals.gifts + ' · likes ' + s.totals.likes + ' · shares ' + s.totals.shares + ' · queue ' + s.queue.length +
            '\nrejects ' + JSON.stringify(s.rejects) + '\ningest avg ' + s.perf.avgIngestMs.toFixed(3) + 'ms · max ' + s.perf.maxIngestMs + 'ms · fps ' + fps;
    }
    function renderLog() {
        var p = $('pane-log'); p.innerHTML = '';
        p.appendChild(el('h3', { text: 'إحصائيات المحرك' }));
        p.appendChild(el('div', { class: 'log', id: 'statsBox' })); renderStats();
        p.appendChild(el('h3', { text: 'آخر الأحداث (بدون معرّفات حساسة)' }));
        var box = el('div', { class: 'log' });
        logLines.slice().reverse().forEach(function (l) { box.appendChild(el('div', { class: l.cls, text: l.text })); });
        p.appendChild(box);
        p.appendChild(btn('مسح السجل', '', function () { logLines = []; renderLog(); }));
    }

    function renderDisplay() {
        var p = $('pane-display'); p.innerHTML = '';
        p.appendChild(el('h3', { text: 'الشخصية' }));
        p.appendChild(row('الشخصية', 'شخصيات الأنمي الخاصة بالمنصة', sel([['girl', 'بنت'], ['boy', 'ولد']], cfg.display.character, function (v) { updateConfig(function (c) { c.display.character = v; }); })));
        var col = el('input', { type: 'color', value: cfg.display.accent }); col.addEventListener('change', function () { updateConfig(function (c) { c.display.accent = col.value; }); });
        p.appendChild(row('لون التمييز', 'سماعة الرأس والحلقة', col));
        p.appendChild(el('h3', { text: 'الكاميرا والجودة' }));
        p.appendChild(row('بُعد الكاميرا', '', range(cfg.display.camDistance, 0.7, 1.5, 0.05, function (v) { updateConfig(function (c) { c.display.camDistance = v; }, true); })));
        p.appendChild(row('حساسية الكاميرا', 'سرعة اللحاق بالشخصية', range(cfg.display.camSensitivity, 0.3, 2, 0.1, function (v) { updateConfig(function (c) { c.display.camSensitivity = v; }, true); })));
        p.appendChild(row('جودة الرسومات', 'تلقائي = تتكيّف مع قوة جهازك وتنزل/ترفع حسب الـ FPS', sel([['auto', 'تلقائي (مستحسن)'], ['low', 'خفيفة'], ['medium', 'متوسطة'], ['high', 'عالية'], ['ultra', 'فائقة']], cfg.display.quality, function (v) { updateConfig(function (c) { c.display.quality = v; }); if (scene && v !== lastQuality) { lastQuality = v; scene.setQuality(v); } })));
        if (scene) {
            var q = scene.qualityInfo();
            p.appendChild(el('div', { class: 'help', id: 'qualityBox' }, [
                el('div', { text: 'المستوى الحالي: ' + q.label + ' (' + q.level + ' من ' + q.max + ')' + (q.mode === 'auto' ? ' — تلقائي' : ' — مثبّت يدوياً') }),
                el('div', { text: 'الأداء: ' + (q.fps ? q.fps + ' FPS' : 'جاري القياس…') + ' · دقة الرسم ×' + q.pixelRatio.toFixed(2) + ' · الظلال ' + (q.shadows ? q.shadows + 'px' : 'مطفأة') }),
                el('div', { text: 'جهازك: ' + q.reason + (q.gpu ? ' (' + q.gpu.slice(0, 70) + ')' : '') })
            ]));
        }
        p.appendChild(el('h3', { text: 'الواجهة والخصوصية' }));
        p.appendChild(row('إخفاء أسماء المرسلين', 'يظهر «مشاهد» بدل الاسم', sw(cfg.privacy.hideNames, function (v) { updateConfig(function (c) { c.privacy.hideNames = v; }); })));
        p.appendChild(row('حجم الواجهة (HUD)', '', range(cfg.display.hudScale, 0.7, 1.4, 0.05, function (v) { updateConfig(function (c) { c.display.hudScale = v; }, true); })));
        p.appendChild(row('إظهار الواجهة', '', sw(!document.body.classList.contains('hud-off'), function (v) { document.body.classList.toggle('hud-off', !v); renderPane(); })));
        p.appendChild(row('إظهار شريط الأحداث', '', sw(!document.body.classList.contains('feed-off'), function (v) { document.body.classList.toggle('feed-off', !v); renderPane(); })));
        p.appendChild(row('Stream Overlay Mode', 'يخفي الأزرار والمؤشر (للبث النظيف)', sw(document.body.classList.contains('obs'), function (v) { document.body.classList.toggle('obs', v); renderPane(); })));
        p.appendChild(el('h3', { text: 'الصوت' }));
        p.appendChild(row('الموسيقى', '', range(cfg.audio.music, 0, 1, 0.05, function (v) { updateConfig(function (c) { c.audio.music = v; }, true); })));
        p.appendChild(row('المؤثرات', '', range(cfg.audio.sfx, 0, 1, 0.05, function (v) { updateConfig(function (c) { c.audio.sfx = v; }, true); })));
        p.appendChild(row('أصوات الأحداث', '', range(cfg.audio.events, 0, 1, 0.05, function (v) { updateConfig(function (c) { c.audio.events = v; }, true); })));
        p.appendChild(el('h3', { text: 'OBS' }));
        var url = location.origin + location.pathname + '?obs=1';
        p.appendChild(el('div', { class: 'help' }, [
            el('div', { text: '1) الأسهل: العب بكروم بملء الشاشة (F11)، وبـ OBS أضف Window Capture لنافذة كروم بدقة 1920×1080.' }),
            el('div', {}, ['2) أو Browser Source بالرابط: ', el('code', { text: url }), ' بعرض 1920 وارتفاع 1080، وفعّل «Interact» عشان تتحكم بالكيبورد.']),
            el('div', { text: '3) الرابط ?obs=1 يشغّل وضع البث النظيف (بدون أزرار ولا مؤشر). F2 يفتح اللوحة بأي وقت.' }),
            el('div', { text: '4) &hud=clear: لوحات الواجهة بدون خلفيات (أخف على الصورة). &hud=0: بدون واجهة نهائياً.' }),
            el('div', { text: '5) واجهة HUD كمصدر OBS منفصل بخلفية شفافة تحتاج نقل حالة اللعبة عبر الخادم — غير متوفر بهذي النسخة (TODO بالـ README).' })
        ]));
    }

    // ---- وضع البث النظيف من الرابط
    if (OBS) document.body.classList.add('obs');
    if (params.get('hud') === 'clear') document.body.classList.add('hud-clear');
    if (params.get('hud') === '0') document.body.classList.add('hud-off');
    applyDisplay();
    if (params.get('autostart') === '1') setTimeout(startRound, 300);

    // واجهة صغيرة للاختبارات الآلية والتشخيص (بدون أي صلاحيات إضافية)
    CC.app = { engine: engine, sim: sim, mock: mock, live: live, get scene() { return scene; }, startRound: startRound, toggleDash: toggleDash, get fps() { return fps; } };
    AGP.log('Chaos Control ready');
}(window.AymanGamesPlatform));

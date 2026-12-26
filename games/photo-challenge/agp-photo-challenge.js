/**
 * AGP PHOTO CHALLENGE -- "تحدي الصور" (لعبة أصلية داخل المنصة، بنمط
 * games/team-war من ناحية طريقة التحميل فقط). كلمتان مفتاحيتان منفصلتان
 * (وحدة لكل فريق) -- js/agp-game-shell.js يدعم كلمة واحدة بس، فلا اعتماد
 * عليه هنا. الهوية البصرية: قالب "settings-no-box" منقول من روليت القبائل.
 *
 * ⚠️ تبويب "الأفضلية" (showAdvantagePopup، إجابتين صح متتاليتين) مبني
 * لكن غير مربوط بمحرك التحقق من الإجابات بعد -- لا يُستدعى من أي مكان.
 */

window.AymanGamesPlatform = window.AymanGamesPlatform || {};

(function (AGP) {
    'use strict';

    if (!AGP.log) { AGP.log = function () {}; }
    if (!AGP.events) { AGP.events = { emit: function () {}, on: function () { return function () {}; } }; }

    if (!AGP.gameManager || !AGP.player || !AGP.scoreManager || !AGP.timerManager || !AGP.streamConnector) {
        console.error('[AGP Photo Challenge] AGP Core غير محمَّل بعد -- تأكد من ترتيب تحميل الملفات بـ index.html.');
        return;
    }

    var GAME_ID = 'photo-challenge';
    var GAME_NAME = 'تحدي الصور';

    var DURATION_OPTIONS = [
        { value: 60, label: '1 د' },
        { value: 90, label: '1:30 د' },
        { value: 120, label: '2 د' },
        { value: 180, label: '3 د' }
    ];
    var WIN_POINTS_OPTIONS = [15, 20, 25];

    var _screen = 'settings'; // settings | connecting (فوق نفس الشاشة)
    var _rootEl = null;

    var _settings = {
        tiktokUsername: '',
        team1Name: 'الفريق الأول',
        team1Keyword: '',
        team2Name: 'الفريق الثاني',
        team2Keyword: '',
        followersOnly: false,
        lockTeams: false, // «التنقل بين الفرق»: true = اللاعب يثبت بأول فريق دخله
        maxPlayers: null, // فاضي = بدون حد أقصى
        answerDurationSeconds: 90,
        winPoints: 20
    };

    function el(id) { return document.getElementById(id); }
    function escapeAttr(s) { return String(s == null ? '' : s).replace(/"/g, '&quot;'); }
    function escapeHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

    function normalizeArabicText(text) {
        if (typeof text !== 'string') return '';
        return normalizeDigits(text)
            .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
            .replace(/[إأآا]/g, 'ا')
            .replace(/ى/g, 'ي')
            .replace(/ة/g, 'ه')
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
    }

    // يحوّل الأرقام العربية/الفارسية (١٢٣) لأرقام إنجليزية (123) -- عشان
    // بادئة "1-" / "2-" اللي يكتبها مشارك من الشات تنعرف بأي صيغة أرقام.
    function normalizeDigits(text) {
        if (typeof text !== 'string') return '';
        var map = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
                    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9' };
        return text.replace(/[٠-٩۰-۹]/g, function (d) { return map[d]; });
    }

    // مسافة التحرير (Levenshtein) -- لقبول أخطاء إملائية بسيطة/صياغة قريبة.
    function levenshteinDistance(a, b) {
        var m = a.length, n = b.length;
        if (!m) return n;
        if (!n) return m;
        var prev = new Array(n + 1);
        var curr = new Array(n + 1);
        for (var j = 0; j <= n; j++) prev[j] = j;
        for (var i = 1; i <= m; i++) {
            curr[0] = i;
            for (j = 1; j <= n; j++) {
                var cost = a[i - 1] === b[j - 1] ? 0 : 1;
                curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
            }
            var tmp = prev; prev = curr; curr = tmp;
        }
        return prev[n];
    }

    // يقبل تطابق تام، أو قريب جداً (خطأ إملائي/صياغة قريبة) حسب طول
    // الكلمة -- كلمات قصيرة تبقى صارمة عشان نتفادى قبول إجابات غلط.
    function isCloseEnoughMatch(guess, target) {
        if (guess === target) return true;
        var maxLen = Math.max(guess.length, target.length);
        if (maxLen <= 4) return false; // كلمات قصيرة جداً: تطابق تام بس
        var threshold = maxLen <= 6 ? 1 : (maxLen <= 10 ? 2 : 3);
        return levenshteinDistance(guess, target) <= threshold;
    }

    // يتحقق من نص الإجابة مقابل كل صياغات التحدي (تام أول، وبعدين تقريبي).
    function checkAnswerMatch(rawText, challenge) {
        var guess = normalizeArabicText(rawText);
        if (!guess) return false;
        var i;
        for (i = 0; i < challenge.answers.length; i++) {
            if (normalizeArabicText(challenge.answers[i]) === guess) return true;
        }
        for (i = 0; i < challenge.answers.length; i++) {
            if (isCloseEnoughMatch(guess, normalizeArabicText(challenge.answers[i]))) return true;
        }
        return false;
    }

    function injectHeader() {
        if (el('pc-header')) return;
        var header = document.createElement('div');
        header.id = 'pc-header';
        header.innerHTML =
            '<div class="pc-header-icons">' +
                '<button type="button" class="pc-header-icon-btn" id="pc-header-home-btn" title="العودة للمنصة">🏠</button>' +
                '<button type="button" class="pc-header-icon-btn" id="pc-header-info-btn" title="شرح اللعبة">!</button>' +
                '<button type="button" class="pc-header-icon-btn" id="pc-header-settings-btn" title="الإعدادات">⚙️</button>' +
            '</div>' +
            '<div id="pc-header-title">' + escapeHtml(GAME_NAME) + '</div>' +
            '<div style="display:flex;align-items:center;gap:14px;">' +
                '<button type="button" id="pc-header-exit-btn">🚪 خروج من اللعبة</button>' +
                '<div id="pc-header-brand"><img src="../../logo.png" alt="ألعاب أيمن" onerror="this.style.display=\'none\'"></div>' +
            '</div>';
        document.body.appendChild(header);

        el('pc-header-home-btn').addEventListener('click', function () { window.location.href = '../../games.html'; });
        el('pc-header-exit-btn').addEventListener('click', function () {
            if (window.confirm('تبي تخرج من اللعبة؟ أي مباراة شغالة بتنقطع.')) window.location.href = '../../games.html';
        });
        el('pc-header-info-btn').addEventListener('click', function () {
            AGP.log('Photo Challenge: زر الشرح -- الشاشة لسا ما بُنيت.');
        });
        el('pc-header-settings-btn').addEventListener('click', function () {
            AGP.log('Photo Challenge: زر الإعدادات -- إعادة الفتح أثناء المباراة لسا ما بُنيت.');
        });
    }

    function ensureRoot() {
        if (_rootEl) return _rootEl;
        document.body.classList.add('pc-active');
        _rootEl = document.createElement('div');
        _rootEl.id = 'pc-settings';
        document.body.appendChild(_rootEl);
        return _rootEl;
    }

    /**
     * يقرأ الاتصال بالبث اللي اتحقق منه المضيف مرة وحدة بصفحة مكتبة
     * الألعاب (games.html، ودجت "اتصل بالبث") -- عشان شاشة إعدادات هذي
     * اللعبة ما تحتاج حقل يوزر خاص فيها.
     */
    var STREAM_CONNECTION_STORAGE_KEY = 'agp:agp-stream-connection';
    function getSavedStreamConnection() {
        try {
            var raw = window.localStorage.getItem(STREAM_CONNECTION_STORAGE_KEY);
            if (!raw) return null;
            var data = JSON.parse(raw);
            if (!data || typeof data.username !== 'string' || !data.username) return null;
            return data;
        } catch (e) { return null; }
    }

    function connectionBadgeHtml() {
        var saved = getSavedStreamConnection();
        if (saved) {
            return '<div class="pc-conn-badge pc-conn-badge--yes"><span class="pc-conn-dot"></span>' +
                'متصل بالبث <b>@' + escapeHtml(saved.username) + '</b></div>';
        }
        return '<div class="pc-conn-badge pc-conn-badge--no"><span class="pc-conn-dot"></span>' +
            'لم يتم الاتصال بالبث بعد' +
            '<a href="../../games.html" class="pc-conn-link">ابدأ البث ونتصل تلقائياً ↗</a></div>';
    }

    function refreshConnectionBadge() {
        var wrap = el('pc-conn-status-wrap');
        if (!wrap) return;
        wrap.innerHTML = connectionBadgeHtml();
        var connectBtn = el('pc-connect-btn');
        if (connectBtn) connectBtn.disabled = !getSavedStreamConnection();
    }

    window.addEventListener('storage', function (e) {
        if (e.key === STREAM_CONNECTION_STORAGE_KEY) refreshConnectionBadge();
    });

    function renderSettingsScreen() {
        _screen = 'settings';
        var root = ensureRoot();
        root.style.display = 'block';

        var joinPills = [
            { value: false, label: 'الكل' },
            { value: true, label: 'المتابعون فقط' }
        ].map(function (opt) {
            var active = (_settings.followersOnly === opt.value) ? ' pc-pill-active' : '';
            return '<button type="button" class="pc-pill-btn' + active + '" data-key="followersOnly" data-value="' + opt.value + '">' + opt.label + '</button>';
        }).join('');

        var lockPills = [
            { value: false, label: 'مسموح' },
            { value: true, label: 'ممنوع' }
        ].map(function (opt) {
            var active = (_settings.lockTeams === opt.value) ? ' pc-pill-active' : '';
            return '<button type="button" class="pc-pill-btn' + active + '" data-key="lockTeams" data-value="' + opt.value + '">' + opt.label + '</button>';
        }).join('');

        var durationPills = DURATION_OPTIONS.map(function (opt) {
            var active = (_settings.answerDurationSeconds === opt.value) ? ' pc-pill-active' : '';
            return '<button type="button" class="pc-pill-btn' + active + '" data-key="answerDurationSeconds" data-value="' + opt.value + '">' + opt.label + '</button>';
        }).join('');

        var pointsPills = WIN_POINTS_OPTIONS.map(function (v) {
            var active = (_settings.winPoints === v) ? ' pc-pill-active' : '';
            return '<button type="button" class="pc-pill-btn' + active + '" data-key="winPoints" data-value="' + v + '">' + v + '</button>';
        }).join('');

        root.innerHTML =
            '<h2>إعدادات مباراة تحدي الصور</h2>' +

            '<div class="pc-conn-status-wrap" id="pc-conn-status-wrap">' + connectionBadgeHtml() + '</div>' +

            '<div class="pc-field pc-team1">' +
                '<label>اسم الفريق الأول</label>' +
                '<input type="text" id="pc-input-team1Name" value="' + escapeAttr(_settings.team1Name) + '">' +
            '</div>' +
            '<div class="pc-field pc-team1">' +
                '<label>الكلمة المفتاحية للفريق الأول</label>' +
                '<input type="text" id="pc-input-team1Keyword" placeholder="اكتب الكلمة المفتاحية" value="' + escapeAttr(_settings.team1Keyword) + '">' +
            '</div>' +

            '<div class="pc-field pc-team2">' +
                '<label>اسم الفريق الثاني</label>' +
                '<input type="text" id="pc-input-team2Name" value="' + escapeAttr(_settings.team2Name) + '">' +
            '</div>' +
            '<div class="pc-field pc-team2">' +
                '<label>الكلمة المفتاحية للفريق الثاني</label>' +
                '<input type="text" id="pc-input-team2Keyword" placeholder="اكتب الكلمة المفتاحية" value="' + escapeAttr(_settings.team2Keyword) + '">' +
            '</div>' +

            '<div class="pc-row" id="pc-row-followersOnly">' +
                '<div class="pc-pill-group">' + joinPills + '</div>' +
                '<span class="pc-row-label">🔑 مين يقدر يدخل؟</span>' +
            '</div>' +

            '<div class="pc-row" id="pc-row-lockTeams">' +
                '<div class="pc-pill-group">' + lockPills + '</div>' +
                '<span class="pc-row-label">🔒 التنقل بين الفرق</span>' +
            '</div>' +

            '<div class="pc-max-players-field">' +
                '<label>👥 عدد اللاعبين المسموح لهم بالدخول</label>' +
                '<input type="number" id="pc-input-maxPlayers" placeholder="بدون حد" min="1" value="' + (_settings.maxPlayers != null ? _settings.maxPlayers : '') + '">' +
            '</div>' +

            '<div class="pc-row" id="pc-row-duration" style="flex-direction:column;align-items:stretch;">' +
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
                    '<div class="pc-pill-group">' + durationPills + '</div>' +
                    '<span class="pc-row-label">⏱️ مدة الإجابة</span>' +
                '</div>' +
                '<div class="pc-hint">أول 15 ثانية = 3 نقاط · قبل نص الوقت = نقطتان · بعد نص الوقت = نقطة</div>' +
            '</div>' +

            '<div class="pc-row" id="pc-row-winPoints">' +
                '<div class="pc-pill-group">' + pointsPills + '</div>' +
                '<span class="pc-row-label">🏆 نقاط الفوز</span>' +
            '</div>' +

            '<div id="pc-settings-error" class="pc-error-msg" style="display:none;"></div>' +

            '<button type="button" id="pc-connect-btn" class="pc-btn-connect">اتصال بالبث وبدء الإعدادات</button>' +
            '<button type="button" id="pc-back-btn" class="pc-back-btn">🏠 رجوع لمنصة ألعاب أيمن</button>';

        wireSettingsHandlers();
    }

    function wireSettingsHandlers() {
        el('pc-input-team1Name').addEventListener('input', function (e) { _settings.team1Name = e.target.value; });
        el('pc-input-team1Keyword').addEventListener('input', function (e) { _settings.team1Keyword = e.target.value; });
        el('pc-input-team2Name').addEventListener('input', function (e) { _settings.team2Name = e.target.value; });
        el('pc-input-team2Keyword').addEventListener('input', function (e) { _settings.team2Keyword = e.target.value; });
        el('pc-input-maxPlayers').addEventListener('input', function (e) {
            var v = parseInt(e.target.value, 10);
            _settings.maxPlayers = (e.target.value === '' || isNaN(v) || v < 1) ? null : v;
        });

        el('pc-row-followersOnly').addEventListener('click', function (e) {
            var btn = e.target.closest('.pc-pill-btn'); if (!btn) return;
            _settings.followersOnly = (btn.getAttribute('data-value') === 'true');
            renderSettingsScreen();
        });
        el('pc-row-lockTeams').addEventListener('click', function (e) {
            var btn = e.target.closest('.pc-pill-btn'); if (!btn) return;
            _settings.lockTeams = (btn.getAttribute('data-value') === 'true');
            renderSettingsScreen();
        });
        el('pc-row-duration').addEventListener('click', function (e) {
            var btn = e.target.closest('.pc-pill-btn'); if (!btn) return;
            _settings.answerDurationSeconds = parseInt(btn.getAttribute('data-value'), 10);
            renderSettingsScreen();
        });
        el('pc-row-winPoints').addEventListener('click', function (e) {
            var btn = e.target.closest('.pc-pill-btn'); if (!btn) return;
            _settings.winPoints = parseInt(btn.getAttribute('data-value'), 10);
            renderSettingsScreen();
        });

        el('pc-back-btn').addEventListener('click', function () { window.location.href = '../../games.html'; });
        el('pc-connect-btn').addEventListener('click', handleConnectClick);
        refreshConnectionBadge();
    }

    function showSettingsError(msg) {
        var errEl = el('pc-settings-error');
        if (!errEl) return;
        errEl.textContent = msg;
        errEl.style.display = 'block';
    }

    var _sharedPrefs = window.AGPSharedPrefs ?
        window.AGPSharedPrefs.bind({ team1Name: 'team1Name', team1Keyword: 'team1Keyword', team2Name: 'team2Name', team2Keyword: 'team2Keyword' }) : null;

    function handleConnectClick() {
        var saved = getSavedStreamConnection();
        var kw1 = normalizeArabicText(_settings.team1Keyword);
        var kw2 = normalizeArabicText(_settings.team2Keyword);

        if (!saved) return showSettingsError('لازم تكون في بث مباشر على حساب تيك توك المربوط بحسابك — نتصل تلقائياً أول ما تبدأ البث.');
        if (!kw1 || !kw2) return showSettingsError('لازم تحدد كلمة مفتاحية لكل فريق.');
        if (kw1 === kw2) return showSettingsError('الكلمتان المفتاحيتان لازم تكونان مختلفتين عن بعض.');

        _settings.tiktokUsername = saved.username;
        if (_sharedPrefs) _sharedPrefs.save(_settings);
        AGP.streamConnector.connect('tiktok', { username: saved.username });
    }

    var TEAM1 = 'team1';
    var TEAM2 = 'team2';

    var _lobbyEl = null;
    var _registrationOpen = false;
    var _commentUnsub = null;

    function ensureLobbyEl() {
        if (_lobbyEl) return _lobbyEl;
        _lobbyEl = document.createElement('div');
        _lobbyEl.id = 'pc-lobby';
        document.body.appendChild(_lobbyEl);
        return _lobbyEl;
    }

    function getTeamPlayers(team) {
        return AGP.player.getAllPlayers().filter(function (p) { return p.team === team; });
    }

    function findPlayerById(id) {
        var players = AGP.player.getAllPlayers();
        for (var i = 0; i < players.length; i++) {
            if (players[i].id === id) return players[i];
        }
        return null;
    }

    // بطاقة اللاعب المشتركة (agp-player-card.js) -- نفس حجم بطاقات خلية الحروف
    // (لوبي-قياسي-v1)، مع الإطار (showFrame:true) بنفس قاعدة المنصة باللوبي.
    function playerCardHtml(p) {
        if (AGP.playerCard) {
            return AGP.playerCard.renderHtml(p, { showFrame: true, basePath: '../../', outClass: 'pc-pcard-wrap' });
        }
        var avatar = p.avatarUrl ? escapeAttr(p.avatarUrl) : '';
        return '<span class="pc-pcard-wrap">' + (avatar ? '<img src="' + avatar + '">' : '') + escapeHtml(p.name || p.id) + '</span>';
    }

    function lobbyCardHtml(p) {
        return '<div class="pc-lobby-card-wrap">' +
            '<button type="button" class="pc-lobby-remove-x" data-id="' + escapeAttr(p.id) + '" title="حذف اللاعب">✕</button>' +
            playerCardHtml(p) +
        '</div>';
    }

    function wireLobbyRemoveButtons(container) {
        if (!container) return;
        container.querySelectorAll('.pc-lobby-remove-x').forEach(function (btn) {
            btn.addEventListener('click', function () {
                AGP.player.removePlayer(btn.getAttribute('data-id'));
                renderLobbyPlayerGrids();
            });
        });
    }

    // Framed lobby cards, shown whole in the 217x57 slot (same approach as
    // Elimination Roulette's lobby): the shared renderer crops tall frame
    // artwork to its fixed card height, so each framed card is re-expanded
    // to its frame image's full opaque height (measured once per image)
    // and zoomed to fit 217px wide, at most 75px tall.
    var _pcFrameBoundsCache = {};

    function getFrameOpaqueRows(src) {
        if (_pcFrameBoundsCache[src]) return _pcFrameBoundsCache[src];
        _pcFrameBoundsCache[src] = new Promise(function (resolve) {
            var img = new Image();
            img.onload = function () {
                try {
                    var w = Math.min(img.naturalWidth, 300);
                    var h = Math.max(1, Math.round(img.naturalHeight * w / img.naturalWidth));
                    var c = document.createElement('canvas');
                    c.width = w; c.height = h;
                    var ctx = c.getContext('2d');
                    ctx.drawImage(img, 0, 0, w, h);
                    var data = ctx.getImageData(0, 0, w, h).data;
                    var top = -1, bottom = -1;
                    for (var y = 0; y < h && top < 0; y++) {
                        for (var x = 0; x < w; x++) { if (data[(y * w + x) * 4 + 3] > 16) { top = y; break; } }
                    }
                    for (var y2 = h - 1; y2 >= 0 && bottom < 0; y2--) {
                        for (var x2 = 0; x2 < w; x2++) { if (data[(y2 * w + x2) * 4 + 3] > 16) { bottom = y2 + 1; break; } }
                    }
                    resolve(top < 0 ? null : { top: top / h, bottom: bottom / h });
                } catch (e) { resolve(null); }
            };
            img.onerror = function () { resolve(null); };
            img.src = src;
        });
        return _pcFrameBoundsCache[src];
    }

    function fitLobbyFramedCards(container) {
        if (!container) return;
        container.querySelectorAll('.agp-pcard-tpl:not([data-pc-fit])').forEach(function (card) {
            var frameEl = card.querySelector('.agp-pcard-tpl-frame-img');
            var m = frameEl && /url\(["']?(.*?)["']?\)/.exec(frameEl.style.backgroundImage);
            if (!m) return;
            card.setAttribute('data-pc-fit', 'pending');
            getFrameOpaqueRows(m[1]).then(function (rows) {
                if (!rows || !card.isConnected) return;
                var frameTop = parseFloat(frameEl.style.top) || 0;
                var frameH = parseFloat(frameEl.style.height) || 0;
                var bandTop = frameTop + rows.top * frameH;
                var bandBottom = frameTop + rows.bottom * frameH;
                var children = card.querySelectorAll('.agp-pcard-tpl-avatar,.agp-pcard-tpl-name,.agp-pcard-tpl-frame-img');
                Array.prototype.forEach.call(children, function (child) {
                    if (child === frameEl) return;
                    var t = parseFloat(child.style.top) || 0;
                    var ch = parseFloat(child.style.height) || 0;
                    if (t < bandTop) bandTop = t;
                    if (t + ch > bandBottom) bandBottom = t + ch;
                });
                Array.prototype.forEach.call(children, function (child) {
                    child.style.top = ((parseFloat(child.style.top) || 0) - bandTop) + 'px';
                });
                var fullH = bandBottom - bandTop;
                var cardW = parseFloat(card.style.width) || 298;
                card.style.height = fullH + 'px';
                card.style.zoom = String(Math.min(217 / cardW, 75 / fullH));
                card.setAttribute('data-pc-fit', '1');
            });
        });
    }

    function renderLobbyPlayerGrids() {
        var grid1 = el('pc-lobby-grid-team1');
        var grid2 = el('pc-lobby-grid-team2');
        if (!grid1 || !grid2) return;

        var players1 = getTeamPlayers(TEAM1);
        var players2 = getTeamPlayers(TEAM2);

        el('pc-lobby-count-team1').textContent = String(players1.length);
        el('pc-lobby-count-team2').textContent = String(players2.length);

        grid1.innerHTML = players1.map(lobbyCardHtml).join('');
        grid2.innerHTML = players2.map(lobbyCardHtml).join('');
        if (AGP.playerCard) { AGP.playerCard.fitAllNames(grid1); AGP.playerCard.fitAllNames(grid2); }
        fitLobbyFramedCards(grid1);
        fitLobbyFramedCards(grid2);
        wireLobbyRemoveButtons(grid1);
        wireLobbyRemoveButtons(grid2);

        el('pc-start-round-btn').disabled = !(players1.length && players2.length);
        syncTeamLobby();
    }

    // ---- لوبي الفريقين وفوز الفريق الموحّدين (js/agp-screens.js) فوق شاشات اللعبة؛ المنطق كله على أزرارها القديمة ----
    var TEAM_HEX = { team1: '#80d4ff', team2: '#ff4dff' };   // نفس --pc-team1/--pc-team2 بـstyle.css
    var _TL = null, _TW = null, _TWPTS = null, _tlKey = '';
    function syncTeamLobby() {
        var SC = window.AGPScreens; if (!SC) return;
        var on = _screen === 'lobby' && _lobbyEl && _lobbyEl.style.display !== 'none';
        var teams = [{ name: _settings.team1Name, keyword: _settings.team1Keyword, color: TEAM_HEX.team1, max: '∞' },
                     { name: _settings.team2Name, keyword: _settings.team2Keyword, color: TEAM_HEX.team2, max: '∞' }];
        if (!_TL) {
            if (!on) return;
            _TL = SC.mountTeamLobby({ teams: teams, startLabel: 'الدخول للمباراة',
                onStart: function () { var b = el('pc-start-round-btn'); if (b && !b.disabled) b.click(); },
                onKick: function (id) { AGP.player.removePlayer(id); renderLobbyPlayerGrids(); },
                onExit: function () { SC.askExit('ترجع لمكتبة الألعاب؟', function () { el('pc-lobby-back-library-btn').click(); }); } });
            _TL.root.style.zIndex = '9000';
        }
        _TL.show(!!on); if (!on) { _tlKey = ''; return; }
        teams.forEach(function (t, k) { _TL.setTeam(k, t); });
        var rosters = [TEAM1, TEAM2].map(function (t) { return getTeamPlayers(t).map(function (p) { return { id: p.id, name: p.name || p.id, avatar: p.avatarUrl || null, frame: p.frame && p.frame.imageFilename ? p.frame : null }; }); });
        var key = JSON.stringify(rosters) + JSON.stringify(teams);
        if (key !== _tlKey) { _tlKey = key; _TL.render(rosters); }
        _TL.setStart(!el('pc-start-round-btn').disabled);
    }
    if (window.AGPScreens) AGPScreens.watchPoints(function (v) { _TWPTS = v; if (_TW && _TW.isOpen()) _TW.setPoints(v); });

    function wireCommentListenerForJoining() {
        if (_commentUnsub) return;
        _commentUnsub = AGP.events.on('stream:commentReceived', function (payload) {
            if (!_registrationOpen || !payload || typeof payload.text !== 'string' || !payload.id) return;

            // فلترة "متابعين فقط" محلياً هنا -- الفلتر المشترك
            // (agp-tiktok-adapter.js) يقرأ فقط من AGP.gameShell.getSettings(),
            // وهذي اللعبة غير معتمدة على الشِل المشترك فيتجاهلها.
            if (_settings.followersOnly && !payload.isFollower) return;

            var text = normalizeArabicText(payload.text);
            var kw1 = normalizeArabicText(_settings.team1Keyword);
            var kw2 = normalizeArabicText(_settings.team2Keyword);
            var team = null;
            if (text === kw1) team = TEAM1;
            else if (text === kw2) team = TEAM2;
            if (!team) return;

            var existing = findPlayerById(payload.id);
            if (existing && existing.team === team) return; // منضم بنفس الفريق أصلاً
            if (existing && _settings.lockTeams) return; // «التنقل بين الفرق: ممنوع» -- يثبت بأول فريق دخله

            // لو منضم بفريق ثاني، يتحوّل بحرية للفريق الجديد (قبل بدء الجولة فقط)
            if (existing) AGP.player.removePlayer(payload.id);

            AGP.player.addPlayer({ id: payload.id, name: payload.name || payload.id, avatarUrl: payload.avatarUrl || null, frame: payload.frame || null, winCard: payload.winCard || null, team: team });
        });
    }

    function renderLobbyScreen() {
        _screen = 'lobby';
        _registrationOpen = true;
        if (_rootEl) _rootEl.style.display = 'none';
        if (AGP.lobby && typeof AGP.lobby.open === 'function') AGP.lobby.open();
        wireCommentListenerForJoining();

        var root = ensureLobbyEl();
        root.style.display = 'block';
        // Team-games lobby layout (design shared by the platform's
        // two-team games): title line + divider, then one panel per team
        // (team 1 on the right, team 2 on the left) — above each panel the
        // team name, its join keyword in the team color and a player-count
        // capsule; inside, two columns of the standard 217x57 lobby cards.
        // Bottom: the green start button and a "back to games library" link.
        root.innerHTML =
            '<h2 class="pc-lobby-title">لوبي الدخول للعبة "' + escapeHtml(GAME_NAME) + '"</h2>' +
            '<div class="pc-lobby-divider"></div>' +

            '<div class="pc-lobby-panels">' +
                '<div class="pc-lobby-team pc-team1">' +
                    '<div class="pc-lobby-team-header">' +
                        '<div class="pc-lobby-team-label">' +
                            '<span class="pc-lobby-team-name">' + escapeHtml(_settings.team1Name) + '</span>' +
                            '<span class="pc-lobby-team-keyword">' + escapeHtml(_settings.team1Keyword) + '</span>' +
                        '</div>' +
                        '<div class="pc-lobby-count" id="pc-lobby-count-team1"></div>' +
                    '</div>' +
                    '<div class="pc-lobby-box"><div class="pc-lobby-grid" id="pc-lobby-grid-team1"></div></div>' +
                '</div>' +

                '<div class="pc-lobby-team pc-team2">' +
                    '<div class="pc-lobby-team-header">' +
                        '<div class="pc-lobby-team-label">' +
                            '<span class="pc-lobby-team-name">' + escapeHtml(_settings.team2Name) + '</span>' +
                            '<span class="pc-lobby-team-keyword">' + escapeHtml(_settings.team2Keyword) + '</span>' +
                        '</div>' +
                        '<div class="pc-lobby-count" id="pc-lobby-count-team2"></div>' +
                    '</div>' +
                    '<div class="pc-lobby-box"><div class="pc-lobby-grid" id="pc-lobby-grid-team2"></div></div>' +
                '</div>' +
            '</div>' +

            '<div class="pc-lobby-actions">' +
                '<button type="button" id="pc-start-round-btn" class="pc-lobby-btn-start" disabled>الدخول للمباراة</button>' +
                '<button type="button" id="pc-lobby-back-library-btn" class="pc-lobby-link-library">' +
                    '<span class="pc-lobby-link-arrow">→</span>العودة لمكتبة الالعاب</button>' +
            '</div>';

        el('pc-lobby-back-library-btn').addEventListener('click', function () { window.location.href = '../../games.html'; });
        el('pc-start-round-btn').addEventListener('click', function () {
            _registrationOpen = false;
            _roundStarted = true;
            _matchStartedAt = Date.now();
            renderMatchScreen();
        });

        renderLobbyPlayerGrids();
    }

    var SCORE_KEY_TEAM1 = 'photo-challenge:team1';
    var SCORE_KEY_TEAM2 = 'photo-challenge:team2';

    var _matchEl = null;
    var _answerInterval = null;
    var _answerRemaining = 0;

    var _challengeBank = [];
    var _challengeQueue = [];
    var _currentChallenge = null;

    function loadChallengeBank() {
        fetch('answers-bank.json', { cache: 'no-store' })
            .then(function (res) { return res.ok ? res.json() : null; })
            .then(function (data) {
                _challengeBank = (data && Array.isArray(data.challenges)) ? data.challenges.filter(function (c) { return c.imageFile && c.answers && c.answers[0]; }) : [];
            })
            .catch(function () { _challengeBank = []; });
    }

    function shuffleArray(arr) {
        var a = arr.slice();
        for (var i = a.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
        }
        return a;
    }

    // يرجع الصورة الجاية بدون تكرار؛ لو خلصت كل الصور يعيد خلط البنك
    // كامل من جديد ويبدأ دور جديد.
    function pickNextChallenge() {
        if (!_challengeBank.length) return null;
        if (!_challengeQueue.length) _challengeQueue = shuffleArray(_challengeBank);
        return _challengeQueue.pop();
    }

    function ensureMatchEl() {
        if (_matchEl) return _matchEl;
        _matchEl = document.createElement('div');
        _matchEl.id = 'pc-match';
        document.body.appendChild(_matchEl);
        return _matchEl;
    }

    function sidePlayerChipHtml(p, team) {
        var avatarStyle = p.avatarUrl ? ' style="background-image:url(\'' + escapeAttr(p.avatarUrl) + '\')"' : '';
        return '<div class="pc-side-player-chip ' + team + '" data-player-id="' + escapeAttr(p.id) + '">' +
            '<div class="pc-side-player-avatar"' + avatarStyle + '></div>' +
            '<span class="pc-side-player-name">' + escapeHtml(p.name || p.id) + '</span>' +
        '</div>';
    }

    function sidePanelHtml(team, teamName) {
        var players = getTeamPlayers(team);
        var score = AGP.scoreManager.getScore(team === TEAM1 ? SCORE_KEY_TEAM1 : SCORE_KEY_TEAM2);
        return '<div class="pc-side-panel ' + team + '">' +
            '<div class="pc-side-team-header ' + team + '">' +
                '<div class="pc-side-team-name">' + escapeHtml(teamName) + '</div>' +
                '<div class="pc-side-team-score" id="pc-side-score-' + team + '">' + score + '</div>' +
            '</div>' +
            '<div class="pc-side-player-list" id="pc-side-players-' + team + '">' +
                players.map(function (p) { return sidePlayerChipHtml(p, team); }).join('') +
            '</div>' +
        '</div>';
    }

    function formatAnswerTime(totalSeconds) {
        var m = Math.floor(totalSeconds / 60);
        var s = totalSeconds % 60;
        return m + ':' + (s < 10 ? '0' : '') + s;
    }

    function startAnswerTimer() {
        _answerRemaining = _settings.answerDurationSeconds;
        var timerEl = el('pc-answer-timer');
        var valEl = el('pc-answer-timer-val');
        timerEl.style.display = 'flex';
        valEl.textContent = formatAnswerTime(_answerRemaining);
        if (_answerInterval) clearInterval(_answerInterval);
        _answerInterval = setInterval(function () {
            _answerRemaining -= 1;
            if (_answerRemaining <= 15) timerEl.classList.add('pc-low');
            if (_answerRemaining <= 0) {
                clearInterval(_answerInterval);
                _answerInterval = null;
                _answerRemaining = 0;
                _activeSilence = null; // انتهى الوقت -- الإسكات ينتهي مع الجولة
                valEl.textContent = formatAnswerTime(_answerRemaining);
                showTimeoutPopup();
                return;
            }
            valEl.textContent = formatAnswerTime(_answerRemaining);
        }, 1000);
    }

    function stopAnswerTimer() {
        if (_answerInterval) { clearInterval(_answerInterval); _answerInterval = null; }
        var timerEl = el('pc-answer-timer');
        if (timerEl) { timerEl.style.display = 'none'; timerEl.classList.remove('pc-low'); }
        _activeSilence = null; // انتهت الجولة -- الإسكات ينتهي معها
    }

    function ensureTimeoutPopup() {
        if (!el('pc-timeout-dim')) {
            var dim = document.createElement('div');
            dim.id = 'pc-timeout-dim';
            document.body.appendChild(dim);
        }
        if (!el('pc-timeout-popup')) {
            var popup = document.createElement('div');
            popup.id = 'pc-timeout-popup';
            document.body.appendChild(popup);
        }
        return el('pc-timeout-popup');
    }

    function showTimeoutPopup() {
        var popup = ensureTimeoutPopup();
        var answerText = _currentChallenge ? _currentChallenge.answers[0] : '';
        el('pc-timeout-dim').style.display = 'flex';
        popup.style.display = 'block';
        popup.innerHTML =
            '<div class="pc-timeout-icon">⏰</div>' +
            '<h3>انتهى الوقت!</h3>' +
            '<p>جاري الانتقال للصورة التالية...</p>' +
            (answerText
                ? '<div class="pc-timeout-answer-row">الإجابة الصحيحة: <span class="pc-timeout-answer-blur" id="pc-timeout-answer-blur">' + escapeHtml(answerText) + '</span></div>' +
                  '<div class="pc-timeout-answer-hint">الإجابة مخفية عشان ما ينحرق السؤال</div>'
                : '') +
            '<button type="button" class="pc-btn-timeout-next" id="pc-timeout-next-btn">⏭ الجولة التالية</button>';
        if (answerText) {
            el('pc-timeout-answer-blur').addEventListener('click', function () { this.classList.toggle('pc-revealed'); });
        }
        el('pc-timeout-next-btn').addEventListener('click', function () {
            hideTimeoutPopup();
            handleShowImageAndStart();
        });
    }

    function hideTimeoutPopup() {
        if (el('pc-timeout-dim')) el('pc-timeout-dim').style.display = 'none';
        if (el('pc-timeout-popup')) el('pc-timeout-popup').style.display = 'none';
    }

    function addAnswerTime(seconds) {
        if (_answerInterval == null) return; // الجولة مو نشطة
        _answerRemaining += seconds;
        var valEl = el('pc-answer-timer-val');
        var timerEl = el('pc-answer-timer');
        if (_answerRemaining > 15) timerEl.classList.remove('pc-low');
        valEl.textContent = formatAnswerTime(_answerRemaining);
    }

    function showMatchRoundButtons() {
        var row = el('pc-match-btn-row');
        row.innerHTML =
            '<span class="pc-timer-label">⏱️ زيادة الوقت</span>' +
            '<button type="button" class="pc-btn-add-time" data-add="10">10 ث</button>' +
            '<button type="button" class="pc-btn-add-time" data-add="20">20 ث</button>' +
            '<button type="button" class="pc-btn-add-time" data-add="30">30 ث</button>' +
            '<button type="button" class="pc-btn-end-round" id="pc-end-round-btn">إنهاء الجولة دون احتساب نقاط</button>';

        row.querySelectorAll('.pc-btn-add-time').forEach(function (btn) {
            btn.addEventListener('click', function () { addAnswerTime(parseInt(btn.getAttribute('data-add'), 10)); });
        });
        el('pc-end-round-btn').addEventListener('click', function () {
            stopAnswerTimer();
            handleShowImageAndStart();
        });
    }

    function handleShowImageAndStart() {
        var overlay = el('pc-countdown-overlay');
        var numEl = el('pc-countdown-num');
        var stageInner = el('pc-stage-inner');
        var stageBox = stageInner.closest('.pc-stage-box');

        // تصفير التبويب من حالة "إجابة صحيحة" لو راجعين من جولة سابقة
        stageBox.classList.remove('pc-result-mode');
        stageInner.classList.remove('pc-has-real-image');
        stageInner.style.backgroundImage = '';
        el('pc-result-panel').style.display = 'none';
        el('pc-stage-image-label').style.display = '';
        var watermarkEl = document.querySelector('#pc-stage-inner .pc-stage-watermark');
        if (watermarkEl) watermarkEl.style.display = '';
        document.querySelectorAll('.pc-side-player-chip.pc-correct').forEach(function (chip) { chip.classList.remove('pc-correct'); });
        setChallengeHint('');

        _currentChallenge = pickNextChallenge();

        overlay.style.display = 'flex';
        var count = 3;
        numEl.textContent = count;

        var interval = setInterval(function () {
            count -= 1;
            if (count <= 0) {
                clearInterval(interval);
                overlay.style.display = 'none';
                stageInner.classList.add('pc-has-image');

                if (_currentChallenge) {
                    stageInner.classList.add('pc-has-real-image');
                    stageInner.style.backgroundImage = "url('challenge-images/" + encodeURIComponent(_currentChallenge.imageFile) + "')";
                    // Optional per-question hint from the question bank
                    // (admin-answers.html → "hint"), shown over its image.
                    setChallengeHint(_currentChallenge.hint);
                } else {
                    el('pc-stage-image-label').textContent = '⚠️ ما فيه صور مضافة ببنك التحدي بعد';
                }

                showMatchRoundButtons();
                startAnswerTimer();

                // الإسكات "للجولة الجاية" يصير سارياً الآن بالضبط، وينتهي
                // تلقائياً معها (بالوقت أو بزر الإنهاء).
                if (_pendingSilence) {
                    _activeSilence = { playerId: _pendingSilence.playerId, playerName: _pendingSilence.playerName, bonusTeam: _pendingSilence.bonusTeam, penalized: false };
                    _pendingSilence = null;
                }
                return;
            }
            numEl.textContent = count;
        }, 800);
    }

    function setChallengeHint(text) {
        var hintEl = el('pc-challenge-hint');
        if (!hintEl) return;
        var t = (text || '').trim();
        hintEl.innerHTML = t ? '<span class="pc-challenge-hint-icon">💡</span><span>' + escapeHtml(t) + '</span>' : '';
        hintEl.style.display = t ? 'flex' : 'none';
    }

    function showScoreFloat(team, amount) {
        var scoreEl = el('pc-side-score-' + team);
        if (!scoreEl) return;
        var floatEl = document.createElement('span');
        floatEl.className = 'pc-score-float';
        floatEl.textContent = '+' + amount;
        scoreEl.appendChild(floatEl);
        setTimeout(function () { floatEl.remove(); }, 1600);
    }

    // ظهور "الإجابة الصحيحة". isGuest=true لمشارك من الشات كتب بادئة
    // الرقم (1-/2-) بدون ما يكون منضم أصلاً كلاعب -- يستخدم اسمه/صورته
    // الحقيقية من التعليق، وما يلمس قائمة لاعبي الفريق ولا نقاطه الشخصية.
    function revealCorrectAnswer(playerId, playerTeam, answerText, pointsAwarded, isGuest, guestName, guestAvatarUrl) {
        stopAnswerTimer();

        var player = isGuest ? null : findPlayerById(playerId);
        var playerName = isGuest ? guestName : (player ? (player.name || player.id) : playerId);
        var avatarUrl = isGuest ? guestAvatarUrl : (player ? player.avatarUrl : null);
        var teamName = (playerTeam === TEAM1) ? _settings.team1Name : _settings.team2Name;
        var timeLabel = pointsAwarded >= 3 ? 'جاوب بأول 15 ثانية' : (pointsAwarded === 2 ? 'جاوب قبل نص الوقت' : 'جاوب بعد نص الوقت');

        var stageInner = el('pc-stage-inner');
        var stageBox = stageInner.closest('.pc-stage-box');
        stageBox.classList.add('pc-result-mode');
        el('pc-stage-image-label').style.display = 'none';
        var watermarkEl = document.querySelector('#pc-stage-inner .pc-stage-watermark');
        if (watermarkEl) watermarkEl.style.display = 'none';

        // نوع "تخمين شخصية" -- الصورة المقصوصة تتبدّل للصورة الكاملة
        // لحظة الكشف عن الإجابة الصحيحة.
        if (_currentChallenge && _currentChallenge.type === 'reveal' && _currentChallenge.revealImageFile) {
            stageInner.style.backgroundImage = "url('challenge-images/" + encodeURIComponent(_currentChallenge.revealImageFile) + "')";
        }

        var avatarStyle = avatarUrl ? ' style="background-image:url(\'' + escapeAttr(avatarUrl) + '\')"' : '';
        var panel = el('pc-result-panel');
        panel.innerHTML =
            '<div class="pc-result-check">✅</div>' +
            '<div class="pc-result-title">إجابة صحيحة!</div>' +
            (isGuest ? '<div class="pc-guest-badge">🎙️ مشارك من الشات (مو منضم للفريق)</div>' : '') +
            '<div class="pc-result-player-row">' +
                '<div class="pc-result-avatar"' + avatarStyle + '></div>' +
                '<div>' +
                    '<div class="pc-result-player-name">' + escapeHtml(playerName) + '</div>' +
                    '<span class="pc-result-team-badge ' + playerTeam + '">' + escapeHtml(teamName) + '</span>' +
                '</div>' +
            '</div>' +
            '<div class="pc-result-answer-row">الإجابة الصحيحة: <b>' + escapeHtml(answerText) + '</b></div>' +
            // Optional "how the answer works" note from the question bank
            // (admin-answers.html → "explanation").
            (_currentChallenge && _currentChallenge.explanation && String(_currentChallenge.explanation).trim()
                ? '<div class="pc-result-explanation"><span class="pc-result-explanation-title">📝 توضيح الإجابة</span>' +
                  escapeHtml(String(_currentChallenge.explanation).trim()) + '</div>'
                : '') +
            '<div class="pc-result-points">+' + pointsAwarded + ' نقاط</div>' +
            '<div class="pc-result-points-sub">' + timeLabel + '</div>';
        panel.style.display = 'flex';

        if (!isGuest) {
            var chip = document.querySelector('.pc-side-player-chip[data-player-id="' + playerId + '"]');
            if (chip) chip.classList.add('pc-correct');
        }

        // The winning answer keeps its answer tab on screen first: while
        // _holdWinnerForAnswerTab is set, checkForWinner() only remembers
        // the winning team, and the winner screen opens when the host
        // closes the answer tab (the "عرض الفائز" button below).
        _holdWinnerForAnswerTab = true;
        var key = (playerTeam === TEAM1) ? SCORE_KEY_TEAM1 : SCORE_KEY_TEAM2;
        AGP.scoreManager.addPoints(key, pointsAwarded);
        if (!isGuest) AGP.scoreManager.addPoints(playerId, pointsAwarded); // نقاط شخصية -- بس للاعبين المنضمين فعلاً
        updateSideScoreDisplay(playerTeam);
        showScoreFloat(playerTeam, pointsAwarded);
        checkForWinner();
        _holdWinnerForAnswerTab = false;

        if (_pendingWinnerTeam) {
            el('pc-match-btn-row').innerHTML = '<button type="button" class="pc-btn-next-round" id="pc-show-winner-btn">🏆 إغلاق الإجابة وعرض الفائز</button>';
            el('pc-show-winner-btn').addEventListener('click', function () {
                var team = _pendingWinnerTeam;
                _pendingWinnerTeam = null;
                closeAnswerTab();
                renderWinnerScreen(team);
            });
            return;
        }

        el('pc-match-btn-row').innerHTML = '<button type="button" class="pc-btn-next-round" id="pc-next-round-btn">⏭ الجولة التالية</button>';
        el('pc-next-round-btn').addEventListener('click', handleShowImageAndStart);
    }

    // Hides the answer tab (result panel) and its green result styling.
    function closeAnswerTab() {
        var panel = el('pc-result-panel');
        if (panel) panel.style.display = 'none';
        var stageInner = el('pc-stage-inner');
        var stageBox = stageInner && stageInner.closest('.pc-stage-box');
        if (stageBox) stageBox.classList.remove('pc-result-mode');
        el('pc-match-btn-row').innerHTML = '';
    }

    // محرك التحقق الفعلي من الإجابات الواردة بالشات -- أول إجابة صحيحة
    // توقف الجولة وتستدعي revealCorrectAnswer بالنقاط حسب توقيتها.
    var _answerCheckUnsub = null;

    function wireAnswerCheckingListener() {
        if (_answerCheckUnsub) return;
        _answerCheckUnsub = AGP.events.on('stream:commentReceived', function (payload) {
            if (_answerInterval == null || !_currentChallenge || !payload || typeof payload.text !== 'string' || !payload.id) return;

            // رسالة اللاعب المُسكَت لا تُحتسب كإجابة إطلاقاً -- إنفاذ
            // الإسكات (wireSilenceEnforcementListener) هو اللي يتكفل بها.
            if (_activeSilence && payload.id === _activeSilence.playerId) return;

            var player = findPlayerById(payload.id);
            if (!player || !player.team) return; // لازم يكون لاعب منضم لفريق

            if (!checkAnswerMatch(payload.text, _currentChallenge)) return;

            var elapsed = _settings.answerDurationSeconds - _answerRemaining;
            var pointsAwarded = elapsed <= 15 ? 3 : (elapsed <= _settings.answerDurationSeconds / 2 ? 2 : 1);

            revealCorrectAnswer(payload.id, player.team, _currentChallenge.answers[0], pointsAwarded);
        });
    }

    // مشاركة من الشات بدون انضمام -- بادئة رقم الفريق (1- أو 2-) قبل
    // الإجابة تحسبها لصالح ذاك الفريق دون إضافة كاتبها كلاعب.
    var _guestAnswerUnsub = null;

    function wireGuestAnswerListener() {
        if (_guestAnswerUnsub) return;
        _guestAnswerUnsub = AGP.events.on('stream:commentReceived', function (payload) {
            if (_answerInterval == null || !_currentChallenge || !payload || typeof payload.text !== 'string' || !payload.id) return;
            if (_activeSilence && payload.id === _activeSilence.playerId) return;

            var normalizedDigits = normalizeDigits(payload.text.trim());
            var match = normalizedDigits.match(/^([12])[-\s]*(.+)$/);
            if (!match) return;

            var team = (match[1] === '1') ? TEAM1 : TEAM2;
            if (!checkAnswerMatch(match[2], _currentChallenge)) return;

            var elapsed = _settings.answerDurationSeconds - _answerRemaining;
            var pointsAwarded = elapsed <= 15 ? 3 : (elapsed <= _settings.answerDurationSeconds / 2 ? 2 : 1);

            revealCorrectAnswer(payload.id, team, _currentChallenge.answers[0], pointsAwarded, true, payload.name || payload.id, payload.avatarUrl || null);
        });
    }

    function renderMatchScreen() {
        _screen = 'match';
        if (_lobbyEl) _lobbyEl.style.display = 'none';
        syncTeamLobby();
        if (AGP.lobby && typeof AGP.lobby.close === 'function') AGP.lobby.close();

        var root = ensureMatchEl();
        root.style.display = 'flex';
        root.innerHTML =
            sidePanelHtml(TEAM1, _settings.team1Name) +

            '<div class="pc-stage-col">' +
                '<div class="pc-stage-box">' +
                    '<div class="pc-stage-hint-row">' +
                        '<div class="pc-stage-hint">اقرأ الصورة من اليمين لليسار</div>' +
                        '<div class="pc-answer-timer" id="pc-answer-timer">⏱️ <span id="pc-answer-timer-val">' + formatAnswerTime(_settings.answerDurationSeconds) + '</span></div>' +
                    '</div>' +
                    '<div class="pc-stage-inner" id="pc-stage-inner">' +
                        '<div class="pc-stage-watermark"><img src="../../logo.png" alt="" onerror="this.style.display=\'none\'"></div>' +
                        '<span class="pc-stage-image-label" id="pc-stage-image-label">هنا تُعرض صورة التحدي</span>' +
                        '<div class="pc-challenge-hint" id="pc-challenge-hint"></div>' +
                        '<div class="pc-result-panel" id="pc-result-panel"></div>' +
                    '</div>' +
                    '<div class="pc-countdown-overlay" id="pc-countdown-overlay">' +
                        '<div class="pc-countdown-num" id="pc-countdown-num">3</div>' +
                    '</div>' +
                '</div>' +
                '<div class="pc-match-btn-row" id="pc-match-btn-row">' +
                    '<button type="button" class="pc-btn-show-start" id="pc-show-start-btn">إظهار الصورة وبدء الجولة</button>' +
                '</div>' +
                '<div class="pc-guest-hint">' +
                    '<span>💬 اللي ما دخل اللعبة يقدر يشارك برضو! اكتب <b class="team1">1</b> قبل إجابتك وتُحتسب لفريق <b class="team1">' + escapeHtml(_settings.team1Name) + '</b>، أو اكتب <b class="team2">2</b> قبل إجابتك وتُحتسب لفريق <b class="team2">' + escapeHtml(_settings.team2Name) + '</b></span>' +
                '</div>' +
            '</div>' +

            sidePanelHtml(TEAM2, _settings.team2Name);

        el('pc-show-start-btn').addEventListener('click', handleShowImageAndStart);
    }

    var _winnerDeclared = false;
    var _matchStartedAt = 0; // بداية المباراة الفعلية -- لحساب مدة اللعب بنظام نقاط المنصة
    var _holdWinnerForAnswerTab = false;
    var _pendingWinnerTeam = null;
    var _winnerDim = null;
    var _winnerCard = null;

    function ensureWinnerOverlay() {
        if (!_winnerDim) {
            _winnerDim = document.createElement('div');
            _winnerDim.id = 'pc-winner-dim';
            _winnerCard = document.createElement('div');
            _winnerCard.id = 'pc-winner-card';
            _winnerDim.appendChild(_winnerCard);
            document.body.appendChild(_winnerDim);
        }
        return _winnerCard;
    }

    function winnerCardHtml(p) {
        // بطاقة الفوز المملوكة (js/agp-win-card.js) تحل محل بطاقة اللاعب العادية بنفس المكان
        if (AGP.winCard && AGP.winCard.canShow(p)) {
            var teamName = (p.team === TEAM2) ? _settings.team2Name : _settings.team1Name;
            return '<div class="pc-winner-card-item" style="width:190px">' +
                AGP.winCard.renderHtml(p, ['فوز ' + teamName, AGP.scoreManager.getScore(p.id) + ' نقطة', 'تحدي الصور']) +
            '</div>';
        }
        var avatarStyle = p.avatarUrl ? ' style="background-image:url(\'' + escapeAttr(p.avatarUrl) + '\')"' : '';
        var personalPoints = AGP.scoreManager.getScore(p.id);
        return '<div class="pc-winner-card-item">' +
            '<div class="pc-winner-avatar-wrap">' +
                '<div class="pc-winner-ring"></div>' +
                '<div class="pc-winner-avatar"' + avatarStyle + '></div>' +
                '<div class="pc-winner-crown">👑</div>' +
            '</div>' +
            '<div class="pc-winner-name">' + escapeHtml(p.name || p.id) + '</div>' +
            '<div class="pc-winner-points">' + personalPoints + ' نقطة</div>' +
        '</div>';
    }

    // نظام نقاط المنصة الموحّد (window.AGPAuth.reportMatchPoints): كل
    // لاعبي الفريقين المنضمين مشاركون (ضيوف الشات بلا انضمام لا يُحتسبون)،
    // ولاعبو الفريق الفائز فائزون (لعبة فريقين).
    function reportPlatformPoints(winningTeam) {
        if (!window.AGPAuth || typeof window.AGPAuth.reportMatchPoints !== 'function') return;
        window.AGPAuth.reportMatchPoints({
            players: getTeamPlayers(TEAM1).concat(getTeamPlayers(TEAM2)),
            winnerIds: getTeamPlayers(winningTeam).map(function (p) { return p.id; }),
            teamGame: true,
            durationMs: _matchStartedAt ? (Date.now() - _matchStartedAt) : 0
        });
    }

    function renderWinnerScreen(winningTeam) {
        if (_winnerDeclared) return;
        _winnerDeclared = true;
        reportPlatformPoints(winningTeam);

        stopAnswerTimer();
        var overlay = el('pc-countdown-overlay');
        if (overlay) overlay.style.display = 'none';

        var losingTeam = (winningTeam === TEAM1) ? TEAM2 : TEAM1;
        var winningTeamName = (winningTeam === TEAM1) ? _settings.team1Name : _settings.team2Name;
        var winScore = AGP.scoreManager.getScore(winningTeam === TEAM1 ? SCORE_KEY_TEAM1 : SCORE_KEY_TEAM2);
        var loseScore = AGP.scoreManager.getScore(losingTeam === TEAM1 ? SCORE_KEY_TEAM1 : SCORE_KEY_TEAM2);
        var winningPlayers = getTeamPlayers(winningTeam);

        var card = ensureWinnerOverlay();
        card.innerHTML =
            '<div class="pc-winner-trophy">🏆</div>' +
            '<h2 class="pc-winner-title">فريق ' + escapeHtml(winningTeamName) + ' فاز بالمباراة!</h2>' +
            '<div class="pc-winner-score">بنتيجة ' +
                '<b class="' + winningTeam + '">' + winScore + '</b> مقابل ' +
                '<b class="' + losingTeam + '">' + loseScore + '</b>' +
            '</div>' +
            '<div class="pc-winner-cards">' + winningPlayers.map(winnerCardHtml).join('') + '</div>' +
            '<div class="pc-winner-actions">' +
                '<button type="button" class="pc-winner-btn pc-winner-btn-replay" id="pc-winner-replay-btn">🔁 إعادة المباراة بنفس اللاعبين</button>' +
                '<button type="button" class="pc-winner-btn pc-winner-btn-newmatch" id="pc-winner-newmatch-btn">✨ مباراة جديدة</button>' +
                '<button type="button" class="pc-winner-btn pc-winner-btn-home" id="pc-winner-home-btn">🏠 العودة للصفحة الرئيسية</button>' +
            '</div>';

        _winnerDim.style.display = 'flex';
        showTeamWin(winningTeam, winningTeamName, winScore, loseScore, winningPlayers);

        el('pc-winner-replay-btn').addEventListener('click', function () {
            AGP.scoreManager.reset(SCORE_KEY_TEAM1);
            AGP.scoreManager.reset(SCORE_KEY_TEAM2);
            AGP.player.getAllPlayers().forEach(function (p) { AGP.scoreManager.reset(p.id); });
            updateSideScoreDisplay(TEAM1);
            updateSideScoreDisplay(TEAM2);
            _winnerDim.style.display = 'none';
            _winnerDeclared = false;
            _matchStartedAt = Date.now();
            renderMatchScreen();
        });
        el('pc-winner-newmatch-btn').addEventListener('click', function () { window.location.reload(); });
        el('pc-winner-home-btn').addEventListener('click', function () { window.location.href = '../../games.html'; });
    }

    // فوز الفريق الموحّد فوق نافذة الفوز القديمة (تبقى مخفية وأزرارها هي اللي تنضغط)، والـMVP صاحب أعلى نقاط بالفريق
    function showTeamWin(team, name, winScore, loseScore, players) {
        var SC = window.AGPScreens; if (!SC) return;
        if (!_TW) {
            _TW = SC.mountTeamWin({ game: 'تحدي الصور',
                onAgain: function () { _TW.hide(); _winnerDim.style.visibility = ''; el('pc-winner-replay-btn').click(); },
                onNew: function () { el('pc-winner-newmatch-btn').click(); },
                onExit: function () { el('pc-winner-home-btn').click(); } });
            _TW.root.style.zIndex = '9000';
        }
        _winnerDim.style.visibility = 'hidden';
        var mem = players.slice().sort(function (a, b) { return AGP.scoreManager.getScore(b.id) - AGP.scoreManager.getScore(a.id); });
        _TW.show({ team: { name: name, color: TEAM_HEX[team] },
            players: mem.map(function (p) { return { id: p.id, name: p.name || p.id, avatar: p.avatarUrl || null, winCard: p.winCard || null }; }),
            mvpId: mem.length && AGP.scoreManager.getScore(mem[0].id) > 0 ? mem[0].id : null,
            points: _TWPTS, sub: winScore + ' نقطة مقابل ' + loseScore });
    }

    function checkForWinner() {
        if (_screen !== 'match' || _winnerDeclared || _pendingWinnerTeam) return;
        var score1 = AGP.scoreManager.getScore(SCORE_KEY_TEAM1);
        var score2 = AGP.scoreManager.getScore(SCORE_KEY_TEAM2);
        var team = score1 >= _settings.winPoints ? TEAM1 : (score2 >= _settings.winPoints ? TEAM2 : null);
        if (!team) return;
        if (_holdWinnerForAnswerTab) { _pendingWinnerTeam = team; return; }
        renderWinnerScreen(team);
    }

    // تبويب "الأفضلية" -- إجابتين صح متتاليتين. يعرض لاعبي الفريق الآخر
    // بأرقام؛ صاحب الأفضلية يكتب الرقم بالشات فيُسكَت ذاك اللاعب تلقائياً
    // للجولة الجاية. لو جاوب رغم الإسكات، تُحتسب نقطة إضافية لصاحب الأفضلية.
    var _pendingSilence = null; // {playerId, playerName, bonusTeam} -- يُطبَّق أول ما تبدأ الجولة الجاية
    var _activeSilence = null;  // {playerId, playerName, bonusTeam, penalized} -- ساري بالجولة الحالية فقط
    var _advantageOpponentTeam = null;
    var _advantageOpponentTeamName = '';
    var _advantageAdvantagedPlayerId = null;
    var _advantageCommentUnsub = null;
    var _silenceEnforceUnsub = null;

    function ensureAdvantagePopup() {
        if (!el('pc-advantage-dim')) {
            var dim = document.createElement('div');
            dim.id = 'pc-advantage-dim';
            document.body.appendChild(dim);
        }
        if (!el('pc-advantage-popup')) {
            var popup = document.createElement('div');
            popup.id = 'pc-advantage-popup';
            document.body.appendChild(popup);
        }
        return el('pc-advantage-popup');
    }

    function wireAdvantageChatListener() {
        if (_advantageCommentUnsub) return;
        _advantageCommentUnsub = AGP.events.on('stream:commentReceived', function (payload) {
            if (!_advantageAdvantagedPlayerId || !payload || typeof payload.text !== 'string' || !payload.id) return;
            if (payload.id !== _advantageAdvantagedPlayerId) return; // غير صاحب الأفضلية -- تجاهل

            var num = parseInt(normalizeDigits(normalizeArabicText(payload.text)), 10);
            var row = el('pc-advantage-popup') && el('pc-advantage-popup').querySelector('.pc-adv-numbered-row[data-num="' + num + '"]');
            if (!row) return;

            applySilence(row.getAttribute('data-player-id'), row.querySelector('.pc-adv-p-name').textContent);
        });
    }

    function applySilence(playerId, playerName) {
        var bonusTeam = (_advantageOpponentTeam === TEAM1) ? TEAM2 : TEAM1;
        _pendingSilence = { playerId: playerId, playerName: playerName, bonusTeam: bonusTeam };

        var popup = el('pc-advantage-popup');
        popup.querySelectorAll('.pc-adv-numbered-row').forEach(function (row) {
            row.classList.toggle('pc-adv-picked', row.getAttribute('data-player-id') === playerId);
        });
        var note = el('pc-advantage-confirm-note');
        note.textContent = '🔇 تم إسكات "' + playerName + '" للجولة الجاية';
        note.style.display = 'block';
    }

    function hideAdvantagePopup() {
        if (el('pc-advantage-dim')) el('pc-advantage-dim').style.display = 'none';
        if (el('pc-advantage-popup')) el('pc-advantage-popup').style.display = 'none';
        _advantageAdvantagedPlayerId = null;
        _advantageOpponentTeam = null;
    }

    // يُستدعى مع لاعب جاوب صح مرتين متتاليتين -- الربط الفعلي بمحرك
    // التحقق من الإجابات يصير بمرحلة لاحقة (بناء تدريجي).
    function showAdvantagePopup(advantagedPlayerId, advantagedPlayerName, advantagedTeam) {
        wireAdvantageChatListener();

        _advantageAdvantagedPlayerId = advantagedPlayerId;
        _advantageOpponentTeam = (advantagedTeam === TEAM1) ? TEAM2 : TEAM1;
        _advantageOpponentTeamName = (_advantageOpponentTeam === TEAM1) ? _settings.team1Name : _settings.team2Name;
        var advantagedTeamName = (advantagedTeam === TEAM1) ? _settings.team1Name : _settings.team2Name;
        var opponentPlayers = getTeamPlayers(_advantageOpponentTeam);

        var numberedRows = opponentPlayers.map(function (p, i) {
            return '<div class="pc-adv-numbered-row" data-num="' + (i + 1) + '" data-player-id="' + escapeAttr(p.id) + '">' +
                '<span class="pc-adv-num-badge">' + (i + 1) + '</span>' +
                '<span class="pc-adv-p-name">' + escapeHtml(p.name || p.id) + '</span>' +
            '</div>';
        }).join('');

        var popup = ensureAdvantagePopup();
        el('pc-advantage-dim').style.display = 'block';
        popup.style.display = 'block';
        popup.innerHTML =
            '<button type="button" id="pc-advantage-close-btn">✕</button>' +
            '<div class="pc-adv-icon">⚡</div>' +
            '<h3>أفضلية إجابتين متتاليتين!</h3>' +
            '<p>' +
                '<b style="color:#ffb648;">' + escapeHtml(advantagedPlayerName) + '</b> من فريق ' +
                '<b>' + escapeHtml(advantagedTeamName) + '</b> جاوبت صح مرتين على التوالي. ' +
                'اكتب رقم اللاعب من فريق <b>' + escapeHtml(_advantageOpponentTeamName) + '</b> اللي تبي تسكته الجولة الجاية. ' +
                'لو جاوب رغم الإسكات، تُحتسب نقطة إضافية لفريق ' + escapeHtml(advantagedTeamName) + '.' +
            '</p>' +
            '<div class="pc-adv-section-label">لاعبو فريق ' + escapeHtml(_advantageOpponentTeamName) + ':</div>' +
            '<div class="pc-adv-numbered-list">' + numberedRows + '</div>' +
            '<div class="pc-adv-chat-hint">💬 يكتب رقم اللاعب بشات البث</div>' +
            '<div class="pc-adv-confirm-note" id="pc-advantage-confirm-note"></div>';

        el('pc-advantage-close-btn').addEventListener('click', hideAdvantagePopup);
    }

    function updateSideScoreDisplay(team) {
        var scoreEl = el('pc-side-score-' + team);
        if (!scoreEl) return;
        var key = (team === TEAM1) ? SCORE_KEY_TEAM1 : SCORE_KEY_TEAM2;
        scoreEl.textContent = AGP.scoreManager.getScore(key);
    }

    function showToast(message) {
        var container = el('pc-toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'pc-toast-container';
            document.body.appendChild(container);
        }
        var toast = document.createElement('div');
        toast.className = 'pc-toast';
        toast.textContent = message;
        container.appendChild(toast);
        setTimeout(function () { toast.remove(); }, 3000);
    }

    // إنفاذ الإسكات: أي رسالة من اللاعب المُسكَت أثناء الجولة الجاية
    // تحسب نقطة فورية لصالح الفريق الآخر، والجولة تستمر عادي.
    function wireSilenceEnforcementListener() {
        if (_silenceEnforceUnsub) return;
        _silenceEnforceUnsub = AGP.events.on('stream:commentReceived', function (payload) {
            if (!_activeSilence || _activeSilence.penalized) return;
            if (!payload || !payload.id || payload.id !== _activeSilence.playerId) return;
            if (_answerInterval == null) return; // الجولة مو نشطة حالياً

            _activeSilence.penalized = true;
            var key = (_activeSilence.bonusTeam === TEAM1) ? SCORE_KEY_TEAM1 : SCORE_KEY_TEAM2;
            AGP.scoreManager.addPoints(key, 1);
            updateSideScoreDisplay(_activeSilence.bonusTeam);
            checkForWinner();

            var bonusTeamName = (_activeSilence.bonusTeam === TEAM1) ? _settings.team1Name : _settings.team2Name;
            showToast('🔇 ' + _activeSilence.playerName + ' جاوب رغم الإسكات! نقطة إضافية لفريق ' + bonusTeamName);
        });
    }

    function ensureConnectOverlay() {
        if (!el('pc-connect-dim')) {
            var dim = document.createElement('div');
            dim.id = 'pc-connect-dim';
            document.body.appendChild(dim);
        }
        if (!el('pc-connect-popup')) {
            var popup = document.createElement('div');
            popup.id = 'pc-connect-popup';
            document.body.appendChild(popup);
        }
        return el('pc-connect-popup');
    }

    function showConnectOverlay(isError, message) {
        var popup = ensureConnectOverlay();
        el('pc-connect-dim').style.display = 'block';
        popup.style.display = 'block';
        popup.classList.toggle('pc-connect-error', Boolean(isError));
        popup.innerHTML =
            (isError ? '<button type="button" id="pc-connect-close-btn">✕</button>' : '') +
            '<div class="' + (isError ? 'pc-connect-error-icon' : 'pc-connect-spinner') + '">' +
            (isError ? '⚠️' : '') + '</div>' +
            '<h3>' + (isError ? 'تعذّر الاتصال' : 'جاري الاتصال بالبث') + '</h3>' +
            '<p>' + (isError ? (message ? String(message).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }) : 'تأكد من اسم المستخدم وحاول مرة ثانية') : 'انتظر قليلاً...') + '</p>';
        if (isError) {
            el('pc-connect-close-btn').onclick = function () {
                hideConnectOverlay();
            };
        }
    }

    function hideConnectOverlay() {
        if (el('pc-connect-dim')) el('pc-connect-dim').style.display = 'none';
        if (el('pc-connect-popup')) el('pc-connect-popup').style.display = 'none';
    }

    var _roundStarted = false;

    function wirePlatformListeners() {
        AGP.events.on('stream:statusChanged', function (payload) {
            if (payload.platform !== 'tiktok') return;

            // ⚠️ "connected" يمكن يصل مرة ثانية منتصف المباراة (إعادة
            // اتصال تلقائية بتيك توك أو بقناة WebSocket الخلفية). بدون
            // هذا الفحص، أي "connected" بعد بدء الجولة يعيد _screen
            // لـ'lobby' فيُعطّل checkForWinner() (شرطها _screen==='match')
            // وتتراكم النقاط بلا حد.
            if (_roundStarted) {
                AGP.log('Photo Challenge: ignoring stream:statusChanged("' + payload.status + '") -- round already started.');
                return;
            }

            if (payload.status === 'connecting') {
                _screen = 'connecting';
                showConnectOverlay(false);
            } else if (payload.status === 'connected' && _screen !== 'lobby') {
                hideConnectOverlay();
                renderLobbyScreen();
            } else if (payload.status === 'error') {
                showConnectOverlay(true, payload.message);
            }
        });

        AGP.events.on('score:changed', function () { checkForWinner(); });

        AGP.events.on('player:joined', function () { if (_screen === 'lobby') renderLobbyPlayerGrids(); });
        AGP.events.on('player:removed', function () { if (_screen === 'lobby') renderLobbyPlayerGrids(); });
    }

    // ---------- التحكم عن بعد (js/agp-remote-control.js): شاشة المباراة بجوال
    // المتحكم (الصورة والفريقين والنتيجة) + الأزرار + إعدادات المباراة.
    // بالإعدادات واللوبي تبقى «أزرار الشاشة» نفس قبل (mirror). ----------
    var _rc = null;
    function attachRemote() {
        var RC = AGP.remoteControl;
        if (!RC || _rc) return;
        var bad = function (m) { return { ok: false, msg: m }; };
        var vis = function (id) { var e = el(id); return !!(e && e.style.display && e.style.display !== 'none'); };
        var phase = function () {
            if (_screen !== 'match') return null;
            if (_winnerDeclared) return 'winner';
            if (_pendingWinnerTeam) return 'pending';
            if (vis('pc-timeout-popup')) return 'timeout';
            if (vis('pc-countdown-overlay')) return 'countdown';
            if (_answerInterval != null) return 'live';
            if (vis('pc-result-panel')) return 'result';
            return 'ready';
        };
        var imgUrl = function (f) { try { return f ? new URL('challenge-images/' + encodeURIComponent(f), location.href).href : ''; } catch (e) { return ''; } };
        var imgOf = function (p) { var a = p && p.avatarUrl || ''; return /^https?:/.test(a) && a.length < 400 ? a : ''; };
        var durLabels = DURATION_OPTIONS.map(function (o) { return o.label; }), ptsLabels = WIN_POINTS_OPTIONS.map(String);
        var canNext = function () { var ph = phase(); return ph === 'ready' || ph === 'result' || ph === 'timeout'; };
        _rc = RC.attach({
            game: GAME_ID, page: 'اللعبة', mirror: true,
            board: function () {
                var ph = phase(); if (!ph) return null;
                var ch = _currentChallenge, cover = null, main = null, hint = '', showImg = ph !== 'ready' && ph !== 'countdown';
                var s1 = AGP.scoreManager.getScore(SCORE_KEY_TEAM1), s2 = AGP.scoreManager.getScore(SCORE_KEY_TEAM2);
                if (ph === 'winner') { var w = s1 >= s2 ? TEAM1 : TEAM2; cover = { icon: '🏆', title: 'فاز ' + (w === TEAM1 ? _settings.team1Name : _settings.team2Name), sub: s1 + ' - ' + s2, big: true };
                    main = { cmd: 'نفس اللاعبين', label: 'إعادة المباراة بنفس اللاعبين', icon: 'again' }; }
                else if (ph === 'pending') { hint = '🏆 وصلوا للهدف — اعرض الفائز'; main = { cmd: 'الفائز', label: 'إغلاق الإجابة وعرض الفائز', icon: 'play' }; }
                else if (ph === 'countdown') cover = { icon: '⏳', title: 'الصورة بتطلع...' };
                else if (ph === 'live') hint = (ch && ch.hint ? '💡 ' + ch.hint + ' · ' : '') + 'الفرق تكتب الجواب بالشات';
                else if (ph === 'timeout') { hint = '⏰ انتهى الوقت — الإجابة مخفية عشان ما ينحرق السؤال'; main = { cmd: 'صورة', label: 'الجولة التالية', icon: 'play' }; }
                else if (ph === 'result') { var r = el('pc-result-panel'), nm = r && r.querySelector('.pc-result-player-name'), pts = r && r.querySelector('.pc-result-points');
                    hint = '✅ ' + (nm ? nm.textContent : '') + ' جاوب صح: ' + (ch ? ch.answers[0] : '') + (pts ? ' · ' + pts.textContent : ''); main = { cmd: 'صورة', label: 'الجولة التالية', icon: 'play' }; }
                else main = { cmd: 'صورة', label: 'إظهار الصورة وبدء الجولة', icon: 'play' };
                var team = function (t, nm, sc, col) { return { name: nm, color: col, score: sc, sub: 'الهدف ' + _settings.winPoints,
                    players: getTeamPlayers(t).map(function (p) { return { n: p.name || p.id, img: imgOf(p) }; }) }; };
                return {
                    kind: 'photo', phaseName: ph === 'winner' ? 'انتهت' : ph === 'live' ? '🖼️ الجولة شغالة' : 'تحدي الصور', chip: ph === 'live' ? 'live' : ph === 'winner' ? 'over' : '',
                    timer: ph === 'live' ? { left: _answerRemaining * 1000, total: Math.max(_answerRemaining, _settings.answerDurationSeconds) * 1000 } : null,
                    teams: [team(TEAM1, _settings.team1Name, s1, '#80d4ff'), team(TEAM2, _settings.team2Name, s2, '#ff4dff')],
                    cover: cover, main: main, exit: null,
                    data: { hint: hint, img: showImg && ch ? imgUrl(ph === 'result' && ch.type === 'reveal' && ch.revealImageFile ? ch.revealImageFile : ch.imageFile) : '', empty: showImg && !ch }
                };
            },
            commands: [
                { names: ['صورة', 'ابدأ', 'التالية'], get label() { return phase() === 'ready' ? 'إظهار الصورة وبدء الجولة' : 'الجولة التالية'; }, tone: 'primary', when: canNext,
                    run: function () { if (!canNext()) return bad(phase() === 'live' ? 'الجولة شغالة — أنهها أول' : 'انتظر'); if (phase() === 'timeout') hideTimeoutPopup(); closeAnswerTab(); handleShowImageAndStart(); return 'الصورة بتطلع بعد 3..2..1'; } },
                { names: ['وقت', 'زيادة'], args: '<10 / 20 / 30>', label: '⏱️ زيادة الوقت', when: function () { return phase() === 'live'; }, pick: function () { return ['10', '20', '30']; },
                    run: function (arg) { var n = RC.toInt(arg); if ([10, 20, 30].indexOf(n) < 0) return bad('زيادة الوقت: 10 أو 20 أو 30'); if (phase() !== 'live') return bad('ما فيه جولة شغالة'); addAnswerTime(n); return 'زاد الوقت ' + n + ' ث'; } },
                { names: ['انهاء الجولة'], label: 'إنهاء الجولة دون احتساب نقاط', tone: 'danger', confirm: 'تنهي الجولة بدون نقاط وتطلع الصورة الجاية؟', when: function () { return phase() === 'live'; },
                    run: function () { if (phase() !== 'live') return bad('ما فيه جولة شغالة'); stopAnswerTimer(); handleShowImageAndStart(); return 'الجولة انتهت — الصورة الجاية'; } },
                { names: ['الفائز'], label: 'إغلاق الإجابة وعرض الفائز', when: function () { return phase() === 'pending'; },
                    run: function () { var b = el('pc-show-winner-btn'); if (!b) return bad('ما فيه فائز'); b.click(); return 'عرض الفائز 🏆'; } },
                { names: ['نفس اللاعبين'], label: 'إعادة المباراة بنفس اللاعبين', when: function () { return phase() === 'winner'; },
                    run: function () { var b = el('pc-winner-replay-btn'); if (!b) return bad('متاح بعد إعلان الفائز'); b.click(); return 'مباراة جديدة بنفس اللاعبين'; } },
                { names: ['جديدة', 'مباراة جديدة'], label: 'مباراة جديدة', confirm: 'ترجع للإعدادات من جديد؟', when: function () { return phase() === 'winner'; },
                    run: function () { setTimeout(function () { window.location.reload(); }, 600); return 'رجوع للإعدادات'; } },
                { names: ['مدة الاجابة'], args: '<' + durLabels.join(' / ') + '>', desc: 'وقت الإجابة (من الجولة الجاية)', section: 'إعدادات المباراة',
                    ui: { type: 'choice', options: durLabels, get: function () { return Math.max(0, DURATION_OPTIONS.findIndex(function (o) { return o.value === _settings.answerDurationSeconds; })); } },
                    run: function (arg) { var k = RC.matchOption(durLabels, arg); if (k < 0) return bad('وقت الإجابة: ' + durLabels.join(' / ')); _settings.answerDurationSeconds = DURATION_OPTIONS[k].value; return 'وقت الإجابة: ' + durLabels[k]; } },
                { names: ['نقاط الفوز'], args: '<' + ptsLabels.join(' / ') + '>', desc: 'نقاط الفوز', section: 'إعدادات المباراة',
                    ui: { type: 'choice', options: ptsLabels, get: function () { return Math.max(0, WIN_POINTS_OPTIONS.indexOf(_settings.winPoints)); } },
                    run: function (arg) { var k = RC.matchOption(ptsLabels, arg); if (k < 0) return bad('نقاط الفوز: ' + ptsLabels.join(' / '));
                        var v = WIN_POINTS_OPTIONS[k], top = Math.max(AGP.scoreManager.getScore(SCORE_KEY_TEAM1), AGP.scoreManager.getScore(SCORE_KEY_TEAM2));
                        if (_screen === 'match' && !_winnerDeclared && top >= v) return bad('فيه فريق عنده ' + top + ' — اختر هدف أعلى');
                        _settings.winPoints = v; return 'نقاط الفوز: ' + v; } }
            ]
        });
    }

    function registerGame() {
        var registered = AGP.gameManager.registerGame({
            id: GAME_ID,
            name: GAME_NAME,
            category: 'team-games',
            onLoad: function () { AGP.log('Photo Challenge: onLoad.'); },
            onRoundEnd: function () { AGP.log('Photo Challenge: onRoundEnd.'); },
            onDestroy: function () { AGP.log('Photo Challenge: onDestroy.'); }
        });

        if (!registered) { AGP.log('Photo Challenge: registration failed (already registered?).'); return; }

        AGP.gameManager.loadGame(GAME_ID);

        injectHeader();
        wirePlatformListeners();
        wireSilenceEnforcementListener();
        wireAnswerCheckingListener();
        wireGuestAnswerListener();
        loadChallengeBank();
        // أسماء وكلمات الفريقين المحفوظة من آخر لعبة فريقين (js/agp-shared-prefs.js)
        if (_sharedPrefs) {
            Object.assign(_settings, _sharedPrefs.fill(_settings));
            _sharedPrefs.watch(function () { return _settings; }, function (patch) {
                Object.assign(_settings, patch);
                if (_screen === 'settings' && el('pc-input-team1Name')) renderSettingsScreen();
            });
        }
        renderSettingsScreen();
        attachRemote();
    }

    AGP.events.on('platform:ready', function () { registerGame(); });

    if (document.readyState !== 'loading' && AGP.gameManager && !AGP.gameManager.getRegisteredGames().some(function (g) { return g.id === GAME_ID; })) {
        registerGame();
    }

}(window.AymanGamesPlatform));

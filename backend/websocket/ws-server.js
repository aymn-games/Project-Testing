/**
 * AGP WS SERVER — تنفيذ WebSocket كامل: مصافحة (ws-handshake.js)، تأطير/فك
 * تأطير الرسائل (ws-frame.js)، وتوجيه الرسائل حسب البروتوكول. لا معرفة
 * هنا بتيك توك تحديداً؛ التوجيه لأي منصة يمر عبر platforms/connector-router.js.
 *
 * طلبات الترقية على المسار '/ws/room-relay' تُوجَّه لقناة
 * websocket/room-relay-server.js المنفصلة (Relay عام حسب room)، و'/ws/station'
 * لخادم لعبة «الدخيل» (station/station-server.js). أي طلب ترقية آخر يسلك مسار بروتوكول التيك توك المعتاد.
 *
 * تتبّع إحصائيات البث: عند "connect" لمنصة 'tiktok' بيوزرنيم مطابق لحساب
 * موثَّق (authService.findVerifiedUserByTikTok)، يُسجَّل صف broadcasts
 * جديد؛ عند disconnect/إغلاق الاتصال يُختَم. يوزرنيم غير مرتبط بحساب لا
 * يُسجَّل له أي بث (حالة شائعة: مشاهدة بث أي شخص بدون حساب).
 *
 * ⚠️ تجميع كتابات الإحصائيات (Batching): كتابة SQLite متزامنة لكل حدث
 * comment/gift/follow/roomUser كانت تحجب Event Loop عند معدل أحداث عالٍ
 * (خطة Render محدودة بـ0.5 CPU)، يظهر كـ"تعليق" باللعبة. الإصلاح: كل
 * اتصال يجمّع عدّاداته بالذاكرة (entry.pendingStats) وتُفرَّغ دفعة واحدة
 * كل STATS_FLUSH_INTERVAL_MS، وأيضاً عند ختم أي بث (لتفادي ضياع آخر دفعة).
 */

'use strict';

var handshake = require('./ws-handshake');
var frame = require('./ws-frame');
var schema = require('../protocol/message-schema');
var builder = require('../protocol/message-builder');
var MESSAGE_TYPES = require('../protocol/message-types').MESSAGE_TYPES;
var roomRelay = require('./room-relay-server');
var connectorRouter = require('../platforms/connector-router');
var registry = require('./connection-registry');
var logger = require('../utils/logger');
var authService = require('../auth/auth-service');
var subscriptionService = require('../subscriptions/subscription-service');
var freeMinutes = require('../subscriptions/free-minutes-service');
var liveSessionStats = require('../stats/live-session-stats');
var config = require('../config');
var tiktokLiveCheck = require('../platforms/tiktok/tiktok-live-check');

var STATS_FLUSH_INTERVAL_MS = 5000;
var _statsFlushIntervalStarted = false;

/**
 * @param {Object} entry - سجل الاتصال من connection-registry
 */
function ensurePendingStats(entry) {
  if (!entry.pendingStats) {
    entry.pendingStats = { comments: 0, gifts: 0, giftsValue: 0, follows: 0, viewerCurrent: null, viewerTotal: null };
  }
}

/**
 * تفريغ العدّادات المعلَّقة لاتصال واحد إلى قاعدة البيانات دفعة واحدة.
 * @param {Object} entry
 */
function flushPendingStats(entry) {
  if (!entry || !entry.activeBroadcastId || !entry.pendingStats) return;
  var pending = entry.pendingStats;
  var broadcastId = entry.activeBroadcastId;

  if (pending.comments > 0) {
    try { authService.incrementBroadcastStat(broadcastId, 'comment', pending.comments); } catch (err) { logger.error('WS Server: batched comment stat flush failed:', err); }
    pending.comments = 0;
  }
  if (pending.follows > 0) {
    try { authService.incrementBroadcastStat(broadcastId, 'follow', pending.follows); } catch (err) { logger.error('WS Server: batched follow stat flush failed:', err); }
    pending.follows = 0;
  }
  if (pending.gifts > 0) {
    try {
      authService.incrementBroadcastStat(broadcastId, 'gift', pending.gifts);
      if (pending.giftsValue > 0) authService.addGiftValue(broadcastId, pending.giftsValue);
    } catch (err) {
      logger.error('WS Server: batched gift stat flush failed:', err);
    }
    pending.gifts = 0;
    pending.giftsValue = 0;
  }
  if (pending.viewerCurrent !== null) {
    try { authService.updateBroadcastViewerStats(broadcastId, pending.viewerCurrent, pending.viewerTotal); } catch (err) { logger.error('WS Server: batched viewer stat flush failed:', err); }
    pending.viewerCurrent = null;
    pending.viewerTotal = null;
  }
}

/** تفريغ العدّادات المعلَّقة لكل الاتصالات النشطة — تُستدعى دورياً فقط. */
function flushAllPendingStats() {
  registry.listConnectionIds().forEach(function (connectionId) {
    flushPendingStats(registry.get(connectionId));
  });
}

/** تشغيل مؤقّت التفريغ الدوري مرة واحدة فقط. */
function startStatsFlushInterval() {
  if (_statsFlushIntervalStarted) return;
  _statsFlushIntervalStarted = true;
  setInterval(flushAllPendingStats, STATS_FLUSH_INTERVAL_MS);
}

/**
 * إرسال غلاف رسالة واحد (بُني عبر protocol/message-builder.js) إلى
 * مقبس (Socket) اتصال معيّن، مؤطَّراً كإطار WebSocket نصي صحيح.
 * @param {net.Socket} socket
 * @param {Object} envelope
 */
function sendEnvelope(socket, envelope) {
  if (!socket || socket.destroyed) return;
  try {
    socket.write(frame.encodeTextFrame(JSON.stringify(envelope)));
  } catch (err) {
    logger.error('WS Server: failed to write frame:', err);
  }
}

/**
 * ختم بث نشط مرتبط بهذا الاتصال (لو وُجد) — يُستدعى قبل أي إعادة اتصال،
 * وعند disconnect صريح، وعند إغلاق الاتصال.
 * @param {Object} entry - سجل الاتصال من connection-registry
 */
function endActiveBroadcastIfAny(entry, endedAt) {
  if (!entry || !entry.activeBroadcastId) return;
  // تفريغ أي عدّادات معلَّقة قبل ختم البث، وإلا تضيع آخر دفعة تجميع.
  flushPendingStats(entry);
  try {
    // لو انقطع اتصال تيك توك قبل (lostAt) نختم عند لحظة الانقطاع.
    authService.endBroadcast(entry.activeBroadcastId, endedAt || entry.broadcastLostAt || undefined);
  } catch (err) {
    logger.error('WS Server: failed to end broadcast ' + entry.activeBroadcastId + ':', err);
  }
  entry.activeBroadcastId = null;
  entry.broadcastLostAt = null;
  entry.pendingStats = null;
}

/**
 * إغلاق اتصال بأمان: إيقاف أي موصِّل نشط مرتبط به، ثم إزالته من السجل.
 */
function cleanupConnection(connectionId, endedAt) {
  var entry = registry.get(connectionId);
  if (!entry) return;

  if (entry.activeConnector && typeof entry.activeConnector.disconnect === 'function') {
    entry.activeConnector.disconnect();
  }
  freeRelease(entry, connectionId);

  // العميل قد يُغلق التبويب/يفقد الشبكة دون "disconnect" صريح — بدون هذا،
  // يبقى البث "مفتوحاً" للأبد بقاعدة البيانات (ended_at = NULL).
  endActiveBroadcastIfAny(entry, endedAt);

  registry.remove(connectionId);
}

/**
 * يربط تسجيل البث بحالة الاتصال الفعلية بتيك توك:
 *   connected  -> يبدأ بث (لو ما فيه بث مفتوح)، أو يكمل نفس البث بعد إعادة اتصال
 *   connecting -> (بعد ما كان متصل) نحفظ لحظة الانقطاع
 *   error      -> يُختَم البث عند لحظة الانقطاع (أو الآن)
 */
function trackBroadcastStatus(entry, status) {
  if (!entry || !entry.broadcastTracking) return;
  try {
    if (status === 'connected') {
      entry.broadcastLostAt = null;
      if (!entry.activeBroadcastId) {
        entry.activeBroadcastId = authService.startBroadcast(entry.broadcastTracking.userId, entry.broadcastTracking.username);
        logger.log('WS Server: broadcast tracking started (broadcastId=' + entry.activeBroadcastId + ') for user ' + entry.broadcastTracking.userId + '.');
      }
    } else if (status === 'connecting') {
      if (entry.activeBroadcastId && !entry.broadcastLostAt) entry.broadcastLostAt = Date.now();
    } else if (status === 'error') {
      endActiveBroadcastIfAny(entry);
    }
  } catch (err) {
    logger.error('WS Server: broadcast tracking failed:', err);
  }
}

// نبض (Heartbeat): المتصفح يرد تلقائياً على Ping. أي اتصال ما وصل منه شي
// خلال HEARTBEAT_TIMEOUT_MS (جوال نام/لابتوب تسكّر/انقطعت الشبكة بدون
// إغلاق نظيف) يُقفَل — يوقف موصِّل تيك توك ويختم البث عند آخر لحظة ردّ فيها،
// بدل ما يظل شغّال ويحسب ساعات لساعات.
var HEARTBEAT_INTERVAL_MS = 30000;
var HEARTBEAT_TIMEOUT_MS = 75000;
var _heartbeatStarted = false;

function startHeartbeat() {
  if (_heartbeatStarted) return;
  _heartbeatStarted = true;
  setInterval(function () {
    var nowMs = Date.now();
    registry.listConnectionIds().forEach(function (connectionId) {
      var entry = registry.get(connectionId);
      if (!entry || !entry.socket) return;
      if (nowMs - (entry.lastSeenAt || 0) > HEARTBEAT_TIMEOUT_MS) {
        logger.log('WS Server: connection ' + connectionId + ' timed out (no response) — closing.');
        cleanupConnection(connectionId, entry.lastSeenAt);
        try { entry.socket.destroy(); } catch (e) {}
        return;
      }
      try { entry.socket.write(frame.encodeControlFrame(frame.OPCODES.PING)); } catch (e) {}
    });
  }, HEARTBEAT_INTERVAL_MS);
}

function normalizeTikTokUsername(name) {
  return String(name || '').trim().replace(/^@+/, '').toLowerCase();
}

/**
 * اشتراك الستريمر (subscriptions/subscription-service.js): بعد بدء القفل
 * (1 ديسمبر 2026) ربط أي بث يحتاج اشتراك فعّال — حتى صلاحية «تشغيل كامل».
 * الأدمن مستثنى عند المستدعي.
 * @returns {null|{code: string, message: string}}
 */
function checkSubscription(user, payload, platform) {
  // بدون اشتراك: مسموح لين تخلص دقائقه المجانية اليوم (free-minutes-service.js) —
  // دقائقه هو وحساباته المربوطة، ودقائق البث اللي بيتصل فيه (مهما كان الحساب)
  var isBlocked = false;
  var stream = payload ? freeMinutes.streamKey(platform, payload.username) : null;
  try { isBlocked = freeMinutes.blocked(user, stream); } catch (err) { logger.error('WS Server: subscription check failed:', err); }
  if (!isBlocked) return null;
  return { code: 'free_minutes_used', message: freeMinutes.blockedMessage() };
}

/* ---------- الدقائق المجانية (subscriptions/free-minutes-service.js) ----------
 * اتصال بث من صفحة لعبة أو غرفة الجوالات ينحسب من دقائق صاحب الحساب (لو
 * ما عنده اشتراك) من لحظة 'connected' لين ينقطع. لما تخلص: ينقطع مع رسالة. */
function freeHold(entry, connectionId) {
  if (!entry.freeUser || entry.freeHeld) return;
  entry.freeHeld = true;
  freeMinutes.hold(entry.freeUser, connectionId, entry.freeStream || null);
}
function freeRelease(entry, connectionId) {
  if (!entry || !entry.freeUser || !entry.freeHeld) return;
  entry.freeHeld = false;
  freeMinutes.release(entry.freeUser.id, connectionId);
}
freeMinutes.onExhausted(function (userId) {
  registry.listConnectionIds().forEach(function (connectionId) {
    var entry = registry.get(connectionId);
    if (!entry || !entry.freeUser || entry.freeUser.id !== userId || !entry.activeConnector) return;
    var platform = entry.activePlatform;
    logger.log('WS Server: free minutes used — disconnecting connection ' + connectionId);
    freeRelease(entry, connectionId);
    try { entry.activeConnector.disconnect(); } catch (err) { logger.error('WS Server: free minutes disconnect failed:', err); }
    endActiveBroadcastIfAny(entry);
    entry.activeConnector = null;
    entry.activePlatform = null;
    entry.live = null;
    var msg = builder.buildStatusMessage(platform, 'error', freeMinutes.blockedMessage());
    msg.payload.reason = 'free_minutes_used';
    sendEnvelope(entry.socket, msg);
  });
});

/**
 * @returns {null|{code: string, message: string}} null = مسموح
 */
function checkStreamConnectAllowed(payload) {
  var user = payload.authToken ? authService.validateSession(String(payload.authToken)) : null;
  if (!user) {
    return { code: 'auth_required', message: 'لازم تسجّل دخول بحسابك في الموقع عشان تتصل بالبث.' };
  }
  if (user.role === 'admin') return null;
  // صلاحية «تشغيل كامل» يمنحها الأدمن (admin.html → منح الصلاحيات): كل
  // الألعاب على أي بث، بدون شرط حساب ستريمر أو ربط تيك توك أو تطابق اليوزر.
  if (user.permissions && user.permissions.full_game_access) return checkSubscription(user, payload, 'tiktok');
  // حساب ستريمر = اختار "ستريمر" بالتسجيل، أو حوّله الأدمن (can_run_games).
  var isStreamerAccount = Boolean(user.is_streamer) || Boolean(user.permissions && user.permissions.can_run_games);
  if (!isStreamerAccount) {
    return { code: 'not_streamer', message: 'تشغيل الألعاب لحسابات الستريمر فقط — حسابك حساب لاعب، تواصل مع الإدارة لتحويله لحساب ستريمر.' };
  }
  // أي ستريمر يقدر يتصل بأي بث (حسابه المربوط أو «اتصال بحساب آخر» بمكتبة الألعاب).
  // ساعات البث تنحسب للحساب المتصل الآن، حتى لو يبث من حساب تيك توك ثاني (handleConnectMessage).
  return checkSubscription(user, payload, 'tiktok');
}

// ربط بث كيك/تويتش — نفس شروط تيك توك: حساب ستريمر + اشتراك فعّال. الأدمن
// مستثنى، و«تشغيل كامل» مستثنى من الشروط كلها إلا الاشتراك. ربط القناة
// (OAuth — auth/kick-oauth-service.js و auth/twitch-oauth-service.js) يخلي
// مكتبة الألعاب تتصل فيها تلقائياً، بس مو شرط.
var LINKED_PLATFORMS = {
  kick: { label: 'كيك' },
  twitch: { label: 'تويتش' }
};
function checkLinkedPlatformConnectAllowed(platform, payload) {
  var def = LINKED_PLATFORMS[platform];
  var user = payload.authToken ? authService.validateSession(String(payload.authToken)) : null;
  if (!user) {
    return { code: 'auth_required', message: 'لازم تسجّل دخول بحسابك في الموقع عشان تتصل ببث ' + def.label + '.' };
  }
  if (user.role === 'admin') return null;
  if (user.permissions && user.permissions.full_game_access) return checkSubscription(user, payload, platform);
  var isStreamerAccount = Boolean(user.is_streamer) || Boolean(user.permissions && user.permissions.can_run_games);
  if (!isStreamerAccount) {
    return { code: 'not_streamer', message: 'تشغيل الألعاب لحسابات الستريمر فقط — حسابك حساب لاعب، تواصل مع الإدارة لتحويله لحساب ستريمر.' };
  }
  // أي ستريمر يقدر يتصل بأي قناة، مثل تيك توك فوق.
  return checkSubscription(user, payload, platform);
}

// اسم اللعبة من مسار الصفحة (/games/<slug>/...) — للعرض بلوحة الأدمن فقط.
var GAME_NAMES = {
  'bomb': 'القنبلة', 'dots': 'توصيل النقاط', 'codenames': 'كود نيمز', 'draw': 'شخبليطة', 'elimination-roulette': 'روليت الإقصاء',
  'fastest-answer': 'أسرع إجابة', 'fruit-roulette': 'روليت الفواكه', 'greed': 'الطمع', 'khazna': 'الخزنة', 'letters-cell': 'خلية الحروف', 'luck-color': 'حظ و لون', 'survival-ship': 'سفينة النجاة',
  'memory-challenge': 'تحدي الذاكرة', 'musical-chairs': 'الكراسي الموسيقية', 'photo-challenge': 'تحدي الصور',
  'russian-roulette': 'الروليت الروسي', 'snakes-ladders': 'السلم والثعبان', 'team-war': 'حرب الفريقين',
  'top-ten': 'خمّن العشرة', 'tribe-roulette': 'روليت مخفي', 'tug-of-war': 'شد الحبل', 'vocab': 'تحدي المفردات',
  'word-categories': 'اسم و حيوان و نبات و جماد و بلاد', 'word-chain': 'سلسلة الكلمات', 'word-hive': 'كوّن كلمة', 'xo': 'إكس أو',
  'birthday-party': 'حفلة الميلاد', 'intruder': 'محطة سهيل', 'mafia': 'المافيا', 'penalty': 'ركلات الترجيح',
  'rock-paper-scissors': 'حجرة ورقة مقص', 'impostor': 'من الأمبوستر؟', 'uno': 'أونو',
  'cowboy-duel': 'بلدة الكاوبوي', 'abyss': 'الهاوية', 'formula-race': 'فورمولا ون',
  'lamha': 'محِك العقول', 'hasila': 'حصيلة', 'arena': 'الحلبة', 'pyramid': 'الهرم',
  'box-war': 'استحواذ', 'currency-quiz': 'عملات العالم', 'out-of-coverage': 'برا السالفة', 'kashfha': 'اكشفها',
  'real-or-ai': 'حقيقية ولا ذكاء؟', 'akfash': 'صِدها', 'robo-cleaner': 'روبوت التنظيف',
  'color-match': 'طابق اللون', 'wolf': 'أنا الذيب باكلكم', 'sheep-duel': 'نطحة', 'taq-taqiyah': 'طاق طاق طاقية'
};

// صفحات الألعاب: /games/<slug>/ و /discord-games/<slug>/
var GAME_PAGE_RE = /\/(?:discord-)?games\/([a-z0-9-]+)\//i;

function gameFromPage(page) {
  var m = GAME_PAGE_RE.exec(String(page || ''));
  if (!m) return { slug: null, name: null };
  var slug = m[1].toLowerCase();
  return { slug: slug, name: GAME_NAMES[slug] || slug };
}

/** لقطة الاتصال اللي تُعرض للأدمن — صاحب الجلسة من التوكن، واللعبة من مسار الصفحة. */
function buildLiveInfo(platform, payload) {
  var siteUser = null;
  try {
    var u = payload.authToken ? authService.validateSession(String(payload.authToken)) : null;
    if (u) siteUser = { id: u.id, name: u.username || null, customId: u.custom_id || null, role: u.role, tiktok: u.tiktok_verified ? (u.tiktok_username || null) : null, avatar: u.tiktok_verified ? (u.tiktok_avatar_url || null) : null };
  } catch (err) { logger.error('WS Server: live info user lookup failed:', err); }
  var page = typeof payload.page === 'string' ? payload.page.slice(0, 200) : null;
  var game = gameFromPage(page);
  return {
    platform: platform,
    username: payload.username ? normalizeTikTokUsername(payload.username) : null,
    page: page,
    gameSlug: game.slug,
    gameName: game.name,
    user: siteUser,
    status: 'connecting',
    requestedAt: Date.now(),
    connectedAt: null,
    comments: 0,
    gifts: 0,
    viewers: null
  };
}

function updateLiveStatus(entry, status) {
  if (!entry.live) return;
  entry.live.status = status;
  if (status === 'connected' && !entry.live.connectedAt) entry.live.connectedAt = Date.now();
}

/** كل الاتصالات المفتوحة الآن من داخل الألعاب (بدون تحقق مكتبة الألعاب). */
function listLiveConnections() {
  var out = [];
  registry.listConnectionIds().forEach(function (connectionId) {
    var entry = registry.get(connectionId);
    if (!entry || !entry.live || !entry.activeConnector) return;
    var l = entry.live;
    out.push({
      connectionId: connectionId,
      platform: l.platform,
      username: l.username,
      gameSlug: l.gameSlug,
      gameName: l.gameName,
      page: l.page,
      user: l.user,
      status: l.status,
      requestedAt: l.requestedAt,
      connectedAt: l.connectedAt,
      comments: l.comments,
      gifts: l.gifts,
      viewers: l.viewers,
      tracked: Boolean(entry.broadcastTracking),
      trackedUserId: entry.broadcastTracking ? entry.broadcastTracking.userId : null,
      lastSeenAt: entry.lastSeenAt || null
    });
  });
  return out;
}

/**
 * معالجة رسالة "connect" واردة من المتصفح — تفتح موصِّلاً جديداً حسب
 * platforms/connector-router.js، وتربط استدعاءاته الراجعة (Callbacks)
 * بإرسال رسائل status/comment/gift/follow عبر نفس هذا الاتصال فقط.
 */
/**
 * @param {boolean} [skipLiveCheck] - داخلي: تحقق المكتبة رجع "غير معروف" فنفتح اتصال كامل
 */
function handleConnectMessage(connectionId, socket, payload, skipLiveCheck) {
  var entry = registry.get(connectionId);
  if (!entry) return;

  var platform = payload.platform;
  // اليوزر بدون @ ومسافات — وإلا "@name" ما يطابق الحساب الموثَّق
  // (findVerifiedUserByTikTok تحت) فما تنحسب ساعات البث ولا الإحصائيات.
  if (typeof payload.username === 'string') payload.username = payload.username.trim().replace(/^@+/, '').trim();

  // ⚠️ أي موصِّل نشط سابق لنفس هذا الاتصال يُفصَل بالكامل أولاً قبل إنشاء
  // موصِّل جديد — يمنع بقاء الموصِّل القديم يعمل بالخلفية ويكتب على نفس
  // المقبس بعد أن فقد المتصفح أي مرجع له (تسريب "اتصال مزدوج").
  if (entry.activeConnector && typeof entry.activeConnector.disconnect === 'function') {
    logger.log('WS Server: disposing previous connector for connection ' + connectionId + ' before replacing it.');
    entry.activeConnector.disconnect();
  }
  // أي بث نشط سابق لهذا الاتصال يُختَم أيضاً بنفس لحظة استبدال الموصِّل.
  endActiveBroadcastIfAny(entry);
  freeRelease(entry, connectionId);
  entry.freeUser = null;

  entry.activeConnector = null;
  entry.activePlatform = null;

  // غرفة الجوالات: بدون شروط ستريمر/ربط، بس تنحسب من الدقائق المجانية لغير المشتركين
  if (platform === 'phone') {
    var phoneUser = payload.authToken ? authService.validateSession(String(payload.authToken)) : null;
    var phoneDenial = phoneUser && phoneUser.role !== 'admin' ? checkSubscription(phoneUser) : null;
    if (phoneDenial) {
      sendEnvelope(socket, builder.buildErrorMessage(platform, phoneDenial.code, phoneDenial.message));
      var phoneDenied = builder.buildStatusMessage(platform, 'error', phoneDenial.message);
      phoneDenied.payload.reason = phoneDenial.code;
      sendEnvelope(socket, phoneDenied);
      return;
    }
  }

  // قيد تشغيل البث: لازم حساب ستريمر مسجَّل بالموقع واشتراك فعّال (الأدمن مستثنى).
  // الستريمر يتصل بأي بث. الرسالة تُعرض للمستخدم كما هي بالواجهة.
  if (platform === 'tiktok' || LINKED_PLATFORMS[platform]) {
    var denial = LINKED_PLATFORMS[platform] ? checkLinkedPlatformConnectAllowed(platform, payload) : checkStreamConnectAllowed(payload);
    if (denial) {
      logger.log('WS Server: connect denied for connection ' + connectionId + ' (' + denial.code + ').');
      sendEnvelope(socket, builder.buildErrorMessage(platform, denial.code, denial.message));
      // reason يميّز رسالة المنع (عربية وموجّهة للمستخدم) عن رسائل أخطاء
      // الموصِّل التقنية — الواجهة تعرض الرسالة فقط لما يكون فيه reason.
      var deniedStatus = builder.buildStatusMessage(platform, 'error', denial.message);
      deniedStatus.payload.reason = denial.code;
      sendEnvelope(socket, deniedStatus);
      return;
    }
  }

  // اتصال الأوفرلي بنفسه مقفول افتراضياً (config.overlayStreamConnect): كل
  // بث يتصل فيه بدون لعبة ينحسب من حد EulerStream اليومي. reason يخلّي
  // الأوفرلي يوقف محاولاته لهذا الاتصال (js/agp-stream-overlay.js).
  if (platform === 'tiktok' && payload.source === 'overlay' && !config.overlayStreamConnect) {
    var offStatus = builder.buildStatusMessage(platform, 'error', 'اتصال الأوفرلي بالبث موقوف — البيانات تنحسب من اللعبة لما تكون متصلة بالبث.');
    offStatus.payload.reason = 'overlay_disabled';
    sendEnvelope(socket, offStatus);
    return;
  }

  // "connecting" تُرسَل هنا دائماً فوراً (موحّدة بصرف النظر عن الموصِّل)
  sendEnvelope(socket, builder.buildStatusMessage(platform, 'connecting'));

  // تحقق مكتبة الألعاب (source: 'library'، ومنه agp-auto-connect.js): الصفحة
  // تقفل الاتصال أول ما يوصل "connected" — فاتصال بث كامل هنا كان يحرق توقيع
  // EulerStream على الفاضي (سبب رسالة "تيك توك حدّد عدد محاولات الاتصال").
  // الصلاحية انفحصت فوق؛ يكفي نعرف هل يبث بطلب HTTP بدون توقيع. لو الفحص
  // ما قدر يتأكد (null) نرجع للاتصال الكامل مثل قبل.
  if (platform === 'tiktok' && payload.source === 'library' && !skipLiveCheck) {
    var checkSeq = (entry.libraryCheckSeq || 0) + 1;
    entry.libraryCheckSeq = checkSeq;
    tiktokLiveCheck.isLive(payload.username).then(function (live) {
      // الاتصال انسكّر أو وصل طلب اتصال أحدث — النتيجة ما عاد تهم
      if (registry.get(connectionId) !== entry || entry.libraryCheckSeq !== checkSeq || entry.activeConnector) return;
      if (live === true) {
        sendEnvelope(socket, builder.buildStatusMessage(platform, 'connected'));
      } else if (live === false) {
        sendEnvelope(socket, builder.buildStatusMessage(platform, 'error', 'الحساب مو في بث مباشر الحين — ابدأ البث أولاً ثم اضغط اتصال.'));
      } else {
        handleConnectMessage(connectionId, socket, payload, true);
      }
    }, function (err) {
      logger.error('WS Server: library live check failed:', err);
      if (registry.get(connectionId) === entry && entry.libraryCheckSeq === checkSeq && !entry.activeConnector) {
        handleConnectMessage(connectionId, socket, payload, true);
      }
    });
    return;
  }

  var usageGame = gameFromPage(payload.page);
  var usageSource = payload.source === 'library' ? 'library'
    : payload.source === 'overlay' ? 'overlay'
    : 'game:' + (usageGame.slug || 'unknown');
  var connector = connectorRouter.createConnectorForPlatform(platform, { source: usageSource, label: usageGame.name || null });
  if (!connector) {
    sendEnvelope(socket, builder.buildErrorMessage(platform, 'unsupported_platform', 'No connector registered for "' + platform + '".'));
    sendEnvelope(socket, builder.buildStatusMessage(platform, 'error'));
    return;
  }

  entry.activeConnector = connector;
  entry.activePlatform = platform;

  // الدقائق المجانية: اتصال من صفحة لعبة أو غرفة الجوالات (مو تحقق المكتبة ولا الأوفرلي)
  if (payload.source !== 'library' && payload.source !== 'overlay' && (platform === 'phone' || GAME_PAGE_RE.test(String(payload.page || '')))) {
    try {
      var meteredUser = payload.authToken ? authService.validateSession(String(payload.authToken)) : null;
      if (meteredUser && meteredUser.role !== 'admin') {
        entry.freeUser = meteredUser;
        entry.freeStream = freeMinutes.streamKey(platform, payload.username);
      }
    } catch (err) { logger.error('WS Server: free minutes user lookup failed:', err); }
  }

  // ساعات البث = فقط الوقت اللي كان فيه متصل فعلياً ببث تيك توك من داخل
  // لعبة. التحقق من اليوزر بمكتبة الألعاب (source: 'library') لا يُحتسب،
  // والبث يبدأ فقط لما تيك توك يؤكّد الاتصال (مو لحظة الطلب)، ويُختَم لحظة
  // انقطاعه (راجع trackBroadcastStatus).
  //
  // source: 'overlay' = أوفرلي البث (js/agp-stream-overlay.js) بصفحة ما فيها
  // لعبة متصلة (مكتبة الألعاب): يحسب إحصائيات البث فقط (statsUsername)، بدون
  // ساعات بث، وبوضع statsOnly بالموصِّل. يظهر بـ«البثوث الشغّالة» بس لو
  // الصفحة صفحة لعبة (overlayOnGame تحت).
  var isOverlay = payload.source === 'overlay';
  // التكبيسات: أول دفعة ترسل للمتصفح على طول، واللي توصل بعدها بأقل من LIKE_GAP تنجمع لكل مشاهد وترسل مع بعض
  // (تيك توك نفسه يأخرها ثانية وأكثر، فما نزيد عليها انتظار)
  var LIKE_GAP = 100;
  var likeBuf = null, likeTimer = null;
  function flushLikes() {
    var buf = likeBuf; likeBuf = null; likeTimer = null;
    if (!buf) return;
    likeTimer = setTimeout(flushLikes, LIKE_GAP);
    Object.keys(buf).forEach(function (k) { sendEnvelope(socket, builder.buildLikeMessage(platform, buf[k].id, buf[k].name, buf[k].count, buf[k].avatarUrl)); });
  }
  entry.broadcastTracking = null;
  entry.statsUsername = null;
  if (platform === 'tiktok' && payload.username && payload.source !== 'library') {
    try {
      var matchedUser = authService.findVerifiedUserByTikTok(payload.username);
      var connectingUser = payload.authToken ? authService.validateSession(String(payload.authToken)) : null;
      if (matchedUser) entry.statsUsername = payload.username;
      var isStreamerConn = Boolean(connectingUser && connectingUser.role !== 'admin' &&
        (connectingUser.is_streamer || (connectingUser.permissions && (connectingUser.permissions.can_run_games || connectingUser.permissions.full_game_access))));
      var trackUserId = null;
      if (matchedUser && connectingUser && connectingUser.id === matchedUser.id) {
        trackUserId = matchedUser.id; // متصل ببثه المربوط
      } else if (isStreamerConn) {
        // «اتصال بحساب آخر»: الساعات للحساب المتصل الآن، حتى لو حساب تيك توك
        // اللي يبث منه مربوط بحساب ثاني بالمنصة (نفس الشخص بحسابين مثلاً).
        // يظهر بالبثوث النشطة باسم الحساب المتصل (handlePublicLiveStreams ← trackedUserId).
        trackUserId = connectingUser.id;
      } else if (matchedUser && connectingUser && connectingUser.role === 'admin') {
        // الأدمن يتصل ببثوث غيره للتجربة: الساعات لصاحب البث المربوط مثل قبل.
        trackUserId = matchedUser.id;
      }
      if (!isOverlay && trackUserId) entry.broadcastTracking = { userId: trackUserId, username: payload.username };
    } catch (err) {
      logger.error('WS Server: failed to resolve broadcast owner:', err);
    }
  }
  if (isOverlay) payload.statsOnly = true;

  // معلومات العرض بصفحة «البثوث الشغّالة الآن» بلوحة الأدمن (بالذاكرة فقط).
  // التحقق من اليوزر بمكتبة الألعاب ما يُعرض — المكتبة مو لعبة. اتصال
  // الأوفرلي يُعرض بس لو جاي من صفحة لعبة: الألعاب اللي ما فيها اتصال تيك توك
  // خاص فيها (حفلة الميلاد، محطة سهيل، المافيا، من الأمبوستر…) اتصالها الوحيد
  // هو الأوفرلي. يبقى بدون ساعات بث (broadcastTracking فوق).
  entry.live = null;
  var overlayOnGame = isOverlay && GAME_PAGE_RE.test(String(payload.page || ''));
  if (payload.source !== 'library' && (!isOverlay || overlayOnGame)) {
    entry.live = buildLiveInfo(platform, payload);
  }

  connector.connect(payload, {
    // reason (اختياري): مثل 'rate_limited' — الواجهة تعرض الرسالة بس لما يكون فيه reason
    onStatus: function (status, message, reason) {
      if (entry.activeConnector === connector) {
        updateLiveStatus(entry, status);
        if (status === 'connected') freeHold(entry, connectionId);
        else if (status === 'error' || status === 'disconnected' || status === 'ended') freeRelease(entry, connectionId);
      }
      // البث انتهى فعلياً في تيك توك (الموصِّل أوقف نفسه بدون إعادة اتصال):
      // يُختَم البث، ويوصل للواجهة كـ 'disconnected' مع reason 'stream_ended'
      // عشان تمسح الاتصال المحفوظ بمكتبة الألعاب وتعرض الرسالة.
      if (status === 'ended') {
        if (entry.activeConnector === connector) {
          if (entry.statsUsername) liveSessionStats.markEnded(entry.statsUsername, connectionId);
          trackBroadcastStatus(entry, 'error');
          entry.activeConnector = null;
          entry.activePlatform = null;
          entry.live = null;
        }
        var endedStatus = builder.buildStatusMessage(platform, 'disconnected', message);
        endedStatus.payload.reason = 'stream_ended';
        sendEnvelope(socket, endedStatus);
        return;
      }
      // حالة متأخرة من موصِّل قديم (استُبدل بطلب اتصال جديد) ما تأثّر على التسجيل.
      if (entry.activeConnector === connector) {
        trackBroadcastStatus(entry, status);
        // إحصائيات البث (زر «عرض إحصائيات البث»): نفس Room ID = نفس البث.
        if (status === 'connected' && entry.statsUsername) {
          liveSessionStats.attach(entry.statsUsername, connector.getRoomId ? connector.getRoomId() : null, connectionId);
        }
      }
      var statusMsg = builder.buildStatusMessage(platform, status, message);
      if (reason) statusMsg.payload.reason = reason;
      sendEnvelope(socket, statusMsg);
    },

    onComment: function (data) {
      // الأوفرلي ما يحتاج التعليقات/الهدايا نفسها — يقرأ الملخص من /api/stream/session-stats.
      // الاستثناء: payload.chat = مكتبة الألعاب والتحكم بالشات مفعّل (js/agp-remote-control.js)
      // → نرسل التعليق مختصر (المعرّف والاسم والنص) عشان أوامر المتحكم توصل.
      if (!isOverlay) sendEnvelope(socket, builder.buildCommentMessage(platform, data.id, data.name, data.text, data.isFollower, data.avatarUrl, data.frame, data.elimCard, data.winCard, data.character, data.entrance, data.characterLook));
      else if (payload.chat && data.text) sendEnvelope(socket, builder.buildCommentMessage(platform, data.id, data.name, data.text, false, null, null, null, null));

      if (entry.live && entry.activeConnector === connector) entry.live.comments++;
      if (entry.statsUsername) liveSessionStats.recordComment(entry.statsUsername, connectionId, data);

      // تجميع بالذاكرة بدل كتابة SQLite فورية — تُفرَّغ دورياً عبر flushAllPendingStats.
      if (entry.activeBroadcastId) {
        ensurePendingStats(entry);
        entry.pendingStats.comments++;
      }
    },

    onGift: function (data) {
      if (!isOverlay) sendEnvelope(socket, builder.buildGiftMessage(platform, data.id, data.name, data.giftName, data.giftValue, data.repeatCount, data.giftId, data.avatarUrl));
      if (entry.live && entry.activeConnector === connector) entry.live.gifts++;
      if (entry.statsUsername) liveSessionStats.recordGift(entry.statsUsername, connectionId, data);

      // قيمة الهدية الفعلية = قيمة الوحدة × عدد التكرار. تجميع بالذاكرة
      // بدل كتابتين SQLite فوريتين لكل هدية.
      if (entry.activeBroadcastId) {
        ensurePendingStats(entry);
        entry.pendingStats.gifts++;
        var totalValue = (Number(data.giftValue) || 0) * (Number(data.repeatCount) || 1);
        entry.pendingStats.giftsValue += totalValue;
      }
    },

    // أول ضغطة من هدية متسلسلة — إشارة مبكرة للعبة فقط (بدون إحصائيات: الهدية تنحسب من onGift عند نهاية التسلسل)
    onGiftStart: function (data) {
      if (!isOverlay) sendEnvelope(socket, builder.buildGiftStartMessage(platform, data.id, data.name, data.giftName, data.giftValue, data.giftId, data.avatarUrl));
    },

    onFollow: function (data) {
      if (!isOverlay) sendEnvelope(socket, builder.buildFollowMessage(platform, data.id, data.name));
      if (entry.statsUsername) liveSessionStats.recordFollow(entry.statsUsername, connectionId, data);

      if (entry.activeBroadcastId) {
        ensurePendingStats(entry);
        entry.pendingStats.follows++;
      }
    },

    // عدد المشاهدين — تخزين فقط بجدول broadcasts، بدون رسالة جديدة للمتصفح.
    // أعلى معدل أحداث قبل الإصلاح؛ يُخزَّن آخر قيمة بالذاكرة فقط (بدون
    // تراكم) وتُكتب دفعة كل STATS_FLUSH_INTERVAL_MS بدل كل حدث فردي.
    onViewerUpdate: function (data) {
      if (entry.live && entry.activeConnector === connector) entry.live.viewers = Number(data.current) || 0;
      if (entry.statsUsername) liveSessionStats.recordViewers(entry.statsUsername, connectionId, data.current, data.totalUsers);
      if (entry.activeBroadcastId) {
        ensurePendingStats(entry);
        entry.pendingStats.viewerCurrent = Number(data.current) || 0;
        entry.pendingStats.viewerTotal = Number(data.totalUsers) || 0;
      }
    },

    // اللايكات (التكبيس): تُرسل للمتصفح على طول، وتُجمَّع لو توالت (LIKE_GAP) ('stream:likeReceived' —
    // شد الحبل وفورمولا ون) مع صورة الحساب، وتُسجَّل للإحصائيات.
    // الشير ودخول المشاهدين — لإحصائيات البث بالذاكرة فقط، بدون رسالة للمتصفح.
    onLike: function (data) {
      if (entry.statsUsername) liveSessionStats.recordLike(entry.statsUsername, connectionId, data);
      // للألعاب اللي تستخدم التكبيس (شد الحبل): 'stream:likeReceived' بالواجهة
      if (isOverlay || !data || !data.id) return;
      likeBuf = likeBuf || {};
      var b = likeBuf[data.id] || (likeBuf[data.id] = { id: data.id, name: data.name, count: 0, avatarUrl: null });
      if (!b.avatarUrl && data.avatarUrls && data.avatarUrls[0]) b.avatarUrl = data.avatarUrls[0];
      b.count += Number(data.count) || 1;
      if (!likeTimer) flushLikes();
    },

    onShare: function (data) {
      if (entry.statsUsername) liveSessionStats.recordShare(entry.statsUsername, connectionId, data);
    },

    onMember: function (data) {
      if (entry.statsUsername) liveSessionStats.recordMember(entry.statsUsername, connectionId, data);
    },

    onSubscribe: function (data) {
      if (entry.statsUsername) liveSessionStats.recordSubscribe(entry.statsUsername, connectionId, data);
    }
  });
}

/**
 * معالجة رسالة "disconnect" واردة من المتصفح.
 */
function handleDisconnectMessage(connectionId, socket, payload) {
  var entry = registry.get(connectionId);
  if (!entry) return;
  entry.libraryCheckSeq = (entry.libraryCheckSeq || 0) + 1; // يلغي أي تحقق مكتبة لسا ما رجع

  if (entry.activeConnector && typeof entry.activeConnector.disconnect === 'function') {
    entry.activeConnector.disconnect();
  }
  freeRelease(entry, connectionId);
  endActiveBroadcastIfAny(entry);

  entry.activeConnector = null;
  entry.activePlatform = null;
  entry.live = null;

  sendEnvelope(socket, builder.buildStatusMessage(payload.platform, 'disconnected'));
}

/**
 * توجيه رسالة واردة صالحة الشكل (بعد التحقق عبر message-schema) إلى
 * المعالج المناسب حسب نوعها. لا يُنفَّذ شيء لأنواع Backend→Browser إن
 * وردت خطأً من المتصفح (تُتجاهَل بصمت).
 */
function routeIncomingMessage(connectionId, socket, message) {
  switch (message.type) {
    case MESSAGE_TYPES.CONNECT:
      handleConnectMessage(connectionId, socket, message.payload);
      break;
    case MESSAGE_TYPES.DISCONNECT:
      handleDisconnectMessage(connectionId, socket, message.payload);
      break;
    default:
      logger.log('WS Server: ignoring unexpected message type from browser:', message.type);
  }
}

/**
 * معالجة بيانات واردة على مقبس اتصال معيّن: تراكم في مخزن مؤقّت خاص
 * بالاتصال، ثم استخراج كل الإطارات المكتملة المتاحة منه بالتتابع.
 */
function attachDataHandler(connectionId, socket) {
  var buffer = Buffer.alloc(0);

  socket.on('data', function (chunk) {
    var liveEntry = registry.get(connectionId);
    if (liveEntry) liveEntry.lastSeenAt = Date.now();
    buffer = Buffer.concat([buffer, chunk]);

    var decoded;
    while ((decoded = frame.tryDecodeFrame(buffer)) !== null) {
      buffer = buffer.slice(decoded.bytesConsumed);

      if (decoded.opcode === frame.OPCODES.CLOSE) {
        socket.write(frame.encodeControlFrame(frame.OPCODES.CLOSE));
        socket.end();
        return;
      }

      if (decoded.opcode === frame.OPCODES.PING) {
        socket.write(frame.encodeControlFrame(frame.OPCODES.PONG));
        continue;
      }

      if (decoded.opcode !== frame.OPCODES.TEXT) continue; // لا دعم لإطارات ثنائية

      var text = decoded.payload.toString('utf8');
      var parsed;

      try {
        parsed = JSON.parse(text);
      } catch (err) {
        logger.log('WS Server: received non-JSON message, ignored.');
        continue;
      }

      if (!schema.isValidEnvelope(parsed)) {
        logger.log('WS Server: received invalid envelope, ignored.', parsed);
        continue;
      }

      routeIncomingMessage(connectionId, socket, parsed);
    }
  });

  // العميل قد ينهي جهته (FIN) دون إطار Close صريح — بدون هذا، يبقى
  // المقبس نصف مفتوح للأبد ولا يُطلَق 'close'، فلا يُنظَّف الاتصال.
  socket.on('end', function () { socket.end(); });

  socket.on('close', function () { cleanupConnection(connectionId); });

  socket.on('error', function (err) {
    logger.error('WS Server: socket error:', err);
    cleanupConnection(connectionId);
  });
}

/**
 * معالجة طلب ترقية (Upgrade) HTTP إلى WebSocket: تحقّق أساسي من
 * الترويسات، حساب مفتاح المصافحة، وكتابة استجابة 101 يدوياً.
 */
function handleUpgrade(req, socket) {
  var key = req.headers['sec-websocket-key'];

  if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') {
    socket.destroy();
    return;
  }

  var acceptKey = handshake.computeAcceptKey(key);
  var responseHeaders = [
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    'Sec-WebSocket-Accept: ' + acceptKey,
    '', ''
  ].join('\r\n');

  socket.write(responseHeaders);

  var connectionId = 'conn_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  registry.register(connectionId, { socket: socket, activeConnector: null, activePlatform: null, activeBroadcastId: null, lastSeenAt: Date.now() });

  attachDataHandler(connectionId, socket);

  logger.log('WS Server: client connected (' + connectionId + '). Total connections: ' + registry.count());
}

module.exports = {
  listLiveConnections: listLiveConnections,

  /**
   * ربط خادم WebSocket بخادم HTTP موجود فعلياً.
   * @param {http.Server} httpServer
   */
  attachWebSocketServer: function (httpServer) {
    httpServer.on('upgrade', function (req, socket) {
      var pathname = (req.url || '').split('?')[0];
      if (pathname === '/ws/room-relay') {
        roomRelay.handleUpgrade(req, socket);
        return;
      }
      if (pathname === '/ws/challenge') {
        require('../challenge/challenge-match').handleUpgrade(req, socket);
        return;
      }
      if (pathname === '/ws/station') {
        require('../station/station-server').handleUpgrade(req, socket);
        return;
      }
      if (pathname === '/ws/mafia') {
        require('../mafia/mafia-server').handleUpgrade(req, socket);
        return;
      }
      if (pathname === '/ws/coverage') {
        require('../coverage/coverage-server').handleUpgrade(req, socket);
        return;
      }
      if (pathname === '/ws/color-match') {
        require('../color-match/cm-server').handleUpgrade(req, socket);
        return;
      }
      if (pathname === '/ws/remote') {
        // «التحكم عن بعد»: جوال المتحكم ↔ صفحة اللعبة عند الستريمر
        require('../remote-control/remote-control-server').handleUpgrade(req, socket);
        return;
      }
      if (pathname === '/ws/phone-room') {
        // «غرفة الجوالات» (اللعب بدون بث): جوالات اللاعبين — phone-room/
        require('../phone-room/phone-room-server').handleUpgrade(req, socket);
        return;
      }
      if (pathname === '/ws/party') {
        require('../party/party-server').handleUpgrade(req, socket);
        return;
      }
      handleUpgrade(req, socket);
    });

    startStatsFlushInterval();
    startHeartbeat();

    logger.log('WS Server: attached to HTTP server, listening for WebSocket upgrades.');
    // الحفلات المجدولة المحفوظة ترجع بعد إعادة التشغيل (مطفأة لو PARTY_ENABLED مو مفعّل)
    try { require('../party/party-server').boot(); } catch (err) { logger.error('Party boot failed:', err); }
    try { require('../mafia/mafia-server').boot(); } catch (err) { logger.error('Mafia boot failed:', err); }
  }
};

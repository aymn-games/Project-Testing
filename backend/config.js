/**
 * AGP BACKEND CONFIG — إعدادات عامة فقط، بدون أي أسرار مكتوبة مباشرة.
 * لا بيانات اعتماد لأي منصة هنا؛ كل قيمة افتراضية آمنة للتطوير المحلي.
 */

'use strict';

module.exports = {
    port: process.env.PORT ? Number(process.env.PORT) : 8787,

    // نطاقات WebSocket المسموحة — فارغة/محلية الآن، تُملأ بنطاق الإنتاج لاحقاً.
    allowedOrigins: [
        'http://localhost',
        'http://127.0.0.1'
    ],

    debug: process.env.NODE_ENV !== 'production',

    // ⚠️ كل بث جديد يتصل فيه السيرفر ينحسب من حد EulerStream «Distinct LIVE
    // rooms per day» (١٠٠ بالباقة المجانية). الاثنين تحت يفتحون اتصالات
    // بث بدون لعبة شغّالة، فمقفولين افتراضياً. لتشغيلهم: القيمة 1 بـRender.
    // اتصال أوفرلي البث بنفسه (source: 'overlay' — js/agp-stream-overlay.js).
    // مقفول = الأوفرلي يعرض بياناته بس من اتصال اللعبة الشغّالة.
    overlayStreamConnect: process.env.OVERLAY_STREAM_CONNECT === '1',
    // سيرفر فيرو المستقل (veyro-server/ — docs/VEYRO_SERVER.md): لو موجود، طلبات فيرو القديمة
    // تتحوّل له (http/veyro-bridge.js) ومراقب الصوت وStreamlabs هنا يوقفون.
    veyroApiUrl: (process.env.VEYRO_API_URL || '').replace(/\/+$/, ''),
    // سر نقل بيانات فيرو لسيرفره (نفس القيمة بالخدمتين) — يُحذف بعد ما يخلص النقل.
    veyroExportSecret: process.env.VEYRO_EXPORT_SECRET || '',
    // سر تفعيل اشتراكات فيرو المشتراة من المتجر (store/veyro-link.js) — نفس القيمة بخدمة veyro-api.
    veyroStoreSecret: process.env.VEYRO_STORE_SECRET || '',
    // مراقب الإحصائيات (stats/stream-stats-watcher.js) — يتصل ببث الستريمرز
    // المفعّل لهم من لوحة الأدمن طول بثهم حتى بدون لعبة.
    streamStatsWatcher: process.env.STREAM_STATS_WATCHER === '1',
    // أدوات الصوت بشاشات Veyro (القارئ الصوتي ومشغّل الأغاني) — stats/screen-audio-watcher.js:
    // يتصل ببث الستريمر لما شاشة فيها أداة صوت مفتوحة بتطبيق البث، حتى بدون لعبة.
    // مفعّل افتراضياً؛ SCREEN_AUDIO_CONNECT=0 يقفله (الأدوات تشتغل وقت اللعبة بس).
    screenAudioConnect: process.env.SCREEN_AUDIO_CONNECT !== '0',
    // مفتاح YouTube Data API v3 للمنصة (بحث مشغّل الأغاني). فارغ = المشغّل معطّل
    // إلا للستريمر اللي حاط مفتاحه الخاص. راجع stats/screen-audio-service.js.
    youtubeApiKey: process.env.YOUTUBE_API_KEY || '',
    // مفتاح Google Cloud Text-to-Speech (القارئ الصوتي). فارغ = القارئ معطّل بأمان.
    googleTtsApiKey: process.env.GOOGLE_TTS_API_KEY || '',
    // زر «اربط Streamlabs» (OAuth) — من تطبيق مسجّل عند Streamlabs. فارغ = الزر مخفي، والربط بلصق
    // الرمز يكمل عادي. الـSecret سري تماماً (Render بس). راجع streamlabs/streamlabs-oauth.js.
    // رمز Socket API لحساب Streamlabs الخاص بالمنصة: كل دونيشن له ينضاف تلقائياً لـ«داعمي
    // المنصة» (supporters/platform-streamlabs.js). سري (Render بس). فارغ = إدخال يدوي بس.
    platformStreamlabsSocketToken: process.env.PLATFORM_STREAMLABS_SOCKET_TOKEN || '',
    streamlabsClientId: process.env.STREAMLABS_CLIENT_ID || '',
    streamlabsClientSecret: process.env.STREAMLABS_CLIENT_SECRET || '',
    streamlabsRedirectUri: process.env.STREAMLABS_REDIRECT_URI || 'https://project-testing-akds.onrender.com/api/streamlabs/oauth/callback',

    // «حفلة عيد الميلاد» (/ws/party) — مطفأة افتراضياً. تشتغل فقط بـ PARTY_ENABLED=1
    // (مفتاح إيقاف: أي مشكلة بالحفلة ← تشيل المتغير والموقع يكمل عادي).
    partyEnabled: process.env.PARTY_ENABLED === '1',
    // مفتاح خاص اختياري لإنشاء حفلة بدون حساب (games/birthday-party/?k=...). الاستريمرز ينشئون بحساب الموقع بدونه.
    partyHostKey: process.env.PARTY_HOST_KEY || '',
    // كم حفلة ممكن تشتغل بنفس الوقت لكل الاستريمرز (الافتراضي 10، كل وحدة لحد 100 ضيف).
    partyMaxRooms: Number(process.env.PARTY_MAX_ROOMS) || 10,

    // ⚠️ لازم يُنشأ من Google Cloud Console — راجع README.md.
    googleClientId: process.env.GOOGLE_CLIENT_ID || '777683353907-hkemaaft5t7mktgtjvlf47ptuqk93qbg.apps.googleusercontent.com',

    // مفتاح Resend API لإيميل استرجاع كلمة المرور. فارغ = الميزة معطّلة بأمان.
    resendApiKey: process.env.RESEND_API_KEY || '',

    // بوت تيليجرام لتنبيهات طلبات التصميم الخاص (من @BotFather). سري تماماً (Render بس).
    // فارغ = التنبيهات معطّلة بأمان. راجع custom-designs/telegram.js.
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',

    // بيانات اعتماد TikTok Login Kit (OAuth 2.0). Client Secret سري تماماً، بلا قيمة افتراضية.
    tiktokClientKey: process.env.TIKTOK_CLIENT_KEY || '',
    tiktokClientSecret: process.env.TIKTOK_CLIENT_SECRET || '',
    tiktokRedirectUri: process.env.TIKTOK_REDIRECT_URI || 'https://project-testing-akds.onrender.com/api/auth/tiktok/oauth/callback',

    // تطبيق كيك (Kick Public API — App Access Token لأحداث البث عبر Webhook
    // على /kick/webhook). السر بلا قيمة افتراضية؛ بدونهما ربط كيك يبقى مطفأ.
    kickClientId: process.env.KICK_CLIENT_ID || '',
    kickClientSecret: process.env.KICK_CLIENT_SECRET || '',
    // رابط رجوع ربط حساب كيك — لازم يكون مضاف حرفياً بإعدادات التطبيق في كيك.
    kickRedirectUri: process.env.KICK_REDIRECT_URI || 'https://project-testing-akds.onrender.com/api/auth/kick/oauth/callback',

    // تطبيق تويتش (dev.twitch.tv/console) — EventSub عبر Webhook على /twitch/webhook،
    // وربط حساب الستريمر (موافقته على قراءة الشات). بدونهما ربط تويتش مطفأ.
    twitchClientId: process.env.TWITCH_CLIENT_ID || '',
    twitchClientSecret: process.env.TWITCH_CLIENT_SECRET || '',
    // لازم يكون مضاف حرفياً بـ OAuth Redirect URLs بإعدادات تطبيق تويتش.
    twitchRedirectUri: process.env.TWITCH_REDIRECT_URI || 'https://project-testing-akds.onrender.com/api/auth/twitch/oauth/callback',
    // رابط استقبال أحداث EventSub (HTTPS على 443، بدون تحويلات).
    twitchWebhookUrl: process.env.TWITCH_WEBHOOK_URL || 'https://project-testing-akds.onrender.com/twitch/webhook',

    // ⚠️ دومين الموقع الفعلي (منفصل عن دومين هذا السيرفر) — لازم يكون مطلقاً
    // لبناء رابط إعادة التوجيه بنهاية تسجيل دخول تيك توك، وإلا يرجّع المستخدم لدومين السيرفر (404).
    frontendBaseUrl: process.env.FRONTEND_BASE_URL || 'https://aymngames.online',

    // ⚠️ مفتاح توقيع HMAC لحماية CSRF بحالة TikTok OAuth. القيمة الافتراضية
    // للتطوير المحلي فقط — يجب ضبط TIKTOK_STATE_SECRET بالإنتاج.
    tiktokStateSecret: process.env.TIKTOK_STATE_SECRET || 'dev-only-insecure-state-secret-change-me',

    // Cloudinary — توقيع الرفع المباشر من المتصفح لمرفقات تذاكر الدعم.
    // API Secret سري تماماً، بلا قيمة افتراضية. فارغ = الرفع معطّل بأمان.
    cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || '',
    cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || '',
    // تقديم ملفات التصاميم مضغوطة من Cloudinary (f_auto,q_auto للصور الثابتة، MP3 للصوت).
    // DESIGNS_OPTIMIZE_DELIVERY=0 يرجّع الروابط الأصلية بدون أي تحويل.
    designsOptimizeDelivery: process.env.DESIGNS_OPTIMIZE_DELIVERY !== '0',

    // المتجر — الدفع حالياً تجريبي (بدون بوابة دفع حقيقية بعد). مقفول
    // افتراضياً للجميع ما عدا الأدمن (عشان ما ينصرف أي منتج مجاناً)؛
    // STORE_MOCK_PAYMENTS=true يفتحه للكل مؤقتاً للتجربة.
    storeMockPayments: process.env.STORE_MOCK_PAYMENTS === 'true',

    // بوابة الدفع بيلينك (backend/store/paylink-client.js). PAYLINK_ENV:
    // test = بيئة التجربة بمفاتيح بيلينك التجريبية، production = الدفع
    // الحقيقي بمفاتيح الحساب. فارغ = بيلينك معطّل (يرجع للدفع التجريبي القديم).
    paylinkEnv: process.env.PAYLINK_ENV || '',
    paylinkApiId: process.env.PAYLINK_API_ID || '',
    paylinkSecretKey: process.env.PAYLINK_SECRET_KEY || '',

    // بوابة الدفع ميسّر (backend/store/moyasar-client.js). MOYASAR_SECRET_KEY
    // سري تماماً، بلا قيمة افتراضية (sk_test_ = تجربة للأدمن، sk_live_ = حقيقي).
    // MOYASAR_MODE=production يفتح الدفع الحقيقي للكل (غير ذلك للأدمن فقط).
    moyasarSecretKey: process.env.MOYASAR_SECRET_KEY || '',
    moyasarMode: process.env.MOYASAR_MODE || '',
    // بوابة الدفع «زيرو» (backend/store/zero-client.js). ZERO_API_KEY سري تماماً
    // (sk_test_ = تجربة للأدمن، sk_live_ = حقيقي). ZERO_MODE=production يفتح
    // الدفع الحقيقي للكل (غير ذلك للأدمن فقط).
    zeroApiKey: process.env.ZERO_API_KEY || '',
    zeroMode: process.env.ZERO_MODE || '',
    // أي بوابة يستخدمها المتجر: moyasar | paylink | zero. فارغ = أول وحدة مفعّلة بهذا الترتيب.
    paymentGateway: process.env.PAYMENT_GATEWAY || '',

    // اشتراك الستريمر (backend/subscriptions/subscription-service.js):
    // قفل ربط البث (كل الألعاب) لمن ما عنده اشتراك فعّال. SUBSCRIPTION_GRACE_DAYS
    // = أيام سماح بعد الانتهاء قبل القفل.
    // SUBSCRIPTION_ENFORCEMENT: 'true' = القفل شغّال الحين، 'false' = مطفي دائماً،
    // فاضي = يشتغل تلقائياً من SUBSCRIPTION_START_AT (الافتراضي 1 ديسمبر 2026
    // منتصف الليل بتوقيت السعودية). القرار نفسه بـsubscription-service.js isEnforced().
    subscriptionEnforcement: process.env.SUBSCRIPTION_ENFORCEMENT === 'true' ? true : process.env.SUBSCRIPTION_ENFORCEMENT === 'false' ? false : null,
    subscriptionStartAt: Date.parse(process.env.SUBSCRIPTION_START_AT || '2026-12-01T00:00:00+03:00') || Date.parse('2026-12-01T00:00:00+03:00'),
    subscriptionGraceDays: Math.max(0, parseInt(process.env.SUBSCRIPTION_GRACE_DAYS || '3', 10) || 0),
    // الدقائق المجانية اليومية لغير المشتركين بعد بدء القفل (subscriptions/free-minutes-service.js).
    // شرط المباراة المحسوبة (points/points-service.js matchQualifies): نقاط الخبرة وعملات أيمن
    // والفوز تنحسب بس لمباراة فيها MATCH_MIN_PLAYERS لاعب على الأقل وتطول MATCH_MIN_MINUTES دقيقة —
    // يمنع تجميع الفوز بمباريات صغيرة وسريعة (2–3 لاعبين).
    matchMinPlayers: Math.max(1, parseInt(process.env.MATCH_MIN_PLAYERS || '4', 10) || 4),
    matchMinMinutes: Math.max(0, Number(process.env.MATCH_MIN_MINUTES || '3') || 0),
    freeDailyMinutes: Math.max(0, parseInt(process.env.FREE_DAILY_MINUTES || '30', 10) || 0),
    // رابط هذا السيرفر نفسه (لإشعارات بوابة الدفع).
    publicApiBaseUrl: process.env.PUBLIC_API_BASE_URL || 'https://project-testing-akds.onrender.com',

    // مفتاح توقيع روابط "إحصائيات مبيعات الاستريمر" (streamer-stats.html?s=..&t=..).
    // اختياري: فارغ = مفتاح عشوائي يُولَّد مرة وحدة ويُحفظ بقاعدة البيانات.
    storeStatsSecret: process.env.STORE_STATS_SECRET || '',

    // إيميل الأدمن لإشعارات تذاكر الدعم الجديدة/ردود المستخدمين. فارغ = لا إشعار.
    supportAdminEmail: process.env.SUPPORT_ADMIN_EMAIL || '',

    // رابط خادم «بلياردو ٨» (مستودع ونطاق منفصل) — زر «دخول غرفة» يسأله
    // هل الروم موجود (rooms/room-lookup-service.js). فارغ = الفحص معطّل.
    billiardsApiBaseUrl: process.env.BILLIARDS_API_BASE_URL || '',

    // قيم مبدئية فقط، لا منطق تطبيق فعلي بعد (راجع utils/rate-limiter.js).
    rateLimits: {
        maxMessagesPerSecondPerConnection: 20
    },

    // ⚠️ الجلسات تُمرَّر عبر Authorization Bearer فقط (لا كوكيز)، فلا خطر
    // CSRF من قبول أي أصل — لذلك الافتراضي '*'. يمكن تضييقه عبر CORS_ORIGINS.
    corsAllowedOrigins: process.env.CORS_ORIGINS
        ? process.env.CORS_ORIGINS.split(',').map(function (s) { return s.trim(); }).filter(Boolean)
        : ['*']
};

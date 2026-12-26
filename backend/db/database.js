/**
 * AGP DATABASE — قاعدة بيانات دائمة (SQLite عبر better-sqlite3). ملف واحد
 * على القرص (agp-data.sqlite)، لا سيرفر قاعدة بيانات منفصل.
 *
 * ⚠️ Render يمسح أي ملفات محلية غير موجودة على قرص دائم مُرفَق صراحةً، في
 *   كل إعادة نشر أو استيقاظ بعد خمول — سبب اختفاء الحسابات الملاحَظ سابقاً.
 *   الحل: إرفاق قرص دائم بمسار وصل `/var/data` (خطة مدفوعة). لو ذلك
 *   المسار موجود، قاعدة البيانات تُخزَّن فيه تلقائياً؛ غير ذلك ترجع لملف
 *   بجانب مجلد backend/.
 *
 * الجداول:
 *   users          — حسابات الستريمرز (+ حساب أدمن واحد)
 *   sessions       — جلسات تسجيل الدخول (Token مؤقّت لكل تسجيل دخول)
 *   broadcasts     — سجل كل بث مباشر رُبط بالمنصة (بداية/نهاية + إحصائياته)
 *   announcement   — إعلان/تنبيه واحد يديره الأدمن، يظهر للزوار بالصفحة
 *                    الرئيسية — راجع backend/announcements/announcement-service.js
 *   frame_catalog  — كتالوج الإطارات الثابتة (تلقائية/خاصة + 7 مستويات) —
 *                    راجع backend/collectibles/collectibles-service.js
 *   custom_frames  — إطارات حصرية حرة يرفعها الأدمن ويمنحها لأي مستخدم
 *   user_frames    — ملكية/تفعيل الإطارات لكل مستخدم
 *   user_entrances — الدخولية النشطة (أنيميشن + نص) لكل مستخدم
 *   user_elim_cards — بطاقات الإقصاء المملوكة (منح يدوي من الأدمن)، وحدة مفعّلة كحد أقصى
 *   user_win_cards — بطاقات الفوز المملوكة (منح يدوي من الأدمن)، وحدة مفعّلة كحد أقصى
 *   user_points    — نقاط اللاعب الإجمالية + سقف يومي — راجع
 *                    backend/points/points-service.js
 *   streamer_levels — كتالوج مستويات "SP" (نقاط الستريمر) القابلة
 *                    للتعديل من الأدمن — راجع backend/points/streamer-level-service.js
 *                    [0.45.0]
 *   supporters     — سجل داعمي المنصة (اسم/رسالة/مبلغ) — تلقائي من Streamlabs أو يدوي من
 *                    الأدمن حالياً (لا ربط تلقائي مع منصة كريترز/دكان
 *                    تب بعد، بانتظار رد الدعم الفني منهم) — راجع
 *                    backend/supporters/supporters-service.js
 *   site_theme     — ثيم ألوان مؤقت للمناسبات (اليوم الوطني، يوم
 *                    التأسيس...)، صف واحد ثابت يُفعَّل/يُعطَّل من الأدمن
 *                    — راجع backend/theme/site-theme-service.js
 *   letters_cell_questions_draft — مسودة بنك أسئلة "خلية الحروف" المشتركة
 *                    بين كل من عنده صلاحية إدارتها، صف واحد ثابت يُستبدَل
 *                    بالكامل مع كل حفظ من لوحة admin-questions.html —
 *                    راجع backend/letters-cell/letters-cell-questions-service.js
 *   ranking_snapshots — تصنيف كل أسبوع منتهي محفوظ كما هو (توب الاستريمرز
 *                    بالساعات واللاعبين بالفوز) لتبويب «الأسبوع الماضي» —
 *                    راجع backend/stats/last-week-ranking-service.js
 *   platform_stats_cache — أرقام حقيقية مُجمَّعة لقسم "الأرقام" بالصفحة
 *                    الرئيسية (حسابات مسجّلة، استريمرز نشطين، مشاهدين...)،
 *                    محسوبة من الجداول الفعلية ومخزَّنة مؤقتاً (٣ أيام) —
 *                    راجع backend/stats/platform-stats-service.js
 *   tickets / ticket_messages — تذاكر "الدعم والاقتراحات" ورسائلها —
 *                    راجع backend/support/support-service.js
 *   stream_screens — «شاشات البث» (تصميم + رمز رابط لكل شاشة) — ينشأ من
 *                    backend/stats/stream-screens-service.js
 *   coin_*         — عملات أيمن (المحافظ، سجل الحركات، الحد اليومي، متجر
 *                    العملات والاسترداد) — تنشأ من backend/coins/coins-service.js
 *   store_*        — المتجر: تصنيفات/استريمرز/منتجات/أكواد خصم/طلبات/
 *                    مقتنيات المشتري/المفضلة — راجع backend/store/store-service.js
 * ==========================================================================
 */

'use strict';

var fs = require('fs');
var path = require('path');
var Database = require('better-sqlite3');
var logger = require('../utils/logger');

var RENDER_DISK_MOUNT_PATH = '/var/data';
var DB_DIR = fs.existsSync(RENDER_DISK_MOUNT_PATH) ? RENDER_DISK_MOUNT_PATH : path.join(__dirname, '..');
var DB_PATH = path.join(DB_DIR, 'agp-data.sqlite');

// logger.info() عمداً وليس logger.log(): يظهر حتى بالإنتاج (config.debug=false)
// لأن مسار قاعدة البيانات الفعلي معلومة تشغيلية حرجة.
logger.info('Database: using ' + (DB_DIR === RENDER_DISK_MOUNT_PATH ? 'persistent Render disk' : 'local (non-persistent) path') + ' — ' + DB_PATH);

var db = new Database(DB_PATH);
db.pragma('journal_mode = WAL'); // أداء أفضل مع كتابة متزامنة أثناء البث

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT,
        google_id TEXT UNIQUE,
        tiktok_username TEXT,
        tiktok_verified INTEGER NOT NULL DEFAULT 0,
        tiktok_verification_code TEXT,
        custom_id TEXT UNIQUE,
        is_streamer INTEGER NOT NULL DEFAULT 0,
        permissions TEXT NOT NULL DEFAULT '{}',
        role TEXT NOT NULL DEFAULT 'streamer' CHECK(role IN ('admin', 'streamer')),
        created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS broadcasts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        tiktok_username TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        ended_at INTEGER,
        comments_count INTEGER NOT NULL DEFAULT 0,
        gifts_count INTEGER NOT NULL DEFAULT 0,
        gifts_value_total INTEGER NOT NULL DEFAULT 0,
        follows_count INTEGER NOT NULL DEFAULT 0,
        players_joined_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_broadcasts_user ON broadcasts(user_id);
    -- ⚠️ فهرس بمطابقة غير حساسة لحالة الأحرف (COLLATE NOCASE) — استعلامات
    -- findVerifiedUserByTikTok/getEquippedFrameForVerifiedTikTok تُستدعى
    -- على كل تعليق وارد من الشات المباشر؛ لفّها بـLOWER(column) كان يُبطِل
    -- أي فهرس عادي فيضطر لمسح الجدول تسلسلياً لكل تعليق، ما يوقف حلقة
    -- الأحداث بـNode (استعلام better-sqlite3 متزامن). استخدام
    -- "= ? COLLATE NOCASE" بدل LOWER() مع هذا الفهرس يحل المشكلة.
    CREATE INDEX IF NOT EXISTS idx_users_tiktok_username_nocase ON users(tiktok_username COLLATE NOCASE);

    -- إعلان/تنبيه واحد يديره الأدمن، يظهر للزوار بالصفحة الرئيسية. صف
    -- واحد ثابت (id = 1) يُستبدَل بالكامل مع كل نشر جديد.
    CREATE TABLE IF NOT EXISTS announcement (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        text TEXT,
        image_filename TEXT,
        active INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER
    );

    -- نظام المقتنيات (إطارات + دخوليات) والنقاط/المستويات.

    -- كتالوج الإطارات الثابتة/المحجوزة: 4 صفوف "خاصة" (تُمنح تلقائياً أو
    -- يدوياً وتأتي مع دخولية + توهج)، و7 صفوف "مستوى" (تُفتح تلقائياً عند
    -- بلوغ عدد النقاط الذي يحدده الأدمن).
    CREATE TABLE IF NOT EXISTS frame_catalog (
        slug TEXT PRIMARY KEY,
        image_filename TEXT NOT NULL,
        display_name_ar TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL CHECK(kind IN ('special', 'level')),
        level_points_required INTEGER,
        bundles_entrance INTEGER NOT NULL DEFAULT 0,
        default_entrance_template TEXT,
        default_entrance_text TEXT
    );

    -- إطارات حصرية بأسماء ملفات حرة يرفعها الأدمن، خارج الكتالوج الثابت.
    CREATE TABLE IF NOT EXISTS custom_frames (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        image_filename TEXT NOT NULL,
        display_name_ar TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
    );

    -- ملكية الإطارات لكل مستخدم. frame_type يحدد المصدر ('catalog' يشير
    -- إلى frame_catalog.slug، 'custom' يشير إلى custom_frames.id، كلاهما
    -- عبر frame_ref). equipped = الإطار الظاهر حالياً (واحد فقط لكل
    -- مستخدم — يُطبَّق بمنطق التطبيق، لا قيد قاعدة بيانات).
    CREATE TABLE IF NOT EXISTS user_frames (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        frame_type TEXT NOT NULL CHECK(frame_type IN ('catalog', 'custom')),
        frame_ref TEXT NOT NULL,
        granted_by TEXT NOT NULL DEFAULT 'admin_manual',
        equipped INTEGER NOT NULL DEFAULT 0,
        granted_at INTEGER NOT NULL,
        UNIQUE(user_id, frame_type, frame_ref)
    );

    -- الدخوليات اللي يملكها المستخدم (منح يدوي من الأدمن، مثل الإطارات) —
    -- مفتاحها من ENTRANCE_CATALOG بـcollectibles-service.js (nitro/royal/princess/storm/notes).
    CREATE TABLE IF NOT EXISTS user_owned_entrances (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        entrance_key TEXT NOT NULL,
        granted_by TEXT NOT NULL DEFAULT 'admin_manual',
        granted_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, entrance_key)
    );

    -- الدخولية المفعّلة لكل مستخدم — صف واحد: المفتاح (لازم يكون من اللي
    -- يملكها) + النص + اللون، واللاعب يعدّلها من بروفايله.
    CREATE TABLE IF NOT EXISTS user_entrances (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        template_key TEXT NOT NULL,
        entrance_text TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT 'admin_manual',
        updated_at INTEGER NOT NULL
    );

    -- أكواد استرداد الإطارات — يولّدها الأدمن (كل كود مربوط بإطار واحد)
    -- وتُباع بمتجر خارجي، والعميل يستردها من قسم المقتنيات ببروفايله.
    -- redeemed_at = NULL يعني الكود لم يُستخدَم بعد. redeemed_by بدون
    -- FOREIGN KEY عمداً: حذف الحساب لا يجب أن يُرجع الكود كأنه غير مستخدَم.
    CREATE TABLE IF NOT EXISTS frame_codes (
        code TEXT PRIMARY KEY,
        frame_type TEXT NOT NULL CHECK(frame_type IN ('catalog', 'custom')),
        frame_ref TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        redeemed_by INTEGER,
        redeemed_at INTEGER
    );

    -- بطاقات الإقصاء المملوكة — صف لكل (مستخدم، بطاقة)، نفس نمط user_frames:
    -- المستخدم يقدر يملك أكثر من بطاقة (منح/سحب يدوي من الأدمن). card_key
    -- يشير لتصميم البطاقة (الصور والمواضع بـjs/agp-elim-card.js، المفاتيح
    -- المسموحة بـcollectibles-service.js). enabled = البطاقة المفعّلة حالياً
    -- (واحدة فقط لكل مستخدم أو ولا وحدة — يُطبَّق بمنطق التطبيق).
    CREATE TABLE IF NOT EXISTS user_elim_cards (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        card_key TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 0,
        granted_by TEXT NOT NULL DEFAULT 'admin_manual',
        granted_at INTEGER NOT NULL,
        UNIQUE(user_id, card_key)
    );

    -- بطاقات الفوز — نفس شكل user_elim_cards (التصميم بـjs/agp-win-card.js،
    -- المفاتيح المسموحة بـcollectibles-service.js).
    CREATE TABLE IF NOT EXISTS user_win_cards (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        card_key TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 0,
        granted_by TEXT NOT NULL DEFAULT 'admin_manual',
        granted_at INTEGER NOT NULL,
        UNIQUE(user_id, card_key)
    );

    -- لون الباكج اللي يختاره صاحبه (مثلاً الزنبق الأحمر: أزرق/بنفسجي...) — صف لكل
    -- مستخدم وباكج (skin)، ويطبق على الإطار وبطاقتي الإقصاء والفوز مع بعض.
    -- الألوان المسموحة لكل باكج بـSKIN_COLORS بـbackend/collectibles/collectibles-service.js.
    CREATE TABLE IF NOT EXISTS user_skin_colors (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        skin TEXT NOT NULL,
        color TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, skin)
    );

    -- شخصية الأنمي (VRM) اللي يختارها المستخدم من المقتنيات تظهر معه بالألعاب الثري دي
    -- (assets/characters/ — docs/CHARACTERS.md). صف واحد لكل مستخدم؛ ما فيه صف = شكل عشوائي.
    CREATE TABLE IF NOT EXISTS user_characters (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK(kind IN ('girl', 'boy')),
        updated_at INTEGER NOT NULL
    );

    -- أكواد استرداد بطاقات الإقصاء والفوز — نفس فكرة frame_codes (وبنفس صيغة
    -- الكود AGP-XXXX-XXXX، والكود فريد عبر الجدولين)، بجدول منفصل بدل تعديل
    -- قيد CHECK(frame_type ...) بـframe_codes (يتطلب إعادة بناء الجدول بـSQLite).
    -- card_kind: 'elim' (user_elim_cards) أو 'win' (user_win_cards).
    CREATE TABLE IF NOT EXISTS card_codes (
        code TEXT PRIMARY KEY,
        card_kind TEXT NOT NULL CHECK(card_kind IN ('elim', 'win')),
        card_key TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        redeemed_by INTEGER,
        redeemed_at INTEGER
    );

    -- أكواد استرداد الدخوليات — نفس فكرة card_codes (صيغة AGP-XXXX-XXXX وفريدة عبر
    -- كل جداول الأكواد). entrance_key = مفتاح الدخولية (ENTRANCE_CATALOG بـcollectibles-service.js).
    CREATE TABLE IF NOT EXISTS entrance_codes (
        code TEXT PRIMARY KEY,
        entrance_key TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        redeemed_by INTEGER,
        redeemed_at INTEGER,
        burned_at INTEGER
    );

    -- الباكجات: مجموعة عناصر (إطارات/بطاقات إقصاء/بطاقات فوز) تُمنح كلها بكود
    -- واحد. items = JSON مصفوفة {kind:'frame',frameType,frameRef} أو
    -- {kind:'elim'|'win',cardKey}.
    CREATE TABLE IF NOT EXISTS bundles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        items TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );

    -- أكواد الباكجات — نفس صيغة الأكواد الثانية (فريدة عبر الجداول الثلاثة).
    CREATE TABLE IF NOT EXISTS bundle_codes (
        code TEXT PRIMARY KEY,
        bundle_id INTEGER NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        redeemed_by INTEGER,
        redeemed_at INTEGER,
        burned_at INTEGER
    );

    -- أكواد "اختيار إطار": كود واحد يستخدمه أكثر من شخص (حتى max_uses)، وكل
    -- واحد يختار إطار بنفسه من كل الإطارات عدا المستثناة (excluded = JSON
    -- مصفوفة مفاتيح "catalog:<slug>" / "custom:<id>"). نفس صيغة الأكواد
    -- الثانية وفريد عبرها. كل مستخدم يستخدم الكود مرة وحدة.
    CREATE TABLE IF NOT EXISTS choice_codes (
        code TEXT PRIMARY KEY,
        max_uses INTEGER NOT NULL,
        uses INTEGER NOT NULL DEFAULT 0,
        excluded TEXT NOT NULL DEFAULT '[]',
        note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        burned_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS choice_code_redemptions (
        code TEXT NOT NULL,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        frame_type TEXT NOT NULL,
        frame_ref TEXT NOT NULL,
        redeemed_at INTEGER NOT NULL,
        PRIMARY KEY (code, user_id)
    );
    -- جوائز فوز مباريات البثين: كل مباراة تنتهي بفائز تنشئ كود اختيار إطار
    -- (choice_codes) لستريمر الفريق الفائز، ويظهر له ببروفايله (أكواد جوائز الفوز).
    CREATE TABLE IF NOT EXISTS challenge_reward_codes (
        code TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        match_id TEXT NOT NULL,
        game TEXT NOT NULL,
        team_name TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
    );

    -- كتالوج مستويات "SP" (نقاط الستريمر) — عتبات قابلة للتعديل من الأدمن.
    -- جدول منفصل عن frame_catalog بدل تعديل قيد CHECK(kind IN (...))
    -- الحالي (يتطلب إعادة بناء الجدول بالكامل بـSQLite).
    CREATE TABLE IF NOT EXISTS streamer_levels (
        slug TEXT PRIMARY KEY,
        display_name_ar TEXT NOT NULL DEFAULT '',
        min_sp INTEGER NOT NULL,
        sort_order INTEGER NOT NULL
    );

    -- نقاط اللاعب الإجمالية (تحدد المستوى) + تتبّع سقف يومي (300 نقطة/يوم
    -- كحد أقصى — today_date/today_earned يُصفَّران تلقائياً عند تغيّر اليوم).
    CREATE TABLE IF NOT EXISTS user_points (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        total_points INTEGER NOT NULL DEFAULT 0,
        today_date TEXT,
        today_earned INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_user_frames_user ON user_frames(user_id);

    -- سجل داعمي المنصة — كل صف تبرّع/دعم واحد، إدخال يدوي من الأدمن.
    CREATE TABLE IF NOT EXISTS supporters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        message TEXT NOT NULL DEFAULT '',
        amount REAL NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_supporters_created ON supporters(created_at);

    -- شركاء الإبداع — يربط حساب مسجَّل بفئة (أصحاب أفكار / فريق تطوير).
    -- لا نخزّن اسم أو صورة هنا؛ تُقرأ حيّة من users عند العرض (JOIN).
    CREATE TABLE IF NOT EXISTS creative_partners (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category TEXT NOT NULL CHECK (category IN ('idea', 'dev')),
        created_at INTEGER NOT NULL,
        UNIQUE(user_id, category)
    );
    CREATE INDEX IF NOT EXISTS idx_creative_partners_category ON creative_partners(category);

    -- ثيم ألوان مؤقت للمناسبات — صف واحد ثابت (id = 1)، يُستبدَل بالكامل
    -- مع كل تفعيل جديد. active = 0 يعني الموقع بألوانه الافتراضية.
    CREATE TABLE IF NOT EXISTS site_theme (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        active INTEGER NOT NULL DEFAULT 0,
        preset_key TEXT,
        accent TEXT,
        accent_2 TEXT,
        accent_pink TEXT,
        updated_at INTEGER
    );

    -- مسودة بنك أسئلة "خلية الحروف" المشتركة — صف واحد ثابت (id = 1)
    -- يُستبدَل بالكامل مع كل حفظ. هذا هو ما تعرضه admin-questions.html
    -- فعلياً (بدل نسخة محلية بالمتصفح فقط)، فتبقى الأسئلة المضافة محفوظة
    -- ومرئية لأي أدمن آخر حتى قبل تنزيل questions-bank.json ورفعه لـGitHub.
    CREATE TABLE IF NOT EXISTS letters_cell_questions_draft (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        data TEXT NOT NULL,
        updated_by INTEGER,
        updated_at INTEGER NOT NULL
    );

    -- أرقام "المنصة/الاستريمرز/اللاعبين" الحقيقية بالصفحة الرئيسية — صف
    -- واحد ثابت (id = 1) يخزّن آخر حساب فعلي، ويُعاد حسابه من قاعدة
    -- البيانات مرة كل ٣ أيام كحد أقصى (راجع backend/stats/platform-
    -- stats-service.js) بدل حساب مُكلف بكل زيارة للصفحة الرئيسية.
    CREATE TABLE IF NOT EXISTS platform_stats_cache (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        data TEXT NOT NULL,
        computed_at INTEGER NOT NULL
    );

    -- نسخة محفوظة من التصنيف الأسبوعي بعد ما يخلص الأسبوع (قبل ما يتصفر
    -- العرض): صف لكل أسبوع منتهي — راجع backend/stats/last-week-ranking-service.js
    CREATE TABLE IF NOT EXISTS ranking_snapshots (
        period_start INTEGER PRIMARY KEY,
        period_end INTEGER NOT NULL,
        data TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );

    -- ساعات البث الفعلية = وقت المباريات المكتملة فقط (من بدايتها لإعلان
    -- الفائز) أثناء بث مباشر. راجع backend/points/streamer-hours.js
    CREATE TABLE IF NOT EXISTS streamer_match_time (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        started_at INTEGER NOT NULL,
        ended_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_streamer_match_time_user ON streamer_match_time(user_id);

    -- تعديل يدوي لساعات الاستريمر من لوحة الأدمن (تعويض ساعات ما انحسبت، أو
    -- خصم لتصحيح خطأ). ms بالموجب = إضافة، بالسالب = خصم. effective_at = اليوم
    -- اللي تنحسب فيه (يحدد أسبوع التصنيف). راجع backend/points/streamer-hours.js
    CREATE TABLE IF NOT EXISTS streamer_hours_adjustments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        ms INTEGER NOT NULL,
        effective_at INTEGER NOT NULL,
        reason TEXT,
        admin_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_streamer_hours_adj_user ON streamer_hours_adjustments(user_id);

    -- سجل الجولات المكتملة لكل لاعب (صف لكل جولة) — لتصنيف "توب اللاعبين"
    -- الأسبوعي بالرئيسية (getTopPlayersByWins بـpoints-service.js). العدّادات
    -- التراكمية بـuser_points تبقى كما هي للبروفايل.
    CREATE TABLE IF NOT EXISTS player_rounds_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        won INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_player_rounds_log_created ON player_rounds_log(created_at);

    -- عدد المشاركين بكل مباراة يشغّلها الاستريمر (صف لكل مباراة) — لتصنيف
    -- "الأكثر مشاركات" الأسبوعي بتوب الاستريمرز (getTopStreamersByParticipations
    -- بـauth-service.js). يُعبّى من /api/points/round-complete.
    CREATE TABLE IF NOT EXISTS streamer_participations_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        participants INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_streamer_participations_log_created ON streamer_participations_log(created_at);

    -- إعدادات عامة بسيطة (مفتاح/قيمة).
    CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );

    -- «التحكم عن بعد»: الستريمر يعطي يوزرات تيك توك صلاحية تشغيل ألعابه
    -- من جوالهم (control.html) أو بأوامر الشات. راجع backend/remote-control/.
    -- enabled بالأول = المفتاح العام للستريمر، وبالثاني = لكل متحكم لحاله.
    CREATE TABLE IF NOT EXISTS remote_control_settings (
        streamer_id INTEGER PRIMARY KEY,
        enabled INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS remote_controllers (
        streamer_id INTEGER NOT NULL,
        tiktok_username TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (streamer_id, tiktok_username)
    );
    CREATE INDEX IF NOT EXISTS idx_remote_controllers_user ON remote_controllers(tiktok_username);

    -- «فريقك»: لاعبين ينضمون لفريق ستريمر من الموقع (دخول مباشر، واللاعب
    -- يقدر يكون بأكثر من فريق). راجع backend/teams/team-service.js.
    CREATE TABLE IF NOT EXISTS team_members (
        streamer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        member_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        joined_at INTEGER NOT NULL,
        PRIMARY KEY (streamer_id, member_id)
    );
    CREATE INDEX IF NOT EXISTS idx_team_members_member ON team_members(member_id);
    -- «مجتمعي»: شات الفريق (streamer_id = صاحب الفريق) + الإشراف (backend/community/team-chat-service.js)
    CREATE TABLE IF NOT EXISTS team_chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        streamer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        deleted_at INTEGER,
        deleted_by INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_team_chat_team ON team_chat_messages(streamer_id, id);
    CREATE TABLE IF NOT EXISTS team_chat_moderators (
        streamer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        added_at INTEGER NOT NULL,
        PRIMARY KEY (streamer_id, user_id)
    );
    -- until = 0 كتم دائم (لين يفكه مشرف)
    CREATE TABLE IF NOT EXISTS team_chat_mutes (
        streamer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        until INTEGER NOT NULL,
        by_user_id INTEGER,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (streamer_id, user_id)
    );
    -- آخر رسالة قرأها العضو بشات كل فريق (لعدّاد غير المقروء)
    CREATE TABLE IF NOT EXISTS team_chat_reads (
        streamer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        last_id INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (streamer_id, user_id)
    );
    -- «مجتمعي»: الأصدقاء والرسائل الخاصة (backend/community/friends-service.js)
    -- user_a < user_b دائماً. status: pending | accepted
    CREATE TABLE IF NOT EXISTS friendships (
        user_a INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        user_b INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        requested_by INTEGER NOT NULL,
        status TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        accepted_at INTEGER,
        PRIMARY KEY (user_a, user_b)
    );
    CREATE INDEX IF NOT EXISTS idx_friendships_b ON friendships(user_b);
    CREATE TABLE IF NOT EXISTS user_blocks (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, blocked_id)
    );
    CREATE TABLE IF NOT EXISTS direct_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        read_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_dm_pair ON direct_messages(from_id, to_id, id);
    CREATE INDEX IF NOT EXISTS idx_dm_unread ON direct_messages(to_id, read_at);

    -- منح كود جائزة فوز من الستريمر لعضو بفريقه: المنح يحجز استخدام واحد من
    -- رصيد الكود (choice_codes.uses)، واللاعب يسترده من بروفايله ويختار إطاره.
    CREATE TABLE IF NOT EXISTS code_grants (
        code TEXT NOT NULL,
        from_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        to_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        redeemed_at INTEGER,
        PRIMARY KEY (code, to_user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_code_grants_to ON code_grants(to_user_id);

    -- اشتراك الستريمر (backend/subscriptions/subscription-service.js): مدة
    -- وتعليق (واحد لكل شهر، 5 أيام بحد أقصى)، وأكواد تفعيل يولّدها الأدمن.
    CREATE TABLE IF NOT EXISTS streamer_subscriptions (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        started_at INTEGER NOT NULL,
        ends_at INTEGER NOT NULL,
        months_total INTEGER NOT NULL,
        pauses_allowed INTEGER NOT NULL,
        pauses_used INTEGER NOT NULL DEFAULT 0,
        paused_total_ms INTEGER NOT NULL DEFAULT 0,
        paused_at INTEGER,
        pause_until INTEGER,
        updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS subscription_codes (
        code TEXT PRIMARY KEY,
        months INTEGER NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        redeemed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        redeemed_at INTEGER,
        burned_at INTEGER
    );
    -- سجل أحداث اشتراك الستريمر (تفعيل/تمديد/تجديد/تعليق/فك/تعديل أدمن...).
    -- source: code | store | admin | user | system — ref: الكود أو رقم الطلب.
    CREATE TABLE IF NOT EXISTS subscription_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        source TEXT NOT NULL,
        ref TEXT,
        months INTEGER NOT NULL DEFAULT 0,
        days INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_subscription_events_user ON subscription_events(user_id, created_at);
    -- باقات الاشتراك (الأدمن يضيف/يعدّل: شهر، شهرين، 3 أشهر، سنة...). المفتاح = عدد الأشهر.
    CREATE TABLE IF NOT EXISTS subscription_plans (
        months INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        pauses INTEGER NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        updated_at INTEGER NOT NULL
    );

    -- إعلانات «تطلع مرة وحدة» لكل حساب (مثل «وش الجديد بالمافيا»). راجع backend/notices/seen-notices.js
    CREATE TABLE IF NOT EXISTS user_seen_notices (
        user_id TEXT NOT NULL,
        notice TEXT NOT NULL,
        seen_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, notice)
    );

    -- نظام "الدعم والاقتراحات" — تذكرة لكل طلب، ورسائلها بجدول منفصل.
    -- راجع backend/support/support-service.js
    CREATE TABLE IF NOT EXISTS tickets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL CHECK (type IN ('suggestion', 'question', 'bug')),
        title TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'closed')),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        last_reply_by TEXT NOT NULL DEFAULT 'user' CHECK (last_reply_by IN ('user', 'admin'))
    );
    CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_tickets_status_updated ON tickets(status, updated_at);

    -- attachments: JSON [{url, public_id, resource_type, format, name, bytes}]
    -- — روابط Cloudinary فقط (الملف نفسه لا يمر بالسيرفر).
    CREATE TABLE IF NOT EXISTS ticket_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
        sender TEXT NOT NULL CHECK (sender IN ('user', 'admin')),
        body TEXT NOT NULL,
        attachments TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages(ticket_id, created_at);

    -- المتجر (frames.html / pricing.html / admin-store.html / streamer-stats.html) — راجع
    -- backend/store/store-service.js. كل الأسعار بالريال السعودي.
    -- kind: normal = تصنيف عادي، streamers = تصنيف "إطارات الاستريمرز"
    -- (منتجاته مربوطة باستريمر)، bundles = تصنيف الباكجات.
    CREATE TABLE IF NOT EXISTS store_categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'normal' CHECK (kind IN ('normal', 'streamers', 'bundles')),
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS store_streamers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        tiktok_user TEXT NOT NULL DEFAULT '',
        avatar_url TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
    );

    -- تصنيفات داخل صفحة كل استريمر (مثل: إطارات البث / إطارات المعارك).
    CREATE TABLE IF NOT EXISTS store_streamer_subcats (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        streamer_id INTEGER NOT NULL REFERENCES store_streamers(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );

    -- old_price/off_pct = عرض فعّال على المنتج. bundle_items = JSON [productId]
    -- للباكجات فقط. plan = باقات برنامج الاستريمرز (basic/mid/full) — hidden=1
    -- ما تظهر بشبكة المتجر. delivery = وش ينضاف لمقتنيات المشتري بعد الدفع:
    -- '' بدون، 'frame' إطار بروفايل بصورة المنتج، 'catalog:<slug>' إطار من
    -- الكتالوج، 'elim:<key>' بطاقة إقصاء، 'win:<key>' بطاقة فوز. custom_frame_id
    -- = صف custom_frames المستخدم لتسليم 'frame' (يُنشأ تلقائياً أول شراء).
    CREATE TABLE IF NOT EXISTS store_products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category_id INTEGER,
        name TEXT NOT NULL,
        price REAL NOT NULL DEFAULT 0,
        old_price REAL,
        off_pct INTEGER,
        badge TEXT NOT NULL DEFAULT '',
        image_url TEXT NOT NULL DEFAULT '',
        streamer_id INTEGER,
        streamer_subcat_id INTEGER,
        bundle_items TEXT,
        plan TEXT,
        hidden INTEGER NOT NULL DEFAULT 0,
        delivery TEXT NOT NULL DEFAULT '',
        custom_frame_id INTEGER,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_store_products_category ON store_products(category_id);
    CREATE INDEX IF NOT EXISTS idx_store_products_streamer ON store_products(streamer_id);

    CREATE TABLE IF NOT EXISTS store_coupons (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE COLLATE NOCASE,
        pct INTEGER NOT NULL CHECK (pct BETWEEN 1 AND 90),
        active INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL
    );

    -- رقم الطلب تسلسلي يبدأ من 482100 (يُحدَّد بمنطق التطبيق). items = JSON
    -- نسخة ثابتة من المنتجات وقت الشراء [{productId, name, price, categoryName,
    -- streamerId, parts?}] — parts للباكجات: توزيع سعرها على منتجاتها
    -- (لإحصائيات الاستريمرز). user_id بدون FOREIGN KEY عمداً: حذف الحساب لا
    -- يمسح سجل المبيعات.
    CREATE TABLE IF NOT EXISTS store_orders (
        id INTEGER PRIMARY KEY,
        user_id INTEGER,
        created_at INTEGER NOT NULL,
        subtotal REAL NOT NULL,
        discount REAL NOT NULL DEFAULT 0,
        total REAL NOT NULL,
        coupon_code TEXT,
        payment_method TEXT NOT NULL DEFAULT '',
        payment_ref TEXT,
        status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'failed')),
        items TEXT NOT NULL DEFAULT '[]'
    );
    CREATE INDEX IF NOT EXISTS idx_store_orders_user ON store_orders(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_store_orders_created ON store_orders(created_at);

    -- "وصلت منتجاتك إلى بروفايلك" — صف لكل منتج (ولكل منتج داخل باكج) اشتراه المستخدم.
    CREATE TABLE IF NOT EXISTS store_inventory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        order_id INTEGER NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_store_inventory_user ON store_inventory(user_id);

    CREATE TABLE IF NOT EXISTS store_favorites (
        user_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, product_id)
    );
`);

// تصفير تصنيف ساعات البث (الرئيسية): يُسجَّل مرة وحدة أول تشغيل بعد هذا
// التحديث — التصنيف يحسب فقط البث بعد هذه اللحظة (ثم يتجدد كل سبت، راجع
// auth-service.js getRankingPeriodStart). بيانات البث القديمة ما تنحذف.
db.prepare("INSERT OR IGNORE INTO app_settings (key, value) VALUES ('streamer_ranking_reset_at', ?)").run(String(Date.now()));

/** ترقية آمنة: تضيف عموداً فقط إن لم يكن موجوداً، بدون فقدان بيانات. */
function ensureColumn(table, column, definition) {
    var existing = db.prepare('PRAGMA table_info(' + table + ')').all();
    var hasColumn = existing.some(function (col) { return col.name === column; });
    if (!hasColumn) {
        db.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + column + ' ' + definition);
        logger.log('Database: migrated — added column ' + table + '.' + column);
    }
}
ensureColumn('users', 'google_id', 'TEXT');
// تصميم بطاقة «البثوث النشطة» يمنحه الأدمن (backend/live-cards/live-card-styles-service.js) — NULL = عادي.
ensureColumn('users', 'live_card_style', 'TEXT');
// سطرين اختياريين على البطاقة المميزة: «البث برعاية …» و«يقدّم البث …» — يكتبها الأدمن.
ensureColumn('users', 'live_card_sponsor', 'TEXT');
ensureColumn('users', 'live_card_host', 'TEXT');
// المتجر + بيلينك: جوال المشتري (يُطلب عند الدفع) ورقم فاتورة بيلينك للطلب المعلّق.
ensureColumn('store_orders', 'customer_mobile', 'TEXT');
ensureColumn('store_orders', 'paylink_transaction_no', 'TEXT');
// اشتراك الستريمر: رصيد التعليق للكود يُنسخ من الباقة وقت التوليد.
// كود باكج مشترك: كود واحد يستخدمه max_uses شخص، وكل واحد ياخذ الباكج كامل (مرة لكل حساب —
// bundle_code_uses). الكود العادي max_uses = 1 ويبقى بـredeemed_by/redeemed_at مثل قبل.
ensureColumn('bundle_codes', 'max_uses', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('bundle_codes', 'uses', 'INTEGER NOT NULL DEFAULT 0');
// باكج انسوى من صفحة رفع التصاميم: مين سوّاه (المصمّم يشوف ويولّد أكواد لباكجاته هو بس).
ensureColumn('bundles', 'created_by', 'INTEGER');
db.exec('CREATE TABLE IF NOT EXISTS bundle_code_uses (code TEXT NOT NULL, user_id INTEGER NOT NULL, redeemed_at INTEGER NOT NULL, PRIMARY KEY (code, user_id))');
ensureColumn('subscription_codes', 'pauses', 'INTEGER');
// كود «ألعاب + فيرو»: يفعّل كمان اشتراك فيرو بنفس المدة (store/veyro-link.js grantBundle).
ensureColumn('subscription_codes', 'with_veyro', 'INTEGER NOT NULL DEFAULT 0');
// اشتراك مفتوح (بدون مدة) يمنحه الأدمن: open_ended=1 يفتح الأدوات لين يلغيه،
// وopen_carry_ms = الأيام المحددة اللي كانت باقية وقت المنح (ترجع له لما ينلغي).
ensureColumn('streamer_subscriptions', 'open_ended', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('streamer_subscriptions', 'open_carry_ms', 'INTEGER NOT NULL DEFAULT 0');
// يوم التجربة المجاني (startTrial): is_trial=1 لين ينضاف اشتراك حقيقي (كود/متجر/منح).
// التجربة ما لها أيام سماح — أول ما تخلص يدخل على الدقائق المجانية اليومية.
ensureColumn('streamer_subscriptions', 'is_trial', 'INTEGER NOT NULL DEFAULT 0');
// التجربة المجانية (يوم): سجل دائم بحسابات تيك توك اللي جرّبت — المفتاح
// 'u:<يوزر>' و'o:<open_id>'. ما فيه ربط بجدول users عشان يبقى حتى لو
// انحذف الحساب، فنفس التيك توك ما ياخذ تجربة ثانية بحساب جديد.
// «طابق اللون»: الصور اللي طلعت لكل مذيع (owner = 'u:<حساب>' أو 'd:<جهاز>'، ids = JSON مرتب الأقدم أول)
// عشان ما تتكرر عليه صورة لين يخلص المكتبة كلها — راجع backend/color-match/cm-seen.js
db.exec('CREATE TABLE IF NOT EXISTS color_match_seen (owner TEXT PRIMARY KEY, ids TEXT NOT NULL, updated_at INTEGER NOT NULL)');
db.exec('CREATE TABLE IF NOT EXISTS subscription_trials (tiktok_key TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at INTEGER NOT NULL)');
// الآيدي المميز (backend/premium-id/premium-id-service.js): أكواد تُباع حسب الفئة
// (tier = عدد خانات الآيدي 1–5). owner_user_id = المشتري لو انشرى من المتجر،
// redeemed_id = الآيدي اللي اختاره، previous_id = آيديه قبلها (للسجل فقط).
db.exec(`
    CREATE TABLE IF NOT EXISTS premium_id_codes (
        code TEXT PRIMARY KEY,
        tier INTEGER NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        owner_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        order_id INTEGER,
        redeemed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        redeemed_at INTEGER,
        redeemed_id TEXT,
        previous_id TEXT,
        burned_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_premium_id_codes_owner ON premium_id_codes(owner_user_id);
    CREATE TABLE IF NOT EXISTS premium_id_reserved (
        custom_id TEXT PRIMARY KEY,
        note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
    );
`);
// الباقات الأساسية (لو الجدول فاضي): شهر = تعليق، شهرين = تعليقين.
db.prepare("INSERT OR IGNORE INTO subscription_plans (months, name, pauses, active, updated_at) VALUES (1, 'شهر', 1, 1, ?), (2, 'شهرين', 2, 1, ?)").run(Date.now(), Date.now());
ensureColumn('store_orders', 'payment_gateway', 'TEXT');
ensureColumn('store_orders', 'moyasar_invoice_id', 'TEXT');
ensureColumn('store_orders', 'zero_paylink_id', 'TEXT');
// منتج ثابت بالصفحات (دخولية/آيدي/باقة…) — مفتاحه بـ store/direct-products.js.
ensureColumn('store_products', 'sku', 'TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_store_products_sku ON store_products(sku) WHERE sku IS NOT NULL');
// التسويق بالعمولة: كود خصم له اسم مسوّق ونسبة عمولة. عمولة كل طلب تنحسب وتنحفظ وقت
// إنشائه (تغيير النسبة بعدين ما يغيّر القديم). commission_subs=0: بدون الاشتراكات.
ensureColumn('store_coupons', 'affiliate_name', 'TEXT');
ensureColumn('store_coupons', 'commission_pct', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('store_coupons', 'commission_subs', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('store_orders', 'coupon_id', 'INTEGER');
ensureColumn('store_orders', 'commission', 'REAL NOT NULL DEFAULT 0');
db.exec('CREATE TABLE IF NOT EXISTS store_affiliate_payouts (id INTEGER PRIMARY KEY AUTOINCREMENT, coupon_id INTEGER NOT NULL, amount REAL NOT NULL, created_at INTEGER NOT NULL)');
// حرق كود استرداد (استرجاع مبلغ مثلاً) — burned_at ليس NULL = الكود ملغي وما يُسترد.
ensureColumn('frame_codes', 'burned_at', 'INTEGER');
ensureColumn('card_codes', 'burned_at', 'INTEGER');
// تخصيص الاسم على الإطار (الإطارات اللي تسمح فيه بس — NAME_STYLE_FRAME_FILES
// بـcollectibles-service.js): النص اللي يطلع باللوبي بدل اسم تيك توك، والخط
// واللون (مفاتيح من قوائم جاهزة) والحجم (نسبة 80–140). name_text NULL = اسم تيك توك.
ensureColumn('user_frames', 'name_text', 'TEXT');
// شكل الشخصية كامل (ملامح شخصيات المافيا: الشعر واللبس والألوان والزينة — JSON) — محرر البروفايل
ensureColumn('user_characters', 'look', 'TEXT');
ensureColumn('user_frames', 'name_font', 'TEXT');
ensureColumn('user_frames', 'name_color', 'TEXT');
ensureColumn('user_frames', 'name_size', 'INTEGER');
// شكل الاسم (حدود/توهج/بارز/مائل) — للإطارات اللي بـNAME_SHAPE_FRAME_FILES. NULL = عادي.
ensureColumn('user_frames', 'name_shape', 'TEXT');
ensureColumn('users', 'tiktok_username', 'TEXT');
ensureColumn('users', 'tiktok_verified', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'tiktok_verification_code', 'TEXT');
ensureColumn('users', 'custom_id', 'TEXT');
ensureColumn('users', 'is_streamer', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'permissions', "TEXT NOT NULL DEFAULT '{}'");
// حفلة ترحيب الستريمر الجديد — 0 = لسا ما شافها كاملة، 1 = خلص شافها.
ensureColumn('users', 'welcome_completed', 'INTEGER NOT NULL DEFAULT 0');
// صورة بروفايل تيك توك واسم العرض — تُلتقَط مرة واحدة لحظة نجاح التحقق
// الفعلي (verifyTikTokOwnership). استخراج تقريبي (meta tags)، قد يفشل
// أحياناً فيرجع null بدون كسر التحقق نفسه.
ensureColumn('users', 'tiktok_avatar_url', 'TEXT');
ensureColumn('users', 'tiktok_display_name', 'TEXT');
// معرّف تيك توك الثابت (open_id) — يوصل من تسجيل الدخول الرسمي (OAuth)
// فقط، يمنع نفس حساب التيك توك من الارتباط بأكثر من حساب AGP بالغلط.
ensureColumn('users', 'tiktok_open_id', 'TEXT');
// refresh token من تسجيل الدخول الرسمي (OAuth) — يخلّينا نجيب اليوزر
// الحالي من تيك توك لو غيّره الستريمر بعد الربط (refreshTikTokUsername
// بـtiktok-oauth-service.js). سيرفر فقط، ما يطلع لأي واجهة.
ensureColumn('users', 'tiktok_refresh_token', 'TEXT');
ensureColumn('users', 'tiktok_refresh_expires_at', 'INTEGER');
// ربط حساب كيك (OAuth الرسمي — auth/kick-oauth-service.js): kick_user_id ثابت
// يمنع نفس حساب كيك من الارتباط بأكثر من حساب، وkick_username = اسم القناة (slug)
// اللي يُسمح للستريمر يربط الألعاب ببثها. توكن كيك نفسه ما يُحفظ.
ensureColumn('users', 'kick_user_id', 'TEXT');
ensureColumn('users', 'kick_username', 'TEXT');
ensureColumn('users', 'kick_display_name', 'TEXT');
ensureColumn('users', 'kick_avatar_url', 'TEXT');
ensureColumn('users', 'kick_verified', 'INTEGER NOT NULL DEFAULT 0');
// ربط حساب تويتش (auth/twitch-oauth-service.js) — twitch_username = اسم القناة (login).
ensureColumn('users', 'twitch_user_id', 'TEXT');
ensureColumn('users', 'twitch_username', 'TEXT');
ensureColumn('users', 'twitch_display_name', 'TEXT');
ensureColumn('users', 'twitch_avatar_url', 'TEXT');
ensureColumn('users', 'twitch_verified', 'INTEGER NOT NULL DEFAULT 0');
// عدّادات جولات مكتملة/فوز — لبطاقة "إحصائيات اللاعب" بالبروفايل، تُحدَّث
// من awardForRoundCompletion بـpoints-service.js.
ensureColumn('user_points', 'games_played', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('user_points', 'games_won', 'INTEGER NOT NULL DEFAULT 0');
// إجمالي وقت اللعب الفعلي للاعب (مللي ثانية) — لـ"الأكثر نشاطاً بالساعات"
// (getTopPlayersByHours بـpoints-service.js).
ensureColumn('user_points', 'total_play_ms', 'INTEGER NOT NULL DEFAULT 0');
// مدة كل جولة بسجل الجولات — لتبويب "الأكثر نشاطاً" الأسبوعي (ساعات اللعب).
ensureColumn('player_rounds_log', 'duration_ms', 'INTEGER NOT NULL DEFAULT 0');
// تفعيل/إيقاف ذاتي للدخولية من البروفايل — 1 افتراضي (مفعّلة)، 0 يعني
// الستريمر أطفأها بنفسه (القالب/النص يبقيان محفوظين لإعادة التفعيل).
ensureColumn('user_entrances', 'enabled', 'INTEGER NOT NULL DEFAULT 1');
// لون الدخولية اللي اختاره اللاعب (من ألوانها الجاهزة؛ فاضي = لونها الأساسي).
ensureColumn('user_entrances', 'color', "TEXT NOT NULL DEFAULT ''");
// مستوى صوت الدخولية (0–100) — صاحبها يعدّله من بروفايله، و0 = بدون صوت.
ensureColumn('user_entrances', 'volume', 'INTEGER NOT NULL DEFAULT 100');
// اختيار نوع الحساب (لاعب/استريمر) بعد تسجيل الدخول عبر جوجل — افتراضي 1
// ("تم الاختيار") للحسابات الحالية؛ فقط حسابات جوجل الجديدة تُنشأ بـ0.
ensureColumn('users', 'account_type_chosen', 'INTEGER NOT NULL DEFAULT 1');
// قيد جهاز واحد لحسابات الستريمر المعتمدين — معرّف جهاز يُربَط تلقائياً
// بأول تسجيل دخول بعد اعتماد الحساب. NULL = لا قيد بعد. قيد ناعم وليس
// صلباً (راجع checkDeviceLock بـauth-service.js)؛ لا قيد على لاعبين عاديين.
ensureColumn('users', 'bound_device_id', 'TEXT');
// تعدد الأجهزة (حتى 3) — مصفوفة JSON بمعرّفات الأجهزة المربوطة، من الأقدم
// استخداماً للأحدث. NULL = يُقرأ من bound_device_id القديم إن وُجد.
ensureColumn('users', 'bound_device_ids', 'TEXT');

// عدد المشاهدين لكل بث — من حدث roomUser بمكتبة tiktok-live-connector.
// peak_viewers = أعلى عدد متزامن (حقل `total`)، total_unique_viewers =
// آخر قيمة تراكمية مرصودة (حقل `totalUser`).
ensureColumn('broadcasts', 'peak_viewers', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('broadcasts', 'total_unique_viewers', 'INTEGER NOT NULL DEFAULT 0');

// اسم عرض منفصل عن username (المعرّف الثابت لتسجيل الدخول) — يعدّله
// المستخدم من البروفايل. صورة البروفايل تُخزَّن Base64 مباشرة (لا نظام
// تخزين ملفات بالباك إند)؛ الحد الأقصى للحجم يُفرَض بمستوى الكود.
ensureColumn('users', 'display_name', 'TEXT');
ensureColumn('users', 'avatar_image_base64', 'TEXT');

// سوبر أدمن — يتجاوز قيد الجهاز (checkDeviceLock) بالكامل، يدخل من أي
// جهاز دائماً. 0 افتراضياً لكل الحسابات، يُفعَّل يدوياً فقط.
ensureColumn('users', 'is_super_admin', 'INTEGER NOT NULL DEFAULT 0');

// سماح تغيير الجهاز — استخدام لمرة واحدة. الأدمن يفعّله لحساب مقفول
// بجهاز؛ أول تسجيل دخول تالٍ من أي جهاز يُقبل ويحدّث bound_device_id،
// والعمود يرجع 0 تلقائياً بنفس اللحظة.
ensureColumn('users', 'allow_device_change', 'INTEGER NOT NULL DEFAULT 0');

// تفعيل سوبر أدمن مرة واحدة لحساب أيمن — استعلام آمن للتكرار (Idempotent).
db.prepare("UPDATE users SET is_super_admin = 1 WHERE email = 'aymanff66@gmail.com' AND is_super_admin = 0").run();

// استرجاع كلمة المرور — كود مؤقت + وقت انتهاء صلاحية. NULL = لا طلب معلّق.
ensureColumn('users', 'password_reset_code', 'TEXT');
ensureColumn('users', 'password_reset_expires', 'INTEGER');
// آخر مرة غيّر فيها المستخدم اسم المستخدم من البروفايل (ms) — مرة كل 7 أيام
// (auth-service.updateUsername). NULL = ما غيّره أبداً.
ensureColumn('users', 'username_changed_at', 'INTEGER');
// إعدادات الألعاب المشتركة للستريمر (كلمة الدخول + أسماء/كلمات الفريقين) —
// JSON، راجع game-prefs/game-prefs-service.js. NULL = ما كتب شي بعد.
ensureColumn('users', 'game_prefs', 'TEXT');
// إعدادات كل لعبة بحساب المذيع (شاشة إعدادات الجولة) — JSON { <game>: { s, at } }،
// راجع game-settings/game-settings-service.js. NULL = ما حفظ شي.
ensureColumn('users', 'game_settings', 'TEXT');
// الألعاب المفضّلة (قلب بطاقة اللعبة بمكتبة الألعاب) — JSON مصفوفة معرّفات،
// راجع favorites/favorites-service.js. NULL = ما فضّل شي.
ensureColumn('users', 'favorite_games', 'TEXT');

// تأكيد الإيميل (auth-service: sendSignupCode / sendEmailVerification /
// verifyEmail). email_verified = 1 لما يأكّد صاحب الحساب الإيميل برمز.
// email_verify_target = الإيميل اللي يتأكَّد (نفس الحالي، أو جديد لو يغيّره).
ensureColumn('users', 'email_verified', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'email_verify_code', 'TEXT');
ensureColumn('users', 'email_verify_target', 'TEXT');
ensureColumn('users', 'email_verify_expires', 'INTEGER');
ensureColumn('users', 'email_verify_attempts', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'email_code_sent_at', 'INTEGER');
// آخر إرسال لإيميل استعادة الحساب (حد دقيقة بين كل طلب لنفس الحساب).
ensureColumn('users', 'recovery_sent_at', 'INTEGER');
// حسابات Google: الإيميل موثّق من Google نفسها.
db.prepare('UPDATE users SET email_verified = 1 WHERE google_id IS NOT NULL AND email_verified = 0').run();
// رموز تأكيد الإيميل قبل إنشاء الحساب (الحساب ما ينشأ إلا بعد الرمز الصحيح).
db.exec(`
    CREATE TABLE IF NOT EXISTS pending_signups (
        email TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        sent_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0
    )
`);

// ربط اختياري بين صف دعم (supporters) وحساب مسجَّل (users.id) — NULL
// افتراضياً. لو مربوط، تُعرَض اسم/صورة الحساب الحيّة بدل النص الثابت.
ensureColumn('supporters', 'user_id', 'INTEGER');
// الدعم التلقائي من Streamlabs (حساب المنصة — supporters/platform-streamlabs.js): رقم الدونيشن
// عند Streamlabs (sl_id، فهرس فريد يمنع التكرار لو أعاد إرساله) وعملته. الإدخال اليدوي sl_id = NULL.
ensureColumn('supporters', 'sl_id', 'TEXT');
ensureColumn('supporters', 'currency', "TEXT NOT NULL DEFAULT 'USD'");
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_supporters_sl ON supporters(sl_id) WHERE sl_id IS NOT NULL');

// آخر مرة فتح فيها صاحب التذكرة محادثتها — أي رد أدمن بعد هذا الوقت يُعَد
// "غير مقروء" (شارة زر "تذاكري" بالبروفايل). 0 = لم يفتحها بعد.
ensureColumn('tickets', 'user_seen_at', 'INTEGER NOT NULL DEFAULT 0');

// أكواد اختيار الإطار (الأكواد الجماعية): قائمة الإطارات المسموحة لكل كود،
// تنحفظ وقت إنشائه (JSON مفاتيح "catalog:<slug>"/"custom:<id>"). أي إطار
// ينضاف بعدها ما يدخل بالكود أبداً. NULL = كود قديم قبل هذا التغيير
// (يتثبّت مرة وحدة بـcollectibles-service.js — freezeLegacyChoiceCodes).
ensureColumn('choice_codes', 'allowed', 'TEXT');

// تعدد بطاقات الإقصاء/الفوز: الشكل القديم كان صف واحد لكل مستخدم (user_id
// = PRIMARY KEY). SQLite ما يسمح بتغيير المفتاح الأساسي بـALTER، فيُعاد
// بناء الجدول مرة واحدة (لو ما فيه عمود id بعد) مع نقل كل البطاقات
// الموجودة كما هي (نفس البطاقة ونفس حالة التفعيل). صفوف يتيمة لحساب
// محذوف تُتجاهَل، وإلا قيد FOREIGN KEY يفشّل الترحيل كله.
function migrateSingleCardTable(table) {
    var cols = db.prepare('PRAGMA table_info(' + table + ')').all();
    if (cols.some(function (col) { return col.name === 'id'; })) return;
    db.transaction(function () {
        db.exec(
            'CREATE TABLE ' + table + '_new (' +
            '    id INTEGER PRIMARY KEY AUTOINCREMENT,' +
            '    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,' +
            '    card_key TEXT NOT NULL,' +
            '    enabled INTEGER NOT NULL DEFAULT 0,' +
            "    granted_by TEXT NOT NULL DEFAULT 'admin_manual'," +
            '    granted_at INTEGER NOT NULL,' +
            '    UNIQUE(user_id, card_key)' +
            ');' +
            'INSERT INTO ' + table + '_new (user_id, card_key, enabled, granted_by, granted_at) ' +
            '    SELECT user_id, card_key, enabled, granted_by, granted_at FROM ' + table +
            '    WHERE user_id IN (SELECT id FROM users);' +
            'DROP TABLE ' + table + ';' +
            'ALTER TABLE ' + table + '_new RENAME TO ' + table + ';'
        );
    })();
    logger.log('Database: migrated — ' + table + ' now supports multiple cards per user');
}
migrateSingleCardTable('user_elim_cards');
migrateSingleCardTable('user_win_cards');

// إطارات حصرية جاهزة (ملفها مرفوع بالمستودع ومقاسها مسجَّل بـ
// js/agp-player-card.js) — تُضاف لـcustom_frames مرة وحدة (بحث بـ
// image_filename) فتظهر مباشرة بقائمة الإطارات الحصرية بلوحة الأدمن للمنح.
[
    { image_filename: 'frame-ghamid-alhayla.png', display_name_ar: 'غامد الهيلا' },
    // منح محدود — حصري لشخص واحد، خارج المتجر وعرض الإطارات.
    { image_filename: 'frame-sakura-pink.png', display_name_ar: 'ساكورا الوردي (منح محدود)' },
    { image_filename: 'frame-pink-swan.png', display_name_ar: 'البجعة الوردية (منح محدود)' },
    { image_filename: 'frame-azooz.png', display_name_ar: 'عزوز (منح محدود)' },
    { image_filename: 'frame-bronze-bat.png', display_name_ar: 'الخفاش البرونزي (منح محدود)' },
    { image_filename: 'frame-blue-kitty.png', display_name_ar: 'القطة الزرقاء (منح محدود)' },
    { image_filename: 'frame-black-pegasus.png', display_name_ar: 'الفرس المجنّح الأسود (منح محدود)' },
    { image_filename: 'frame-essa.png', display_name_ar: 'Essa — العنكبوت البنفسجي (منح محدود)' },
    { image_filename: 'frame-purple-spider.png', display_name_ar: 'العنكبوت البنفسجي (منح محدود)' },
    { image_filename: 'frame-roro-lilac.png', display_name_ar: 'Roro — الليلك واللؤلؤ (منح محدود)' },
    { image_filename: 'frame-roro-moon.png', display_name_ar: 'Roro — القمر والسماعات (منح محدود)' },
    { image_filename: 'frame-gold-bat.png', display_name_ar: 'الخفاش الذهبي (منح محدود)' },
    { image_filename: 'frame-winged-crown.png', display_name_ar: 'التاج المجنّح (منح محدود)' },
    { image_filename: 'frame-red-lily.png', display_name_ar: 'الزنبق الأحمر (منح محدود)' },
    { image_filename: 'frame-hathat.png', display_name_ar: 'حتحت (منح محدود)' },
    { image_filename: 'frame-pink-kitty.png', display_name_ar: 'القطة الوردية (منح محدود)' },
    { image_filename: 'frame-royal-leopard.png', display_name_ar: 'النمر الملكي (منح محدود)' },
    { image_filename: 'frame-winter-deer.png', display_name_ar: 'غزال الشتاء (منح محدود)' },
    { image_filename: 'frame-ice-kitten.png', display_name_ar: 'القطة الثلجية (منح محدود)' },
    { image_filename: 'frame-ice-dancer.png', display_name_ar: 'سيدة الجليد (منح محدود)' },
    { image_filename: 'frame-ice-horse.png', display_name_ar: 'الحصان الجليدي (منح محدود)' },
    // دفعة إطارات المتجر 3 — تنباع بالمتجر، ومسجّلة هنا عشان الأدمن يقدر يمنحها
    // ويسوي لها أكواد استرداد بدون انتظار أول شراء. المتجر يعيد استخدام نفس
    // الصف (ensureCustomFrameForProduct يبحث بنفس image_filename).
    { image_filename: 'frame-ice-crystal.png', display_name_ar: 'إطار الثلج الكريستالي' },
    { image_filename: 'frame-cute-bear.png', display_name_ar: 'إطار الدبدوب' },
    { image_filename: 'frame-bat-cat.png', display_name_ar: 'إطار القط الخفاش' },
    { image_filename: 'frame-pink-duck.png', display_name_ar: 'إطار البطة الوردية' },
    { image_filename: 'frame-cool-boy.png', display_name_ar: 'إطار الولد الكول' },
    { image_filename: 'frame-cowboy.png', display_name_ar: 'إطار الكاوبوي' },
    { image_filename: 'frame-fire-water.png', display_name_ar: 'إطار النار والماء' },
    // نار متحركة باللوبي (fire بقالبه بـjs/agp-player-card.js).
    { image_filename: 'frame-phoenix-fire.png', display_name_ar: 'الفينيق الناري' },
    // إطار متحرك (WebP) — منح محدود، ضمن باكج «الثعبان الأسود».
    { image_filename: 'frame-black-serpent.webp', display_name_ar: 'الثعبان الأسود (منح محدود)' },
    // إطار «سبايدر» (فيه تخصيص الاسم) — منح محدود، ضمن باكج «سبايدر».
    { image_filename: 'frame-spider-hero.png', display_name_ar: 'سبايدر (منح محدود)' },
    // إطار متحرك (WebP) — منح محدود، ضمن باكج «ذئاب الجحيم».
    { image_filename: 'frame-cerberus.webp', display_name_ar: 'ذئاب الجحيم (منح محدود)' },
    // إطار متحرك (WebP) — منح محدود، ضمن باكج «كوين هارت».
    { image_filename: 'frame-andromeda.webp', display_name_ar: 'كوين هارت (منح محدود)' },
    // منح محدود، ضمن «باكج عزوز الثاني» (غير باكج «عزوز» القديم، المفتاح azooz).
    { image_filename: 'frame-azooz-boss.png', display_name_ar: 'عزوز الثاني (منح محدود)' },
    // إطار ثابت — منح محدود، ضمن باكج «سيلفر».
    { image_filename: 'frame-silver.png', display_name_ar: 'سيلفر (منح محدود)' },
    // التصميم الأصلي لإطار حتحت (قبل تصميم تحت البحر) — إطار مستقل.
    { image_filename: 'frame-hathat1.png', display_name_ar: 'حتحت1 (منح محدود)' }
].forEach(function (frame) {
    var exists = db.prepare('SELECT id FROM custom_frames WHERE image_filename = ?').get(frame.image_filename);
    if (!exists) {
        db.prepare('INSERT INTO custom_frames (image_filename, display_name_ar, created_at) VALUES (?, ?, ?)')
            .run(frame.image_filename, frame.display_name_ar, Date.now());
    }
});

// باكجات منح محدود جاهزة — إطار + بطاقة إقصاء + بطاقة فوز بنفس التصميم.
// تُضاف لجدول bundles مرة وحدة (بحث بالاسم)، فتطلع بقائمة الباكجات بلوحة
// الأدمن ويقدر يولّد لها كود استرداد يمنح الثلاث دفعة وحدة. مفاتيح البطاقات
// معرّفة بـbackend/collectibles/collectibles-service.js.
[
    { name: 'القطة الزرقاء (منح محدود)', frameImage: 'frame-blue-kitty.png', cardKey: 'blue-kitty' },
    { name: 'الخفاش الذهبي (منح محدود)', frameImage: 'frame-gold-bat.png', cardKey: 'gold-bat' },
    { name: 'الزنبق الأحمر (منح محدود)', frameImage: 'frame-red-lily.png', cardKey: 'red-lily' },
    // إطار + بطاقة إقصاء + بطاقة فوز (بطاقة الإقصاء انضافت بعدين — شوف تحت).
    { name: 'حتحت (منح محدود)', frameImage: 'frame-hathat.png', cardKey: 'hathat' },
    { name: 'القطة الوردية (منح محدود)', frameImage: 'frame-pink-kitty.png', cardKey: 'pink-kitty' },
    // إطار + بطاقة إقصاء بس (ما لها بطاقة فوز للحين).
    { name: 'الفرس المجنّح الأسود (منح محدود)', frameImage: 'frame-black-pegasus.png', cardKey: 'black-pegasus', noWinCard: true },
    // إطار الاسم + بطاقة الإقصاء + بطاقة الفوز «الفينيق الناري».
    { name: 'الفينيق الناري', frameImage: 'frame-phoenix-fire.png', cardKey: 'phoenix' },
    // الثلاث قطع متحركة: إطار + بطاقة إقصاء (بصوت) + بطاقة فوز (بدون صوت).
    { name: 'الثعبان الأسود (منح محدود)', frameImage: 'frame-black-serpent.webp', cardKey: 'black-serpent' },
    // إطار (بتخصيص الاسم) + بطاقة إقصاء متحركة بصوت + بطاقة فوز.
    { name: 'سبايدر (منح محدود)', frameImage: 'frame-spider-hero.png', cardKey: 'spider' },
    // الثلاث قطع متحركة: إطار + بطاقة إقصاء (بصوت) + بطاقة فوز (بتوهج ورا الرؤوس).
    { name: 'ذئاب الجحيم (منح محدود)', frameImage: 'frame-cerberus.webp', cardKey: 'cerberus' },
    // الثلاث قطع متحركة: إطار + بطاقة إقصاء (فيديو بصوت) + بطاقة فوز.
    { name: 'كوين هارت', frameImage: 'frame-andromeda.webp', cardKey: 'andromeda' },
    // إطار + بطاقة إقصاء (فيديو بصوت) + بطاقة فوز.
    { name: 'باكج عزوز الثاني', frameImage: 'frame-azooz-boss.png', cardKey: 'azooz-boss' },
    // قطعتين: إطار الاسم + بطاقة إقصاء متحركة بصوت.
    { name: 'سيلفر (منح محدود)', frameImage: 'frame-silver.png', cardKey: 'silver', noWinCard: true },
    // حتحت1 = تصاميم حتحت الأصلية: إطار + بطاقة فوز (ما كان لها بطاقة إقصاء).
    { name: 'حتحت1 (منح محدود)', frameImage: 'frame-hathat1.png', cardKey: 'hathat1', noElimCard: true },
    // إطار AKA مرفوع من صفحة التصاميم (رابطه = image_filename بصفه، موجود بقاعدة الإنتاج بس)
    // + بطاقة إقصاء متحركة بصوت + بطاقة فوز (الاسم بس). بقاعدة ما فيها الإطار ما ينضاف الباكج.
    { name: 'بكج AKA', frameImage: 'https://res.cloudinary.com/qh7ovk7y/image/upload/v1797457729/agp-designs/136ef2b82c9811d0d4a3d11f.webp', cardKey: 'aka' }
].forEach(function (bundle) {
    if (db.prepare('SELECT id FROM bundles WHERE name = ?').get(bundle.name)) return;
    var frame = db.prepare('SELECT id FROM custom_frames WHERE image_filename = ?').get(bundle.frameImage);
    if (!frame) return;
    var items = [{ kind: 'frame', frameType: 'custom', frameRef: String(frame.id) }];
    if (!bundle.noElimCard) items.push({ kind: 'elim', cardKey: bundle.cardKey });
    if (!bundle.noWinCard) items.push({ kind: 'win', cardKey: bundle.cardKey });
    db.prepare('INSERT INTO bundles (name, items, created_at) VALUES (?, ?, ?)')
        .run(bundle.name, JSON.stringify(items), Date.now());
});

// باكج حتحت انحفظ أول مرة بدون بطاقة إقصاء (ما كانت جاهزة): تنضاف لصفه
// مرة وحدة، فكل استرداد بعدها (حتى الأكواد اللي انولّدت قبل) يمنحها مع الباقي.
// اللي استردوا الباكج قبل ما يوصلهم شي تلقائياً.
(function addHathatElimCard() {
    var row = db.prepare('SELECT id, items FROM bundles WHERE name = ?').get('حتحت (منح محدود)');
    if (!row) return;
    var items;
    try { items = JSON.parse(row.items) || []; } catch (e) { return; }
    if (!Array.isArray(items) || items.some(function (it) { return it && it.kind === 'elim'; })) return;
    var at = items.findIndex(function (it) { return it && it.kind === 'win'; });
    var elim = { kind: 'elim', cardKey: 'hathat' };
    if (at < 0) items.push(elim); else items.splice(at, 0, elim);
    db.prepare('UPDATE bundles SET items = ? WHERE id = ?').run(JSON.stringify(items), row.id);
}());

// تصاميم حتحت الجديدة انحطت مكان القديمة بنفس أسماء الملفات (دمج PR #596)،
// فاللي ملكوا حتحت قبلها صار يطلع لهم الجديد. هنا يرجعون للقديم (حتحت1) كأن
// شي ما تغيّر: إطار الاسم وبطاقة الفوز، بنفس حالة التفعيل. اللي ملكوا حتحت بعد
// الدمج ما يتأثرون. آمنة مع كل تشغيل: بعد النقل ما يبقى لهم حتحت قديم يتنقل.
var HATHAT_SWAP_AT = Date.parse('2026-12-14T21:32:34Z');
(function restoreOldHathatOwners() {
    var oldF = db.prepare('SELECT id FROM custom_frames WHERE image_filename = ?').get('frame-hathat.png');
    var newF = db.prepare('SELECT id FROM custom_frames WHERE image_filename = ?').get('frame-hathat1.png');
    db.transaction(function () {
        if (oldF && newF) {
            db.prepare("SELECT * FROM user_frames WHERE frame_type = 'custom' AND frame_ref = ? AND granted_at < ?")
                .all(String(oldF.id), HATHAT_SWAP_AT).forEach(function (r) {
                    db.prepare('INSERT OR IGNORE INTO user_frames (user_id, frame_type, frame_ref, granted_by, equipped, granted_at) VALUES (?, ?, ?, ?, ?, ?)')
                        .run(r.user_id, 'custom', String(newF.id), r.granted_by, r.equipped, r.granted_at);
                    db.prepare('DELETE FROM user_frames WHERE id = ?').run(r.id);
                });
        }
        db.prepare("SELECT * FROM user_win_cards WHERE card_key = 'hathat' AND granted_at < ?")
            .all(HATHAT_SWAP_AT).forEach(function (r) {
                db.prepare('INSERT OR IGNORE INTO user_win_cards (user_id, card_key, enabled, granted_by, granted_at) VALUES (?, ?, ?, ?, ?)')
                    .run(r.user_id, 'hathat1', r.enabled, r.granted_by, r.granted_at);
                db.prepare('DELETE FROM user_win_cards WHERE id = ?').run(r.id);
            });
    })();
}());

/**
 * تهيئة أولية لكتالوج الإطارات الثابت (4 خاصة + 7 مستويات) — INSERT OR
 * IGNORE بمفتاح slug، فلا خطر إعادة الكتابة فوق تعديلات الأدمن اللاحقة.
 * مستويات النقاط تُترَك NULL عمداً لحد ما الأدمن يحددها.
 */
var DEFAULT_FRAME_CATALOG = [
    { slug: 'founder', image_filename: 'frame-founder.png', kind: 'special', bundles_entrance: 1, default_entrance_template: 'gold', default_entrance_text: 'مؤسس المنصة دخل البث!' },
    { slug: 'streamer', image_filename: 'frame-streamer.png', kind: 'special', bundles_entrance: 1, default_entrance_template: 'neon', default_entrance_text: 'استريمر رسمي انضم الآن' },
    { slug: 'supporter', image_filename: 'frame-supporter.png', kind: 'special', bundles_entrance: 1, default_entrance_template: 'fire', default_entrance_text: 'داعم المنصة دخل بقوة!' },
    { slug: 'distinguished', image_filename: 'frame-distinguished.png', kind: 'special', bundles_entrance: 1, default_entrance_template: 'ice', default_entrance_text: 'عضو مميز حضر اللحظة' },
    { slug: 'level-1', image_filename: 'frame-level-1.png', kind: 'level' },
    { slug: 'level-2', image_filename: 'frame-level-2.png', kind: 'level' },
    { slug: 'level-3', image_filename: 'frame-level-3.png', kind: 'level' },
    { slug: 'level-4', image_filename: 'frame-level-4.png', kind: 'level' },
    { slug: 'level-5', image_filename: 'frame-level-5.png', kind: 'level' },
    { slug: 'level-6', image_filename: 'frame-level-6.png', kind: 'level' },
    { slug: 'level-7', image_filename: 'frame-level-7.png', kind: 'level' }
];
(function ensureFrameCatalogSeed() {
    var insert = db.prepare(
        'INSERT OR IGNORE INTO frame_catalog ' +
        '(slug, image_filename, display_name_ar, kind, level_points_required, bundles_entrance, default_entrance_template, default_entrance_text) ' +
        'VALUES (@slug, @image_filename, @display_name_ar, @kind, @level_points_required, @bundles_entrance, @default_entrance_template, @default_entrance_text)'
    );
    DEFAULT_FRAME_CATALOG.forEach(function (row) {
        insert.run({
            slug: row.slug,
            image_filename: row.image_filename,
            display_name_ar: row.display_name_ar || '',
            kind: row.kind,
            level_points_required: row.level_points_required === undefined ? null : row.level_points_required,
            bundles_entrance: row.bundles_entrance ? 1 : 0,
            default_entrance_template: row.default_entrance_template || null,
            default_entrance_text: row.default_entrance_text || null
        });
    });
}());

/**
 * تهيئة أولية لكتالوج مستويات SP — نفس أسلوب ensureFrameCatalogSeed أعلاه،
 * قابلة للتعديل الكامل من admin.html لاحقاً.
 */
var DEFAULT_STREAMER_LEVELS = [
    { slug: 'sp-level-1', display_name_ar: 'مستوى 1 — مبتدئ', min_sp: 0, sort_order: 1 },
    { slug: 'sp-level-2', display_name_ar: 'مستوى 2 — نشِط', min_sp: 500, sort_order: 2 },
    { slug: 'sp-level-3', display_name_ar: 'مستوى 3 — صاعد', min_sp: 1500, sort_order: 3 },
    { slug: 'sp-level-4', display_name_ar: 'مستوى 4 — محترف', min_sp: 3500, sort_order: 4 },
    { slug: 'sp-level-5', display_name_ar: 'مستوى 5 — مميز', min_sp: 7000, sort_order: 5 },
    { slug: 'sp-level-6', display_name_ar: 'مستوى 6 — نخبة', min_sp: 15000, sort_order: 6 },
    { slug: 'sp-level-7', display_name_ar: 'مستوى 7 — أسطورة', min_sp: 30000, sort_order: 7 }
];
(function ensureStreamerLevelsSeed() {
    var insert = db.prepare(
        'INSERT OR IGNORE INTO streamer_levels (slug, display_name_ar, min_sp, sort_order) VALUES (@slug, @display_name_ar, @min_sp, @sort_order)'
    );
    DEFAULT_STREAMER_LEVELS.forEach(function (row) { insert.run(row); });
}());

logger.log('Database: ready at ' + DB_PATH);

module.exports = db;

/**
 * VEYRO — «شاشات البث» (veyro/index.html): محرر شاشات لـOBS وTikTok LIVE Studio
 * بهوية Veyro (من منظومة ألعاب أيمن). المذيع يسوي أكثر من شاشة، يرتّب فوق كل وحدة
 * الأدوات اللي يبيها، وينسخ رابطها (veyro/screen.html?k=<رمز>&v=<نسخة>) ويحطه بتطبيق البث.
 *
 * - يسار الشاشة قائمة جانبية تنطوي (أيقونات بس) وتنفتح (أيقونة + اسم):
 *   الرئيسية ← الشاشات ← أدوات البث (الأليرتات، التوب، الأهداف، الوعاء، النصوص،
 *   الأيقونات، الأشكال — كل أداة قسم) ← الطبقات ← الرابط والإعدادات.
 *   قسم الأداة يفتح المحرر ولوحته جنب القائمة، وفيها بطاقات بمعاينة حقيقية مصغّرة
 *   — الضغط على البطاقة يضيف الأداة. بالجوال القائمة درج، والأقسام شريط فوق المحرر.
 * - الرسم والبيانات كلها من js/agp-stream-overlay.js (وضع data-agp-screens):
 *   نفس الكود اللي يرسم الرابط، فالمعاينة = اللي يطلع بالبث.
 * - الشاشات بالسيرفر (backend/stats/stream-screens-service.js، /api/screens*)،
 *   وكل تعديل ينحفظ بعد لحظة، والرابط يتحدّث لحاله خلال ثواني.
 * - صفوف الإعدادات: العنوان يمين والتحكم يسار (قاعدة CLAUDE.md).
 */
(function () {
    'use strict';

    var O = window.AGPStreamOverlay;
    if (!O) return;

    var LAST_KEY = 'agp:obs-studio:last';
    var TEMPLATE = 'pc'; // 1920×1080 (أفقي) / 1080×1920 (عمودي)

    var app = document.getElementById('vy-app');
    var navEl = document.getElementById('vy-nav');
    var mtabs = document.getElementById('ob-mtabs');
    var homeBody = document.getElementById('vy-home-body');
    var screensBody = document.getElementById('vy-screens-body');
    var statsBody = document.getElementById('vy-stats-body');
    var statsUi = null;
    var userEl = document.getElementById('vy-user');
    var tipEl = document.getElementById('vy-tip');
    var mtitle = document.getElementById('vy-mtitle');
    var body = document.getElementById('ob-body');
    var panel = document.getElementById('ob-panel');
    var stage = document.getElementById('ob-stage');
    var frame = document.getElementById('ob-frame');
    var zoomBar = document.getElementById('ob-zoom');
    var chipsEl = document.getElementById('ob-screens');
    var savedEl = document.getElementById('ob-saved');
    var statusEl = document.getElementById('ob-status');
    var copyBtn = document.getElementById('ob-copy');
    var gate = document.getElementById('ob-gate');
    var gbox = document.getElementById('ob-gbox');
    var toastEl = document.getElementById('ob-toast');
    // تنسيق «مواصفات اللوحة»: الشريط العلوي، شريط الاشتراك، روابط القائمة، وصفحتين (Streamlabs والشروحات)
    var connbarEl = document.getElementById('vy-connbar');
    var accessEl = document.getElementById('access-countdown');
    var linksEl = document.getElementById('vy-links');
    var acctEl = document.getElementById('vy-acct');
    var slBody = document.getElementById('vy-streamlabs-body');
    var guidesBody = document.getElementById('vy-guides-body');
    var tbSim = document.getElementById('vy-tb-sim');
    var VIEWS_ALL = ['home', 'screens', 'stats', 'streamlabs', 'guides', 'editor'];

    var UI = {
        text: '<path d="M4 4h16v4h-2V6h-5v12h2v2H9v-2h2V6H6v2H4z"/>',
        dollar: '<path d="M12 2a10 10 0 110 20 10 10 0 010-20zm.9 4.2h-1.8v1.4c-1.7.3-2.9 1.4-2.9 3 0 1.9 1.5 2.6 3.4 3.1 1.4.4 1.9.7 1.9 1.3 0 .6-.6 1-1.6 1-1.1 0-2.1-.4-2.9-1l-.9 1.6c.8.6 1.9 1 3 1.1v1.4h1.8v-1.4c1.8-.3 3-1.4 3-3.1 0-1.9-1.4-2.6-3.5-3.2-1.3-.4-1.8-.6-1.8-1.2 0-.5.5-.9 1.4-.9.9 0 1.8.3 2.5.8l.9-1.6c-.7-.5-1.6-.8-2.5-.9z"/>',
        speaker: '<path d="M3 9h4l5-4v14l-5-4H3zM15.5 8.5a5 5 0 010 7l-1.4-1.4a3 3 0 000-4.2zM18.4 5.6a9 9 0 010 12.8L17 17a7 7 0 000-9.9z"/>',
        note: '<path d="M20 3v12.5a3.5 3.5 0 11-2-3.16V7.3l-9 2.25v8.95A3.5 3.5 0 117 15.34V5.78a1 1 0 01.76-.97l11-2.75A1 1 0 0120 3z"/>',
        bars: '<path d="M3 13h4v8H3zM10 8h4v13h-4zM17 3h4v18h-4z"/>',
        shapes: '<path d="M3 3h9v9H3zM17.5 3a4.5 4.5 0 110 9 4.5 4.5 0 010-9zM12 13.5l5.5 8.5h-11z"/>',
        layers: '<path d="M12 2l10 5-10 5L2 7zM4.4 10.2L12 14l7.6-3.8L22 11.5l-10 5-10-5zm0 4.5L12 18.5l7.6-3.8L22 16l-10 5-10-5z"/>',
        gear: '<path d="M10 2h4l.6 3 2.4 1.4 2.9-1 2 3.4-2.3 2a7 7 0 010 2.4l2.3 2-2 3.4-2.9-1-2.4 1.4-.6 3h-4l-.6-3L7 17.8l-2.9 1-2-3.4 2.3-2a7 7 0 010-2.4l-2.3-2 2-3.4 2.9 1L9.4 5zM12 9a3 3 0 100 6 3 3 0 000-6z"/>',
        close: '<path d="M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z"/>',
        home: '<path d="M12 3l9 7.6V21h-6.5v-6h-5v6H3V10.6z"/>',
        screens: '<path d="M3 4h18a1 1 0 011 1v12a1 1 0 01-1 1h-7v2h3v2H7v-2h3v-2H3a1 1 0 01-1-1V5a1 1 0 011-1zm1 2v10h16V6z"/>',
        link: '<path d="M10.6 13.4a1 1 0 001.4 1.4l.1-.1a4 4 0 000-5.6L9.3 6.3a4 4 0 00-5.6 5.6l1.6 1.6 1.4-1.4-1.6-1.6a2 2 0 112.8-2.8l2.8 2.8a2 2 0 010 2.8zm2.8-2.8a1 1 0 00-1.4-1.4l-.1.1a4 4 0 000 5.6l2.8 2.8a4 4 0 005.6-5.6l-1.6-1.6-1.4 1.4 1.6 1.6a2 2 0 11-2.8 2.8l-2.8-2.8a2 2 0 010-2.8z"/>',
        copy: '<path d="M8 3h11a2 2 0 012 2v11h-2V5H8zM4 7h11a2 2 0 012 2v11a2 2 0 01-2 2H4a2 2 0 01-2-2V9a2 2 0 012-2z"/>',
        edit: '<path d="M4 17.3V20h2.7L17.8 8.9l-2.7-2.7zM20.7 6a1 1 0 000-1.4l-1.3-1.3a1 1 0 00-1.4 0l-1.5 1.5 2.7 2.7z"/>',
        dup: '<path d="M7 7V3h14v14h-4v4H3V7zm2 0h8v8h2V5H9zm-4 2v10h10V9z"/>',
        trash: '<path d="M9 3h6l1 2h4v2H4V5h4zM6 9h12l-1 12H7z"/>',
        plus: '<path d="M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z"/>',
        play: '<path d="M8 5v14l11-7z"/>',
        login: '<path d="M10 3h9a2 2 0 012 2v14a2 2 0 01-2 2h-9v-2h9V5h-9zm1.6 4.6L13 6.2 18.8 12 13 17.8l-1.4-1.4 3.4-3.4H3v-2h12z"/>',
        check: '<path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/>',
        bolt2: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
        upload: '<path d="M11 15V6.8L7.4 10.4 6 9l6-6 6 6-1.4 1.4L13 6.8V15zM4 14h2v4h12v-4h2v6H4z"/>',
        pause: '<path d="M7 5h4v14H7zm6 0h4v14h-4z"/>',
        drop: '<path d="M17.7 3.3a2.4 2.4 0 013.4 3.4l-2.5 2.5 1 1-1.4 1.4-1-1-7.6 7.6c-.5.5-1 .7-1.6.8l-2.6.4-1.2 1.2-1.4-1.4 1.2-1.2.4-2.6c.1-.6.3-1.1.8-1.6l7.6-7.6-1-1L13.2 4l1 1zM8.4 15.6l7-7-1.4-1.4-7 7-.3 1.7z"/>',
        wand: '<path d="M14 2l1.1 2.9L18 6l-2.9 1.1L14 10l-1.1-2.9L10 6l2.9-1.1zM5 4l.7 1.8L7.5 6.5 5.7 7.2 5 9l-.7-1.8L2.5 6.5l1.8-.7zM16.6 10.6l1.4 1.4L6.4 23.6 5 22.2zM20 15l.7 1.8 1.8.7-1.8.7L20 20l-.7-1.8-1.8-.7 1.8-.7z"/>',
        library: '<path d="M3 4h4v16H3zM9 4h4v16H9zM15.4 4.9l3.9-1 3.7 15.6-3.9.9z"/>',
        video: '<path d="M3 5h13a1 1 0 011 1v3.5l4-2.5v10l-4-2.5V18a1 1 0 01-1 1H3a1 1 0 01-1-1V6a1 1 0 011-1z"/>'
    };
    function ic(name) { return O.ICON_SET[name] ? O.ICON_SET[name].p : UI[name]; }
    function svg(paths) { return '<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true">' + paths + '</svg>'; }

    var SECTIONS = [
        { key: 'library', label: 'مكتبتي', icon: 'library', title: 'مكتبتي', desc: 'أليرتاتك المحفوظة: ارفع الفيديو، فرّغ خلفيته، ويصير جاهز تستخدمه بأي شاشة.' },
        { key: 'alerts', label: 'الأليرتات', icon: 'bell', title: 'الأليرتات', desc: 'اختر أليرت من مكتبتك وحدد متى يشتغل: هدايا بعدد عملات، تكبيسات، دخولية شخص، أفضل معجب…' },
        { key: 'tops', label: 'التوب', icon: 'trophy', title: 'التوب', desc: 'أكثر المشاهدين تفاعلاً بالبث، يتحدّث لحاله.' },
        { key: 'goals', label: 'الأهداف', icon: 'bars', title: 'الأهداف والعدّادات', desc: 'هدف يتعبّى قدام المشاهدين، وعدّادات لأرقام البث.' },
        { key: 'donations', label: 'أليرتات الدونيشن', icon: 'dollar', title: 'أليرتات الدونيشن', desc: 'الدعم المادي من Streamlabs (كريترز/دكان تب وغيره): اختر أليرت من مكتبتك لكل مبلغ، وحدد مكان اسم الداعم وصورته ومدته.' },
        { key: 'lastsup', label: 'آخر داعم', icon: 'crown', title: 'آخر داعم', desc: 'آخر واحد دعمك بالدونيشن (Streamlabs): اسمه ومبلغه، ويتحدّث مع كل دعم.' },
        { key: 'audio', label: 'الصوت', icon: 'speaker', title: 'الصوت', desc: 'قارئ يقرأ رسائل الشات بصوت، ومشغّل أغاني يشغّل اللي يطلبه المشاهدين بأمر بالشات.' },
        { key: 'jar', label: 'الوعاء', icon: 'gift', title: 'وعاء الهدايا', desc: 'وعاء يتعبّى بصور الهدايا اللي توصلك.' },
        { key: 'text', label: 'النصوص', icon: 'text', title: 'النصوص', desc: 'نصوص بخطوط مميزة وزخارف متحركة.' },
        { key: 'icons', label: 'الأيقونات', icon: 'star', title: 'الأيقونات والملصقات', desc: 'أيقونات وإيموجي تزيّن فيها شاشتك.' },
        { key: 'shapes', label: 'الأشكال', icon: 'shapes', title: 'الأشكال', desc: 'لوحات وإطارات وشرائط تحط فوقها الأدوات.' },
        { sep: true },
        { key: 'layers', label: 'الطبقات', icon: 'layers', title: 'الطبقات', desc: 'كل عناصر الشاشة — فوق القائمة = فوق الشاشة.' },
        { key: 'screen', label: 'الرابط والإعدادات', icon: 'gear', title: 'الشاشة والرابط', desc: 'رابط الشاشة لتطبيق البث، والاتجاه والاسم.' }
    ];
    // «الأيقونات» و«الأشكال» انشالت من القائمة (طلب صاحب المنصة). أقسامها باقية فوق عشان العناصر
    // الموجودة بالشاشات تنفتح وتتعدّل من «الطبقات»، والرابط المباشر #tools/icons يشتغل.
    // الأدوات بمجموعات (القائمة الجانبية): كل مجموعة عنوان وتحته أقسامها — وبالجوال نفس الترتيب كشريط
    var TOOL_GROUPS = [
        { label: 'التنبيهات', keys: ['library', 'alerts'] },
        { label: 'التفاعل', keys: ['tops', 'goals', 'jar'] },
        { label: 'الدونيشن', keys: ['donations', 'lastsup'] },
        { label: 'الصوت والنصوص', keys: ['audio', 'text'] }
    ];
    var TOOL_KEYS = [].concat.apply([], TOOL_GROUPS.map(function (g) { return g.keys; }));
    var VIEW_TITLES = { home: 'الرئيسية', screens: 'الشاشات', stats: 'إحصائيات البث', streamlabs: 'ربط ستريم لابز', guides: 'الشروحات', editor: 'أدوات البث' };
    /*
     * القائمة الجانبية بخمس أقسام (مواصفات اللوحة، القسم 2). كل عنصر: صفحة (view) أو قسم أداة بالمحرر (sec).
     * الأدوات نفسها ما تغيّرت — بس ترتيبها وعناوين أقسامها. قسم جديد بالمحرر؟ أضف مفتاحه هنا وبـTOOL_GROUPS.
     */
    var NAV = [
        { label: 'الاستوديو', items: [{ view: 'home' }, { view: 'screens' }, { sec: 'library' }] },
        { label: 'أدوات البث', items: [{ sec: 'alerts' }, { sec: 'goals' }, { sec: 'tops' }, { sec: 'audio' }] },
        { label: 'المجتمع والتفاعل', items: [{ sec: 'jar' }] },
        { label: 'أدوات الاستوديو', items: [{ sec: 'lastsup' }, { view: 'streamlabs' }, { sec: 'donations' }, { view: 'stats' }, { sec: 'text' }, { sec: 'layers' }, { sec: 'screen' }] },
        { label: 'الحساب والمساعدة', items: [{ act: 'sub' }, { view: 'guides' }] }
    ];
    var VIEW_ICONS = { home: 'home', screens: 'screens', stats: 'bars', streamlabs: 'link', guides: 'library' };
    var TYPE_NAMES = { text: 'نص', top: 'توب', goal: 'هدف', counter: 'عدّادات', jar: 'وعاء الهدايا', alert: 'أليرت', icon: 'أيقونة', shape: 'شكل', tts: 'القارئ الصوتي', music: 'مشغّل الأغاني', lastdonation: 'آخر دعم' };
    var TYPE_ICONS = { text: 'text', top: 'trophy', goal: 'bars', counter: 'bars', jar: 'gift', alert: 'bell', icon: 'star', shape: 'shapes', tts: 'speaker', music: 'note', lastdonation: 'dollar' };
    var PREVIEWS = [
        { key: 'checker', label: 'شفاف' },
        { key: 'dark', label: 'داكن' },
        { key: 'light', label: 'فاتح' },
        { key: 'green', label: 'كروما' },
        { key: 'roulette', label: 'لعبة', img: '../elimination-roulette-cover.png' },
        // «محاكاة بث»: مشهد لعبة + كاميرا + شات (brand/stream-sim.svg) — تشوف الأليرت فوق بث حقيقي
        { key: 'stream', label: 'محاكاة بث', img: 'brand/stream-sim.svg' }
    ];

    var TOOLS = {
        tops: [
            // كل تصميم أداة وحدة: يختار من داخلها («التوب») الداعمين أو المكبّسين أو الاثنين أو الكل،
            // وأكثر من واحد يتبدّلون («مدة التبديل» و«حركة التبديل»). الافتراضي: الاثنين.
            { label: 'العرش — جناح الملاك', sub: 'توب 3 — تختار من داخل: الداعمين أو المكبّسين أو الاثنين', type: 'top', opts: { section: 'gifters' }, set: { design: 'throne', sections: ['gifters', 'likers'], top: 3, title: '', palette: 'medal', frame: 'angel', frameColor: 'original', cycle: 10 } },
            { label: 'العرش — الحصان المجنح', sub: 'توب 3 — تختار من داخل: الداعمين أو المكبّسين أو الاثنين', type: 'top', opts: { section: 'gifters' }, set: { design: 'throne', sections: ['gifters', 'likers'], top: 3, title: '', palette: 'medal', frame: 'pegasus', frameColor: 'original', cycle: 10 } },
            { label: 'العرش الكريستالي', sub: 'لمعة ضوء تمر على الإطار — تختار من داخل: الداعمين أو المكبّسين أو الاثنين', type: 'top', opts: { section: 'gifters' }, set: { design: 'throne', sections: ['gifters', 'likers'], top: 3, title: '', palette: 'medal', frame: 'crystal', frameColor: 'original', cycle: 10 } },
            { label: 'عرش الغبار الذهبي', sub: 'مذنّبين ضوء يلفّون حول الصورة بغبار لامع — تختار من داخل: الداعمين أو المكبّسين أو الاثنين', type: 'top', opts: { section: 'gifters' }, set: { design: 'throne', sections: ['gifters', 'likers'], top: 3, title: '', palette: 'medal', frame: 'stardust', frameColor: 'original', cycle: 10 } },
            { label: 'عرش الفراشات', sub: 'حلقة ضوء وفراشات ترفرف — تختار من داخل: الداعمين أو المكبّسين أو الاثنين', type: 'top', opts: { section: 'gifters' }, set: { design: 'throne', sections: ['gifters', 'likers'], top: 3, title: '', palette: 'medal', frame: 'butterfly', frameColor: 'original', cycle: 10 } },
            { label: 'القائمة', sub: 'لين توب 10 بطاقات تحت بعض — تختار من داخل وش تعرض', type: 'top', opts: { section: 'gifters' }, set: { design: 'stack', sections: ['gifters', 'likers'], top: 10, title: '', palette: 'medal', frame: 'ring', frameColor: 'original', cycle: 10 } },
            // الدونيشن (Streamlabs): التوب وآخر داعم والهدف — الأليرتات بقسم «الدونيشن»
            { label: 'هدف الدونيشن', sub: 'شريط يتعبّى بالدولار', type: 'goal', set: { metric: 'donations', title: 'هدف الدعم', target: 100, design: 'bar', color: '#ffd54a' } },
            { label: 'هدف الدونيشن — دائرة', sub: 'نسبة الهدف بدائرة', type: 'goal', set: { metric: 'donations', title: 'هدف الدعم', target: 100, design: 'ring', color: '#ffd54a' } },
            { label: 'توب الدونيشن', sub: 'العرش الكريستالي — أعلى 3 داعمين بالدولار', type: 'top', opts: { section: 'donors' }, set: { design: 'throne', sections: ['donors'], top: 3, title: '', palette: 'medal', frame: 'crystal', frameColor: 'original', cycle: 10 } },
            { label: 'قائمة الدونيشن', sub: 'لين توب 10 بالدولار', type: 'top', opts: { section: 'donors' }, set: { design: 'stack', sections: ['donors'], top: 10, title: '', palette: 'medal', frame: 'ring', frameColor: 'original', cycle: 10 } }
        ],
        // قسم «آخر داعم»: كل تصاميمه
        lastsup: [
            { label: 'بطاقة', sub: 'بطاقة فيها عنوان واسم الداعم ومبلغه، والرسالة اختيارية', type: 'lastdonation' },
            { label: 'خط متوهّج', sub: 'الاسم والمبلغ فوق خط ضوء ونجمة تمشي عليه — بدون نصوص', type: 'lastdonation', set: { design: 'line', title: '' } },
            { label: 'شريط الموج', sub: 'شريط غامق بتوهّج وموج حرير يتحرك داخله، والنص ثابت أو يمشي — بدون نصوص', type: 'lastdonation', set: { design: 'wave', motion: 'static', title: '' } },
            { label: 'شريط الفراشات', sub: 'نفس شريط الموج بس داخله فراشات تطير، والنص ثابت أو يمشي — بدون نصوص', type: 'lastdonation', set: { design: 'flutter', motion: 'static', title: '' } },
            { label: 'كبسولة مقسومة', sub: 'نصها للمبلغ بلون ونصها للاسم، ونقطة تومض — بدون نصوص', type: 'lastdonation', set: { design: 'split', title: '' } },
        ],
        goals: [
            { label: 'هدف التكبيسات', sub: 'شريط يتعبّى', type: 'goal' },
            { label: 'هدف الماس', sub: 'دائرة', type: 'goal', set: { metric: 'diamonds', title: 'هدف الماس', target: 1000, design: 'ring', color: '#4dd8ff' } },
            { label: 'هدف المتابعين', sub: 'شريط', type: 'goal', set: { metric: 'follows', title: 'هدف المتابعين', target: 100, color: '#7cff6b' } },
            { label: 'عدّادات كبسولات', sub: 'تكبيسات وماس ومتابعين', type: 'counter' },
            { label: 'أرقام كبيرة', sub: 'للزاوية', type: 'counter', set: { design: 'big', metrics: ['likes', 'diamonds'] } },
            { label: 'قائمة أرقام', sub: 'تحت بعض', type: 'counter', set: { design: 'stack', metrics: ['likes', 'diamonds', 'follows', 'shares'] } }
        ],
        audio: [
            { label: 'مشغّل الأغاني', sub: 'المشاهد يكتب «!تشغيل» واسم الأغنية وتشتغل', type: 'music', at: [0.85, 0.12] }
        ],
        jar: [
            { label: 'وعاء الهدايا', sub: 'صور الهدايا تطيح فيه وتتكدّس، وتحته مجموع الماس', type: 'jar' },
            { label: 'كرة القمر', sub: 'سائل يتموّج ويتعبّى حسب الدعم', type: 'goal', set: { design: 'orb', metric: 'diamonds', title: 'هدف الدعم', target: 5000, autoNext: true, palette: 'lavender', speed: 'normal', bubbles: true, showNums: true, showPct: false, size: 3.4, color: '#a68bff' } },
            { label: 'القط المضيء', sub: 'قط من زجاج بنيون يتعبّى بالدعم، وله انعكاس', type: 'goal', set: { design: 'cat', metric: 'diamonds', title: 'هدف الدعم', target: 5000, autoNext: true, palette: 'amber', speed: 'normal', bubbles: true, showNums: true, showPct: false, size: 3.4, color: '#ff9a45' } },
            { label: 'القط الدائري', sub: 'قط مدوّر من زجاج بنيون قوس قزح، يتعبّى بالدعم', type: 'goal', set: { design: 'blob', metric: 'diamonds', title: 'هدف الدعم', target: 5000, autoNext: true, palette: 'aurora', speed: 'normal', bubbles: true, showNums: true, showPct: false, size: 3.4, color: '#ff8fd2' } },
            { label: 'هلال الفراشات', sub: 'هلال زجاج فضّي وفراشتين، يتعبّى بالدعم', type: 'goal', set: { design: 'crescent', metric: 'diamonds', title: 'هدف الدعم', target: 5000, autoNext: true, palette: 'silver', speed: 'normal', bubbles: true, showNums: true, showPct: false, size: 3.4, color: '#b9bfff' } }
        ],
        // تصاميم النصوص الجديدة (القديمة انشالت كلها بطلب صاحب المنصة)
        text: [
            { label: 'ريشة اللانهاية', sub: 'ريشة على شكل ∞ تلف النص، وطيور وقلبين — متحركة بنعومة', type: 'text', set: { text: 'حياكم', font: 'elmessiri', size: 7, color: '#ffffff', deco: 'infinity' } },
            { label: 'ريشتين ونجوم', sub: 'لانهاية بريشتين متقابلتين، ونجوم تلمع وقلب — متحركة بنعومة', type: 'text', set: { text: 'حياكم', font: 'ruwudu', size: 7, color: '#ffffff', deco: 'infinity2' } }
        ],
        shapes: [
            { label: 'لوحة زجاجية', sub: 'خلفية للأدوات', type: 'shape', opts: { shape: 'round', fill: 'glass', w: 60, h: 36 } },
            { label: 'شريط سفلي', sub: 'بعرض الشاشة', type: 'shape', opts: { shape: 'rect', fill: 'gradient', w: 178, h: 12, color: '#7a3fd4' }, at: [0.5, 0.92] },
            { label: 'إطار نيون', sub: 'حول الكاميرا', type: 'shape', opts: { shape: 'round', fill: 'neon', w: 64, h: 40, color: '#4dd8ff' } },
            { label: 'كبسولة', sub: 'تحت عنوان', type: 'shape', opts: { shape: 'pill', fill: 'gradient', w: 42, h: 9, color: '#ff4d6d' } },
            { label: 'دائرة', sub: 'خلف أيقونة', type: 'shape', opts: { shape: 'circle', fill: 'solid', w: 16, color: '#ffd54a' } },
            { label: 'إطار', sub: 'حدود بس', type: 'shape', opts: { shape: 'round', fill: 'outline', w: 60, h: 36, color: '#ffffff' } }
        ]
    };

    var screens = [];
    var cur = null;            // الشاشة المفتوحة { id, name, key, design, updatedAt }
    var maxScreens = 12;
    var tiktokLinked = true;
    var section = 'alerts';
    var view = 'home';         // home | screens | editor
    var me = null;             // الحساب (AGPAuth.getCachedUser)
    var vyInfo = null;         // من لوحة تحكم فيرو (/api/auth/me → veyro): حالة الحساب، الاشتراك، الإعلان
    var panelOpen = true;
    var selectedId = null;
    var textTab = 'text';
    var iconTab = 'icons';
    // مكتبة فيرو العامة (أصول ينشرها الأدمن من veyro/admin.html): أليرتات، توبات، أيقونات، إطارات، أصوات
    var vyLib = { list: [], loaded: false, loading: false, cbs: [] };
    /** يجيب المكتبة مرة وحدة. cb = يعيد الرسم لما توصل (ما ينادى لو كانت محمّلة أصلاً). */
    function loadVyLib(cb) {
        if (vyLib.loaded) return;
        if (cb) vyLib.cbs.push(cb);
        if (vyLib.loading) return;
        vyLib.loading = true;
        api('GET', '/api/veyro/library').then(function (d) { vyLib.list = d.success ? (d.assets || []) : []; })
            .catch(function () { vyLib.list = []; })
            .then(function () { vyLib.loading = false; vyLib.loaded = true; var c = vyLib.cbs; vyLib.cbs = []; c.forEach(function (f) { f(); }); });
    }
    function libOf(type) { return vyLib.list.filter(function (a) { return a.type === type && (type === 'top' ? a.top : a.mime); }); }
    var iconColor = '#ffd54a';
    var drag = null, resize = null;
    var F = null;
    var nodes = {};
    var save = { timer: null, pending: false, busy: false, again: false };

    function S() { return O.getState(); }
    function find(id) { return S().items.filter(function (it) { return it.id === id; })[0] || null; }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function orientNow() { return S().editOrient === 'p' ? 'p' : 'l'; }
    function curKey() { return O.keyFor(TEMPLATE, orientNow()); }

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    function button(label, cls, onClick) {
        var b = el('button', cls, label);
        b.type = 'button';
        b.addEventListener('click', onClick);
        return b;
    }
    function iconEl(name) { var s = el('span'); s.innerHTML = svg(ic(name)); return s.firstChild; }

    var toastTimer = null;
    function toast(msg) {
        toastEl.textContent = msg;
        toastEl.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
    }

    /* ---------------- السيرفر ---------------- */

    // كل طلبات فيرو لسيرفر فيرو المستقل (O.veyroBase — js/agp-stream-overlay.js)، والدخول نفسه بحساب ألعاب أيمن (AGPAuth)
    function apiBase() { return O.veyroBase(); }
    function token() {
        try { return (window.AGPAuth && window.AGPAuth.getToken && window.AGPAuth.getToken()) || localStorage.getItem('agp_auth_token'); } catch (e) { return null; }
    }
    function api(method, path, data, keepalive) {
        var opt = { method: method, headers: { 'Authorization': 'Bearer ' + token() } };
        if (data) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(data); }
        if (keepalive) opt.keepalive = true;
        return fetch(apiBase() + path, opt).then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (d) { d = d || {}; d._status = res.status; return d; });
        });
    }

    // screen.html (مو live.html) و&v=: رابط جديد = تطبيق البث يجيب آخر نسخة بدل نسخة قديمة مخزّنة
    function linkUrl(scr) { return scr ? new URL('screen.html?k=' + scr.key + '&v=' + O.LIVE_VERSION, location.href).href : ''; }

    function setSaved(kind, text) {
        savedEl.className = 'ob-saved' + (kind === 'ok' ? ' ok' : kind === 'bad' ? ' bad' : '');
        savedEl.textContent = text || { ok: 'محفوظ ✓', saving: 'يحفظ…', bad: 'ما انحفظ' }[kind] || '';
    }

    /** بعد أي تعديل على S(): يحدّث البيانات ويجدول الحفظ. */
    /**
     * «جرّب»: يطلع هنا بالمعاينة، وبنفس اللحظة على رابط الشاشة المفتوح بـOBS / TikTok LIVE Studio
     * (POST /api/screens/test-alert — الرابط يسحبه خلال ثانيتين). لو الأليرت جديد نحفظ أول.
     */
    function tryAlert(it, type) {
        // المعاينة هنا صامتة: الصوت يطلع من تطبيق البث بس (لا يتكرر مرتين)
        O.alertDemo(it.id, type, { mute: true });
        if (!cur) return;
        if (save.pending) flush();
        api('POST', '/api/screens/test-alert', { id: cur.id, itemId: it.id, type: type }).then(function (d) {
            if (!d || !d.success) { toast('التجربة اشتغلت هنا بس — ما وصلت لشاشة البث (حدّث الصفحة وجرّب)'); return; }
            var m = liveMsg();
            toast(m.state === 'ok' ? 'التجربة طالعة بشاشة البث بعد ثواني…' : m.tip);
            if (m.state !== 'ok') return;
            // بعد ثواني: رابط الشاشة يبلّغ وش صار بالتجربة (اشتغل الفيديو أو لا ولماذا)
            var sent = Date.now();
            setTimeout(function () { pollLive(function () { var r = testResult(sent); if (r) toast(r); }); }, 7000);
        }).catch(function () { toast('التجربة اشتغلت هنا بس — تأكد من الاتصال'); });
    }

    /** تشخيص رابط الشاشة: "mp4|webm|gl|آخر نتيجة|قبل كم ثانية". */
    function diagOf(x) {
        var a = String((x && x.diag) || '').split('|');
        var sz = /^(\d+)x(\d+)$/.exec(a[5] || '');
        return { mp4: a[0] || '', webm: a[1] || '', gl: a[2] === '1', last: a[3] || '', lastAgo: a[4] === '' || a[4] == null ? null : Number(a[4]),
            size: sz ? { w: Number(sz[1]), h: Number(sz[2]) } : null };
    }
    function testResult(sent) {
        var mine = cur && liveState.list.filter(function (x) { return String(x.id) === String(cur.id); })[0];
        if (!mine) return null;
        var d = diagOf(mine);
        var age = (Date.now() - sent) / 1000;
        if (d.lastAgo == null || d.lastAgo > age + 3) return 'التجربة وصلت للرابط بس ما بدأ أي أليرت — تأكد إن الأليرت مفعّل (مو مطفي) وجرّب مرة ثانية.';
        if (d.last === 'played') return 'الأليرت اشتغل بشاشة البث ✓';
        if (/^error/.test(d.last)) return 'تطبيق البث ما قدر يشغّل فيديو الأليرت (' + (d.mp4 === 'no' ? 'ما يدعم ملفات MP4' : 'خطأ ' + d.last.split(':')[1]) + ') — طلعت الصورة والاسم والرسالة بس.';
        if (d.last === 'blocked') return 'تطبيق البث منع تشغيل الفيديو تلقائياً — طلعت الصورة والاسم والرسالة بس.';
        return null;
    }

    /*
     * «متصلة بتطبيق البث»: رابط الشاشة المفتوح بـOBS / TikTok LIVE Studio يسأل السيرفر كل
     * ثانيتين، فنعرف هل الشاشة اللي تعدّلها هي نفسها اللي بالتطبيق (GET /api/screens/live-status).
     */
    var liveState = { list: [], at: 0 };
    var liveChip = document.createElement('button');
    liveChip.type = 'button';
    liveChip.className = 'ob-live';
    copyBtn.parentNode.insertBefore(liveChip, copyBtn);
    liveChip.addEventListener('click', function () { toast(liveMsg().tip); });
    function liveMsg() {
        var mine = cur && liveState.list.filter(function (x) { return String(x.id) === String(cur.id); })[0];
        var fresh = function (x) { return x && x.agoMs != null && x.agoMs < 12000; };
        var cur2 = mine && mine.vers && mine.vers[O.LIVE_VERSION] != null && mine.vers[O.LIVE_VERSION] < 12000;
        if (cur2) {
            var d = diagOf(mine);
            if (d.mp4 === 'no') return { state: 'old', label: 'التطبيق ما يشغّل MP4', tip: 'هالشاشة مفتوحة بتطبيق البث، بس التطبيق ما يقدر يشغّل فيديوهات MP4 — الأليرت يطلع بالصورة والاسم والرسالة بس. ارفع الأليرت بصيغة WebM.' };
            return { state: 'ok', label: 'متصلة بتطبيق البث', tip: 'هالشاشة مفتوحة الحين بتطبيق البث ✓ — أي «جرّب» يطلع فيها.' + (d.gl ? '' : ' (التطبيق ما فيه WebGL، فالتفريغ ما يشتغل فيه.)') };
        }
        if (fresh(mine)) return { state: 'old', label: 'الرابط قديم — انسخه من جديد', tip: 'تطبيق البث فاتح هالشاشة برابط قديم (نسخة مخزّنة ما تعرف التصاميم الجديدة ولا التجربة). اضغط «نسخ رابط الشاشة» والصقه بمكان الرابط القديم بالمصدر.' };
        var other = liveState.list.filter(function (x) { return fresh(x) && (!cur || String(x.id) !== String(cur.id)); })[0];
        var os = other && screens.filter(function (s) { return String(s.id) === String(other.id); })[0];
        if (os) return { state: 'off', label: 'التطبيق فاتح شاشة ثانية', tip: 'تطبيق البث فاتح شاشة «' + os.name + '» مو هذي — يا تعدّل «' + os.name + '»، أو انسخ رابط هالشاشة وحطه بالمصدر بدال القديم.' };
        return { state: 'off', label: 'مو مفتوحة بتطبيق البث', tip: 'رابط هالشاشة مو مفتوح بأي تطبيق بث الحين. انسخ الرابط («نسخ رابط الشاشة») وحطه بـOBS أو TikTok LIVE Studio كمصدر «رابط»، وخلّ التطبيق مفتوح.' };
    }
    /*
     * مقاس الشاشة بتطبيق البث: الرابط المفتوح بـOBS / TikTok LIVE Studio يرسل مقاسه الفعلي.
     * لو نسبته مو نفس القالب (مثلاً OBS على 800×600 الافتراضي)، الأماكن ما تطابق المعاينة.
     */
    function appSize() {
        var mine = cur && liveState.list.filter(function (x) { return String(x.id) === String(cur.id); })[0];
        if (!mine || mine.diagAgoMs == null || mine.diagAgoMs > 15000) return null;
        return diagOf(mine).size;
    }
    function sizeCheck() {
        var s = appSize();
        if (!s || s.w < 50 || s.h < 50) return null;
        var o = orientNow(), want = o === 'l' ? '1920×1080' : '1080×1920';
        var appO = s.w >= s.h ? 'l' : 'p';
        var txt = s.w + '×' + s.h;
        if (appO !== o) return { ok: false, label: 'بتطبيق البث: ' + txt,
            tip: 'تطبيق البث فاتح الشاشة ' + (appO === 'p' ? 'عمودي' : 'أفقي') + ' (' + txt + ')، وأنت تعدّل ' + (o === 'l' ? 'الأفقي' : 'العمودي') + '. غيّر الاتجاه من «الرابط والإعدادات» عشان تعدّل نفس اللي يطلع بالبث، أو غيّر مقاس المصدر لـ' + want + '.' };
        var r = s.w / s.h, rw = o === 'l' ? 1920 / 1080 : 1080 / 1920;
        if (Math.abs(r / rw - 1) > 0.02) return { ok: false, label: 'بتطبيق البث: ' + txt,
            tip: 'مقاس المصدر بتطبيق البث ' + txt + '، مو بنسبة ' + want + '، فالأماكن ما تطابق المعاينة. من خصائص المصدر خلّ العرض والطول ' + want.replace('×', ' × ') + '.' };
        return { ok: true, label: 'بتطبيق البث: ' + txt + ' ✓', tip: 'مقاس المصدر بتطبيق البث مطابق للمعاينة — أي شي تحطه هنا يطلع بنفس مكانه بالضبط بالبث.' };
    }
    function paintSizeTag() {
        var tag = frame.querySelector('.ob-ftag');
        if (!tag) return;
        var old = tag.querySelector('.ob-fapp');
        if (old) old.remove();
        var c = sizeCheck();
        tag.classList.toggle('bad', Boolean(c && !c.ok));
        tag.title = c ? c.tip : 'المعاينة بنفس نسبة شاشة البث — حط المصدر بتطبيق البث على هالمقاس';
        if (!c) return;
        tag.appendChild(el('em', 'ob-fapp' + (c.ok ? ' ok' : ''), c.label));
    }
    function paintLive() {
        paintSizeTag();
        var m = liveMsg();
        liveChip.className = 'ob-live ' + m.state;
        liveChip.textContent = '';
        liveChip.appendChild(el('i'));
        liveChip.appendChild(el('span', null, m.label));
        liveChip.title = m.tip;
        liveChip.hidden = !cur;
    }
    function pollLive(then) {
        if (!cur || (document.hidden && !then) || view !== 'editor') return;
        api('GET', '/api/screens/live-status').then(function (d) {
            if (d && d.success) { liveState.list = d.screens || []; liveState.at = Date.now(); paintLive(); }
            if (then) then();
        }).catch(function () { /* الدورة الجاية */ });
    }
    setInterval(pollLive, 5000);

    function commit() {
        markDirty();
        O.commit();
        save.pending = true;
        setSaved('saving');
        clearTimeout(save.timer);
        save.timer = setTimeout(flush, 700);
    }

    function flush(keepalive) {
        clearTimeout(save.timer);
        if (!save.pending || !cur) return;
        if (save.busy) { save.again = true; return; }
        save.pending = false;
        save.busy = true;
        var scr = cur;
        var design = JSON.parse(JSON.stringify(S()));
        scr.design = design;
        api('POST', '/api/screens/save', { id: scr.id, design: design }, keepalive).then(function (d) {
            if (d.success) { scr.updatedAt = d.updatedAt; setSaved('ok'); }
            else setSaved('bad', d.error === 'too_many_items' ? 'عناصر كثيرة' : d.error === 'design_too_large' ? 'التصميم كبير' : 'ما انحفظ');
        }).catch(function () { setSaved('bad'); save.pending = true; }).then(function () {
            save.busy = false;
            if (save.again || save.pending) { save.again = false; save.timer = setTimeout(flush, 1500); }
        });
    }

    window.addEventListener('beforeunload', function () { if (save.pending) flush(true); });

    /* ---------------- الشاشات ---------------- */

    function freshDesign() {
        return { v: 3, enabled: true, template: TEMPLATE, editOrient: 'l', preview: 'checker', items: [] };
    }

    function openScreen(scr) {
        markDirty();
        if (cur && cur !== scr && save.pending) flush();
        cur = scr;
        try { localStorage.setItem(LAST_KEY, String(scr.id)); } catch (e) { /* ignore */ }
        var d = scr.design && Array.isArray(scr.design.items) ? JSON.parse(JSON.stringify(scr.design)) : freshDesign();
        d.template = TEMPLATE;
        if (d.editOrient !== 'p') d.editOrient = 'l';
        O.setState(d);
        selectedId = null;
        setSaved(scr.updatedAt ? 'ok' : '', scr.updatedAt ? 'محفوظ ✓' : '');
        renderChips();
        renderRail();
        renderPanel();
        renderCanvas();
        renderZoom();
        if (media.loaded) syncLibKeys(); else loadMedia();
        paintLive();
        pollLive();
    }

    /** stay = تبقى بالصفحة الحالية (أول شاشة تنسوى تلقائياً). */
    function createScreen(name, design, stay, then) {
        if (screens.length >= maxScreens) { toast('وصلت للحد: ' + maxScreens + ' شاشة'); return; }
        api('POST', '/api/screens/create', { name: name || '', design: design || freshDesign() }).then(function (d) {
            if (!d.success) { toast(d.error === 'too_many_screens' ? 'وصلت للحد: ' + maxScreens + ' شاشة' : 'ما قدرنا نسوي الشاشة'); return; }
            screens.push(d.screen);
            // تكرار من صفحة الشاشات: الشاشة المفتوحة تبقى زي ما هي
            if (!stay || !cur) openScreen(d.screen);
            if (then) then();
            else if (stay) renderViews();
            else go('editor', design ? null : 'alerts');
            toast('انضافت «' + d.screen.name + '» — رابطها جاهز بقسم «الشاشة»');
        }).catch(function () { toast('ما قدرنا نسوي الشاشة — تأكد من الاتصال'); });
    }

    function renameScreen(name) {
        if (!cur) return;
        var scr = cur;
        api('POST', '/api/screens/save', { id: scr.id, name: name }).then(function (d) {
            if (d.success) { scr.name = d.name; renderChips(); renderViews(); }
        }).catch(function () { /* ignore */ });
    }

    function deleteScreen(target) {
        var scr = target && target.id ? target : cur;
        if (!scr) return;
        if (!window.confirm('تحذف «' + scr.name + '»؟ رابطها بيوقف على طول.')) return;
        if (scr === cur) save.pending = false;
        api('POST', '/api/screens/delete', { id: scr.id }).then(function (d) {
            if (!d.success) { toast('ما قدرنا نحذفها'); return; }
            screens = screens.filter(function (x) { return x.id !== scr.id; });
            if (scr === cur) {
                cur = null;
                if (screens.length) openScreen(screens[0]);
                else { createScreen('شاشتي الأولى'); return; }
            }
            renderViews();
            toast('انحذفت الشاشة');
        }).catch(function () { toast('ما قدرنا نحذفها'); });
    }

    function newKey() {
        if (!cur) return;
        if (!window.confirm('الرابط القديم بيوقف على طول، ولازم تحط الجديد بتطبيق البث. تكمل؟')) return;
        var scr = cur;
        api('POST', '/api/screens/new-key', { id: scr.id }).then(function (d) {
            if (d.success) { scr.key = d.key; renderPanel(); toast('تغيّر الرابط — انسخ الجديد'); }
        }).catch(function () { toast('ما قدرنا نغيّر الرابط'); });
    }

    function copyLink(target) {
        var scr = target && target.id ? target : cur;
        if (!scr) return;
        var url = linkUrl(scr);
        var done = function () { toast('انسخ الرابط ✓ — حطه بتطبيق البث كـ Browser Source'); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { window.prompt('انسخ الرابط:', url); });
        else window.prompt('انسخ الرابط:', url);
    }
    copyBtn.addEventListener('click', function () { copyLink(); });

    function renderChips() {
        chipsEl.textContent = '';
        screens.forEach(function (scr) {
            var c = button('', 'ob-chip' + (scr === cur ? ' on' : ''), function () { if (scr !== cur) { openScreen(scr); renderViews(); } });
            c.appendChild(el('i', 'dot'));
            c.appendChild(el('span', null, scr.name));
            c.title = scr.name;
            chipsEl.appendChild(c);
        });
        if (screens.length < maxScreens) {
            var add = button('+ شاشة جديدة', 'ob-chip add', function () { createScreen(''); });
            chipsEl.appendChild(add);
        }
        var on = chipsEl.querySelector('.on');
        if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }

    /* ---------------- القائمة الجانبية (يسار) ---------------- */

    function secOf(key) { return SECTIONS.filter(function (s) { return s.key === key; })[0]; }

    function navItem(label, icon, on, onClick, badge) {
        var b = button('', 'vy-item' + (on ? ' on' : ''), onClick);
        b.innerHTML = svg(ic(icon));
        b.appendChild(el('span', 'lbl', label));
        if (badge) b.appendChild(el('span', 'badge', badge));
        b.setAttribute('aria-label', label);
        b.setAttribute('data-tip', label);
        if (on) b.setAttribute('aria-current', 'page');
        return b;
    }

    /** قسم أداة من القائمة: يفتح المحرر عليه، والضغط مرة ثانية يطوي اللوحة. */
    function pickSection(key) {
        if (view === 'editor' && key === section && panelOpen && !selectedId) { panelOpen = false; }
        else { section = key; panelOpen = true; }
        if (selectedId) { selectedId = null; renderCanvas(); }
        go('editor');
    }

    function renderRail() {
        navEl.textContent = '';
        var n = S().items.length;
        NAV.forEach(function (g) {
            var box = el('section', 'nav-category');
            box.appendChild(el('h2', null, g.label));
            g.items.forEach(function (it) {
                if (it.view) {
                    box.appendChild(navItem(VIEW_TITLES[it.view], VIEW_ICONS[it.view], view === it.view, function () { go(it.view); }, it.view === 'screens' && screens.length ? String(screens.length) : ''));
                } else if (it.sec) {
                    var sec = secOf(it.sec);
                    box.appendChild(navItem(sec.label, sec.icon, view === 'editor' && section === it.sec && panelOpen && !selectedId, function () { pickSection(it.sec); }, it.sec === 'layers' && cur && n ? String(n) : ''));
                } else if (it.act === 'sub' && vyInfo && vyInfo.sub) {
                    // «اشتراكاتي»: نفس نافذة الاشتراك والكود (showGate) — يطلع بس لما لوحة فيرو ترسل حالة الاشتراك
                    box.appendChild(navItem('اشتراكاتي', 'check', false, function () { app.classList.remove('drawer'); showGate('subscribe', true); }));
                }
            });
            navEl.appendChild(box);
        });
        renderLinks();
        // بالجوال: نفس أقسام المحرر كشريط فوقه
        mtabs.textContent = '';
        TOOL_KEYS.concat(['layers', 'screen']).forEach(function (k) {
            var sec = secOf(k);
            mtabs.appendChild(navItem(sec.label, sec.icon, section === k && panelOpen && !selectedId, function () { pickSection(k); }));
        });
        var on = mtabs.querySelector('.on');
        if (on && on.scrollIntoView && view === 'editor') on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }

    /** الروابط تحت القائمة: صفحات موجودة بموقع ألعاب أيمن + «لوحة التحكم» للأدمن (كانت تحت الحساب). */
    function renderLinks() {
        if (!linksEl) return;
        linksEl.textContent = '';
        function link(label, href, icon, cls) {
            var a = el('a', 'ob-btn ghost' + (cls ? ' ' + cls : ''));
            a.href = href;
            a.innerHTML = icon;
            a.appendChild(el('span', 'lbl', label));
            a.setAttribute('data-tip', label);
            linksEl.appendChild(a);
            return a;
        }
        var S_ = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
        if (vyInfo && vyInfo.isAdmin) link('لوحة التحكم', 'admin.html', S_ + '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>', 'vy-adminbtn');
        link('ألعاب أيمن', '../games.html', S_ + '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/></svg>');
        link('الدعم الفني', '../support-tickets.html', S_ + '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M5.6 5.6l3.6 3.6M14.8 14.8l3.6 3.6M14.8 9.2l3.6-3.6M5.6 18.4l3.6-3.6"/></svg>');
        // «إصلاح المصادر»: يفتح الشروحات (طريقة إضافة الرابط بـOBS وTikTok LIVE Studio)
        var fix = link('⟳ إصلاح المصادر', '?view=guides', '', 'fix');
        fix.addEventListener('click', function (e) { e.preventDefault(); go('guides'); });
    }

    /*
     * الرابط: ?view=<صفحة أو قسم أداة> (مواصفات اللوحة). الروابط القديمة (#home، #tools/alerts…) تشتغل،
     * و?s=<رقم الشاشة> يبقى زي ما هو. pushState = زر الرجوع بالمتصفح يرجع للصفحة اللي قبل.
     */
    var fromPop = false, navReady = false;
    function urlFor(v, sec) {
        var q = new URLSearchParams(location.search);
        q.set('view', v === 'editor' ? sec : v);
        return location.pathname + '?' + q.toString();
    }

    /** التنقّل بين الصفحات: home | screens | stats | streamlabs | guides | editor (و sec = قسم أداة بالمحرر). */
    function go(next, sec) {
        if (sec) { section = sec; panelOpen = true; selectedId = null; }
        if (next === 'editor' && !cur) { if (screens[0]) openScreen(screens[0]); else { next = 'screens'; } }
        var changed = next !== view;
        view = next;
        syncFocus();
        if (view !== 'editor') setSim(false);
        syncMini();
        VIEWS_ALL.forEach(function (v) {
            var sEl = document.getElementById('vy-' + v);
            sEl.hidden = v !== view;
            if (v === view && changed) { sEl.classList.remove('enter'); void sEl.offsetWidth; sEl.classList.add('enter'); }
        });
        mtitle.textContent = view === 'editor' ? (secOf(section) || {}).label || VIEW_TITLES.editor : VIEW_TITLES[view];
        document.title = 'Veyro — ' + (view === 'editor' && cur ? cur.name : VIEW_TITLES[view]);
        app.classList.remove('drawer');
        try {
            var url = urlFor(view, section);
            // أول فتح للصفحة replaceState (ما نضيف خطوة رجوع وهمية)، وبعدها كل صفحة جديدة pushState
            if (fromPop) { /* زر الرجوع: الرابط تغيّر أصلاً */ }
            else if (url !== location.pathname + location.search || location.hash) history[changed && navReady ? 'pushState' : 'replaceState'](null, '', url);
            navReady = true;
        } catch (e) { /* ignore */ }
        renderRail();
        paintSim();
        // الرئيسية والشاشات ما تنعاد رسمتها إلا لو تغيّر شي (أسرع تنقّل)
        if (view === 'home') { if (dirty.home) renderHome(); }
        else if (view === 'streamlabs') renderStreamlabsView();
        else if (view === 'guides') renderGuidesView();
        else if (view === 'stats') {
            // «إحصائيات البث» (stats-card.js): تنبني أول مرة، وبعدها تحدّث أرقامها بس
            if (!statsUi && window.VeyroStats) statsUi = window.VeyroStats.mount(statsBody, { api: api, toast: toast });
            else if (statsUi && changed) statsUi.refresh();
        }
        else if (view === 'screens') { if (dirty.screens) renderScreensView(); }
        else {
            var wasClosed = body.classList.contains('closed');
            renderPanel();
            body.classList.toggle('closed', !panelOpen);
            if (changed || !F) renderCanvas();
            // بعد ما تخلص حركة فتح/طي اللوحة تتغيّر مساحة المعاينة
            if (wasClosed !== !panelOpen) setTimeout(function () { if (!drag) renderCanvas(); }, 380);
        }
    }

    /** شي تغيّر بالشاشات: الرئيسية وصفحة الشاشات تنرسم من جديد أول ما تنفتح. */
    var dirty = { home: true, screens: true };
    function markDirty() { dirty.home = true; dirty.screens = true; }

    /** يعيد رسم الصفحة المفتوحة لو هي الرئيسية أو الشاشات (بعد تغيّر قائمة الشاشات). */
    function renderViews() {
        markDirty();
        renderRail();
        if (view === 'home') renderHome();
        else if (view === 'screens') renderScreensView();
    }

    function layoutChanged() {
        body.classList.toggle('closed', !panelOpen);
        if (!panelOpen) body.classList.remove('wide');
        setTimeout(function () { if (!drag) renderCanvas(); }, 380);
    }

    /* ---------------- عناصر الإعدادات ---------------- */

    function row(label, control, col, sub) {
        // أكثر من 3 خيارات ما توسع جنب العنوان — تنزل تحته بأعمدة متساوية
        if (!col && control && control.classList && control.classList.contains('ob-pills') && control.children.length > 3) col = true;
        var r = el('div', 'ob-row' + (col ? ' col' : ''));
        var l = el('span', 'ob-label', label);
        if (sub) l.appendChild(el('small', null, sub));
        r.appendChild(l);
        // شريط التمرير لحاله ما يبيّن القيمة — نحط جنبه رقمها ويتحدّث وأنت تسحب
        if (control && control.classList && control.classList.contains('ob-range')) control = withValue(control);
        r.appendChild(control);
        return r;
    }
    /** قيمة الشريط: 0–1 = نسبة ٪، والباقي رقم بعدد خانات الخطوة. */
    function rangeText(s) {
        var v = Number(s.value), max = Number(s.max), step = Number(s.step) || 1;
        if (Number(s.min) >= 0 && max <= 1) return Math.round(v * 100) + '٪';
        var dec = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
        return String(Number(v.toFixed(dec)));
    }
    function withValue(s) {
        var w = el('div', 'ob-rng');
        var b = el('output', 'ob-rval', rangeText(s));
        s.addEventListener('input', function () { b.textContent = rangeText(s); });
        w.appendChild(s);
        w.appendChild(b);
        return w;
    }

    /*
     * مجموعة إعدادات بعنوان (المحتوى، الشكل، الألوان…) تنطوي بالضغط على عنوانها.
     * ترجع جسم المجموعة: الصفوف تنضاف له بدل اللوحة. حالة الطي تبقى لين تسكّر الصفحة.
     */
    var grpShut = {};
    function group(box, title, sub) {
        var key = (selectedId ? (find(selectedId) || {}).type : section) + ':' + title;
        var g = el('section', 'ob-grp' + (grpShut[key] ? ' shut' : ''));
        g.setAttribute('data-title', title);
        var h = button('', 'ob-grp-h', function () {
            var shut = g.classList.toggle('shut');
            grpShut[key] = shut;
            h.setAttribute('aria-expanded', String(!shut));
        });
        h.setAttribute('aria-expanded', String(!grpShut[key]));
        var t = el('span', 'ob-grp-t', title);
        if (sub) t.appendChild(el('small', null, sub));
        h.appendChild(t);
        var chev = el('i', 'ob-grp-c');
        chev.innerHTML = svg('<path d="M15.4 7.4L14 6l-6 6 6 6 1.4-1.4L10.8 12z"/>');
        h.appendChild(chev);
        var b = el('div', 'ob-grp-b');
        g.appendChild(h);
        g.appendChild(b);
        box.appendChild(g);
        return b;
    }
    function pills(options, current, onPick, multi) {
        var g = el('div', 'ob-pills');
        options.forEach(function (opt) {
            var on = multi ? current.indexOf(opt.value) !== -1 : opt.value === current;
            g.appendChild(button(opt.label, 'ob-pill' + (on ? ' on' : ''), function () { onPick(opt.value); }));
        });
        return g;
    }
    function swatches(current, onPick) {
        var g = el('div', 'ob-sw');
        O.COLORS.forEach(function (c) {
            var b = button('', c === current ? 'on' : '', function () { onPick(c); });
            b.style.background = c;
            b.setAttribute('aria-label', c);
            g.appendChild(b);
        });
        var pick = document.createElement('input');
        pick.type = 'color';
        pick.value = /^#[0-9a-f]{6}$/i.test(current || '') ? current : '#ffffff';
        pick.title = 'لون مخصص';
        pick.addEventListener('change', function () { onPick(pick.value); });
        g.appendChild(pick);
        return g;
    }
    function slider(min, max, step, value, onInput) {
        var s = document.createElement('input');
        s.type = 'range';
        s.className = 'ob-range';
        s.min = min; s.max = Math.max(max, Number(value) || 0); s.step = step; s.value = value;
        s.addEventListener('input', function () { onInput(Number(s.value)); });
        return s;
    }
    function textInput(value, max, onInput, multiline) {
        var i = document.createElement(multiline ? 'textarea' : 'input');
        if (!multiline) i.type = 'text';
        else i.rows = 2;
        i.className = 'ob-input';
        i.maxLength = max;
        i.value = value || '';
        i.addEventListener('input', function () { onInput(i.value); });
        return i;
    }
    function toggle(checked, onChange) {
        var l = el('label', 'ob-toggle');
        var i = document.createElement('input');
        i.type = 'checkbox';
        i.checked = Boolean(checked);
        i.addEventListener('change', function () { onChange(i.checked); });
        l.appendChild(i);
        l.appendChild(el('span'));
        return l;
    }
    function opts(list) { return list.map(function (x) { return { label: x.label, value: x.key }; }); }

    /** تعديل خاصية: يحفظ ويعيد رسم المعاينة؛ repaint = يعيد رسم اللوحة (للأزرار، مو للكتابة). */
    function update(it, key, value, repaint) {
        it[key] = value;
        commit();
        rebuildNode(it);
        if (repaint) renderPanel();
    }

    /* ---------------- إضافة وتعديل العناصر ---------------- */

    /** اسم الأليرت: اللي سمّاه الستريمر (it.nick)، وإلا اسم الفيديو. يبان بالمحرر بس، مو بالبث. */
    function alertName(it) {
        var nick = String(it.nick || '').trim();
        if (nick) return nick;
        return O.isVideoAlert(it) ? (it.video.name || 'أليرت فيديو') : 'أليرت بطاقة';
    }
    function renameAlert(it, v) {
        it.nick = String(v || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        if (!it.nick) delete it.nick;
        commit();
        renderRail();
        renderFocusList();
        // عنوان اللوحة المفتوحة يتحدّث مع الكتابة (بدون إعادة رسم اللوحة عشان ما تطير الخانة)
        if (selectedId === it.id) { var hp = panel.querySelector('.ob-phead p'); if (hp) hp.textContent = itemName(it); }
    }
    /** خانة تسمية الأليرت (تنحفظ مع الكتابة). */
    function nickInput(it) {
        var inp = textInput(it.nick || '', 60, function (v) { renameAlert(it, v); });
        inp.placeholder = O.isVideoAlert(it) ? (it.video.name || 'اسم الأليرت') : 'اسم الأليرت';
        inp.classList.add('ob-nick');
        return inp;
    }

    function itemName(it) {
        if (it.type === 'text') return (it.text || '').replace(/\s+/g, ' ').trim().slice(0, 28) || 'نص فاضي';
        if (it.type === 'top') return it.title || (O.SECTIONS[it.section] || O.SECTIONS.likers).title;
        if (it.type === 'goal') return it.title || 'هدف';
        if (it.type === 'jar') return it.title || 'وعاء الهدايا';
        if (it.type === 'lastdonation') return it.title || 'آخر دعم';
        if (it.type === 'tts') return 'القارئ الصوتي' + (it.enabled === false ? ' (موقف)' : '');
        if (it.type === 'music') return 'مشغّل الأغاني' + (it.enabled === false ? ' (موقف)' : '');
        if (it.type === 'alert' && String(it.nick || '').trim()) return alertName(it);
        if (O.isVideoAlert(it)) return 'أليرت فيديو: ' + (it.video.name || '');
        if (it.type === 'alert') return 'أليرت: ' + (it.events || []).map(function (k) { return (O.ALERT_EVENTS_ALL[k] || {}).label; }).filter(Boolean).join('، ');
        if (it.type === 'icon' && it.img) return 'أيقونة ' + (it.img.name || 'من فيرو');
        if (it.type === 'icon') return it.emoji ? 'ملصق ' + it.emoji : 'أيقونة ' + ((O.ICON_SET[it.icon] || {}).label || '');
        if (it.type === 'shape') return 'شكل: ' + ((O.SHAPES.filter(function (s) { return s.key === it.shape; })[0] || {}).label || '');
        return it.title || 'عدّادات البث';
    }

    function makeItem(tool) {
        var it = O.newItem(tool.type, tool.opts || {});
        if (tool.set) Object.keys(tool.set).forEach(function (k) { it[k] = Array.isArray(tool.set[k]) ? tool.set[k].slice() : tool.set[k]; });
        return it;
    }

    function addItem(it, at) {
        var spots = [[0.5, 0.3], [0.5, 0.7], [0.2, 0.5], [0.8, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]];
        var spot = at || spots[S().items.length % spots.length];
        it.pos[curKey()] = { x: spot[0], y: spot[1] };
        // الأشكال تنحط تحت باقي العناصر عشان تصير خلفية لها
        if (it.type === 'shape') S().items.unshift(it); else S().items.push(it);
        commit();
        selectedId = it.id;
        textTab = 'text';
        renderRail();
        renderCanvas();
        renderPanel();
        if (O.isDataItem(it)) O.refreshStats();
        if (it.type === 'alert') setTimeout(function () { O.alertDemo(it.id, (it.events || ['gift'])[0]); }, 200);
        var ta = panel.querySelector('textarea');
        if (ta) { ta.focus(); ta.select(); }
    }

    function removeItem(it) {
        S().items = S().items.filter(function (x) { return x.id !== it.id; });
        if (selectedId === it.id) selectedId = null;
        commit();
        renderRail();
        renderCanvas();
        renderPanel();
    }

    function moveItem(it, dir) {
        var list = S().items, i = list.indexOf(it), j = i + dir;
        if (i < 0 || j < 0 || j >= list.length) return;
        list[i] = list[j]; list[j] = it;
        commit();
        renderCanvas();
        renderPanel();
    }

    function duplicate(it) {
        var copy = JSON.parse(JSON.stringify(it));
        copy.id = O.newItem('text').id;
        var k = curKey(), p = O.posOf(it, k);
        copy.pos = {};
        copy.pos[k] = { x: clamp(p.x + 0.04, 0.02, 0.98), y: clamp(p.y + 0.04, 0.02, 0.98) };
        var list = S().items;
        list.splice(list.indexOf(it) + 1, 0, copy);
        commit();
        selectedId = copy.id;
        renderRail();
        renderCanvas();
        renderPanel();
    }

    /* ---------------- المعاينة ---------------- */

    /*
     * «وضع التعديل»: أي عنصر تفتحه ياخذ الشاشة كاملة — شاشة البث الحقيقية كبيرة فوق، وإعداداته
     * تحتها بأعمدة، بدون القائمة الجانبية. الصورة والاسم والرسالة (أليرت الفيديو) تنسحب على الشاشة
     * نفسها (partHit). الرجوع (→ أو Esc) يرجّع المحرر العادي. القارئ الصوتي له صفحته (openTts).
     */
    function focusOn() {
        var it = view === 'editor' && selectedId && find(selectedId);
        return Boolean(it && it.type !== 'tts');
    }
    function syncFocus() {
        var f = focusOn();
        if (app.classList.contains('focus') === f) return false;
        app.classList.toggle('focus', f);
        // الخروج من وضع التعديل فيه حركة (اللوحة ترجع لمكانها): نعيد القياس بعدها
        setTimeout(function () { if (!drag && view === 'editor') renderCanvas(); }, 400);
        return true;
    }

    function renderCanvas() {
        if (!cur) return;
        syncFocus();
        var st = S();
        var o = orientNow();
        var pad = app.classList.contains('focus') ? 14 : 28;
        // شريط وقت أليرت الفيديو (vtl) ياخذ سطر فوق شريط التجربة
        var vtlOn = Boolean(vtlItem());
        var W = stage.clientWidth - pad * 2, H = stage.clientHeight - pad * 2 - 54 - (vtlOn ? 50 : 0);
        if (W < 50 || H < 50) return;
        var box = O.frameIn(TEMPLATE, o, W, H);
        F = { w: box.w, h: box.h };
        frame.style.left = (pad + box.x) + 'px';
        frame.style.top = (pad + box.y) + 'px';
        frame.style.width = box.w + 'px';
        frame.style.height = box.h + 'px';
        var pv = PREVIEWS.filter(function (p) { return p.key === st.preview; })[0] || PREVIEWS[0];
        // «صورتك»: خلفية من جهاز الستريمر للمعاينة بس — بالذاكرة، ما تنحفظ بالشاشة ولا تطلع بالرابط
        var bgImg = localBg || pv.img;
        frame.className = 'ob-frame ' + (bgImg ? 'bg-img' : 'bg-' + pv.key);
        frame.style.backgroundImage = bgImg ? 'url("' + bgImg + '")' : '';
        frame.textContent = '';
        nodes = {};
        var tag = el('div', 'ob-ftag');
        tag.appendChild(el('b', null, o === 'l' ? '1920×1080' : '1080×1920'));
        tag.appendChild(el('span', null, Math.round(box.w / (o === 'l' ? 1920 : 1080) * 100) + '%'));
        tag.addEventListener('click', function () { toast(tag.title); });
        frame.appendChild(tag);
        paintSizeTag();
        if (O.simulating()) {
            var sv = el('div', 'ob-simtag');
            sv.appendChild(el('i'));
            sv.appendChild(el('span', null, 'تجربة بث — بالموقع بس'));
            frame.appendChild(sv);
        }
        if (!st.items.filter(function (x) { return x.type !== 'tts'; }).length) {
            var em = el('div', 'ob-empty');
            em.appendChild(el('b', null, 'شاشة فاضية'));
            em.appendChild(el('span', null, 'اختر قسم من اليمين واضغط على أي أداة — وبعدها اسحبها لأي مكان'));
            frame.appendChild(em);
        }
        // القارئ الصوتي ما له شكل على الشاشة — إعداداته بصفحة كاملة (openTts)
        var shown = st.items.filter(function (it) { return it.type !== 'tts'; });
        shown.forEach(function (it) { frame.appendChild(buildNode(it)); });
        // الأماكن بعد ما ينضافون كلهم (القياس يحتاج العنصر بالصفحة)
        shown.forEach(function (it) { placeNode(it); });
        vtlSync();
    }

    function buildNode(it) {
        // العنصر المفتوح بوضع التعديل: أليرت الفيديو يبان واقف بشكله الحقيقي (pose) عشان ترتّبه على الشاشة
        var n = O.buildItem(it, F, { preview: true, pose: it.id === selectedId && focusOn() });
        if (it.hidden) n.classList.add('ob-hidden');
        if (it.id === selectedId) {
            n.classList.add('ob-sel');
            if (O.isVideoAlert(it) && O.partsOf(it)) n.setAttribute('data-psel', partSel);
            // إطار التحديد: أربع زوايا كلها تكبّر وتصغّر (من المنتصف)، ورقم الحجم يطلع وأنت تعدّل
            ['nw', 'ne', 'sw', 'se'].forEach(function (c) {
                var h = el('span', 'ob-handle c-' + c);
                h.title = 'اسحب تكبّر أو تصغّر — أو عجلة الماوس فوق العنصر';
                n.appendChild(h);
            });
            n.appendChild(el('span', 'ob-tfsize'));
        }
        nodes[it.id] = n;
        return n;
    }

    /*
     * وضع التعديل: الصورة والاسم والرسالة بالأليرت المحدد تنسحب على الشاشة نفسها.
     * تنبني متأخر (مع حركة المعاينة)، فنلقاها وقت الضغط. شكل التحديد بالـCSS (.ob-sel[data-psel]).
     */
    var PART_CLS = { avatar: 'agp-so-vav', name: 'agp-so-vname', msg: 'agp-so-vmsg' };
    /** أي عنصر (صورة/اسم/رسالة) تحت المؤشر — العناصر نفسها ما تستقبل الماوس (pointer-events:none). */
    function partHit(n, x, y) {
        if (!n) return null;
        var keys = Object.keys(PART_CLS);
        // مقبض الحجم للعنصر المحدد أول (ولو العنصر اللي تحته يغطي زاويته)
        var sk = n.getAttribute('data-psel'), sq = sk && PART_CLS[sk] && n.querySelector('.' + PART_CLS[sk]);
        if (sq) {
            var sr = sq.getBoundingClientRect();
            if (Math.abs(x - sr.left) <= 14 && Math.abs(y - sr.bottom) <= 14) return { el: sq, key: sk, corner: true };
        }
        for (var i = keys.length - 1; i >= 0; i--) {
            var q = n.querySelector('.' + PART_CLS[keys[i]]);
            if (!q) continue;
            var r = q.getBoundingClientRect(), pad = 6;
            // مقبض الحجم: الزاوية اليسار تحت للعنصر المحدد (نفس مكان مقبض العناصر)
            var sel = n.getAttribute('data-psel') === keys[i];
            if (sel && Math.abs(x - r.left) <= 14 && Math.abs(y - r.bottom) <= 14) return { el: q, key: keys[i], corner: true };
            if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return { el: q, key: keys[i] };
        }
        return null;
    }

    function placeNode(it) {
        var n = nodes[it.id];
        if (!n) return;
        n._pos = O.posOf(it, curKey());
        n._F = F;
        O.place(n, n._pos, F);
    }

    /** يعيد رسم عنصر واحد بمكانه (تعديل خاصية أو تكبير). */
    function rebuildNode(it) {
        var old = nodes[it.id];
        if (!old || !F) { renderCanvas(); return; }
        var n = buildNode(it);
        frame.replaceChild(n, old);
        placeNode(it);
        if (it.id === selectedId) vtlSync();
    }

    function select(id) {
        var picked = id && find(id);
        if (picked && picked.type === 'tts') { openTts(); return; }
        selectedId = id;
        textTab = 'text';
        if (id) panelOpen = true;
        renderCanvas();
        renderRail();
        renderPanel();
        body.classList.toggle('closed', !panelOpen);
    }

    /** حجم صورة/اسم/رسالة الداعم من الشاشة نفسها (مقبض الزاوية أو عجلة الماوس) — يتطبّق على طول، والحفظ بعدين. */
    function partSize(it, key, elx, sv) {
        var rg = PART_RANGE[key] || [0.4, 3];
        sv = Math.round(clamp(sv, rg[0], rg[1]) * 100) / 100;
        if (!it.parts) it.parts = JSON.parse(JSON.stringify(O.partsOf(it)));
        it.parts[key] = Object.assign({}, O.partsOf(it)[key], { s: sv });
        if (key === 'avatar') { elx.style.width = sv + 'em'; elx.style.height = sv + 'em'; }
        else elx.style.fontSize = sv + 'em';
        return sv;
    }
    var wheelT = null, scaleT = null;
    /** يكبّر/يصغّر العنصر بنسبة (عجلة الماوس أو + و-)، والحفظ بعد ما توقف. */
    function scaleItem(it, k) {
        if (it.type === 'shape') { it.w = Math.round(clamp((Number(it.w) || 40) * k, 2, 200)); it.h = Math.round(clamp((Number(it.h) || 20) * k, 1, 200) * 10) / 10; }
        else it.size = Math.round(clamp((Number(it.size) || 5) * k, 0.8, 40) * 10) / 10;
        rebuildNode(it);
        tfBadge(it, 'الحجم ' + (it.type === 'shape' ? Math.round(it.w) : it.size));
        clearTimeout(scaleT);
        scaleT = setTimeout(function () { commit(); renderPanel(); tfDone(); }, 450);
    }
    frame.addEventListener('wheel', function (e) {
        var selIt = selectedId && find(selectedId);
        var hit = selIt && app.classList.contains('focus') && partHit(nodes[selIt.id], e.clientX, e.clientY);
        if (!hit) {
            // عجلة الماوس فوق العنصر المحدد = تكبير وتصغير (غير المحدد ما يتأثر، عشان التمرير العادي)
            var sn = selIt && nodes[selIt.id];
            if (!sn || !(e.target.closest && e.target.closest('.agp-so-item') === sn)) return;
            e.preventDefault();
            scaleItem(selIt, e.deltaY < 0 ? 1.05 : 1 / 1.05);
            return;
        }
        e.preventDefault();
        nodes[selIt.id].setAttribute('data-psel', hit.key);
        partSel = hit.key;
        partSize(selIt, hit.key, hit.el, (Number(O.partsOf(selIt)[hit.key].s) || 1) * (e.deltaY < 0 ? 1.06 : 1 / 1.06));
        clearTimeout(wheelT);
        wheelT = setTimeout(function () { commit(); rebuildNode(selIt); renderPanel(); }, 350);
    }, { passive: false });

    var partDrag = null;
    frame.addEventListener('pointerdown', function (e) {
        var selIt = selectedId && find(selectedId);
        var hit = selIt && app.classList.contains('focus') && !(e.target.closest && e.target.closest('.ob-handle')) && partHit(nodes[selIt.id], e.clientX, e.clientY);
        if (hit) {
            e.preventDefault();
            partDrag = { it: selIt, key: hit.key, el: hit.el, box: hit.el.closest('.agp-so-vbox'), pid: e.pointerId, moved: false, sx: e.clientX, sy: e.clientY };
            if (hit.corner) {
                var pr = hit.el.getBoundingClientRect();
                partDrag.size = true;
                partDrag.cx = pr.left + pr.width / 2; partDrag.cy = pr.top + pr.height / 2;
                partDrag.d0 = Math.max(8, Math.hypot(e.clientX - partDrag.cx, e.clientY - partDrag.cy));
                partDrag.s0 = Number(O.partsOf(selIt)[hit.key].s) || 1;
            }
            hit.el.classList.add('ob-vdrag');
            nodes[selIt.id].setAttribute('data-psel', hit.key);
            return;
        }
        var handle = e.target.closest && e.target.closest('.ob-handle');
        var n = e.target.closest && e.target.closest('.agp-so-item');
        /*
         * الأليرت (خصوصاً «ملء الشاشة») ياخذ مساحة كبيرة وفوق باقي الأدوات: الضغطة تروح للأداة اللي تحته
         * (توب، وعاء، آخر داعم…). الأليرت نفسه ينفتح من قسم الأليرتات أو الطبقات، أو لو هو المفتوح أصلاً.
         */
        var nIt = n && find(n.getAttribute('data-id'));
        if (nIt && nIt.type === 'alert' && !handle) {
            var under = document.elementsFromPoint(e.clientX, e.clientY).map(function (x) { return x.closest && x.closest('.agp-so-item'); })
                .filter(function (m) { var mi = m && m !== n && frame.contains(m) && find(m.getAttribute('data-id')); return mi && mi.type !== 'alert'; })[0];
            if (under) n = under;
            else if (nIt.id !== selectedId) n = null;
        }
        if (!n) { if (selectedId) select(null); return; }
        e.preventDefault();
        var it = find(n.getAttribute('data-id'));
        if (!it) return;
        if (handle) {
            var r0 = n.getBoundingClientRect();
            var cx0 = r0.left + r0.width / 2, cy0 = r0.top + r0.height / 2;
            resize = { it: it, pid: e.pointerId, cx: cx0, cy: cy0, d0: Math.max(10, Math.hypot(e.clientX - cx0, e.clientY - cy0)), size: Number(it.size) || 5, w: Number(it.w) || 40, h: Number(it.h) || 20, raf: 0 };
            n.classList.add('ob-tf-on');
            return;
        }
        if (selectedId !== it.id) { select(it.id); n = nodes[it.id] || n; }
        var r = n.getBoundingClientRect(), fr = frame.getBoundingClientRect();
        drag = {
            it: it, pid: e.pointerId, sx: e.clientX, sy: e.clientY, key: curKey(),
            px: (r.left + r.width / 2 - fr.left) / fr.width, py: (r.top + r.height / 2 - fr.top) / fr.height, moved: false
        };
    });

    window.addEventListener('pointermove', function (e) {
        if (partDrag && e.pointerId === partDrag.pid) {
            if (Math.abs(e.clientX - partDrag.sx) + Math.abs(e.clientY - partDrag.sy) < 3 && !partDrag.moved) return;
            partDrag.moved = true;
            if (partDrag.size) { partSize(partDrag.it, partDrag.key, partDrag.el, partDrag.s0 * Math.hypot(e.clientX - partDrag.cx, e.clientY - partDrag.cy) / partDrag.d0); return; }
            var r = partDrag.box.getBoundingClientRect();
            var px = clamp((e.clientX - r.left) / r.width * 100, 0, 100), py = clamp((e.clientY - r.top) / r.height * 100, 0, 100);
            px = Math.round(px * 10) / 10; py = Math.round(py * 10) / 10;
            var it2 = partDrag.it;
            if (!it2.parts) it2.parts = JSON.parse(JSON.stringify(O.partsOf(it2)));
            it2.parts[partDrag.key] = Object.assign({}, O.partsOf(it2)[partDrag.key], { x: px, y: py });
            partDrag.el.style.left = px + '%';
            partDrag.el.style.top = py + '%';
            return;
        }
        if (resize && e.pointerId === resize.pid) {
            // أي زاوية: نبعد عن منتصف العنصر = يكبر، نقرّب = يصغر (العنصر يكبر من منتصفه)
            var k = clamp(Math.hypot(e.clientX - resize.cx, e.clientY - resize.cy) / resize.d0, 0.15, 6);
            var it = resize.it;
            if (it.type === 'shape') { it.w = Math.round(clamp(resize.w * k, 2, 200)); it.h = Math.round(clamp(resize.h * k, 1, 200) * 10) / 10; }
            else it.size = Math.round(clamp(resize.size * k, 0.8, 40) * 10) / 10;
            // نرسم مرة وحدة كل فريم بس (الوعاء والتوب ثقيلين لو انعاد رسمهم مع كل حركة ماوس)
            if (!resize.raf) resize.raf = requestAnimationFrame(function () {
                if (!resize) return;
                resize.raf = 0;
                rebuildNode(resize.it);
                tfBadge(resize.it, 'الحجم ' + (resize.it.type === 'shape' ? Math.round(resize.it.w) : resize.it.size));
            });
            return;
        }
        if (!drag || e.pointerId !== drag.pid) return;
        var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
        if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
        var nx = clamp(drag.px + dx / F.w, 0.01, 0.99), ny = clamp(drag.py + dy / F.h, 0.01, 0.99);
        var n = nodes[drag.it.id];
        // مغناطيس: المنتصف وحواف الشاشة يمسكون العنصر لو قرّبت منهم (8 بكسل)، ويطلع خط إرشاد. Alt = بدون مغناطيس
        var gx = null, gy = null;
        if (n && !e.altKey) {
            var hw = n.offsetWidth / 2 / F.w, hh = n.offsetHeight / 2 / F.h, tx = 8 / F.w, ty = 8 / F.h;
            [[0.5, 0.5], [hw, 0], [1 - hw, 1]].forEach(function (c) { if (gx == null && Math.abs(nx - c[0]) < tx) { nx = c[0]; gx = c[1]; } });
            [[0.5, 0.5], [hh, 0], [1 - hh, 1]].forEach(function (c) { if (gy == null && Math.abs(ny - c[0]) < ty) { ny = c[0]; gy = c[1]; } });
        }
        guides(gx, gy);
        drag.it.pos[drag.key] = { x: nx, y: ny };
        if (n) { n._pos = drag.it.pos[drag.key]; O.place(n, n._pos, F); if (drag.moved) tfBadge(drag.it, Math.round(nx * 100) + '٪ · ' + Math.round(ny * 100) + '٪'); }
    });

    /** خطوط الإرشاد وقت السحب (gx/gy = 0 حافة، 0.5 منتصف، 1 حافة — null = بدون). */
    var guideEls = null;
    function guides(gx, gy) {
        if (!guideEls) { guideEls = [el('i', 'ob-guide v'), el('i', 'ob-guide h')]; }
        [[guideEls[0], gx, 'left'], [guideEls[1], gy, 'top']].forEach(function (g) {
            if (g[1] == null) { if (g[0].parentNode) g[0].remove(); return; }
            g[0].style[g[2]] = (g[1] * 100) + '%';
            if (g[0].parentNode !== frame) frame.appendChild(g[0]);
        });
    }
    /** رقم الحجم أو المكان فوق العنصر المحدد وقت التعديل. */
    function tfBadge(it, text) {
        var n = nodes[it.id], b = n && n.querySelector('.ob-tfsize');
        if (!b) return;
        b.textContent = text;
        n.classList.add('ob-tf-on');
    }
    function tfDone() {
        guides(null, null);
        var n = selectedId && nodes[selectedId];
        if (n) n.classList.remove('ob-tf-on');
    }

    function endPointer(e) {
        if (partDrag && e.pointerId === partDrag.pid) {
            var pd = partDrag;
            partDrag = null;
            pd.el.classList.remove('ob-vdrag');
            var again = partSel !== pd.key || !pd.moved;
            partSel = pd.key;
            // ضغطة بدون سحب = يفتح ستايل العنصر بتبويب «النصوص»
            if (!pd.moved) { partOpen = pd.key; tabSel[pd.it.type] = 'النصوص'; }
            if (pd.moved) { commit(); rebuildNode(pd.it); }
            if (again || pd.size) renderPanel();
            return;
        }
        if (resize && e.pointerId === resize.pid) { var rz = resize; resize = null; cancelAnimationFrame(rz.raf); rebuildNode(rz.it); commit(); renderPanel(); tfDone(); return; }
        if (!drag || e.pointerId !== drag.pid) return;
        var moved = drag.moved;
        drag = null;
        tfDone();
        if (moved) commit();
    }
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);

    window.addEventListener('keydown', function (e) {
        var it = selectedId && find(selectedId);
        if (!it || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return;
        var step = e.shiftKey ? 0.02 : 0.004, p = O.posOf(it, curKey());
        var moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
        if (moves[e.key]) {
            e.preventDefault();
            p.x = clamp(p.x + moves[e.key][0], 0.01, 0.99);
            p.y = clamp(p.y + moves[e.key][1], 0.01, 0.99);
            placeNode(it);
            commit();
        } else if (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_') {
            e.preventDefault();
            scaleItem(it, e.key === '-' || e.key === '_' ? 1 / 1.05 : 1.05);
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            removeItem(it);
        } else if ((e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D')) {
            e.preventDefault();
            duplicate(it);
        } else if (e.key === 'Escape') {
            select(null);
        }
    });

    var localBg = null; // رابط blob: لصورة من الجهاز (بالذاكرة بس)
    function setLocalBg(file) {
        if (localBg) { try { URL.revokeObjectURL(localBg); } catch (e) { /* ignore */ } }
        localBg = file ? URL.createObjectURL(file) : null;
        renderCanvas();
        renderZoom();
        if (file) toast('خلفيتك للمعاينة بس — ما تنحفظ ولا تطلع برابط الشاشة');
    }
    /*
     * «تجربة» (بالموقع بس — ما يوصل لرابط الشاشة بـOBS)، وتشتغل مرة وحدة لين النهاية:
     * - أليرت مفتوح بوضع التعديل: يشغّل هالأليرت بس، مرة وحدة.
     * - أداة بيانات مفتوحة (توب، هدف، وعاء…): بث وهمي قصير بدون أليرتات، وتقف لحالها.
     * - بدون عنصر مفتوح: بث وهمي للشاشة كلها، أليرت واحد بالمرة، وتقف لحالها.
     */
    var simAlert = null;
    function simTarget() { var it = app.classList.contains('focus') && selectedId && find(selectedId); return it || null; }
    function setSim(on) {
        if (!on) {
            if (O.simulating()) O.simulate(false);
            if (vtl.playing) vtlStop();
            if (simAlert && O.alertStop) O.alertStop(simAlert);
            simAlert = null;
            renderZoom();
            renderCanvas();
            paintSim();
            return;
        }
        if (O.simulating() || simAlert || vtl.playing) return;
        var it = simTarget();
        // أليرت فيديو: «جرّب» = شريط الوقت نفسه من البداية (نفس الفيديو الواقف، بصوته) — توقف وتكمّل وتقدّم بدون تحميل
        // وقّفته بنصه: يكمّل من مكانه (vtlStart يبدأ من الأول لو كان بالنهاية أو ما بدأ)
        if (it && vtlItem() === it) { vtlStart(); return; }
        if (it && it.type === 'alert') {
            simAlert = it.id;
            O.alertDemo(it.id, (it.events || ['gift'])[0]);
            renderZoom();
            var t = setInterval(function () {
                if (simAlert !== it.id) { clearInterval(t); return; }
                if (!O.alertBusy(it.id)) { clearInterval(t); simAlert = null; renderZoom(); }
            }, 400);
            return;
        }
        O.simulate(true, { ticks: it ? 12 : 20, alerts: !it, onEnd: function () { renderZoom(); renderCanvas(); paintSim(); } });
        renderZoom();
        renderCanvas();
        toast(it ? 'تجربة لهالأداة بالموقع بس — تقف لحالها' : 'تجربة بث بالموقع بس — ما يوصل شي لشاشة البث، وتقف لحالها');
    }
    function renderZoom() {
        zoomBar.textContent = '';
        var simOn = O.simulating() || Boolean(simAlert) || vtl.playing;
        var tgt = simTarget();
        vtlSync();
        var sb = el('button', 'ob-btn ob-simb' + (simOn ? ' on' : ' primary'));
        sb.type = 'button';
        sb.innerHTML = svg(ic(simOn ? 'pause' : 'play'));
        var mid = !simOn && vtlItem() && vtl.t > 0.05 && vtl.t < vtlLen(vtlItem()) - 0.05;
        sb.appendChild(el('span', null, simOn ? (simAlert || vtl.playing ? 'وقّف الأليرت' : 'وقّف التجربة') : mid ? 'كمّل الأليرت' : tgt && tgt.type === 'alert' ? 'جرّب الأليرت' : tgt ? 'جرّب الأداة' : 'تجربة بث'));
        sb.title = tgt && tgt.type === 'alert' ? 'يشغّل هالأليرت مرة وحدة بالمعاينة بس — ما يوصل لشاشة البث'
            : 'بث وهمي قصير بالمعاينة بس (هدايا وتكبيسات ومتابعات ودونيشن) ويقف لحاله — ما يوصل لشاشة البث';
        // الأليرت شغّال: الزر يصير «وقّف» (الفيديو الطويل ما تحتاج تنتظره لين يخلص)
        sb.addEventListener('click', function () { setSim(!(O.simulating() || simAlert || vtl.playing)); });
        zoomBar.appendChild(sb);
        zoomBar.appendChild(el('i', 'ob-zsep'));
        zoomBar.appendChild(el('span', null, 'خلفية المعاينة'));
        PREVIEWS.forEach(function (p) {
            zoomBar.appendChild(button(p.label, 'ob-btn' + (!localBg && (S().preview || 'checker') === p.key ? ' primary' : ' ghost'), function () {
                if (localBg) setLocalBg(null);
                S().preview = p.key;
                commit();
                renderCanvas();
                renderZoom();
            }));
        });
        var up = el('label', 'ob-btn' + (localBg ? ' primary' : ' ghost'));
        up.title = 'صورة من جهازك تشوف عليها الشاشة وانت تصممها (ما تنحفظ)';
        up.innerHTML = svg(ic('upload'));
        up.appendChild(el('span', null, 'صورتك'));
        var fin = document.createElement('input');
        fin.type = 'file';
        fin.accept = 'image/*';
        fin.hidden = true;
        fin.addEventListener('change', function () { var f = fin.files && fin.files[0]; fin.value = ''; if (f) setLocalBg(f); });
        up.appendChild(fin);
        zoomBar.appendChild(up);
        if (localBg) {
            var x = button('', 'ob-btn ghost icon', function () { setLocalBg(null); });
            x.innerHTML = svg(UI.close);
            x.title = 'شيل صورتك';
            x.setAttribute('aria-label', 'شيل صورتك');
            zoomBar.appendChild(x);
        }
    }

    /*
     * شريط وقت أليرت الفيديو (وضع التعديل): تحت شاشة البث، يمشي مع مدة الأليرت (videoAlertLen)،
     * وتسحبه تقدّم وتأخّر الفيديو. الصورة والاسم والرسالة تبان وتختفي حسب وقتها (_t و_e من partTiming).
     * vtl.t = null: الوضع الواقف العادي (كل العناصر ظاهرة) لين تسحب أو تشغّل.
     * المعاينة بس: ما يتغيّر شي بالأليرت ولا يوصل لشاشة البث.
     */
    var vtl = { id: null, t: null, playing: false, raf: 0, base: 0, at: 0 };
    var vtlBar = el('div', 'ob-vtl');
    vtlBar.hidden = true;
    var vtlPlay = el('button', 'ob-btn ghost icon ob-vtl-play');
    vtlPlay.type = 'button';
    var vtlTrack = el('div', 'ob-vtl-track');
    var vtlRange = slider(0, 1000, 1, 0, function (x) {
        var it = vtlItem();
        if (!it) return;
        vtlStop(true);
        vtl.t = x / 1000 * vtlLen(it);
        vtlApply(it, true);
    });
    vtlRange.classList.add('ob-vtl-range');
    vtlRange.setAttribute('aria-label', 'وقت الأليرت');
    var vtlMark = el('i', 'ob-vtl-mark');
    vtlTrack.appendChild(vtlRange);
    vtlTrack.appendChild(vtlMark);
    var vtlTime = el('span', 'ob-vtl-time');
    /*
     * صوت التجربة (بالمحرر بس): كتم وشريط مستوى — ما يغيّر صوت الأليرت نفسه بالبث (ذاك بتبويب «الصوت»).
     * ينحفظ بالمتصفح.
     */
    var pv = { vol: 1, mute: false };
    try { var pv0 = JSON.parse(localStorage.getItem('vy:test-vol') || 'null'); if (pv0) { pv.vol = clamp(Number(pv0.vol), 0, 1); pv.mute = Boolean(pv0.mute); if (!isFinite(pv.vol)) pv.vol = 1; } } catch (e) { /* ignore */ }
    var vtlMute = el('button', 'ob-btn ghost icon ob-vtl-mute');
    vtlMute.type = 'button';
    var vtlVol = slider(0, 1, 0.05, pv.vol, function (x) { pv.vol = x; if (x > 0) pv.mute = false; pvApply(); });
    vtlVol.classList.add('ob-vtl-vol');
    vtlVol.setAttribute('aria-label', 'صوت التجربة');
    vtlMute.addEventListener('click', function () { pv.mute = !pv.mute; pvApply(); });
    function pvPaint() {
        var off = pv.mute || pv.vol === 0;
        vtlMute.innerHTML = svg(off ? '<path d="M3 9h4l5-4v14l-5-4H3zM16.6 8.2L15.2 9.6 17.6 12l-2.4 2.4 1.4 1.4 2.4-2.4 2.4 2.4 1.4-1.4-2.4-2.4 2.4-2.4-1.4-1.4-2.4 2.4z"/>' : ic('speaker'));
        vtlMute.title = off ? 'شغّل صوت التجربة' : 'اكتم صوت التجربة';
        vtlMute.setAttribute('aria-label', vtlMute.title);
        vtlMute.classList.toggle('off', off);
    }
    /** يطبّق صوت التجربة على الأليرت الشغّال الحين ويحفظه. */
    function pvApply() {
        pvPaint();
        try { localStorage.setItem('vy:test-vol', JSON.stringify(pv)); } catch (e) { /* ignore */ }
        var it = vtlItem(), v = vtlVideo && vtlVideo();
        if (it && v && vtl.playing) pvSet(it, v);
    }
    function pvSet(it, v) {
        v.muted = Boolean(it.mute) || pv.mute || pv.vol === 0;
        v.volume = clamp((it.volume == null ? 0.8 : Number(it.volume)) * pv.vol, 0, 1);
    }
    pvPaint();
    vtlBar.appendChild(vtlPlay);
    vtlBar.appendChild(vtlTrack);
    vtlBar.appendChild(vtlTime);
    vtlBar.appendChild(vtlMute);
    vtlBar.appendChild(vtlVol);
    stage.appendChild(vtlBar);
    vtlPlay.addEventListener('click', function () { if (vtl.playing) vtlStop(); else vtlStart(); });
    vtlBar.addEventListener('keydown', function (e) {
        // الأسهم: ربع ثانية (مع Shift ثانية) — يمين/يسار حسب اتجاه الشريط (RTL)
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        var it = vtlItem();
        if (!it) return;
        e.preventDefault();
        vtlStop(true);
        var d = (e.shiftKey ? 1 : 0.25) * (e.key === 'ArrowLeft' ? 1 : -1);
        vtl.t = Math.max(0, Math.min(vtlLen(it), (vtl.t || 0) + d));
        vtlApply(it, true);
    });

    /** الأليرت المفتوح بوضع التعديل لو كان أليرت فيديو. */
    function vtlItem() {
        if (!vtlBar || !app.classList.contains('focus') || !selectedId) return null;
        var it = find(selectedId);
        return it && O.isVideoAlert(it) ? it : null;
    }
    function vtlLen(it) { return O.videoAlertLen(it) || Number(it.video.d) || 5; }
    function vtlBox() { var n = selectedId && nodes[selectedId]; return n ? n.querySelector('.agp-so-vbox') : null; }
    function vtlFmt(s) { return (Math.round(s * 10) / 10).toFixed(1); }

    /** يظهر/يخفي الشريط ويطبّق الوقت الحالي على المعاينة (بعد كل إعادة رسم). */
    function vtlSync() {
        if (!vtlBar) return; // قبل ما ينبني الشريط (أول تحميل)
        var it = vtlItem();
        var show = Boolean(it);
        if (!it || vtl.id !== it.id) { vtlStop(true); vtl.t = null; vtl.id = it ? it.id : null; }
        if (vtlBar.hidden === show) vtlBar.hidden = !show;
        if (!show) return;
        // «جرّب الأليرت» شغّال: الأليرت الحقيقي ماسك المعاينة، فالشريط يتعطّل لين يخلص
        if (simAlert) { vtlStop(true); vtl.t = null; }
        vtlBar.classList.toggle('dis', Boolean(simAlert));
        vtlRange.disabled = vtlPlay.disabled = Boolean(simAlert);
        // علامة نهاية الفيديو لو الأليرت أطول منه (بعدها يوقف على آخر لقطة أو يعيد)
        var L = vtlLen(it), vd = Number(it.video.d) || 0;
        vtlMark.hidden = !(vd && vd < L - 0.05);
        if (!vtlMark.hidden) {
            vtlMark.style.insetInlineStart = (vd / L * 100) + '%';
            vtlMark.title = 'نهاية الفيديو (' + fmtSec(vd) + ')';
        }
        // وهو يشتغل ما نحرّك الفيديو (أي تعديل يعيد رسم الأزرار — كان يقطّع التشغيل)
        vtlApply(it, !vtl.playing);
    }

    /** يحط الفيديو والعناصر على وقت vtl.t. seek = يحرّك الفيديو نفسه (مو وقت التشغيل العادي). */
    function vtlApply(it, seek) {
        var L = vtlLen(it);
        var t = vtl.t;
        vtlRange.value = t == null ? 0 : Math.round(Math.min(1, t / L) * 1000);
        vtlTime.textContent = vtlFmt(t || 0) + ' / ' + vtlFmt(L) + ' ث';
        vtlPlay.innerHTML = svg(ic(vtl.playing ? 'pause' : 'play'));
        vtlPlay.title = vtl.playing ? 'وقّف' : 'شغّل من هنا';
        vtlPlay.setAttribute('aria-label', vtlPlay.title);
        var box = !simAlert && vtlBox();
        if (!box) return;
        Array.prototype.forEach.call(box.querySelectorAll('.agp-so-vpart'), function (p) {
            var off = t != null && (t < (p._t || 0) || (p._e > (p._t || 0) && t >= p._e));
            p.classList.toggle('ob-tl-off', off);
        });
        if (t == null || !seek) return;
        var v = box.querySelector('video');
        if (!v) return;
        function go() {
            var vd = Number(it.video.d) || v.duration || 0;
            var vt = !vd || t < vd ? t : (it.vend === 'loop' ? t % vd : vd - 0.04);
            try { v.currentTime = Math.max(0, vt); } catch (e) { /* ignore */ }
        }
        // الفيديو لسا يحمّل: المعاينة تحطه على 0.6 أول ما يحمّل، فنطبّق وقتنا بعدها
        if (v.readyState >= 1) go(); else v.addEventListener('loadedmetadata', go, { once: true });
    }

    /*
     * التشغيل: الفيديو نفسه هو الساعة — الشريط يمشي مع وقت الفيديو، ولو الفيديو يحمّل يوقف الشريط ينتظره
     * (قبل كان الشريط يمشي بساعته ويرجّع الفيديو بالقوة كل ما تأخر، فيعلق ويعيد التحميل).
     * بعد نهاية الفيديو (لو الأليرت أطول منه ومو «يعيد») يكمّل بالساعة على آخر لقطة. بصوت الفيديو (بالموقع بس).
     */
    function vtlVideo() { var box = vtlBox(); return box && box.querySelector('video'); }
    function vtlStart() {
        var it = vtlItem();
        if (!it) return;
        var L = vtlLen(it);
        if (vtl.t == null || vtl.t >= L - 0.05) vtl.t = 0;
        vtl.playing = true;
        vtl.last = performance.now();
        var v = vtlVideo();
        var vd = Number(it.video.d) || (v && v.duration) || 0;
        vtl.loops = vd && it.vend === 'loop' ? Math.floor(vtl.t / vd) : 0;
        vtlApply(it, true);
        if (v) {
            pvSet(it, v);
            if (!vd || vtl.t < vd || it.vend === 'loop') v.play().catch(function () { v.muted = true; v.play().catch(function () {}); });
        }
        cancelAnimationFrame(vtl.raf);
        vtl.raf = requestAnimationFrame(vtlTick);
        renderZoom();
    }
    function vtlTick() {
        if (!vtl.playing) return;
        var it = vtlItem();
        if (!it) { vtlStop(true); return; }
        var L = vtlLen(it);
        var now = performance.now();
        var v = vtlVideo();
        var vd = Number(it.video.d) || (v && v.duration) || 0;
        var inVid = v && vd && (it.vend === 'loop' || vtl.t < vd - 0.04);
        if (inVid) {
            if (v.ended && it.vend === 'loop') { vtl.loops = (vtl.loops || 0) + 1; try { v.currentTime = 0; } catch (e) { /* ignore */ } }
            // انعاد رسم الأليرت (نقلنا الفيديو) فوقف لحاله: نكمّله من مكانه
            if (v.paused && !v.ended) v.play().catch(function () {});
            if (!v.seeking && v.readyState >= 3 && !v.paused) vtl.t = Math.min(L, (vtl.loops || 0) * vd + v.currentTime);
            // غير كذا الفيديو يحمّل: الشريط ينتظره بمكانه
        } else {
            if (v && !v.paused) v.pause();
            vtl.t = Math.min(L, vtl.t + (now - vtl.last) / 1000);
        }
        vtl.last = now;
        vtlApply(it, false);
        if (vtl.t >= L - 0.02) { vtlStop(); return; }
        vtl.raf = requestAnimationFrame(vtlTick);
    }
    /** quiet = بدون إعادة رسم الزر (من داخل السحب). */
    function vtlStop(quiet) {
        var was = vtl.playing;
        vtl.playing = false;
        cancelAnimationFrame(vtl.raf);
        var v = vtlVideo();
        if (v && was) { v.pause(); v.muted = true; }
        if (!quiet || was) { var it = vtlItem(); if (it) vtlApply(it, false); }
        if (was) renderZoom();
    }

    /* ---------------- اللوحة ---------------- */

    function head(title, desc, onBack) {
        var h = el('div', 'ob-phead');
        var t = el('div');
        t.appendChild(el('h2', null, title));
        if (desc) t.appendChild(el('p', null, desc));
        h.appendChild(t);
        var x = button('', 'ob-x', onBack || function () { panelOpen = false; renderRail(); layoutChanged(); });
        x.innerHTML = onBack ? '→' : svg(UI.close);
        x.setAttribute('aria-label', onBack ? 'رجوع' : 'إغلاق');
        h.appendChild(x);
        return h;
    }

    /*
     * اللوحة تنعاد رسمتها مع أي تعديل (مفتاح، زر، اختيار). عشان ما ترجع لأولها كل مرة،
     * نحفظ مكان التمرير ونرجّعه — بس لو نفس المحتوى (نفس العنصر أو نفس القسم).
     */
    var panelScroll = { ctx: null, top: 0 };
    function renderPanel() {
        var oldPb = panel.querySelector('.ob-pbody');
        if (oldPb && panelScroll.ctx) panelScroll.top = oldPb.scrollTop;
        panel.textContent = '';
        if (!cur) return;
        var it = selectedId && find(selectedId);
        var ctx = it ? 'i:' + it.id : 's:' + section;
        var keep = ctx === panelScroll.ctx ? panelScroll.top : 0;
        panelScroll.ctx = ctx;
        var pb = el('div', 'ob-pbody');
        requestAnimationFrame(function () { if (keep && pb.isConnected) pb.scrollTop = keep; });
        if (it) {
            panel.appendChild(head(TYPE_NAMES[it.type] || 'عنصر', itemName(it), function () { select(null); }));
            panel.appendChild(itemBar(it));
            propsPane(it, pb);
            var tb = tabify(it, pb);
            if (tb) panel.appendChild(tb);
        } else {
            var sec = SECTIONS.filter(function (s) { return s.key === section; })[0] || SECTIONS[0];
            panel.appendChild(head(sec.title, sec.desc));
            if (sec.key === 'library') libraryPane(pb);
            if (sec.key === 'alerts') videoAlertsPane(pb);
            if (sec.key === 'alerts' && TOOLS.alerts) pb.appendChild(el('div', 'ob-gtitle', 'أليرتات بطاقة (بدون فيديو)'));
            if (sec.key === 'audio') ttsCard(pb);
            if (TOOLS[sec.key]) toolsPane(TOOLS[sec.key].filter(function (t) { return t.type !== 'tts'; }), pb, sec.key === 'jar');
            if (sec.key === 'text') pb.appendChild(el('div', 'ob-hint', 'تصاميم جديدة تنضاف تباعاً.'));
            // قوالب التوب من مكتبة فيرو (ينشرها الأدمن)
            if (sec.key === 'tops') {
                loadVyLib(function () { if (libOf('top').length && section === 'tops' && !selectedId) renderPanel(); });
                if (libOf('top').length) {
                    pb.appendChild(el('div', 'ob-gtitle', 'من مكتبة فيرو'));
                    toolsPane(libOf('top').map(function (a) {
                        var t = a.top;
                        return { label: a.name, sub: 'قالب جاهز — تختار من داخل الداعمين أو المكبّسين', type: 'top', opts: { section: 'gifters' }, set: { design: 'tpl', tpl: JSON.parse(JSON.stringify(t)), tplId: a.id, title: t.title || '', top: Math.min(10, t.rows || 5), color: t.accent } };
                    }), pb);
                }
            }
            if (sec.key === 'jar') pb.appendChild(el('div', 'ob-hint', 'يتعبّى بصور هدايا تيك توك نفسها (آخر 54 صورة)، والجديدة تطيح من فوق.'));
            if (sec.key === 'donations') {
                pb.appendChild(streamlabsCard());
                videoAlertsPane(pb, 'donation');
                pb.appendChild(el('div', 'ob-hint', 'آخر داعم له قسمه «آخر داعم»، والتوب وهدف الدونيشن بقسم «التوب».'));
            }
            if (sec.key === 'lastsup') pb.appendChild(streamlabsCard());
            if (sec.key === 'audio') pb.appendChild(el('div', 'ob-hint', 'الصوت يطلع من رابط الشاشة بـOBS أو TikTok LIVE Studio، والمعاينة هنا صامتة. الأوامر تشتغل وأنت تبث.'));
            if (sec.key === 'icons') iconsPane(pb);
            if (sec.key === 'layers') layersPane(pb);
            if (sec.key === 'screen') screenPane(pb);
        }
        panel.appendChild(pb);
        syncWide();
        if (syncFocus()) renderCanvas();
        renderFocusList();
        renderZoom(); // زر «تجربة» يتغيّر حسب العنصر المفتوح
    }

    /*
     * وضع التعديل — يمين الشاشة: كل العناصر اللي من نفس النوع بالشاشة (كل الأليرتات مثلاً)، واللي تعدّله الحين
     * مميّز. الضغط على أي واحد يفتحه مكانه، و«+» يرجّع لقسمه عشان تضيف جديد.
     */
    var LIST_NAMES = { alert: 'الأليرتات', top: 'التوب', goal: 'الأهداف', counter: 'العدّادات', jar: 'الوعاء', text: 'النصوص', icon: 'الأيقونات', shape: 'الأشكال', lastdonation: 'آخر داعم', music: 'مشغّل الأغاني' };
    var LIST_SECS = { alert: 'alerts', top: 'tops', goal: 'goals', counter: 'goals', jar: 'jar', text: 'text', icon: 'icons', shape: 'shapes', lastdonation: 'lastsup', music: 'audio' };
    var flist = el('aside', 'ob-flist glass');
    flist.setAttribute('aria-label', 'عناصر الشاشة');
    body.appendChild(flist);
    function renderFocusList() {
        var cur0 = selectedId && find(selectedId);
        flist.textContent = '';
        if (!cur0 || !app.classList.contains('focus')) return;
        var same = S().items.filter(function (x) { return x.type === cur0.type; }).slice().reverse();
        var h = el('div', 'ob-fl-h');
        h.appendChild(el('b', null, (LIST_NAMES[cur0.type] || TYPE_NAMES[cur0.type] || 'العناصر') + ' بهالشاشة'));
        h.appendChild(el('span', 'ob-fl-n', String(same.length)));
        flist.appendChild(h);
        var ul = el('div', 'ob-fl-list');
        same.forEach(function (x) {
            var on = x.id === cur0.id;
            var b = button('', 'ob-fl-i' + (on ? ' on' : '') + (x.hidden ? ' off' : ''), function () { if (!on) select(x.id); });
            var icn = el('span', 'ob-fl-ic');
            icn.innerHTML = svg(ic(TYPE_ICONS[x.type] || 'star'));
            b.appendChild(icn);
            var t = el('span', 'ob-fl-t');
            t.appendChild(el('b', null, x.type === 'alert' ? alertName(x) : itemName(x)));
            var sub = x.type === 'alert' ? trigSummary(x) : '';
            if (x.hidden) sub = 'مخفي' + (sub ? ' · ' + sub : '');
            if (sub) t.appendChild(el('small', null, sub));
            b.appendChild(t);
            if (on) b.appendChild(el('span', 'ob-fl-now', 'تعدّله الحين'));
            if (on) b.setAttribute('aria-current', 'true');
            ul.appendChild(b);
        });
        flist.appendChild(ul);
        var sec = LIST_SECS[cur0.type];
        if (sec) {
            var add = button('', 'ob-btn ghost ob-fl-add', function () { select(null); go('editor', sec); });
            add.innerHTML = svg(UI.plus);
            add.appendChild(el('span', null, 'إضافة ' + (cur0.type === 'alert' ? 'أليرت' : 'جديد')));
            flist.appendChild(add);
        }
        var cur1 = ul.querySelector('.on');
        if (cur1 && cur1.scrollIntoView) cur1.scrollIntoView({ block: 'nearest' });
    }

    /*
     * تبويبات إعدادات العنصر: بدل مجموعات طويلة تحت بعض (الأليرت كان 4 شاشات تمرير)، كل مجموعة
     * تنحط بتبويب قصير فوق اللوحة، ويبين تبويب واحد بس. المجموعات نفسها ما تغيّرت (group())،
     * والتبويب ينعرف من عنوانها هنا. اللي قبل أول مجموعة (أزرار «جرّب») وبعد آخرها (الملاحظات)
     * يبين بكل التبويبات، واللي بين مجموعتين يمشي مع اللي بعده. عنصر فيه data-tab يروح لتبويبه.
     */
    var TAB_OF = {
        'متى يشتغل': 'متى يشتغل', 'الصوت والمدة': 'الصوت',
        'الحجم والمكان': 'الشكل', 'الحجم والألوان والخلفية': 'الشكل', 'الشكل والحركة': 'الشكل', 'الحجم واللون': 'الشكل', 'الشكل': 'الشكل', 'المقاس': 'الشكل',
        'العناصر': 'النصوص', 'وقت الظهور بالأليرت': 'النصوص', 'نص الرسالة': 'النصوص', 'النص فوق الفيديو': 'النصوص', 'النصوص': 'النصوص',
        'المحتوى': 'المحتوى', 'التصميم والمحتوى': 'المحتوى', 'الهدف': 'الهدف',
        'قوالب من مكتبة فيرو': 'الإطار', 'الإطار': 'الإطار', 'الألوان': 'الألوان', 'العنوان والحجم': 'العنوان والحجم',
        'الحركة والأرقام': 'الحركة', 'الحركة': 'الحركة', 'نص الهدف': 'شكل النص', 'كلام النص ومكانه': 'كلام النص',
        'الأيقونات والخطوط': 'الخطوط', 'الحجم': 'الخطوط',
        'التشغيل': 'التشغيل', 'الطابور': 'التشغيل', 'أوامر الشات': 'الأوامر', 'الصلاحيات': 'الأوامر',
        // الهدف: ألوان السائل مع شكله
        'goal:الألوان': 'الشكل',
        'lastdonation:الحجم واللون': 'الخطوط'
    };
    var TAB_ORDER = ['متى يشتغل', 'الهدف', 'المحتوى', 'التشغيل', 'الأوامر', 'الشكل', 'الإطار', 'الألوان', 'الخطوط', 'العنوان والحجم', 'الحركة', 'شكل النص', 'كلام النص', 'النصوص', 'الصوت'];
    function tabbed(n, t) { n.setAttribute('data-tab', t); return n; }
    var tabSel = {}; // آخر تبويب لكل نوع عنصر (يبقى لين تسكّر الصفحة)
    function tabOf(type, title) { return TAB_OF[type + ':' + title] || TAB_OF[title] || title; }
    function tabify(it, pb) {
        var kids = Array.prototype.slice.call(pb.children);
        var named = kids.map(function (k) {
            var t = k.getAttribute('data-tab');
            if (!t && k.classList.contains('ob-grp')) t = tabOf(it.type, k.getAttribute('data-title'));
            return t || '';
        });
        var first = -1, last = -1;
        named.forEach(function (t, i) { if (t) { if (first < 0) first = i; last = i; } });
        if (first < 0) return null;
        var of = new Array(kids.length), next = '';
        for (var i = last; i >= first; i--) { if (named[i]) next = named[i]; of[i] = next; }
        var names = [];
        of.forEach(function (t) { if (t && names.indexOf(t) === -1) names.push(t); });
        if (names.length < 2) return null;
        var rank = function (t) { var r = TAB_ORDER.indexOf(t); return r < 0 ? 99 : r; };
        names.sort(function (a, b) { return rank(a) - rank(b); });
        var active = names.indexOf(tabSel[it.type]) !== -1 ? tabSel[it.type] : names[0];
        pb.classList.add('tabbed');
        // مجموعة وحدة بالتبويب = بدون عنوانها (التبويب هو العنوان)، وأكثر = عناوين ثابتة ما تنطوي
        names.forEach(function (t) {
            var gs = kids.filter(function (k, j) { return of[j] === t && k.classList.contains('ob-grp'); });
            gs.forEach(function (g) { g.classList.remove('shut'); g.classList.toggle('solo', gs.length === 1); });
        });
        var bar = el('div', 'ob-ptabs ob-itabs');
        bar.setAttribute('role', 'tablist');
        function show(t) {
            active = t;
            tabSel[it.type] = t;
            kids.forEach(function (k, j) { k.classList.toggle('ob-tabhide', Boolean(of[j]) && of[j] !== t); });
            Array.prototype.forEach.call(bar.children, function (b) {
                var on = b.getAttribute('data-t') === t;
                b.classList.toggle('on', on);
                b.setAttribute('aria-selected', String(on));
            });
        }
        names.forEach(function (t) {
            var b = button(t, '', function () { if (t === active) return; show(t); pb.scrollTop = 0; });
            b.setAttribute('data-t', t);
            b.setAttribute('role', 'tab');
            bar.appendChild(b);
        });
        show(active);
        var w = el('div', 'ob-itabs-w');
        w.appendChild(bar);
        return w;
    }

    /** المكتبة = لوحة عريضة (شبكة فيديوهات)، وشاشة البث تصغر؛ باقي الأقسام والإعدادات بعرضها العادي عشان المعاينة تبقى كبيرة. */
    function syncWide() {
        var w = panelOpen && !selectedId && section === 'library';
        if (body.classList.contains('wide') === w) return;
        body.classList.toggle('wide', w);
        setTimeout(function () { if (!drag) renderCanvas(); }, 380);
    }

    /** بطاقات أدوات بمعاينة حقيقية مصغّرة. */
    function toolsPane(list, box, one) {
        var g = el('div', 'ob-tools' + (one ? ' one' : ''));
        list.forEach(function (tool) {
            var card = button('', 'ob-tool', function () { addItem(makeItem(tool), tool.at); });
            var pv = el('div', 'pv');
            var wrap = el('div', 'ob-pvw');
            var sample = makeItem(tool);
            sample.id = 'pv-' + sample.id;
            var n = O.buildItem(sample, { w: 300, h: 300 }, { preview: true });
            wrap.appendChild(n);
            pv.appendChild(wrap);
            card.appendChild(pv);
            var meta = el('div', 'meta');
            meta.appendChild(el('b', null, tool.label));
            if (tool.sub) meta.appendChild(el('small', null, tool.sub));
            card.appendChild(meta);
            g.appendChild(card);
            fitPreview(pv, wrap, n);
        });
        box.appendChild(g);
    }

    function fitPreview(pv, wrap, n) {
        requestAnimationFrame(function () {
            var w = n.offsetWidth, h = n.offsetHeight;
            if (!w || !h) return;
            var k = Math.min(1.4, (pv.clientWidth - 18) / w, (pv.clientHeight - 14) / h);
            wrap.style.transform = 'scale(' + k + ')';
        });
    }

    function iconsPane(box) {
        loadVyLib(function () { if (libOf('icon').length && view === 'editor' && section === 'icons' && !selectedId) renderPanel(); });
        var seg = el('div', 'ob-seg');
        var tabs = [['icons', 'أيقونات'], ['emoji', 'إيموجي']];
        if (libOf('icon').length) tabs.push(['veyro', 'من فيرو']);
        if (iconTab === 'veyro' && !libOf('icon').length) iconTab = 'icons';
        tabs.forEach(function (t) {
            seg.appendChild(button(t[1], t[0] === iconTab ? 'on' : '', function () { iconTab = t[0]; renderPanel(); }));
        });
        box.appendChild(seg);
        if (iconTab === 'icons') box.appendChild(row('اللون', swatches(iconColor, function (c) { iconColor = c; renderPanel(); }), true));
        var g = el('div', 'ob-igrid');
        if (iconTab === 'icons') {
            Object.keys(O.ICON_SET).forEach(function (k) {
                var b = button('', 'ob-ibtn', function () { addItem(O.newItem('icon', { icon: k, color: iconColor })); });
                b.innerHTML = svg(O.ICON_SET[k].p);
                b.style.color = iconColor;
                b.title = O.ICON_SET[k].label;
                b.setAttribute('aria-label', O.ICON_SET[k].label);
                g.appendChild(b);
            });
        } else if (iconTab === 'veyro') {
            libOf('icon').forEach(function (a) {
                var b = button('', 'ob-ibtn vy-aicon', function () { addItem(O.newItem('icon', { img: { id: a.id, name: a.name } })); });
                var im = el('img');
                im.src = O.assetUrl(a.id); im.alt = ''; im.loading = 'lazy';
                b.appendChild(im);
                b.title = a.name;
                b.setAttribute('aria-label', a.name);
                g.appendChild(b);
            });
        } else {
            O.EMOJIS.forEach(function (em) {
                g.appendChild(button(em, 'ob-ibtn emo', function () { addItem(O.newItem('icon', { emoji: em })); }));
            });
        }
        box.appendChild(g);
    }

    function layersPane(box) {
        var list = S().items.slice().reverse(); // فوق القائمة = فوق الشاشة
        if (!list.length) { box.appendChild(el('div', 'ob-hint', 'ما فيه عناصر للحين — أضف من الأقسام.')); return; }
        var wrap = el('div', 'ob-layers');
        list.forEach(function (it) {
            var r = el('div', 'ob-layer' + (it.id === selectedId ? ' on' : '') + (it.hidden ? ' off' : ''));
            r.addEventListener('click', function () { select(it.id); });
            var li = el('span', 'ob-lic');
            li.innerHTML = svg(ic(TYPE_ICONS[it.type] || 'star'));
            r.appendChild(li);
            r.appendChild(el('span', 'ob-lname', itemName(it)));
            function ib(label, title, fn, cls) {
                var b = button(label, 'ob-ib' + (cls ? ' ' + cls : ''), function (e) { e.stopPropagation(); fn(); });
                b.title = title;
                b.setAttribute('aria-label', title);
                r.appendChild(b);
            }
            ib(it.hidden ? '◌' : '◉', it.hidden ? 'إظهار' : 'إخفاء', function () { it.hidden = !it.hidden; commit(); renderCanvas(); renderPanel(); });
            ib('↑', 'لفوق', function () { moveItem(it, 1); });
            ib('↓', 'لتحت', function () { moveItem(it, -1); });
            ib('✕', 'حذف', function () { removeItem(it); }, 'danger');
            wrap.appendChild(r);
        });
        box.appendChild(wrap);
    }

    function screenPane(box) {
        var st = S();
        box.appendChild(streamlabsCard());
        var link = el('div', 'ob-card link');
        link.appendChild(el('h3', null, 'رابط «' + cur.name + '»'));
        var url = el('input', 'ob-url');
        url.readOnly = true;
        url.value = linkUrl(cur);
        url.addEventListener('focus', function () { url.select(); });
        link.appendChild(url);
        var a = el('div', 'ob-actions');
        a.appendChild(button('نسخ الرابط', 'ob-btn primary', function () { copyLink(); }));
        a.appendChild(button('افتح الرابط', 'ob-btn ghost', function () { window.open(linkUrl(cur), '_blank', 'noopener'); }));
        a.appendChild(button('رابط جديد', 'ob-btn ghost', newKey));
        link.appendChild(a);
        link.appendChild(el('div', 'ob-hint', 'لا تنشر الرابط — اللي عنده يشوف أرقام بثك. لو تسرّب اضغط «رابط جديد».'));
        box.appendChild(link);

        if (!tiktokLinked) box.appendChild(el('div', 'ob-warn', 'حسابك مو مربوط بتيك توك — اربطه من «حسابي» عشان تطلع أرقام البث والأليرتات بالرابط.'));

        var nameIn = textInput(cur.name, 40, function (v) {
            clearTimeout(nameIn._t);
            nameIn._t = setTimeout(function () { if (v.trim()) renameScreen(v); }, 600);
        });
        box.appendChild(row('اسم الشاشة', nameIn));
        box.appendChild(row('الاتجاه', pills([{ label: 'أفقي', value: 'l' }, { label: 'عمودي', value: 'p' }], orientNow(), function (v) {
            st.editOrient = v; commit(); renderCanvas(); renderPanel();
        }), true, 'أفقي لـOBS، وعمودي لبث الجوال بـTikTok LIVE Studio'));
        box.appendChild(row('ظاهرة بالبث', toggle(st.enabled !== false, function (v) { st.enabled = v; commit(); }), false, 'إطفاؤها يخفي كل شي بالرابط'));

        var data = el('div', 'ob-card');
        data.appendChild(el('h3', null, 'أرقام البث'));
        data.appendChild(el('div', 'ob-hint', O.linkText()));
        data.appendChild(el('div', 'ob-hint', 'الرابط يعرض الأرقام اللي تنحسب وانت متصل بالبث من الموقع (لعبة، أو «اتصل بالبث» بمكتبة الألعاب).'));
        box.appendChild(data);

        var guide = el('div', 'ob-card');
        guide.appendChild(el('h3', null, 'طريقة الإضافة'));
        guide.appendChild(el('b', 'ob-hint', 'OBS'));
        var s1 = el('ol', 'ob-steps');
        ['من «المصادر» اضغط + واختر «Browser» (متصفح).', 'الصق الرابط بخانة URL.', 'العرض 1920 والطول 1080 (للعمودي 1080 × 1920).', 'اضغط OK — والخلفية شفافة لحالها.'].forEach(function (t) { s1.appendChild(el('li', null, t)); });
        guide.appendChild(s1);
        guide.appendChild(el('b', 'ob-hint', 'TikTok LIVE Studio'));
        var s2 = el('ol', 'ob-steps');
        ['من «إضافة مصدر» اختر «رابط» أو «Link».', 'الصق الرابط واضبط المقاس على حجم المشهد.', 'لو المشهد عمودي غيّر اتجاه الشاشة هنا لـ«عمودي».'].forEach(function (t) { s2.appendChild(el('li', null, t)); });
        guide.appendChild(s2);
        box.appendChild(guide);

        var acts = el('div', 'ob-actions');
        acts.appendChild(button('تكرار الشاشة', 'ob-btn ghost', function () {
            flush();
            createScreen(cur.name + ' (نسخة)', JSON.parse(JSON.stringify(S())));
        }));
        acts.appendChild(button('حذف الشاشة', 'ob-btn danger', function () { deleteScreen(); }));
        box.appendChild(acts);
    }

    /* ---------------- خصائص العنصر المحدد ---------------- */

    function sectionOpts() { return Object.keys(O.SECTIONS).map(function (k) { return { label: O.SECTIONS[k].label, value: k }; }); }
    function metricOpts(keys) { return keys.map(function (k) { return { label: O.METRICS[k].name, value: k }; }); }

    function propsPane(it, box) {
        if (it.type === 'text') textProps(it, box);
        else if (it.type === 'top') topProps(it, box);
        else if (it.type === 'goal') goalProps(it, box);
        else if (it.type === 'counter') counterProps(it, box);
        else if (it.type === 'jar') jarProps(it, box);
        else if (O.isVideoAlert(it)) videoAlertProps(it, box);
        else if (it.type === 'alert') alertProps(it, box);
        else if (it.type === 'icon') iconProps(it, box);
        else if (it.type === 'shape') shapeProps(it, box);
        else if (it.type === 'lastdonation') lastDonationProps(it, box);
        else if (it.type === 'tts') ttsProps(it, box);
        else if (it.type === 'music') musicProps(it, box);
        box.appendChild(el('div', 'ob-hint', 'اسحبه على شاشة البث لأي مكان (يمسك بالمنتصف والحواف لحاله — Alt بدون)، وكبّره من أي زاوية أو بعجلة الماوس. بالكيبورد: الأسهم للتحريك، + و- للحجم، Delete للحذف، Ctrl+D للتكرار، Esc للرجوع.'));
    }

    /** أزرار العنصر (ترتيب، تكرار، إخفاء، حذف): ثابتة فوق اللوحة، ما تحتاج تنزل لآخرها. */
    function itemBar(it) {
        var bar = el('div', 'ob-ibar');
        function b(label, icon, cls, fn) {
            var x = button('', 'ob-ibar-b' + (cls ? ' ' + cls : ''), fn);
            x.innerHTML = svg(icon);
            x.appendChild(el('span', null, label));
            x.title = label;
            bar.appendChild(x);
        }
        b('لفوق', '<path d="M12 4l7 7-1.4 1.4L13 7.8V20h-2V7.8l-4.6 4.6L5 11z"/>', '', function () { moveItem(it, 1); });
        b('لتحت', '<path d="M12 20l-7-7 1.4-1.4 4.6 4.6V4h2v12.2l4.6-4.6L19 13z"/>', '', function () { moveItem(it, -1); });
        b('تكرار', UI.dup, '', function () { duplicate(it); });
        b(it.hidden ? 'إظهار' : 'إخفاء', it.hidden
            ? '<path d="M2.8 4.2l1.4-1.4 17 17-1.4 1.4-3.2-3.2A10.6 10.6 0 0112 19C6.5 19 2.7 15 1 12c.8-1.5 2-3.2 3.7-4.6zM12 5c5.5 0 9.3 4 11 7a15 15 0 01-3 3.8L16.9 12.7A5 5 0 0011.3 7.1L9 4.8C10 5 11 5 12 5z"/>'
            : '<path d="M12 5c5.5 0 9.3 4 11 7-1.7 3-5.5 7-11 7S2.7 15 1 12c1.7-3 5.5-7 11-7zm0 3a4 4 0 100 8 4 4 0 000-8z"/>',
            it.hidden ? 'on' : '', function () { it.hidden = !it.hidden; commit(); renderCanvas(); renderPanel(); });
        b('حذف', UI.trash, 'bad', function () { removeItem(it); });
        return bar;
    }

    function textProps(it, box) {
        var tabs = el('div', 'ob-ptabs');
        // «اللوحة» و«التأثير» انشالوا مع تصاميم النصوص القديمة — النص الحين بسيط (خط ولون وحركة)
        if (textTab === 'banner' || textTab === 'fx') textTab = 'text';
        [['text', 'النص'], ['font', 'الخط'], ['anim', 'الحركة']].forEach(function (t) {
            tabs.appendChild(button(t[1], t[0] === textTab ? 'on' : '', function () { textTab = t[0]; renderPanel(); }));
        });
        box.appendChild(tabs);
        if (textTab === 'text') {
            box.appendChild(row('النص', textInput(it.text, 200, function (v) { update(it, 'text', v); }, true), true));
            box.appendChild(row('الحجم', slider(2, 20, 0.5, it.size, function (v) { update(it, 'size', v); })));
            box.appendChild(row('اللون', swatches(it.color, function (c) { update(it, 'color', c, true); }), true));
            // الزخرفة حوالين النص (js/agp-stream-overlay.js DECOS)
            box.appendChild(row('الزخرفة', pills(opts(O.DECOS), it.deco || 'none', function (v) { if (v === 'none') { delete it.deco; update(it, 'deco', undefined, true); } else update(it, 'deco', v, true); }), true));
            if (it.deco && it.deco !== 'none') box.appendChild(row('لون الزخرفة', swatches(it.decoColor || '#ffffff', function (c) { update(it, 'decoColor', c, true); }), true));
        } else if (textTab === 'font') {
            var g = el('div', 'ob-fgrid');
            var cur2 = it.font || O.DEFAULT_FONT;
            O.FONTS.forEach(function (f) {
                O.loadFont(f);
                var b = button('', 'ob-fbtn' + (f.key === O.fontOf(cur2).key ? ' on' : ''), function () { update(it, 'font', f.key, true); });
                var sample = el('span', null, 'حياكم');
                sample.style.fontFamily = O.fontStack(f);
                sample.style.fontWeight = String(f.b);
                b.appendChild(sample);
                b.appendChild(el('span', null, f.label));
                g.appendChild(b);
            });
            box.appendChild(g);
        } else {
            animRows(it, box);
        }
    }

    function animRows(it, box) {
        box.appendChild(row('الحركة', pills(opts(O.ANIMS), it.anim || 'none', function (v) { update(it, 'anim', v, true); }), true));
        if (it.anim && it.anim !== 'none') box.appendChild(row('السرعة', pills(O.SPEEDS, Number(it.speed) || 1, function (v) { update(it, 'speed', v, true); })));
    }

    function sizeColor(it, box, min, max) {
        box.appendChild(row('الحجم', slider(min, max, 0.1, it.size, function (v) { update(it, 'size', v); })));
        box.appendChild(row('اللون', swatches(it.color, function (c) { update(it, 'color', c, true); }), true));
    }

    /** «العرش»: الأقسام (واحد أو أكثر يتبدّلون)، مدة التبديل، لون الإطار، ألوان المراكز. */
    /** لون اختياري: «الأصلي» أو أي لون (it[key] = '#rrggbb' أو بدون). */
    function optColor(it, box, key, label, sub) {
        var w = el('div', 'ob-sw');
        w.appendChild(button('الأصلي', 'ob-pill' + (it[key] ? '' : ' on'), function () { delete it[key]; update(it, key, undefined, true); }));
        var sw = swatches(it[key], function (c) { update(it, key, c, true); });
        while (sw.firstChild) w.appendChild(sw.firstChild);
        box.appendChild(row(label, w, true, sub));
    }

    function throneProps(it, root, box) {
        var all = Object.keys(O.SECTIONS);
        var cur = (Array.isArray(it.sections) && it.sections.length ? it.sections : [it.section || 'likers']).filter(function (k) { return O.SECTIONS[k]; });
        // اختيار سريع: الداعمين / المكبّسين / الاثنين / الكل (وتحت «يعرض» للتحكم الكامل)
        var QUICK = [
            { label: 'الداعمين', value: 'gifters', list: ['gifters'] },
            { label: 'المكبّسين', value: 'likers', list: ['likers'] },
            { label: 'الاثنين', value: 'both', list: ['gifters', 'likers'] },
            { label: 'الدونيشن', value: 'donors', list: ['donors'] },
            { label: 'الكل', value: 'all', list: all.slice() }
        ];
        var same = function (a, b) { return a.length === b.length && a.every(function (x) { return b.indexOf(x) !== -1; }); };
        var quickCur = (QUICK.filter(function (q) { return same(q.list, cur); })[0] || {}).value || '';
        box.appendChild(row('التوب', pills(QUICK.map(function (q) { return { label: q.label, value: q.value }; }), quickCur, function (v) {
            var q = QUICK.filter(function (x) { return x.value === v; })[0];
            it.section = q.list[0];
            update(it, 'sections', q.list.slice(), true);
            O.refreshStats();
        })));
        box.appendChild(row('يعرض', pills(all.map(function (k) { return { label: O.SECTIONS[k].label, value: k }; }), cur, function (v) {
            var next = cur.indexOf(v) === -1 ? cur.concat([v]) : cur.filter(function (x) { return x !== v; });
            if (!next.length) return;
            it.section = next[0];
            update(it, 'sections', next, true);
            O.refreshStats();
        }, true), true, 'اختر واحد أو أكثر — أكثر من واحد يتبدّلون'));
        if (cur.length > 1) {
            var cyc = Number(it.cycle) || 10;
            var cw = el('div', 'ob-pills');
            O.THRONE_CYCLES.forEach(function (n) {
                cw.appendChild(button(n + ' ث', 'ob-pill' + (cyc === n ? ' on' : ''), function () { update(it, 'cycle', n, true); }));
            });
            var cn = document.createElement('input');
            cn.type = 'number';
            cn.min = '3'; cn.max = '300'; cn.step = '1';
            cn.inputMode = 'numeric';
            cn.className = 'ob-input num';
            cn.style.maxWidth = '84px';
            cn.value = cyc;
            cn.setAttribute('aria-label', 'مدة التبديل بالثواني');
            cn.addEventListener('change', function () {
                var v = Math.round(Number(cn.value));
                if (!(v >= 3)) v = 3;
                if (v > 300) v = 300;
                cn.value = v;
                update(it, 'cycle', v, true);
            });
            cw.appendChild(cn);
            box.appendChild(row('مدة التبديل', cw, true, 'بالثواني (3–300) — كل كم ثانية يتبدّل بين ' + cur.map(function (k) { return O.SECTIONS[k].label; }).join(' و')));
            box.appendChild(row('حركة التبديل', pills(O.THRONE_FX.map(function (f) { return { label: f.label, value: f.key }; }), it.transition || 'flip', function (v) {
                update(it, 'transition', v, true);
                setTimeout(function () { if (O.throneDemo) O.throneDemo(it.id); }, 900);
            }), true, 'شكل الحركة لما يتبدّل القسم أو يتغيّر شخص'));
        }
        var stack = it.design === 'stack';
        if (stack) {
            var cnt = Math.min(10, Math.max(1, Math.round(Number(it.top) || 10)));
            var nw = el('div', 'ob-pills');
            O.STACK_COUNTS.forEach(function (n) {
                nw.appendChild(button('توب ' + n, 'ob-pill' + (cnt === n ? ' on' : ''), function () { update(it, 'top', n, true); O.refreshStats(); }));
            });
            var ni = document.createElement('input');
            ni.type = 'number'; ni.min = '1'; ni.max = '10'; ni.step = '1'; ni.inputMode = 'numeric';
            ni.className = 'ob-input num';
            ni.style.cssText = 'width:64px;flex:none';
            ni.value = cnt;
            ni.setAttribute('aria-label', 'عدد الأشخاص');
            ni.addEventListener('change', function () {
                var v = Math.min(10, Math.max(1, Math.round(Number(ni.value) || 1)));
                ni.value = v;
                update(it, 'top', v, true);
                O.refreshStats();
            });
            nw.appendChild(ni);
            box.appendChild(row('عدد الأشخاص', nw, true, 'من 1 لين 10'));
        }
        box = group(root, 'الإطار');
        var frameOpts = Object.keys(O.THRONE_FRAMES).map(function (k) { return { label: O.THRONE_FRAMES[k].label, value: k }; });
        // «الفراشات» للتوب 3 بس
        if (stack) frameOpts = [{ label: 'حلقة دوّارة', value: 'ring' }].concat(frameOpts.filter(function (o) { return !O.THRONE_FRAMES[o.value].code; }), [{ label: 'بدون', value: 'none' }]);
        var fk = (O.THRONE_FRAMES[it.frame] && !(stack && O.THRONE_FRAMES[it.frame].code)) || (stack && (it.frame === 'none' || it.frame === 'ring')) ? it.frame : (stack ? 'ring' : 'angel');
        box.appendChild(row('شكل الإطار', pills(frameOpts, fk, function (v) {
            if (it.frameColor !== 'custom') it.frameColor = 'original';
            update(it, 'frame', v, true);
        }), true, 'اللي حول صورة كل واحد'));
        var curFc = it.frameColor || 'original';
        if (curFc === 'ice' && fk === 'angel') curFc = 'original';
        var fw = el('div', 'ob-sw');
        O.FRAME_COLORS.forEach(function (c) {
            var b = button('', curFc === c.key ? 'on' : '', function () { update(it, 'frameColor', c.key, true); });
            b.style.background = c.sw || ('linear-gradient(135deg,#fff 0 30%,' + (O.THRONE_FRAMES[fk] ? O.THRONE_FRAMES[fk].glow2 : '#b28cf5') + ')');
            b.title = c.label;
            b.setAttribute('aria-label', 'إطار ' + c.label);
            fw.appendChild(b);
        });
        var fp = document.createElement('input');
        fp.type = 'color';
        fp.value = /^#[0-9a-f]{6}$/i.test(it.frameCustom || '') ? it.frameCustom : '#7fd0ff';
        fp.title = 'لون مخصص';
        fp.setAttribute('aria-label', 'لون إطار مخصص');
        if (it.frameColor === 'custom') fp.className = 'on';
        fp.addEventListener('input', function () { it.frameCustom = fp.value; it.frameColor = 'custom'; commit(); rebuildNode(it); });
        fp.addEventListener('change', function () { renderPanel(); });
        fw.appendChild(fp);
        // الحلقة الدوّارة لونها من ألوان المراكز — لون الإطار للرسمات بس
        if (fk === 'butterfly') {
            box.appendChild(row('لون قوس الضوء', fw, true, 'القوس والغبار اللي حول الحلقة — أو اختر أي لون'));
            optColor(it, box, 'flyColor', 'لون الفراشات', 'فاضي = نفس لون القوس');
            optColor(it, box, 'ringColor', 'لون الحلقة', 'الافتراضي أبيض');
            optColor(it, box, 'rankText', 'لون رقم الترتيب', 'الرقم داخل الدائرة اللي على الحلقة');
            optColor(it, box, 'coinColor', 'لون العملة', 'الافتراضي ذهبي');
        } else if (fk === 'stardust') {
            box.appendChild(row('لون المذنّبين', fw, true, 'الضوء اللي يلف حول الصورة — أو اختر أي لون'));
            optColor(it, box, 'dustColor', 'لون الغبار', 'فاضي = نفس لون المذنّبين');
            optColor(it, box, 'ringColor', 'حد دائرة الترتيب', 'الافتراضي أبيض');
            optColor(it, box, 'rankText', 'لون رقم الترتيب', 'الرقم داخل الدائرة اللي على الإطار');
            optColor(it, box, 'coinColor', 'لون العملة', 'الافتراضي ذهبي');
        } else if (O.THRONE_FRAMES[fk]) box.appendChild(row('لون الإطار والتوهّج', fw, true, 'الرسمة والضوء اللي يلف والشرار حول الصور — أو اختر أي لون'));
        box = group(root, 'الألوان');
        box.appendChild(row('ألوان المراكز', pills([{ label: 'ذهبي وفضي وبرونزي', value: 'medal' }, { label: 'لون واحد', value: 'single' }, { label: 'مخصص', value: 'custom' }], it.palette || 'medal', function (v) {
            if (v === 'custom' && !Array.isArray(it.rankColors)) it.rankColors = ['#ffd54a', '#eef2f7', '#ffb27a'];
            update(it, 'palette', v, true);
        }), true, 'حدود الأرقام وأيقوناتها'));
        if (it.palette === 'single') box.appendChild(row('اللون', swatches(it.color, function (c) { update(it, 'color', c, true); }), true));
        if (it.palette === 'custom') {
            ['الأول', 'الثاني', 'الثالث'].forEach(function (lbl, k) {
                box.appendChild(row('لون ' + lbl, swatches((it.rankColors || [])[k], function (c) {
                    var a = (Array.isArray(it.rankColors) ? it.rankColors : ['#ffd54a', '#eef2f7', '#ffb27a']).slice();
                    a[k] = c;
                    update(it, 'rankColors', a, true);
                }), true, O.THRONE_FRAMES[fk] && O.THRONE_FRAMES[fk].code ? 'دائرة الترتيب وحدود المربع' : 'ماسة الرقم وحدود الكبسولة'));
            });
        }
        optColor(it, box, 'nameColor', 'لون الاسم');
        optColor(it, box, 'numColor', 'لون الرقم', 'عدد التكبيسات أو الدعم');
        optColor(it, box, 'pillColor', 'خلفية الكبسولة', 'الكبسولة اللي فيها العدد');
        box = group(root, 'العنوان والحجم');
        box.appendChild(row('العنوان', textInput(it.title, 40, function (v) { update(it, 'title', v); }), false, 'اختياري — فاضي = بدون عنوان'));
        if (stack) box.appendChild(row('التباعد', slider(0, 2, 0.02, it.spacing == null ? (fk === 'pegasus' ? 0.95 : fk === 'crystal' ? 0.6 : fk === 'angel' ? 0.55 : 0.32) : it.spacing, function (v) { update(it, 'spacing', v); }), false, 'المسافة بين البطاقات'));
        else box.appendChild(row('التباعد', slider(-0.8, 5, 0.05, it.spacing == null ? 0.15 : it.spacing, function (v) { update(it, 'spacing', v); }), false, 'المسافة بين الثلاثة'));
        box.appendChild(row('الحجم', slider(1.5, 9, 0.1, it.size, function (v) { update(it, 'size', v); })));
    }

    /** «قوالب مكتبة فيرو»: قوالب توب ينشرها الأدمن — الضغط يطبّق شكلها على التوب. */
    function tplGroup(it, root) {
        loadVyLib(function () { if (libOf('top').length && selectedId === it.id) renderPanel(); });
        var list = libOf('top');
        if (!list.length) return;
        var g = el('div', 'vy-tplgrid');
        list.forEach(function (a) {
            var t = a.top;
            var b = button('', 'ob-fbtn vy-tpl' + (it.design === 'tpl' && it.tplId === a.id ? ' on' : ''), function () {
                if (it.design === 'throne' || it.design === 'stack') it.section = (it.sections && it.sections[0]) || it.section || 'gifters';
                it.tpl = JSON.parse(JSON.stringify(t));
                it.tplId = a.id;
                it.title = t.title || it.title;
                it.top = Math.min(10, t.rows || 5);
                it.color = t.accent || it.color;
                update(it, 'design', 'tpl', true);
                O.refreshStats();
            });
            var sw = el('span', 'sw');
            [t.accent, t.bg, t.border].forEach(function (c) { var d = el('i'); d.style.background = c; sw.appendChild(d); });
            b.appendChild(sw);
            b.appendChild(el('span', null, a.name));
            g.appendChild(b);
        });
        group(root, 'قوالب من مكتبة فيرو').appendChild(g);
    }

    function topProps(it, root) {
        var designs0 = (O.VEYRO_DESIGNS || []).concat(O.DESIGNS.filter(function (d) { return d.key !== 'podium'; }));
        if (it.design === 'tpl') designs0 = designs0.concat([{ key: 'tpl', label: 'قالب فيرو', max: 10 }]);
        tplGroup(it, root);
        var box = group(root, 'التصميم والمحتوى');
        if (it.design === 'throne' || it.design === 'stack') {
            box.appendChild(row('التصميم', pills(opts(designs0), it.design, function (v) {
                if (v === it.design) return;
                if (v === 'stack') { it.top = 10; it.frame = 'ring'; }
                else if (v === 'throne') { it.top = 3; if (it.frame === 'ring' || it.frame === 'none') it.frame = 'angel'; }
                else it.section = (it.sections && it.sections[0]) || it.section;
                update(it, 'design', v, true);
                O.refreshStats();
            }), true));
            throneProps(it, root, box);
            return;
        }
        box.appendChild(row('القسم', pills(sectionOpts(), it.section, function (v) {
            var oldTitle = (O.SECTIONS[it.section] || {}).title;
            if (!it.title || it.title === oldTitle) it.title = O.SECTIONS[v].title;
            update(it, 'section', v, true);
            O.refreshStats();
        }), true));
        // «العرش» بدل منصة التتويج القديمة، وحده الأقصى 3
        var designs = designs0;
        var curD = designs.filter(function (d) { return d.key === it.design; })[0] || designs[1] || designs[0];
        box.appendChild(row('التصميم', pills(opts(designs), curD.key, function (v) {
            var d = designs.filter(function (x) { return x.key === v; })[0];
            if (d && d.max && (Number(it.top) || 3) > d.max) it.top = d.max;
            if ((v === 'throne' || v === 'stack') && !it.sections) it.sections = [it.section || 'likers'];
            if (v === 'stack') { it.top = 10; it.frame = 'ring'; }
            update(it, 'design', v, true);
            O.refreshStats();
        }), true));
        box.appendChild(row('العنوان', textInput(it.title, 40, function (v) { update(it, 'title', v); }), false, 'اختياري — فاضي = بدون عنوان'));
        var counts = O.TOPS.filter(function (n) { return !curD.max || n <= curD.max; });
        box.appendChild(row('عدد الأشخاص', pills(counts.map(function (n) { return { label: String(n), value: n }; }), Math.min(Number(it.top) || 3, curD.max || 99), function (v) {
            update(it, 'top', v, true);
            O.refreshStats();
        }), false, curD.max ? 'الحد ' + curD.max : ''));
        sizeColor(it, group(root, 'الحجم واللون'), 1.5, 9);
    }

    function goalProps(it, root) {
        var box = group(root, 'الهدف');
        box.appendChild(row('يحسب', pills(metricOpts(['likes', 'diamonds', 'donations', 'follows', 'gifts', 'shares', 'comments']), it.metric, function (v) {
            if (!it.title || /^هدف /.test(it.title)) it.title = 'هدف ' + O.METRICS[v].name;
            update(it, 'metric', v, true);
        }), true));
        var num = document.createElement('input');
        num.type = 'number';
        num.min = '1';
        num.inputMode = 'numeric';
        num.className = 'ob-input num';
        num.value = it.target;
        num.addEventListener('input', function () { var v = Math.floor(Number(num.value)); if (v > 0) update(it, 'target', v); });
        box.appendChild(row('الهدف', num));
        box.appendChild(row('لما يوصل ينتقل للي بعده', toggle(it.autoNext, function (v) { update(it, 'autoNext', v); })));
        box.appendChild(row('العنوان', textInput(it.title, 40, function (v) { update(it, 'title', v); }), false, O.isOrbDesign(it.design) ? 'فاضي = بدون عنوان' : ''));
        box = group(root, 'الشكل');
        box.appendChild(row('التصميم', pills(opts(O.GOAL_DESIGNS.concat(O.VEYRO_GOAL_DESIGNS)), it.design || 'bar', function (v) {
            // أشكال السائل: كل شكل يبدأ بلوحته (لو ما غيّر الستريمر الألوان بنفسه)
            if (O.isOrbDesign(v) && v !== it.design) {
                if (!(it.orb && Object.keys(it.orb).length)) it.palette = O.ORB_SHAPES[v].palette;
                if (!it.speed) it.speed = 'normal';
                if (it.bubbles == null) it.bubbles = true;
            }
            update(it, 'design', v, true);
        }), true));
        if (O.isOrbDesign(it.design)) { orbProps(it, root, box); return; }
        sizeColor(it, box, 1.5, 9);
    }

    /** «كرة القمر»: الألوان (لوحات جاهزة + كل لون لحاله)، سرعة الموج، الفقاعات، والأرقام. */
    function orbProps(it, root, box) {
        box.appendChild(el('div', 'ob-hint', 'تتعبّى حسب ' + (it.metric === 'diamonds' ? 'دعم تيك توك (العملات)' : O.METRICS[it.metric] ? O.METRICS[it.metric].name : '') + '. دعم الدونيشن يتربط قريباً مع Streamlabs.'));
        var pg = el('div', 'vo-pals');
        Object.keys(O.ORB_PALETTES).forEach(function (k) {
            var pal = O.ORB_PALETTES[k];
            var b = button('', 'vo-pal' + ((it.palette || 'lavender') === k && !(it.orb && Object.keys(it.orb).length) ? ' on' : ''), function () { it.orb = {}; update(it, 'palette', k, true); });
            var dot = el('i');
            dot.style.background = 'linear-gradient(180deg,' + pal.top + ',' + pal.bottom + ')';
            dot.style.boxShadow = '0 0 0 2px ' + pal.ring;
            b.appendChild(dot);
            b.appendChild(el('span', null, pal.label));
            pg.appendChild(b);
        });
        box = group(root, 'الألوان');
        box.appendChild(row('اللوحة الجاهزة', pg, true));
        var cur = O.orbColors(it);
        function colorPick(label, key) {
            var w = el('label', 'vo-cp');
            var inp = document.createElement('input');
            inp.type = 'color';
            inp.value = cur[key];
            inp.addEventListener('input', function () { it.orb = Object.assign({}, it.orb || {}); it.orb[key] = inp.value; commit(); rebuildNode(it); });
            w.appendChild(inp);
            w.appendChild(el('span', null, label));
            return w;
        }
        var cg = el('div', 'vo-cps');
        var isBall = (it.design || 'orb') === 'orb';
        [['السائل فوق', 'top'], ['السائل تحت', 'bottom'], [isBall ? 'الحلقة' : 'الخط', 'ring'], ['التوهّج', 'glow'], [isBall ? 'القمر' : 'التفاصيل', 'moon'], [isBall ? 'الغيوم' : 'الخلفية', 'cloud']].forEach(function (x) { cg.appendChild(colorPick(x[0], x[1])); });
        box.appendChild(row('كل لون لحاله', cg, true, 'يبدأ من اللوحة اللي اخترتها'));
        box = group(root, 'الحركة والأرقام');
        box.appendChild(row('حركة الموج', pills([{ label: 'هادية', value: 'slow' }, { label: 'عادية', value: 'normal' }, { label: 'سريعة', value: 'fast' }], it.speed || 'normal', function (v) { update(it, 'speed', v, true); })));
        box.appendChild(row('فقاعات', toggle(it.bubbles !== false, function (v) { update(it, 'bubbles', v); })));
        box.appendChild(row('الحجم', slider(1.5, 12, 0.1, it.size, function (v) { update(it, 'size', v); })));
        box.appendChild(row('جرّب التعبئة', (function () {
            var w = el('div', 'ob-pills');
            [['ربع', 0.25], ['نص', 0.5], ['كامل', 1]].forEach(function (x) {
                w.appendChild(button(x[0], 'ob-pill', function () { O.orbDemo(nodes[it.id], x[1]); }));
            });
            return w;
        })(), true, 'يورّيك حركة السائل وهو يتعبّى (بالمعاينة بس)'));
        orbLabelProps(it, root);
    }

    /** نص الهدف: نص بس (بدون خلفية) — شكل النص، التوهّج، الحركة، المكان، نص حر، الخط واللون والحجم. */
    function orbLabelProps(it, root) {
        var on = O.orbLabelOn(it);
        var box = group(root, 'نص الهدف', 'شكل النص والتوهّج والحركة');
        box.appendChild(row('إظهار النص', toggle(on, function (v) { it.showNums = v; update(it, 'lbl', v ? 'text' : 'none', true); })));
        if (!on) return;
        box.appendChild(row('شكل النص', pills(opts(O.ORB_TEXT_STYLES), it.lblSt || 'clean', function (v) { update(it, 'lblSt', v, true); }), true));
        box.appendChild(row('التوهّج', pills(opts(O.ORB_GLOWS), it.lblGlow || 'none', function (v) { update(it, 'lblGlow', v, true); }), true));
        if (it.lblGlow && it.lblGlow !== 'none') optColor(it, box, 'lblGlowColor', 'لون التوهّج', 'الأصلي = لون الهدف');
        box.appendChild(row('حركة النص', pills(opts(O.ANIMS), it.lblAnim || 'none', function (v) { update(it, 'lblAnim', v, true); }), true));
        if (it.lblAnim && it.lblAnim !== 'none') box.appendChild(row('سرعة الحركة', pills(O.SPEEDS, Number(it.lblSpeed) || 1, function (v) { update(it, 'lblSpeed', v, true); })));
        fontPick(it, box, 'lblFont', 'الخط');
        optColor(it, box, 'lblColor', 'لون النص', 'الأصلي = أبيض');
        box.appendChild(row('حجم النص', slider(0.4, 3, 0.05, Number(it.lblSize) || 1, function (v) { update(it, 'lblSize', v); })));

        box = group(root, 'كلام النص ومكانه');
        var txt = textInput(it.lblText, 60, function (v) { update(it, 'lblText', v); });
        txt.placeholder = 'فاضي = الأرقام (مثلاً 860 / 5,000)';
        box.appendChild(row('النص', txt, true, 'اكتب أي نص، وحط الأرقام بالأزرار تحت'));
        var chips = el('div', 'ob-pills');
        [['+ الحالي', '{cur}'], ['+ الهدف', '{target}'], ['+ الباقي', '{left}'], ['+ النسبة', '{pct}']].forEach(function (x) {
            chips.appendChild(button(x[0], 'ob-pill', function () {
                var v = txt.value;
                var nv = (v + (v && !/\s$/.test(v) ? ' ' : '') + x[1]).slice(0, 60);
                update(it, 'lblText', nv, true);
            }));
        });
        box.appendChild(row('إضافة رقم للنص', chips, true, 'مثال: «باقي {left} على الهدف»'));
        var quick = el('div', 'ob-pills');
        [['الأرقام', ''], ['الباقي', 'باقي {left}'], ['النسبة', '{pct}'], ['الحالي بس', '{cur}']].forEach(function (x) {
            quick.appendChild(button(x[0], 'ob-pill' + ((it.lblText || '') === x[1] ? ' on' : ''), function () { update(it, 'lblText', x[1], true); }));
        });
        box.appendChild(row('جاهز', quick, true));
        box.appendChild(row('الأيقونة', toggle(it.lblIcon !== false, function (v) { update(it, 'lblIcon', v); })));
        if (!it.lblText) box.appendChild(row('النسبة ٪ جنب الأرقام', toggle(Boolean(it.showPct), function (v) { update(it, 'showPct', v); })));
        box.appendChild(row('المكان', pills(opts(O.ORB_LABEL_POS), it.lblPos || 'bottom', function (v) { it.lblDx = 0; it.lblDy = 0; update(it, 'lblPos', v, true); }), true));
        box.appendChild(row('تحريك يمين/يسار', slider(-12, 12, 0.1, Number(it.lblDx) || 0, function (v) { update(it, 'lblDx', v); })));
        box.appendChild(row('تحريك فوق/تحت', slider(-12, 12, 0.1, Number(it.lblDy) || 0, function (v) { update(it, 'lblDy', v); })));
    }

    function counterProps(it, root) {
        var box = group(root, 'المحتوى');
        var cur2 = Array.isArray(it.metrics) ? it.metrics : [];
        box.appendChild(row('العدّادات', pills(metricOpts(Object.keys(O.METRICS)), cur2, function (v) {
            var next = cur2.indexOf(v) === -1 ? cur2.concat([v]) : cur2.filter(function (m) { return m !== v; });
            if (!next.length) return;
            update(it, 'metrics', next, true);
        }, true), true));
        box.appendChild(row('العنوان', textInput(it.title, 40, function (v) { update(it, 'title', v); }), false, 'اختياري'));
        box = group(root, 'الشكل');
        box.appendChild(row('التصميم', pills(opts(O.COUNTER_DESIGNS), it.design || 'pills', function (v) { update(it, 'design', v, true); }), true));
        sizeColor(it, box, 1.5, 9);
    }

    function jarProps(it, root) {
        var box = group(root, 'المحتوى');
        box.appendChild(row('العنوان', textInput(it.title, 40, function (v) { update(it, 'title', v); }), false, 'اختياري'));
        box.appendChild(row('تحت الوعاء', pills([{ label: 'مجموع الماس', value: 'diamonds' }, { label: 'عدد الهدايا', value: 'gifts' }, { label: 'بدون', value: 'none' }], it.counter || 'diamonds', function (v) { update(it, 'counter', v, true); }), true));
        sizeColor(it, group(root, 'الحجم واللون'), 1, 8);
        box = root;
        var demo = el('div', 'ob-actions');
        demo.appendChild(button('جرّب سقوط هدايا', 'ob-btn primary', function () { O.jarDemo(6); }));
        demo.appendChild(button('فرّغ التجربة', 'ob-btn ghost', function () { O.jarClearDemo(); }));
        box.appendChild(demo);
    }

    /* ---------------- Streamlabs (الدونيشن — كريترز/دكان تب وغيره) ----------------
     * الستريمر يلصق «Socket API Token» من Streamlabs مرة وحدة، والسيرفر يتصل بحسابه طول الوقت.
     * الرمز ما يرجع للواجهة أبداً — نعرض الحالة بس. */
    var slState = { loaded: false, loading: false, data: null, list: [], busy: false, msg: '', ok: false };
    var SL_ERR = {
        invalid_token: 'الرمز غلط أو انلغى — انسخه من جديد من Streamlabs',
        timeout: 'ما رد Streamlabs — تأكد من الرمز وجرّب مرة ثانية',
        not_linked: 'حسابك مو مربوط بـStreamlabs',
        not_streamer: 'الربط لحسابات الستريمر'
    };
    function slRepaint() {
        var cards = document.querySelectorAll('.vy-sl');
        for (var i = 0; i < cards.length; i++) fillStreamlabs(cards[i]);
        if (document.getElementById('vy-slpill')) paintTopConn();
    }
    function loadStreamlabs(force) {
        if (slState.loading || (slState.loaded && !force)) return;
        slState.loading = true;
        Promise.all([api('GET', '/api/streamlabs'), api('GET', '/api/streamlabs/donations?limit=20')]).then(function (r) {
            slState.loading = false;
            slState.loaded = true;
            if (r[0] && r[0].success) slState.data = r[0];
            slState.list = (r[1] && r[1].donations) || [];
            slRepaint();
        }).catch(function () { slState.loading = false; });
    }
    function slCall(path, body, okMsg) {
        slState.busy = true; slState.msg = ''; slRepaint();
        return api('POST', path, body || {}).then(function (d) {
            slState.busy = false;
            if (!d || !d.success) { slState.ok = false; slState.msg = (d && SL_ERR[d.error]) || 'ما قدرنا نحفظ — جرّب بعد شوي'; slRepaint(); return; }
            slState.data = d; slState.ok = true; slState.msg = okMsg || '';
            loadStreamlabs(true);
        }).catch(function () { slState.busy = false; slState.ok = false; slState.msg = 'تعذّر الوصول للسيرفر'; slRepaint(); });
    }
    function streamlabsCard() {
        var c = el('div', 'ob-card vy-sl');
        loadStreamlabs();
        fillStreamlabs(c);
        return c;
    }
    function fmtUsd(a, cur0) { return O.fmtMoney ? O.fmtMoney(a, cur0) : '$' + a; }
    function fillStreamlabs(c) {
        c.textContent = '';
        var d = slState.data || {};
        var st = !slState.loaded ? 'loading' : !d.linked ? 'none' : d.status || 'connecting';
        var head = el('div', 'vy-sl-head');
        var dot = el('span', 'dot s-' + st);
        head.appendChild(dot);
        head.appendChild(el('h3', null, 'Streamlabs — الدونيشن'));
        head.appendChild(el('span', 'vy-sl-st', { loading: '…', none: 'مو مربوط', connecting: 'يتصل…', connected: 'متصل ✓', invalid_token: 'الرمز مرفوض', error: 'خطأ' }[st] || st));
        c.appendChild(head);
        c.appendChild(el('div', 'ob-hint', 'أي دعم يوصل لحسابك في Streamlabs (من كريترز/دكان تب، PayPal وغيرها) يطلع بأليرتاتك والتوب والهدف و«آخر دعم» — حتى لو كنت مو في بث.'));
        if ((st === 'none' || st === 'invalid_token') && d.oauth) {
            // زر «اربط Streamlabs» (OAuth) — يطلع بس لما المنصة سجّلت تطبيقها عند Streamlabs
            var ob = button(slState.busy ? 'يفتح Streamlabs…' : 'اربط Streamlabs', 'ob-btn primary lg', function () {
                slState.busy = true; slRepaint();
                api('GET', '/api/streamlabs/oauth/start').then(function (r) {
                    if (r && r.success && r.url) { location.href = r.url; return; }
                    slState.busy = false; slState.ok = false; slState.msg = 'الربط بزر Streamlabs مو متاح الحين — استخدم لصق الرمز تحت'; slRepaint();
                }).catch(function () { slState.busy = false; slState.ok = false; slState.msg = 'تعذّر الوصول للسيرفر'; slRepaint(); });
            });
            ob.disabled = slState.busy;
            ob.style.width = '100%';
            c.appendChild(ob);
            c.appendChild(el('div', 'ob-hint', 'تسجّل دخول بـStreamlabs وتوافق، وترجع هنا متصل. أو الصق الرمز يدوياً:'));
        }
        if (st === 'none' || st === 'invalid_token') {
            var steps = el('ol', 'ob-steps');
            ['افتح streamlabs.com وسجّل دخول', 'Settings ← API Settings ← تبويب API Tokens', 'انسخ «Your Socket API Token»', 'الصقه هنا واضغط «ربط»'].forEach(function (t) { steps.appendChild(el('li', null, t)); });
            c.appendChild(steps);
            var inp = document.createElement('input');
            inp.className = 'ob-input';
            inp.dir = 'ltr';
            inp.placeholder = 'Socket API Token';
            inp.autocomplete = 'off';
            inp.spellcheck = false;
            c.appendChild(row('الرمز', inp, true));
            var a = el('div', 'ob-actions');
            var b = button(slState.busy ? 'يتأكد من الرمز…' : 'ربط', 'ob-btn primary', function () {
                if (!inp.value.trim()) { slState.ok = false; slState.msg = 'الصق الرمز أول'; slRepaint(); return; }
                slCall('/api/streamlabs/link', { token: inp.value.trim() }, 'انربط ✓ — الدونيشن بيوصل لشاشاتك');
            });
            b.disabled = slState.busy;
            a.appendChild(b);
            c.appendChild(a);
        } else {
            c.appendChild(row('تصفير تلقائي مع كل بث', toggle(d.autoReset, function (on) { slCall('/api/streamlabs/settings', { autoReset: on }); }), false, 'التوب والهدف يبدون من الصفر مع كل بث جديد'));
            var since = d.counterFrom ? new Date(d.counterFrom).toLocaleString('ar', { dateStyle: 'medium', timeStyle: 'short' }) : '';
            var a2 = el('div', 'ob-actions');
            a2.appendChild(button('تصفير عدّاد الدونيشن', 'ob-btn ghost', function () { if (confirm('التوب والهدف والإحصائيات للدونيشن بيبدون من الصفر. السجل يبقى. تكمل؟')) slCall('/api/streamlabs/reset', {}, 'تصفّر العدّاد ✓'); }));
            a2.appendChild(button('فصل Streamlabs', 'ob-btn danger', function () { if (confirm('يوقف وصول الدونيشن لـVeyro. تكمل؟')) slCall('/api/streamlabs/unlink', {}, 'انفصل'); }));
            c.appendChild(a2);
            if (since) c.appendChild(el('div', 'ob-hint', 'العدّاد يحسب من: ' + since));
        }
        if (slState.msg) c.appendChild(el('div', slState.ok ? 'ob-hint vy-sl-ok' : 'ob-warn', slState.msg));
        if (d.linked) {
            c.appendChild(el('div', 'ob-gtitle', 'آخر الدونيشن'));
            if (!slState.list.length) c.appendChild(el('div', 'ob-hint', 'ما وصل شي للحين — جرّب «Test Donation» من Streamlabs.'));
            var lst = el('div', 'vy-sl-list');
            slState.list.forEach(function (x) {
                var r0 = el('div', 'vy-sl-row');
                r0.appendChild(el('b', null, x.name));
                r0.appendChild(el('span', 'amt', fmtUsd(x.amount, x.currency)));
                var tag = x.isTest ? 'تجربة' : String(x.currency).toUpperCase() !== 'USD' ? 'عملة مختلفة — ما تنحسب' : '';
                if (tag) r0.appendChild(el('small', 'tag', tag));
                r0.appendChild(el('small', 'when', new Date(x.at).toLocaleString('ar', { dateStyle: 'short', timeStyle: 'short' })));
                lst.appendChild(r0);
            });
            c.appendChild(lst);
        }
    }

    // رجوع من صفحة موافقة Streamlabs (OAuth): veyro/index.html?sl=<نتيجة>#tools/donations
    (function slOAuthReturn() {
        var q = new URLSearchParams(location.search);
        var r = q.get('sl');
        if (!r) return;
        q.delete('sl');
        try { history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q.toString() : '') + location.hash); } catch (e) { /* ignore */ }
        var M = { ok: 'انربط Streamlabs ✓ — الدونيشن بيوصل لشاشاتك', cancelled: 'ألغيت الربط من Streamlabs', expired: 'انتهت مهلة الربط — جرّب مرة ثانية', invalid_token: 'Streamlabs رفض الرمز — جرّب مرة ثانية', timeout: 'ما رد Streamlabs — جرّب بعد شوي', failed: 'ما قدرنا نكمل الربط — جرّب مرة ثانية أو الصق الرمز يدوياً' };
        slState.ok = r === 'ok';
        slState.msg = M[r] || M.failed;
        setTimeout(function () { toast(slState.msg); }, 800);
    }());

    /** اختيار أيقونة: «الأصلي» (بدون قيمة)، و«بدون» لو allowNone، والباقي O.LD_ICONS. */
    function iconPick(it, box, key, label, sub, allowNone) {
        var g = el('div', 'ob-igrid sm');
        var opts0 = [''].concat(allowNone ? ['none'] : [], key === 'markIcon' ? O.LD_ICONS.filter(function (k) { return k !== 'dollar'; }) : O.LD_ICONS);
        opts0.forEach(function (k) {
            var b = button(k === '' ? 'الأصلي' : k === 'none' ? 'بدون' : '', 'ob-ibtn' + ((it[key] || '') === k ? ' on' : '') + (k === '' || k === 'none' ? ' txt' : ''), function () {
                if (k) update(it, key, k, true);
                else { delete it[key]; update(it, key, undefined, true); }
            });
            if (k && k !== 'none') {
                b.innerHTML = k === 'dollar' ? svg(ic('dollar')) : svg(O.ICON_SET[k].p);
                b.title = k === 'dollar' ? 'دولار' : O.ICON_SET[k].label;
                b.setAttribute('aria-label', b.title);
            }
            g.appendChild(b);
        });
        box.appendChild(row(label, g, true, sub));
    }
    /** اختيار خط (يفتح عند الضغط عشان اللوحة ما تطول). */
    var ldFontOpen = null;
    function fontPick(it, box, key, label) {
        var curF = it[key] ? O.fontOf(it[key]) : null;
        var w = el('div', 'ob-sw');
        var tb = button(curF ? curF.label : 'الأصلي', 'ob-pill' + (ldFontOpen === key ? ' on' : ''), function () { ldFontOpen = ldFontOpen === key ? null : key; renderPanel(); });
        if (curF) { O.loadFont(curF); tb.style.fontFamily = O.fontStack(curF); }
        w.appendChild(tb);
        if (it[key]) w.appendChild(button('الأصلي', 'ob-pill', function () { delete it[key]; update(it, key, undefined, true); }));
        box.appendChild(row(label, w, true));
        if (ldFontOpen !== key) return;
        var g = el('div', 'ob-fgrid');
        O.FONTS.forEach(function (f) {
            O.loadFont(f);
            var b = button('', 'ob-fbtn' + (it[key] && f.key === O.fontOf(it[key]).key ? ' on' : ''), function () { ldFontOpen = null; update(it, key, f.key, true); });
            var sample = el('span', null, key === 'amtFont' ? '$25' : 'حياكم');
            sample.style.fontFamily = O.fontStack(f);
            sample.style.fontWeight = String(f.b);
            b.appendChild(sample);
            b.appendChild(el('span', null, f.label));
            g.appendChild(b);
        });
        box.appendChild(g);
    }
    /** الأيقونات والخطوط (لكل تصاميم «آخر داعم»). */
    function ldStyleRows(it, box, des) {
        iconPick(it, box, 'ldIcon', 'أيقونة المبلغ', des === 'card' ? 'الأصلي = عملة دولار' : 'الأصلي = بدون', true);
        if (des !== 'card') iconPick(it, box, 'markIcon', des === 'line' ? 'النجمة اللي تمشي' : des === 'split' ? 'النقطة' : 'الفاصل', 'الأصلي = الشكل الافتراضي', false);
        optColor(it, box, 'iconColor', 'لون الأيقونة', 'أيقونة المبلغ (عملة الدولار لونها ثابت)');
        fontPick(it, box, 'font', 'خط الاسم');
        fontPick(it, box, 'amtFont', 'خط المبلغ');
    }

    function lastDonationProps(it, root) {
        var box = group(root, 'التصميم والمحتوى');
        var des = ['line', 'split', 'wave', 'flutter'].indexOf(it.design) !== -1 ? it.design : 'card';
        box.appendChild(row('التصميم', pills([{ label: 'بطاقة', value: 'card' }, { label: 'خط متوهّج', value: 'line' }, { label: 'كبسولة مقسومة', value: 'split' }, { label: 'شريط الموج', value: 'wave' }, { label: 'شريط الفراشات', value: 'flutter' }], des, function (v) {
            update(it, 'design', v, true);
        }), true));
        if (des === 'wave' || des === 'flutter') box.appendChild(row('حركة النص', pills([{ label: 'ثابت', value: 'static' }, { label: 'شريط', value: 'marquee' }, { label: 'تبديل', value: 'swap' }, { label: 'كتابة', value: 'type' }], it.motion || 'static', function (v) {
            update(it, 'motion', v, true);
        }), true, 'شريط = يمشي، تبديل = الاسم ثم المبلغ، كتابة = ينكتب وينمسح'));
        if (des !== 'card') {
            // التصاميم البسيطة: الاسم والمبلغ بس، وكل ألوانها تتغيّر
            box = group(root, 'الألوان');
            optColor(it, box, 'nameColor', 'لون الاسم');
            optColor(it, box, 'amtColor', 'لون المبلغ');
            if (des === 'wave' || des === 'flutter') {
                if (des === 'flutter') optColor(it, box, 'accent1', 'لون الفراشات', 'الافتراضي بنفسجي فاتح');
                else optColor(it, box, 'accent1', 'لون الموج', 'الافتراضي بنفسجي');
                optColor(it, box, 'accent2', 'لون التوهّج', 'الضوء فوق وتحت الشريط');
                optColor(it, box, 'boxColor', 'خلفية الشريط', 'الافتراضي أسود');
            } else if (des === 'line') {
                optColor(it, box, 'accent1', 'لون الخط (البداية)', 'الافتراضي وردي');
                optColor(it, box, 'accent2', 'لون الخط (النهاية)', 'الافتراضي بنفسجي');
                optColor(it, box, 'dotColor', 'لون النجمة', 'اللي تمشي على الخط');
            } else {
                optColor(it, box, 'accent1', 'خلفية المبلغ', 'الافتراضي بنفسجي');
                optColor(it, box, 'boxColor', 'خلفية الاسم', 'الافتراضي غامق');
                optColor(it, box, 'dotColor', 'لون النقطة', 'اللي تومض جنب المبلغ');
            }
            ldStyleRows(it, group(root, 'الأيقونات والخطوط'), des);
            group(root, 'الحجم').appendChild(row('الحجم', slider(1, 8, 0.1, it.size, function (v) { update(it, 'size', v); })));
            root.appendChild(tabbed(streamlabsCard(), 'المحتوى'));
            return;
        }
        box.appendChild(row('العنوان', textInput(it.title, 40, function (v) { update(it, 'title', v); }), false, 'اختياري — فاضي = بدون عنوان'));
        box.appendChild(row('رسالة الداعم', toggle(it.showMessage, function (on) { update(it, 'showMessage', on); }), false, 'الرسالة اللي يكتبها الداعم تطلع على البث — مقفلة افتراضياً'));
        box = group(root, 'الألوان');
        optColor(it, box, 'nameColor', 'لون الاسم');
        optColor(it, box, 'amtColor', 'لون المبلغ', 'الأصلي = نفس «اللون» تحت');
        optColor(it, box, 'boxColor', 'خلفية البطاقة', 'الأصلي = غامق');
        ldStyleRows(it, group(root, 'الأيقونات والخطوط'), 'card');
        sizeColor(it, group(root, 'الحجم واللون'), 1, 8);
        root.appendChild(tabbed(streamlabsCard(), 'المحتوى'));
    }

    /* ---------------- أدوات الصوت: القارئ الصوتي ومشغّل الأغاني ---------------- */

    /** «جرّب»/«تخطي»/«إيقاف» يوصل لرابط الشاشة (المحرر صامت). */
    function tryAudio(it, type, okMsg) {
        if (!cur) return;
        if (save.pending) flush();
        api('POST', '/api/screens/test-alert', { id: cur.id, itemId: it.id, type: type }).then(function (d) {
            if (!d || !d.success) { toast('ما وصلت لشاشة البث — حدّث الصفحة وجرّب'); return; }
            var m = liveMsg();
            toast(m.state === 'ok' ? okMsg : m.tip);
        }).catch(function () { toast('ما وصلت لشاشة البث — تأكد من الاتصال'); });
    }

    function enabledRow(it, box, label) {
        box.appendChild(row(label, toggle(it.enabled !== false, function (on) { update(it, 'enabled', on, true); })));
    }

    function volumeRow(it, box, def) {
        var v = it.volume == null ? def : Number(it.volume);
        box.appendChild(row('مستوى الصوت', slider(0, 1, 0.05, v, function (x) { update(it, 'volume', x); })));
    }

    /* ---------------- القارئ الصوتي: صفحة إعدادات بكامل الشاشة ----------------
     * القارئ ما له شكل على شاشة البث: الضغط عليه بقسم «الصوت» (أو من الطبقات) يفتح كل
     * إعداداته بكامل الشاشة، وأول مرة ينضاف للشاشة لحاله (مخفي — بس عشان السيرفر يرسل الشات).
     * ثلاث أعمدة: نوع التعليقات والقالب | الأدوار والمحظورين | إعدادات الصوت. */

    var TTS_ROLE_OPTS = [
        { key: 'all', label: 'جميع المستخدمين', icon: '<path d="M12 12a4 4 0 100-8 4 4 0 000 8zm0 2c-4 0-8 2-8 5v1h16v-1c0-3-4-5-8-5z"/>' },
        { key: 'followers', label: 'المتابعين فقط', icon: '<path d="M12 21l-1.4-1.3C5.4 15 2 12 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.5-3.4 6.5-8.6 11.2z"/>' },
        { key: 'subs', label: 'مشتركين السوبر فان', icon: '<path d="M12 2l2.9 6.9 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 21.2l1.6-7L2 9.5l7.1-.6z"/>' },
        { key: 'mods', label: 'المشرفين فقط', icon: '<path d="M12 2l8 3v6c0 5-3.5 9.7-8 11-4.5-1.3-8-6-8-11V5z"/>' },
        { key: 'team', label: 'Team Level (مستوى الفريق)', icon: '<path d="M7 4h10v3a5 5 0 01-4 4.9V15h3v2H8v-2h3v-3.1A5 5 0 017 7zM4 5h2v2a2 2 0 01-2-2zm14 0h2a2 2 0 01-2 2zM6 19h12v2H6z"/>' },
        { key: 'top3', label: 'أفضل 3 بالبث', sub: 'أكثر 3 دعموك بالهدايا بهالبث', icon: '<path d="M3 5h5v14H3zm6.5 3h5v11h-5zM16 11h5v8h-5z"/>' },
        { key: 'ranks', label: 'ترتيبات المشاهدين', sub: 'توب 3 بقائمة تيك توك الرسمية', icon: '<path d="M4 19h16v2H4zM6 10h3v7H6zm4.5-4h3v11h-3zM15 13h3v4h-3z"/>' },
        { key: 'list', label: 'مستخدمون محددون', sub: 'حسب اليوزرنيم', icon: '<path d="M10 12a4 4 0 100-8 4 4 0 000 8zm0 2c-4 0-8 2-8 5v1h11.5a6 6 0 01-.5-2.4c0-1.4.5-2.6 1.2-3.6-1.3-.6-2.7-1-4.2-1zm8 0v3h-3v2h3v3h2v-3h3v-2h-3v-3z"/>' }
    ];
    var TTS_MODES = [
        { key: 'any', label: 'أي تعليق', mark: '<path d="M12 2a10 10 0 100 20 10 10 0 000-20zm6.9 6h-3a15 15 0 00-1.3-4A8 8 0 0118.9 8zM12 4c.8 1.2 1.5 2.5 1.9 4h-3.8c.4-1.5 1.1-2.8 1.9-4zM4.3 14a8 8 0 010-4h3.4a16 16 0 000 4zm.8 2h3a15 15 0 001.3 4A8 8 0 015.1 16zm3-8h-3a8 8 0 014.3-4A15 15 0 008.1 8zM12 20c-.8-1.2-1.5-2.5-1.9-4h3.8c-.4 1.5-1.1 2.8-1.9 4zm2.3-6H9.7a14 14 0 010-4h4.6a14 14 0 010 4zm.3 6a15 15 0 001.3-4h3a8 8 0 01-4.3 4zm1.7-6a16 16 0 000-4h3.4a8 8 0 010 4z"/>' },
        { key: 'dot', label: 'التعليقات التي تبدأ بنقطة (.)', txt: '.' },
        { key: 'slash', label: 'التعليقات التي تبدأ بـ (/)', txt: '/' },
        { key: 'custom', label: 'أمر مخصص', mark: '<path d="M19.4 13a7.5 7.5 0 000-2l2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 00-1.7-1L15 3h-4l-.4 2.8a7.6 7.6 0 00-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 000 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1L11 21h4l.4-2.8c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 110-7 3.5 3.5 0 010 7z"/>' }
    ];

    var ttsUi = { root: null, body: null, key: null, voices: null, loading: false, audio: null, playing: false };

    function ttsItem() { return cur ? S().items.filter(function (x) { return x.type === 'tts'; })[0] || null : null; }

    /** يفتح إعدادات القارئ بكامل الشاشة — وينضاف للشاشة لو مو موجود. */
    function openTts() {
        if (!cur) return;
        var it = ttsItem();
        if (!it) {
            it = makeItem({ type: 'tts' });
            it.pos[curKey()] = { x: 0.5, y: 0.5 };
            S().items.push(it);
            commit();
            renderRail();
            renderCanvas();
            toast('انضاف القارئ الصوتي لهالشاشة ✓');
        }
        if (selectedId) { selectedId = null; renderCanvas(); }
        loadTtsVoices();
        if (!ttsUi.root) buildTtsShell();
        ttsUi.root.hidden = false;
        document.body.classList.add('vt-open');
        renderTts();
        setTimeout(function () { var b = ttsUi.root && ttsUi.root.querySelector('.vt-back'); if (b) b.focus(); }, 30);
    }

    function closeTts() {
        if (!ttsUi.root) return;
        ttsUi.root.hidden = true;
        document.body.classList.remove('vt-open');
        if (ttsUi.audio) { try { ttsUi.audio.pause(); } catch (e) { /* ignore */ } }
        renderPanel();
    }

    function loadTtsVoices() {
        if (ttsUi.loading) return;
        ttsUi.loading = true;
        api('GET', '/api/screens/audio-key').then(function (d) {
            ttsUi.loading = false;
            ttsUi.voices = (d && d.voices) || { google: true, eleven: false, ownEleven: false };
            if (ttsUi.root && !ttsUi.root.hidden) renderTts();
        }).catch(function () { ttsUi.loading = false; });
    }

    function buildTtsShell() {
        var root = el('div', 'vt-full');
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'true');
        root.setAttribute('aria-label', 'إعدادات القارئ الصوتي');
        root.hidden = true;
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape' || root.hidden || /^(SELECT)$/.test((e.target && e.target.tagName) || '')) return;
            e.stopPropagation();
            closeTts();
        });
        var body = el('div', 'vt-body');
        root.appendChild(el('header', 'vt-head'));
        root.appendChild(body);
        document.body.appendChild(root);
        ttsUi.root = root;
        ttsUi.body = body;
    }

    /** يحفظ خاصية بالقارئ؛ again = يعيد رسم الصفحة (للأزرار، مو للكتابة). */
    function tset(k, v, again) {
        var it = ttsItem();
        if (!it) return;
        it[k] = v;
        commit();
        if (again) renderTts();
    }

    function vtSvg(p) { var i = el('i', 'vt-ic'); i.innerHTML = svg(p); return i; }

    function vtCol(title, iconPath) {
        var c = el('section', 'vt-col');
        var h = el('h2', 'vt-ct');
        h.appendChild(vtSvg(iconPath));
        h.appendChild(el('span', null, title));
        c.appendChild(h);
        return c;
    }

    /** خانة اختيار بشكل كرت: العنوان يمين والمربع يسار. */
    function vtCheck(label, on, onChange, iconPath, sub) {
        var b = button('', 'vt-chk' + (on ? ' on' : ''), function () { onChange(!on); });
        b.setAttribute('role', 'checkbox');
        b.setAttribute('aria-checked', String(!!on));
        var l = el('span', 'vt-lb');
        if (iconPath) l.appendChild(vtSvg(iconPath));
        var tx = el('span', 'vt-tx', label);
        if (sub) tx.appendChild(el('small', null, sub));
        l.appendChild(tx);
        b.appendChild(l);
        var box = el('span', 'vt-box');
        box.innerHTML = svg(UI.check);
        b.appendChild(box);
        return b;
    }

    function vtSlider(label, min, max, step, value, hint, fmt, onInput) {
        var w = el('div', 'vt-sl');
        var h = el('div', 'vt-slh');
        var val = el('b', null, fmt(value));
        h.appendChild(el('span', null, label));
        h.appendChild(val);
        w.appendChild(h);
        var s = document.createElement('input');
        s.type = 'range'; s.className = 'vt-range';
        s.min = min; s.max = max; s.step = step; s.value = value;
        s.setAttribute('aria-label', label);
        s.addEventListener('input', function () { val.textContent = fmt(Number(s.value)); onInput(Number(s.value)); });
        w.appendChild(s);
        if (hint) w.appendChild(el('small', 'vt-hint', hint));
        return w;
    }

    function vtSelect(options, current, onPick, label) {
        var sel = document.createElement('select');
        sel.className = 'ob-input vt-sel';
        sel.setAttribute('aria-label', label);
        options.forEach(function (o) {
            var op = document.createElement('option');
            op.value = o.value; op.textContent = o.label;
            if (o.value === current) op.selected = true;
            sel.appendChild(op);
        });
        sel.addEventListener('change', function () { onPick(sel.value); });
        return sel;
    }

    function renderTts() {
        var it = ttsItem();
        if (!ttsUi.root) return;
        if (!it) { closeTts(); return; }
        var scrolls = Array.prototype.map.call(ttsUi.body.querySelectorAll('.vt-col'), function (c) { return c.scrollTop; });
        var bodyScroll = ttsUi.body.scrollTop;
        ttsHead(it);
        ttsUi.body.textContent = '';
        ttsUi.body.appendChild(ttsCommentsCol(it));
        ttsUi.body.appendChild(ttsRolesCol(it));
        ttsUi.body.appendChild(ttsVoiceCol(it));
        Array.prototype.forEach.call(ttsUi.body.querySelectorAll('.vt-col'), function (c, i) { if (scrolls[i]) c.scrollTop = scrolls[i]; });
        ttsUi.body.scrollTop = bodyScroll;
    }

    function ttsHead(it) {
        var h = ttsUi.root.querySelector('.vt-head');
        h.textContent = '';
        var back = button('', 'vt-back', closeTts);
        back.innerHTML = svg('<path d="M8.6 16.6L13.2 12 8.6 7.4 10 6l6 6-6 6z"/>');
        back.appendChild(el('span', null, 'رجوع'));
        h.appendChild(back);
        var t = el('div', 'vt-title');
        t.appendChild(vtSvg(ic('speaker')));
        var tt = el('div');
        tt.appendChild(el('h1', null, 'القارئ الصوتي'));
        tt.appendChild(el('small', null, 'يقرأ تعليقات الشات بصوت على رابط الشاشة (OBS / TikTok LIVE Studio) — ما يطلع له شي على الشاشة.'));
        t.appendChild(tt);
        h.appendChild(t);
        var acts = el('div', 'vt-hacts');
        var on = el('label', 'vt-on');
        on.appendChild(el('span', null, it.enabled === false ? 'موقف' : 'شغّال'));
        on.appendChild(toggle(it.enabled !== false, function (v) { tset('enabled', v, true); }));
        acts.appendChild(on);
        acts.appendChild(button('جرّب على شاشة البث', 'ob-btn primary', function () { tryAudio(it, 'tts', 'التجربة بتنقرى بشاشة البث بعد ثواني…'); }));
        acts.appendChild(button('حذف القارئ', 'ob-btn danger', function () {
            if (!window.confirm('تحذف القارئ الصوتي من هالشاشة؟')) return;
            removeItem(it);
            closeTts();
        }));
        h.appendChild(acts);
    }

    /* العمود الأول: نوع التعليقات + خيارات القراءة + قالب الرسالة */
    function ttsCommentsCol(it) {
        var c = vtCol('نوع التعليقات المسموح بها', '<path d="M3 4h18l-7 8.5V19l-4 2v-8.5z"/>');
        var mode = it.mode || 'any';
        var rg = el('div', 'vt-radios');
        rg.setAttribute('role', 'radiogroup');
        TTS_MODES.forEach(function (m) {
            var b = button('', 'vt-radio' + (m.key === mode ? ' on' : ''), function () { tset('mode', m.key, true); });
            b.setAttribute('role', 'radio');
            b.setAttribute('aria-checked', String(m.key === mode));
            var l = el('span', 'vt-lb');
            if (m.mark) l.appendChild(vtSvg(m.mark)); else l.appendChild(el('i', 'vt-ic vt-mk', m.txt));
            l.appendChild(el('span', 'vt-tx', m.label));
            b.appendChild(l);
            b.appendChild(el('span', 'vt-dot'));
            rg.appendChild(b);
        });
        c.appendChild(rg);
        if (mode === 'custom') {
            var pi = textInput(it.prefix || '', 12, function (v) { tset('prefix', v.trim()); });
            pi.placeholder = 'مثال: #قول';
            pi.setAttribute('aria-label', 'بداية الأمر المخصص');
            var pr = el('div', 'vt-field');
            pr.appendChild(el('span', 'vt-fl', 'التعليق لازم يبدأ بـ'));
            pr.appendChild(pi);
            c.appendChild(pr);
        }
        c.appendChild(el('div', 'vt-sep'));
        c.appendChild(vtCheck('تخطي الإيموجي (يقرأ النص فقط)', it.skipEmoji !== false, function (v) { tset('skipEmoji', v, true); }, '<path d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 18a8 8 0 110-16 8 8 0 010 16zm-3.5-9a1.5 1.5 0 100-3 1.5 1.5 0 000 3zm7 0a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM12 17.5c2.3 0 4.3-1.4 5-3.5H7c.7 2.1 2.7 3.5 5 3.5z"/>'));
        c.appendChild(vtCheck('قراءة التعليقات التي تبدأ بـ @', !!it.readMentions, function (v) { tset('readMentions', v, true); }, '<path d="M12 2a10 10 0 104.5 18.9l-.9-1.8A8 8 0 1120 12v1a2 2 0 01-4 0V8h-2v.5A5 5 0 1015 16a4 4 0 007-3v-1A10 10 0 0012 2zm0 13a3 3 0 110-6 3 3 0 010 6z"/>'));
        c.appendChild(vtCheck('قراءة الأرقام', it.readNumbers !== false, function (v) { tset('readNumbers', v, true); }, '<path d="M9.4 3l-.7 4H5v2h3.4l-.7 6H4v2h3.5l-.6 4h2l.6-4h5.9l-.6 4h2l.6-4H21v-2h-3.4l.7-6H22V7h-3.5l.6-4h-2l-.6 4h-5.9l.6-4zm1 6h5.9l-.7 6H9.7z"/>'));
        if ((it.mode || 'any') === 'any') c.appendChild(vtCheck('تجاهل الأوامر (!)', it.skipCommands !== false, function (v) { tset('skipCommands', v, true); }, '<path d="M11 3h2v12h-2zm0 15h2v3h-2z"/>', 'مثل أوامر مشغّل الأغاني «!تشغيل»'));
        c.appendChild(vtCheck('تجاهل الروابط', it.skipLinks !== false, function (v) { tset('skipLinks', v, true); }, UI.link));

        // قالب الرسالة
        var th = el('h3', 'vt-st');
        th.appendChild(vtSvg('<path d="M4 4h16v2H4zm0 4h10v2H4zm0 4h16v2H4zm0 4h10v2H4z"/>'));
        th.appendChild(el('span', null, 'قالب الرسالة'));
        c.appendChild(th);
        var tpl = it.template != null ? String(it.template) : (it.readName === false ? '{comment}' : '{nickname} يقول {comment}');
        var ta = textInput(tpl, 120, function (v) { tset('template', v); paintChips(); }, true);
        ta.className += ' vt-tpl';
        ta.setAttribute('aria-label', 'قالب الرسالة');
        c.appendChild(ta);
        var chips = el('div', 'vt-chips');
        var VARS = [['{comment}', 'التعليق'], ['{username}', 'اليوزر'], ['{nickname}', 'الاسم']];
        function paintChips() {
            Array.prototype.forEach.call(chips.children, function (b) { b.classList.toggle('on', ta.value.indexOf(b.getAttribute('data-v')) !== -1); });
        }
        VARS.forEach(function (v) {
            var b = button(v[0], 'vt-chip', function () {
                var cur = ta.value;
                if (cur.indexOf(v[0]) !== -1) cur = cur.split(v[0]).join('');
                else cur = (cur.replace(/\s+$/, '') + ' ' + v[0]).trim();
                ta.value = cur.replace(/\s{2,}/g, ' ').trim();
                tset('template', ta.value);
                paintChips();
            });
            b.setAttribute('data-v', v[0]);
            b.title = v[1];
            chips.appendChild(b);
        });
        paintChips();
        c.appendChild(chips);
        c.appendChild(el('small', 'vt-hint', 'اضغط الزر لإضافة المتغير أو إزالته من القالب. مثال: {nickname} يقول {comment}'));
        var sample = el('div', 'vt-sample');
        sample.appendChild(el('span', null, 'كذا بينقرى: '));
        var sb = el('b', null, O.ttsCompose(Object.assign({}, it, { template: tpl }), { user: 'أبو فهد', uid: 'abufahad' }, 'السلام عليكم') || '');
        sample.appendChild(sb);
        ta.addEventListener('input', function () { sb.textContent = O.ttsCompose(Object.assign({}, it, { template: ta.value }), { user: 'أبو فهد', uid: 'abufahad' }, 'السلام عليكم') || ''; });
        c.appendChild(sample);

        // طول الرسالة والكلمات الممنوعة
        var lh = el('h3', 'vt-st');
        lh.appendChild(vtSvg('<path d="M3 6h18v2H3zm0 5h12v2H3zm0 5h18v2H3z"/>'));
        lh.appendChild(el('span', null, 'فلترة إضافية'));
        c.appendChild(lh);
        var lens = el('div', 'vt-two');
        var mn = el('div', 'vt-field');
        mn.appendChild(el('span', 'vt-fl', 'أقل طول'));
        mn.appendChild(numInput(it.minLen || 2, 1, 50, '2', function (n) { tset('minLen', n || 2); }));
        var mx = el('div', 'vt-field');
        mx.appendChild(el('span', 'vt-fl', 'أقصى طول'));
        mx.appendChild(numInput(it.maxLen || 200, 10, 200, '200', function (n) { tset('maxLen', n || 200); }));
        lens.appendChild(mn); lens.appendChild(mx);
        c.appendChild(lens);
        var banned = Array.isArray(it.banned) ? it.banned.join('، ') : String(it.banned || '');
        var bw = el('div', 'vt-field col');
        bw.appendChild(el('span', 'vt-fl', 'كلمات ممنوعة — افصل بينها بفاصلة'));
        bw.appendChild(textInput(banned, 600, function (v) {
            tset('banned', v.split(/[,،\n]/).map(function (w) { return w.trim(); }).filter(Boolean).slice(0, 60));
        }, true));
        c.appendChild(bw);
        return c;
    }

    /* العمود الثاني: الأدوار المسموح لها + المحظورون */
    function ttsRolesCol(it) {
        var c = vtCol('الأدوار المسموح لها', '<path d="M9 12a4 4 0 100-8 4 4 0 000 8zm0 2c-4 0-7 2-7 4.5V20h14v-1.5C16 16 13 14 9 14zm7-2a3 3 0 100-6 3 3 0 000 6zm1.5 2c1.9.6 4.5 1.9 4.5 4.5V20h-4v-1.5c0-1.7-.7-3.2-2-4.4z"/>');
        var roles = (Array.isArray(it.roles) && it.roles.length) ? it.roles.slice() : ['all'];
        TTS_ROLE_OPTS.forEach(function (r) {
            var on = roles.indexOf(r.key) !== -1;
            c.appendChild(vtCheck(r.label, on, function (v) {
                var next = roles.filter(function (x) { return x !== r.key; });
                if (r.key === 'all') next = v ? ['all'] : next;
                else {
                    next = next.filter(function (x) { return x !== 'all'; });
                    if (v) next.push(r.key);
                }
                if (!next.length) next = ['all'];
                tset('roles', next, true);
            }, r.icon, r.sub));
            if (on && r.key === 'team') {
                var f = el('div', 'vt-field sub');
                f.appendChild(el('span', 'vt-fl', 'أقل مستوى بالفريق'));
                f.appendChild(numInput(it.teamMin || 1, 1, 50, '1', function (n) { tset('teamMin', n || 1); }));
                c.appendChild(f);
            }
            if (on && r.key === 'list') {
                var al = textInput(it.allow || '', 600, function (v) { tset('allow', v); }, true);
                al.dir = 'ltr';
                al.placeholder = 'sara.tt, @omar_1';
                al.setAttribute('aria-label', 'يوزرات المستخدمين المحددين');
                var lf = el('div', 'vt-field col sub');
                lf.appendChild(el('span', 'vt-fl', 'يوزرات تيك توك — افصل بينها بفاصلة أو سطر'));
                lf.appendChild(al);
                c.appendChild(lf);
            }
        });
        c.appendChild(el('small', 'vt-hint', 'أكثر من دور = يكفي واحد منها. وأنت (صاحب البث) ينقرى تعليقك دائماً.'));

        // المحظورون من القراءة
        var bh = el('h3', 'vt-st bad');
        bh.appendChild(vtSvg('<path d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 2a8 8 0 016.3 12.9L7.1 5.7A8 8 0 0112 4zm0 16a8 8 0 01-6.3-12.9l11.2 11.2A8 8 0 0112 20z"/>'));
        bh.appendChild(el('span', null, 'محظورون من القراءة'));
        c.appendChild(bh);
        c.appendChild(el('small', 'vt-hint', 'تعليقات هؤلاء لن تُقرأ صوتياً إطلاقاً مهما كان دورهم.'));
        var blocked = Array.isArray(it.blocked) ? it.blocked.slice() : [];
        var add = el('form', 'vt-ban');
        var bi = document.createElement('input');
        bi.type = 'text'; bi.className = 'ob-input'; bi.dir = 'ltr'; bi.maxLength = 40;
        bi.placeholder = 'user123';
        bi.setAttribute('aria-label', 'يوزر للحظر');
        add.appendChild(bi);
        var bb = button('حظر', 'ob-btn vt-banb', function () {});
        bb.type = 'submit';
        add.appendChild(bb);
        add.addEventListener('submit', function (e) {
            e.preventDefault();
            var u = bi.value.trim().replace(/^@+/, '').toLowerCase();
            if (!/^[a-z0-9._]{2,24}$/.test(u)) { toast('اكتب يوزر تيك توك صحيح'); return; }
            if (blocked.indexOf(u) === -1) blocked.push(u);
            tset('blocked', blocked.slice(0, 300), true);
            setTimeout(function () { var x = ttsUi.body.querySelector('.vt-ban .ob-input'); if (x) x.focus(); }, 0);
        });
        c.appendChild(add);
        if (blocked.length) {
            var list = el('div', 'vt-banned');
            blocked.forEach(function (u) {
                var chip = el('span', 'vt-bchip');
                chip.appendChild(el('span', null, '@' + u));
                var x = button('×', 'vt-bx', function () { tset('blocked', blocked.filter(function (y) { return y !== u; }), true); });
                x.setAttribute('aria-label', 'فك الحظر عن ' + u);
                chip.appendChild(x);
                list.appendChild(chip);
            });
            c.appendChild(list);
        }
        return c;
    }

    /** «اختبار الصوت»: يشغّل الصوت هنا بالمحرر (POST /api/screens/tts-preview). */
    function previewVoice(it, btn) {
        if (ttsUi.playing) return;
        // أصوات فيرو المدمجة (Piper): تتولّد هنا بجهازك — أول مرة للصوت تحميل (النسبة على الزر)
        if (O.ttsVoiceType(it).piper) {
            var P = window.AGPPiperTTS;
            if (!P) { toast('محرّك الأصوات ما انحمّل — حدّث الصفحة'); return; }
            var ptxt = O.ttsCompose(it, { user: 'أبو فهد', uid: 'abufahad' }, 'هلا والله، كيف الحال؟ هذا صوتي بالقارئ') || 'هلا والله';
            ttsUi.playing = true; btn.disabled = true; btn.lastChild.textContent = 'يجهّز…';
            var off = false;
            P.onStatus(function (st) { if (!off && ttsUi.playing && st.state === 'loading') btn.lastChild.textContent = st.text; });
            var pfin = function (ok) { off = true; ttsUi.playing = false; btn.disabled = false; btn.lastChild.textContent = 'اختبار الصوت'; if (ok === false) toast('ما قدرنا نشغّل الصوت — تأكد من الاتصال وجرّب مرة ثانية'); };
            P.speak(ptxt, O.ttsMainVoice(it), { rate: it.rate, volume: it.volume == null ? 0.9 : Number(it.volume) }).then(function () { pfin(); }, function () { pfin(false); });
            return;
        }
        // صوت المتصفح: يتكلم هنا على طول بنفس صوت جهازك (بدون سيرفر)
        if (O.ttsVoiceType(it).browser) {
            var txt = O.ttsCompose(it, { user: 'أبو فهد', uid: 'abufahad' }, 'هلا والله، كيف الحال؟ هذا صوتي بالقارئ') || 'هلا والله';
            var u = O.speakPreview && O.speakPreview(it, txt);
            if (!u) { toast('متصفحك ما يدعم القراءة بالصوت — افتح فيرو بـMicrosoft Edge أو Chrome'); return; }
            ttsUi.playing = true; btn.disabled = true; btn.lastChild.textContent = 'يتكلم…';
            var fin = function () { ttsUi.playing = false; btn.disabled = false; btn.lastChild.textContent = 'اختبار الصوت'; };
            u.onend = u.onerror = fin;
            setTimeout(fin, 20000);
            return;
        }
        var p = O.ttsParams(it, O.ttsMainVoice(it));
        p.t = O.ttsCompose(it, { user: 'أبو فهد', uid: 'abufahad' }, 'هلا والله، كيف الحال؟ هذا صوتي بالقارئ') || 'هلا والله';
        ttsUi.playing = true;
        btn.disabled = true;
        btn.lastChild.textContent = 'يجهّز…';
        function reset() { ttsUi.playing = false; btn.disabled = false; btn.lastChild.textContent = 'اختبار الصوت'; }
        fetch(apiBase() + '/api/screens/tts-preview', {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + token(), 'Content-Type': 'application/json' },
            body: JSON.stringify(p)
        }).then(function (res) {
            if (!res.ok) {
                return res.json().catch(function () { return {}; }).then(function (d) {
                    var e = d && d.error;
                    toast(e === 'disabled' ? 'هالنوع من الأصوات مو مفعّل — اختر نوع ثاني أو حط مفتاحك' : e === 'quota' ? 'خلص الحد اليومي لهالأصوات — جرّب نوع ثاني' : e === 'rate_limited' ? 'شوي شوي — جرّب بعد ثواني' : 'ما اشتغل الصوت، جرّب مرة ثانية');
                    reset();
                });
            }
            return res.blob().then(function (b) {
                var url = URL.createObjectURL(b);
                var a = new Audio(url);
                ttsUi.audio = a;
                a.volume = Math.max(0, Math.min(1, it.volume == null ? 0.9 : Number(it.volume)));
                btn.lastChild.textContent = 'يتكلم…';
                a.onended = a.onerror = function () { URL.revokeObjectURL(url); reset(); };
                var pr = a.play();
                if (pr && pr.catch) pr.catch(function () { URL.revokeObjectURL(url); reset(); });
            });
        }).catch(function () { toast('ما وصلت للسيرفر — تأكد من الاتصال'); reset(); });
    }

    /* العمود الثالث: إعدادات الصوت */
    function ttsVoiceCol(it) {
        var c = vtCol('إعدادات الصوت', '<path d="M12 15a3 3 0 003-3V5a3 3 0 00-6 0v7a3 3 0 003 3zm5-3a5 5 0 01-10 0H5a7 7 0 006 6.9V22h2v-3.1a7 7 0 006-6.9z"/>');
        var type = O.ttsVoiceType(it);
        var av = ttsUi.voices || { google: true, eleven: false };
        var f1 = el('div', 'vt-field col');
        f1.appendChild(el('span', 'vt-fl', 'نوع الصوت'));
        f1.appendChild(vtSelect(O.TTS_VOICE_TYPES.map(function (t) { return { value: t.key, label: t.label }; }), type.key, function (k) {
            var nt = O.TTS_VOICE_TYPES.filter(function (t) { return t.key === k; })[0];
            var x = ttsItem();
            if (!x || !nt) return;
            x.vtype = k;
            x.voice = nt.voices[0].id;
            x.voices = [];
            commit();
            renderTts();
        }, 'نوع الصوت'));
        c.appendChild(f1);
        if (type.key === 'el' && ttsUi.voices && !av.eleven) c.appendChild(el('div', 'ob-warn', 'أصوات ElevenLabs تحتاج مفتاح — حط مفتاحك تحت، وإلا القارئ ما بيتكلم بهالنوع.'));
        if ((type.key === 'google' || type.key === 'hd') && ttsUi.voices && !av.google) c.appendChild(el('div', 'ob-warn', 'أصوات جوجل مو مفعّلة بالسيرفر حالياً — اختر «صوت المتصفح» (مجاني وبدون حد).'));
        if (type.browser) c.appendChild(readerCard());

        var main = O.ttsMainVoice(it);
        var vOpts = [];
        if (type.piper) {
            // كل أصوات Piper: العربي ومشتقاته أول، وبعده باقي اللغات
            (window.AGPPiperTTS ? window.AGPPiperTTS.voices() : type.voices).forEach(function (v) { vOpts.push({ value: v.id, label: v.label }); });
        } else if (type.browser) {
            // أصوات المتصفح العربية بجهازك (Edge فيه حامد وزارية الطبيعية). صفحة القارئ تستخدم نفس الاسم لو موجود بجهازها، وإلا أفضل صوت عربي
            vOpts.push({ value: 'browser:auto', label: 'تلقائي — أفضل صوت عربي بالجهاز' });
            (O.arabicVoices ? O.arabicVoices() : []).forEach(function (v) { vOpts.push({ value: 'browser:' + v.name, label: v.name.replace(/^Microsoft\s+/, '') + (v.local ? '' : ' ★') }); });
            if (main !== 'browser:auto' && !vOpts.some(function (o) { return o.value === main; })) vOpts.push({ value: main, label: main.replace(/^browser:/, '') + ' (من جهاز ثاني)' });
            if (vOpts.length < 2 && window.speechSynthesis && !ttsUi.voiceWait) {
                // الأصوات تتحمّل متأخر: نعيد الرسم أول ما توصل
                ttsUi.voiceWait = true;
                window.speechSynthesis.addEventListener('voiceschanged', function () { ttsUi.voiceWait = false; if (ttsUi.root && !ttsUi.root.hidden) renderTts(); }, { once: true });
            }
        }
        [['f', 'أصوات نسائية'], ['m', 'أصوات رجالية']].forEach(function (g) {
            if (type.browser || type.piper) return;
            type.voices.filter(function (v) { return v.g === g[0]; }).forEach(function (v) { vOpts.push({ value: v.id, label: v.label + ' — ' + (g[0] === 'f' ? 'نسائي' : 'رجالي') }); });
        });
        var f2 = el('div', 'vt-field col');
        f2.appendChild(el('span', 'vt-fl', type.label + ':'));
        f2.appendChild(vtSelect(vOpts, main, function (v) { tset('voice', v, true); }, 'الصوت'));
        c.appendChild(f2);

        var test = button('', 'vt-test', function () { previewVoice(ttsItem(), test); });
        test.appendChild(vtSvg(UI.play));
        test.appendChild(el('span', null, ttsUi.playing ? 'يتكلم…' : 'اختبار الصوت'));
        c.appendChild(test);

        if (type.piper) c.appendChild(el('small', 'vt-hint', 'تشتغل بأي متصفح (Chrome وغيره). أول مرة لكل صوت تحميل 30–60 ميقا وينحفظ بجهازك، وبعدها فوري. «كريم» صوت عربي واحد، والباقي نفسه بطبقات مختلفة.'));
        else if (type.browser) c.appendChild(el('small', 'vt-hint', '★ = صوت طبيعي أونلاين (أوضح). الأصوات حسب المتصفح: Microsoft Edge فيه أصوات سعودية طبيعية.'));
        // أكثر من صوت: كل مشاهد له صوت ثابت من الأصوات المختارة (مو لصوت المتصفح)
        if (!type.browser) c.appendChild(vtCheck('صوت مختلف لكل مشاهد', !!it.multiVoice, function (v) { tset('multiVoice', v, true); }, '<path d="M7 9a3 3 0 100-6 3 3 0 000 6zm10 0a3 3 0 100-6 3 3 0 000 6zM7 11c-3 0-5 1.5-5 3.5V17h10v-2.5C12 12.5 10 11 7 11zm10 0c-.8 0-1.6.1-2.3.3 1 .9 1.3 2 1.3 3.2V17h6v-2.5c0-2-2-3.5-5-3.5zM4 19h16v2H4z"/>', 'كل واحد بالشات ياخذ صوت من الأصوات اللي تختارها'));
        if (it.multiVoice && !type.browser) {
            var chosen = (Array.isArray(it.voices) ? it.voices : []).slice();
            if (chosen.indexOf(main) === -1) chosen.unshift(main);
            var vg = el('div', 'vt-vlist');
            type.voices.forEach(function (v) {
                var on = chosen.indexOf(v.id) !== -1;
                var b = button(v.label, 'vt-vchip ' + v.g + (on ? ' on' : ''), function () {
                    if (v.id === main) { toast('هذا الصوت الأساسي — غيّره من فوق'); return; }
                    tset('voices', on ? chosen.filter(function (x) { return x !== v.id; }) : chosen.concat([v.id]), true);
                });
                b.setAttribute('aria-pressed', String(on));
                vg.appendChild(b);
            });
            c.appendChild(vg);
            c.appendChild(el('small', 'vt-hint', chosen.length < 2 ? 'اختر صوتين أو أكثر.' : chosen.length + ' أصوات — نفس المشاهد ياخذ نفس الصوت دائماً.'));
        }

        c.appendChild(el('div', 'vt-sep'));
        var x2 = function (v) { return Number(v).toFixed(2); };
        c.appendChild(vtSlider('السرعة', 0.7, 1.2, 0.05, Math.max(0.7, Math.min(1.2, Number(it.rate) || 1)), '0.70 = بطيء جداً • 1.00 = طبيعي • 1.20 = سريع', function (v) { return x2(v) + ' ×'; }, function (v) { tset('rate', v); }));
        if (type.key === 'el') {
            c.appendChild(vtSlider('ثبات الصوت', 0, 1, 0.05, it.stab == null ? 0.5 : Number(it.stab), 'أقل = أكثر تعبيراً وعاطفية • أعلى = أكثر ثباتاً ورتابة', x2, function (v) { tset('stab', v); }));
            c.appendChild(vtSlider('التشابه مع الصوت الأصلي', 0, 1, 0.05, it.sim == null ? 0.75 : Number(it.sim), 'أعلى = أقرب لنبرة الصوت الأصلي', x2, function (v) { tset('sim', v); }));
            c.appendChild(vtSlider('مبالغة الأسلوب', 0, 1, 0.05, Number(it.style) || 0, 'يبالغ في أسلوب الصوت الأصلي (قد يبطّئ الأداء)', x2, function (v) { tset('style', v); }));
            c.appendChild(vtCheck('تعزيز وضوح المتحدث (Speaker Boost)', it.boost !== false, function (v) { tset('boost', v, true); }, ic('speaker')));
        }
        c.appendChild(vtSlider('مستوى الصوت', 0, 100, 1, Math.round((it.volume == null ? 0.9 : Number(it.volume)) * 100), '', function (v) { return v + '%'; }, function (v) { tset('volume', v / 100); }));

        if (type.key === 'el') c.appendChild(elevenKeyCard(av));
        c.appendChild(el('small', 'vt-hint', type.browser ? 'الصوت يطلع من صفحة القارئ بجهازك (رابطها فوق)، مو من رابط الشاشة. «اختبار الصوت» يشغّله هنا بس.' : 'الصوت يطلع من رابط الشاشة بـOBS أو TikTok LIVE Studio. «اختبار الصوت» يشغّله هنا بس.'));
        return c;
    }

    /** رابط صفحة القارئ بالمتصفح (veyro/reader.html) لصوت المتصفح: نفس رمز الشاشة. */
    function readerUrl(scr) { return scr ? new URL('reader.html?k=' + scr.key, location.href).href : ''; }
    function readerCard() {
        var kc = el('div', 'ob-card vt-key');
        kc.appendChild(el('h3', null, 'صفحة القارئ — مجاني وبدون حد'));
        kc.appendChild(el('div', 'ob-hint', 'صوت المتصفح يتكلم من صفحة تفتحها بجهازك وقت البث (Microsoft Edge أفضل)، والصوت يطلع من الجهاز وOBS أو TikTok LIVE Studio يلقطه من صوت الجهاز.'));
        var url = el('input', 'ob-url');
        url.readOnly = true;
        url.dir = 'ltr';
        url.value = readerUrl(cur);
        url.addEventListener('focus', function () { url.select(); });
        kc.appendChild(url);
        var a = el('div', 'ob-actions');
        a.appendChild(button('افتح صفحة القارئ', 'ob-btn primary', function () { window.open(readerUrl(cur), '_blank', 'noopener'); }));
        a.appendChild(button('نسخ الرابط', 'ob-btn ghost', function () {
            var u = readerUrl(cur);
            var ok = function () { toast('انسخ رابط القارئ ✓ — افتحه بـMicrosoft Edge وقت البث'); };
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(ok, function () { window.prompt('انسخ الرابط:', u); });
            else window.prompt('انسخ الرابط:', u);
        }));
        kc.appendChild(a);
        return kc;
    }

    function elevenKeyCard(av) {
        var kc = el('div', 'ob-card vt-key');
        kc.appendChild(el('h3', null, 'مفتاح ElevenLabs الخاص' + (av.ownEleven ? ' — محفوظ ✓' : ' (اختياري)')));
        kc.appendChild(el('div', 'ob-hint', av.eleven && !av.ownEleven ? 'المنصة عندها مفتاح بحد يومي. لو تبي قراءة أكثر حط مفتاحك من elevenlabs.io (Profile ← API Keys).' : 'حط مفتاحك من elevenlabs.io (Profile ← API Keys). ينحفظ بالسيرفر وما يطلع لأحد.'));
        var kin = textInput('', 90, function () {});
        kin.dir = 'ltr';
        kin.placeholder = av.ownEleven ? 'اكتب مفتاح جديد لتغييره' : 'sk_…';
        kin.setAttribute('aria-label', 'مفتاح ElevenLabs');
        kc.appendChild(kin);
        var ka = el('div', 'ob-actions');
        function saveKey(v) {
            api('POST', '/api/screens/audio-key', { elevenKey: v }).then(function (d) {
                if (!d || !d.success) { toast(d && d.error === 'invalid_key' ? 'المفتاح شكله غلط — انسخه كامل' : 'ما انحفظ المفتاح، جرّب مرة ثانية'); return; }
                ttsUi.voices = d.voices || ttsUi.voices;
                toast(v ? 'انحفظ مفتاحك ✓' : 'انمسح مفتاحك');
                renderTts();
            }).catch(function () { toast('ما انحفظ المفتاح — تأكد من الاتصال'); });
        }
        ka.appendChild(button('حفظ المفتاح', 'ob-btn primary', function () { if (kin.value.trim()) saveKey(kin.value.trim()); }));
        if (av.ownEleven) ka.appendChild(button('مسح مفتاحي', 'ob-btn danger', function () { saveKey(null); }));
        kc.appendChild(ka);
        return kc;
    }

    /** بطاقة القارئ بقسم «الصوت»: ضغطة = صفحة الإعدادات (ما تنحط أيقونة على الشاشة). */
    function ttsCard(box) {
        var it = ttsItem();
        var b = button('', 'vt-card', openTts);
        var i = el('span', 'vt-card-i');
        i.innerHTML = svg(ic('speaker'));
        b.appendChild(i);
        var m = el('span', 'vt-card-m');
        m.appendChild(el('b', null, 'القارئ الصوتي'));
        var st = !it ? 'يقرأ رسائل الشات بصوت — اضغط وجهّز إعداداته' : it.enabled === false ? 'موقف — اضغط لفتح الإعدادات' : 'شغّال بهالشاشة · ' + ((O.ttsVoiceType(it).voices.filter(function (v) { return v.id === O.ttsMainVoice(it); })[0] || {}).label || '') + (it.multiVoice ? ' + أصوات' : '');
        m.appendChild(el('small', null, st));
        b.appendChild(m);
        b.appendChild(el('span', 'vt-card-go', it ? 'الإعدادات' : 'جهّز'));
        box.appendChild(b);
    }

    /** لو انفتح القارئ من مكان قديم (لوحة العنصر): زر يفتح الصفحة. */
    function ttsProps(it, root) {
        var a = el('div', 'ob-actions');
        a.appendChild(button('افتح إعدادات القارئ', 'ob-btn primary', openTts));
        root.appendChild(a);
    }

    var audioKey = { loaded: false, loading: false, has: false };
    function loadAudioKey() {
        if (audioKey.loaded || audioKey.loading) return;
        audioKey.loading = true;
        api('GET', '/api/screens/audio-key').then(function (d) {
            audioKey.loading = false;
            audioKey.loaded = true;
            audioKey.has = Boolean(d && d.hasKey);
            renderPanel();
        }).catch(function () { audioKey.loading = false; });
    }
    function saveAudioKey(value) {
        api('POST', '/api/screens/audio-key', { youtubeKey: value || null }).then(function (d) {
            if (!d || !d.success) { toast(d && d.error === 'invalid_key' ? 'المفتاح شكله غلط — انسخه كامل من Google Cloud' : 'ما انحفظ المفتاح، جرّب مرة ثانية'); return; }
            audioKey.has = Boolean(d.hasKey);
            toast(d.hasKey ? 'انحفظ مفتاحك ✓' : 'انمسح مفتاحك — يرجع يستخدم مفتاح المنصة');
            renderPanel();
        }).catch(function () { toast('ما انحفظ المفتاح — تأكد من الاتصال'); });
    }

    function musicProps(it, root) {
        var box = group(root, 'التشغيل');
        enabledRow(it, box, 'تشغيل المشغّل');
        volumeRow(it, box, 0.6);
        box = group(root, 'أوامر الشات');
        box.appendChild(row('أمر التشغيل', textInput(it.playCmd || '!تشغيل', 20, function (v) { update(it, 'playCmd', v.trim() || '!تشغيل'); }), false, 'المشاهد يكتبه وبعده اسم الأغنية'));
        box.appendChild(row('أمر التخطي', textInput(it.skipCmd || '!تخطي', 20, function (v) { update(it, 'skipCmd', v.trim() || '!تخطي'); }), false, 'يقفل الأغنية الحالية على طول'));
        box.appendChild(row('أمر الصوت', textInput(it.volCmd || '!صوت', 20, function (v) { update(it, 'volCmd', v.trim() || '!صوت'); }), false, 'مثال: ' + (it.volCmd || '!صوت') + '30 — من 0 لـ100'));
        var whoOpts = [{ label: 'الكل', value: 'all' }, { label: 'المشرفين', value: 'mods' }, { label: 'أشخاص معيّنين', value: 'list' }, { label: 'المشرفين + المعيّنين', value: 'mods_list' }];
        box = group(root, 'الصلاحيات');
        box.appendChild(row('مين يطلب أغاني', pills(whoOpts, it.who || 'all', function (v) { update(it, 'who', v, true); }), true));
        box.appendChild(row('مين يتخطى ويغيّر الصوت', pills([{ label: 'أنا بس', value: 'owner' }].concat(whoOpts), it.ctrlWho || 'mods', function (v) { update(it, 'ctrlWho', v, true); }), true, 'أنت (صاحب البث) تقدر دائماً، من حسابك اللي تبث فيه'));
        var who = it.who || 'all', ctrl = it.ctrlWho || 'mods';
        if (/list/.test(who) || /list/.test(ctrl)) {
            var al = textInput(it.allow || '', 600, function (v) { update(it, 'allow', v); }, true);
            al.dir = 'ltr';
            al.placeholder = 'sara.tt, @omar_1';
            box.appendChild(row('الأشخاص المعيّنين', al, true, 'يوزرات تيك توك، افصل بينها بفاصلة أو سطر'));
        }
        if (/mods/.test(who) || /mods/.test(ctrl)) box.appendChild(el('div', 'ob-hint', 'المشرفين = اللي معطيهم إشراف ببثك بتيك توك.'));
        box = group(root, 'الطابور');
        box.appendChild(row('أقصى مدة', numInput(Math.round((Number(it.maxDurSec) || 360) / 60), 1, 60, '6', function (n) { update(it, 'maxDurSec', (n || 6) * 60); }), false, 'بالدقايق — الأطول ما تشتغل'));
        box.appendChild(row('حد الطابور', numInput(it.maxQueue || 10, 1, 50, '10', function (n) { update(it, 'maxQueue', n || 10); }), false, 'كل مشاهد له طلب واحد بالطابور'));
        box = group(root, 'الشكل');
        var mDesign = it.design === 'icon' || it.design === 'none' ? it.design : 'card';
        box.appendChild(row('الشكل', pills([{ label: 'أيقونة + اسم الأغنية', value: 'card' }, { label: 'أيقونة بس', value: 'icon' }, { label: 'مخفي', value: 'none' }], mDesign, function (v) { update(it, 'design', v, true); }), true,
            mDesign === 'none' ? 'ما يبان شي بشاشة البث، والأغاني تشتغل عادي' : ''));
        if (mDesign !== 'none') sizeColor(it, box, 1, 8);
        box = root;
        var a = el('div', 'ob-actions');
        a.appendChild(button('جرّب أغنية', 'ob-btn primary', function () { tryAudio(it, 'music', 'أغنية التجربة بتشتغل بشاشة البث بعد ثواني…'); }));
        a.appendChild(button('تخطي', 'ob-btn ghost', function () { tryAudio(it, 'music-skip', 'تم التخطي بشاشة البث'); }));
        a.appendChild(button('إيقاف وتفريغ الطابور', 'ob-btn ghost', function () { tryAudio(it, 'music-stop', 'وقف المشغّل بشاشة البث'); }));
        box.appendChild(a);

        loadAudioKey();
        var kc = el('div', 'ob-card');
        kc.appendChild(el('h3', null, 'مفتاح يوتيوب الخاص (اختياري)'));
        kc.appendChild(el('div', 'ob-hint', 'المنصة عندها مفتاح مشترك بحد يومي. لو تبي طلبات أكثر، حط مفتاح YouTube Data API v3 من حسابك بـGoogle Cloud. مفتاحك ينحفظ بالسيرفر وما يطلع لأحد.'));
        var kin = textInput('', 60, function () {});
        kin.dir = 'ltr';
        kin.placeholder = audioKey.has ? 'محفوظ ✓ — اكتب مفتاح جديد لتغييره' : 'AIza…';
        kc.appendChild(row(audioKey.has ? 'المفتاح: محفوظ ✓' : 'المفتاح', kin, true));
        var ka = el('div', 'ob-actions');
        ka.appendChild(button('حفظ المفتاح', 'ob-btn primary', function () { if (kin.value.trim()) saveAudioKey(kin.value.trim()); }));
        if (audioKey.has) ka.appendChild(button('مسح مفتاحي', 'ob-btn danger', function () { saveAudioKey(null); }));
        kc.appendChild(ka);
        box.appendChild(kc);

        box.appendChild(el('div', 'ob-warn', 'تيك توك ممكن يكتم صوت البث أو ينذرك بسبب حقوق الأغاني.'));
    }

    /* ---------------- أليرتات الفيديو: رفع + مكتبة + أداة التفريغ ---------------- */

    var media = { list: [], max: 10, maxBytes: 50 * 1024 * 1024, loaded: false, loading: false, failed: false, uploading: null };
    var UPLOAD_ERR = {
        file_too_large: 'الملف أكبر من الحد المسموح',
        too_many_files: 'وصلت لحد الملفات — احذف فيديو قديم',
        unsupported_type: 'الملف لازم يكون فيديو MP4 أو WebM أو MOV',
        empty_file: 'الملف فاضي',
        storage_unavailable: 'التخزين بالسيرفر مو متاح الحين — جرّب بعد شوي',
        not_streamer: 'أليرتات الفيديو لحسابات الستريمر'
    };

    function fmtSize(b) { return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round((b || 0) / 1024)) + ' KB'; }
    function fmtDur(d) { d = Math.round(Number(d) || 0); return Math.floor(d / 60) + ':' + ('0' + (d % 60)).slice(-2); }

    function loadMedia(force) {
        if (media.loading || (media.loaded && !force)) return;
        media.loading = true;
        // مكتبة فيرو العامة (أليرتات ينشرها الأدمن من لوحة التحكم) — للاستخدام بس، ما تنحذف ولا تتعدّل
        loadVyLib(function () { if (view === 'editor' && section === 'library' && !selectedId) renderPanel(); });
        api('GET', '/api/screens/media').then(function (d) {
            if (d.success) {
                media.list = d.media || [];
                media.max = d.max || media.max;
                media.maxBytes = d.maxBytes || media.maxBytes;
                media.loaded = true;
                media.failed = false;
            } else media.failed = true;
        }).catch(function () { media.failed = true; }).then(function () {
            media.loading = false;
            syncLibKeys();
            if (view === 'editor' && (section === 'alerts' || section === 'library' || section === 'donations') && !selectedId) renderPanel();
        });
    }

    /** أبعاد الفيديو ومدته من المتصفح قبل الرفع (وتأكد إنه يشتغل). */
    function readVideoMeta(file) {
        return new Promise(function (resolve) {
            var v = document.createElement('video');
            var url = URL.createObjectURL(file);
            // ما ننتظر كثير: لو المتصفح ما قرأ الأبعاد بسرعة نرفع بدونها (الأليرت ياخذها من الفيديو بعدين)
            var t = setTimeout(function () { done({ ok: null }); }, 4000);
            function done(m) { clearTimeout(t); URL.revokeObjectURL(url); resolve(m); }
            v.preload = 'metadata';
            v.muted = true;
            v.onloadedmetadata = function () { done({ ok: true, w: v.videoWidth, h: v.videoHeight, d: v.duration }); };
            v.onerror = function () { done({ ok: false }); };
            v.src = url;
        });
    }

    /** سطر حالة الرفع: كم انرفع من كم، والسرعة، والوقت المتبقي — أو «يحفظ» بعد 100٪. */
    function uploadText(u) {
        if (u.saving) return '100٪ — السيرفر يحفظ الملف…';
        if (!u.loaded) return 'يبدأ الرفع…';
        var s = (Date.now() - u.at) / 1000;
        var bps = s > 0.5 ? u.loaded / s : 0;
        var t = u.pct + '٪ · ' + fmtSize(u.loaded) + ' من ' + fmtSize(u.total);
        if (bps) t += ' · ' + (bps / 1048576).toFixed(1) + ' MB/ث · باقي ' + Math.max(1, Math.round((u.total - u.loaded) / bps)) + ' ث';
        return t;
    }

    function paintUpload() {
        var u = media.uploading;
        var bar = panel.querySelector('.vy-up-bar i');
        var pct = panel.querySelector('.vy-up-pct');
        if (u && bar) bar.style.width = u.pct + '%';
        if (u && pct) pct.textContent = uploadText(u);
    }

    function uploadVideo(file) {
        if (!file || media.uploading) return;
        if (media.list.length >= media.max) { toast(UPLOAD_ERR.too_many_files); return; }
        if (!/^video\//.test(file.type) && !/\.(mp4|webm|mov|m4v)$/i.test(file.name)) { toast(UPLOAD_ERR.unsupported_type); return; }
        if (file.size > media.maxBytes) { toast('حجم الملف ' + fmtSize(file.size) + ' — الحد ' + fmtSize(media.maxBytes)); return; }
        // وقت ما المتصفح يقرأ أبعاد الفيديو، نصحّي تأكيد الحساب بسيرفر فيرو (لو له أكثر من 5 دقايق ينسأل سيرفر الألعاب)
        // عشان الرفع نفسه يبدأ على طول بدل ما ينتظره
        api('GET', '/api/auth/me').catch(function () {});
        var started = Date.now();
        readVideoMeta(file).then(function (m) {
            if (m.ok === false) { toast('المتصفح ما قدر يشغّل هذا الفيديو — جرّب MP4 (H.264) أو WebM'); return; }
            if (m.d > 60) { toast('الأليرت لازم يكون دقيقة أو أقل'); return; }
            var name = file.name.replace(/\.[^.]+$/, '').slice(0, 60);
            media.uploading = { name: name, pct: 0, loaded: 0, total: file.size, at: 0 };
            renderPanel();
            var q = '?name=' + encodeURIComponent(name) + '&w=' + (m.w || 0) + '&h=' + (m.h || 0) + '&d=' + (Number(m.d) || 0).toFixed(2);
            var xhr = new XMLHttpRequest();
            xhr.open('POST', apiBase() + '/api/screens/media/upload' + q);
            xhr.setRequestHeader('Authorization', 'Bearer ' + token());
            xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
            var sentAt = Date.now(), upDone = 0;
            xhr.upload.onprogress = function (ev) {
                var u = media.uploading;
                if (!ev.lengthComputable || !u) return;
                if (!u.at && ev.loaded) u.at = Date.now();
                u.loaded = ev.loaded;
                u.total = ev.total;
                u.pct = Math.round(ev.loaded / ev.total * 100);
                paintUpload();
            };
            xhr.upload.onload = function () {
                upDone = Date.now();
                if (media.uploading) { media.uploading.pct = 100; media.uploading.saving = true; paintUpload(); }
            };
            xhr.onload = function () {
                var d = {};
                try { d = JSON.parse(xhr.responseText); } catch (e) { d = {}; }
                media.uploading = null;
                var end = Date.now();
                // توقيت كل مرحلة بالـConsole (للتشخيص): التحضير، الرفع، ورد السيرفر — مع توقيت السيرفر نفسه
                try {
                    console.info('[Veyro] upload ' + fmtSize(file.size) + ': prep ' + (sentAt - started) + 'ms, send ' + ((upDone || end) - sentAt) +
                        'ms, server reply ' + (upDone ? end - upDone : 0) + 'ms', d.timing || '');
                } catch (e) { /* ignore */ }
                if (d.success && d.media) {
                    media.list.unshift(d.media);
                    toast('انرفع «' + d.media.name + '» ✓ خلال ' + Math.max(1, Math.round((end - started) / 1000)) + ' ث — فرّغه أو استخدمه كأليرت');
                } else toast(UPLOAD_ERR[d.error] || (xhr.status === 413 ? UPLOAD_ERR.file_too_large : 'ما انرفع الملف'));
                renderPanel();
            };
            xhr.onerror = function () { media.uploading = null; toast('ما انرفع الملف — تأكد من الاتصال'); renderPanel(); };
            xhr.send(file);
        });
    }

    function mediaUsed(id) {
        return screens.some(function (scr) {
            return (designOf(scr).items || []).some(function (it) { return it.video && it.video.id === id; });
        });
    }

    function deleteMedia(m) {
        if (!window.confirm('تحذف «' + m.name + '»؟' + (mediaUsed(m.id) ? ' فيه أليرتات بشاشاتك تستخدمه وبتوقف.' : ''))) return;
        api('POST', '/api/screens/media/delete', { id: m.id }).then(function (d) {
            if (!d.success) { toast('ما قدرنا نحذفه'); return; }
            media.list = media.list.filter(function (x) { return x.id !== m.id; });
            toast('انحذف الفيديو');
            renderPanel();
        }).catch(function () { toast('ما قدرنا نحذفه'); });
    }

    /* ---------------- «مكتبتي» وشروط الأليرتات ---------------- */

    function numInput(value, min, max, placeholder, onChange) {
        var i = document.createElement('input');
        i.type = 'number';
        i.inputMode = 'numeric';
        i.className = 'ob-input num';
        i.min = min; i.max = max;
        if (placeholder) i.placeholder = placeholder;
        i.value = value ? String(value) : '';
        i.addEventListener('input', function () {
            var n = i.value === '' ? 0 : Math.max(min, Math.min(max, Math.round(Number(i.value) || 0)));
            onChange(n);
        });
        return i;
    }

    function fmtNum(n) { return Number(n || 0).toLocaleString('en-US'); }

    /** وصف قصير لشرط الأليرت (للقوائم). */
    function trigSummary(it) {
        var E = O.ALERT_EVENTS_ALL;
        return (it.events || []).map(function (k) {
            var lab = (E[k] || {}).label || k;
            if (k === 'gift' && it.giftMode === 'pick' && Array.isArray(it.gifts) && it.gifts.length) {
                return it.gifts.slice(0, 3).map(function (g) { return g.nameAr || g.name; }).join('، ') + (it.gifts.length > 3 ? ' +' + (it.gifts.length - 3) : '');
            }
            if (k === 'gift') {
                var mn = Number(it.minDiamonds) || 0, mx = Number(it.maxDiamonds) || 0;
                if (mn && mx) return lab + ' ' + fmtNum(mn) + '–' + fmtNum(mx) + ' عملة';
                if (mn) return lab + ' ' + fmtNum(mn) + '+ عملة';
                if (mx) return lab + ' لين ' + fmtNum(mx) + ' عملة';
                return lab;
            }
            if (k === 'like') return 'كل ' + fmtNum(Number(it.likeEvery) || 100) + ' تكبيسة' + (it.likeScope === 'all' ? ' (البث)' : '');
            if (k === 'donation') {
                if (it.amountMode === 'exact') return lab + ' $' + fmtNum(Number(it.exactAmount) || 0) + ' بالضبط';
                var a = Number(it.minAmount) || 0, b = Number(it.maxAmount) || 0;
                if (a && b) return lab + ' $' + fmtNum(a) + '–$' + fmtNum(b);
                if (a) return lab + ' $' + fmtNum(a) + '+';
                if (b) return lab + ' لين $' + fmtNum(b);
                return lab;
            }
            if ((k === 'join' || k === 'subscribe') && it.joinUsers && it.joinUsers.length) return lab + ' @' + it.joinUsers.slice(0, 2).join(' @') + (it.joinUsers.length > 2 ? '…' : '');
            return lab;
        }).join('، ');
    }

    /* ---------------- كتالوج هدايا تيك توك (لأليرت هدية معيّنة) ----------------
     * من السيرفر (/api/tiktok/gifts): اسم كل هدية وسعرها وصورتها. يتعبّى من البثوث نفسها،
     * وقائمة تيك توك الكاملة تتحدّث مرة باليوم — راجع backend/platforms/tiktok/gift-catalog.js. */
    var giftCat = { loaded: false, loading: false, failed: false, list: [], q: '', sort: 'asc' };
    var GIFT_PICK_MAX = 30;
    function loadGiftCatalog(force) {
        if (giftCat.loading || (giftCat.loaded && !force)) return;
        giftCat.loading = true;
        giftCat.failed = false;
        api('GET', '/api/tiktok/gifts').then(function (d) {
            giftCat.loading = false;
            giftCat.loaded = true;
            if (d && d.success) giftCat.list = Array.isArray(d.gifts) ? d.gifts : [];
            else giftCat.failed = true;
            renderPanel();
        }).catch(function () { giftCat.loading = false; giftCat.failed = true; renderPanel(); });
    }
    function giftImg(g) {
        var img = el('img');
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        var proxy = apiBase() + '/api/stream/media?k=g&id=' + encodeURIComponent(g.id);
        img.src = g.image || proxy;
        img.addEventListener('error', function () { if (img.src !== proxy) img.src = proxy; else img.style.visibility = 'hidden'; });
        return img;
    }
    function coinTxt(n) { return fmtNum(n) + ' عملة'; }
    function giftLabel(g) { return g.nameAr || g.name; }
    /** تيك توك عنده نفس الهدية (نفس الاسم والسعر) بأكثر من معرّف — نعرض وحدة، والمطابقة بالاسم تغطي الباقي. */
    function uniqueGifts(list) {
        var seen = {};
        return list.filter(function (g) {
            var k = String(g.name).toLowerCase() + '|' + g.diamonds;
            if (seen[k]) return false;
            seen[k] = true;
            return true;
        });
    }

    function giftPicker(it, box) {
        loadGiftCatalog();
        var chosen = Array.isArray(it.gifts) ? it.gifts : [];
        var chosenIds = chosen.map(function (g) { return String(g.id); });
        function toggleGift(g) {
            var i = chosenIds.indexOf(String(g.id));
            if (i === -1) i = chosen.map(function (x) { return String(x.name).toLowerCase() + '|' + x.diamonds; }).indexOf(String(g.name).toLowerCase() + '|' + g.diamonds);
            var next = chosen.slice();
            if (i === -1) {
                if (next.length >= GIFT_PICK_MAX) { toast('الحد ' + GIFT_PICK_MAX + ' هدية للأليرت الواحد'); return; }
                next.push({ id: String(g.id), name: g.name, nameAr: g.nameAr || null, diamonds: Number(g.diamonds) || 0, image: g.image || null });
            } else next.splice(i, 1);
            update(it, 'gifts', next, true);
        }

        // المختارة
        var sel = el('div', 'vg-chosen');
        if (!chosen.length) sel.appendChild(el('div', 'ob-hint', 'ما اخترت ولا هدية — اضغط على أي هدية تحت.'));
        chosen.forEach(function (g) {
            var c = button('', 'vg-chip', function () { toggleGift(g); });
            c.title = 'شيلها';
            c.appendChild(giftImg(g));
            var t = el('span');
            t.appendChild(el('b', null, giftLabel(g)));
            t.appendChild(el('small', null, coinTxt(g.diamonds)));
            c.appendChild(t);
            c.appendChild(el('i', null, '×'));
            sel.appendChild(c);
        });
        box.appendChild(row('الهدايا المختارة' + (chosen.length ? ' (' + chosen.length + ')' : ''), sel, true));

        // القائمة
        var wrap = el('div', 'vg-pick');
        var tools = el('div', 'vg-tools');
        var q = document.createElement('input');
        q.type = 'search';
        q.className = 'ob-input';
        q.placeholder = 'ابحث بالاسم (وردة، Lion…) أو السعر';
        q.value = giftCat.q;
        tools.appendChild(q);
        tools.appendChild(pills([{ label: 'الأرخص', value: 'asc' }, { label: 'الأغلى', value: 'desc' }], giftCat.sort, function (v) { giftCat.sort = v; renderPanel(); }));
        wrap.appendChild(tools);
        var grid = el('div', 'vg-grid');
        var info = el('div', 'ob-hint');
        wrap.appendChild(grid);
        wrap.appendChild(info);

        function paint() {
            grid.textContent = '';
            var term = giftCat.q.trim().toLowerCase();
            var chosenKeys = chosen.map(function (x) { return String(x.name).toLowerCase() + '|' + x.diamonds; });
            var list = uniqueGifts(giftCat.list).filter(function (g) {
                return !term || String(g.name).toLowerCase().indexOf(term) !== -1 || String(g.nameAr || '').indexOf(term) !== -1 || String(g.diamonds) === term;
            }).sort(function (a, b) { return giftCat.sort === 'desc' ? b.diamonds - a.diamonds : a.diamonds - b.diamonds; });
            list.slice(0, 240).forEach(function (g) {
                var on = chosenIds.indexOf(String(g.id)) !== -1 || chosenKeys.indexOf(String(g.name).toLowerCase() + '|' + g.diamonds) !== -1;
                var b = button('', 'vg-gift' + (on ? ' on' : ''), function () { toggleGift(g); });
                b.title = giftLabel(g) + (g.nameAr ? ' (' + g.name + ')' : '') + ' — ' + coinTxt(g.diamonds);
                b.setAttribute('aria-pressed', String(on));
                b.appendChild(giftImg(g));
                b.appendChild(el('b', null, giftLabel(g)));
                if (g.nameAr) b.appendChild(el('i', null, g.name));
                b.appendChild(el('small', null, fmtNum(g.diamonds)));
                grid.appendChild(b);
            });
            if (giftCat.loading && !giftCat.list.length) info.textContent = 'نجيب قائمة الهدايا…';
            else if (giftCat.failed) info.textContent = 'ما قدرنا نجيب قائمة الهدايا — حدّث الصفحة وجرّب.';
            else if (!giftCat.list.length) info.textContent = 'قائمة الهدايا لسا فاضية: تتعبّى أول ما يتصل بث (من «اتصل بالبث» بالرئيسية أو أي لعبة)، وكل هدية توصل تنضاف. ارجع هنا بعد ما تبدأ البث.';
            else if (!list.length) info.textContent = 'ما فيه هدية بهالاسم.';
            else info.textContent = list.length > 240 ? 'أول 240 من ' + list.length + ' — ابحث بالاسم عشان تلقى الباقي.' : list.length + ' هدية · الرقم تحت كل هدية = سعرها بالعملات.';
        }
        q.addEventListener('input', function () { giftCat.q = q.value; paint(); });
        paint();
        box.appendChild(row('اختر من هدايا تيك توك', wrap, true, 'الأسماء والأسعار والصور من تيك توك نفسه'));
    }

    /** «يشتغل مع» + شرط كل حدث: العملات من/إلى، كل كم تكبيسة، يوزرات معيّنة. */
    function triggerRows(it, box) {
        var evs = Array.isArray(it.events) ? it.events : [];
        var E = O.ALERT_EVENTS_ALL;
        box.appendChild(row('يشتغل مع', pills(Object.keys(E).map(function (x) { return { label: E[x].label, value: x }; }), evs, function (v) {
            var next = evs.indexOf(v) === -1 ? evs.concat([v]) : evs.filter(function (x) { return x !== v; });
            if (!next.length) return;
            update(it, 'events', next, true);
        }, true), true));
        if (evs.indexOf('gift') !== -1) {
            var pick = it.giftMode === 'pick';
            box.appendChild(row('أي هدية؟', pills([{ label: 'بعدد العملات', value: 'range' }, { label: 'هدايا معيّنة', value: 'pick' }], pick ? 'pick' : 'range', function (v) {
                if (v === 'pick') { it.gifts = Array.isArray(it.gifts) ? it.gifts : []; update(it, 'giftMode', 'pick', true); }
                else { delete it.giftMode; update(it, 'giftMode', undefined, true); }
            }), true, pick ? 'الأليرت يشتغل بس مع الهدايا اللي تختارها، وله الأولوية على أليرتات «بعدد العملات»' : 'أي هدية سعرها بين حدين'));
        }
        if (evs.indexOf('gift') !== -1 && it.giftMode === 'pick') {
            giftPicker(it, box);
        } else if (evs.indexOf('gift') !== -1) {
            var g = el('div', 'va-range');
            g.appendChild(el('span', null, 'من'));
            g.appendChild(numInput(it.minDiamonds, 0, 1000000, '0', function (n) { it.minDiamonds = n; commit(); }));
            g.appendChild(el('span', null, 'إلى'));
            g.appendChild(numInput(it.maxDiamonds, 0, 1000000, 'بدون حد', function (n) { it.maxDiamonds = n; commit(); }));
            box.appendChild(row('عدد العملات (الهدايا)', g, true, 'الأليرت يشتغل لو الهدية بين الحدين — «إلى» فاضي = بدون حد أعلى'));
        }
        if (evs.indexOf('donation') !== -1) {
            // الدونيشن (Streamlabs — كريترز وغيره): مدى المبلغ بالدولار — أليرت مختلف لكل مبلغ
            var exact = it.amountMode === 'exact';
            box.appendChild(row('شرط المبلغ', pills([{ label: 'من وإلى', value: 'range' }, { label: 'مبلغ محدد', value: 'exact' }], exact ? 'exact' : 'range', function (v) { update(it, 'amountMode', v, true); })));
            var dg = el('div', 'va-range');
            if (exact) {
                dg.appendChild(el('span', null, '$'));
                dg.appendChild(numInput(it.exactAmount, 1, 1000000, '10', function (n) { it.exactAmount = n; commit(); }));
                box.appendChild(row('المبلغ', dg, true, 'الأليرت يشتغل بس لو الدعم بهالمبلغ بالضبط (بالدولار)'));
            } else {
                dg.appendChild(el('span', null, 'من $'));
                dg.appendChild(numInput(it.minAmount, 0, 1000000, '0', function (n) { it.minAmount = n; commit(); }));
                dg.appendChild(el('span', null, 'إلى $'));
                dg.appendChild(numInput(it.maxAmount, 0, 1000000, 'بدون حد', function (n) { it.maxAmount = n; commit(); }));
                box.appendChild(row('مبلغ الدونيشن', dg, true, 'بالدولار — الأليرت يشتغل لو الدعم بين الحدين، و«إلى» فاضي = بدون حد. سوّ أليرت لكل مبلغ'));
            }
            box.appendChild(row('رسالة الداعم', toggle(it.showMessage, function (on) { update(it, 'showMessage', on); }), false, 'الرسالة اللي يكتبها الداعم تطلع على البث — مقفلة افتراضياً'));
            if (!slState.loaded) loadStreamlabs();
            if (slState.loaded && !(slState.data && slState.data.linked)) box.appendChild(el('div', 'ob-warn', 'حسابك مو مربوط بـStreamlabs — اربطه من «الرابط والإعدادات» عشان يوصل الدونيشن.'));
        }
        if (evs.indexOf('like') !== -1) {
            var l = el('div', 'va-range');
            l.appendChild(el('span', null, 'كل'));
            l.appendChild(numInput(it.likeEvery || 100, 1, 1000000, '100', function (n) { it.likeEvery = Math.max(1, n); commit(); }));
            l.appendChild(el('span', null, 'تكبيسة'));
            box.appendChild(row('عدد التكبيسات', l, true));
            box.appendChild(row('تنحسب', pills([{ label: 'من نفس الشخص', value: 'user' }, { label: 'مجموع البث', value: 'all' }], it.likeScope === 'all' ? 'all' : 'user', function (v) {
                update(it, 'likeScope', v, true);
            }), true, it.likeScope === 'all' ? 'كل ما يعدّي مجموع تكبيسات البث الحد' : 'كل ما مشاهد يوصل للعدد (ومضاعفاته)'));
        }
        if (evs.indexOf('join') !== -1 || evs.indexOf('subscribe') !== -1) {
            var ta = textInput((it.joinUsers || []).map(function (u) { return '@' + u; }).join('\n'), 600, function (v) {
                it.joinUsers = v.split(/[\s,،]+/).map(function (u) { return u.trim().replace(/^@/, '').toLowerCase(); }).filter(Boolean).slice(0, 30);
                commit();
            }, true);
            ta.placeholder = '@username';
            ta.dir = 'ltr';
            box.appendChild(row(evs.indexOf('join') !== -1 ? 'دخولية لأشخاص معيّنين' : 'أفضل معجب لأشخاص معيّنين', ta, true, 'يوزر تيك توك، كل واحد بسطر — فاضي = يشتغل للكل'));
        }
    }

    /** خانة رفع فيديو (بمكتبتي). */
    function uploadBox() {
        var drop = el('label', 'vy-drop' + (media.uploading ? ' busy' : ''));
        var inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v';
        inp.hidden = true;
        inp.addEventListener('change', function () { var f = inp.files && inp.files[0]; inp.value = ''; uploadVideo(f); });
        drop.appendChild(inp);
        if (media.uploading) {
            drop.appendChild(el('b', null, 'يرفع «' + media.uploading.name + '»…'));
            var bar = el('span', 'vy-up-bar');
            var fill = el('i');
            fill.style.width = media.uploading.pct + '%';
            bar.appendChild(fill);
            drop.appendChild(bar);
            drop.appendChild(el('small', 'vy-up-pct', uploadText(media.uploading)));
        } else {
            drop.appendChild(svgEl('upload'));
            drop.appendChild(el('b', null, 'ارفع فيديو أليرت'));
            drop.appendChild(el('small', null, 'اسحب الملف هنا أو اضغط — MP4 أو WebM أو MOV، لين ' + fmtSize(media.maxBytes) + ' ودقيقة'));
        }
        ['dragenter', 'dragover'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
        ['dragleave', 'drop'].forEach(function (t) { drop.addEventListener(t, function () { drop.classList.remove('over'); }); });
        drop.addEventListener('drop', function (e) {
            e.preventDefault();
            var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
            uploadVideo(f);
        });
        return drop;
    }

    /*
     * صور البطاقات الثابتة: كل فيديو يتصوّر مرة وحدة (فريم 0.4 ث، مفرّغ لو عليه تفريغ) وينحفظ بالذاكرة
     * وبالمتصفح، فقائمة الأليرتات والمكتبة ما تنزّل الفيديوهات من جديد مع كل فتح أو تعديل. الفيديو نفسه
     * يتحمّل بس لما يمر الماوس على البطاقة (المعاينة المتحركة).
     */
    var posters = {}, posterQ = Promise.resolve();
    function posterSig(m) { return m.id + '|' + (m.key && m.key.on ? JSON.stringify(m.key) : ''); }
    function posterGet(m) {
        var sig = posterSig(m);
        if (posters[sig]) return posters[sig];
        try { var s = localStorage.getItem('vy_poster:' + sig); if (s) return (posters[sig] = s); } catch (e) { /* ignore */ }
        return null;
    }
    function posterPut(m, url) {
        var sig = posterSig(m);
        posters[sig] = url;
        try {
            localStorage.setItem('vy_poster:' + sig, url);
        } catch (e) {
            // المساحة امتلت → نمسح صور فيرو القديمة ونحاول مرة
            try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('vy_poster:') === 0) localStorage.removeItem(k); }); localStorage.setItem('vy_poster:' + sig, url); } catch (e2) { /* بالذاكرة بس */ }
        }
    }
    /** نسخة مصغّرة (أقصى 320 بكسل) من فيديو أو كانفس → data URL. */
    function snapshot(src, w, h, png) {
        if (!w || !h) return null;
        var sc = Math.min(1, 320 / Math.max(w, h));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc));
        c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
        return c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.8);
    }
    /** يصوّر الفيديو مرة وحدة (واحد ورا الثاني، عشان ما تنزل كل الفيديوهات مع بعض) ويحط الصورة بالبطاقة. */
    function makePoster(m, th) {
        posterQ = posterQ.then(function () {
            if (posterGet(m)) { showPoster(th, posterGet(m)); return; }
            if (!th.isConnected) return;
            return new Promise(function (done) {
                var v = document.createElement('video');
                v.muted = true; v.preload = 'metadata'; v.playsInline = true; v.crossOrigin = 'anonymous';
                var finished = false;
                function end(url) {
                    if (finished) return;
                    finished = true;
                    if (url) { posterPut(m, url); showPoster(th, url); }
                    v.removeAttribute('src'); try { v.load(); } catch (e) { /* ignore */ }
                    done();
                }
                function grab() {
                    var url = null;
                    try {
                        if (m.key && m.key.on) {
                            var tmp = O.makeKeyer(v, function () { return Object.assign({}, O.KEY_DEFAULT, m.key); });
                            if (tmp) { if (tmp.draw) tmp.draw(); url = snapshot(tmp.canvas, tmp.canvas.width, tmp.canvas.height, true); tmp.destroy(); }
                        } else url = snapshot(v, v.videoWidth, v.videoHeight, false);
                    } catch (e) { url = null; }
                    end(url);
                }
                v.addEventListener('seeked', function () { requestAnimationFrame(function () { requestAnimationFrame(grab); }); }, { once: true });
                v.addEventListener('loadedmetadata', function () { try { v.currentTime = Math.min(0.4, (v.duration || 1) / 2); } catch (e) { grab(); } }, { once: true });
                v.addEventListener('error', function () { end(null); }, { once: true });
                setTimeout(function () { end(null); }, 15000);
                // رابط السيرفر مباشرة (يجيب أول الفيديو بس) — مو نسخة الذاكرة، عشان ما تنزل المكتبة كلها كاملة
                v.src = O.videoFileUrl(m.id);
            });
        });
    }
    function showPoster(th, url) {
        if (th._poster) return;
        var im = document.createElement('img');
        im.className = 'poster'; im.alt = ''; im.decoding = 'async'; im.src = url;
        th._poster = im;
        th.insertBefore(im, th.firstChild);
        th.classList.add('stilled');
    }

    /** بطاقة فيديو بالمكتبة: صورة ثابتة، والمعاينة المتحركة (مفرّغة لو فيه تفريغ) لما يمر الماوس. */
    function libThumb(m) {
        var th = el('div', 'th');
        var cached = posterGet(m);
        if (cached) showPoster(th, cached);
        else makePoster(m, th);
        var v = null, kr = null, hoverT = 0;
        th.addEventListener('pointerenter', function () {
            // المعاينة المتحركة بعد وقفة قصيرة (مو مع كل مرور أو ضغطة سريعة): الفيديو يتحمّل هنا بس
            clearTimeout(hoverT);
            hoverT = setTimeout(startPreview, 350);
        });
        function startPreview() {
            if (!th.isConnected) return;
            if (!v) {
                v = document.createElement('video');
                v.muted = true; v.preload = 'auto'; v.playsInline = true; v.loop = true; v.crossOrigin = 'anonymous';
                v.src = O.videoSrcNow(m.id);
                th.insertBefore(v, th._poster ? th._poster.nextSibling : th.firstChild);
            }
            if (m.key && m.key.on && !kr) {
                kr = O.makeKeyer(v, function () { return Object.assign({}, O.KEY_DEFAULT, m.key); });
                if (kr) { th.appendChild(kr.canvas); th.classList.add('keyed'); }
            } else if (!(m.key && m.key.on)) th.classList.add('moving');
            v.play().catch(function () {});
        }
        th.addEventListener('pointerleave', function () {
            clearTimeout(hoverT);
            if (v) v.pause();
            th.classList.remove('moving');
            if (kr) { kr.destroy(); kr.canvas.remove(); kr = null; th.classList.remove('keyed'); }
        });
        th.appendChild(el('span', 'dur', fmtDur(m.d)));
        th.appendChild(el('span', 'kb' + (m.key && m.key.on ? ' on' : ''), m.key && m.key.on ? 'مفرّغ ✓' : 'بدون تفريغ'));
        return th;
    }

    /** يحفظ تفريغ فيديو بالمكتبة، ويحدّث أليرتات الشاشة المفتوحة اللي تستخدمه. */
    function saveLibKey(id, key, quiet) {
        var m = media.list.filter(function (x) { return x.id === id; })[0];
        if (m) m.key = key ? Object.assign({}, key) : null;
        syncLibKeys();
        return api('POST', '/api/screens/media/update', { id: id, key: key || null }).then(function (d) {
            if (d.success && d.media && m) m.key = d.media.key;
            if (!quiet) toast(d.success ? 'انحفظ بمكتبتك ✓' : 'ما انحفظ بالمكتبة');
        }).catch(function () { if (!quiet) toast('ما انحفظ بالمكتبة — تأكد من الاتصال'); });
    }

    /** أليرتات الشاشة المفتوحة تاخذ تفريغ المكتبة (المكتبة هي المرجع). */
    function syncLibKeys() {
        if (!cur || !media.loaded) return;
        var changed = false;
        S().items.forEach(function (it) {
            if (!O.isVideoAlert(it)) return;
            var m = media.list.filter(function (x) { return x.id === it.video.id; })[0];
            if (!m || !m.key) return;
            var want = Object.assign({}, O.KEY_DEFAULT, m.key);
            if (JSON.stringify(O.keyOf(it)) !== JSON.stringify(want)) { it.key = want; changed = true; rebuildNode(it); }
        });
        if (changed) commit();
    }

    function renameMedia(m) {
        var n = window.prompt('اسم الأليرت', m.name);
        if (n == null || !n.trim() || n.trim() === m.name) return;
        api('POST', '/api/screens/media/update', { id: m.id, name: n.trim() }).then(function (d) {
            if (!d.success) { toast('ما تغيّر الاسم'); return; }
            m.name = d.media.name;
            renderPanel();
        }).catch(function () { toast('ما تغيّر الاسم'); });
    }

    /** يفتح أداة التفريغ على فيديو بالمكتبة (بدون ما يكون بالشاشة). */
    function keyLibrary(m) {
        var pseudo = { video: { id: m.id, w: m.w, h: m.h, d: m.d, name: m.name }, key: m.key ? Object.assign({}, m.key) : null };
        openKeyTool(pseudo, function (draft) { saveLibKey(m.id, draft).then(function () { renderPanel(); }); });
    }

    function libraryPane(box) {
        loadMedia();
        box.appendChild(uploadBox());
        var head = el('div', 'vy-lib-head');
        head.appendChild(el('b', null, 'أليرتاتك'));
        head.appendChild(el('span', null, media.list.length + ' / ' + media.max));
        box.appendChild(head);
        if (!media.loaded) { box.appendChild(el('div', 'ob-hint', media.failed ? 'ما قدرنا نجيب ملفاتك — حدّث الصفحة.' : 'يحمّل…')); return; }
        if (!media.list.length) { box.appendChild(el('div', 'ob-hint', 'مكتبتك فاضية. ارفع فيديو، فرّغ خلفيته، ويصير جاهز تستخدمه كأليرت بأي شاشة.')); globalLibrary(box); return; }
        var g = el('div', 'vy-libgrid');
        media.list.forEach(function (m) {
            var c = el('div', 'vy-lcard');
            c.appendChild(libThumb(m));
            var info = el('div', 'mi');
            var nb = button(m.name, 'nm', function () { renameMedia(m); });
            nb.title = 'غيّر الاسم';
            info.appendChild(nb);
            info.appendChild(el('small', null, fmtSize(m.size) + (m.w ? ' · ' + m.w + '×' + m.h : '') + ' · ' + fmtSec(m.d)));
            c.appendChild(info);
            var a = el('div', 'acts');
            a.appendChild(iconBtn('استخدمه كأليرت', 'plus', 'primary', function () { newAlertFrom(m); }));
            a.appendChild(iconBtn(m.key && m.key.on ? 'عدّل التفريغ' : 'فرّغه', 'wand', 'ghost', function () { keyLibrary(m); }));
            var rm = iconBtn('', 'trash', 'danger icon', function () { deleteMedia(m); });
            rm.title = 'حذف';
            rm.setAttribute('aria-label', 'حذف ' + m.name);
            a.appendChild(rm);
            c.appendChild(a);
            g.appendChild(c);
        });
        box.appendChild(g);
        box.appendChild(el('div', 'ob-hint', 'التفريغ ينحفظ مع الفيديو بمكتبتك — وأي أليرت يستخدمه بشاشاتك ياخذه تلقائياً.'));
        globalLibrary(box);
    }

    /** «من مكتبة فيرو»: أليرتات جاهزة ينشرها الأدمن لكل المستخدمين (مفرّغة وجاهزة). */
    function globalLibrary(box) {
        var all = libOf('alert').map(function (a) {
            return { id: a.id, name: a.name, cat: a.cat || '', w: a.w || 0, h: a.h || 0, d: a.d || a.dur || 0, size: a.size || 0, key: a.key, look: a.look || null, vol: a.vol, global: true };
        });
        if (!all.length) return;
        var head = el('div', 'vy-lib-head');
        head.appendChild(el('b', null, 'من مكتبة فيرو'));
        head.appendChild(el('span', null, String(all.length)));
        box.appendChild(head);
        // التصنيفات (من لوحة الأدمن): «الكل» + كل تصنيف فيه أليرتات
        var cats = [];
        all.forEach(function (m) { if (m.cat && cats.indexOf(m.cat) === -1) cats.push(m.cat); });
        if (libCat && cats.indexOf(libCat) === -1) libCat = '';
        if (cats.length) {
            var seg = el('div', 'ob-seg vy-libcats');
            [['', 'الكل']].concat(cats.map(function (c) { return [c, c]; })).forEach(function (c) {
                var n = c[0] ? all.filter(function (m) { return m.cat === c[0]; }).length : all.length;
                seg.appendChild(button(c[1] + ' ' + n, c[0] === libCat ? 'on' : '', function () { libCat = c[0]; renderPanel(); }));
            });
            box.appendChild(seg);
        }
        var list = libCat ? all.filter(function (m) { return m.cat === libCat; }) : all;
        var g = el('div', 'vy-libgrid');
        list.forEach(function (m) {
            var c = el('div', 'vy-lcard');
            c.appendChild(libThumb(m));
            var info = el('div', 'mi');
            info.appendChild(el('b', 'nm', m.name));
            info.appendChild(el('small', null, (m.w ? m.w + '×' + m.h + ' · ' : '') + fmtSec(m.d)));
            c.appendChild(info);
            var a = el('div', 'acts');
            a.appendChild(iconBtn('مشاهدة', 'eye', 'ghost', function () { openAlertViewer(m); }));
            // الأدمن فعّل «شكلين»: الستريمر يختار مفرّغ بالكامل أو بخلفية سودا شفافة
            if (m.look && m.look.variants) {
                a.appendChild(iconBtn('مفرّغ', 'plus', 'primary', function () { newAlertFrom(m, null, 'clear'); }));
                a.appendChild(iconBtn('بخلفية', 'plus', 'ghost', function () { newAlertFrom(m, null, 'bg'); }));
            } else a.appendChild(iconBtn('استخدمه كأليرت', 'plus', 'primary', function () { newAlertFrom(m); }));
            c.appendChild(a);
            g.appendChild(c);
        });
        box.appendChild(g);
    }

    /**
     * «الألوان والخلفية» لأليرت الفيديو: خلفية خلف الأليرت (it.vbg) بلون وشفافية وحواف،
     * وألوان الفيديو نفسه (it.vfx): درجة اللون والتشبع والسطوع. ألوان الاسم والرسالة والإطار بـ«ستايل» كل عنصر.
     */
    function lookGroup(it, root) {
        var g = group(root, 'الحجم والألوان والخلفية');
        g.appendChild(row('ملء الشاشة', toggle(Boolean(it.full), function (on) { update(it, 'full', on, true); }), false, 'الأليرت ياخذ الشاشة كاملة (1920×1080) بدل حجمه العادي'));
        function setObj(key, field, val, repaint) {
            var o = Object.assign({}, it[key] || {}); o[field] = val; it[key] = o;
            commit(); rebuildNode(it);
            if (repaint) renderPanel();
        }
        var bg = it.vbg || {};
        g.appendChild(row('خلفية خلف الأليرت', toggle(Boolean(bg.on), function (on) {
            it.vbg = Object.assign({ c: '#000000', a: 0.6, r: 0.6 }, it.vbg || {}, { on: on });
            commit(); rebuildNode(it); renderPanel();
        }), false, 'للأليرتات المفرّغة: لوح ورا الفيديو تتحكم بلونه وشفافيته'));
        if (bg.on) {
            g.appendChild(row('لون الخلفية', swatches(bg.c || '#000000', function (c) { setObj('vbg', 'c', c, true); }), true));
            var aS = slider(0, 100, 1, Math.round((bg.a == null ? 0.6 : bg.a) * 100), function (x) { setObj('vbg', 'a', Math.round(x) / 100); aR.querySelector('.ob-rval').textContent = Math.round(x) + '٪'; });
            var aR = row('شفافية الخلفية', aS, false, '0 = شفافة كاملة، 100 = لون كامل');
            aR.querySelector('.ob-rval').textContent = Math.round((bg.a == null ? 0.6 : bg.a) * 100) + '٪';
            g.appendChild(aR);
            g.appendChild(row('حواف الخلفية', slider(0, 3, 0.05, bg.r == null ? 0.6 : bg.r, function (x) { setObj('vbg', 'r', x); }), false, '0 = زوايا حادّة'));
        }
        var fx = it.vfx || {};
        g.appendChild(row('لون الأليرت', tintSwatches(fx.tint || '', function (c) { setObj('vfx', 'tint', c || null); }), true, 'ألوان جاهزة: اضغط ويتلوّن الأليرت كله'));
        g.appendChild(row('درجة اللون', slider(-180, 180, 1, fx.hue || 0, function (x) { setObj('vfx', 'hue', x); }), false, 'تغيّر ألوان الفيديو نفسه (0 = الأصلي)'));
        g.appendChild(row('التشبّع', slider(0, 2, 0.05, fx.sat == null ? 1 : fx.sat, function (x) { setObj('vfx', 'sat', x); }), false, '0 = أبيض وأسود، 1 = الأصلي'));
        g.appendChild(row('السطوع', slider(0.5, 1.5, 0.05, fx.bri == null ? 1 : fx.bri, function (x) { setObj('vfx', 'bri', x); }), false, '1 = الأصلي'));
        if (fx.hue || (fx.sat != null && fx.sat !== 1) || (fx.bri != null && fx.bri !== 1)) {
            g.appendChild(button('رجّع ألوان الفيديو الأصلية', 'ob-btn ghost', function () { it.vfx = null; commit(); rebuildNode(it); renderPanel(); }));
        }
        g.appendChild(el('div', 'ob-hint', 'ألوان الاسم والرسالة وإطار الصورة من زر «ستايل» جنب كل عنصر.'));
    }

    /** أليرت جديد من فيديو بالمكتبة (بتفريغه)، ويفتح إعداداته على طول. */
    var libCat = ''; // تصنيف «من مكتبة فيرو» المختار

    /**
     * «مشاهدة» أليرت من مكتبة فيرو: شاشة كبيرة بالصوت فوق «محاكاة بث»، تجرّب فيها الشكلين
     * والألوان الجاهزة، و«استخدمه بشاشتي» يضيفه بالشكل واللون اللي اخترته.
     */
    function openAlertViewer(m) {
        var look = m.look || {}, variant = look.variants ? 'clear' : '', tint = (look.vfx && look.vfx.tint) || '', bgMode = 'stream';
        var modal = el('div', 'vk-modal vy-viewer');
        modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-label', 'مشاهدة الأليرت');
        var boxEl = el('div', 'vk-box glass');
        modal.appendChild(boxEl);
        var hd = el('div', 'vk-head');
        var ht = el('div');
        ht.appendChild(el('h2', null, m.name));
        ht.appendChild(el('p', null, (m.cat ? m.cat + ' — ' : '') + 'من مكتبة فيرو · ' + fmtSec(m.d)));
        hd.appendChild(ht);
        var xb = button('', 'ob-x', function () { close(); });
        xb.innerHTML = svg(UI.close); xb.setAttribute('aria-label', 'إغلاق');
        hd.appendChild(xb);
        boxEl.appendChild(hd);
        var main = el('div', 'vk-main');
        boxEl.appendChild(main);
        var viewEl = el('div', 'vk-view');
        var stageEl = el('div', 'vk-stage vy-vstage bg-' + bgMode);
        var media2 = el('div', 'vk-media vy-vmedia');
        var bgl = el('div', 'vy-vbg');
        media2.appendChild(bgl);
        var v = document.createElement('video');
        v.crossOrigin = 'anonymous'; v.loop = true; v.playsInline = true; v.preload = 'auto';
        v.volume = m.vol == null ? 0.8 : m.vol;
        v.src = O.videoSrc(m.id);
        media2.appendChild(v);
        var keyer = m.key && m.key.on ? O.makeKeyer(v, function () { return Object.assign({}, O.KEY_DEFAULT, m.key); }) : null;
        if (keyer) { media2.appendChild(keyer.canvas); media2.classList.add('keyed'); }
        stageEl.appendChild(media2);
        viewEl.appendChild(stageEl);
        // التشغيل والصوت والخلفية
        var bar = el('div', 'ob-actions vy-vbar');
        bar.appendChild(button('من البداية', 'ob-btn primary', function () { v.currentTime = 0; v.play().catch(function () {}); }));
        var sndB = button('', 'ob-btn ghost', function () { v.muted = !v.muted; paintSnd(); if (!v.muted) v.play().catch(function () {}); });
        function paintSnd() { sndB.textContent = v.muted ? 'الصوت: مقفول' : 'الصوت: شغّال'; }
        bar.appendChild(sndB);
        var bgs = el('div', 'ob-seg');
        [['stream', 'محاكاة بث'], ['checker', 'شفاف'], ['dark', 'داكن']].forEach(function (b) {
            bgs.appendChild(button(b[1], b[0] === bgMode ? 'on' : '', function () {
                bgMode = b[0]; stageEl.className = 'vk-stage bg-' + bgMode;
                Array.prototype.forEach.call(bgs.children, function (x) { x.classList.toggle('on', x.textContent === b[1]); });
            }));
        });
        bar.appendChild(bgs);
        viewEl.appendChild(bar);
        main.appendChild(viewEl);
        // الشكل واللون
        var side = el('div', 'vy-vside');
        if (look.variants) {
            side.appendChild(el('div', 'ob-gtitle', 'الشكل'));
            var vs = el('div', 'ob-pills');
            [['clear', 'مفرّغ بالكامل'], ['bg', 'بخلفية سودا شفافة']].forEach(function (x) {
                vs.appendChild(button(x[1], 'ob-pill' + (variant === x[0] ? ' on' : ''), function () {
                    variant = x[0]; paint();
                    Array.prototype.forEach.call(vs.children, function (b) { b.classList.toggle('on', b.textContent === x[1]); });
                }));
            });
            side.appendChild(vs);
        }
        side.appendChild(el('div', 'ob-gtitle', 'لون الأليرت'));
        side.appendChild(tintSwatches(tint, function (c) { tint = c; paint(); }));
        side.appendChild(el('div', 'ob-hint', 'اضغط أي لون ويتلوّن الأليرت كله فيه. تقدر تغيّره بعدين من «الحجم والألوان والخلفية».'));
        var use = button('استخدمه بشاشتي', 'ob-btn primary lg', function () { close(); newAlertFrom(m, null, variant || undefined, tint); });
        use.style.width = '100%';
        side.appendChild(use);
        main.appendChild(side);
        function paint() {
            var b = look.vbg || { c: '#000000', a: 0.6, r: 0.6 };
            var showBg = variant === 'bg' || (!look.variants && b.on);
            var mm = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(b.c || '#000000') || [0, '00', '00', '00'];
            bgl.style.background = showBg ? 'rgba(' + parseInt(mm[1], 16) + ',' + parseInt(mm[2], 16) + ',' + parseInt(mm[3], 16) + ',' + (b.a == null ? 0.6 : b.a) + ')' : 'transparent';
            var f = O.vfxFilter({ vfx: Object.assign({}, look.vfx || {}, { tint: tint || null }) });
            v.style.filter = f; if (keyer) keyer.canvas.style.filter = f;
        }
        function onKey(e) { if (e.key === 'Escape') close(); }
        function close() {
            v.pause(); if (keyer) keyer.destroy();
            document.removeEventListener('keydown', onKey);
            modal.remove();
        }
        document.addEventListener('keydown', onKey);
        document.body.appendChild(modal);
        paint(); paintSnd();
        // فتحه ضغطة: يشتغل بالصوت، ولو المتصفح منعه يكمل صامت
        v.play().then(paintSnd).catch(function () { v.muted = true; paintSnd(); v.play().catch(function () {}); });
    }

    /** الألوان الجاهزة للأليرت (O.ALERT_TINTS): «الأصلي» + ألوان — كل زر يلوّن الأليرت كله. */
    function tintSwatches(current, onPick) {
        var g = el('div', 'vy-tints');
        O.ALERT_TINTS.forEach(function (t) {
            var b = button('', 'vy-tint' + ((current || '') === t.key ? ' on' : ''), function () {
                Array.prototype.forEach.call(g.children, function (x) { x.classList.remove('on'); });
                b.classList.add('on');
                onPick(t.key);
            });
            var dot = el('i');
            if (t.key) dot.style.background = t.key; else b.classList.add('orig');
            b.appendChild(dot);
            b.appendChild(el('span', null, t.label));
            b.title = t.label;
            g.appendChild(b);
        });
        return g;
    }

    /** variant (أليرت من مكتبة فيرو بشكلين): 'clear' = مفرّغ بالكامل، 'bg' = بخلفية الأدمن. tint = لون جاهز. */
    function newAlertFrom(m, kind, variant, tint) {
        var don = kind === 'donation';
        var it = O.newItem('alert', { video: { id: m.id, w: m.w, h: m.h, d: m.d, name: m.name }, events: [don ? 'donation' : 'gift'], key: m.key || null });
        // أليرت من مكتبة فيرو: الشكل اللي حدده الأدمن (الخلفية، ألوان الفيديو، ألوان العناصر وظهورها)
        if (m.look) {
            if (m.look.vbg) it.vbg = Object.assign({}, m.look.vbg);
            if (variant === 'clear') it.vbg = null;
            else if (variant === 'bg' && m.look.vbg) it.vbg.on = true;
            if (m.look.full) it.full = true;
        }
        // مستوى الصوت اللي حفظه الأدمن مع الأليرت
        if (m.vol != null) it.volume = m.vol;
        if (tint !== undefined && !(m.look && m.look.vfx)) it.vfx = tint ? { tint: tint } : null;
        if (m.look) {
            if (m.look.size) it.size = m.look.size;
            if (m.look.vfx) it.vfx = Object.assign({}, m.look.vfx);
            if (tint !== undefined) it.vfx = Object.assign({}, it.vfx || {}, { tint: tint || null });
            if (m.look.parts) Object.keys(m.look.parts).forEach(function (k) { if (it.parts[k]) it.parts[k] = Object.assign({}, it.parts[k], m.look.parts[k]); });
        }
        it.minDiamonds = 0;
        it.maxDiamonds = 0;
        if (don) { it.minAmount = 0; it.maxAmount = 0; it.amountMode = 'range'; }
        section = don ? 'donations' : 'alerts';
        addItem(it, [0.5, 0.5]);
    }

    /** قسم «الأليرتات»: أليرتات الشاشة بشروطها + أليرت جديد من المكتبة. */
    /** kind = 'donation': أليرتات الدونيشن بس (قسم «الدونيشن»)، والجديد يشتغل مع الدونيشن. */
    function videoAlertsPane(box, kind) {
        loadMedia();
        var don = kind === 'donation';
        var mine = S().items.filter(function (it) { return it.type === 'alert' && (!don || (it.events || []).indexOf('donation') !== -1); });
        box.appendChild(el('div', 'ob-gtitle', don ? 'أليرتات الدونيشن بهذي الشاشة' : 'أليرتات هذي الشاشة'));
        if (!mine.length) box.appendChild(el('div', 'ob-hint', don ? 'ما فيه أليرت دونيشن للحين — اختر فيديو من مكتبتك تحت، وبعدها حدد مبلغه.' : 'ما فيه أليرتات للحين — اختر فيديو من مكتبتك تحت.'));
        var lw = el('div', 'va-rules');
        mine.forEach(function (it) {
            var r = el('div', 'va-rule' + (it.hidden ? ' off' : ''));
            // السطر الأول: الأيقونة + الاسم كامل + تشغيل/إيقاف. الثاني: متى يشتغل + الأزرار
            var top = el('div', 'va-top');
            var li = el('span', 'ob-lic');
            li.innerHTML = svg(ic(O.isVideoAlert(it) ? 'video' : 'bell'));
            top.appendChild(li);
            var nm = el('b', 'va-name', alertName(it));
            top.appendChild(nm);
            var tg = toggle(!it.hidden, function (v) { it.hidden = !v; commit(); rebuildNode(it); renderRail(); r.classList.toggle('off', !v); });
            tg.title = 'تشغيل / إيقاف';
            tg.addEventListener('click', function (e) { e.stopPropagation(); });
            top.appendChild(tg);
            r.appendChild(top);
            var bot = el('div', 'va-bot');
            bot.appendChild(el('small', null, trigSummary(it)));
            // تسمية الأليرت بمكانه: الاسم يصير خانة، Enter أو الضغط برا يحفظ، Esc يلغي
            var editName = function (e) {
                if (e) e.stopPropagation();
                if (top.querySelector('.va-nick')) return;
                var inp = el('input', 'ob-input va-nick');
                inp.type = 'text'; inp.maxLength = 60; inp.value = it.nick || '';
                inp.placeholder = O.isVideoAlert(it) ? (it.video.name || 'اسم الأليرت') : 'اسم الأليرت';
                var done = false;
                var finish = function (save) {
                    if (done) return;
                    done = true;
                    if (save) renameAlert(it, inp.value);
                    nm.textContent = alertName(it);
                    inp.replaceWith(nm);
                };
                inp.addEventListener('click', function (ev) { ev.stopPropagation(); });
                inp.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') finish(true); else if (ev.key === 'Escape') finish(false); });
                inp.addEventListener('blur', function () { finish(true); });
                nm.replaceWith(inp);
                inp.focus(); inp.select();
            };
            var acts = el('div', 'va-acts');
            acts.appendChild(button('✎ تسمية', 'ob-pill', editName));
            acts.appendChild(button('جرّب', 'ob-pill', function (e) { e.stopPropagation(); tryAlert(it, don ? 'donation' : (it.events || ['gift'])[0]); }));
            acts.appendChild(button('إعدادات', 'ob-pill', function (e) { e.stopPropagation(); select(it.id); }));
            bot.appendChild(acts);
            r.appendChild(bot);
            r.addEventListener('click', function () { select(it.id); });
            lw.appendChild(r);
        });
        box.appendChild(lw);

        box.appendChild(el('div', 'ob-gtitle', don ? 'أليرت دونيشن جديد من مكتبتي' : 'أليرت جديد من مكتبتي'));
        if (!media.loaded) { box.appendChild(el('div', 'ob-hint', media.failed ? 'ما قدرنا نجيب مكتبتك — حدّث الصفحة.' : 'يحمّل…')); return; }
        if (!media.list.length) {
            box.appendChild(el('div', 'ob-hint', 'مكتبتك فاضية — ارفع أليرتك وفرّغه أول.'));
            box.appendChild(button('روح لمكتبتي', 'ob-btn primary', function () { pickSection('library'); }));
            return;
        }
        var g = el('div', 'vy-libgrid sm');
        media.list.forEach(function (m) {
            var c = button('', 'vy-lcard pick', function () { newAlertFrom(m, don ? 'donation' : null); });
            c.appendChild(libThumb(m));
            var info = el('div', 'mi');
            info.appendChild(el('b', null, m.name));
            c.appendChild(info);
            g.appendChild(c);
        });
        box.appendChild(g);
    }

    // «لون الخلفية» = الطريقة الجديدة (hue). color = الكروما القديم (تفريغات محفوظة قبل) ويطلع بنفس الخانة
    var KEY_MODES = [{ label: 'لون الخلفية', value: 'hue' }, { label: 'خلفية سوداء', value: 'black' }, { label: 'خلفية بيضاء', value: 'white' }, { label: 'مؤثرات مضيئة', value: 'screen' }];
    function keySummary(k) {
        if (!k.on) return 'بدون تفريغ';
        var m = k.mode === 'black' ? 'خلفية سوداء' : k.mode === 'white' ? 'خلفية بيضاء' : k.mode === 'screen' ? 'مؤثرات مضيئة' : 'لون ' + k.color;
        return 'مفرّغ: ' + m + (k.mode !== 'screen' && k.protect !== false ? ' · الشخصية محمية' : '');
    }

    function videoAlertProps(it, box) {
        var evs = Array.isArray(it.events) ? it.events : [];
        var demo = el('div', 'ob-actions');
        evs.forEach(function (k) {
            demo.appendChild(button('جرّب ' + O.ALERT_EVENTS_ALL[k].label, 'ob-btn primary', function () { tryAlert(it, k); }));
        });
        box.appendChild(demo);

        var k = O.keyOf(it);
        var kc = el('div', 'ob-card link');
        var kh = el('div', 'vk-sum');
        kh.appendChild(svgEl('wand'));
        var kt = el('div');
        kt.appendChild(el('h3', null, 'تفريغ الخلفية'));
        kt.appendChild(el('div', 'ob-hint', keySummary(k)));
        kh.appendChild(kt);
        kc.appendChild(kh);
        kc.appendChild(iconBtn('افتح أداة التفريغ', 'wand', 'primary', function () { openKeyTool(it); }));
        if (k.on) {
            // اختصار: شفافية الخلفية بس (keepBg) — الشخصية وألوان الأليرت ما تخف. نفس الخيار اللي داخل أداة التفريغ
            var bgv = Math.round((1 - (Number(k.keepBg) || 0)) * 100);
            var bgS = slider(0, 100, 1, bgv, function (x) {
                it.key = Object.assign({}, O.keyOf(it), { keepBg: Math.round(100 - x) / 100 });
                commit(); rebuildNode(it);
            });
            var bgR = row('شفافية الخلفية', bgS, false, '100 = الخلفية تختفي، 50 = نص شفافة، 0 = كاملة — الشخصية ما تتأثر');
            bgR.querySelector('.ob-rval').textContent = bgv + '٪';
            bgS.addEventListener('input', function () { bgR.querySelector('.ob-rval').textContent = bgS.value + '٪'; });
            kc.appendChild(bgR);
        }
        kc.setAttribute('data-tab', 'الشكل');

        var root = box;
        var tgBox = group(root, 'متى يشتغل');
        tgBox.appendChild(row('اسم الأليرت', nickInput(it), true, 'لك بس عشان تفرّق بين أليرتاتك — ما يطلع بالبث'));
        triggerRows(it, tgBox);
        box = group(root, 'الصوت والمدة');
        box.appendChild(row('الصوت', slider(0, 1, 0.05, it.volume == null ? 0.8 : it.volume, function (v) { it.volume = v; commit(); }), false, 'صوت الفيديو نفسه'));
        // صوت إضافي من مكتبة فيرو يشتغل مع الفيديو
        loadVyLib(function () { if (libOf('sound').length && selectedId === it.id) renderPanel(); });
        if (libOf('sound').length) {
            var snd = [{ label: 'بدون', value: '' }].concat(libOf('sound').map(function (a) { return { label: a.name, value: a.id }; }));
            box.appendChild(row('صوت من مكتبة فيرو', pills(snd, it.soundId || '', function (v) {
                if (v) { if (it.soundVol == null) it.soundVol = (libOf('sound').filter(function (a) { return a.id === v; })[0] || {}).vol; O.playAssetSound(v, it.soundVol); }
                update(it, 'soundId', v || null, true);
            }), true, 'يشتغل مع بداية الأليرت'));
            if (it.soundId) box.appendChild(row('مستوى الصوت الإضافي', slider(0, 1, 0.05, it.soundVol == null ? 0.8 : it.soundVol, function (v) { it.soundVol = v; commit(); })));
        }
        durationRows(it, box);
        // تبويب «الشكل»: الحجم أول، بعده الألوان والخلفية، وآخره التفريغ
        box = group(root, 'الحجم والمكان');
        box.appendChild(row('حجم سريع', sizeShortcuts(it), true, 'يوسّط الأليرت ويضبط حجمه على الشاشة'));
        box.appendChild(row('الحجم', slider(1, 20, 0.1, it.size, function (v) { update(it, 'size', v); })));
        lookGroup(it, root);
        root.appendChild(kc);
        box = root;
        var parts = O.partsOf(it);
        if (parts) {
            partsEditor(it, box, parts);
        } else {
            var conv = el('div', 'ob-card');
            conv.appendChild(el('h3', null, 'الصورة والاسم والرسالة'));
            conv.appendChild(el('div', 'ob-hint', 'خلّها عناصر منفصلة تحركها بأي مكان على الفيديو، كل وحدة بحجمها ولونها.'));
            conv.appendChild(button('رتّبها بنفسي', 'ob-btn primary', function () {
                it.parts = JSON.parse(JSON.stringify(O.PARTS_DEFAULT));
                it.msg = Object.assign({}, O.PART_MSGS);
                commit(); rebuildNode(it); renderPanel();
            }));
            box.appendChild(conv);
        }
        if (!parts) box = group(root, 'النص فوق الفيديو');
        if (!parts) box.appendChild(row('نص فوق الفيديو', toggle(it.showText !== false, function (v) { update(it, 'showText', v, true); }), false, 'اسم الداعم والهدية'));
        if (!parts && it.showText !== false) {
            box.appendChild(row('مكان النص', pills([{ label: 'فوق', value: 'top' }, { label: 'الوسط', value: 'middle' }, { label: 'تحت', value: 'bottom' }], it.textPos || 'bottom', function (v) { update(it, 'textPos', v, true); })));
            it.msg = it.msg || {};
            evs.forEach(function (x) {
                box.appendChild(row('نص ' + O.ALERT_EVENTS_ALL[x].label, textInput(it.msg[x] || O.ALERT_EVENTS_ALL[x].msg, 80, function (v) {
                    it.msg[x] = v; commit(); rebuildNode(it);
                }), true));
            });
            box.appendChild(row('لون النص', swatches(it.color, function (c) { update(it, 'color', c, true); }), true));
            box.appendChild(el('div', 'ob-hint', 'بالنص: {name} اسم المشاهد، {gift} اسم الهدية، {count} العدد، {diamonds} الماس.'));
        }
        root.appendChild(el('div', 'ob-hint', 'الفيديو: ' + (it.video.name || '') + ' · ' + fmtDur(it.video.d) + '. الأحداث اللي تجي وقت الأليرت تنتظر دورها.'));
    }

    /** أزرار تضبط حجم الأليرت على الشاشة (حسب أبعاد الفيديو واتجاه الشاشة) وتوسّطه. */
    function sizeShortcuts(it) {
        var w = el('div', 'ob-pills');
        [['ملء الشاشة', 1], ['نص الشاشة', 0.5], ['ثلث', 0.34]].forEach(function (x) {
            w.appendChild(button(x[0], 'ob-pill', function () {
                var vw = Number(it.video.w) || 16, vh = Number(it.video.h) || 9;
                var wEm = 18 * Math.min(1, vw / vh), hEm = 18 * Math.min(1, vh / vw);
                var Fw = orientNow() === 'l' ? 1920 : 1080, Fh = orientNow() === 'l' ? 1080 : 1920;
                var size = x[1] * Math.min(Fw / wEm, Fh / hEm) * 100 / Math.min(Fw, Fh);
                it.size = Math.round(size * 100) / 100;
                it.pos[curKey()] = { x: 0.5, y: 0.5 };
                commit(); rebuildNode(it); renderPanel();
            }));
        });
        w.appendChild(button('بالوسط', 'ob-pill', function () { it.pos[curKey()] = { x: 0.5, y: 0.5 }; commit(); placeNode(it); }));
        return w;
    }

    /** مدة أليرت الفيديو: تلقائي (مدة الفيديو) أو مخصصة، ووش يصير لو أطول من الفيديو. */
    function durationRows(it, box) {
        var vd = Number(it.video.d) || 0;
        var own = Number(it.vlen) > 0;
        box.appendChild(row('مدة الأليرت', pills([{ label: 'تلقائي' + (vd ? ' (' + fmtSec(vd) + ')' : ''), value: 'auto' }, { label: 'أحددها', value: 'own' }], own ? 'own' : 'auto', function (v) {
            if (v === 'auto') delete it.vlen;
            else it.vlen = Math.max(1, Math.round((vd || 5) * 2) / 2);
            commit(); rebuildNode(it); renderPanel();
        }), true, vd ? 'مدة الفيديو ' + fmtSec(vd) : 'تنحسب من الفيديو'));
        if (!own) return;
        var lab = el('b', 'va-durv', fmtSec(it.vlen));
        var s = slider(1, 60, 0.5, it.vlen, function (v) { it.vlen = v; lab.textContent = fmtSec(v); commit(); });
        s.addEventListener('change', function () { renderPanel(); });
        var wrap = el('div', 'va-dur');
        wrap.appendChild(button('−', 'ob-pill', function () { it.vlen = Math.max(1, it.vlen - 0.5); commit(); renderPanel(); }));
        wrap.appendChild(s);
        wrap.appendChild(button('+', 'ob-pill', function () { it.vlen = Math.min(60, it.vlen + 0.5); commit(); renderPanel(); }));
        wrap.appendChild(lab);
        box.appendChild(row('المدة', wrap, true, 'تنقصها تنقص الفيديو، وتزودها يكمل بعد نهايته'));
        if (vd && it.vlen > vd + 0.05) {
            box.appendChild(row('بعد نهاية الفيديو', pills([{ label: 'يوقف على آخر لقطة', value: 'hold' }, { label: 'يعيد الفيديو', value: 'loop' }], it.vend === 'loop' ? 'loop' : 'hold', function (v) {
                update(it, 'vend', v, true);
            }), true));
        }
    }
    function fmtSec(d) { d = Math.round((Number(d) || 0) * 10) / 10; return (d % 1 ? d.toFixed(1) : String(d)) + ' ث'; }

    var PART_NAMES = { avatar: 'الصورة', name: 'الاسم', msg: 'الرسالة' };
    var partSel = 'name';
    var partOpen = null; // العنصر اللي ستايله مفتوح تحت صفه (زر «ستايل»)
    // حدود حجم كل عنصر (em): الصورة أكبر من النصوص
    var PART_RANGE = { avatar: [1, 8], name: [0.4, 3], msg: [0.4, 3] };

    /**
     * ترتيب الصورة والاسم والرسالة فوق الفيديو: معاينة صغيرة بنفس النسب،
     * تسحب كل عنصر لمكانه (أو تحركه بالأسهم)، ولكل عنصر خط ولون وحجم ووقت ظهور واختفاء.
     */
    function partsEditor(it, box, parts) {
        var card = el('div', 'ob-card va-parts');
        card.appendChild(el('h3', null, 'الصورة والاسم والرسالة'));
        card.appendChild(el('div', 'ob-hint', 'على شاشة البث فوق: اسحب الصورة أو الاسم أو الرسالة لمكانها، وكبّرها أو صغّرها من النقطة اللي بزاويتها أو بعجلة الماوس. واضغط أي وحدة تعدّل ستايلها هنا.'));
        var vw = Number(it.video.w) || 16, vh = Number(it.video.h) || 9;
        var wEm = 18 * Math.min(1, vw / vh);
        var lay = el('div', 'va-lay');
        lay.style.aspectRatio = vw + ' / ' + vh;
        if (vh > vw) lay.style.width = Math.round(220 * vw / vh) + 'px';
        // وضع التعديل: الترتيب على شاشة البث نفسها والمعاينة الصغيرة مخفية — ما نحمّل فيها الفيديو ولا التفريغ
        // (كانت تحمّل الفيديو كامل مع كل تعديل وهي مخفية، فالأليرت الطويل يعلق). نقرا بس مدته لو ناقصة
        var lite = app.classList.contains('focus') || focusOn();
        var v = document.createElement('video');
        v.crossOrigin = 'anonymous'; v.muted = true; v.playsInline = true; v.preload = lite ? 'metadata' : 'auto';
        if (!lite || !(Number(it.video.d) > 0)) v.src = O.videoSrc(it.video.id);
        lay.appendChild(v);
        v.addEventListener('loadeddata', function () { if (v.paused && !v.currentTime) { try { v.currentTime = 0.6; } catch (e) { /* ignore */ } } }, { once: true });
        // مدة الفيديو تلقائي: لو الأليرت قديم وما فيه مدة، ناخذها من الفيديو ونحفظها
        v.addEventListener('loadedmetadata', function () {
            if (!(Number(it.video.d) > 0) && isFinite(v.duration) && v.duration > 0) {
                it.video.d = Math.round(v.duration * 100) / 100;
                commit(); renderPanel();
            }
        }, { once: true });
        var k = O.keyOf(it);
        if (k.on && !lite) {
            var kr = O.makeKeyer(v, function () { return O.keyOf(it); });
            if (kr) { lay.appendChild(kr.canvas); lay.className += ' keyed'; kr.onfail = function () { lay.classList.remove('keyed'); }; }
        }
        card.appendChild(lay);

        // تشغيل المعاينة بالتوقيت
        var bar = el('div', 'va-play');
        var playB = button('▶ شغّل', 'ob-pill', function () { playing ? stopPlay() : startPlay(); });
        var clock = el('span', 'va-clock', '0.0 ث');
        bar.appendChild(playB);
        bar.appendChild(clock);
        card.appendChild(bar);
        var playing = false, t0 = 0, raf = 0;
        function len() { return O.videoAlertLen(it) || Number(it.video.d) || 5; }
        function showAt(t) {
            Object.keys(chips).forEach(function (key) {
                var p = O.partsOf(it)[key], c = chips[key];
                var vis = t == null || (t >= (Number(p.t) || 0) && (!(Number(p.e) > 0) || t < Number(p.e)));
                c.classList.toggle('va-off', !vis);
            });
        }
        function tick() {
            if (!playing) return;
            // اللوحة انعاد رسمها: نوقف الفيديو القديم بدل ما يكمل بالخلفية
            if (!lay.isConnected) { playing = false; v.pause(); v.removeAttribute('src'); v.load(); return; }
            var t = (performance.now() - t0) / 1000;
            if (t >= len()) { stopPlay(); return; }
            var vd = Number(it.video.d) || v.duration || 0;
            if (vd && t > vd && it.vend === 'loop' && v.ended) { v.currentTime = 0; v.play().catch(function () {}); }
            clock.textContent = t.toFixed(1) + ' / ' + fmtSec(len());
            showAt(t);
            raf = requestAnimationFrame(tick);
        }
        function startPlay() {
            playing = true; playB.textContent = '■ وقّف';
            try { v.currentTime = 0; } catch (e) { /* ignore */ }
            v.play().catch(function () {});
            t0 = performance.now();
            tick();
        }
        function stopPlay() {
            playing = false; playB.textContent = '▶ شغّل';
            cancelAnimationFrame(raf);
            v.pause();
            try { v.currentTime = 0.6; } catch (e) { /* ignore */ }
            clock.textContent = fmtSec(len());
            showAt(null);
        }
        clock.textContent = fmtSec(len());

        // نفس المثال اللي تطلع فيه المعاينة و«جرّب» (O.partsSample) — الطول والمكان يتطابقون
        var ev = O.partsSample(it);
        var chips = {};
        function emPx() { return lay.clientWidth / wEm; }
        function paintChip(key) {
            var p = O.partsOf(it)[key], c = chips[key];
            if (!c) return;
            c.style.display = p.on ? '' : 'none';
            c.style.left = p.x + '%';
            c.style.top = p.y + '%';
            c.classList.toggle('sel', key === partSel);
            var px = emPx();
            if (key === 'avatar') {
                // نفس شكل وإطار الصورة على البث: إطار بشكل الصورة (لونه) والصورة داخله بنفس الشكل
                c.style.width = c.style.height = (p.s * px) + 'px';
                var shp = O.AVATAR_SHAPES.filter(function (q) { return q.key === (p.sh || 'circle'); })[0] || O.AVATAR_SHAPES[0];
                var af = c.querySelector('.va-av-f'), ai = c.querySelector('.va-av-i');
                [af, ai].forEach(function (q) { q.style.clipPath = q.style.webkitClipPath = shp.cp || ''; q.style.borderRadius = shp.cp ? '' : shp.br; });
                af.style.background = 'transparent';
                af.className = 'va-av-f' + (O.loopOf(p) ? ' agp-so-vloop abs lp-' + O.loopOf(p) : '');
                ai.style.inset = '0';
                c.style.filter = '';
                // الإطار المتحرك: نفس رسمة البث حول الصورة
                var oldSw = c.querySelector('.vav-swirl');
                if (oldSw) oldSw.remove();
                var fxEl = O.avatarFx(p);
                if (fxEl) c.appendChild(fxEl);
            }
            else {
                c.style.fontSize = (p.s * px) + 'px'; c.style.color = p.c;
                // ستايل النص (حدود، نيون، ذهبي…) بنفس كلاسات البث
                var tx = c.querySelector('.agp-so-tx');
                tx.className = 'agp-so-tx' + (p.st ? ' s-' + p.st : '') + (O.loopOf(p) ? ' agp-so-vloop lp-' + O.loopOf(p) : '');
                tx.style.color = p.c || '#fff';
                tx.style.setProperty('--agp-so-c', p.c || '#fff');
                c.style.textShadow = p.st ? 'none' : '';
                // بدون ستايل، البث يكتب النص مباشرة بدون هوامش (partText) — نفس الشي هنا عشان الحجم يتطابق
                tx.style.padding = p.st ? '' : '0';
                var f = O.fontOf(p.f || 'notokufi'); O.loadFont(f);
                c.style.fontFamily = O.fontStack(f); c.style.fontWeight = String(Math.max(700, f.b));
            }
        }
        [['avatar', ''], ['name', ev.user], ['msg', (it.msg && it.msg[ev.type]) || O.PART_MSGS[ev.type]]].forEach(function (x) {
            var c = el('div', 'va-chip va-' + x[0]);
            if (x[0] === 'avatar') {
                var af = el('span', 'va-av-f'), ai = el('span', 'va-av-i');
                ai.appendChild(el('span', null, 'ا'));
                af.appendChild(ai);
                c.appendChild(af);
            } else {
                c.appendChild(el('span', 'agp-so-tx', x[0] === 'msg' ? O.fillMsg(x[1], ev) : x[1]));
            }
            c.title = PART_NAMES[x[0]];
            chips[x[0]] = c;
            lay.appendChild(c);
            c.addEventListener('pointerdown', function (e) {
                e.preventDefault();
                c.setPointerCapture(e.pointerId);
                c.classList.add('drag');
                var moved = false;
                function mv(ev2) {
                    moved = true;
                    var r = lay.getBoundingClientRect();
                    var px2 = Math.max(0, Math.min(100, (ev2.clientX - r.left) / r.width * 100));
                    var py2 = Math.max(0, Math.min(100, (ev2.clientY - r.top) / r.height * 100));
                    it.parts[x[0]] = Object.assign({}, O.partsOf(it)[x[0]], { x: Math.round(px2 * 10) / 10, y: Math.round(py2 * 10) / 10 });
                    paintChip(x[0]);
                }
                function up() {
                    c.classList.remove('drag');
                    c.removeEventListener('pointermove', mv);
                    c.removeEventListener('pointerup', up);
                    c.removeEventListener('pointercancel', up);
                    if (moved) { commit(); rebuildNode(it); }
                    if (partSel !== x[0] || (!moved && partOpen !== x[0])) { partSel = x[0]; if (!moved) partOpen = x[0]; renderPanel(); }
                }
                c.addEventListener('pointermove', mv);
                c.addEventListener('pointerup', up);
                c.addEventListener('pointercancel', up);
            });
        });
        requestAnimationFrame(function () { Object.keys(chips).forEach(paintChip); });

        // خط الوقت: متى يطلع ويختفي كل عنصر
        var tl = el('div', 'va-tl');
        var L = len();
        Object.keys(PART_NAMES).forEach(function (key) {
            var p = parts[key];
            var r = el('div', 'va-tlr' + (key === partSel ? ' sel' : '') + (p.on ? '' : ' off'));
            r.appendChild(el('span', 'va-tln', PART_NAMES[key]));
            var track = el('div', 'va-tlt');
            var a = Math.min(1, (Number(p.t) || 0) / L), b = Number(p.e) > 0 ? Math.min(1, Number(p.e) / L) : 1;
            var fill = el('i');
            fill.style.insetInlineStart = (a * 100) + '%';
            fill.style.width = Math.max(2, (b - a) * 100) + '%';
            track.appendChild(fill);
            r.appendChild(track);
            r.addEventListener('click', function () { partSel = key; renderPanel(); });
            tl.appendChild(r);
        });
        card.appendChild(tl);
        box.appendChild(card);

        function setPart(key, field, val, repaint) {
            it.parts[key] = Object.assign({}, O.partsOf(it)[key]);
            it.parts[key][field] = val;
            commit();
            rebuildNode(it);
            paintChip(key);
            if (repaint) renderPanel();
        }

        // ١) العناصر: الصورة والاسم والرسالة — كل وحدة بحجمها ومفتاحها وزر «ستايل» يفتح شكلها وحركاتها تحت صفها
        var gEl = group(box, 'العناصر', 'الحجم والستايل لكل وحدة');
        var linked = !!it.partsLink;
        gEl.appendChild(row('مقاس موحّد', toggle(linked, function (val) { it.partsLink = val; commit(); renderPanel(); }), false,
            linked ? 'تغيّر حجم وحدة والباقي يكبر ويصغر معها' : 'شغّله وكبّر أو صغّر وحدة، والباقي يتبعها'));
        var sizeSl = {};
        /** الحجم الموحّد: كل العناصر تتغيّر بنفس نسبة العنصر اللي تحركه (كل وحدة داخل حدودها). */
        function setSize(k2, val) {
            if (!linked) { setPart(k2, 's', val); return; }
            var old = Number(O.partsOf(it)[k2].s) || val;
            var f = val / old;
            Object.keys(PART_NAMES).forEach(function (k3) {
                var q3 = Object.assign({}, O.partsOf(it)[k3]);
                var rg = PART_RANGE[k3];
                q3.s = k3 === k2 ? val : Math.round(Math.max(rg[0], Math.min(rg[1], (Number(q3.s) || rg[0]) * f)) * 100) / 100;
                it.parts[k3] = q3;
                if (k3 !== k2 && sizeSl[k3]) { sizeSl[k3].value = q3.s; sizeSl[k3].dispatchEvent(new Event('input')); }
                paintChip(k3);
            });
            commit(); rebuildNode(it);
        }
        var syncing = false;
        Object.keys(PART_NAMES).forEach(function (k2) {
            var q = parts[k2];
            var open = partOpen === k2;
            var r = el('div', 'ob-row va-el' + (k2 === partSel ? ' sel' : '') + (q.on ? '' : ' off') + (open ? ' open' : ''));
            var lb = button('', 'va-el-n', function () { partSel = k2; partOpen = open ? null : k2; renderPanel(); });
            lb.appendChild(el('b', null, PART_NAMES[k2]));
            lb.appendChild(el('small', null, q.on ? (linked ? 'مقاس موحّد' : 'حجمها لحالها') : 'مخفية'));
            r.appendChild(lb);
            var ctl = el('div', 'va-el-c');
            var rg = PART_RANGE[k2];
            var sl = slider(rg[0], rg[1], 0.05, q.s, function (val) { if (!syncing) { syncing = true; setSize(k2, val); syncing = false; } });
            sizeSl[k2] = sl;
            var sz = withValue(sl);
            if (!q.on) sz.classList.add('dis');
            sl.setAttribute('aria-label', 'حجم ' + PART_NAMES[k2]);
            ctl.appendChild(sz);
            var sb = button('', 'va-sty-b' + (open ? ' on' : ''), function () { partSel = k2; partOpen = open ? null : k2; renderPanel(); });
            sb.appendChild(svgEl('wand'));
            sb.appendChild(el('span', null, 'ستايل'));
            sb.setAttribute('aria-expanded', open ? 'true' : 'false');
            sb.setAttribute('aria-label', 'ستايل ' + PART_NAMES[k2]);
            if (!q.on) sb.disabled = true;
            ctl.appendChild(sb);
            ctl.appendChild(toggle(q.on, function (val) { if (!val && partOpen === k2) partOpen = null; setPart(k2, 'on', val, true); }));
            r.appendChild(ctl);
            gEl.appendChild(r);
            if (open && q.on) gEl.appendChild(partStyle(k2));
        });

        // ٢) وقت الظهور: خيار واحد للصورة والاسم والرسالة كلها (it.partsTime)
        var pt = it.partsTime || { t: parts.avatar.t || 0, e: parts.avatar.e || 0 };
        function setTime(field, val, rerender) {
            it.partsTime = Object.assign({ t: pt.t || 0, e: pt.e || 0 }, it.partsTime || {});
            it.partsTime[field] = val;
            commit(); rebuildNode(it);
            if (rerender) renderPanel();
        }
        var gT = group(box, 'وقت الظهور بالأليرت', 'الثلاثة مع بعض');
        var tLab = el('b', 'va-durv', fmtSec(pt.t || 0));
        var tw = el('div', 'va-dur');
        var ts = slider(0, Math.max(1, L), 0.1, Number(pt.t) || 0, function (val) { tLab.textContent = fmtSec(val); setTime('t', val); });
        ts.addEventListener('change', function () { renderPanel(); });
        tw.appendChild(ts);
        tw.appendChild(tLab);
        gT.appendChild(row('تطلع بعد', tw, true, 'من بداية الأليرت'));
        var eOn = Number(pt.e) > 0;
        gT.appendChild(row('تختفي', pills([{ label: 'مع نهاية الأليرت', value: 0 }, { label: 'بوقت أحدده', value: 1 }], eOn ? 1 : 0, function (val) {
            setTime('e', val ? Math.min(L, Math.max((Number(pt.t) || 0) + 1, L - 1)) : 0, true);
        }), true));
        if (eOn) {
            var eLab = el('b', 'va-durv', fmtSec(pt.e));
            var ew = el('div', 'va-dur');
            var es = slider(0.5, Math.max(1, L), 0.1, Number(pt.e), function (val) { eLab.textContent = fmtSec(val); setTime('e', val); });
            es.addEventListener('change', function () { renderPanel(); });
            ew.appendChild(es);
            ew.appendChild(eLab);
            gT.appendChild(row('تختفي عند', ew, true));
        }

        /** ستايل العنصر (يفتح تحت صفه): المكان، والشكل/الإطار أو الخط وستايل النص، واللون، وحركة الظهور والحركة المستمرة. */
        function partStyle(key) {
            var p = O.partsOf(it)[key], nm = PART_NAMES[key];
            var gS = el('div', 'va-sty');
            gS.appendChild(el('div', 'va-sty-h', 'ستايل ' + nm));
            var nudge = el('div', 'va-nudge');
            [['↑', 0, -1, 'فوق'], ['↓', 0, 1, 'تحت'], ['→', 1, 0, 'يمين'], ['←', -1, 0, 'يسار']].forEach(function (d) {
                var b = button(d[0], 'ob-pill', function () {
                    var q = O.partsOf(it)[key];
                    it.parts[key] = Object.assign({}, q, { x: Math.max(0, Math.min(100, Math.round((q.x + d[1]) * 10) / 10)), y: Math.max(0, Math.min(100, Math.round((q.y + d[2]) * 10) / 10)) });
                    commit(); rebuildNode(it); paintChip(key);
                });
                b.setAttribute('aria-label', d[3]);
                nudge.appendChild(b);
            });
            nudge.appendChild(button('بالنص', 'ob-pill', function () { setPart(key, 'x', 50); }));
            gS.appendChild(row('المكان', nudge, true, 'كل ضغطة تحرك 1٪ — أو اسحبه بالمعاينة'));
            if (key === 'avatar') {
                var sg = el('div', 'ob-shapes');
                O.AVATAR_SHAPES.forEach(function (shp) {
                    var sb = button('', 'ob-shape' + ((p.sh || 'circle') === shp.key ? ' on' : ''), function () { setPart(key, 'sh', shp.key, true); });
                    var sw = el('span', 'ob-shape-i');
                    if (shp.cp) sw.style.clipPath = sw.style.webkitClipPath = shp.cp; else sw.style.borderRadius = shp.br;
                    sb.appendChild(sw);
                    sb.appendChild(el('span', null, shp.label));
                    sg.appendChild(sb);
                });
                gS.appendChild(row('شكل الصورة', sg, true));
                var curFr = O.avatarFrame(p.fr);
                gS.appendChild(row('إطار الصورة', pills(opts(O.AVATAR_FRAMES), curFr, function (val) {
                    // لكل إطار لونه الأول: لو اللون أبيض أو لون الإطار السابق الأصلي، ينحط لون الإطار الجديد
                    var pc = String(p.c || '').toLowerCase();
                    var next = { fr: val, fm: undefined };
                    if (O.FX_DEFAULT_COLORS[val] && (!pc || pc === '#ffffff' || pc === '#fff' || pc === String(O.FX_DEFAULT_COLORS[curFr] || '').toLowerCase())) next.c = O.FX_DEFAULT_COLORS[val];
                    it.parts[key] = Object.assign({}, O.partsOf(it)[key], next);
                    commit(); rebuildNode(it); paintChip(key); renderPanel();
                }), true));
                if (curFr !== 'none' && curFr !== 'asset') {
                    var isSw = curFr === 'swirl';
                    var mos = isSw ? O.SWIRL_MOTIONS : O.FX_MOTIONS, mo = p.fm && mos.some(function (x) { return x.key === p.fm; }) ? p.fm : mos[0].key;
                    gS.appendChild(row('سماكة الإطار', slider(0.3, 3, 0.05, Number(p.fw) || 1, function (v) { setPart(key, 'fw', v); })));
                    gS.appendChild(row('حركة الإطار', pills(opts(mos), mo, function (val) { setPart(key, 'fm', val, true); }), true));
                    if (mo !== 'none') gS.appendChild(row('سرعة الحركة', pills([{ label: 'هادية', value: 'slow' }, { label: 'عادية', value: 'normal' }, { label: 'سريعة', value: 'fast' }], p.fsp || 'normal', function (val) { setPart(key, 'fsp', val, true); })));
                }
                // إطارات من مكتبة فيرو (صورة فوق صورة الداعم)
                loadVyLib(function () { if (libOf('frame').length) renderPanel(); });
                if (libOf('frame').length) {
                    var fg = el('div', 'vy-tplgrid');
                    libOf('frame').forEach(function (a) {
                        var fb = button('', 'ob-fbtn vy-frm' + (p.fr === 'asset' && p.fa === a.id ? ' on' : ''), function () {
                            it.parts.avatar = Object.assign({}, O.partsOf(it).avatar, { fr: 'asset', fa: a.id, fs: a.fscale || 1.3 });
                            commit(); rebuildNode(it); renderPanel();
                        });
                        var fi = el('img'); fi.src = O.assetUrl(a.id); fi.alt = ''; fi.loading = 'lazy';
                        fb.appendChild(fi);
                        fb.appendChild(el('span', null, a.name));
                        fg.appendChild(fb);
                    });
                    gS.appendChild(row('إطارات من فيرو', fg, true));
                    if (p.fr === 'asset') gS.appendChild(row('حجم الإطار', slider(1, 2.5, 0.05, p.fs || 1.3, function (v) { setPart(key, 'fs', v); })));
                }
            }
            gS.appendChild(row(key === 'avatar' ? 'لون الإطار' : 'لون ' + nm, swatches(p.c, function (c) { setPart(key, 'c', c, true); }), true));
            if (key !== 'avatar') {
                gS.appendChild(row('ستايل النص', pills([{ label: 'عادي', value: '' }].concat(opts(O.TEXT_STYLES).filter(function (x) { return x.value !== 'plain'; })), p.st || '', function (val) { setPart(key, 'st', val, true); }), true, 'حدود، نيون، ذهبي، نار…'));
                var g = el('div', 'ob-fgrid');
                var curF = p.f || 'notokufi';
                O.FONTS.forEach(function (f) {
                    O.loadFont(f);
                    var fb = button('', 'ob-fbtn' + (f.key === O.fontOf(curF).key ? ' on' : ''), function () { setPart(key, 'f', f.key, true); });
                    var sample = el('span', null, key === 'name' ? 'أيمن' : 'شكراً');
                    sample.style.fontFamily = O.fontStack(f);
                    sample.style.fontWeight = String(f.b);
                    fb.appendChild(sample);
                    fb.appendChild(el('span', null, f.label));
                    g.appendChild(fb);
                });
                gS.appendChild(row('الخط', g, true));
            }
            gS.appendChild(row('حركة الظهور', pills(opts(O.PART_ANIMS), p.a || 'fade', function (val) { setPart(key, 'a', val, true); }), true, 'كيف تدخل أول ما تطلع'));
            gS.appendChild(row('حركة مستمرة', pills(opts(O.PART_LOOPS.filter(function (x) { return !x.only || x.only === (key === 'avatar' ? 'avatar' : 'text'); })), O.loopOf(p) || 'none', function (val) { setPart(key, 'lp', val === 'none' ? '' : val, true); }), true, 'تتكرر طول ما هي ظاهرة'));
            return gS;
        }

        // ٤) نص الرسالة
        var gM = group(box, 'نص الرسالة');
        var evs = Array.isArray(it.events) ? it.events : [];
        it.msg = it.msg || {};
        evs.forEach(function (x) {
            gM.appendChild(row('رسالة ' + O.ALERT_EVENTS_ALL[x].label, textInput(it.msg[x] || O.PART_MSGS[x], 80, function (val) {
                it.msg[x] = val; commit(); rebuildNode(it);
            }), true));
        });
        gM.appendChild(el('div', 'ob-hint', 'بالرسالة: {gift} اسم الهدية، {count} العدد، {diamonds} الماس، {name} الاسم.'));
        var back = button('رجّع للنص البسيط', 'ob-btn ghost', function () { delete it.parts; it.msg = {}; commit(); rebuildNode(it); renderPanel(); });
        back.setAttribute('data-tab', 'النصوص');
        box.appendChild(back);
    }

    /* أداة التفريغ: معاينة كبيرة + لون/أسود/أبيض/مؤثرات + حماية الشخصية + قطّارة + تلقائي + القوة والنعومة والتقليص والانعكاس */
    function openKeyTool(it, onSave) {
        var draft = O.keyOf(it);
        if (!draft.on) draft.on = true;
        var orig = JSON.stringify(O.keyOf(it));
        var before = false, picking = false, bgMode = 'checker';

        var modal = el('div', 'vk-modal');
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'أداة تفريغ الأليرت');
        var boxEl = el('div', 'vk-box glass');
        modal.appendChild(boxEl);

        var hd = el('div', 'vk-head');
        var ht = el('div');
        ht.appendChild(el('h2', null, 'أداة تفريغ الأليرت'));
        ht.appendChild(el('p', null, (it.video.name || 'فيديو') + ' — يشيل خلفية الفيديو وتطلع شفافة على البث'));
        hd.appendChild(ht);
        var xb = button('', 'ob-x', function () { close(false); });
        xb.innerHTML = svg(UI.close);
        xb.setAttribute('aria-label', 'إغلاق');
        hd.appendChild(xb);
        boxEl.appendChild(hd);

        var main = el('div', 'vk-main');
        boxEl.appendChild(main);

        // المعاينة
        var viewEl = el('div', 'vk-view');
        var stageEl = el('div', 'vk-stage bg-checker');
        var media2 = el('div', 'vk-media');
        var v = document.createElement('video');
        v.crossOrigin = 'anonymous';
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        v.preload = 'auto';
        v.src = O.videoSrc(it.video.id);
        media2.appendChild(v);
        var keyer = O.makeKeyer(v, function () { return draft; });
        var warn = null;
        if (keyer) {
            media2.appendChild(keyer.canvas);
            keyer.onfail = function () { paintKeyed(); showWarn('ما قدرنا نقرأ الفيديو للتفريغ (إعدادات السيرفر). التفريغ بيشتغل على البث لو السيرفر يسمح.'); };
        }
        stageEl.appendChild(media2);
        var pickHint = el('div', 'vk-pickhint', 'اضغط على لون الخلفية بالفيديو');
        stageEl.appendChild(pickHint);
        viewEl.appendChild(stageEl);
        function showWarn(t) { if (!warn) { warn = el('div', 'ob-warn'); viewEl.insertBefore(warn, viewEl.firstChild); } warn.textContent = t; }
        if (!keyer) showWarn('متصفحك ما يدعم التفريغ (WebGL). التفريغ بيشتغل بـOBS وTikTok LIVE Studio عادي.');

        // شريط التشغيل
        var bar = el('div', 'vk-bar');
        var playB = button('', 'ob-btn ghost icon', function () { if (v.paused) v.play().catch(function () {}); else v.pause(); });
        playB.setAttribute('aria-label', 'تشغيل / إيقاف');
        var seek = document.createElement('input');
        seek.type = 'range';
        seek.className = 'ob-range vk-seek';
        seek.min = 0; seek.max = 1000; seek.value = 0;
        seek.setAttribute('aria-label', 'مكان التشغيل');
        seek.addEventListener('input', function () { if (v.duration) { v.pause(); v.currentTime = v.duration * seek.value / 1000; } });
        var tm = el('span', 'vk-time', '0:00');
        var cmp = button('قبل / بعد', 'ob-btn ghost', function () {});
        cmp.title = 'اضغط مطوّل تشوف الفيديو الأصلي';
        function setBefore(b) { before = b; cmp.classList.toggle('on', b); paintKeyed(); }
        cmp.addEventListener('pointerdown', function () { setBefore(true); });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (t) { cmp.addEventListener(t, function () { if (before) setBefore(false); }); });
        var bgs = el('div', 'ob-seg vk-bgs');
        var bgList = [['checker', 'شفاف'], ['stream', 'محاكاة بث'], ['dark', 'داكن'], ['light', 'فاتح'], ['game', 'لعبة']];
        if (localBg) bgList.push(['mine', 'صورتك']);
        bgList.forEach(function (b) {
            bgs.appendChild(button(b[1], b[0] === bgMode ? 'on' : '', function () {
                bgMode = b[0];
                stageEl.className = 'vk-stage bg-' + bgMode + (picking ? ' picking' : '');
                stageEl.style.backgroundImage = bgMode === 'mine' ? 'url("' + localBg + '")' : '';
                Array.prototype.forEach.call(bgs.children, function (x) { x.classList.toggle('on', x.textContent === b[1]); });
            }));
        });
        bar.appendChild(playB);
        bar.appendChild(seek);
        bar.appendChild(tm);
        bar.appendChild(cmp);
        bar.appendChild(bgs);
        viewEl.appendChild(bar);
        main.appendChild(viewEl);
        function paintPlay() { playB.innerHTML = svg(ic(v.paused ? 'play' : 'pause')); }
        v.addEventListener('play', paintPlay);
        v.addEventListener('pause', paintPlay);
        v.addEventListener('timeupdate', function () {
            if (v.duration) seek.value = Math.round(v.currentTime / v.duration * 1000);
            tm.textContent = fmtDur(v.currentTime) + ' / ' + fmtDur(v.duration);
        });
        paintPlay();
        v.play().catch(function () {});

        // قراءة ألوان من الفريم الحالي (للقطّارة والتلقائي)
        var probe = document.createElement('canvas');
        function frameData() {
            if (!v.videoWidth) return null;
            probe.width = v.videoWidth;
            probe.height = v.videoHeight;
            var cx = probe.getContext('2d', { willReadFrequently: true });
            try { cx.drawImage(v, 0, 0); return cx.getImageData(0, 0, probe.width, probe.height); } catch (e) { return null; }
        }
        function avgAt(img, x, y, r) {
            var s2 = [0, 0, 0], n = 0;
            for (var yy = Math.max(0, y - r); yy <= Math.min(img.height - 1, y + r); yy++) {
                for (var xx = Math.max(0, x - r); xx <= Math.min(img.width - 1, x + r); xx++) {
                    var i = (yy * img.width + xx) * 4;
                    s2[0] += img.data[i]; s2[1] += img.data[i + 1]; s2[2] += img.data[i + 2]; n++;
                }
            }
            return n ? [s2[0] / n, s2[1] / n, s2[2] / n] : [0, 0, 0];
        }
        function hex(rgb) { return '#' + rgb.map(function (c) { return ('0' + Math.round(c).toString(16)).slice(-2); }).join(''); }
        function lum(rgb) { return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255; }
        function sat(rgb) { var mx = Math.max.apply(null, rgb), mn = Math.min.apply(null, rgb); return mx ? (mx - mn) / mx : 0; }

        /**
         * تفريغ تلقائي: يقرأ 5 لحظات من الفيديو (مو بس الفريم الحالي)، ياخذ لون الخلفية من
         * الأطراف، ويقرر: خلفية داكنة + محتوى ملوّن متوهّج (برق، نار، ضوء) = «مؤثرات مضيئة»
         * مع طرح لون الخلفية؛ خلفية داكنة + شخصية = «خلفية سوداء» مع حماية الشخصية؛
         * فاتحة = بيضاء؛ غير كذا = كروما باللون نفسه.
         */
        function autoKey() {
            if (!v.duration || !v.videoWidth) { toast('انتظر الفيديو يحمّل'); return; }
            var wasPaused = v.paused, back = v.currentTime;
            v.pause();
            var times = [0.12, 0.3, 0.5, 0.7, 0.88].map(function (f) { return f * v.duration; });
            var corners = [], center = [], glowSat = 0, glowN = 0, brightN = 0, allN = 0;
            toast('يحلّل الفيديو…');
            (function next(i) {
                if (i >= times.length) return finish();
                v.addEventListener('seeked', function () {
                    var img = frameData();
                    if (img) {
                        var W = img.width, H = img.height, cw = Math.round(W / 6), ch = Math.round(H / 6), st = Math.max(1, Math.round(W / 320));
                        [[0, 0], [W - cw, 0], [0, H - ch], [W - cw, H - ch]].forEach(function (o) {
                            for (var y = o[1]; y < o[1] + ch; y += st) for (var x = o[0]; x < o[0] + cw; x += st) {
                                var j = (y * W + x) * 4; corners.push([img.data[j], img.data[j + 1], img.data[j + 2]]);
                            }
                        });
                        // وسط الفيديو (فيه الشخصية غالباً) — للمعايرة: نبعد القوة عن ألوانها
                        for (var y3 = Math.round(H * 0.25); y3 < H * 0.85; y3 += st * 2) for (var x3 = Math.round(W * 0.3); x3 < W * 0.7; x3 += st * 2) {
                            var j3 = (y3 * W + x3) * 4; center.push([img.data[j3], img.data[j3 + 1], img.data[j3 + 2]]);
                        }
                        for (var y2 = 0; y2 < H; y2 += st * 3) for (var x2 = 0; x2 < W; x2 += st * 3) {
                            var k2 = (y2 * W + x2) * 4, px = [img.data[k2], img.data[k2 + 1], img.data[k2 + 2]];
                            allN++;
                            var L = lum(px);
                            if (L > 0.18) { glowN++; glowSat += sat(px); }
                            if (L > 0.92 && sat(px) < 0.15) brightN++;
                        }
                    }
                    next(i + 1);
                }, { once: true });
                v.currentTime = times[i];
            }(0));
            function pct(arr, c, q) { var a2 = arr.map(function (x) { return x[c]; }).sort(function (p2, q2) { return p2 - q2; }); return a2.length ? a2[Math.min(a2.length - 1, Math.floor(q * a2.length))] : 0; }
            function finish() {
                v.currentTime = back;
                if (!wasPaused) v.play().catch(function () {});
                if (!corners.length) { toast('ما قدرنا نقرأ الفيديو'); return; }
                var med = [pct(corners, 0, 0.5), pct(corners, 1, 0.5), pct(corners, 2, 0.5)];
                var p90 = [pct(corners, 0, 0.9), pct(corners, 1, 0.9), pct(corners, 2, 0.9)];
                draft.on = true;
                draft.keepBg = 0;
                // خلفية ملوّنة (حتى لو غامقة — أحمر/أخضر عليه ظل بالأطراف) = «لون الخلفية»، مو سوداء
                var colored = sat(med) >= 0.45 && Math.max.apply(null, med) > 25;
                if (!colored && lum(med) < 0.16) {
                    var glowy = glowN && (glowSat / glowN) > 0.42;
                    if (glowy) {
                        // مؤثرات: نطرح لون الخلفية (أعلى 90% من الأطراف عشان الضباب الخفيف يروح)
                        draft.mode = 'screen'; draft.floor = hex(p90); draft.sim = 0.06; draft.smooth = 0.12; draft.choke = 0;
                        toast('مؤثرات مضيئة على خلفية ' + draft.floor + ' ✓');
                    } else {
                        draft.mode = 'black'; draft.sim = 0.22; draft.smooth = 0.12; draft.protect = true; draft.choke = 0.1;
                        toast('الخلفية سوداء — الشخصية محمية ✓');
                    }
                } else if (!colored && lum(med) > 0.88 && sat(med) < 0.12) {
                    draft.mode = 'white'; draft.sim = 0.2; draft.smooth = 0.1; draft.protect = true; draft.choke = 0.1;
                    toast('الخلفية بيضاء ✓');
                } else {
                    // لون الخلفية: القوة تتحسب من الفيديو نفسه — تكفي تشيل الخلفية كلها وتبعد عن ألوان الشخصية
                    draft.mode = 'hue'; draft.color = hex(med);
                    var cal = O.calibrateHue(corners, center, draft.color);
                    draft.sim = cal.sim; draft.smooth = cal.smooth; draft.spill = 0.12; draft.protect = true; draft.choke = 0.04;
                    toast('لقينا لون الخلفية ' + draft.color + ' وظبطنا القوة ✓');
                }
                paintControls();
            }
        }

        /** معايرة «لون الخلفية» من الفريم الحالي (بعد ما يختار اللون بالقطّارة أو الألوان الجاهزة). */
        function calibrateNow(img) {
            img = img || frameData();
            if (!img) return;
            var W = img.width, H = img.height, st = Math.max(1, Math.round(W / 240)), bgS = [], fgS = [];
            for (var y = 0; y < H; y += st) for (var x = 0; x < W; x += st) {
                var j = (y * W + x) * 4, px = [img.data[j], img.data[j + 1], img.data[j + 2]];
                var edge = x < W / 8 || x > W * 7 / 8 || y < H / 8 || y > H * 7 / 8;
                if (edge) bgS.push(px); else if (x > W * 0.3 && x < W * 0.7 && y > H * 0.25 && y < H * 0.85) fgS.push(px);
            }
            var cal = O.calibrateHue(bgS, fgS, draft.color);
            draft.sim = cal.sim; draft.smooth = cal.smooth;
        }

        function setPicking(on) {
            picking = on;
            stageEl.classList.toggle('picking', on);
            pickBtn.classList.toggle('on', on);
        }
        media2.addEventListener('click', function (e) {
            if (!picking) return;
            var img = frameData();
            if (!img) { toast('ما قدرنا نقرأ الفيديو'); setPicking(false); return; }
            // مكان الضغطة داخل الفيديو (object-fit: contain)
            var rc = media2.getBoundingClientRect();
            var k2 = Math.min(rc.width / img.width, rc.height / img.height);
            var ox = rc.left + (rc.width - img.width * k2) / 2, oy = rc.top + (rc.height - img.height * k2) / 2;
            var x = Math.round((e.clientX - ox) / k2), y = Math.round((e.clientY - oy) / k2);
            if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
            var c = avgAt(img, x, y, 3);
            draft.on = true;
            if (draft.mode === 'screen') draft.floor = hex(c);
            else { draft.mode = 'hue'; draft.color = hex(c); calibrateNow(img); }
            setPicking(false);
            paintControls();
        });

        // التحكم (العنوان يمين والتحكم يسار — قاعدة CLAUDE.md)
        var side = el('div', 'vk-side');
        main.appendChild(side);
        var pickBtn = iconBtn('قطّارة', 'drop', 'ghost', function () { setPicking(!picking); });
        var ctrls = el('div', 'vk-ctrls');
        side.appendChild(ctrls);

        /** «قبل/بعد» أو التفريغ مطفي: نعرض الفيديو الأصلي بدل الـcanvas. */
        function paintKeyed() { media2.classList.toggle('keyed', Boolean(keyer && !keyer.failed && draft.on && !before)); if (keyer) keyer.draw(); }
        function setK(k2, v2) { draft[k2] = v2; paintKeyed(); }
        function paintControls() {
            var top = ctrls.scrollTop; // نرجّع مكان التمرير بعد إعادة الرسم
            requestAnimationFrame(function () { ctrls.scrollTop = top; });
            ctrls.textContent = '';
            var isHue = draft.mode === 'hue' || draft.mode === 'color';
            // الأداة بشاشة كاملة: كل الخيارات ظاهرة بثلاث مجموعات (بدون «خيارات متقدمة» مسكّرة)
            var root = ctrls;
            ctrls = group(root, 'الخلفية', 'وش ينشال');
            ctrls.appendChild(iconBtn('تفريغ تلقائي', 'wand', 'primary lg vk-auto', autoKey));
            ctrls.appendChild(el('div', 'ob-hint', 'يقرأ الفيديو ويعرف لون الخلفية ويظبط القوة لحاله — غالباً ما تحتاج غيره.'));
            ctrls.appendChild(row('تفريغ الخلفية', toggle(draft.on, function (x) { setK('on', x); paintControls(); })));
            ctrls.appendChild(row('الطريقة', pills(KEY_MODES, draft.mode === 'color' ? 'hue' : draft.mode, function (x) { setK('mode', x); if (x === 'hue') calibrateNow(); paintControls(); }), true, 'لون (أخضر، أزرق، أحمر…)، أسود، أبيض، أو مؤثرات مضيئة على أسود'));
            if (isHue) {
                var cw = el('div', 'ob-sw');
                [['#00ff00', 'أخضر'], ['#00b140', 'أخضر كروما'], ['#0047bb', 'أزرق'], ['#e01b24', 'أحمر'], ['#ff00ff', 'وردي']].forEach(function (c) {
                    var b = button('', String(draft.color).toLowerCase() === c[0] ? 'on' : '', function () { draft.mode = 'hue'; draft.color = c[0]; draft.on = true; calibrateNow(); paintControls(); });
                    b.style.background = c[0];
                    b.title = c[1];
                    b.setAttribute('aria-label', c[1]);
                    cw.appendChild(b);
                });
                var pk = document.createElement('input');
                pk.type = 'color';
                pk.value = /^#[0-9a-f]{6}$/i.test(draft.color) ? draft.color : '#00ff00';
                pk.title = 'لون مخصص';
                pk.addEventListener('change', function () { draft.mode = 'hue'; draft.color = pk.value; calibrateNow(); paintControls(); });
                cw.appendChild(pk);
                cw.appendChild(pickBtn);
                ctrls.appendChild(row('لون الخلفية', cw, true, 'أو اضغط «قطّارة» واختر اللون من الفيديو'));
            }
            if (draft.mode === 'screen') {
                var fw2 = el('div', 'ob-sw');
                var fp2 = document.createElement('input');
                fp2.type = 'color';
                fp2.value = /^#[0-9a-f]{6}$/i.test(draft.floor || '') ? draft.floor : '#000000';
                fp2.title = 'لون الخلفية';
                fp2.addEventListener('input', function () { setK('floor', fp2.value); });
                fw2.appendChild(fp2);
                fw2.appendChild(button('أسود', 'ob-btn ghost', function () { setK('floor', '#000000'); paintControls(); }));
                fw2.appendChild(pickBtn);
                ctrls.appendChild(row('لون الخلفية', fw2, true, 'للبرق والنار والضوء على خلفية داكنة'));
            }
            ctrls = group(root, 'الضبط', 'القوة والحواف والشفافية');
            // القوة: «لون الخلفية» حساس، فمداه أضيق (أدق)
            var simMax = draft.mode === 'hue' ? 0.6 : 1;
            ctrls.appendChild(row(draft.mode === 'screen' ? 'قطع السواد' : 'قوة التفريغ', slider(0, simMax, 0.005, Math.min(simMax, draft.sim), function (x) { setK('sim', x); }), true, draft.mode === 'screen' ? 'كم من الأسود ينشال' : 'لو باقي خلفية ارفعها، ولو انشال جزء من الشخصية نزّلها'));
            ctrls.appendChild(row(draft.mode === 'screen' ? 'قوة التوهّج' : 'نعومة الحواف', slider(0, 0.5, 0.005, draft.smooth, function (x) { setK('smooth', x); }), true, draft.mode === 'screen' ? 'أعلى = الضوء أوضح' : 'حواف الشخصية أنعم'));

            // شفافية الخلفية بس (keepBg): الشخصية وألوان الأليرت كلها تبقى زي ما هي
            var amt = el('div', 'va-dur');
            var amtLab = el('b', 'va-durv', Math.round((1 - (draft.keepBg || 0)) * 100) + '٪');
            amt.appendChild(slider(0, 100, 1, Math.round((1 - (draft.keepBg || 0)) * 100), function (x) { amtLab.textContent = x + '٪'; setK('keepBg', Math.round((100 - x)) / 100); }));
            amt.appendChild(amtLab);
            ctrls.appendChild(row('شفافية الخلفية', amt, true, '100٪ = الخلفية تختفي كلها، 50٪ = نص شفافة — الشخصية وباقي ألوان الأليرت ما تتأثر ولا تخف'));

            ctrls = group(root, 'تفاصيل الحواف', 'لو باقي هالة أو لون حول الشخصية');
            {
                if (draft.mode !== 'screen') ctrls.appendChild(row('حماية الشخصية', toggle(draft.protect !== false, function (x) { setK('protect', x); }), false, 'يشيل بس الخلفية المتصلة بأطراف الفيديو، فاللي بنفس اللون داخل الشخصية يبقى'));
                ctrls.appendChild(row('تقليص الحواف', slider(0, 0.6, 0.01, draft.choke || 0, function (x) { setK('choke', x); }), false, 'يشيل الهالة اللي حول الشخصية'));
                if (isHue) ctrls.appendChild(row('إزالة الانعكاس', slider(0, 1, 0.01, draft.spill, function (x) { setK('spill', x); }), false, 'يشيل لون الخلفية اللي ينعكس على حواف الشخصية'));
                ctrls.appendChild(row('شفافية الفيديو', slider(0.1, 1, 0.01, draft.opacity == null ? 1 : draft.opacity, function (x) { setK('opacity', x); }), false, 'تخفف الأليرت كله (الشخصية والخلفية) — للخلفية بس استخدم «شفافية الخلفية» فوق'));
            }
            ctrls = root;
            paintKeyed();
        }
        paintControls();

        var acts = el('div', 'vk-acts');
        acts.appendChild(button('حفظ التفريغ', 'ob-btn primary lg', function () { close(true); }));
        acts.appendChild(button('إعادة ضبط', 'ob-btn ghost', function () { draft = Object.assign({}, O.KEY_DEFAULT, { on: true, mode: 'hue' }); calibrateNow(); paintControls(); }));
        acts.appendChild(button('إلغاء', 'ob-btn ghost', function () { close(false); }));
        side.appendChild(acts);

        function onKey(e) {
            if (e.key === 'Escape') { e.stopPropagation(); if (picking) setPicking(false); else close(false); }
            else if (e.key === ' ' && !/^(INPUT|TEXTAREA|BUTTON)$/.test(e.target.tagName)) { e.preventDefault(); if (v.paused) v.play().catch(function () {}); else v.pause(); }
        }
        document.addEventListener('keydown', onKey, true);
        modal.addEventListener('pointerdown', function (e) { if (e.target === modal) close(false); });

        function close(saveIt) {
            document.removeEventListener('keydown', onKey, true);
            v.pause();
            v.removeAttribute('src');
            v.load();
            if (keyer) keyer.destroy();
            modal.remove();
            if (saveIt && JSON.stringify(draft) !== orig) {
                if (onSave) { onSave(Object.assign({}, draft)); return; }
                update(it, 'key', Object.assign({}, draft), true);
                toast(draft.on ? 'انحفظ التفريغ ✓ — وبمكتبتك' : 'انحفظ — بدون تفريغ');
                // المكتبة هي المرجع: نفس التفريغ يتحفظ مع الفيديو
                if (it.video && it.video.id) saveLibKey(it.video.id, Object.assign({}, draft), true);
            }
        }
        document.body.appendChild(modal);
        var first = modal.querySelector('.vk-auto');
        if (first) first.focus();
    }

    function alertProps(it, box) {
        var evs = Array.isArray(it.events) ? it.events : [];
        var demo = el('div', 'ob-actions');
        evs.forEach(function (k) {
            demo.appendChild(button('جرّب ' + O.ALERT_EVENTS_ALL[k].label, 'ob-btn primary', function () { tryAlert(it, k); }));
        });
        box.appendChild(demo);
        var root = box;
        var tgBox = group(root, 'متى يشتغل');
        tgBox.appendChild(row('اسم الأليرت', nickInput(it), true, 'لك بس عشان تفرّق بين أليرتاتك — ما يطلع بالبث'));
        triggerRows(it, tgBox);
        box = group(root, 'الشكل والحركة');
        box.appendChild(row('التصميم', pills(opts(O.ALERT_DESIGNS), it.design || 'card', function (v) { update(it, 'design', v, true); }), true));
        box.appendChild(row('الدخول', pills(opts(O.ALERT_ANIMS), it.anim || 'pop', function (v) { update(it, 'anim', v, true); O.alertDemo(it.id, evs[0]); }), true));
        box.appendChild(row('المدة', pills([3, 5, 8, 12].map(function (n) { return { label: n + ' ث', value: n }; }), Number(it.duration) || 5, function (v) { update(it, 'duration', v, true); })));
        box.appendChild(row('صوت', toggle(it.sound, function (v) { update(it, 'sound', v, true); }), false, 'نغمة قصيرة مع كل تنبيه'));
        loadVyLib(function () { if (libOf('sound').length && selectedId === it.id) renderPanel(); });
        if (it.sound && libOf('sound').length) {
            var sounds = [{ label: 'النغمة الافتراضية', value: '' }].concat(libOf('sound').map(function (a) { return { label: a.name, value: a.id }; }));
            box.appendChild(row('نوع الصوت', pills(sounds, it.soundId || '', function (v) {
                if (v) { it.soundVol = it.soundVol == null ? (libOf('sound').filter(function (a) { return a.id === v; })[0] || {}).vol : it.soundVol; O.playAssetSound(v, it.soundVol); }
                update(it, 'soundId', v || null, true);
            }), true, 'أصوات من مكتبة فيرو'));
            if (it.soundId) box.appendChild(row('مستوى الصوت', slider(0, 1, 0.05, it.soundVol == null ? 0.8 : it.soundVol, function (v) { update(it, 'soundVol', v); })));
        }
        box = group(root, 'النصوص');
        it.msg = it.msg || {};
        evs.forEach(function (k) {
            box.appendChild(row('نص ' + O.ALERT_EVENTS_ALL[k].label, textInput(it.msg[k] || O.ALERT_EVENTS_ALL[k].msg, 80, function (v) {
                it.msg[k] = v; commit(); rebuildNode(it);
            }), true));
        });
        box.appendChild(el('div', 'ob-hint', 'بالنص: {name} اسم المشاهد، {gift} اسم الهدية، {count} العدد، {diamonds} الماس.'));
        sizeColor(it, group(root, 'الحجم واللون'), 1.5, 9);
    }

    function iconProps(it, box) {
        if (it.emoji) {
            var ge = el('div', 'ob-igrid');
            O.EMOJIS.forEach(function (em) {
                var b = button(em, 'ob-ibtn emo', function () { update(it, 'emoji', em, true); });
                if (em === it.emoji) b.style.borderColor = 'var(--accent-2)';
                ge.appendChild(b);
            });
            box.appendChild(ge);
            box.appendChild(row('الحجم', slider(2, 30, 0.5, it.size, function (v) { update(it, 'size', v); })));
        } else {
            var g = el('div', 'ob-igrid');
            Object.keys(O.ICON_SET).forEach(function (k) {
                var b = button('', 'ob-ibtn', function () { update(it, 'icon', k, true); });
                b.innerHTML = svg(O.ICON_SET[k].p);
                b.style.color = it.color;
                if (k === it.icon) b.style.borderColor = 'var(--accent-2)';
                b.title = O.ICON_SET[k].label;
                g.appendChild(b);
            });
            box.appendChild(g);
            var gs = group(box, 'الحجم واللون');
            sizeColor(it, gs, 2, 30);
            gs.appendChild(row('توهّج', toggle(it.glow, function (v) { update(it, 'glow', v); })));
        }
        animRows(it, group(box, 'الحركة'));
    }

    function shapeProps(it, root) {
        var box = group(root, 'الشكل');
        box.appendChild(row('الشكل', pills(opts(O.SHAPES), it.shape || 'round', function (v) { update(it, 'shape', v, true); }), true));
        box.appendChild(row('التعبئة', pills(opts(O.SHAPE_FILLS), it.fill || 'glass', function (v) { update(it, 'fill', v, true); }), true));
        box.appendChild(row('اللون', swatches(it.color, function (c) { update(it, 'color', c, true); }), true));
        box = group(root, 'المقاس');
        box.appendChild(row(it.shape === 'circle' ? 'القطر' : 'العرض', slider(2, 178, 1, it.w, function (v) { update(it, 'w', v); })));
        if (it.shape !== 'circle') box.appendChild(row('الطول', slider(1, 100, 0.5, it.h, function (v) { update(it, 'h', v); })));
        box.appendChild(row('الشفافية', slider(0.1, 1, 0.05, it.opacity, function (v) { update(it, 'opacity', v); })));
    }

    /* ---------------- حالة البيانات ---------------- */

    function paintStatus() {
        var ok = O.linkOk();
        statusEl.classList.toggle('ok', ok);
        statusEl.title = O.linkText();
        statusEl.lastChild.textContent = ok ? 'البيانات متصلة' : 'البيانات';
        var hs = document.getElementById('vy-data-stat');
        if (hs) paintDataStat(hs);
    }
    statusEl.addEventListener('click', function () { go('editor', 'screen'); });
    statusEl.style.cursor = 'pointer';

    /* ---------------- الرئيسية ---------------- */

    function svgEl(name) { var w = el('span', 'ic'); w.innerHTML = svg(ic(name)); return w; }
    function iconBtn(label, icon, cls, onClick) {
        var b = button('', 'ob-btn ' + (cls || 'ghost'), onClick);
        b.innerHTML = svg(ic(icon));
        b.appendChild(el('span', null, label));
        return b;
    }
    function firstName() {
        var n = me && (me.display_name || me.tiktok_display_name || me.username);
        return n ? String(n).split(/\s+/)[0] : '';
    }
    function itemsOf(scr) { return scr && scr.design && Array.isArray(scr.design.items) ? scr.design.items : []; }
    function itemsCount(scr) { return scr === cur ? S().items.length : itemsOf(scr).length; }

    /*
     * «اتصل بالبث»: الستريمر يكتب يوزر تيك توك (لازم يكون الموثّق بحسابه) والسيرفر يتصل
     * بالبث ويبقى متصل لين ينتهي البث أو يضغط «قطع» — بدون ما يخلي أي صفحة مفتوحة.
     * كل الأدوات (الأليرتات، التوب، الأهداف، الشات، الأغاني) تشتغل على هالاتصال.
     */
    var conn = { loaded: false, loading: false, username: null, state: 'idle', msg: '', ok: false, busy: false, timer: null };
    var CONN_ERR = {
        not_live: 'حسابك مو في بث الحين — ابدأ البث بتيك توك وجرّب مرة ثانية',
        not_your_account: 'هذا مو حساب تيك توك الموثّق بحسابك',
        invalid_username: 'صيغة اليوزر غلط',
        not_linked: 'حسابك مو مربوط بتيك توك — اربطه من «حسابي» أول',
        not_streamer: 'الاتصال لحسابات الستريمر'
    };

    function loadConnection() {
        if (conn.loading) return;
        conn.loading = true;
        api('GET', '/api/screens/connection').then(function (d) {
            conn.loading = false;
            if (!d || !d.success) return;
            var first = !conn.loaded;
            conn.loaded = true;
            var was = conn.state;
            conn.username = d.username;
            conn.state = d.state || 'idle';
            if (was !== conn.state) conn.msg = '';
            if (was === 'connected' && conn.state === 'idle') { conn.msg = 'انقطع الاتصال — غالباً البث انتهى'; conn.ok = false; }
            // الاتصال علّق أو فشل (السيرفر قفله بعد مهلة): نقول له يعيد بدل ما يرجع «اتصل» بصمت
            if (conn.state === 'idle' && d.error) { conn.msg = d.error === 'timeout' ? 'تيك توك ما رد على الاتصال — اضغط «اتصل» مرة ثانية' : 'انقطع الاتصال بخطأ — اضغط «اتصل» مرة ثانية'; conn.ok = false; }
            if (first || was !== conn.state) paintConnect();
            syncConnTimer();
        }).catch(function () { conn.loading = false; });
    }

    /** نتابع الحالة كل 6 ثواني وهو يتصل أو متصل (عشان نعرف لما يتصل أو ينتهي البث). */
    function syncConnTimer() {
        var want = view === 'home' && (conn.state === 'connecting' || conn.state === 'connected');
        if (want && !conn.timer) conn.timer = setInterval(function () { if (view !== 'home') { syncConnTimer(); return; } loadConnection(); }, 6000);
        else if (!want && conn.timer) { clearInterval(conn.timer); conn.timer = null; }
    }

    /** force = «إعادة الاتصال»: السيرفر يقفل الاتصال الحالي (عالق أو على بث قديم) ويفتح جديد. */
    function doConnect(raw, force) {
        var u = String(raw || '').trim().replace(/^@+/, '');
        if (!u) { conn.msg = 'اكتب يوزر تيك توك'; conn.ok = false; paintConnect(); return; }
        conn.busy = true; conn.msg = force ? 'نعيد الاتصال ببثك…' : 'نتأكد إنك تبث ونتصل…'; conn.ok = true;
        paintConnect();
        api('POST', '/api/screens/connect', force ? { username: u, force: true } : { username: u }).then(function (d) {
            conn.busy = false;
            if (!d || !d.success) {
                conn.ok = false;
                conn.msg = (d && CONN_ERR[d.error]) || 'ما قدرنا نتصل — جرّب بعد شوي';
                if (d && d.error === 'not_your_account' && d.username) conn.msg += ' (@' + d.username + ')';
                paintConnect();
                return;
            }
            conn.state = d.state || 'connecting';
            conn.msg = conn.state === 'connected' ? 'متصل ✓ — كل أدواتك شغّالة على بثك' : 'يتصل ببثك… ثواني';
            paintConnect();
            syncConnTimer();
        }).catch(function () { conn.busy = false; conn.ok = false; conn.msg = 'تعذّر الوصول للسيرفر'; paintConnect(); });
    }

    function doDisconnect() {
        conn.busy = true;
        paintConnect();
        api('POST', '/api/screens/disconnect', {}).then(function () {
            conn.busy = false; conn.state = 'idle'; conn.msg = 'انقطع الاتصال'; conn.ok = false;
            paintConnect();
            syncConnTimer();
        }).catch(function () { conn.busy = false; paintConnect(); });
    }

    function connectCard() {
        var c = el('div', 'vy-connect glass');
        c.id = 'vy-connect';
        if (!conn.loaded) loadConnection();
        fillConnect(c);
        syncConnTimer();
        return c;
    }

    function paintConnect() {
        var c = document.getElementById('vy-connect');
        if (c) fillConnect(c);
        var ds = document.getElementById('vy-data-stat');
        if (ds) paintDataStat(ds);
        var hc = document.getElementById('vy-hconn');
        if (hc) fillHomeConn(hc);
    }

    /*
     * الشريط العلوي، الصف الثاني (مواصفات اللوحة، القسم 3): كبسولة «اتصل بالبث» (نفس connectCard ونفس منطقه)
     * + كبسولة Streamlabs بدل Kick (فيرو ما فيه Kick).
     */
    function paintTopConn() {
        if (!connbarEl) return;
        if (!document.getElementById('vy-connect')) { connbarEl.textContent = ''; connbarEl.appendChild(connectCard()); }
        var old = document.getElementById('vy-slpill');
        if (old) old.remove();
        var d = slState.data || {};
        var st = !slState.loaded ? 'loading' : !d.linked ? 'none' : d.status || 'connecting';
        var p = el('div', 'vy-pill');
        p.id = 'vy-slpill';
        p.appendChild(el('span', 'dot' + (st === 'connected' ? ' on' : '')));
        p.appendChild(el('b', null, 'Streamlabs'));
        p.appendChild(el('span', null, { loading: '…', none: 'غير مربوط', connecting: 'يتصل…', connected: 'متصل', invalid_token: 'الرمز مرفوض', error: 'خطأ' }[st] || st));
        p.appendChild(button(st === 'connected' ? 'الإعدادات' : 'ربط', 'ob-btn ghost', function () { go('streamlabs'); }));
        connbarEl.appendChild(p);
    }

    /** لوحة «اتصال البث» بالرئيسية: الحالة والأرقام، وزر يودّي لخانة الاتصال بالشريط العلوي. */
    function fillHomeConn(c) {
        c.textContent = '';
        var st = conn.state;
        var h = el('div', 'vy-panel-h');
        h.appendChild(el('h2', null, 'اتصال البث'));
        var r = el('span', 'row');
        r.appendChild(el('span', 'dot' + (st === 'connected' ? ' on' : st === 'connecting' ? ' wait' : '')));
        r.appendChild(el('span', null, st === 'connected' ? 'متصل' + (conn.username ? ' @' + conn.username : '') : st === 'connecting' ? 'يتصل…' : 'غير متصل'));
        h.appendChild(r);
        c.appendChild(h);
        c.appendChild(el('div', 'banner'));
        var ok = O.linkOk() || st === 'connected';
        var total = 0, on = 0;
        screens.forEach(function (x) { total += itemsCount(x); if (!(x === cur ? S().enabled === false : x.design && x.design.enabled === false)) on++; });
        var mini = el('div', 'mini');
        [[String(on), 'رابط شغّال'], [String(total), 'عنصر'], [ok ? 'متصلة' : 'لا', 'البيانات']].forEach(function (m) {
            var d = el('div');
            d.appendChild(el('b', null, m[0]));
            d.appendChild(el('small', null, m[1]));
            mini.appendChild(d);
        });
        c.appendChild(mini);
        c.appendChild(button('إدارة اتصال البث', 'ob-btn', function () {
            var i = connbarEl && connbarEl.querySelector('input, .ob-btn');
            if (i) { i.focus(); if (i.animate) document.getElementById('vy-connect').animate([{ boxShadow: '0 0 0 0 rgba(207,195,220,.7)' }, { boxShadow: '0 0 0 8px rgba(207,195,220,0)' }], { duration: 900, iterations: 2 }); }
        }));
    }

    /** صفحة «ربط ستريم لابز» (كانت بطاقة بالرئيسية): نفس streamlabsCard + خطوات الربط. */
    function renderStreamlabsView() {
        slBody.textContent = '';
        var w = el('div', 'vy-wrap');
        w.appendChild(pageHead('STREAMLABS', 'ربط ستريم لابز', 'استقبل الدونيشن من Streamlabs داخل فيرو: أليرتات، توب، هدف، وآخر داعم.'));
        var g = el('div', 'vy-bottom');
        var a = el('section', 'vy-panel glass vy-sl-home');
        a.appendChild(streamlabsCard());
        g.appendChild(a);
        var b = el('section', 'vy-panel glass');
        b.appendChild(el('h2', null, 'بعد الربط'));
        var ol = el('ol', 'ob-steps');
        ['من «أليرتات الدونيشن» اختر أليرت لكل مبلغ.', 'من «آخر داعم» أضف بطاقة اسم الداعم ومبلغه.', 'من «التوب» أضف «توب الدونيشن» أو «هدف الدونيشن».', 'جرّب دونيشن تجريبي من لوحة Streamlabs وتأكد إنه يطلع.'].forEach(function (t) { ol.appendChild(el('li', null, t)); });
        b.appendChild(ol);
        var acts = el('div', 'acts');
        acts.style.display = 'flex'; acts.style.gap = '6px'; acts.style.flexWrap = 'wrap';
        acts.appendChild(iconBtn('أليرتات الدونيشن', 'dollar', 'ghost', function () { pickSection('donations'); }));
        acts.appendChild(iconBtn('آخر داعم', 'crown', 'ghost', function () { pickSection('lastsup'); }));
        b.appendChild(acts);
        g.appendChild(b);
        w.appendChild(g);
        slBody.appendChild(w);
    }

    /** صفحة «الشروحات»: طريقة إضافة الرابط (كانت بالرئيسية) + حلول المصدر لما ما يظهر. */
    function renderGuidesView() {
        guidesBody.textContent = '';
        var w = el('div', 'vy-wrap');
        w.appendChild(pageHead('GUIDES', 'الشروحات', 'كل اللي تحتاجه عشان تحط شاشاتك ببرنامج البث.'));
        var a = el('section', 'vy-panel glass');
        a.appendChild(el('h2', null, 'طريقة الإضافة ببرنامج البث'));
        a.appendChild(guideCard());
        w.appendChild(a);
        var b = el('section', 'vy-panel glass');
        b.appendChild(el('h2', null, '⟳ المصدر ما يظهر؟'));
        var ol = el('ol', 'ob-steps');
        ['تأكد إن الشاشة «شغّالة» من «الرابط والإعدادات».', 'بـOBS: كليك يمين على المصدر ← «Refresh cache of current page».', 'تأكد من المقاس: 1920×1080 (أو 1080×1920 للعمودي).', 'لو غيّرت الرابط («رابط جديد») لازم تحط الجديد بتطبيق البث.', 'اتصل ببثك من الشريط العلوي عشان توصل الأرقام والأليرتات.'].forEach(function (t) { ol.appendChild(el('li', null, t)); });
        b.appendChild(ol);
        b.appendChild(iconBtn('الرابط والإعدادات', 'gear', 'ghost', function () { pickSection('screen'); }));
        w.appendChild(b);
        guidesBody.appendChild(w);
    }

    /** رأس الصفحة (PageHeader): eyebrow إنجليزي + عنوان + وصف. */
    function pageHead(eyebrow, title, desc) {
        var h = el('header', 'vy-page-h');
        var t = el('div');
        t.appendChild(el('span', 'eyebrow', 'VEYRO / ' + eyebrow));
        t.appendChild(el('h1', null, title));
        if (desc) t.appendChild(el('p', null, desc));
        h.appendChild(t);
        return h;
    }

    /** زر «تجربة بث» بالشريط العلوي: يفتح المحرر ويشغّل نفس تجربة البث (setSim). */
    function paintSim() {
        if (!tbSim) return;
        var on = O.simulating && O.simulating();
        tbSim.classList.toggle('primary', !!on);
        tbSim.querySelector('span').textContent = on ? 'إيقاف التجربة' : 'تجربة بث';
    }
    if (tbSim) tbSim.addEventListener('click', function () {
        if (O.simulating && O.simulating()) { setSim(false); paintSim(); return; }
        if (!cur) { toast('افتح شاشة أول عشان تجرّب'); go('screens'); return; }
        if (view !== 'editor') go('editor');
        setSim(true);
        paintSim();
    });

    function fillConnect(c) {
        c.textContent = '';
        var st = conn.state;
        c.className = 'vy-connect glass s-' + st;
        var info = el('div', 'ci');
        var dot = el('span', 'dot');
        info.appendChild(dot);
        var tx = el('div');
        tx.appendChild(el('b', null, st === 'connected' ? 'متصل بالبث' : st === 'connecting' ? 'يتصل بالبث…' : 'اتصل بالبث'));
        var note = conn.msg || (conn.loaded && !conn.username ? 'حسابك مو مربوط بتيك توك — اربطه مرة وحدة وبعدها تتصل من هنا' : st === 'connected' ? 'الأليرتات والتوب والأهداف والشات والأغاني كلها شغّالة على بثك — حتى لو سكّرت الصفحة. لو أعدت البث وما وصلت البيانات اضغط «إعادة الاتصال»'
            : st === 'connecting' ? 'يتصل ببثك… لو طوّل اضغط «إعادة الاتصال»'
            : 'اكتب يوزر تيك توك حقك واتصل — يبقى متصل لين ينتهي البث');
        tx.appendChild(el('small', 'note' + (conn.msg && !conn.ok ? ' bad' : ''), note));
        info.appendChild(tx);
        c.appendChild(info);

        var ctl = el('div', 'cc');
        if (conn.loaded && !conn.username) {
            var lk = el('a', 'ob-btn primary', 'اربط تيك توك من «حسابي»');
            lk.href = '../profile.html';
            ctl.appendChild(lk);
        } else if (st === 'connected' || st === 'connecting') {
            ctl.appendChild(el('span', 'who', '@' + (conn.username || '')));
            // لو علّق على «يتصل…» أو أعاد البث وما وصلت البيانات: اتصال جديد بضغطة
            var re = button(conn.busy ? 'يتصل…' : 'إعادة الاتصال', 'ob-btn' + (st === 'connecting' ? ' primary' : ''), function () { doConnect(conn.username, true); });
            re.disabled = conn.busy;
            ctl.appendChild(re);
            var off = button('قطع الاتصال', 'ob-btn ghost', doDisconnect);
            off.disabled = conn.busy;
            ctl.appendChild(off);
        } else {
            var box = el('label', 'uin');
            box.appendChild(el('span', null, '@'));
            var inp = document.createElement('input');
            inp.className = 'ob-input';
            inp.dir = 'ltr';
            inp.placeholder = 'username';
            inp.autocomplete = 'off';
            inp.spellcheck = false;
            inp.value = conn.username || '';
            inp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) doConnect(inp.value); });
            box.appendChild(inp);
            ctl.appendChild(box);
            var go2 = button(conn.busy ? 'يتصل…' : 'اتصل', 'ob-btn primary', function () { doConnect(inp.value); });
            go2.disabled = conn.busy;
            ctl.appendChild(go2);
        }
        c.appendChild(ctl);
    }

    function paintDataStat(card) {
        var ok = O.linkOk() || conn.state === 'connected';
        card.className = 'vy-stat glass ' + (ok ? 'ok' : 'warn');
        card.querySelector('b').textContent = ok ? 'متصلة' : 'غير متصلة';
        card.querySelector('.sub').textContent = ok ? 'أرقام البث توصل للروابط' : 'اضغط «اتصل» فوق';
    }

    function stat(icon, value, label, id) {
        var c = el('div', 'vy-stat glass');
        if (id) c.id = id;
        c.appendChild(svgEl(icon));
        c.appendChild(el('b', null, value));
        c.appendChild(el('span', 'sub', label));
        return c;
    }

    /** إعادة رسم الصفحة ما ترجّعها لأولها: نرجّع مكان التمرير بعد الرسم. */
    function keepScroll(box) {
        var top = box.scrollTop;
        if (top) requestAnimationFrame(function () { box.scrollTop = top; });
    }

    function renderHome() {
        dirty.home = false;
        keepScroll(homeBody);
        homeBody.textContent = '';
        var w = el('div', 'vy-wrap');

        // الهيرو
        var hero = el('div', 'vy-hero glass');
        var txt = el('div');
        var k = el('span', 'kicker');
        k.appendChild(el('i'));
        k.appendChild(document.createTextNode(firstName() ? 'أهلاً ' + firstName() + ' — جاهز للبث؟' : 'منصة الأوفرلي لصناع المحتوى'));
        txt.appendChild(k);
        var h1 = el('h1');
        h1.appendChild(el('span', 'ar', 'فيرو '));
        h1.appendChild(el('span', 'en', 'Veyro'));
        txt.appendChild(h1);
        txt.appendChild(el('p', null, 'صمّم شاشات بثك على OBS و TikTok LIVE Studio: أليرتات، توب الداعمين، أهداف، نصوص وأيقونات — وكل شاشة لها رابط تحطه ببرنامج البث.'));
        var acts = el('div', 'acts');
        acts.appendChild(iconBtn(cur ? 'افتح أدوات البث' : 'ابدأ أول شاشة', 'play', 'primary lg', function () { if (cur) go('editor'); else createScreen(''); }));
        acts.appendChild(iconBtn('شاشاتي', 'screens', 'ghost lg', function () { go('screens'); }));
        txt.appendChild(acts);
        hero.appendChild(txt);
        var live = el('div', 'vy-live');
        live.id = 'vy-live';
        var tag = el('span', 'tag'); tag.appendChild(el('i')); tag.appendChild(document.createTextNode('LIVE'));
        live.appendChild(tag);
        var logo = el('img'); logo.src = 'brand/veyro-icon.png'; logo.alt = ''; live.appendChild(logo);
        var st2 = el('div', 'stat');
        st2.appendChild(el('span', null, screens.length + ' شاشة'));
        if (cur) st2.appendChild(el('span', null, cur.name));
        live.appendChild(st2);
        hero.appendChild(live);
        w.appendChild(hero);
        // «اتصل بالبث» انتقل للشريط العلوي (paintTopConn)، و Streamlabs صار له صفحة (?view=streamlabs)

        // أرقام سريعة
        var stats = el('div', 'vy-stats');
        stats.appendChild(stat('screens', screens.length + ' / ' + maxScreens, 'شاشاتك'));
        var total = 0, on = 0;
        screens.forEach(function (x) { total += itemsCount(x); if (!(x === cur ? S().enabled === false : x.design && x.design.enabled === false)) on++; });
        stats.appendChild(stat('layers', String(total), 'عنصر بكل الشاشات'));
        stats.appendChild(stat('link', String(on), 'رابط شغّال بالبث'));
        var ds = stat('bolt2', '', '', 'vy-data-stat');
        paintDataStat(ds);
        stats.appendChild(ds);
        w.appendChild(stats);

        // الشبكة الوسطى (1.8fr / 1fr): آخر الشاشات + لوحة اتصال البث
        var mid = el('div', 'vy-middle');
        var sp = el('section', 'vy-panel glass');
        var sph = el('div', 'vy-panel-h');
        var spt = el('div');
        spt.appendChild(el('h2', null, 'شاشاتك'));
        spt.appendChild(el('p', null, 'آخر الشاشات اللي اشتغلت عليها.'));
        sph.appendChild(spt);
        if (screens.length) sph.appendChild(iconBtn('عرض الكل', 'screens', 'ghost', function () { go('screens'); }));
        sp.appendChild(sph);
        if (screens.length) {
            var grid = el('div', 'vy-screens');
            screensSorted().slice(0, 3).forEach(function (scr) { grid.appendChild(screenCard(scr)); });
            sp.appendChild(grid);
        } else sp.appendChild(el('div', 'vy-empty', '◌ ما عندك شاشات للحين — «ابدأ أول شاشة» من فوق'));
        mid.appendChild(sp);
        var hc = el('section', 'vy-panel glass vy-hconn');
        hc.id = 'vy-hconn';
        fillHomeConn(hc);
        mid.appendChild(hc);
        w.appendChild(mid);

        // الشبكة السفلية: أدوات سريعة (عرض كامل) + طريقة الإضافة
        var bot = el('div', 'vy-bottom');
        var tp = el('section', 'vy-panel glass full');
        var tph = el('div', 'vy-panel-h');
        var tpt = el('div');
        tpt.appendChild(el('h2', null, 'أدوات سريعة'));
        tpt.appendChild(el('p', null, 'اختر أداة وتنضاف للشاشة المفتوحة — وبعدها اسحبها لأي مكان.'));
        tph.appendChild(tpt);
        tp.appendChild(tph);
        var tools = el('div', 'vy-tools');
        TOOL_KEYS.forEach(function (key) {
            var sec = secOf(key);
            var c = button('', 'vy-card vy-tool glass', function () { pickSection(key); });
            c.appendChild(svgEl(sec.icon));
            c.appendChild(el('b', null, sec.label));
            c.appendChild(el('small', null, sec.desc));
            tools.appendChild(c);
        });
        tp.appendChild(tools);
        bot.appendChild(tp);
        var gp = el('section', 'vy-panel glass full');
        var gph = el('div', 'vy-panel-h');
        var gpt = el('div');
        gpt.appendChild(el('h2', null, 'طريقة الإضافة ببرنامج البث'));
        gpt.appendChild(el('p', null, 'انسخ رابط الشاشة وحطه كمصدر متصفح — الخلفية شفافة لحالها.'));
        gph.appendChild(gpt);
        gph.appendChild(iconBtn('كل الشروحات', 'library', 'ghost', function () { go('guides'); }));
        gp.appendChild(gph);
        gp.appendChild(guideCard());
        bot.appendChild(gp);
        w.appendChild(bot);
        w.appendChild(el('p', 'vy-foot-line', 'Veyro فيرو · شاشات البث وأدوات التفاعل من منظومة ألعاب أيمن'));

        homeBody.appendChild(w);
        thumbsLater(homeBody);
    }

    function secHead(title, sub) {
        var h = el('div', 'vy-sechead');
        var t = el('div');
        t.appendChild(el('h2', null, title));
        if (sub) t.appendChild(el('p', null, sub));
        h.appendChild(t);
        return h;
    }

    function guideCard() {
        var g = el('div', 'vy-guide glass');
        [['OBS Studio', 'PC', ['من «المصادر» اضغط + واختر «Browser» (متصفح).', 'الصق الرابط بخانة URL.', 'العرض 1920 والطول 1080 (للعمودي 1080 × 1920).', 'اضغط OK — والخلفية شفافة لحالها.']],
         ['TikTok LIVE Studio', 'LIVE', ['من «إضافة مصدر» اختر «رابط» أو «Link».', 'الصق الرابط واضبط المقاس على حجم المشهد.', 'لو المشهد عمودي غيّر اتجاه الشاشة لـ«عمودي» من «الرابط والإعدادات».']]
        ].forEach(function (x) {
            var c = el('div');
            var h = el('h3', null, x[0] + ' ');
            h.appendChild(el('span', null, x[1]));
            c.appendChild(h);
            var ol = el('ol', 'ob-steps');
            x[2].forEach(function (t) { ol.appendChild(el('li', null, t)); });
            c.appendChild(ol);
            g.appendChild(c);
        });
        return g;
    }

    /* ---------------- الشاشات ---------------- */

    function screensSorted() {
        return screens.slice().sort(function (a, b) {
            if (a === cur) return -1;
            if (b === cur) return 1;
            return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
        });
    }

    function designOf(scr) { return scr === cur ? S() : (scr.design || {}); }

    function screenCard(scr) {
        var d = designOf(scr);
        var portrait = d.editOrient === 'p';
        var c = el('div', 'vy-card vy-scr glass' + (scr === cur ? ' cur' : ''));
        var th = el('div', 'thumb');
        th.setAttribute('data-thumb', String(scr.id));
        th.title = 'افتح بأدوات البث';
        th.addEventListener('click', function () { openIn(scr); });
        var badge = el('span', 'badge' + (d.enabled === false ? ' off' : ''), d.enabled === false ? 'مخفية بالبث' : (portrait ? 'عمودي' : 'أفقي'));
        th.appendChild(badge);
        c.appendChild(th);
        var info = el('div', 'info');
        info.appendChild(el('b', null, scr.name));
        var n = itemsCount(scr);
        info.appendChild(el('small', null, (n ? n + ' عنصر' : 'فاضية') + (scr === cur ? ' · مفتوحة الحين' : '')));
        c.appendChild(info);
        var a = el('div', 'acts');
        var open = iconBtn('تعديل', 'edit', 'primary grow', function () { openIn(scr); });
        a.appendChild(open);
        var cp = iconBtn('', 'link', 'ghost icon', function () { copyLink(scr); });
        cp.title = 'نسخ الرابط'; cp.setAttribute('aria-label', 'نسخ رابط ' + scr.name);
        a.appendChild(cp);
        var dp = iconBtn('', 'dup', 'ghost icon', function () {
            if (screens.length >= maxScreens) { toast('وصلت للحد: ' + maxScreens + ' شاشة'); return; }
            if (scr === cur) flush();
            createScreen(scr.name + ' (نسخة)', JSON.parse(JSON.stringify(designOf(scr))), true);
        });
        dp.title = 'تكرار'; dp.setAttribute('aria-label', 'تكرار ' + scr.name);
        a.appendChild(dp);
        var rm = iconBtn('', 'trash', 'danger icon', function () { deleteScreen(scr); });
        rm.title = 'حذف'; rm.setAttribute('aria-label', 'حذف ' + scr.name);
        a.appendChild(rm);
        c.appendChild(a);
        return c;
    }

    function openIn(scr) {
        if (scr !== cur) openScreen(scr);
        go('editor');
    }

    function renderScreensView() {
        dirty.screens = false;
        keepScroll(screensBody);
        screensBody.textContent = '';
        var w = el('div', 'vy-wrap');
        var hd = secHead('الشاشات', 'كل شاشة لها تصميم ورابط خاص — تقدر تسوي لين ' + maxScreens + ' شاشة.');
        if (screens.length < maxScreens) hd.appendChild(iconBtn('شاشة جديدة', 'plus', 'primary', function () { createScreen(''); }));
        w.appendChild(hd);
        var grid = el('div', 'vy-screens');
        screensSorted().forEach(function (scr) { grid.appendChild(screenCard(scr)); });
        if (screens.length < maxScreens) {
            var nw = button('', 'vy-card vy-new', function () { createScreen(''); });
            nw.appendChild(el('span', 'plus', '+'));
            nw.appendChild(el('span', null, 'شاشة جديدة'));
            nw.appendChild(el('small', null, (maxScreens - screens.length) + ' متبقية'));
            grid.appendChild(nw);
        }
        w.appendChild(grid);
        screensBody.appendChild(w);
        thumbsLater(screensBody);
    }

    /** معاينة مصغّرة حقيقية لكل شاشة (نفس رسم الرابط) — بعد ما تنقاس البطاقات. */
    function thumbsLater(root) {
        requestAnimationFrame(function () {
            Array.prototype.forEach.call(root.querySelectorAll('[data-thumb]'), function (th) {
                var scr = screens.filter(function (x) { return String(x.id) === th.getAttribute('data-thumb'); })[0];
                if (scr) drawThumb(scr, th);
            });
        });
    }

    function drawThumb(scr, th) {
        var d = designOf(scr);
        var items = (Array.isArray(d.items) ? d.items : []).filter(function (it) { return !it.hidden; });
        var W = th.clientWidth, H = th.clientHeight;
        if (!W || !H) return;
        if (!items.length) { th.appendChild(el('span', 'empty', 'شاشة فاضية')); return; }
        var o = d.editOrient === 'p' ? 'p' : 'l';
        var fw = o === 'l' ? W : Math.round(H * 1080 / 1920), fh = H;
        var tf = el('div', 'tf' + (o === 'p' ? ' p' : ''));
        tf.style.width = fw + 'px';
        var Fs = { w: fw, h: fh };
        th.appendChild(tf);
        var key = O.keyFor(TEMPLATE, o);
        items.forEach(function (it, i) {
            try {
                var copy = JSON.parse(JSON.stringify(it));
                copy.id = 'th-' + scr.id + '-' + i;
                var n = O.buildItem(copy, Fs, { preview: true });
                tf.appendChild(n);
                O.place(n, O.posOf(it, key), Fs);
            } catch (e) { /* معاينة بس — نتجاهل أي عنصر ما انرسم */ }
        });
    }

    /* ---------------- القائمة: طي، درج الجوال، الحساب، تأثيرات الماوس ---------------- */

    var NAV_KEY = 'vy:nav-mini';
    /*
     * آيباد أفقي وشاشات الكمبيوتر الصغيرة (901–1279): بالمحرر القائمة تنطوي لأيقونات بس لحالها، عشان شاشة البث
     * تاخذ مساحتها. ما ينحفظ كاختيار — اختيار الستريمر («طي القائمة») يرجع بالشاشات الأكبر وبباقي الصفحات.
     */
    var miniPref = false;
    function autoMini() { return view === 'editor' && window.innerWidth > 1000 && window.innerWidth < 1280; }
    function syncMini() {
        var on = miniPref || autoMini();
        if (app.classList.contains('mini') === on) return;
        app.classList.toggle('mini', on);
        setTimeout(function () { if (view === 'editor' && !drag) renderCanvas(); }, 380);
    }
    window.addEventListener('resize', syncMini);
    function setMini(on) {
        miniPref = on;
        app.classList.toggle('mini', on || autoMini());
        try { localStorage.setItem(NAV_KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
        var cb = document.getElementById('vy-collapse');
        cb.setAttribute('aria-label', on ? 'فتح القائمة' : 'طي القائمة');
        cb.querySelector('.lbl').textContent = on ? 'فتح القائمة' : 'طي القائمة';
        setTimeout(function () { if (view === 'editor' && !drag) renderCanvas(); }, 380);
    }
    try { if (localStorage.getItem(NAV_KEY) === '1') setMini(true); } catch (e) { /* ignore */ }
    document.getElementById('vy-collapse').addEventListener('click', function () { setMini(!app.classList.contains('mini')); });
    document.getElementById('vy-menu').addEventListener('click', function () { app.classList.add('drawer'); });
    document.getElementById('vy-scrim').addEventListener('click', function () { app.classList.remove('drawer'); });
    document.getElementById('vy-dclose').addEventListener('click', function () { app.classList.remove('drawer'); document.getElementById('vy-menu').focus(); });
    document.getElementById('vy-promo').addEventListener('click', function (e) { e.preventDefault(); pickSection('library'); });
    // Esc يقفل درج الجوال
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && app.classList.contains('drawer')) app.classList.remove('drawer'); });
    document.querySelector('.vy-brand').addEventListener('click', function (e) { e.preventDefault(); go('home'); });

    function renderUser() {
        userEl.textContent = '';
        paintAccess();
        try { me = window.AGPAuth && window.AGPAuth.getCachedUser ? window.AGPAuth.getCachedUser() : null; } catch (e) { me = null; }
        if (!token() || !me) {
            var b = button('', 'ob-btn primary', function () { app.classList.remove('drawer'); showGate('login'); });
            b.innerHTML = svg(ic('login'));
            b.appendChild(el('span', 'lbl', 'تسجيل الدخول'));
            b.setAttribute('data-tip', 'تسجيل الدخول');
            b.style.width = '100%';
            userEl.appendChild(b);
            return;
        }
        var u = el('a', 'vy-user');
        u.href = '../profile.html';
        u.setAttribute('data-tip', 'حسابي');
        var av = el('span', 'av');
        var pic = me.tiktok_avatar_url;
        if (pic) { var im = el('img'); im.src = pic; im.alt = ''; im.referrerPolicy = 'no-referrer'; im.onerror = function () { av.textContent = initial(); }; av.appendChild(im); }
        else av.textContent = initial();
        u.appendChild(av);
        var who = el('span', 'who');
        who.appendChild(el('b', null, me.display_name || me.tiktok_display_name || me.username || 'حسابي'));
        who.appendChild(el('small', null, me.tiktok_username ? '@' + me.tiktok_username : 'حسابي'));
        u.appendChild(who);
        userEl.appendChild(u);
        // «لوحة التحكم» صارت بروابط القائمة (renderLinks)، والاشتراك بشريط تحت الشريط العلوي + سطر أسفل القائمة
        paintAccess();
        renderRail();
    }
    /** الاشتراك من لوحة تحكم فيرو: شريط رفيع تحت الشريط العلوي (الضغط = نافذة الاشتراك والكود) + سطر الحالة أسفل القائمة. */
    function paintAccess() {
        var s = vyInfo && vyInfo.sub;
        if (!s || !accessEl) { if (accessEl) accessEl.hidden = true; if (acctEl) acctEl.textContent = ''; return; }
        var txt = subText(s);
        var bad = s.state === 'none' || s.state === 'expired' || s.state === 'frozen';
        accessEl.hidden = false;
        accessEl.className = 'vy-access' + (bad ? ' bad' : '');
        accessEl.textContent = '';
        accessEl.setAttribute('role', 'button');
        accessEl.tabIndex = 0;
        accessEl.title = 'اشترك أو جدّد، أو اكتب كود';
        accessEl.appendChild(el('span', null, s.state === 'expired' ? 'انتهت صلاحية الاشتراك — ' + txt : txt));
        var bar = el('span', 'bar');
        var fill = el('i');
        // باقي الأيام كنسبة من شهر (تقريبية للشريط بس — الرقم الدقيق بالنص)
        var pct = s.state === 'lifetime' ? 100 : bad ? 100 : Math.max(3, Math.min(100, (s.msLeft || 0) / (30 * 864e5) * 100));
        fill.style.width = pct.toFixed(1) + '%';
        bar.appendChild(fill);
        accessEl.appendChild(bar);
        if (acctEl) {
            acctEl.textContent = '';
            acctEl.appendChild(el('b', null, bad ? 'فعّل اشتراكك للمتابعة' : 'إعداداتك محفوظة'));
            acctEl.appendChild(document.createTextNode(txt));
        }
    }
    if (accessEl) {
        accessEl.addEventListener('click', function () { showGate('subscribe', true); });
        accessEl.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showGate('subscribe', true); } });
    }
    function subText(s) {
        if (!s || s.state === 'none') return 'بدون اشتراك — عندك كود؟';
        if (s.state === 'lifetime') return 'اشتراك مفتوح ∞';
        if (s.state === 'frozen') return (s.planName || 'اشتراك') + ' · مجمّد';
        if (s.state === 'expired') return 'اشتراكك منتهي — عندك كود؟';
        var d = Math.ceil((s.msLeft || 0) / 864e5);
        return (s.planName || 'اشتراك') + ' · باقي ' + d + ' يوم';
    }
    /** يطبّق كود اشتراك (POST /api/veyro/me/redeem) ويحدّث الحالة. */
    function redeemCode(code) {
        return api('POST', '/api/veyro/me/redeem', { code: code }).then(function (d) {
            if (!d.success) { toast(d.message || 'ما انطبق الكود'); return false; }
            vyInfo = Object.assign({}, vyInfo || {}, { sub: d.sub });
            toast('انطبق الكود ✓ ' + subText(d.sub));
            renderUser();
            paintAccess();
            return true;
        }).catch(function () { toast('ما وصل الطلب — تأكد من الاتصال'); return false; });
    }
    /** إعلان الأدمن (من لوحة تحكم فيرو) فوق الصفحة. */
    function paintAnnounce() {
        var old = document.getElementById('vy-ann');
        if (old) old.remove();
        var t = vyInfo && vyInfo.announce;
        if (!t) return;
        var b = el('div', 'vy-ann');
        b.id = 'vy-ann';
        b.appendChild(el('span', null, t));
        var x = button('×', 'x', function () { b.remove(); });
        x.setAttribute('aria-label', 'إخفاء الإعلان');
        b.appendChild(x);
        var main = document.querySelector('.vy-main');
        if (main) main.insertBefore(b, main.firstChild);
    }
    function initial() { var n = me && (me.display_name || me.username) || 'V'; return String(n).trim().charAt(0).toUpperCase(); }

    // لمعة تتبع الماوس على الأزرار والبطاقات، وتوهّج الخلفية، وميلان بطاقة LIVE
    var glowEl = document.getElementById('vy-glow');
    var gPos = null, gRaf = 0;
    document.addEventListener('pointermove', function (e) {
        if (e.pointerType === 'touch') return;
        var t = e.target.closest && e.target.closest('.ob-btn, .vy-item, .vy-card, .ob-tool, .ob-chip');
        if (t) {
            var r = t.getBoundingClientRect();
            t.style.setProperty('--mx', (e.clientX - r.left) + 'px');
            t.style.setProperty('--my', (e.clientY - r.top) + 'px');
        }
        gPos = [e.clientX, e.clientY];
        if (!gRaf) gRaf = requestAnimationFrame(function () {
            gRaf = 0;
            glowEl.style.setProperty('--gx', gPos[0] + 'px');
            glowEl.style.setProperty('--gy', gPos[1] + 'px');
            var lv = view === 'home' && document.getElementById('vy-live');
            if (lv) {
                var rr = lv.getBoundingClientRect();
                var dx = clamp((gPos[0] - (rr.left + rr.width / 2)) / rr.width, -1, 1);
                var dy = clamp((gPos[1] - (rr.top + rr.height / 2)) / rr.height, -1, 1);
                lv.style.setProperty('--ry', (-8 + dx * 10) + 'deg');
                lv.style.setProperty('--rx', (4 - dy * 8) + 'deg');
            }
        });
    }, { passive: true });

    // اسم القسم كتلميح لما القائمة مطوية
    document.getElementById('vy-side').addEventListener('pointerover', function (e) {
        var t = e.target.closest && e.target.closest('[data-tip]');
        if (!t || !app.classList.contains('mini') || window.innerWidth <= 1000) { tipEl.classList.remove('show'); return; }
        var r = t.getBoundingClientRect();
        tipEl.textContent = t.getAttribute('data-tip');
        // القائمة يمين الشاشة: التلميح يطلع يسار العنصر
        tipEl.style.left = Math.max(8, r.left - 12 - tipEl.offsetWidth) + 'px';
        tipEl.style.top = (r.top + r.height / 2 - 16) + 'px';
        tipEl.classList.add('show');
    });
    document.getElementById('vy-side').addEventListener('pointerleave', function () { tipEl.classList.remove('show'); });

    /* ---------------- تشغيل ---------------- */

    function showGate(kind, closable) {
        gbox.textContent = '';
        // يسار: هوية Veyro ومزاياها — يمين: الرسالة والأزرار
        var br = el('div', 'ob-gbrand');
        var logo = el('img', 'ob-glogo');
        logo.src = 'brand/veyro-logo.webp';
        logo.alt = 'Veyro فيرو';
        logo.width = 260; logo.height = 128;
        br.appendChild(logo);
        var ul = el('ul');
        ['شاشات برابط لكل وحدة على OBS و TikTok LIVE Studio', 'أليرتات الهدايا والمتابعين والشير', 'توب الداعمين والأهداف والعدّادات', 'كل تعديل ينحفظ ويوصل للبث خلال ثواني'].forEach(function (t) {
            var li = el('li');
            li.innerHTML = svg(ic('check'));
            li.appendChild(el('span', null, t));
            ul.appendChild(li);
        });
        br.appendChild(ul);
        var f = el('div', 'ob-gform');
        if (kind === 'login') {
            buildLoginForm(f);
        } else if (kind === 'preview') {
            // يوضّح أي حساب داخل (كثير يجرّب بحساب ثاني أو بنافذة متخفية)، ويعيد التحقق بدون ما يطلع من فيرو
            var gu = gateUser || me || {};
            f.appendChild(el('h2', null, 'فيرو بمرحلة التجربة'));
            f.appendChild(el('p', null, 'متاح الحين للإدارة وللحسابات اللي عندها صلاحية «تجربة Veyro».'));
            var who = el('div', 'ob-gwho');
            who.appendChild(el('span', null, 'داخل بحساب:'));
            who.appendChild(el('b', null, (gu.display_name || gu.username || 'حسابك') + (gu.username ? ' (@' + gu.username + ')' : '')));
            f.appendChild(who);
            f.appendChild(el('p', 'ob-gsub', 'لو عطيت هالحساب الصلاحية للحين، اضغط «تحقّق مرة ثانية» وتنفتح على طول. ولو ما انفتحت، تأكد إنك داخل بنفس الحساب اللي عطيته الصلاحية.'));
            var again = button('', 'ob-btn primary lg', function () {
                again.disabled = true;
                again.lastChild.textContent = 'يتحقق…';
                setTimeout(function () { gate.hidden = true; start(true); }, 300);
            });
            again.innerHTML = svg(ic('check'));
            again.appendChild(el('span', null, 'تحقّق مرة ثانية'));
            f.appendChild(again);
            var acts = el('div', 'ob-gacts');
            acts.appendChild(button('دخول بحساب ثاني', 'ob-btn ghost', function () {
                var done = function () { me = null; gateUser = null; renderUser(); showGate('login'); };
                if (window.AGPAuth && window.AGPAuth.logout) window.AGPAuth.logout().then(done, done); else done();
            }));
            var c = el('a', 'ob-btn ghost', 'المحرر القديم');
            c.href = '../overlay/index.html';
            acts.appendChild(c);
            f.appendChild(acts);
        } else if (kind === 'blocked') {
            var banned = vyInfo && vyInfo.status === 'banned';
            f.appendChild(el('h2', null, banned ? 'حسابك محظور من فيرو' : 'حسابك موقوف مؤقتاً'));
            f.appendChild(el('p', null, (vyInfo && vyInfo.statusReason ? 'السبب: ' + vyInfo.statusReason + '. ' : '') + 'شاشاتك بالبث متوقفة. لو تشوف إن فيه خطأ، تواصل مع الإدارة.'));
            var bb = el('a', 'ob-btn primary lg', 'رجوع لحسابي');
            bb.href = '../profile.html';
            f.appendChild(bb);
        } else if (kind === 'subscribe') {
            var sst = vyInfo && vyInfo.sub ? vyInfo.sub.state : 'none';
            f.appendChild(el('h2', null, closable && vyInfo && vyInfo.sub && vyInfo.sub.active ? 'اشتراكك: ' + subText(vyInfo.sub) : 'فعّل اشتراكك'));
            f.appendChild(el('p', null, (sst === 'expired' ? 'اشتراكك بفيرو انتهى. ' : closable ? '' : 'أدوات فيرو للمشتركين. ') + 'اشترك أو جدّد من متجر ألعاب أيمن، أو اكتب كود اشتراك.'));
            // الخطط والسعر لهذا الحساب (مشترك الألعاب ياخذ خصم) — الدفع بمتجر الألعاب
            var st = vyInfo && vyInfo.store;
            if (st && st.plans && st.plans.length) {
                var pl = el('div', 'vy-plans');
                st.plans.forEach(function (p) {
                    var c = el('div', 'vy-plan');
                    c.appendChild(el('b', null, p.name));
                    var pr = el('span', 'pr');
                    if (p.discount) { pr.appendChild(el('s', null, String(p.price))); pr.appendChild(document.createTextNode(' ')); }
                    pr.appendChild(el('strong', null, String(p.final)));
                    pr.appendChild(el('small', null, ' ر.س / ' + p.days + ' يوم'));
                    c.appendChild(pr);
                    if (p.discount) c.appendChild(el('span', 'off', 'خصم مشتركي الألعاب ' + p.discount + '٪'));
                    pl.appendChild(c);
                });
                f.appendChild(pl);
                if (!st.gamesSubscriber && st.plans.some(function (p) { return p.price && p.discount === 0; })) f.appendChild(el('div', 'fine', 'مشتركين منصة الألعاب لهم خصم على اشتراك فيرو.'));
                var sbtn = el('a', 'ob-btn primary lg', 'اشترك من المتجر');
                sbtn.href = st.url || '../frames.html';
                f.appendChild(sbtn);
            }
            var cf = el('form', 'ob-glogin');
            var ci = el('input', 'ob-input ltr');
            ci.placeholder = 'VEYRO-XXXX-XXXX'; ci.autocomplete = 'off'; ci.spellcheck = false;
            ci.setAttribute('aria-label', 'كود الاشتراك');
            cf.appendChild(ci);
            var cb = el('button', 'ob-btn primary lg', 'تفعيل الكود');
            cb.type = 'submit';
            cf.appendChild(cb);
            cf.addEventListener('submit', function (e) {
                e.preventDefault();
                if (!ci.value.trim()) return;
                cb.disabled = true;
                redeemCode(ci.value.trim()).then(function (ok) { cb.disabled = false; if (ok && vyInfo.sub && vyInfo.sub.active) { gate.hidden = true; if (!closable) loadScreens(); } });
            });
            f.appendChild(cf);
            if (closable) f.appendChild(button('رجوع', 'ob-btn ghost', function () { gate.hidden = true; }));
        } else if (kind === 'streamer') {
            f.appendChild(el('h2', null, 'لحسابات الستريمر'));
            f.appendChild(el('p', null, 'أدوات Veyro لحسابات الستريمر بس. لو تبث على تيك توك، تواصل مع الإدارة لتحويل حسابك.'));
            var b = el('a', 'ob-btn primary lg', 'رجوع لحسابي');
            b.href = '../profile.html';
            f.appendChild(b);
        } else {
            f.appendChild(el('h2', null, 'ما قدرنا نفتح شاشاتك'));
            f.appendChild(el('p', null, 'تأكد من الاتصال بالإنترنت وحدّث الصفحة.'));
            f.appendChild(button('حدّث الصفحة', 'ob-btn primary lg', function () { location.reload(); }));
        }
        f.appendChild(el('div', 'fine', 'Veyro — من منظومة ألعاب أيمن'));
        gbox.appendChild(br);
        gbox.appendChild(f);
        gate.hidden = false;
        gateClosable = !!closable;
    }
    // النافذة اللي تنقفل (الاشتراك من «اشتراكاتي»): Esc أو الضغط على الخلفية يقفلها — البوابات الإلزامية (الدخول، الحظر…) ما تنقفل
    var gateClosable = false;
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !gate.hidden && gateClosable) gate.hidden = true; });
    gate.addEventListener('click', function (e) { if (e.target === gate && gateClosable) gate.hidden = true; });

    /**
     * الدخول داخل Veyro نفسه بنفس حساب ألعاب أيمن (نفس السيرفر و AGPAuth) — بدون تحويل لصفحة login.html.
     * الإيميل/اليوزر + كلمة المرور، وجوجل. تيك توك يمر على صفحة موافقة تيك توك ويرجع هنا تلقائياً.
     * ولو المستخدم داخل أصلاً بموقع ألعاب أيمن، الجلسة نفسها تنقرى هنا وما تطلع البوابة.
     */
    var GOOGLE_CLIENT_ID = '777683353907-hkemaaft5t7mktgtjvlf47ptuqk93qbg.apps.googleusercontent.com'; // نفس login.html
    var LOGIN_ERRORS = {
        invalid_credentials: 'البيانات غلط — تأكد من الإيميل أو اليوزر وكلمة المرور',
        device_locked: 'هذا الحساب وصل للحد الأقصى من الأجهزة (3 أجهزة). تواصل مع الإدارة للسماح بجهاز جديد.'
    };

    function buildLoginForm(f) {
        f.appendChild(el('h2', null, 'سجّل دخولك'));
        f.appendChild(el('p', null, 'ادخل بنفس حسابك في ألعاب أيمن، وتنفتح شاشاتك على طول.'));
        var form = el('form', 'ob-glogin');
        form.noValidate = true;

        function field(label, type, auto, ph, ltr) {
            var w = el('label', 'ob-field');
            w.appendChild(el('span', null, label));
            var inp = el('input', 'ob-input' + (ltr ? ' ltr' : ''));
            inp.type = type; inp.autocomplete = auto; inp.placeholder = ph; inp.spellcheck = false;
            inp.setAttribute('autocapitalize', 'off');
            w.appendChild(inp);
            form.appendChild(w);
            return { wrap: w, input: inp };
        }
        var idF = field('البريد الإلكتروني أو اسم المستخدم', 'text', 'username', 'name@mail.com أو username', true);
        var pwF = field('كلمة المرور', 'password', 'current-password', '••••••••', true);
        // زر إظهار/إخفاء كلمة المرور
        var pwBox = el('div', 'ob-pw');
        pwF.wrap.insertBefore(pwBox, pwF.input);
        pwBox.appendChild(pwF.input);
        var eye = button('إظهار', null, function () {
            var show = pwF.input.type === 'password';
            pwF.input.type = show ? 'text' : 'password';
            eye.textContent = show ? 'إخفاء' : 'إظهار';
        });
        pwBox.appendChild(eye);

        var links = el('div', 'ob-glinks');
        var forgot = el('a', null, 'نسيت كلمة المرور؟');
        forgot.href = '../login.html';
        links.appendChild(forgot);
        form.appendChild(links);

        var submit = el('button', 'ob-btn primary lg');
        submit.type = 'submit';
        submit.innerHTML = svg(ic('login'));
        submit.appendChild(el('span', null, 'دخول'));
        form.appendChild(submit);
        var note = el('div', 'ob-gnote');
        note.setAttribute('role', 'status');
        form.appendChild(note);
        function say(msg, ok) { note.textContent = msg || ''; note.classList.toggle('ok', !!ok); }

        var busy = false;
        function setBusy(on) { busy = on; submit.disabled = on; }
        function finish(r) {
            setBusy(false);
            if (r && r.success) { say('أهلاً فيك ✓', true); gate.hidden = true; start(); return; }
            say(LOGIN_ERRORS[r && r.error] || (r && r.message) || 'تعذّر تسجيل الدخول، حاول مرة ثانية', false);
        }
        function failNet() { setBusy(false); say('تعذّر الوصول للخادم — تأكد من الاتصال بالإنترنت', false); }

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            if (busy) return;
            var id = idF.input.value.trim().replace(/^@+/, '');
            var pw = pwF.input.value;
            if (!id) { say('اكتب الإيميل أو اسم المستخدم', false); idF.input.focus(); return; }
            if (!pw) { say('اكتب كلمة المرور', false); pwF.input.focus(); return; }
            if (!window.AGPAuth || !window.AGPAuth.login) { say('تعذّر تحميل نظام الحسابات — حدّث الصفحة', false); return; }
            setBusy(true);
            say('جارٍ تسجيل الدخول…', true);
            window.AGPAuth.login(id, pw).then(finish, failNet);
        });

        form.appendChild(el('div', 'or', 'أو'));
        var gbtn = el('div', 'ob-google');
        form.appendChild(gbtn);
        // تيك توك: صفحة موافقة تيك توك ثم يرجع لـVeyro تلقائياً (?next=)
        if (window.AGPAuth && window.AGPAuth.tiktokLoginUrl) {
            var tt = el('a', 'ob-btn ghost lg tt');
            tt.href = window.AGPAuth.tiktokLoginUrl('veyro/index.html');
            tt.innerHTML = svg('<path d="M16.6 5.82A4.28 4.28 0 0115.54 3h-3.09v12.4a2.59 2.59 0 01-2.59 2.5 2.6 2.6 0 01-2.59-2.6 2.6 2.6 0 013.37-2.48V9.66a5.73 5.73 0 00-.78-.05A5.68 5.68 0 004.18 15.3 5.68 5.68 0 009.86 21a5.68 5.68 0 005.68-5.7V9.01a7.35 7.35 0 004.3 1.38V7.3a4.29 4.29 0 01-3.24-1.48z"/>');
            tt.appendChild(el('span', null, 'الدخول بتيك توك'));
            form.appendChild(tt);
        }
        var sg = el('div', 'ob-gsignup', 'ما عندك حساب؟ ');
        var sgA = el('a', null, 'أنشئ حساب جديد');
        sgA.href = '../signup.html';
        sg.appendChild(sgA);
        form.appendChild(sg);
        f.appendChild(form);

        // بعد ما تنعرض البوابة: زر جوجل (يحتاج عرض العنصر) والتركيز على أول خانة
        setTimeout(function () {
            mountGoogle(gbtn, function (resp) {
                if (busy || !resp || !resp.credential || !window.AGPAuth || !window.AGPAuth.loginWithGoogle) return;
                setBusy(true);
                say('جارٍ الدخول بحساب جوجل…', true);
                window.AGPAuth.loginWithGoogle(resp.credential).then(finish, failNet);
            });
            if (window.innerWidth > 900) idF.input.focus();
        }, 0);
    }

    function mountGoogle(box, onCredential) {
        function render() {
            try {
                window.google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: onCredential });
                window.google.accounts.id.renderButton(box, { type: 'standard', theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', locale: 'ar', width: Math.max(220, Math.min(box.offsetWidth || 320, 400)) });
            } catch (e) { box.textContent = ''; }
        }
        if (window.google && window.google.accounts && window.google.accounts.id) { render(); return; }
        var s = document.querySelector('script[data-vy-gsi]');
        if (!s) {
            s = document.createElement('script');
            s.src = 'https://accounts.google.com/gsi/client';
            s.async = true;
            s.setAttribute('data-vy-gsi', '1');
            document.head.appendChild(s);
        }
        s.addEventListener('load', render);
    }

    /** الصفحة من الرابط: #home، #screens، #tools/<قسم> (أو ?s=<شاشة> = المحرر). */
    function viewFromUrl() {
        var qv = new URLSearchParams(location.search).get('view');
        if (qv) {
            if (secOf(qv)) return { view: 'editor', sec: qv };
            if (VIEWS_ALL.indexOf(qv) !== -1 && qv !== 'editor') return { view: qv };
        }
        // الروابط القديمة بالـ# (#home، #screens، #stats، #tools/<قسم>)
        var h = (location.hash || '').replace(/^#/, '');
        var m = /^tools\/(\w+)$/.exec(h);
        if (m && secOf(m[1])) return { view: 'editor', sec: m[1] };
        if (h === 'screens') return { view: 'screens' };
        if (h === 'stats') return { view: 'stats' };
        if (h === 'tools') return { view: 'editor' };
        if (new URLSearchParams(location.search).get('s')) return { view: 'editor' };
        return { view: 'home' };
    }

    /**
     * مرحلة التجربة: Veyro للإدارة (role = admin) ولحسابات «تجربة Veyro» (permissions.veyro_tester). من السيرفر (/api/auth/me)
     * مو من الكاش. لفتحه للستريمرز: خلّ PREVIEW_ADMIN_ONLY = false.
     */
    var PREVIEW_ADMIN_ONLY = true;
    var gateUser = null; // الحساب اللي طلعت له بوابة «مرحلة التجربة» (يبان فيها)

    /** fresh = «تحقّق مرة ثانية»: سيرفر فيرو يسأل سيرفر الألعاب من جديد بدل النتيجة المحفوظة (5 دقايق). */
    function start(fresh) {
        renderUser();
        if (!token()) { renderHome(); showGate('login'); return; }
        api('GET', '/api/auth/me' + (fresh === true ? '?fresh=1' : '')).then(function (m) {
            if (m._status === 401) { renderHome(); showGate('login'); return; }
            if (!m.success || !m.user) { renderHome(); showGate('error'); return; }
            // لوحة تحكم فيرو (veyro/admin.html): حالة الحساب، «للأدمن بس»، الاشتراك الإلزامي، والإعلان
            vyInfo = m.veyro || null;
            renderUser();
            paintAnnounce();
            if (vyInfo && vyInfo.status && vyInfo.status !== 'active') { renderHome(); showGate('blocked'); return; }
            // الأدمن، أو حساب عنده صلاحية «تجربة Veyro» (من لوحة الأدمن أو لوحة فيرو)
            var special = m.user.role === 'admin' || Boolean(m.user.permissions && m.user.permissions.veyro_tester) || Boolean(vyInfo && vyInfo.isAdmin);
            var previewOnly = vyInfo ? vyInfo.previewAdminOnly : PREVIEW_ADMIN_ONLY;
            if (previewOnly && !special) { gateUser = m.user; renderHome(); showGate('preview'); return; }
            if (vyInfo && vyInfo.requireSub && !special && !(vyInfo.sub && vyInfo.sub.active)) { renderHome(); showGate('subscribe'); return; }
            loadScreens();
        }).catch(function () { renderHome(); showGate('error'); });
    }

    function loadScreens() {
        api('GET', '/api/screens').then(function (d) {
            if (d._status === 401) { renderHome(); showGate('login'); return; }
            if (d._status === 402) { renderHome(); showGate('subscribe'); return; }
            if (d._status === 403 && /^veyro_/.test(d.error || '')) { vyInfo = Object.assign({}, vyInfo || {}, { status: d.error.slice(6) }); renderHome(); showGate('blocked'); return; }
            if (d._status === 403) { renderHome(); showGate('streamer'); return; }
            if (!d.success) { renderHome(); showGate('error'); return; }
            screens = d.screens || [];
            maxScreens = d.max || maxScreens;
            tiktokLinked = d.tiktokLinked !== false;
            renderUser();
            var want = Number(new URLSearchParams(location.search).get('s'));
            if (!want) { try { want = Number(localStorage.getItem(LAST_KEY)); } catch (e) { want = 0; } }
            var first = screens.filter(function (x) { return x.id === want; })[0] || screens[0];
            if (first) openScreen(first);
            var v = viewFromUrl();
            // حساب جديد: أول شاشة تنسوى، وبعدها يفتح القسم اللي بالرابط
            if (!screens.length) { go('home'); createScreen('شاشتي الأولى', null, true, function () { go(v.view, v.sec); }); }
            else go(v.view, v.sec);
        }).catch(function () { renderHome(); showGate('error'); });
    }

    // بيانات جديدة: نعيد رسم أدوات البيانات بس (الأليرت والنصوص وحركتها ما تنلمس)
    O.onStats(function () {
        if (!drag && !resize && F) S().items.forEach(function (it) { if (O.isDataItem(it) && !O.refreshItem(nodes[it.id], it)) rebuildNode(it); });
        paintStatus();
    });
    O.onLink(paintStatus);
    window.addEventListener('resize', function () { if (!drag) renderCanvas(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (!drag) renderCanvas(); });

    window.addEventListener('resize', function () { if (window.innerWidth > 1000) app.classList.remove('drawer'); });
    // تغيّر الرابط (?view= من زر الرجوع/التقدّم، أو #tools/<قسم> القديم) — نفتح الصفحة بدون ما نضيف للتاريخ
    function onUrlChange() {
        if (!screens.length && !cur) return;
        var v = viewFromUrl();
        if (v.view !== view || (v.sec && v.sec !== section)) { fromPop = true; try { go(v.view, v.sec); } finally { fromPop = false; } }
    }
    window.addEventListener('popstate', onUrlChange);
    window.addEventListener('hashchange', onUrlChange);
    renderRail();
    paintTopConn();
    if (token()) loadStreamlabs();
    paintStatus();
    start();
}());

/**
 * «أكفش» — سجل الرموز الثابت (57 رمز = عدد رموز المستوي الإسقاطي من الرتبة 7).
 *
 * هوية الرمز هي id (رقمه بالمجموعة الرياضية ak-deck.js) — مو الصورة ولا اسم الملف
 * ولا أي إيموجي. التفاحة تبقى id 0 بكل الكروت مهما تغيّر حجمها أو زاويتها.
 *
 * كل رمز: { id, key, nameAr, nameEn, aliases, category, asset, assetType, style, license }
 *   aliases: أسماء عربية (وإنجليزية) بديلة مقبولة بالإجابة الكتابية. المطابقة بعد التطبيع
 *   (ak-arabic.js)، و«ال» التعريف تنشال تلقائياً فما يحتاج نكتب «التفاحة» و«تفاحة».
 *   ممنوع اسم بديل يشير لرمزين (اختبار tests/ak-symbols.test.js يتأكد).
 *
 * الأصول: رسومات SVG أصلية مرسومة لهذا المشروع (tools/akfash-symbols/art.js) — مو
 * إيموجي أبل ولا أي أصول مرخّصة من طرف ثالث.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else { root.AKFASH = root.AKFASH || {}; root.AKFASH.Symbols = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var LICENSE = 'Original artwork created for Ayman Games (aymngames.online) — project-owned, no third-party assets';
    var ASSET_DIR = '/games/akfash/assets/symbols/';

    var CATEGORIES = {
        food: 'أطعمة وفواكه', animal: 'حيوانات', landmark: 'معالم عربية وسعودية', plant: 'نباتات',
        transport: 'مركبات', electronics: 'أدوات إلكترونية', tool: 'أدوات ومعدات', space: 'فضاء',
        sport: 'رياضة', shape: 'أشكال هندسية', sign: 'مرور وتحذير'
    };

    // [key, nameAr, nameEn, category, style, aliases]
    var RAW = [
        ['apple', 'تفاحة', 'Apple', 'food', '3d', ['تفاح', 'تفاحه']],
        ['banana', 'موزة', 'Banana', 'food', 'cartoon', ['موز', 'موزه', 'موزا']],
        ['watermelon', 'بطيخة', 'Watermelon', 'food', 'flat', ['بطيخ', 'حبحب', 'جح', 'رقي']],
        ['grapes', 'عنب', 'Grapes', 'food', '3d', ['عنبة', 'عناقيد عنب', 'عنقود عنب', 'عنقود']],
        ['strawberry', 'فراولة', 'Strawberry', 'food', 'cartoon', ['فراوله', 'فراولا', 'فريز', 'فرولة', 'فراولايه']],
        ['pizza', 'بيتزا', 'Pizza', 'food', 'cartoon', ['بيزا', 'بيتزه', 'قطعة بيتزا', 'شريحة بيتزا']],
        ['icecream', 'آيس كريم', 'Ice cream', 'food', 'cartoon', ['ايسكريم', 'ايس كريم', 'آيسكريم', 'بوظة', 'مثلجات', 'جيلاتي', 'دندرمة']],
        ['carrot', 'جزرة', 'Carrot', 'food', 'flat', ['جزر']],
        ['burger', 'برجر', 'Burger', 'food', 'cartoon', ['برقر', 'برغر', 'همبرجر', 'همبرقر', 'هامبرجر', 'هامبرغر', 'بيرجر']],
        ['donut', 'دونات', 'Donut', 'food', '3d', ['دونت', 'دونتس', 'دوناتس', 'كعكة دونات']],

        ['lion', 'أسد', 'Lion', 'animal', 'cartoon', ['سبع', 'ليث']],
        ['cat', 'قطة', 'Cat', 'animal', 'cartoon', ['قط', 'بسة', 'بسه', 'قطوة', 'قطو', 'هرة', 'هر', 'بسبس']],
        ['fish', 'سمكة', 'Fish', 'animal', '3d', ['سمك', 'سمچة']],
        ['turtle', 'سلحفاة', 'Turtle', 'animal', 'cartoon', ['سلحفاه', 'سلحفا', 'سلحفية', 'سلحفاية', 'سلاحف']],
        ['butterfly', 'فراشة', 'Butterfly', 'animal', 'flat', ['فراشه', 'فراش', 'فراشات']],
        ['penguin', 'بطريق', 'Penguin', 'animal', 'cartoon', ['بطريج', 'بنقوين', 'بنجوين', 'بطاريق']],
        ['bee', 'نحلة', 'Bee', 'animal', 'cartoon', ['نحل', 'نحله', 'دبور']],
        ['octopus', 'أخطبوط', 'Octopus', 'animal', '3d', ['اخطبوط', 'اخطابيط']],

        ['camel', 'جمل', 'Camel', 'landmark', 'flat', ['بعير', 'ناقة', 'ناقه', 'ابل', 'حاشي', 'قعود']],
        ['palm', 'نخلة', 'Palm tree', 'landmark', 'cartoon', ['نخله', 'نخل', 'نخيل', 'شجرة نخل', 'شجرة نخيل']],
        ['dallah', 'دلة', 'Dallah', 'landmark', '3d', ['دله', 'دلة قهوة', 'دلة القهوة', 'دلال', 'ابريق قهوة']],
        ['kingdomtower', 'برج المملكة', 'Kingdom Tower', 'landmark', '3d', ['برج', 'برج مملكة', 'المملكة سنتر', 'مملكة سنتر', 'ناطحة سحاب']],
        ['tent', 'خيمة', 'Tent', 'landmark', 'cartoon', ['خيمه', 'بيت شعر', 'بيت الشعر', 'خيام', 'مخيم']],

        ['cactus', 'صبار', 'Cactus', 'plant', 'cartoon', ['صبارة', 'صباره', 'صبير', 'كاكتوس']],
        ['rose', 'وردة', 'Rose', 'plant', '3d', ['ورده', 'ورد', 'زهرة', 'زهره', 'زهور', 'جورية', 'وردة حمراء']],
        ['mushroom', 'فطر', 'Mushroom', 'plant', 'cartoon', ['فطرة', 'مشروم', 'عيش الغراب']],

        ['car', 'سيارة', 'Car', 'transport', '3d', ['سياره', 'عربية', 'عربيه', 'موتر', 'سيارات']],
        ['bicycle', 'دراجة', 'Bicycle', 'transport', 'geometric', ['دراجه', 'سيكل', 'سيكل هوائي', 'دراجة هوائية', 'بسكليت', 'بايسكل']],
        ['airplane', 'طائرة', 'Airplane', 'transport', 'flat', ['طائره', 'طيارة', 'طياره', 'طيران', 'طيارات']],
        ['boat', 'قارب', 'Boat', 'transport', 'cartoon', ['قارب شراعي', 'سفينة', 'سفينه', 'مركب', 'شراع', 'لنش']],

        ['phone', 'جوال', 'Phone', 'electronics', '3d', ['هاتف', 'موبايل', 'تليفون', 'تلفون', 'جوال ذكي', 'آيفون', 'ايفون']],
        ['laptop', 'لابتوب', 'Laptop', 'electronics', 'flat', ['لاب توب', 'حاسوب', 'حاسب', 'كمبيوتر', 'كمبيوتر محمول', 'حاسب محمول', 'لابتوبات']],
        ['headphones', 'سماعة', 'Headphones', 'electronics', '3d', ['سماعه', 'سماعات', 'سماعة راس', 'هيدفون']],
        ['camera', 'كاميرا', 'Camera', 'electronics', '3d', ['كاميره', 'كميرا', 'آلة تصوير', 'كامرة']],
        ['bulb', 'لمبة', 'Light bulb', 'electronics', '3d', ['لمبه', 'مصباح', 'لمبات']],

        ['hammer', 'مطرقة', 'Hammer', 'tool', 'flat', ['مطرقه', 'شاكوش', 'جاكوش', 'مطراق']],
        ['scissors', 'مقص', 'Scissors', 'tool', 'cartoon', ['مقصات', 'مقص قص']],
        ['key', 'مفتاح', 'Key', 'tool', '3d', ['مفاتيح', 'مفتاح باب', 'مفتاح ذهبي']],
        ['magnet', 'مغناطيس', 'Magnet', 'tool', 'cartoon', ['مغناطيسية', 'مقناطيس', 'مغنطيس']],
        ['umbrella', 'مظلة', 'Umbrella', 'tool', 'flat', ['مظله', 'شمسية', 'شمسيه', 'برولي']],
        ['glasses', 'نظارة', 'Glasses', 'tool', 'cartoon', ['نظاره', 'نظارات', 'نضارة', 'نضاره']],
        ['clock', 'ساعة', 'Clock', 'tool', 'cartoon', ['ساعه', 'منبه', 'ساعة منبه', 'ساعة حائط', 'ساعات']],

        ['rocket', 'صاروخ', 'Rocket', 'space', 'cartoon', ['صواريخ', 'مركبة فضائية', 'مركبة فضاء']],
        ['planet', 'كوكب', 'Planet', 'space', '3d', ['زحل', 'كوكب زحل', 'كواكب', 'كوكب بحلقة']],
        ['satellite', 'قمر صناعي', 'Satellite', 'space', 'flat', ['قمر اصطناعي', 'ستالايت', 'ساتلايت']],
        ['sun', 'شمس', 'Sun', 'space', 'geometric', ['شموس']],

        ['football', 'كرة قدم', 'Football', 'sport', '3d', ['كورة قدم', 'كوره قدم', 'كرة القدم', 'فوتبول', 'سوكر']],
        ['basketball', 'كرة سلة', 'Basketball', 'sport', '3d', ['كورة سلة', 'كوره سله', 'كرة السلة', 'باسكت', 'باسكتبول', 'سلة']],
        ['trophy', 'كأس', 'Trophy', 'sport', '3d', ['كاس', 'كأس البطولة', 'كاس ذهبي', 'جائزة', 'بطولة']],

        ['heart', 'قلب', 'Heart', 'shape', '3d', ['قلوب', 'حب', 'قلب احمر']],
        ['star', 'نجمة', 'Star', 'shape', 'geometric', ['نجمه', 'نجم', 'نجوم', 'نجمة زرقاء']],
        ['lightning', 'برق', 'Lightning', 'shape', 'geometric', ['صاعقة', 'صاعقه', 'برقة', 'كهرباء', 'رعد']],
        ['diamond', 'ألماس', 'Diamond', 'shape', '3d', ['الماسة', 'ماس', 'ماسة', 'جوهرة', 'جوهره', 'دايموند', 'الماسه']],

        ['trafficlight', 'إشارة مرور', 'Traffic light', 'sign', 'sign', ['اشارة', 'اشاره', 'اشارة ضوئية', 'اشارة المرور', 'اشاره مرور', 'سيقنال', 'اشارة مرورية']],
        ['warning', 'علامة تحذير', 'Warning sign', 'sign', 'sign', ['تحذير', 'انتباه', 'خطر', 'علامة تعجب', 'تنبيه', 'علامة خطر', 'مثلث تحذير']],
        ['noentry', 'ممنوع الدخول', 'No entry', 'sign', 'sign', ['ممنوع', 'ممنوع دخول', 'لا دخول', 'عكس السير']],
        ['cone', 'قمع مرور', 'Traffic cone', 'sign', 'sign', ['قمع', 'كون مرور', 'مخروط', 'مخروط مرور', 'قمع برتقالي']]
    ];

    var SYMBOLS = RAW.map(function (r, i) {
        return Object.freeze({
            id: i, key: r[0], nameAr: r[1], nameEn: r[2], category: r[3],
            aliases: Object.freeze(r[5].slice()),
            asset: ASSET_DIR + r[0] + '.svg', assetType: 'svg', style: r[4], license: LICENSE
        });
    });
    Object.freeze(SYMBOLS);

    var BY_KEY = {};
    SYMBOLS.forEach(function (s) { BY_KEY[s.key] = s; });

    /** id والصورة بس (بدون الأسماء) */
    function publicTable() { return SYMBOLS.map(function (s) { return { id: s.id, key: s.key, asset: s.asset }; }); }

    return { SYMBOLS: SYMBOLS, BY_KEY: BY_KEY, CATEGORIES: CATEGORIES, LICENSE: LICENSE, publicTable: publicTable };
});

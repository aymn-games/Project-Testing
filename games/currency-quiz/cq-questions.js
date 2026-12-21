/**
 * عملات العالم — بنك الأسئلة (تقرأه game.html كـ DATA = window.FA_QUESTIONS).
 *
 * كل الأسئلة عن العملات، بأنواع مختلفة (كل نوع = فئة بشاشة الفئات):
 *   cur      : اسم الدولة ← اسم عملتها
 *   note     : صورة الورقة النقدية ← اسم العملة
 *   flag     : صورة علم الدولة ← اسم عملتها
 *   country  : اسم العملة ← الدولة صاحبتها (للعملات اللي اسمها خاص بدولة وحدة)
 *   symbol   : رمز العملة أو إيموجي الفلوس ← اسم العملة
 *   iso      : الكود الدولي (USD) ← اسم العملة
 *   writeiso : اسم العملة ← اكتب كودها الدولي
 *   sub      : العملة = 100 ؟ ← اسم الجزء الصغير منها (هللة، فلس، سنت...)
 *   choice   : عملة الدولة من 4 خيارات (يقبل الاسم أو رقم الخيار)
 *   trivia   : معلومات عامة عن العملات
 *
 * DATA.make(kind) يرجع سؤال جاهز {sub, prompt|img|emoji|words, answer, accept, dir, ls}
 * بدون تكرار لين تخلص أسئلة النوع، و DATA.checkAnswer(text, q) يفحص الإجابة
 * بكل طرق كتابتها (همزات، ة/ه، ى/ي، "ال"، التشكيل، الأرقام العربية والكلمات،
 * الكود الدولي، الاسم الإنجليزي، ومع أو بدون اسم الدولة: ريال = ريال سعودي = الريال السعودي).
 */
(function () {
    'use strict';

    // [رمز العلم, الدولة, [أسماء أخرى للدولة], العملة (الاسم القصير), الاسم الكامل,
    //  [صيغ مقبولة أخرى], الكود الدولي, الجزء الصغير|null, [صيغ أخرى للجزء], خيارات]
    // خيارات: u = اسم العملة خاص بهالدولة (ينسأل «لمن هذه العملة؟») · m = عملة مشهورة (ينسأل عن كودها)
    var C = [
        // العالم العربي
        ['sa', 'السعودية', ['المملكة العربية السعودية', 'المملكة', 'السعوديه', 'ksa'], 'ريال', 'ريال سعودي', ['riyal', 'rial', 'ريال سعودى'], 'SAR', 'هللة', ['halala', 'هللات'], 'm'],
        ['ae', 'الإمارات', ['الإمارات العربية المتحدة', 'امارات', 'uae'], 'درهم', 'درهم إماراتي', ['dirham', 'درهم اماراتي'], 'AED', 'فلس', ['فلوس', 'fils'], 'm'],
        ['kw', 'الكويت', ['دولة الكويت', 'kuwait'], 'دينار', 'دينار كويتي', ['dinar'], 'KWD', 'فلس', ['فلوس', 'fils'], 'm'],
        ['qa', 'قطر', ['دولة قطر', 'qatar'], 'ريال', 'ريال قطري', ['riyal', 'rial'], 'QAR', 'درهم', ['دراهم', 'dirham'], 'm'],
        ['bh', 'البحرين', ['مملكة البحرين', 'bahrain'], 'دينار', 'دينار بحريني', ['dinar'], 'BHD', 'فلس', ['فلوس', 'fils'], 'm'],
        ['om', 'عمان', ['سلطنة عمان', 'oman'], 'ريال', 'ريال عماني', ['riyal', 'rial'], 'OMR', 'بيسة', ['بيسات', 'بيزة', 'baisa'], 'm'],
        ['ye', 'اليمن', ['yemen'], 'ريال', 'ريال يمني', ['riyal', 'rial'], 'YER', null, [], ''],
        ['iq', 'العراق', ['iraq'], 'دينار', 'دينار عراقي', ['dinar'], 'IQD', null, [], ''],
        ['jo', 'الأردن', ['jordan'], 'دينار', 'دينار أردني', ['dinar'], 'JOD', null, [], ''],
        ['sy', 'سوريا', ['سورية', 'syria'], 'ليرة', 'ليرة سورية', ['ليرة سوري', 'lira', 'pound'], 'SYP', null, [], ''],
        ['lb', 'لبنان', ['lebanon'], 'ليرة', 'ليرة لبنانية', ['ليرة لبناني', 'lira', 'pound'], 'LBP', null, [], ''],
        ['eg', 'مصر', ['egypt', 'جمهورية مصر العربية'], 'جنيه', 'جنيه مصري', ['جنية', 'pound', 'egp', 'جني'], 'EGP', 'قرش', ['قروش', 'piastre'], 'm'],
        ['sd', 'السودان', ['sudan'], 'جنيه', 'جنيه سوداني', ['جنية', 'pound'], 'SDG', 'قرش', ['قروش'], ''],
        ['ly', 'ليبيا', ['libya'], 'دينار', 'دينار ليبي', ['dinar'], 'LYD', 'درهم', ['دراهم'], ''],
        ['tn', 'تونس', ['tunisia'], 'دينار', 'دينار تونسي', ['dinar'], 'TND', 'مليم', ['مليمات', 'millime'], ''],
        ['dz', 'الجزائر', ['algeria'], 'دينار', 'دينار جزائري', ['dinar'], 'DZD', 'سنتيم', ['سنتيمات', 'centime'], ''],
        ['ma', 'المغرب', ['المملكة المغربية', 'morocco'], 'درهم', 'درهم مغربي', ['dirham'], 'MAD', 'سنتيم', ['سنتيمات', 'centime'], ''],
        ['mr', 'موريتانيا', ['mauritania'], 'أوقية', 'أوقية موريتانية', ['اوقيه', 'أوقيه', 'ouguiya'], 'MRU', null, [], 'u'],
        ['so', 'الصومال', ['somalia'], 'شلن', 'شلن صومالي', ['شلنغ', 'شيلنغ', 'shilling'], 'SOS', null, [], ''],
        // آسيا
        ['tr', 'تركيا', ['turkey', 'türkiye'], 'ليرة', 'ليرة تركية', ['ليرة تركي', 'lira'], 'TRY', 'قرش', ['قروش', 'kurus', 'كروش'], 'm'],
        ['ir', 'إيران', ['iran'], 'ريال', 'ريال إيراني', ['تومان', 'rial'], 'IRR', null, [], ''],
        ['in', 'الهند', ['india'], 'روبية', 'روبية هندية', ['روبي', 'روبيه هندي', 'rupee'], 'INR', 'بيسة', ['بيزة', 'paisa'], 'm'],
        ['pk', 'باكستان', ['pakistan'], 'روبية', 'روبية باكستانية', ['روبي', 'rupee'], 'PKR', null, [], ''],
        ['bd', 'بنغلاديش', ['بنجلاديش', 'bangladesh'], 'تاكا', 'تاكا بنغلاديشية', ['taka'], 'BDT', null, [], 'u'],
        ['af', 'أفغانستان', ['afghanistan'], 'أفغاني', 'أفغاني', ['afghani'], 'AFN', null, [], 'u'],
        ['cn', 'الصين', ['china'], 'يوان', 'يوان صيني', ['رنمينبي', 'yuan', 'renminbi', 'rmb'], 'CNY', null, [], 'um'],
        ['jp', 'اليابان', ['japan'], 'ين', 'ين ياباني', ['yen'], 'JPY', null, [], 'um'],
        ['kr', 'كوريا الجنوبية', ['كوريا', 'korea', 'south korea'], 'وون', 'وون كوري', ['ون', 'وون كوري جنوبي', 'won'], 'KRW', null, [], 'um'],
        ['th', 'تايلاند', ['تايلند', 'thailand'], 'بات', 'بات تايلندي', ['بهت', 'baht'], 'THB', 'ساتانغ', ['satang'], 'u'],
        ['my', 'ماليزيا', ['malaysia'], 'رينغيت', 'رينغيت ماليزي', ['رينجت', 'رنجت', 'رينقت', 'رنغيت', 'ringgit'], 'MYR', 'سين', ['sen'], 'u'],
        ['id', 'إندونيسيا', ['indonesia'], 'روبية', 'روبية إندونيسية', ['روبيا', 'rupiah'], 'IDR', null, [], ''],
        ['ph', 'الفلبين', ['philippines'], 'بيزو', 'بيزو فلبيني', ['بيسو', 'peso'], 'PHP', null, [], ''],
        ['vn', 'فيتنام', ['vietnam'], 'دونغ', 'دونغ فيتنامي', ['دونج', 'dong'], 'VND', null, [], 'u'],
        ['sg', 'سنغافورة', ['singapore'], 'دولار', 'دولار سنغافوري', ['dollar'], 'SGD', 'سنت', ['cent'], ''],
        ['ru', 'روسيا', ['russia'], 'روبل', 'روبل روسي', ['روبيل', 'ruble', 'rouble'], 'RUB', 'كوبيك', ['kopek'], 'um'],
        // أوروبا
        ['gb', 'بريطانيا', ['المملكة المتحدة', 'انجلترا', 'انكلترا', 'uk', 'england'], 'جنيه إسترليني', 'جنيه إسترليني', ['باوند', 'إسترليني', 'جنيه', 'جنيه بريطاني', 'pound', 'sterling'], 'GBP', 'بنس', ['بنسات', 'penny', 'pence', 'بيني'], 'um'],
        ['de', 'ألمانيا', ['germany'], 'يورو', 'يورو', ['euro', 'يوروه'], 'EUR', 'سنت', ['cent', 'سنتات'], ''],
        ['fr', 'فرنسا', ['france'], 'يورو', 'يورو', ['euro', 'يوروه'], 'EUR', 'سنت', ['cent', 'سنتات'], ''],
        ['it', 'إيطاليا', ['italy'], 'يورو', 'يورو', ['euro', 'يوروه'], 'EUR', 'سنت', ['cent', 'سنتات'], ''],
        ['es', 'إسبانيا', ['اسبانيا', 'spain'], 'يورو', 'يورو', ['euro', 'يوروه'], 'EUR', 'سنت', ['cent', 'سنتات'], ''],
        ['pt', 'البرتغال', ['portugal'], 'يورو', 'يورو', ['euro', 'يوروه'], 'EUR', 'سنت', ['cent', 'سنتات'], ''],
        ['nl', 'هولندا', ['netherlands', 'holland'], 'يورو', 'يورو', ['euro', 'يوروه'], 'EUR', 'سنت', ['cent', 'سنتات'], ''],
        ['gr', 'اليونان', ['greece'], 'يورو', 'يورو', ['euro', 'يوروه'], 'EUR', 'سنت', ['cent', 'سنتات'], ''],
        ['be', 'بلجيكا', ['belgium'], 'يورو', 'يورو', ['euro', 'يوروه'], 'EUR', 'سنت', ['cent', 'سنتات'], ''],
        ['at', 'النمسا', ['austria'], 'يورو', 'يورو', ['euro', 'يوروه'], 'EUR', 'سنت', ['cent', 'سنتات'], ''],
        ['ie', 'أيرلندا', ['ايرلندا', 'ireland'], 'يورو', 'يورو', ['euro', 'يوروه'], 'EUR', 'سنت', ['cent', 'سنتات'], ''],
        ['fi', 'فنلندا', ['finland'], 'يورو', 'يورو', ['euro', 'يوروه'], 'EUR', 'سنت', ['cent', 'سنتات'], ''],
        ['ch', 'سويسرا', ['switzerland'], 'فرنك', 'فرنك سويسري', ['فرانك', 'franc'], 'CHF', 'سنتيم', ['رابن', 'centime', 'rappen'], 'm'],
        ['se', 'السويد', ['sweden'], 'كرونة', 'كرونة سويدية', ['كرونا', 'كرون', 'كرونه سويدي', 'krona'], 'SEK', null, [], ''],
        ['no', 'النرويج', ['norway'], 'كرونة', 'كرونة نرويجية', ['كرونا', 'كرون', 'كرونه نرويجي', 'krone'], 'NOK', null, [], ''],
        ['dk', 'الدنمارك', ['الدانمارك', 'denmark'], 'كرونة', 'كرونة دنماركية', ['كرونا', 'كرون', 'كرونه دنماركي', 'krone'], 'DKK', null, [], ''],
        ['pl', 'بولندا', ['poland'], 'زلوتي', 'زلوتي بولندي', ['زلوتيه', 'زلوتى', 'zloty'], 'PLN', null, [], 'u'],
        ['hu', 'المجر', ['هنغاريا', 'hungary'], 'فورنت', 'فورنت مجري', ['فورينت', 'forint'], 'HUF', null, [], 'u'],
        ['ua', 'أوكرانيا', ['ukraine'], 'هريفنيا', 'هريفنيا أوكرانية', ['هريفنا', 'غريفنا', 'جريفنا', 'hryvnia'], 'UAH', null, [], 'u'],
        // الأمريكتين وأوقيانوسيا
        ['us', 'أمريكا', ['الولايات المتحدة', 'الولايات المتحدة الأمريكية', 'امريكا', 'usa', 'us', 'america'], 'دولار', 'دولار أمريكي', ['دولار امريكاني', 'dollar'], 'USD', 'سنت', ['cent', 'سنتات'], 'm'],
        ['ca', 'كندا', ['canada'], 'دولار', 'دولار كندي', ['dollar'], 'CAD', 'سنت', ['cent', 'سنتات'], 'm'],
        ['au', 'أستراليا', ['استراليا', 'australia'], 'دولار', 'دولار أسترالي', ['dollar'], 'AUD', 'سنت', ['cent', 'سنتات'], 'm'],
        ['nz', 'نيوزيلندا', ['new zealand'], 'دولار', 'دولار نيوزيلندي', ['dollar'], 'NZD', 'سنت', ['cent'], ''],
        ['mx', 'المكسيك', ['mexico'], 'بيزو', 'بيزو مكسيكي', ['بيسو', 'peso'], 'MXN', 'سنتافو', ['centavo'], ''],
        ['ar', 'الأرجنتين', ['argentina'], 'بيزو', 'بيزو أرجنتيني', ['بيسو', 'peso'], 'ARS', null, [], ''],
        ['co', 'كولومبيا', ['colombia'], 'بيزو', 'بيزو كولومبي', ['بيسو', 'peso'], 'COP', null, [], ''],
        ['cl', 'تشيلي', ['chile'], 'بيزو', 'بيزو تشيلي', ['بيسو', 'peso'], 'CLP', null, [], ''],
        ['br', 'البرازيل', ['brazil'], 'ريال', 'ريال برازيلي', ['real', 'reais'], 'BRL', 'سنتافو', ['centavo'], ''],
        // أفريقيا
        ['za', 'جنوب أفريقيا', ['جنوب افريقيا', 'south africa'], 'راند', 'راند', ['rand'], 'ZAR', 'سنت', ['cent'], 'u'],
        ['ng', 'نيجيريا', ['nigeria'], 'نايرا', 'نايرا', ['نيرا', 'naira'], 'NGN', 'كوبو', ['kobo'], 'u'],
        ['ke', 'كينيا', ['kenya'], 'شلن', 'شلن كيني', ['شلنغ', 'شيلنغ', 'shilling'], 'KES', null, [], ''],
        ['et', 'إثيوبيا', ['اثيوبيا', 'الحبشة', 'ethiopia'], 'بير', 'بير إثيوبي', ['birr'], 'ETB', null, [], 'u'],
        ['gh', 'غانا', ['ghana'], 'سيدي', 'سيدي غاني', ['cedi'], 'GHS', null, [], 'u']
    ].map(function (r) {
        return { flag: r[0], country: r[1], countryAlts: r[2], cur: r[3], full: r[4], alts: r[5], iso: r[6], sub: r[7], subAlts: r[8], uniq: r[9].indexOf('u') >= 0, major: r[9].indexOf('m') >= 0 };
    });

    // اليورو: عملة مشتركة (للكود والأجزاء)
    var EURO = { country: 'الاتحاد الأوروبي', countryAlts: ['اوروبا', 'أوروبا', 'europe'], cur: 'يورو', full: 'يورو', alts: ['euro', 'يوروه'], iso: 'EUR', sub: 'سنت', subAlts: ['cent', 'سنتات'], major: true };

    // رمز العملة: [الرمز, الإجابة المعروضة, [صيغ مقبولة]] — dir ltr
    var SYMBOLS = [
        ['$', 'دولار', ['dollar', 'دولار أمريكي']],
        ['€', 'يورو', ['euro', 'يوروه']],
        ['£', 'جنيه إسترليني', ['باوند', 'إسترليني', 'جنيه', 'pound', 'جنيه بريطاني']],
        ['¥', 'ين ياباني / يوان صيني', ['ين', 'يوان', 'yen', 'yuan', 'ين ياباني', 'يوان صيني']],
        ['₹', 'روبية هندية', ['روبية', 'روبي', 'rupee']],
        ['₽', 'روبل روسي', ['روبل', 'روبيل', 'ruble']],
        ['₺', 'ليرة تركية', ['ليرة', 'ليرة تركي', 'lira']],
        ['₩', 'وون كوري', ['وون', 'ون', 'won']],
        ['฿', 'بات تايلندي', ['بات', 'بهت', 'baht']],
        ['₫', 'دونغ فيتنامي', ['دونغ', 'دونج', 'dong']],
        ['₦', 'نايرا', ['نيرا', 'naira', 'نايرا نيجيرية']],
        ['₱', 'بيزو فلبيني', ['بيزو', 'بيسو', 'peso']],
        ['₴', 'هريفنيا', ['هريفنا', 'غريفنا', 'hryvnia']],
        ['₿', 'بيتكوين', ['بتكوين', 'بيتكوين', 'bitcoin', 'btc']],
        ['﷼', 'ريال', ['riyal', 'rial', 'ريال سعودي']],
        ['zł', 'زلوتي بولندي', ['زلوتي', 'zloty']],
        ['Fr', 'فرنك سويسري', ['فرنك', 'فرانك', 'franc']]
    ];
    // إيموجي الفلوس: [إيموجي, الإجابة, [صيغ مقبولة]]
    var EMOJIS = [
        ['💵', 'دولار', ['dollar', 'دولار أمريكي']],
        ['💶', 'يورو', ['euro', 'يوروه']],
        ['💷', 'جنيه إسترليني', ['باوند', 'إسترليني', 'جنيه', 'pound']],
        ['💴', 'ين ياباني', ['ين', 'yen']]
    ];

    // معلومات عملات: [السؤال, الإجابة المعروضة, [صيغ مقبولة]]
    var TRIVIA = [
        ['ما أغلى عملة في العالم؟', 'الدينار الكويتي', ['دينار كويتي', 'الكويتي', 'الكويت', 'دينار الكويت', 'kwd']],
        ['ما العملة الموحدة لدول الاتحاد الأوروبي؟', 'يورو', ['euro', 'يوروه']],
        ['كم هللة في الريال السعودي؟', '100', ['مية', 'مائة']],
        ['كم فلس في الدينار الكويتي؟', '1000', ['ألف']],
        ['كم بيسة في الريال العماني؟', '1000', ['ألف']],
        ['كم قرش في الجنيه المصري؟', '100', ['مية', 'مائة']],
        ['كم فلس في الدرهم الإماراتي؟', '100', ['مية', 'مائة']],
        ['كم سنت في الدولار؟', '100', ['مية', 'مائة']],
        ['ما أشهر عملة رقمية في العالم؟', 'بيتكوين', ['بتكوين', 'bitcoin', 'btc']],
        ['اليورو عملة أي قارة؟', 'أوروبا', ['اوربا', 'europe', 'القارة الأوروبية']],
        ['عملة السعودية وقطر وعمان واليمن تشترك بنفس الاسم.. ما هو؟', 'ريال', ['riyal', 'rial']],
        ['عملة الكويت والبحرين والأردن والعراق تشترك بنفس الاسم.. ما هو؟', 'دينار', ['dinar']],
        ['عملة الإمارات والمغرب تشترك بنفس الاسم.. ما هو؟', 'درهم', ['dirham']],
        ['عملة مصر والسودان تشترك بنفس الاسم.. ما هو؟', 'جنيه', ['جنية', 'pound']],
        ['عملة سوريا ولبنان وتركيا تشترك بنفس الاسم.. ما هو؟', 'ليرة', ['lira']],
        ['عملة أمريكا وكندا وأستراليا تشترك بنفس الاسم.. ما هو؟', 'دولار', ['dollar']],
        ['عملة المكسيك والأرجنتين والفلبين تشترك بنفس الاسم.. ما هو؟', 'بيزو', ['بيسو', 'peso']],
        ['عملة السويد والنرويج والدنمارك تشترك بنفس الاسم.. ما هو؟', 'كرونة', ['كرونا', 'كرون', 'krona', 'krone']],
        ['عملة الهند وباكستان تشترك بنفس الاسم.. ما هو؟', 'روبية', ['روبي', 'rupee']],
        ['في أي سنة بدأ تداول اليورو كنقود ورقية؟', '2002', ['ألفين واثنين']],
        ['صورة من على ورقة الـ 100 دولار؟', 'بنجامين فرانكلين', ['فرانكلين', 'بنيامين فرانكلين', 'benjamin franklin', 'franklin']],
        ['صورة من على ورقة الدولار الواحد؟', 'جورج واشنطن', ['واشنطن', 'washington', 'george washington']],
        ['أول دولة استخدمت النقود الورقية؟', 'الصين', ['china']],
        ['كم ريال سعودي يساوي الدولار تقريباً؟', '3.75', ['3,75', 'ثلاثة وخمسة وسبعين', 'ثلاثة ريال وخمسة وسبعين', '٣٫٧٥']],
        ['عملة اليابان اسمها؟', 'ين', ['ين ياباني', 'yen']],
        ['العملة الرسمية في بريطانيا اسمها الجنيه..؟', 'الإسترليني', ['استرليني', 'sterling']],
        ['ما اسم الجهة المسؤولة عن طباعة الريال السعودي؟', 'البنك المركزي السعودي', ['ساما', 'sama', 'مؤسسة النقد', 'البنك المركزي', 'مؤسسة النقد العربي السعودي']],
        ['عملة أي دولة اسمها الين؟', 'اليابان', ['japan']],
        ['عملة الصين اسمها؟', 'يوان', ['رنمينبي', 'yuan', 'يوان صيني']],
        ['العملة اللي رمزها $ اسمها؟', 'دولار', ['dollar']],
        ['ما اسم العملة القديمة لفرنسا قبل اليورو؟', 'فرنك', ['فرانك', 'فرنك فرنسي', 'franc']],
        ['ما اسم العملة القديمة لألمانيا قبل اليورو؟', 'مارك', ['مارك ألماني', 'دويتش مارك', 'mark', 'deutsche mark']],
        ['ما اسم العملة القديمة لإيطاليا قبل اليورو؟', 'ليرة', ['ليرة إيطالية', 'lira']],
        ['ما اسم العملة القديمة لإسبانيا قبل اليورو؟', 'بيزيتا', ['بيسيتا', 'peseta']]
    ];

    function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
    function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    // كل نوع يسحب من مجموعة مخلوطة بدون تكرار لين تخلص، وبعدها تنخلط من جديد.
    var decks = {};
    function draw(kind, list) {
        var d = decks[kind];
        if (!d || !d.length) { d = decks[kind] = shuffle(list); }
        return d.pop();
    }
    function uniqList(a) { var seen = {}, out = []; a.forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } }); return out; }
    // كل صيغ اسم عملة الدولة: الاسم القصير، الكامل، البدائل، والكود الدولي
    // الصفة بالمذكر أو المؤنث مقبولة: ريال سعودي = ريال سعودية، ليرة سورية = ليرة سوري
    function genders(full) { return /ية$/.test(full) ? [full.replace(/ة$/, '')] : (/\S\s\S+ي$/.test(full) ? [full + 'ة'] : []); }
    function curAccept(c, withIso) { return uniqList([c.cur, c.full].concat(genders(c.full), c.alts, withIso === false ? [] : [c.iso])); }

    var MAJORS = C.filter(function (c) { return c.major; }).concat([EURO]);
    var SUBS = C.filter(function (c) { return c.sub && c.cur !== 'يورو'; }).concat([EURO]);
    var UNIQ = C.filter(function (c) { return c.uniq; });
    // للكود الدولي: عملة وحدة لكل كود (اليورو مرة وحدة)
    var ISOS = (function () { var seen = {}, out = []; C.concat([EURO]).forEach(function (c) { if (!seen[c.iso]) { seen[c.iso] = 1; out.push(c); } }); return out; }());
    // الاسم مع "ال" للعرض بسؤال الأجزاء والكود: الريال السعودي، اليورو
    function withAl(full) { return full.split(' ').map(function (w) { return /^ال/.test(w) ? w : 'ال' + w; }).join(' '); }

    // صور الأوراق النقدية: assets/notes/<الكود>.jpg (من Wikimedia Commons — المصادر بـ assets/notes/SOURCES.md).
    // [الكود] — العملة نفسها من C (أو اليورو). لإضافة عملة: حط صورتها بنفس الاسم وأضف كودها هنا.
    var NOTES = [['SAR'], ['BHD'], ['OMR'], ['JOD'], ['EGP'], ['MAD'], ['MRU'], ['INR']];
    var NOTE_CUR = NOTES.map(function (n) {
        var c = n[0] === 'EUR' ? EURO : C.filter(function (x) { return x.iso === n[0]; })[0];
        return c ? { c: c, file: 'assets/notes/' + n[0] + '.jpg' } : null;
    }).filter(Boolean);

    var KINDS = {
        note: function () {
            if (!NOTE_CUR.length) return KINDS.flag();
            var n = draw('note', NOTE_CUR), c = n.c;
            return { sub: pick(['ما اسم هذه العملة؟', 'وش اسم هذه العملة؟', 'اكتب اسم العملة اللي بالصورة']), img: n.file, note: true, answer: c.full + (c.cur === 'يورو' ? '' : ' (' + c.country + ')'), accept: curAccept(c) };
        },
        // عملة الدولة: صيغ سؤال مختلفة بشكل عشوائي
        cur: function () {
            var c = draw('cur', C), f = pick(['ما عملة هذه الدولة؟', 'وش اسم عملة هذه الدولة؟', 'هذه الدولة تتعامل بأي عملة؟', 'اكتب اسم عملة الدولة']);
            return { sub: f, prompt: c.country, answer: c.full, accept: curAccept(c) };
        },
        flag: function () { var c = draw('flag', C); return { sub: pick(['ما عملة الدولة صاحبة هذا العلم؟', 'عملة هذه الدولة اسمها؟', 'هذا العلم لدولة.. وش عملتها؟']), img: 'https://flagcdn.com/w640/' + c.flag + '.png', answer: c.full + ' (' + c.country + ')', accept: curAccept(c) }; },
        // لأي دولة: باسم العملة (الخاصة بدولة وحدة)، أو بصورة ورقتها، أو بكودها الدولي — بشكل عشوائي
        country: function () {
            var ways = ['name', 'name', 'iso'].concat(NOTE_CUR.length ? ['note', 'note'] : []), w = pick(ways), c, q;
            if (w === 'note') { var n = draw('country-note', NOTE_CUR.filter(function (x) { return x.c.cur !== 'يورو'; })); c = n.c; q = { img: n.file, note: true }; }
            else if (w === 'iso') { c = draw('country-iso', C.filter(function (x) { return x.cur !== 'يورو'; })); q = { prompt: c.iso, dir: 'ltr', ls: '10px' }; }
            else { c = draw('country', UNIQ); q = { prompt: withAl(c.cur) }; } // الاسم بدون الصفة (الدونغ مو الدونغ الفيتنامي) عشان ما ينكشف اسم الدولة
            q.sub = pick(['هذه العملة لأي دولة؟', 'أي دولة تستخدم هذه العملة؟', 'اكتب اسم الدولة صاحبة هذه العملة']);
            q.answer = c.country; q.accept = uniqList([c.country].concat(c.countryAlts)); return q;
        },
        symbol: function () {
            var all = SYMBOLS.map(function (s) { return { t: 's', v: s }; }).concat(EMOJIS.map(function (e) { return { t: 'e', v: e }; }));
            var x = draw('symbol', all), s = x.v;
            if (x.t === 'e') return { sub: 'ما اسم هذه العملة؟', emoji: s[0], answer: s[1], accept: uniqList([s[1]].concat(s[2])) };
            return { sub: 'لأي عملة هذا الرمز؟', prompt: s[0], dir: 'ltr', answer: s[1], accept: uniqList([s[1]].concat(s[2])) };
        },
        iso: function () { var c = draw('iso', ISOS); return { sub: 'لأي عملة هذا الكود الدولي؟', prompt: c.iso, dir: 'ltr', ls: '10px', answer: c.full + (c.cur === 'يورو' ? '' : ' (' + c.country + ')'), accept: curAccept(c, false) }; },
        writeiso: function () { var c = draw('writeiso', MAJORS); return { sub: 'اكتب الكود الدولي لهذه العملة (3 حروف إنجليزية)', prompt: withAl(c.full), answer: c.iso, accept: [c.iso] }; },
        sub: function () { var c = draw('sub', SUBS); return { sub: 'ما اسم الجزء الصغير من هذه العملة؟', prompt: withAl(c.full) + ' = 100 ؟', answer: c.sub, accept: uniqList([c.sub].concat(c.subAlts)) }; },
        choice: function () {
            var c = draw('choice', C), names = [c.cur];
            var pool = shuffle(C.filter(function (o) { return o.cur !== c.cur; }));
            for (var i = 0; i < pool.length && names.length < 4; i++) if (names.indexOf(pool[i].cur) < 0) names.push(pool[i].cur);
            names = shuffle(names); var k = names.indexOf(c.cur) + 1;
            return { sub: 'اختر واكتب اسم العملة أو رقمها', head: 'ما عملة ' + c.country + '؟', prompt: '', words: names.map(function (n, i) { return (i + 1) + ' ' + n; }), answer: k + ' ' + c.full, accept: curAccept(c).concat([String(k)]) };
        },
        trivia: function () { var t = draw('trivia', TRIVIA); return { sub: 'سؤال عن العملات', prompt: t[0], answer: t[1], accept: uniqList([t[1]].concat(t[2])), num: /^[\d.]+$/.test(t[1]) }; }
    };

    function make(kind) { return (KINDS[kind] || KINDS.cur)(); }

    // ===== فحص الإجابة =====
    // نفس قواعد أسرع إجابة (fa-questions.js): التشكيل والتطويل، أ إ آ ٱ ← ا، ة ← ه، ى ← ي، ؤ ← و، ئ ← ي،
    // حذف ء، "ال" التعريف، المسافات، تكرار الحرف، والأرقام بأي نظام (١٢٣ = 123) أو بالكلمات.
    var DIGIT_ZEROS = [0x30, 0x660, 0x6F0, 0x7C0, 0x966, 0x9E6, 0xA66, 0xAE6, 0xB66, 0xBE6, 0xC66, 0xCE6, 0xD66, 0xDE6,
        0xE50, 0xED0, 0xF20, 0x1040, 0x1090, 0x17E0, 0x1810, 0x1946, 0x19D0, 0x1A80, 0x1A90, 0x1B50, 0x1BB0, 0x1C40,
        0x1C50, 0xA620, 0xA8D0, 0xA900, 0xA9D0, 0xA9F0, 0xAA50, 0xABF0, 0xFF10];
    function toAsciiDigits(s) {
        return String(s).replace(/\p{Nd}/gu, function (d) {
            var cp = d.codePointAt(0);
            for (var i = 0; i < DIGIT_ZEROS.length; i++) if (cp >= DIGIT_ZEROS[i] && cp < DIGIT_ZEROS[i] + 10) return String(cp - DIGIT_ZEROS[i]);
            return d;
        });
    }
    function lightNorm(s) {
        return toAsciiDigits(String(s == null ? '' : s).normalize('NFKC')).trim()
            .replace(/[ً-ٰٟۖ-ۭـ]/g, '').replace(/[​-‏‪-‮⁦-⁩﻿]/g, '')
            .replace(/[أإآٱٲٳ]/g, 'ا').replace(/[ةۃہە]/g, 'ه')
            .replace(/[ىیېۍ]/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '').replace(/ک/g, 'ك')
            .toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    }
    function answerNorm(s) {
        // "ال" التعريف ما تنحسب أبداً: تنشال من أول كل كلمة (حتى لو تكررت: "الألماس" = "ألماس" = "ماس")،
        // ويبقى حرفين على الأقل من الكلمة. "ال" لحالها (ال رياض) تنشال كلها.
        return lightNorm(s).split(' ').map(function (w) { return w === 'ال' ? '' : w.replace(/^(?:ال)+(?=[^ ]{2})/, ''); }).join('')
            .replace(/(\p{L})\1+/gu, '$1');
    }

    // الرقم بالكلمات (عربي فصحى/عامي + إنجليزي) — يرجع رقم أو null
    var NUM_WORDS = {
        'صفر': 0, 'واحد': 1, 'واحده': 1, 'احد': 1, 'اثنين': 2, 'اثنان': 2, 'اثنتين': 2, 'اثنتان': 2, 'ثنين': 2, 'اتنين': 2, 'تنين': 2,
        'ثلاث': 3, 'ثلاثه': 3, 'تلات': 3, 'تلاته': 3, 'ثلاثة': 3, 'اربع': 4, 'اربعه': 4, 'خمس': 5, 'خمسه': 5,
        'ست': 6, 'سته': 6, 'سبع': 7, 'سبعه': 7, 'ثمان': 8, 'ثماني': 8, 'ثمانيه': 8, 'ثمنيه': 8, 'تمان': 8, 'تمانيه': 8, 'تمنيه': 8,
        'تسع': 9, 'تسعه': 9, 'عشر': 10, 'عشره': 10,
        'عشرين': 20, 'عشرون': 20, 'ثلاثين': 30, 'ثلاثون': 30, 'تلاتين': 30, 'اربعين': 40, 'اربعون': 40, 'خمسين': 50, 'خمسون': 50,
        'ستين': 60, 'ستون': 60, 'سبعين': 70, 'سبعون': 70, 'ثمانين': 80, 'ثمانون': 80, 'تمانين': 80, 'تسعين': 90, 'تسعون': 90,
        'zero': 0, 'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10,
        'eleven': 11, 'twelve': 12, 'thirteen': 13, 'fourteen': 14, 'fifteen': 15, 'sixteen': 16, 'seventeen': 17, 'eighteen': 18,
        'nineteen': 19, 'twenty': 20, 'thirty': 30, 'forty': 40, 'fourty': 40, 'fifty': 50, 'sixty': 60, 'seventy': 70, 'eighty': 80, 'ninety': 90
    };
    var HUNDRED_WORDS = { 'ميه': 1, 'مايه': 1, 'مييه': 1, 'hundred': 1 };
    var HUNDREDS_FIXED = { 'ميتين': 200, 'مايتين': 200, 'ميتان': 200, 'مايتان': 200 };
    var THOUSAND_WORDS = { 'الف': 1, 'الاف': 1, 'thousand': 1 };
    var THOUSANDS_FIXED = { 'الفين': 2000, 'الفان': 2000 };
    function lookupNumWord(w) {
        if (w in NUM_WORDS || w in HUNDRED_WORDS || w in HUNDREDS_FIXED || w in THOUSAND_WORDS || w in THOUSANDS_FIXED) return w;
        var m = /^(.+?)(ميه|مايه)$/.exec(w); // ثلاثمية، خمسمائة
        if (m && NUM_WORDS[m[1]] >= 1 && NUM_WORDS[m[1]] <= 9) return w;
        return null;
    }
    function parseNumberWords(text) {
        var raw = lightNorm(text).replace(/-/g, ' ');
        if (!raw || /\d/.test(raw)) return null;
        var tokens = [];
        raw.split(' ').forEach(function (w) {
            if (!w || w === 'and') return;
            if (lookupNumWord(w)) { tokens.push(w); return; }
            if (w.charAt(0) === 'و' && lookupNumWord(w.slice(1))) { tokens.push(w.slice(1)); return; }
            // "ال" التعريف ما تنحسب: العشرين = عشرين، والخمسة = خمسة
            var u = w.replace(/^و?ال/, '');
            if (u !== w && lookupNumWord(u)) { tokens.push(u); return; }
            tokens.push(null);
        });
        if (!tokens.length || tokens.indexOf(null) >= 0) return null;
        var total = 0, cur = 0, lastUnit = false;
        for (var i = 0; i < tokens.length; i++) {
            var w = tokens[i], m = /^(.+?)(ميه|مايه)$/.exec(w);
            if ((w === 'عشر' || w === 'عشره') && lastUnit) { cur += 10; lastUnit = false; continue; }
            if (w in NUM_WORDS) { cur += NUM_WORDS[w]; lastUnit = NUM_WORDS[w] >= 1 && NUM_WORDS[w] <= 9; continue; }
            lastUnit = false;
            if (w in HUNDRED_WORDS) { cur = (cur || 1) * 100; continue; }
            if (w in HUNDREDS_FIXED) { cur += HUNDREDS_FIXED[w]; continue; }
            if (m && !(w in THOUSAND_WORDS)) { cur += NUM_WORDS[m[1]] * 100; continue; }
            if (w in THOUSAND_WORDS) { total += (cur || 1) * 1000; cur = 0; continue; }
            if (w in THOUSANDS_FIXED) { total += THOUSANDS_FIXED[w]; continue; }
            return null;
        }
        return total + cur;
    }


    // حروف أجنبية تنكتب بأكثر من شكل بأسماء العملات: گ ← ك، پ ← ب، ڤ ← ف، چ ← ج، والغين/القاف/الجيم
    // بآخر رينغيت/دونغ وأمثالها تنحسب حرف واحد (رينجت = رينغيت = رينقت).
    function foldForeign(s) { return s.replace(/گ/g, 'ك').replace(/پ/g, 'ب').replace(/ڤ/g, 'ف').replace(/چ/g, 'ج').replace(/[غقج]/g, 'غ'); }
    function skeleton(s) { return s.charAt(0) + s.slice(1).replace(/[اوي]/g, ''); }
    // كلمات زايدة قبل الإجابة: «عملتها ريال»، «العملة هي الدينار»، «اسمها ين»
    var FILLER = /^(?:(?:ال)?عمل(?:ه|تها|ته)|هي|هو|اسمها|اسمه|الجواب|الاجابه|جواب|اجابه)\s+/;
    function stripFiller(s) { var t = lightNorm(s), k = 0; while (FILLER.test(t) && k++ < 3) t = t.replace(FILLER, ''); return t; }
    function forms(text) {
        var base = stripFiller(text);
        return uniqList([base, String(base).replace(/(\S)(ال)/g, '$1 $2')].map(answerNorm)).filter(Boolean);
    }
    function checkAnswer(text, q) {
        if (!q || !q.accept) return false;
        var v = forms(text);
        if (!v.length) return false;
        var acc = q.accept.map(answerNorm);
        if (acc.some(function (a) { return v.indexOf(a) >= 0; })) return true;
        var vf = v.map(foldForeign);
        if (acc.some(function (a) { return vf.indexOf(foldForeign(a)) >= 0; })) return true;
        // حروف المد الناقصة أو الزايدة بالأسماء الأجنبية (رينجت = رينغيت، روبيل = روبل) — للكلمات الطويلة بس
        var vs = vf.map(skeleton).filter(function (x) { return x.length >= 3; });
        if (vs.length && acc.some(function (a) { return vs.indexOf(skeleton(foldForeign(a))) >= 0; })) return true;
        if (q.num || q.kind === 'choice') {
            var n = parseNumberWords(stripFiller(text));
            if (n !== null && q.accept.some(function (a) { return String(n) === answerNorm(a); })) return true;
        }
        return false;
    }

    var FA_QUESTIONS = { make: make, checkAnswer: checkAnswer, _countries: C, _symbols: SYMBOLS, _trivia: TRIVIA };
    if (typeof module === 'object' && module.exports) module.exports = FA_QUESTIONS;
    if (typeof window !== 'undefined') window.FA_QUESTIONS = FA_QUESTIONS;
}());

/**
 * AGP PIPER TTS — أصوات «فيرو المدمجة» للقارئ الصوتي: محرّك Piper (مفتوح المصدر) يشتغل داخل الصفحة نفسها
 * (WebAssembly + ONNX Runtime)، فيشتغل بـChrome وEdge وأي متصفح حديث — بدون أصوات المتصفح ولا سيرفر ولا مفاتيح.
 *
 * - الصوت ينحمّل مرة وحدة (30–60 ميقا) وينحفظ بالمتصفح (Cache Storage)، وبعدها فوري.
 * - النص ← فونيمات (piper-phonemize، veyro/vendor/piper/) ← النموذج (onnxruntime-web من cdnjs) ← صوت.
 * - «أصوات مشتقة»: نفس الصوت بطبقة مختلفة وبنفس السرعة — نولّده أطول/أقصر (length_scale) ونشغّله أسرع/أبطأ
 *   (playbackRate) بنفس النسبة، فتتغيّر الطبقة والمدة ترجع زي ما هي.
 * - المعرّف: 'piper:<صوت>' أو 'piper:<صوت>#<نسبة الطبقة>' (مثال 'piper:ar_JO-kareem-medium#0.85').
 *
 * يستخدمه js/agp-stream-overlay.js (صفحة القارئ veyro/reader.html) والمحرر (veyro/studio.js «اختبار الصوت»).
 * window.AGPPiperTTS = { voices, parse, speak, preload, onStatus, stop }
 */
(function () {
    'use strict';

    var HF = 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main/';
    var ORT_JS = 'https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.18.0/ort.min.js';
    var ORT_WASM = 'https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.18.0/';
    var PHON = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
    var CACHE = 'agp-piper-v1';
    // مكان هالملف (js/) — منه نوصل لملف الفونيمات بـveyro/vendor/piper/
    var SELF = (document.currentScript && document.currentScript.src) || location.href;

    // كل أصوات Piper (من @diffusionstudio/vits-web@1.0.3): [المعرّف، المسار]
    var PATHS = [
        ['ar_JO-kareem-low', 'ar/ar_JO/kareem/low/ar_JO-kareem-low.onnx'],
        ['ar_JO-kareem-medium', 'ar/ar_JO/kareem/medium/ar_JO-kareem-medium.onnx'],
        ['ca_ES-upc_ona-medium', 'ca/ca_ES/upc_ona/medium/ca_ES-upc_ona-medium.onnx'],
        ['ca_ES-upc_ona-x_low', 'ca/ca_ES/upc_ona/x_low/ca_ES-upc_ona-x_low.onnx'],
        ['ca_ES-upc_pau-x_low', 'ca/ca_ES/upc_pau/x_low/ca_ES-upc_pau-x_low.onnx'],
        ['cs_CZ-jirka-low', 'cs/cs_CZ/jirka/low/cs_CZ-jirka-low.onnx'],
        ['cs_CZ-jirka-medium', 'cs/cs_CZ/jirka/medium/cs_CZ-jirka-medium.onnx'],
        ['da_DK-talesyntese-medium', 'da/da_DK/talesyntese/medium/da_DK-talesyntese-medium.onnx'],
        ['de_DE-eva_k-x_low', 'de/de_DE/eva_k/x_low/de_DE-eva_k-x_low.onnx'],
        ['de_DE-karlsson-low', 'de/de_DE/karlsson/low/de_DE-karlsson-low.onnx'],
        ['de_DE-kerstin-low', 'de/de_DE/kerstin/low/de_DE-kerstin-low.onnx'],
        ['de_DE-mls-medium', 'de/de_DE/mls/medium/de_DE-mls-medium.onnx'],
        ['de_DE-pavoque-low', 'de/de_DE/pavoque/low/de_DE-pavoque-low.onnx'],
        ['de_DE-ramona-low', 'de/de_DE/ramona/low/de_DE-ramona-low.onnx'],
        ['de_DE-thorsten-high', 'de/de_DE/thorsten/high/de_DE-thorsten-high.onnx'],
        ['de_DE-thorsten-low', 'de/de_DE/thorsten/low/de_DE-thorsten-low.onnx'],
        ['de_DE-thorsten-medium', 'de/de_DE/thorsten/medium/de_DE-thorsten-medium.onnx'],
        ['de_DE-thorsten_emotional-medium', 'de/de_DE/thorsten_emotional/medium/de_DE-thorsten_emotional-medium.onnx'],
        ['el_GR-rapunzelina-low', 'el/el_GR/rapunzelina/low/el_GR-rapunzelina-low.onnx'],
        ['en_GB-alan-low', 'en/en_GB/alan/low/en_GB-alan-low.onnx'],
        ['en_GB-alan-medium', 'en/en_GB/alan/medium/en_GB-alan-medium.onnx'],
        ['en_GB-alba-medium', 'en/en_GB/alba/medium/en_GB-alba-medium.onnx'],
        ['en_GB-aru-medium', 'en/en_GB/aru/medium/en_GB-aru-medium.onnx'],
        ['en_GB-cori-high', 'en/en_GB/cori/high/en_GB-cori-high.onnx'],
        ['en_GB-cori-medium', 'en/en_GB/cori/medium/en_GB-cori-medium.onnx'],
        ['en_GB-jenny_dioco-medium', 'en/en_GB/jenny_dioco/medium/en_GB-jenny_dioco-medium.onnx'],
        ['en_GB-northern_english_male-medium', 'en/en_GB/northern_english_male/medium/en_GB-northern_english_male-medium.onnx'],
        ['en_GB-semaine-medium', 'en/en_GB/semaine/medium/en_GB-semaine-medium.onnx'],
        ['en_GB-southern_english_female-low', 'en/en_GB/southern_english_female/low/en_GB-southern_english_female-low.onnx'],
        ['en_GB-vctk-medium', 'en/en_GB/vctk/medium/en_GB-vctk-medium.onnx'],
        ['en_US-amy-low', 'en/en_US/amy/low/en_US-amy-low.onnx'],
        ['en_US-amy-medium', 'en/en_US/amy/medium/en_US-amy-medium.onnx'],
        ['en_US-arctic-medium', 'en/en_US/arctic/medium/en_US-arctic-medium.onnx'],
        ['en_US-danny-low', 'en/en_US/danny/low/en_US-danny-low.onnx'],
        ['en_US-hfc_female-medium', 'en/en_US/hfc_female/medium/en_US-hfc_female-medium.onnx'],
        ['en_US-hfc_male-medium', 'en/en_US/hfc_male/medium/en_US-hfc_male-medium.onnx'],
        ['en_US-joe-medium', 'en/en_US/joe/medium/en_US-joe-medium.onnx'],
        ['en_US-kathleen-low', 'en/en_US/kathleen/low/en_US-kathleen-low.onnx'],
        ['en_US-kristin-medium', 'en/en_US/kristin/medium/en_US-kristin-medium.onnx'],
        ['en_US-kusal-medium', 'en/en_US/kusal/medium/en_US-kusal-medium.onnx'],
        ['en_US-l2arctic-medium', 'en/en_US/l2arctic/medium/en_US-l2arctic-medium.onnx'],
        ['en_US-lessac-high', 'en/en_US/lessac/high/en_US-lessac-high.onnx'],
        ['en_US-lessac-low', 'en/en_US/lessac/low/en_US-lessac-low.onnx'],
        ['en_US-lessac-medium', 'en/en_US/lessac/medium/en_US-lessac-medium.onnx'],
        ['en_US-libritts-high', 'en/en_US/libritts/high/en_US-libritts-high.onnx'],
        ['en_US-libritts_r-medium', 'en/en_US/libritts_r/medium/en_US-libritts_r-medium.onnx'],
        ['en_US-ljspeech-high', 'en/en_US/ljspeech/high/en_US-ljspeech-high.onnx'],
        ['en_US-ljspeech-medium', 'en/en_US/ljspeech/medium/en_US-ljspeech-medium.onnx'],
        ['en_US-ryan-high', 'en/en_US/ryan/high/en_US-ryan-high.onnx'],
        ['en_US-ryan-low', 'en/en_US/ryan/low/en_US-ryan-low.onnx'],
        ['en_US-ryan-medium', 'en/en_US/ryan/medium/en_US-ryan-medium.onnx'],
        ['es_ES-carlfm-x_low', 'es/es_ES/carlfm/x_low/es_ES-carlfm-x_low.onnx'],
        ['es_ES-davefx-medium', 'es/es_ES/davefx/medium/es_ES-davefx-medium.onnx'],
        ['es_ES-mls_10246-low', 'es/es_ES/mls_10246/low/es_ES-mls_10246-low.onnx'],
        ['es_ES-mls_9972-low', 'es/es_ES/mls_9972/low/es_ES-mls_9972-low.onnx'],
        ['es_ES-sharvard-medium', 'es/es_ES/sharvard/medium/es_ES-sharvard-medium.onnx'],
        ['es_MX-ald-medium', 'es/es_MX/ald/medium/es_MX-ald-medium.onnx'],
        ['es_MX-claude-high', 'es/es_MX/claude/high/es_MX-claude-high.onnx'],
        ['fa_IR-amir-medium', 'fa/fa_IR/amir/medium/fa_IR-amir-medium.onnx'],
        ['fa_IR-gyro-medium', 'fa/fa_IR/gyro/medium/fa_IR-gyro-medium.onnx'],
        ['fi_FI-harri-low', 'fi/fi_FI/harri/low/fi_FI-harri-low.onnx'],
        ['fi_FI-harri-medium', 'fi/fi_FI/harri/medium/fi_FI-harri-medium.onnx'],
        ['fr_FR-gilles-low', 'fr/fr_FR/gilles/low/fr_FR-gilles-low.onnx'],
        ['fr_FR-mls-medium', 'fr/fr_FR/mls/medium/fr_FR-mls-medium.onnx'],
        ['fr_FR-mls_1840-low', 'fr/fr_FR/mls_1840/low/fr_FR-mls_1840-low.onnx'],
        ['fr_FR-siwis-low', 'fr/fr_FR/siwis/low/fr_FR-siwis-low.onnx'],
        ['fr_FR-siwis-medium', 'fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx'],
        ['fr_FR-tom-medium', 'fr/fr_FR/tom/medium/fr_FR-tom-medium.onnx'],
        ['fr_FR-upmc-medium', 'fr/fr_FR/upmc/medium/fr_FR-upmc-medium.onnx'],
        ['hu_HU-anna-medium', 'hu/hu_HU/anna/medium/hu_HU-anna-medium.onnx'],
        ['hu_HU-berta-medium', 'hu/hu_HU/berta/medium/hu_HU-berta-medium.onnx'],
        ['hu_HU-imre-medium', 'hu/hu_HU/imre/medium/hu_HU-imre-medium.onnx'],
        ['is_IS-bui-medium', 'is/is_IS/bui/medium/is_IS-bui-medium.onnx'],
        ['is_IS-salka-medium', 'is/is_IS/salka/medium/is_IS-salka-medium.onnx'],
        ['is_IS-steinn-medium', 'is/is_IS/steinn/medium/is_IS-steinn-medium.onnx'],
        ['is_IS-ugla-medium', 'is/is_IS/ugla/medium/is_IS-ugla-medium.onnx'],
        ['it_IT-riccardo-x_low', 'it/it_IT/riccardo/x_low/it_IT-riccardo-x_low.onnx'],
        ['ka_GE-natia-medium', 'ka/ka_GE/natia/medium/ka_GE-natia-medium.onnx'],
        ['kk_KZ-iseke-x_low', 'kk/kk_KZ/iseke/x_low/kk_KZ-iseke-x_low.onnx'],
        ['kk_KZ-issai-high', 'kk/kk_KZ/issai/high/kk_KZ-issai-high.onnx'],
        ['kk_KZ-raya-x_low', 'kk/kk_KZ/raya/x_low/kk_KZ-raya-x_low.onnx'],
        ['lb_LU-marylux-medium', 'lb/lb_LU/marylux/medium/lb_LU-marylux-medium.onnx'],
        ['ne_NP-google-medium', 'ne/ne_NP/google/medium/ne_NP-google-medium.onnx'],
        ['ne_NP-google-x_low', 'ne/ne_NP/google/x_low/ne_NP-google-x_low.onnx'],
        ['nl_BE-nathalie-medium', 'nl/nl_BE/nathalie/medium/nl_BE-nathalie-medium.onnx'],
        ['nl_BE-nathalie-x_low', 'nl/nl_BE/nathalie/x_low/nl_BE-nathalie-x_low.onnx'],
        ['nl_BE-rdh-medium', 'nl/nl_BE/rdh/medium/nl_BE-rdh-medium.onnx'],
        ['nl_BE-rdh-x_low', 'nl/nl_BE/rdh/x_low/nl_BE-rdh-x_low.onnx'],
        ['nl_NL-mls-medium', 'nl/nl_NL/mls/medium/nl_NL-mls-medium.onnx'],
        ['nl_NL-mls_5809-low', 'nl/nl_NL/mls_5809/low/nl_NL-mls_5809-low.onnx'],
        ['nl_NL-mls_7432-low', 'nl/nl_NL/mls_7432/low/nl_NL-mls_7432-low.onnx'],
        ['no_NO-talesyntese-medium', 'no/no_NO/talesyntese/medium/no_NO-talesyntese-medium.onnx'],
        ['pl_PL-darkman-medium', 'pl/pl_PL/darkman/medium/pl_PL-darkman-medium.onnx'],
        ['pl_PL-gosia-medium', 'pl/pl_PL/gosia/medium/pl_PL-gosia-medium.onnx'],
        ['pl_PL-mc_speech-medium', 'pl/pl_PL/mc_speech/medium/pl_PL-mc_speech-medium.onnx'],
        ['pl_PL-mls_6892-low', 'pl/pl_PL/mls_6892/low/pl_PL-mls_6892-low.onnx'],
        ['pt_BR-edresson-low', 'pt/pt_BR/edresson/low/pt_BR-edresson-low.onnx'],
        ['pt_BR-faber-medium', 'pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx'],
        ['pt_PT-tugão-medium', 'pt/pt_PT/tugão/medium/pt_PT-tugão-medium.onnx'],
        ['ro_RO-mihai-medium', 'ro/ro_RO/mihai/medium/ro_RO-mihai-medium.onnx'],
        ['ru_RU-denis-medium', 'ru/ru_RU/denis/medium/ru_RU-denis-medium.onnx'],
        ['ru_RU-dmitri-medium', 'ru/ru_RU/dmitri/medium/ru_RU-dmitri-medium.onnx'],
        ['ru_RU-irina-medium', 'ru/ru_RU/irina/medium/ru_RU-irina-medium.onnx'],
        ['ru_RU-ruslan-medium', 'ru/ru_RU/ruslan/medium/ru_RU-ruslan-medium.onnx'],
        ['sk_SK-lili-medium', 'sk/sk_SK/lili/medium/sk_SK-lili-medium.onnx'],
        ['sl_SI-artur-medium', 'sl/sl_SI/artur/medium/sl_SI-artur-medium.onnx'],
        ['sr_RS-serbski_institut-medium', 'sr/sr_RS/serbski_institut/medium/sr_RS-serbski_institut-medium.onnx'],
        ['sv_SE-nst-medium', 'sv/sv_SE/nst/medium/sv_SE-nst-medium.onnx'],
        ['sw_CD-lanfrica-medium', 'sw/sw_CD/lanfrica/medium/sw_CD-lanfrica-medium.onnx'],
        ['tr_TR-dfki-medium', 'tr/tr_TR/dfki/medium/tr_TR-dfki-medium.onnx'],
        ['tr_TR-fahrettin-medium', 'tr/tr_TR/fahrettin/medium/tr_TR-fahrettin-medium.onnx'],
        ['tr_TR-fettah-medium', 'tr/tr_TR/fettah/medium/tr_TR-fettah-medium.onnx'],
        ['uk_UA-lada-x_low', 'uk/uk_UA/lada/x_low/uk_UA-lada-x_low.onnx'],
        ['uk_UA-ukrainian_tts-medium', 'uk/uk_UA/ukrainian_tts/medium/uk_UA-ukrainian_tts-medium.onnx'],
        ['vi_VN-25hours_single-low', 'vi/vi_VN/25hours_single/low/vi_VN-25hours_single-low.onnx'],
        ['vi_VN-vais1000-medium', 'vi/vi_VN/vais1000/medium/vi_VN-vais1000-medium.onnx'],
        ['vi_VN-vivos-x_low', 'vi/vi_VN/vivos/x_low/vi_VN-vivos-x_low.onnx'],
        ['zh_CN-huayan-medium', 'zh/zh_CN/huayan/medium/zh_CN-huayan-medium.onnx'],
        ['zh_CN-huayan-x_low', 'zh/zh_CN/huayan/x_low/zh_CN-huayan-x_low.onnx']
    ];
    var PATH = {};
    PATHS.forEach(function (x) { PATH[x[0]] = x[1]; });

    var LANGS = {
        ar_JO: 'عربي', ca_ES: 'كتالوني', cs_CZ: 'تشيكي', da_DK: 'دنماركي', de_DE: 'ألماني', el_GR: 'يوناني',
        en_GB: 'إنجليزي بريطاني', en_US: 'إنجليزي أمريكي', es_ES: 'إسباني', es_MX: 'إسباني مكسيكي', fa_IR: 'فارسي',
        fi_FI: 'فنلندي', fr_FR: 'فرنسي', hu_HU: 'هنغاري', is_IS: 'آيسلندي', it_IT: 'إيطالي', ka_GE: 'جورجي',
        kk_KZ: 'كازاخي', lb_LU: 'لوكسمبورغي', ne_NP: 'نيبالي', nl_BE: 'هولندي بلجيكي', nl_NL: 'هولندي', no_NO: 'نرويجي',
        pl_PL: 'بولندي', pt_BR: 'برتغالي برازيلي', pt_PT: 'برتغالي', ro_RO: 'روماني', ru_RU: 'روسي', sk_SK: 'سلوفاكي',
        sl_SI: 'سلوفيني', sr_RS: 'صربي', sv_SE: 'سويدي', sw_CD: 'سواحلي', tr_TR: 'تركي', uk_UA: 'أوكراني',
        vi_VN: 'فيتنامي', zh_CN: 'صيني'
    };
    var QUAL = { x_low: 'خفيف جداً', low: 'خفيف', medium: 'عادي', high: 'أوضح' };

    // الأصوات العربية المشتقة من «كريم» (نفس الصوت بطبقات مختلفة)
    var AR_VARIANTS = [
        { p: 1, label: 'كريم', g: 'm' },
        { p: 0.88, label: 'كريم — عميق', g: 'm' },
        { p: 0.78, label: 'كريم — فخم جداً', g: 'm' },
        { p: 1.12, label: 'شاب', g: 'm' },
        { p: 1.28, label: 'صوت ناعم (أقرب للنسائي)', g: 'f' },
        { p: 1.45, label: 'طفل', g: 'f' }
    ];

    /** قائمة الأصوات للمحرر: العربي (مع المشتقات) أول، وبعده باقي اللغات. */
    function voices() {
        var out = [];
        AR_VARIANTS.forEach(function (v) { out.push({ id: 'piper:ar_JO-kareem-medium' + (v.p === 1 ? '' : '#' + v.p), label: v.label, lang: 'ar', g: v.g }); });
        out.push({ id: 'piper:ar_JO-kareem-low', label: 'كريم (خفيف — تحميل أصغر)', lang: 'ar', g: 'm' });
        PATHS.forEach(function (x) {
            var k = x[0];
            if (k.indexOf('ar_') === 0) return;
            var m = /^([a-z]{2}_[A-Z]{2})-(.+)-(x_low|low|medium|high)$/.exec(k);
            if (!m) return;
            var nm = m[2].replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
            out.push({ id: 'piper:' + k, label: (LANGS[m[1]] || m[1]) + ' — ' + nm + ' (' + (QUAL[m[3]] || m[3]) + ')', lang: m[1].slice(0, 2), g: '' });
        });
        return out;
    }

    /** 'piper:<صوت>#<نسبة>' → { key, pitch } أو null. */
    function parse(id) {
        var m = /^piper:([^#]+)(?:#([\d.]+))?$/.exec(String(id || ''));
        if (!m || !PATH[m[1]]) return null;
        var p = Number(m[2]) || 1;
        return { key: m[1], pitch: Math.max(0.6, Math.min(1.7, p)) };
    }

    /* ---------- الحالة (لصفحة القارئ والمحرر) ---------- */
    var listeners = [];
    var status = { state: 'idle', text: '' };
    function setStatus(state, text) {
        status = { state: state, text: text || '' };
        listeners.forEach(function (f) { try { f(status); } catch (e) { /* ignore */ } });
    }
    function onStatus(fn) { listeners.push(fn); fn(status); }

    /* ---------- التحميل ---------- */
    var ortP = null;
    function loadOrt() {
        if (window.ort) return Promise.resolve(window.ort);
        if (ortP) return ortP;
        ortP = new Promise(function (res, rej) {
            var s = document.createElement('script');
            s.src = ORT_JS;
            s.onload = function () { window.ort ? res(window.ort) : rej(new Error('ort')); };
            s.onerror = function () { ortP = null; rej(new Error('ort_load')); };
            document.head.appendChild(s);
        }).then(function (ort) {
            ort.env.wasm.wasmPaths = ORT_WASM;
            // بدون عزل الصفحة (COOP/COEP) ما فيه SharedArrayBuffer — خيط واحد
            ort.env.wasm.numThreads = 1;
            return ort;
        });
        return ortP;
    }
    var phonP = null;
    function phonModule() {
        if (!phonP) phonP = import(new URL('../veyro/vendor/piper/piper-phonemize.js', SELF).href).catch(function (e) { phonP = null; throw e; });
        return phonP;
    }

    /** ملف من HF: من الكاش، وإلا ينحمّل (مع نسبة التحميل) وينحفظ. */
    function fetchCached(url, label) {
        var cacheP = window.caches ? window.caches.open(CACHE).catch(function () { return null; }) : Promise.resolve(null);
        return cacheP.then(function (cache) {
            return (cache ? cache.match(url) : Promise.resolve(null)).then(function (hit) {
                if (hit) return hit.arrayBuffer();
                return fetch(url).then(function (res) {
                    if (!res.ok) throw new Error('download_' + res.status);
                    var total = Number(res.headers.get('Content-Length')) || 0;
                    if (!res.body || !res.body.getReader) return res.arrayBuffer();
                    var reader = res.body.getReader(), chunks = [], got = 0;
                    function pump() {
                        return reader.read().then(function (r) {
                            if (r.done) return;
                            chunks.push(r.value); got += r.value.length;
                            if (label && total) setStatus('loading', label + ' ' + Math.round(got / total * 100) + '٪');
                            return pump();
                        });
                    }
                    return pump().then(function () {
                        var buf = new Uint8Array(got), o = 0;
                        chunks.forEach(function (c) { buf.set(c, o); o += c.length; });
                        if (cache) cache.put(url, new Response(buf.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } })).catch(function () {});
                        return buf.buffer;
                    });
                });
            });
        });
    }

    var models = {}; // key → Promise<{ session, cfg }> (آخر صوتين بس)
    var order = [];
    function model(key) {
        if (models[key]) return models[key];
        var path = HF + PATH[key];
        models[key] = Promise.all([
            loadOrt(),
            fetchCached(path + '.json').then(function (b) { return JSON.parse(new TextDecoder().decode(b)); }),
            fetchCached(path, 'يحمّل الصوت')
        ]).then(function (r) {
            setStatus('loading', 'يجهّز الصوت…');
            return r[0].InferenceSession.create(r[2]).then(function (session) { setStatus('ready'); return { session: session, cfg: r[1] }; });
        }).catch(function (e) { delete models[key]; setStatus('error', 'ما قدرنا نحمّل الصوت — تأكد من الاتصال وجرّب مرة ثانية'); throw e; });
        order = order.filter(function (k) { return k !== key; }).concat([key]);
        while (order.length > 2) { var old = order.shift(); delete models[old]; }
        return models[key];
    }

    function phonemes(text, espeakVoice) {
        return phonModule().then(function (mod) {
            return new Promise(function (res, rej) {
                var done = false;
                mod.createPiperPhonemize({
                    print: function (l) { if (done) return; done = true; try { res(JSON.parse(l).phoneme_ids); } catch (e) { rej(e); } },
                    printErr: function (l) { if (!done && /error/i.test(l)) { done = true; rej(new Error(l)); } },
                    locateFile: function (f) { return /\.wasm$/.test(f) ? PHON + '.wasm' : /\.data$/.test(f) ? PHON + '.data' : f; }
                }).then(function (m) {
                    m.callMain(['-l', espeakVoice, '--input', JSON.stringify([{ text: text }]), '--espeak_data', '/espeak-ng-data']);
                }).catch(function (e) { if (!done) { done = true; rej(e); } });
            });
        });
    }

    /* ---------- التشغيل ---------- */
    var ctx = null, cur = null;
    function audioCtx() {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        if (!ctx) ctx = new AC();
        if (ctx.state === 'suspended') ctx.resume().catch(function () {});
        return ctx;
    }

    /**
     * يقرأ النص بصوت Piper. opts: rate (0.7–1.2)، volume (0–1). يرجّع Promise تنحل لما يخلص الكلام
     * (أو ترفض لو صار خطأ). أول مرة لكل صوت = تحميل.
     */
    function speak(text, id, opts) {
        opts = opts || {};
        var v = parse(id);
        if (!v) return Promise.reject(new Error('bad_voice'));
        var ac = audioCtx();
        if (!ac) return Promise.reject(new Error('no_audio'));
        var rate = Math.max(0.7, Math.min(1.2, Number(opts.rate) || 1));
        return model(v.key).then(function (mdl) {
            return phonemes(String(text).trim(), mdl.cfg.espeak.voice).then(function (ids) {
                var ort = window.ort;
                var inf = mdl.cfg.inference || {};
                // طبقة أعلى = نولّده أطول بنفس النسبة ونشغّله أسرع، فالمدة ترجع طبيعية (وأبطأ/أسرع حسب rate)
                var ls = (Number(inf.length_scale) || 1) * v.pitch / rate;
                var feeds = {
                    input: new ort.Tensor('int64', BigInt64Array.from(ids.map(function (n) { return BigInt(n); })), [1, ids.length]),
                    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
                    scales: new ort.Tensor('float32', Float32Array.from([Number(inf.noise_scale) || 0.667, ls, Number(inf.noise_w) || 0.8]), [3])
                };
                if (mdl.cfg.speaker_id_map && Object.keys(mdl.cfg.speaker_id_map).length) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
                return mdl.session.run(feeds);
            }).then(function (out) {
                var data = out.output.data;
                var sr = (mdl.cfg.audio && mdl.cfg.audio.sample_rate) || 22050;
                var buf = ac.createBuffer(1, data.length, sr);
                buf.getChannelData(0).set(data);
                return new Promise(function (res) {
                    stop();
                    var src = ac.createBufferSource();
                    src.buffer = buf;
                    src.playbackRate.value = v.pitch;
                    var g = ac.createGain();
                    g.gain.value = Math.max(0, Math.min(1, opts.volume == null ? 0.9 : Number(opts.volume)));
                    src.connect(g); g.connect(ac.destination);
                    cur = src;
                    src.onended = function () { if (cur === src) cur = null; res(); };
                    src.start();
                });
            });
        });
    }
    function stop() { if (cur) { try { cur.onended = null; cur.stop(); } catch (e) { /* ignore */ } cur = null; } }

    /** يحمّل الصوت مسبقاً (صفحة القارئ أول ما تشتغل) عشان أول تعليق ما ينتظر التحميل. */
    function preload(id) { var v = parse(id); if (!v) return Promise.resolve(); audioCtx(); return model(v.key).then(function () {}, function () {}); }

    window.AGPPiperTTS = { voices: voices, parse: parse, speak: speak, preload: preload, onStatus: onStatus, stop: stop };
}());

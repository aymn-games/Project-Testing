/**
 * «المافيا» — نظام القرية (النظام الجديد): بيانات الأدوار المشتركة بين شاشة المذيع والجوال،
 * ونافذة «اختر الأدوار» اللي تطلع للمذيع باللوبي قبل التوزيع.
 *
 * المنطق كله بالخادم (backend/mafia/mafia-village.js)، والأعداد والحدود من backend/mafia/mafia-settings.js
 * (VILLAGE_ROLES — الخادم يرسلها مع welcome، وهنا نسخة احتياط بنفس القيم).
 */
(function () {
    'use strict';

    var TEAMS = {
        town: { n: 'فريق القرية', c: '#4f8ff7' },
        mafia: { n: 'فريق المافيا', c: '#ef4b4b' },
        neutral: { n: 'محايد', c: '#b07cf7' }
    };
    // i = أيقونة · c = لون البطاقة · desc = شرح زر «؟» · act = اللي يسويه بالليل (للجوال)
    var ROLES = {
        mafia: { n: 'مافيا', i: '🔪', c: '#ef4b4b', team: 'mafia', act: 'اختر مين تقتل الليلة',
            desc: 'كل ليلة تختارون ضحية من جوالاتكم. تعرفون بعض ولكم شات سري. لا تنكشف بالنهار!' },
        doctor: { n: 'الطبيب', i: '🩺', c: '#22b36b', team: 'town', act: 'اختر مين تحمي الليلة',
            desc: 'كل ليلة تحمي لاعب من القتل (المافيا أو القنّاص). ما تكرر نفس الشخص ليلتين ورا بعض، وتحمي نفسك مرة وحدة بس.' },
        detective: { n: 'المحقق', i: '🔍', c: '#4f8ff7', team: 'town', act: 'اختر مين تفحص الليلة',
            desc: 'كل ليلة تفحص لاعب، ومع الصبح توصلك النتيجة: مافيا أو بريء. انتبه: المزوّر يقدر يقلب نتيجتك.' },
        mayor: { n: 'العمدة', i: '👑', c: '#e0a81e', team: 'town',
            desc: 'الكل يعرف إنك العمدة من أول اللعبة، وصوتك بالتصويت يُحسب بصوتين.' },
        bodyguard: { n: 'الحارس الشخصي', i: '🛡️', c: '#16a6a0', team: 'town', act: 'اختر مين تحرس الليلة',
            desc: 'كل ليلة تحرس لاعب (مو نفسك، ولا نفس الشخص ليلتين ورا بعض). لو هجمت عليه المافيا تقتل المهاجم وينجو المحروس.' },
        sniper: { n: 'القنّاص', i: '🎯', c: '#3b6cf0', team: 'town', act: 'رصاصتك وحدة — على مين تطلقها؟',
            desc: 'عندك رصاصة وحدة بالمباراة كلها، تطلقها بالليل على أي لاعب. فكّر زين: لو أصبت بريء خسرتها.' },
        forger: { n: 'المزوّر', i: '✒️', c: '#d9365a', team: 'mafia', act: 'اختر مين تزوّر نتيجته',
            desc: 'من فريق المافيا، ما تقتل. كل ليلة تزوّر لاعب: لو فحصه المحقق تطلع نتيجته بالعكس. وأنت نفسك تطلع للمحقق بريء دايماً.' },
        jester: { n: 'المهرّج', i: '🤡', c: '#b07cf7', team: 'neutral',
            desc: 'محايد. هدفك إن القرية تطردك بالتصويت — لو صارت فزت! خلّهم يشكّون فيك بدون ما تبيّن.' },
        citizen: { n: 'مواطن', i: '🏠', c: '#4f8ff7', team: 'town',
            desc: 'ما عندك قدرة بالليل. ناقش وصوّت بذكاء عشان تطرد المافيا.' }
    };
    // أيقونات الأدوار (رسم أبيض على مربع بلون الدور — بطاقة الدور بالجوال)
    var D = 'rgba(0,0,0,.45)';
    var SVG = {
        mafia: '<path d="M3 10.5h18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M6.2 10.5 7.6 4.6c.2-.8 1-1.2 1.8-.9L12 4.6l2.6-.9c.8-.3 1.6.1 1.8.9l1.4 5.9z"/><path d="M3.6 14.6c0-1 .8-1.6 2-1.6h12.8c1.2 0 2 .6 2 1.6 0 2.4-1.8 4.2-4.1 4.2-1.6 0-2.9-.9-4.3-2.5-1.4 1.6-2.7 2.5-4.3 2.5-2.3 0-4.1-1.8-4.1-4.2z"/><circle cx="7.8" cy="15.4" r="1.6" fill="' + D + '"/><circle cx="16.2" cy="15.4" r="1.6" fill="' + D + '"/>',
        doctor: '<path d="M9 7V5.6C9 4.7 9.7 4 10.6 4h2.8c.9 0 1.6.7 1.6 1.6V7" fill="none" stroke="currentColor" stroke-width="2"/><rect x="3" y="7" width="18" height="13" rx="3"/><path d="M12 10.3v6.4M8.8 13.5h6.4" stroke="' + D + '" stroke-width="2.4" stroke-linecap="round"/>',
        detective: '<circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="m15.2 15.2 5.3 5.3" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
        mayor: '<path d="M3 8.5 7.5 12 12 5l4.5 7L21 8.5 19.2 19H4.8z"/><rect x="4.8" y="19.6" width="14.4" height="1.9" rx=".9"/>',
        bodyguard: '<path d="M12 2.5 20 5.5v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6z"/><path d="m8.6 12 2.4 2.4 4.4-4.6" fill="none" stroke="' + D + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
        sniper: '<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="12" r="1.8"/>',
        forger: '<path d="M20.5 3C14 4 9 8.4 7 14.4L5 21l1.9-1.1c1-3 2.3-4.3 4.4-5.1C16.6 12.6 19.6 8.2 20.5 3z"/><path d="M4 21h9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
        jester: '<path d="M4.5 18 3 7.5l5 4 4-7.5 4 7.5 5-4L19.5 18z"/><rect x="4.5" y="18.6" width="15" height="2.4" rx="1.2"/><circle cx="3" cy="6.5" r="1.6"/><circle cx="12" cy="3" r="1.6"/><circle cx="21" cy="6.5" r="1.6"/>',
        citizen: '<path d="M3.5 11 12 3.8l8.5 7.2V20a1 1 0 0 1-1 1H15v-5.5H9V21H4.5a1 1 0 0 1-1-1z"/>',
        disguised: '<path d="M2 7.5c3.2-1.9 6.8-1.9 10 0 3.2-1.9 6.8-1.9 10 0v3.6c0 4-2.8 7.2-6.2 7.2-1.9 0-3-1-3.8-2.8-.8 1.8-1.9 2.8-3.8 2.8C4.8 18.3 2 15.1 2 11.1z"/><ellipse cx="7.4" cy="11.2" rx="2.1" ry="1.3" fill="' + D + '"/><ellipse cx="16.6" cy="11.2" rx="2.1" ry="1.3" fill="' + D + '"/>'
    };
    function icon(k, size) { return '<svg viewBox="0 0 24 24" width="' + (size || 24) + '" height="' + (size || 24) + '" fill="currentColor" aria-hidden="true">' + (SVG[k] || SVG.citizen) + '</svg>'; }

    var CORE = ['mafia', 'doctor', 'detective'], EXTRA = ['mayor', 'bodyguard', 'sniper', 'forger', 'jester'];
    var LIMITS = { mafia: [1, 60], doctor: [0, 20], detective: [0, 20], mayor: [0, 1], bodyguard: [0, 5], sniper: [0, 5], forger: [0, 5], jester: [0, 3] };

    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
    function counts(s) { var o = {}; CORE.concat(EXTRA).forEach(function (k) { o[k] = (s && s['v_' + k]) || 0; }); return o; }
    /** مشكلة بالتوزيع لعدد n لاعب؟ (نفس شرط الخادم mafia-settings.villageMin) */
    function problem(s, n) {
        var c = counts(s), sum = 0, maf = c.mafia + c.forger;
        Object.keys(c).forEach(function (k) { sum += c[k]; });
        if (n < 5) return 'تحتاج 5 لاعبين على الأقل (الحين ' + n + ')';
        if (sum > n) return 'الأدوار (' + sum + ') أكثر من اللاعبين (' + n + ')';
        if (maf * 2 + 1 > n) return 'فريق المافيا لازم يكون أقل من نص القرية';
        return '';
    }
    function roleBadge(role, prefix) {
        var R = ROLES[role] || ROLES.citizen;
        return '<span class="vr-badge" style="--rc:' + R.c + '">' + (prefix ? '<em>' + esc(prefix) + '</em>' : '') + '<i>' + R.i + '</i>' + esc(R.n) + '</span>';
    }

    // ---------------------------------------------------------------- نافذة «اختر الأدوار» (المذيع)
    var CSS = '' +
        '.vrp-bg{position:fixed;inset:0;z-index:80;display:grid;place-items:center;padding:12px;background:rgba(3,4,12,.62);backdrop-filter:blur(8px);animation:vrpFade .25s ease}' +
        '.vrp{direction:rtl;width:min(1080px,100%);max-height:calc(100dvh - 24px);display:flex;flex-direction:column;border-radius:28px;background:linear-gradient(180deg,#141a3a,#0c1028);border:1px solid rgba(160,170,255,.18);box-shadow:0 40px 120px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.06);color:#eef0ff;font-family:"IBM Plex Sans Arabic",sans-serif;animation:vrpIn .4s cubic-bezier(.2,1.2,.35,1)}' +
        '.vrp-h{flex:none;position:relative;text-align:center;padding:18px 20px 10px}' +
        '.vrp-h .k{font-weight:700;font-size:15px;color:#f5c84c}' +
        '.vrp-h h2{margin:2px 0 2px;font-size:clamp(28px,3.4vw,40px);font-weight:800;line-height:1.15}' +
        '.vrp-h p{margin:0;font-size:14px;color:#b9bedc}.vrp-h p b{color:#f5c84c}' +
        '.vrp-x{position:absolute;top:14px;left:14px;width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#fff;font-size:16px;cursor:pointer}' +
        '.vrp-leg{display:flex;justify-content:center;gap:14px;margin-top:8px;font-size:13px;font-weight:700;color:#d6d9f2;flex-wrap:wrap}' +
        '.vrp-leg span{display:inline-flex;align-items:center;gap:6px}.vrp-leg i{width:11px;height:11px;border-radius:4px;background:var(--tc)}' +
        '.vrp-b{flex:1;min-height:0;overflow-y:auto;padding:8px 18px 14px;scrollbar-width:thin}' +
        '.vrp-core{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;max-width:720px;margin:0 auto}' +
        '.vrp-core4{grid-template-columns:repeat(4,minmax(0,1fr));max-width:900px}' +
        '.vrp-extra{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-top:12px}' +
        '.vrc{--rc:#4f8ff7;position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:16px 10px 12px;border-radius:20px;background:linear-gradient(180deg,color-mix(in srgb,var(--rc) 10%,#161d40),#10153a);border:1.5px solid color-mix(in srgb,var(--rc) 32%,transparent);transition:border-color .2s,box-shadow .2s}' +
        '.vrc.on{border-color:var(--rc);box-shadow:0 0 0 1px var(--rc),0 0 28px color-mix(in srgb,var(--rc) 35%,transparent)}' +
        '.vrc .ic{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;font-size:24px;color:#fff;background:color-mix(in srgb,var(--rc) 40%,transparent)}' +
        '.vrc b{font-size:18px;font-weight:800;margin-top:4px}.vrc small{font-size:12.5px;font-weight:700;color:color-mix(in srgb,var(--tc) 70%,#fff)}' +
        '.vrc .q{position:absolute;top:10px;right:10px;width:26px;height:26px;border-radius:50%;border:1.5px solid rgba(255,255,255,.35);background:transparent;color:#fff;font-weight:800;font-size:13px;cursor:pointer}' +
        '.vrc .st{direction:ltr;display:flex;align-items:center;gap:8px;margin-top:8px;padding:4px;border-radius:999px;background:rgba(0,0,0,.28)}' +
        '.vrc .st button{width:32px;height:32px;border-radius:50%;border:0;background:rgba(255,255,255,.1);color:#fff;font-size:20px;font-weight:800;line-height:1;cursor:pointer}' +
        '.vrc .st button:disabled{opacity:.3;cursor:default}' +
        '.vrc .st output{min-width:28px;text-align:center;font-size:22px;font-weight:800;color:#f5c84c}' +
        '.vrc .km{display:flex;flex-direction:column;gap:6px;width:100%;margin-top:10px}' +
        '.vrc .km button{height:34px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#e7e9ff;font:700 13px "IBM Plex Sans Arabic",sans-serif;cursor:pointer}' +
        '.vrc .km button.on{background:var(--rc);border-color:var(--rc);color:#fff;box-shadow:0 6px 18px color-mix(in srgb,var(--rc) 40%,transparent)}' +
        '.vrc .tip{position:absolute;inset:auto 8px calc(100% + 6px);z-index:3;padding:10px 12px;border-radius:14px;background:#0a0d24;border:1px solid var(--rc);font-size:13px;font-weight:600;line-height:1.65;color:#e7e9ff;text-align:right;box-shadow:0 12px 30px rgba(0,0,0,.6)}' +
        '.vrp-more{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;max-width:660px;margin:14px auto 0;height:44px;border-radius:14px;border:1.5px dashed rgba(245,200,76,.45);background:rgba(245,200,76,.05);color:#f5c84c;font:800 15px "IBM Plex Sans Arabic",sans-serif;cursor:pointer}' +
        '.vrp-f{flex:none;display:flex;align-items:center;gap:12px;padding:12px 18px 16px;border-top:1px solid rgba(255,255,255,.08);flex-wrap:wrap}' +
        '.vrp-sum{flex:1;min-width:0;display:flex;flex-wrap:wrap;gap:6px}' +
        '.vrp-sum span{display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 11px;border-radius:999px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08);font-size:13px;font-weight:700;white-space:nowrap}' +
        '.vrp-err{width:100%;order:3;text-align:center;font-size:13.5px;font-weight:700;color:#ff8f8f}' +
        '.vrp-go{flex:none;height:54px;padding:0 34px;border-radius:16px;border:0;background:linear-gradient(180deg,#ffe08a,#f0b93a);color:#2a1d00;font:800 19px "IBM Plex Sans Arabic",sans-serif;box-shadow:0 6px 0 #b8861d,0 14px 30px rgba(240,185,58,.35);cursor:pointer}' +
        '.vrp-go:disabled{filter:grayscale(1) brightness(.6);box-shadow:none;cursor:not-allowed}' +
        '.vr-badge{--rc:#4f8ff7;display:inline-flex;align-items:center;gap:5px;padding:2px 10px;border-radius:999px;background:var(--rc);color:#fff;font-weight:800;font-size:13px;white-space:nowrap}' +
        '.vr-badge em{font-style:normal;opacity:.85;font-weight:700}' +
        '@keyframes vrpFade{from{opacity:0}}@keyframes vrpIn{from{opacity:0;transform:translateY(18px) scale(.97)}}' +
        '@media (max-width:820px){.vrp-core{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.vrp-core4{grid-template-columns:repeat(2,minmax(0,1fr))}.vrp-extra{grid-template-columns:repeat(2,minmax(0,1fr))}.vrc{padding:12px 6px 10px}.vrc b{font-size:15px}.vrp-go{width:100%}}';
    function injectCss() { if (document.getElementById('vrpCss')) return; var st = document.createElement('style'); st.id = 'vrpCss'; st.textContent = CSS + '.vr-badge{line-height:1.6}'; document.head.appendChild(st); }

    /**
     * يفتح نافذة اختيار الأدوار.
     * opts: { settings (إعدادات الروم الحالية), count() ← عدد اللاعبين الحين, onDeal(settings), onClose() }
     * يرجع { refresh() } — تنادى لما يتغيّر عدد اللاعبين.
     */
    function openPicker(opts) {
        injectCss();
        var s = Object.assign({}, opts.settings || {}, { system: 'village' });
        CORE.concat(EXTRA).forEach(function (k) { if (s['v_' + k] == null) s['v_' + k] = k === 'mafia' ? 2 : (k === 'doctor' || k === 'detective') ? 1 : 0; });
        if (!s.killMode) s.killMode = 'each';   // الافتراضي: كل مافيا يقتل لاعبًا
        // النسخة المعروفة: عدد المافيا من الإعدادات (التلقائي = واحد لكل 4 لاعبين)، والطبيب والمحقق دائمًا (واحد على الأقل)
        var always = s.mafiaCount != null;
        if (always) {
            s.v_mafia = s.mafiaCount === 'auto' ? Math.max(1, Math.floor(opts.count() / 4)) : Number(s.mafiaCount) || 1;
            s.v_doctor = Math.max(1, s.v_doctor || 0); s.v_detective = Math.max(1, s.v_detective || 0);
        }
        function lim(k) { var L = LIMITS[k]; return always && (k === 'doctor' || k === 'detective') ? [Math.max(1, L[0]), L[1]] : L; }
        var open = EXTRA.some(function (k) { return s['v_' + k] > 0; }), tip = null;
        var bg = document.createElement('div'); bg.className = 'vrp-bg'; document.body.appendChild(bg);

        function card(k) {
            var R = ROLES[k], T = TEAMS[R.team], v = s['v_' + k], L = lim(k);
            var km = k === 'mafia' ? '<div class="km">' + [['each', 'كل مافيا يقتل لاعبًا'], ['agree', 'يتفقون على واحد']].map(function (m) {
                return '<button type="button" class="' + (s.killMode === m[0] ? 'on' : '') + '" data-km="' + m[0] + '">' + m[1] + '</button>';
            }).join('') + '</div>' : '';
            return '<div class="vrc' + (v > 0 ? ' on' : '') + '" style="--rc:' + R.c + ';--tc:' + T.c + '">' +
                '<button type="button" class="q" data-q="' + k + '" aria-label="شرح ' + esc(R.n) + '">؟</button>' +
                (tip === k ? '<div class="tip">' + esc(R.desc) + '</div>' : '') +
                '<span class="ic">' + icon(k, 26) + '</span><b>' + esc(R.n) + '</b><small>' + T.n + '</small>' +
                '<div class="st"><button type="button" data-k="' + k + '" data-d="-1" aria-label="إنقاص"' + (v <= L[0] ? ' disabled' : '') + '>−</button><output>' + v + '</output>' +
                '<button type="button" data-k="' + k + '" data-d="1" aria-label="زيادة"' + (v >= L[1] ? ' disabled' : '') + '>+</button></div>' + km + '</div>';
        }
        function render() {
            var n = opts.count(), c = counts(s), sum = 0; Object.keys(c).forEach(function (k) { sum += c[k]; });
            var cit = Math.max(0, n - sum), err = problem(s, n), nExtra = EXTRA.filter(function (k) { return c[k] > 0; }).length;
            var sumHtml = CORE.concat(EXTRA).filter(function (k) { return c[k] > 0; }).map(function (k) { return '<span>' + ROLES[k].i + ' ' + esc(ROLES[k].n) + ' ×' + c[k] + '</span>'; }).join('') +
                '<span>' + ROLES.citizen.i + ' مواطن ×' + cit + '</span>';
            // نعيد الرسم مع كل ضغطة، فنحفظ مكان السكرول عشان ما يرجع لفوق (الأدوار الإضافية تحت)
            var oldB = bg.querySelector('.vrp-b'), keep = oldB ? oldB.scrollTop : 0;
            bg.innerHTML = '<div class="vrp" role="dialog" aria-modal="true" aria-labelledby="vrpT">' +
                '<div class="vrp-h"><button type="button" class="vrp-x" data-close aria-label="إغلاق">✕</button>' +
                '<div class="k">🌙 ' + n + ' لاعبًا في القرية</div><h2 id="vrpT">اختر الأدوار</h2><p>كل من لا يأخذ دورًا يصير <b>مواطنًا</b>.</p>' +
                '<div class="vrp-leg">' + Object.keys(TEAMS).map(function (t) { return '<span style="--tc:' + TEAMS[t].c + '"><i></i>' + TEAMS[t].n + '</span>'; }).join('') + '</div></div>' +
                '<div class="vrp-b"><div class="vrp-core">' + CORE.map(card).join('') + '</div>' +
                '<button type="button" class="vrp-more" data-more>' + (open ? '▲' : '▼') + ' الأدوار الإضافية · ' + nExtra + ' مختار</button>' +
                (open ? '<div class="vrp-extra">' + EXTRA.map(card).join('') + '</div>' : '') + '</div>' +
                '<div class="vrp-f"><div class="vrp-sum">' + sumHtml + '</div>' +
                '<button type="button" class="vrp-go" data-go' + (err ? ' disabled' : '') + '>🌙 وزّع الأدوار</button>' +
                (err ? '<div class="vrp-err">' + esc(err) + '</div>' : '') + '</div></div>';
            var newB = bg.querySelector('.vrp-b'); if (newB) newB.scrollTop = keep;
        }
        bg.addEventListener('click', function (e) {
            var t = e.target;
            if (t === bg || t.closest('[data-close]')) return close();
            var b;
            if ((b = t.closest('[data-q]'))) { var q = b.getAttribute('data-q'); tip = tip === q ? null : q; return render(); }
            tip = null;
            if ((b = t.closest('[data-k]'))) {
                var k = b.getAttribute('data-k'), L = lim(k);
                s['v_' + k] = Math.max(L[0], Math.min(L[1], s['v_' + k] + Number(b.getAttribute('data-d'))));
            } else if ((b = t.closest('[data-km]'))) s.killMode = b.getAttribute('data-km');
            else if (t.closest('[data-more]')) open = !open;
            else if (t.closest('[data-go]')) { if (!problem(s, opts.count())) { close(); opts.onDeal(s); } return; }
            render();
        });
        function close() { bg.remove(); if (opts.onClose) opts.onClose(); }
        render();
        return { refresh: render, close: close, settings: function () { return s; } };
    }

    // ---------------------------------------------------------------- «اختر الأدوار» لنسخة ألعاب أيمن (نفس بطاقات القرية)
    // الأعداد بإعدادات الروم: mafia (يشمل المتخفين) · disguised · doctors · detectives — نفس حدود الخادم (mafia-settings.CLASSIC_ROLES)
    var CLASSIC = [
        { k: 'mafia', n: 'مافيا', i: '🔪', ic: 'mafia', c: '#ef4b4b', team: 'mafia', min: 0, max: 60,
            desc: 'كل ليلة يختارون ضحية من جوالاتهم. يعرفون بعض ولهم شات سري وكروت (تجنيد، حماية، تضليل…).' },
        { k: 'disguised', n: 'المتخفي', i: '🎭', ic: 'disguised', c: '#d9365a', team: 'mafia', min: 0, max: 10,
            desc: 'من فريق المافيا. أول مرة يفحصه المحقق تطلع نتيجته «بريء». يحتاج محقق باللعبة.' },
        { k: 'doctors', n: 'الطبيب', i: '🩺', ic: 'doctor', c: '#22b36b', team: 'town', min: 0, max: 10,
            desc: 'كل ليلة يحمي لاعب من هجوم المافيا. ما يكرر نفس الشخص ليلتين ورا بعض، ويحمي نفسه مرة وحدة بس.' },
        { k: 'detectives', n: 'المحقق', i: '🔍', ic: 'detective', c: '#4f8ff7', team: 'town', min: 0, max: 10,
            desc: 'كل ليلة يفحص لاعب، ومع الصبح يطلع ختم النتيجة على البث: «بريء» أو «مافيا» — بدون ما ينكشف مين. من 6 لاعبين وطالع.' }
    ];
    /** مشكلة بأعداد نسخة ألعاب أيمن لعدد n لاعب؟ (نفس الخادم mafia-settings.minPlayers) — c = الأعداد بالبطاقات (المافيا بدون المتخفين) */
    function classicProblem(c, n) {
        var maf = c.mafia + c.disguised;
        if (n < 5) return 'تحتاج 5 لاعبين على الأقل (الحين ' + n + ')';
        if (maf < 1) return 'لازم مافيا واحد على الأقل';
        if (c.disguised && !c.detectives) return 'المتخفي يحتاج محقق واحد على الأقل';
        if (maf + c.doctors + c.detectives + 1 > n) return 'الأدوار أكثر من اللاعبين — لازم يبقى مواطن واحد على الأقل';
        if (maf * 2 + 1 > n) return 'فريق المافيا لازم يكون أقل من نص اللاعبين';
        if (c.detectives && n < 6) return 'المحقق يحتاج 6 لاعبين وطالع';
        return '';
    }
    /**
     * نافذة «اختر الأدوار» لنسخة ألعاب أيمن: بطاقات المافيا والمتخفي والطبيب والمحقق (نفس شكل القرية).
     * opts: { settings, count(), onDeal(settings), onClose() } — onDeal يستلم الإعدادات بالأعداد الجديدة (mafia يشمل المتخفين)
     */
    function openClassicPicker(opts) {
        injectCss();
        var st = opts.settings || {}, tip = null;
        var c = { disguised: st.detectives ? Math.min(st.disguised || 0, st.mafia || 0) : 0, doctors: st.doctors == null ? 1 : st.doctors, detectives: st.detectives == null ? 1 : st.detectives };
        c.mafia = Math.max(0, (st.mafia == null ? 2 : st.mafia) - c.disguised);
        if (c.mafia + c.disguised < 1) c.mafia = 1;
        var bg = document.createElement('div'); bg.className = 'vrp-bg'; document.body.appendChild(bg);
        function card(R) {
            var T = TEAMS[R.team], v = c[R.k], off = R.k === 'disguised' && !c.detectives;
            return '<div class="vrc' + (v > 0 ? ' on' : '') + '" style="--rc:' + R.c + ';--tc:' + T.c + (off ? ';opacity:.55' : '') + '">' +
                '<button type="button" class="q" data-q="' + R.k + '" aria-label="شرح ' + esc(R.n) + '">؟</button>' +
                (tip === R.k ? '<div class="tip">' + esc(R.desc) + '</div>' : '') +
                '<span class="ic">' + icon(R.ic, 26) + '</span><b>' + esc(R.n) + '</b><small>' + (off ? 'يحتاج محقق' : R.team === 'town' ? 'فريق المدينة' : T.n) + '</small>' +
                '<div class="st"><button type="button" data-k="' + R.k + '" data-d="-1" aria-label="إنقاص"' + (v <= R.min ? ' disabled' : '') + '>−</button><output>' + v + '</output>' +
                '<button type="button" data-k="' + R.k + '" data-d="1" aria-label="زيادة"' + (v >= R.max || off ? ' disabled' : '') + '>+</button></div></div>';
        }
        function render() {
            var n = opts.count(), sum = c.mafia + c.disguised + c.doctors + c.detectives, cit = Math.max(0, n - sum), err = classicProblem(c, n);
            var sumHtml = CLASSIC.filter(function (R) { return c[R.k] > 0; }).map(function (R) { return '<span>' + R.i + ' ' + esc(R.n) + ' ×' + c[R.k] + '</span>'; }).join('') +
                '<span>' + ROLES.citizen.i + ' مواطن ×' + cit + '</span>';
            bg.innerHTML = '<div class="vrp" role="dialog" aria-modal="true" aria-labelledby="vrpT">' +
                '<div class="vrp-h"><button type="button" class="vrp-x" data-close aria-label="إغلاق">✕</button>' +
                '<div class="k">🌙 ' + n + ' لاعبًا في المدينة</div><h2 id="vrpT">اختر الأدوار</h2><p>كل من لا يأخذ دورًا يصير <b>مواطنًا</b>.</p>' +
                '<div class="vrp-leg">' + ['town', 'mafia'].map(function (t) { return '<span style="--tc:' + TEAMS[t].c + '"><i></i>' + (t === 'town' ? 'فريق المدينة' : TEAMS[t].n) + '</span>'; }).join('') + '</div></div>' +
                '<div class="vrp-b"><div class="vrp-core vrp-core4">' + CLASSIC.map(card).join('') + '</div></div>' +
                '<div class="vrp-f"><div class="vrp-sum">' + sumHtml + '</div>' +
                '<button type="button" class="vrp-go" data-go' + (err ? ' disabled' : '') + '>🌙 وزّع الأدوار</button>' +
                (err ? '<div class="vrp-err">' + esc(err) + '</div>' : '') + '</div></div>';
        }
        bg.addEventListener('click', function (e) {
            var t = e.target, b;
            if (t === bg || t.closest('[data-close]')) return close();
            if ((b = t.closest('[data-q]'))) { var q = b.getAttribute('data-q'); tip = tip === q ? null : q; return render(); }
            tip = null;
            if ((b = t.closest('[data-k]'))) {
                var k = b.getAttribute('data-k'), R = CLASSIC.filter(function (x) { return x.k === k; })[0];
                c[k] = Math.max(R.min, Math.min(R.max, c[k] + Number(b.getAttribute('data-d'))));
                if (!c.detectives) c.disguised = 0;   // بدون محقق المتخفي ما له معنى
            } else if (t.closest('[data-go]')) {
                if (classicProblem(c, opts.count())) return;
                close();
                return opts.onDeal(Object.assign({}, st, { mafia: c.mafia + c.disguised, disguised: c.disguised, doctors: c.doctors, detectives: c.detectives }));
            }
            render();
        });
        function close() { bg.remove(); if (opts.onClose) opts.onClose(); }
        render();
        return { refresh: render, close: close };
    }

    /**
     * مشاهد أول الصبح للمشهد ثلاثي الأبعاد (mafia-scene.js): أول shotMs من الصبح = لقطات «dawn» من G.morning.shots
     * (كل حدث بمشهد لحاله: تحقيق لكل محقق، وهجوم لكل هدف بالسوق وبعده إنقاذ لو الطبيب أنقذه، وعيادة لكل طبيب حمى أحد ما انهاجم)،
     * وبعدها نهار عادي. المدد من SHOT_PLAY بـbackend/mafia/mafia-village.js
     */
    /**
     * حالة مشاهد الصبح: on = فيه مشهد شغّال الحين، end = وقت ما خلصت المشاهد (سطور الصبح تبدأ بعده).
     * تلقائي: المشاهد ورا بعض بمددها. «أنا أضغط»: M.cursor (i = المشهد الحالي، at = بدايته) والمشهد يوقف على آخره لين «التالي»
     */
    function dawnShot(G, now) {
        var M = G && G.phase === 'dawn' && G.morning, shots = (M && M.shots) || [];
        if (!shots.length) return { on: false, end: G ? G.phaseAt : 0, manual: false };
        if (M.cursor) { var on = M.cursor.i < shots.length; return { on: on, end: on ? Infinity : M.cursor.doneAt, manual: true, i: M.cursor.i, at: M.cursor.at }; }
        return { on: now - G.phaseAt < M.shotMs, end: G.phaseAt + M.shotMs, manual: false };
    }
    function sceneFrame(G, now) {
        var d = dawnShot(G, now), seq = [], at = 0;
        // dur = طول اللقطة الأصلي بالمشهد، play = مدتها الحين (mafia-scene.js يسرّعها على قدها)
        if (d.on && d.manual) seq.push(Object.assign({}, G.morning.shots[d.i], { at: d.at - G.phaseAt, hold: true }));   // يوقف على آخره
        else if (d.on) G.morning.shots.forEach(function (s) { seq.push(Object.assign({}, s, { at: at })); at += s.play || s.dur; });
        var ph = G.phase === 'dawn' ? (d.on ? 'dawn' : 'day') : G.phase;
        return Object.assign({}, G, { phase: ph, seq: seq, turn: G.phase === 'night' ? 'mafia' : null });
    }

    /** المشهد الحالي ووقته داخله — نفس حساب mafia-scene.js (currentShot): play أقصر من dur ← الوقت أسرع، وhold يوقف على آخره */
    function shotNow(G, now) {
        var F = sceneFrame(G, now); if (F.phase !== 'dawn' || !F.seq.length) return null;
        var t = now - G.phaseAt;
        for (var i = F.seq.length - 1; i >= 0; i--) {
            var s = F.seq[i]; if (t < s.at) continue;
            var u = (t - s.at) * (s.play ? s.dur / s.play : 1); if (s.hold) u = Math.min(u, s.dur - 1);
            return { s: s, u: u };
        }
        return { s: F.seq[0], u: 0 };
    }
    /**
     * الكتابة فوق مشاهد الصبح (شاشة البث): {sub, title, c} — بنفس توقيتات المشهد (ATK بـmafia-scene.js، ونفس كتابات النسخة الحالية بـgame.html).
     * اسم المستهدف يطلع وقت الهجوم، واسم اللي أنقذه الطبيب أو حماه، والمحقق نتيجته بس بدون مين
     */
    function shotCaption(G, now) {
        var sh = shotNow(G, now); if (!sh) return null;
        var s = sh.s, u = sh.u, R = 'الليلة ' + G.round;
        var nm = function (id) { var p = (G.players || []).find(function (q) { return q.id === id; }); return p ? p.name + ' (' + (p.seat + 1) + ')' : ''; };
        if (s.k === 'inspect') return u < 5400 ? { sub: R, title: '🕵️ غرفة التحقيق: المحقق يفحص مشتبهاً…' }
            : { sub: 'المحقق عرف… بس مين؟ سر 🤫', title: s.res === 'mafia' ? '🔴 النتيجة: مافيا!' : '🟢 النتيجة: بريء', c: s.res === 'mafia' ? '#ff5a4d' : '#7ee2a6' };
        if (s.k === 'attack') {
            if (u < 3200) return { sub: R, title: '🌙 السوق بالليل… أحد يمشي لحاله بين الدكاكين' };
            if (u < 6000) return { sub: R, title: '👁️ في أحد يراقب من الظلام…', c: '#ff8a80' };
            if (u < 6650) return { sub: R, title: 'انتبه وراك!', c: '#ff8a80' };
            if (u < 8200) return { sub: 'المافيا هاجمت', title: '🔪 هجوم على ' + nm(s.target) + '!', c: '#ff5a4d' };
            if (s.saved && s.by === 'guard') return { sub: 'المافيا هاجمت ' + nm(s.target), title: '🛡️ الحارس الشخصي حماه! والمهاجم مات', c: '#7ee2a6' };
            if (s.saved) return { sub: 'المافيا هرب في الظلام…', title: nm(s.target) + ' طايح… بس فيه أحد جاي!', c: '#ffd34d' };
            return { sub: 'المافيا هرب في الظلام…', title: nm(s.target) + ' طايح بالسوق', c: '#ff8a80' };
        }
        if (s.k === 'save') return { sub: '🩺 الطبيب وصل!', title: 'أنقذ ' + nm(s.target) + ' في آخر لحظة', c: '#7ee2a6' };
        if (s.k === 'heal') return { sub: '🩺 الطبيب في العيادة', title: s.protect ? 'حمى الليلة: ' + nm(s.protect) : 'يعالج شخص اختاره يحميه الليلة', c: '#7ee2a6' };
        return null;
    }

    window.MafiaVillage = { dawnShot: dawnShot, sceneFrame: sceneFrame, shotNow: shotNow, shotCaption: shotCaption, icon: icon, ROLES: ROLES, TEAMS: TEAMS, CORE: CORE, EXTRA: EXTRA, counts: counts, problem: problem, roleBadge: roleBadge, injectCss: injectCss, openPicker: openPicker, openClassicPicker: openClassicPicker, classicProblem: classicProblem, esc: esc };
})();

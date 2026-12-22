/**
 * شاشة تطبيق «ألعاب أيمن» (app.html) — الدخول، الأقسام الثلاثة (الألعاب/البث/حسابي)، وحالة البث.
 *
 * يتحمّل قبل js/agp-games-library.js وjs/agp-stream-connect.js لأنه يعرّف لهم window.AGPSite
 * (openAuth وtoast) بدل js/agp-site.js. القائمة والاتصال نفسهم بدون أي تعديل.
 * التطبيق نفسه (ملء الشاشة، منع الانطفاء، زر الرجوع) بمجلد mobile/ — الدليل docs/APP.md.
 */
(function () {
    'use strict';

    var root = document.documentElement;
    var auth = window.AGPAuth;
    var TAB_KEY = 'agp-app-tab';
    function $(id) { return document.getElementById(id); }

    /* ---------- الدخول ---------- */

    var toastTimer = null;
    function toast(text) {
        var t = $('toast');
        t.textContent = text;
        t.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
    }
    function showLogin() { root.setAttribute('data-auth', 'out'); }
    window.AGPSite = { openAuth: showLogin, toast: toast };

    function note(text) { $('ap-note').textContent = text || ''; }

    $('ap-tiktok').href = auth.tiktokLoginUrl('app.html');
    $('ap-login-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var btn = $('ap-login-go'), email = $('ap-email').value.trim(), pass = $('ap-pass').value;
        if (btn.disabled) return;
        if (!email || !pass) return note('اكتب الإيميل وكلمة المرور');
        note('');
        btn.disabled = true;
        btn.classList.add('loading');
        auth.login(email, pass).then(function (r) {
            if (!r || !r.success) throw new Error((r && r.message) || 'تعذّر الدخول، تأكد من البيانات');
            // تحميل جديد عشان القائمة والاتصال يبدون بالحساب من أول
            location.replace(auth.needsAccountTypeChoice(r.user) ? 'choose-account-type.html' : 'app.html');
        }).catch(function (err) {
            btn.disabled = false;
            btn.classList.remove('loading');
            note(err instanceof TypeError ? 'تعذّر الوصول للخادم، تأكد من الإنترنت' : err.message);
        });
    });

    /* ---------- الأقسام ---------- */

    function openTab(name) {
        if (!$('view-' + name)) name = 'games';
        ['games', 'live', 'me'].forEach(function (t) { $('view-' + t).hidden = t !== name; });
        Array.prototype.forEach.call(document.querySelectorAll('.ap-nav [data-tab]'), function (b) {
            if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
        });
        window.scrollTo(0, 0);
        try { sessionStorage.setItem(TAB_KEY, name); } catch (e) { /* بدون حفظ */ }
    }
    document.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-tab]');
        if (b) openTab(b.dataset.tab);
    });
    var saved = null;
    try { saved = sessionStorage.getItem(TAB_KEY); } catch (e) { /* بدون حفظ */ }
    // لعبة رجّعته بسبب القفل (?locked=) — النافذة تطلع فوق قائمة الألعاب
    openTab(/[?&]locked=/.test(location.search) ? 'games' : saved || 'games');

    /* ---------- حالة البث بأعلى القائمة (من بطاقة الاتصال نفسها) ---------- */

    var card = $('cn');
    function paintLive() {
        var s = card.getAttribute('data-s');
        root.setAttribute('data-live', s);
        var name = card.querySelector('.cn-st b');
        $('ap-live').querySelector('span').textContent =
            s === 'connected' && name ? name.textContent : s === 'connecting' ? 'جاري الاتصال' : 'غير متصل بالبث';
    }
    new MutationObserver(paintLive).observe(card, { attributes: true, attributeFilter: ['data-s'], childList: true, subtree: true });
    paintLive();

    /* ---------- الحساب ---------- */

    function paintUser() {
        var u = auth.getCachedUser();
        if (!u) return;
        var streamer = u.role === 'admin' || u.is_streamer;
        $('ap-name').textContent = u.display_name || u.username || '';
        $('ap-role').textContent = u.role === 'admin' ? 'أدمن' : streamer ? 'حساب ستريمر' : 'حساب لاعب';
        var dl = $('ap-links');
        dl.textContent = '';
        [['tiktok', 'تيك توك'], ['kick', 'كيك'], ['twitch', 'تويتش']].forEach(function (p) {
            var row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
            dt.textContent = p[1];
            dd.textContent = u[p[0] + '_verified'] && u[p[0] + '_username'] ? '@' + String(u[p[0] + '_username']).replace(/^@+/, '') : 'غير مربوط';
            row.append(dt, dd);
            dl.appendChild(row);
        });
    }
    paintUser();
    auth.refreshUser().then(function () {
        if (!auth.getToken()) return showLogin();   // الجلسة انتهت
        paintUser();
    });
    $('ap-logout').addEventListener('click', function () {
        if (!window.confirm('تسجّل خروج من التطبيق؟')) return;
        auth.logout().then(function () {
            try { localStorage.removeItem('agp:agp-stream-connection'); } catch (e) { /* تجاهل */ }
            location.replace('app.html');
        });
    });

    /* ---------- نافذة القفل: التطبيق ما يعرض شراء ولا أكواد اشتراك (سياسة المتاجر) ---------- */

    new MutationObserver(function () {
        var go = document.querySelector('#gl-lock-modal [data-gl-lock-go][href*="#subscription"]');
        if (!go) return;
        var free = auth.getCachedUser() && auth.getCachedUser().free_minutes;
        document.querySelector('#gl-lock-msg').textContent = free && free.applies
            ? 'خلصت دقائق اللعب اليوم. تتجدد الساعة 12 بالليل بتوقيت السعودية.'
            : 'حسابك ما عنده صلاحية تشغيل الألعاب حالياً.';
        go.remove();
    }).observe(document.body, { childList: true });
}());

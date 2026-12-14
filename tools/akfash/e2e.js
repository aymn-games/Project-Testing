/**
 * «صِدها» — اختبار متصفح كامل لنسخة الشات (فريقين).
 *
 * يشغّل خادم ملفات محلي، ويمشي بالمسار كامل: الإعدادات ← اللوبي (انضمام بكلمة الفريق من
 * الشات) ← المباراة: إجابة غلط، إجابة صحيحة تاخذ الكرت، كرت يحترق، لين الفوز وإرسال النقاط.
 * تعليقات الشات تنحاكى بنفس الحدث اللي يطلقه ربط تيك توك ('stream:commentReceived').
 * ويفحص توزيع الرموز داخل كل كرت (داخل الحدود، بدون تداخل، وما فيه رمز صغير مرة).
 *
 * التشغيل: node tools/akfash/e2e.js [مجلد اللقطات]
 * (بدون إنترنت: CDN_DIR=<مجلد react-18.3.1 و react-dom-18.3.1 من npm pack>)
 */
'use strict';
var http = require('http');
var fs = require('fs');
var path = require('path');
var assert = require('assert');
var chromium = require('playwright').chromium;

var ROOT = path.join(__dirname, '..', '..');
var OUT = process.argv[2] || path.join(require('os').tmpdir(), 'akfash-e2e');
var PORT = 8788;
var BASE = 'http://localhost:' + PORT + '/games/akfash/';
var TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
var errors = [], lastPage = null;

function serve() {
    return new Promise(function (res) {
        var srv = http.createServer(function (req, rsp) {
            var f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
            if (f.indexOf(ROOT) !== 0 || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
            rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
            fs.createReadStream(f).pipe(rsp);
        });
        srv.listen(PORT, function () { res(srv); });
    });
}

async function prepare(ctx) {
    // حارس الاشتراك والبث الحقيقي يحتاجون حساب ستريمر وإنترنت — بالتجربة المحلية نتخطاهم
    await ctx.route(/game-access-guard\.js|agp-live-watch\.js|agp-auto-connect\.js|agp-stream-overlay\.js|agp-remote-control\.js/, function (r) { return r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }); });
    await ctx.route(/fonts\.googleapis|fonts\.gstatic/, function (r) { return r.fulfill({ status: 200, contentType: 'text/css', body: '' }); });
    // بيئة بدون إنترنت: CDN_DIR=مجلد فيه <الحزمة>-<الإصدار>/... (من npm pack) بدل unpkg.com
    if (process.env.CDN_DIR) await ctx.route(/unpkg\.com\//, function (r) {
        var m = /unpkg\.com\/((?:@[^/]+\/)?[^@/]+)@([^/]+)\/(.*)$/.exec(r.request().url());
        var f = m && path.join(process.env.CDN_DIR, m[1].replace('/', '-') + '-' + m[2], m[3]);
        return f && fs.existsSync(f) ? r.fulfill({ status: 200, contentType: 'text/javascript', path: f }) : r.continue();
    });
    await ctx.addInitScript(function () {
        localStorage.setItem('agp:agp-stream-connection', JSON.stringify({ platform: 'tiktok', username: 'e2e_streamer' }));
        window.__points = [];
        // نلتقط استدعاء نقاط المنصة بدل ما ينرسل للخادم
        Object.defineProperty(window, 'AGPAuth', { configurable: true, set: function (v) { this._a = v; if (v) v.reportMatchPoints = function (o) { window.__points.push(o); return Promise.resolve(null); }; }, get: function () { return this._a; } });
    });
}
function watch(page, who) {
    page.on('console', function (m) { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::|WebSocket|wss?:\/\/|blocked by CORS policy/.test(m.text())) errors.push(who + ': ' + m.text()); });
    page.on('pageerror', function (e) { errors.push(who + ' pageerror: ' + e.message); });
}
function chat(page, user, text, extra) {
    return page.evaluate(function (a) {
        window.AymanGamesPlatform.events.emit('stream:commentReceived', Object.assign({ id: 'tiktok:' + a.u, name: a.u, text: a.t, avatarUrl: null, isFollower: true }, a.x || {}));
    }, { u: user, t: text, x: extra || null });
}
/** الرمز المشترك بين كرت الفريق وكرت النص، من الصفحة (للتجربة الآلية بس) + اسم غلط */
function answers(page, team) {
    return page.evaluate(function (team) {
        var ids = function (sel) { return Array.prototype.map.call(document.querySelectorAll('[data-ak="' + sel + '"] .aks'), function (b) { return +b.getAttribute('data-id'); }); };
        var a = ids('team' + team), c = ids('center'), S = window.AKFASH.Symbols.SYMBOLS;
        var common = a.filter(function (x) { return c.indexOf(x) >= 0; });
        var wrong = a.filter(function (x) { return common.indexOf(x) < 0; })[0];
        return { common: common, right: common.length === 1 ? S[common[0]].nameAr : null, wrong: S[wrong].nameAr, card: c.join(',') };
    }, team);
}
async function checkLayout(page) {
    return page.evaluate(function () {
        var out = [];
        document.querySelectorAll('[data-ak]').forEach(function (card) {
            var face = card.querySelector('.akc-face'); if (!face || card.classList.contains('back')) return;
            var R = face.clientWidth / 2, items = [];
            face.querySelectorAll('.aks').forEach(function (b) { items.push({ id: b.getAttribute('data-id'), x: b.offsetLeft - R, y: b.offsetTop - R, r: b.offsetWidth / 2 * 0.89, w: b.offsetWidth }); });
            var tag = card.getAttribute('data-ak');
            if (items.length !== 8) out.push(tag + ': ' + items.length + ' symbols');
            items.forEach(function (a, i) {
                if (Math.hypot(a.x, a.y) + a.r > R + 0.5) out.push(tag + ' symbol ' + a.id + ' outside card');
                if (a.w < R * 2 * 0.15) out.push(tag + ' symbol ' + a.id + ' too small');
                for (var j = i + 1; j < items.length; j++) { var b = items[j]; if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r - 0.5) out.push(tag + ' overlap ' + a.id + '/' + b.id); }
            });
            var rc = card.getBoundingClientRect();
            if (rc.top < -1 || rc.left < -1 || rc.bottom > innerHeight + 1 || rc.right > innerWidth + 1) out.push(tag + ' card not fully visible');
        });
        return out;
    });
}
function scores(page) {
    return page.evaluate(function () {
        return Array.prototype.map.call(document.querySelectorAll('[data-score]'), function (s) { return [+s.getAttribute('data-score'), +s.textContent]; })
            .sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return x[1]; });
    });
}
var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

(async function main() {
    fs.mkdirSync(OUT, { recursive: true });
    var server = await serve();
    var browser = await chromium.launch();
    try {
        var ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
        await prepare(ctx);
        var page = await ctx.newPage(); watch(page, 'host'); lastPage = page;

        // ---------- الإعدادات
        await page.goto(BASE + 'index.html');
        await page.waitForSelector('input[placeholder="مثلاً: الصقور"]');
        await page.fill('input[placeholder="مثلاً: الصقور"]', 'الصقور'); await page.press('input[placeholder="مثلاً: الصقور"]', 'Tab');
        await page.fill('input[placeholder="مثلاً: صقر"]', 'صقر'); await page.press('input[placeholder="مثلاً: صقر"]', 'Tab');
        await page.fill('input[placeholder="مثلاً: النمور"]', 'النمور'); await page.press('input[placeholder="مثلاً: النمور"]', 'Tab');
        // كلمة دخول = اسم رمز (أسد) ← ترفض
        await page.fill('input[placeholder="مثلاً: نمر"]', 'أسد'); await page.press('input[placeholder="مثلاً: نمر"]', 'Tab');
        await page.click('text=الدخول للوبي');
        await page.waitForSelector('text=كلمة الدخول لا تكون اسم رمز');
        await page.fill('input[placeholder="مثلاً: نمر"]', 'نمر'); await page.press('input[placeholder="مثلاً: نمر"]', 'Tab');
        // نقاط الفوز 3 عشان التجربة تخلص بسرعة، ووقت الكرت 15
        var tgt = page.locator('input[aria-label="نقاط الفوز (كروت)"]');
        await tgt.fill('3'); await tgt.press('Tab');
        await page.getByRole('button', { name: '15', exact: true }).click();
        await page.screenshot({ path: path.join(OUT, '1-settings.png') });
        await page.click('text=الدخول للوبي');
        await page.waitForURL(/lobby\.html/);

        // ---------- اللوبي: الانضمام بكلمة الفريق من الشات
        await page.waitForSelector('text=لوبي الدخول');
        // لاعب عنده إطار ودخولية من المنصة: الدخولية تطلع فوق اللوبي، وبطاقته بإطاره
        await chat(page, 'reem', 'صقر', { frame: { imageFilename: 'assets/frames/frame-red-lily-gold.webp' }, entrance: { templateKey: 'royal', entranceText: 'وصلت!', color: 'gold' } });
        // الدخولية: الاسم صار مرة وحدة على لوح الإطار (#579)، فننتظر الدخولية نفسها
        await page.waitForSelector('.agp-ent:has(.agp-ent-name:has-text("reem"))', { state: 'visible', timeout: 5000 });
        await wait(900);
        await page.screenshot({ path: path.join(OUT, '2a-entrance.png') });
        await page.waitForSelector('.agp-ent', { state: 'detached', timeout: 12000 });
        assert.ok(await page.evaluate(function () { return document.body.innerHTML.indexOf('frame-red-lily') >= 0; }), 'framed player card shows the frame in the lobby');
        await chat(page, 'noor', 'صقر'); await chat(page, 'fahad', 'صقر'); await chat(page, 'sara', 'نمر'); await chat(page, 'ali', ' نمر ');
        await chat(page, 'random', 'هلا');
        await page.waitForSelector('text=sara');
        await page.screenshot({ path: path.join(OUT, '2-lobby.png') });
        await page.click('text=ابدأ المباراة');
        await page.waitForURL(/game\.html/);

        // ---------- المباراة
        // نافذة «طريقة اللعب» تطلع أول، وزر البدء ما يطلع إلا بعد ما تنقفل
        await page.waitForSelector('[data-howto] .akc .aks', { timeout: 8000 });
        await wait(1200);
        await page.screenshot({ path: path.join(OUT, '3a-howto.png') });
        assert.ok(!(await page.isVisible('button:has-text("ابدأ المباراة")')), 'start button hidden while the how-to is open');
        assert.equal(await page.locator('[data-howto] .aks.hit').count(), 4, 'how-to highlights each team shared symbol on its card and the shared card');
        await page.click('button:has-text("فهمت")');
        await page.waitForSelector('[data-howto]', { state: 'detached' });
        await page.click('text=طريقة اللعب');
        await page.waitForSelector('[data-howto]');
        assert.ok(await page.isVisible('text=سبع'), 'how-to shows the banned-name note');
        await page.evaluate(function () { document.querySelector('.akh').dataset.probe = '1'; });
        await page.click('label:has-text("لا تظهر مرة أخرى")');
        await wait(300);
        assert.equal(await page.evaluate(function () { var e = document.querySelector('.akh'); return e && e.dataset.probe; }), '1', 'ticking the box keeps the window (no remount)');
        assert.ok(await page.isChecked('[data-howto] input[type=checkbox]'), 'never-again is a checkbox');
        await page.screenshot({ path: path.join(OUT, '3b-howto-checked.png') });
        await page.click('button:has-text("فهمت")');
        await page.waitForSelector('[data-howto]', { state: 'detached' });
        assert.equal(await page.evaluate(function () { return localStorage.getItem('ak-howto-hide'); }), 'true', 'never-again is remembered');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('text=ابدأ المباراة');
        assert.ok(!(await page.isVisible('[data-howto]')), 'how-to stays hidden after never-again');
        await page.screenshot({ path: path.join(OUT, '3-ready.png') });
        await page.click('button:has-text("ابدأ المباراة")');
        await page.waitForSelector('[data-ak="center"]:not(.back) .aks', { timeout: 8000 });
        await wait(1000);   // مهلة أول الكرت (GRACE_MS)
        var lay = await checkLayout(page); assert.deepEqual(lay, [], lay.join('\n'));
        await page.screenshot({ path: path.join(OUT, '4-play.png') });

        // الكلام العادي يتجاهل، والغلط ينسجل ويعاقب
        var a = await answers(page, 0);
        assert.equal(a.common.length, 1, 'team card and center share exactly one symbol');
        var b = await answers(page, 1);
        assert.equal(b.common.length, 1);
        assert.notEqual(a.common[0], b.common[0], 'Unique Match Per Player: each team has a different correct symbol');
        await chat(page, 'noor', 'هههه وش ذا');
        await chat(page, 'fahad', a.wrong);
        await page.click('text=أحداث المباراة'); await page.waitForSelector('text=كتب «' + a.wrong + '» غلط'); await page.click('text=أحداث المباراة');
        // fahad متعاقب ثانية: إجابته الصحيحة الحين ما تنحسب
        await chat(page, 'fahad', a.right);
        await wait(300);
        assert.ok(!(await page.isVisible('text=جاب الكرت')), 'penalised player must not take the card');
        // noor (نفس الفريق) يكتبها صح ← الصقور ياخذون الكرت
        var oldCenter = a.card;
        await chat(page, 'noor', 'ال' + a.right);
        await page.waitForSelector('text=noor جاب الكرت');
        await page.screenshot({ path: path.join(OUT, '5-taken.png') });
        // إجابة الفريق الثاني بعد ما انقفل الكرت ما تنحسب
        await chat(page, 'sara', b.right);
        // بعد الكشف: كرت النص يطير لكرت الفريق اللي أخذه، وبعدها ينسحب كرت جديد بالنص
        await page.waitForSelector('body > .akc', { timeout: 6000 });
        await wait(300);
        await page.screenshot({ path: path.join(OUT, '5b-flight.png') });
        await page.waitForSelector('[data-ak="team0"].land', { timeout: 3000 });
        await wait(350);
        await page.screenshot({ path: path.join(OUT, '5c-deal.png') });
        assert.equal(await page.locator('body > .akc').count(), 0, 'flying card is removed after it lands');
        await page.waitForSelector('[data-ak="center"]:not(.revealed) .aks', { timeout: 6000 });
        await wait(1000);
        var a2 = await answers(page, 0);
        var teamCard = await page.evaluate(function () { return Array.prototype.map.call(document.querySelectorAll('[data-ak="team0"] .aks'), function (x) { return x.getAttribute('data-id'); }).join(','); });
        assert.equal(teamCard, oldCenter, 'the taken center card becomes the team card');
        assert.notEqual(a2.card, oldCenter, 'a new center card appears');
        assert.deepEqual(await scores(page), [1, 0]);

        // كرت يحترق: ننتظر وقت الكرت (15 ث) بدون إجابة
        await page.waitForSelector('text=الكرت احترق', { timeout: 20000 });
        await page.screenshot({ path: path.join(OUT, '6-burned.png') });
        await page.waitForSelector('[data-ak="center"]:not(.revealed) .aks', { timeout: 6000 });
        assert.deepEqual(await scores(page), [1, 0]);

        // النمور ياخذون كرت، وبعدها الصقور يكملون للفوز
        await wait(1000);
        var t1 = await answers(page, 1);
        await chat(page, 'ali', t1.right);
        await page.waitForSelector('text=ali جاب الكرت');
        await page.waitForSelector('[data-ak="center"]:not(.revealed) .aks', { timeout: 6000 });
        assert.deepEqual(await scores(page), [1, 1]);
        for (var i = 0; i < 2; i++) {
            await wait(1000);
            var x = await answers(page, 0);
            await chat(page, i ? 'fahad' : 'noor', x.right);
            await page.waitForSelector('text=جاب الكرت');
            if (i === 0) await page.waitForSelector('[data-ak="center"]:not(.revealed) .aks', { timeout: 6000 });
        }
        await page.waitForSelector('text=فاز بالمباراة', { timeout: 8000 });
        await wait(800);
        await page.screenshot({ path: path.join(OUT, '7-winner.png') });
        var pts = await page.evaluate(function () { return window.__points; });
        assert.equal(pts.length, 1, 'reportMatchPoints called once');
        assert.equal(pts[0].teamGame, true);
        assert.deepEqual(pts[0].winnerIds.slice().sort(), ['tiktok:fahad', 'tiktok:noor', 'tiktok:reem']);
        assert.equal(pts[0].players.length, 5);
        // شاشة الفوز: بطاقة لكل لاعب بالفريق الفايز (مثل أسرع إجابة)، والزرين تحتها
        for (var wn of ['noor', 'fahad', 'reem']) assert.ok(await page.isVisible('text="' + wn + '"'), 'winner card for ' + wn);
        assert.ok(await page.isVisible('button:has-text("مباراة جديدة")'));
        assert.ok(await page.isVisible('button:has-text("خروج لمكتبة الألعاب")'));
        assert.ok(pts[0].durationMs > 15000);
        assert.ok(await page.isVisible('text=أسرع لاعب'));

        // ---------- شاشة أصغر (لابتوب) — المسرح يتصغّر وكل الكروت تبان كاملة
        await page.click('text=مباراة جديدة');
        assert.ok(!(await page.isVisible('text=فاز بالمباراة')), 'new game closes the winner screen');
        assert.deepEqual(await scores(page), [0, 0], 'new game resets the scores');
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.click('button:has-text("ابدأ المباراة")');
        await page.waitForSelector('[data-ak="center"]:not(.back) .aks', { timeout: 8000 });
        await wait(900);
        lay = await checkLayout(page); assert.deepEqual(lay, [], lay.join('\n'));
        await page.screenshot({ path: path.join(OUT, '8-laptop.png') });

        // ---------- إعدادات المباراة من داخل الشاشة: كل إعدادات البداية ما عدا كلمات الدخول والمسموح لهم
        var a3 = await answers(page, 0);
        await chat(page, 'noor', a3.right);
        await page.waitForSelector('text=noor جاب الكرت');
        // فريق كبير: شاشة الفوز لازم تبان كاملة بالبطاقات والأزرار
        for (var bi = 0; bi < 45; bi++) await chat(page, 'fan' + bi, 'صقر', bi % 2 ? { winCard: { cardKey: 'rais-blue' } } : null);   // نص الفريق عنده بطاقة فوز (أطول)
        await wait(600);
        await page.click('text=إعدادات المباراة');
        var keys = await page.evaluate(function () { return Array.prototype.map.call(document.querySelectorAll('[data-set]'), function (e) { return e.getAttribute('data-set'); }); });
        assert.deepEqual(keys, ['team1', 'team2', 'target', 'cardSec', 'penalty', 'deck', 'maxPlayers', 'sound']);
        assert.ok(!(await page.isVisible('aside >> text=كلمة الدخول')) && !(await page.isVisible('aside >> text=المسموح لهم')));
        await page.fill('[data-set="team1"] input', 'الصقور الذهبية');
        await page.locator('[data-set="cardSec"] button', { hasText: '20' }).click();
        await page.locator('[data-set="penalty"] button', { hasText: '3' }).click();
        assert.equal(await page.getAttribute('[data-set="cardSec"] button:has-text("20")', 'aria-pressed'), 'true');
        await page.click('[data-set="sound"] button');
        assert.equal(await page.getAttribute('[data-set="sound"] button', 'aria-checked'), 'false');
        var saved = await page.evaluate(function () { return JSON.parse(localStorage.getItem('ak-setup')); });
        assert.equal(saved.team1, 'الصقور الذهبية'); assert.equal(saved.cardSec, '20'); assert.equal(saved.penalty, '3'); assert.equal(saved.sound, false);
        assert.equal(saved.keyword1, 'صقر', 'keywords stay as they were');
        await page.screenshot({ path: path.join(OUT, '9-settings.png') });
        await page.click('text=إنهاء المباراة وإعلان المتقدم');
        await page.waitForSelector('text=فاز بالمباراة');
        assert.ok(await page.isVisible('text=الصقور الذهبية'));
        await wait(4500);
        await page.screenshot({ path: path.join(OUT, '10-win-big-team.png') });
        var fit = await page.evaluate(function () {
            var H = innerHeight, W = innerWidth, out = [];
            document.querySelectorAll('[data-win-btns] button, [data-win-cards] > *').forEach(function (e) { var r = e.getBoundingClientRect(); if (r.bottom > H + 1 || r.top < 0 || r.left < 0 || r.right > W + 1) out.push(e.textContent.slice(0, 20) + ' ' + Math.round(r.top) + '-' + Math.round(r.bottom)); }); var pl = document.querySelector('[data-win-pill]'), pr = pl.getBoundingClientRect(), hit = document.elementFromPoint(pr.left + pr.width / 2, pr.top + pr.height / 2); if (!hit || !pl.contains(hit) && hit !== pl) out.push('pill covered ' + Math.round(pr.top));
            return { off: out, cards: document.querySelectorAll('[data-win-cards] > *').length };
        });
        assert.deepEqual(fit.off, [], 'winner screen fits the window: ' + fit.off.join(' | '));
        assert.ok(fit.cards >= 40, 'big team shows its cards (' + fit.cards + ')');
        // شاشة بنسبة ثانية (4:3) والبطاقات تعيد تقيس نفسها
        await page.setViewportSize({ width: 1024, height: 768 });
        await wait(900);
        await page.screenshot({ path: path.join(OUT, '10b-win-4x3.png') });
        fit = await page.evaluate(function () {
            var H = innerHeight, W = innerWidth, out = [];
            document.querySelectorAll('[data-win-btns] button, [data-win-cards] > *').forEach(function (e) { var r = e.getBoundingClientRect(); if (r.bottom > H + 1 || r.top < 0 || r.left < 0 || r.right > W + 1) out.push(e.textContent.slice(0, 20) + ' ' + Math.round(r.top) + '-' + Math.round(r.bottom)); }); var pl = document.querySelector('[data-win-pill]'), pr = pl.getBoundingClientRect(), hit = document.elementFromPoint(pr.left + pr.width / 2, pr.top + pr.height / 2); if (!hit || !pl.contains(hit) && hit !== pl) out.push('pill covered ' + Math.round(pr.top));
            return { off: out, wc: document.querySelectorAll('[data-win-cards] .agp-wc, [data-win-cards] [class*="win-card"]').length };
        });
        assert.deepEqual(fit.off, [], 'winner screen fits a 4:3 window: ' + fit.off.join(' | '));
        await page.setViewportSize({ width: 1366, height: 768 });
        assert.deepEqual(errors, [], errors.join('\n'));
        await page.click('text=خروج لمكتبة الألعاب');
        await page.waitForURL(/games\.html/);
        console.log('akfash e2e: OK — screenshots in ' + OUT);
    } catch (e) {
        if (lastPage) await lastPage.screenshot({ path: path.join(OUT, 'failure.png') }).catch(function () {});
        throw e;
    } finally {
        await browser.close();
        server.close();
    }
})().catch(function (e) { console.error('akfash e2e FAILED:', e && e.stack || e); console.error(errors.join('\n')); process.exit(1); });

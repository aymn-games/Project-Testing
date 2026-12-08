/**
 * «أكفش» — اختبار شامل بالمتصفح (Playwright): مضيف على شاشة كمبيوتر + لاعبين على جوالات
 * (iPhone/Android) وعلى كمبيوتر، مباراة كاملة من الدخول برقم الغرفة لين شاشة النتائج.
 *
 * يتأكد من: الدخول والانتظار، ظهور الكرتين كاملين داخل الشاشة (جوال وكمبيوتر)، عدم تداخل الرموز
 * وخروجها من الكرت بالقياس الفعلي بالصفحة، الإجابة الصح والغلط والعقوبة، الكشف بعد الجولة،
 * شاشة النتائج، وعدم وجود أخطاء بالـ Console. ويحفظ لقطات الشاشة.
 *
 * التشغيل: node tools/akfash/e2e.js [مجلد اللقطات]
 * (يشغّل tools/akfash/dev-server.js على المنفذ 8787 بنفسه)
 */
'use strict';
var path = require('path');
var assert = require('assert');
var chromium, devices;
try { var pw = require('playwright'); chromium = pw.chromium; devices = pw.devices; } catch (e) { console.error('playwright غير مثبّت'); process.exit(2); }
var Dev = require('./dev-server');

var OUT = process.argv[2] || path.join(require('os').tmpdir(), 'akfash-e2e');
require('fs').mkdirSync(OUT, { recursive: true });
var BASE = 'http://localhost:8787/games/akfash/';
var errors = [];

function watch(page, who) {
    page.on('console', function (m) { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::|fonts\.g|jsdelivr/.test(m.text())) errors.push(who + ': ' + m.text()); });
    page.on('pageerror', function (e) { errors.push(who + ' pageerror: ' + e.message); });
}
async function block(ctx) {
    // حارس الاشتراك يحتاج حساب ستريمر — بالتجربة المحلية نتخطاه
    await ctx.route(/game-access-guard\.js|agp-live-presence\.js|agp-stream-overlay\.js/, function (r) { return r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }); });
    // بيئة بدون إنترنت: مكتبة الباركود من نسخة محلية لو متوفرة (QR_LIB=مسار qrcode.js)
    if (process.env.QR_LIB) await ctx.route(/qrcode-generator.*qrcode\.min\.js/, function (r) { return r.fulfill({ status: 200, contentType: 'text/javascript', path: process.env.QR_LIB }); });
}

/** فحص التوزيع من الصفحة نفسها: كل رمز داخل وجه الكرت، وبدون تداخل */
async function checkLayout(page, sel) {
    return page.evaluate(function (sel) {
        var out = [];
        document.querySelectorAll(sel).forEach(function (card) {
            var face = card.querySelector('.akc-face'); if (!face || card.classList.contains('back')) return;
            var R = face.clientWidth / 2, items = [];
            face.querySelectorAll('.aks').forEach(function (b) {
                var w = b.offsetWidth, cx = b.offsetLeft, cy = b.offsetTop;   // left/top = المركز (translate -50%)
                items.push({ id: b.dataset.id, x: cx - R, y: cy - R, r: w / 2 * 0.89, w: w });
            });
            if (items.length !== 8) out.push(sel + ': ' + items.length + ' symbols');
            items.forEach(function (a, i) {
                if (Math.hypot(a.x, a.y) + a.r > R + 0.5) out.push('symbol ' + a.id + ' outside card');
                if (a.w < R * 2 * 0.15) out.push('symbol ' + a.id + ' too small: ' + a.w.toFixed(1) + 'px');
                for (var j = i + 1; j < items.length; j++) { var b = items[j]; if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r - 0.5) out.push('overlap ' + a.id + '/' + b.id); }
            });
            var rc = card.getBoundingClientRect();
            if (rc.top < -1 || rc.left < -1 || rc.bottom > innerHeight + 1 || rc.right > innerWidth + 1) out.push(sel + ' card not fully visible ' + JSON.stringify([rc.left, rc.top, rc.right, rc.bottom, innerWidth, innerHeight]));
        });
        return out;
    }, sel);
}
/** يلقى رقم الرمز المشترك من الصفحة (للتجربة الآلية بس) */
async function common(page) {
    return page.evaluate(function () {
        var a = Array.prototype.map.call(document.querySelectorAll('#cCard .aks'), function (b) { return b.dataset.id; });
        var b = Array.prototype.map.call(document.querySelectorAll('#mCard .aks'), function (x) { return x.dataset.id; });
        var c = a.filter(function (x) { return b.indexOf(x) >= 0; });
        return { common: c, wrong: b.filter(function (x) { return c.indexOf(x) < 0; })[0] };
    });
}
async function waitPlay(page) { await page.waitForFunction(function () { var c = document.querySelector('#cCard'); return c && !c.classList.contains('back') && c.querySelectorAll('.aks').length === 8; }, null, { timeout: 15000 }); }

(async function main() {
    var server = await Dev.start(8787);
    var browser = await chromium.launch();
    try {
        // ---------------- المضيف (كمبيوتر)
        var hostCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
        await block(hostCtx);
        var host = await hostCtx.newPage(); watch(host, 'host');
        await host.goto(BASE + 'index.html');
        await host.waitForSelector('.set-sec');
        await host.evaluate(function () { localStorage.setItem('ak-setup', JSON.stringify({ rounds: 3, roundSec: 15, penaltySec: 1, maxPlayers: 20 })); });
        await host.reload(); await host.waitForSelector('.set-sec');
        await host.screenshot({ path: path.join(OUT, '01-host-settings.png') });
        await host.click('#goBtn');
        await host.waitForURL(/game\.html/);
        await host.waitForFunction(function () { return /^\d{4}$/.test(document.getElementById('codeBig').textContent); });
        var code = await host.textContent('#codeBig');
        assert.ok(/^18\d\d$/.test(code), 'room code in akfash range: ' + code);

        // ---------------- اللاعبين: جوالين + كمبيوتر
        var players = [];
        var specs = [['سارة', devices['iPhone 13']], ['خالد', devices['Pixel 7']], ['نورة', { viewport: { width: 1280, height: 800 } }]];
        for (var i = 0; i < specs.length; i++) {
            var ctx = await browser.newContext(specs[i][1]);
            await block(ctx);
            var pg = await ctx.newPage(); watch(pg, specs[i][0]);
            await pg.goto(BASE + 'join.html?room=' + code);
            await pg.fill('#nameIn', specs[i][0]);
            await pg.click('#joinBtn');
            await pg.waitForSelector('#scrWait.on');
            players.push(pg);
        }
        // رقم غلط
        var badCtx = await browser.newContext(devices['iPhone 13']), bad = await badCtx.newPage(); watch(bad, 'bad');
        await bad.goto(BASE + 'join.html'); await bad.fill('#codeIn', '9999'); await bad.fill('#nameIn', 'x'); await bad.click('#joinBtn');
        await bad.waitForFunction(function () { return /غير موجودة/.test(document.getElementById('joinErr').textContent); });
        await badCtx.close();

        await host.waitForFunction(function () { return document.querySelectorAll('.pc').length === 3; });
        await host.screenshot({ path: path.join(OUT, '02-host-lobby.png') });
        await players[0].screenshot({ path: path.join(OUT, '03-phone-wait.png') });
        await host.click('#startBtn');

        for (var round = 1; round <= 3; round++) {
            await Promise.all(players.map(waitPlay));
            await host.waitForSelector('#centerCard:not(.back) .aks');
            await players[0].waitForTimeout(500);
            var lay = [].concat(await checkLayout(host, '#centerCard'));
            for (var k = 0; k < players.length; k++) lay = lay.concat(await checkLayout(players[k], '#cCard'), await checkLayout(players[k], '#mCard'));
            assert.deepEqual(lay, [], 'layout round ' + round);
            // كل لاعب عنده رمز مشترك واحد بالضبط بين كرته والمركزي
            for (var q = 0; q < players.length; q++) { var cm = await common(players[q]); assert.equal(cm.common.length, 1, 'one common symbol'); }
            if (round === 1) {
                await host.screenshot({ path: path.join(OUT, '04-host-play.png') });
                await players[0].screenshot({ path: path.join(OUT, '05-phone-play.png') });
                await players[2].screenshot({ path: path.join(OUT, '06-desktop-player-play.png') });
                // إجابة غلط ← علامة وعقوبة
                var c1 = await common(players[1]);
                await players[1].click('#mCard .aks[data-id="' + c1.wrong + '"]');
                await players[1].waitForSelector('#mCard .aks.miss');
                await players[1].waitForSelector('#mMsg.on');
                await players[1].screenshot({ path: path.join(OUT, '07-phone-wrong-penalty.png') });
            }
            var winner = players[round === 2 ? 2 : 0], cw = await common(winner);
            await winner.click('#mCard .aks[data-id="' + cw.common[0] + '"]');
            await Promise.all(players.map(function (p) { return p.waitForSelector('#cCard.revealed .aks.hit'); }));
            await host.waitForSelector('#banner.on');
            if (round === 1) {
                await host.screenshot({ path: path.join(OUT, '08-host-reveal.png') });
                await players[0].screenshot({ path: path.join(OUT, '09-phone-reveal-winner.png') });
                await players[1].screenshot({ path: path.join(OUT, '10-phone-reveal-other.png') });
                var txt = await players[1].textContent('#line');
                assert.ok(/رمزك/.test(txt), 'reveal shows symbol name');
            }
            // التالي بسرعة
            await host.evaluate(function () { document.getElementById('mSkip').click(); });
        }
        await host.waitForSelector('#overOv.on', { timeout: 15000 });
        await players[0].waitForSelector('#scrEnd.on');
        await host.waitForTimeout(1200);
        await host.screenshot({ path: path.join(OUT, '11-host-results.png') });
        await players[0].screenshot({ path: path.join(OUT, '12-phone-results.png') });
        var title = await host.textContent('#overBox h2');
        assert.ok(/سارة/.test(title), 'winner is سارة: ' + title);
        assert.ok(/أسرع لاعب/.test(await host.textContent('#overBox')));

        // مباراة ثانية ثم رجوع للوبي
        await host.click('#again');
        await Promise.all(players.map(waitPlay));
        await host.evaluate(function () { document.getElementById('mLobby').click(); }).catch(function () { });
        assert.deepEqual(errors, [], 'console errors');
        console.log('akfash e2e: OK — screenshots in ' + OUT);
    } finally {
        await browser.close(); server.close();
        setTimeout(function () { process.exit(process.exitCode || 0); }, 100);
    }
})().catch(function (e) { console.error('akfash e2e FAILED:', e && e.stack || e); console.error(errors.join('\n')); process.exit(1); });

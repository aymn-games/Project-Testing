/**
 * «أكفش» — خادم تجربة محلي (بدون قاعدة بيانات): يخدم ملفات الموقع ويوصّل '/ws/akfash'
 * بنفس خادم اللعبة الحقيقي (backend/akfash/akfash-server.js).
 *
 * التشغيل: node tools/akfash/dev-server.js   ← http://localhost:8787/games/akfash/index.html
 * (ak-net.js يتصل تلقائياً بـ ws://localhost:8787 لما الصفحة على localhost)
 * ملاحظة: صفحة المضيف فيها حارس الاشتراك (game-access-guard.js) — محلياً بدون حساب بيحوّلك
 * لمكتبة الألعاب؛ أداة الاختبار (e2e.js) تتخطاه. صفحة الجوال (join.html) ما فيها حارس.
 */
'use strict';
var http = require('http'), fs = require('fs'), path = require('path');
var ROOT = path.join(__dirname, '..', '..');
var Akfash = require('../../backend/akfash/akfash-server');
var TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

function start(port) {
    var server = http.createServer(function (req, res) {
        var p = decodeURIComponent((req.url || '/').split('?')[0]);
        if (p.indexOf('/api/') === 0) { res.writeHead(404, { 'content-type': 'application/json' }); return res.end('{"success":false}'); }
        var f = path.normalize(path.join(ROOT, p));
        if (f.indexOf(ROOT) !== 0) { res.writeHead(403); return res.end(); }
        fs.stat(f, function (err, st) {
            if (!err && st.isDirectory()) f = path.join(f, 'index.html');
            fs.readFile(f, function (e2, buf) {
                if (e2) { res.writeHead(404); return res.end('not found'); }
                res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
                res.end(buf);
            });
        });
    });
    server.on('upgrade', function (req, socket) {
        if ((req.url || '').split('?')[0] === '/ws/akfash') Akfash.handleUpgrade(req, socket); else socket.destroy();
    });
    return new Promise(function (resolve) { server.listen(port, function () { resolve(server); }); });
}

if (require.main === module) start(Number(process.env.PORT) || 8787).then(function () { console.log('Akfash dev: http://localhost:' + (Number(process.env.PORT) || 8787) + '/games/akfash/index.html'); });
module.exports = { start: start };

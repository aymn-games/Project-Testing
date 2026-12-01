/**
 * خادم تطوير محلي بسيط لـ CHAOS CONTROL (بدون أي مكتبات).
 * يخدم المستودع كاملاً كملفات ثابتة (اللعبة تحتاج js/ و adapters/ و assets/ من الجذر).
 *
 *   node games/chaos-control/tools/dev-server.js            → http://localhost:5173/games/chaos-control/
 *   CC_NO_GUARD=1 node games/chaos-control/tools/dev-server.js
 *       يستبدل auth/game-access-guard.js بملف فاضي محلياً فقط — للتجربة بدون حساب ستريمر.
 *       (الحارس الحقيقي يبقى كما هو بالإنتاج؛ هذا الخيار ما يغيّر أي ملف بالمستودع.)
 */
'use strict';
var http = require('http'), fs = require('fs'), path = require('path');
var ROOT = path.resolve(__dirname, '../../..');
var PORT = Number(process.env.PORT) || 5173;
var NO_GUARD = process.env.CC_NO_GUARD === '1';
var TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.vrm': 'model/gltf-binary', '.glb': 'model/gltf-binary', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
http.createServer(function (req, res) {
    var url = decodeURIComponent((req.url || '/').split('?')[0]);
    if (NO_GUARD && url === '/auth/game-access-guard.js') { res.writeHead(200, { 'Content-Type': TYPES['.js'] }); return res.end('/* dev: guard disabled locally (CC_NO_GUARD=1) */'); }
    if (url === '/') { res.writeHead(302, { Location: '/games/chaos-control/' }); return res.end(); }
    var file = path.join(ROOT, url);
    if (file.indexOf(ROOT) !== 0) { res.writeHead(403); return res.end(); }
    fs.stat(file, function (err, st) {
        if (!err && st.isDirectory()) file = path.join(file, 'index.html');
        fs.readFile(file, function (e, buf) {
            if (e) { res.writeHead(404); return res.end('not found'); }
            res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
            res.end(buf);
        });
    });
}).listen(PORT, function () { console.log('CHAOS CONTROL dev server → http://localhost:' + PORT + '/games/chaos-control/' + (NO_GUARD ? '  (guard disabled locally)' : '')); });

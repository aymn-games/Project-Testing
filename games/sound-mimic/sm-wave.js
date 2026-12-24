/**
 * «قلّدها» — شكل المقطع الصوتي وقت تشغيل الصوت الأصلي (شاشة البث والجوال): أعمدة مستويات الصوت مثل التسجيلات.
 * الأعمدة من الصوت الحقيقي نفسه (AudioBuffer)، ولين يتحمّل تطلع من env اللي يجي من الخادم.
 *
 * SMWave.mount(el, { style, dur, env, load, pos, bars }) — يرسم لحاله لين ينشال el من الصفحة
 *   style: 'note' مقطع صوتي | 'tape' شريط تسجيل يمشي | 'meter' عدّاد مستويات
 *   dur: ثواني، load(): Promise<AudioBuffer>، pos(): تقدّم الصوت 0..1 (سالب = ما بدأ)، bars(n): مستويات الترددات الحين 0..1
 */
(function () {
    'use strict';
    var GOLD = '#ffd257', DEEP = '#f59e0b', DIM = 'rgba(255,255,255,.3)', RED = '#ff4d5e';
    var clamp = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };

    /** n مستوى 0..1 من عينات الصوت: قوة كل جزء، والأعلى = 1 */
    function peaks(buf, n) {
        var d = buf.getChannelData(0), o = [], mx = 0.0001, step = d.length / n;
        for (var i = 0; i < n; i++) { var a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step)), e = 0; for (var j = a; j < b; j++) e += d[j] * d[j]; e = Math.sqrt(e / (b - a)); o.push(e); mx = Math.max(mx, e); }
        return o.map(function (v) { return Math.pow(v / mx, 0.75); });
    }
    function fromEnv(env, n) { return Array.from({ length: n }, function (_, i) { var x = i / n * (env.length - 1), a = Math.floor(x), v = env[a] + ((env[a + 1] || 0) - env[a]) * (x - a); return v / 100 * (0.72 + 0.28 * Math.abs(Math.sin(i * 2.4))); }); }
    function pill(g, x, cy, w, h) { h = Math.max(w, h); g.beginPath(); if (g.roundRect) g.roundRect(x, cy - h / 2, w, h, w / 2); else g.rect(x, cy - h / 2, w, h); g.fill(); }
    function clock(s) { return '0:' + ('0' + Math.max(0, Math.floor(s + 0.001))).slice(-2); }

    var DRAW = {
        // مقطع صوتي: كل الأعمدة ظاهرة، وتتلوّن ذهبي مع التقدّم، والعمود اللي عليه الدور يكبر
        note: function (g, w, h, o, s) {
            var n = Math.max(24, Math.min(90, Math.floor(w / 9))), P = s.get(n), st = w / n, bw = st * 0.58, at = o.p * n, a = g.createLinearGradient(0, 0, 0, h);
            a.addColorStop(0, '#fff0b3'); a.addColorStop(0.5, GOLD); a.addColorStop(1, DEEP);
            for (var i = 0; i < n; i++) { var near = o.on ? Math.max(0, 1 - Math.abs(i + 0.5 - at) / 2.5) : 0; g.fillStyle = i < at ? a : DIM; pill(g, i * st + (st - bw) / 2, h / 2, bw, (0.07 + P[i] * 0.75 + near * 0.16) * h); }
        },
        // شريط تسجيل: الخط ثابت بالنص والموجة تمشي من تحته
        tape: function (g, w, h, o, s) {
            var st = Math.max(7, w / 90), n = Math.max(30, Math.round(s.dur * 26)), P = s.get(n), at = o.p * n, bw = st * 0.55, mid = w / 2;
            g.fillStyle = 'rgba(255,255,255,.16)'; for (var x = mid - at * st, k = Math.ceil(-x / st), e = Math.floor((w - x) / st); k <= e; k++) if (k < 0 || k >= n) pill(g, x + k * st, h / 2, bw, bw);
            for (var i = 0; i < n; i++) { var X = mid + (i - at) * st; if (X < -st || X > w + st) continue; g.fillStyle = i < at ? GOLD : DIM; g.globalAlpha = Math.min(1, Math.min(X, w - X) / 60 + 0.05); pill(g, X, h / 2, bw, (0.05 + P[i] * 0.85) * h); } g.globalAlpha = 1;
            g.fillStyle = RED; g.fillRect(mid - 1.5, 6, 3, h - 12); g.beginPath(); g.arc(mid, 7, 7, 0, 7); g.arc(mid, h - 7, 7, 0, 7); g.fill();
        },
        // عدّاد مستويات: أعمدة لمبات أخضر ثم أصفر ثم أحمر، وفوق كل عمود علامة أعلى مستوى وصله
        meter: function (g, w, h, o, s) {
            var n = Math.max(14, Math.min(32, Math.floor(w / 24))), R = Math.max(8, Math.min(12, Math.floor(h / 13))), B = o.on ? o.bars(n) : [], l = o.on ? s.get(60)[Math.min(59, Math.floor(o.p * 60))] : 0, cw = w / n, ch = h / R, now = o.t;
            s.v = s.v && s.v.length === n ? s.v : new Array(n).fill(0); s.k = s.k && s.k.length === n ? s.k : new Array(n).fill(0);
            for (var i = 0; i < n; i++) {
                var v = clamp(B.length ? B[i] * 1.1 : l * (0.72 + 0.28 * Math.sin(now * 9 + i * 1.7) * Math.cos(now * 5 + i))); s.v[i] += (v - s.v[i]) * (v > s.v[i] ? 0.6 : 0.16); s.k[i] = Math.max(s.v[i], s.k[i] - 0.009);
                var lit = Math.round(s.v[i] * R), top = Math.round(s.k[i] * R);
                for (var r = 0; r < R; r++) { var on = r < lit, q = r / R; g.fillStyle = on || (r === top - 1 && top > 0) ? (q > 0.78 ? RED : q > 0.52 ? GOLD : '#4ade80') : 'rgba(255,255,255,.1)'; g.beginPath(); if (g.roundRect) g.roundRect(i * cw + cw * 0.12, h - (r + 1) * ch + ch * 0.14, cw * 0.76, ch * 0.72, 3); else g.rect(i * cw + cw * 0.12, h - (r + 1) * ch + ch * 0.14, cw * 0.76, ch * 0.72); g.fill(); }
            }
        }
    };

    function mount(el, o) {
        el.classList.add('smw'); el.setAttribute('aria-hidden', 'true');
        el.innerHTML = '<span class="smw-ic"><svg viewBox="0 0 24 24" width="55%"><path fill="currentColor" d="M3 9v6h4l5 5V4L7 9H3z"/><path class="w1" d="M15.5 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path class="w2" d="M18.3 5.7a9 9 0 0 1 0 12.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span><canvas></canvas><b class="smw-t"></b>';
        var c = el.querySelector('canvas'), g = c.getContext('2d'), tm = el.querySelector('.smw-t'), buf = null, memo = {};
        var s = { dur: o.dur, get: function (n) { return memo[n] || (memo[n] = buf ? peaks(buf, n) : fromEnv(o.env, n)); } };
        if (o.load) o.load().then(function (b) { buf = b; memo = {}; }).catch(function () { });
        (function frame(ts) {
            if (!el.isConnected) return; requestAnimationFrame(frame);
            var w = c.clientWidth, h = c.clientHeight, r = Math.min(2, window.devicePixelRatio || 1), W = Math.round(w * r), H = Math.round(h * r); if (!w || !h) return;
            if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
            var raw = o.pos(), p = clamp(raw), on = raw >= 0 && raw < 1; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
            DRAW[o.style || 'note'](g, w, h, { p: p, on: on, t: (ts || 0) / 1000, bars: o.bars || function () { return []; } }, s);
            el.classList.toggle('on', on); var t = clock(p >= 1 ? Math.ceil(o.dur) : p * o.dur) + ' / ' + clock(Math.ceil(o.dur)); if (tm.textContent !== t) tm.textContent = t;
        })(0);
    }
    var css = document.createElement('style');
    css.textContent = '.smw{display:flex;align-items:center;gap:clamp(10px,1.4vw,22px);direction:ltr;width:100%}.smw canvas{flex:1;min-width:0;width:0;height:var(--smw-h,clamp(84px,14vh,150px));display:block}' +
        '.smw-ic{flex:none;display:grid;place-items:center;width:clamp(46px,4.6vw,76px);aspect-ratio:1;border-radius:50%;color:#2a1206;background:linear-gradient(180deg,#fde68a,#f59e0b);box-shadow:0 8px 22px rgba(245,158,11,.35)}.smw-ic path[class]{opacity:.25}.smw.on .smw-ic path[class]{animation:smwP .7s ease-in-out infinite alternate}.smw.on .smw-ic .w2{animation-delay:.2s!important}@keyframes smwP{from{opacity:.2}to{opacity:1}}' +
        '.smw-t{flex:none;min-width:5.6em;text-align:center;color:#fde68a;font:700 clamp(15px,1.35vw,22px)/1 "IBM Plex Sans Arabic",sans-serif;font-variant-numeric:tabular-nums}@media(prefers-reduced-motion:reduce){.smw.on .smw-ic path[class]{animation:none;opacity:1}}';
    document.head.appendChild(css);
    window.SMWave = { mount: mount };
})();

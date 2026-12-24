/**
 * «قلّدها» — موجة الصوت (شاشة البث والجوال): الصوت الأصلي، وتقليد اللاعب وقت دوره.
 * الأعمدة من الصوت الحقيقي نفسه (AudioBuffer)، ولين يتحمّل تطلع من env اللي يجي من الخادم.
 *
 * SMWave.mount(el, { style, dur, env, load, pos }) — يرسم لحاله لين ينشال el من الصفحة
 *   style: 'studio' لوحة برنامج صوتيات | 'mini' نفسها صغيرة لتقليد اللاعب
 *   dur: ثواني، load(): Promise<AudioBuffer>، pos(): تقدّم الصوت 0..1 (سالب = ما بدأ)
 */
(function () {
    'use strict';
    var clamp = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };

    /** n مستوى 0..1 من عينات الصوت: قوة كل جزء، والأعلى = 1 */
    function peaks(buf, n) {
        var d = buf.getChannelData(0), o = [], mx = 0.0001, step = d.length / n;
        for (var i = 0; i < n; i++) { var a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step)), e = 0; for (var j = a; j < b; j++) e += d[j] * d[j]; e = Math.sqrt(e / (b - a)); o.push(e); mx = Math.max(mx, e); }
        return o.map(function (v) { return Math.pow(v / mx, 0.75); });
    }
    function fromEnv(env, n) { return Array.from({ length: n }, function (_, i) { var x = i / n * (env.length - 1), a = Math.floor(x), v = env[a] + ((env[a + 1] || 0) - env[a]) * (x - a); return v / 100 * (0.72 + 0.28 * Math.abs(Math.sin(i * 2.4))); }); }

    /** نفس الأعمدة بس مليانة: الموجة تمتد من a لـ b بالعرض، بثلاث طبقات: أزرق ثم سماوي ثم أبيض */
    function studio(g, w, h, o, s, small) {
        var a = small ? 0 : w * 0.13, W = w - a * 2, st = 3, n = Math.max(40, Math.floor(W / st)), P = s.get(n), x = a + o.p * W, i;
        g.fillStyle = 'rgba(255,150,170,.55)'; g.fillRect(0, h / 2 - 1, w, 2);
        if (!small) { g.fillStyle = 'rgba(120,130,190,.2)'; g.fillRect(a, 0, W, h); }
        [['#2f56d6', 0.96, 1], ['#7ecbff', 0.68, 0.9], ['#ffffff', 0.36, 0.8]].forEach(function (L, k) {
            g.fillStyle = L[0];
            for (i = 0; i < n; i++) { var v = Math.pow(P[i], L[2]) * (1 - 0.16 * Math.abs(Math.sin(i * (1.9 + k)))) * (1 + (o.on && Math.abs(a + i * st - x) < 26 ? 0.14 : 0)), y = Math.max(2, Math.min(1, v) * L[1] * h * 0.94); g.globalAlpha = a + i * st <= x || o.p <= 0 ? 1 : 0.72; g.fillRect(a + i * W / n, (h - y) / 2, W / n + 0.5, y); }
        });
        g.globalAlpha = 1; if (o.p > 0 || o.on) { var t = small ? 5 : 11; g.fillStyle = '#e0202e'; g.fillRect(Math.min(w - t, Math.max(0, x - t / 2)), 0, t, h); }
    }
    var DRAW = {
        // لوحة برنامج صوتيات: خلفية سودا بإطار سماوي وخط أحمر يمشي على الموجة (المستخدم باللعبة)
        studio: function (g, w, h, o, s) { studio(g, w, h, o, s); },
        mini: function (g, w, h, o, s) { studio(g, w, h, o, s, true); }
    };

    function mount(el, o) {
        el.classList.add('smw'); el.setAttribute('aria-hidden', 'true');
        el.innerHTML = '<canvas></canvas>'; el.classList.add('smw-' + (o.style || 'studio'));
        var c = el.querySelector('canvas'), g = c.getContext('2d'), buf = null, memo = {};
        var s = { dur: o.dur, get: function (n) { return memo[n] || (memo[n] = buf ? peaks(buf, n) : fromEnv(o.env, n)); } };
        function got(b) { if (b) { buf = b; memo = {}; } }
        if (o.load) o.load().then(got).catch(function () { });
        (function frame() {
            if (!el.isConnected) return; requestAnimationFrame(frame);
            var w = c.clientWidth, h = c.clientHeight, r = Math.min(2, window.devicePixelRatio || 1), W = Math.round(w * r), H = Math.round(h * r); if (!w || !h) return;
            if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
            var raw = o.pos(), p = clamp(raw), on = raw >= 0 && raw < 1; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
            DRAW[o.style || 'studio'](g, w, h, { p: p, on: on }, s);
            el.classList.toggle('on', on);
        })();
    }
    var css = document.createElement('style');
    css.textContent = '.smw{direction:ltr;overflow:hidden;box-sizing:border-box;background:#0b0a16;height:var(--smw-h,clamp(110px,24vh,230px))}.smw canvas{display:block;width:100%;height:100%}' +
        '.smw-studio{border:clamp(3px,.35vw,6px) solid #55c8e6;border-radius:clamp(22px,2.4vw,40px);box-shadow:0 14px 40px rgba(0,0,0,.45)}.smw-mini{border:3px solid #55c8e6;border-radius:16px}' +
        '.smp{display:grid;place-items:center;overflow:hidden;width:var(--smp,clamp(110px,25vh,250px));aspect-ratio:1.12;margin:0 auto;border-radius:44%;background:radial-gradient(circle at 50% 30%,#ffd257,#ff8a1f 70%,#e8590c);font-size:calc(var(--smp,clamp(110px,25vh,250px))*.56);line-height:1;box-shadow:0 12px 30px rgba(0,0,0,.4)}.smp img{width:100%;height:100%;object-fit:cover;display:block}';
    document.head.appendChild(css);
    /** صورة فوق الصوت: لقطة من الفيديو المرفوع، وإلا الإيموجي. apiUrl من SMNet */
    var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
    function pic(s, apiUrl) { return '<div class="smp" data-e="' + esc(s.emoji) + '">' + (s.img ? '<img alt="" src="' + esc(apiUrl('/api/sound-mimic/image?id=' + encodeURIComponent(s.id) + '&v=' + s.img)) + '" onerror="this.parentNode.textContent=this.parentNode.dataset.e">' : esc(s.emoji)) + '</div>'; }
    window.SMWave = { mount: mount, pic: pic };
})();

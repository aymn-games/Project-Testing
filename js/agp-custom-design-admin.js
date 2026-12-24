/**
 * لوحة الأدمن: طلبات التصميم الخاص (admin-custom-designs.html). القائمة بالأقرب للتأخير،
 * والطلب بمراحله ومحادثته، والأسعار، وربط تيليجرام. ?id=<رقم> يفتح الطلب (رابط التنبيه).
 */
(function () {
  'use strict';
  var A = window.AGPAuth, C = window.AGPCustomDesign, el = C.el;
  var root = document.getElementById('cd-admin'), view = 'open', data = null, busy = false, HOUR = 3600000;
  var KINDS = [['frame', 'إطار'], ['elim', 'بطاقة إقصاء'], ['win', 'بطاقة فوز']], PEOPLE = [[1, 'شخص واحد'], [3, '3 أشخاص'], [5, '5 أشخاص'], [10, '10 أشخاص']];
  var ERR = {
    wrong_status: 'تغيّرت حالة الطلب، افتحه من جديد.', designs_mismatch: 'اختر تصميم منشور لكل قطعة.', invalid_price: 'السعر لازم من 1 إلى 10000، أو اتركه فاضي.', invalid_days: 'الأيام من 1 إلى 30.',
    invalid_revisions: 'التعديلات من 0 إلى 10.', empty_message: 'اكتب الرسالة أول.', closed: 'الطلب مقفول.', not_found: 'الطلب غير موجود.',
    telegram_not_configured: 'أضف TELEGRAM_BOT_TOKEN في Render أول.', telegram_failed: 'تيليجرام رفض الربط. تأكد من رمز البوت في Render.', forbidden: 'الصفحة للأدمن بس.', unauthorized: 'سجّل دخولك بحساب الأدمن.'
  };
  function api(path, body) { return A.request('/api/admin/custom-designs' + path, body ? { method: 'POST', body: body } : {}); }
  function toast(t, bad) {
    var x = el('div', { 'class': 'ad-toast' + (bad ? ' bad' : ''), role: 'status', text: t });
    document.body.append(x); setTimeout(function () { x.remove(); }, 3500);
  }
  function err(r) { toast(ERR[r && r.error] || 'صار خطأ، حاول مرة ثانية.', true); }
  function btn(t, cls, fn) { return el('button', { type: 'button', 'class': 'btn ' + (cls || ''), text: t, onclick: fn }); }
  function act(b, path, body, ok) {
    if (busy) return; busy = true; b.disabled = true;
    api(path, typeof body === 'function' ? body() : body).then(function (r) { busy = false; b.disabled = false; if (r && r.success) ok(r); else err(r); }, function () { busy = false; b.disabled = false; toast('تعذّر الاتصال.', true); });
  }
  function paint() { root.replaceChildren.apply(root, [].slice.call(arguments).filter(Boolean)); window.scrollTo(0, 0); }

  /** «باقي يومين و3 ساعات» / «متأخر 5 ساعات» */
  function left(r) {
    var ms = r.dueAt - Date.now(), h = Math.floor(Math.abs(ms) / HOUR), d = Math.floor(h / 24); h = h % 24;
    var D = d === 0 ? '' : d === 1 ? 'يوم' : d === 2 ? 'يومين' : d + (d > 10 ? ' يوم' : ' أيام');
    var H = h === 0 ? (d ? '' : 'أقل من ساعة') : h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : h + (h > 10 ? ' ساعة' : ' ساعات');
    return { text: (ms < 0 ? 'متأخر ' : 'باقي ') + [D, H].filter(Boolean).join(' و'), cls: ms < 0 ? 'late' : ms < 24 * HOUR ? 'soon' : '' };
  }
  function active(r) { return r.status === 'new' || r.status === 'working'; }
  function tag(r) { return el('span', { 'class': 'cd-tag is-' + r.status, text: C.STATUS[r.status] }); }

  function list() {
    history.replaceState(null, '', location.pathname + keepEmbed());
    return api('?view=' + view).then(function (r) {
      if (!r.success) { paint(el('p', { text: ERR[r.error] || 'تعذّر التحميل.' })); return; }
      data = r;
      paint(el('header', { 'class': 'ad-top' }, el('h1', { text: 'طلبات التصميم' }), btn('الأسعار والتنبيهات', '', settings)),
        !r.telegram.linked ? el('div', { 'class': 'ad-warn' }, el('span', { text: 'تنبيهات تيليجرام مو مربوطة، فما راح يوصلك تنبيه بالطلبات الجديدة.' }), btn('اربط تيليجرام', 'primary', settings)) : null,
        el('div', { 'class': 'tabs' }, [['open', 'المفتوحة'], ['done', 'المنتهية']].map(function (t) { return el('button', { type: 'button', 'class': view === t[0] ? 'on' : '', 'aria-pressed': String(view === t[0]), text: t[1], onclick: function () { view = t[0]; list(); } }); })),
        r.requests.length ? el('ul', { 'class': 'ad-list' }, r.requests.map(function (x) {
          var l = left(x);
          return el('li', {}, el('button', { type: 'button', onclick: function () { open(x.id); } },
            el('span', { 'class': 'ad-main' }, el('b', { text: x.title + ' · ' + x.id }), el('small', { text: x.user ? x.user.username : 'حساب محذوف' })),
            x.unread ? el('span', { 'class': 'ad-new', text: x.unread === 1 ? 'رسالة جديدة' : x.unread + ' رسائل جديدة' }) : null,
            active(x) ? el('span', { 'class': 'ad-left ' + l.cls, text: l.text }) : null, tag(x)));
        })) : el('p', { 'class': 'ad-empty', text: view === 'open' ? 'ما فيه طلبات مفتوحة.' : 'ما فيه طلبات منتهية.' }));
    }, function () { paint(el('p', { text: 'تعذّر الاتصال، حدّث الصفحة.' })); });
  }
  function keepEmbed() { return /[?&]embed=1/.test(location.search) ? '?embed=1' : ''; }

  function open(id) {
    return api('/item?id=' + encodeURIComponent(id)).then(function (r) { if (r.success) show(r.request); else { err(r); list(); } }, function () { toast('تعذّر الاتصال.', true); });
  }

  function show(r) {
    history.replaceState(null, '', location.pathname + (keepEmbed() ? '?embed=1&' : '?') + 'id=' + r.id);
    var again = function (x) { show(x.request); }, l = left(r), acts = el('div', { 'class': 'btns' }), b;
    var add = function (text, cls, path, ask) { var x = btn(text, cls, function () { if (!ask || window.confirm(ask)) act(x, path, { id: r.id }, again); }); acts.append(x); };
    if (r.status === 'new' && !r.acked) add('استلمت', 'primary', '/ack');
    if (r.status === 'new') add('ابدأ التصميم', r.acked ? 'primary' : '', '/start');
    if (r.status === 'cancel_requested') { add('رجّعت المبلغ، ألغِ الطلب', 'primary', '/cancelled', 'رجّعت المبلغ من لوحة زيرو؟ بيوصل العميل إيميل إن مبلغه رجع.'); add('كمّل الطلب', '', '/keep'); }
    else if (active(r) || r.status === 'review') add('إلغاء بعد إرجاع المبلغ', 'danger', '/cancelled', 'رجّعت المبلغ من لوحة زيرو؟ بيوصل العميل إيميل إن مبلغه رجع.');
    var row = function (k, v) { return v ? [el('dt', { text: k }), el('dd', { text: v })] : []; };
    var u = r.user;
    var info = el('section', { 'class': 'card' }, el('h2', { text: 'الطلب' }), el('dl', { 'class': 'cd-info' },
      row('العميل', u ? u.username + (u.customId ? ' · آيدي ' + u.customId : '') : 'حساب محذوف')
        .concat(row('تيك توك', '\u200e@' + r.tiktok), row('عدد الأشخاص', r.people ? 'العميل + ' + r.people + (r.gifts.length ? ' (انستخدم ' + r.gifts.filter(function (g) { return g.used; }).length + ' من ' + r.gifts.length + ' أكواد)' : '') : 'العميل لحاله'), row('الاسم على التصميم', r.name), row('الألوان', r.colors), row('الفكرة', r.idea), row('المدفوع', r.paid + ' ر.س · رقم الدفع ' + r.orderId), row('التعديلات', r.revisions + ' من ' + r.revisionsMax))), C.itemFiles(r.items));
    var chat = null, isOpen = active(r) || r.status === 'review' || r.status === 'cancel_requested';
    if (isOpen || r.messages.length) {
      var i = el('textarea', { rows: 2, maxlength: 2000, 'aria-label': 'رسالتك للعميل', placeholder: 'اكتب للعميل' });
      b = btn('أرسل', 'primary', function () { act(b, '/message', { id: r.id, body: i.value }, again); });
      chat = el('section', { 'class': 'card' }, el('h2', { text: 'المحادثة' }), r.messages.length ? C.messages(r.messages, 'admin') : null, isOpen ? el('div', { 'class': 'ad-write' }, i, b) : null);
    }
    paint(el('header', { 'class': 'ad-top' }, el('div', {}, el('h1', { text: r.title + ' · طلب ' + r.id }), active(r) ? el('p', { 'class': 'ad-left ' + l.cls, text: l.text + ' (قبل ' + C.date(r.dueAt, true) + ')' }) : null), tag(r), btn('كل الطلبات', '', list)),
      acts.children.length ? acts : null,
      active(r) || r.status === 'review' ? deliver(r, again) : r.status === 'delivered' ? el('section', { 'class': 'card' }, el('h2', { text: 'التصميم' }), C.preview(r.preview, who(r))) : null,
      info, chat);
  }
  function who(r) { return { name: r.name || (r.user && r.user.username) || 'العميل', avatarUrl: 'assets/store/try-avatar-boy.webp' }; }

  /** يختار من التصاميم المنشورة تصميم لكل قطعة، ويشوفها، ويرسلها للعميل. */
  function deliver(r, again) {
    var box = el('section', { 'class': 'card' }, el('h2', { text: r.status === 'review' ? 'المعاينة عند العميل' : 'أرسل المعاينة' }), el('p', { 'class': 'hint', text: 'جاري تحميل تصاميمك…' }));
    A.request('/api/admin/designs').then(function (d) {
      var pick = {}, prev = el('div'), all = (d && d.designs || []).filter(function (x) { return x.status === 'approved'; }).sort(function (a, b) { return b.id - a.id; });
      r.preview.forEach(function (p) { pick[p.kind] = p.id; });
      function draw() {
        var list = r.needs.map(function (k) { return all.filter(function (x) { return x.id === pick[k]; })[0]; }).filter(Boolean);
        prev.replaceChildren(C.preview(list.map(function (x) { return { kind: x.kind, ref: x.kind === 'frame' ? x.imageUrl : x.cardKey, tpl: x.template }; }), who(r)));
        send.disabled = list.length !== r.needs.length;
      }
      var send = btn(r.status === 'review' ? 'أرسل معاينة جديدة' : 'أرسل المعاينة للعميل', 'primary', function () { act(send, '/preview', { id: r.id, designIds: r.needs.map(function (k) { return pick[k]; }) }, function (x) { toast('وصلت المعاينة للعميل'); again(x); }); });
      var rows = r.needs.map(function (k) {
        var s = el('select', { id: 'pk-' + k, onchange: function () { pick[k] = Number(s.value); draw(); } }, el('option', { value: '', text: 'اختر التصميم' }),
          all.filter(function (x) { return x.kind === k; }).map(function (x) { return el('option', { value: x.id, text: x.nameAr + ' (' + x.id + ')', selected: pick[k] === x.id }); }));
        return el('div', { 'class': 'row' }, el('label', { 'class': 'lbl', 'for': 'pk-' + k, text: C.KIND[k] }), s);
      });
      box.lastChild.replaceWith(el('p', { 'class': 'hint' }, 'ارفع التصميم من ', el('a', { href: 'admin-designs.html', target: '_blank', rel: 'noopener', text: 'رفع التصاميم' }), '، وارجع اختره هنا. ينضاف لحساب العميل لما يعتمده.'));
      box.append.apply(box, rows.concat(prev, el('div', { 'class': 'btns' }, send)));
      draw();
    }, function () { box.lastChild.textContent = 'تعذّر تحميل التصاميم، حدّث الصفحة.'; });
    return box;
  }

  function settings() {
    var s = data.settings, t = data.telegram, inp = {};
    var num = function (key, label, val, hint) {
      inp[key] = el('input', { type: 'text', inputmode: 'decimal', id: 'st-' + key, dir: 'ltr', placeholder: hint || '' });
      inp[key].value = val == null ? '' : val;
      return el('div', { 'class': 'row' }, el('label', { 'class': 'lbl', 'for': 'st-' + key, text: label }), inp[key]);
    };
    var n = function (v) { return v.trim().replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 1632; }).replace(/[٫,]/, '.'); };
    var sv = btn('احفظ', 'primary', function () {
      act(sv, '/settings', function () { return { prices: KINDS.reduce(function (o, k) { o[k[0]] = n(inp[k[0]].value); return o; }, {}), people: PEOPLE.reduce(function (o, k) { o[k[0]] = n(inp['p' + k[0]].value); return o; }, {}), days: n(inp.days.value), revisions: n(inp.revisions.value) }; }, function (r) { data.settings = r.settings; toast('انحفظ'); });
    });
    var tg = el('section', { 'class': 'card' }, el('h2', { text: 'تنبيهات تيليجرام' }));
    if (t.linked) { var un = btn('فك الربط', 'danger', function () { if (window.confirm('تفك الربط؟ ما راح يوصلك تنبيه.')) act(un, '/telegram-unlink', {}, function () { list().then(settings); }); }); tg.append(el('p', { text: 'مربوط ✅ الطلب الجديد يتكرر تنبيهه كل ساعة لين تضغط «استلمت».' }), el('div', { 'class': 'btns' }, un)); }
    else if (!t.configured) tg.append(el('ol', { 'class': 'ad-steps' }, ['افتح تيليجرام وابحث عن BotFather@ وأرسل له ‎/newbot واختر اسم.', 'انسخ رمز البوت اللي يعطيك.', 'افتح Render وأضف متغير باسم TELEGRAM_BOT_TOKEN والصق الرمز فيه.', 'ارجع لهذي الصفحة وحدّثها، بيطلع لك زر الربط.'].map(function (x) { return el('li', { text: x }); })));
    else {
      var ln = btn('جهّز رابط الربط', 'primary', function () { act(ln, '/telegram-link', {}, function (r) {
        ln.replaceWith(el('a', { 'class': 'btn primary', href: r.url, target: '_blank', rel: 'noopener noreferrer', text: 'افتح البوت واضغط Start' }), btn('ربطته، حدّث', '', function () { list().then(settings); }));
      }); });
      tg.append(el('p', { text: 'اضغط الزر، وافتح البوت، واضغط Start. الرابط صالح 15 دقيقة.' }), el('div', { 'class': 'btns' }, ln));
    }
    paint(el('header', { 'class': 'ad-top' }, el('h1', { text: 'الأسعار والتنبيهات' }), btn('كل الطلبات', '', list)),
      el('section', { 'class': 'card' }, el('h2', { text: 'الأسعار بالريال' }), el('p', { 'class': 'hint', text: 'الخيار اللي تترك سعره فاضي ما ينعرض للعملاء.' }), KINDS.map(function (k) { return num(k[0], k[1], s.prices[k[0]], 'فاضي = مخفي'); }), el('h2', { text: 'زيادة السعر لو بيعطيه لغيره' }), PEOPLE.map(function (k) { return num('p' + k[0], k[1], s.people[k[0]], 'فاضي = مخفي'); }), el('h2', { text: 'التجهيز' }),
        num('days', 'أقصى مدة للتجهيز (أيام)', s.days), num('revisions', 'التعديلات المجانية', s.revisions), el('div', { 'class': 'btns' }, sv)), tg);
  }

  var id = new URLSearchParams(location.search).get('id');
  list().then(function () { if (id && data) open(id); });
})();

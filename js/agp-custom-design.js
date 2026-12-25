/**
 * صفحة «تصميم خاص» (custom-design.html): النموذج، الدفع (js/agp-direct-pay.js)، ومتابعة
 * الطلب ومعاينته واعتماده. الخادم: backend/custom-designs/custom-designs-service.js.
 * ?id=<رقم> يفتح الطلب مباشرة (روابط الإيميلات).
 */
(function () {
  'use strict';
  var A = window.AGPAuth, DP = window.AGPDirectPay, C = window.AGPCustomDesign, el = C.el;
  var root = document.getElementById('cd-root');
  var MAX_FILES = 4, IMG = /\.(png|jpe?g|webp|gif)$/i, SND = /\.(mp3|wav|ogg|m4a|webm)$/i;
  var data = null, form = null, who = { name: 'اسمك هنا', avatarUrl: 'assets/store/try-avatar-boy.webp' }, busy = false;
  var ERR = {
    kind_unavailable: 'فيه خيار ما عاد متاح، حدّث الصفحة واختر من جديد.', invalid_people: 'عدد الأشخاص غير صحيح.', no_items: 'اختر عنصر واحد على الأقل.', invalid_tiktok: 'اكتب حسابك بالتيك توك بالإنجليزي، مثل ‎@username.',
    payment_open_edit: 'فتحت صفحة دفع لهذا الطلب، فما تتغير العناصر ولا عدد الأشخاص. سو طلب جديد بالخيارات اللي تبيها.', idea_too_short: 'اكتب فكرتك بتفصيل أكثر (10 أحرف على الأقل).', invalid_files: 'فيه مرفق ما انقبل، احذفه وارفعه من جديد.',
    too_many_drafts: 'عندك 5 طلبات ما اندفعت. ادفع واحد منها أو احذفه.', payment_open: 'فتحت صفحة دفع لهذا الطلب خلال آخر 24 ساعة، فما ينحذف الحين.', already_started: 'بدأنا التصميم، فما يقدر ينلغي من هنا. اكتب لنا بالمحادثة.',
    no_revisions_left: 'خلصت تعديلاتك المجانية. اكتب لنا بالمحادثة.', note_too_short: 'اكتب وش تبي نعدّل.', empty_message: 'اكتب رسالتك أول.', rate_limited: 'محاولات كثيرة، انتظر شوي.',
    wrong_status: 'تغيّرت حالة الطلب، حدّث الصفحة.', delivery_failed: 'تعذّر إضافة التصميم لحسابك. وصلنا تنبيه وبنحلها.', closed: 'الطلب مقفول.', unauthorized: 'سجّل دخولك أول.',
    file_type_not_allowed: 'نوع الملف غير مدعوم.', file_too_large: 'الملف كبير. الصورة لين 10 ميجا والصوت لين 8 ميجا.', uploads_not_configured: 'رفع الملفات غير متاح حالياً.'
  };
  function err(r) { return ERR[r && r.error] || 'صار خطأ، حاول مرة ثانية.'; }
  function toast(t) { if (window.AGPSite) window.AGPSite.toast(t); }
  function api(path, body) { return A.request('/api/custom-designs' + path, body ? { method: 'POST', body: body } : {}); }
  function signedIn() { return Boolean(A.getToken()); }
  function login() { if (window.AGPSite) window.AGPSite.openAuth(); else location.href = 'login.html'; }
  function money(n) { return n.toFixed(2) + ' ر.س'; }
  function daysTxt(n) { return n === 1 ? 'خلال يوم من الدفع' : 'من 1 إلى ' + n + (n > 10 ? ' يوم' : ' أيام') + ' من الدفع'; }
  function revTxt(n) { return n === 0 ? 'بدون تعديلات مجانية' : n === 1 ? 'تعديل واحد مجاني' : n === 2 ? 'تعديلين مجاناً' : n + ' تعديلات مجاناً'; }
  function paint() { root.replaceChildren.apply(root, [].slice.call(arguments).filter(Boolean)); }
  function btn(text, cls, fn) { return el('button', { type: 'button', 'class': 'btn ' + cls, text: text, onclick: fn }); }
  /** ضغطة وحدة بكل مرة؛ fn ترجع Promise فيها رد الخادم. */
  function act(b, fn, ok) {
    if (busy) return;
    busy = true; b.disabled = true;
    fn().then(function (r) { busy = false; b.disabled = false; if (r && r.success) ok(r); else toast(err(r)); }, function () { busy = false; b.disabled = false; toast('تعذّر الاتصال، حاول مرة ثانية.'); });
  }

  /* ---------- المرفقات ---------- */

  function picker(list, sound, changed) {
    var out = el('div', { 'class': 'cd-up' }), msg = el('p', { 'class': 'cd-err', role: 'alert' });
    var input = el('input', { type: 'file', multiple: true, accept: 'image/png,image/jpeg,image/webp,image/gif' + (sound ? ',audio/*' : ''), 'class': 'cd-file', onchange: pick });
    function draw() {
      var full = list.length >= MAX_FILES;
      input.disabled = full;
      out.replaceChildren.apply(out, [el('label', { 'class': 'btn btn-secondary' + (full ? ' is-off' : '') }, input, el('span', { text: out.dataset.busy ? 'جاري الرفع…' : sound ? 'أرفق صور أو صوت' : 'أرفق صور' })),
        C.files(list, function (i) { list.splice(i, 1); draw(); }), msg].filter(Boolean));
      if (changed) changed(Boolean(out.dataset.busy));
    }
    function pick() {
      var chosen = [].slice.call(input.files, 0, MAX_FILES - list.length); input.value = ''; msg.textContent = '';
      if (!chosen.length || out.dataset.busy) return;
      if (!signedIn()) { login(); return; }
      out.dataset.busy = '1'; draw();
      chosen.reduce(function (p, f) { return p.then(function () { return upload(f); }).then(function (x) { list.push(x); draw(); }, function (e) { msg.textContent = f.name + ': ' + (ERR[e.message] || 'تعذّر الرفع، حاول مرة ثانية.'); }); }, Promise.resolve())
        .then(function () { delete out.dataset.busy; draw(); });
    }
    function upload(f) {
      var type = IMG.test(f.name) ? 'image' : SND.test(f.name) && sound ? 'audio' : null;
      if (!type) return Promise.reject(new Error('file_type_not_allowed'));
      return api('/upload-signature', { type: type, fileName: f.name, fileSize: f.size }).then(function (s) {
        if (!s.success) throw new Error(s.error);
        var d = new FormData(); d.append('file', f); d.append('api_key', s.apiKey); d.append('signature', s.signature);
        Object.keys(s.params).forEach(function (k) { d.append(k, s.params[k]); });
        return fetch(s.uploadUrl, { method: 'POST', body: d }).then(function (r) { return r.json(); });
      }).then(function (r) { if (!r.secure_url) throw new Error('upload'); return { url: r.secure_url, type: type, name: f.name }; });
    }
    draw();
    return out;
  }

  /* ---------- القائمة والنموذج ---------- */

  function load() {
    return api('').then(function (r) { if (!r.success) throw new Error(r.error); data = r; });
  }

  function home() {
    history.replaceState(null, '', location.pathname);
    paint(requestsBox(), formBox());
  }

  function requestsBox() {
    if (!data.requests.length) return null;
    return el('section', { 'class': 'cd-box' }, el('h2', { text: 'طلباتي' }), el('ul', { 'class': 'cd-list' }, data.requests.map(function (r) {
      return el('li', {}, el('button', { type: 'button', onclick: function () { openRequest(r.id); } },
        el('span', {}, el('b', { text: r.title }), el('small', { text: 'طلب ' + r.id + ' · ' + C.date(r.createdAt) })),
        r.unread ? el('i', { 'class': 'cd-dot', title: 'جديد' }) : null, statusTag(r.status)));
    })));
  }
  function hasSound(r) { return r.items.some(function (i) { return i.kind !== 'frame'; }); }
  function statusTag(s) { return el('span', { 'class': 'cd-tag is-' + s, text: s === 'review' ? 'بانتظار رأيك' : s === 'new' ? 'وصلنا طلبك' : C.STATUS[s] }); }

  var UP = { frame: 'صور للإطار (اختياري)', elim: 'صور وصوت لبطاقة الإقصاء (اختياري)', win: 'صور وصوت لبطاقة الفوز (اختياري)' };

  function formBox(edit) {
    form = edit ? { id: edit.id, items: edit.items.map(function (i) { return { kind: i.kind, files: i.files.slice() }; }), people: edit.people, tiktok: edit.tiktok, name: edit.name, colors: edit.colors, idea: edit.idea }
      : form && !form.id ? form : { items: [], people: 0, tiktok: tiktokOf(), name: '', colors: '', idea: '' };
    if (!data.kinds.length) return el('section', { 'class': 'cd-box' }, el('p', { text: 'التصاميم الخاصة مو متاحة حالياً.' }));
    // سعر انشال من اللوحة بعد ما انحفظ الطلب
    form.items = form.items.filter(function (i) { return data.kinds.some(function (k) { return k.key === i.kind; }); });
    if (!data.person) form.people = 0;
    var go = btn(edit ? 'احفظ التعديل' : 'التالي: راجع وادفع', 'btn-primary btn-lg', submit), msg = el('p', { 'class': 'cd-err', role: 'alert' });
    var total = el('b'), uploading = {};
    function has(k) { return form.items.filter(function (i) { return i.kind === k; })[0]; }
    function sum() {
      var n = data.kinds.reduce(function (a, k) { return a + (has(k.key) ? k.price : 0); }, 0) + form.people * (data.person || 0);
      total.textContent = form.items.length ? money(n) : 'اختر عنصر';
    }
    function item(k) {
      var up = el('div', { 'class': 'cd-item-up' }), kept = has(k.key) || { kind: k.key, files: [] };
      function draw() {
        up.hidden = !has(k.key);
        up.replaceChildren(el('span', { 'class': 'cd-lbl', text: UP[k.key] }), data.uploads ? picker(kept.files, k.key !== 'frame', function (b) { uploading[k.key] = b; go.disabled = Object.keys(uploading).some(function (x) { return uploading[x]; }); }) : el('p', { 'class': 'cd-hint', text: 'رفع الملفات غير متاح حالياً.' }));
      }
      var box = el('input', { type: 'checkbox', value: k.key, checked: Boolean(has(k.key)), onchange: function () {
        if (box.checked) form.items.push(kept); else form.items.splice(form.items.indexOf(kept), 1);
        up.hidden = !box.checked; sum();
      } });
      draw();
      return el('div', { 'class': 'cd-item' }, el('label', { 'class': 'cd-opt' }, box, el('span', { text: k.name }), el('em', { text: money(k.price) })), up);
    }
    /** عدّاد الأشخاص: ناقص، رقم ينكتب، زايد */
    function counter() {
      var i = el('input', { id: 'cd-people', type: 'text', inputmode: 'numeric', maxlength: 4, 'aria-describedby': 'cd-people-sum' }), info = el('p', { id: 'cd-people-sum', 'class': 'cd-people-sum', 'aria-live': 'polite' });
      var minus = el('button', { type: 'button', 'aria-label': 'نقّص شخص', text: '−', onclick: function () { set(form.people - 1); } }), plus = el('button', { type: 'button', 'aria-label': 'زد شخص', text: '+', onclick: function () { set(form.people + 1); } });
      function set(n, typing) {
        form.people = Math.max(0, Math.min(data.maxPeople, n || 0));
        if (!typing) i.value = form.people;
        minus.disabled = !form.people; plus.disabled = form.people >= data.maxPeople;
        info.textContent = form.people ? form.people + ' × ' + data.person.toFixed(2) + ' = ' + money(form.people * data.person) : 'لي لحالي';
        sum();
      }
      i.addEventListener('input', function () {
        i.value = i.value.replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 1632; }).replace(/\D/g, '');
        set(Number(i.value), i.value === '' || Number(i.value) <= data.maxPeople);
      });
      i.addEventListener('blur', function () { set(form.people); });
      i.addEventListener('focus', function () { i.select(); });
      set(form.people);
      return el('div', { 'class': 'cd-field' }, el('label', { 'for': 'cd-people', text: 'كم شخص غيرك تبي تعطيه التصميم؟' }),
        el('p', { 'class': 'cd-hint', text: 'كل شخص بـ' + money(data.person) + '، ويوصلك له كود استرداد أول ما تعتمد التصميم. العدد ما يتعدل بعد الدفع.' }),
        el('div', { 'class': 'cd-count' }, el('div', { 'class': 'cd-step' }, plus, i, minus), info));
    }
    function field(label, key, hint, area) {
      var id = 'cd-' + key;
      var i = el(area ? 'textarea' : 'input', { id: id, maxlength: area ? 3000 : key === 'colors' ? 120 : 60, rows: area ? 6 : null, placeholder: hint, dir: key === 'tiktok' ? 'auto' : null, autocapitalize: key === 'tiktok' ? 'none' : null, oninput: function () { form[key] = i.value; } });
      i.value = form[key];
      return el('div', { 'class': 'cd-field' }, el('label', { 'for': id, text: label }), i);
    }
    function bad(code, id) { msg.textContent = ERR[code]; var x = document.getElementById(id) || box.querySelector('input'); x.focus(); }
    function submit() {
      msg.textContent = '';
      if (!signedIn()) { login(); return; }
      if (!form.items.length) return bad('no_items');
      if (!/^@?[\w.]{2,24}$/.test(form.tiktok.trim())) return bad('invalid_tiktok', 'cd-tiktok');
      if (form.idea.trim().length < 10) return bad('idea_too_short', 'cd-idea');
      act(go, function () { return api('/save', form); }, function (r) { form = null; load().then(function () { openRequest(r.id); }); });
    }
    var box = el('section', { 'class': 'cd-box' }, el('h2', { text: edit ? 'عدّل طلبك' : 'اطلب تصميمك' }),
      el('fieldset', { 'class': 'cd-set' }, el('legend', { text: 'اختر العناصر' }), el('p', { 'class': 'cd-hint', text: 'تقدر تختار أكثر من عنصر.' }), data.kinds.map(item)),
      data.person ? counter() : null,
      field('حسابك بالتيك توك', 'tiktok', '@username'), field('الاسم اللي على التصميم', 'name', 'مثال: أيمن'), field('الألوان', 'colors', 'مثال: أسود وذهبي'),
      field('فكرتك', 'idea', 'مثال: صقر ذهبي فوق الإطار، وخلفية ليل، والاسم بخط عريض', true),
      el('ul', { 'class': 'cd-terms' }, el('li', { text: 'التجهيز ' + daysTxt(data.days) }), el('li', { text: revTxt(data.revisions) }),
        el('li', { text: 'تقدر تلغي وتسترجع مبلغك قبل ما نبدأ التصميم' }), el('li', { text: 'التصميم لك، وما نبيعه لغيرك' })),
      msg, el('div', { 'class': 'cd-total', 'aria-live': 'polite' }, el('span', { text: 'المجموع' }), total),
      el('div', { 'class': 'cd-acts' }, go, edit ? btn('رجوع', 'btn-ghost', function () { form = null; openRequest(edit.id); }) : null));
    sum();
    return box;
  }
  function tiktokOf() { var u = signedIn() && A.getCachedUser(); return (u && u.tiktok_username) || ''; }

  /* ---------- الطلب ---------- */

  function openRequest(id) {
    if (!signedIn()) { login(); return Promise.resolve(); }
    return api('/item?id=' + encodeURIComponent(id)).then(function (r) {
      if (!r.success) { toast(r.error === 'not_found' ? 'ما لقينا هذا الطلب في حسابك.' : err(r)); home(); return; }
      history.replaceState(null, '', location.pathname + '?id=' + r.request.id);
      show(r.request);
      root.scrollIntoView({ block: 'start' });
    }, function () { toast('تعذّر الاتصال، حاول مرة ثانية.'); });
  }

  var STEPS = [['new', 'وصلنا طلبك'], ['working', 'قيد التصميم'], ['review', 'المعاينة'], ['delivered', 'بحسابك']];

  function show(r) {
    var at = STEPS.map(function (s) { return s[0]; }).indexOf(r.status), done = function (x) { show(x.request); load(); };
    var head = el('div', { 'class': 'cd-head' }, btn('كل الطلبات', 'btn-ghost btn-sm', function () { load().then(home, home); }),
      el('div', {}, el('h2', { text: r.title }), el('small', { text: 'طلب ' + r.id + (r.orderId ? ' · رقم الدفع ' + r.orderId : '') })), statusTag(r.status));
    var steps = at === -1 ? null : el('ol', { 'class': 'cd-steps' }, STEPS.map(function (s, i) { return el('li', { 'class': i < at || r.status === 'delivered' ? 'is-done' : i === at ? 'is-on' : '', 'aria-current': i === at ? 'step' : null, text: s[1] }); }));
    var now = null;
    if (r.status === 'unpaid') {
      var del = btn('احذف الطلب', 'btn-ghost', function () { if (window.confirm('تحذف الطلب؟')) act(del, function () { return api('/delete', { id: r.id }); }, function () { load().then(home); }); });
      var pay = btn(r.price ? 'ادفع ' + money(r.price) : 'غير متاح حالياً', 'btn-primary btn-lg', function () {
        DP.pay('design:' + r.id, r.title, function () { openRequest(r.id); });
      });
      pay.disabled = !r.price;
      now = el('div', { 'class': 'cd-now' }, el('p', { text: 'طلبك محفوظ. راجعه وادفع عشان نبدأ. التجهيز ' + daysTxt(data.days) + '.' }),
        el('div', { 'class': 'cd-acts' }, pay, btn('عدّل', 'btn-secondary', function () { paint(formBox(r)); }), del));
    } else if (r.status === 'new') {
      var cancel = btn('إلغاء واسترجاع المبلغ', 'btn-ghost', function () { if (window.confirm('تلغي الطلب وتسترجع مبلغك؟')) act(cancel, function () { return api('/cancel', { id: r.id }); }, done); });
      now = el('div', { 'class': 'cd-now' }, el('p', { text: 'وصلنا طلبك. التسليم قبل ' + C.date(r.dueAt) + '.' }), el('div', { 'class': 'cd-acts' }, cancel));
    } else if (r.status === 'working') now = el('div', { 'class': 'cd-now' }, el('p', { text: 'نشتغل على تصميمك. المعاينة توصلك قبل ' + C.date(r.dueAt) + '.' }));
    else if (r.status === 'review') now = reviewBox(r, done);
    else if (r.status === 'delivered') now = el('div', { 'class': 'cd-now' }, el('p', { text: 'انضاف التصميم لحسابك. فعّله من ملفك.' }), C.preview(r.preview, who), el('div', { 'class': 'cd-acts' }, el('a', { 'class': 'btn btn-primary', href: 'profile.html', text: 'افتح ملفك' })), r.gifts.length ? codesBox(r) : null);
    else if (r.status === 'cancel_requested') now = el('div', { 'class': 'cd-now' }, el('p', { text: 'وصلنا طلب الإلغاء. نرجّع لك المبلغ ونرسل لك إيميل.' }));
    else now = el('div', { 'class': 'cd-now' }, el('p', { text: 'انلغى الطلب ورجع المبلغ.' }));

    paint(el('section', { 'class': 'cd-box' }, head, steps, now), infoBox(r), r.status === 'unpaid' ? null : chatBox(r, done));
  }

  function reviewBox(r, done) {
    var left = r.revisionsMax - r.revisions, files = [];
    var ok = btn('اعتمد التصميم', 'btn-primary btn-lg', function () { if (window.confirm('تعتمد التصميم؟ بينضاف لحسابك وما نقدر نعدّله بعدها.')) act(ok, function () { return api('/approve', { id: r.id }); }, function (x) { toast('انضاف التصميم لحسابك'); done(x); }); });
    var note = el('textarea', { rows: 3, maxlength: 2000, id: 'cd-note', placeholder: 'مثال: كبّر الاسم وخل الذهبي أفتح' });
    var send = btn('أرسل طلب التعديل', 'btn-primary', function () { act(send, function () { return api('/revise', { id: r.id, body: note.value, files: files }); }, done); });
    var rev = el('div', { 'class': 'cd-rev', hidden: true }, el('label', { 'for': 'cd-note', text: 'وش تبي نعدّل؟' }), note, data.uploads ? picker(files, hasSound(r), function (b) { send.disabled = b; }) : null, send);
    var ask = btn(left > 0 ? 'أبي تعديل (باقي ' + left + ')' : 'خلصت التعديلات المجانية', 'btn-secondary btn-lg', function () { rev.hidden = !rev.hidden; if (!rev.hidden) note.focus(); });
    ask.disabled = left <= 0;
    return el('div', { 'class': 'cd-now' }, el('p', { text: 'تصميمك جاهز. هذا شكله باسمك وصورتك:' }), C.preview(r.preview, who), el('div', { 'class': 'cd-acts' }, ok, ask), rev);
  }

  /** كود استرداد لكل شخص دفع له، يرسله لهم ويستخدمونه من redeem.html */
  function codesBox(r) {
    function copy(b, text) {
      var ok = function () { b.textContent = 'انتسخ'; setTimeout(function () { b.textContent = b.dataset.t; }, 1500); };
      var no = function () { toast('ما قدرنا ننسخه، انسخه من الشاشة.'); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(ok, no); else no();
    }
    function cp(label, text) { var b = btn(label, 'btn-secondary btn-sm', function () { copy(b, text); }); b.dataset.t = label; return b; }
    return el('div', { 'class': 'cd-codes' }, el('h3', { text: r.gifts.length === 1 ? 'كود الاسترداد للشخص الثاني' : 'أكواد الاسترداد للأشخاص' }),
      el('p', { 'class': 'cd-hint', text: 'أرسل لكل شخص كود. يستخدمه من حسابه وينضاف له التصميم. كل كود لشخص واحد.' }),
      el('ul', {}, r.gifts.map(function (g) {
        var off = g.used ? 'انستخدم' : g.cancelled ? 'ملغي' : '';
        return el('li', { 'class': off ? 'is-off' : '' }, el('b', { dir: 'ltr', text: g.code }), off ? el('span', { text: off }) : [cp('انسخ الكود', g.code), cp('انسخ الرابط', 'https://aymngames.online/redeem.html?code=' + g.code)]);
      })));
  }

  function infoBox(r) {
    var row = function (k, v) { return v ? [el('dt', { text: k }), el('dd', { text: v })] : []; };
    return el('section', { 'class': 'cd-box' }, el('h2', { text: 'تفاصيل الطلب' }), el('dl', { 'class': 'cd-info' }, row('حساب التيك توك', '\u200e@' + r.tiktok).concat(row('الاسم على التصميم', r.name), row('الألوان', r.colors), row('الفكرة', r.idea), row('المدفوع', r.paid ? money(r.paid) : ''))), C.itemFiles(r.items));
  }

  function chatBox(r, done) {
    var open = ['new', 'working', 'review', 'cancel_requested'].indexOf(r.status) !== -1, files = [];
    if (!open && !r.messages.length) return null;
    var i = el('textarea', { rows: 2, maxlength: 2000, 'aria-label': 'رسالتك', placeholder: 'اكتب رسالتك' });
    var send = btn('أرسل', 'btn-primary', function () { act(send, function () { return api('/message', { id: r.id, body: i.value, files: files }); }, done); });
    return el('section', { 'class': 'cd-box' }, el('h2', { text: 'المحادثة' }), r.messages.length ? C.messages(r.messages, 'user') : el('p', { 'class': 'cd-hint', text: 'عندك سؤال أو إضافة؟ اكتبها هنا.' }),
      open ? el('div', { 'class': 'cd-write' }, i, data.uploads ? picker(files, hasSound(r), function (b) { send.disabled = b; }) : null, send) : null);
  }

  /* ---------- البداية ---------- */

  function loadMe() {
    var u = signedIn() && A.getCachedUser();
    if (!u) return;
    who = { name: u.tiktok_display_name || u.display_name || u.username || who.name, avatarUrl: u.tiktok_avatar_url || who.avatarUrl };
    // نفس مصدر صورة التجربة بالمتجر (js/agp-frames-store.js)
    if (u.custom_id && A.getUserWeeklyRanks) A.getUserWeeklyRanks(u.custom_id).then(function (x) { if (x && x.avatar) who.avatarUrl = x.avatar; }, function () {});
  }

  DP.ready.then(function (on) {
    if (!on) {
      var a = el('a', { 'class': 'btn btn-primary btn-lg', 'data-salla': 'frame', href: window.AGPSalla.products.frame.url, target: '_blank', rel: 'noopener noreferrer', text: 'اطلب إطارك من متجر سلة' });
      paint(el('section', { 'class': 'cd-box' }, el('h2', { text: 'الطلب من هنا يفتح قريباً' }), el('p', { text: 'حالياً تقدر تطلب إطارك الخاص من متجرنا في سلة.' }), el('div', { 'class': 'cd-acts' }, a)));
      return;
    }
    loadMe();
    return load().then(function () { var id = new URLSearchParams(location.search).get('id'); if (id) return openRequest(id); home(); });
  }).catch(function () { paint(el('section', { 'class': 'cd-box' }, el('p', { text: 'تعذّر تحميل الصفحة، حدّثها وحاول مرة ثانية.' }))); });
})();

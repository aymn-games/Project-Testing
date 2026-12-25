/**
 * ألعاب أيمن — صفحة استرداد كود (redeem.html) بالتصميم الجديد.
 *
 * نفس منطق الاسترداد بصفحة الحساب (js/agp-profile-page.js):
 *  - AGP-XXXX-XXXX ← AGPAuth.redeemFrameCode: إطار أو بطاقة إقصاء/فوز أو باكج،
 *    وكود الاختيار (kind 'choice') يفتح AGPFramePicker ثم redeemChoiceCode.
 *  - SUB-XXXX-XXXX ← AGPAuth.redeemSubscriptionCode بدون mode (الخادم يمدّد
 *    الاشتراك الفعّال أو يبدأ اشتراك جديد). التجديد بدل التمديد من صفحة الحساب.
 *  - PID-XXXX-XXXX ← آيدي مميز (backend/premium-id/premium-id-service.js): الكود
 *    يحدد الفئة (فردي/ثنائي/ثلاثي/رباعي/خماسي)، فتنفتح لوحة بحث داخل نطاق
 *    فئته بس، ثم «خذ الآيدي» مع نافذة تأكيد إن العملية نهائية. أكواد الحساب
 *    المشتراة من المتجر تطلع فوق («أكواد الآيدي حقتك»). الشكل من js/agp-premium-id.js.
 * الزائر تنفتح له نافذة الدخول (AGPSite.openAuth). يعتمد على js/agp-site.js.
 * الرابط ?code=XXXX يعبّي الخانة تلقائياً.
 */
(function () {
  'use strict';
  var A = window.AGPAuth;
  function $(s) { return document.querySelector(s); }
  var rc = $('#rd-code'), rr = $('#rd-result'), go = $('#rd-go'), form = $('#rd-form');
  if (!rc || !form) return;

  var IC = {
    ok: '<svg viewBox="0 0 256 256" fill="currentColor"><path d="M232.49,80.49l-128,128a12,12,0,0,1-17,0l-56-56a12,12,0,1,1,17-17L96,183,215.51,63.51a12,12,0,0,1,17,17Z"/></svg>',
    err: '<svg viewBox="0 0 256 256" fill="currentColor"><path d="M224,128a96,96,0,1,1-96-96A96,96,0,0,1,224,128Z" opacity="0.2"/><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm-8-80V80a8,8,0,0,1,16,0v56a8,8,0,0,1-16,0Zm20,36a12,12,0,1,1-12-12A12,12,0,0,1,140,172Z"/></svg>',
    lock: '<svg viewBox="0 0 256 256" fill="currentColor"><path d="M216,96V208a8,8,0,0,1-8,8H48a8,8,0,0,1-8-8V96a8,8,0,0,1,8-8H208A8,8,0,0,1,216,96Z" opacity="0.2"/><path d="M208,80H176V56a48,48,0,0,0-96,0V80H48A16,16,0,0,0,32,96V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V96A16,16,0,0,0,208,80ZM96,56a32,32,0,0,1,64,0V80H96ZM208,208H48V96H208V208Zm-68-56a12,12,0,1,1-12-12A12,12,0,0,1,140,152Z"/></svg>'
  };

  var REDEEM_ERRORS = {
    invalid_code: 'الكود غير صحيح، تأكد منه وحاول مرة ثانية',
    code_used: 'هذا الكود مستخدم من قبل',
    code_burned: 'هذا الكود ملغي ولا يمكن استخدامه',
    already_owned: 'عندك كل العناصر اللي بهذا الكود من قبل',
    rate_limited: 'محاولات كثيرة، حاول بعد ربع ساعة',
    code_full: 'هذا الكود وصل الحد الأقصى من الاستخدام',
    already_redeemed: 'استخدمت هذا الكود من قبل',
    invalid_frame: 'هذا الإطار مو متاح بهذا الكود، اختر غيره'
  };
  var SUB_ERRORS = {
    invalid_code: 'الكود غير صحيح، تأكد منه',
    code_used: 'هذا الكود مستخدم من قبل',
    code_burned: 'هذا الكود موقوف',
    not_streamer: 'الاشتراك لحسابات الستريمر',
    rate_limited: 'محاولات كثيرة، حاول بعد ربع ساعة'
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function monthsText(n) { return n === 1 ? 'شهر' : n === 2 ? 'شهرين' : n <= 10 ? n + ' أشهر' : n + ' شهر'; }
  function signedIn() { return Boolean(A && A.getToken && A.getToken()); }
  function profileUrl(hash) {
    var u = A && A.getCachedUser ? A.getCachedUser() : null;
    return (u && u.custom_id ? 'profile.html?id=' + encodeURIComponent(u.custom_id) : 'profile.html') + (hash || '');
  }
  function toLatin(v) { return String(v || '').replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); }).replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 1776); }); }
  function fmtCode(v) {
    v = toLatin(v).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11);
    return v.replace(/^(.{3})(.{0,4})?(.{0,4})?$/, function (_, a, b, c) { return a + (b ? '-' + b : '') + (c ? '-' + c : ''); });
  }
  function typeOf(v) { return v.indexOf('SUB') === 0 ? 'sub' : v.indexOf('PID') === 0 ? 'pid' : v.indexOf('AGP') === 0 ? 'agp' : null; }
  function hitType(v) {
    var t = typeOf(v);
    Array.prototype.forEach.call(document.querySelectorAll('.rt'), function (x) {
      x.classList.toggle('hit', t === 'sub' || t === 'pid' ? x.dataset.type === t : t === 'agp' ? x.dataset.type !== 'sub' && x.dataset.type !== 'pid' : false);
    });
  }
  function clear() { rr.className = 'rd-result'; rr.innerHTML = ''; }
  function result(kind, title, sub, btn) {
    rr.className = 'rd-result ' + kind;
    rr.innerHTML = '<span class="ri">' + IC[kind === 'need' ? 'lock' : kind] + '</span><span><b>' + esc(title) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' + (btn || '');
  }
  function busy(on) { go.classList.toggle('loading', on); go.disabled = on; }
  function profileBtn(hash) { return '<a class="btn btn-secondary btn-sm" href="' + profileUrl(hash) + '">ملفي</a>'; }
  function done() { rc.value = ''; hitType(''); }

  rc.addEventListener('input', function () { rc.value = fmtCode(rc.value); rc.classList.remove('bad'); clear(); hitType(rc.value); if (typeOf(rc.value) !== 'pid' || rc.value !== (pid.code || '')) closePid(); });
  var paste = $('#rd-paste');
  if (paste) paste.addEventListener('click', function () {
    function manual() { rc.focus(); if (window.AGPSite) window.AGPSite.toast('اضغط مطوّل على الخانة واختر لصق'); }
    try { navigator.clipboard.readText().then(function (t) { rc.value = fmtCode(t); clear(); hitType(rc.value); rc.focus(); }, manual); } catch (e) { manual(); }
  });

  function redeemAgp(code) {
    busy(true);
    A.redeemFrameCode(code).then(function (r) {
      busy(false);
      if (!(r && r.success)) { rc.classList.add('bad'); result('err', REDEEM_ERRORS[r && r.error] || 'تعذّر الاسترداد، حاول مرة ثانية'); return; }
      if (r.kind === 'choice') {
        result('need', 'اختر إطارك', 'تختار إطار واحد وينضاف مباشرة لمقتنياتك');
        if (!window.AGPFramePicker) return;
        window.AGPFramePicker.open({
          title: 'اختر إطارك',
          subtitle: 'تختار إطار واحد، وينضاف مباشرة لمقتنياتك.',
          choices: r.choices,
          onPick: function (choice, name) {
            return A.redeemChoiceCode(r.code, choice.frameType, choice.frameRef).then(function (x) {
              if (x && x.success) { done(); result('ok', 'تم! انضاف إطار "' + name + '" لمقتنياتك', 'تقدر تختاره من ملفك', profileBtn()); return { ok: true }; }
              return { ok: false, error: REDEEM_ERRORS[x && x.error] || 'تعذّر الاسترداد، حاول مرة ثانية.' };
            });
          }
        });
        return;
      }
      done();
      if (r.kind === 'bundle') {
        var names = function (list) { return (list || []).map(function (i) { return i.displayNameAr; }).filter(Boolean).join('، '); };
        var sub = names(r.granted);
        if (r.alreadyOwned && r.alreadyOwned.length) sub += (sub ? ' — ' : '') + 'كان عندك من قبل: ' + names(r.alreadyOwned);
        result('ok', 'تم! انضاف لك باكج "' + ((r.bundle && r.bundle.name) || '') + '"', sub, profileBtn());
        return;
      }
      if (r.kind === 'entrance') {
        var en = (r.entrance && r.entrance.displayNameAr) || '';
        result('ok', 'تم! انضافت دخولية ' + (en ? '"' + en + '" ' : '') + 'لمقتنياتك', 'فعّلها وعدّل لونها ونصها من ملفك ← المقتنيات ← الدخولية', profileBtn('#entrance'));
        return;
      }
      var isCard = r.kind === 'elim' || r.kind === 'win';
      var name = ((isCard ? r.card : r.frame) || {}).displayNameAr || '';
      result('ok', isCard ? 'تم! انضافت ' + (name ? '"' + name + '"' : 'البطاقة') + ' لمقتنياتك' : 'تم! انضاف إطار ' + (name ? '"' + name + '" ' : '') + 'لمقتنياتك', 'تقدر تختاره من ملفك', profileBtn());
    }).catch(function () { busy(false); result('err', 'تعذّر الاتصال، حاول مرة ثانية'); });
  }

  function redeemSub(code) {
    busy(true);
    A.redeemSubscriptionCode(code, null).then(function (r) {
      busy(false);
      if (r && r.success) {
        done();
        var dur = monthsText(r.months);
        result('ok', (r.mode === 'extend' ? 'تمدّد اشتراكك ' + dur : 'تفعّل اشتراكك (' + dur + ')') + (r.veyro ? ' + فيرو' : ''),
          r.veyro ? 'اشتراك فيرو يتفعّل خلال دقائق بنفس المدة — تفاصيل اشتراكك بصفحة حسابك' : 'تفاصيل اشتراكك بصفحة حسابك', profileBtn('#subscription'));
        if (A.refreshUser) A.refreshUser();
      } else { rc.classList.add('bad'); result('err', SUB_ERRORS[r && r.error] || 'تعذّر التفعيل، حاول مرة ثانية'); }
    }).catch(function () { busy(false); result('err', 'تعذّر الاتصال، حاول مرة ثانية'); });
  }


  /* ================= الآيدي المميز ================= */
  var P = window.AGPPremiumId;
  var PID_ERRORS = {
    invalid_code: 'كود الآيدي غير صحيح، تأكد منه وحاول مرة ثانية',
    code_used: 'هذا الكود مستخدم من قبل',
    code_burned: 'هذا الكود موقوف ولا يمكن استخدامه',
    rate_limited: 'محاولات كثيرة، حاول بعد ربع ساعة',
    invalid_id: 'اكتب أرقام بس',
    leading_zero: 'الآيدي ما يبدأ بصفر',
    wrong_tier: 'هذا الرقم مو من فئة كودك',
    not_available: 'هذا الآيدي مأخوذ، جرّب رقم ثاني',
    confirm_required: 'لازم تأكّد قبل الأخذ'
  };
  var pid = { code: null, tier: null, currentId: null, wanted: null };
  var pp = $('#pid-panel'), pin = $('#pid-in'), pout = $('#pid-out'), pgo = $('#pid-go');
  var modal = $('#pid-modal'), scrim = $('#pid-scrim'), ack = $('#pid-m-ack'), mok = $('#pid-m-ok');
  var pscrim = $('#pid-panel-scrim');
  // مربع البحث نافذة ثابتة: ننقله لـbody عشان ما يتأثر بتأثيرات العناصر اللي فوقه
  if (pp) { if (pscrim) document.body.appendChild(pscrim); document.body.appendChild(pp); }
  var lastFocus = null;

  function tierCls(t) { return 'agp-pid-t' + t; }
  function setTierVars(el, t) {
    [1, 2, 3, 4, 5].forEach(function (n) { el.classList.remove(tierCls(n)); });
    if (t) el.classList.add(tierCls(t));
  }
  function sampleId(t) { return new Array(t + 1).join('7'); }
  function pidBadge(id, opts) { return P ? P.badge(id, opts) : document.createTextNode('#' + id); }
  function pidBusy(on) { pgo.classList.toggle('loading', on); pgo.disabled = on; }

  function closePid() {
    if (!pp || pp.hidden) return;
    pp.hidden = true; pid.code = null; pid.tier = null; pout.className = 'pid-out'; pout.innerHTML = '';
    if (pscrim) pscrim.hidden = true;
    document.removeEventListener('keydown', onPanelKey);
    hitTier(null);
  }
  // مربع البحث نافذة: Esc يقفلها (لو نافذة التأكيد مو مفتوحة فوقها)
  function onPanelKey(e) { if (e.key === 'Escape' && modal && modal.hidden) closePid(); }
  function hitTier(t) {
    Array.prototype.forEach.call(document.querySelectorAll('.pid-tier'), function (x) { x.classList.toggle('hit', Number(x.dataset.tier) === t); });
  }

  function openPid(code) {
    if (!A.premiumIdCheckCode) return;
    busy(true);
    A.premiumIdCheckCode(code).then(function (r) {
      busy(false);
      if (!(r && r.success)) { rc.classList.add('bad'); closePid(); result('err', PID_ERRORS[r && r.error] || 'تعذّر فحص الكود، حاول مرة ثانية'); return; }
      clear();
      var t = r.tier, info = P ? P.info(t.tier) : null;
      pid.code = r.code; pid.tier = t; pid.currentId = r.currentId;
      // متغيرات ألوان الفئة على اللوحة نفسها (pid-a / pid-glow من agp-premium-id.js)
      if (P) P.injectCss();
      setTierVars(pp, t.tier);
      $('#pid-title').textContent = 'آيدي ' + t.name + (info ? ' — ' + info.title : '');
      $('#pid-range').textContent = 'تقدر تختار أي رقم من ' + t.min + ' لين ' + t.max + ' (' + (t.tier === 1 ? 'خانة وحدة' : t.tier === 2 ? 'خانتين' : t.tier + ' خانات') + ')' + (typeof r.freeCount === 'number' ? ' — متوفر ' + r.freeCount + ' رقم' : '');
      var sample = $('#pid-sample'); sample.innerHTML = ''; sample.appendChild(pidBadge(sampleId(t.tier), { large: true, label: true }));
      var now = $('#pid-now'); now.innerHTML = '';
      if (r.currentId) { now.appendChild(document.createTextNode('آيديك الحالي ')); var b = document.createElement('b'); b.textContent = '#' + r.currentId; now.appendChild(b); now.appendChild(document.createTextNode(' — يتغيّر بعد ما تاخذ الجديد')); }
      $('#pid-search').hidden = false; now.hidden = false;
      pin.value = ''; pin.maxLength = t.tier; pin.placeholder = sampleId(t.tier).replace(/7/g, '•');
      pout.className = 'pid-out'; pout.innerHTML = '';
      renderFeatured(r.featured || []);
      pp.hidden = false; hitTier(t.tier);
      if (pscrim) pscrim.hidden = false;
      document.addEventListener('keydown', onPanelKey);
      setTimeout(function () { pin.focus({ preventScroll: true }); }, 60);
    }).catch(function () { busy(false); result('err', 'تعذّر الاتصال، حاول مرة ثانية'); });
  }

  function pidResult(kind, nodes) {
    pout.className = 'pid-out ' + kind; pout.innerHTML = '';
    nodes.forEach(function (n) { if (n) pout.appendChild(n); });
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  // مجموعة أرقام قابلة للضغط (الضغط يبحث عن الرقم ويطلع زر «خذ الآيدي» لو متوفر)
  function sugGroup(title, ids) {
    var g = el('div', 'pid-grp');
    g.appendChild(el('small', 'pid-grp-t', title));
    var sugs = el('div', 'pid-sugs');
    ids.forEach(function (sId) {
      var b = el('button', 'pid-sug'); b.type = 'button'; b.setAttribute('aria-label', 'ابحث عن ' + sId);
      b.appendChild(pidBadge(sId));
      b.addEventListener('click', function () { searchPid(sId); });
      sugs.appendChild(b);
    });
    g.appendChild(sugs);
    return g;
  }
  // أرقام مميزة متوفرة تطلع أول ما ينفتح المربع — يختار منها بدون ما يبحث
  function renderFeatured(ids) {
    var box = $('#pid-feat');
    if (!box) return;
    box.innerHTML = '';
    box.hidden = !ids.length;
    if (ids.length) box.appendChild(sugGroup('أو اختر من الأرقام المميزة المتوفرة الحين:', ids));
  }
  function showFeatured(on) { var box = $('#pid-feat'); if (box && box.firstChild) box.hidden = !on; }

  function searchPid(raw) {
    if (!pid.code) return;
    var v = toLatin(raw).replace(/[^0-9]/g, '');
    pin.value = v;
    var t = pid.tier;
    if (!v) { pidResult('err', [el('b', null, 'اكتب الرقم اللي تبيه')]); pin.focus(); return; }
    if (v.length > 1 && v[0] === '0') { pidResult('err', [el('b', null, PID_ERRORS.leading_zero)]); return; }
    if (v.length !== t.tier) { pidResult('err', [el('b', null, 'كودك فئة ' + t.name + ': الرقم لازم يكون من ' + t.min + ' لين ' + t.max)]); return; }
    pidBusy(true);
    A.premiumIdAvailability(pid.code, v).then(function (r) {
      pidBusy(false);
      if (!(r && r.success)) { pidResult('err', [el('b', null, PID_ERRORS[r && r.error] || 'تعذّر البحث، حاول مرة ثانية')]); return; }
      if (r.available) {
        showFeatured(true);
        pid.wanted = r.id;
        var row = el('div', 'pid-out-row');
        row.appendChild(pidBadge(r.id, { label: true }));
        var txt = el('span'); txt.appendChild(el('b', null, 'متوفر! ')); txt.appendChild(el('small', null, 'الآيدي فاضي وتقدر تاخذه الحين'));
        row.appendChild(txt);
        var take = el('button', 'btn btn-primary btn-sm', 'خذ الآيدي'); take.type = 'button';
        take.addEventListener('click', function () { openConfirm(r.id); });
        row.appendChild(take);
        pidResult('ok', [row]);
        return;
      }
      var head = el('div', 'pid-out-row');
      head.appendChild(el('b', null, '#' + r.id + (r.reason === 'reserved' ? ' محجوز ومو متاح' : ' مأخوذ')));
      var nodes = [head];
      // اقتراحات مقسّمة (مشابهة، قريبة، مميزة) — اضغط على أي رقم وتشوف إنه متوفر مباشرة
      var groups = (r.groups && r.groups.length) ? r.groups
        : (r.suggestions && r.suggestions.length ? [{ title: 'قريبة من رقمك', ids: r.suggestions }] : []);
      if (groups.length) nodes.push(el('small', null, 'هذي أرقام متوفرة بنفس فئتك — اضغط على أي رقم:'));
      groups.forEach(function (g) { nodes.push(sugGroup(g.title, g.ids)); });
      // المميزة صارت ضمن الاقتراحات، فنخفي القائمة اللي تحت عشان ما تتكرر
      showFeatured(!groups.some(function (g) { return g.key === 'special'; }));
      pidResult('err', nodes);
    }).catch(function () { pidBusy(false); pidResult('err', [el('b', null, 'تعذّر الاتصال، حاول مرة ثانية')]); });
  }

  function openConfirm(id) {
    lastFocus = document.activeElement;
    var oldEl = $('#pid-m-old'), newEl = $('#pid-m-new');
    oldEl.textContent = pid.currentId ? '#' + pid.currentId : '';
    oldEl.hidden = !pid.currentId;
    newEl.innerHTML = ''; newEl.appendChild(pidBadge(id, { large: true, label: true }));
    $('#pid-m-oldline').textContent = pid.currentId ? 'آيديك الحالي #' + pid.currentId + ' يتحرر، وممكن غيرك ياخذه.' : 'آيديك الحالي يتحرر، وممكن غيرك ياخذه.';
    ack.checked = false; mok.disabled = true; mok.classList.remove('loading');
    mok.dataset.id = id;
    scrim.hidden = false; modal.hidden = false;
    document.addEventListener('keydown', onModalKey);
    setTimeout(function () { ack.focus(); }, 30);
  }
  function closeConfirm() {
    modal.hidden = true; scrim.hidden = true;
    document.removeEventListener('keydown', onModalKey);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function onModalKey(e) {
    if (e.key === 'Escape' && !mok.classList.contains('loading')) { closeConfirm(); return; }
    if (e.key !== 'Tab') return;
    var f = Array.prototype.filter.call(modal.querySelectorAll('input,button'), function (x) { return !x.disabled; });
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  }

  function claimPid() {
    var id = mok.dataset.id;
    if (!ack.checked || !id || !pid.code) return;
    mok.classList.add('loading'); mok.disabled = true;
    A.premiumIdClaim(pid.code, id).then(function (r) {
      mok.classList.remove('loading');
      if (!(r && r.success)) {
        closeConfirm();
        pidResult('err', [el('b', null, PID_ERRORS[r && r.error] || 'تعذّر أخذ الآيدي، حاول مرة ثانية')]);
        return;
      }
      closeConfirm();
      if (A.refreshUser) A.refreshUser();
      var done = el('div', 'pid-done');
      done.appendChild(pidBadge(r.id, { large: true, label: true }));
      done.appendChild(el('b', null, 'مبروك! صار آيديك #' + r.id));
      done.appendChild(el('small', null, 'يطلع بشكله المميز ببروفايلك من الحين'));
      var a = el('a', 'btn btn-primary btn-sm', 'افتح بروفايلي'); a.href = 'profile.html?id=' + encodeURIComponent(r.id);
      done.appendChild(a);
      $('#pid-search').hidden = true; $('#pid-now').hidden = true;
      pidResult('ok', [done]);
      pid.code = null; rc.value = ''; hitType('');
      loadMyPidCodes();
    }).catch(function () { mok.classList.remove('loading'); mok.disabled = !ack.checked; if (window.AGPSite) window.AGPSite.toast('تعذّر الاتصال، حاول مرة ثانية'); });
  }

  /** أكواد الآيدي اللي اشتراها الحساب من المتجر وما استخدمها. */
  function loadMyPidCodes() {
    var box = $('#pid-mine');
    if (!box || !signedIn() || !A.premiumIdMyCodes) return;
    A.premiumIdMyCodes().then(function (r) {
      var list = (r && r.success && r.codes) || [];
      box.innerHTML = '';
      box.hidden = !list.length;
      if (!list.length) return;
      box.appendChild(el('b', null, 'أكواد الآيدي حقتك'));
      box.appendChild(el('small', null, 'اشتريتها من المتجر وما استخدمتها بعد'));
      list.forEach(function (c) {
        var row = el('div', 'pid-mine-row');
        row.appendChild(pidBadge(sampleId(c.tier.tier), { label: true }));
        var code = el('code', null, c.code); code.dir = 'ltr'; row.appendChild(code);
        var use = el('button', 'btn btn-secondary btn-sm', 'اختر آيديك'); use.type = 'button';
        use.addEventListener('click', function () { rc.value = c.code; rc.classList.remove('bad'); hitType(c.code); openPid(c.code); });
        row.appendChild(use);
        box.appendChild(row);
      });
    }).catch(function () {});
  }

  function renderTiers() {
    var ul = $('#pid-tiers');
    if (!ul || !P) return;
    [1, 2, 3, 4, 5].forEach(function (t) {
      var i = P.info(t);
      var li = el('li', 'pid-tier ' + tierCls(t)); li.dataset.tier = t;
      li.appendChild(pidBadge(sampleId(t)));
      li.appendChild(el('b', null, i.name + ' — ' + i.title));
      li.appendChild(el('small', null, 'من ' + i.min + ' لين ' + i.max));
      ul.appendChild(li);
    });
    P.injectCss();
  }

  if (pp) {
    $('#pid-x').addEventListener('click', closePid);
    if (pscrim) pscrim.addEventListener('click', closePid);
    $('#pid-search').addEventListener('submit', function (e) { e.preventDefault(); searchPid(pin.value); });
    pin.addEventListener('input', function () { pin.value = toLatin(pin.value).replace(/[^0-9]/g, '').slice(0, pid.tier ? pid.tier.tier : 5); if (pout.classList.contains('err')) { pout.className = 'pid-out'; pout.innerHTML = ''; } });
    ack.addEventListener('change', function () { mok.disabled = !ack.checked; });
    mok.addEventListener('click', claimPid);
    $('#pid-m-cancel').addEventListener('click', closeConfirm);
    scrim.addEventListener('click', function () { if (!mok.classList.contains('loading')) closeConfirm(); });
    renderTiers();
    loadMyPidCodes();
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = rc.value;
    if (!/^(AGP|SUB|PID)-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(v)) {
      rc.classList.add('bad'); result('err', 'الكود غير مكتمل', 'الكود يكون بالشكل AGP-XXXX-XXXX أو SUB-XXXX-XXXX أو PID-XXXX-XXXX'); rc.focus(); return;
    }
    if (!signedIn() || !A) {
      result('need', 'سجّل دخولك أول', 'نضيف الكود لحسابك بعد ما تسجّل دخولك', '<button class="btn btn-primary btn-sm" type="button" data-auth-inline>تسجيل الدخول</button>');
      rr.querySelector('[data-auth-inline]').addEventListener('click', function () { if (window.AGPSite) window.AGPSite.openAuth(); else location.href = 'login.html?next=redeem.html'; });
      return;
    }
    if (typeOf(v) === 'sub') redeemSub(v); else if (typeOf(v) === 'pid') openPid(v); else redeemAgp(v);
  });

  try {
    var q = new URLSearchParams(location.search).get('code');
    if (q) {
      rc.value = fmtCode(q); hitType(rc.value);
      // جاي من «اختر رقمك» بعد الشراء: يفتح اختيار الرقم مباشرة
      if (signedIn() && A && /^PID-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(rc.value)) openPid(rc.value);
    }
  } catch (e) {}
})();

/**
 * المشترك بين صفحة العميل (custom-design.html) وصفحة الأدمن (admin-custom-designs.html)
 * لطلبات التصميم الخاص: بناء العناصر، المرفقات، المحادثة، والمعاينة بكود الألعاب نفسه.
 * كل نص يكتبه العميل ينحط بـtextContent.
 */
(function () {
  'use strict';

  /** el('div', {class, text, onclick, ...}, أولاد...) */
  function el(tag, attrs) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) if (arguments[i]) e.append.apply(e, [].concat(arguments[i]).filter(Boolean));
    return e;
  }

  var STATUS = {
    unpaid: 'بانتظار الدفع', 'new': 'جديد', working: 'قيد التصميم', review: 'بانتظار رأي العميل',
    delivered: 'تم التسليم', cancel_requested: 'طلب إلغاء', cancelled: 'ملغي'
  };
  function date(t, time) {
    return new Date(t).toLocaleString('ar-SA-u-ca-gregory-nu-latn', Object.assign({ weekday: 'long', day: 'numeric', month: 'long' }, time ? { hour: 'numeric', minute: '2-digit' } : {}));
  }

  function files(list, onRemove) {
    if (!list || !list.length) return null;
    return el('ul', { 'class': 'cd-files' }, list.map(function (f, i) {
      return el('li', { 'class': 'is-' + f.type },
        f.type === 'image' ? el('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'افتح ' + f.name }, el('img', { src: f.url, alt: f.name, loading: 'lazy' }))
          : el('audio', { src: f.url, controls: true, preload: 'none', 'aria-label': f.name }),
        el('span', { text: f.name }),
        onRemove && el('button', { type: 'button', 'class': 'cd-x', 'aria-label': 'حذف ' + f.name, text: '✕', onclick: function () { onRemove(i); } }));
    }));
  }

  /** مرفقات كل عنصر تحت اسمه */
  function itemFiles(items) {
    return items.filter(function (i) { return i.files.length; }).map(function (i) { return el('div', { 'class': 'cd-att' }, el('h3', { text: 'مرفقات ' + KIND[i.kind] }), files(i.files)); });
  }

  function messages(list, meIs) {
    return el('ol', { 'class': 'cd-msgs' }, list.map(function (m) {
      return el('li', { 'class': m.author === 'system' ? 'is-sys' : m.author === meIs ? 'is-me' : 'is-them' },
        m.body && el('p', { text: m.body }), files(m.files),
        el('time', { text: (m.author === 'system' ? '' : m.author === 'admin' ? 'ألعاب أيمن · ' : meIs === 'admin' ? 'العميل · ' : 'أنت · ') + date(m.at, true) }));
    }));
  }

  var KIND = { frame: 'الإطار', elim: 'بطاقة الإقصاء', win: 'بطاقة الفوز' };

  /** المعاينة بصورة واسم الشخص. sound = زر يشغّل صوت البطاقة لو لها صوت. */
  function preview(list, who) {
    var A = window.AymanGamesPlatform;
    return el('div', { 'class': 'cd-prev' }, list.map(function (p) {
      var u = { id: 'cd-me', name: who.name, avatarUrl: who.avatarUrl }, html, api = null;
      var body = el('div', { 'class': 'cd-prev-b' });
      if (p.kind === 'frame') u.frame = { imageFilename: p.ref, tpl: p.tpl };
      else u[p.kind + 'Card'] = { cardKey: p.ref, tpl: p.tpl };
      function draw() {
        if (p.kind === 'frame') html = A.playerCard.renderHtml(u, { showFrame: true, fullFrame: true, size: window.innerWidth < 600 ? 56 : 84 });
        else if (p.kind === 'elim') html = A.elimCard.renderHtml(u, { id: 'cd-other', name: 'لاعب', avatarUrl: 'assets/store/try-avatar-girl.webp' });
        else html = A.winCard.renderHtml(u, ['+14 نقطة', 'المركز الأول', 'روليت الإقصاء'], { silent: true });
        body.innerHTML = html;
        if (A.playerCard.fitAllNames) requestAnimationFrame(function () { A.playerCard.fitAllNames(body); });
      }
      draw();
      api = p.kind === 'elim' ? A.elimCard : p.kind === 'win' ? A.winCard : null;
      var loud = api && api.hasSound(u);
      return el('section', { 'class': 'cd-prev-i is-' + p.kind },
        el('div', { 'class': 'cd-prev-h' }, el('h3', { text: KIND[p.kind] }),
          el('button', { type: 'button', 'class': 'btn btn-ghost btn-sm', text: loud ? 'شغّل الصوت' : 'أعد الحركة', onclick: function () { draw(); if (loud) api.playSound(u, 1); } })),
        body);
    }));
  }

  window.AGPCustomDesign = { el: el, STATUS: STATUS, KIND: KIND, date: date, files: files, itemFiles: itemFiles, messages: messages, preview: preview };
})();

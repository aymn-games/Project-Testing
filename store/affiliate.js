/**
 * AGP STORE — صفحة أرباح المسوّق (affiliate.html?c=<id>&t=<token>): مبيعات كوده،
 * عمولته، واللي وصله. ما تعرض أي معلومة عن المشترين (backend getAffiliateStats).
 */
(function () {
'use strict';

var S = window.AGPStore;
var h = S.h;
var q = new URLSearchParams(location.search);
var root = document.getElementById('stats-app');

root.replaceChildren(h('div', { 'class': 'st-loading' }, 'جاري التحميل…'));
S.api('/api/store/affiliate?c=' + encodeURIComponent(q.get('c') || '') + '&t=' + encodeURIComponent(q.get('t') || '')).then(function (d) {
    if (!d || !d.success) {
        root.replaceChildren(h('div', { 'class': 'st-error' }, d && d.error === 'forbidden' ? 'الرابط غير صحيح، اطلب رابطك من إدارة المتجر.' : S.errorText(d && d.error)));
        return;
    }
    var link = new URL('frames.html?ref=' + d.code, location.href).href;
    root.replaceChildren(
        h('header', { 'class': 'st-hero' },
            h('h1', null, 'أرباح ' + d.name),
            h('p', null, 'كودك ', h('b', { dir: 'ltr' }, d.code), ' يعطي العميل خصم ' + d.pct + '٪، ولك ' + d.commissionPct + '٪ من المدفوع' + (d.subs ? '' : ' (ما تشمل الاشتراكات)') + '.' + (d.active ? '' : ' الكود موقوف حالياً.')),
            h('button', { type: 'button', 'class': 'btn-soft', onclick: function () {
                navigator.clipboard.writeText(link).then(function () { S.flash('انتسخ الرابط'); }, function () { window.prompt('انسخ الرابط:', link); });
            } }, 'نسخ رابط التسويق')),
        h('div', { 'class': 'kpis' }, [['الطلبات', d.uses, false], ['أرباحك', S.price(d.earned), true], ['وصلك', S.price(d.paid), true], ['باقي لك', S.price(d.due), true]].map(function (k) {
            return h('div', { 'class': 'kpi' }, h('div', { 'class': 'kpi-in' }, h('span', { 'class': 'l' }, k[0]), h('span', { 'class': 'v' }, h('span', null, k[1]), k[2] ? S.riyal() : null)));
        })),
        h('div', { 'class': 'panel' }, h('h3', null, 'آخر المبيعات'),
            d.orders.map(function (o) {
                return h('div', { 'class': 'orow' }, h('span', { 'class': 'dt' }, S.dateShort(o.t, true)), h('span', { 'class': 'nm' }, o.items.join('، ')),
                    h('span', { 'class': 'muted' }, 'المدفوع ' + S.price(o.total)), S.money(S.price(o.commission)));
            }), d.orders.length ? null : h('div', { 'class': 'fhint', style: 'padding:12px 0;' }, 'ما فيه مبيعات بكودك للحين.')),
        d.payouts.length ? h('div', { 'class': 'panel' }, h('h3', null, 'التحويلات اللي وصلتك'), d.payouts.map(function (p) {
            return h('div', { 'class': 'orow' }, h('span', { 'class': 'nm' }, S.dateShort(p.t, true)), S.money(S.price(p.amount)));
        })) : null);
});
})();

/**
 * ألعاب أيمن — روابط الشراء الفوري لباقات الاشتراك في متجر سلة (aymn.store).
 *
 * المكان الوحيد لروابط سلة. كل شراء يسلّم العميل كود SUB-XXXX-XXXX على
 * جواله/إيميله، ويفعّله من قسم «الاشتراك» بصفحة حسابه (ما تغيّر شي هناك).
 *
 * SALLA_CHECKOUT_ENABLED = false يرجّع أزرار الباقات لمنطقها القديم بـ
 * js/agp-pricing.js (رسالة «قريبا» قبل 1 ديسمبر، وبعدها قسم الاشتراك بالحساب).
 */
(function () {
  'use strict';
  window.AGPSalla = {
    SALLA_CHECKOUT_ENABLED: true,
    plans: {
      month: { productId: 707750297, price: '24.99', url: 'https://aymn.store/ar/payment/p707750297' },
      two: { productId: 1354795972, price: '34.99', url: 'https://aymn.store/ar/payment/p1354795972' }
    }
  };
})();

/**
 * منتجات الشراء المباشر: متجر الإطارات (frames.html) وباقات الاشتراك (pricing.html).
 * المفتاح (sku) هو نفسه بـ data-direct بالصفحات. السعر هنا هو اللي ينخصم من
 * العميل، والصفحات تعرضه من هنا. deliveries نفس قيم «التسليم» بـ store-service.js
 * (deliverToCollectibles).
 */

'use strict';

function item(name, price, deliveries, extra) {
    return Object.assign({ name: name, price: price, deliveries: deliveries }, extra);
}

module.exports = {
    'entrance:royal': item('دخولية ملكي', 59.98, ['entrance:royal']),
    'entrance:nitro': item('دخولية نيترو', 59.98, ['entrance:nitro']),
    'entrance:princess': item('دخولية الأميرة', 49.98, ['entrance:princess']),
    'entrance:storm': item('دخولية العاصفة', 59.98, ['entrance:storm']),
    'pid:1': item('آيدي مميز فردي', 69.97, ['premium-id:1']),
    'pid:2': item('آيدي مميز ثنائي', 49.97, ['premium-id:2']),
    'pid:3': item('آيدي مميز ثلاثي', 33.97, ['premium-id:3']),
    'pid:4': item('آيدي مميز رباعي', 23.97, ['premium-id:4']),
    'pid:5': item('آيدي مميز خماسي', 15.97, ['premium-id:5']),
    // frameImage: صورة الإطار اللي ينمنح مع تسليم 'frame'
    'bundle:spider': item('باكج سبايدر المتحرك', 19.96, ['frame', 'elim:spider', 'win:spider'], { frameImage: 'frame-spider-hero.png', frameName: 'إطار سبايدر' }),
    'plan:month': item('اشتراك شهر', 24.99, ['subscription:1']),
    'plan:two': item('اشتراك شهرين', 34.99, ['subscription:2'])
};

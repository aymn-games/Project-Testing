/**
 * المنتجات الثابتة بمتجر الإطارات (frames.html) وباقات الاشتراك (pricing.html).
 * المفتاح (sku) هو نفسه بالصفحات. كل منتج هنا ينضاف مرة وحدة لجدول store_products
 * (store-service.js)، وبعدها الاسم والسعر والعروض من لوحة الأدمن. price هنا سعر البداية بس.
 * deliveries: وش ينضاف لحساب المشتري (نفس قيم «التسليم» بـ store-service.js).
 */

'use strict';

function item(category, name, price, imageUrl, deliveries, extra) {
    return Object.assign({ category: category, name: name, price: price, imageUrl: imageUrl, deliveries: deliveries }, extra);
}
function entrance(key, name, price) { return item('الدخوليات', name, price, 'assets/entrances/' + key + '/poster.webp', ['entrance:' + key]); }
function premiumId(tier, name, price) { return item('الآيدي المميز', name, price, 'assets/store/premium-id-' + tier + '.webp', ['premium-id:' + tier]); }

module.exports = {
    'entrance:royal': entrance('royal', 'دخولية ملكي', 59.98),
    'entrance:nitro': entrance('nitro', 'دخولية نيترو', 59.98),
    'entrance:princess': entrance('princess', 'دخولية الأميرة', 49.98),
    'entrance:storm': entrance('storm', 'دخولية العاصفة', 59.98),
    'pid:1': premiumId(1, 'آيدي مميز فردي', 69.97),
    'pid:2': premiumId(2, 'آيدي مميز ثنائي', 49.97),
    'pid:3': premiumId(3, 'آيدي مميز ثلاثي', 33.97),
    'pid:4': premiumId(4, 'آيدي مميز رباعي', 23.97),
    'pid:5': premiumId(5, 'آيدي مميز خماسي', 15.97),
    // frameImage: صورة الإطار اللي ينمنح مع تسليم 'frame'
    'bundle:spider': item('باكجات جاهزة', 'باكج سبايدر المتحرك', 19.96, 'assets/store/spider-bundle.webp', ['frame', 'elim:spider', 'win:spider'], { frameImage: 'frame-spider-hero.png', frameName: 'إطار سبايدر' }),
    'plan:month': item('باقات الاشتراك', 'اشتراك شهر', 24.99, '', ['subscription:1']),
    'plan:two': item('باقات الاشتراك', 'اشتراك شهرين', 34.99, '', ['subscription:2'])
};

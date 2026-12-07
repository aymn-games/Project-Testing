/**
 * حقيقية ولا ذكاء؟ — بنك الأسئلة.
 *
 * كل سؤال: صورتين بحجم 600×600 (A و B) — وحدة منهم الصح.
 *  - text:   نص السؤال اللي يطلع فوق بخط عريض.
 *  - a / b:  مسار الصورة (يفضّل داخل games/real-or-ai/images/).
 *  - answer: 'A' أو 'B' — الصورة اللي تطابق السؤال.
 *  - labels: ختم كل صورة عند كشف الإجابة ('real' حقيقية / 'ai' ذكاء اصطناعي).
 *
 * ⚠️ الصور الحالية صور تجريبية (picsum) لمعاينة الشكل فقط — تُستبدل بصور
 * حقيقية وصور مولّدة بالذكاء الاصطناعي قبل الإطلاق.
 */
(function () {
    'use strict';
    var P = function (seed) { return 'https://picsum.photos/seed/' + seed + '/600/600'; };
    window.ROA_QUESTIONS = [
        { text: 'أي صورة حقيقية؟',                 a: P('roa-cat'),    b: P('roa-cat2'),   answer: 'A', labels: { A: 'real', B: 'ai' } },
        { text: 'أي صورة مولّدة بالذكاء الاصطناعي؟', a: P('roa-city'),   b: P('roa-city2'),  answer: 'B', labels: { A: 'real', B: 'ai' } },
        { text: 'أي صورة حقيقية؟',                 a: P('roa-sea'),    b: P('roa-sea2'),   answer: 'B', labels: { A: 'ai', B: 'real' } },
        { text: 'أي صورة حقيقية؟',                 a: P('roa-food'),   b: P('roa-food2'),  answer: 'A', labels: { A: 'real', B: 'ai' } },
        { text: 'أي صورة مولّدة بالذكاء الاصطناعي؟', a: P('roa-face'),   b: P('roa-face2'),  answer: 'A', labels: { A: 'ai', B: 'real' } },
        { text: 'أي صورة حقيقية؟',                 a: P('roa-desert'), b: P('roa-desert2'),answer: 'B', labels: { A: 'ai', B: 'real' } },
        { text: 'أي صورة حقيقية؟',                 a: P('roa-car'),    b: P('roa-car2'),   answer: 'A', labels: { A: 'real', B: 'ai' } },
        { text: 'أي صورة مولّدة بالذكاء الاصطناعي؟', a: P('roa-forest'), b: P('roa-forest2'),answer: 'B', labels: { A: 'real', B: 'ai' } }
    ];
})();

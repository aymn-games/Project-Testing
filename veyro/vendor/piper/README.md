# piper-phonemize (WebAssembly)

`piper-phonemize.js` منسوخ كما هو من الحزمة `@diffusionstudio/vits-web@1.0.3` (`dist/piper-DeOu3H9E.js`) — رخصة MIT.
يحوّل النص لفونيمات (espeak-ng) لمحرّك أصوات Piper بالمتصفح (`js/agp-piper-tts.js`).
ملفاته الثقيلة (`.wasm` و`.data`) تنطلب من jsDelivr: `@diffusionstudio/piper-wasm@1.0.0`.
الأصوات نفسها من `huggingface.co/diffusionstudio/piper-voices` (مستودع Piper — rhasspy، رخصة MIT؛
لكل صوت بطاقة MODEL_CARD فيها مصدر بياناته).

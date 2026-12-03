# شخصيات اللاعبين المشتركة (شخصيات المافيا)

شخصيات كرتونية ثلاثية الأبعاد مبنية بالكود (بدون ملفات موديلات)، نفسها شخصيات لعبة **المافيا**.
كل لاعب يخصّص شخصيته من **البروفايل ← «الشخصيات»**، وتطلع معه بأي لعبة ثري دي على المنصة.
حلّت محل شخصيات الأنمي (VRM: بنت وولد) بطلب صاحب المنصة.

| الشي | المكان |
|---|---|
| بناء الشخصية (الجسم والشعر واللبس والزينة) | `js/agp-look-char.js` (`buildChar`, `swayHair`) — المافيا تستخدمه من `games/mafia/mafia-scene.js` |
| الملامح وخياراتها وألوانها (`window.MafiaLooks`) | `games/mafia/mafia-looks.js` |
| الشخصية بالألعاب (هيكل عظام + حركات) | `js/agp-vrm-characters.js` (`makeVrmRig` — الاسم باقي من VRM عشان الألعاب ما تتغيّر) |
| الحركات (نفسها حق حفلة الميلاد) | `games/birthday-party/rig3d.js` (`getClip`) + `games/birthday-party/anims/` |
| محرر البروفايل (المعاينة الثري دي) | `js/agp-profile-page.js` (`renderCharacter`) + `js/agp-look-studio.js` |
| حفظ الشكل (السيرفر) | جدول `user_characters` (عمود `look`) + `backend/collectibles/collectibles-service.js` |
| صفحة تجربة (بدون تسجيل دخول) | `character-lab.html` — نفس محرر البروفايل ومعاينته (المعاينة ثابتة وأنت تنزل)، والخيارات صور حقيقية للشخصية (`thumbnailer` بـ`agp-look-studio.js`)، والحفظ بالمتصفح بس، وتحته الحركات والتعابير وكود الشكل |
| مثال كامل شغّال | `games/rock-paper-scissors/rps-scene.js` (ابحث عن `makeVrmRig`) |

## الشكل (look)

`{ girl, skin, hair, hairC, shirt, pants, outfit, accs, accC }` — كلها أرقام داخل خيارات `MafiaLooks`:

- `hair` = 4 (كيرلي): للبنت خصل لولبية طويلة (`curlyLong`)، وللولد غيمة كرات.
- `girl`: 0 ولد · 1 بنت. لكل جنس تسريحاته ولبسه وزينته (`MafiaLooks.GENDER`)، و`fitGender(look)` يرتّب الشكل عليها.
- `hair`/`hairC`: القصة ولونها. `outfit`/`shirt`: اللبس ولونه. `pants`: لون البنطلون أو التنورة. `skin`: البشرة.
- `accs`: الزينة (bitmask على `ACCS`: طوق، فيونكة، وردة، تاج، بنسات، آذان قطة، نظارة، تاج ورد)، و`accC` لون كل وحدة (-1 = الافتراضي).
- **لون مخصّص:** `skin` و`hairC` و`shirt` و`pants` وكل وحدة بـ`accC` تقدر تكون رقم من اللوحة، أو لون يدوي `"#rrggbb"`. `MafiaLooks.colorOf(palette, v)` يرجع اللون الصحيح للحالتين، و`colors(look)` يستخدمه. القصة واللبس والزينة أرقام بس.
- الحدود لازم تتطابق بثلاث أماكن: `mafia-looks.js`، و`LOOK_LIMITS` بـ`backend/mafia/mafia-server.js`، و`LOOK_LIMITS` بـ`collectibles-service.js`.

## الاستخدام بأي لعبة

### 1. خريطة الاستيراد (importmap)
تنحط بصفحة اللعبة قبل أي module:

```html
<script type="importmap">{ "imports": {
  "three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"
} }</script>
```

(`@pixiv/three-vrm` ما عاد له داعي، ووجوده بالخريطة ما يضر.) `mafia-looks.js` ينحمّل تلقائياً من `agp-look-char.js`.

### 2. إنشاء الشخصيات

```js
import { loadModels, makeVrmRig } from '../../js/agp-vrm-characters.js';
import { loadClips } from '../birthday-party/rig3d.js';

loadClips('../birthday-party/anims/');   // الوقوف والمشي والسامبا المسجّلة (اختياري، وإلا نسخ مكتوبة بالكود)

loadModels().then(MODELS => {            // ما يحمّل شي (مبنية بالكود) — يرجع على طول
  const look = p.characterLook || null;  // شكل اللاعب من البروفايل (يوصل مع التعليق)
  const rig = makeVrmRig(isBoy ? MODELS.boy : MODELS.girl, { n: playerNumber, look });
  scene.add(rig.root);
});

rig.play(0);                              // 0 وقوف · 1 مشي · 2 سامبا · 3 تلويح · 4 تصفيق · 5 لفّة · 6 قفز
                                          // 7 قلب · 8 تمايل · 9 ديسكو · 10 هيب هوب
// كل إطار:
rig.update(dt);
// ... أي تعديل يدوي على rig.bones (Mixamo: Hips, Spine, Head, RightArm, RightForeArm, RightHand ...)
rig.sync();                               // للتوافق (الشخصية تتبع العظام مباشرة)

rig.play('win');                          // رقصة الفوز (البنت «رقصة الفراشة» والولد «رقصة الملك»)
rig.mood('laugh');                        // smile · laugh · scared · sad · focus (العيون والفم، والرمشة تلقائية)
rig.dispose();                            // لما يطلع اللاعب
```

- **`look`:** لو موجود، الجنس منه (يغلب `MODELS.boy/girl`). بدونه: شكل ثابت من `n` بجنس الموديل (`seededLook`)، فنفس اللاعب ياخذ نفس الشكل كل مرة.
- **`lite: true`:** مثلثات أقل للأعداد الكبيرة.
- **الطول:** البنت 1.62م والولد 1.7م (نفس شخصيات الأنمي القديمة)، فالكاميرات والمسافات بالألعاب ما تغيّرت.
- **العظام:** بوضع T، ودوران الراحة صفر، والوجه لـ+Z، واليسار +X. نفس هيكل `rig3d.js`، فأي حركة أو `aimBone` مكتوبة له تشتغل. قطع الشخصية مركّبة على العظام كقطع صلبة (`rigChar`)، والعظام بمقياس حقيقي (متر)، فأي شي تركّبه اللعبة على عظمة (يد كبيرة، كاس) يطلع بمقاسه.
- **اليد:** كرة بدون أصابع، فـ`gesture()` يلف المعصم بس. اللعبة اللي تبي يد بأصابع (حجرة ورقة مقص — `rps-hand.js`) تخفي يد الشخصية بـ`rig.hideHand(side, true)` وتركّب يدها على `rig.bones.RightHand`. ولون البشرة بـ`rig.skin`.
- **الشعر والتنورة:** يتمرجحون مع الحركة (`swayHair` داخل `update`).

## تخصيص اللاعب لشخصيته (من البروفايل)
- **وين يخصّص:** **البروفايل ← «الشخصيات»**: معاينة ثري دي تلف (يسحبها بإصبعه)، وتبويبات: **الأساس** (ولد/بنت، البشرة) · **الشعر** (القصة، اللون) · **اللبس** (النوع، لونه، لون البنطلون/التنورة) · **الإكسسوارات** (يلبس أكثر من وحدة، ولكل وحدة لون). وأزرار: حفظ الشخصية · تراجع · شكل عشوائي.
- **وين تنحفظ:** جدول `user_characters`: `kind` (الجنس) و`look` (JSON). الخدمة: `getCharacterLook` و`setCharacterLook` (تنظّف القيم وترفض اللي برا الحدود) و`getCharacterLookForVerifiedTikTok`. الروابط: `POST /api/character/look {look}` (null = يرجع عشوائي) و`GET /api/character/look`، ومن الواجهة `AGPAuth.setCharacterLook(look)` و`AGPAuth.getCharacterLook()`. البروفايل (`/api/profile`) يرجع `characterLook`.
- **كيف توصل للعبة:** مع كل تعليق من البث يوصل الحقلين:
  - **`character`:** `'girl'`/`'boy'` (حساب موثّق خصّص شخصيته)، `'any'` (موثّق وما خصّص — شكل ثابت من id)، `null` (ما عنده حساب موثّق).
  - **`characterLook`:** الشكل كامل، أو `null`.
  - يوصلون بـ`stream:commentReceived`، وبـ`playerData` للألعاب اللي تستخدم `keywordManager`/`queueManager`.
- **المافيا (النسخة المعروفة — `games/mafia/village-join.html`):** مربوطة بالاتجاهين: اللاعب بحسابه يبدأ بشكل البروفايل، وأي تعديل بمحرر المافيا ينحفظ ببروفايله (`pullAccountLook`/`pushAccountLook`).
- **قاعدة صاحب المنصة:** الشكل المخصّص لأصحاب الحسابات. اللي بدون حساب (`null`) أو ما خصّص ياخذ شخصية البروفايل نفسها بشكل عشوائي ثابت (من اسمه أو رقمه)، فشخصيات البروفايل هي الأساسية للكل. **سفينة النجاة** صارت كذا. **الهاوية** لسا تعطي اللي بدون حساب شخصيتها القديمة.

## الألعاب اللي تستخدمها
- **حجرة ورقة مقص:** `genderOf(p)` و`p.look` بـ`game.html`، و`newRig` بـ`rps-scene.js`.
- **سفينة النجاة والهاوية:** `reg.vrm(name)` و`reg.vrmLook(name)` بـ`games/survival-ship/sh-platform.js` (والهاوية `vrmOf`/`vrmLook` بـ`abyss-game.js`)، و`attachVrm` بـ`ship3d.js` تخفي جسم الشخصية القديمة وتحط شخصية اللاعب مكانه. بالسفينة `reg.vrm` يرجع ولد/بنت لكل لاعب (حتى بدون حساب، ثابت من اسمه)، و`n` من اسم اللاعب فشكله العشوائي نفسه باللوبي والمباراة، و`lite` مع أكثر من 16 لاعب أو الرسومات المنخفضة.
- **الهرم:** `Actor` بـ`games/pyramid/pyr3d.js` (`p.characterLook`).
- **سباق الفورمولا:** مراسم النهاية (`ceremony()` بـ`f1-scene.js`) — الثلاثة الأوائل قدام سياراتهم بأشكالهم.
- **الساحة:** شخصياتها خاصة فيها، بس الولد/البنت يتبع الشكل المخصّص (`isBoy`).

## رقصات الفوز
- **`rig.play('win')`:** مكتوبة بالكود بـ`js/agp-vrm-characters.js` (`DANCE_DEF`) بأدوات `POSE_KIT` من `rig3d.js`:
  - **البنت «رقصة الفراشة» (5.1ث):** خطوات جانبية وقلب باليدين فوق الراس، ثم أجنحة فراشة، ثم بوسة للكاميرا، ثم لفّة.
  - **الولد «رقصة الملك» (4.8ث):** فلوس، ثم قفزات انتصار، ثم استعراض العضلات، ثم ينفض كتوفه.
- **التأثيرات (`createWinFx`):** البنت قلوب ولمعات وردية وحلقة وردية، والولد نجوم ذهبية وشرار أزرق وموجة ذهبية.

## الوجه (`buildFace` بـ`agp-look-char.js`)
- العيون بملمس بؤبؤ (لونه من لون الشعر) ورموش داخل العين نفسها (فتنرمش معها)، وحواجب، وفم شكل D، وخدود ناعمة، وخشم.
- `c.eyes` = [عين، لمعة، عين، لمعة] (أو [عين، عين] بالخفيف والظل) — الألعاب تصغّر `scale.y` للرمشة (`userData.sy`).
- `c.mouth` مجموعة الألعاب تغيّر `scale.x/y` حقها. `c.faceMood(k)` يحرّك الحواجب ويقلب الفم بالحزن، و`rig.mood()` يناديه تلقائياً.
- المقاسات بثوابت `EYE_Y`/`EYE_X`/`BROW_Y`/`MOUTH_Y` (النظارة تتبع `EYE_Y`).

## الأداء
- الشخصية قطع كثيرة (تقريباً 40–50 أمر رسم مع الوجه)، أكثر من موديل VRM (أمرين). مع عدد كبير: استخدم `lite: true` للبعيدين، وحدّث البعيدين كل إطارين أو ثلاثة، ونزّل الدقة (`setPixelRatio(1)`). شوف «الوضع الخفيف» بـ`rps-scene.js`.
- اللعبة تشتغل على جهاز المذيع بس (المتصفح أو OBS)، والمشاهدين يشوفون البث فيديو.

## ملفات شخصيات الأنمي القديمة
`assets/characters/girl.vrm` و`boy.vrm` و`tools/vrm-slim.py` باقية بالمستودع بس ما عاد فيه كود يحمّلها.
صور `assets/characters/girl.png` و`boy.png` باقية (تستخدمها صور اللاعبين التجريبيين بالفورمولا).

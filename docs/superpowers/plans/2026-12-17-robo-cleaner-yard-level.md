# روبوت التنظيف — الليفل الثاني (الباحة) — خطة التنفيذ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** بعد الفوز بالسوبر ماركت، مشهد سينمائي (عامل يطلع بالمكنسة) ينقل اللعب لليفل ثاني بالباحة الخارجية: أرض وسخة وأوراق شجر، ونقاط لكل ليفل، والتقدّم ينحفظ.

**Architecture:** عالم Three.js واحد فيه المحل والباحة. بيانات كل ليفل (حدود، عوائق، بداية) بملف جديد بدون Three (`robo-levels.js`) عشان تنختبر بـNode. `store3d.js` يبني لكل ليفل طبقة وساخة خاصة ويبدّل الليفل النشط، و`robo-game.js` يبني الشبكة والتنقّل لليفل النشط. الباحة وأوراقها بـ`yard3d.js`، والمشهد السينمائي بـ`robo-cinematic.js`.

**Tech Stack:** Vanilla JS (ES modules)، Three.js 0.160 (jsdelivr importmap)، شخصيات المنصة `js/agp-vrm-characters.js`، اختبارات `node:test` + Playwright (مثبّت مسبقاً، `require('playwright')`).

**Spec:** `docs/superpowers/specs/2026-12-17-robo-cleaner-yard-level-design.md`

## Global Constraints

- بدون أداة بناء ولا مكتبات جديدة. Three.js `0.160.0` بنفس importmap حق `game.html`.
- الليفلات: `[{ id: 'supermarket', name: 'السوبر ماركت' }, { id: 'yard', name: 'الباحة الخارجية' }]` بالترتيب.
- الباحة: من `z = 24` (جدار المحل الأمامي، `HZ`) لين `z = 50`، ومن `x = -44` لين `x = 44`.
- مفتاح التقدّم `robo-cleaner-level` = `{ level: 'yard' }`، بدون انتهاء. يتصفّر بس بـ«جولة جديدة» بعد الفوز النهائي أو بزر «ابدأ من الليفل الأول».
- كل ليفل مباراة لحالها: `AGPAuth.reportMatchPoints({ players, winnerIds, teamGame: false, durationMs })` مرة وحدة لكل ليفل.
- المشهد السينمائي 8–10 ثواني، وتخطيه بزر «تخطي» أو Space/Enter أو زر A بيد التحكم.
- العامل `makeVrmRig(MODELS.boy, { n: 7, look })` بشكل ثابت (سترة شغل + كاب)، مو من البروفايل.
- نفس الإعدادات (`cfg`) للّيفلين.
- النصوص بالعربي بنفس لهجة اللعبة. الفوز بالسوبر ماركت: «✨ المحل يلمع!». الفوز النهائي: «🌳 الباحة تلمع! خلصت الليفلين».

## Review Focus

1. **تحديث الصفحة وقت المشهد السينمائي:** يرجع على الباحة مباشرة، ونقاط السوبر ماركت ما تنرسل مرة ثانية (Task 5).
2. **هدية توصل وقت المشهد:** ما تضيع، تنطبق أول ما تبدأ الباحة (Task 6).
3. **جولة محفوظة قديمة (أكثر من 3 ساعات) والليفل المحفوظ `yard`:** تبدأ باحة جديدة، مو سوبر ماركت (Task 5).
4. **حفظ قديم بدون `level`** (من النسخة الحالية): ينعامل كسوبر ماركت وما يخرب (Task 5).
5. **رسومات «ضعيف جداً» بالباحة:** الأوراق محدودة (600)، والصفحة ما تعلق (Task 4).

---

## File Structure

| الملف | المسؤولية |
|---|---|
| `games/robo-cleaner/robo-levels.js` (جديد) | قائمة الليفلات، تخطيط كل ليفل (حدود، عوائق، بداية، عناصر الباحة)، وحفظ التقدّم. بدون Three. |
| `games/robo-cleaner/store3d.js` | يستورد تخطيط السوبر ماركت من `robo-levels.js`. طبقة وساخة لكل ليفل، و`setLevel`، والكاميرا حسب الليفل النشط، وكاميرا يدوية للمشهد. |
| `games/robo-cleaner/yard3d.js` (جديد) | يرسم عناصر الباحة (كراسي، أعمدة، أحواض، سلات، سياج) والأوراق المربوطة بالشبكة. |
| `games/robo-cleaner/robo-cinematic.js` (جديد) | المشهد السينمائي: العامل، ومسار الكاميرا، والتخطي. |
| `games/robo-cleaner/robo-game.js` | الشبكة والتنقّل والتصادم حسب الليفل النشط، وتدفّق الفوز والانتقال، والحفظ مع الليفل. |
| `games/robo-cleaner/game.html` | زر «تخطي»، ونص الفوز النهائي. |
| `games/robo-cleaner/index.html` | بطاقة «وصلت الليفل 2»، وزر «ابدأ من الليفل الأول». |
| `games/robo-cleaner/tests/levels.test.mjs` (جديد) | اختبارات Node لـ`robo-levels.js`. |
| `games/robo-cleaner/tests/e2e.mjs` (جديد) | اختبارات Playwright للعبة بالمتصفح، مع سيرفر ملفات صغير بـNode من جذر المستودع. |
| `docs/CHANGELOG.md` | سجل التغيير. |

---

### Task 1: بيانات الليفلات وحفظ التقدّم (`robo-levels.js`)

**Files:**
- Create: `games/robo-cleaner/robo-levels.js`
- Create: `games/robo-cleaner/tests/levels.test.mjs`
- Modify: `games/robo-cleaner/store3d.js:8-49` (نقل `buildLayout` و`HX`/`HZ`/`START` للملف الجديد، واستيرادها من هناك، وإعادة تصديرها من `store3d.js` بنفس الأسماء)

**Interfaces:**
- Produces:
  - `LEVELS: Array<{ id: string, name: string }>`
  - `nextLevel(id: string): string | null`
  - `levelLayout(id: string): { id, bounds: { x0, x1, z0, z1 }, colliders: Array<{x0,x1,z0,z1}>, start: { x, z }, startYaw: number, ...extra }`
    - السوبر ماركت: `extra` = مخرجات `buildLayout()` الحالية (`shelves`، `wallShelf`…)، و`bounds = { x0: -36, x1: 36, z0: -24, z1: 24 }`، و`start = { x: 20, z: 20 }`، و`startYaw = Math.PI`.
    - الباحة: `extra = { trees: [[x,z]], cars: [[x,z,ry]], benches: [[x,z,ry]], lamps: [[x,z]], planters: [[x,z]], bins: [[x,z]] }`، و`bounds = { x0: -44, x1: 44, z0: 24.4, z1: 50 }`، و`start = { x: 20, z: 27 }` (قدّام الباب)، و`startYaw = 0` (وجهها بعيد عن المحل).
  - `HX = 36`، `HZ = 24`، `START`، `buildLayout()`، بنفس التصدير الحالي.
  - `loadLevel(): string`: يرجع `'supermarket'` لو ما فيه حفظ أو الحفظ غلط.
  - `saveLevel(id: string): void`
  - `clearLevel(): void`
  - `LEVEL_KEY = 'robo-cleaner-level'`

- [ ] **Step 1: اكتب الاختبارات الفاشلة** بـ`tests/levels.test.mjs`، مع `globalThis.localStorage` وهمي فوق الملف:

```js
test('levels order', () => { assert.deepEqual(LEVELS.map(l => l.id), ['supermarket', 'yard']); assert.equal(nextLevel('supermarket'), 'yard'); assert.equal(nextLevel('yard'), null); });
test('supermarket layout unchanged', () => { const L = levelLayout('supermarket'); assert.deepEqual(L.bounds, { x0: -36, x1: 36, z0: -24, z1: 24 }); assert.deepEqual(L.colliders, buildLayout().colliders); assert.deepEqual(L.start, { x: 20, z: 20 }); });
test('yard layout inside bounds and start is free', () => { const L = levelLayout('yard'); assert.deepEqual(L.bounds, { x0: -44, x1: 44, z0: 24.4, z1: 50 });
  for (const c of L.colliders) assert.ok(c.x1 > L.bounds.x0 && c.x0 < L.bounds.x1 && c.z1 > L.bounds.z0 && c.z0 < L.bounds.z1);
  assert.ok(!L.colliders.some(c => L.start.x > c.x0 - 0.6 && L.start.x < c.x1 + 0.6 && L.start.z > c.z0 - 0.6 && L.start.z < c.z1 + 0.6));
  assert.ok(L.trees.length >= 10 && L.benches.length >= 4 && L.lamps.length >= 6); });
test('yard layout deterministic', () => assert.deepEqual(levelLayout('yard'), levelLayout('yard')));
test('level persistence', () => { localStorage.clear(); assert.equal(loadLevel(), 'supermarket'); saveLevel('yard'); assert.equal(loadLevel(), 'yard');
  localStorage.setItem(LEVEL_KEY, '{bad'); assert.equal(loadLevel(), 'supermarket'); localStorage.setItem(LEVEL_KEY, JSON.stringify({ level: 'moon' })); assert.equal(loadLevel(), 'supermarket');
  saveLevel('yard'); clearLevel(); assert.equal(loadLevel(), 'supermarket'); });
```

- [ ] **Step 2: شغّل وتأكد إنها تفشل**

Run: `node --test games/robo-cleaner/tests/`
Expected: FAIL (`Cannot find module .../robo-levels.js`)

- [ ] **Step 3: نفّذ `robo-levels.js`**
  - انقل `rng`، و`CATS` (يحتاجها `buildLayout` لـ`s.cat`)، و`buildLayout` من `store3d.js` كما هي.
  - **عناصر الباحة ثابتة (بدون عشوائية):**
    - الشجر على الرصيف من `x = -40` لين `40` كل 7 أمتار عند `z = 30.5`، وهذا نفس صف الشجر الأمامي الحالي (`HZ + 6.5`).
    - السيارات من نفس صفوف المواقف الحالية (`z = HZ + 14` و`HZ + 21`)، بـ`rng(77)` ونسبة 0.45 مثل الحين.
    - الكراسي وأحواض الزرع على `z = 27.5`، والأعمدة كل 12 متر على `z = 33`.
    - مسار نظيف قدّام الباب (`x` بين 14 و26) ما فيه عوائق.
  - **عوائق الباحة:**
    - جذع الشجرة 0.4×0.4.
    - السيارة 1.9×4.4، تدور حسب `ry`.
    - الكرسي 1.8×0.6، والعمود 0.3×0.3، والحوض 1.2×1.2، والسلة 0.6×0.6.
  - الحفظ بـtry/catch، و`loadLevel` يقبل بس ids من `LEVELS`.
  - `store3d.js` يستورد `{ HX, HZ, START, buildLayout, rng, CATS }` من `./robo-levels.js` ويعيد تصدير `HX, HZ, START, buildLayout`.

- [ ] **Step 4: شغّل الاختبارات وتأكد إنها تنجح**

Run: `node --test games/robo-cleaner/tests/`
Expected: كل الاختبارات تنجح.

- [ ] **Step 5: تأكد إن السوبر ماركت ما تغيّر**: شغّل اللعبة بـPlaywright (Task 2 يبني ملف الاختبار؛ هنا يكفي فتح `game.html` والتأكد إن `window.__robo.shown === 1000000` وما فيه `pageerror` غير أخطاء الصوت).

- [ ] **Step 6: Commit**

```bash
git add games/robo-cleaner/robo-levels.js games/robo-cleaner/tests/levels.test.mjs games/robo-cleaner/store3d.js
git commit -m "روبوت التنظيف: بيانات الليفلات (السوبر ماركت والباحة) وحفظ التقدّم"
```

---

### Task 2: طبقة وساخة لكل ليفل وتبديل الليفل بالمشهد (`store3d.js`)

**Files:**
- Modify: `games/robo-cleaner/store3d.js` (القناع `:243-252`، `blockedAt :893-897`، الكاميرا `:983-999`، `snapCamera :1072`، والواجهة المرجعة `:1056-1092`)
- Create: `games/robo-cleaner/tests/e2e.mjs`

**Interfaces:**
- Consumes: `levelLayout(id)`, `LEVELS` (Task 1)
- Produces (على `store`):
  - `store.masks: { [levelId]: { data: Uint8Array, W, H, RES, x0, z0, touch(c0?, r0?, c1?, r1?) } }`. `RES = 10`، و`W = (x1 - x0) * RES`، و`H = (z1 - z0) * RES` (مقرّبة لفوق). الصف 0 هو `z0`.
  - `store.mask`: قناع الليفل النشط، بنفس الشكل الحالي (والكود القديم يشتغل عليه).
  - `store.setLevel(id: string): void`: يبدّل القناع النشط، ويخلي `blockedAt` والكاميرا على تخطيط هذا الليفل، ويحط `pose` و`camFol` على `start`.
  - `store.level: string`
  - `store.camOverride: null | { pos: THREE.Vector3, look: THREE.Vector3 }`: لو موجود، الكاميرا تاخذه بدل ما تلحق المكنسة (يستخدمه Task 6).
  - `store.scene` و`store.THREE`: تعرّض المشهد ومكتبة Three للملفات `yard3d.js` و`robo-cinematic.js`.
  - `store.robotRoot`: مجموعة المكنسة (المشهد السينمائي يحطها بيد العامل).
  - `store.poseLocked: boolean`: لو `true`، الإطار ما يحرّك `robotRoot` من `pose`.
- `tests/e2e.mjs` يصدّر `withGame(fn, { cfg, level, query, setup })`:
  - يشغّل سيرفر ملفات Node (`http.createServer`) من جذر المستودع على بورت عشوائي.
  - يفتح `games/robo-cleaner/game.html` بـ`localStorage` فيه `robo-tour-game` و`robo-tour-settings` و`robo-cleaner-quality = '0'`، وما يمرّر غيرها إلا لو مطلوب.
  - ينتظر `window.__robo`، ويجمع `pageerror` بدون أخطاء الصوت (`/audio/i`).
  - ويشغّل الاختبارات كلها لو انشغّل مباشرة (`node games/robo-cleaner/tests/e2e.mjs`).

- [ ] **Step 1: اكتب الاختبار الفاشل** `e2e: store switches level`:
  - افتح اللعبة.
  - `await page.evaluate(() => __robo.store.setLevel('yard'))`.
  - تأكد إن `__robo.store.mask.H === 256` و`__robo.store.mask.W === 880`.
  - تأكد إن `__robo.store.level === 'yard'`.
  - تأكد إن `__robo.store.masks.supermarket.W === 720`.

- [ ] **Step 2: شغّل وتأكد إنه يفشل**
Run: `node games/robo-cleaner/tests/e2e.mjs`
Expected: FAIL (`setLevel is not a function`)

- [ ] **Step 3: نفّذ**
  - **طبقة الوساخة:** `makeDirtLayer(layout)` تبني `DataTexture` و`dirtPlane` حجمها على `bounds` ومكانها بنصّها. المادة والـshader نفس الحالية، وتاخذ خامة وساخة اختيارية (`grimeTex()` للسوبر ماركت، و`yardGrimeTex()`: تراب رمادي وبني).
  - **الرفع للكرت:** `uploadMask` و`dirtyRect` لكل طبقة.
  - **العرض:** الطبقة غير النشطة تبقى ظاهرة، لأن وساخة المحل تبان من الباب، بس ما تتحدّث.
  - **`blockedAt`:** يستخدم `active.bounds` و`active.colliders`.
  - **`snapCamera()`:** يستخدم `active.start` و`active.startYaw`.

- [ ] **Step 4: شغّل** `node games/robo-cleaner/tests/e2e.mjs`. Expected: PASS، و`shown === 1000000` بالسوبر ماركت ما تغيّر.

- [ ] **Step 5: Commit**

```bash
git add games/robo-cleaner/store3d.js games/robo-cleaner/tests/e2e.mjs
git commit -m "روبوت التنظيف: طبقة وساخة لكل ليفل وتبديل الليفل بالمشهد"
```

---

### Task 3: منطق اللعبة على الليفل النشط (`robo-game.js`)

**Files:**
- Modify: `games/robo-cleaner/robo-game.js` (كل استخدام لـ`HX`/`HZ`/`START`/`LAYOUT`، و`buildGrid`، و`buildNav`، و`start()`، و`window.__robo`)
- Modify: `games/robo-cleaner/tests/e2e.mjs`

**Interfaces:**
- Consumes: `store.setLevel`، `store.masks`، `levelLayout` (Tasks 1–2)
- Produces:
  - `let level` (الليفل النشط)، و`B` = `levelLayout(level)`. كل `HX`/`HZ` تصير `B.bounds`: `-HX → B.bounds.x0`، و`HX → B.bounds.x1`، و`-HZ → B.bounds.z0`، و`HZ → B.bounds.z1`. و`LAYOUT.colliders` تصير `B.colliders`، و`START` تصير `B.start`.
  - **شبكة التنقّل:** `NW = (x1 - x0) * NR`، و`NH = (z1 - z0) * NR`، وتتحسب مع الليفل.
  - `startLevel(id: string, { fresh = true } = {}): void`:
    1. `store.setLevel(id)`.
    2. `buildGrid()` و`buildNav()`.
    3. `start()` لو `fresh`.
  - **ذاكرة لكل ليفل:** `grid`/`hard`/`addT`/`sweep*`/`dist`… تنبني لكل ليفل مرة وحدة، وتتخزن بـ`gridCache[id]` عشان التبديل يكون سريع.
  - `window.__robo.level` و`window.__robo.startLevel`.

- [ ] **Step 1: اكتب الاختبارات الفاشلة** بـ`e2e.mjs`:
  - `yard: start level resets counter`: `startLevel('yard')`، وبعدها `shown === cfg.startCount` (مليون افتراضياً)، و`__robo.level === 'yard'`، و`S.x === 20 && S.z === 27`.
  - `yard: driving cleans`: اضغط `ArrowUp` 1.5 ثانية، وتأكد إن `shown` نقص، وإن `S.z` بين 24.4 و50.
  - `yard: auto play moves`: اضغط `KeyT` وانتظر 6 ثواني، وتأكد إن المسافة اللي مشاها (من `S`) أكثر من 5 متر وإن `shown` نقص.
  - `supermarket still works`: `startLevel('supermarket')` و`shown === 1000000`، والمكنسة ما تطلع برا `x ∈ [-36, 36]` بعد 3 ثواني `ArrowUp`.

- [ ] **Step 2: شغّل وتأكد إنها تفشل**
Run: `node games/robo-cleaner/tests/e2e.mjs`
Expected: FAIL (`startLevel is not a function`)

- [ ] **Step 3: نفّذ التحويل**
  - استبدل الثوابت بالحدود النشطة.
  - `freeSpotNear`، و`texIdx`، و`cleanAt`، و`cleanHardNear`، و`suckAround`، والتنقّل كلها تقرا `M` (القناع النشط) و`B`.
  - الحفظ والاسترجاع يحتاجون `level`، وهذا يصير بـTask 5. هنا خلّه يبدأ دايماً بالسوبر ماركت.

- [ ] **Step 4: شغّل الاختبارات** `node games/robo-cleaner/tests/e2e.mjs && node --test games/robo-cleaner/tests/`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add games/robo-cleaner/robo-game.js games/robo-cleaner/tests/e2e.mjs
git commit -m "روبوت التنظيف: الشبكة والتنقّل والتصادم حسب الليفل النشط"
```

---

### Task 4: رسم الباحة والأوراق (`yard3d.js`)

**Files:**
- Create: `games/robo-cleaner/yard3d.js`
- Modify: `games/robo-cleaner/store3d.js` (بلوك `outside :332-378`: الشجر والسيارات تنرسم من `levelLayout('yard')` بدل العشوائية المحلية، وبعدها `mountYard(store, layout)`)
- Modify: `games/robo-cleaner/robo-game.js` (يربط الأوراق بالشبكة)
- Modify: `games/robo-cleaner/tests/e2e.mjs`

**Interfaces:**
- Consumes: `store.scene`، `store.THREE`، `store.masks.yard`، `levelLayout('yard')`
- Produces:
  - `mountYard(store, layout): { leaves }`. يرسم الكراسي والأعمدة والأحواض والسلات والسياج الواطي على حدود الباحة (ما عدا جهة المحل) كـ`InstancedMesh`.
  - `leaves.scatter(grid: Uint8Array, mask, maxLeaves: number): void`: يوزّع الأوراق على خلايا وسخة، أكثفها تحت الشجر (`layout.trees`) بمسافة 3 متر.
  - `leaves.update(dt, grid, pose): void`: كل ورقة خليتها نظفت (`grid[i] < 2`) تطير للمكنسة وتختفي خلال 0.35 ثانية.
  - `leaves.addAt(cells: Int32Array, grid): void`: أوراق جديدة مع رش التخريب.
  - `leaves.count(): number`: الأوراق الظاهرة.
  - **حد الأوراق حسب `store.quality.tier`:** `[600, 1000, 1600, 2400, 3000]`.
- `robo-game.js`:
  - يستدعي `scatter` بـ`start()` لما يكون الليفل `yard`.
  - يستدعي `update` كل إطار بالباحة.
  - يستدعي `addAt` لما توصل موجة تخريب بالباحة (أول `wv.add`).

- [ ] **Step 1: اكتب الاختبارات الفاشلة**:
  - `yard: leaves scattered`: `startLevel('yard')`، وبعدها `__robo.store.yard.leaves.count() > 300`.
  - `yard: leaves sucked`: سجّل العدد، واضغط `ArrowUp` 2 ثانية، وتأكد إن العدد نقص.
  - `yard: low tier caps leaves`: لما `robo-cleaner-quality = '0'`، العدد `<= 600`.

- [ ] **Step 2: شغّل وتأكد إنها تفشل.** Expected: FAIL (`yard` undefined).

- [ ] **Step 3: نفّذ `yard3d.js` واربطه.**
  - **شكل الورقة:** مستوي صغير مطوي بلون عشوائي من `['#c8752a', '#e0a63a', '#9c4a1c', '#b8892f', '#7d5a2a']`.
  - **الحجم:** 0.12–0.2 متر.
  - **الوضع:** دوران عشوائي حول المحور العمودي، وميلان خفيف.

- [ ] **Step 4: شغّل الاختبارات.** Expected: PASS. وخذ صورة للباحة بـPlaywright (`deviceScaleFactor: 1`) وشوفها.

- [ ] **Step 5: Commit**

```bash
git add games/robo-cleaner/yard3d.js games/robo-cleaner/store3d.js games/robo-cleaner/robo-game.js games/robo-cleaner/tests/e2e.mjs
git commit -m "روبوت التنظيف: رسم الباحة الخارجية وأوراق الشجر"
```

---

### Task 5: تدفّق الليفلات والنقاط والحفظ (`robo-game.js` + `game.html`)

**Files:**
- Modify: `games/robo-cleaner/robo-game.js` (`win()`، `start()`، `snapshot()`، `restoreRound()`، زر `again`، وتهيئة اللعبة `:1146-1160`)
- Modify: `games/robo-cleaner/game.html:209` (نص الفوز يتغيّر حسب الليفل)
- Modify: `games/robo-cleaner/tests/e2e.mjs`

**Interfaces:**
- Consumes: `startLevel` (Task 3)، و`loadLevel`/`saveLevel`/`clearLevel`/`nextLevel` (Task 1)
- Produces:
  - `win()`:
    1. ترسل `reportMatch(true)`.
    2. لو فيه `nextLevel(level)`: `saveLevel(next)` و`clearSave()` قبل أي شي ثاني، وبعدها `goNextLevel(next)`. `goNextLevel` بهذا التاسك ينتظر 2 ثانية على شاشة «المحل يلمع!» ثم يستدعي `startLevel(next)`، وTask 6 يبدّله بالمشهد.
    3. لو ما فيه ليفل بعده: شاشة الفوز النهائي، وزر «جولة جديدة» يسوي `clearLevel()` ثم `startLevel('supermarket')`.
  - `snapshot()` يضيف `level`. و`restoreRound()` يقبل الحفظ بس لو `sv.level === loadLevel()`، والحفظ بدون `level` يعتبر `'supermarket'`.
  - **التهيئة:** `startLevel(loadLevel(), { fresh: false })` ثم `restoreRound()`.
  - `window.__robo.win` (للاختبار).

- [ ] **Step 1: اكتب الاختبارات الفاشلة**. كلها بـ`cfg.winWait = 5`، و`setup` يستبدل `window.AGPAuth` بنسخة وهمية تعدّ استدعاءات `reportMatchPoints`، وكل اختبار يضيف لاعب تجربة بـ`roboGift({ id: 'tiktok:a', name: 'a', giftName: 'Rose' })`:
  - `flow: supermarket win → yard`:
    - `__robo.cleanAt(0, 0, 200)`، وانتظر 9 ثواني.
    - تأكد إن `__robo.level === 'yard'`.
    - تأكد إن `localStorage['robo-cleaner-level']` فيه `level: 'yard'`.
    - تأكد إن عدد استدعاءات التقرير = 1.
  - `flow: reload keeps yard`: بعد اللي فوق، `page.reload()`، وتأكد إن `__robo.level === 'yard'` وإن عدد التقارير بالصفحة الجديدة = 0.
  - `flow: reload during transition`:
    - نظّف وانتظر 5.5 ثانية (يعني بعد `win()` وقبل ما يبدأ الليفل الجاي).
    - `reload`.
    - تأكد إن الليفل `yard`، وإن التقارير بالصفحة الجديدة = 0.
  - `flow: stale save in yard`:
    - احفظ `robo-cleaner-level = yard`، وحفظ meta عمره 4 ساعات.
    - افتح اللعبة.
    - تأكد إن `level === 'yard'` و`shown === 1000000`.
  - `flow: legacy save without level`: حفظ meta بدون `level`، والتوقع `level === 'supermarket'` بدون `pageerror`.
  - `flow: final win`:
    - بالباحة: `cleanAt` على كل الباحة (`cleanAt(0, 37, 200)`)، وانتظر 6 ثواني.
    - تأكد إن `#win` ظاهر وفيه «خلصت الليفلين».
    - تأكد إن التقارير = 1.
    - اضغط `#again`، وتأكد إن `level === 'supermarket'` و`localStorage['robo-cleaner-level']` فاضي.

- [ ] **Step 2: شغّل وتأكد إنها تفشل.** Expected: FAIL (`level` ما يتغيّر بعد الفوز).

- [ ] **Step 3: نفّذ.**
  - النصوص: `#win h1` يصير «✨ المحل يلمع!» بالسوبر ماركت، و«🌳 الباحة تلمع!» بالباحة.
  - تحت الوقت: «خلصت الليفلين» بالفوز النهائي، و«ننتقل للباحة الخارجية…» بالانتقال (بدون زر «جولة جديدة»).

- [ ] **Step 4: شغّل الاختبارات.** Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add games/robo-cleaner/robo-game.js games/robo-cleaner/game.html games/robo-cleaner/tests/e2e.mjs
git commit -m "روبوت التنظيف: الانتقال للباحة بعد الفوز، نقاط لكل ليفل، وحفظ الليفل"
```

---

### Task 6: المشهد السينمائي (`robo-cinematic.js`)

**Files:**
- Create: `games/robo-cleaner/robo-cinematic.js`
- Modify: `games/robo-cleaner/robo-game.js` (`goNextLevel`، و`safeRun`/`flushEv` تعتبر المشهد مثل الإيقاف، والكيبورد ويد التحكم للتخطي)
- Modify: `games/robo-cleaner/game.html` (زر `#skipCine` مخفي، وCSS له تحت يمين)
- Modify: `games/robo-cleaner/tests/e2e.mjs`

**Interfaces:**
- Consumes:
  - `store.camOverride`، و`store.robotRoot`، و`store.poseLocked`، و`store.scene`، و`store.THREE` (Task 2).
  - `levelLayout('yard').start` (Task 1).
  - `loadModels()` و`makeVrmRig()` و`CHAR_SIZE` من `../../js/agp-vrm-characters.js`.
- Produces:
  - `playCinematic(store, { from: {x, z, yaw}, door: {x: 20, z: 24}, to: {x, z, yaw} }): { done: Promise<void>, skip(): void }`.
  - **العامل:**
    - `look` ثابت: ولد، `hair` كاب (11)، و`outfit` جاكيت بلون برتقالي شغل `'#e8742a'`، وبنطلون كحلي `'#2b3a55'`.
    - يتصغّر لطول 1.9 متر: `root.scale = 1.9 / (2.69)`.
    - المشي `rig.play(1)`.
    - الانحناء: تدوير `Spine` و`RightArm` و`LeftArm` يدوياً بعد `rig.update`.
  - **مسار المشهد** (المجموع 9 ثواني):
    1. **0–2s:** شاشة الفوز.
    2. **2–3.5s:** العامل يمشي من الباب للمكنسة.
    3. **3.5–4.3s:** ينحني ويشيلها.
    4. **4.3–7.8s:** يمشي للباب ويطلع لـ`to`. الكاميرا وراه وجنبه بارتفاع 2.6 متر، وتلحقه بتنعيم.
    5. **7.8–8.6s:** يحطها.
    6. **8.6–9s:** يبعد، والكاميرا ترجع ورا المكنسة (`store.camOverride = null`).
  - **التخطي:** `skip()` يحط المكنسة على `to` على طول، ويشيل العامل، ويحل `done`.
  - **الشكل حول التخطي:** `#skipCine` يظهر وقت المشهد بس. وSpace/Enter أو زر 0 بيد التحكم يستدعون `skip`.
  - **الهدايا:** وقت المشهد `cine = true`، و`safeRun` يحفظ الأحداث بـ`pendingEv`، و`flushEv` يشتغل بعد `startLevel`.

- [ ] **Step 1: اكتب الاختبارات الفاشلة**:
  - `cine: plays and ends in yard`: بعد الفوز، تأكد إن `#skipCine` ظاهر، وإن `__robo.store.camOverride !== null` خلال 3 ثواني من الفوز. وبعد 10 ثواني: `level === 'yard'`، و`camOverride === null`، و`#skipCine` مخفي.
  - `cine: skip`: بعد ما يبدأ المشهد اضغط `Space`، وخلال ثانية `level === 'yard'`.
  - `cine: gift during cinematic applied`:
    - وقت المشهد: `roboGift({ name: 'x', giftName: 'Hand Hearts' })` (+100,000 تخريب).
    - بعد ما يخلص المشهد وتمر 4 ثواني: `shown > 1000000`.
  - **صورة:** خذ لقطة بنص المشهد (ثانية 5)، وشوف العامل والمكنسة بيده.

- [ ] **Step 2: شغّل وتأكد إنها تفشل.** Expected: FAIL (`#skipCine` ما موجود).

- [ ] **Step 3: نفّذ واربط** `goNextLevel` بـ`playCinematic(...).done.then(() => startLevel(next))`.

- [ ] **Step 4: شغّل كل الاختبارات** (`e2e.mjs` و`node --test`). Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add games/robo-cleaner/robo-cinematic.js games/robo-cleaner/robo-game.js games/robo-cleaner/game.html games/robo-cleaner/tests/e2e.mjs
git commit -m "روبوت التنظيف: المشهد السينمائي (عامل يطلع بالمكنسة للباحة)"
```

---

### Task 7: شاشة الإعدادات والتوثيق

**Files:**
- Modify: `games/robo-cleaner/index.html` (البطاقة والزر تحت `.chips`، وخطوة بالشرح `runTour`)
- Modify: `docs/CHANGELOG.md`
- Modify: `games/robo-cleaner/tests/e2e.mjs`

**Interfaces:**
- Consumes: `loadLevel`، `clearLevel`، `LEVELS` (Task 1)
- Produces:
  - شريحة `#levelChip`: «الليفل 2: الباحة الخارجية». تظهر بس لو `loadLevel() !== 'supermarket'`.
  - زر `#restartLvl`: «ابدأ من الليفل الأول». يسوي `clearLevel()`، ويمسح `robo-cleaner-save-meta`، ويخفي الشريحة.
  - «ابدأ اللعب» يفتح `game.html`، واللعبة تكمل من الليفل المحفوظ (Task 5).

- [ ] **Step 1: اكتب الاختبارات الفاشلة** (تفتح `index.html`):
  - `settings: level chip`: مع `robo-cleaner-level = yard`، تأكد إن `#levelChip` ظاهر وفيه «الباحة».
  - اضغط `#restartLvl`، وتأكد إن الشريحة اختفت و`loadLevel` صار `supermarket`.
  - بدون حفظ: `#levelChip` مخفي.

- [ ] **Step 2: شغّل وتأكد إنها تفشل.**

- [ ] **Step 3: نفّذ**، بنفس تنسيق `.chip` الحالي، والعنوان يمين حسب قاعدة RTL. وبعدها أضف بند بـ`CHANGELOG.md` بنفس صيغة البنود فوقه (التاريخ 2026-12-17).

- [ ] **Step 4: شغّل كل الاختبارات.** Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add games/robo-cleaner/index.html docs/CHANGELOG.md games/robo-cleaner/tests/e2e.mjs
git commit -m "روبوت التنظيف: شريحة الليفل بالإعدادات وزر البداية من الليفل الأول"
```

// روبوت التنظيف — بيانات الليفلات (بدون Three عشان تنختبر بـNode).
// كل ليفل: حدود منطقة اللعب، العوائق، مكان واتجاه البداية، وعناصره للرسم.
// الليفل 1 السوبر ماركت (داخل المحل)، والليفل 2 الباحة الخارجية قدّام المحل.

export const LEVELS = [{ id: 'supermarket', name: 'السوبر ماركت' }, { id: 'yard', name: 'الباحة الخارجية' }];
export function nextLevel(id) { const i = LEVELS.findIndex(l => l.id === id); return i >= 0 && i < LEVELS.length - 1 ? LEVELS[i + 1].id : null; }

export const HX = 36, HZ = 24;               // المحل: x من -36 لـ36، z من -24 لـ24 (72×48 متر)
export const START = { x: 20, z: 20 };       // الروبوت يبدأ عند المدخل
export const START_YAW = Math.PI;

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// [الاسم، اللون، نوع العبوة]
export const CATS = [
  ['مشروبات غازية', '#d62828', 'can'], ['ألبان وأجبان', '#2a9df4', 'box'], ['مخبوزات', '#c98a3c', 'box'],
  ['معلبات', '#e76f51', 'can'], ['حلويات وسناك', '#f4a261', 'box'], ['منظفات', '#2a9d8f', 'bottle'],
  ['عناية شخصية', '#9b5de5', 'bottle'], ['أرز وبهارات', '#b5651d', 'box'], ['قهوة وشاي', '#6f4518', 'box'],
  ['حبوب الإفطار', '#f9c74f', 'box'], ['مياه وعصائر', '#48cae4', 'bottle'], ['مستلزمات أطفال', '#ff8fab', 'box'],
  ['زيوت وصلصات', '#90be6d', 'bottle'], ['مجمدات', '#4d96ff', 'box'], ['أدوات منزلية', '#8d99ae', 'box'],
  ['معكرونة', '#e9c46a', 'box'],
];

// ---------------------------------------------------------------- المخطط
export function buildLayout() {
  const colliders = []; // {x0,x1,z0,z1}
  const box = (cx, cz, hx, hz) => colliders.push({ x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz });
  const shelves = [];
  for (let i = 0; i < 6; i++) shelves.push({ x: -28.6 + i * 4.6 });
  for (let i = 0; i < 6; i++) shelves.push({ x: 5.6 + i * 4.6 });
  shelves.forEach((s, i) => { s.z0 = -14.5; s.z1 = 4.5; s.cat = CATS[i % CATS.length]; box(s.x, -5, 0.65, 9.5); });
  const wallShelf = { x: HX - 1.4, z0: -17, z1: 5.5 }; colliders.push({ x0: HX - 2, x1: HX, z0: -17, z1: 5.5 });
  const fridges = { z: -HZ + 0.8, x0: -HX + 4, x1: HX - 4 }; box(0, -HZ + 0.8, HX - 4, 0.8);
  const counters = []; for (let i = 0; i < 7; i++) { const c = { x: -27 + i * 5.4, z: 14 }; counters.push(c); box(c.x, c.z, 0.55, 2.1); }
  const bins = []; for (let i = 0; i < 5; i++) { const b = { x: -HX + 3.4, z: -13 + i * 4.6 }; bins.push(b); box(b.x, b.z, 1.25, 1.25); }
  const pillars = [[0, -11.8], [0, -1.7], [-20.4, 9], [0, 9], [20.4, 9], [-20.4, -18.5], [20.4, -18.5], [-20.4, 19.5], [0, 19.5]];
  pillars.forEach(([x, z]) => box(x, z, 0.4, 0.4));
  const carts = [[8.5, 21.4, 0], [8.95, 21.4, 0], [9.4, 21.4, 0], [9.85, 21.4, 0], [-17.1, -2, 0.3], [21.7, 0.8, -0.4], [-25.5, 8.2, 1.2], [28, -18.3, 2]];
  colliders.push({ x0: 8.1, x1: 10.25, z0: 20.8, z1: 22.0 });
  carts.slice(4).forEach(([x, z, r]) => { const c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r)); box(x, z, 0.35 * c + 0.55 * s, 0.55 * c + 0.35 * s); });
  const signs = [[-3.4, 8], [3.4, -18.5], [25.5, 10], [-10.2, 18.8]];
  signs.forEach(([x, z]) => box(x, z, 0.3, 0.3));
  return { colliders, shelves, wallShelf, fridges, counters, bins, pillars, carts, signs };
}

// ---------------------------------------------------------------- الباحة الخارجية (قدّام المحل: الرصيف + المواقف)
// الجدار الأمامي على z=24..24.4، والباب الزجاجي x من 13 لـ27. المسار قدّام الباب (x 14..26، z<29) بدون عوائق.
export const YARD = { x0: -44, x1: 44, z0: 24.4, z1: 50 };
export function yardLayout() {
  const colliders = [];
  const box = (cx, cz, hx, hz) => colliders.push({ x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz });
  const trees = []; for (let x = -HX - 4; x <= HX + 4; x += 7) trees.push([x, HZ + 6.5]);
  trees.forEach(([x, z]) => box(x, z, 0.2, 0.2));
  const R = rng(78), cars = [];
  for (let x = -HX + 2; x <= HX - 2; x += 3.1) { if (R() < 0.45) cars.push([x, HZ + 14, 0]); if (R() < 0.45) cars.push([x, HZ + 21, Math.PI]); }
  cars.forEach(([x, z]) => box(x, z, 0.95, 2.2));
  const benches = [-34, -22, -6, 6, 34].map(x => [x, 27.6, 0]);
  benches.forEach(([x, z]) => box(x, z, 0.9, 0.3));
  const planters = [-40, -28, -14, 0, 30, 40].map(x => [x, 27.6]);
  planters.forEach(([x, z]) => box(x, z, 0.6, 0.6));
  const lamps = []; for (let x = -42; x <= 42; x += 12) lamps.push([x, 33]);
  lamps.forEach(([x, z]) => box(x, z, 0.15, 0.15));
  const bins = [-36, -12, 12, 36].map(x => [x, 33.6]);
  bins.forEach(([x, z]) => box(x, z, 0.3, 0.3));
  return { colliders, trees, cars, benches, planters, lamps, bins };
}

export function levelLayout(id) {
  if (id === 'yard') return { id, bounds: { ...YARD }, start: { x: 20, z: 27 }, startYaw: 0, ...yardLayout() };
  return { ...buildLayout(), id: 'supermarket', bounds: { x0: -HX, x1: HX, z0: -HZ, z1: HZ }, start: { ...START }, startYaw: START_YAW };
}

// ---------------------------------------------------------------- حفظ الليفل اللي وصله المذيع (بدون انتهاء)
export const LEVEL_KEY = 'robo-cleaner-level';
export function loadLevel() {
  try { const v = JSON.parse(localStorage.getItem(LEVEL_KEY) || 'null'); if (v && LEVELS.some(l => l.id === v.level)) return v.level; } catch (e) {}
  return 'supermarket';
}
export function saveLevel(id) { try { localStorage.setItem(LEVEL_KEY, JSON.stringify({ level: id })); } catch (e) {} }
export function clearLevel() { try { localStorage.removeItem(LEVEL_KEY); } catch (e) {} }

// روبوت التنظيف — الباحة الخارجية (الليفل 2): الكراسي وأعمدة الإنارة وأحواض الزرع وسلات الزبالة والسياج،
// وأوراق الشجر المتساقطة. كل ورقة مربوطة بخلية من شبكة الوساخة: لما تنظف خليتها تطير للمكنسة وتختفي.
// الشجر والسيارات ينرسمون من store3d.js (نفس صف الشجر والمواقف اللي قدّام المحل).
import * as THREE from 'three';

const LEAF_COLS = ['#c8752a', '#e0a63a', '#9c4a1c', '#b8892f', '#7d5a2a'];
export const LEAF_CAP = [600, 1000, 1600, 2400, 3000];   // حد الأوراق حسب مستوى الرسومات (0 ضعيف جداً .. 4 فائق)

export function mountYard(store, layout) {
  const { scene } = store;
  const g = new THREE.Group(); scene.add(g);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const inst = (geo, mat, items, place) => {
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, i) => { place(it, i); im.setMatrixAt(i, m4); });
    im.castShadow = true; im.receiveShadow = true; g.add(im); return im;
  };
  const at = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) => m4.compose(v.set(x, y, z), q.setFromEuler(e.set(0, ry, 0)), sc.set(sx, sy, sz));

  // كراسي: مقعد + ظهر خشب، ورجلين حديد
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a6a3f, roughness: 0.8 }), iron = new THREE.MeshStandardMaterial({ color: 0x2f3338, roughness: 0.5, metalness: 0.6 });
  inst(new THREE.BoxGeometry(1.8, 0.07, 0.5), wood, layout.benches, ([x, z, ry]) => at(x, 0.46, z, ry));
  inst(new THREE.BoxGeometry(1.8, 0.36, 0.06), wood, layout.benches, ([x, z, ry]) => at(x - Math.sin(ry) * 0.24, 0.72, z - Math.cos(ry) * 0.24, ry));
  const legs = layout.benches.flatMap(([x, z, ry]) => [-0.75, 0.75].map(d => [x + Math.cos(ry) * d, z - Math.sin(ry) * d, ry]));
  inst(new THREE.BoxGeometry(0.07, 0.46, 0.46), iron, legs, ([x, z, ry]) => at(x, 0.23, z, ry));

  // أعمدة إنارة
  inst(new THREE.CylinderGeometry(0.07, 0.11, 4.4, 8), iron, layout.lamps, ([x, z]) => at(x, 2.2, z));
  inst(new THREE.BoxGeometry(0.5, 0.16, 0.5), iron, layout.lamps, ([x, z]) => at(x, 4.45, z));
  inst(new THREE.BoxGeometry(0.4, 0.05, 0.4), new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffe9a8, emissiveIntensity: 0.8 }), layout.lamps, ([x, z]) => at(x, 4.35, z));

  // أحواض زرع: حوض إسمنت + شجيرة
  inst(new THREE.BoxGeometry(1.2, 0.55, 1.2), new THREE.MeshStandardMaterial({ color: 0xb9b2a6, roughness: 0.9 }), layout.planters, ([x, z]) => at(x, 0.275, z));
  inst(new THREE.IcosahedronGeometry(0.62, 1), new THREE.MeshStandardMaterial({ color: 0x5c8f3a, roughness: 0.85, flatShading: true }), layout.planters, ([x, z]) => at(x, 0.85, z, 0, 1, 0.8, 1));

  // سلات زبالة
  inst(new THREE.CylinderGeometry(0.3, 0.26, 0.9, 12), new THREE.MeshStandardMaterial({ color: 0x2e5e3e, roughness: 0.6, metalness: 0.3 }), layout.bins, ([x, z]) => at(x, 0.45, z));

  // سياج واطي على حدود الباحة (ما عدا جهة المحل): أعمدة كل مترين + حاجزين
  const { x0, x1, z0, z1 } = layout.bounds, posts = [];
  for (let x = x0; x <= x1 + 0.01; x += 2) posts.push([x, z1]);
  for (let z = z0 + 1.6; z < z1; z += 2) posts.push([x0, z], [x1, z]);
  const fence = new THREE.MeshStandardMaterial({ color: 0xdedbd2, roughness: 0.6, metalness: 0.2 });
  inst(new THREE.BoxGeometry(0.1, 0.8, 0.1), fence, posts, ([x, z]) => at(x, 0.4, z));
  const rails = [];
  for (const y of [0.35, 0.7]) rails.push([(x0 + x1) / 2, y, z1, x1 - x0, 0.06], [x0, y, (z0 + z1) / 2, 0.06, z1 - z0], [x1, y, (z0 + z1) / 2, 0.06, z1 - z0]);
  inst(new THREE.BoxGeometry(1, 1, 1), fence, rails, ([x, y, z, w, d]) => m4.compose(v.set(x, y, z), q.identity(), sc.set(w, 0.06, d)));

  return { group: g, leaves: makeLeaves(store, layout) };
}

// ---------------------------------------------------------------- أوراق الشجر
function makeLeaves(store, layout) {
  const MAX = LEAF_CAP[LEAF_CAP.length - 1];
  const geo = new THREE.PlaneGeometry(1, 0.62); geo.rotateX(-Math.PI / 2);
  { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Math.abs(p.getX(i)) * 0.18); }   // مطوية من النص
  geo.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), MAX);
  mesh.receiveShadow = true; mesh.frustumCulled = false; store.scene.add(mesh);
  const col = new THREE.Color(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  for (let i = 0; i < MAX; i++) { mesh.setColorAt(i, col.set(LEAF_COLS[i % LEAF_COLS.length]).offsetHSL(0, 0, ((i * 37) % 11 - 5) * 0.012)); mesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); }
  // كل ورقة: الخلية، المكان، الدوران، الحجم، الحالة (0 مخفية، 1 على الأرض، 2 تطير)
  const L = Array.from({ length: MAX }, () => ({ s: 0, cell: -1, x: 0, z: 0, y: 0.03, ry: 0, tilt: 0, size: 0.15, t: 0, wait: 0, fx: 0, fz: 0 }));
  let cap = MAX, shown = 0, dirtyM = true;
  const cellXZ = (mask, i) => { const c = i % mask.W, r = (i - c) / mask.W; return [mask.x0 + (c + 0.5) / mask.RES, mask.z0 + (r + 0.5) / mask.RES]; };
  const place = (k) => { const l = L[k]; mesh.setMatrixAt(k, m4.compose(v.set(l.x, l.y, l.z), q.setFromEuler(e.set(l.tilt, l.ry, l.tilt * 0.6)), sc.setScalar(l.size))); dirtyM = true; };
  const hide = (k) => { L[k].s = 0; mesh.setMatrixAt(k, m4.makeScale(0, 0, 0)); dirtyM = true; };
  const put = (k, mask, cell, wait) => {
    const l = L[k], [x, z] = cellXZ(mask, cell);
    Object.assign(l, { s: 1, cell, x: x + (Math.random() - 0.5) * 0.08, z: z + (Math.random() - 0.5) * 0.08, y: 0.025 + Math.random() * 0.015, ry: Math.random() * Math.PI * 2, tilt: (Math.random() - 0.5) * 0.3, size: 0.12 + Math.random() * 0.08, wait });
    place(k);
  };
  const treeNear = (x, z) => layout.trees.some(([tx, tz]) => (tx - x) ** 2 + (tz - z) ** 2 < 9);
  return {
    // يوزّع الأوراق على خلايا وسخة، أكثفها تحت الشجر (3 متر)
    scatter(grid, mask, maxLeaves) {
      cap = Math.max(0, Math.min(MAX, maxLeaves | 0));
      for (let k = 0; k < MAX; k++) if (L[k].s) hide(k);
      const N = grid.length; let k = 0, tries = 0;
      while (k < cap && tries < cap * 40) {
        tries++;
        const i = (Math.random() * N) | 0; if (grid[i] < 2) continue;
        const [x, z] = cellXZ(mask, i);
        if (!treeNear(x, z) && Math.random() > 0.3) continue;
        put(k++, mask, i, 0);
      }
    },
    clear() { for (let k = 0; k < MAX; k++) if (L[k].s) hide(k); },
    // الورقة اللي نظفت خليتها: القريبة تطير للمكنسة، والبعيدة (نظفت لحالها) تصغر بمكانها
    update(dt, grid, pose) {
      shown = 0;
      for (let k = 0; k < MAX; k++) {
        const l = L[k]; if (!l.s) continue;
        if (l.s === 1) {
          shown++;
          if (l.wait > 0) { l.wait -= dt; continue; }
          if (grid[l.cell] >= 2) continue;
          l.s = 2; l.t = 0; l.fx = l.x; l.fz = l.z; l.far = (pose.x - l.x) ** 2 + (pose.z - l.z) ** 2 > 16; shown--;
        }
        l.t += dt; const u = Math.min(1, l.t / 0.35);
        if (!l.far) { l.x = l.fx + (pose.x - l.fx) * u * u; l.z = l.fz + (pose.z - l.fz) * u * u; l.y = 0.03 + Math.sin(u * Math.PI) * 0.35; l.ry += dt * 14; }
        const sz = l.size; l.size = sz * (1 - u * 0.9); place(k); l.size = sz;
        if (u >= 1) hide(k);
      }
      if (dirtyM) { mesh.instanceMatrix.needsUpdate = true; dirtyM = false; }
    },
    // أوراق جديدة مع رش التخريب (تنتظر ثانية لين يوصل الطين لخليتها)
    addAt(cells, mask) {
      let want = Math.min(60, Math.ceil(cells.length / 40));
      for (let k = 0; k < cap && want > 0; k++) if (!L[k].s) { put(k, mask, cells[(Math.random() * cells.length) | 0], 1.2); want--; }
    },
    count() { let n = 0; for (let k = 0; k < MAX; k++) if (L[k].s === 1) n++; return n; },
  };
}

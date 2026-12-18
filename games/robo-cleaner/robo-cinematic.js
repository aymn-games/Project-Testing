// روبوت التنظيف — المشهد السينمائي بين الليفلين: عامل يجي للمكنسة ويشيلها، ويطلع فيها من باب المحل
// الزجاجي ويحطها بالباحة، والكاميرا تلحقه. العامل شخصية المنصة المشتركة (makeVrmRig) بشكل ثابت:
// جاكيت شغل برتقالي وكاب وبنطلون كحلي. يتخطّى بزر «تخطي» أو Space/Enter أو زر A بيد التحكم.
import * as THREE from 'three';
// شخصيات المنصة تتحمّل وقت المشهد (مو مع اللعبة): لو ما تحمّلت لأي سبب، اللعبة تشتغل عادي والمشهد يتخطّى للباحة
let vrmP = null;
const loadVrm = () => vrmP || (vrmP = import('../../js/agp-vrm-characters.js').catch(() => null));

export const CINE_LEN = 7.2;   // ثواني (بعد ثانيتين شاشة الفوز)
const WORKER_H = 1.9, RIG_H = 2.69;   // طول العامل بالمتر، وطول شخصية الولد الأصلي
const smooth = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
const lerp = (a, b, u) => a + (b - a) * u;

function workerLook(seededLook) {
  const lk = seededLook('robo-worker', false);
  // جاكيت شغل برتقالي (outfit 3) + بنطلون كحلي (bottom 2) + بوت (shoes 1) + كاب (hair 5)
  return { ...lk, girl: 0, hair: 5, hairC: 0, outfit: 3, shirt: '#e8742a', pants: '#2b3a55', bottom: 2, shoes: 1, shoeC: '#5a3a22', accs: 0 };
}

// from: {x,z,yaw} مكان المكنسة الحين · door: {x,z} نص باب المحل · to: {x,z,yaw} بداية الليفل الجاي
// free(x,z): يرجع true لو المكان فاضي (للمكان اللي يدخل منه العامل)
export function playCinematic(store, { from, door, to, free = () => true }) {
  const { scene, robotRoot, camera } = store;
  let finished = false, raf = 0, resolveDone;
  const done = new Promise(r => { resolveDone = r; });

  let rig = null, B = {};   // العامل: ينبني لما تتحمّل الشخصيات (loadVrm)
  // تغطية سوداء خفيفة للانتقال من داخل المحل للباب
  const veil = document.createElement('div');
  veil.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:15;transition:none';
  document.body.appendChild(veil);

  // يدخل من جنب المكنسة (أول مكان فاضي على بعد 3.2 متر)
  let sx = from.x, sz = from.z;
  for (let k = 0; k < 16; k++) {
    const a = from.yaw + Math.PI / 2 + k * Math.PI / 8, x = from.x + Math.sin(a) * 3.2, z = from.z + Math.cos(a) * 3.2;
    if (free(x, z)) { sx = x; sz = z; break; }
  }
  const pickYaw = Math.atan2(from.x - sx, from.z - sz);
  const hold = { x: from.x, z: from.z, yaw: from.yaw };   // مكان الوقفة عند المكنسة (قبلها بـ0.75)
  hold.x = from.x - Math.sin(pickYaw) * 0.75; hold.z = from.z - Math.cos(pickYaw) * 0.75;
  // الباب فيه إطار بالنص (x=20): العامل يعدّي بين الإطارين، وبعد ما يطلع يميل لنقطة البداية
  const inX = door.x + 1.75, inZ = door.z - 2.6, outZ = to.z - 0.8;

  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const camT = new THREE.Vector3(), lookT = new THREE.Vector3();
  store.camOverride = cam; store.poseLocked = true;
  cam.pos.copy(camera.position); { const d = new THREE.Vector3(); camera.getWorldDirection(d); cam.look.copy(camera.position).addScaledVector(d, 4); }

  let t = 0, last = performance.now();
  const glass = store.doorGlass;
  function setWorker(x, z, yaw, anim, speed) {
    if (!rig) return;
    rig.root.position.set(x, 0, z); rig.root.rotation.y = yaw;
    rig.play(anim); if (anim === 1 && rig.setSpeed) rig.setSpeed(speed || 1.3);
  }
  // انحناء الظهر ومد اليدين (فوق حركة الوقوف/المشي)
  function pose(bend, carry) {
    // قيمة مطلقة (مو إضافة): حركة الوقوف ما تحرّك الظهر، فالإضافة كانت تتراكم كل فريم
    if (B.Spine) B.Spine.rotation.x = bend * 0.55;
    if (B.Spine1) B.Spine1.rotation.x = bend * 0.25;
    for (const [s, side] of [['Right', -1], ['Left', 1]]) {
      const arm = B[s + 'Arm'], fore = B[s + 'ForeArm'];
      if (arm && carry > 0) { arm.rotation.x = lerp(arm.rotation.x, -1.05 - bend * 0.4, carry); arm.rotation.z = lerp(arm.rotation.z, side * 1.25, carry); arm.rotation.y = lerp(arm.rotation.y, 0, carry); }
      if (fore && carry > 0) fore.rotation.x = lerp(fore.rotation.x, -0.35, carry);
    }
  }
  // المكنسة بيد العامل: قدّامه بارتفاع الصدر (y=0 لما تكون على الأرض)
  function vacuumAt(wx, wz, wyaw, lift) {
    const fx = Math.sin(wyaw), fz = Math.cos(wyaw);
    robotRoot.position.set(wx + fx * lerp(0.75, 0.5, lift), lerp(0, 0.95, lift), wz + fz * lerp(0.75, 0.5, lift));
    robotRoot.rotation.set(-0.15 * lift, wyaw, 0);
  }
  function camFollow(dt, k = 3) {
    const kk = 1 - Math.exp(-dt * k); cam.pos.lerp(camT, kk); cam.look.lerp(lookT, kk);
  }

  function step() {
    if (finished) return;
    raf = requestAnimationFrame(step);
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    let wx, wz, wyaw, bend = 0, carry = 0, lift = 0;
    if (t < 1.4) {                       // يمشي للمكنسة
      const u = smooth(t / 1.4); wx = lerp(sx, hold.x, u); wz = lerp(sz, hold.z, u); wyaw = pickYaw;
      setWorker(wx, wz, wyaw, 1, 1.6);
      robotRoot.position.set(from.x, 0, from.z); robotRoot.rotation.set(0, from.yaw, 0);
      camT.set(from.x + Math.sin(pickYaw + 1.9) * 3.4, 2.1, from.z + Math.cos(pickYaw + 1.9) * 3.4); lookT.set(from.x, 0.7, from.z);
      if (t < dt * 1.5) { cam.pos.copy(camT); cam.look.copy(lookT); }
      camFollow(dt, 2.5);
    } else if (t < 2.3) {                // ينحني ويشيلها
      const u = (t - 1.4) / 0.9; wx = hold.x; wz = hold.z; wyaw = pickYaw;
      bend = Math.sin(Math.min(1, u) * Math.PI); carry = smooth(u * 1.6); lift = smooth((u - 0.35) / 0.65);
      setWorker(wx, wz, wyaw, 0);
      vacuumAt(wx, wz, wyaw, lift);
      camFollow(dt, 2.5);
      veil.style.opacity = String(smooth((t - 2.05) / 0.25));
    } else if (t < 5.3) {                // يطلع من الباب للباحة
      const u = (t - 2.3) / 3.0; wz = lerp(inZ, outZ, smooth(u)); wx = lerp(inX, to.x, smooth((wz - door.z - 0.6) / (outZ - door.z - 0.6))); wyaw = 0; carry = 1; lift = 1;
      setWorker(wx, wz, wyaw, 1, 1.45);
      vacuumAt(wx, wz, wyaw, 1);
      veil.style.opacity = String(1 - smooth((t - 2.3) / 0.3));
      if (glass) glass.visible = !(wz > door.z - 1.2 && wz < door.z + 1.0);   // الباب ينفتح وهو يعدّي
      camT.set(door.x + 3.6, 2.3, door.z + 4.6); lookT.set(wx, 1.0, wz);
      if (t - dt < 2.3) { cam.pos.copy(camT); cam.look.copy(lookT); }
      camFollow(dt, 3);
    } else if (t < 6.1) {                // يحطها بالأرض
      const u = (t - 5.3) / 0.8; wx = to.x; wz = outZ; wyaw = 0;
      bend = Math.sin(Math.min(1, u) * Math.PI); carry = 1 - smooth((u - 0.7) / 0.3); lift = 1 - smooth(u / 0.75);
      setWorker(wx, wz, wyaw, 0);
      vacuumAt(wx, wz, wyaw, lift);
      if (lift <= 0.001) { robotRoot.position.set(to.x, 0, to.z); robotRoot.rotation.set(0, to.yaw, 0); }
      lookT.set(to.x, 0.4, to.z); camFollow(dt, 3);
    } else if (t < CINE_LEN) {           // يبعد، والكاميرا ترجع ورا المكنسة
      const u = (t - 6.1) / (CINE_LEN - 6.1); wx = to.x + 0.9 + smooth(u) * 3.2; wz = outZ - 0.4; wyaw = Math.PI / 2;
      setWorker(wx, wz, wyaw, 1, 1.4);
      robotRoot.position.set(to.x, 0, to.z); robotRoot.rotation.set(0, to.yaw, 0);
      camT.set(to.x - Math.sin(to.yaw) * 1.75, 1.05, to.z - Math.cos(to.yaw) * 1.75);
      lookT.set(to.x + Math.sin(to.yaw) * 2.4, 0.12, to.z + Math.cos(to.yaw) * 2.4);
      camFollow(dt, 4);
    } else { finish(); return; }
    if (rig) { rig.update(dt); pose(bend, carry); }
  }

  function finish() {
    if (finished) return; finished = true;
    cancelAnimationFrame(raf);
    if (rig) { scene.remove(rig.root); if (rig.dispose) try { rig.dispose(); } catch (e) {} }
    veil.remove();
    if (glass) glass.visible = true;
    robotRoot.position.set(to.x, 0, to.z); robotRoot.rotation.set(0, to.yaw, 0);
    store.camOverride = null; store.poseLocked = false;
    resolveDone();
  }
  loadVrm().then(async (V) => {
    if (finished) return;
    try {
      await V.loadModels();
      rig = V.makeVrmRig(null, { n: 7, look: workerLook(V.seededLook) });
      rig.root.scale.setScalar(WORKER_H / RIG_H); scene.add(rig.root); B = rig.bones || {};
    } catch (e) { rig = null; }
    if (finished) { if (rig) scene.remove(rig.root); return; }
    if (!rig) { finish(); return; }   // بدون العامل: على طول للباحة
    last = performance.now(); raf = requestAnimationFrame(step);
  });
  return { done, skip: finish, get t() { return t; } };
}

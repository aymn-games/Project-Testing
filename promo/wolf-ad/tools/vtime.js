// وقت افتراضي داخل الصفحة: السكربت هو اللي يقدّم الساعة، إطار إطار.
// يستبدل performance.now و Date.now و setTimeout/setInterval و requestAnimationFrame،
// ويمسك حركات CSS (getAnimations) على نفس الساعة. يُحقن قبل أي سكربت بالصفحة (addInitScript).
(() => {
  if (window.__vt) return;
  const realST = window.setTimeout.bind(window), realNow = performance.now.bind(performance), D0 = Date.now();
  const yieldReal = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  let now = 0, tid = 1, rid = 1, rafs = [];
  const timers = new Map();
  performance.now = () => now;
  Date.now = () => D0 + now;
  const RD = Date; window.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(D0 + now); } static now() { return D0 + now; } };
  window.setTimeout = (f, d, ...a) => { const id = tid++; timers.set(id, { f, at: now + Math.max(0, +d || 0), a, seq: id }); return id; };
  window.setInterval = (f, d, ...a) => { const id = tid++; d = Math.max(1, +d || 0); timers.set(id, { f, at: now + d, a, iv: d, seq: id }); return id; };
  window.clearTimeout = window.clearInterval = id => { timers.delete(id); };
  window.requestAnimationFrame = f => { const id = rid++; rafs.push({ id, f }); return id; };
  window.cancelAnimationFrame = id => { rafs = rafs.filter(r => r.id !== id); };
  const anims = new WeakMap();
  function syncCss() {
    for (const a of document.getAnimations()) {
      let s = anims.get(a);
      if (s == null) { s = now - (a.currentTime || 0); anims.set(a, s); }
      try { a.pause(); a.currentTime = Math.max(0, now - s); } catch (e) { }
    }
  }
  async function runTimersUntil(t) {
    for (let guard = 0; guard < 100000; guard++) {
      let best = null;
      for (const [id, x] of timers) if (x.at <= t && (!best || x.at < best[1].at || (x.at === best[1].at && x.seq < best[1].seq))) best = [id, x];
      if (!best) break;
      const [id, x] = best; now = Math.max(now, x.at);
      if (x.iv) { x.at += x.iv; x.seq = tid++; } else timers.delete(id);
      try { typeof x.f === 'function' ? x.f(...x.a) : eval(x.f); } catch (e) { console.error('vt timer', e); }
      await yieldReal();
    }
    now = Math.max(now, t);
  }
  window.__vt = {
    get now() { return now; },
    /** يقدّم الساعة ms ملي ثانية، ويشغّل التايمرات بوقتها، وبعدها إطار رسم واحد */
    async step(ms) {
      await runTimersUntil(now + ms);
      const list = rafs; rafs = [];
      for (const r of list) { try { r.f(now); } catch (e) { console.error('vt raf', e); } }
      await yieldReal(); syncCss();
    },
    syncCss, realNow, realST, yieldReal,
  };
})();

// (crew-base.js inlined below)
// CrewBase: one shared space-crew body for all platform games.
// Local coords face right (+x); origin at body center-bottom area; feet ≈ y 28, head top ≈ y -31.
// draw(ctx,{color,face,t,state:'idle'|'walk'|'run',alpha, behind(ctx,A), front(ctx,A)})
(function(){
  // جسم «متين»: حدود سميكة بلون داكن من لون الشخصية، إضاءة من فوق قدّام (تدرّج دائري + لمعة + ضوء حافة + ظل سفلي)،
  // خوذة بإطار سميك وزجاج فيه انعكاس، أحذية وقفازات. والحركة مرنة: ضغط ومط مع كل خطوة، تمايل، تنفّس، وأرجحة أوسع للأيدي.
  // نقاط التثبيت (A) نفسها، فكل الإكسسوارات والملابس تركب بنفس أماكنها.
  const LW=3.2;
  function rgb(h){ h=String(h||'#ef4444').replace('#',''); if(h.length===3) h=h.split('').map(x=>x+x).join(''); return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)]; }
  function shade(h,k){ if(/^rgb/.test(h)){ const m=h.match(/\d+/g).map(Number); h='#'+m.slice(0,3).map(v=>v.toString(16).padStart(2,'0')).join(''); }
    let [r,g,b]=rgb(h); const T=k>0?255:0,a=Math.abs(k);
    r=Math.round(r+(T-r)*a); g=Math.round(g+(T-g)*a); b=Math.round(b+(T-b)*a); return 'rgb('+r+','+g+','+b+')'; }
  function rgba(h,a){ if(/^rgb\(/.test(h)) return h.replace('rgb(','rgba(').replace(')',','+a+')'); const [r,g,b]=rgb(h); return 'rgba('+r+','+g+','+b+','+a+')'; }
  // لون الحدود: أغمق كثير من لون الشخصية (يعطي سماكة وفخامة بدل الأسود الشفاف)
  function ink(c){ return shade(c,-.74); }
  function rr(ctx,x,y,w,h,r){ ctx.beginPath(); if(ctx.roundRect) ctx.roundRect(x,y,w,h,r); else { ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); } }
  const A={ body:{cx:0,cy:-15,rx:23.5,ry:38.5}, headTop:-53, visor:{x:-7,y:-44,w:32,h:21,cx:9,cy:-34}, chestY:-6, hipY:14, feetY:40, backX:-23, frontX:21 };
  function pose(t,state){
    const mv=state==='walk'||state==='run', run=state==='run', ph=run?t/85:state==='walk'?t/130:0;
    return { t, mv, ph, bob:mv?-Math.abs(Math.sin(ph))*(run?3.6:2.6):Math.sin(t/650)*.8, lean:run?.1:mv?.035:0,
      // ضغط ومط: الجسم ينضغط لحظة نزول القدم ويتمدد بالقفزة · وبالوقوف تنفّس خفيف
      sq:mv?1-Math.cos(ph*2)*(run?.06:.045):1+Math.sin(t/650)*.018,
      sway:mv?Math.sin(ph)*(run?.05:.035):Math.sin(t/900)*.012,
      leg:s=>mv?{dx:Math.sin(ph+(s<0?0:Math.PI))*(run?7:5.2),lift:Math.max(0,Math.cos(ph+(s<0?0:Math.PI)))*(run?5.5:3.6)}:{dx:0,lift:0},
      arm:s=>mv?Math.sin(ph+(s<0?Math.PI:0))*(run?.9:.6):Math.sin(t/650+s)*.07 };
  }
  function bodyPath(ctx,B,inset){ const i=inset||0, l=B.cx-B.rx+i, r=B.cx+B.rx-i, t=B.cy-B.ry+i, bt=B.cy+B.ry-i, w=r-l, tr=w/2, br=Math.min(19,w/2), bg=4, sy=t+tr, ey=bt-br, my=(sy+ey)/2;
    ctx.beginPath(); ctx.moveTo(l,sy); ctx.arc(l+tr,sy,tr,Math.PI,0); ctx.bezierCurveTo(r+bg,my-12,r+bg,my+12,r,ey); ctx.quadraticCurveTo(r,bt,r-br,bt); ctx.lineTo(l+br,bt); ctx.quadraticCurveTo(l,bt,l,ey); ctx.bezierCurveTo(l-bg,my+12,l-bg,my-12,l,sy); ctx.closePath(); }
  // طرف (رجل/يد) سميك: تدرّج بالعرض + لمعة طولية + حدود داكنة
  function limb(ctx,x,y,w,h,rot,c1,c2,rad,ol){ ctx.save(); ctx.translate(x,y); ctx.rotate(rot); const g=ctx.createLinearGradient(-w/2,0,w/2,0); g.addColorStop(0,c2); g.addColorStop(.45,c1); g.addColorStop(1,c2); rr(ctx,-w/2,0,w,h,rad||w/2); ctx.fillStyle=g; ctx.fill();
    ctx.lineWidth=LW; ctx.strokeStyle=ol||'rgba(8,10,18,.8)'; ctx.stroke(); rr(ctx,-w/2+w*.28,2,w*.16,Math.max(2,h-6),w*.08); ctx.fillStyle='rgba(255,255,255,.14)'; ctx.fill(); ctx.restore(); }
  function draw(ctx,o){
    const c=o.color||'#ef4444', face=o.face<0?-1:1, P=pose(o.t||0,o.state||'idle'), B=A.body, OL=ink(c);
    ctx.save(); ctx.globalAlpha*=o.alpha==null?1:o.alpha; ctx.lineJoin='round'; ctx.lineCap='round';
    // ظل أرضي ناعم
    const sg=ctx.createRadialGradient(0,A.feetY+2,2,0,A.feetY+2,26); sg.addColorStop(0,'rgba(0,0,0,.42)'); sg.addColorStop(1,'rgba(0,0,0,0)');
    ctx.save(); ctx.translate(0,A.feetY+2); ctx.scale(1,.24); ctx.beginPath(); ctx.arc(0,0,25+P.bob*.8,0,7); ctx.restore(); ctx.fillStyle=sg; ctx.fill();
    ctx.scale(face,1);
    // الرجلين (الخلفية أول) + حذاء
    [-1,1].forEach(s=>{ const L=P.leg(s), X=s*10+L.dx, Y=8+P.bob*.4, H=A.feetY-8-L.lift, back=s<0;
      limb(ctx,X,Y,17,H,0,shade(c,back?-.22:0),shade(c,back?-.5:-.36),6,OL);
      if(o.legColor){ const lc=o.legColor; limb(ctx,X,Y,17,H*(o.legCover||1),0,shade(lc,back?-.22:0),shade(lc,back?-.5:-.36),6,ink(lc)); }
      if(o.legDeco) { ctx.save(); o.legDeco(ctx,X,Y,17,H,s); ctx.restore(); }
      const by=Y+H-7; rr(ctx,X-9.5,by,19+(back?0:2),8,4); const bg=ctx.createLinearGradient(0,by,0,by+8); bg.addColorStop(0,back?'#3a3f4b':'#4b5262'); bg.addColorStop(1,'#14161c'); ctx.fillStyle=bg; ctx.fill(); ctx.lineWidth=LW*.8; ctx.strokeStyle='rgba(8,10,18,.85)'; ctx.stroke();
      ctx.fillStyle='rgba(255,255,255,.18)'; ctx.fillRect(X-6,by+1.6,10,1.4); });
    const ac=o.armColor||c;
    ctx.translate(0,P.bob); ctx.rotate(P.lean+P.sway);
    // ضغط ومط حول الورك (حجم الجسم ثابت تقريباً)
    ctx.translate(0,A.hipY); ctx.scale(1+(1-P.sq)*.9,P.sq); ctx.translate(0,-A.hipY);
    if(o.behind) o.behind(ctx,A,P);
    limb(ctx,A.backX+1,-11,11,18,.25+P.arm(-1),shade(ac,-.35),shade(ac,-.6),null,ink(ac));
    // الجسم
    bodyPath(ctx,B);
    const lx=-6, ly=B.cy-B.ry*.42, g=ctx.createRadialGradient(lx,ly,2,lx+4,ly+8,B.ry*1.55);
    g.addColorStop(0,shade(c,.42)); g.addColorStop(.28,shade(c,.14)); g.addColorStop(.62,c); g.addColorStop(1,shade(c,-.42)); ctx.fillStyle=g; ctx.fill();
    ctx.save(); ctx.clip();
      const bk=ctx.createLinearGradient(B.cx-B.rx,0,B.cx+B.rx,0); bk.addColorStop(0,'rgba(0,0,0,.30)'); bk.addColorStop(.35,'rgba(0,0,0,0)'); bk.addColorStop(.85,'rgba(0,0,0,0)'); bk.addColorStop(1,'rgba(0,0,0,.18)'); ctx.fillStyle=bk; ctx.fillRect(B.cx-B.rx-2,B.cy-B.ry-2,B.rx*2+4,B.ry*2+4);
      ctx.beginPath(); ctx.ellipse(1,B.cy+B.ry+3,30,13,0,0,7); ctx.fillStyle='rgba(0,0,0,.26)'; ctx.fill();
      // ضوء حافة خلفي (يبيّن السماكة) + انعكاس خفيف تحت
      ctx.beginPath(); ctx.moveTo(B.cx-B.rx+2.5,B.cy+10); ctx.lineTo(B.cx-B.rx+2.5,B.cy-B.ry+B.rx); ctx.arc(B.cx,B.cy-B.ry+B.rx,B.rx-2.5,Math.PI,Math.PI*1.38); ctx.strokeStyle=rgba(shade(c,.55),.42); ctx.lineWidth=3; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0,B.cy+B.ry-2,18,3.5,0,0,7); ctx.fillStyle=rgba(shade(c,.3),.18); ctx.fill();
      // درزة الحزام
      ctx.beginPath(); ctx.moveTo(B.cx-B.rx,A.hipY-5); ctx.quadraticCurveTo(0,A.hipY-1.5,B.cx+B.rx,A.hipY-5); ctx.strokeStyle=rgba(shade(c,-.55),.55); ctx.lineWidth=1.8; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(B.cx-B.rx,A.hipY-3.2); ctx.quadraticCurveTo(0,A.hipY+.3,B.cx+B.rx,A.hipY-3.2); ctx.strokeStyle='rgba(255,255,255,.10)'; ctx.lineWidth=1; ctx.stroke();
      // لمعة فوق
      ctx.beginPath(); ctx.ellipse(-3,B.cy-B.ry+10,10,5.5,-.35,0,7); ctx.fillStyle='rgba(255,255,255,.22)'; ctx.fill();
      ctx.beginPath(); ctx.ellipse(-6,B.cy-B.ry+8,3.6,2,-.35,0,7); ctx.fillStyle='rgba(255,255,255,.55)'; ctx.fill();
    ctx.restore();
    bodyPath(ctx,B); ctx.lineWidth=LW+.4; ctx.strokeStyle=OL; ctx.stroke();
    if(o.onBody) o.onBody(ctx,A,P);
    // الخوذة: إطار سميك + زجاج فيه انعكاس
    const V=A.visor;
    rr(ctx,V.x-3,V.y-3,V.w+6,V.h+6,(V.h+6)/2); const fg=ctx.createLinearGradient(0,V.y-3,0,V.y+V.h+3); fg.addColorStop(0,shade(c,.18)); fg.addColorStop(1,shade(c,-.45)); ctx.fillStyle=fg; ctx.fill(); ctx.lineWidth=LW; ctx.strokeStyle=OL; ctx.stroke();
    rr(ctx,V.x,V.y,V.w,V.h,V.h/2);
    const vg=ctx.createLinearGradient(0,V.y,0,V.y+V.h); vg.addColorStop(0,'#6d8fb8'); vg.addColorStop(.32,'#24395c'); vg.addColorStop(.7,'#0c1424'); vg.addColorStop(1,'#04070d'); ctx.fillStyle=vg; ctx.fill();
    ctx.save(); ctx.clip();
      ctx.beginPath(); ctx.ellipse(V.cx-1,V.y+V.h+3,22,8,0,0,7); ctx.fillStyle='rgba(56,189,248,.32)'; ctx.fill();
      const hz=ctx.createLinearGradient(0,V.y+V.h*.5,0,V.y+V.h*.62); hz.addColorStop(0,'rgba(186,230,253,0)'); hz.addColorStop(.5,'rgba(186,230,253,.22)'); hz.addColorStop(1,'rgba(186,230,253,0)'); ctx.fillStyle=hz; ctx.fillRect(V.x,V.y,V.w,V.h);
      ctx.beginPath(); ctx.ellipse(V.x+V.w*.62,V.y-6,V.w*.62,10,0,0,7); ctx.fillStyle='rgba(255,255,255,.10)'; ctx.fill();
    ctx.restore();
    rr(ctx,V.x+1,V.y+1,V.w-2,V.h-2,(V.h-2)/2); ctx.lineWidth=1.3; ctx.strokeStyle='rgba(147,197,253,.38)'; ctx.stroke();
    rr(ctx,V.x,V.y,V.w,V.h,V.h/2); ctx.lineWidth=LW*.75; ctx.strokeStyle='rgba(4,6,12,.95)'; ctx.stroke();
    rr(ctx,V.x+5,V.y+3.2,15,4,2); ctx.fillStyle='rgba(255,255,255,.62)'; ctx.fill();
    ctx.beginPath(); ctx.arc(V.x+V.w-6.5,V.y+5,2,0,7); ctx.fillStyle='rgba(255,255,255,.5)'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(V.x+6,V.y+V.h-4); ctx.quadraticCurveTo(V.cx,V.y+V.h-1.2,V.x+V.w-5,V.y+V.h-5); ctx.strokeStyle='rgba(125,211,252,.45)'; ctx.lineWidth=1.6; ctx.stroke();
    if(o.front) o.front(ctx,A,P);
    // اليد الأمامية + قفاز
    ctx.save(); ctx.translate(A.frontX-1,-10); ctx.rotate(-.2+P.arm(1)); limb(ctx,0,0,11,15,0,shade(ac,.05),shade(ac,-.35),null,ink(ac));
      ctx.beginPath(); ctx.arc(0,16,6.2,0,7); const hg=ctx.createRadialGradient(-2,14,1,0,16,7); hg.addColorStop(0,'#f8fafc'); hg.addColorStop(1,'#94a3b8'); ctx.fillStyle=hg; ctx.fill(); ctx.lineWidth=LW*.8; ctx.strokeStyle='rgba(8,10,18,.85)'; ctx.stroke(); ctx.restore();
    if(o.top) o.top(ctx,A,P);
    ctx.restore();
  }
  window.CrewBase={draw,shade,rr,bodyPath,anchors:A,pose};
})();

// Shared character + cosmetics renderer for محطة سهيل (Play, Join, Lobby, Wardrobe)
// كل القطع ترسم بإحداثيات الجسم نفسه (CrewBase.anchors) بدون تكبير أو إزاحة إضافية، فتركب على القبة والخوذة
// والجسم بالضبط، وتتحرك معه (ضغط ومط، تمايل). الوجه دائماً +x.
//   القبة: مركزها (0,-30) نصف قطرها 23.5 · قمّتها y=-53.5 · الخوذة x -7..25 y -44..-23 (الإطار -10..28 / -47..-20)
//   الخصر y≈8 · أسفل الجسم y=23.5 · اليد الأمامية من (20,-10) · اليد الخلفية من (-22,-11)
(function(){
  const HATS=[
    {id:'none',n:'بدون'},{id:'crown',n:'تاج'},{id:'cap',n:'كاب'},{id:'party',n:'حفلة'},{id:'chef',n:'شيف'},
    {id:'horns',n:'قرون'},{id:'halo',n:'هالة'},{id:'phones',n:'سماعات'},{id:'flower',n:'وردة'},{id:'beanie',n:'طاقية'},
    {id:'shmagh',n:'شماغ'},{id:'helmet',n:'خوذة'},{id:'tophat',n:'قبعة رسمية'},{id:'cowboy',n:'كاوبوي'},{id:'pirate',n:'قرصان'},{id:'wizard',n:'ساحر'},{id:'beret',n:'بيريه'},{id:'santa',n:'بابا نويل'},{id:'viking',n:'فايكنغ'},{id:'bandana',n:'باندانا'}];
  const ACCS=[
    {id:'none',n:'بدون'},{id:'shades',n:'نظارة شمسية'},{id:'glasses',n:'نظارة'},{id:'stache',n:'شنب'},{id:'mask',n:'كمامة'},{id:'bow',n:'فيونكة'},{id:'scarf',n:'وشاح'},{id:'monocle',n:'مونوكل'},{id:'beard',n:'لحية'},{id:'vr',n:'نظارة VR'},{id:'patch',n:'رقعة عين'},{id:'clown',n:'أنف مهرج'},{id:'blush',n:'خدود'}];
  const TOPS=[{id:'none',n:'بدون'},{id:'tee',n:'تيشيرت'},{id:'hoodie',n:'هودي'},{id:'suit',n:'بدلة'},{id:'thobe',n:'ثوب'},{id:'jersey',n:'قميص رياضي'},{id:'lab',n:'لاب كوت'},{id:'vest',n:'سترة أمان'},{id:'armor',n:'درع'},{id:'tux',n:'سموكن'},{id:'overall',n:'أفرول'},{id:'sweater',n:'كنزة مخططة'}];
  const PANTS=[{id:'none',n:'بدون'},{id:'jeans',n:'جينز'},{id:'black',n:'أسود'},{id:'khaki',n:'كاكي'},{id:'shorts',n:'شورت'},{id:'camo',n:'عسكري'},{id:'white',n:'أبيض'},{id:'track',n:'رياضي'}];
  const BACKS=[{id:'none',n:'بدون'},{id:'backpack',n:'شنطة'},{id:'cape',n:'عباءة'},{id:'wings',n:'أجنحة'},{id:'jetpack',n:'جت باك'},{id:'sword',n:'سيف'},{id:'balloon',n:'بالون'},{id:'tank',n:'خزان أكسجين'},{id:'guitar',n:'جيتار'}];
  const PANT_C={jeans:'#2f5fb3',black:'#262b36',khaki:'#b08a4e',shorts:'#c2410c',camo:'#55663a',white:'#eceef2',track:'#5b3fc4'};
  // لون الأكمام لكل لبس (اليدين)
  const ARM_C={tee:'#f3f4f6',hoodie:'#4b5563',suit:'#1f2a3d',thobe:'#f5f6f8',jersey:'#15803d',lab:'#f8fafc',vest:'#f97316',armor:'#a3aab5',tux:'#11151f',sweater:'#b91c1c',overall:null};

  const CB=()=>window.CrewBase;
  const sh=(c,k)=>CB().shade(c,k);
  const INK='rgba(10,12,20,.92)', LW=2.2, TAU=Math.PI*2, D={x:0,y:-30,r:23.5};
  const lg=(ctx,x0,y0,x1,y1,st)=>{ const g=ctx.createLinearGradient(x0,y0,x1,y1); st.forEach(s=>g.addColorStop(s[0],s[1])); return g; };
  const rg=(ctx,x0,y0,r0,x1,y1,r1,st)=>{ const g=ctx.createRadialGradient(x0,y0,r0,x1,y1,r1); st.forEach(s=>g.addColorStop(s[0],s[1])); return g; };
  const fs=(ctx,fill,stroke,lw)=>{ if(fill){ ctx.fillStyle=fill; ctx.fill(); } if(stroke){ ctx.lineWidth=lw||LW; ctx.strokeStyle=stroke; ctx.stroke(); } };
  const el=(ctx,x,y,rx,ry,rot)=>{ ctx.beginPath(); ctx.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),rot||0,0,TAU); };
  const ln=(ctx,pts,c,w)=>{ ctx.beginPath(); ctx.moveTo(pts[0],pts[1]); for(let i=2;i<pts.length;i+=2) ctx.lineTo(pts[i],pts[i+1]); ctx.strokeStyle=c; ctx.lineWidth=w; ctx.lineCap='round'; ctx.lineJoin='round'; ctx.stroke(); };
  const rr=(ctx,x,y,w,h,r)=>CB().rr(ctx,x,y,w,h,r);
  const dp=(a,r)=>({x:D.x+Math.cos(a)*(r||D.r),y:D.y+Math.sin(a)*(r||D.r)}); // نقطة على القبة
  const aAtY=(y,r,front)=>{ const s=Math.max(-1,Math.min(1,(y-D.y)/(r||D.r))); const a=Math.asin(s); return front?a:Math.PI-a; }; // زاوية على القبة عند ارتفاع y
  function star(ctx,x,y,r,n){ ctx.beginPath(); for(let i=0;i<(n||5)*2;i++){ const a=-Math.PI/2+i*Math.PI/(n||5), q=i%2?r*.45:r; ctx.lineTo(x+Math.cos(a)*q,y+Math.sin(a)*q); } ctx.closePath(); }
  function bodyClip(ctx,A,pad){ CB().bodyPath(ctx,A.body,pad?-pad:0); ctx.clip(); }
  // ظل يسقط على الجسم/الخوذة تحت حافة قبعة
  function castShadow(ctx,A,y,h,a,x0,x1){ ctx.save(); bodyClip(ctx,A); ctx.fillStyle=lg(ctx,0,y,0,y+h,[[0,'rgba(0,0,0,'+a+')'],[1,'rgba(0,0,0,0)']]); ctx.fillRect(x0==null?-40:x0,y,(x1==null?40:x1)-(x0==null?-40:x0),h); ctx.restore(); }
  // غطاء يلبس القبة: الحافة السفلية من الخلف (yB) للقدّام (yF) — للطاقية والكاب والباندانا والفايكنغ
  function capPath(ctx,r,yB,yF,bulge){ const aB=aAtY(yB,r,false), aF=aAtY(yF,r,true), pB=dp(aB,r), pF=dp(aF,r);
    ctx.beginPath(); ctx.moveTo(pB.x,pB.y); ctx.arc(D.x,D.y,r,aB,aF+TAU*(aF<aB?1:0),false); ctx.quadraticCurveTo((pB.x+pF.x)/2,(pB.y+pF.y)/2+(bulge||3),pB.x,pB.y); ctx.closePath(); return {pB,pF}; }
  function capEdge(ctx,r,yB,yF,bulge){ const pB=dp(aAtY(yB,r,false),r), pF=dp(aAtY(yF,r,true),r); ctx.beginPath(); ctx.moveTo(pB.x,pB.y); ctx.quadraticCurveTo((pB.x+pF.x)/2,(pB.y+pF.y)/2+(bulge||3),pF.x,pF.y); return {pB,pF}; }

  // ================= الراس =================
  function hat(ctx,id,A,P){
    const t=P.t||0;
    switch(id){
      case 'crown': { ctx.save(); ctx.translate(1,-50); ctx.rotate(.1);
        const pts=[[-15,2],[-17,-17],[-9,-8],[-4,-21],[0,-10],[4,-21],[9,-8],[17,-17],[15,2]];
        ctx.beginPath(); pts.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1])); ctx.quadraticCurveTo(0,6,-15,2); ctx.closePath();
        fs(ctx,lg(ctx,-16,0,16,0,[[0,'#b45309'],[.25,'#fbbf24'],[.45,'#fef3c7'],[.6,'#f59e0b'],[1,'#92400e']]),'#5b2a06',2);
        ctx.save(); ctx.clip(); ctx.fillStyle=lg(ctx,0,-6,0,4,[[0,'#7c2d12'],[1,'#b45309']]); ctx.beginPath(); ctx.moveTo(-17,-3); ctx.quadraticCurveTo(0,1,17,-3); ctx.lineTo(17,8); ctx.lineTo(-17,8); ctx.fill();
          ctx.strokeStyle='rgba(255,247,214,.55)'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(-15,-3.5); ctx.quadraticCurveTo(0,.5,15,-3.5); ctx.stroke(); ctx.restore();
        [[-17,-17],[-4,-21],[4,-21],[17,-17]].forEach(([x,y])=>{ el(ctx,x,y-1.5,2.4,2.4); fs(ctx,rg(ctx,x-.8,y-2.3,.2,x,y-1.5,2.6,[[0,'#fff'],[1,'#e2e8f0']]),'#5b2a06',.8); });
        [[-9,1.2,'#2563eb'],[0,2.4,'#dc2626'],[9,1.2,'#16a34a']].forEach(([x,y,c])=>{ el(ctx,x,y-1,x?2.4:3.2,x?2.8:3.6); fs(ctx,rg(ctx,x-1,y-2.2,.3,x,y-1,4,[[0,'#fff'],[.3,sh(c,.2)],[1,sh(c,-.5)]]),'#3b1a04',.8); });
        ctx.beginPath(); ctx.moveTo(-12,-10); ctx.lineTo(-11,-2); ctx.strokeStyle='rgba(255,255,255,.55)'; ctx.lineWidth=1.4; ctx.stroke();
        ctx.restore(); break; }
      case 'cap': { const C='#2453c7';
        castShadow(ctx,A,-47,9,.35,-4,34);
        // الحافة (البيك) لقدّام
        ctx.beginPath(); ctx.moveTo(10,-48.5); ctx.quadraticCurveTo(28,-52,38,-45.5); ctx.quadraticCurveTo(41,-41.5,36,-40); ctx.quadraticCurveTo(25,-42,12,-41.5); ctx.closePath();
        fs(ctx,lg(ctx,0,-50,0,-41,[[0,sh(C,.15)],[1,sh(C,-.45)]]),INK,LW);
        ctx.beginPath(); ctx.moveTo(16,-44.5); ctx.quadraticCurveTo(29,-46,39,-43.6); ctx.strokeStyle='rgba(255,255,255,.35)'; ctx.lineWidth=.9; ctx.setLineDash([1.6,1.6]); ctx.stroke(); ctx.setLineDash([]);
        capPath(ctx,25,-39,-46.5,2); fs(ctx,rg(ctx,-4,-56,2,0,-46,28,[[0,sh(C,.4)],[.45,C],[1,sh(C,-.45)]]),INK,LW);
        ctx.save(); capPath(ctx,25,-39,-46.5,2); ctx.clip(); ctx.strokeStyle='rgba(0,0,0,.28)'; ctx.lineWidth=1.1; [[-14,-37],[2,-47],[16,-48]].forEach(([x,y])=>{ ctx.beginPath(); ctx.moveTo(0,-55); ctx.quadraticCurveTo(x*.5,(y-55)/2-3,x,y); ctx.stroke(); });
          el(ctx,8,-50,5.5,4.2,.2); fs(ctx,'#f8fafc'); ctx.fillStyle='#2453c7'; ctx.font='900 6px sans-serif'; ctx.textAlign='center'; ctx.fillText('A',8,-47.8);
          capEdge(ctx,25,-39,-46.5,2); ctx.strokeStyle=sh(C,-.55); ctx.lineWidth=2.5; ctx.stroke(); ctx.restore();
        el(ctx,-.5,-55.2,2.4,1.5); fs(ctx,sh(C,-.2),INK,1); break; }
      case 'party': { ctx.save(); ctx.translate(0,-51); ctx.rotate(.18);
        ctx.beginPath(); ctx.moveTo(-12,2); ctx.lineTo(1,-34); ctx.lineTo(13,2); ctx.quadraticCurveTo(0,6,-12,2); ctx.closePath();
        fs(ctx,lg(ctx,-12,0,13,0,[[0,'#9d174d'],[.4,'#f472b6'],[1,'#831843']]),'#3b0a22',LW);
        ctx.save(); ctx.clip(); ['#fde047','#38bdf8','#fde047','#38bdf8'].forEach((c,i)=>{ ctx.beginPath(); ctx.moveTo(-16,-4-i*9); ctx.lineTo(18,-10-i*9); ctx.lineTo(18,-6.5-i*9); ctx.lineTo(-16,-.5-i*9); ctx.closePath(); ctx.fillStyle=c; ctx.globalAlpha=.9; ctx.fill(); });
          ctx.globalAlpha=1; ctx.fillStyle='rgba(255,255,255,.25)'; ctx.fillRect(-6,-34,3,40); ctx.restore();
        for(let i=0;i<9;i++){ const a=i/9*TAU; el(ctx,1+Math.cos(a)*3.2,-35+Math.sin(a)*3.2,2.6,2.6); fs(ctx,['#fde047','#f472b6','#38bdf8'][i%3]); }
        el(ctx,1,-35,2.2,2.2); fs(ctx,'#fff');
        ctx.beginPath(); ctx.moveTo(-11,1.5); ctx.quadraticCurveTo(-14,14,-2,30); ctx.strokeStyle='rgba(255,255,255,.55)'; ctx.lineWidth=.8; ctx.stroke(); ctx.restore(); break; }
      case 'chef': { castShadow(ctx,A,-49,6,.25);
        ctx.beginPath(); ctx.moveTo(-17,-48); ctx.lineTo(-15,-62); ctx.lineTo(16,-62); ctx.lineTo(18,-48); ctx.quadraticCurveTo(0,-43,-17,-48); ctx.closePath();
        fs(ctx,lg(ctx,-17,0,18,0,[[0,'#cbd5e1'],[.4,'#ffffff'],[1,'#b6c0cf']]),'#475569',LW);
        ctx.save(); ctx.clip(); ctx.strokeStyle='rgba(100,116,139,.45)'; ctx.lineWidth=1; for(let x=-12;x<=14;x+=5.5){ ctx.beginPath(); ctx.moveTo(x,-61); ctx.lineTo(x+.6,-45); ctx.stroke(); } ctx.restore();
        [[-11,-67,9],[0,-71,10.5],[11,-67,9],[-5,-75,8],[6,-76,8.5]].forEach(([x,y,r])=>{ el(ctx,x,y,r,r*.9); fs(ctx,rg(ctx,x-r*.35,y-r*.4,1,x,y,r*1.1,[[0,'#ffffff'],[.65,'#f1f5f9'],[1,'#c5ced9']]),'#64748b',1.4); });
        ctx.beginPath(); ctx.moveTo(-16,-61); ctx.quadraticCurveTo(0,-58,16,-61); ctx.strokeStyle='rgba(100,116,139,.6)'; ctx.lineWidth=1.4; ctx.stroke(); break; }
      case 'horns': { const horn=(base,dir,dark)=>{ ctx.save(); ctx.translate(base.x,base.y); ctx.rotate(dir);
          ctx.beginPath(); ctx.moveTo(-6,2); ctx.quadraticCurveTo(-8,-12,4,-22); ctx.quadraticCurveTo(-1,-10,6,1); ctx.closePath();
          fs(ctx,lg(ctx,-7,0,7,0,[[0,dark?'#7f1d1d':'#991b1b'],[.45,dark?'#b91c1c':'#ef4444'],[1,dark?'#450a0a':'#7f1d1d']]),'#2a0505',1.8);
          ctx.save(); ctx.clip(); ctx.strokeStyle='rgba(0,0,0,.25)'; ctx.lineWidth=1; for(let i=0;i<4;i++){ ctx.beginPath(); ctx.ellipse(0,-3-i*4.5,8,2,-.2,0,Math.PI); ctx.stroke(); } ctx.fillStyle='rgba(255,255,255,.3)'; ctx.fillRect(-3.5,-14,1.5,13); ctx.restore(); ctx.restore(); };
        horn(dp(-2.05),-.45,true); horn(dp(-1.05),.4,false); break; }
      case 'halo': { const y=-66+Math.sin(t/400)*1.5; ctx.save(); ctx.shadowColor='rgba(253,224,71,.9)'; ctx.shadowBlur=12;
        el(ctx,2,y,16,4.8,-.08); ctx.strokeStyle=lg(ctx,-14,0,18,0,[[0,'#ca8a04'],[.5,'#fef9c3'],[1,'#eab308']]); ctx.lineWidth=3.6; ctx.stroke(); ctx.restore();
        el(ctx,2,y,16,4.8,-.08); ctx.strokeStyle='rgba(255,255,255,.7)'; ctx.lineWidth=1; ctx.stroke();
        star(ctx,15,y-5,2.4,4); fs(ctx,'#fff'); break; }
      case 'phones': { // سماعة قيمنق: طوق فوق الراس + كوب على الأذن + مايك
        ctx.beginPath(); ctx.moveTo(-8,-33); ctx.quadraticCurveTo(-11,-57,1,-57.5); ctx.quadraticCurveTo(6,-57.5,8,-55); ctx.strokeStyle='#111827'; ctx.lineWidth=5; ctx.lineCap='round'; ctx.stroke();
        ctx.strokeStyle='#4b5563'; ctx.lineWidth=1.4; ctx.beginPath(); ctx.moveTo(-9,-36); ctx.quadraticCurveTo(-11.5,-55,1,-56); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-5,-20); ctx.quadraticCurveTo(4,-12,19,-16); ctx.strokeStyle='#1f2937'; ctx.lineWidth=2.2; ctx.stroke(); el(ctx,20,-16,3,2.4); fs(ctx,'#111827','#000',1);
        rr(ctx,-15,-41,14,20,6); fs(ctx,lg(ctx,-15,0,-1,0,[[0,'#0b0f17'],[.5,'#374151'],[1,'#111827']]),'#000',LW);
        rr(ctx,-12.5,-38,9,14,4); fs(ctx,'#1f2937'); el(ctx,-8,-31,3.2,5.2); fs(ctx,rg(ctx,-8,-31,.5,-8,-31,5.5,[[0,'#e9d5ff'],[.5,'#a855f7'],[1,'#581c87']]));
        ctx.fillStyle='rgba(255,255,255,.35)'; ctx.fillRect(-13.5,-39,1.4,11); break; }
      case 'flower': { const fx=-13, fy=-48;
        [[-.9,1],[2.4,1]].forEach(([a,k])=>{ ctx.save(); ctx.translate(fx,fy); ctx.rotate(a); el(ctx,0,9,3.5,7.5); fs(ctx,lg(ctx,-3,0,3,0,[[0,'#166534'],[.5,'#4ade80'],[1,'#14532d']]),'#052e16',1); ctx.beginPath(); ctx.moveTo(0,3); ctx.lineTo(0,15); ctx.strokeStyle='rgba(5,46,22,.5)'; ctx.lineWidth=.7; ctx.stroke(); ctx.restore(); });
        for(let i=0;i<6;i++){ const a=i/6*TAU+.3; ctx.save(); ctx.translate(fx,fy); ctx.rotate(a); el(ctx,0,-5.5,3.6,5.8); fs(ctx,rg(ctx,0,-2,.5,0,-5,7,[[0,'#fdf2f8'],[.5,'#f9a8d4'],[1,'#db2777']]),'#831843',.9); ctx.restore(); }
        el(ctx,fx,fy,3.2,3.2); fs(ctx,rg(ctx,fx-1,fy-1,.3,fx,fy,3.4,[[0,'#fef9c3'],[1,'#ca8a04']]),'#713f12',.8);
        for(let i=0;i<5;i++){ el(ctx,fx+Math.cos(i*1.3)*1.6,fy+Math.sin(i*1.3)*1.6,.5,.5); fs(ctx,'#713f12'); } break; }
      case 'beanie': { const C='#15803d';
        el(ctx,-3,-60,5.8,5.4); for(let i=0;i<10;i++){ const a=i/10*TAU; el(ctx,-3+Math.cos(a)*4.5,-60+Math.sin(a)*4.2,2.6,2.6); fs(ctx,i%2?'#dcfce7':'#bbf7d0'); } el(ctx,-3,-60,4.4,4.2); fs(ctx,rg(ctx,-4.5,-62,.5,-3,-60,5,[[0,'#ffffff'],[1,'#86efac']]));
        capPath(ctx,25.5,-37,-46.5,3); fs(ctx,rg(ctx,-5,-55,2,0,-44,30,[[0,sh(C,.35)],[.5,C],[1,sh(C,-.5)]]),INK,LW);
        ctx.save(); capPath(ctx,25.5,-37,-46.5,3); ctx.clip(); ctx.strokeStyle='rgba(0,0,0,.18)'; ctx.lineWidth=1.2;
          for(let x=-24;x<=24;x+=4.5){ ctx.beginPath(); ctx.moveTo(x*.35,-56); ctx.quadraticCurveTo(x*.9,-50,x,-36); ctx.stroke(); }
          capEdge(ctx,25.5,-37,-46.5,3); ctx.strokeStyle=sh(C,-.25); ctx.lineWidth=9; ctx.stroke(); capEdge(ctx,25.5,-37,-46.5,3); ctx.strokeStyle='rgba(255,255,255,.14)'; ctx.lineWidth=1; ctx.translate(0,-3); ctx.stroke();
          ctx.translate(0,3); ctx.strokeStyle='rgba(0,0,0,.22)'; ctx.lineWidth=.9; const e=capEdge(ctx,25.5,-37,-46.5,3);
          for(let k=0;k<=12;k++){ const u=k/12, x=(1-u)*(1-u)*e.pB.x+2*u*(1-u)*((e.pB.x+e.pF.x)/2)+u*u*e.pF.x, y=(1-u)*(1-u)*e.pB.y+2*u*(1-u)*((e.pB.y+e.pF.y)/2+3)+u*u*e.pF.y; ln(ctx,[x,y-5,x,y+4],'rgba(0,0,0,.22)',.9); }
        ctx.restore(); castShadow(ctx,A,-46,5,.3,8,30); break; }
      case 'shmagh': { // غترة حمراء بعقال: تغطي القبة وتنزل ورا على الكتف، والطرف القدّامي خلف الخوذة
        const path=()=>{ ctx.beginPath(); ctx.moveTo(27,-46.5); ctx.quadraticCurveTo(24,-58,2,-57.5); ctx.quadraticCurveTo(-27,-57,-28,-30); ctx.quadraticCurveTo(-30,-8,-34,8+Math.sin(t/500)*1.5); ctx.lineTo(-22,6); ctx.quadraticCurveTo(-18,-8,-13,-17); ctx.quadraticCurveTo(-11.5,-32,-11.5,-46); ctx.quadraticCurveTo(6,-48,27,-46.5); ctx.closePath(); };
        path(); fs(ctx,lg(ctx,-30,0,26,0,[[0,'#d9dde3'],[.45,'#ffffff'],[1,'#e5e7eb']]),'#64748b',LW);
        ctx.save(); path(); ctx.clip(); ctx.strokeStyle='rgba(200,30,40,.62)'; ctx.lineWidth=1.3;
          for(let i=-60;i<60;i+=5){ ctx.beginPath(); ctx.moveTo(i,-62); ctx.lineTo(i+40,12); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i+40,-62); ctx.lineTo(i,12); ctx.stroke(); }
          ctx.fillStyle='rgba(120,10,20,.14)'; ctx.fillRect(-40,-70,80,90);
          ctx.strokeStyle='rgba(0,0,0,.16)'; ctx.lineWidth=2.4; [[-18,-50,-26,0],[-8,-52,-18,-12]].forEach(([a,b,c,d])=>{ ctx.beginPath(); ctx.moveTo(a,b); ctx.quadraticCurveTo(a-8,(b+d)/2,c,d); ctx.stroke(); });
          ctx.fillStyle=lg(ctx,-30,0,10,0,[[0,'rgba(0,0,0,.22)'],[1,'rgba(0,0,0,0)']]); ctx.fillRect(-40,-70,80,90); ctx.restore();
        for(let i=0;i<6;i++){ const x=-33+i*2, y=7.5-i*.3; ln(ctx,[x,y,x-.6,y+3],'#ef4444',1); }
        [0,3.6].forEach(o=>{ ctx.beginPath(); ctx.moveTo(-25,-41+o); ctx.quadraticCurveTo(-4,-52+o,26,-48+o*.4); ctx.strokeStyle='#0b0b0f'; ctx.lineWidth=3.4; ctx.stroke(); ctx.strokeStyle='rgba(255,255,255,.22)'; ctx.lineWidth=.8; ctx.stroke(); });
        castShadow(ctx,A,-47,5,.3,-10,30); break; }
      case 'helmet': { // فقاعة زجاج فضائية + طوق معدني
        ctx.beginPath(); ctx.moveTo(-26,-12); ctx.quadraticCurveTo(2,-3,31,-12); ctx.strokeStyle=lg(ctx,-26,0,31,0,[[0,'#64748b'],[.4,'#e2e8f0'],[1,'#475569']]); ctx.lineWidth=6; ctx.stroke(); ctx.lineWidth=1.2; ctx.strokeStyle=INK; ctx.stroke();
        el(ctx,3,-35,31,28); fs(ctx,rg(ctx,-6,-50,4,3,-35,32,[[0,'rgba(255,255,255,.12)'],[.75,'rgba(186,230,253,.08)'],[1,'rgba(125,211,252,.32)']]),'rgba(224,242,254,.75)',1.8);
        ctx.beginPath(); ctx.ellipse(3,-35,27,24,0,Math.PI*1.1,Math.PI*1.45); ctx.strokeStyle='rgba(255,255,255,.75)'; ctx.lineWidth=3; ctx.stroke();
        el(ctx,22,-52,3,1.6,-.6); fs(ctx,'rgba(255,255,255,.8)'); el(ctx,-20,-20,4,1.6,.9); fs(ctx,'rgba(255,255,255,.25)'); break; }
      case 'tophat': { castShadow(ctx,A,-50,8,.35);
        ctx.save(); ctx.translate(0,-51); ctx.rotate(-.08);
        el(ctx,0,0,22,4.8); fs(ctx,lg(ctx,0,-5,0,5,[[0,'#374151'],[1,'#030712']]),'#000',LW);
        ctx.beginPath(); ctx.moveTo(-13,-1); ctx.lineTo(-14,-29); ctx.ellipse(0,-29,14,3.6,0,Math.PI,0); ctx.lineTo(13,-1); ctx.ellipse(0,-1,13,3,0,0,Math.PI); ctx.closePath();
        fs(ctx,lg(ctx,-14,0,14,0,[[0,'#030712'],[.3,'#374151'],[.42,'#6b7280'],[.55,'#1f2937'],[1,'#030712']]),'#000',LW);
        el(ctx,0,-29,14,3.6); fs(ctx,lg(ctx,-14,0,14,0,[[0,'#111827'],[.5,'#4b5563'],[1,'#111827']]),'#000',1.4);
        ctx.beginPath(); ctx.moveTo(-13.2,-9); ctx.lineTo(13.2,-9); ctx.lineTo(13,-3); ctx.ellipse(0,-3,13,3,0,0,Math.PI); ctx.closePath(); fs(ctx,lg(ctx,0,-9,0,0,[[0,'#ef4444'],[1,'#7f1d1d']]));
        rr(ctx,4,-9,5,6,1); fs(ctx,null,'#fcd34d',1.2); ctx.restore(); break; }
      case 'cowboy': { const L='#8a5a2b'; castShadow(ctx,A,-48,9,.4,-30,36);
        ctx.beginPath(); ctx.moveTo(-17,-48); ctx.quadraticCurveTo(-20,-71,-7,-72); ctx.quadraticCurveTo(0,-67,7,-72); ctx.quadraticCurveTo(20,-71,17,-48); ctx.closePath();
        fs(ctx,lg(ctx,-15,0,15,0,[[0,sh(L,-.45)],[.4,sh(L,.15)],[1,sh(L,-.5)]]),'#2b1505',LW);
        ctx.beginPath(); ctx.moveTo(0,-68); ctx.quadraticCurveTo(1.5,-61,0,-55); ctx.strokeStyle='rgba(0,0,0,.35)'; ctx.lineWidth=1.4; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-17.5,-56); ctx.quadraticCurveTo(0,-52.5,17.5,-56); ctx.lineTo(17.3,-51.5); ctx.quadraticCurveTo(0,-48,-17.3,-51.5); ctx.closePath(); fs(ctx,'#2b1505');
        el(ctx,10,-53,2.6,2.2); fs(ctx,rg(ctx,7.4,-51.6,.2,8,-51,2.6,[[0,'#fff'],[1,'#94a3b8']]),'#1e293b',.7);
        ctx.beginPath(); ctx.moveTo(-36,-59); ctx.quadraticCurveTo(-30,-50,-8,-51); ctx.quadraticCurveTo(18,-52,34,-48); ctx.quadraticCurveTo(42,-47,40,-53); ctx.quadraticCurveTo(43,-43,31,-41.5); ctx.quadraticCurveTo(12,-44,-8,-43.5); ctx.quadraticCurveTo(-33,-43,-36,-59); ctx.closePath();
        fs(ctx,lg(ctx,0,-52,0,-42,[[0,sh(L,.2)],[1,sh(L,-.55)]]),'#2b1505',LW);
        ctx.beginPath(); ctx.moveTo(-30,-52); ctx.quadraticCurveTo(-22,-46.5,-8,-46.8); ctx.quadraticCurveTo(16,-47.5,33,-44.5); ctx.strokeStyle='rgba(255,230,190,.45)'; ctx.setLineDash([1.5,1.8]); ctx.lineWidth=.8; ctx.stroke(); ctx.setLineDash([]); break; }
      case 'pirate': { castShadow(ctx,A,-48,8,.35,-30,34);
        const path=()=>{ ctx.beginPath(); ctx.moveTo(-28,-58); ctx.quadraticCurveTo(-18,-50,0,-56); ctx.quadraticCurveTo(18,-50,31,-62); ctx.quadraticCurveTo(30,-50,24,-45); ctx.quadraticCurveTo(0,-49,-22,-43); ctx.quadraticCurveTo(-29,-48,-28,-58); ctx.closePath(); };
        ctx.beginPath(); ctx.moveTo(-17,-50); ctx.quadraticCurveTo(-14,-68,2,-68); ctx.quadraticCurveTo(17,-67,17,-50); ctx.closePath(); fs(ctx,lg(ctx,-17,0,17,0,[[0,'#020617'],[.45,'#1e293b'],[1,'#020617']]),'#000',LW);
        path(); fs(ctx,lg(ctx,0,-62,0,-44,[[0,'#334155'],[1,'#020617']]),'#000',LW);
        path(); ctx.strokeStyle='#d4a017'; ctx.lineWidth=1.6; ctx.stroke();
        el(ctx,1,-58,3.6,3.3); fs(ctx,'#f8fafc'); el(ctx,-.3,-58.3,.9,1); fs(ctx,'#020617'); el(ctx,2.3,-58.3,.9,1); fs(ctx,'#020617');
        ln(ctx,[-4,-53,6,-50],'#f8fafc',1.3); ln(ctx,[-4,-50,6,-53],'#f8fafc',1.3); break; }
      case 'wizard': { const C='#3730a3'; castShadow(ctx,A,-48,8,.35,-30,34);
        const tip={x:-14+Math.sin(t/600)*2,y:-88};
        ctx.beginPath(); ctx.moveTo(-15,-49); ctx.quadraticCurveTo(-6,-70,3,-80); ctx.quadraticCurveTo(-4,-86,tip.x,tip.y); ctx.quadraticCurveTo(2,-84,9,-76); ctx.quadraticCurveTo(14,-64,17,-49); ctx.closePath();
        fs(ctx,lg(ctx,-15,0,17,0,[[0,sh(C,-.4)],[.45,sh(C,.25)],[1,sh(C,-.5)]]),'#120c3a',LW);
        ctx.save(); ctx.clip(); ctx.beginPath(); ctx.moveTo(-15,-54); ctx.quadraticCurveTo(1,-51,17,-54); ctx.lineTo(17,-49); ctx.lineTo(-15,-49); ctx.fillStyle='#a16207'; ctx.fill(); ctx.restore();
        star(ctx,-1,-63,3.4); fs(ctx,'#fde047','#a16207',.6); star(ctx,7,-71,2.2); fs(ctx,'#fde68a'); el(ctx,-6,-70,1,1); fs(ctx,'#fff');
        ctx.beginPath(); ctx.arc(8,-58,3.2,-1.2,1.9); ctx.arc(9.6,-58.6,2.6,1.6,-1,true); ctx.closePath(); fs(ctx,'#fde047');
        el(ctx,1,-49,28,5.5,-.04); fs(ctx,lg(ctx,0,-54,0,-44,[[0,sh(C,.15)],[1,sh(C,-.55)]]),'#120c3a',LW);
        el(ctx,tip.x,tip.y,2,2); fs(ctx,'#fde047'); break; }
      case 'beret': { const C='#b4173a'; castShadow(ctx,A,-49,6,.3);
        ctx.save(); ctx.translate(-3,-53); ctx.rotate(-.22);
        el(ctx,0,0,22,7.8); fs(ctx,rg(ctx,-6,-4,2,0,0,24,[[0,sh(C,.35)],[.55,C],[1,sh(C,-.5)]]),'#3f0715',LW);
        ctx.beginPath(); ctx.ellipse(0,1,22,7.8,0,.05,Math.PI-.05); ctx.strokeStyle='rgba(0,0,0,.25)'; ctx.lineWidth=2; ctx.stroke();
        ctx.beginPath(); ctx.ellipse(2,4.5,15,2.6,0,0,Math.PI); ctx.strokeStyle='#3f0715'; ctx.lineWidth=2.6; ctx.stroke();
        rr(ctx,-1,-10,2.6,4,1); fs(ctx,sh(C,-.35)); el(ctx,-8,-3,6,1.6,-.1); fs(ctx,'rgba(255,255,255,.2)');
        ctx.restore(); break; }
      case 'santa': { const C='#c81e1e';
        const flop=Math.sin(t/450)*1.5, tip={x:-31+flop,y:-41};
        ctx.beginPath(); ctx.moveTo(-20,-47); ctx.quadraticCurveTo(-12,-72,8,-66); ctx.quadraticCurveTo(22,-60,20,-50); ctx.lineTo(-20,-47); ctx.closePath();
        fs(ctx,rg(ctx,0,-64,2,0,-55,24,[[0,sh(C,.3)],[.6,C],[1,sh(C,-.45)]]),'#3b0505',LW);
        ctx.beginPath(); ctx.moveTo(-6,-68); ctx.quadraticCurveTo(-24,-66,tip.x,tip.y); ctx.quadraticCurveTo(-22,-60,-14,-58); ctx.closePath(); fs(ctx,lg(ctx,-30,-60,-6,-66,[[0,sh(C,-.35)],[1,C]]),'#3b0505',LW);
        const fur=(x0,y0,x1,y1,n,r)=>{ for(let i=0;i<=n;i++){ const u=i/n, x=x0+(x1-x0)*u, y=y0+(y1-y0)*u+Math.sin(u*Math.PI)*-3; el(ctx,x,y,r,r*.85); fs(ctx,rg(ctx,x-r*.4,y-r*.4,.3,x,y,r,[[0,'#fff'],[1,'#d1d5db']])); } };
        fur(-22,-46,22,-48,9,4.2); ctx.beginPath(); ctx.moveTo(-24,-46); ctx.quadraticCurveTo(0,-41,24,-47); ctx.strokeStyle='rgba(0,0,0,.12)'; ctx.lineWidth=1; ctx.stroke();
        castShadow(ctx,A,-45,5,.25,-10,30);
        el(ctx,tip.x,tip.y,5,5); fs(ctx,rg(ctx,tip.x-1.5,tip.y-1.5,.5,tip.x,tip.y,5.2,[[0,'#fff'],[1,'#cbd5e1']]),'#94a3b8',.8); break; }
      case 'viking': { const M='#8b95a5';
        const horn=(x,y,dir,dark)=>{ ctx.save(); ctx.translate(x,y); ctx.scale(dir,1); ctx.scale(1.15,1.15); ctx.beginPath(); ctx.moveTo(-1,-5); ctx.quadraticCurveTo(17,-5,16,-25); ctx.quadraticCurveTo(6,-6,0,5); ctx.closePath();
          fs(ctx,lg(ctx,0,4,15,-22,[[0,dark?'#a8a29e':'#e7e5e4'],[.5,dark?'#d6d3d1':'#fafaf9'],[1,dark?'#78716c':'#d6d3d1']]),'#44403c',1.6);
          ctx.save(); ctx.clip(); ctx.strokeStyle='rgba(68,64,60,.35)'; ctx.lineWidth=.9; [[4,-2],[8,-6],[11.5,-11],[14,-16]].forEach(([x,y])=>{ ctx.beginPath(); ctx.moveTo(x-5,y+3); ctx.lineTo(x+3,y-3); ctx.stroke(); }); ctx.restore(); ctx.restore(); };
        horn(-16,-49,-1,true);
        capPath(ctx,25,-38,-46.5,2); fs(ctx,rg(ctx,-6,-56,2,0,-44,30,[[0,'#f1f5f9'],[.35,M],[1,'#3f4652']]),INK,LW);
        ctx.save(); capPath(ctx,25,-38,-46.5,2); ctx.clip();
          ctx.beginPath(); ctx.moveTo(-3,-56); ctx.quadraticCurveTo(-1,-48,0,-40); ctx.strokeStyle='#5b6372'; ctx.lineWidth=4; ctx.stroke(); ctx.strokeStyle='rgba(255,255,255,.35)'; ctx.lineWidth=1; ctx.stroke();
          capEdge(ctx,25,-38,-46.5,2); ctx.strokeStyle='#a16207'; ctx.lineWidth=5; ctx.stroke(); ctx.strokeStyle='rgba(254,243,199,.45)'; ctx.lineWidth=1; ctx.stroke();
          const e=capEdge(ctx,25,-38,-46.5,2); for(let k=1;k<6;k++){ const u=k/6, x=(1-u)*(1-u)*e.pB.x+2*u*(1-u)*((e.pB.x+e.pF.x)/2)+u*u*e.pF.x, y=(1-u)*(1-u)*e.pB.y+2*u*(1-u)*((e.pB.y+e.pF.y)/2+2)+u*u*e.pF.y; el(ctx,x,y,1.1,1.1); fs(ctx,'#fde68a'); }
        ctx.restore();
        rr(ctx,18.5,-48,4.5,12,2); fs(ctx,lg(ctx,18,0,23,0,[[0,'#475569'],[.5,'#cbd5e1'],[1,'#475569']]),INK,1.2);
        horn(14,-50,1,false); break; }
      case 'bandana': { const C='#d9480f', fl=Math.sin(t/220)*2;
        [[0,-1],[1,1]].forEach(([k,d])=>{ ctx.beginPath(); ctx.moveTo(-23,-41); ctx.quadraticCurveTo(-30,-38+k*4,-36+fl*d*.5,-30+k*6); ctx.lineTo(-33+fl*d*.5,-27+k*6); ctx.quadraticCurveTo(-27,-36+k*4,-22,-38); ctx.closePath(); fs(ctx,sh(C,-.2-k*.1),'#3b1003',1.4); });
        capPath(ctx,25,-38,-47.5,3); fs(ctx,rg(ctx,-4,-56,2,0,-45,30,[[0,sh(C,.35)],[.55,C],[1,sh(C,-.45)]]),'#3b1003',LW);
        ctx.save(); capPath(ctx,25,-38,-47.5,3); ctx.clip();
          for(let i=0;i<14;i++){ const x=-22+(i*13)%46, y=-55+((i*7)%18); ctx.save(); ctx.translate(x,y); ctx.rotate(i); el(ctx,0,0,2,3); fs(ctx,null,'rgba(255,255,255,.75)',.8); el(ctx,0,-.5,.7,.7); fs(ctx,'rgba(255,255,255,.85)'); ctx.restore(); }
          capEdge(ctx,25,-38,-47.5,3); ctx.strokeStyle='rgba(0,0,0,.25)'; ctx.lineWidth=3; ctx.stroke(); ctx.restore();
        el(ctx,-23,-40,4,3.4); fs(ctx,sh(C,-.15),'#3b1003',1.4); castShadow(ctx,A,-47,4,.25,8,30); break; }
    }
  }

  // ================= الوجه (على الخوذة) =================
  function acc(ctx,id,A,P){
    switch(id){
      case 'shades': {
        ln(ctx,[-8,-39,-22,-36.5],'#111827',2.4);
        ctx.beginPath(); ctx.moveTo(-9,-42); ctx.quadraticCurveTo(-3,-43.5,0,-42); ctx.quadraticCurveTo(1,-33,-4,-30); ctx.quadraticCurveTo(-9,-31,-9,-42); ctx.closePath(); fs(ctx,'#0b0f19','#a16207',1.2);
        ctx.beginPath(); ctx.moveTo(3,-43); ctx.quadraticCurveTo(15,-45.5,27.5,-42.5); ctx.quadraticCurveTo(28.5,-33,21,-28.5); ctx.quadraticCurveTo(10,-27,5,-32); ctx.quadraticCurveTo(2,-37,3,-43); ctx.closePath();
        fs(ctx,lg(ctx,0,-44,0,-28,[[0,'#1e1b4b'],[.5,'#0f172a'],[1,'#3b0764']]),'#ca8a04',1.4);
        ctx.save(); ctx.clip(); ctx.beginPath(); ctx.moveTo(6,-44); ctx.lineTo(13,-44); ctx.lineTo(4,-28); ctx.lineTo(-1,-28); ctx.closePath(); ctx.fillStyle='rgba(255,255,255,.28)'; ctx.fill(); ctx.beginPath(); ctx.moveTo(16,-44); ctx.lineTo(18,-44); ctx.lineTo(10,-28); ctx.lineTo(8,-28); ctx.closePath(); ctx.fill();
          ctx.fillStyle=lg(ctx,0,-34,0,-28,[[0,'rgba(251,146,60,0)'],[1,'rgba(251,146,60,.35)']]); ctx.fillRect(0,-34,30,7); ctx.restore();
        ln(ctx,[0,-41,3,-41.5],'#ca8a04',1.6); break; }
      case 'glasses': { const lens=(x,r,back)=>{ el(ctx,x,-35,r,r*.92); fs(ctx,back?'rgba(186,230,253,.12)':'rgba(186,230,253,.2)'); ctx.save(); el(ctx,x,-35,r,r*.92); ctx.clip(); ctx.beginPath(); ctx.moveTo(x-r,-35-r*.2); ctx.lineTo(x-r*.2,-35-r); ctx.lineTo(x+r*.1,-35-r); ctx.lineTo(x-r,-35+r*.1); ctx.closePath(); ctx.fillStyle='rgba(255,255,255,.4)'; ctx.fill(); ctx.restore();
          el(ctx,x,-35,r,r*.92); ctx.strokeStyle=lg(ctx,x-r,0,x+r,0,[[0,'#3b1d0a'],[.4,'#92400e'],[.6,'#d97706'],[1,'#451a03']]); ctx.lineWidth=2.2; ctx.stroke(); };
        ln(ctx,[-4,-36,-21,-37.5],'#451a03',1.8); lens(2,6.5,true); ln(ctx,[8.5,-36,12,-36.5],'#78350f',1.8); lens(19,7.8,false); break; }
      case 'stache': { ctx.save(); ctx.translate(18,-18.5);
        const half=s=>{ ctx.beginPath(); ctx.moveTo(0,-2); ctx.quadraticCurveTo(s*7,-5,s*11,-1.5); ctx.quadraticCurveTo(s*14,1,s*12.5,-3.5); ctx.quadraticCurveTo(s*15.5,3,s*9,2.5); ctx.quadraticCurveTo(s*4,2.4,0,1.5); ctx.closePath(); fs(ctx,lg(ctx,0,-5,0,3,[[0,'#6b4423'],[1,'#2b1a0c']]),'#1a0f06',1);
          ctx.strokeStyle='rgba(255,220,180,.25)'; ctx.lineWidth=.6; for(let i=1;i<5;i++){ ctx.beginPath(); ctx.moveTo(s*i*2,-1.5); ctx.lineTo(s*(i*2+2),1.6); ctx.stroke(); } };
        half(-1); half(1); ctx.restore(); break; }
      case 'mask': {
        ctx.beginPath(); ctx.moveTo(-6,-29); ctx.quadraticCurveTo(12,-33,29,-29.5); ctx.quadraticCurveTo(30,-18,24,-13); ctx.quadraticCurveTo(10,-9,-4,-15); ctx.quadraticCurveTo(-8,-22,-6,-29); ctx.closePath();
        fs(ctx,lg(ctx,0,-32,0,-10,[[0,'#f0f9ff'],[.5,'#dbeafe'],[1,'#a5c8ea']]),'#5a7da3',1.6);
        ctx.save(); ctx.clip(); [-25.5,-21.5,-17.5].forEach(y=>{ ctx.beginPath(); ctx.moveTo(-6,y); ctx.quadraticCurveTo(12,y-2.5,30,y); ctx.strokeStyle='rgba(30,64,120,.28)'; ctx.lineWidth=1; ctx.stroke(); ctx.beginPath(); ctx.moveTo(-6,y+1); ctx.quadraticCurveTo(12,y-1.5,30,y+1); ctx.strokeStyle='rgba(255,255,255,.7)'; ctx.lineWidth=.6; ctx.stroke(); }); ctx.restore();
        ln(ctx,[-5,-28,-14,-34,-15,-24,-5,-17],'#e2e8f0',1.1); break; }
      case 'bow': { ctx.save(); ctx.translate(15,-15);
        [-1,1].forEach(s=>{ ctx.beginPath(); ctx.moveTo(0,0); ctx.quadraticCurveTo(s*5,-7,s*11,-5.5); ctx.quadraticCurveTo(s*13,0,s*11,5.5); ctx.quadraticCurveTo(s*5,7,0,0); ctx.closePath(); fs(ctx,lg(ctx,0,-6,0,6,[[0,'#ef4444'],[.5,'#b91c1c'],[1,'#7f1d1d']]),'#3f0606',1.2);
          ctx.beginPath(); ctx.moveTo(s*3,-1); ctx.quadraticCurveTo(s*7,-3,s*10,-3.5); ctx.moveTo(s*3,1); ctx.quadraticCurveTo(s*7,3,s*10,3.5); ctx.strokeStyle='rgba(0,0,0,.3)'; ctx.lineWidth=.8; ctx.stroke(); });
        rr(ctx,-2.6,-3.4,5.2,6.8,2); fs(ctx,lg(ctx,0,-3,0,3,[[0,'#f87171'],[1,'#991b1b']]),'#3f0606',1);
        el(ctx,-6,-3,2.2,.9,-.4); fs(ctx,'rgba(255,255,255,.45)'); ctx.restore(); break; }
      case 'scarf': { const C='#ea580c', sw=Math.sin((P.t||0)/400)*1.5;
        ctx.beginPath(); ctx.moveTo(-27,-22); ctx.quadraticCurveTo(0,-12,30,-21); ctx.lineTo(29,-12); ctx.quadraticCurveTo(0,-3,-27,-13); ctx.closePath();
        fs(ctx,lg(ctx,0,-22,0,-6,[[0,sh(C,.2)],[1,sh(C,-.4)]]),'#3b1003',LW);
        ctx.save(); ctx.clip(); for(let x=-26;x<30;x+=7){ ctx.fillStyle='rgba(255,255,255,.75)'; ctx.fillRect(x,-26,2.2,24); } ctx.strokeStyle='rgba(0,0,0,.15)'; ctx.lineWidth=.7; for(let x=-26;x<30;x+=2.5){ ctx.beginPath(); ctx.moveTo(x,-24); ctx.lineTo(x+1.5,-4); ctx.stroke(); } ctx.restore();
        ctx.beginPath(); ctx.moveTo(14,-11); ctx.quadraticCurveTo(17+sw,0,15+sw,14); ctx.lineTo(23+sw,13); ctx.quadraticCurveTo(24+sw,0,22,-11); ctx.closePath(); fs(ctx,lg(ctx,14,0,23,0,[[0,sh(C,-.35)],[.5,C],[1,sh(C,-.3)]]),'#3b1003',LW);
        ctx.save(); ctx.clip(); [-4,3,10].forEach(y=>{ ctx.fillStyle='rgba(255,255,255,.75)'; ctx.fillRect(10,y,20,2.2); }); ctx.restore();
        for(let i=0;i<5;i++) ln(ctx,[15.5+sw+i*1.7,14,15.5+sw+i*1.7,17.5],'#fdba74',1); break; }
      case 'monocle': { ctx.beginPath(); ctx.moveTo(25,-30); ctx.bezierCurveTo(30,-18,26,-8,22,-2); ctx.strokeStyle='#ca8a04'; ctx.setLineDash([1.6,1]); ctx.lineWidth=1.1; ctx.stroke(); ctx.setLineDash([]);
        el(ctx,19,-35,8,8); fs(ctx,'rgba(254,249,195,.14)'); ctx.save(); el(ctx,19,-35,8,8); ctx.clip(); ctx.beginPath(); ctx.moveTo(11,-37); ctx.lineTo(17,-43); ctx.lineTo(20,-43); ctx.lineTo(11,-34); ctx.closePath(); ctx.fillStyle='rgba(255,255,255,.5)'; ctx.fill(); ctx.restore();
        el(ctx,19,-35,8,8); ctx.strokeStyle=lg(ctx,11,-43,27,-27,[[0,'#fef3c7'],[.4,'#eab308'],[1,'#854d0e']]); ctx.lineWidth=2.4; ctx.stroke(); break; }
      case 'beard': { const C='#4a2e17';
        const path=()=>{ ctx.beginPath(); ctx.moveTo(-10,-35); ctx.lineTo(-7,-35); ctx.lineTo(-7,-23); ctx.quadraticCurveTo(10,-19,28,-22); ctx.quadraticCurveTo(29,-8,20,0); ctx.quadraticCurveTo(13,7,4,3); ctx.quadraticCurveTo(-8,-4,-11,-18); ctx.closePath(); };
        path(); fs(ctx,rg(ctx,10,-16,2,8,-12,24,[[0,sh(C,.25)],[.6,C],[1,sh(C,-.45)]]),'#1a0f06',1.6);
        ctx.save(); path(); ctx.clip(); ctx.lineWidth=.8; for(let i=0;i<26;i++){ const x=-10+(i*7.3)%38, y=-24+(i*5.1)%26; ctx.beginPath(); ctx.moveTo(x,y); ctx.quadraticCurveTo(x+1.5,y+3,x+.5,y+6); ctx.strokeStyle=i%2?'rgba(0,0,0,.3)':'rgba(255,210,160,.25)'; ctx.stroke(); } ctx.restore();
        ctx.beginPath(); ctx.moveTo(10,-20); ctx.quadraticCurveTo(16,-17,22,-20); ctx.strokeStyle='rgba(0,0,0,.35)'; ctx.lineWidth=1.2; ctx.stroke(); break; }
      case 'vr': {
        ctx.beginPath(); ctx.moveTo(-10,-41); ctx.quadraticCurveTo(-18,-42,-24,-38); ctx.strokeStyle='#111827'; ctx.lineWidth=4; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(4,-47); ctx.quadraticCurveTo(0,-58,-6,-56); ctx.strokeStyle='#111827'; ctx.lineWidth=3.4; ctx.stroke();
        rr(ctx,-11,-49,43,27,9); fs(ctx,lg(ctx,0,-49,0,-22,[[0,'#ffffff'],[.5,'#e5e7eb'],[1,'#9ca3af']]),'#374151',LW);
        rr(ctx,-6,-45,36,19,7); fs(ctx,lg(ctx,0,-45,0,-26,[[0,'#1f2937'],[1,'#030712']]));
        ctx.save(); rr(ctx,-6,-45,36,19,7); ctx.clip(); ctx.beginPath(); ctx.moveTo(-2,-45); ctx.lineTo(8,-45); ctx.lineTo(-2,-26); ctx.lineTo(-8,-26); ctx.closePath(); ctx.fillStyle='rgba(255,255,255,.18)'; ctx.fill(); ctx.restore();
        rr(ctx,0,-31,26,2.6,1.3); fs(ctx,'#38bdf8'); ctx.save(); ctx.shadowColor='#38bdf8'; ctx.shadowBlur=6; fs(ctx,'#7dd3fc'); ctx.restore();
        [[26,-43],[23,-43]].forEach(([x,y])=>{ el(ctx,x,y,1,1); fs(ctx,'#64748b'); }); break; }
      case 'patch': { ctx.beginPath(); ctx.moveTo(-23,-47); ctx.quadraticCurveTo(0,-49,27,-31); ctx.strokeStyle='#0b0b0f'; ctx.lineWidth=2.2; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(12,-41); ctx.quadraticCurveTo(20,-44,26,-39); ctx.quadraticCurveTo(28,-31,20,-28); ctx.quadraticCurveTo(12,-29,12,-41); ctx.closePath();
        fs(ctx,rg(ctx,17,-38,.5,19,-35,9,[[0,'#3f3f46'],[1,'#09090b']]),'#000',1.4);
        ctx.beginPath(); ctx.moveTo(14,-39.5); ctx.quadraticCurveTo(20,-42,24.5,-38.5); ctx.strokeStyle='rgba(255,255,255,.2)'; ctx.setLineDash([1.2,1.2]); ctx.lineWidth=.7; ctx.stroke(); ctx.setLineDash([]); break; }
      case 'clown': { el(ctx,29.5,-31,6.5,6.2); fs(ctx,rg(ctx,27.5,-33.5,.6,29.5,-31,7,[[0,'#fecaca'],[.25,'#ef4444'],[1,'#7f1d1d']]),'#450a0a',1.3); el(ctx,27.6,-33.6,1.8,1.2,-.5); fs(ctx,'rgba(255,255,255,.85)'); break; }
      case 'blush': [[23,-16.5,4.6],[8,-15.5,4]].forEach(([x,y,r])=>{ el(ctx,x,y,r,r*.6); fs(ctx,rg(ctx,x,y,.3,x,y,r,[[0,'rgba(251,113,133,.85)'],[1,'rgba(251,113,133,0)']])); }); break;
    }
  }

  // ================= الملابس (داخل حدود الجسم) =================
  const NECK=(ctx)=>{ ctx.beginPath(); ctx.moveTo(-34,-31); ctx.quadraticCurveTo(-2,-25,34,-19); };
  function garment(ctx,c,yHem,neckDy){ ctx.beginPath(); ctx.moveTo(-34,-31+(neckDy||0)); ctx.quadraticCurveTo(-2,-25+(neckDy||0),34,-19+(neckDy||0)); ctx.lineTo(34,yHem); ctx.lineTo(-34,yHem); ctx.closePath(); }
  function clothShade(ctx,A){ ctx.fillStyle=lg(ctx,-24,0,24,0,[[0,'rgba(0,0,0,.30)'],[.3,'rgba(255,255,255,.08)'],[.6,'rgba(0,0,0,0)'],[1,'rgba(0,0,0,.30)']]); ctx.fillRect(-30,-60,60,90);
    ctx.fillStyle=lg(ctx,0,-24,0,-16,[[0,'rgba(0,0,0,.28)'],[1,'rgba(0,0,0,0)']]); ctx.fillRect(-30,-30,60,14); }
  function folds(ctx,list,a){ ctx.strokeStyle='rgba(0,0,0,'+(a||.16)+')'; ctx.lineWidth=1.4; list.forEach(([x0,y0,cx,cy,x1,y1])=>{ ctx.beginPath(); ctx.moveTo(x0,y0); ctx.quadraticCurveTo(cx,cy,x1,y1); ctx.stroke(); }); }
  function hemLine(ctx,y,c){ ctx.beginPath(); ctx.moveTo(-30,y-.5); ctx.quadraticCurveTo(0,y+3,30,y-.5); ctx.strokeStyle=c||'rgba(0,0,0,.35)'; ctx.lineWidth=2; ctx.stroke(); }
  function top(ctx,id,A,P,sk){
    if(id==='hoodie'){ const C='#4b5563'; ctx.beginPath(); ctx.moveTo(-14,-22); ctx.quadraticCurveTo(-30,-24,-29,-38); ctx.quadraticCurveTo(-27,-48,-15,-47); ctx.quadraticCurveTo(-10,-36,-8,-24); ctx.closePath();
      fs(ctx,lg(ctx,-30,0,-8,0,[[0,sh(C,-.45)],[.5,sh(C,.12)],[1,sh(C,-.2)]]),'rgba(8,10,18,.9)',2.6); ctx.beginPath(); ctx.moveTo(-15,-44); ctx.quadraticCurveTo(-12,-34,-11,-25); ctx.strokeStyle='rgba(0,0,0,.35)'; ctx.lineWidth=1.4; ctx.stroke(); }
    ctx.save(); bodyClip(ctx,A);
    const fill=(c,y,dy)=>{ garment(ctx,c,y,dy); ctx.fillStyle=c; ctx.fill(); };
    switch(id){
      case 'tee': { const C='#f3f4f6'; fill(C,11); clothShade(ctx,A); folds(ctx,[[-14,-6,-8,0,-12,9],[6,-2,10,4,7,10]]); hemLine(ctx,11);
        NECK(ctx); ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=3.6; ctx.stroke(); NECK(ctx); ctx.strokeStyle='rgba(255,255,255,.9)'; ctx.lineWidth=1; ctx.stroke();
        el(ctx,12,-6,5.5,5.5); fs(ctx,rg(ctx,10.5,-7.5,.5,12,-6,6,[[0,'#fde68a'],[1,'#f97316']])); el(ctx,12,-6,8,2.2,-.3); fs(ctx,null,'#7c3aed',1.2); break; }
      case 'hoodie': { const C='#4b5563'; fill(C,12); clothShade(ctx,A); folds(ctx,[[-16,-8,-10,0,-14,10],[2,-10,6,-2,3,6]],.2);
        rr(ctx,2,-3,22,13,4); fs(ctx,lg(ctx,0,-3,0,10,[[0,sh(C,-.15)],[1,sh(C,-.35)]]),'rgba(0,0,0,.35)',1.2); ln(ctx,[4,-1,4,8],'rgba(255,255,255,.2)',.8);
        ctx.beginPath(); ctx.moveTo(-30,9); ctx.quadraticCurveTo(0,13,30,9); ctx.lineTo(30,13); ctx.lineTo(-30,13); fs(ctx,sh(C,-.3)); for(let x=-24;x<26;x+=2.5) ln(ctx,[x,9.5+Math.abs(x)*.02,x,12.5],'rgba(0,0,0,.25)',.7);
        break; }
      case 'suit': { const C='#1f2a3d'; fill(C,14); clothShade(ctx,A);
        ctx.beginPath(); ctx.moveTo(6,-23); ctx.lineTo(24,-20); ctx.lineTo(16,0); ctx.closePath(); fs(ctx,lg(ctx,0,-22,0,0,[[0,'#ffffff'],[1,'#dbe4ee']]));
        ctx.beginPath(); ctx.moveTo(15,-21); ctx.lineTo(19,-20.5); ctx.lineTo(18,-17); ctx.lineTo(16,-17); ctx.closePath(); fs(ctx,'#991b1b'); ctx.beginPath(); ctx.moveTo(16,-17); ctx.lineTo(18,-17); ctx.lineTo(19.5,-4); ctx.lineTo(17,-1); ctx.lineTo(15,-4); ctx.closePath(); fs(ctx,lg(ctx,15,0,20,0,[[0,'#b91c1c'],[1,'#7f1d1d']]));
        ctx.save(); ctx.clip(); ctx.strokeStyle='rgba(253,224,71,.45)'; ctx.lineWidth=.8; for(let y=-16;y<0;y+=3){ ctx.beginPath(); ctx.moveTo(14,y); ctx.lineTo(21,y-3); ctx.stroke(); } ctx.restore();
        ctx.beginPath(); ctx.moveTo(5,-23); ctx.lineTo(11,-12); ctx.lineTo(8,-10); ctx.lineTo(15,0); ctx.strokeStyle=sh(C,-.5); ctx.lineWidth=1.6; ctx.stroke(); ctx.beginPath(); ctx.moveTo(5.5,-22); ctx.lineTo(11,-12.5); ctx.strokeStyle='rgba(255,255,255,.15)'; ctx.lineWidth=.8; ctx.stroke();
        [[14,4],[14,9.5]].forEach(([x,y])=>{ el(ctx,x,y,1.3,1.3); fs(ctx,'#0b1220','rgba(255,255,255,.3)',.5); });
        ctx.beginPath(); ctx.moveTo(-6,-8); ctx.lineTo(2,-8.5); ctx.strokeStyle=sh(C,-.5); ctx.lineWidth=1.2; ctx.stroke(); ctx.beginPath(); ctx.moveTo(-5,-8); ctx.lineTo(-3.5,-11); ctx.lineTo(-1,-9); ctx.lineTo(1,-11.5); ctx.lineTo(1.5,-8.4); ctx.closePath(); fs(ctx,'#e0f2fe');
        hemLine(ctx,14,'rgba(0,0,0,.45)'); break; }
      case 'thobe': { const C='#f5f6f8'; fill(C,40); clothShade(ctx,A); folds(ctx,[[-14,-4,-10,10,-13,24],[2,0,6,12,3,24],[-4,8,-1,16,-3,24]],.1);
        NECK(ctx); ctx.strokeStyle='#d6dbe2'; ctx.lineWidth=4.2; ctx.stroke(); NECK(ctx); ctx.strokeStyle='#fff'; ctx.lineWidth=1.2; ctx.stroke();
        ln(ctx,[17,-20,16,-2],'#dfe3ea',2.6); [-16,-11,-6].forEach(y=>{ el(ctx,16.6,y,1.1,1.1); fs(ctx,'#94a3b8'); });
        el(ctx,-6,-6,5,2.2,.2); fs(ctx,null,'rgba(0,0,0,.08)',1); break; }
      case 'jersey': { const C='#16a34a'; fill(C,11); clothShade(ctx,A);
        ctx.fillStyle='rgba(255,255,255,.07)'; for(let x=-26;x<30;x+=2.2) for(let y=-24;y<12;y+=2.2) ctx.fillRect(x,y,.8,.8);
        ctx.fillStyle=sh(C,-.35); ctx.beginPath(); ctx.moveTo(-26,-30); ctx.lineTo(-14,-30); ctx.lineTo(-17,12); ctx.lineTo(-26,12); ctx.fill();
        ctx.beginPath(); ctx.moveTo(8,-22.5); ctx.lineTo(15,-12); ctx.lineTo(22,-20.5); ctx.strokeStyle='#fff'; ctx.lineWidth=3; ctx.stroke(); ctx.strokeStyle='#14532d'; ctx.lineWidth=1; ctx.stroke();
        ctx.font='900 13px Arial Black, sans-serif'; ctx.textAlign='center'; ctx.lineWidth=2.6; ctx.strokeStyle='#14532d'; ctx.strokeText('10',6,5); ctx.fillStyle='#fff'; ctx.fillText('10',6,5);
        hemLine(ctx,11); break; }
      case 'lab': { const C='#f8fafc'; fill(C,24); clothShade(ctx,A); folds(ctx,[[-15,-6,-11,6,-14,20],[0,4,3,12,1,22]],.1);
        ctx.beginPath(); ctx.moveTo(6,-23); ctx.lineTo(14,-8); ctx.lineTo(11,-6); ctx.lineTo(13,24); ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=1.6; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(6,-23); ctx.lineTo(23,-20); ctx.lineTo(14,-8); ctx.closePath(); fs(ctx,'#bae6fd');
        rr(ctx,-4,-12,9,9,1.5); fs(ctx,'#eef2f6','#cbd5e1',1); [[-2,'#2563eb'],[1,'#dc2626'],[3.5,'#111827']].forEach(([x,c])=>{ rr(ctx,x-.7,-15.5,1.6,6,.6); fs(ctx,c); });
        [[17,2],[16.8,10]].forEach(([x,y])=>{ el(ctx,x,y,1.3,1.3); fs(ctx,'#e2e8f0','#94a3b8',.6); });
        rr(ctx,-2,8,10,1.4,.7); fs(ctx,'#cbd5e1'); break; }
      case 'vest': { const C='#f97316'; fill(C,12); clothShade(ctx,A);
        ctx.fillStyle='rgba(0,0,0,.08)'; for(let x=-26;x<30;x+=2) for(let y=-24;y<12;y+=2) if((x+y)%4===0) ctx.fillRect(x,y,1,1);
        [-9,1].forEach(y=>{ ctx.beginPath(); ctx.moveTo(-30,y-3); ctx.quadraticCurveTo(0,y+1,30,y-4); ctx.lineTo(30,y+1); ctx.quadraticCurveTo(0,y+5.5,-30,y+2); ctx.closePath(); fs(ctx,lg(ctx,0,y-3,0,y+5,[[0,'#f1f5f9'],[.5,'#94a3b8'],[1,'#e2e8f0']])); ctx.strokeStyle='#fde047'; ctx.lineWidth=1.2; ctx.stroke(); });
        ln(ctx,[15,-21,15.5,12],'rgba(0,0,0,.35)',1.2); hemLine(ctx,12); break; }
      case 'armor': { fill('#a3aab5',14); ctx.fillStyle=rg(ctx,6,-10,2,4,-6,30,[[0,'#f8fafc'],[.4,'#9aa3af'],[1,'#3f4652']]); garment(ctx,null,14); ctx.fill();
        [-12,-2,8].forEach(y=>{ ctx.beginPath(); ctx.moveTo(-30,y); ctx.quadraticCurveTo(0,y+4,30,y-1); ctx.strokeStyle='#3f4652'; ctx.lineWidth=1.8; ctx.stroke(); ctx.beginPath(); ctx.moveTo(-30,y+1.4); ctx.quadraticCurveTo(0,y+5.4,30,y+.4); ctx.strokeStyle='rgba(255,255,255,.4)'; ctx.lineWidth=.8; ctx.stroke(); });
        [[-18,-11],[-6,-9],[22,-11],[-18,-1],[22,-1]].forEach(([x,y])=>{ el(ctx,x,y,1.2,1.2); fs(ctx,rg(ctx,x-.4,y-.4,.1,x,y,1.4,[[0,'#fff'],[1,'#475569']])); });
        ctx.save(); ctx.translate(9,-6); ctx.beginPath(); ctx.moveTo(0,-5); ctx.lineTo(5,-2); ctx.lineTo(4,4); ctx.lineTo(0,7); ctx.lineTo(-4,4); ctx.lineTo(-5,-2); ctx.closePath(); fs(ctx,lg(ctx,-5,-5,5,7,[[0,'#fef3c7'],[.5,'#eab308'],[1,'#854d0e']]),'#451a03',1); star(ctx,0,1,2.6); fs(ctx,'#7f1d1d'); ctx.restore();
        hemLine(ctx,14,'rgba(0,0,0,.5)'); break; }
      case 'tux': { const C='#11151f'; fill(C,14); clothShade(ctx,A);
        ctx.beginPath(); ctx.moveTo(6,-23); ctx.lineTo(24,-20); ctx.lineTo(16,4); ctx.closePath(); fs(ctx,'#f8fafc');
        ctx.save(); ctx.clip(); ctx.strokeStyle='rgba(148,163,184,.5)'; ctx.lineWidth=.7; for(let x=9;x<24;x+=2.2){ ctx.beginPath(); ctx.moveTo(x,-23); ctx.lineTo(x-1,4); ctx.stroke(); } ctx.restore();
        [-12,-6,0].forEach(y=>{ el(ctx,16.5+y*.08,y,.9,.9); fs(ctx,'#0b0f19'); });
        ctx.beginPath(); ctx.moveTo(5,-23); ctx.lineTo(13,-6); ctx.lineTo(16,4); ctx.lineTo(9,-23); ctx.closePath(); fs(ctx,lg(ctx,5,-23,15,0,[[0,'#475569'],[.4,'#1e293b'],[1,'#020617']]));
        ctx.save(); ctx.translate(16,-18.5); [-1,1].forEach(s=>{ ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(s*6,-3); ctx.lineTo(s*6,3); ctx.closePath(); fs(ctx,'#020617','#334155',.6); }); el(ctx,0,0,1.6,1.8); fs(ctx,'#1f2937'); ctx.restore();
        hemLine(ctx,14,'rgba(255,255,255,.12)'); break; }
      case 'overall': { const C='#2f5fb3';
        ctx.beginPath(); ctx.moveTo(1,-13); ctx.lineTo(24,-14); ctx.lineTo(30,30); ctx.lineTo(-34,30); ctx.lineTo(-34,6); ctx.quadraticCurveTo(-14,7,1,6); ctx.closePath(); ctx.fillStyle=C; ctx.fill(); clothShade(ctx,A);
        ctx.fillStyle='rgba(255,255,255,.05)'; for(let i=-40;i<40;i+=2){ ctx.fillRect(i,-14,.7,44); }
        ctx.beginPath(); ctx.moveTo(1,-13); ctx.lineTo(24,-14); ctx.strokeStyle='#f59e0b'; ctx.setLineDash([1.4,1.2]); ctx.lineWidth=.8; ctx.stroke();
        rr(ctx,6,-9,12,8,2); ctx.stroke(); ctx.setLineDash([]);
        [[3,-24,4,-13],[20,-22,21,-14]].forEach(([x0,y0,x1,y1])=>{ ctx.beginPath(); ctx.moveTo(x0-2,y0); ctx.lineTo(x0+2,y0); ctx.lineTo(x1+2,y1); ctx.lineTo(x1-2,y1); ctx.closePath(); fs(ctx,sh(C,-.15)); });
        [[4,-12.5],[21,-13.5]].forEach(([x,y])=>{ rr(ctx,x-2.6,y-2,5.2,4,1); fs(ctx,lg(ctx,x-2,y-2,x+2,y+2,[[0,'#fef3c7'],[1,'#a16207']]),'#713f12',.6); });
        break; }
      case 'sweater': { const C='#b91c1c'; fill(C,12); clothShade(ctx,A);
        ctx.fillStyle='#f8fafc'; ctx.beginPath(); ctx.moveTo(-30,-11); ctx.quadraticCurveTo(0,-7,30,-12); ctx.lineTo(30,-4); ctx.quadraticCurveTo(0,1,-30,-3); ctx.closePath(); ctx.fill();
        ctx.save(); ctx.clip(); ctx.fillStyle='#15803d'; for(let x=-30;x<30;x+=6){ ctx.beginPath(); ctx.moveTo(x,-3); ctx.lineTo(x+3,-10); ctx.lineTo(x+6,-3); ctx.closePath(); ctx.fill(); } ctx.restore();
        ctx.strokeStyle='rgba(0,0,0,.18)'; ctx.lineWidth=.8; for(let x=-26;x<30;x+=3) for(let y=-20;y<10;y+=3.2){ if(y>-13&&y<-2) continue; ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x+1.2,y+1.6); ctx.lineTo(x+2.4,y); ctx.stroke(); }
        NECK(ctx); ctx.strokeStyle=sh(C,-.25); ctx.lineWidth=4; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-30,8); ctx.quadraticCurveTo(0,12,30,8); ctx.lineTo(30,13); ctx.lineTo(-30,13); fs(ctx,sh(C,-.25)); for(let x=-26;x<28;x+=2) ln(ctx,[x,9,x,12.5],'rgba(0,0,0,.25)',.7); break; }
    }
    ctx.restore();
  }
  // البنطلون: الجزء اللي على الورك (داخل الجسم) — الرجلين تتلون من CrewBase (legColor) + legDeco
  function pantsHip(ctx,id,A,c){
    ctx.save(); bodyClip(ctx,A);
    ctx.beginPath(); ctx.moveTo(-34,5); ctx.quadraticCurveTo(0,10,34,4); ctx.lineTo(34,30); ctx.lineTo(-34,30); ctx.closePath(); ctx.fillStyle=c; ctx.fill();
    if(id==='camo') camo(ctx,-30,4,60,26);
    if(id==='jeans'){ ctx.fillStyle='rgba(255,255,255,.06)'; for(let i=-40;i<40;i+=1.6) ctx.fillRect(i,4,.6,26); }
    ctx.fillStyle=lg(ctx,-24,0,24,0,[[0,'rgba(0,0,0,.32)'],[.35,'rgba(255,255,255,.08)'],[.65,'rgba(0,0,0,0)'],[1,'rgba(0,0,0,.32)']]); ctx.fillRect(-30,0,60,30);
    const belt=['jeans','black','khaki','camo'].includes(id);
    if(belt){ ctx.beginPath(); ctx.moveTo(-34,5); ctx.quadraticCurveTo(0,10,34,4); ctx.lineTo(34,8.5); ctx.quadraticCurveTo(0,14.5,-34,9.5); ctx.closePath(); fs(ctx,lg(ctx,0,5,0,12,[[0,'#5c3b1e'],[1,'#2b1a0c']]));
      rr(ctx,12,6.4,6,5.6,1.2); fs(ctx,null,lg(ctx,12,6,18,12,[[0,'#fef3c7'],[1,'#a16207']]),1.5); }
    else { ctx.beginPath(); ctx.moveTo(-34,5); ctx.quadraticCurveTo(0,10,34,4); ctx.strokeStyle=sh(c,-.35); ctx.lineWidth=4; ctx.stroke();
      if(id==='track'){ ln(ctx,[14,8,13,14],'#f8fafc',.9); ln(ctx,[16,8,17,14],'#f8fafc',.9); } }
    if(id==='jeans'||id==='khaki'){ ctx.beginPath(); ctx.moveTo(6,12); ctx.quadraticCurveTo(10,17,16,16); ctx.strokeStyle=id==='jeans'?'#f59e0b':'rgba(0,0,0,.35)'; ctx.setLineDash([1.3,1.1]); ctx.lineWidth=.8; ctx.stroke(); ctx.setLineDash([]); el(ctx,6.5,12.4,.8,.8); fs(ctx,'#fcd34d'); }
    ctx.beginPath(); ctx.moveTo(0,13); ctx.lineTo(.5,24); ctx.strokeStyle='rgba(0,0,0,.25)'; ctx.lineWidth=1; ctx.stroke();
    ctx.restore();
  }
  function camo(ctx,x,y,w,h){ const cols=['#3f4a24','#7a6a3a','#2a2f1a','#6b7d45']; for(let i=0;i<22;i++){ const px=x+((i*17.3)%w), py=y+((i*11.7)%h); ctx.beginPath(); ctx.ellipse(px,py,3+(i%3)*1.6,2+(i%2)*1.4,i,0,TAU); ctx.fillStyle=cols[i%4]; ctx.fill(); } }
  function legDeco(id,c){ return (ctx,X,Y,w,H,s)=>{
    CB().rr(ctx,X-w/2,Y,w,H,6); ctx.clip();
    if(id==='camo') camo(ctx,X-w/2,Y,w,H);
    if(id==='jeans'){ ctx.fillStyle='rgba(255,255,255,.07)'; for(let i=0;i<w;i+=1.6) ctx.fillRect(X-w/2+i,Y,.6,H); ctx.beginPath(); ctx.moveTo(X+w/2-3,Y); ctx.lineTo(X+w/2-3,Y+H); ctx.strokeStyle='rgba(245,158,11,.7)'; ctx.setLineDash([1.3,1.1]); ctx.lineWidth=.8; ctx.stroke(); ctx.setLineDash([]); }
    if(id==='track'){ ctx.fillStyle='#f8fafc'; ctx.fillRect(X+w/2-5.5,Y,1.6,H); ctx.fillRect(X+w/2-3,Y,1.6,H); }
    if(id==='black'||id==='khaki'||id==='white'){ ctx.beginPath(); ctx.moveTo(X+1,Y+2); ctx.lineTo(X+1.5,Y+H); ctx.strokeStyle='rgba(0,0,0,.2)'; ctx.lineWidth=1; ctx.stroke(); }
    if(id==='shorts'){ const y=Y+H*.42; ctx.fillStyle=sh(c,-.3); ctx.fillRect(X-w/2,y-2.2,w,2.6); ctx.fillStyle='rgba(255,255,255,.18)'; ctx.fillRect(X-w/2,y-3,w,.8); }
    // كفّة البنطلون فوق الحذاء
    if(id!=='shorts'){ ctx.fillStyle='rgba(0,0,0,.25)'; ctx.fillRect(X-w/2,Y+H-10,w,2); }
  }; }

  // ================= الظهر =================
  function back(ctx,id,A,P){
    const t=P.t||0;
    switch(id){
      case 'backpack': { const C='#56603a';
        rr(ctx,-41,-34,22,40,7); fs(ctx,lg(ctx,-41,0,-19,0,[[0,sh(C,-.45)],[.5,sh(C,.15)],[1,sh(C,-.3)]]),INK,LW);
        ctx.beginPath(); ctx.moveTo(-41,-27); ctx.quadraticCurveTo(-30,-38,-19,-27); ctx.lineTo(-19,-16); ctx.quadraticCurveTo(-30,-12,-41,-16); ctx.closePath(); fs(ctx,lg(ctx,0,-36,0,-12,[[0,sh(C,.25)],[1,sh(C,-.25)]]),INK,1.6);
        rr(ctx,-32,-17,4,7,1.2); fs(ctx,'#1c1917'); rr(ctx,-32.5,-13,5,2.6,.8); fs(ctx,'#d6d3d1');
        rr(ctx,-39,-6,18,10,3); fs(ctx,sh(C,-.12),INK,1.4); ln(ctx,[-38,-5,-22,-5],'rgba(0,0,0,.5)',1); el(ctx,-24,-5,.9,.9); fs(ctx,'#d6d3d1');
        ctx.strokeStyle='rgba(255,255,255,.2)'; ctx.setLineDash([1.2,1.2]); ctx.lineWidth=.7; rr(ctx,-39.6,-33.4,20.8,38.8,6.4); ctx.stroke(); ctx.setLineDash([]); break; }
      case 'cape': { const sw=P.sway*40+Math.sin(t/380)*2, C='#9f1239';
        ctx.beginPath(); ctx.moveTo(-18,-30); ctx.quadraticCurveTo(-38-sw,-6,-44-sw,26); ctx.quadraticCurveTo(-36-sw,22,-30-sw*.6,28); ctx.quadraticCurveTo(-22-sw*.4,23,-14,29); ctx.quadraticCurveTo(-6,24,2,28); ctx.lineTo(14,-22); ctx.closePath();
        fs(ctx,lg(ctx,-44,0,10,0,[[0,sh(C,-.5)],[.4,C],[.7,sh(C,.2)],[1,sh(C,-.4)]]),'#2a0410',LW);
        ctx.save(); ctx.clip(); ctx.strokeStyle='rgba(0,0,0,.25)'; ctx.lineWidth=2.2; [[-20,-24,-34,24],[-10,-20,-20,26]].forEach(([a,b,c2,d])=>{ ctx.beginPath(); ctx.moveTo(a,b); ctx.quadraticCurveTo(a-8-sw*.5,(b+d)/2,c2-sw*.5,d); ctx.stroke(); }); ctx.restore();
        ctx.beginPath(); ctx.moveTo(-44-sw,26); ctx.quadraticCurveTo(-36-sw,22,-30-sw*.6,28); ctx.quadraticCurveTo(-22-sw*.4,23,-14,29); ctx.quadraticCurveTo(-6,24,2,28); ctx.strokeStyle='#eab308'; ctx.lineWidth=1.6; ctx.stroke(); break; }
      case 'wings': { const fl=Math.sin(t/260)*.12;
        const wing=(dark,rot,dx)=>{ ctx.save(); ctx.translate(-16+dx,-24); ctx.rotate(rot+fl);
          for(let i=4;i>=0;i--){ const L=46-i*6; ctx.save(); ctx.rotate(-.25+i*.22); ctx.beginPath(); ctx.moveTo(0,0); ctx.quadraticCurveTo(-L*.5,-7,-L,-2); ctx.quadraticCurveTo(-L*.55,5,0,4); ctx.closePath();
            fs(ctx,lg(ctx,0,0,-L,0,[[0,dark?'#cbd5e1':'#ffffff'],[1,dark?'#94a3b8':'#e0f2fe']]),dark?'#64748b':'#94a3b8',1); ctx.beginPath(); ctx.moveTo(-2,1.5); ctx.quadraticCurveTo(-L*.5,-2,-L+3,-1); ctx.strokeStyle='rgba(100,116,139,.35)'; ctx.lineWidth=.6; ctx.stroke(); ctx.restore(); }
          el(ctx,-4,-1,7,5,-.3); fs(ctx,dark?'#cbd5e1':'#f8fafc',dark?'#64748b':'#94a3b8',1); ctx.restore(); };
        wing(true,.15,7); wing(false,.45,0); break; }
      case 'jetpack': { const fl=.7+.3*Math.sin(t/40)+.15*Math.sin(t/17);
        [-46,-35].forEach((x,i)=>{ [[1]].forEach(()=>{ ctx.beginPath(); ctx.moveTo(x-1,6); ctx.quadraticCurveTo(x+5,6+16*fl,x+5,6+22*fl); ctx.quadraticCurveTo(x+6,6+16*fl,x+11,6); ctx.closePath(); fs(ctx,lg(ctx,0,6,0,6+22*fl,[[0,'#fef9c3'],[.35,'#fb923c'],[1,'rgba(239,68,68,0)']])); });
          rr(ctx,x,-34,10,38,5); fs(ctx,lg(ctx,x,0,x+10,0,[[0,'#334155'],[.4,'#cbd5e1'],[.6,'#94a3b8'],[1,'#1e293b']]),INK,1.6);
          ctx.fillStyle='#dc2626'; ctx.fillRect(x,-22,10,3.4); ctx.beginPath(); ctx.moveTo(x+1,4); ctx.lineTo(x+9,4); ctx.lineTo(x+10,9); ctx.lineTo(x,9); ctx.closePath(); fs(ctx,'#1f2937',INK,1); });
        rr(ctx,-37,-30,6,6,1.5); fs(ctx,'#0f172a'); el(ctx,-34,-27,1.4,1.4); fs(ctx,Math.sin(t/300)>0?'#22c55e':'#14532d'); break; }
      case 'sword': { ctx.save(); ctx.translate(-30,-12); ctx.rotate(-.6);
        rr(ctx,-3.5,-6,7,34,3); fs(ctx,lg(ctx,-3.5,0,3.5,0,[[0,'#3b1d0a'],[.5,'#7c4a1e'],[1,'#2b1405']]),INK,1.4); rr(ctx,-4,24,8,5,2); fs(ctx,'#ca8a04',INK,1); rr(ctx,-4,2,8,3,1); fs(ctx,'#ca8a04');
        rr(ctx,-10,-10,20,4,2); fs(ctx,lg(ctx,-10,0,10,0,[[0,'#854d0e'],[.5,'#fde68a'],[1,'#854d0e']]),INK,1.2);
        rr(ctx,-2.4,-24,4.8,14,1.6); fs(ctx,'#3f2410',INK,1); ctx.strokeStyle='rgba(255,255,255,.25)'; ctx.lineWidth=.7; for(let y=-22;y<-11;y+=2.4){ ctx.beginPath(); ctx.moveTo(-2,y); ctx.lineTo(2,y+1.6); ctx.stroke(); }
        el(ctx,0,-26.5,3.4,3.4); fs(ctx,rg(ctx,-1,-27.5,.3,0,-26.5,3.6,[[0,'#fff'],[.4,'#ef4444'],[1,'#7f1d1d']]),INK,1); ctx.restore(); break; }
      case 'tank': { rr(ctx,-38,-36,15,40,7); fs(ctx,lg(ctx,-38,0,-23,0,[[0,'#64748b'],[.35,'#f1f5f9'],[.55,'#cbd5e1'],[1,'#475569']]),INK,LW);
        ctx.fillStyle='#eab308'; ctx.fillRect(-38,-20,15,4); ctx.fillStyle='#1e293b'; ctx.fillRect(-36,-10,11,6); ctx.fillStyle='#fde047'; ctx.font='700 4px sans-serif'; ctx.textAlign='center'; ctx.fillText('O₂',-30.5,-5.7);
        rr(ctx,-33,-41,5,6,1.5); fs(ctx,'#475569',INK,1); el(ctx,-25,-40,3,3); fs(ctx,'#f8fafc',INK,1); ln(ctx,[-25,-40,-23.6,-41.6],'#dc2626',.8);
        ctx.beginPath(); ctx.moveTo(-30.5,-41); ctx.bezierCurveTo(-30,-50,-14,-50,-10,-38); ctx.strokeStyle='#111827'; ctx.lineWidth=2.6; ctx.stroke(); ctx.strokeStyle='rgba(255,255,255,.2)'; ctx.lineWidth=.8; ctx.stroke(); break; }
      case 'guitar': { ctx.save(); ctx.translate(-31,4); ctx.rotate(-.28);
        rr(ctx,-1.8,-46,3.6,34,1); fs(ctx,lg(ctx,-2,0,2,0,[[0,'#3f2410'],[.5,'#7c4a1e'],[1,'#3f2410']]),INK,1);
        for(let y=-42;y<-14;y+=4) ln(ctx,[-1.8,y,1.8,y],'#d6d3d1',.5);
        rr(ctx,-3,-54,6,9,1.5); fs(ctx,'#2b1405',INK,1); [-52,-49,-46].forEach(y=>{ el(ctx,-4,y,1,1); fs(ctx,'#e5e7eb'); el(ctx,4,y,1,1); fs(ctx,'#e5e7eb'); });
        ctx.beginPath(); ctx.ellipse(0,-6,8,7,0,0,TAU); ctx.moveTo(10.5,8); ctx.ellipse(0,8,10.5,9.5,0,0,TAU); fs(ctx,rg(ctx,-3,0,1,0,2,14,[[0,'#fcd34d'],[.6,'#d97706'],[1,'#7c2d12']]));
        ctx.beginPath(); ctx.ellipse(0,-6,8,7,0,0,TAU); ctx.strokeStyle=INK; ctx.lineWidth=1.4; ctx.stroke(); ctx.beginPath(); ctx.ellipse(0,8,10.5,9.5,0,0,TAU); ctx.stroke();
        el(ctx,0,1,3.4,3.4); fs(ctx,'#1c1917'); rr(ctx,-4,10,8,2,.6); fs(ctx,'#1c1917'); ctx.strokeStyle='rgba(255,255,255,.6)'; ctx.lineWidth=.35; [-1,0,1].forEach(x=>{ ctx.beginPath(); ctx.moveTo(x,-46); ctx.lineTo(x,11); ctx.stroke(); });
        ctx.restore(); break; }
    }
  }
  // حزام الشنطة/الجيتار يمر فوق الجسم من قدّام (يخلي القطعة راكبة طبيعي)
  function strap(ctx,A,id){ ctx.save(); bodyClip(ctx,A);
    if(id==='guitar'){ ctx.beginPath(); ctx.moveTo(-24,-26); ctx.quadraticCurveTo(0,-14,26,8); ctx.strokeStyle='#3f2410'; ctx.lineWidth=4.2; ctx.stroke(); ctx.strokeStyle='rgba(251,191,36,.45)'; ctx.setLineDash([1.2,1.4]); ctx.lineWidth=.7; ctx.stroke(); ctx.setLineDash([]); }
    if(id==='backpack'){ ctx.beginPath(); ctx.moveTo(-22,-27); ctx.quadraticCurveTo(-12,-20,-14,10); ctx.strokeStyle='#3a4127'; ctx.lineWidth=5; ctx.stroke(); ctx.strokeStyle='rgba(255,255,255,.15)'; ctx.lineWidth=1; ctx.stroke(); rr(ctx,-17,-4,5,3,.8); fs(ctx,'#1c1917'); }
    if(id==='cape'){ ctx.beginPath(); ctx.moveTo(-24,-28); ctx.quadraticCurveTo(0,-19,24,-18); ctx.strokeStyle='#7f1d1d'; ctx.lineWidth=3.4; ctx.stroke(); }
    if(id==='tank'||id==='jetpack'){ ctx.beginPath(); ctx.moveTo(-22,-26); ctx.quadraticCurveTo(-12,-18,-15,8); ctx.strokeStyle='#1f2937'; ctx.lineWidth=4; ctx.stroke(); }
    ctx.restore();
    if(id==='cape'){ el(ctx,24,-18,3.2,3.2); fs(ctx,rg(ctx,23,-19,.3,24,-18,3.4,[[0,'#fef3c7'],[.5,'#eab308'],[1,'#713f12']]),'#3b1a04',1); }
  }
  function balloon(ctx,P){ const t=P.t||0, r=-.2+P.arm(1), hx=20-16*Math.sin(r), hy=-10+16*Math.cos(r), bx=40+Math.sin(t/700)*3, by=-70+Math.sin(t/500)*2.5;
    ctx.beginPath(); ctx.moveTo(hx,hy); ctx.bezierCurveTo(hx+10,hy-20,bx-8,by+30,bx,by+14); ctx.strokeStyle='rgba(241,245,249,.85)'; ctx.lineWidth=.8; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bx,by+12); ctx.lineTo(bx-2,by+15); ctx.lineTo(bx+2,by+15); ctx.closePath(); fs(ctx,'#be185d');
    ctx.beginPath(); ctx.moveTo(bx,by+12.5); ctx.bezierCurveTo(bx-15,by+4,bx-12,by-15,bx,by-14); ctx.bezierCurveTo(bx+12,by-15,bx+15,by+4,bx,by+12.5); ctx.closePath();
    fs(ctx,rg(ctx,bx-4,by-6,1,bx,by,16,[[0,'#fbcfe8'],[.35,'#ec4899'],[1,'#831843']]),'#500724',1.2); el(ctx,bx-4.5,by-6,2.6,4,.5); fs(ctx,'rgba(255,255,255,.7)'); }

  function bean(ctx,x,y,c,face,t,mv,alpha,sk){
    sk=sk||{}; const C=window.CrewBase; ctx.save(); ctx.translate(x,y-4); ctx.scale(.85,.85);
    const tp=sk.top&&sk.top!=='none'?sk.top:null, pid=sk.pants&&sk.pants!=='none'?sk.pants:null, bk=sk.back&&sk.back!=='none'?sk.back:null;
    // الثوب يغطي الرجلين (أبيض) والأفرول يلوّنها جينز لو ما فيه بنطلون
    let pc=pid?PANT_C[pid]:null, cover=pid==='shorts'?.42:1, deco=pid;
    if(!pid&&tp==='thobe'){ pc='#eef0f3'; cover=.78; deco='white'; } else if(!pid&&tp==='overall'){ pc='#2f5fb3'; deco='jeans'; }
    C.draw(ctx,{color:c,face,t,state:mv?'walk':'idle',alpha:alpha==null?1:alpha,legColor:pc,legCover:cover,legDeco:pc?legDeco(deco,pc):null,armColor:tp?ARM_C[tp]||null:null,
      behind:bk&&bk!=='balloon'?(cx,A,P)=>{ cx.save(); back(cx,bk,A,P); cx.restore(); }:null,
      onBody:(cx,A,P)=>{ if(pc) pantsHip(cx,deco,A,pc); if(tp) top(cx,tp,A,P,sk);
        if(tp||pc){ C.bodyPath(cx,A.body); cx.lineWidth=3.4; cx.strokeStyle='rgba(8,10,18,.85)'; cx.stroke(); }
        if(bk) strap(cx,A,bk); },
      front:sk.acc&&sk.acc!=='none'?(cx,A,P)=>{ cx.save(); acc(cx,sk.acc,A,P); cx.restore(); }:null,
      top:(cx,A,P)=>{ if(sk.hat&&sk.hat!=='none'){ cx.save(); hat(cx,sk.hat,A,P); cx.restore(); } if(bk==='balloon'){ cx.save(); balloon(cx,P); cx.restore(); } } });
    ctx.restore();
  }
  const cache={};
  function thumb(c,sk,size){
    sk=sk||{}; size=size||96; const key=[c,sk.hat,sk.acc,sk.top,sk.pants,sk.back,size].join('|'); if(cache[key]) return cache[key];
    const dpr=2, w=size, h=Math.round(size*1.5), cv=document.createElement('canvas'); cv.width=w*dpr; cv.height=h*dpr;
    const ctx=cv.getContext('2d'), s=w/80*dpr; ctx.setTransform(s,0,0,s,40*s,82*s); bean(ctx,0,0,c,1,0,false,1,sk);
    return cache[key]=cv.toDataURL();
  }
  const pick=a=>a[Math.floor(Math.random()*a.length)].id;
  const SLOTS=[{k:'hat',n:'الراس',icon:'🎩',items:HATS},{k:'acc',n:'الوجه',icon:'🕶️',items:ACCS},{k:'top',n:'الملابس',icon:'👕',items:TOPS},{k:'pants',n:'البنطلون',icon:'👖',items:PANTS},{k:'back',n:'الظهر',icon:'🎒',items:BACKS}];
  const opt=(a,p)=>Math.random()<p?pick(a):'none';
  const clean=sk=>{ const o={}; SLOTS.forEach(s=>{ const v=sk&&sk[s.k]; o[s.k]=s.items.some(i=>i.id===v)?v:'none'; }); return o; };
  window.StationSkins={HATS,ACCS,TOPS,PANTS,BACKS,SLOTS,bean,thumb,clean,randomSkin:()=>({hat:opt(HATS,.8),acc:opt(ACCS,.45),top:opt(TOPS,.6),pants:opt(PANTS,.5),back:opt(BACKS,.3)})};
})();

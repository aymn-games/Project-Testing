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
    {id:'shmagh',n:'شماغ'},{id:'helmet',n:'خوذة'},{id:'tophat',n:'قبعة رسمية'},{id:'cowboy',n:'كاوبوي'},{id:'pirate',n:'قرصان'},{id:'wizard',n:'ساحر'},{id:'beret',n:'بيريه'},{id:'santa',n:'بابا نويل'},{id:'viking',n:'فايكنغ'},{id:'bandana',n:'باندانا'},
    {id:'longhair',n:'شعر طويل'},{id:'ponytail',n:'ذيل حصان'},{id:'hijab',n:'حجاب'},{id:'hairbow',n:'فيونكة شعر'},{id:'tiara',n:'تاج أميرة'},{id:'flowercrown',n:'طوق ورد'},{id:'sunhat',n:'قبعة صيفية'}];
  const ACCS=[
    {id:'none',n:'بدون'},{id:'shades',n:'نظارة شمسية'},{id:'glasses',n:'نظارة'},{id:'stache',n:'شنب'},{id:'mask',n:'كمامة'},{id:'bow',n:'فيونكة'},{id:'scarf',n:'وشاح'},{id:'monocle',n:'مونوكل'},{id:'beard',n:'لحية'},{id:'vr',n:'نظارة VR'},{id:'patch',n:'رقعة عين'},{id:'clown',n:'أنف مهرج'},{id:'blush',n:'خدود'},{id:'lashes',n:'رموش'},{id:'earrings',n:'حلق'},{id:'pearls',n:'عقد لؤلؤ'},{id:'heartglasses',n:'نظارة قلوب'}];
  const TOPS=[{id:'none',n:'بدون'},{id:'tee',n:'تيشيرت'},{id:'hoodie',n:'هودي'},{id:'suit',n:'بدلة'},{id:'thobe',n:'ثوب'},{id:'jersey',n:'قميص رياضي'},{id:'lab',n:'لاب كوت'},{id:'vest',n:'سترة أمان'},{id:'armor',n:'درع'},{id:'tux',n:'سموكن'},{id:'overall',n:'أفرول'},{id:'sweater',n:'كنزة مخططة'},{id:'dress',n:'فستان'},{id:'abaya',n:'عباية'},{id:'oversize',n:'هودي واسع'},{id:'poncho',n:'بونشو'},{id:'kimono',n:'كيمونو'}];
  const PANTS=[{id:'none',n:'بدون'},{id:'jeans',n:'جينز'},{id:'black',n:'أسود'},{id:'khaki',n:'كاكي'},{id:'shorts',n:'شورت'},{id:'camo',n:'عسكري'},{id:'white',n:'أبيض'},{id:'track',n:'رياضي'},{id:'skirt',n:'تنورة'},{id:'baggy',n:'بنطلون واسع'},{id:'cargo',n:'كارقو'}];
  const BACKS=[{id:'none',n:'بدون'},{id:'backpack',n:'شنطة'},{id:'cape',n:'عباءة'},{id:'wings',n:'أجنحة'},{id:'jetpack',n:'جت باك'},{id:'sword',n:'سيف'},{id:'balloon',n:'بالون'},{id:'tank',n:'خزان أكسجين'},{id:'guitar',n:'جيتار'},{id:'butterfly',n:'أجنحة فراشة'},{id:'purse',n:'شنطة يد'},{id:'teddy',n:'دبدوب'},{id:'parasol',n:'شمسية'}];
  const PANT_C={jeans:'#2f5fb3',black:'#262b36',khaki:'#b08a4e',shorts:'#c2410c',camo:'#55663a',white:'#eceef2',track:'#5b3fc4',baggy:'#7aa7d9',cargo:'#5f6b4a'};
  // لون الأكمام لكل لبس (اليدين)
  const ARM_C={tee:'#f3f4f6',hoodie:'#4b5563',suit:'#1f2a3d',thobe:'#f5f6f8',jersey:'#15803d',lab:'#f8fafc',vest:'#f97316',armor:'#a3aab5',tux:'#11151f',sweater:'#b91c1c',overall:null,dress:null,abaya:'#17171f',oversize:'#a78bfa',poncho:null,kimono:'#b91c1c'};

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

  // ================= قطع إضافية: فضفاضة، أنثوية، تتحرك، وتأثيرات تتطاير =================
  // تمايل عام: يمشي ← يتأرجح مع الخطوة ويتأخر لورا (القماش يسحب)، واقف ← نسمة خفيفة
  const swing=(P,k,sp)=>P.mv?Math.sin(P.ph+(sp||0))*k-k*.6:Math.sin((P.t||0)/(sp?700+sp*100:800))*k*.35;
  const frac=x=>x-Math.floor(x), rnd=(i,k)=>frac(Math.sin(i*12.9898+(k||0)*78.233)*43758.5453);
  // اليد الأمامية (نفس حساب CrewBase)
  const handAt=P=>{ const r=-.2+P.arm(1); return {x:20-16*Math.sin(r),y:-10+16*Math.cos(r),r}; };
  function hairCap(ctx,col,P){
    capPath(ctx,25,-33,-47.5,3); fs(ctx,rg(ctx,-4,-56,2,0,-44,30,[[0,sh(col,.35)],[.5,col],[1,sh(col,-.5)]]),sh(col,-.75),LW);
    ctx.save(); capPath(ctx,25,-33,-47.5,3); ctx.clip(); ctx.lineWidth=1; for(let i=0;i<9;i++){ ctx.beginPath(); ctx.moveTo(-2+i*1.5,-55); ctx.quadraticCurveTo(-24+i*4,-50,-26+i*6.5,-34+i*-1.2); ctx.strokeStyle=i%2?'rgba(0,0,0,.22)':'rgba(255,255,255,.14)'; ctx.stroke(); }
      ctx.beginPath(); ctx.arc(D.x,D.y,19,-2.5,-1.3); ctx.strokeStyle='rgba(255,255,255,.28)'; ctx.lineWidth=2.4; ctx.stroke(); ctx.restore();
    // غرّة فوق إطار الخوذة
    ctx.beginPath(); ctx.moveTo(3,-52); [[9,-45.5],[13,-50],[17,-45],[21,-49],[26,-44.5],[24.5,-50]].forEach(([x,y],i)=>ctx.quadraticCurveTo(x-2,y-3+(i%2?0:2),x,y)); ctx.quadraticCurveTo(14,-56,3,-52); ctx.closePath();
    fs(ctx,lg(ctx,0,-56,0,-44,[[0,sh(col,.2)],[1,sh(col,-.35)]]),sh(col,-.75),1.4); }
  // فتحة الخوذة (بدون beginPath عشان تنضاف لنفس المسار)
  function holeRR(ctx){ const x=-10.5,y=-47.5,w=39,h=28,r=13.5; ctx.moveTo(x+r,y); ctx.arcTo(x,y,x,y+h,r); ctx.arcTo(x,y+h,x+w,y+h,r); ctx.arcTo(x+w,y+h,x+w,y,r); ctx.arcTo(x+w,y,x,y,r); ctx.closePath(); }
  function hatX(ctx,id,A,P){
    const t=P.t||0, HAIR='#5b3a1e';
    switch(id){
      case 'longhair': { hairCap(ctx,HAIR,P); const s=swing(P,3);
        ctx.beginPath(); ctx.moveTo(-6,-52); ctx.quadraticCurveTo(-17,-40,-16+s*.4,-14); ctx.quadraticCurveTo(-15+s*.5,-6,-11+s*.5,-4); ctx.quadraticCurveTo(-11,-20,-8,-30); ctx.quadraticCurveTo(-6,-42,0,-50); ctx.closePath();
        fs(ctx,lg(ctx,-17,0,-6,0,[[0,sh(HAIR,-.45)],[.5,sh(HAIR,.18)],[1,sh(HAIR,-.3)]]),sh(HAIR,-.75),1.6);
        ctx.strokeStyle='rgba(255,255,255,.2)'; ctx.lineWidth=.8; ctx.beginPath(); ctx.moveTo(-9,-44); ctx.quadraticCurveTo(-13,-28,-12+s*.4,-8); ctx.stroke(); return true; }
      case 'ponytail': hairCap(ctx,HAIR,P); el(ctx,-21,-46,3.4,4.2,-.4); fs(ctx,lg(ctx,-24,-50,-18,-42,[[0,'#f9a8d4'],[1,'#be185d']]),'#500724',1.2); return true;
      case 'hijab': { const C='#d8a7b8', s=swing(P,2.5);
        ctx.beginPath(); ctx.moveTo(30,-42); ctx.quadraticCurveTo(29,-61,2,-59); ctx.quadraticCurveTo(-29,-57,-29,-30); ctx.quadraticCurveTo(-31,-8,-36+s,10); ctx.quadraticCurveTo(-26+s*.6,12,-18,6); ctx.quadraticCurveTo(-4,-2,16,-8); ctx.quadraticCurveTo(28,-11,31,-18); ctx.closePath();
        holeRR(ctx);
        ctx.fillStyle=rg(ctx,-4,-52,2,0,-30,40,[[0,sh(C,.35)],[.55,C],[1,sh(C,-.45)]]); ctx.fill('evenodd'); ctx.lineWidth=LW; ctx.strokeStyle=sh(C,-.7); ctx.stroke();
        ctx.save(); ctx.beginPath(); ctx.moveTo(30,-42); ctx.quadraticCurveTo(29,-61,2,-59); ctx.quadraticCurveTo(-29,-57,-29,-30); ctx.quadraticCurveTo(-31,-8,-36+s,10); ctx.lineTo(-18,6); ctx.quadraticCurveTo(-4,-2,16,-8); ctx.lineTo(31,-18); ctx.closePath(); holeRR(ctx); ctx.clip('evenodd');
          ctx.strokeStyle='rgba(0,0,0,.18)'; ctx.lineWidth=2.2; [[-14,-54,-22,-28,-30+s,4],[-4,-56,-16,-30,-20+s*.6,2],[-18,-20,0,-14,22,-12]].forEach(([a,b,c2,d,e,f])=>{ ctx.beginPath(); ctx.moveTo(a,b); ctx.quadraticCurveTo(c2,d,e,f); ctx.stroke(); });
          ctx.strokeStyle='rgba(255,255,255,.22)'; ctx.lineWidth=1.2; ctx.beginPath(); ctx.moveTo(-8,-56); ctx.quadraticCurveTo(-24,-50,-25,-30); ctx.stroke(); ctx.restore();
        rr(ctx,-10.5,-47.5,39,28,13.5); ctx.lineWidth=1.6; ctx.strokeStyle=sh(C,-.35); ctx.stroke();
        el(ctx,27,-17,2.2,2.2); fs(ctx,rg(ctx,26.3,-17.7,.2,27,-17,2.4,[[0,'#fff'],[.5,'#fde68a'],[1,'#a16207']]),'#713f12',.6); return true; }
      case 'hairbow': { const s=swing(P,2.2,1); ctx.save(); ctx.translate(-9,-53); ctx.rotate(-.35);
        [[-1,s],[1,-s]].forEach(([d,w])=>{ ctx.beginPath(); ctx.moveTo(0,2); ctx.quadraticCurveTo(d*3+w,10,d*5+w*1.5,20); ctx.lineTo(d*9+w*1.5,18); ctx.quadraticCurveTo(d*6,8,d*2,1); ctx.closePath(); fs(ctx,lg(ctx,0,0,0,20,[[0,'#f472b6'],[1,'#9d174d']]),'#500724',1.2); });
        [-1,1].forEach(d=>{ ctx.beginPath(); ctx.moveTo(0,0); ctx.quadraticCurveTo(d*7,-11,d*15,-7); ctx.quadraticCurveTo(d*18,0,d*14,6); ctx.quadraticCurveTo(d*7,8,0,0); ctx.closePath(); fs(ctx,rg(ctx,d*8,-4,1,d*8,0,14,[[0,'#fbcfe8'],[.45,'#ec4899'],[1,'#9d174d']]),'#500724',1.4);
          ctx.beginPath(); ctx.moveTo(d*3,-1); ctx.quadraticCurveTo(d*8,-5,d*13,-4); ctx.strokeStyle='rgba(0,0,0,.25)'; ctx.lineWidth=.9; ctx.stroke(); el(ctx,d*9,-5,2.6,1.1,d*-.3); fs(ctx,'rgba(255,255,255,.5)'); });
        rr(ctx,-3.4,-4,6.8,8,2.4); fs(ctx,lg(ctx,0,-4,0,4,[[0,'#f9a8d4'],[1,'#be185d']]),'#500724',1.1); ctx.restore(); return true; }
      case 'tiara': { ctx.save(); ctx.translate(3,-52); ctx.rotate(.12);
        ctx.beginPath(); ctx.moveTo(-15,3); [[-13,-3],[-9,-1],[-5,-8],[-2,-3],[0,-13],[2,-3],[5,-8],[9,-1],[13,-3],[15,3]].forEach(([x,y])=>ctx.lineTo(x,y)); ctx.quadraticCurveTo(0,6,-15,3); ctx.closePath();
        fs(ctx,lg(ctx,-15,0,15,0,[[0,'#94a3b8'],[.3,'#f8fafc'],[.5,'#cbd5e1'],[.7,'#ffffff'],[1,'#64748b']]),'#334155',1.4);
        ctx.beginPath(); ctx.moveTo(0,-7.5); ctx.quadraticCurveTo(3,-4,0,0); ctx.quadraticCurveTo(-3,-4,0,-7.5); fs(ctx,rg(ctx,-.6,-5,.2,0,-4,4,[[0,'#fff'],[.4,'#f472b6'],[1,'#831843']]),'#500724',.7);
        [[-9,0,'#a78bfa'],[9,0,'#a78bfa'],[-5,-4.5,'#7dd3fc'],[5,-4.5,'#7dd3fc']].forEach(([x,y,c])=>{ el(ctx,x,y,1.5,1.5); fs(ctx,rg(ctx,x-.4,y-.4,.1,x,y,1.6,[[0,'#fff'],[1,c]])); });
        const tw=.5+.5*Math.sin(t/180); ctx.globalAlpha=tw; star(ctx,0,-14.5,3.2,4); fs(ctx,'#fff'); ctx.globalAlpha=1-tw*.7; star(ctx,-9,-3,2,4); fs(ctx,'#fff'); ctx.globalAlpha=1; ctx.restore(); return true; }
      case 'flowercrown': { const pts=[]; const e=capEdge(ctx,25,-41,-49,-4); for(let k=0;k<=8;k++){ const u=k/8, x=(1-u)*(1-u)*e.pB.x+2*u*(1-u)*((e.pB.x+e.pF.x)/2)+u*u*e.pF.x, y=(1-u)*(1-u)*e.pB.y+2*u*(1-u)*((e.pB.y+e.pF.y)/2-4)+u*u*e.pF.y; pts.push([x,y]); }
        capEdge(ctx,25,-41,-49,-4); ctx.strokeStyle='#3f6212'; ctx.lineWidth=2.4; ctx.stroke();
        pts.forEach(([x,y],i)=>{ if(i%2){ ctx.save(); ctx.translate(x,y); ctx.rotate(i); el(ctx,0,-3,1.8,3.6); fs(ctx,lg(ctx,-2,0,2,0,[[0,'#3f6212'],[1,'#84cc16']]),'#1a2e05',.6); ctx.restore(); } });
        const FC=['#f9a8d4','#fde68a','#ffffff','#c4b5fd','#fda4af'];
        pts.forEach(([x,y],i)=>{ if(i%2) return; const c=FC[i/2%FC.length], r=2.6+(i===4?1:0); for(let k=0;k<5;k++){ const a=k/5*TAU+i; el(ctx,x+Math.cos(a)*r*.75,y+Math.sin(a)*r*.75,r*.62,r*.62); fs(ctx,rg(ctx,x,y,.2,x+Math.cos(a)*r,y+Math.sin(a)*r,r,[[0,'#fff'],[1,c]]),sh(c,-.55),.5); } el(ctx,x,y,r*.38,r*.38); fs(ctx,'#ca8a04'); });
        return true; }
      case 'sunhat': { const s=swing(P,2.5,2), C='#e8c98a'; castShadow(ctx,A,-49,10,.4,-34,36);
        ctx.beginPath(); ctx.moveTo(-14,-49); ctx.quadraticCurveTo(-16,-67,1,-67); ctx.quadraticCurveTo(17,-67,15,-49); ctx.closePath(); fs(ctx,rg(ctx,-3,-63,1,0,-56,18,[[0,sh(C,.3)],[1,sh(C,-.35)]]),'#5c4313',LW);
        ctx.beginPath(); ctx.moveTo(-15,-55); ctx.quadraticCurveTo(0,-52,15.5,-55); ctx.lineTo(15.3,-50.5); ctx.quadraticCurveTo(0,-48,-14.6,-50.5); ctx.closePath(); fs(ctx,'#f472b6');
        ctx.beginPath(); ctx.moveTo(-14,-53); ctx.quadraticCurveTo(-26,-50+s,-31+s,-36); ctx.lineTo(-27+s,-36); ctx.quadraticCurveTo(-22,-47,-14,-51); ctx.closePath(); fs(ctx,'#db2777','#500724',1);
        ctx.beginPath(); for(let i=0;i<=24;i++){ const a=Math.PI+i/24*Math.PI, x=Math.cos(a)*37+1, y=-51+Math.sin(a)*-3+Math.sin(i*1.3+t/400)*.9; i?ctx.lineTo(x,y):ctx.moveTo(x,y); } for(let i=24;i>=0;i--){ const a=Math.PI+i/24*Math.PI, x=Math.cos(a)*37+1, y=-45+Math.sin(a)*-1.5+Math.sin(i*1.3+t/400)*1.2+(i>12?2:0); ctx.lineTo(x,y); } ctx.closePath();
        fs(ctx,lg(ctx,0,-54,0,-43,[[0,sh(C,.2)],[1,sh(C,-.5)]]),'#5c4313',LW);
        ctx.save(); ctx.clip(); ctx.strokeStyle='rgba(92,67,19,.35)'; ctx.lineWidth=.7; for(let x=-36;x<38;x+=3){ ctx.beginPath(); ctx.moveTo(x,-56); ctx.lineTo(x+4,-42); ctx.stroke(); } ctx.restore();
        ctx.save(); ctx.beginPath(); ctx.moveTo(-14,-49); ctx.quadraticCurveTo(-16,-67,1,-67); ctx.quadraticCurveTo(17,-67,15,-49); ctx.closePath(); ctx.clip(); ctx.strokeStyle='rgba(92,67,19,.3)'; ctx.lineWidth=.7; for(let y=-66;y<-49;y+=2.6){ ctx.beginPath(); ctx.moveTo(-16,y); ctx.lineTo(16,y+1); ctx.stroke(); } ctx.restore(); return true; }
    }
    return false;
  }
  // الشعر اللي ورا الجسم (يتمايل)
  function hairBack(ctx,id,P){
    const HAIR='#5b3a1e', s=swing(P,4);
    if(id==='longhair'){ ctx.beginPath(); ctx.moveTo(-6,-55); ctx.quadraticCurveTo(-30,-54,-31,-30); ctx.quadraticCurveTo(-34+s*.5,-4,-38+s,16); ctx.quadraticCurveTo(-33+s,14,-30+s*.8,20); ctx.quadraticCurveTo(-26+s*.6,14,-20+s*.4,18); ctx.quadraticCurveTo(-16,0,-12,-20); ctx.closePath();
      fs(ctx,lg(ctx,-38,0,-10,0,[[0,sh(HAIR,-.55)],[.45,sh(HAIR,.12)],[1,sh(HAIR,-.35)]]),sh(HAIR,-.75),LW);
      ctx.save(); ctx.clip(); ctx.lineWidth=1; for(let i=0;i<7;i++){ ctx.beginPath(); ctx.moveTo(-10-i*3,-50); ctx.quadraticCurveTo(-30-i+s*.3,-20,-24-i*2+s,16); ctx.strokeStyle=i%2?'rgba(0,0,0,.25)':'rgba(255,255,255,.14)'; ctx.stroke(); } ctx.restore(); }
    if(id==='ponytail'){ const b=P.mv?Math.sin(P.ph*2)*4:Math.sin((P.t||0)/600)*1.5;
      ctx.beginPath(); ctx.moveTo(-20,-49); ctx.quadraticCurveTo(-36+s,-52+b,-38+s*1.4,-34+b); ctx.quadraticCurveTo(-40+s*1.8,-18+b,-33+s*1.6,-8+b); ctx.quadraticCurveTo(-34+s,-22+b,-28+s*.5,-32); ctx.quadraticCurveTo(-24,-40,-19,-43); ctx.closePath();
      fs(ctx,lg(ctx,-40,0,-18,0,[[0,sh(HAIR,-.5)],[.5,sh(HAIR,.18)],[1,sh(HAIR,-.3)]]),sh(HAIR,-.75),LW);
      ctx.strokeStyle='rgba(255,255,255,.18)'; ctx.lineWidth=.8; ctx.beginPath(); ctx.moveTo(-24,-47); ctx.quadraticCurveTo(-34+s,-46+b,-35+s*1.5,-24+b); ctx.stroke(); }
  }

  function accX(ctx,id,A,P){
    switch(id){
      case 'lashes': { [[14,-47,-.5],[18,-47.6,-.2],[22,-47,.15],[25.5,-45.5,.5]].forEach(([x,y,a])=>{ ctx.save(); ctx.translate(x,y); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0,0); ctx.quadraticCurveTo(-1.2,-4,1.2,-6.5); ctx.strokeStyle='#0b0b0f'; ctx.lineWidth=1.6; ctx.stroke(); ctx.restore(); });
        el(ctx,22,-24.5,3.4,1.6); fs(ctx,rg(ctx,22,-24.5,.2,22,-24.5,3.6,[[0,'rgba(251,113,133,.7)'],[1,'rgba(251,113,133,0)']])); return true; }
      case 'earrings': { const a=P.mv?Math.sin(P.ph*2)*.35:Math.sin((P.t||0)/500)*.15;
        ctx.save(); ctx.translate(-9,-21); ctx.rotate(a); ln(ctx,[0,0,0,2.4],'#ca8a04',1);
        ctx.beginPath(); ctx.arc(0,7,4.6,0,TAU); ctx.strokeStyle=lg(ctx,-4,3,4,11,[[0,'#fef3c7'],[.5,'#eab308'],[1,'#854d0e']]); ctx.lineWidth=1.8; ctx.stroke();
        el(ctx,0,11.6,1.9,2.4); fs(ctx,rg(ctx,-.6,11,.2,0,11.6,2.6,[[0,'#fff'],[1,'#e2e8f0']]),'#94a3b8',.5); ctx.restore(); return true; }
      case 'pearls': { ctx.beginPath(); ctx.moveTo(-26,-25); ctx.quadraticCurveTo(0,-16,27,-17); ctx.strokeStyle='rgba(148,163,184,.6)'; ctx.lineWidth=.6; ctx.stroke();
        for(let k=0;k<=16;k++){ const u=k/16, x=(1-u)*(1-u)*-26+2*u*(1-u)*0+u*u*27, y=(1-u)*(1-u)*-25+2*u*(1-u)*-16+u*u*-17; el(ctx,x,y,1.7,1.7); fs(ctx,rg(ctx,x-.6,y-.6,.1,x,y,1.9,[[0,'#ffffff'],[.6,'#f1f5f9'],[1,'#b6bfcc']]),'rgba(100,116,139,.6)',.4); }
        ctx.beginPath(); ctx.moveTo(16,-16); ctx.quadraticCurveTo(19.5,-12,16,-8.5); ctx.quadraticCurveTo(12.5,-12,16,-16); fs(ctx,rg(ctx,15,-13,.3,16,-12,4,[[0,'#fff'],[.4,'#f472b6'],[1,'#831843']]),'#500724',.7); return true; }
      case 'heartglasses': { const H=(x,y,r)=>{ ctx.beginPath(); ctx.moveTo(x,y+r*.9); ctx.bezierCurveTo(x-r*1.4,y,x-r*.9,y-r*1.1,x,y-r*.35); ctx.bezierCurveTo(x+r*.9,y-r*1.1,x+r*1.4,y,x,y+r*.9); ctx.closePath(); };
        ln(ctx,[-4,-37,-21,-38],'#db2777',1.8);
        [[3,-35,6.2],[19,-35,8]].forEach(([x,y,r])=>{ H(x,y,r); fs(ctx,lg(ctx,x,y-r,x,y+r,[[0,'rgba(244,114,182,.75)'],[1,'rgba(190,24,93,.85)']]),'#fdf2f8',2); ctx.save(); H(x,y,r); ctx.clip(); el(ctx,x-r*.4,y-r*.35,r*.35,r*.2,-.5); fs(ctx,'rgba(255,255,255,.65)'); ctx.restore(); H(x,y,r); ctx.strokeStyle='#be185d'; ctx.lineWidth=.8; ctx.stroke(); });
        ln(ctx,[9,-36,11.5,-36.5],'#fdf2f8',1.6); return true; }
    }
    return false;
  }

  // ---- لبس فضفاض: يطلع برا حدود الجسم ويتمايل ----
  function topX(ctx,id,A,P){
    const s=swing(P,3), s2=swing(P,2,1.6), t=P.t||0;
    const bodice=(c,yHem)=>{ ctx.save(); bodyClip(ctx,A); garment(ctx,c,yHem); ctx.fillStyle=c; ctx.fill(); clothShade(ctx,A); ctx.restore(); };
    switch(id){
      case 'dress': { const C='#e64d9a';
        bodice(C,4);
        ctx.save(); bodyClip(ctx,A); ctx.beginPath(); ctx.moveTo(-30,-27); ctx.quadraticCurveTo(-2,-21,30,-16); ctx.strokeStyle='#fbcfe8'; ctx.lineWidth=3; ctx.stroke(); for(let x=-24;x<26;x+=4){ el(ctx,x,-24+(x+24)*.17,1.2,1.2); fs(ctx,'#fff'); } ctx.restore();
        const hemY=33, pts=[]; for(let i=0;i<=10;i++){ const u=i/10, x=-33+u*68+s*(1-u*.4), y=hemY+Math.sin(u*Math.PI)*2+Math.sin(u*TAU*2.5+t/300)*.8; pts.push([x,y]); }
        const skirt=()=>{ ctx.beginPath(); ctx.moveTo(-25,1); ctx.quadraticCurveTo(0,6,27,0); ctx.lineTo(pts[10][0],pts[10][1]); for(let i=9;i>=0;i--){ const [x,y]=pts[i], [x1,y1]=pts[i+1]; ctx.quadraticCurveTo((x+x1)/2,(y+y1)/2+3,x,y); } ctx.closePath(); };
        skirt(); fs(ctx,lg(ctx,-34,0,36,0,[[0,sh(C,-.45)],[.35,sh(C,.15)],[.6,C],[1,sh(C,-.4)]]),sh(C,-.7),LW);
        ctx.save(); skirt(); ctx.clip(); ctx.strokeStyle='rgba(0,0,0,.18)'; ctx.lineWidth=1.4; for(let i=0;i<=8;i++){ const x0=-22+i*6, x1=pts[Math.min(10,Math.round(i*10/8))][0]; ctx.beginPath(); ctx.moveTo(x0,3); ctx.quadraticCurveTo((x0+x1)/2+s*.3,18,x1,hemY+2); ctx.stroke(); }
          ctx.fillStyle=lg(ctx,0,hemY-6,0,hemY+3,[[0,'rgba(255,255,255,0)'],[1,'rgba(255,255,255,.35)']]); ctx.fillRect(-40,hemY-6,80,10); ctx.restore();
        ctx.beginPath(); ctx.moveTo(-25,1); ctx.quadraticCurveTo(0,6,27,0); ctx.strokeStyle='#be185d'; ctx.lineWidth=3; ctx.stroke();
        ctx.save(); ctx.translate(-25,2); [-1,1].forEach(d=>{ ctx.beginPath(); ctx.moveTo(0,0); ctx.quadraticCurveTo(-5,d*-6,-9,d*-3); ctx.quadraticCurveTo(-8,d*2,0,0); fs(ctx,'#f9a8d4','#9d174d',1); }); ctx.beginPath(); ctx.moveTo(0,0); ctx.quadraticCurveTo(-4+s,8,-6+s*1.5,14); ctx.strokeStyle='#f472b6'; ctx.lineWidth=2.2; ctx.stroke(); ctx.restore();
        return true; }
      case 'abaya': { const C='#17171f';
        const robe=()=>{ ctx.beginPath(); ctx.moveTo(-27,-29); ctx.quadraticCurveTo(-31,-6,-36+s,33); ctx.quadraticCurveTo(-30+s,36,-20+s*.7,34); ctx.quadraticCurveTo(0,37,20+s*.5,34); ctx.quadraticCurveTo(30+s*.4,35,34+s*.4,32); ctx.quadraticCurveTo(30,4,28,-18); ctx.quadraticCurveTo(0,-25,-27,-29); ctx.closePath(); };
        robe(); fs(ctx,lg(ctx,-36,0,34,0,[[0,'#000'],[.35,'#2a2a36'],[.55,C],[1,'#000']]),'#000',LW);
        ctx.save(); robe(); ctx.clip(); ctx.strokeStyle='rgba(255,255,255,.07)'; ctx.lineWidth=2; [[-20,-20,-28+s,32],[-6,-18,-10+s*.7,34],[8,-16,8+s*.5,34]].forEach(([a,b,c2,d])=>{ ctx.beginPath(); ctx.moveTo(a,b); ctx.quadraticCurveTo(a-3,(b+d)/2,c2,d); ctx.stroke(); });
          ctx.strokeStyle='rgba(0,0,0,.6)'; ctx.lineWidth=1.4; [[-14,-18,-18+s,33],[2,-16,1+s*.6,34]].forEach(([a,b,c2,d])=>{ ctx.beginPath(); ctx.moveTo(a,b); ctx.quadraticCurveTo(a+2,(b+d)/2,c2,d); ctx.stroke(); });
          ctx.beginPath(); ctx.moveTo(20,-19); ctx.quadraticCurveTo(22,8,22+s*.5,35); ctx.strokeStyle='#c9a227'; ctx.lineWidth=2.2; ctx.stroke(); ctx.setLineDash([1.6,1.6]); ctx.strokeStyle='#fde68a'; ctx.lineWidth=.9; ctx.beginPath(); ctx.moveTo(23.2,-18); ctx.quadraticCurveTo(25,8,25+s*.5,34); ctx.stroke(); ctx.setLineDash([]);
          ctx.beginPath(); ctx.moveTo(-36+s,31); ctx.quadraticCurveTo(0,35,34+s*.4,30); ctx.strokeStyle='#c9a227'; ctx.lineWidth=1.8; ctx.stroke();
          for(let i=0;i<5;i++){ const y=-12+i*9; ctx.beginPath(); ctx.moveTo(23,y); ctx.lineTo(25,y+2); ctx.lineTo(23,y+4); ctx.lineTo(21,y+2); ctx.closePath(); fs(ctx,'#e9c46a'); }
        ctx.restore(); return true; }
      case 'oversize': { const C='#a78bfa';
        const B2={cx:A.body.cx-.5,cy:A.body.cy+3.5,rx:A.body.rx+3.6,ry:A.body.ry+2.5};
        ctx.save(); ctx.beginPath(); ctx.moveTo(-40,-31); ctx.quadraticCurveTo(-2,-25,40,-19); ctx.lineTo(40,40); ctx.lineTo(-40,40); ctx.closePath(); ctx.clip();
          ctx.beginPath(); const L=B2.cx-B2.rx, R=B2.cx+B2.rx, hem=20+Math.abs(s)*.3; ctx.moveTo(L,-34); ctx.quadraticCurveTo(L-1.5,0,L+1+s*.3,hem); ctx.quadraticCurveTo(0,hem+4,R+s*.2,hem-1); ctx.quadraticCurveTo(R+2,0,R,-34); ctx.closePath();
          fs(ctx,lg(ctx,L,0,R,0,[[0,sh(C,-.45)],[.35,sh(C,.15)],[.6,C],[1,sh(C,-.42)]]),sh(C,-.72),LW+.4);
          ctx.clip(); ctx.strokeStyle='rgba(0,0,0,.2)'; ctx.lineWidth=1.8; [[-20,-6,-14,6,-19,18],[-4,-10,2,2,-2,20],[10,4,14,12,9,20]].forEach(([a,b,c2,d,e,f])=>{ ctx.beginPath(); ctx.moveTo(a,b); ctx.quadraticCurveTo(c2,d,e+s*.3,f); ctx.stroke(); });
          rr(ctx,1,0,25,13,5); fs(ctx,sh(C,-.12),'rgba(0,0,0,.35)',1.2);
          ctx.beginPath(); ctx.moveTo(L,hem-3); ctx.quadraticCurveTo(0,hem+1,R,hem-4); ctx.lineTo(R,hem+3); ctx.lineTo(L,hem+3); fs(ctx,sh(C,-.28)); for(let x=L+2;x<R;x+=2.2) ln(ctx,[x,hem-2,x,hem+2],'rgba(0,0,0,.25)',.7);
        ctx.restore();
        ctx.beginPath(); ctx.moveTo(-14,-22); ctx.quadraticCurveTo(-31,-24,-30,-39); ctx.quadraticCurveTo(-28,-50,-15,-48); ctx.quadraticCurveTo(-10,-36,-8,-24); ctx.closePath(); fs(ctx,lg(ctx,-31,0,-8,0,[[0,sh(C,-.45)],[.5,sh(C,.12)],[1,sh(C,-.2)]]),sh(C,-.72),2.4);
        [[17,s],[22,s*1.2]].forEach(([x,w])=>{ ctx.beginPath(); ctx.moveTo(x,-21); ctx.quadraticCurveTo(x+w*.4,-10,x-1+w,-2); ctx.strokeStyle='#f8fafc'; ctx.lineWidth=1.3; ctx.stroke(); rr(ctx,x-2+w,-3,2.2,4,1); fs(ctx,'#cbd5e1'); });
        return true; }
      case 'poncho': {
        const sh2=(x,y)=>[x+s*(y+26)/50,y];
        const pts=[[-28,-28],[-37,10],[-20,20],[0,27],[20,21],[37,11],[29,-18]].map(([x,y])=>sh2(x,y));
        const path=()=>{ ctx.beginPath(); ctx.moveTo(pts[0][0],pts[0][1]); ctx.quadraticCurveTo(-34,-14,pts[1][0],pts[1][1]); for(let i=2;i<6;i++) ctx.lineTo(pts[i][0],pts[i][1]); ctx.quadraticCurveTo(33,-6,pts[6][0],pts[6][1]); ctx.quadraticCurveTo(0,-24,pts[0][0],pts[0][1]); ctx.closePath(); };
        path(); fs(ctx,'#b45309','#3b1a04',LW);
        ctx.save(); path(); ctx.clip(); const cols=['#b45309','#fbbf24','#be123c','#0f766e','#f8fafc','#be123c','#fbbf24'];
          for(let i=0;i<14;i++){ const y=-24+i*4; ctx.beginPath(); for(let x=-40;x<=40;x+=4) ctx.lineTo(x+s*(y+26)/50,y+((x/4)%2?1.6:-1.6)); ctx.lineTo(40,y+4); ctx.lineTo(-40,y+4); ctx.closePath(); ctx.fillStyle=cols[i%cols.length]; ctx.fill(); }
          ctx.fillStyle=lg(ctx,-36,0,36,0,[[0,'rgba(0,0,0,.4)'],[.4,'rgba(255,255,255,.1)'],[1,'rgba(0,0,0,.35)']]); ctx.fillRect(-40,-30,80,60);
          ctx.strokeStyle='rgba(0,0,0,.25)'; ctx.lineWidth=1.6; [[-12,-20,-20,20],[8,-18,10,24]].forEach(([a,b,c2,d])=>{ ctx.beginPath(); ctx.moveTo(a,b); ctx.lineTo(c2+s*.5,d); ctx.stroke(); }); ctx.restore();
        path(); ctx.strokeStyle='#3b1a04'; ctx.lineWidth=LW; ctx.stroke();
        for(let i=1;i<5;i++){ const [x0,y0]=pts[i], [x1,y1]=pts[i+1]; for(let k=0;k<5;k++){ const u=k/5, x=x0+(x1-x0)*u, y=y0+(y1-y0)*u, w=swing(P,1.6,k+i); ln(ctx,[x,y,x+w,y+5],k%2?'#fbbf24':'#be123c',1.4); } }
        return true; }
      case 'kimono': { const C='#b91c1c';
        const robe=()=>{ ctx.beginPath(); ctx.moveTo(-23.5,8); ctx.quadraticCurveTo(-25,24,-29+s,35); ctx.quadraticCurveTo(0,39,27+s*.6,34); ctx.quadraticCurveTo(25,22,23.5,6); ctx.closePath(); };
        robe(); fs(ctx,lg(ctx,-29,0,27,0,[[0,sh(C,-.55)],[.4,sh(C,.1)],[.65,C],[1,sh(C,-.5)]]),sh(C,-.72),LW);
        ctx.save(); robe(); ctx.clip(); ctx.strokeStyle='rgba(0,0,0,.25)'; ctx.lineWidth=1.4; [[-14,-20+s],[0,-4+s*.8],[12,10+s*.6]].forEach(([a,b])=>{ ctx.beginPath(); ctx.moveTo(a,10); ctx.quadraticCurveTo(a-1,24,b,37); ctx.stroke(); });
          ctx.beginPath(); ctx.moveTo(-29+s,33.5); ctx.quadraticCurveTo(0,37.5,27+s*.6,32.5); ctx.strokeStyle='#fde68a'; ctx.lineWidth=2.2; ctx.stroke();
          ctx.beginPath(); ctx.moveTo(16,8); ctx.quadraticCurveTo(18,22,19+s*.6,37); ctx.strokeStyle='#f8fafc'; ctx.lineWidth=2.4; ctx.stroke(); ctx.restore();
        ctx.save(); bodyClip(ctx,A); garment(ctx,C,40); ctx.fillStyle=C; ctx.fill();
          for(let i=0;i<14;i++){ const x=-22+rnd(i)*46, y=-20+rnd(i,2)*44; for(let k=0;k<5;k++){ const a=k/5*TAU+i; el(ctx,x+Math.cos(a)*1.6,y+Math.sin(a)*1.6,1.3,1.3); fs(ctx,'rgba(252,231,243,.85)'); } el(ctx,x,y,.7,.7); fs(ctx,'#fde047'); }
          clothShade(ctx,A);
          ctx.beginPath(); ctx.moveTo(6,-23); ctx.lineTo(16,-6); ctx.lineTo(24,-20); ctx.strokeStyle='#f8fafc'; ctx.lineWidth=3; ctx.stroke(); ctx.beginPath(); ctx.moveTo(6,-23); ctx.lineTo(16,-6); ctx.strokeStyle='#fde047'; ctx.lineWidth=1; ctx.stroke();
          ctx.beginPath(); ctx.moveTo(-30,-7); ctx.quadraticCurveTo(0,-3,30,-8); ctx.lineTo(30,4); ctx.quadraticCurveTo(0,9,-30,5); ctx.closePath(); fs(ctx,lg(ctx,0,-7,0,7,[[0,'#fde68a'],[.5,'#d4a017'],[1,'#92400e']]));
          ctx.beginPath(); ctx.moveTo(-30,-1); ctx.quadraticCurveTo(0,3,30,-2); ctx.strokeStyle='#7f1d1d'; ctx.lineWidth=1.2; ctx.stroke(); ctx.restore();
        ctx.save(); ctx.translate(-26,-1); [-1,1].forEach(d=>{ ctx.beginPath(); ctx.moveTo(0,0); ctx.quadraticCurveTo(-6,d*-8,-11,d*-5); ctx.quadraticCurveTo(-10,d*1,0,0); fs(ctx,'#d4a017','#713f12',1); });
          ctx.beginPath(); ctx.moveTo(0,1); ctx.quadraticCurveTo(-5+s,10,-8+s*1.5,18); ctx.lineTo(-4+s*1.5,18); ctx.quadraticCurveTo(-2+s*.5,10,2,1); fs(ctx,'#b7791f','#713f12',1); ctx.restore();
        return true; }
    }
    return false;
  }
  // أكمام واسعة تتدلى من اليد الأمامية (فوق اليد)
  function sleeve(ctx,id,P){ const W={abaya:['#17171f','#c9a227'],kimono:['#b91c1c','#fde68a'],oversize:['#a78bfa',null],dress:null}[id]; if(!W) return;
    const h=handAt(P), s=swing(P,2,.8); ctx.save(); ctx.translate(20,-10); ctx.rotate(h.r);
    if(id==='oversize'){ ctx.beginPath(); ctx.moveTo(-6.5,-2); ctx.quadraticCurveTo(-8,8,-7,15); ctx.quadraticCurveTo(0,19,7,15); ctx.quadraticCurveTo(8,6,6.5,-2); ctx.closePath(); fs(ctx,lg(ctx,-7,0,7,0,[[0,sh(W[0],-.4)],[.5,W[0]],[1,sh(W[0],-.4)]]),sh(W[0],-.72),LW); for(let x=-5;x<6;x+=2) ln(ctx,[x,12.5,x,16],'rgba(0,0,0,.25)',.7); }
    else { ctx.beginPath(); ctx.moveTo(-6,-2); ctx.quadraticCurveTo(-12+s,8,-14+s*1.4,19); ctx.quadraticCurveTo(-2,22,9,15); ctx.quadraticCurveTo(8,6,6,-2); ctx.closePath();
      fs(ctx,lg(ctx,-14,0,9,0,[[0,sh(W[0],-.5)],[.55,sh(W[0],.15)],[1,sh(W[0],-.4)]]),id==='abaya'?'#000':sh(W[0],-.72),LW);
      ctx.beginPath(); ctx.moveTo(-14+s*1.4,19); ctx.quadraticCurveTo(-2,22,9,15); ctx.strokeStyle=W[1]; ctx.lineWidth=2; ctx.stroke(); }
    ctx.restore(); }

  // ---- بناطيل فضفاضة ----
  function skirt(ctx,A,P){ const C='#7c3aed', s=swing(P,2.5), hem=27;
    const path=()=>{ ctx.beginPath(); ctx.moveTo(-25,3); ctx.quadraticCurveTo(0,8,26,2); ctx.lineTo(32+s,hem-1); for(let i=8;i>=0;i--){ const x=-31+i*(63/8)+s*(1-i/8*.3), y=hem+(i%2?2.2:0); ctx.lineTo(x,y); } ctx.closePath(); };
    path(); fs(ctx,lg(ctx,-32,0,33,0,[[0,sh(C,-.5)],[.4,sh(C,.15)],[.65,C],[1,sh(C,-.45)]]),sh(C,-.72),LW);
    ctx.save(); path(); ctx.clip(); for(let i=0;i<9;i++){ const x0=-22+i*5.6, x1=-31+i*(63/8)+s; ctx.beginPath(); ctx.moveTo(x0,5); ctx.lineTo(x1,hem+2); ctx.strokeStyle=i%2?'rgba(0,0,0,.25)':'rgba(255,255,255,.18)'; ctx.lineWidth=1.3; ctx.stroke(); }
      ctx.strokeStyle='rgba(253,224,71,.6)'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(-40,hem-4); ctx.lineTo(40,hem-4+s*.1); ctx.stroke(); ctx.restore();
    ctx.beginPath(); ctx.moveTo(-25,3); ctx.quadraticCurveTo(0,8,26,2); ctx.strokeStyle=sh(C,-.4); ctx.lineWidth=3.4; ctx.stroke(); }
  // رجل واسعة (بقي/كارقو): قماش أعرض من الرجل وينفرش تحت
  function wideLeg(ctx,id,c,X,Y,w,H,s,P){ const sw=swing(P,1.6,s>0?0:Math.PI), top=w/2+1.5, bot=w/2+(id==='baggy'?5.5:3);
    ctx.beginPath(); ctx.moveTo(X-top,Y-1); ctx.lineTo(X+top,Y-1); ctx.quadraticCurveTo(X+top+1,Y+H*.6,X+bot+sw,Y+H-5); ctx.quadraticCurveTo(X+sw,Y+H-2.5,X-bot+sw,Y+H-5); ctx.quadraticCurveTo(X-top-1,Y+H*.6,X-top,Y-1); ctx.closePath();
    fs(ctx,lg(ctx,X-bot,0,X+bot,0,[[0,sh(c,s<0?-.5:-.35)],[.45,sh(c,s<0?-.1:.12)],[1,sh(c,-.45)]]),sh(c,-.72),LW);
    ctx.save(); ctx.clip(); ctx.strokeStyle='rgba(0,0,0,.22)'; ctx.lineWidth=1.2; [[-3,.3],[3,.7]].forEach(([dx,k])=>{ ctx.beginPath(); ctx.moveTo(X+dx,Y+H*k*.5); ctx.quadraticCurveTo(X+dx+2,Y+H*.7,X+dx*1.4+sw,Y+H-4); ctx.stroke(); });
      if(id==='cargo'){ rr(ctx,X-bot+1+sw*.4,Y+H*.38,9,9,1.5); fs(ctx,sh(c,-.12),'rgba(0,0,0,.4)',1); rr(ctx,X-bot+1+sw*.4,Y+H*.38,9,3,1); fs(ctx,sh(c,-.3)); el(ctx,X-bot+5.5+sw*.4,Y+H*.38+1.5,.8,.8); fs(ctx,'#1c1917'); }
      if(id==='baggy'){ ctx.fillStyle='rgba(255,255,255,.07)'; for(let i=-12;i<12;i+=1.6) ctx.fillRect(X+i,Y,.6,H); }
    ctx.restore(); }

  // ---- أغراض باليد / بالظهر تتحرك ----
  function backX(ctx,id,A,P){ const t=P.t||0;
    if(id==='butterfly'){ const fl=.72+.28*Math.cos(t/120), wing=(sx,dark)=>{ ctx.save(); ctx.translate(dark?-14:-20,dark?-30:-22); ctx.rotate(dark?.35:-.05); ctx.scale(fl*(dark?1.15:1.4),dark?1.2:1.35);
        ctx.beginPath(); ctx.moveTo(0,0); ctx.bezierCurveTo(-14,-30,-40,-30,-36,-8); ctx.bezierCurveTo(-34,0,-14,2,0,0); ctx.closePath(); fs(ctx,rg(ctx,-22,-14,2,-20,-12,26,[[0,dark?'#c4b5fd':'#fde68a'],[.5,dark?'#8b5cf6':'#f472b6'],[1,dark?'#4c1d95':'#7e22ce']]),'#1e1b4b',1.6);
        ctx.beginPath(); ctx.moveTo(0,2); ctx.bezierCurveTo(-10,6,-28,14,-22,24); ctx.bezierCurveTo(-14,28,-6,14,0,4); ctx.closePath(); fs(ctx,rg(ctx,-14,14,1,-14,14,16,[[0,dark?'#ddd6fe':'#fbcfe8'],[1,dark?'#6d28d9':'#c026d3']]),'#1e1b4b',1.4);
        [[-26,-14,3],[-31,-10,2],[-15,15,2.2]].forEach(([x,y,r])=>{ el(ctx,x,y,r,r); fs(ctx,'rgba(255,255,255,.75)','#1e1b4b',.6); });
        ctx.restore(); }; wing(0,true); wing(0,false); return true; }
    return false; }
  function handItem(ctx,id,P){ const t=P.t||0, h=handAt(P), a=P.mv?Math.sin(P.ph)*.35:Math.sin(t/600)*.1;
    if(id==='purse'){ ctx.save(); ctx.translate(h.x,h.y+2); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(-5,10); ctx.quadraticCurveTo(0,-4,5,10); ctx.strokeStyle='#c9a227'; ctx.lineWidth=1.6; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-9,10); ctx.lineTo(9,10); ctx.quadraticCurveTo(11,22,8,23); ctx.lineTo(-8,23); ctx.quadraticCurveTo(-11,22,-9,10); ctx.closePath(); fs(ctx,lg(ctx,-10,0,10,0,[[0,'#831843'],[.4,'#f472b6'],[1,'#9d174d']]),'#3b0a22',1.6);
      ctx.save(); ctx.clip(); ctx.strokeStyle='rgba(255,255,255,.25)'; ctx.lineWidth=.7; for(let k=-20;k<20;k+=4){ ctx.beginPath(); ctx.moveTo(k,10); ctx.lineTo(k+13,23); ctx.moveTo(k+13,10); ctx.lineTo(k,23); ctx.stroke(); } ctx.restore();
      ctx.beginPath(); ctx.moveTo(-9,10); ctx.quadraticCurveTo(0,17,9,10); fs(ctx,'#be185d','#3b0a22',1); rr(ctx,-2,13,4,3,1); fs(ctx,'#fcd34d','#713f12',.6); ctx.restore(); return true; }
    if(id==='teddy'){ ctx.save(); ctx.translate(h.x+3,h.y+5); ctx.rotate(a*.7); const B='#a0632e', b=(x,y,rx,ry,c)=>{ el(ctx,x,y,rx,ry); fs(ctx,rg(ctx,x-rx*.3,y-ry*.3,.5,x,y,Math.max(rx,ry),[[0,sh(c,.3)],[1,sh(c,-.35)]]),'#3b1d0a',1.2); };
      b(-5,9,3,4,B); b(5,9,3,4,B); b(0,5,6.5,7,B); b(-7,-1,2.6,3.6,B); b(7,-1,2.6,3.6,B); b(-5,-11,2.8,2.8,B); b(5,-11,2.8,2.8,B); b(0,-6,7,6.4,B);
      el(ctx,0,-4,3,2.3); fs(ctx,'#e7c9a0'); el(ctx,0,-5,1.2,.9); fs(ctx,'#1c1917'); el(ctx,-2.6,-7.6,.9,.9); fs(ctx,'#1c1917'); el(ctx,2.6,-7.6,.9,.9); fs(ctx,'#1c1917');
      [-1,1].forEach(d=>{ ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(d*4,-2); ctx.lineTo(d*4,2); ctx.closePath(); fs(ctx,'#f472b6','#9d174d',.6); }); ctx.restore(); return true; }
    if(id==='parasol'){ const px=h.x+6+Math.sin(t/700)*1.5, py=-60+Math.sin(t/550)*1.2;
      ln(ctx,[h.x,h.y+2,px,py],'#78350f',1.6); ctx.beginPath(); ctx.arc(h.x-1.5,h.y+3,2.4,0,Math.PI); ctx.strokeStyle='#78350f'; ctx.lineWidth=1.6; ctx.stroke();
      ctx.save(); ctx.translate(px,py); ctx.rotate(.15+Math.sin(t/700)*.04);
      ctx.beginPath(); ctx.moveTo(-25,2); for(let i=0;i<6;i++){ const x0=-25+i*50/6, x1=x0+50/6; ctx.quadraticCurveTo((x0+x1)/2,6,x1,2); } ctx.quadraticCurveTo(18,-15,0,-16); ctx.quadraticCurveTo(-18,-15,-25,2); ctx.closePath();
      fs(ctx,rg(ctx,-4,-12,2,0,-6,28,[[0,'#fdf2f8'],[.5,'#f9a8d4'],[1,'#be185d']]),'#500724',1.6);
      ctx.save(); ctx.clip(); ctx.strokeStyle='rgba(131,24,67,.35)'; ctx.lineWidth=1; for(let i=1;i<6;i++){ ctx.beginPath(); ctx.moveTo(0,-16); ctx.quadraticCurveTo(-25+i*50/6,-6,-25+i*50/6,3); ctx.stroke(); } ctx.restore();
      ctx.beginPath(); for(let i=0;i<=12;i++){ const x=-25+i*50/12; ctx.moveTo(x,3); ctx.arc(x,4,1.8,0,TAU); } fs(ctx,'#fff');
      el(ctx,0,-17,1.6,1.6); fs(ctx,'#fcd34d'); ctx.restore(); return true; }
    return false; }

  // ---- تأثيرات تتطاير من اللاعب (بدون حالة: كل جزيء موقعه من الوقت) ----
  const FX=[{id:'none',n:'بدون'},{id:'hearts',n:'قلوب'},{id:'sparkles',n:'لمعة'},{id:'petals',n:'ورد يتطاير'},{id:'bubbles',n:'فقاعات'},{id:'butterflies',n:'فراشات'},{id:'stars',n:'نجوم'},{id:'fire',n:'شعلة'},{id:'snow',n:'ثلج'},{id:'music',n:'نوتات'},{id:'money',n:'فلوس'}];
  const FXC={ hearts:{n:9,L:2600,mode:'rise'}, sparkles:{n:12,L:1500,mode:'rise'}, petals:{n:10,L:3200,mode:'fall'}, bubbles:{n:9,L:2800,mode:'rise'}, butterflies:{n:3,L:5200,mode:'orbit'}, stars:{n:9,L:2200,mode:'rise'}, fire:{n:14,L:1100,mode:'flame'}, snow:{n:14,L:3600,mode:'fall'}, music:{n:6,L:2600,mode:'rise'}, money:{n:7,L:3000,mode:'fall'} };
  function heart(ctx,x,y,r){ ctx.beginPath(); ctx.moveTo(x,y+r*.9); ctx.bezierCurveTo(x-r*1.5,y-r*.1,x-r*.8,y-r*1.2,x,y-r*.35); ctx.bezierCurveTo(x+r*.8,y-r*1.2,x+r*1.5,y-r*.1,x,y+r*.9); ctx.closePath(); }
  function fxDraw(ctx,id,P,behind){ const c=FXC[id]; if(!c) return; const t=P.t||0, trail=P.mv?1:0;
    for(let i=0;i<c.n;i++){ if((i%2===1)!==!!behind) continue; const r1=rnd(i,1), r2=rnd(i,2), r3=rnd(i,3), ph=frac(t/c.L+r1), al=Math.sin(ph*Math.PI);
      let x,y,rot=0;
      if(c.mode==='rise'){ x=-22+r2*46+Math.sin(ph*TAU+i)*5-trail*ph*22; y=-20+r3*30-ph*62; }
      else if(c.mode==='fall'){ x=-30+r2*64+Math.sin(ph*TAU*1.5+i)*7-trail*ph*26; y=-78+ph*120; rot=ph*TAU*(r3>.5?1:-1)+i; }
      else if(c.mode==='flame'){ x=-26+r2*56+Math.sin(ph*9+i)*2-trail*ph*16; y=40-ph*(34+r3*22); }
      else { const a=ph*TAU+i*2.1; x=Math.cos(a)*(30+r2*8)-trail*6; y=-30+Math.sin(a*2)*14+Math.sin(a)*8; }
      if(!behind&&c.mode!=='orbit'){ const sd=x<4?-1:1; if(Math.abs(x-4)<26) x=4+sd*(26+Math.abs(x-4)*.5); }
      ctx.save(); ctx.globalAlpha*=Math.max(0,Math.min(1,al*1.4)); ctx.translate(x,y);
      switch(id){
        case 'hearts': { const r=2.6+r3*2.4; ctx.rotate(Math.sin(ph*6+i)*.3); heart(ctx,0,0,r); fs(ctx,rg(ctx,-r*.4,-r*.4,.2,0,0,r*1.4,[[0,'#fecdd3'],[.4,i%3?'#f43f5e':'#ec4899'],[1,'#9f1239']]),'#4c0519',.8); el(ctx,-r*.45,-r*.35,r*.3,r*.18,-.6); fs(ctx,'rgba(255,255,255,.7)'); break; }
        case 'sparkles': { const r=2+r3*3*al; ctx.rotate(ph*2); ctx.shadowColor='#fde68a'; ctx.shadowBlur=6; star(ctx,0,0,r,4); fs(ctx,i%3?'#fef9c3':'#e0f2fe'); break; }
        case 'petals': { ctx.rotate(rot); ctx.scale(1,.55+.45*Math.cos(ph*9+i)); el(ctx,0,0,3.4,2); fs(ctx,rg(ctx,-1,-.5,.2,0,0,3.6,[[0,'#fff1f2'],[.5,i%2?'#fda4af':'#f9a8d4'],[1,'#e11d48']]),'rgba(136,19,55,.6)',.5); break; }
        case 'bubbles': { const r=2.4+r3*3; el(ctx,0,0,r,r); fs(ctx,rg(ctx,-r*.3,-r*.3,.2,0,0,r,[[0,'rgba(255,255,255,.05)'],[.8,'rgba(186,230,253,.18)'],[1,'rgba(224,242,254,.6)']]),'rgba(224,242,254,.85)',.8); el(ctx,-r*.4,-r*.4,r*.28,r*.18,-.7); fs(ctx,'rgba(255,255,255,.9)'); ctx.beginPath(); ctx.arc(0,0,r*.75,.2,1.2); ctx.strokeStyle='rgba(244,114,182,.5)'; ctx.lineWidth=.6; ctx.stroke(); break; }
        case 'butterflies': { const f=.35+.65*Math.abs(Math.cos(t/90+i)); ctx.rotate(Math.sin(ph*TAU*2)*.3); const col=['#f472b6','#60a5fa','#fbbf24'][i%3];
          [-1,1].forEach(d=>{ ctx.save(); ctx.scale(d*f,1); el(ctx,3.4,-2.2,3.6,3); fs(ctx,rg(ctx,3,-2,.3,3,-2,4,[[0,'#fff'],[1,col]]),'#1e1b4b',.6); el(ctx,2.6,2.4,2.4,2); fs(ctx,sh(col,-.2),'#1e1b4b',.6); ctx.restore(); }); el(ctx,0,0,.8,3); fs(ctx,'#1e1b4b'); break; }
        case 'stars': { const r=2.4+r3*2.4; ctx.rotate(ph*3+i); star(ctx,0,0,r,5); fs(ctx,rg(ctx,-r*.2,-r*.2,.2,0,0,r,[[0,'#fffbeb'],[.5,'#facc15'],[1,'#b45309']]),'#713f12',.6); break; }
        case 'fire': { const r=2.2+r3*2.6*(1-ph); ctx.globalCompositeOperation='lighter'; ctx.beginPath(); ctx.moveTo(0,-r*2.2); ctx.quadraticCurveTo(r*1.2,-r*.2,0,r); ctx.quadraticCurveTo(-r*1.2,-r*.2,0,-r*2.2); fs(ctx,rg(ctx,0,0,.2,0,0,r*2,[[0,'rgba(254,249,195,.95)'],[.4,'rgba(251,146,60,.8)'],[1,'rgba(220,38,38,0)']])); break; }
        case 'snow': { const r=1.8+r3*1.8; ctx.rotate(rot); ctx.strokeStyle='rgba(240,249,255,.95)'; ctx.lineWidth=.8; for(let k=0;k<3;k++){ ctx.rotate(Math.PI/3); ctx.beginPath(); ctx.moveTo(-r,0); ctx.lineTo(r,0); ctx.stroke(); } el(ctx,0,0,.7,.7); fs(ctx,'#fff'); break; }
        case 'music': { ctx.rotate(Math.sin(ph*5+i)*.3); const col=['#a78bfa','#38bdf8','#f472b6'][i%3]; el(ctx,0,4,2.4,1.8,-.4); fs(ctx,col,'#1e1b4b',.6); ln(ctx,[2,4,2,-5],'#1e1b4b',.9); if(i%2){ el(ctx,6,3,2.4,1.8,-.4); fs(ctx,col,'#1e1b4b',.6); ln(ctx,[8,3,8,-6,2,-5],'#1e1b4b',.9); } else { ctx.beginPath(); ctx.moveTo(2,-5); ctx.quadraticCurveTo(6,-3,5,1); ctx.strokeStyle='#1e1b4b'; ctx.lineWidth=.9; ctx.stroke(); } break; }
        case 'money': { ctx.rotate(rot*.5); ctx.scale(1,.4+.6*Math.abs(Math.cos(ph*7+i))); rr(ctx,-5.5,-3,11,6,.8); fs(ctx,lg(ctx,0,-3,0,3,[[0,'#86efac'],[1,'#15803d']]),'#14532d',.6); el(ctx,0,0,1.6,1.6); fs(ctx,null,'#14532d',.5); break; }
      }
      ctx.restore(); }
  }

  function bean(ctx,x,y,c,face,t,mv,alpha,sk){
    sk=sk||{}; const C=window.CrewBase; ctx.save(); ctx.translate(x,y-4); ctx.scale(.85,.85);
    const on=v=>v&&v!=='none'?v:null, tp=on(sk.top), pid0=on(sk.pants), bk=on(sk.back), ht=on(sk.hat), ac=on(sk.acc), fx=on(sk.fx);
    const pid=pid0==='skirt'?null:pid0, HAND={purse:1,teddy:1,parasol:1}, P0=C.pose(t||0,mv?'walk':'idle');
    // الثوب يغطي الرجلين (أبيض) والأفرول يلوّنها جينز لو ما فيه بنطلون
    let pc=pid?PANT_C[pid]:null, cover=pid==='shorts'?.42:1, deco=pid;
    if(!pid&&tp==='thobe'){ pc='#eef0f3'; cover=.78; deco='white'; } else if(!pid&&tp==='overall'){ pc='#2f5fb3'; deco='jeans'; }
    const wide=deco==='baggy'||deco==='cargo';
    C.draw(ctx,{color:c,face,t,state:mv?'walk':'idle',alpha:alpha==null?1:alpha,legColor:pc,legCover:cover,
      legDeco:pc?(wide?(cx,X,Y,w,H,s)=>wideLeg(cx,deco,pc,X,Y,w,H,s,P0):legDeco(deco,pc)):null,armColor:tp?ARM_C[tp]||null:null,
      behind:(cx,A,P)=>{ if(fx){ cx.save(); fxDraw(cx,fx,P,true); cx.restore(); } if(ht){ cx.save(); hairBack(cx,ht,P); cx.restore(); }
        if(bk&&bk!=='balloon'&&!HAND[bk]){ cx.save(); if(!backX(cx,bk,A,P)) back(cx,bk,A,P); cx.restore(); } },
      onBody:(cx,A,P)=>{ if(pc) pantsHip(cx,deco,A,pc); if(pid0==='skirt'){ cx.save(); skirt(cx,A,P); cx.restore(); }
        if(tp){ cx.save(); if(!topX(cx,tp,A,P)) top(cx,tp,A,P,sk); cx.restore(); }
        if(tp||pc){ C.bodyPath(cx,A.body); cx.lineWidth=3.4; cx.strokeStyle='rgba(8,10,18,.85)'; cx.stroke(); }
        if(bk&&bk!=='butterfly'&&!HAND[bk]) strap(cx,A,bk); },
      front:ac?(cx,A,P)=>{ cx.save(); if(!accX(cx,ac,A,P)) acc(cx,ac,A,P); cx.restore(); }:null,
      top:(cx,A,P)=>{ if(tp){ cx.save(); sleeve(cx,tp,P); cx.restore(); }
        if(ht){ cx.save(); if(!hatX(cx,ht,A,P)) hat(cx,ht,A,P); cx.restore(); }
        if(bk==='balloon'){ cx.save(); balloon(cx,P); cx.restore(); } if(bk&&HAND[bk]){ cx.save(); handItem(cx,bk,P); cx.restore(); }
        if(fx){ cx.save(); fxDraw(cx,fx,P,false); cx.restore(); } } });
    ctx.restore();
  }
  const cache={};
  function thumb(c,sk,size){
    sk=sk||{}; size=size||96; const key=[c,sk.hat,sk.acc,sk.top,sk.pants,sk.back,sk.fx,size].join('|'); if(cache[key]) return cache[key];
    const dpr=2, w=size, h=Math.round(size*1.5), cv=document.createElement('canvas'); cv.width=w*dpr; cv.height=h*dpr;
    const ctx=cv.getContext('2d'), s=w/80*dpr; ctx.setTransform(s,0,0,s,40*s,82*s); bean(ctx,0,0,c,1,0,false,1,sk);
    return cache[key]=cv.toDataURL();
  }
  const pick=a=>a[Math.floor(Math.random()*a.length)].id;
  const SLOTS=[{k:'hat',n:'الراس',icon:'🎩',items:HATS},{k:'acc',n:'الوجه',icon:'🕶️',items:ACCS},{k:'top',n:'الملابس',icon:'👕',items:TOPS},{k:'pants',n:'البنطلون',icon:'👖',items:PANTS},{k:'back',n:'الظهر',icon:'🎒',items:BACKS},{k:'fx',n:'تأثيرات',icon:'✨',items:FX}];
  const opt=(a,p)=>Math.random()<p?pick(a):'none';
  const clean=sk=>{ const o={}; SLOTS.forEach(s=>{ const v=sk&&sk[s.k]; o[s.k]=s.items.some(i=>i.id===v)?v:'none'; }); return o; };
  window.StationSkins={HATS,ACCS,TOPS,PANTS,BACKS,FX,SLOTS,bean,thumb,clean,randomSkin:()=>({hat:opt(HATS,.8),acc:opt(ACCS,.45),top:opt(TOPS,.6),pants:opt(PANTS,.5),back:opt(BACKS,.3),fx:opt(FX,.2)})};
})();

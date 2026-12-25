// <ship-3d> — three.js ship scene. attr scene = JSON {players:[{id,name,skin,hair,girl,outfit,pants,out,fall,ring,vrm}], focus:id|null, duel:[id,id]|null}
// vrm: 'girl'|'boy' = شخصية اللاعب المشتركة (شخصيات البروفايل — js/agp-vrm-characters.js — docs/CHARACTERS.md) لكل اللاعبين (reg.vrm بـsh-platform.js)، والشخصية المرسومة هنا تطلع بس لين تنحمّل أو لو فشل تحميلها.
// vrmLook: شكلها اللي خصّصه اللاعب بالبروفايل (characterLook) أو null = شكل ثابت من id.
//   الموديلات تنحمّل بس لو فيه لاعب عنده vrm، ولين تخلص (أو لو فشلت) يطلع الشكل القديم. يحتاج importmap بالصفحة (game.html / lobby.html).
// عرض السفينة (من جنب لجنب): كل أبعاد السطح والدرابزين والكابينة واللوح وصفوف اللاعبين بالاتجاه هذا تنضرب فيه.
// كان 1 (سطح عرضه 10) والسطح يزدحم باللاعبين، فصار أعرض.
const BW=1.6;
// جودة الرسومات تلقائياً حسب قوة الجهاز: 0 منخفضة · 1 متوازنة · 2 قوية.
// pr = دقة الرسم (نسبة البكسل) · sh = حجم خريطة الظلال (0 = بدون ظلال) · sea = تحديث موج البحر كل كم إطار
// المستويات نفس خيارات كل الألعاب الثري دي: ضعيفة جداً / ضعيفة / متوازنة / قوية (والتلقائي يختار ويخفّف لحاله)
const GFX=[{name:'min',pr:.6,sh:0,sea:2},{name:'low',pr:.75,sh:0,sea:2},{name:'balanced',pr:1,sh:1024,sea:1},{name:'high',pr:1.5,sh:2048,sea:1}];
const GFX_KEY='ship-gfx-v2', GFX_PICK='ship-gfx-choice'; // آخر مستوى ثبت على هالجهاز، عشان المرة الجاية يبدأ منه على طول
class Ship3D extends HTMLElement {
  static get observedAttributes(){ return ['scene']; }
  constructor(){ super(); this.data={players:[],focus:null}; this.figs=new Map(); this.ang=0; }
  // نفس المشهد (الصفحة تعيد الرسم كل ثانية مع العدّاد) = ما نعيد المزامنة
  attributeChangedCallback(n,_,v){ if(v===this.lastScene) return; this.lastScene=v; try{ this.data=JSON.parse(v)||this.data; }catch(e){} if(this.T) this.sync(); }
  set scene(v){ this.attributeChangedCallback('scene',null,typeof v==='string'?v:JSON.stringify(v)); }
  connectedCallback(){
    this.style.cssText='display:block;position:absolute;inset:0;overflow:hidden';
    import('https://unpkg.com/three@0.160.0/build/three.module.js').then(T=>{ if(this.isConnected){ this.T=T; this.init(); this.sync(); } });
  }
  disconnectedCallback(){ cancelAnimationFrame(this.raf); this.ro&&this.ro.disconnect(); this.r&&this.r.dispose(); }
  tex(w,h,draw){ const c=document.createElement('canvas'); c.width=w; c.height=h; draw(c.getContext('2d'),w,h); const t=new this.T.CanvasTexture(c); t.colorSpace=this.T.SRGBColorSpace; t.anisotropy=4; return t; }
  init(){
    const T=this.T, r=this.r=new T.WebGLRenderer({antialias:true}); r.shadowMap.type=T.PCFSoftShadowMap;
    r.toneMapping=T.ACESFilmicToneMapping; r.toneMappingExposure=1.05; this.appendChild(r.domElement); r.domElement.style.cssText='display:block;width:100%;height:100%';
    const sc=this.sc=new T.Scene(); sc.background=this.tex(4,256,(g,w,h)=>{ const gr=g.createLinearGradient(0,0,0,h); gr.addColorStop(0,'#5fc4e0'); gr.addColorStop(.55,'#a8e6f0'); gr.addColorStop(1,'#d9f6f7'); g.fillStyle=gr; g.fillRect(0,0,w,h); });
    sc.fog=new T.Fog('#bdeef3',70,230);
    const cam=this.cam=new T.PerspectiveCamera(42,1,.1,600); cam.position.set(0,20,36);
    sc.add(new T.HemisphereLight('#e8fbff','#0a7fa0',1.1));
    const sun=this.sun=new T.DirectionalLight('#fff6e0',2.2); sun.position.set(-20,40,25); 
    Object.assign(sun.shadow.camera,{left:-70,right:70,top:70,bottom:-70,near:1,far:120}); sc.add(sun);
    // sea
    const sg=this.seaG=new T.PlaneGeometry(420,420,55,55); sg.rotateX(-Math.PI/2); this.seaBase=sg.attributes.position.array.slice();
    const sea=new T.Mesh(sg,new T.MeshStandardMaterial({color:'#14b4cc',roughness:.35,metalness:.05,flatShading:true})); sea.receiveShadow=true; sc.add(sea);
    const spark=new T.Mesh(new T.PlaneGeometry(420,420),new T.MeshBasicMaterial({map:this.tex(512,512,(g,w,h)=>{ g.fillStyle='rgba(255,255,255,.55)'; for(let i=0;i<260;i++){ g.beginPath(); g.ellipse(Math.random()*w,Math.random()*h,3+Math.random()*7,1+Math.random()*1.5,0,0,7); g.fill(); } }),transparent:true,depthWrite:false}));
    spark.material.map.wrapS=spark.material.map.wrapT=T.RepeatWrapping; spark.material.map.repeat.set(14,14); spark.rotation.x=-Math.PI/2; spark.position.y=.35; sc.add(spark); this.spark=spark;
    this.buildShip(); this.buildFx();
    let saved=null; try{ const v=localStorage.getItem(GFX_KEY); if(v!=null&&GFX[+v]) saved=+v; }catch(e){}
    // اختيار الستريمر بالإعدادات (0 تلقائي، 1–4 مستوى ثابت بدون تغيير تلقائي)
    let pick=0; try{ pick=+localStorage.getItem(GFX_PICK)||0; }catch(e){}
    if(pick>0&&GFX[pick-1]){ this.fixed=true; this.ceil=pick-1; this.setGfx(pick-1); }
    else { this.ceil=GFX.length-1; this.setGfx(saved!=null?saved:this.guessGfx(r)); }
    this.ro=new ResizeObserver(()=>{ const w=this.clientWidth||1,h=this.clientHeight||1; r.setSize(w,h,false); cam.aspect=w/h; cam.updateProjectionMatrix(); }); this.ro.observe(this);
    this.clock=new T.Clock(); this.camLook=new T.Vector3(0,2,0); // حد 30 إطار/ث: البث نفسه 30، فالرسم الزايد على شاشات 60/144 هرتز يستهلك كرت الشاشة بدون فايدة (نص الشغل تقريباً)
    // الإطارات تنحسب على جدول ثابت (كل 33.3ms) مو من آخر إطار، عشان تطلع 30/ث فعلاً حتى على شاشات 75 أو 144 هرتز — وقياس الأداء تحت يعتمد على هذا
    const iv=1000/30; let last=-1e9; const loop=now=>{ this.raf=requestAnimationFrame(loop); if(now-last<iv-4) return; last=now-last>iv*2?now:last+iv; this.tick(); }; this.raf=requestAnimationFrame(loop);
  }
  mat(c,o={}){ return new this.T.MeshStandardMaterial({color:c,roughness:.75,flatShading:true,...o}); }
  box(w,h,d,c,x,y,z,p){ const m=new this.T.Mesh(new this.T.BoxGeometry(w,h,d),this.mat(c)); m.position.set(x,y,z); m.castShadow=m.receiveShadow=true; (p||this.ship).add(m); return m; }
  buildShip(){
    const T=this.T, ship=this.ship=new T.Group(); this.sc.add(ship);
    const shape=new T.Shape(); shape.moveTo(-15,-5*BW); shape.lineTo(8,-5*BW); shape.quadraticCurveTo(15,-4.2*BW,17,0); shape.quadraticCurveTo(15,4.2*BW,8,5*BW); shape.lineTo(-15,5*BW); shape.lineTo(-15,-5*BW);
    const ext=(d,c,y,s=1,mat)=>{ const g=new T.ExtrudeGeometry(shape,{depth:d,bevelEnabled:false}); g.rotateX(-Math.PI/2); const m=new T.Mesh(g,mat||this.mat(c)); m.scale.set(s,1,s); m.position.y=y; m.castShadow=m.receiveShadow=true; ship.add(m); return m; };
    ext(2.4,'#f1e2b6',-1);
    ext(.35,'#2aa8a6',.55,1.012);
    const plank=this.tex(512,512,(g,w,h)=>{ g.fillStyle='#efd9a4'; g.fillRect(0,0,w,h); g.strokeStyle='rgba(150,105,55,.45)'; g.lineWidth=3; for(let y=0;y<h;y+=32){ g.beginPath(); g.moveTo(0,y); g.lineTo(w,y); g.stroke(); } for(let i=0;i<40;i++){ const y=Math.floor(Math.random()*16)*32, x=Math.random()*w; g.beginPath(); g.moveTo(x,y); g.lineTo(x,y+32); g.stroke(); } });
    plank.wrapS=plank.wrapT=T.RepeatWrapping; plank.repeat.set(.12,.12);
    ext(.1,'#fff',1.4,.97,new T.MeshStandardMaterial({map:plank,roughness:.85}));
    // الدرابزين: الجهة البعيدة كاملة، وجهة لوح السقوط (z موجب) نصها بس من جهة الكابينة، فالجهة القريبة من اللوح مفتوحة
    for(const [z,len] of [[-4.75*BW,23.5],[4.75*BW,11.75]]){ const x0=-14.75, cx=x0+len/2; this.box(len,.28,.32,'#b8693a',cx,2.65,z); for(let x=-14.5;x<=x0+len-.25;x+=2.1) this.box(.26,1.15,.26,'#f3ead2',x,2.05,z); this.box(len,.12,.2,'#f3ead2',cx,1.95,z); }
    this.box(.32,.28,9.5*BW,'#b8693a',-14.75,2.65,0);
    // cabin
    this.box(6,2.6,8*BW,'#eef0ea',-10.5,2.8,0); this.box(6.8,.45,8.8*BW,'#2aa8a6',-10.5,4.32,0);
    for(const z of [-2.2,.2]) this.box(.1,.9,1.3,'#1f7f86',-7.47,3.1,z); this.box(.1,1.8,1.4,'#8f6329',-7.47,2.4,2.6);
    for(let i=0;i<4;i++) this.box(1.6,.22,2.4,'#d9b67a',-6.6+i*.0,1.6+i*.0,0).visible=false;
    // stairs
    for(let i=0;i<4;i++) this.box(.7,.25,2.2,'#d6b06e',-7.1+i*.7,1.62+(3-i)*.32,-.6);
    // mast + sail
    const mast=new T.Mesh(new T.CylinderGeometry(.22,.3,15,10),this.mat('#7a4a22')); mast.position.set(-3,8.9,0); mast.castShadow=true; ship.add(mast);
    const boom=new T.Mesh(new T.CylinderGeometry(.12,.12,9,8),this.mat('#7a4a22')); boom.rotation.z=Math.PI/2; boom.position.set(1.3,4.6,0); ship.add(boom);
    const stripes=this.tex(512,256,(g,w,h)=>{ for(let i=0;i<8;i++){ g.fillStyle=i%2?'#f4ecd6':'#2aa8a6'; g.fillRect(i*w/8,0,w/8,h); } });
    const sg=new T.PlaneGeometry(8.4,9,16,8), pa=sg.attributes.position; for(let i=0;i<pa.count;i++){ const x=pa.getX(i), y=pa.getY(i); pa.setZ(i,Math.cos(x/8.4*Math.PI)*1.2*(1-Math.abs(y)/12)); } sg.computeVertexNormals();
    const sail=this.sail=new T.Mesh(sg,new T.MeshStandardMaterial({map:stripes,side:T.DoubleSide,roughness:.9})); sail.position.set(1.3,9.3,0); sail.castShadow=true; ship.add(sail);
    const flag=new T.Mesh(new T.PlaneGeometry(1.8,1),new T.MeshStandardMaterial({color:'#14b8a6',side:T.DoubleSide})); flag.position.set(-2.1,16.1,0); ship.add(flag); this.flag=flag;
    // ring, plank
    const ring=new T.Mesh(new T.TorusGeometry(.8,.28,10,20),this.mat('#f2876a')); ring.position.set(-13,2.4,4.95*BW); ship.add(ring);
    this.box(1.3,.18,4,'#b07a45',4,1.6,4.6*BW+2); for(const x of [3.4,4.6]) this.box(.18,.7,.18,'#f3ead2',x,1.95,4.9*BW);
    this.plankEnd=new T.Vector3(6,2.55,(4.6*BW+3.7)*1.5);
    this.sk=1.5; ship.scale.setScalar(1.5); const crew=this.crew=new T.Group(); crew.scale.setScalar(1/1.5); ship.add(crew);
    // focus ring
    const fr=this.focusRing=new T.Mesh(new T.RingGeometry(.9,1.15,32),new T.MeshBasicMaterial({color:'#fde68a',transparent:true,opacity:.9,side:T.DoubleSide})); fr.rotation.x=-Math.PI/2; fr.visible=false; this.crew.add(fr);
    const fr2=this.focusRing2=new T.Mesh(fr.geometry,fr.material.clone()); fr2.rotation.x=-Math.PI/2; fr2.visible=false; this.crew.add(fr2);
  }
  buildFx(){ const T=this.T, n=90, g=new T.SphereGeometry(.16,6,5), m=new T.MeshBasicMaterial({color:'#ffffff',transparent:true});
    this.drops=new T.InstancedMesh(g,m,n); this.drops.visible=false; this.sc.add(this.drops); this.dropV=[];
    this.wave=new T.Mesh(new T.RingGeometry(.6,1.1,40),new T.MeshBasicMaterial({color:'#ffffff',transparent:true,side:T.DoubleSide,depthWrite:false})); this.wave.rotation.x=-Math.PI/2; this.wave.visible=false; this.sc.add(this.wave); }
  splash(p){ const T=this.T; this.splashT=0; this.splashP=p.clone(); this.drops.visible=this.wave.visible=true; this.wave.position.set(p.x,.45,p.z);
    this.dropV=Array.from({length:90},()=>{ const a=Math.random()*Math.PI*2, s=2+Math.random()*5; return {p:p.clone(),v:new T.Vector3(Math.cos(a)*s*.6,5+Math.random()*9,Math.sin(a)*s*.6),k:.6+Math.random()*1.2}; }); }
  label(name){ return this.tex(512,128,(g,w,h)=>{ g.font='900 60px Zain, sans-serif'; const tw=Math.min(w-20,g.measureText(name).width+56); g.fillStyle='rgba(8,14,46,.88)'; g.beginPath(); g.roundRect((w-tw)/2,14,tw,100,50); g.fill(); g.fillStyle='#fff'; g.textAlign='center'; g.textBaseline='middle'; g.direction='rtl'; g.fillText(name,w/2,66,w-60); }); }
  figure(d,vrm){ const T=this.T, G=new T.Group(), M=(c,o={})=>new T.MeshStandardMaterial({color:c,roughness:.55,...o}),
    add=(geo,c,x,y,z,par=G,o)=>{ const m=new T.Mesh(geo,typeof c==='string'?M(c,o):c); m.position.set(x,y,z); m.castShadow=true; par.add(m); return m; };
    const skin=M(d.skin,{roughness:.5}), shade=new T.Color(d.outfit).multiplyScalar(.75).getStyle();
    const legs=[]; for(const x of [-.17,.17]){ const l=new T.Group(); l.position.set(x,.78,0); add(new T.CapsuleGeometry(.13,.42,4,10),d.pants,0,-.32,0,l); const sh=add(new T.SphereGeometry(.19,14,10),'#f8fafc',0,-.7,.07,l); sh.scale.set(1,.62,1.35); add(new T.CylinderGeometry(.19,.19,.05,14),'#334155',0,-.77,.07,l); G.add(l); legs.push(l); }
    const torso=add(new T.CapsuleGeometry(.36,.42,6,16),d.outfit,0,1.18,0); torso.scale.set(1,1,.82);
    add(new T.TorusGeometry(.3,.06,8,20),'#ffffff',0,1.52,0).rotation.x=Math.PI/2;
    add(new T.CylinderGeometry(.37,.37,.09,18),shade,0,.93,0);
    add(new T.SphereGeometry(.07,10,8),'#fde68a',0,1.22,.31);
    const arms=[]; for(const s of [-1,1]){ const a=new T.Group(); a.position.set(s*.44,1.42,0); add(new T.CapsuleGeometry(.1,.34,4,10),d.outfit,0,-.24,0,a); add(new T.SphereGeometry(.12,12,10),skin,0,-.52,0,a); a.rotation.z=s*.2; G.add(a); arms.push(a); }
    add(new T.CylinderGeometry(.13,.15,.16,12),skin,0,1.66,0);
    const head=new T.Group(); head.position.y=2.18; G.add(head);
    const hd=add(new T.SphereGeometry(.62,28,22),skin,0,0,0,head); hd.scale.set(1,.96,.94);
    for(const s of [-1,1]) add(new T.SphereGeometry(.13,12,10),skin,s*.6,-.04,0,head).scale.set(.6,1,.8);
    const hairM=M(d.hair,{roughness:.45});
    const cap=add(new T.SphereGeometry(.67,28,18,0,Math.PI*2,0,Math.PI*.52),hairM,0,.04,-.05,head); cap.rotation.x=-.32;
    for(let i=-2;i<=2;i++){ const fr=add(new T.SphereGeometry(.2,12,10),hairM,i*.17,.36-Math.abs(i)*.03,.46-Math.abs(i)*.05,head); fr.scale.set(1,.7,.6); }
    if(d.girl){ for(const s of [-1,1]){ const p=add(new T.CapsuleGeometry(.16,.55,6,12),hairM,s*.62,-.32,-.12,head); p.rotation.z=s*.12; add(new T.SphereGeometry(.09,10,8),'#f472b6',s*.6,.08,-.1,head); } }
    else add(new T.SphereGeometry(.5,18,14),hairM,0,-.05,-.28,head).scale.set(1.15,1,.8);
    const eyeW=M('#ffffff',{roughness:.2}), eyeB=M('#1e1b2e',{roughness:.2});
    for(const s of [-1,1]){ const e=add(new T.SphereGeometry(.12,16,12),eyeB,s*.22,-.02,.53,head); e.scale.set(.85,1.15,.5);
      add(new T.SphereGeometry(.04,8,6),eyeW,s*.22+.03,.05,.59,head);
      const br=add(new T.CapsuleGeometry(.025,.13,3,6),d.hair,s*.22,.2,.55,head); br.rotation.z=Math.PI/2+s*.15;
      const ch=add(new T.SphereGeometry(.09,10,8),M('#fb7185',{transparent:true,opacity:.55}),s*.36,-.2,.47,head); ch.scale.set(1,.55,.3); }
    const mouth=add(new T.TorusGeometry(.08,.022,6,14,Math.PI),'#9f1239',0,-.2,.57,head); mouth.rotation.z=Math.PI;
    // طوق النجاة (يظهر حول خصر اللاعب اللي عنده طوق): 8 قطع برتقالي فاقع/أبيض لامعة + 4 لفّات حبل ذهبية + هالة ذهبية تنبض + نجوم تدور حوله
    const buoy=new T.Group(); buoy.position.y=1.0; buoy.visible=!!d.ring; buoy.scale.setScalar(d.ring?1:.001); G.add(buoy);
    const spin=new T.Group(); spin.rotation.x=Math.PI/2; buoy.add(spin);
    const bR=M('#ff5a00',{roughness:.2,metalness:.05,emissive:'#ff4500',emissiveIntensity:.75}), bW=M('#ffffff',{roughness:.2,emissive:'#ffffff',emissiveIntensity:.35}), gold=M('#fbbf24',{roughness:.2,metalness:.85,emissive:'#b45309',emissiveIntensity:.4});
    for(let i=0;i<8;i++) add(new T.TorusGeometry(.56,.16,12,8,Math.PI/4),i%2?bW:bR,0,0,0,spin).rotation.z=i*Math.PI/4;
    for(let i=0;i<4;i++){ const w=new T.Group(); w.rotation.z=i*Math.PI/2+Math.PI/8; spin.add(w); for(const o of [-.07,.07]) add(new T.TorusGeometry(.18,.035,8,16),gold,.56,o,0,w).rotation.x=Math.PI/2; }
    const glow=new T.Mesh(new T.TorusGeometry(.56,.3,10,32),new T.MeshBasicMaterial({color:'#ffb347',transparent:true,opacity:.3,blending:T.AdditiveBlending,depthWrite:false})); glow.rotation.x=Math.PI/2; buoy.add(glow);
    const star=this.starTex||(this.starTex=this.tex(64,64,(g,w,h)=>{ const r=g.createRadialGradient(32,32,0,32,32,32); r.addColorStop(0,'rgba(255,255,255,1)'); r.addColorStop(.25,'rgba(253,230,138,.9)'); r.addColorStop(1,'rgba(253,230,138,0)'); g.fillStyle=r; g.fillRect(0,0,w,h);
      g.fillStyle='#fff'; g.beginPath(); g.moveTo(32,2); g.lineTo(36,28); g.lineTo(62,32); g.lineTo(36,36); g.lineTo(32,62); g.lineTo(28,36); g.lineTo(2,32); g.lineTo(28,28); g.closePath(); g.fill(); }));
    const stars=[0,1,2].map(i=>{ const st=new T.Sprite(new T.SpriteMaterial({map:star,transparent:true,depthWrite:false,blending:T.AdditiveBlending})); st.scale.setScalar(.38); buoy.add(st); return st; });
    const sp=new T.Sprite(new T.SpriteMaterial({map:this.label(d.name),depthTest:false,transparent:true})); sp.scale.set(3.4,.85,1); sp.position.y=3.4; sp.renderOrder=10; G.add(sp);
    G.userData={legs,arms,head,sp,buoy,spin,glow,stars}; if(vrm) this.attachVrm(G,vrm,d); return G; }
  // ---- شخصيات الأنمي (VRM): تحميل مرة وحدة، وإعادة المحاولة كل 5ث لو فشل
  loadVrm(){ if(this.vrmP||this.V) return; const base=document.baseURI;
    this.vrmP=Promise.all([import(new URL('../../js/agp-vrm-characters.js',base).href),import(new URL('../birthday-party/rig3d.js',base).href)]).then(([V,R])=>{
      R.loadClips(new URL('../birthday-party/anims/',base).href).catch(()=>{});
      return V.loadModels().then(M=>{ if(!M) throw new Error('vrm models'); this.V={make:V.makeVrmRig,M,size:V.CHAR_SIZE||1}; this.vrmP=null; if(this.T) this.sync(); }); })
      .catch(()=>{ this.vrmP=null; setTimeout(()=>{ if(this.isConnected) this.loadVrm(); },5000); }); }
  // الجسم المرسوم يختفي (الاسم والطوق يبقون) والموديل ياخذ مكانه بنفس طول شخصيات السفينة
  attachVrm(G,kind,d){ const U=G.userData, keep=new Set([U.sp,U.buoy]); G.children.forEach(o=>{ if(!keep.has(o)) o.visible=false; });
    // n من اسم اللاعب (مو رقمه بالمباراة) عشان اللي ما خصّص شكله ياخذ نفس الشكل العشوائي باللوبي والمباراة وكل مرة يلعب
    let h=0; const id=String(d.name||d.id); for(let i=0;i<id.length;i++) h=(h*31+id.charCodeAt(i))|0;
    // شكل اللاعب من البروفايل (characterLook)، وإلا شكل عشوائي ثابت. lite (مثلثات أقل) مع العدد الكبير أو الرسومات المنخفضة
    const rig=this.V.make(this.V.M[kind],{n:Math.abs(h),look:d.vrmLook||null,lite:this.gfx<=1||(this.data.players||[]).length>16});
    rig.root.scale.setScalar(kind==='boy'?2.65/1.7:2.5/1.62); rig.root.visible=true;
    // الشخصية أكبر بنسبة CHAR_SIZE: الاسم والطوق (حول الخصر) يرتفعون معها
    const cs=this.V.size; U.buoyY=cs; U.sp.position.y=3.4*cs;
    rig.root.traverse(o=>{ if(o.isMesh) o.castShadow=true; }); G.add(rig.root); U.rig=rig; U.vrmAnim=-1; }
  dropFig(f){ this.crew.remove(f.g); const r=f.g.userData.rig; if(r) r.dispose(); }
  slots(n){ const sk=this.sk, cols=Math.max(2,Math.ceil(Math.sqrt(n*2.4/BW))), rows=Math.ceil(n/cols), out=[]; const sx=Math.min(2.67,17/Math.max(1,cols-1)), sz=rows>1?Math.min(2.4,7.3*BW/(rows-1)):0;
    for(let i=0;i<n;i++){ const r=Math.floor(i/cols), c=i%cols, inRow=Math.min(cols,n-r*cols); out.push(new this.T.Vector3((3.3+(c-(inRow-1)/2)*sx+(r%2?sx/2:0))*sk,1.5*sk,(r-(rows-1)/2)*sz*sk)); } return out; }
  // نمط المواجهة: مكان الثنائي جنب بعض بمقدمة السطح (الأول يمين الشاشة والثاني يساره)
  duelSpot(i){ const sk=this.sk; return new this.T.Vector3(3.3*sk+(i?-1.1:1.1),1.5*sk,3.3*BW*sk); }
  sync(){ const ps=this.data.players||[], keep=new Set(ps.map(p=>p.id)), D=Array.isArray(this.data.duel)?this.data.duel:null;
    const sk=+Math.min(3.4,1.5*Math.max(1,Math.sqrt(ps.length/12))).toFixed(2); if(sk!==this.sk){ this.sk=sk; this.ship.scale.setScalar(sk); this.crew.scale.setScalar(1/sk); this.plankEnd.set(4*sk,1.7*sk,(4.6*BW+3.7)*sk); }
    const sl=this.slots(ps.length);
    for(const [id,f] of this.figs) if(!keep.has(id)){ this.dropFig(f); this.figs.delete(id); }
    if(ps.some(p=>p.vrm)) this.loadVrm();
    ps.forEach((p,i)=>{ let f=this.figs.get(p.id), born=false; const vrm=(p.vrm==='girl'||p.vrm==='boy')&&this.V?p.vrm:null;
      if(!f||f.name!==p.name||f.vrm!==vrm){ const was=f&&f.g.position.clone(); if(f) this.dropFig(f); f={g:this.figure(p,vrm),name:p.name,vrm,ph:Math.random()*6}; this.crew.add(f.g); this.figs.set(p.id,f); born=!was; if(was) f.g.position.copy(was); }
      // target = المكان اللي يمشي له اللاعب (مكانه الأصلي أو مكان المواجهة) — tick() يحركه له بخطوات
      const di=D?D.indexOf(p.id):-1; f.home=sl[i]; f.duel=di>=0; f.target=di>=0?this.duelSpot(di):sl[i]; if(born) f.g.position.copy(f.target);
      if(p.fall&&f.fallT==null){ f.fallT=0; f.from=f.g.position.clone(); f.splashed=false; } if(!p.fall&&!p.out){ if(f.fallT!=null) f.g.position.copy(f.target); f.fallT=null; f.g.visible=true; f.g.rotation.set(0,0,0); } if(p.out&&!p.fall){ f.fallT=null; f.g.visible=false; }
      // ring: يطلع الطوق بقفزة (ringIn) ويختفي بانكماش (ringOut) — الحركة في tick()
      if(!!p.ring!==!!f.ring){ f.ring=!!p.ring; f.ringT=born?1:0; } f.out=p.out; if(p.out&&!p.fall) f.g.visible=false; }); }
  // أول تخمين لمستوى الرسومات من الجهاز نفسه: كرت شاشة برمجي أو جهاز ضعيف جداً = منخفضة،
  // كمبيوتر بكرت شاشة منفصل (NVIDIA / Radeon / Apple M / Intel Arc) ومعالج 8 أنوية وذاكرة 8 جيجا = قوية، والباقي متوازنة
  guessGfx(r){ try{ const gl=r.getContext(), e=gl.getExtension('WEBGL_debug_renderer_info'), g=String(e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):'').toLowerCase();
      const c=navigator.hardwareConcurrency||4, m=navigator.deviceMemory||8, mob=/android|iphone|ipad|mobile/i.test(navigator.userAgent);
      if(/swiftshader|llvmpipe|software|basic render/.test(g)||c<=2||m<=2) return 1;
      if(!mob&&c>=8&&m>=8&&/nvidia|geforce|rtx|gtx|radeon|rx ?\d|apple m\d|intel.*arc/.test(g)) return 3;
      return 2; }catch(e){ return 2; } }
  // تطبيق مستوى الرسومات (يتغير وقت اللعب بدون ما يعيد بناء المشهد). منخفضة تضيف ship-lite للصفحة (تشيل التغبيش بالـ CSS)
  setGfx(i){ const G=GFX[i], r=this.r, sun=this.sun, shOn=!!G.sh, flip=shOn!==r.shadowMap.enabled; this.gfx=i; this.dataset.gfx=G.name;
    r.setPixelRatio(G.pr<1?G.pr:Math.min(devicePixelRatio||1,G.pr));
    r.shadowMap.enabled=sun.castShadow=shOn;
    if(shOn&&sun.shadow.mapSize.x!==G.sh){ if(sun.shadow.map){ sun.shadow.map.dispose(); sun.shadow.map=null; } sun.shadow.mapSize.set(G.sh,G.sh); }
    r.setSize(this.clientWidth||1,this.clientHeight||1,false);
    if(flip) this.sc.traverse(o=>{ if(o.material) (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{ m.needsUpdate=true; }); });
    try{ document.documentElement.classList.toggle('ship-lite',i<=1); }catch(e){} }
  // مراقبة الأداء وقت اللعب (الهدف 30 إطار/ث): كل ثانيتين نحسب المتوسط (بعد أول 3 ث من البداية أو من آخر تغيير).
  // · تحت 24 مرتين ورا بعض، أو تحت 18 مرة وحدة = ينزل مستوى، وما يرجع له مرة ثانية بنفس الجلسة (عشان ما يتذبذب)
  // · ثابت على 27+ لمدة 20 ثانية = يجرب يطلع مستوى (لين أعلى مستوى ما نزل منه)
  // المستوى ينحفظ بالجهاز. والتبويب المخفي (raw كبير) ما ينحسب
  perf(raw){ if(this.fixed) return; const p=this.pf||(this.pf={n:0,s:0,w:0,bad:0,good:0}); if(raw>.5){ p.n=p.s=0; return; }
    p.w+=raw; if(p.w<3) return; p.n++; p.s+=raw; if(p.s<2) return;
    const fps=p.n/p.s; p.n=p.s=0;
    const move=i=>{ this.setGfx(i); p.w=0; p.bad=p.good=0; try{ localStorage.setItem(GFX_KEY,String(i)); }catch(e){} };
    if(fps<24){ p.good=0; p.bad++; if((fps<18||p.bad>=2)&&this.gfx>0){ this.ceil=this.gfx-1; move(this.gfx-1); } }
    else { p.bad=0; if(fps>=27){ p.good++; if(p.good>=10&&this.gfx<this.ceil) move(this.gfx+1); } else p.good=0; } }
  tick(){ const T=this.T, raw=this.clock.getDelta(), dt=Math.min(raw,.05), t=this.clock.elapsedTime, d=this.data;
    if(GFX[this.gfx].sea<2||(this.seaN=(this.seaN||0)+1)%2){ const a=this.seaG.attributes.position.array, b=this.seaBase; for(let i=0;i<a.length;i+=3){ const x=b[i], z=b[i+2]; a[i+1]=Math.sin(x*.07+t*1.3)*.75+Math.cos(z*.09+t*1.05)*.55+Math.sin((x-z)*.16+t*2.1)*.25+Math.sin((x+z)*.33+t*2.9)*.1; } this.seaG.attributes.position.needsUpdate=true; } this.perf(raw);
    this.spark.material.map.offset.set(t*.012+Math.sin(t*.5)*.01,t*.018); this.spark.position.y=.55+Math.sin(t*1.2)*.12;
    this.ship.position.y=Math.sin(t*.8)*.14; this.ship.rotation.z=Math.sin(t*.6)*.008; this.ship.rotation.x=Math.cos(t*.5)*.01; this.flag.rotation.y=Math.sin(t*3)*.3;
    // names:false (شاشة المباراة) = بدون أسماء فوق اللاعبين
    for(const [,f] of this.figs) if(f.g.userData.sp) f.g.userData.sp.visible=d.names!==false;
    // طوق النجاة: دوران وتمايل ونبض الهالة والنجوم + دخول بقفزة وخروج بانكماش
    for(const [,f] of this.figs){ const U=f.g.userData, B=U.buoy; if(f.ringT==null&&!B.visible) continue;
      if(f.ringT!=null){ f.ringT=Math.min(1,f.ringT+dt/(f.ring?.6:.35)); const k=f.ringT;
        B.scale.setScalar(f.ring?Math.max(.001,1+Math.sin(k*Math.PI)*.45*(1-k)+(1-Math.pow(1-k,3))-1):Math.max(.001,1-k)); B.visible=true;
        if(k>=1){ f.ringT=null; B.visible=f.ring; B.scale.setScalar(1); } }
      U.spin.rotation.z+=dt*.8; B.position.y=(U.buoyY||1)+Math.sin(t*2.4+f.ph)*.05; B.rotation.z=Math.sin(t*1.7+f.ph)*.06;
      U.glow.material.opacity=.22+Math.sin(t*4+f.ph)*.14; const gs=1+Math.sin(t*4+f.ph)*.05; U.glow.scale.set(gs,gs,gs);
      U.stars.forEach((st,i)=>{ const a=t*1.6+i*Math.PI*2/3+f.ph; st.position.set(Math.cos(a)*.95,Math.sin(t*2.2+i*2)*.35,Math.sin(a)*.95); st.material.opacity=.55+Math.sin(t*6+i*2)*.45; st.scale.setScalar(.3+Math.sin(t*5+i)*.08); }); }
    let fallF=null, focusF=d.focus!=null?this.figs.get(d.focus):null; const duelOn=Array.isArray(d.duel);
    for(const [id,f] of this.figs){ const U=f.g.userData, ph=t*2+f.ph;
      if(f.fallT!=null){ f.fallT+=dt; const k=f.fallT, s=new T.Vector3(4*this.sk,1.5*this.sk,4.3*BW*this.sk), e=this.plankEnd; if(k<3.4) fallF=f;
        if(k<.8){ f.g.position.lerpVectors(f.from,s,k/.8); f.g.rotation.y=Math.atan2(s.x-f.from.x,s.z-f.from.z)||0; U.legs[0].rotation.x=Math.sin(k*18)*.6; U.legs[1].rotation.x=-Math.sin(k*18)*.6; }
        else if(k<1.4){ f.g.position.lerpVectors(s,new T.Vector3(e.x,1.6*this.sk,e.z),(k-.8)/.6); f.g.rotation.y=0; U.legs[0].rotation.x=Math.sin(k*14)*.4; U.legs[1].rotation.x=-Math.sin(k*14)*.4; U.arms[0].rotation.z=-1.2; U.arms[1].rotation.z=1.2; }
        else { const q=Math.min(1,(k-1.4)/.7); f.g.position.set(e.x,1.6*this.sk+Math.sin(q*Math.PI*.5)*1.2-q*q*(1.6*this.sk+3),e.z+q*3.9); f.g.rotation.x=q*1.4; U.arms[0].rotation.z=-2.6; U.arms[1].rotation.z=2.6;
          if(q>=1&&!f.splashed){ f.splashed=true; const w=new T.Vector3(); f.g.getWorldPosition(w); w.y=.4; this.splash(w); }
          if(q>=1){ f.g.position.y-=(k-2.1)*2.2; if(k>3.6) f.g.visible=false; } }
        continue; }
      if(!f.g.visible) continue;
      const tg=f.target||f.home, dx=tg.x-f.g.position.x, dz=tg.z-f.g.position.z, dist=Math.hypot(dx,dz);
      if(dist>.05){ const st=Math.min(dist,dt*8), w=t*14+f.ph; f.g.position.x+=dx/dist*st; f.g.position.z+=dz/dist*st; f.g.position.y=tg.y; f.g.rotation.y=Math.atan2(dx,dz);
        U.legs[0].rotation.x=Math.sin(w)*.6; U.legs[1].rotation.x=-Math.sin(w)*.6; U.arms[0].rotation.x=-Math.sin(w)*.5; U.arms[1].rotation.x=Math.sin(w)*.5; U.arms[0].rotation.z=-.18; U.arms[1].rotation.z=.18; continue; }
      if(d.cheer!=null&&d.cheer===id&&d.win&&U.rig){ f.g.position.y=f.home.y; f.g.rotation.y=0; continue; } // شخصية أنمي فائزة: ثابتة وترقص رقصة الفوز (الكاميرا تدور حولها)
      if(d.cheer!=null&&d.cheer===id){ const c=t*7; f.g.position.y=f.home.y+Math.abs(Math.sin(c*.5))*1.1; U.arms[0].rotation.z=-2.7+Math.sin(c)*.35; U.arms[1].rotation.z=2.7-Math.sin(c)*.35; U.arms[0].rotation.x=U.arms[1].rotation.x=0; U.legs[0].rotation.x=Math.sin(c*.5)*.4; U.legs[1].rotation.x=-Math.sin(c*.5)*.4; f.g.rotation.y+=dt*5; U.head.rotation.z=Math.sin(c)*.15; continue; }
      const cur=focusF===f||(duelOn&&f.duel); f.g.position.y=f.home.y+Math.abs(Math.sin(ph*(cur?1.6:1)))*(cur?.12:.04);
      U.arms[0].rotation.x=Math.sin(ph)*(cur?.5:.15); U.arms[1].rotation.x=-Math.sin(ph)*(cur?.5:.15); U.arms[0].rotation.z=-.18; U.arms[1].rotation.z=.18; U.head.rotation.z=Math.sin(ph*.5)*.06;
      U.legs[0].rotation.x=U.legs[1].rotation.x=0; f.g.rotation.y=cur?Math.sin(t)*.15:Math.sin(ph*.3)*.2; }
    // شخصيات الأنمي: الحركة (وقوف · مشي · تصفيق/قفز للاحتفال) والوجه (ابتسامة · تركيز بالمواجهة · ضحكة · خوف وقت السقوط)
    for(const [id,f] of this.figs){ const U=f.g.userData, r=U.rig; if(!r||!f.g.visible) continue; let a=0, m='smile';
      if(f.fallT!=null){ a=f.fallT<1.4?1:5; m='scared'; }
      else { const tg=f.target||f.home; if(Math.hypot(tg.x-f.g.position.x,tg.z-f.g.position.z)>.05) a=1;
        else if(d.cheer!=null&&d.cheer===id){ a=d.win?'win':4; m='laugh'; } else if(focusF===f||(duelOn&&f.duel)) m='focus'; }
      if(U.vrmAnim!==a){ r.play(a); U.vrmAnim=a; } r.mood(m); r.update(dt); r.sync(); }
    const duelFs=duelOn?d.duel.map(id=>this.figs.get(id)).filter(f=>f&&f.g.visible&&f.fallT==null):[], rings=[this.focusRing,this.focusRing2];
    const ringFs=fallF?[]:duelFs.length?duelFs:focusF?[focusF]:[];
    rings.forEach((r,i)=>{ const f=ringFs[i]; r.visible=!!f; if(f){ r.position.set(f.g.position.x,1.53*this.sk,f.g.position.z); r.material.opacity=.6+Math.sin(t*5)*.3; } });
    // splash
    if(this.splashT!=null){ this.splashT+=dt; const k=this.splashT, m=new T.Matrix4(), s=new T.Vector3();
      this.dropV.forEach((o,i)=>{ o.v.y-=18*dt; o.p.addScaledVector(o.v,dt); if(o.p.y<.3) o.p.y=-5; const sc=Math.max(0,o.k*(1-k/1.8)); m.compose(o.p,new T.Quaternion(),s.set(sc,sc,sc)); this.drops.setMatrixAt(i,m); }); this.drops.instanceMatrix.needsUpdate=true;
      const ws=1+k*7; this.wave.scale.set(ws,ws,ws); this.wave.material.opacity=Math.max(0,.9-k*.5); this.drops.material.opacity=Math.max(0,1-k/1.8);
      if(k>2.2){ this.splashT=null; this.drops.visible=this.wave.visible=false; } }
    // camera
    const cam=this.cam, P=new T.Vector3(), L=new T.Vector3(); let rate=1.6;
    if(fallF){ const w=new T.Vector3(); fallF.g.getWorldPosition(w); w.y=Math.max(w.y,.5); P.set(w.x+7,w.y+3.5,w.z+9); L.copy(w); rate=2.4; }
    else if(focusF&&d.win){ const w=new T.Vector3(); focusF.g.getWorldPosition(w); const an=t*.18; P.set(w.x+Math.sin(an)*7.5,w.y+3.2,w.z+Math.cos(an)*7.5); L.set(w.x,w.y+1.6,w.z); rate=1.4; }
    else if(duelFs.length&&!d.win){ const M=new T.Vector3(), w=new T.Vector3(); duelFs.forEach(f=>{ f.g.getWorldPosition(w); M.add(w); }); M.divideScalar(duelFs.length);
      P.set(M.x+Math.sin(t*.25)*.4,M.y+4.6,M.z+7.4); L.set(M.x,M.y+1.3,M.z); rate=2; this.ang=Math.atan2(P.x,P.z); }
    else if(focusF){ const w=new T.Vector3(); focusF.g.getWorldPosition(w); P.set(w.x+Math.sin(t*.25)*.4,w.y+4.2,w.z+5.6); L.set(w.x,w.y+1.3,w.z); rate=2; this.ang=Math.atan2(P.x,P.z); }
    else { const far=d.far, zm=d.zoom||1, R0=(far?88:54)/zm*(this.sk/1.5), A=this.ang+(d.yaw||0); this.ang+=dt*(far?.07:.04); P.set(Math.sin(A)*R0,Math.max(6,((far?44:26)*(this.sk/1.5)+(d.lift||0))/zm)+Math.sin(t*.2)*.5,Math.cos(A)*R0); L.set(0,2,0); rate=far?1.6:1.2; }
    const k=1-Math.exp(-dt*rate); cam.position.lerp(P,k); this.camLook.lerp(L,k); cam.lookAt(this.camLook);
    // صاحب الدور (قبل الفوز) ينزل لأسفل الكادر عشان بطاقة السؤال فوق ما تغطي اسمه وشخصيته
    const vt=(focusF||duelFs.length)&&!d.win&&!fallF?.2:0; this.vo=(this.vo||0)+(vt-(this.vo||0))*k; const vw=this.clientWidth||1, vh=this.clientHeight||1;
    if(this.vo>.001) cam.setViewOffset(vw,vh,0,-vh*this.vo,vw,vh); else if(cam.view&&cam.view.enabled) cam.clearViewOffset();
    this.r.render(this.sc,cam); }
}
if(!customElements.get('ship-3d')) customElements.define('ship-3d',Ship3D);

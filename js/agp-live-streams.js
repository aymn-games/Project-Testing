/**
 * ألعاب أيمن — «بثوث شغّالة الآن» بمكتبة الألعاب.
 * منقول كما هو من games.html (المصدر GET /api/public/live-streams + ستريمرز
 * ينتظرون خصم أو فاضين من js/agp-challenge-lobby.js، والدخول المباشر للتحدي).
 * الفرق الوحيد: مكان التركيب صار [data-live-host] بالتصميم الجديد.
 */
(function(){

  // [البثوث الشغّالة الآن] بطاقات للستريمرز اللي متصلين الحين من داخل
  // الألعاب: صورة، اسم، حساب تيك توك، اسم اللعبة، عدد المشاهدين، والآيدي
  // (يفتح البروفايل). المصدر GET /api/public/live-streams ويتحدّث كل 30 ثانية.
  // يُركَّب تحت بطاقة "اتصل بالبث"، ويختفي القسم لو ما فيه أي بث.
  var LIVE_STREAMS_POLL_MS = 15000;

  function ensureLiveStreamsStyles(){
    if (document.getElementById('agp-live-streams-style')) return;
    var st = document.createElement('style');
    st.id = 'agp-live-streams-style';
    st.textContent =
      '.agp-live-streams{margin:0 0 28px;direction:rtl}' +
      '.agp-live-streams[hidden]{display:none}' +
      '.agp-live-head{display:flex;align-items:center;gap:8px;margin-bottom:14px;font-family:"Noto Kufi Arabic",sans-serif;font-size:15px;font-weight:700;color:#f4f2fb}' +
      '.agp-live-head-dot{width:8px;height:8px;border-radius:50%;background:#f43f5e;box-shadow:0 0 0 4px rgba(244,63,94,.16);animation:agpLiveDot 1.6s ease-in-out infinite}' +
      '.agp-live-head-count{font-size:12.5px;font-weight:600;color:#8f88a3}' +
      '.agp-live-head-viewers{display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:999px;background:rgba(244,63,94,.1);border:1px solid rgba(244,63,94,.25);font-size:12px;font-weight:700;color:#fda4af;white-space:nowrap}' +
      '.agp-live-head-viewers[hidden]{display:none}' +
      '.agp-live-head-viewers svg{width:14px;height:14px}' +
      // الشريط: سكرول أفقي حقيقي (يتحرك تلقائياً بـJS، ويقدر المستخدم يسحبه بإصبعه/الماوس أو يوقفه).
      '.agp-live-head{flex-wrap:wrap}' +
      '.agp-live-ctl{margin-inline-start:auto;display:flex;align-items:center;gap:6px}' +
      '.agp-live-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;min-width:34px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#e9e4f7;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;transition:background .2s,border-color .2s,transform .15s;-webkit-tap-highlight-color:transparent}' +
      '.agp-live-btn:hover{background:rgba(178,140,245,.16);border-color:rgba(178,140,245,.45)}' +
      '.agp-live-btn:active{transform:scale(.95)}' +
      '.agp-live-btn:focus-visible{outline:2px solid #b28cf5;outline-offset:2px}' +
      '.agp-live-btn.icon{padding:0;width:34px}' +
      '.agp-live-btn svg{width:15px;height:15px;flex:none}' +
      '.agp-live-btn[aria-pressed="true"]{background:rgba(178,140,245,.2);border-color:rgba(178,140,245,.6);color:#fff}' +
      '.agp-live-marquee{direction:ltr;overflow-x:auto;overflow-y:hidden;padding:6px 0 18px;scrollbar-width:none;overscroll-behavior-x:contain;cursor:grab;touch-action:pan-x pan-y;-webkit-mask-image:linear-gradient(90deg,transparent,#000 5%,#000 95%,transparent);mask-image:linear-gradient(90deg,transparent,#000 5%,#000 95%,transparent)}' +
      '.agp-live-marquee::-webkit-scrollbar{display:none}' +
      '.agp-live-marquee.dragging{cursor:grabbing;user-select:none}' +
      '.agp-live-marquee.dragging .agp-live-card{pointer-events:none}' +
      '.agp-live-track{direction:ltr;display:flex;width:max-content}' +
      '.agp-live-track .agp-live-card{direction:rtl;flex:0 0 336px;margin-right:14px;box-sizing:border-box}' +
      // «عرض الكل»: شبكة ثابتة بنسخة وحدة من البطاقات
      '.agp-live-streams.all .agp-live-marquee{overflow:visible;cursor:auto;-webkit-mask-image:none;mask-image:none}' +
      '.agp-live-streams.all .agp-live-track{direction:rtl;width:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}' +
      '.agp-live-streams.all .agp-live-track .agp-live-card{margin:0 0 var(--th)}' +
      '.agp-live-streams.all .agp-live-track [data-live-dup]{display:none}' +
      '.agp-live-streams.all [data-live-nav]{display:none}' +
      '@media (max-width:640px){.agp-live-track .agp-live-card{flex-basis:300px;margin-right:10px}.agp-live-btn .agp-live-btn-t{display:none}.agp-live-btn{padding:0;width:34px}.agp-live-streams.all .agp-live-track{grid-template-columns:minmax(0,1fr)}}' +
      // البطاقة مضغوطة وبنفس الارتفاع لكل الأنواع: صف علوي (صورة، ثم اسم/يوزر/لعبة، ثم المشاهدين والزر) وصف شارات تحته.
      '.agp-live-card{--th:4px;--edge:#2f2060;--lift:0 16px 26px -18px rgba(0,0,0,.95);position:relative;display:flex;flex-direction:column;justify-content:space-between;gap:9px;min-height:126px;box-sizing:border-box;margin-bottom:var(--th);padding:13px 14px 11px;border-radius:18px;border:1px solid rgba(178,140,245,.22);background:radial-gradient(95% 120% at 100% 0%,rgba(150,95,240,.18),transparent 62%),linear-gradient(160deg,#1a1232,#110c23 60%,#0c091a);box-shadow:inset 0 1px 0 rgba(255,255,255,.09),0 var(--th) 0 var(--edge),var(--lift);color:inherit;text-decoration:none;transition:transform .25s cubic-bezier(.2,.8,.2,1),border-color .25s,box-shadow .25s}' +
      '.agp-live-card:focus-visible{outline:2px solid #e8d8a6;outline-offset:3px}' +
      '.agp-live-row{display:flex;align-items:stretch;gap:12px;min-width:0}' +
      '.agp-live-end{flex:none;display:flex;flex-direction:column;align-items:flex-end;justify-content:space-between;gap:6px}' +
      '.agp-live-card:hover{transform:translateY(-2px);border-color:rgba(200,170,255,.5);--lift:0 22px 32px -18px rgba(0,0,0,1)}' +
      '.agp-live-card:active{transform:translateY(2px);box-shadow:inset 0 1px 0 rgba(255,255,255,.09),0 calc(var(--th) - 2px) 0 var(--edge)}' +
      '.agp-live-avatar{position:relative;flex:none;align-self:center;width:52px;height:52px}' +
      '.agp-live-avatar-img,.agp-live-avatar-ph{display:block;width:52px;height:52px;border-radius:50%;object-fit:cover;border:1.5px solid rgba(244,63,94,.75);box-sizing:border-box;background:#1e1a2e}' +
      '.agp-live-avatar-ph{display:flex;align-items:center;justify-content:center;font-weight:700;color:#d9cff2;background:linear-gradient(135deg,#2e2547,#1a1628)}' +
      '.agp-live-tag{position:absolute;bottom:-5px;left:50%;transform:translateX(-50%);padding:0 6px;border-radius:999px;background:#d92650;border:2px solid #110f1b;color:#fff;font-size:9.5px;font-weight:700;letter-spacing:.5px;line-height:1.6;white-space:nowrap}' +
      '.agp-live-info{min-width:0;flex:1;display:flex;flex-direction:column;justify-content:center;gap:2px}' +
      '.agp-live-name{min-width:0;font-size:17px;line-height:1.3;padding-top:5px;margin-top:-5px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.agp-live-watch{flex:none;display:inline-flex;align-items:center;gap:5px;height:29px;box-sizing:border-box;padding:3px 13px 0;border-radius:10px;background:linear-gradient(180deg,#d6325a,#a5183b);border:1px solid rgba(255,170,186,.35);color:#fff;font-size:13.5px;font-weight:700;box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 2px 0 rgba(0,0,0,.35);transition:background-color .3s,border-color .3s}' +
      '.agp-live-watch svg{width:11px;height:11px;margin-top:-3px}' +
      '.agp-live-card:hover .agp-live-watch{border-color:rgba(255,190,204,.7)}' +
      '.agp-live-acc{min-width:0;font-size:13px;line-height:1.35;font-weight:500;color:#b9addb;direction:ltr;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.agp-live-game{display:flex;align-items:center;gap:6px;min-width:0;font-size:13.5px;line-height:1.4;font-weight:700;color:#e2dcf0}' +
      '.agp-live-game span{min-width:0;padding-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.agp-live-game svg{flex:none;width:16px;height:16px}' +
      '.agp-live-game svg{color:#9a7fe0}' +
      '.agp-live-viewers{flex:none;display:inline-flex;align-items:center;gap:5px;height:22px;font-family:var(--f-num,inherit);font-size:15px;font-weight:700;color:#fff;font-variant-numeric:tabular-nums}' +
      '.agp-live-viewers svg{width:16px;height:16px;color:#f0607f}' +
      '.agp-live-id{flex:none;display:inline-flex;align-items:baseline;gap:5px;direction:ltr;font-family:var(--f-num,inherit);font-size:14px;line-height:24px;font-weight:600;letter-spacing:.3px;color:#cbbfeb;font-variant-numeric:tabular-nums}' +
      '.agp-live-id small{font-size:11px;font-weight:700;opacity:.65}' +
      '.agp-live-card .agp-live-badges .agp-live-id.agp-live-id-p{font-size:18px;font-weight:700;letter-spacing:.2px;color:#f1f4fa;text-shadow:0 2px 4px rgba(0,0,0,.45)}' +
      '.agp-live-id-p small{font-size:.8em;opacity:.6}' +
      // بطاقات الستريمرز المتاحين: ينتظر خصم («دخول مباشر») وفاضي بمكتبة الألعاب («تحدّاه»).
      '.agp-live-card.wait .agp-live-avatar-img,.agp-live-card.wait .agp-live-avatar-ph{border-color:rgba(251,191,36,.7)}' +
      '.agp-live-card.wait .agp-live-tag{background:#d97706}' +
      '.agp-live-card.wait .agp-live-watch,.agp-live-card.wait:hover .agp-live-watch{background:linear-gradient(180deg,#0f9369,#08664b);border-color:rgba(150,245,210,.35);color:#fff}' +
      '.agp-live-card.idle .agp-live-avatar-img,.agp-live-card.idle .agp-live-avatar-ph{border-color:rgba(52,211,153,.6)}' +
      '.agp-live-card.idle .agp-live-tag{background:#059669}' +
      '.agp-live-card.idle .agp-live-watch,.agp-live-card.idle:hover .agp-live-watch{background:linear-gradient(180deg,#7b48cf,#5629a3);border-color:rgba(215,190,255,.4);color:#fff}' +
      // بطاقات مميزة يمنحها الأدمن (card.style من السيرفر — backend/live-cards/live-card-styles-service.js).
      // شكل مستقل كلياً عن البطاقة العادية: خلفية بهالة ناعمة، إطار متدرّج رفيع، حلقة صورة تدور ببطء،
      // اسم بتدرّج، شارة، وكل عنصر (اليوزر، اللعبة، المشاهدين، ID، زر المشاهدة، وسم LIVE) بألوان التصميم.
      // الألوان كلها متغيرات (--fx-*) يحددها كل تصميم تحت.
      '.agp-live-namewrap{min-width:0;display:flex;align-items:center;gap:6px}' +
      '.agp-live-verified{flex:none;width:16px;height:16px;color:#9ccbf0;filter:drop-shadow(0 0 5px rgba(156,203,240,.35))}' +
      // الشارات: أيقونة بس على قطعة معدن لها سماكة (--md-*). المعنى بالـtitle وaria-label.
      '.agp-live-ic{--md-a:#dfe7ff;--md-b:#8ea4ee;--md-e:#3c51a6;--md-tx:#121a3d;flex:none;display:inline-flex;align-items:center;justify-content:center;width:27px;height:24px;margin-bottom:3px;border-radius:8px;color:var(--md-tx);background:linear-gradient(180deg,var(--md-a),var(--md-b));box-shadow:inset 0 1px 0 rgba(255,255,255,.6),0 3px 0 var(--md-e)}' +
      '.agp-live-ic svg{width:16px;height:16px}' +
      '.agp-live-ic.md-gold{--md-a:#f8e3a0;--md-b:#cfa445;--md-e:#7d5d1d;--md-tx:#33260a}' +
      '.agp-live-ic.md-silver{--md-a:#f3f6fa;--md-b:#a9b4c3;--md-e:#5a6473;--md-tx:#1a2029}' +
      '.agp-live-ic.md-bronze{--md-a:#efc3a0;--md-b:#b97c55;--md-e:#693f25;--md-tx:#2d180c}' +
      '.agp-live-ic.md-platinum{--md-a:#dcf7f3;--md-b:#8fc4c4;--md-e:#3f6b6c;--md-tx:#0d2626}' +
      '.agp-live-ic.md-legend{--md-a:#fbd3e5;--md-b:#b79af0;--md-e:#5f4794;--md-tx:#21143c}' +
      '.agp-live-ic.md-platform{--md-a:#d3c4fb;--md-b:#9478d6;--md-e:#4b3685;--md-tx:#1c1138}' +
      '.agp-live-ic.md-vip{--md-a:#fbd9e6;--md-b:#dd96b4;--md-e:#7d4460;--md-tx:#3a1426}' +
      '.agp-live-ic.md-diamond{--md-a:#dff4fd;--md-b:#8fc3e3;--md-e:#3d6a86;--md-tx:#0e2533}' +
      // سطري «يقدّم البث» و«البث برعاية» (يكتبهم الأدمن) — تحت الشارات بسطر واحد، عشان ما تطوّل البطاقة وتطوّل معها كل الشريط.
      '.agp-live-credits{display:flex;gap:10px;min-width:0}' +
      '.agp-live-credit{display:flex;align-items:center;gap:4px;min-width:0;font-size:12px;line-height:1.4;color:var(--fx-chip-tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.agp-live-credit:first-child:not(:only-child){flex:none;max-width:50%}' +
      '.agp-live-credit svg{flex:none;width:13px;height:13px;color:var(--fx-a)}' +
      '.agp-live-credit b{font-weight:700;color:var(--fx-num);overflow:hidden;text-overflow:ellipsis}' +
      '.agp-live-card.fx{overflow:hidden;isolation:isolate;--th:6px;--fx-shine:rgba(255,255,255,.08);border:1.5px solid transparent;background:var(--fx-bg) padding-box,var(--fx-border) border-box;box-shadow:inset 0 1px 0 rgba(255,255,255,.1),0 var(--th) 0 var(--edge),0 18px 28px -18px var(--fx-glow)}' +
      '.agp-live-card.fx:hover{border-color:transparent;box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 var(--th) 0 var(--edge),0 22px 34px -18px var(--fx-glow-h)}' +
      '.agp-live-card.fx:active{box-shadow:inset 0 1px 0 rgba(255,255,255,.1),0 calc(var(--th) - 2px) 0 var(--edge)}' +
      // السماكة تزيد مع الأندر.
      '.agp-live-card.fx-pid,.agp-live-card.rk-3,.agp-live-card.ct-1{--th:5px}' +
      '.agp-live-card.ct-3,.agp-live-card.ct-4{--th:7px}' +
      '.agp-live-card.fx-founder,.agp-live-card.ct-5,.agp-live-card.fx-pid.pt-1{--th:8px}' +
      '.agp-live-card.fx::before{content:"";position:absolute;inset:0;z-index:-1;background:var(--fx-aura);pointer-events:none}' +
      '.agp-live-card.fx::after{content:"";position:absolute;top:0;bottom:0;width:40%;left:-70%;z-index:-1;background:linear-gradient(100deg,transparent,var(--fx-shine),transparent);transform:skewX(-20deg);animation:agpLiveShine 11s ease-in-out infinite;pointer-events:none}' +
      '.agp-live-card.fx .agp-live-avatar::before{content:"";position:absolute;inset:-1.5px;border-radius:50%;background:var(--fx-ring);animation:agpLiveSpin 14s linear infinite}' +
      '.agp-live-card.fx .agp-live-avatar-img,.agp-live-card.fx .agp-live-avatar-ph{position:relative;border:2px solid var(--fx-gap)}' +
      '.agp-live-card.fx .agp-live-avatar-ph{background:var(--fx-ph);color:var(--fx-ph-tx)}' +
      '.agp-live-card.fx .agp-live-tag{z-index:1;background:var(--fx-tag);color:var(--fx-tag-tx);border-color:var(--fx-gap)}' +
      '.agp-live-card.fx .agp-live-name{color:var(--fx-num)}' +
      '.agp-live-card.fx .agp-live-acc{color:var(--fx-acc)}' +
      '.agp-live-card.fx .agp-live-game{color:var(--fx-game)}' +
      '.agp-live-card.fx .agp-live-game svg,.agp-live-card.fx .agp-live-viewers svg{color:var(--fx-a)}' +
      '.agp-live-card.fx .agp-live-viewers{color:var(--fx-num)}' +
      '.agp-live-card.fx .agp-live-id{color:var(--fx-acc)}' +
      '.agp-live-card.fx .agp-live-watch,.agp-live-card.fx:hover .agp-live-watch{background:var(--fx-badge);border-color:var(--fx-badge-bd);color:var(--fx-badge-tx)}' +
      // ألوان كل نوع: خلفية غنية بلونه، إضاءة من الزاويتين، وحافة سميكة من نفس اللون.
      // المؤسس — ذهبي ملكي
      '.agp-live-card.fx.fx-founder{--fx-a:#ffd061;--edge:#8b691d;--fx-bg:linear-gradient(160deg,#2f220a,#171106 52%,#0a0804);--fx-aura:radial-gradient(85% 110% at 100% 0%,rgba(255,196,70,.17),transparent 60%),radial-gradient(70% 80% at 0% 100%,rgba(255,120,40,.09),transparent 62%);--fx-border:linear-gradient(140deg,rgba(255,196,70,.7),rgba(255,196,70,.28) 42%,rgba(255,196,70,.22) 62%,rgba(255,196,70,.45));--fx-gap:#171106;--fx-glow:rgba(255,196,70,.22);--fx-glow-h:rgba(255,196,70,.38);--fx-num:#fff;--fx-ring:conic-gradient(from 0deg,#fff,#ffd061 18%,#e0a92f 50%,#ffd061 82%,#fff);--fx-tag:linear-gradient(180deg,#ffd061,#e0a92f);--fx-tag-tx:#0d0a05;--fx-ph:linear-gradient(135deg,#94701f,#291d09);--fx-ph-tx:#fff;--fx-acc:#e8cd96;--fx-game:#fff;--fx-chip-tx:#e8cd96;--fx-badge:linear-gradient(180deg,rgba(255,196,70,.24),rgba(255,196,70,.1));--fx-badge-bd:rgba(255,196,70,.4);--fx-badge-tx:#fff}' +
      // الرسمي — بنفسجي ووردي
      '.agp-live-card.fx.fx-platform{--fx-a:#c9a6ff;--edge:#562f8f;--fx-bg:linear-gradient(160deg,#2c1957,#1a0f37 52%,#220c2d);--fx-aura:radial-gradient(85% 110% at 100% 0%,rgba(170,110,255,.17),transparent 60%),radial-gradient(70% 80% at 0% 100%,rgba(255,90,180,.09),transparent 62%);--fx-border:linear-gradient(140deg,rgba(170,110,255,.7),rgba(170,110,255,.28) 42%,rgba(170,110,255,.22) 62%,rgba(170,110,255,.45));--fx-gap:#1a0f37;--fx-glow:rgba(170,110,255,.22);--fx-glow-h:rgba(170,110,255,.38);--fx-num:#fff;--fx-ring:conic-gradient(from 0deg,#fff,#c9a6ff 18%,#8a4ce6 50%,#c9a6ff 82%,#fff);--fx-tag:linear-gradient(180deg,#c9a6ff,#8a4ce6);--fx-tag-tx:#3c1650;--fx-ph:linear-gradient(135deg,#5b3298,#371f6d);--fx-ph-tx:#fff;--fx-acc:#cdbcf2;--fx-game:#fff;--fx-chip-tx:#cdbcf2;--fx-badge:linear-gradient(180deg,rgba(170,110,255,.24),rgba(170,110,255,.1));--fx-badge-bd:rgba(170,110,255,.4);--fx-badge-tx:#fff}' +
      // مميز — وردي
      '.agp-live-card.fx.fx-vip{--fx-a:#ff9fcb;--edge:#802e56;--fx-bg:linear-gradient(160deg,#41122c,#250a1d 52%,#170613);--fx-aura:radial-gradient(85% 110% at 100% 0%,rgba(255,110,175,.17),transparent 60%),radial-gradient(70% 80% at 0% 100%,rgba(255,130,130,.09),transparent 62%);--fx-border:linear-gradient(140deg,rgba(255,110,175,.7),rgba(255,110,175,.28) 42%,rgba(255,110,175,.22) 62%,rgba(255,110,175,.45));--fx-gap:#250a1d;--fx-glow:rgba(255,110,175,.22);--fx-glow-h:rgba(255,110,175,.38);--fx-num:#fff;--fx-ring:conic-gradient(from 0deg,#fff,#ff9fcb 18%,#cf4a8b 50%,#ff9fcb 82%,#fff);--fx-tag:linear-gradient(180deg,#ff9fcb,#cf4a8b);--fx-tag-tx:#290b22;--fx-ph:linear-gradient(135deg,#89315c,#511637);--fx-ph-tx:#fff;--fx-acc:#eebcd4;--fx-game:#fff;--fx-chip-tx:#eebcd4;--fx-badge:linear-gradient(180deg,rgba(255,110,175,.24),rgba(255,110,175,.1));--fx-badge-bd:rgba(255,110,175,.4);--fx-badge-tx:#fff}' +
      // ألماسي — أزرق جليدي
      '.agp-live-card.fx.fx-diamond{--fx-a:#86dcff;--edge:#1d5e82;--fx-bg:linear-gradient(160deg,#0a3048,#071c2e 52%,#06111f);--fx-aura:radial-gradient(85% 110% at 100% 0%,rgba(90,200,255,.17),transparent 60%),radial-gradient(70% 80% at 0% 100%,rgba(120,130,255,.09),transparent 62%);--fx-border:linear-gradient(140deg,rgba(90,200,255,.7),rgba(90,200,255,.28) 42%,rgba(90,200,255,.22) 62%,rgba(90,200,255,.45));--fx-gap:#071c2e;--fx-glow:rgba(90,200,255,.22);--fx-glow-h:rgba(90,200,255,.38);--fx-num:#fff;--fx-ring:conic-gradient(from 0deg,#fff,#86dcff 18%,#2f97d2 50%,#86dcff 82%,#fff);--fx-tag:linear-gradient(180deg,#86dcff,#2f97d2);--fx-tag-tx:#0a1e38;--fx-ph:linear-gradient(135deg,#1f648b,#0d3c5a);--fx-ph-tx:#fff;--fx-acc:#b4d9ee;--fx-game:#fff;--fx-chip-tx:#b4d9ee;--fx-badge:linear-gradient(180deg,rgba(90,200,255,.24),rgba(90,200,255,.1));--fx-badge-bd:rgba(90,200,255,.4);--fx-badge-tx:#fff}' +
      // بطل/الثالث — برونزي
      '.agp-live-card.fx.fx-champion.ct-1,.agp-live-card.fx.fx-rank.rk-3{--fx-a:#ffb283;--edge:#733d1d;--fx-bg:linear-gradient(160deg,#391d0f,#201008 52%,#140804);--fx-aura:radial-gradient(85% 110% at 100% 0%,rgba(255,140,80,.17),transparent 60%),radial-gradient(70% 80% at 0% 100%,rgba(255,90,60,.09),transparent 62%);--fx-border:linear-gradient(140deg,rgba(255,140,80,.7),rgba(255,140,80,.28) 42%,rgba(255,140,80,.22) 62%,rgba(255,140,80,.45));--fx-gap:#201008;--fx-glow:rgba(255,140,80,.22);--fx-glow-h:rgba(255,140,80,.38);--fx-num:#fff;--fx-ring:conic-gradient(from 0deg,#fff,#ffb283 18%,#b9632f 50%,#ffb283 82%,#fff);--fx-tag:linear-gradient(180deg,#ffb283,#b9632f);--fx-tag-tx:#230f08;--fx-ph:linear-gradient(135deg,#7a411f,#472412);--fx-ph-tx:#fff;--fx-acc:#e8c0a6;--fx-game:#fff;--fx-chip-tx:#e8c0a6;--fx-badge:linear-gradient(180deg,rgba(255,140,80,.24),rgba(255,140,80,.1));--fx-badge-bd:rgba(255,140,80,.4);--fx-badge-tx:#fff}' +
      // بطل/الثاني — فضي
      '.agp-live-card.fx.fx-champion.ct-2,.agp-live-card.fx.fx-rank.rk-2{--fx-a:#dbe6fa;--edge:#525d72;--fx-bg:linear-gradient(160deg,#283040,#181d29 52%,#0f121b);--fx-aura:radial-gradient(85% 110% at 100% 0%,rgba(200,220,255,.17),transparent 60%),radial-gradient(70% 80% at 0% 100%,rgba(150,170,220,.09),transparent 62%);--fx-border:linear-gradient(140deg,rgba(200,220,255,.7),rgba(200,220,255,.28) 42%,rgba(200,220,255,.22) 62%,rgba(200,220,255,.45));--fx-gap:#181d29;--fx-glow:rgba(200,220,255,.22);--fx-glow-h:rgba(200,220,255,.38);--fx-num:#fff;--fx-ring:conic-gradient(from 0deg,#fff,#dbe6fa 18%,#8496b8 50%,#dbe6fa 82%,#fff);--fx-tag:linear-gradient(180deg,#dbe6fa,#8496b8);--fx-tag-tx:#1a2031;--fx-ph:linear-gradient(135deg,#576379,#323b50);--fx-ph-tx:#fff;--fx-acc:#c0cbde;--fx-game:#fff;--fx-chip-tx:#c0cbde;--fx-badge:linear-gradient(180deg,rgba(200,220,255,.24),rgba(200,220,255,.1));--fx-badge-bd:rgba(200,220,255,.4);--fx-badge-tx:#fff}' +
      // بطل/الأول — ذهبي
      '.agp-live-card.fx.fx-champion.ct-3,.agp-live-card.fx.fx-rank.rk-1{--fx-a:#ffdb66;--edge:#865b10;--fx-bg:linear-gradient(160deg,#4a2e06,#291904 52%,#170d03);--fx-aura:radial-gradient(85% 110% at 100% 0%,rgba(255,210,70,.17),transparent 60%),radial-gradient(70% 80% at 0% 100%,rgba(255,150,30,.09),transparent 62%);--fx-border:linear-gradient(140deg,rgba(255,210,70,.7),rgba(255,210,70,.28) 42%,rgba(255,210,70,.22) 62%,rgba(255,210,70,.45));--fx-gap:#291904;--fx-glow:rgba(255,210,70,.22);--fx-glow-h:rgba(255,210,70,.38);--fx-num:#fff;--fx-ring:conic-gradient(from 0deg,#fff,#ffdb66 18%,#d8921a 50%,#ffdb66 82%,#fff);--fx-tag:linear-gradient(180deg,#ffdb66,#d8921a);--fx-tag-tx:#291706;--fx-ph:linear-gradient(135deg,#8f6011,#5c3907);--fx-ph-tx:#fff;--fx-acc:#e9d59a;--fx-game:#fff;--fx-chip-tx:#e9d59a;--fx-badge:linear-gradient(180deg,rgba(255,210,70,.24),rgba(255,210,70,.1));--fx-badge-bd:rgba(255,210,70,.4);--fx-badge-tx:#fff}' +
      // بلاتيني — زمردي
      '.agp-live-card.fx.fx-champion.ct-4{--fx-a:#90f3e4;--edge:#1b6a63;--fx-bg:linear-gradient(160deg,#0a3734,#061f22 52%,#051318);--fx-aura:radial-gradient(85% 110% at 100% 0%,rgba(80,240,215,.17),transparent 60%),radial-gradient(70% 80% at 0% 100%,rgba(90,170,255,.09),transparent 62%);--fx-border:linear-gradient(140deg,rgba(80,240,215,.7),rgba(80,240,215,.28) 42%,rgba(80,240,215,.22) 62%,rgba(80,240,215,.45));--fx-gap:#061f22;--fx-glow:rgba(80,240,215,.22);--fx-glow-h:rgba(80,240,215,.38);--fx-num:#fff;--fx-ring:conic-gradient(from 0deg,#fff,#90f3e4 18%,#2bab9f 50%,#90f3e4 82%,#fff);--fx-tag:linear-gradient(180deg,#90f3e4,#2bab9f);--fx-tag-tx:#09222a;--fx-ph:linear-gradient(135deg,#1c7169,#0c4540);--fx-ph-tx:#fff;--fx-acc:#aedcd7;--fx-game:#fff;--fx-chip-tx:#aedcd7;--fx-badge:linear-gradient(180deg,rgba(80,240,215,.24),rgba(80,240,215,.1));--fx-badge-bd:rgba(80,240,215,.4);--fx-badge-tx:#fff}' +
      // أسطوري — بنفسجي وأزرق
      '.agp-live-card.fx.fx-champion.ct-5{--fx-a:#f3b0ff;--edge:#6d2f92;--fx-bg:linear-gradient(160deg,#3d1451,#21103f 52%,#0f183c);--fx-aura:radial-gradient(85% 110% at 100% 0%,rgba(240,110,255,.17),transparent 60%),radial-gradient(70% 80% at 0% 100%,rgba(80,160,255,.09),transparent 62%);--fx-border:linear-gradient(140deg,rgba(240,110,255,.7),rgba(240,110,255,.28) 42%,rgba(240,110,255,.22) 62%,rgba(240,110,255,.45));--fx-gap:#21103f;--fx-glow:rgba(240,110,255,.22);--fx-glow-h:rgba(240,110,255,.38);--fx-num:#fff;--fx-ring:conic-gradient(from 0deg,#fff,#f3b0ff 18%,#b04cec 50%,#f3b0ff 82%,#fff);--fx-tag:linear-gradient(180deg,#f3b0ff,#b04cec);--fx-tag-tx:#1b2a6b;--fx-ph:linear-gradient(135deg,#74329c,#4c1866);--fx-ph-tx:#fff;--fx-acc:#d9c3f0;--fx-game:#fff;--fx-chip-tx:#d9c3f0;--fx-badge:linear-gradient(180deg,rgba(240,110,255,.24),rgba(240,110,255,.1));--fx-badge-bd:rgba(240,110,255,.4);--fx-badge-tx:#fff}' +
      // آيدي مميز — ياقوتي
      '.agp-live-card.fx.fx-pid{--fx-a:#b9c9ff;--edge:#354788;--fx-bg:linear-gradient(160deg,#1a264d,#101630 52%,#0a0e1f);--fx-aura:radial-gradient(85% 110% at 100% 0%,rgba(120,150,255,.17),transparent 60%),radial-gradient(70% 80% at 0% 100%,rgba(90,210,255,.09),transparent 62%);--fx-border:linear-gradient(140deg,rgba(120,150,255,.7),rgba(120,150,255,.28) 42%,rgba(120,150,255,.22) 62%,rgba(120,150,255,.45));--fx-gap:#101630;--fx-glow:rgba(120,150,255,.22);--fx-glow-h:rgba(120,150,255,.38);--fx-num:#fff;--fx-ring:conic-gradient(from 0deg,#fff,#b9c9ff 18%,#5672dc 50%,#b9c9ff 82%,#fff);--fx-tag:linear-gradient(180deg,#b9c9ff,#5672dc);--fx-tag-tx:#121938;--fx-ph:linear-gradient(135deg,#394b91,#212f61);--fx-ph-tx:#fff;--fx-acc:#b8c3e8;--fx-game:#fff;--fx-chip-tx:#b8c3e8;--fx-badge:linear-gradient(180deg,rgba(120,150,255,.24),rgba(120,150,255,.1));--fx-badge-bd:rgba(120,150,255,.4);--fx-badge-tx:#fff}' +
      '.agp-live-card.fx.fx-pid.pt-1,.agp-live-card.fx.fx-pid.pt-2{--fx-glow:rgba(120,150,255,.42);--fx-shine:rgba(225,232,255,.16)}' +
      // التطور مع كل لقب: كل مستوى يضيف على اللي قبله.
      // 2+: حلقة ثانية رفيعة حول الصورة.
      '.agp-live-card.fx-champion:not(.ct-1) .agp-live-avatar::after{content:"";position:absolute;inset:-5px;border-radius:50%;border:1px solid var(--fx-a);opacity:.25;pointer-events:none}' +
      // 3+: الإطار المتدرّج يتحرك ببطء.
      '.agp-live-card.fx-champion.ct-3,.agp-live-card.fx-champion.ct-4,.agp-live-card.fx-champion.ct-5{background-size:100% 100%,300% 300%;animation:agpFxBorder 7s ease-in-out infinite alternate}' +
      // 4+: نجوم صغيرة تلمع على البطاقة.
      '.agp-live-sparkles{position:absolute;inset:0;z-index:-1;pointer-events:none}' +
      '.agp-live-sparkles i{position:absolute;width:7px;height:7px;background:var(--fx-a);clip-path:polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%);opacity:0;animation:agpFxTwinkle 3.2s ease-in-out infinite}' +
      '.agp-live-sparkles i:nth-child(1){top:14%;left:8%}' +
      '.agp-live-sparkles i:nth-child(2){top:70%;left:20%;animation-delay:.8s;width:5px;height:5px}' +
      '.agp-live-sparkles i:nth-child(3){top:22%;left:46%;animation-delay:1.6s;width:5px;height:5px}' +
      '.agp-live-sparkles i:nth-child(4){top:80%;left:58%;animation-delay:2.2s}' +
      '.agp-live-sparkles i:nth-child(5){top:10%;left:72%;animation-delay:1.1s;width:6px;height:6px}' +
      // 5+: تاج فوق الصورة يطفو بهدوء.
      '.agp-live-crown{position:absolute;top:-11px;left:50%;z-index:2;width:18px;height:13px;transform:translateX(-50%);color:var(--fx-a);filter:drop-shadow(0 2px 6px var(--fx-glow-h));animation:agpFxFloat 3s ease-in-out infinite}' +
      '.agp-live-crown svg{display:block;width:100%;height:100%}' +
      // الصف السفلي: الآيدي مكتوب على البطاقة مباشرة يمين، وأيقونات الشارات يسار.
      '.agp-live-badges{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:27px}' +
      '.agp-live-ics{display:flex;align-items:center;gap:6px}' +
      '@keyframes agpFxBorder{0%{background-position:0 0,0% 50%}100%{background-position:0 0,100% 50%}}' +
      '@keyframes agpFxTwinkle{0%,100%{opacity:0;transform:scale(.4) rotate(0)}50%{opacity:.75;transform:scale(1) rotate(45deg)}}' +
      '@keyframes agpFxFloat{0%,100%{transform:translateX(-50%) translateY(0)}50%{transform:translateX(-50%) translateY(-3px)}}' +
      // توب 3 الأسبوع الحالي (weekRank) — ذهبي/فضي/برونزي هادي، مستقل عن ألوان التصميم.
      '.agp-live-card.rk-1{--rk-a:#f1d27a;--rk-b:#c9a24a;--rk-tx:#2a2008;--rk-soft:241,210,122}' +
      '.agp-live-card.rk-2{--rk-a:#dfe5ee;--rk-b:#a9b4c3;--rk-tx:#151a21;--rk-soft:215,222,232}' +
      '.agp-live-card.rk-3{--rk-a:#e5b18c;--rk-b:#b97c55;--rk-tx:#2a170c;--rk-soft:220,165,125}' +
      '.agp-live-medal{position:absolute;top:-4px;right:-4px;z-index:2;box-sizing:border-box;width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:800 11px/1 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--rk-tx);background:linear-gradient(160deg,var(--rk-a),var(--rk-b));border:2px solid #15131f;box-shadow:0 3px 10px -3px rgba(var(--rk-soft),.7)}' +
      '.agp-live-card.fx .agp-live-medal{border-color:var(--fx-gap)}' +
      '@keyframes agpLiveShine{0%,60%{left:-70%}100%{left:140%}}' +
      '@keyframes agpLiveSpin{to{transform:rotate(360deg)}}' +
      '@keyframes agpLiveDot{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(1.35)}}' +
      '@media (prefers-reduced-motion:reduce){.agp-live-head-dot{animation:none}.agp-live-card.fx::after{display:none}.agp-live-card.fx .agp-live-avatar::before{animation:none}.agp-live-card.fx-champion{animation:none!important}.agp-live-sparkles i{animation:none;opacity:.5}.agp-live-crown{animation:none}}';
    document.head.appendChild(st);
  }

  function arNum(n){ return String(n).replace(/[0-9]/g, function(d){ return '٠١٢٣٤٥٦٧٨٩'[d]; }); }

  var LIVE_ICON_EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var LIVE_ICON_GAME = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><path d="M17.3 5H6.7a4 4 0 0 0-3.96 3.43l-.7 4.9A2.5 2.5 0 0 0 6.6 15.2L8 13.5h8l1.4 1.7a2.5 2.5 0 0 0 4.56-1.87l-.7-4.9A4 4 0 0 0 17.3 5z"/></svg>';

  // s.kind: 'live' (يلعب الحين) | 'wait' (فاتح شاشة دعوة لعبة بثين وينتظر خصم) | 'idle' (فاضي بمكتبة الألعاب)
  var LIVE_JOIN_PAGES = { 'penalty': 'games/penalty/index.html?mode=versus', 'fastest-answer': 'games/fastest-answer/versus.html' };
  var LIVE_JOIN_ERRORS = { not_waiting: 'الستريمر طلع من شاشة الدعوة — جرّب غيره.', opponent_in_match: 'الستريمر بدأ مباراة مع غيرك.', you_in_match: 'عندك مباراة أو تجهيز جاري — خلّصه أول.', not_eligible: 'لازم حساب ستريمر مربوط بتيك توك.', self: 'هذا أنت 🙂' };
  function joinFromLibrary(s){
    var A = window.AGPAuth;
    if (!A || !A.getToken || !A.getToken()) { location.href = 'login.html'; return; }
    A.challengeJoin(s.customId, s.game).then(function(r){
      if (r && r.success) { location.href = LIVE_JOIN_PAGES[s.game] || 'challenge.html'; return; }
      alert(LIVE_JOIN_ERRORS[r && r.error] || 'تعذّر الدخول، حاول مرة ثانية.');
      fetchLiveStreams();
    }).catch(function(){ alert('تعذّر الاتصال، حاول مرة ثانية.'); });
  }

  // التصاميم المميزة — نفس مفاتيح STYLES بـbackend/live-cards/live-card-styles-service.js.
  var LIVE_FX = {
    founder: { label: 'المؤسس', icon: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 8l4.5 3.5L12 5l4.5 6.5L21 8l-1.8 10H4.8z"/><rect x="5" y="19.5" width="14" height="2" rx="1"/></svg>' },
    platform: { label: 'رسمي', verified: true, icon: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.4 2.1 3.2-.3.9 3.1 2.8 1.6-1.2 3 1.2 3-2.8 1.6-.9 3.1-3.2-.3L12 22l-2.4-2.1-3.2.3-.9-3.1-2.8-1.6 1.2-3-1.2-3 2.8-1.6.9-3.1 3.2.3z"/></svg>' },
    vip: { label: 'مميز', icon: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z"/></svg>' },
    diamond: { label: 'ألماسي', icon: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3h12l4 6-10 12L2 9z"/></svg>' }
  };
  // بطل التوب (المركز الأول بتصنيف الاستريمرز الأسبوعي) — المستوى = عدد الألقاب (حد أعلى 5).
  // العدد من السيرفر (champion — backend/live-cards/champions-service.js).
  var CHAMP_TIERS = ['', 'برونزي', 'فضي', 'ذهبي', 'بلاتيني', 'أسطوري'];
  var LIVE_ICON_TROPHY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 3h10v2h3.5v2.5A4.5 4.5 0 0 1 16.6 12 5.5 5.5 0 0 1 13 14.8V17h3v4H8v-4h3v-2.2A5.5 5.5 0 0 1 7.4 12 4.5 4.5 0 0 1 3.5 7.5V5H7zm10 4v3.2A2.5 2.5 0 0 0 18.5 7.5V7zM7 7H5.5v.5A2.5 2.5 0 0 0 7 10.2z"/></svg>';
  var LIVE_ICON_CROWN = '<svg viewBox="0 0 24 18" fill="currentColor" aria-hidden="true"><path d="M2 4l5.5 4.5L12 1l4.5 7.5L22 4l-2 11H4z"/><rect x="4" y="15.5" width="16" height="2.5" rx="1.2"/></svg>';
  var RANK_LABELS = ['', 'الأول', 'الثاني', 'الثالث'];
  var LIVE_ICON_MEDAL = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 2h4l1.6 4.2L14.2 2h3.8l-3.4 7.2a6.5 6.5 0 1 1-5.2 0z"/><circle cx="12" cy="15.5" r="3.2" fill="rgba(0,0,0,.25)"/></svg>';
  function champTitle(c){ return 'بطل ' + CHAMP_TIERS[Math.min(c, 5)] + ' — أخذ المركز الأول بتصنيف الاستريمرز الأسبوعي ' + (c === 1 ? 'مرة وحدة' : c === 2 ? 'مرتين' : c + ' مرات'); }
  var CHAMP_METALS = ['', 'bronze', 'silver', 'gold', 'platinum', 'legend'];
  var RANK_METALS = ['', 'gold', 'silver', 'bronze'];
  var LIVE_ICON_ID = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="3"/><circle cx="8.5" cy="11" r="2.2"/><path d="M5.5 16c.6-1.5 1.7-2.2 3-2.2s2.4.7 3 2.2M14 10h4.5M14 13.5h3"/></svg>';
  /** شارة أيقونة بدون نص: metal = لون المعدن (md-*)، والمعنى بالـtitle وaria-label. */
  function buildIcon(icon, metal, title){
    var b = document.createElement('span');
    b.className = 'agp-live-ic md-' + metal;
    b.innerHTML = icon;
    b.title = title;
    b.setAttribute('role', 'img');
    b.setAttribute('aria-label', title);
    return b;
  }

  // علامة التوثيق جنب اسم الحساب الرسمي (مثل علامة التوثيق بالمنصات).
  var LIVE_VERIFIED = '<svg class="agp-live-verified" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2l2.4 2.1 3.2-.3.9 3.1 2.8 1.6-1.2 3 1.2 3-2.8 1.6-.9 3.1-3.2-.3L12 22l-2.4-2.1-3.2.3-.9-3.1-2.8-1.6 1.2-3-1.2-3 2.8-1.6.9-3.1 3.2.3z"/><path d="M8.3 12.2l2.5 2.5 4.9-5" fill="none" stroke="#0d0a1a" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  var LIVE_ICON_MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>';
  var LIVE_ICON_SPONSOR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12v8H4v-8M2.5 7.5h19V12h-19zM12 20V7.5M12 7.5H8.2a2.3 2.3 0 1 1 0-4.5c2.3 0 3.8 4.5 3.8 4.5zM12 7.5h3.8a2.3 2.3 0 1 0 0-4.5c-2.3 0-3.8 4.5-3.8 4.5z"/></svg>';
  function buildCredit(icon, label, value){
    var row = document.createElement('div');
    row.className = 'agp-live-credit';
    row.title = label + ' ' + value;
    row.innerHTML = icon;
    row.appendChild(document.createTextNode(label + ' '));
    var b = document.createElement('b');
    b.textContent = value;
    row.appendChild(b);
    return row;
  }

  function buildLiveCard(s){
    var kind = s.kind || 'live';
    var card = document.createElement('a');
    card.className = 'agp-live-card' + (kind === 'live' ? '' : ' ' + kind);
    var champ = kind === 'live' && s.champion > 0 ? Number(s.champion) : 0;
    var champTier = Math.min(champ, 5);
    // توب 3 الأسبوع الحالي (مباشر): وسام على الصورة + شارة.
    var rank = kind === 'live' && s.weekRank >= 1 && s.weekRank <= 3 ? Number(s.weekRank) : 0;
    // آيدي مميز (1–5 خانات) — الفئة من عدد الخانات (js/agp-premium-id.js).
    var PID = window.AGPPremiumId;
    var pidTier = PID && s.customId ? PID.tierOf(s.customId) || 0 : 0;
    // شكل البطاقة بالأولوية: تصميم الأدمن اليدوي ← بطل التوب (حسب ألقابه) ← توب 3 هذا الأسبوع ← آيدي مميز ← عادية.
    var manual = kind === 'live' && s.card && LIVE_FX[s.card.style] ? LIVE_FX[s.card.style] : null;
    var champCard = champ > 0 && !manual;
    if (manual) card.className += ' fx fx-' + s.card.style;
    else if (champCard) card.className += ' fx fx-champion ct-' + champTier;
    else if (rank) card.className += ' fx fx-rank';
    else if (pidTier && kind === 'live') card.className += ' fx fx-pid pt-' + pidTier;
    if (rank) card.className += ' rk rk-' + rank;
    if (kind === 'live') {
      // الضغط يفتح بث الستريمر نفسه في تيك توك (تبويب جديد).
      card.href = 'https://www.tiktok.com/@' + encodeURIComponent(s.tiktok) + '/live';
      card.target = '_blank';
      card.rel = 'noopener noreferrer';
    } else if (kind === 'wait') {
      card.href = '#';
      card.addEventListener('click', function(e){ e.preventDefault(); joinFromLibrary(s); });
    } else {
      card.href = 'challenge.html';
    }

    var av = document.createElement('div');
    av.className = 'agp-live-avatar';
    function fallbackAvatar(){
      var ph = document.createElement('span');
      ph.className = 'agp-live-avatar-ph';
      ph.textContent = String(s.name || s.tiktok || '?').charAt(0).toUpperCase();
      return ph;
    }
    // الصورة من السيرفر (المخزَّنة بالحساب) بدل رابط تيك توك اللي تنتهي
    // صلاحيته — ولو ما فيه صورة (404) يظهر أول حرف من الاسم.
    var apiBase = (window.AGPAuth && window.AGPAuth.API_BASE) || 'https://project-testing-akds.onrender.com';
    var img = document.createElement('img');
    img.className = 'agp-live-avatar-img';
    img.src = apiBase + '/api/public/streamer-avatar?u=' + encodeURIComponent(s.tiktok);
    img.alt = '';
    img.decoding = 'async';
    img.onerror = function(){ img.replaceWith(fallbackAvatar()); };
    av.appendChild(img);
    var tag = document.createElement('span');
    tag.className = 'agp-live-tag';
    tag.textContent = kind === 'wait' ? 'ينتظر' : kind === 'idle' ? 'فاضي' : 'LIVE';
    av.appendChild(tag);

    var info = document.createElement('div');
    info.className = 'agp-live-info';
    var name = document.createElement('div');
    name.className = 'agp-live-name';
    name.textContent = s.name || s.tiktok;
    var acc = document.createElement('div');
    acc.className = 'agp-live-acc';
    acc.textContent = '@' + s.tiktok;
    var game = document.createElement('div');
    game.className = 'agp-live-game';
    game.innerHTML = LIVE_ICON_GAME;
    var gameName = document.createElement('span');
    gameName.textContent = kind === 'wait' ? (s.gameName || 'لعبة') : kind === 'idle' ? 'فاتح مكتبة الألعاب' : (s.gameName || 'لعبة');
    game.appendChild(gameName);

    // الاسم وعلامة التوثيق.
    var nameWrap = document.createElement('div');
    nameWrap.className = 'agp-live-namewrap';
    nameWrap.appendChild(name);
    if (manual && manual.verified) nameWrap.insertAdjacentHTML('beforeend', LIVE_VERIFIED);
    info.appendChild(nameWrap);
    // «يقدّمه» و«برعاية» (يكتبهم الأدمن للبطاقة المميزة) ياخذون سطر تحت، فاليوزر ينشال عشان ما تكبر البطاقة.
    var credits = null;
    if (manual && (s.card.host || s.card.sponsor)) {
      credits = document.createElement('div');
      credits.className = 'agp-live-credits';
      if (s.card.host) credits.appendChild(buildCredit(LIVE_ICON_MIC, 'يقدّمه', s.card.host));
      if (s.card.sponsor) credits.appendChild(buildCredit(LIVE_ICON_SPONSOR, 'برعاية', s.card.sponsor));
      card.title = '@' + s.tiktok;
    } else {
      info.appendChild(acc);
    }
    info.appendChild(game);

    // الطرف الثاني: المشاهدين فوق، والزر تحت.
    // البطاقة كلها رابط للبث، فالزر عنصر شكلي داخلها (ما نحط رابط داخل رابط).
    var end = document.createElement('div');
    end.className = 'agp-live-end';
    var viewers = document.createElement('span');
    viewers.className = 'agp-live-viewers';
    if (kind === 'live' && typeof s.viewers === 'number') {
      viewers.title = 'عدد المشاهدين';
      viewers.innerHTML = LIVE_ICON_EYE;
      // عدد المشاهدين بالأرقام الإنجليزية.
      viewers.appendChild(document.createTextNode(Number(s.viewers).toLocaleString('en')));
    }
    var watch = document.createElement('span');
    watch.className = 'agp-live-watch';
    watch.innerHTML = LIVE_ICON_PLAY;
    watch.appendChild(document.createTextNode(kind === 'wait' ? 'دخول' : kind === 'idle' ? 'تحدّاه' : 'شاهد'));
    end.appendChild(viewers);
    end.appendChild(watch);

    // الصف السفلي: الآيدي مكتوب على البطاقة مباشرة (المميز أكبر وبلون معدني)، وبالطرف الثاني أيقونات الشارات.
    var badges = document.createElement('div');
    badges.className = 'agp-live-badges';
    var idText = document.createElement('span');
    idText.className = 'agp-live-id' + (pidTier ? ' agp-live-id-p' : '');
    if (s.customId) {
      var idMark = document.createElement('small');
      idMark.textContent = pidTier ? '#' : 'ID';
      idText.appendChild(idMark);
      idText.appendChild(document.createTextNode(s.customId));
    }
    badges.appendChild(idText);
    var ics = document.createElement('span');
    ics.className = 'agp-live-ics';
    if (manual) ics.appendChild(buildIcon(manual.icon, s.card.style === 'founder' ? 'gold' : s.card.style, manual.label));
    if (rank) ics.appendChild(buildIcon(LIVE_ICON_MEDAL, RANK_METALS[rank], RANK_LABELS[rank] + ' بتصنيف الاستريمرز هذا الأسبوع'));
    if (champ) ics.appendChild(buildIcon(LIVE_ICON_TROPHY, CHAMP_METALS[champTier], champTitle(champ)));
    if (pidTier) ics.appendChild(buildIcon(LIVE_ICON_ID, 'steel', 'آيدي مميز · ' + PID.info(pidTier).name));
    badges.appendChild(ics);

    var row = document.createElement('div');
    row.className = 'agp-live-row';
    row.appendChild(av);
    row.appendChild(info);
    row.appendChild(end);
    card.appendChild(row);
    if (credits) card.appendChild(credits);
    card.appendChild(badges);
    if (rank) {
      var medal = document.createElement('span');
      medal.className = 'agp-live-medal';
      medal.textContent = String(rank);
      medal.title = RANK_LABELS[rank] + ' بتصنيف هذا الأسبوع';
      av.appendChild(medal);
    }
    if (champCard) {
      if (champTier >= 4) {
        var sp = document.createElement('span');
        sp.className = 'agp-live-sparkles';
        sp.setAttribute('aria-hidden', 'true');
        sp.innerHTML = '<i></i><i></i><i></i><i></i><i></i>';
        card.appendChild(sp);
      }
      if (champTier >= 5) {
        var crown = document.createElement('span');
        crown.className = 'agp-live-crown';
        crown.innerHTML = LIVE_ICON_CROWN;
        av.appendChild(crown);
      }
    }
    return card;
  }

  function buildLiveStreamsSection(){
    var section = document.createElement('div');
    section.className = 'agp-live-streams';
    section.setAttribute('data-live-streams', '1');
    section.hidden = true;
    var head = document.createElement('div');
    head.className = 'agp-live-head';
    head.innerHTML = '<span class="agp-live-head-dot"></span><span>بثوث شغّالة الآن</span><span class="agp-live-head-count" data-live-count></span>' +
      '<span class="agp-live-head-viewers" data-live-viewers hidden title="إجمالي المشاهدين بكل البثوث"></span>' +
      '<div class="agp-live-ctl">' +
        '<button type="button" class="agp-live-btn icon" data-live-nav="prev" aria-label="السابق">' + LIVE_ICON_RIGHT + '</button>' +
        '<button type="button" class="agp-live-btn icon" data-live-nav="next" aria-label="التالي">' + LIVE_ICON_LEFT + '</button>' +
        '<button type="button" class="agp-live-btn" data-live-pause aria-pressed="false"></button>' +
        '<button type="button" class="agp-live-btn" data-live-all aria-expanded="false"></button>' +
      '</div>';
    var grid = document.createElement('div');
    grid.className = 'agp-live-marquee';
    grid.setAttribute('data-live-scroller', '1');
    grid.setAttribute('aria-label', 'بثوث شغّالة الآن — اسحب للتنقّل');
    var track = document.createElement('div');
    track.className = 'agp-live-track';
    track.setAttribute('data-live-track', '1');
    grid.appendChild(track);
    section.appendChild(head);
    section.appendChild(grid);
    initLiveScroller(section);
    return section;
  }

  /* حركة الشريط: تمرير تلقائي ناعم (~٤٠ بكسل/ث) بـrequestAnimationFrame على
     سكرول حقيقي — فالمستخدم يقدر يسحبه بإصبعه أو بالماوس أو عجلة الماوس.
     يوقف مؤقتاً مع اللمس/السحب/المرور بالماوس ويرجع بعد ثواني، و«إيقاف الحركة»
     يثبّته (ويتذكّر الاختيار بالجهاز). «عرض الكل» يحوّله لشبكة بدون حركة. */
  var LIVE_ICON_RIGHT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  var LIVE_ICON_LEFT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>';
  var LIVE_ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>';
  var LIVE_ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z"/></svg>';
  var LIVE_ICON_GRID = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>';
  var LIVE_PAUSE_KEY = 'agp_live_strip_paused';
  function livePausedPref(){ try { return localStorage.getItem(LIVE_PAUSE_KEY) === '1'; } catch (e) { return false; } }

  function initLiveScroller(section){
    var sc = section.querySelector('[data-live-scroller]');
    var pauseBtn = section.querySelector('[data-live-pause]');
    var allBtn = section.querySelector('[data-live-all]');
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var st = { pinned: livePausedPref() || reduce, hold: 0, hover: false, pos: 0, last: 0, setAt: -1, all: false };
    section.__live = st;
    var SPEED = 40; // بكسل بالثانية

    function paintButtons(){
      pauseBtn.setAttribute('aria-pressed', st.pinned ? 'true' : 'false');
      pauseBtn.innerHTML = (st.pinned ? LIVE_ICON_PLAY : LIVE_ICON_PAUSE) + '<span class="agp-live-btn-t">' + (st.pinned ? 'تشغيل الحركة' : 'إيقاف الحركة') + '</span>';
      pauseBtn.setAttribute('aria-label', st.pinned ? 'تشغيل حركة الشريط' : 'إيقاف حركة الشريط');
      allBtn.setAttribute('aria-expanded', st.all ? 'true' : 'false');
      allBtn.innerHTML = LIVE_ICON_GRID + '<span class="agp-live-btn-t">' + (st.all ? 'عرض أقل' : 'عرض الكل') + '</span>';
      allBtn.setAttribute('aria-label', st.all ? 'رجوع للشريط' : 'عرض كل البثوث');
    }
    paintButtons();
    pauseBtn.addEventListener('click', function(){
      st.pinned = !st.pinned;
      try { localStorage.setItem(LIVE_PAUSE_KEY, st.pinned ? '1' : '0'); } catch (e) {}
      paintButtons();
    });
    allBtn.addEventListener('click', function(){
      st.all = !st.all;
      section.classList.toggle('all', st.all);
      paintButtons();
      if (!st.all) syncPos();
    });
    // يوقف مؤقتاً (اللمس/السحب/الأسهم) ويرجع بعد ٤ ثواني
    function holdFor(ms){ st.hold = Math.max(st.hold, performance.now() + ms); }
    function half(){ return sc.scrollWidth / 2; }
    function syncPos(){ st.pos = sc.scrollLeft; }
    function step(dir){
      var card = sc.querySelector('.agp-live-card');
      var w = card ? card.getBoundingClientRect().width + 14 : 340;
      holdFor(4000);
      sc.scrollBy({ left: dir * w, behavior: 'smooth' });
    }
    section.querySelector('[data-live-nav="prev"]').addEventListener('click', function(){ step(1); });
    section.querySelector('[data-live-nav="next"]').addEventListener('click', function(){ step(-1); });

    sc.addEventListener('mouseenter', function(){ st.hover = true; });
    sc.addEventListener('mouseleave', function(){ st.hover = false; });
    sc.addEventListener('focusin', function(){ holdFor(6000); });
    sc.addEventListener('touchstart', function(){ holdFor(4000); }, { passive: true });
    sc.addEventListener('wheel', function(){ holdFor(4000); }, { passive: true });
    // تمرير من المستخدم (مو من الحركة التلقائية): نحدّث الموضع ونوقف شوي
    sc.addEventListener('scroll', function(){
      if (Math.abs(sc.scrollLeft - st.setAt) > 2) { syncPos(); if (performance.now() > st.hold - 3500) holdFor(4000); }
    }, { passive: true });

    // سحب بالماوس (الجوال يسحب طبيعي بالإصبع)
    var drag = null;
    sc.addEventListener('pointerdown', function(e){
      if (e.pointerType !== 'mouse' || e.button !== 0 || st.all) return;
      drag = { x: e.clientX, left: sc.scrollLeft, moved: false };
    });
    window.addEventListener('pointermove', function(e){
      if (!drag) return;
      var dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 5) { drag.moved = true; sc.classList.add('dragging'); }
      if (drag.moved) { sc.scrollLeft = drag.left - dx; holdFor(4000); }
    });
    window.addEventListener('pointerup', function(){
      if (!drag) return;
      var moved = drag.moved; drag = null;
      // نخلي كلاس السحب لحظة عشان الضغطة ما تفتح البطاقة بعد السحب
      setTimeout(function(){ sc.classList.remove('dragging'); }, moved ? 60 : 0);
    });

    function tick(now){
      if (!section.isConnected) return; // القالب أعاد بناء الصفحة — النسخة الجديدة لها حلقتها
      var dt = st.last ? Math.min(64, now - st.last) : 0;
      st.last = now;
      var moving = !st.pinned && !st.all && !st.hover && now > st.hold && !document.hidden && sc.scrollWidth > sc.clientWidth + 4;
      if (moving) {
        // يتحرك لليمين (نفس اتجاه الشريط القديم)، ولما يوصل البداية يقفز نص المسافة (النسختين متطابقة)
        st.pos -= SPEED * dt / 1000;
        if (st.pos <= 0) st.pos += half();
        sc.scrollLeft = st.pos;
        st.setAt = sc.scrollLeft;
      } else if (!drag) {
        // ما نخلي المستخدم يوصل الطرف: نلف بنفس الطريقة لو قرّب منه
        var h = half();
        if (h > 0 && sc.scrollLeft < 4) { sc.scrollLeft += h; syncPos(); st.setAt = sc.scrollLeft; }
        else if (h > 0 && sc.scrollLeft > h * 2 - sc.clientWidth - 4) { sc.scrollLeft -= h; syncPos(); st.setAt = sc.scrollLeft; }
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function renderLiveStreams(streams){
    var section = document.querySelector('[data-live-streams]');
    if (!section) return;
    // نعيد البناء فقط لو تغيّرت البيانات — عشان الشريط ما يرجع لأوله كل تحديث.
    var sig = JSON.stringify(streams || []);
    if (section.getAttribute('data-live-sig') === sig) return;
    section.setAttribute('data-live-sig', sig);
    var track = section.querySelector('[data-live-track]');
    track.innerHTML = '';
    var list = streams || [];
    // شريط متحرك بلا نهاية: نكرّر البطاقات لين تغطي عرض الشاشة، ثم نسخة
    // ثانية مطابقة، والحركة تزيح نص المسافة (-50%) وترجع بلا قفزة ملحوظة.
    var copies = list.length ? Math.max(1, Math.ceil(Math.max(window.innerWidth, 1600) / (list.length * 344))) : 0;
    for (var half = 0; half < 2; half++) {
      for (var c = 0; c < copies; c++) {
        list.forEach(function(s){
          var card = buildLiveCard(s);
          if (half || c) { card.setAttribute('aria-hidden', 'true'); card.tabIndex = -1; card.setAttribute('data-live-dup', '1'); }
          track.appendChild(card);
        });
      }
    }
    // نبدأ من نص المسافة عشان الحركة (لليمين) والسحب بالاتجاهين يلقون بطاقات
    var sc = section.querySelector('[data-live-scroller]');
    requestAnimationFrame(function(){
      if (!sc) return;
      sc.scrollLeft = sc.scrollWidth / 2;
      if (section.__live) { section.__live.pos = sc.scrollLeft; section.__live.setAt = sc.scrollLeft; }
    });
    section.querySelector('[data-live-count]').textContent = streams && streams.length ? '(' + arNum(streams.length) + ')' : '';
    // إجمالي المشاهدين = مجموع مشاهدين البثوث اللي عندها عدد (المنتظرين/الفاضيين بدون عدد ما ينحسبون).
    // بالأرقام الإنجليزية مثل عدد المشاهدين على البطاقات.
    var totalViewers = 0, hasViewers = false;
    list.forEach(function(s){ if (typeof s.viewers === 'number') { totalViewers += s.viewers; hasViewers = true; } });
    var tv = section.querySelector('[data-live-viewers]');
    tv.innerHTML = LIVE_ICON_EYE;
    tv.appendChild(document.createTextNode(totalViewers.toLocaleString('en') + ' مشاهد'));
    tv.hidden = !hasViewers;
    section.hidden = !(streams && streams.length);
  }

  function fetchLiveStreams(){
    if (document.hidden || !window.fetch) return;
    var base = (window.AGPAuth && window.AGPAuth.API_BASE) || 'https://project-testing-akds.onrender.com';
    var lobby = window.AGPChallengeLobby ? window.AGPChallengeLobby.load() : Promise.resolve({ waiting: [], idle: [] });
    Promise.all([
      fetch(base + '/api/public/live-streams').then(function(res){ return res.json(); }).catch(function(){ return null; }),
      lobby
    ]).then(function(all){
      var d = all[0], L = all[1] || {};
      if (!(d && d.success) && !(L.waiting || []).length && !(L.idle || []).length) return;
      // ينتظرون خصم أول، بعدهم اللي يلعبون، وآخر شي الفاضين بالمكتبة (بدون تكرار نفس الستريمر).
      var seen = {}, list = [];
      function add(arr, kind){ (arr || []).forEach(function(x){ var k = String(x.tiktok || '').toLowerCase(); if (!k || seen[k]) return; seen[k] = true; list.push(Object.assign({}, x, { kind: kind })); }); }
      add(L.waiting, 'wait'); add(d && d.streams, 'live'); add(L.idle, 'idle');
      renderLiveStreams(list);
    }).catch(function(){});
  }

  function mountLiveStreams(){
    if (document.querySelector('[data-live-streams]')) return true;
    var host = document.querySelector('[data-live-host]');
    if (!host) return false;
    ensureLiveStreamsStyles();
    host.appendChild(buildLiveStreamsSection());
    fetchLiveStreams();
    return true;
  }

  // القالب يعيد بناء الصفحة بعد التحميل — نعيد التركيب لو انمسح القسم.
  var __liveTries = 0;
  var __liveTimer = setInterval(function(){
    __liveTries++;
    mountLiveStreams();
    if (__liveTries >= 30) clearInterval(__liveTimer);
  }, 300);
  setInterval(function(){ if (mountLiveStreams()) fetchLiveStreams(); }, LIVE_STREAMS_POLL_MS);
  document.addEventListener('visibilitychange', function(){ if (!document.hidden) fetchLiveStreams(); });

})();

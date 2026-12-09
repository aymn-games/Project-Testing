/**
 * يقيس كل رسمة «صِدها» بالمتصفح (Playwright) ويكتب fit.json: مركز الرسمة الفعلي ومعامل
 * التكبير اللي يخليها تملأ دائرة نصف قطرها 44.5 من 100.
 * التشغيل (بعد تعديل art.js):
 *   AKFASH_NOFIT=1 node tools/akfash-symbols/build.js && node tools/akfash-symbols/fit.js && node tools/akfash-symbols/build.js
 */
const { chromium } = require('playwright');
const fs=require('fs'), path=require('path');
(async()=>{
  const dir='/workspace/Project-Testing/games/akfash/assets/symbols';
  const files=fs.readdirSync(dir).sort();
  const b=await chromium.launch(); const p=await b.newPage();
  const res = await p.evaluate(async (list)=>{
    const out={};
    for(const [name,b64] of list){
      const img=new Image(); img.src='data:image/svg+xml;base64,'+b64; await img.decode();
      const N=400,c=document.createElement('canvas'); c.width=c.height=N; const x=c.getContext('2d'); x.drawImage(img,0,0,N,N);
      const d=x.getImageData(0,0,N,N).data; const pts=[]; let minx=N,maxx=0,miny=N,maxy=0;
      for(let yy=0;yy<N;yy++)for(let xx=0;xx<N;xx++){if(d[(yy*N+xx)*4+3]>10){pts.push([xx+.5,yy+.5]);minx=Math.min(minx,xx);maxx=Math.max(maxx,xx+1);miny=Math.min(miny,yy);maxy=Math.max(maxy,yy+1);}}
      const cx=(minx+maxx)/2, cy=(miny+maxy)/2; let m=0; for(const [a,b] of pts){const r=Math.hypot(a-cx,b-cy); if(r>m)m=r;}
      out[name.replace('.svg','')]={cx:+(cx/4).toFixed(2), cy:+(cy/4).toFixed(2), s:+Math.min(1.15, 44.5/(m/4)).toFixed(3)};
    } return out;
  }, files.map(f=>[f, fs.readFileSync(path.join(dir,f)).toString('base64')]));
  fs.writeFileSync('/workspace/Project-Testing/tools/akfash-symbols/fit.json', JSON.stringify(res,null,0).replace(/\},/g,'},\n'));
  await b.close();
})();

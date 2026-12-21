const {chromium}=require('playwright');const {routes}=require('./common');
(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist']});
const ctx=await b.newContext({viewport:{width:540,height:960},deviceScaleFactor:1});await routes(ctx);
const p=await ctx.newPage();p.on('console',m=>{if(m.type()!=='log')console.log('C',m.type(),m.text().slice(0,200))});p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('http://localhost:8765/games/wolf/index.html');await p.waitForTimeout(8000);
const O=process.argv[2];await p.screenshot({path:O+'/0menu.png'});
console.log(await p.evaluate(()=>document.body.dataset.phase));
await p.evaluate(()=>{document.querySelector('#toLobby').click()});await p.waitForTimeout(1000);
await p.evaluate(()=>{document.querySelector('#addBots').click()});await p.waitForTimeout(1500);await p.screenshot({path:O+'/1lobby.png'});
await p.evaluate(()=>{document.querySelector('#start').click()});
for(let i=0;i<30;i++){await p.waitForTimeout(2000);await p.screenshot({path:O+`/s${String(i).padStart(2,'0')}.png`});
 const ph=await p.evaluate(()=>document.body.dataset.phase+' wp:'+!document.querySelector('#wolfpick').hidden);console.log(i,ph);
 if(ph.includes('wp:true')) await p.evaluate(()=>{const t=[...document.querySelectorAll('#wpTiles .tile')].filter(x=>!x.disabled);t[0].click()});}
await b.close();})();

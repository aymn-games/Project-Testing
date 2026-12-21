const path=require('path'),fs=require('fs');
const TH=path.join(__dirname,'node_modules/three');
async function routes(ctx){
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)$/, async r=>{
    const m=r.request().url().match(/three@[^/]+\/(.*)$/); const f=path.join(TH,m[1].split('?')[0]);
    if(fs.existsSync(f)) return r.fulfill({path:f,contentType:'application/javascript'}); console.log('MISS',f); r.abort();});
  await ctx.route(/game-access-guard\.js|agp-live-watch\.js|agp-auto-connect\.js/, r=>r.fulfill({body:'',contentType:'application/javascript'}));
  await ctx.route(/emoji-datasource/, r=>r.abort());
  await ctx.route(/\/api\/|onrender\.com|socket/, r=>r.abort());
}
module.exports={routes};

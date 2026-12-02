const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const ctx=await b.newContext({viewport:{width:640,height:360}});const e=[];
const p=await ctx.newPage();p.on('pageerror',x=>e.push(x.message+(x.stack||'').slice(0,300)));await p.addInitScript(()=>{delete window.AudioContext;});
await p.goto('file://'+process.cwd()+'/dist/index.html?test');await p.waitForFunction(()=>window.__AS);
const combos=[['katana','scatter'],['dagger','grenade'],['spear','arc'],['dagger','arc'],['spear','grenade']];
for(const [m,r] of combos){
 const res=await p.evaluate(([m,r])=>{const A=__AS,{G,P,enemies}=A;A.api.inv.own.w=['mace','scythe','rifle','flame','railbow','dagger','spear','grenade','arc'];A.api.inv.eq.mw=m;A.api.inv.eq.rw=r;A.newGame();A.api.applySkins();
  let shots=0,fr=0,minAmmo=99;
  for(let f=0;f<60*40;f++){
   if(G.mode==='upgrade'){A.pick(0);continue;}
   if(G.mode!=='play'){A.step(1/60);continue;}
   if(P.hp<40)P.hp=100;
   let best=null,bd=1e9;for(const e of enemies){if(e.dead||e.spawn>0)continue;const d=Math.hypot(e.p.x-P.pos.x,e.p.z-P.pos.z);if(d<bd){bd=d;best=e;}}
   if(best){P.yaw=Math.atan2(-(best.p.x-P.pos.x),-(best.p.z-P.pos.z));P.pitch=-.05;A.keys.KeyW=bd>4;const sh=r==='railbow'?(f%70<55):true;A.setMouse(bd<5.5,bd>=5.5?sh:false);}else A.setMouse(false,false);
   A.step(1/60);minAmmo=Math.min(minAmmo,P.ammo);
  }
  return {m:A.api.curM(),r:A.api.curR(),kills:G.kills,ch:A.api.chapter(),mag:A.api.magOf(),minAmmo:Math.round(minAmmo),hp:Math.round(P.hp)};
 },[m,r]);
 console.log(JSON.stringify(res));
 await p.evaluate(()=>{__AS.setMouse(false,false);});
 const img=await p.evaluate(()=>__AS.render());require('fs').writeFileSync(`/tmp/claude-0/-home-claude/36ad8a15-7500-5488-80fd-630e4847bd3c/scratchpad/w_${m}_${r}.jpg`,Buffer.from(img.split(',')[1],'base64'));
}
console.log(e.slice(0,6).join('\n')||'no errors');await b.close();})();

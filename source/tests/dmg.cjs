// every weapon must hurt a dummy enemy in front of you
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:320,height:180}});const e=[];p.on('pageerror',x=>e.push(x.message+(x.stack||'').slice(0,300)));
await p.addInitScript(()=>{delete window.AudioContext;});
await p.goto('file://'+process.cwd()+'/dist/index.html?test');await p.waitForFunction(()=>window.__AS);
const list=process.argv[2]?process.argv[2].split(','):null;
const r=await p.evaluate((list)=>{const A=__AS,{G,P,enemies}=A,out={};const all=[...Object.keys(A.api.MELEE).map(k=>['m',k]),...Object.keys(A.api.RANGED).map(k=>['r',k])].filter(x=>!list||list.includes(x[1]));
 A.api.inv.own.w=all.map(x=>x[1]);
 for(const [h,w] of all){A.newGame();A.api.inv.eq.mw=h==='m'?w:'katana';A.api.inv.eq.rw=h==='r'?w:'scatter';A.api.applySkins();
  for(let i=0;i<60;i++)A.step(1/60);enemies.forEach(x=>{x.dead=true;x.o.visible=false;});enemies.length=0;A.G.pulses=[{}];A.G.pulse=0;
  P.pos.set(0,0,0);P.yaw=0;P.pitch=0;P.ammo=A.api.magOf();P.reload=0;
  const e=A.api.spawn('shard',new (P.pos.constructor)(0,0,h==='m'?-3:-6));e.spawn=0;e.hp=e.maxHp=99999;e.speed=0;
  for(let i=0;i<90;i++){e.p.set(0,0,h==='m'?-3:-6);e.v.set(0,0,0);A.setMouse(h==='m',h==='r'&&(w!=='railbow'||i<70));A.step(1/60);}
  A.setMouse(false,false);for(let i=0;i<20;i++)A.step(1/60);
  out[w]=Math.round(99999-e.hp);}
 return out;},list);
console.log(JSON.stringify(r));console.log(e.slice(0,4).join('\n')||'no errors');await b.close();})();

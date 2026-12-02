const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:320,height:180}});const e=[];p.on('pageerror',x=>e.push(x.message+(x.stack||'').slice(0,300)));
await p.addInitScript(()=>{delete window.AudioContext;});
await p.goto('file://'+process.cwd()+'/dist/index.html?test&web');await p.waitForFunction(()=>window.__AS);
const r=await p.evaluate(()=>{const A=__AS,{P,enemies}=A,out={};A.newGame();A.api.inv.eq.mw='windburst';A.api.applySkins();out.eq=A.api.curM();
 for(let i=0;i<60;i++)A.step(1/60);enemies.forEach(x=>{x.dead=true;});enemies.length=0;A.G.pulses=[{}];A.G.pulse=0;
 const mk=()=>{const e=A.api.spawn('shard',new (P.pos.constructor)(0,0,-2.5));e.spawn=0;e.hp=e.maxHp=99999;e.speed=0;return e;};
 // 1) slash on the ground: no windburst
 let e=mk();P.pos.set(0,0,0);P.yaw=0;P.pitch=-.3;P.slashCd=0;A.setMouse(true,false);A.step(1/60);A.setMouse(false,false);for(let i=0;i<5;i++)A.step(1/60);out.ground=Math.round(99999-e.hp);out.groundVy=P.vel.y;e.dead=true;
 // 2) falling from 7m onto it: windburst launches you up
 e=mk();P.pos.set(0,7,0);P.peak=7;P.vel.set(0,-9,0);P.grounded=false;P.slashCd=0;for(let i=0;i<20&&P.pos.y>2;i++)A.step(1/60);
 A.setMouse(true,false);A.step(1/60);A.setMouse(false,false);out.fallDmg=Math.round(99999-e.hp);out.fallVy=Math.round(P.vel.y);return out;});
console.log(JSON.stringify(r));console.log(e.slice(0,4).join('\n')||'no errors');await b.close();})();

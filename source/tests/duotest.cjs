const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const ctx=await b.newContext({viewport:{width:480,height:270}});const e=[];
const mk=async n=>{const p=await ctx.newPage();p.on('pageerror',x=>e.push(n+': '+x.message+(x.stack||'').slice(0,300)));await p.addInitScript(()=>{delete window.AudioContext;});await p.goto('http://localhost:4810/index.html?test&duotest');await p.waitForFunction(()=>window.__AS);return p;};
const H=await mk('host'),Gp=await mk('guest');
await H.click('#duob');await H.click('#dhost');const code=await H.textContent('#dcodeShow');
await Gp.click('#duob');await Gp.fill('#dcode',code);await Gp.click('#djoin');await H.waitForTimeout(400);
console.log('code',code,'| host:',await H.textContent('#dstat'),'| guest:',await Gp.textContent('#dstat'));
await H.click('#dstart');await H.waitForTimeout(300);
const bot=`(()=>{const A=__AS,{G,P,enemies}=A,out={};for(let f=0;f<40;f++){
 if(G.mode==='upgrade'){A.pick(0);continue;}
 if(G.mode==='pause'){G.mode=G.prev;}
 if(P.hp<P.S.maxHp*.35&&!P.down)P.hp=P.S.maxHp*.35;
 const b=G.boss; if(b&&!b.dead){const d=Math.hypot(b.p.x-P.pos.x,b.p.z-P.pos.z);P.yaw=Math.atan2(-(b.p.x-P.pos.x),-(b.p.z-P.pos.z));A.keys.KeyW=d>7;A.keys.KeyS=d<5.5;A.setMouse(d<9,d>=9);A.keys.KeyQ=(window.__q=(window.__q||0)+1)%200<50;}else{A.setMouse(false,false);A.keys.KeyW=false;A.keys.KeyQ=false;}
 A.step(1/60);}
 const b=G.boss;return JSON.stringify({m:G.mode,bi:G.duo?G.duo.bossI:null,end:!!G.duoEnded,b:b?[b.name,Math.round(b.hp),!!b.puppet]:null,hold:A.holding,meter:Math.round(P.meter),hp:Math.round(P.hp),down:!!P.down})})()`;
let log=[],stats={guestHoldWhileHostHold:0,hostHoldFrames:0,zonesGuest:0};
for(let k=0;k<1400;k++){
 const h=JSON.parse(await H.evaluate(bot)),g=JSON.parse(await Gp.evaluate(bot));
 // speed the test up: once a boss is live on the host, cut its health
 if(h.b&&!h.b[2]&&h.b[1]>4000) await H.evaluate(()=>{const b=__AS.G.boss;b.hp=b.maxHp=4000;});
 if(h.hold)stats.hostHoldFrames++; if(h.hold&&g.hold)stats.guestHoldWhileHostHold++;
 const line=`host boss ${h.bi} ${h.b?h.b[0]+' '+h.b[1]:'-'} ${h.m} | guest boss ${g.bi} ${g.b?g.b[0]+' '+g.b[1]:'-'} ${g.m}`;
 if(!log.length||log[log.length-1].split(' |')[0].split(' ').slice(0,4).join()!==line.split(' |')[0].split(' ').slice(0,4).join())log.push(line);
 if(h.end&&g.end){log.push('END host '+h.m+' guest '+g.m);break;}
}
console.log(log.slice(0,30).join('\n'));console.log(JSON.stringify(stats));
console.log('host win screen:',await H.textContent('#wt').catch(()=>''),'| guest:',await Gp.textContent('#wt').catch(()=>''));
console.log(e.slice(0,6).join('\n')||'no errors');await b.close();})();

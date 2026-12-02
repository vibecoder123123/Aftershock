const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:480,height:270}});const e=[];p.on('pageerror',x=>e.push(x.message+(x.stack||'').slice(0,300)));
await p.addInitScript(()=>{delete window.AudioContext;delete window.webkitAudioContext;});
p.on('crash',()=>console.log('CRASH'));
await p.goto('file://'+process.cwd()+'/dist/index.html?test');
await p.evaluate(()=>{const A=__AS,{G,P,enemies}=A;A.newGame();window.B={t0:0,f:0,last:0,seen:[],fills:0,holdT:0,maxE:0};});
let r;
for(let k=0;k<300;k++){ r=await p.evaluate(()=>{const A=__AS,{G,P,enemies}=A,B=window.B;
 for(let q=0;q<6000;q++,B.f++){P.hp=P.S.maxHp;if(G.mode==='pause'){G.mode=G.prev;}if(['win','over'].includes(G.mode))return JSON.stringify({done:1,mode:G.mode,act:G.act,ch:A.api.chapter(),time:Math.round(G.time),kills:G.kills,fills:B.fills,maxE:B.maxE,seen:B.seen,ups:G.list.length,heapMB:Math.round((performance.memory||{}).usedJSHeapSize/1e6)});
  if(G.mode==='upgrade'){if(G.choices.length<3)B.fills++;A.pick(Math.floor(Math.random()*G.choices.length));continue;}
  const c=A.api.chapter();if(c!==B.last){if(B.last%5===0&&B.last>0)B.seen.push('boss'+B.last+':'+Math.round(G.time-B.t0)+'s');B.last=c;B.t0=G.time;}
  B.maxE=Math.max(B.maxE,enemies.filter(x=>!x.dead).length);
  let n=null,bd=1e9;for(const e of enemies){if(e.dead||e.spawn>0)continue;const d=Math.hypot(e.p.x-P.pos.x,e.p.z-P.pos.z);if(d<bd){bd=d;n=e;}}
  if(n){P.yaw=Math.atan2(-(n.p.x-P.pos.x),-(n.p.z-P.pos.z));A.keys.KeyW=bd>2.8;A.setMouse(bd<6,bd>=6&&bd<25);if(P.qCd<=0&&P.meter>70&&!A.holding&&bd<7)B.holdT=150;if(B.holdT>0){B.holdT--;A.keys.KeyQ=true}else A.keys.KeyQ=false;}else A.setMouse(false,false);
  A.step(1/60);}
 return '';});
 if(r)break;}
console.log(r||await p.evaluate(()=>{const A=__AS,{G,P}=A;return JSON.stringify({STUCK:1,mode:G.mode,act:G.act,room:G.room,pulse:G.pulse,pl:G.pulses.length,t:Math.round(G.time),f:B.f,seen:B.seen,alive:A.enemies.filter(e=>!e.dead).map(e=>[e.type,e.st,e.spawn>0,Math.round(e.hp),Math.round(e.p.x),Math.round(e.p.z)]).slice(0,5),pp:[Math.round(P.pos.x),Math.round(P.pos.z)],snap:!!A.snap,hold:A.holding})}));
console.log(e.slice(0,4).join('\n')||'no errors');await b.close();})();

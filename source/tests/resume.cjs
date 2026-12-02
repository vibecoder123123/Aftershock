// play into a run, reload the page, resume, check everything came back
const { chromium } = require('playwright');const fs=require('fs');
const S=require('os').tmpdir()+'/';
(async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const ctx=await b.newContext({viewport:{width:640,height:360}});const p=await ctx.newPage();const e=[];p.on('pageerror',x=>e.push(x.message+(x.stack||'').slice(0,300)));
await p.addInitScript(()=>{delete window.AudioContext;delete window.webkitAudioContext;window.AS_PLAYER={name:'Honk',owner:true};});
const url='file://'+process.cwd()+'/dist/index.html';
for(const [nm,setup] of [['ff2',`__AS.api.playEvent2()`]]){
 await p.goto(url+'?test');await p.waitForFunction(()=>window.__AS);
 // play: clear rooms with the dev clear, pick upgrades, until chapter 3
 const before=await p.evaluate(async(setup)=>{const A=__AS,{G,P}=A;eval(setup);
  for(let guard=0;guard<4000&&!(G.room>=2&&G.mode==='play');guard++){
   if(G.mode==='upgrade'){A.pick(0);continue;}
   if(G.mode==='play'){A.enemies.forEach(x=>{if(!x.dead)x.hp=0});G.pulse=G.pulses.length;}
   A.step(1/60);}
  P.hp=Math.min(P.hp,42);A.saveRun();return {act:G.act,room:G.room,list:G.list.slice(),hp:Math.round(P.hp),maxHp:P.S.maxHp,dmg:P.S.dmg,score:G.score,pos:[Math.round(P.pos.x),Math.round(P.pos.z)]};},setup);
 // reload WITHOUT ?test hook first to see the popup like a player would
 await p.goto(url);await p.waitForTimeout(1500);
 const pop=await p.evaluate(()=>({on:document.getElementById('resumebox').classList.contains('on'),where:document.getElementById('rswhere').textContent,extra:document.getElementById('rsextra').textContent}));
 await p.screenshot({path:S+'resume_'+nm+'.png'});
 await p.goto(url+'?test');await p.waitForFunction(()=>window.__AS);
 const after=await p.evaluate(()=>{const A=__AS,{G,P}=A;A.resumeRun();for(let k=0;k<30;k++)A.step(1/60);return {act:G.act,room:G.room,list:G.list.slice(),hp:Math.round(P.hp),maxHp:P.S.maxHp,dmg:P.S.dmg,score:G.score,mode:G.mode,pos:[Math.round(P.pos.x),Math.round(P.pos.z)],alive:A.enemies.filter(x=>!x.dead).length};});
 const same=['act','room','hp','maxHp','dmg','score'].every(k=>before[k]===after[k])&&before.list.join()===after.list.join();
 console.log(nm,'popup',JSON.stringify(pop));console.log(nm,'before',JSON.stringify(before));console.log(nm,'after ',JSON.stringify(after));console.log(nm,same?'MATCH':'MISMATCH');
}
console.log(e.slice(0,4).join('\n')||'no errors');await b.close();})();

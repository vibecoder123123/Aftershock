const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:320,height:180}});const e=[];p.on('pageerror',x=>e.push(x.message+' '+(x.stack||'').slice(0,400)));
await p.addInitScript(()=>{delete window.AudioContext;});
await p.goto('file://'+process.cwd()+'/dist/index.html?test');await p.waitForTimeout(3000);
console.log(e.join('\n')||'loaded ok');await b.close();})();

// draw calls / triangles / objects per area (run from source/)
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:320,height:180}});
await p.addInitScript(()=>{delete window.AudioContext;delete window.webkitAudioContext;});
await p.goto('file://'+process.cwd()+'/dist/index.html?test');
for(const [nm,fn,c] of [['main1','jumpTo',1],['main31','jumpTo',31],['ev1','jumpTo2',1],['ev6','jumpTo2',6],['ff2sea','jumpTo3',1],['ff2cave','jumpTo3',6],['ff2sum','jumpTo3',11],['ff2boss3','jumpTo3',15]]){
 await p.evaluate(([fn,c])=>{__AS.api[fn](c);__AS.api.lowerQ();},[fn,c]);
 for(let i=0;i<2;i++)await p.evaluate(()=>{for(let k=0;k<10;k++)__AS.step(1/60);});
 console.log(nm,await p.evaluate(()=>{const A=__AS;A.renderer.info.autoReset=false;A.renderer.info.reset();A.render();const i=A.renderer.info;let objs=0,lights=0;A.scene.traverse(o=>{objs++;if(o.isLight&&o.visible)lights++;});const r={calls:i.render.calls,tris:i.render.triangles,geos:i.memory.geometries,tex:i.memory.textures,objs,lights,progs:i.programs.length};A.renderer.info.autoReset=true;return JSON.stringify(r);}));
}
await b.close();})();

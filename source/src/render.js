import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export const ARENA = 36;

export const ACTS = [
  { name: 'STILL WATER', top: 0x050a1f, mid: 0x17335f, sun: 0x9fd8ff, accent: 0xff3d6e, fog: 0x0a1630, floor: 0x03060d, sunDir: [0.3, 0.16, -1] },
  { name: 'THE RED HOUR', top: 0x120205, mid: 0x6a1414, sun: 0xff7a3c, accent: 0xffb02e, fog: 0x240709, floor: 0x080203, sunDir: [-0.5, 0.1, -1] },
  { name: 'GLASS GARDEN', top: 0x03140f, mid: 0x0f5a4a, sun: 0xb8ffd8, accent: 0xff5acd, fog: 0x08241e, floor: 0x020806, sunDir: [0.6, 0.22, -1] },
  { name: 'COLD MERIDIAN', top: 0x0c1420, mid: 0x5c7c9c, sun: 0xffffff, accent: 0xff7a2e, fog: 0x1c2a3a, floor: 0x05080c, sunDir: [-0.2, 0.3, -1] },
  { name: 'ASH TIDE', top: 0x0e0c0a, mid: 0x4a3f33, sun: 0xffc98a, accent: 0x38e8ff, fog: 0x1c1712, floor: 0x060504, sunDir: [0.4, 0.08, -1] },
  { name: 'VIOLET NOON', top: 0x12052a, mid: 0x6a2ab0, sun: 0xffb0f0, accent: 0xfff04a, fog: 0x1e0c3c, floor: 0x07030e, sunDir: [0, 0.5, -1] },
  { name: 'DROWNED SUN', top: 0x021218, mid: 0x0c5668, sun: 0xffc84a, accent: 0xff4ab0, fog: 0x06222c, floor: 0x02070a, sunDir: [-0.6, 0.14, -1] },
  { name: 'ROSE STATIC', top: 0x1c0614, mid: 0x9c2a5c, sun: 0xffd0dc, accent: 0x9dff3a, fog: 0x300c22, floor: 0x0a0308, sunDir: [0.2, 0.2, -1] },
  { name: 'BLACK MERCURY', top: 0x020204, mid: 0x24262e, sun: 0xdfe6f0, accent: 0xff2a2a, fog: 0x0a0a10, floor: 0x020203, sunDir: [0.5, 0.26, -1] },
  { name: 'LAST SECOND', top: 0x080414, mid: 0x3c1a70, sun: 0xffd98a, accent: 0x7dffc8, fog: 0x130a2a, floor: 0x05030c, sunDir: [0.1, 0.34, -1] },
].map((a, i) => ({ ...a, tag: `PART ${i + 1}` }));
// FROSTFALL event maps (ACTS 10-14)
export const MAIN_ACTS = 10;
ACTS.push(...[
  { name: 'RIME FIELDS', top: 0x040c1c, mid: 0x24527e, sun: 0xbcdcf4, accent: 0xff5c9a, fog: 0x10243c, floor: 0x050c16, sunDir: [0.4, 0.18, -1], aur: 0x2affc0 },
  { name: 'WHITE HOLLOW', top: 0x081020, mid: 0x3c5670, sun: 0xc4d6ea, accent: 0xffa040, fog: 0x1e2e42, floor: 0x081018, sunDir: [-0.3, 0.25, -1], aur: 0x6a9cff },
  { name: 'AURORA CHOIR', top: 0x02040e, mid: 0x0e2a3a, sun: 0x86d4c0, accent: 0x7dff9a, fog: 0x061420, floor: 0x02060c, sunDir: [0.1, 0.42, -1], aur: 0x40ff9a },
  { name: 'GLACIER STEPS', top: 0x0a1424, mid: 0x4e6a88, sun: 0xd0ccc4, accent: 0xff7a4a, fog: 0x22344a, floor: 0x0a1420, sunDir: [0.5, 0.12, -1], aur: 0x000000 },
  { name: 'THE LAST WINTER', top: 0x0a0618, mid: 0x30306a, sun: 0xffc89a, accent: 0xffd060, fog: 0x14122c, floor: 0x06050f, sunDir: [-0.2, 0.08, -1], aur: 0xa060ff },
].map((a, i) => ({ ...a, tag: `FROST ${i + 1}`, snow: 1 })));
// Duo Boss Rush arena (ACTS 15)
ACTS.push({ name: 'THE RIFT', tag: 'DUO', top: 0x05030c, mid: 0x2a1240, sun: 0xe8d8ff, accent: 0xff5a8a, fog: 0x0e0618, floor: 0x040208, sunDir: [0, 0.35, -1], aur: 0xff4ad0 });
// FROSTFALL II maps (ACTS 16-18)
ACTS.push(...[
  { name: 'FROZEN SEA', top: 0x01030b, mid: 0x0b1d3a, sun: 0x8aa2c4, accent: 0xff6e7e, fog: 0x050e1e, floor: 0x020812, sunDir: [0.35, 0.42, -1], aur: 0x1a5cff, snow: 1 },
  { name: 'ICE CAVES', top: 0x010204, mid: 0x050b14, sun: 0x0a1420, accent: 0xffb050, fog: 0x02050a, floor: 0x020408, sunDir: [0, -0.4, -1], aur: 0x000000, cave: 1 },
  { name: 'THE SUMMIT', top: 0x0c0a24, mid: 0x4a4a7c, sun: 0xffe2c0, accent: 0xc77dff, fog: 0x1c1a34, floor: 0x0a0c16, sunDir: [0.6, 0.06, -1], aur: 0x3cffa0, snow: 1 },
].map(a => ({ ...a, tag: 'PART II' })));

const noise = /* glsl */`
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
vec2 hash2(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vnoise(p);p=p*2.03+7.1;a*=.5;}return s;}
vec3 voronoi(vec2 x){
 vec2 n=floor(x),f=fract(x),mg,mr;float md=8.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(float(i),float(j));vec2 o=hash2(n+g);vec2 r=g+o-f;float d=dot(r,r);if(d<md){md=d;mr=r;mg=g;}}
 md=8.;
 for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 g=mg+vec2(float(i),float(j));vec2 o=hash2(n+g);vec2 r=g+o-f;
  if(dot(mr-r,mr-r)>1e-5)md=min(md,dot(.5*(mr+r),normalize(r-mr)));}
 return vec3(n+mg+hash2(n+mg),md);
}`;

const skyFrag = /* glsl */`
uniform vec3 uTop,uMid,uSun,uDir,uAur;uniform float uTime;varying vec3 vP;${noise}
void main(){
 vec3 d=normalize(vP);float h=d.y;
 vec3 c=mix(uMid,uTop,smoothstep(-.04,.55,h));
 vec2 q=d.xz/(abs(d.y)+.35);
 float n=fbm(q*1.5+uTime*.006);float n2=fbm(q*3.1-uTime*.01+n*2.);
 c+=uMid*pow(n2,2.4)*2.2;
 c=mix(c,uTop*.5,smoothstep(.45,.75,n)*.55);
 vec3 s=normalize(uDir);float a=acos(clamp(dot(d,s),-1.,1.));
 c+=uSun*(smoothstep(.135,.128,a)*5.+exp(-a*5.)*.7+exp(-a*1.5)*.14);
 c+=uSun*smoothstep(.006,.0,abs(a-.34))*1.3+uSun*smoothstep(.004,.0,abs(a-.46))*.7;
 c+=uSun*exp(-abs(h)*22.)*.22;
 vec2 st=floor(vec2(atan(d.z,d.x)*180.,d.y*180.));float r=hash(st);
 c+=vec3(1.)*step(.9965,r)*smoothstep(0.,.3,h)*(.6+.4*sin(uTime+r*90.));
 if(dot(uAur,vec3(1.))>.01){
  float az=atan(d.z,d.x);float sw=fbm(vec2(az*1.7,uTime*.02));
  float cu=pow(vnoise(vec2(az*20.+sw*7.,uTime*.06)),2.2)*1.6+vnoise(vec2(az*55.+sw*9.,uTime*.1))*.35;
  float base=.12+sw*.12;float hh=smoothstep(base,base+.05,h)*smoothstep(base+.42,base+.08,h);
  float band=smoothstep(.25,.7,fbm(vec2(az*2.4-uTime*.015,1.3)));
  c+=mix(uAur,uAur.bgr*.8+vec3(.15,0.,.25),smoothstep(base+.05,base+.35,h))*cu*hh*band*.9;
 }
 gl_FragColor=vec4(c,1.);
}`;

const floorFrag = /* glsl */`
uniform float uRain,uSnow;uniform vec3 color,uAccent,uFog,uSC;uniform sampler2D tDiffuse;uniform float uTime,uHold,uFogD,uReflect;
uniform vec4 uShock[4];
varying vec4 vUv;varying vec3 vW;${noise}
void main(){
 vec2 w=vW.xz;vec3 V=cameraPosition-vW;float dist=length(V);V/=dist;
 float fres=pow(1.-max(V.y,0.),3.);
 vec3 tile=voronoi(w*.22+vec2(3.));
 float tid=hash(floor(tile.xy*37.));
 vec2 nrm=(vec2(vnoise(w*2.5+uTime*.12),vnoise(w*2.5+40.-uTime*.1))-.5)*.016+(hash2(tile.xy)-.5)*.012;
 vec4 uv=vUv;uv.xy+=nrm*uv.w;
 vec3 refl=uReflect>.5?texture2DProj(tDiffuse,uv).rgb:vec3(0.);
 refl=refl/(1.+dot(refl,vec3(.33))*.75);
 vec3 c=color*(1.+tid*1.6)+refl*mix(.5,1.,fres);
 float line=1.-smoothstep(.0,.035,tile.z);
 float near=exp(-dist*.05);
 c+=vec3(.45,.72,1.)*line*(.05+.15*near);
 for(int i=0;i<4;i++){
  float t=uTime-uShock[i].z;
  if(t>=0.&&t<2.6){
   float dd=length(w-uShock[i].xy);float r=t*26.;
   vec3 sc=uRain>.5?.5+.5*cos(6.283*(dd*.035-uTime*.5+vec3(0.,.33,.67))):uSC;
   float amt=uShock[i].w*exp(-t*1.5);
   float crk=1.-smoothstep(.0,.06,tile.z);
   c+=sc*crk*smoothstep(r,r-3.,dd)*smoothstep(r-22.,r-3.,dd)*amt*2.;
   c+=sc*exp(-pow((dd-r)*.55,2.))*amt*1.5;
  }
 }
 if(uSnow>.5){float sn=fbm(w*.07+3.)*.7+fbm(w*.5)*.3;float m=smoothstep(.5,.68,sn);
  c=mix(c,vec3(.2,.26,.34)+refl*.25,m*.7);c+=vec3(.6,.8,1.)*pow(hash(floor(w*36.)),60.)*m*(.6+.4*sin(uTime*3.+hash(floor(w*36.))*40.));
  c+=vec3(.35,.6,.9)*line*near*.12;}
 float f=1.-exp(-pow(uFogD*dist,2.));
 c=mix(c,uFog,f);
 gl_FragColor=vec4(c,1.);
}`;

const finalFrag = /* glsl */`
uniform sampler2D tDiffuse;uniform float uTime,uHold,uShatter,uCrack,uRipple,uRippleAmt,uHurt,uDash,uAspect,uInvert,uFade,uHoldR,uCutAmt,uLines,uRain,uFine,uIce,uFrost,uAurB,uDark,uWhite;uniform vec2 uCenter;uniform vec3 uCut,uSC;
varying vec2 vUv;${noise}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
// distance to a six-armed frost crystal with feathered branches
float flakeD(vec2 p,float sd){
 float r=length(p);float a=atan(p.y,p.x)+sd;float s=1.0472;a=mod(a+s*.5,s)-s*.5;
 vec2 q=vec2(cos(a),sin(a))*r;q.y=abs(q.y);
 float dm=q.x<1.?abs(q.y-(vnoise(vec2(q.x*38.,sd*9.))-.5)*.006*q.x*6.):length(q-vec2(1.,0.));
 float k=.075,n=floor(q.x/k),db=9.;
 for(int i=0;i<3;i++){float bx=(n-float(i))*k;if(bx>.02&&bx<.92){vec2 b=q-vec2(bx,0.);vec2 dir=vec2(.5,.866);
  float L=max(.17-bx*.16,.018)*(.55+.45*hash(vec2(n-float(i),sd)));float t=clamp(dot(b,dir),0.,L);db=min(db,length(b-dir*t));}}
 return min(dm,db*1.15);
}
void main(){
 vec2 uv=vUv;vec2 asp=vec2(uAspect,1.);
 vec2 c=(vUv-uCenter)*asp;float d=length(c);
 if(uRippleAmt>.0001){float w=d-uRipple;uv+=normalize(c+1e-5)/asp*uRippleAmt*exp(-w*w*40.)*sin(w*34.);}
 vec2 sc=(vUv-.5)*asp;float d0=length(sc);
 float cutD=dot(uCut.xy,sc)-uCut.z;
 if(uCutAmt>.001){vec2 tan2=vec2(-uCut.y,uCut.x);uv+=tan2/asp*sign(cutD)*uCutAmt*.028;}
 float edge=0.,glass=0.,frost=0.,icecell=0.,halo=0.,reachA=0.;
 if(uCrack>.001){
  vec3 v=voronoi(c*4.6+vec2(7.));
  vec3 v2=voronoi(c*11.+vec2(3.));
  vec2 cell=(v.xy-7.)/4.6;float id=hash(floor(v.xy*91.));
  float reach=smoothstep(uCrack*1.7,uCrack*1.7-.2,d-id*.08);
  edge=(1.-smoothstep(.0,.014,v.z))*reach+(1.-smoothstep(.0,.012,v2.z))*reach*max(.32*smoothstep(.4,.9,uCrack),uFine*.95);
  halo=exp(-v.z*26.)*reach;reachA=reach;
  if(uFine>.001){vec3 v3=voronoi(c*23.+vec2(11.));edge+=(1.-smoothstep(.0,.01,v3.z))*reach*uFine*.55;
   vec2 cell2=(v2.xy-3.)/11.;float id2=hash(floor(v2.xy*57.));v=mix(v,vec3(v2.xy,v2.z),0.);cell=mix(cell,cell2,step(.5,uFine));id=mix(id,id2,step(.5,uFine));}
  if(uIce>.5){
   // frost feathers grow off every crack, like frost spreading across a window
   float nf=fbm(c*22.+4.);
   frost=(1.-smoothstep(0.,.075*(.22+nf),v.z))*reach*.85+(1.-smoothstep(0.,.032*(.3+fbm(c*40.)),v2.z))*reach*smoothstep(.35,.85,uCrack+uFine)*.5;
   // snowflakes of every size form across the pane and grow as the cracks spread
   float star=0.;
   for(int L=0;L<2;L++){float sc2=L==0?2.4:4.6;vec2 g=c*sc2+float(L)*17.3,gi=floor(g),gf=fract(g)-.5;
    float hh=hash(gi+3.7+float(L));if(hh>(L==0?.38:.5)){
     vec2 off=(hash2(gi+float(L)*5.)-.5)*.32;float sz=mix(.18,.46,hash(gi+9.1));float ang=hash(gi+1.3)*6.283+uTime*.12*(hh-.6);
     float dc=length((gi+.5+off)/sc2-float(L)*17.3/sc2);float grow=clamp((uCrack*1.85-dc)*3.5,0.,1.);
     vec2 q=(gf-off)/(sz*max(grow,.001));q=mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*q;
     float fd=flakeD(q,hh*9.)*sz*max(grow,.001)/sc2;
     star+=((1.-smoothstep(.0,.0024,fd))+exp(-fd*320.)*.3)*step(.02,grow);}}
   float crisp=(1.-smoothstep(.0,.006,v.z))*reach+(1.-smoothstep(.0,.004,v2.z))*reach*.45;
   edge=crisp*.8+star*1.1+crisp*step(.992,hash(floor(c*140.)+floor(uTime*10.)))*1.4;
   icecell=reach*(.35+.65*hash(floor(v.xy*13.)));
   { vec2 lc0=c-cell;float ga=hash(floor(v.xy*31.))*3.14;float gl=dot(lc0,vec2(cos(ga),sin(ga)))-(id-.5)*.08;
     frost+=exp(-gl*gl*1600.)*reach*.45*step(.45,id); }  // a glint of light across each pane
   frost+=(1.-smoothstep(0.,.1,v.z))*reach*.28;  // milky bevel round every pane
   uv+=(vec2(fbm(c*28.),fbm(c*28.+9.))-.5)*.014*icecell;  // frosted, refracting ice
  }
  vec2 dir=normalize(cell+1e-4);
  float a=(id-.5)*uShatter*.5;mat2 rt=mat2(cos(a),-sin(a),sin(a),cos(a));
  vec2 lc=c-cell;
  vec2 nc=cell+rt*lc+dir*uShatter*(.04+.17*id)-dir*uCrack*.012+vec2(0.,uShatter*uShatter*(.02+.2*id));
  uv=mix(uv,nc/asp+uCenter,reach);
  glass=reach*(.5+.5*id);
 }
 vec2 cdir=(uv-.5);float ab=(.0012+uHold*.005+uShatter*.012+uDash*.006)*(.35+length(cdir)*2.2)+glass*uCrack*.0035;
 vec3 col=vec3(0.);
 if(uDash>.01){for(int i=0;i<6;i++){float t=float(i)/5.;vec2 u=mix(uv,.5+(uv-.5)*(1.-uDash*.09),t);col+=vec3(texture2D(tDiffuse,u+cdir*ab).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u-cdir*ab).b);}col/=6.;}
 else col=vec3(texture2D(tDiffuse,uv+cdir*ab).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv-cdir*ab).b);
 vec3 rc=uRain>.5?.5+.5*cos(6.283*(atan(c.y,c.x)/6.283+d*1.2-uTime*.6+vec3(0.,.33,.67))):uSC;
 if(uAurB>.5){float k=.5+.5*sin(c.x*3.2+c.y*1.7+uTime*1.1+d*5.);rc=mix(vec3(.25,1.25,.65),vec3(.85,.4,1.35),k);}
 float l=dot(col,vec3(.3,.59,.11));
 vec3 g=vec3(l)*vec3(.6,.78,1.15);
 float hm=smoothstep(uHoldR,uHoldR-.22,d0);
 col=mix(col,mix(g,col,smoothstep(.75,2.2,l)),hm*.92);
 col=aces(col*1.08);
 col=pow(col,vec3(1./2.2));
 if(uHoldR>.01&&uHoldR<1.6){float q=d0-uHoldR;col+=rc*exp(-q*q*260.)*.75*(1.-uHoldR/1.6);}
 if(uCutAmt>.001){col+=vec3(.9,.97,1.)*(exp(-abs(cutD)*260.)*1.5+exp(-abs(cutD)*26.)*.2)*uCutAmt;}
 if(uLines>.01){float ang=atan(sc.y,sc.x);float n=vnoise(vec2(ang*46.,uTime*34.));col+=vec3(.75,.9,1.)*smoothstep(.7,.95,n)*smoothstep(.3,.95,d0)*uLines*.5;}
 if(uIce>.5){rc=mix(rc,vec3(.86,.97,1.),.55);
  col=mix(col,col*vec3(.74,.92,1.2)+vec3(.02,.05,.1),icecell*.85);
  float fq=clamp(frost,0.,1.);col=mix(col,vec3(.86,.95,1.),fq*.62);col+=vec3(.5,.8,1.)*fq*(1.-fq)*.45;
  float gh=hash(floor(c*85.));col+=vec3(.9,.97,1.)*step(.996,gh)*(.5+.5*sin(uTime*9.+gh*60.))*icecell*1.6;
  col=mix(col,vec3(dot(col,vec3(.3,.59,.11)))*vec3(.72,.9,1.15),icecell*.35);
  float fr=fbm(sc*7.+5.)*.6+fbm(sc*23.)*.4;float fm=smoothstep(1.1-uCrack*.55-uShatter*.25,1.18-uCrack*.55-uShatter*.25,d0*.95+fr*.5);
  vec3 wv=voronoi(sc*16.);col=mix(col,vec3(.82,.93,1.),fm*(.4+.45*(1.-smoothstep(0.,.03,wv.z)))*min(uCrack*2.+uShatter,1.));}
 col+=rc*edge*(uRain>.5?1.25:.95);
 if(uAurB>.5){float rp=d-fract(uTime*.45)*1.6;col+=rc*(halo*.42+exp(-rp*rp*90.)*reachA*.3+fbm(c*5.+vec2(0.,uTime*.4))*halo*.35);}
 col+=rc*.65*glass*uShatter*.2;
 float vig=smoothstep(.45,1.25,length((vUv-.5)*vec2(1.05,1.25))*1.4);
 col*=1.-vig*(.42+uHold*.42);
 col=mix(col,vec3(.8,.03,.08),uHurt*smoothstep(.25,1.05,length((vUv-.5)*1.7))*.8);
 if(uFrost>.001){float fr=fbm(sc*6.+3.)*.65+fbm(sc*19.+uTime*.02)*.35;float e2=length(sc*vec2(.75,1.));
  float fm=smoothstep(1.02-uFrost*.42,1.1-uFrost*.42,e2+fr*.45);col=mix(col,vec3(.8,.93,1.),fm*.62*uFrost);
  col+=vec3(.6,.85,1.)*fm*(1.-fm)*uFrost*.9;col=mix(col,col*vec3(.86,.95,1.12),uFrost*.35);}
 col=mix(col,vec3(.93,.97,1.)-col*.28,uInvert*.7); // a bright icy flash on impact (a full invert went near-black on bright maps)
 col+=(hash(vUv*vec2(913.,717.)+fract(uTime)*19.)-.5)*.022;
 col*=1.-uDark*(.22+smoothstep(.1,.85,d0)*.7);
 col=mix(col,vec3(1.),uWhite);
 col*=1.-uFade;
 gl_FragColor=vec4(col,1.);
}`;

export function createView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x000000);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a1630, 0.016);
  const camera = new THREE.PerspectiveCamera(80, 1, 0.05, 900);
  camera.layers.enable(1);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  // sky
  const skyU = { uAur: { value: new THREE.Color(0, 0, 0) }, uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uDir: { value: new THREE.Vector3(0, .2, -1) }, uTime: { value: 0 } };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: skyFrag,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 20), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  // floor
  const shock = [new THREE.Vector4(0, 0, -99, 0), new THREE.Vector4(0, 0, -99, 0), new THREE.Vector4(0, 0, -99, 0), new THREE.Vector4(0, 0, -99, 0)];
  const floorShader = {
    name: 'GlassFloor',
    uniforms: {
      color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
      uRain: { value: 0 }, uSnow: { value: 0 }, uSC: { value: new THREE.Color(.75, .93, 1) }, uAccent: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uTime: { value: 0 }, uHold: { value: 0 }, uFogD: { value: .016 }, uReflect: { value: 1 }, uShock: { value: shock },
    },
    vertexShader: 'uniform mat4 textureMatrix;varying vec4 vUv;varying vec3 vW;void main(){vUv=textureMatrix*vec4(position,1.);vW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: floorFrag,
  };
  const floor = new Reflector(new THREE.CircleGeometry(420, 48), { textureWidth: 1024, textureHeight: 1024, clipBias: 0.002, multisample: 0, shader: floorShader, color: 0x03060d });
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const floorU = floor.material.uniforms;
  floorU.uShock.value = shock;
  const fullRender = floor.onBeforeRender;
  let reflectEvery = 1, reflectN = 0;
  floor.onBeforeRender = function (...a) { if (reflectN++ % reflectEvery === 0) fullRender.apply(this, a); };

  // post
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.34, 0.5, 1.0);
  composer.addPass(bloom);
  const finalPass = new ShaderPass(new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null }, uTime: { value: 0 }, uHold: { value: 0 }, uShatter: { value: 0 }, uCrack: { value: 0 }, uRipple: { value: 0 }, uRippleAmt: { value: 0 }, uHurt: { value: 0 }, uDash: { value: 0 }, uAspect: { value: 1 }, uInvert: { value: 0 }, uFade: { value: 0 }, uFine: { value: 0 }, uIce: { value: 0 }, uFrost: { value: 0 }, uAurB: { value: 0 }, uDark: { value: 0 }, uWhite: { value: 0 }, uRain: { value: 0 }, uSC: { value: new THREE.Color(.75, .93, 1) }, uHoldR: { value: 0 }, uCutAmt: { value: 0 }, uLines: { value: 0 }, uCut: { value: new THREE.Vector3(1, 0, 0) }, uCenter: { value: new THREE.Vector2(.5, .5) },
    },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: finalFrag,
  }));
  composer.addPass(finalPass);
  const post = finalPass.material.uniforms;

  // adaptive resolution
  const LEVELS = [1.5, 1.0, 0.75, 0.6, 0.5];
  let level = 0;
  function resize() {
    const w = innerWidth, h = innerHeight;
    const pr = Math.min(devicePixelRatio || 1, LEVELS[level]);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    post.uAspect.value = w / h;
  }
  addEventListener('resize', () => { resize(); try { composer.render(0); } catch { /* next frame draws it */ } });
  resize();
  function lowerQuality() {
    if (level >= LEVELS.length - 1) return false;
    level++;
    // reflections stay on: they get cheaper instead of switching off
    if (level >= 2) floor.getRenderTarget().setSize(512, 512);
    if (level >= 3) reflectEvery = 2;
    if (level >= 4) { reflectEvery = 3; floor.getRenderTarget().setSize(256, 256); }
    resize();
    return true;
  }

  // environment map per act
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;
  function setAct(a) {
    const p = ACTS[a];
    skyU.uTop.value.setHex(p.top); skyU.uMid.value.setHex(p.mid); skyU.uSun.value.setHex(p.sun);
    skyU.uDir.value.set(...p.sunDir).normalize(); skyU.uAur.value.setHex(p.aur || 0); floorU.uSnow.value = p.snow ? 1 : 0;
    scene.fog.color.setHex(p.fog);
    floorU.uFog.value.setHex(p.fog); floorU.uAccent.value.setHex(p.accent);
    floorU.color.value.setHex(p.floor);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(sky.geometry, skyMat));
    const rt = pmrem.fromScene(envScene, 0.02, 1, 800);
    scene.environment = rt.texture;
    if (envRT) envRT.dispose();
    envRT = rt;
  }

  renderer.localClippingEnabled = true;
  return { quality: () => level, bloom, renderer, scene, camera, composer, post, floorU, skyU, shock, setAct, lowerQuality, sky, floor };
}

// Il canyon: cielo, terreno deformabile (crateri, roccia fusa), formazioni rocciose e rovine distruttibili
import * as THREE from 'three';
import {clamp,lerp,rand,smooth,V,fbm2,noise2,mkCanvas} from './util.js';
import {ARENAS,heights,skies,buildArena} from './arene.js';
import {sfx} from './audio.js';

// colore a strati della roccia (arenaria del deserto) calcolato sullo shader dalla quota del mondo
const STRATA=`
float sh3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float sn3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(sh3(i),sh3(i+vec3(1,0,0)),f.x),mix(sh3(i+vec3(0,1,0)),sh3(i+vec3(1,1,0)),f.x),f.y),mix(mix(sh3(i+vec3(0,0,1)),sh3(i+vec3(1,0,1)),f.x),mix(sh3(i+vec3(0,1,1)),sh3(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 strata(vec3 w,float sandK){
  float n=sn3(w*.05)*2.+sn3(w*.21)*.6;
  float b=w.y*.55+n*1.4;
  vec3 c1=vec3(.55,.24,.12),c2=vec3(.72,.38,.2),c3=vec3(.83,.6,.42),c4=vec3(.42,.2,.12);
  float s=fract(b*.18);
  vec3 c=mix(c1,c2,smoothstep(.1,.3,s));c=mix(c,c3,smoothstep(.45,.55,s)*.8);c=mix(c,c4,smoothstep(.75,.95,s));
  c*=.82+.36*sn3(w*vec3(.6,2.4,.6));
  c*=.85+.3*sn3(w*1.7);
  vec3 sand=vec3(.78,.52,.32)*(.85+.25*sn3(w*.4));
  #ifdef LYRA
    c=c.bgr*vec3(.85,.94,1.08);
    sand=mix(vec3(.015,.16,.44),vec3(.07,.62,.86),sn3(w*.18));
    sand=mix(vec3(.74,.82,.59),sand,smoothstep(.4,2.4,w.y));
  #else
    float ripple=sin(w.z*5.+sn3(w*.24)*9.+w.x*.7);
    sand*=.91+.09*ripple*(1.-smoothstep(40.,115.,length(w)));
    c*=.77+.23*smoothstep(-3.,12.,w.y);
  #endif
  #ifdef LYRA
    if(sandK>0.)c=mix(vec3(.94,.83,.56),c,smoothstep(.03,1.35,w.y));
  #endif
  #ifdef VULKAR
    c=vec3(.09,.046,.069)*(.55+sn3(w*.8));sand=c*1.5;
  #elif defined(NOVA)
    vec2 grid=abs(fract(w.xz/44.+vec2(.5,.2))-.5);
    c=vec3(.04,.065,.13);sand=c+vec3(.14,.34,.65)*(1.-step(.008,min(grid.x,grid.y)));
  #elif defined(ORBITAL)
    c=c.bgr*vec3(.44,.55,.72);
  #elif defined(KRYOS)
    c=mix(vec3(.015,.16,.41),vec3(.39,.98,1.),sn3(w*vec3(.22,.03,.22)));
    sand=mix(vec3(.22,.58,.86),vec3(.85,.96,1.),sn3(w*.15));
  #elif defined(TEMPEST)
    c=mix(vec3(.065,.04,.14),vec3(.4,.55,.81),smoothstep(.72,.97,s));
  #endif
  return mix(c,sand,sandK);
}`;
function rockMaterial(opts={}){const m=new THREE.MeshStandardMaterial({roughness:.93,metalness:0,flatShading:!!opts.flatShading,vertexColors:!!opts.vc});
  m.defines[opts.arena.toUpperCase()]=1;
  m.customProgramCacheKey=()=>JSON.stringify(opts);
  if(opts.heat)m.userData.damage={value:0};
  m.onBeforeCompile=s=>{
    if(opts.heat)s.uniforms.uDamage=m.userData.damage;
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWP;varying vec3 vWN;'+(opts.heat?'attribute float heat;varying float vHeat;':''))
      .replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;vWN=normalize(mat3(modelMatrix)*objectNormal);'+(opts.heat?'vHeat=heat;':''));
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vWP;varying vec3 vWN;'+(opts.heat?'uniform float uDamage;varying float vHeat;':'')+STRATA)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );',`float fl=${opts.sand?'smoothstep(.78,.93,vWN.y)':'0.'};vec4 diffuseColor=vec4(diffuse*strata(vWP,fl),opacity);`)
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+(opts.heat?`totalEmissiveRadiance+=vec3(2.6,.75,.15)*pow(vHeat,1.6)*(.8+.4*sn3(vWP*1.3));
        if(uDamage>.18){
          float seam=abs(sn3(vWP*.038+sn3(vWP*.28)*.1)-.5);
          float crack=1.-smoothstep(.0,.018,seam);
          totalEmissiveRadiance+=vec3(2.4,.33,.06)*crack*smoothstep(.18,.88,uDamage);
        }`:''))};
  return m}

/* ------------------------------ cielo ------------------------------ */
export const SUN_DIR=V(-.55,.32,-.78).normalize();
function makeSky(arena){const u={pulse:{value:0},damage:{value:0},uTime:{value:0},uSun:{value:SUN_DIR.clone()}};
  const m=new THREE.Mesh(new THREE.SphereGeometry(2500,48,24),new THREE.ShaderMaterial({uniforms:u,side:THREE.BackSide,depthWrite:false,fog:false,
    vertexShader:`varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float uTime,pulse,damage;uniform vec3 uSun;varying vec3 vD;
    float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n2(p);p*=2.02;a*=.5;}return s;}
    void main(){vec3 d=normalize(vD);float h=d.y;float sd=max(dot(d,uSun),0.);
      vec3 zen=vec3(.13,.27,.55),hor=vec3(.86,.72,.58),low=vec3(.62,.46,.34);
      #ifdef LYRA
        zen=vec3(.003,.045,.12);hor=vec3(.19,.89,.45);low=vec3(.12,.48,.48);
      #else
        zen=vec3(.035,.18,.49);hor=vec3(1.,.68,.42);
      #endif
      vec3 col=mix(hor,zen,pow(smoothstep(-.02,.49,h),.7));
      col=mix(col,low,1.-smoothstep(-.1,0.,h));
      #ifdef LYRA
        vec2 st=d.xy*125.;
        col+=smoothstep(.967,1.,h2(floor(st)))*(1.-smoothstep(.0,.17,length(fract(st)-.5)))*smoothstep(.08,.38,h);
        // Pianeta ad anelli, proiettato sul piano tangente alla volta.
        vec3 axis=normalize(vec3(.235,.26,-1.));
        vec3 side=normalize(cross(axis,vec3(0,1,0)));
        vec2 p=vec2(dot(d,side),dot(d,cross(side,axis)))/.148;
        p=mat2(.96,-.28,.28,.96)*p;
        float r=length(p);
        col+=vec3(.25,.55,.48)*exp(-9.*abs(1.-r));
        if(r<1.){
          vec3 n=vec3(p,sqrt(1.-r*r));
          float bands=fbm(vec2(p.x*1.6,p.y*16.+n.z*2.));
          vec3 gas=mix(vec3(.44,.15,.29),vec3(1.5,.92,.51),bands);
          col=vec3(.028,.11,.21)+gas*max(0.,dot(n,normalize(vec3(-.8,.65,.25))))+vec3(.32,.68,.67)*pow(r,12.);
        }
        float ring=length(p*vec2(1.,4.8));
        if((p.y<0.||r>1.)&&ring>1.3&&ring<2.1)
          col=mix(col,vec3(1.5,1.19,.8),(.55+.16*sin(56.*ring))*smoothstep(.01,.05,abs(ring-1.83)));
      #endif
      col+=vec3(1.,.56,.23)*pow(sd,390.)*.9;
      col+=vec3(1.,.62,.3)*pow(sd,6.)*.3+vec3(1.,.85,.6)*pow(sd,64.)*.35;
      col+=vec3(1.,.95,.85)*smoothstep(.9994,.9997,sd)*2.2;
      if(h>0.){vec2 p=d.xz/(h+.12)*1.6+vec2(uTime*.004,0.);float c=fbm(p*1.3)*.7+fbm(p*4.1)*.3;c=smoothstep(.5,.85,c)*smoothstep(0.,.25,h);
        vec3 cc=mix(vec3(.95,.86,.78),vec3(1.,.75,.5),pow(sd,3.));col=mix(col,cc,c*.52);}
      ${skies}
      col+=pulse*vec3(.39,.31,.52)*exp(-5.*abs(h-.16));
      col=mix(col,vec3(.56,.13,.09),damage*.42*(1.-smoothstep(.0,.45,abs(h))));
      gl_FragColor=vec4(col,1.);}`}));
  m.material.defines[arena.toUpperCase()]=1;
  return{m,u}}

/* ------------------------------ terreno ------------------------------ */
const S=1100,N=230,ST=S/N;
// zona del giocatore (bordo della mesa, telecamera in 0,-3.5)
const SAFE={x:0,z:-3.5,r:9};
function baseH(x,z){
  // altopiano del giocatore (bordo verso la valle in -z)
  const dm=Math.hypot(x*.85,(z-9)*1.0);let h=26*(1-smooth(clamp((dm-13)/7,0,1)));
  h+=(fbm2(x*.15,z*.15,3))*1.2*(h>20?1:0);
  // fondovalle: dune basse e letto di un fiume asciutto
  let v=fbm2(x*.008,z*.008,5)*6+fbm2(x*.035,z*.035,3)*1.8;
  const rv=x-40*Math.sin(z*.009)-20;v-=4*Math.exp(-(rv*rv)/500);
  // pareti del canyon a terrazze, sempre più alte con la distanza
  const r=Math.hypot(x*1.25,z*.8+120),wall=smooth(clamp((r-250)/150,0,1));
  let w=(70+fbm2(x*.01+7,z*.01,4)*60)*wall;w=Math.floor(w/9)*9+smooth(clamp((w%9)/9*3-1.6,0,1))*9;
  return Math.max(h,v+w)}
const islands=[[-38,-63,23,9],[43,-88,28,12],[-91,-136,42,18],[6,-177,45,10],
  [112,-182,54,23],[-154,-260,75,31],[-49,-319,54,18],[77,-356,62,27]];
function islandHeight(x,z){
  if(z>-24&&Math.abs(x)<26)return baseH(x,z)-2;
  let h=-5;
  for(const [cx,cz,r,y] of islands){
    const d=Math.hypot(x-cx,(z-cz)*1.2)/r;
    h=Math.max(h,y-(y+5)*smooth(clamp((d-.58)/.57,0,1)));
  }
  return h+4*fbm2(x*.046,z*.046,3)+Math.max(0,Math.hypot(x,z)-395)*(.24+.27*fbm2(x*.02,z*.02));
}
function sea(time,lava=false){
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(S,S),new THREE.ShaderMaterial({
    uniforms:{time,impact:{value:new THREE.Vector4(0,0,-20,0)}},vertexShader:`varying vec3 w;
      void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
    fragmentShader:`varying vec3 w;uniform float time;uniform vec4 impact;
      void main(){
        vec3 d=normalize(w-cameraPosition);
        float a=sin(w.z*2.2+sin(w.x*.67+time)+time*1.6);
        float b=sin(w.z*1.43-w.x*.38-time+a*.65);
        vec3 c=mix(vec3(.003,.14,.24),vec3(.24,.91,.72),pow(1.+d.y,4.));
        float gleam=exp(-38.*pow(abs(d.x+.55),2.));
        c+=vec3(.72,1.,.86)*(.024*(a+b)+smoothstep(1.68,2.,a+b)*(.14+gleam*2.))*(1.-smoothstep(130.,310.,length(w)));
        #ifdef LAVA
          float flow=sin(w.x*.61+sin(w.z*.53+time))+cos(w.z*.7+sin(w.x*.3+time*.6)+time*.35);
          c=mix(vec3(.23,.009,.001),vec3(3.,.51,.012),smoothstep(-.8,1.9,flow+a*.23));
        #endif
        float age=time-impact.z;
        float radius=distance(w.xz,impact.xy)-age*15.;
        c+=vec3(.52,.9,1.)*exp(-abs(radius)*.95)*(1.-smoothstep(0.,2.2,age))*impact.w;
        gl_FragColor=vec4(c,1.);
      }`
  }));
  if(lava)mesh.material.defines.LAVA=1;
  mesh.rotation.x=-Math.PI/2;
  return mesh;
}
function makeTerrain(arena){
  const height=heights[arena]??(arena==='lyra'?islandHeight:baseH);
  const g=new THREE.BufferGeometry(),n1=N+1,pos=new Float32Array(n1*n1*3),hf=new Float32Array(n1*n1),col=new Float32Array(n1*n1*3).fill(1),heat=new Float32Array(n1*n1);
  for(let iz=0;iz<n1;iz++)for(let ix=0;ix<n1;ix++){const i=iz*n1+ix,x=-S/2+ix*ST,z=-S/2+iz*ST,h=height(x,z);hf[i]=h;pos[i*3]=x;pos[i*3+1]=h;pos[i*3+2]=z}
  const idx=[];for(let iz=0;iz<N;iz++)for(let ix=0;ix<N;ix++){const a=iz*n1+ix,b=a+1,c=a+n1,d=c+1;idx.push(a,c,b,b,c,d)}
  g.setIndex(idx);g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('color',new THREE.BufferAttribute(col,3));g.setAttribute('heat',new THREE.BufferAttribute(heat,1));
  g.computeVertexNormals();
  const mesh=new THREE.Mesh(g,rockMaterial({sand:true,vc:true,heat:true,arena}));mesh.receiveShadow=true;mesh.castShadow=true;
  return{mesh,g,hf,h0:hf.slice(),pos,col,heat,n1}}

/* ---------------- formazioni rocciose (pezzi distruttibili) ---------------- */
function jitterGeo(geo,a,seed){const p=geo.attributes.position;const v=new THREE.Vector3();for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const n=noise2(v.x*2.1+seed,v.z*2.1+v.y*1.3)*a;v.multiplyScalar(1+n);p.setXYZ(i,v.x,v.y,v.z)}geo.computeVertexNormals();return geo}
const PROTO=[];
for(let i=0;i<4;i++){const g=new THREE.CylinderGeometry(1,1.06,1,9,3);jitterGeo(g,.22,i*7);PROTO.push(g)}
for(let i=0;i<3;i++){const g=new THREE.BoxGeometry(1.6,1,1.6,3,2,3);jitterGeo(g,.2,i*5+30);PROTO.push(g)}
const BOULDER=[0,1,2].map(i=>jitterGeo(new THREE.DodecahedronGeometry(1,1),.28,i*11+60));
const FRAG=[0,1,2,3].map(i=>jitterGeo(new THREE.DodecahedronGeometry(1,0),.35,i*13+90));

export class World{
  constructor(real,arena='canyon'){
    this.arena=arena;this.decor=[];
    const theme=ARENAS[arena],lyra=arena==='lyra';
    this.air=arena==='orbital'||arena==='tempest';
    this.real=real;const scene=this.root=new THREE.Group();real.add(scene);this.scene=scene;
    this.sky=makeSky(arena);scene.add(this.sky.m);
    real.fog=new THREE.FogExp2(theme.fog??(lyra?0x86e7cf:0xe9ad83),.0021);
    this.hemi=new THREE.HemisphereLight(theme.ambient??(lyra?0xbaffef:0xbfd4ff),theme.ground??(lyra?0x4768ae:0x8a5a3a),1.05);scene.add(this.hemi);
    const sun=new THREE.DirectionalLight(theme.sun??(lyra?0xfff3cf:0xffd6a8),2.6);sun.position.copy(SUN_DIR).multiplyScalar(400).add(V(0,0,-150));sun.target.position.set(0,0,-150);
    sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);const sc=sun.shadow.camera;sc.left=-260;sc.right=260;sc.top=260;sc.bottom=-260;sc.near=50;sc.far=900;sun.shadow.bias=-.0006;sun.shadow.normalBias=.6;
    scene.add(sun,sun.target);this.sun=sun;
    this.T=makeTerrain(arena);this.T.mesh.visible=!this.air;scene.add(this.T.mesh);
    this.rockMat=rockMaterial({arena,flatShading:false});this.fragMat=rockMaterial({arena,flatShading:true});
    this.chunks=[];this.bodies=[];this.rubble=[];this.hot=new Map();this.heatT=0;this.dirtyN=false;this.nT=0;
    this.build();this.total=this.chunks.length;this.destroyed=0;
    this.dust=null}
  hAt(x,z){const n1=this.T.n1,fx=(x+S/2)/ST,fz=(z+S/2)/ST;if(fx<0||fz<0||fx>=N||fz>=N)return 0;const ix=fx|0,iz=fz|0,tx=fx-ix,tz=fz-iz,h=this.T.hf,i=iz*n1+ix;
    const y=lerp(lerp(h[i],h[i+1],tx),lerp(h[i+n1],h[i+n1+1],tx),tz);return this.water?Math.max(0,y):y}
  // aggiunge un pezzo di roccia; "below" = pezzo su cui poggia (per i crolli)
  chunk(geo,x,y,z,sx,sy,sz,ry,below,kind='roccia'){const m=new THREE.Mesh(geo,this.rockMat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.rotation.y=ry;m.castShadow=m.receiveShadow=true;this.scene.add(m);
    const c={m,alive:true,r:Math.max(sx,sy*.6,sz)*1.05,c:V(x,y,z),above:[],kind,vol:sx*sy*sz};if(below)below.above.push(c);this.chunks.push(c);return c}
  pillar(x,z,h,r,kind){const g0=this.hAt(x,z)-1;let y=g0,prev=null,i=0;const L=Math.max(2,Math.round(h/7));const lh=h/L;
    for(;i<L;i++){const t=i/L,rr=r*(1-t*.35)*rand(.85,1.1),sh=lh*rand(.95,1.08);const geo=PROTO[(Math.random()*4)|0];
      prev=this.chunk(geo,x+rand(-.4,.4)*r*.15,y+sh/2,z+rand(-.4,.4)*r*.15,rr,sh,rr*rand(.85,1.15),rand(0,6),prev,kind);y+=sh}
    // cappello più largo (roccia dura in cima, tipico delle guglie)
    if(Math.random()<.7){this.chunk(PROTO[4+((Math.random()*3)|0)],x,y+lh*.25,z,r*rand(.75,1),lh*.5,r*rand(.75,1),rand(0,6),prev,kind)}}
  butte(x,z,h,R){const cols=[[0,0]];for(let i=0;i<6;i++){const a=i/6*Math.PI*2+.3;cols.push([Math.cos(a)*R*.62,Math.sin(a)*R*.62])}
    for(const [dx,dz] of cols)this.pillar(x+dx,z+dz,h*rand(.85,1.05),R*.42,'altopiano')}
  arch(x,z,ry){const sp=26,leg=24;const c=Math.cos(ry),s=Math.sin(ry);const legs=[];for(const k of[-1,1]){const lx=x+c*k*sp/2,lz=z-s*k*sp/2;const g0=this.hAt(lx,lz)-1;let prev=null,y=g0;
      for(let i=0;i<4;i++){const sh=leg/4;prev=this.chunk(PROTO[(Math.random()*4)|0],lx,y+sh/2,lz,5.2-i*.4,sh,4.6-i*.3,rand(0,6),prev,'arco');y+=sh}legs.push([prev,y])}
    const top=Math.max(legs[0][1],legs[1][1]);let prev=legs[0][0];
    for(let i=1;i<6;i++){const t=i/6,px=x+c*(t-.5)*sp,pz=z-s*(t-.5)*sp,py=top+Math.sin(t*Math.PI)*4;const ch=this.chunk(PROTO[4+((Math.random()*3)|0)],px,py,pz,4,4.2,3.6,-ry+rand(-.2,.2),prev,'arco');legs[1][0].above.push(ch);prev=ch}}
  ruins(x,z){// villaggio in rovina: torri tonde e muri a blocchi
    const tw=[[0,0],[22,-8],[-18,-14],[10,-30],[-30,8],[34,14]];
    for(const [dx,dz] of tw){const tx=x+dx,tz=z+dz,g0=this.hAt(tx,tz)-.6;let prev=null,y=g0;const L=3+((Math.random()*2)|0);
      for(let i=0;i<L;i++){const sh=3.4;prev=this.chunk(PROTO[(Math.random()*4)|0],tx,y+sh/2,tz,2.8,sh,2.8,rand(0,6),prev,'rovine');y+=sh}}
    for(let w=0;w<5;w++){const a=rand(0,6),cx=x+rand(-26,26),cz=z+rand(-26,16);let prev=null;for(let i=0;i<5;i++){const bx=cx+Math.cos(a)*i*3.2,bz=cz+Math.sin(a)*i*3.2,g0=this.hAt(bx,bz);
      const hh=rand(1.6,3.6);this.chunk(PROTO[4+((Math.random()*3)|0)],bx,g0+hh/2-.2,bz,1.9,hh,1.1,-a,prev,'rovine')}}}
  buildLyra(){
    this.water=sea(this.sky.u.uTime);
    this.scene.add(this.water);
    this.bark=new THREE.MeshStandardMaterial({color:0xffdbab});
    this.leaves=new THREE.MeshStandardMaterial({color:0x16c6ab,flatShading:true});
    this.tips=new THREE.MeshStandardMaterial({color:0x9fe450,flatShading:true});
    for(const [x,z,r] of islands){
      this.pillar(x-r*.28,z-r*.18,r*1.14,r*.21,'basalto');
      for(const [dx,dz,k] of [[.23,.12,1],[.48,-.17,.65],[-.32,.37,.54]]){
        const tx=x+dx*r,tz=z+dz*r,y=this.hAt(tx,tz),h=(9+r*.24)*k;
        const trunk=this.chunk(PROTO[0],tx,y+h*.48,tz,h*.064,h*1.1,h*.064,0,null,'tronco');
        trunk.m.material=this.bark;
        const crown=this.chunk(BOULDER[0],tx,y+h,tz,h*.41,h*.32,h*.41,0,trunk,'chioma');
        crown.m.material=this.leaves;
        const tip=this.chunk(BOULDER[2],tx-h*.07,y+h*1.2,tz,h*.32,h*.19,h*.32,1,crown,'chioma');
        tip.m.material=this.tips;
      }
    }
    this.arch(9,-193,.08);
    this.butte(-124,-423,73,43);
    this.butte(182,-405,93,42);
  }
  build(){
    if(this.arena==='lyra')return this.buildLyra();
    if(this.arena==='vulkar'){
      this.water=sea(this.sky.u.uTime,true);
      this.scene.add(this.water);
    }
    if(this.arena!=='canyon')return buildArena(this,BOULDER);
    const P=[[-60,-95,48,7],[55,-120,62,8],[-120,-170,40,9],[105,-200,70,9],[-25,-240,55,7.5],[150,-110,36,6],[-160,-90,44,7],[20,-170,30,5],[-80,-300,58,9],[70,-280,46,8],[-200,-230,52,8],[190,-260,60,9]];
    for(const [x,z,h,r] of P)this.pillar(x,z,h,r,'guglia');
    this.butte(-95,-380,46,26);this.butte(150,-360,52,24);
    this.arch(10,-330,.15);
    this.ruins(-30,-140);
    for(let i=0;i<46;i++){const a=rand(-1.25,1.25),d=rand(45,330),x=Math.sin(a)*d,z=-Math.cos(a)*d,r=rand(1.2,3.6);this.chunk(BOULDER[i%3],x,this.hAt(x,z)+r*.45,z,r*rand(.9,1.3),r*rand(.6,.9),r,rand(0,6),null,'masso')}}

  /* ---- distruzione ---- */
  // cratere: abbassa il terreno, alza un bordo, annerisce e lascia roccia fusa che si raffredda
  crater(x,z,r,depth,heat=1){
    if(this.air)return;
    if(this.water&&this.hAt(x,z)<1){
      this.water.material.uniforms.impact.value.set(x,z,this.sky.u.uTime.value,Math.min(2,r*.18));
      this.splash?.(V(x,.3,z),r);
    }
    const T=this.T,n1=T.n1,ix0=Math.max(0,Math.floor((x-r*1.4+S/2)/ST)),ix1=Math.min(N,Math.ceil((x+r*1.4+S/2)/ST)),iz0=Math.max(0,Math.floor((z-r*1.4+S/2)/ST)),iz1=Math.min(N,Math.ceil((z+r*1.4+S/2)/ST));
    for(let iz=iz0;iz<=iz1;iz++)for(let ix=ix0;ix<=ix1;ix++){const i=iz*n1+ix,vx=-S/2+ix*ST,vz=-S/2+iz*ST,d=Math.hypot(vx-x,vz-z)/r;if(d>1.4)continue;
      let dh=0;if(d<1)dh=-depth*(1-d*d)*(.85+.3*noise2(vx*.3,vz*.3));else dh=depth*.22*Math.sin((d-1)/.4*Math.PI);
      // vicino al giocatore il terreno non cambia (niente muri davanti alla telecamera);
      // i bordi non si accumulano: al massimo 0,6 m sopra il terreno originale
      const ds=Math.hypot(vx-SAFE.x,vz-SAFE.z);if(ds<SAFE.r)continue;if(ds<SAFE.r+10)dh*=(ds-SAFE.r)/10;
      T.hf[i]=dh>0?Math.max(T.hf[i],Math.min(T.hf[i]+dh,T.h0[i]+.6)):Math.max(-25,T.hf[i]+dh);T.pos[i*3+1]=T.hf[i];
      const sc=d<1.15?clamp(1.2-d,0,1)*.8:0;if(sc>0){for(let k=0;k<3;k++)T.col[i*3+k]=Math.max(.12,T.col[i*3+k]*(1-sc*.55))}
      if(d<.75&&heat>0){const hv=Math.min(1,(T.heat[i]||0)+heat*(1-d/.75));T.heat[i]=hv;this.hot.set(i,hv)}}
    T.g.attributes.position.needsUpdate=true;T.g.attributes.color.needsUpdate=true;T.g.attributes.heat.needsUpdate=true;this.dirtyN=true;
    // i massi e le basi dentro il cratere perdono l'appoggio
    for(const c of this.chunks)if(c.alive&&Math.hypot(c.c.x-x,c.c.z-z)<r*.8&&c.c.y-c.r<this.hAt(c.c.x,c.c.z)+depth&&(c.kind==='masso'))this.breakChunk(c,V(x,this.hAt(x,z),z),8)}
  // distrugge i pezzi dentro una sfera; restituisce quanti
  blast(p,r,power=1){
    if(this.arena==='lyra')this.gust={x:p.x,z:p.z,r:r*3,t:0};
    let n=0;for(const c of this.chunks){if(!c.alive)continue;const d=c.c.distanceTo(p);if(d<r+c.r*.6){if(d>r*.7&&c.vol>350&&Math.random()<.5)continue;this.breakChunk(c,p,power*(1-d/(r+c.r))*30+6);n++}}
    // anche i detriti vicini vengono scagliati
    for(const b of this.rubble){const d=b.m.position.distanceTo(p);if(d<r*1.6){b.static=false;b.v.copy(b.m.position).sub(p).normalize().multiplyScalar((1-d/(r*1.6))*power*18+3);b.v.y+=power*6;b.av.set(rand(-6,6),rand(-6,6),rand(-6,6));this.bodies.push(b)}}
    this.rubble=this.rubble.filter(b=>b.static);return n}
  // taglio netto (disco): il pezzo si sbriciola piano, ciò che sta sopra scivola via nella direzione del colpo
  cut(c,dir){if(!c.alive)return;const sl=V(dir.x,0,dir.z);if(sl.lengthSq()<1e-4)sl.set(0,0,-1);sl.normalize();this.breakChunk(c,c.c.clone().addScaledVector(sl,-2),3,sl)}
  breakChunk(c,from,speed,slide=null){if(!c.alive)return;c.alive=false;this.destroyed++;this.scene.remove(c.m);
    const dir=V().subVectors(c.c,from);if(dir.lengthSq()<.01)dir.set(0,1,0);dir.normalize();
    const nf=clamp(Math.round(c.r*1.1),3,8);for(let i=0;i<nf;i++){const s=c.r*rand(.22,.42);const m=new THREE.Mesh(FRAG[i%4],this.fragMat);m.scale.set(s*rand(.7,1.3),s*rand(.6,1),s);
      m.position.copy(c.c).add(V(rand(-1,1),rand(-1,1),rand(-1,1)).multiplyScalar(c.r*.5));m.castShadow=true;this.scene.add(m);
      const v=dir.clone().multiplyScalar(speed*rand(.4,1.1)).add(V(rand(-1,1),rand(.2,1.2),rand(-1,1)).multiplyScalar(speed*.45));
      this.bodies.push({m,v,av:V(rand(-5,5),rand(-5,5),rand(-5,5)),r:s,life:0,brk:false})}
    if(this.onDust)this.onDust(c.c,c.r);
    // ciò che stava sopra crolla
    for(const a of c.above)this.fall(a,slide)}
  fall(c,slide=null){if(!c.alive)return;c.alive=false;this.destroyed++;const b={m:c.m,v:slide?slide.clone().multiplyScalar(rand(3,5)).setY(.3):V(rand(-1.5,1.5),-.5,rand(-1.5,1.5)),av:slide?V(-slide.z,0,slide.x).multiplyScalar(rand(.5,1)):V(rand(-.5,.5),0,rand(-.5,.5)),r:c.r*.6,life:0,brk:true,chunk:c};this.bodies.push(b);
    for(const a of c.above)setTimeout(()=>this.fall(a,slide),40)}
  // raggio contro terreno e rocce
  ray(o,d,max){let best=null;const tc=V();
    for(const c of this.chunks){if(!c.alive)continue;tc.subVectors(c.c,o);const t=tc.dot(d);if(t<0||t>max)continue;const dd=tc.lengthSq()-t*t,rr=c.r*c.r*.7;if(dd<rr){const th=t-Math.sqrt(rr-dd);if(!best||th<best.t)best={t:Math.max(0,th),chunk:c}}}
    if(this.air)return best?{...best,p:o.clone().addScaledVector(d,best.t),hit:true}:{t:max,p:o.clone().addScaledVector(d,max),hit:false};
    const lim=best?best.t:max;let t=0,step=1.5,prevAbove=o.y-this.hAt(o.x,o.z);
    if(prevAbove>0)for(t=step;t<=lim;t+=step){const x=o.x+d.x*t,y=o.y+d.y*t,z=o.z+d.z*t,a=y-this.hAt(x,z);if(a<=0){let lo=t-step,hi=t;for(let k=0;k<6;k++){const m=(lo+hi)/2;if(o.y+d.y*m-this.hAt(o.x+d.x*m,o.z+d.z*m)>0)lo=m;else hi=m}best={t:hi,chunk:null};break}step=Math.min(6,Math.max(1.5,a*.5))}
    if(!best)return{t:max,p:o.clone().addScaledVector(d,max),hit:false};return{t:best.t,p:o.clone().addScaledVector(d,best.t),hit:true,chunk:best.chunk}}
  update(dt){this.sky.u.uTime.value+=dt;
    this.T.mesh.material.userData.damage.value=this.sky.u.damage.value=this.pct();
    this.sky.u.pulse.value=Math.max(0,this.sky.u.pulse.value-dt*1.2);
    if(this.gust){
      const g=this.gust;g.t+=dt;
      for(const c of this.chunks)if(c.alive&&c.kind==='chioma'){
        const d=Math.hypot(c.c.x-g.x,c.c.z-g.z);
        const k=Math.max(0,1-d/g.r)*Math.sin(Math.min(1,g.t)*Math.PI*2)*(1-Math.min(1,g.t));
        c.m.position.copy(c.c).addScaledVector(V(c.c.x-g.x,0,c.c.z-g.z).normalize(),k*c.r*.46);
      }
      if(g.t>=1)this.gust=null;
    }
    if(this.dirtyN){this.nT-=dt;if(this.nT<=0){this.T.g.computeVertexNormals();this.dirtyN=false;this.nT=.12}}
    // la roccia fusa si raffredda
    this.heatT-=dt;if(this.heatT<=0&&this.hot.size){this.heatT=.1;const H=this.T.heat;for(const [i,v] of this.hot){const nv=v-.1*.09;if(nv<=0){H[i]=0;this.hot.delete(i)}else{H[i]=nv;this.hot.set(i,nv)}}this.T.g.attributes.heat.needsUpdate=true}
    // corpi in caduta
    for(let i=this.bodies.length-1;i>=0;i--){const b=this.bodies[i],m=b.m;b.life+=dt;b.v.y-=9.8*dt;m.position.addScaledVector(b.v,dt);m.rotation.x+=b.av.x*dt;m.rotation.y+=b.av.y*dt;m.rotation.z+=b.av.z*dt;
      const gh=this.hAt(m.position.x,m.position.z);
      if(this.air&&m.position.y<gh){this.scene.remove(m);this.bodies.splice(i,1);continue}
      if(m.position.y-b.r*.5<gh){const sp=b.v.length();
        if(b.brk&&sp>5){this.scene.remove(m);this.bodies.splice(i,1);const c=b.chunk;c.c.copy(m.position);c.alive=true;this.destroyed--;this.breakChunk(c,V(m.position.x,gh-3,m.position.z),sp*.35);if(this.onImpact)this.onImpact(m.position,c.r);continue}
        m.position.y=gh+b.r*.5;b.v.y=Math.abs(b.v.y)*.3;b.v.x*=.55;b.v.z*=.55;b.av.multiplyScalar(.6);
        if(b.v.length()<1.2||b.life>8){this.bodies.splice(i,1);b.static=true;this.rubble.push(b);if(this.rubble.length>420){const o=this.rubble.shift();this.scene.remove(o.m)}}}
      else if(b.life>14){this.scene.remove(m);this.bodies.splice(i,1)}}}
  pct(){return this.total?this.destroyed/this.total:0}
  dispose(){this.real.remove(this.root);this.T.g.dispose();this.sun.shadow.dispose();
    this.sky.m.geometry.dispose();
    this.water?.geometry.dispose();
    for(const m of [...this.decor,this.sky.m.material,this.T.mesh.material,this.rockMat,this.fragMat,
      this.water?.material,this.bark,this.leaves,this.tips])m?.dispose()}}

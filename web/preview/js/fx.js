// Effetti: esplosioni (palla di fuoco, fumo, onda d'urto, polvere, luce), onde di energia, colpi, fulmini
import * as THREE from 'three';
import {clamp,lerp,rand,V,dotTex,smokeTex,ringTex} from './util.js';

const NOISE=`
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb3(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n3(p);p*=2.07;a*=.5;}return s;}`;

/* ---------------- particelle (fumo, polvere, fiamme, scintille) ---------------- */
class Cloud{
  constructor(scene,n,additive,texture){this.n=n;this.i=0;
    this.p=new Float32Array(n*3).fill(0);this.c=new Float32Array(n*3);this.s=new Float32Array(n);this.a=new Float32Array(n);this.r=new Float32Array(n);
    this.v=new Float32Array(n*3);this.life=new Float32Array(n);this.max=new Float32Array(n).fill(1);this.grow=new Float32Array(n);this.a0=new Float32Array(n);this.drag=new Float32Array(n);this.g=new Float32Array(n);this.c0=new Float32Array(n*3);this.cool=new Float32Array(n);
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(this.p,3));geo.setAttribute('color',new THREE.BufferAttribute(this.c,3));
    geo.setAttribute('size',new THREE.BufferAttribute(this.s,1));geo.setAttribute('alpha',new THREE.BufferAttribute(this.a,1));geo.setAttribute('rot',new THREE.BufferAttribute(this.r,1));this.geo=geo;
    const mat=new THREE.ShaderMaterial({uniforms:{map:{value:texture},uScale:{value:600},fogColor:{value:new THREE.Color()},fogDensity:{value:0}},transparent:true,depthWrite:false,fog:true,
      blending:additive?THREE.AdditiveBlending:THREE.NormalBlending,
      vertexShader:`attribute float size,alpha,rot;attribute vec3 color;varying vec3 vC;varying float vA,vR,vFd;uniform float uScale;
        void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=min(900.,size*uScale/max(.1,-mv.z));vC=color;vA=alpha;vR=rot;vFd=-mv.z;}`,
      fragmentShader:`uniform sampler2D map;uniform vec3 fogColor;uniform float fogDensity;varying vec3 vC;varying float vA,vR,vFd;
        void main(){vec2 c=gl_PointCoord-.5;float cs=cos(vR),sn=sin(vR);c=mat2(cs,-sn,sn,cs)*c+.5;vec4 t=texture2D(map,c);
          float f=1.-exp(-fogDensity*fogDensity*vFd*vFd);vec3 col=mix(vC*t.rgb,fogColor,${additive?'0.':'f'});
          gl_FragColor=vec4(col${additive?'*(1.-f)':''},t.a*vA);}`});
    this.mat=mat;this.pts=new THREE.Points(geo,mat);this.pts.frustumCulled=false;this.pts.renderOrder=additive?6:5;scene.add(this.pts)}
  emit(pos,vel,size,grow,life,alpha,col,o={}){const i=this.i;this.i=(this.i+1)%this.n;
    this.p[i*3]=pos.x;this.p[i*3+1]=pos.y;this.p[i*3+2]=pos.z;this.v[i*3]=vel.x;this.v[i*3+1]=vel.y;this.v[i*3+2]=vel.z;
    this.s[i]=size;this.grow[i]=grow;this.life[i]=this.max[i]=life;this.a0[i]=alpha;this.r[i]=rand(0,6.3);this.drag[i]=o.drag??1.2;this.g[i]=o.g??0;this.cool[i]=o.cool||0;
    this.c0[i*3]=col.r;this.c0[i*3+1]=col.g;this.c0[i*3+2]=col.b}
  update(dt,scene){if(scene.fog){this.mat.uniforms.fogColor.value.copy(scene.fog.color);this.mat.uniforms.fogDensity.value=scene.fog.density}
    for(let i=0;i<this.n;i++){if(this.life[i]<=0){this.a[i]=0;continue}this.life[i]-=dt;const k=i*3,dr=Math.exp(-dt*this.drag[i]);
      this.v[k]*=dr;this.v[k+1]=this.v[k+1]*dr-this.g[i]*dt;this.v[k+2]*=dr;this.p[k]+=this.v[k]*dt;this.p[k+1]+=this.v[k+1]*dt;this.p[k+2]+=this.v[k+2]*dt;
      const t=1-this.life[i]/this.max[i];this.s[i]+=this.grow[i]*dt*(1-t*.6);this.r[i]+=dt*.15;
      this.a[i]=this.a0[i]*Math.min(1,t*12)*(1-t)*(1-t*.3);
      // fumo che nasce rovente e si raffredda
      const cl=this.cool[i]?Math.max(0,1-t/this.cool[i]):0;this.c[k]=this.c0[k]+cl*2.4;this.c[k+1]=this.c0[k+1]+cl*.9;this.c[k+2]=this.c0[k+2]+cl*.2}
    for(const n of ['position','color','size','alpha','rot'])this.geo.attributes[n].needsUpdate=true}}

/* ---------------- palla di fuoco ---------------- */
const fbGeo=new THREE.IcosahedronGeometry(1,5);
function fireballMat(){return new THREE.ShaderMaterial({uniforms:{uAge:{value:0},uSeed:{value:rand(0,50)},uI:{value:1}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
  vertexShader:NOISE+`uniform float uAge,uSeed;varying float vN;varying vec3 vNorm,vView;
    void main(){vec3 p=position;float n=fb3(p*2.2+vec3(uSeed,uSeed*.7,uAge*3.));vN=n;p*=1.+(n-.5)*.55;vec4 mv=modelViewMatrix*vec4(p,1.);vNorm=normalMatrix*normal;vView=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
  fragmentShader:`uniform float uAge,uI;varying float vN;varying vec3 vNorm,vView;
    void main(){float fr=abs(dot(normalize(vNorm),normalize(vView)));float heat=clamp(fr*1.25-uAge*1.25+vN*.6-.15,0.,1.);
      vec3 c=mix(vec3(.6,.08,.01),vec3(2.4,.9,.2),smoothstep(.1,.55,heat));c=mix(c,vec3(4.,3.3,2.4),smoothstep(.62,.95,heat));
      float a=clamp((1.-uAge*1.1)*(.35+fr*.9)*(.5+vN),0.,1.);gl_FragColor=vec4(c*a*uI,a);}`})}

/* ---------------- onda di energia (cilindro con nucleo bianco) ---------------- */
const beamGeo=new THREE.CylinderGeometry(1,1,1,28,24,true);beamGeo.rotateX(-Math.PI/2);beamGeo.translate(0,0,-.5); // da 0 a -1 lungo z
// core: anima bianca · glow: luce del colore scelto · haze: velo colorato NON additivo, che resta visibile anche contro il cielo
function beamMat(core,haze=false){return new THREE.ShaderMaterial({uniforms:{uT:{value:0},uC:{value:new THREE.Color()},uL:{value:10},uI:{value:1}},transparent:true,depthWrite:false,blending:haze?THREE.NormalBlending:THREE.AdditiveBlending,side:THREE.DoubleSide,
  vertexShader:NOISE+`uniform float uT,uL;varying vec2 vUv;varying vec3 vNorm,vView,vAx;
    void main(){vUv=uv;vAx=normalize((modelViewMatrix*vec4(0.,0.,1.,0.)).xyz);vec3 p=position;float w=1.+(n3(vec3(uv.x*6.,uv.y*uL*.15-uT*14.,0.))-.5)*${core?'.12':'.35'};p.xy*=w;
      p.xy*=smoothstep(0.,.03,-p.z)*.6+.4;vec4 mv=modelViewMatrix*vec4(p,1.);vNorm=normalMatrix*normal;vView=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
  fragmentShader:NOISE+`uniform float uT,uL,uI;uniform vec3 uC;varying vec2 vUv;varying vec3 vNorm,vView,vAx;
    void main(){vec3 vv=normalize(vView);float side=1.-abs(dot(vAx,vv));
      // vista di lato: bordi sfumati (fresnel); vista lungo l'asse (prima persona): tubo pieno
      float fr=mix(1.,max(abs(dot(normalize(vNorm),vv)),.001),side);
      float n=fb3(vec3(vUv.x*7.,vUv.y*uL*.12-uT*24.,uT*2.));
      ${core?`vec3 c=mix(uC*1.1,vec3(1.35,1.37,1.4),smoothstep(.45,.9,fr)*.9);float a=pow(fr,1.2)*(.55+.35*n);`
            :haze?`vec3 c=pow(uC,vec3(1.3))*.9;float a=pow(fr,1.3)*(.5+.5*n)*mix(.6,1.,side);`
            :`vec3 c=pow(uC,vec3(1.7))*(.8+n*.9);float a=pow(fr,2.2)*(.25+.8*n)*mix(.3,1.,side);`}
      a*=uI;gl_FragColor=${haze?'vec4(c,a)':'vec4(c*a,a)'};}`})}
export class Beam{
  constructor(scene,color){this.g=new THREE.Group();this.color=new THREE.Color(color);
    this.core=new THREE.Mesh(beamGeo,beamMat(true));this.glow=new THREE.Mesh(beamGeo,beamMat(false));this.haze=new THREE.Mesh(beamGeo,beamMat(false,true));
    for(const m of [this.core,this.glow,this.haze]){m.material.uniforms.uC.value.copy(this.color);m.frustumCulled=false;this.g.add(m)}
    this.haze.material.uniforms.uI.value=.7;this.haze.renderOrder=-1;
    this.head=new THREE.Mesh(fbGeo,fireballMat());this.head.material.uniforms.uI.value=.9;
    this.headGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:dotTex,color:this.color.clone().multiplyScalar(1.8),blending:THREE.AdditiveBlending,transparent:true,depthWrite:false}));
    this.muzzle=new THREE.Sprite(new THREE.SpriteMaterial({map:dotTex,color:new THREE.Color(1.3,1.3,1.3),blending:THREE.AdditiveBlending,transparent:true,depthWrite:false}));
    this.light=new THREE.PointLight(color,0,160,1.2);this.hl=new THREE.PointLight(color,0,120,1.2);
    scene.add(this.g,this.head,this.headGlow,this.muzzle,this.light,this.hl);this.visible(false);this.t=0}
  setColor(c){this.color.set(c);for(const m of [this.core,this.glow,this.haze])m.material.uniforms.uC.value.copy(this.color);this.headGlow.material.color.copy(this.color).multiplyScalar(1.8);this.light.color.copy(this.color);this.hl.color.copy(this.color)}
  visible(v){for(const o of [this.g,this.head,this.headGlow,this.muzzle])o.visible=v;if(!v){this.light.intensity=0;this.hl.intensity=0}}
  set(o,d,len,r,dt,impact=true){this.t+=dt;this.visible(true);this.g.position.copy(o);this.g.quaternion.setFromUnitVectors(V(0,0,-1),d);
    const fl=1+Math.sin(this.t*47)*.05+Math.random()*.05;
    this.core.scale.set(r*.42*fl,r*.42*fl,len);this.glow.scale.set(r*fl,r*fl,len);this.haze.scale.set(r*1.9,r*1.9,len);
    for(const m of [this.core,this.glow,this.haze]){m.material.uniforms.uT.value=this.t;m.material.uniforms.uL.value=len}
    const e=o.clone().addScaledVector(d,len);this.head.position.copy(e);this.head.scale.setScalar(r*(impact?2.3:1.5)*fl);this.head.material.uniforms.uAge.value=.25+Math.sin(this.t*9)*.05;this.head.material.uniforms.uSeed.value+=dt*3;
    this.headGlow.position.copy(e);this.headGlow.scale.setScalar(r*7);this.muzzle.position.copy(o);this.muzzle.scale.setScalar(r*1.3*fl);
    this.light.position.copy(o).addScaledVector(d,Math.min(len*.3,8));this.light.intensity=r*70;this.hl.position.copy(e).addScaledVector(d,-r*2);this.hl.intensity=impact?r*1200:0;return e}}

/* ---------------- fulmini (crepitio della carica) ---------------- */
export class Bolts{
  constructor(scene,n=24){this.n=n;this.pos=new Float32Array(n*8*2*3);const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(this.pos,3));
    this.mat=new THREE.LineBasicMaterial({color:new THREE.Color(2.5,3,4),transparent:true,opacity:.9,blending:THREE.AdditiveBlending,depthWrite:false});
    this.lines=new THREE.LineSegments(g,this.mat);this.lines.frustumCulled=false;this.g=g;scene.add(this.lines);this.k=0}
  clear(){this.pos.fill(0);this.g.attributes.position.needsUpdate=true}
  // archi casuali attorno a un centro
  around(c,r,count,col){if(col)this.mat.color.copy(col);this.pos.fill(0);let k=0;const P=this.pos;
    for(let j=0;j<Math.min(count,this.n);j++){let a=V(rand(-1,1),rand(-1,1),rand(-1,1)).normalize().multiplyScalar(r*rand(.4,1)).add(c);
      const b=V(rand(-1,1),rand(-1,1),rand(-1,1)).normalize().multiplyScalar(r*rand(1,2.2)).add(c);
      for(let s=1;s<=8;s++){const t=s/8,p=a.clone().lerp(b,1/(9-s)).add(V(rand(-1,1),rand(-1,1),rand(-1,1)).multiplyScalar(r*.18*(1-t*.5)));
        P[k++]=a.x;P[k++]=a.y;P[k++]=a.z;P[k++]=p.x;P[k++]=p.y;P[k++]=p.z;a=p}}
    this.g.attributes.position.needsUpdate=true}
  // saette lungo segmenti dati (da a verso b, spezzate)
  strike(pairs,col,jit){if(col)this.mat.color.copy(col);this.pos.fill(0);let k=0;const P=this.pos;
    for(const [a0,b] of pairs.slice(0,this.n)){let a=a0.clone();const L=a0.distanceTo(b);
      for(let s=1;s<=8;s++){const p=s===8?b.clone():a0.clone().lerp(b,s/8).add(V(rand(-1,1),rand(-1,1),rand(-1,1)).multiplyScalar(L*jit));
        P[k++]=a.x;P[k++]=a.y;P[k++]=a.z;P[k++]=p.x;P[k++]=p.y;P[k++]=p.z;a=p}}
    this.g.attributes.position.needsUpdate=true}}

/* ---------------- gestore degli effetti ---------------- */
export class FX{
  constructor(scene,camera){this.scene=scene;this.camera=camera;
    this.smoke=new Cloud(scene,2200,false,smokeTex);this.fire=new Cloud(scene,1400,true,smokeTex);this.spark=new Cloud(scene,1600,true,dotTex);
    this.fireballs=[];this.rings=[];this.lights=[];for(let i=0;i<5;i++){const l=new THREE.PointLight(0xffaa55,0,300,1.1);scene.add(l);this.lights.push(l)}this.li=0;
    this.ringGeo=new THREE.RingGeometry(.86,1,72);this.ringGeo.rotateX(-Math.PI/2);this.shellGeo=new THREE.IcosahedronGeometry(1,3);
    this.balls=[];this.ballGeo=new THREE.SphereGeometry(1,20,14);this.flashA=0;this.onShake=null;this.onBoom=null}
  light(p,col,int,decay=1){const l=this.lights[this.li++%this.lights.length];l.position.copy(p);l.color.set(col);l.intensity=int;l.userData.k=decay}
  // esplosione realistica: lampo, palla di fuoco, onda d'urto, fumo che sale, polvere, detriti incandescenti
  explode(p,size,o={}){const ground=o.ground??null,col=o.color||null,cam=this.camera.position,dist=p.distanceTo(cam);
    this.light(p,0xffc27a,size*size*50+300,1.6);
    const fb=new THREE.Mesh(fbGeo,fireballMat());fb.position.copy(p);fb.scale.setScalar(size*.3);this.scene.add(fb);this.fireballs.push({m:fb,t:0,dur:.55+size*.06,s:size});
    if(col){const fb2=new THREE.Mesh(fbGeo,fireballMat());fb2.material.uniforms.uI.value=.6;fb2.position.copy(p);fb2.scale.setScalar(size*.2);this.scene.add(fb2);this.fireballs.push({m:fb2,t:0,dur:.3+size*.03,s:size*.8})}
    // guscio dell'onda d'urto nell'aria
    const sh=new THREE.Mesh(this.shellGeo,new THREE.MeshBasicMaterial({color:new THREE.Color(1,.9,.8),transparent:true,opacity:.25,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.BackSide}));
    sh.position.copy(p);this.scene.add(sh);this.rings.push({m:sh,t:0,dur:.35,s:size*3.2,shell:true});
    if(ground!=null&&p.y-ground<size*1.2){const rg=new THREE.Mesh(this.ringGeo,new THREE.MeshBasicMaterial({color:new THREE.Color(1,.85,.6).multiplyScalar(1.5),transparent:true,opacity:.7,blending:THREE.AdditiveBlending,depthWrite:false}));
      rg.position.set(p.x,ground+.4,p.z);this.scene.add(rg);this.rings.push({m:rg,t:0,dur:.5+size*.03,s:size*4});
      // anello di polvere che corre sul terreno
      const nd=Math.min(60,8+size*3);for(let i=0;i<nd;i++){const a=i/nd*Math.PI*2+rand(-.1,.1),v=size*rand(2.2,3.4);
        this.smoke.emit(V(p.x+Math.cos(a)*size*.4,ground+size*.15,p.z+Math.sin(a)*size*.4),V(Math.cos(a)*v,rand(.3,1.2),Math.sin(a)*v),size*rand(.5,.8),size*.9,rand(3,6),.55,new THREE.Color(.62,.46,.34),{drag:1.6})}}
    // fiamme e fumo che sale (fungo per le esplosioni grandi)
    const nf=Math.min(90,10+size*5);for(let i=0;i<nf;i++){const d=V(rand(-1,1),rand(-.3,1),rand(-1,1)).normalize();
      this.fire.emit(p.clone().addScaledVector(d,size*rand(0,.4)),d.multiplyScalar(size*rand(1.2,3)),size*rand(.5,.9),size*.6,rand(.4,.9),.9,new THREE.Color(1,.42,.12),{drag:3})}
    const ns=Math.min(110,10+size*5);for(let i=0;i<ns;i++){const d=V(rand(-1,1),rand(0,1.4),rand(-1,1)),up=size>9&&i%3===0;
      this.smoke.emit(p.clone().addScaledVector(d,size*.35),up?V(rand(-.5,.5),size*rand(.9,1.4),rand(-.5,.5)):d.multiplyScalar(size*rand(.6,1.5)),size*rand(.6,1),size*rand(.25,.5),rand(5,11)+size*.25,rand(.55,.8),new THREE.Color().setHSL(.07,.12,rand(.1,.22)),{drag:up?.35:1.1,cool:.12})}
    const nk=Math.min(140,14+size*6);for(let i=0;i<nk;i++){const d=V(rand(-1,1),rand(-.1,1.2),rand(-1,1)).normalize();
      this.spark.emit(p.clone(),d.multiplyScalar(size*rand(2,6)+5),rand(.15,.35)*Math.sqrt(size),0,rand(.8,2.2),1,new THREE.Color(2.5,1.2,.4),{drag:.4,g:9.8})}
    this.flashA=Math.max(this.flashA,clamp(size*12/(dist+8),0,.85));
    if(this.onShake)this.onShake(clamp(size*7/(dist+6),0,1.2));if(this.onBoom)this.onBoom(size,dist)}
  // onda d'urto a terra (accensione dell'aura): anello luminoso + polvere che si allarga
  shock(p,ground,size,col){const rg=new THREE.Mesh(this.ringGeo,new THREE.MeshBasicMaterial({color:new THREE.Color(col).multiplyScalar(1.6),transparent:true,opacity:.7,blending:THREE.AdditiveBlending,depthWrite:false}));
    rg.position.set(p.x,ground+.3,p.z);this.scene.add(rg);this.rings.push({m:rg,t:0,dur:.7,s:size});
    for(let i=0;i<28;i++){const a=i/28*Math.PI*2,d=V(Math.cos(a),0,Math.sin(a));this.smoke.emit(V(p.x+d.x*2,ground+.4,p.z+d.z*2),d.multiplyScalar(rand(9,14)).setY(rand(.5,1.5)),rand(1,1.8),1.5,rand(1.2,2),.45,new THREE.Color(.62,.48,.36),{drag:1.6})}}
  dust(p,r){for(let i=0;i<Math.min(14,4+r*2);i++)this.smoke.emit(p.clone().add(V(rand(-r,r),rand(-r*.5,r*.5),rand(-r,r))),V(rand(-2,2),rand(0,2),rand(-2,2)),r*rand(.8,1.4),r*.4,rand(3,6),.5,new THREE.Color(.6,.45,.33),{drag:.8})}
  // sfera di energia (colpo rapido / sfera gigante)
  ball(p,vel,r,col,o={}){const g=new THREE.Group();const core=new THREE.Mesh(this.ballGeo,new THREE.MeshBasicMaterial({color:new THREE.Color(3,3,3)}));core.scale.setScalar(r*.55);
    const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:dotTex,color:new THREE.Color(col).multiplyScalar(o.big?.45:2.2),blending:THREE.AdditiveBlending,transparent:true,depthWrite:false}));glow.scale.setScalar(r*(o.big?3:5));
    const halo=new THREE.Sprite(new THREE.SpriteMaterial({map:ringTex,color:new THREE.Color(col),transparent:true,opacity:.55,depthWrite:false}));halo.scale.setScalar(r*(o.big?2.6:3));halo.material.opacity=o.big?.95:.55;halo.renderOrder=-1;
    if(o.big)core.material.color.setRGB(.96,.97,1);
    g.add(core,glow,halo);g.position.copy(p);this.scene.add(g);const l=new THREE.PointLight(col,r*(o.big?80:400),40+r*10,1.3);g.add(l);
    const b={g,core,glow,halo,home:o.home||null,v:vel.clone(),r,col:new THREE.Color(col),alive:true,life:o.life||4,owner:o.owner||'player',dmg:o.dmg||10,boom:o.boom||r*3,big:!!o.big,prev:p.clone(),t:0};this.balls.push(b);return b}
  killBall(b){b.alive=false;this.scene.remove(b.g)}
  update(dt){this.smoke.update(dt,this.scene);this.fire.update(dt,this.scene);this.spark.update(dt,this.scene);
    for(const l of this.lights)l.intensity*=Math.exp(-dt*(l.userData.k||1)*5);
    for(let i=this.fireballs.length-1;i>=0;i--){const f=this.fireballs[i];f.t+=dt;const k=f.t/f.dur;f.m.scale.setScalar(f.s*(.35+Math.pow(k,.45)*1.1));f.m.material.uniforms.uAge.value=k;f.m.position.y+=dt*f.s*.4;
      if(k>=1){this.scene.remove(f.m);f.m.material.dispose();this.fireballs.splice(i,1)}}
    for(let i=this.rings.length-1;i>=0;i--){const r=this.rings[i];r.t+=dt;const k=r.t/r.dur;r.m.scale.setScalar(.2+r.s*Math.pow(k,.6));r.m.material.opacity=(r.shell?.25:.7)*(1-k);
      if(k>=1){this.scene.remove(r.m);r.m.material.dispose();this.rings.splice(i,1)}}
    for(const b of this.balls){if(!b.alive)continue;b.t+=dt;b.prev.copy(b.g.position);
      // la sfera gigante insegue (un po') l'avversario bersaglio
      if(b.home&&b.home.alive){const w=b.home.pos().sub(b.g.position).normalize().multiplyScalar(b.v.length());b.v.lerp(w,Math.min(1,dt*2.2))}
      b.g.position.addScaledVector(b.v,dt);b.life-=dt;const fl=1+Math.sin(b.t*40)*.08;b.glow.scale.setScalar(b.r*(b.big?3:5)*fl*Math.min(1,b.g.position.distanceTo(this.camera.position)/(b.r*6)));
      if(Math.random()<dt*40)this.spark.emit(b.g.position.clone().add(V(rand(-1,1),rand(-1,1),rand(-1,1)).multiplyScalar(b.r*.5)),V(rand(-1,1),rand(-1,1),rand(-1,1)).multiplyScalar(b.r),b.r*.9,-b.r,.3,.7,b.col.clone().multiplyScalar(1.6),{drag:2});
      if(b.life<=0)this.killBall(b)}
    this.balls=this.balls.filter(b=>b.alive);this.flashA=Math.max(0,this.flashA-dt*2.2)}}

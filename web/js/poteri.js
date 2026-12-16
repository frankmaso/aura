// Le tecniche del giocatore. Ricevono ogni fotogramma una "intenzione" (dalle mani o dal mouse):
// { pose, aim:{x,y}, events:[{t:'colpo',x,y}], dito, side, push, pump, seen }
import * as THREE from 'three';
import {clamp,lerp,rand,V,dotTex} from './util.js';
import {sfx} from './audio.js';
import {Beam,Bolts} from './fx.js';

export const TECNICHE={
  onda:{nome:'Onda Primaria',gesto:'Mani unite a coppa al fianco per caricare, poi spingile avanti a palmi aperti'},
  colpo:{nome:'Colpo Rapido',gesto:'Pugno chiuso, poi apri la mano di scatto verso lo schermo'},
  raffica:{nome:'Raffica',gesto:'Colpi rapidi alternando le due mani'},
  dito:{nome:'Raggio Perforante',gesto:'Indice teso, le altre dita chiuse: muovi il dito per tagliare'},
  sfera:{nome:'Sfera Titanica',gesto:'Due mani aperte sopra la testa, poi abbassale in avanti per lanciarla'},
  guardia:{nome:'Guardia',gesto:'Due pugni vicini davanti al viso: para i colpi nemici'},
  carica:{nome:'Concentrazione',gesto:'Due pugni lontani, ai fianchi: ricarichi l\'energia'}};

export class Player{
  constructor(scene,camera,world,fx,color){this.scene=scene;this.cam=camera;this.world=world;this.fx=fx;
    this.ki=100;this.hp=100;this.maxHp=100;this.color=new THREE.Color(color);this.infinite=false;
    this.charge=0;this.chargeT=0;this.side=false;this.mode='idle';this.beam=null;this.beamFx=new Beam(scene,color);this.fingerFx=new Beam(scene,0xd9b8ff);
    this.bolts=new Bolts(scene,26);this.sphere=null;this.sphR=0;this.lastPose='nessuna';this.poseT=0;this.hitT=0;this.fingerT=0;
    this.recent=[];this.used=new Set();this.onUse=null;this.onText=null;this.targets=()=>[];this.struggle=null;this.guardT=0;
    // mani di energia in prima persona
    const mk=s=>{const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:dotTex,color:this.color.clone().multiplyScalar(2),blending:THREE.AdditiveBlending,transparent:true,depthWrite:false,depthTest:false}));sp.scale.setScalar(s);sp.renderOrder=30;scene.add(sp);return sp};
    this.hand=[mk(.12),mk(.12)];this.orb=mk(.3);this.orbCore=mk(.1);this.orbCore.material.color.set(0xffffff).multiplyScalar(3);
    this.orbLight=new THREE.PointLight(color,0,30,1.3);scene.add(this.orbLight);
    // scudo della guardia
    this.shield=new THREE.Mesh(new THREE.SphereGeometry(1.3,32,16,0,Math.PI*2,0,Math.PI*.42),new THREE.ShaderMaterial({uniforms:{uT:{value:0},uC:{value:this.color.clone()},uI:{value:0}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
      vertexShader:`varying vec2 vUv;varying vec3 vN,vV;void main(){vUv=uv;vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
      fragmentShader:`uniform float uT,uI;uniform vec3 uC;varying vec2 vUv;varying vec3 vN,vV;
        void main(){vec2 p=vUv*vec2(26.,10.);vec2 q=vec2(p.x+mod(floor(p.y),2.)*.5,p.y);vec2 f=abs(fract(q)-.5);float hex=smoothstep(.42,.5,max(f.x,f.y));
          float fr=1.-abs(dot(normalize(vN),normalize(vV)));float a=(hex*.6+fr*fr*.8+.06)*uI*(.85+.15*sin(uT*9.+vUv.y*30.));gl_FragColor=vec4(uC*2.*a,a);}`}));
    this.shield.renderOrder=29;scene.add(this.shield);this.shield.visible=false}
  setColor(c){this.color.set(c);this.beamFx.setColor(c);for(const h of this.hand)h.material.color.copy(this.color).multiplyScalar(2);this.orb.material.color.copy(this.color).multiplyScalar(2);this.orbLight.color.copy(this.color);this.shield.material.uniforms.uC.value.copy(this.color)}
  // punto davanti alla camera, da coordinate di schermo (-1..1)
  screenPt(x,y,d,out=V()){out.set(x,y,.5).unproject(this.cam).sub(this.cam.position).normalize();return out.multiplyScalar(d).add(this.cam.position)}
  aimRay(aim){const d=V(aim.x,aim.y,.5).unproject(this.cam).sub(this.cam.position).normalize();return d}
  target(aim,max=650){const d=this.aimRay(aim),o=this.cam.position.clone();let h=this.world.ray(o,d,max),en=null;
    for(const e of this.targets()){if(!e.alive)continue;const tc=e.pos().sub(o),t=tc.dot(d);if(t<0||t>h.t)continue;const dd=Math.sqrt(Math.max(0,tc.lengthSq()-t*t));if(dd<e.r*1.15){h={t,p:o.clone().addScaledVector(d,t),hit:true,chunk:null};en=e}}
    h.enemy=en;return h}
  use(k){if(!this.used.has(k)){this.used.add(k)}if(this.onUse)this.onUse(k)}
  text(t,sub,col){if(this.onText)this.onText(t,sub,col)}
  spend(n){if(this.infinite)return true;if(this.ki<n)return false;this.ki-=n;return true}
  // colpo rapido da una mano
  blast(x,y,aim,big){this.nB=(this.nB||0)+1;const cost=big?10:5;if(!this.spend(cost)){this.text('Energia esaurita','Concentrati: due pugni ai fianchi','#9db0d6');return}
    const o=this.screenPt(x,y,1.1),h=this.target(aim),dir=h.p.clone().sub(o).normalize(),r=big?.6:.34;
    this.fx.ball(o,dir.multiplyScalar(big?95:120),r,this.color,{owner:'player',dmg:big?14:7,boom:big?5.5:3.6});sfx.blast();
    const now=this.t;this.recent.push(now);this.recent=this.recent.filter(t=>now-t<2.2);
    this.use('colpo');if(this.recent.length>=4){this.use('raffica');if(this.recent.length===4)this.text('Raffica!','',this.color.getStyle())}}
  hurt(n,from){const g=this.mode==='guard';if(g){n*=.2;sfx.guard();this.guardT=.3}else sfx.hurt();if(this.mode==='aura')n*=1.3;this.hp=Math.max(0,this.hp-n);this.hitT=.5;return g}
  update(dt,inp,canAct=true){const pose=inp.pose;this.t=(this.t||0)+dt;this.cd=Math.max(0,(this.cd||0)-dt);const now=this.t;
    if(pose!==this.lastPose){this.prevPose=this.lastPose;this.lastPose=pose;this.poseT=0}else this.poseT+=dt;
    if(!this.infinite)this.ki=Math.min(100,this.ki+dt*(this.mode==='idle'?3:0));else this.ki=100;
    const hands=inp.hands||[];
    // posizione 3D delle mani (per i colpi e la sfera di carica)
    const hp=[0,1].map(i=>{const h=hands[i];if(!h)return null;return this.screenPt((h.cx-.5)*2,(.5-h.cy)*2,1.15)});
    this.hand.forEach((s,i)=>{s.visible=!!hp[i]&&inp.seen;if(hp[i])s.position.copy(hp[i]);s.scale.setScalar(.09+(this.mode==='charge'?this.charge*.08:0))});
    if(!canAct){this.endAll(dt);return}
    for(const ev of inp.events){if(ev.t==='colpo'&&this.mode!=='beam'&&this.mode!=='sphere')this.blast((ev.x-.5)*2,(.5-ev.y)*2,inp.aim,false)}
    inp.events.length=0;
    const mid=hp[0]&&hp[1]?hp[0].clone().lerp(hp[1],.5):(hp[0]||this.screenPt(0,-.55,1.15));
    // ---- macchina a stati delle tecniche ----
    switch(this.mode){
      case'idle':case'aura':case'guard':
        if(pose==='coppa'){this.mode='charge';this.charge=0;this.chargeT=0;this.sideT=0;sfx.beep(700)}
        else if(pose==='spinta'&&this.prevPose!=='coppa'&&this.poseT<dt*1.5&&this.cd<=0){const a=inp.aim;this.blast(a.x*.3,a.y*.3-.3,a,true)}
        else if(pose==='sfera'){this.mode='sphere';this.sphR=.3;this.makeSphere();this.text(TECNICHE.sfera.nome,'Raccogli energia…','#ffd27a')}
        else if(inp.dito){this.mode='finger';this.fingerT=0}
        else if(pose==='guardia'){this.mode='guard'}
        else if(pose==='carica'){this.mode='aura';this.use('carica')}
        else this.mode='idle';
        if(this.mode==='guard'&&pose!=='guardia')this.mode='idle';if(this.mode==='aura'&&pose!=='carica')this.mode='idle';
        break;
      case'charge':{this.chargeT+=dt;const rate=(inp.side?1.45:1)*.42;if(inp.side)this.sideT+=dt;
        if(this.charge<1.25&&this.spend(dt*14*(this.charge<1?1:.5)))this.charge=Math.min(1.25,this.charge+dt*rate);
        if(pose==='spinta'){if(this.charge>.12)this.fire(inp);else this.mode='idle'}
        else if(pose!=='coppa'&&this.poseT>.45){this.mode='idle';this.charge=0;this.text('Carica dispersa','Dalla coppa passa subito alla spinta','#9db0d6')}
        break}
      case'beam':{const b=this.beam;b.t+=dt;
        const hold=pose==='spinta'||inp.mouse;if(!hold)b.miss+=dt;else b.miss=0;
        if(this.struggle){b.t=Math.min(b.t,b.dur-.3)}
        if(b.t>=b.dur||b.miss>.3)this.endBeam(true);break}
      case'sphere':{if(pose==='sfera'){if(this.sphR<6&&this.spend(dt*13))this.sphR=Math.min(6,this.sphR+dt*(1.6-this.sphR*.12))}
        else if(this.poseT>.12){if(this.sphR>=1.4)this.throwSphere(inp.aim);else{this.killSphere();this.mode='idle';this.text('Sfera troppo piccola','Tieni le mani in alto più a lungo','#9db0d6')}}
        break}
      case'finger':{this.fingerT+=dt;if(!inp.dito||!this.spend(dt*20)){this.fingerFx.visible(false);this.mode='idle';break}
        const o=this.screenPt((inp.dito.x-.5)*2,(.5-inp.dito.y)*2,1.05),h=this.target(inp.aim),d=h.p.clone().sub(o),L=d.length();d.normalize();
        this.fingerFx.set(o,d,L,.07,dt,h.hit);this.use('dito');
        if(this.fingerT>.05){this.fingerT=0;if(h.hit){this.world.crater(h.p.x,h.p.z,2.3,.9,1);if(h.chunk)this.world.breakChunk(h.chunk,h.p.clone().addScaledVector(d,-2),10);
          this.fx.spark.emit(h.p,V(rand(-4,4),rand(2,8),rand(-4,4)),.5,0,.6,1,new THREE.Color(2.5,1.4,2.5),{g:9.8,drag:.5});if(Math.random()<.4)this.fx.smoke.emit(h.p,V(0,2,0),1.5,1.5,3,.5,new THREE.Color(.25,.2,.18));
          if(h.enemy)h.enemy.hit(26*.05,h.p,d,'dito')}if(Math.random()<.3)sfx.zap()}
        break}}
    if(this.mode!=='finger')this.fingerFx.visible(false);
    // ---- grafica dello stato corrente ----
    const charging=this.mode==='charge',k=this.charge;
    this.orb.visible=this.orbCore.visible=charging;
    if(charging){const o=mid.clone().add(V(0,0,0));this.orb.position.copy(o);this.orbCore.position.copy(o);const fl=1+Math.sin(now*30)*.08;this.orb.scale.setScalar((.12+k*.38)*fl);this.orbCore.scale.setScalar((.04+k*.12)*fl);
      this.orbLight.position.copy(o);this.orbLight.intensity=20+k*140;if(k>.25&&Math.random()<.6)this.bolts.around(o,.05+k*.14,2+(k*8|0),this.color.clone().lerp(new THREE.Color(1,1,1),.5).multiplyScalar(2.5));else this.bolts.clear();
      if(Math.random()<dt*20*k)sfx.crackle();
      // particelle risucchiate verso la sfera
      if(Math.random()<dt*30*(.3+k)){const p=o.clone().add(V(rand(-1,1),rand(-1,1),rand(-1,1)).normalize().multiplyScalar(rand(.5,1.2)));this.fx.spark.emit(p,o.clone().sub(p).multiplyScalar(2.5),.05,0,.4,.8,this.color.clone().multiplyScalar(2),{drag:0})}}
    else if(this.mode!=='sphere'){this.bolts.clear();this.orbLight.intensity=this.mode==='beam'?60:0}
    sfx.setLoop(sfx.charge,charging?.05+k*.12:this.mode==='sphere'?.08+this.sphR*.02:0,.6+k*1.1);
    // guardia
    const gv=this.mode==='guard'?1:0,u=this.shield.material.uniforms;u.uI.value=lerp(u.uI.value,gv+(this.guardT>0?.8:0),1-Math.exp(-dt*12));u.uT.value+=dt;this.guardT-=dt;
    this.shield.visible=u.uI.value>.02;this.shield.position.copy(this.cam.position).add(this.aimRay({x:0,y:-.05}).multiplyScalar(.15));this.shield.quaternion.copy(this.cam.quaternion);this.shield.rotateX(-Math.PI/2);
    if(this.mode==='guard'){this.spend(dt*3);this.use('guardia')}
    // aura: ricarica e sassi che si sollevano
    if(this.mode==='aura'){this.ki=Math.min(100,this.ki+dt*30);if(Math.random()<dt*10){const a=rand(-1.4,1.4),d=rand(3,9),c=this.cam.position,x=c.x+Math.sin(a)*d,z=c.z-Math.cos(a)*d;
      this.fx.smoke.emit(V(x,this.world.hAt(x,z)+.2,z),V(rand(-.5,.5),rand(1,3),rand(-.5,.5)),.8,1,2.5,.4,new THREE.Color(.6,.45,.33),{drag:.5});
      this.fx.spark.emit(V(x,this.world.hAt(x,z)+.2,z),V(0,rand(2,5),0),.12,0,1.5,.9,this.color.clone().multiplyScalar(1.5),{drag:.2})}}
    // onda in corso
    if(this.mode==='beam')this.updBeam(dt,inp,mid);
    if(this.sphere)this.updSphere(dt);
    this.hitT-=dt}
  fire(inp){const k=this.charge,side=this.sideT>.4,push=inp.push>1.1||inp.mouse&&k>.95;
    let q=.55+k*.35+(side?.15:0)+(push?.15:0);const pw=clamp(k*(side?1.1:1)*(push?1.2:1),.15,1.5);
    this.beam={t:0,dur:.7+k*2.4,pw,miss:0,tick:0,len:0};this.mode='beam';this.charge=0;this.use('onda');
    sfx.release(pw);this.fx.onShake&&this.fx.onShake(.3+pw*.4);
    const voto=q>1.05?'Tecnica perfetta':q>.85?'Buona tecnica':'Tecnica debole';
    if(q>1.05)this.use('perfetta');
    this.text(TECNICHE.onda.nome,voto+(side?' · carica al fianco':'')+(push?' · spinta piena':''),q>1.05?'#9fe6ff':q>.85?'#bfe0ff':'#9db0d6')}
  updBeam(dt,inp,mid){const b=this.beam,pw=b.pw,r=.15+pw*.34;
    const o=this.screenPt(inp.aim.x*.25,-.55+inp.aim.y*.2,3);
    let h,d,L;
    if(this.struggle){const s=this.struggle;d=s.point.clone().sub(o);L=d.length();d.normalize();h={hit:false}}
    else{h=this.target(inp.aim);d=h.p.clone().sub(o);L=d.length();d.normalize();b.len=Math.min(L,b.len+dt*260);if(b.len<L-.5)h={hit:false,p:o.clone().addScaledVector(d,b.len)};L=b.len}
    const fade=Math.min(1,(b.dur-b.t)/.25);
    this.beamFx.set(o,d,L,r*Math.max(.3,fade),dt,!!h.hit);
        sfx.setLoop(sfx.beam,.25+pw*.2,.8+pw*.4);this.fx.onShake&&this.fx.onShake(.12+pw*.15);
    b.tick-=dt;if(h.hit&&b.tick<=0){b.tick=.09;const p=h.p;
      this.world.crater(p.x,p.z,4+pw*5,.9+pw*1.6,1);const n=this.world.blast(p,4+pw*5,pw);
      this.fx.explode(p,2.5+pw*3,{ground:this.world.hAt(p.x,p.z)});if(h.enemy)h.enemy.hit(9*pw,p,d,'onda');b.last=p.clone();b.hits=(b.hits||0)+n}
    else if(h.hit)b.last=h.p.clone()}
  endBeam(boom){const b=this.beam;this.beamFx.visible(false);sfx.setLoop(sfx.beam,0);this.mode='idle';this.cd=1;
    if(boom&&b&&b.last&&!this.struggle){const p=b.last,s=6+b.pw*11;this.fx.explode(p,s,{ground:this.world.hAt(p.x,p.z),color:this.color});this.world.crater(p.x,p.z,s*1.05,2+b.pw*5,1);this.world.blast(p,s*1.05,b.pw*1.5);
      for(const e of this.targets())if(e.alive&&e.pos().distanceTo(p)<s*1.2)e.hit(20*b.pw,p,e.pos().sub(p).normalize(),'esplosione')}
    this.beam=null}
  makeSphere(){const g=new THREE.Group();const core=new THREE.Mesh(new THREE.SphereGeometry(1,32,20),new THREE.MeshBasicMaterial({color:new THREE.Color(2.6,2.6,2.8)}));
    const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:dotTex,color:this.color.clone().multiplyScalar(2.4),blending:THREE.AdditiveBlending,transparent:true,depthWrite:false}));g.add(core,glow);
    const l=new THREE.PointLight(this.color,0,200,1.1);g.add(l);this.scene.add(g);this.sphere={g,core,glow,l}}
  updSphere(dt){const s=this.sphere,r=this.sphR,t=performance.now()/1000;if(this.mode==='sphere'){s.g.position.copy(this.cam.position).add(V(0,5+r*1.7,-7-r*1.3))}
    const fl=1+Math.sin(t*14)*.04;s.core.scale.setScalar(r*.8*fl);s.glow.scale.setScalar(r*2.8*fl);s.l.intensity=r*r*35+80;
    if(this.mode==='sphere'){this.bolts.around(s.g.position,r*.9,6+(r*3|0),new THREE.Color(2,2.4,3));
      if(Math.random()<dt*60){const p=s.g.position.clone().add(V(rand(-1,1),rand(-1,1),rand(-1,1)).normalize().multiplyScalar(r*rand(3,6)));this.fx.spark.emit(p,s.g.position.clone().sub(p).multiplyScalar(1.2),.2*r,0,.8,.8,this.color.clone().multiplyScalar(2),{drag:0})}}}
  throwSphere(aim){const s=this.sphere,r=this.sphR,h=this.target(aim),dir=h.p.clone().sub(s.g.position).normalize();this.bolts.clear();
    this.scene.remove(s.g);this.sphere=null;this.mode='idle';this.use('sfera');this.cd=1.2;
    this.fx.ball(s.g.position,dir.multiplyScalar(34),r*.9,this.color,{owner:'player',dmg:12*r,boom:r*4.6,big:true,life:9});sfx.release(1.2);this.text(TECNICHE.sfera.nome,'Lanciata!','#ffd27a')}
  killSphere(){if(this.sphere){this.scene.remove(this.sphere.g);this.sphere=null}this.bolts.clear()}
  endAll(){if(this.mode==='beam')this.endBeam(false);this.killSphere();this.fingerFx.visible(false);this.mode='idle';this.charge=0;this.orb.visible=this.orbCore.visible=false;this.orbLight.intensity=0;sfx.setLoop(sfx.charge,0);sfx.setLoop(sfx.beam,0)}
  reset(){this.endAll();this.ki=100;this.hp=this.maxHp;this.used=new Set();this.recent=[];this.struggle=null}}

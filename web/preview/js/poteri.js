// Le tecniche del giocatore. Ricevono ogni fotogramma una "intenzione" (dalle mani o dal mouse):
// { pose, aim:{x,y}, events:[{t:'colpo'|'lancio'|'schianto',...}], disco, push, pump, seen, hands }
import * as THREE from 'three';
import {clamp,lerp,rand,V,dotTex,ringTex} from './util.js';
import {sfx} from './audio.js';
import {Beam,Bolts} from './fx.js';

export const TECNICHE={
  onda:{nome:'Onda Primaria',gesto:'Mani a coppa molto vicine, quasi a toccarsi, davanti a te: carichi. Poi aprile e spingile avanti'},
  colpo:{nome:'Colpo Rapido',gesto:'Chiudi il pugno: nella mano si accende il colpo. Apri la mano: parte'},
  raffica:{nome:'Raffica',gesto:'Colpi rapidi alternando le due mani: sinistra, destra, sinistra, destra'},
  disco:{nome:'Disco Tagliente',gesto:'Pugno con l\'indice verso l\'alto: sopra il dito si forma il disco. Spingi la mano avanti per lanciarlo'},
  sfera:{nome:'Sfera Titanica',gesto:'Mani aperte sopra la testa, ben distanziate: la sfera cresce. Abbassale fino al petto e si schianta sul bersaglio'},
  guardia:{nome:'Guardia',gesto:'Due pugni vicini davanti al viso: para i colpi nemici'},
  carica:{nome:'Aura!',gesto:'Due pugni lontani, ai fianchi: sprigioni l\'aura del tuo colore e ricarichi l\'energia'}};

const FORMS=[
  {name:'Base',power:1},
  {name:'Risveglio',power:1.5,color:'#ffbb19'},
  {name:'Ascensione',power:2,color:'#24dcff'},
  {name:'Overdrive',power:3,color:'#bc4aff'}
];
const GAIN={colpo:7,raffica:6,onda:22,perfetta:8,sfera:28,disco:16};

export class Player{
  constructor(scene,camera,world,fx,color){this.scene=scene;this.cam=camera;this.world=world;this.fx=fx;
    this.shards=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
      new THREE.MeshStandardMaterial({color:0x54444c,flatShading:true}),20);
    this.shards.visible=false;this.shards.frustumCulled=false;scene.add(this.shards);
    this.shardPose=new THREE.Object3D();
    this.ki=100;this.hp=100;this.maxHp=100;this.color=new THREE.Color(color);this.level=0;this.potential=0;this.hold=0;this.infinite=false;
    this.charge=0;this.chargeT=0;this.side=false;this.mode='idle';this.beam=null;this.beamFx=new Beam(scene,color);this.held=null;this.discs=[];this.armedW=[false,false];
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
    this.shield.renderOrder=29;scene.add(this.shield);this.shield.visible=false;
    // cerchio sul terreno: dove cadrà la Sfera Titanica
    this.mark=new THREE.Mesh(new THREE.RingGeometry(.82,1,64).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:this.color,transparent:true,opacity:.75,depthTest:false,depthWrite:false,side:THREE.DoubleSide}));
    this.mark.renderOrder=20;this.mark.visible=false;scene.add(this.mark);
    // aura in primo piano: fasci di luce che scorrono verso l'alto e saette (agganciati alla telecamera)
    this.auraK=0;this.auraG=new THREE.Group();this.auraG.renderOrder=32;scene.add(this.auraG);this.auraBolts=new Bolts(scene,6);this.auraBolts.lines.material.depthTest=false;this.auraBolts.lines.renderOrder=33;
    // fiamme dell'aura in stile anime, disegnate sullo schermo: strati netti (alone, colore, anima bianca)
    // che salgono dai bordi e dal basso lasciando libero il centro
    this.auraQ=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:{uT:{value:0},uC:{value:this.color},uI:{value:0},uAsp:{value:1.7},uP:{value:0}},transparent:true,depthWrite:false,depthTest:false,
      vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:`uniform float uT,uI,uAsp,uP;uniform vec3 uC;varying vec2 vUv;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y);}
        float fb(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n(p);p=p*2.03+7.1;a*=.5;}return v;}
        void main(){vec2 uv=vUv;float cx=abs(uv.x-.5)*2.;
          float m=pow(cx,2.4)*1.05+pow(1.-uv.y,3.2)*.95;m*=.8+.35*uP;
          vec2 q=vec2(uv.x*uAsp*6.5,uv.y*1.1-uT*2.8);
          float f=fb(q+vec2(fb(q*.6+vec2(0.,uT*.7))*1.4,0.));
          float sp=(fb(vec2(uv.x*uAsp*13.,uv.y*.7-uT*4.5))-.5)*.5;
          float v=m+(f-.5)*1.25+sp-.55;
          float o=smoothstep(0.,.03,v),c1=smoothstep(.17,.2,v),c2=smoothstep(.42,.45,v);
          vec3 sat=pow(uC,vec3(1.35));vec3 col=mix(sat*.75,sat*1.25+uC*.15,c1);col=mix(col,mix(vec3(1.15),uC,.25),c2);
          float a=(o*.42+c1*.25+c2*.15)*uI;gl_FragColor=vec4(col,a);}`}));
    this.auraQ.frustumCulled=false;this.auraQ.renderOrder=34;this.auraQ.visible=false;scene.add(this.auraQ);
    const sg=new THREE.PlaneGeometry(1,1);this.streaks=[];
    for(let i=0;i<46;i++){const m=new THREE.Mesh(sg,new THREE.ShaderMaterial({uniforms:{uC:{value:this.color},uI:{value:0}},transparent:true,depthWrite:false,depthTest:false,blending:THREE.AdditiveBlending,
        vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`uniform vec3 uC;uniform float uI;varying vec2 vUv;void main(){float x=1.-pow(abs(vUv.x*2.-1.),1.6),y=pow(vUv.y,1.4)*smoothstep(1.,.86,vUv.y);
          float a=x*y*uI;vec3 c=mix(uC*2.2,vec3(2.),pow(x,5.)*pow(vUv.y,2.5)*.85);gl_FragColor=vec4(c*a,a);}`}));
      m.frustumCulled=false;m.renderOrder=32;this.auraG.add(m);const st={m,sp:0,len:0,w:0};this.spawnStreak(st,true);this.streaks.push(st)}}
  spawnStreak(st,any){const sx=Math.random()<.5?-1:1,edge=Math.random()<.75;const x=edge?sx*rand(.55,1.65):rand(-.55,.55);
    st.len=rand(.45,1.3);st.w=rand(.025,.07)*(edge?1:.6);st.sp=rand(2.4,5.5);st.m.position.set(x,any?rand(-1.6,.8):rand(-1.9,-1.3),rand(-2.2,-1.3));st.m.scale.set(st.w,st.len,1);st.m.userData.a=rand(.5,1)*(edge?1:.6)}
  updAura(dt){const on=this.mode==='aura';this.auraK=clamp(this.auraK+(on?dt*4:-dt*3),this.level*.045,1);const k=this.auraK;this.auraG.visible=k>0;this.auraQ.visible=k>0;
    sfx.setLoop(sfx.aura,on?k*.09:0,1+Math.sin(this.t*3)*.08);
    if(!k){this.auraBolts.clear();return}
    // battito: l'aura si gonfia a ondate, con un soffio a ogni colpo
    const ph=(this.t*1.7)%1,pulse=Math.pow(1-ph,3);if(on&&ph<(this.lastPh??1))sfx.whoosh(.8);this.lastPh=ph;
    const U=this.auraQ.material.uniforms;U.uT.value+=dt;U.uI.value=k*(.85+.15*Math.sin(this.t*31));U.uP.value=pulse;U.uAsp.value=innerWidth/innerHeight;
    this.auraG.position.copy(this.cam.position);this.auraG.quaternion.copy(this.cam.quaternion);const fl=.8+Math.sin(this.t*23)*.2;
    for(const st of this.streaks){const m=st.m;m.position.y+=st.sp*dt*(1+pulse*.8);m.position.x*=1+dt*.04;if(m.position.y-st.len/2>1)this.spawnStreak(st,false);m.material.uniforms.uI.value=k*fl*m.userData.a}
    // saette verticali ai lati: cambiano forma di continuo, a scatti
    this.boltT=(this.boltT||0)-dt;if(this.boltT<=0){this.boltT=rand(.05,.11);
      if(on&&Math.random()<.75){const pr=[];const n=1+(Math.random()*3|0);for(let i=0;i<n;i++){const sx=Math.random()<.5?-1:1,x=sx*rand(.7,1.5),z=rand(-2,-1.5);
          pr.push([this.camPt(x,rand(-1.4,-1.1),z),this.camPt(x+rand(-.3,.3),rand(-.4,.6),z)])}
        this.auraBolts.strike(pr,this.color.clone().lerp(new THREE.Color(1,1,1),.55).multiplyScalar(2.2),.05);if(Math.random()<.5)sfx.crackle()}
      else this.auraBolts.clear()}}
  setColor(c){this.color.set(c);this.beamFx.setColor(c);for(const h of this.hand)h.material.color.copy(this.color).multiplyScalar(2);this.orb.material.color.copy(this.color).multiplyScalar(2);this.orbLight.color.copy(this.color);this.shield.material.uniforms.uC.value.copy(this.color);this.mark.material.color.copy(this.color)}
  // punto davanti alla camera, da coordinate di schermo (-1..1)
  screenPt(x,y,d,out=V()){out.set(x,y,.5).unproject(this.cam).sub(this.cam.position).normalize();return out.multiplyScalar(d).add(this.cam.position)}
  aimRay(aim){const d=V(aim.x,aim.y,.5).unproject(this.cam).sub(this.cam.position).normalize();return d}
  target(aim,max=650){const d=this.aimRay(aim),o=this.cam.position.clone();let h=this.world.ray(o,d,max),en=null;
    for(const e of this.targets()){if(!e.alive)continue;const tc=e.pos().sub(o),t=tc.dot(d);if(t<0||t>h.t)continue;const dd=Math.sqrt(Math.max(0,tc.lengthSq()-t*t));if(dd<e.r*1.15){h={t,p:o.clone().addScaledVector(d,t),hit:true,chunk:null};en=e}}
    h.enemy=en;return h}
  get form(){return FORMS[this.level]}
  get nextForm(){return FORMS[this.level+1]}
  gain(amount){if(this.nextForm)this.potential=Math.min(100,this.potential+amount)}
  liftShards(progress){
    this.shards.visible=progress>0;
    if(!progress)return;
    const pose=this.shardPose;
    for(let i=0;i<this.shards.count;i++){
      const a=i*2.4+progress*.5;
      pose.position.copy(this.camPt(Math.cos(a)*3.9,-2.5+progress*(2.4+i%5*.44),-4+Math.sin(a)*1.6));
      pose.rotation.set(i+progress*4,a,progress*3);
      pose.scale.setScalar((.06+i%4*.038)*Math.sin(progress*Math.PI));
      pose.updateMatrix();
      this.shards.setMatrixAt(i,pose.matrix);
    }
    this.shards.instanceMatrix.needsUpdate=true;
    this.shards.material.emissive.set(this.nextForm.color).multiplyScalar(.16*progress);
  }
  awakening(dt){
    this.shards.visible=false;
    if(this.mode!=='aura'){
      this.hold=0;this.mustRelease=false;
      return;
    }
    if(this.mustRelease||!this.nextForm||this.potential<100)return;
    this.hold+=dt;
    const c=this.cam.position;
    if(this.hold<2){
      this.liftShards(this.hold/2);
      if(Math.random()<dt*32){
        const p=this.camPt(rand(-3,3),-1.6,rand(-6,-3));
        this.fx.spark.emit(p,V(0,rand(1,3),0),.1,0,1.3,1,new THREE.Color(this.nextForm.color).multiplyScalar(2));
      }
      return;
    }
    this.level++;
    this.hold=0;this.mustRelease=true;
    this.potential=this.practice&&this.nextForm?100:0;
    this.setColor(this.form.color);
    this.world.sky.u.pulse.value=1;
    this.auraT=-9;
    this.auraBurst();
    this.fx.shock(c,c.y-1.2,38,this.color);
    this.world.crater(c.x,c.z,13,2,.8);
    this.world.blast(c,12,1);
    this.text(this.form.name,'Potenza ×'+this.form.power.toLocaleString('it-IT'),this.form.color);
  }
  use(k){this.gain(GAIN[k]||0);if(!this.used.has(k)){this.used.add(k)}if(this.onUse)this.onUse(k)}
  text(t,sub,col){if(this.onText)this.onText(t,sub,col)}
  spend(n){if(this.infinite)return true;if(this.ki<n)return false;this.ki-=n;return true}
  // colpo rapido da una mano
  blast(x,y,aim,big,hand=null){this.nB=(this.nB||0)+1;const cost=big?10:5;if(!this.spend(cost)){this.text('Energia esaurita','Concentrati: due pugni ai fianchi','#9db0d6');return}
    const o=this.screenPt(x,y,1.1),h=this.target(aim),dir=h.p.clone().sub(o).normalize(),r=big?.6:.34;
    this.fx.ball(o,dir.multiplyScalar(big?95:120),r,this.color,{owner:'player',dmg:(big?14:7)*this.form.power,boom:(big?5.5:3.6)*Math.sqrt(this.form.power)});sfx.blast();
    const now=this.t;this.recent.push(now);this.recent=this.recent.filter(t=>now-t<2.5);
    this.recentH=(this.recentH||[]).filter(e=>now-e.t<2.5);this.recentH.push({t:now,h:hand});
    // raffica: 4 colpi in 2,5 s, con tutte e due le mani (col mouse basta il ritmo)
    const both=hand==null||new Set(this.recentH.map(e=>e.h)).size>1;
    this.use('colpo');if(this.recent.length>=4&&both){this.use('raffica');if(!this.rafT||now-this.rafT>2.5){this.rafT=now;this.text('Raffica!','',this.color.getStyle())}}}
  hurt(n,from){const g=this.mode==='guard';this.gain(g?18:Math.min(20,n));if(g){n*=.2;sfx.guard();this.guardT=.3}else sfx.hurt();if(this.mode==='aura')n*=1.3;this.hp=Math.max(0,this.hp-n);this.hitT=.5;return g}
  update(dt,inp,canAct=true){const pose=inp.pose;this.t=(this.t||0)+dt;this.cd=Math.max(0,(this.cd||0)-dt);const now=this.t;
    if(pose!==this.lastPose){this.prevPose=this.lastPose;this.lastPose=pose;this.poseT=0}else this.poseT+=dt;
    if(!this.infinite)this.ki=Math.min(100,this.ki+dt*(this.mode==='idle'?3:0));else this.ki=100;
    const hands=inp.hands||[];
    // posizione 3D delle mani (per i colpi e la sfera di carica)
    const hp=[0,1].map(i=>{const h=hands[i];if(!h)return null;return this.screenPt((h.cx-.5)*2,(.5-h.cy)*2,1.15)});
    this.hand.forEach((s,i)=>{s.visible=!!hp[i]&&inp.seen;if(hp[i])s.position.copy(hp[i]);const ar=hands[i]&&hands[i].armed;s.scale.setScalar(ar?.16+Math.sin(this.t*30)*.015:.09+(this.mode==='charge'?this.charge*.08:0))});
    if(!canAct){this.endAll(dt);return}
    for(const ev of inp.events){
      if(ev.t==='colpo'&&this.mode!=='beam'&&this.mode!=='sphere'&&this.mode!=='disc')this.blast((ev.x-.5)*2,(.5-ev.y)*2,inp.aim,false,ev.h);
      else if(ev.t==='lancio'&&this.mode==='disc')this.throwDisc(inp,ev);
      else if(ev.t==='schianto'&&this.mode==='sphere')this.sphGoT=this.t}
    inp.events.length=0;
    // colpo pronto: sfera accesa nella mano chiusa
    this.armedW.forEach((w,i)=>{const a=!!(hands[i]&&hands[i].armed);if(a&&!w)sfx.beep(950);this.armedW[i]=a});
    const mid=hp[0]&&hp[1]?hp[0].clone().lerp(hp[1],.5):(hp[0]||this.screenPt(0,-.55,1.15));
    // ---- macchina a stati delle tecniche ----
    switch(this.mode){
      case'idle':case'aura':case'guard':
        if(pose==='coppa'){this.mode='charge';this.charge=0;this.chargeT=0;this.sideT=0;sfx.beep(700)}
        else if(pose==='spinta'&&this.prevPose!=='coppa'&&this.poseT<dt*1.5&&this.cd<=0){const a=inp.aim;this.blast(a.x*.3,a.y*.3-.3,a,true)}
        else if(pose==='sfera'){this.mode='sphere';this.sphR=.3;this.sphWait=0;this.sphGoT=-9;this.makeSphere();this.text(TECNICHE.sfera.nome,'Attendi il segnale, poi abbassa le mani al petto','#ffd27a')}
        else if(inp.disco&&this.cd<=0){this.mode='disc';this.makeHeld()}
        else if(pose==='guardia'){this.mode='guard'}
        else if(pose==='carica'){if(this.mode!=='aura'){this.mode='aura';this.use('carica');this.auraBurst()}}
        else this.mode='idle';
        if(this.mode==='guard'&&pose!=='guardia')this.mode='idle';if(this.mode==='aura'&&pose!=='carica')this.mode='idle';
        break;
      case'charge':{this.chargeT+=dt;const rate=.55;
        if(inp.seen&&this.charge<1.25&&this.spend(dt*14*(this.charge<1?1:.5)))this.charge=Math.min(1.25,this.charge+dt*rate);
        if(pose==='spinta'){if(this.charge>.12)this.fire(inp);else this.mode='idle'}
        else if(pose!=='coppa'&&this.poseT>.6){this.mode='idle';this.charge=0;this.text('Carica dispersa','Dalla coppa passa subito alla spinta','#9db0d6')}
        break}
      case'beam':{const b=this.beam;b.t+=dt;
        const hold=pose==='spinta'||inp.mouse;if(!hold)b.miss+=dt;else b.miss=0;
        if(this.struggle){b.t=Math.min(b.t,b.dur-.3)}
        if(b.t>=b.dur||b.miss>.3)this.endBeam(true);break}
      case'sphere':{const go=this.t-(this.sphGoT??-9)<.8;if(pose==='sfera'){this.sphWait=0;if(this.sphR<6&&this.spend(dt*13)){
          const before=this.sphR;
          this.sphR=Math.min(6,this.sphR+dt*(1.6-this.sphR*.12));
          if(before<1.4&&this.sphR>=1.4)sfx.beep(1320);
        }}
        else{this.sphWait+=dt;
          // si lancia abbassando entrambe le mani (col mouse: lasciando Q)
          if(go||inp.mouse){this.sphGoT=-9;if(this.sphR>=1.4)this.throwSphere();else{this.killSphere();this.mode='idle';this.text('Sfera troppo piccola','Tieni le mani in alto più a lungo','#9db0d6')}}
          else if(this.sphWait>2.2){this.killSphere();this.mode='idle';this.text('Sfera dispersa','Abbassa entrambe le mani fino al petto','#9db0d6')}}
        break}
      case'disc':{const H=this.held;
        if(inp.disco){H.lost=0;if(H.k<1&&this.spend(dt*16))H.k=Math.min(1,H.k+dt*1.3);H.x=inp.disco.x;H.y=inp.disco.y}
        else{H.lost+=dt;if(H.lost>(inp.mouse?.05:1.3)){this.dropHeld();this.mode='idle'}}
        break}}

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
    // aura: ricarica, energia sfavillante in primo piano e sassi che si sollevano
    if(this.mode==='aura'){this.auraFx(dt);this.ki=Math.min(100,this.ki+dt*30);if(Math.random()<dt*10){const a=rand(-1.4,1.4),d=rand(3,9),c=this.cam.position,x=c.x+Math.sin(a)*d,z=c.z-Math.cos(a)*d;
      this.fx.smoke.emit(V(x,this.world.hAt(x,z)+.2,z),V(rand(-.5,.5),rand(1,3),rand(-.5,.5)),.8,1,2.5,.4,new THREE.Color(.6,.45,.33),{drag:.5});
      this.fx.spark.emit(V(x,this.world.hAt(x,z)+.2,z),V(0,rand(2,5),0),.12,0,1.5,.9,this.color.clone().multiplyScalar(1.5),{drag:.2})}}
    this.awakening(dt);
    // onda in corso
    if(this.mode==='beam')this.updBeam(dt,inp,mid);
    if(this.sphere)this.updSphere(dt,inp);this.mark.visible=this.mode==='sphere'&&!!this.sphere;
    if(this.held)this.updHeld(dt);this.updDiscs(dt);this.updAura(dt);
    this.hitT-=dt}
  fire(inp){const k=this.charge,push=inp.push>1.1||inp.mouse&&k>.95;
    let q=.6+k*.4+(push?.15:0);const pw=clamp(k*1.1*(push?1.2:1),.15,1.5);
    this.beam={t:0,dur:.7+k*2.4,pw,miss:0,tick:0,len:0};this.mode='beam';this.charge=0;this.use('onda');
    sfx.release(pw);this.fx.onShake&&this.fx.onShake(.3+pw*.4);
    const voto=q>1.05?'Tecnica perfetta':q>.85?'Buona tecnica':'Tecnica debole';
    if(q>1.05)this.use('perfetta');
    const cs=this.color.clone().lerp(new THREE.Color(1,1,1),q>1.05?.35:q>.85?.55:.75).getStyle();this.text(TECNICHE.onda.nome,voto+(push?' · spinta piena':''),cs)}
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
      this.fx.explode(p,2.5+pw*3,{ground:this.world.hAt(p.x,p.z)});if(h.enemy)h.enemy.hit(9*pw*this.form.power,p,d,'onda');b.last=p.clone();b.hits=(b.hits||0)+n}
    else if(h.hit)b.last=h.p.clone()}
  endBeam(boom){const b=this.beam;this.beamFx.visible(false);sfx.setLoop(sfx.beam,0);this.mode='idle';this.cd=1;
    if(boom&&b&&b.last&&!this.struggle){const p=b.last,s=6+b.pw*11;this.fx.explode(p,s,{ground:this.world.hAt(p.x,p.z),color:this.color});this.world.crater(p.x,p.z,s*1.05,2+b.pw*5,1);this.world.blast(p,s*1.05,b.pw*1.5);
      for(const e of this.targets())if(e.alive&&e.pos().distanceTo(p)<s*1.2)e.hit(20*b.pw*this.form.power,p,e.pos().sub(p).normalize(),'esplosione')}
    this.beam=null}
  makeSphere(){const g=new THREE.Group();const core=new THREE.Mesh(new THREE.SphereGeometry(1,32,20),new THREE.MeshBasicMaterial({color:new THREE.Color(.96,.97,1)}));
    const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:dotTex,color:this.color.clone().multiplyScalar(.45),blending:THREE.AdditiveBlending,transparent:true,depthWrite:false}));
    // alone colorato non additivo: contro il cielo chiaro la sfera ha un contorno del suo colore
    const halo=new THREE.Sprite(new THREE.SpriteMaterial({map:ringTex,color:this.color.clone(),transparent:true,opacity:.95,depthWrite:false}));halo.renderOrder=-1;g.add(core,glow,halo);
    const l=new THREE.PointLight(this.color,0,200,1.1);g.add(l);this.scene.add(g);this.sphere={g,core,glow,halo,l}}
  // dove cadrà la sfera: sull'avversario se c'è, altrimenti sul terreno davanti (si sposta muovendo le mani)
  sphereTarget(inp){const en=this.targets().filter(e=>e.alive).sort((a,b)=>a.pos().distanceTo(this.cam.position)-b.pos().distanceTo(this.cam.position))[0];
    if(en)return{p:en.pos(),enemy:en};
    // direzione fissa verso il terreno (la vista è alzata verso la sfera): avanti e in basso, a destra/sinistra con le mani o il mouse
    const ax=clamp(inp&&inp.aim?inp.aim.x:0,-1,1)*.6,pitch=inp&&inp.mouse?.2+clamp(-inp.aim.y,-.5,1)*.25:.36,d=V(Math.sin(ax)*Math.cos(pitch),-Math.sin(pitch),-Math.cos(ax)*Math.cos(pitch));
    const h=this.world.ray(this.cam.position.clone(),d,900);return{p:h.p,enemy:null}}
  updSphere(dt,inp){const s=this.sphere,r=this.sphR,t=performance.now()/1000;if(this.mode==='sphere'){s.g.position.copy(this.cam.position).add(V(0,4+r*1.2,-12-r*2))}
    const fl=1+Math.sin(t*14)*.04;s.core.scale.setScalar(r*.6*fl);s.glow.scale.setScalar(r*1.3*fl);s.halo.scale.setScalar(r*2.6*fl);s.l.intensity=r*r*4+20;
    if(this.mode==='sphere'){this.bolts.around(s.g.position,r*.9,6+(r*3|0),this.color.clone().lerp(new THREE.Color(1,1,1),.4).multiplyScalar(1.6));
      const T=this.sphereTarget(inp);this.sphT=T;const gx=T.p.x,gz=T.p.z,gh=this.world.hAt(gx,gz);this.mark.position.set(gx,gh+.4,gz);this.mark.scale.setScalar(Math.max(3,r*4.6)*(1+Math.sin(t*6)*.05));
      if(Math.random()<dt*60){const p=s.g.position.clone().add(V(rand(-1,1),rand(-1,1),rand(-1,1)).normalize().multiplyScalar(r*rand(3,6)));this.fx.spark.emit(p,s.g.position.clone().sub(p).multiplyScalar(1.2),.2*r,0,.8,.8,this.color.clone().multiplyScalar(1.5),{drag:0})}}}
  throwSphere(){const s=this.sphere,r=this.sphR,T=this.sphT||this.sphereTarget(null),dir=T.p.clone().sub(s.g.position).normalize();this.bolts.clear();
    this.scene.remove(s.g);this.sphere=null;this.mode='idle';this.use('sfera');this.cd=1.2;this.mark.visible=false;this.fx.onShake&&this.fx.onShake(.5);
    this.fx.ball(s.g.position,dir.multiplyScalar(44),r*.9,this.color,{owner:'player',dmg:9*r*this.form.power,boom:r*4.6*Math.sqrt(this.form.power),big:true,life:9,home:T.enemy});sfx.release(1.2);this.text(TECNICHE.sfera.nome,'Schianto!','#ffd27a')}
  /* ---- Disco Tagliente ---- */
  discMesh(){const m=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:{uC:{value:this.color.clone()},uI:{value:1}},transparent:true,depthWrite:false,side:THREE.DoubleSide,
      vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`uniform vec3 uC;uniform float uI;varying vec2 vUv;
        void main(){vec2 q=vUv*2.-1.;float r=length(q),a=atan(q.y,q.x);
          float edge=.8+.14*fract(a*10./6.2832);            // denti a sega
          float body=smoothstep(edge,edge-.05,r),rim=smoothstep(edge-.3,edge-.04,r)*body,core=smoothstep(.55,0.,r);
          // centro bianco, bordo del colore scelto (pieno, non additivo: si vede anche contro il cielo)
          vec3 c=mix(uC*.95,vec3(1.35),core);float al=clamp(body*.45+rim*.9+core*.8,0.,1.)*uI;gl_FragColor=vec4(c,al);}`}));
    m.frustumCulled=false;m.renderOrder=31;const g=new THREE.Group();const spin=new THREE.Group();spin.add(m);g.add(spin);
    const halo=new THREE.Sprite(new THREE.SpriteMaterial({map:ringTex,color:this.color.clone(),transparent:true,opacity:.5,depthWrite:false}));g.add(halo);this.scene.add(g);return{g,spin,m,halo}}
  makeHeld(){const d=this.discMesh();this.held={...d,k:0,lost:0,x:.6,y:.7,pos:V()};d.m.material.depthTest=false;d.halo.material.depthTest=false;sfx.beep(820)}
  updHeld(dt){const H=this.held,r=.05+H.k*.11;this.screenPt((H.x-.5)*2,(.5-H.y)*2+.16+H.k*.05,1.3,H.pos);H.g.position.copy(H.pos);
    H.g.quaternion.copy(this.cam.quaternion);H.spin.rotation.x=-1.05;H.spin.children[0].rotation.z+=dt*(14+H.k*16);H.g.scale.setScalar(r);H.halo.scale.setScalar(2.4);
    H.m.material.uniforms.uI.value=H.lost>0?.5+.5*Math.sin(this.t*30):1;if(Math.random()<.3)sfx.crackle();
    if(Math.random()<dt*25)this.fx.spark.emit(H.pos.clone().add(V(rand(-1,1),0,rand(-1,1)).normalize().multiplyScalar(r*1.3)),V(rand(-.3,.3),rand(-.1,.3),rand(-.3,.3)),.012,0,.25,.8,this.color.clone().multiplyScalar(1.5),{drag:2})}
  dropHeld(){if(this.held){this.scene.remove(this.held.g);this.held=null}}
  throwDisc(inp,ev){const H=this.held;if(!H)return;if(H.k<.3){this.dropHeld();this.mode='idle';this.text('Disco troppo piccolo','Tieni l\'indice in alto un attimo di più','#9db0d6');return}
    const a={x:clamp(inp.aim.x+(ev.dx||0)*2.5,-1,1),y:clamp(inp.aim.y-(ev.dy||0)*2.5,-1,1)},h=this.target(a),o=H.pos.clone();let dir=h.p.clone().sub(o).normalize();
    // piccolo aiuto alla mira: se un avversario è vicino alla direzione del lancio, il disco va su di lui
    let best=.94;for(const e of this.targets()){if(!e.alive)continue;const de=e.pos().sub(o).normalize(),c=de.dot(dir);if(c>best){best=c;dir=de}}
    this.scene.remove(H.g);this.held=null;this.mode='idle';this.cd=.5;
    const d=this.discMesh();d.g.position.copy(o);this.discs.push({...d,pos:o,v:dir.multiplyScalar(115),r0:.05+H.k*.11,k:H.k,power:this.form.power,t:0,hitE:new Set(),cuts:0});
    this.use('disco');sfx.release(.5);this.fx.onShake&&this.fx.onShake(.15)}
  updDiscs(dt){for(let i=this.discs.length-1;i>=0;i--){const D=this.discs[i];D.t+=dt;const prev=D.pos.clone();D.pos.addScaledVector(D.v,dt);const dir=D.v.clone().normalize(),L=D.v.length()*dt;
      const R=lerp(D.r0,1.6+D.k*1.6,Math.min(1,D.t/.3));D.g.position.copy(D.pos);D.g.quaternion.copy(this.cam.quaternion);D.spin.rotation.x=-1.15;D.spin.children[0].rotation.z+=dt*40;D.g.scale.setScalar(R);D.halo.scale.setScalar(2.4);
      if(Math.random()<dt*50)this.fx.spark.emit(D.pos.clone(),V(rand(-2,2),rand(-1,2),rand(-2,2)),.15*R,0,.35,.8,this.color.clone().multiplyScalar(1.5),{drag:1.5});
      const segD=p=>{const t=clamp(p.clone().sub(prev).dot(dir),0,L);return prev.clone().addScaledVector(dir,t).distanceTo(p)};
      // taglia le rocce che attraversa
      for(const c of this.world.chunks){if(!c.alive||segD(c.c)>c.r*.8+R*.5)continue;this.world.cut(c,dir);D.cuts++;sfx.zap();
        for(let k=0;k<10;k++)this.fx.spark.emit(c.c.clone(),V(rand(-6,6),rand(0,6),rand(-6,6)),.25,0,.5,1,this.color.clone().lerp(new THREE.Color(1,1,1),.5).multiplyScalar(2),{g:9.8,drag:.5})}
      for(const e of this.targets()){if(!e.alive||D.hitE.has(e)||segD(e.pos())>e.r+R)continue;D.hitE.add(e);e.hit((14+D.k*16)*D.power,e.pos(),dir,'disco');this.fx.explode(e.pos(),2.5,{})}
      const h=this.world.ray(prev,dir,L+R*.3),end=h.hit||D.t>2.6;
      if(h.hit){this.fx.explode(h.p,2.5+D.k*2,{ground:this.world.hAt(h.p.x,h.p.z),color:this.color});this.world.crater(h.p.x,h.p.z,2.5+D.k*2,1+D.k,1);this.world.blast(h.p,3+D.k*2,.6)}
      if(end){this.scene.remove(D.g);this.discs.splice(i,1)}}}
  // punto davanti alla telecamera in coordinate locali (x destra, y su, z avanti negativo)
  camPt(x,y,z){return V(x,y,z).applyMatrix4(this.cam.matrixWorld)}
  auraBurst(){if(this.t-(this.auraT||-9)<1.2)return;this.auraT=this.t;this.text('Aura!','',this.color.clone().lerp(new THREE.Color(1,1,1),.3).getStyle());
    sfx.release(.7);this.fx.onShake&&this.fx.onShake(.6);this.fx.flashA=Math.max(this.fx.flashA,.3);
    {const c=this.cam.position;this.fx.shock(V(c.x,0,c.z-1),this.world.hAt(c.x,c.z-1),26,this.color)}
    const up=V(0,1,0).applyQuaternion(this.cam.quaternion),c=this.color.clone().multiplyScalar(2.2);
    for(let i=0;i<36;i++){const a=rand(0,Math.PI*2),p=this.camPt(Math.cos(a)*.3,-.35+Math.sin(a)*.2,-1.6),v=V(Math.cos(a)*rand(2,6),Math.sin(a)*rand(1,4)+2,rand(-1,1)).applyQuaternion(this.cam.quaternion);
      this.fx.spark.emit(p,v,rand(.01,.025),0,rand(.3,.6),1,i%5?c:new THREE.Color(2.5,2.5,2.5),{drag:1.5})}}
  auraFx(dt){const q=this.cam.quaternion,col=this.color;
    // poche scintille fini che salgono (il grosso lo fanno fasci e saette in updAura)
    const n=Math.min(6,Math.floor(dt*60+Math.random()));for(let i=0;i<n;i++){const x=rand(-1.5,1.5),p=this.camPt(x,rand(-1,-.5),rand(-1.8,-1.1));
      this.fx.spark.emit(p,V(-x*.15,rand(2.5,4.5),0).applyQuaternion(q),rand(.01,.022),0,rand(.25,.5),1,Math.random()<.3?new THREE.Color(2.4,2.4,2.4):col.clone().multiplyScalar(2.2),{drag:.4,g:-2})}}
  killSphere(){if(this.sphere){this.scene.remove(this.sphere.g);this.sphere=null}this.bolts.clear();this.mark.visible=false}
  endAll(){this.shards.visible=false;this.hold=0;this.mustRelease=false;if(this.mode==='beam')this.endBeam(false);this.killSphere();this.dropHeld();this.mark.visible=false;this.mode='idle';this.charge=0;this.orb.visible=this.orbCore.visible=false;this.orbLight.intensity=0;sfx.setLoop(sfx.charge,0);sfx.setLoop(sfx.beam,0);sfx.setLoop(sfx.aura,0);this.auraK=0;this.auraG.visible=this.auraQ.visible=false;this.auraBolts.clear()}
  reset(baseColor,practice=false){this.endAll();this.level=0;this.practice=practice;this.potential=practice?100:0;this.setColor(baseColor);this.ki=100;this.hp=this.maxHp;this.used=new Set();this.recent=[];this.struggle=null}}

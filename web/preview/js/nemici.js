// Avversari: guerrieri volanti con aura, colpi, onde caricate e scontro di onde
import * as THREE from 'three';
import {clamp,lerp,rand,pick,V,dotTex} from './util.js';
import {sfx} from './audio.js';
import {Beam,Bolts} from './fx.js';

const POSE={
  idle:{sp:.05,hd:0,sh:[[.1,.25],[.1,-.25]],el:[-.5,-.5],th:[[-.35,.08],[-.1,-.08]],kn:[.9,.5]},
  move:{sp:.35,hd:-.2,sh:[[.5,.35],[.5,-.35]],el:[-.3,-.3],th:[[.2,.08],[.4,-.08]],kn:[.6,.8]},
  charge:{sp:-.15,hd:.1,sh:[[.35,.15],[-.2,.85]],el:[-1.7,-1.9],th:[[-.6,.15],[0,-.1]],kn:[1.1,.4]},
  fire:{sp:.15,hd:-.1,sh:[[-1.45,-.2],[-1.45,.2]],el:[-.05,-.05],th:[[-.2,.1],[.3,-.1]],kn:[.6,.5]},
  blastR:{sp:.1,hd:0,sh:[[.2,.3],[-1.5,.1]],el:[-.6,-.05],th:[[-.3,.08],[0,-.08]],kn:[.8,.5]},
  blastL:{sp:.1,hd:0,sh:[[-1.5,-.1],[.2,-.3]],el:[-.05,-.6],th:[[0,.08],[-.3,-.08]],kn:[.5,.8]},
  sky:{sp:-.2,hd:-.5,sh:[[-2.9,.25],[-2.9,-.25]],el:[-.1,-.1],th:[[-.2,.08],[-.2,-.08]],kn:[.5,.5]},
  hurt:{sp:-.6,hd:-.4,sh:[[.9,1.1],[.9,-1.1]],el:[-.3,-.3],th:[[.5,.2],[.3,-.2]],kn:[.3,.6]},
  guard:{sp:.25,hd:.25,sh:[[-1.3,-.55],[-1.3,.55]],el:[-1.6,-1.6],th:[[-.5,.1],[-.3,-.1]],kn:[1.1,.9]}};
import {makeFighter} from './guerrieri.js';
function applyPose(m,p,k){const L=(a,b)=>lerp(a,b,k);
  m.spine.rotation.x=L(m.spine.rotation.x,p.sp);m.head.rotation.x=L(m.head.rotation.x,p.hd);
  for(let i=0;i<2;i++){m.sh[i].rotation.x=L(m.sh[i].rotation.x,p.sh[i][0]);m.sh[i].rotation.z=L(m.sh[i].rotation.z,p.sh[i][1]);m.el[i].rotation.x=L(m.el[i].rotation.x,p.el[i]);
    m.th[i].rotation.x=L(m.th[i].rotation.x,p.th[i][0]);m.th[i].rotation.z=L(m.th[i].rotation.z,p.th[i][1]);m.kn[i].rotation.x=L(m.kn[i].rotation.x,p.kn[i])}}

export const AVVERSARI={
  vesk:{nome:'Vesk il Predone',sub:'Veloce e sfuggente: para le raffiche, colpiscilo quando si ferma',hp:150,style:'scout',skin:0x357772,armor:0x26bcb4,cloth:0x101b30,trim:0xff9f37,eye:0xffeb68,aura:0xff7720,beam:0xffa040,
    near:6,far:19,scale:1.18,speed:1.3,volley:[3,6],gap:.28,blastV:42,dmg:6,beamP:.25,push:.5,dodge:.45,beamDmg:24},
  kragor:{nome:'Kragor il Colosso',sub:'Forte e implacabile: vinci gli scontri di onde',hp:280,style:'crusher',skin:0x783c50,armor:0xbf2738,cloth:0x221628,trim:0xffb94c,eye:0xff62ee,aura:0xc02aff,beam:0xd04aff,
    near:8,far:23,scale:1.65,speed:.85,volley:[2,4],gap:.45,blastV:36,dmg:9,beamP:.5,push:.78,dodge:.15,beamDmg:32,sky:true},
  titan:{nome:'Titano Galattico',sub:'Schiva le raffiche da vicino. Quando arretra, preparati alla sfera.',hp:440,
    style:'titan',skin:0x634cb5,armor:0xd5e9ff,cloth:0x161039,trim:0xffb635,eye:0x39faff,aura:0x5347ff,beam:0x39dfff,
    near:12,far:33,scale:3.25,speed:1.05,volley:[3,4],gap:.4,blastV:38,dmg:10,beamP:.55,push:.9,dodge:.08,beamDmg:34,sky:true}};

export class Fighter{
  constructor(ctx,key){const o=AVVERSARI[key];this.o=o;this.key=key;this.ctx=ctx;this.m=makeFighter(o);ctx.scene.add(this.m.g);
    this.hp=this.max=o.hp;this.alive=true;this.r=.9*o.scale;this.pos0=V(0,ctx.camPos().y+40,-160);this.m.g.position.copy(this.pos0);
    this.vel=V();this.tgt=V();this.state='arrive';this.st=0;this.pose='move';this.dash=0;this.dashV=V();this.knock=V();this.flash=0;
    this.beamFx=new Beam(ctx.scene,o.beam);this.bolts=new Bolts(ctx.scene,14);this.orb=new THREE.Sprite(new THREE.SpriteMaterial({map:dotTex,color:new THREE.Color(o.beam).multiplyScalar(2.5),blending:THREE.AdditiveBlending,transparent:true,depthWrite:false}));this.orb.visible=false;ctx.scene.add(this.orb);
    this.clock=0;this.approaching=false;this.passes=0;this.beam=null;this.phase2=false;this.cool=2;this.ghost=[]}
  pos(){return this.m.g.position.clone().add(V(0,1.15*this.o.scale,0))}
  handsPos(){const a=V(),b=V();this.m.hand[0].getWorldPosition(a);this.m.hand[1].getWorldPosition(b);return a.lerp(b,.5)}
  // Alterna passaggi ravvicinati e ritirate, con corsie libere davanti al giocatore.
  pickSpot(){
    const c=this.ctx.camPos(),w=this.ctx.world,o=this.o;
    this.approaching=!this.approaching;
    this.passes++;
    this.origin=this.m.g.position.clone();
    this.moveT=0;
    this.side=Math.random()<.5?-1:1;
    const depth=(this.approaching?o.near:o.far)*rand(.95,1.08);
    let goal;
    for(const lane of [this.side,-this.side,0]){
      const x=c.x+depth*lane*rand(.23,.48),z=c.z-depth;
      const y=c.y-o.scale+depth*(this.approaching?rand(-.16,.06):rand(.03,.24));
      goal=V(x,Math.max(w.hAt(x,z)+.45,y),z);
      const delta=goal.clone().add(V(0,o.scale,0)).sub(c),len=delta.length();
      if(!w.ray(c,delta.normalize(),len+o.scale).hit)break;
    }
    this.duration=clamp(this.origin.distanceTo(goal)/(15*o.speed*(this.phase2?1.2:1)),.8,2.4);
    return goal;
  }
  // Dopo il teletrasporto ricalcola la stessa manovra dalla posizione corrente.
  redirect(c){
    this.origin=this.m.g.position.clone();
    this.moveT=0;
    const d=this.approaching?this.o.near:this.o.far;
    this.tgt.set(c.x+this.side*d*.28,c.y-this.o.scale,c.z-d);
    this.tgt.y=Math.max(this.tgt.y,this.ctx.world.hAt(this.tgt.x,this.tgt.z)+.45);
    this.duration=clamp(this.origin.distanceTo(this.tgt)/(15*this.o.speed),.8,2.4);
  }
  fly(dt,c){
    const p=this.m.g.position;
    this.moveT+=dt;
    const t=Math.min(1,this.moveT/this.duration),arc=Math.sin(Math.PI*t);
    p.lerpVectors(this.origin,this.tgt,t*t*(3-2*t));
    p.x+=arc*this.side*(this.key==='vesk'?4:2.4);
    p.y+=arc*this.o.scale*1.35;
    p.z=Math.min(c.z-this.o.near*.84,p.z);
    if(t<1){
      if(Math.random()<dt*32*arc){
        const trail=this.origin.clone().sub(this.tgt).normalize().multiplyScalar(5);
        for(const s of [-1,1])this.ctx.fx.spark.emit(this.pos().add(V(s*.38,.33,0).multiplyScalar(this.o.scale)),
          trail,.17*this.o.scale,0,.32,.88,new THREE.Color(this.o.eye).multiplyScalar(2));
      }
      return;
    }
    if(this.cool>0&&this.key==='titan'){this.state='hover';this.st=this.cool;return}
    if(this.cool>0){this.state='hover';this.st=rand(.35,.68);return}
    this.attack();
  }
  attack(){
    const titan=this.key==='titan';
    if(titan&&!this.approaching){
      if(this.phase2||this.passes%4===0)this.startSky();else this.startCharge();
    }else if(!titan&&Math.random()<this.o.beamP)this.startCharge();
    else if(!titan&&this.o.sky&&this.phase2&&Math.random()<.4)this.startSky();
    else{this.state='volley';this.n=Math.round(rand(...this.o.volley));this.st=.66;this.hand=1}
  }
  hit(dmg,p,dir,kind){if(!this.alive)return;if(this.state==='guard'){dmg*=.35;this.ctx.fx.spark.emit(p,V(rand(-3,3),rand(0,4),rand(-3,3)),.4,0,.4,1,new THREE.Color(2,2,2))}
    this.hp-=dmg;this.flash=.15;this.ctx.onEnemyHit&&this.ctx.onEnemyHit(this,dmg);
    if((kind==='onda'||kind==='esplosione'||kind==='scontro')&&this.state!=='knock'){this.state='knock';this.st=kind==='scontro'?1.4:.6;this.knock.copy(dir).setY(Math.max(dir.y,.1)).normalize().multiplyScalar(kind==='scontro'?55:kind==='esplosione'?25:14);this.stopBeam()}
    else if((kind==='colpo'&&Math.random()<.35||kind==='disco')&&this.state!=='knock'&&this.state!=='beam'){this.stopBeam();this.state='stun';this.st=kind==='disco'?.6:.35}
    if(this.hp<=0){this.hp=0;this.die()}}
  die(){this.alive=false;this.state='dead';this.st=0;this.stopBeam();this.vel.set(0,-2,-8);sfx.boom(6,this.pos().distanceTo(this.ctx.camPos()))}
  dropSky(){
    if(!this.skyB)return;
    this.ctx.scene.remove(this.skyB);this.skyB.material.dispose();this.skyB=null;
  }
  stopBeam(){this.dropSky();this.beam=null;this.beamFx.visible(false);this.orb.visible=false;this.bolts.clear()}
  // telegrafa un colpo con un bagliore alla mano, poi spara
  shoot(){const c=this.ctx.camPos();const h=V();this.m.hand[this.hand].getWorldPosition(h);
    const miss=Math.random()<.25,to=c.clone().add(V(miss?rand(-3,3):rand(-.4,.4),miss?rand(-2,2):rand(-.5,.3),0)),v=to.sub(h).normalize().multiplyScalar(this.o.blastV*(this.phase2?1.2:1));
    this.ctx.fx.ball(h,v,this.key==='titan'?.68:this.key==='kragor'?.5:.35,this.o.beam,{owner:'enemy',dmg:this.o.dmg*(this.phase2?1.25:1),boom:3});sfx.blast()}
  update(dt){const m=this.m,g=m.g,c=this.ctx.camPos(),o=this.o;this.clock+=dt;this.st-=dt;this.cool-=dt;this.flash-=dt;
    let pose=this.pose;
    if(this.alive&&this.hp<this.max*.5&&!this.phase2&&o.sky){this.phase2=true;m.aura.material.color.set(0xff2a40).multiplyScalar(1.6);m.light.color.set(0xff2a40);this.ctx.onPhase&&this.ctx.onPhase(this)}
    switch(this.state){
      case'arrive':{const A=V(c.x,Math.max(c.y-o.scale*.65,this.ctx.world.hAt(c.x,c.z-o.far)+.5),c.z-o.far);g.position.lerp(A,1-Math.exp(-dt*1.6));pose='move';if(g.position.distanceTo(A)<3){this.state='taunt';this.st=1.5}break}
      case'taunt':{pose='idle';if(this.st<=0){this.state='move';this.tgt.copy(this.pickSpot())}break}
      case'move':pose='move';this.fly(dt,c);break;
      case'hover':{pose='idle';if(this.st<=0){
        if(this.key==='titan')this.attack();
        else{this.state='move';this.tgt.copy(this.pickSpot())}
      }break}
      case'volley':{pose=this.hand?'blastR':'blastL';const h=V();m.hand[this.hand].getWorldPosition(h);
        if(this.st<.3){this.orb.visible=true;this.orb.position.copy(h);this.orb.scale.setScalar((.3-this.st)*3+.2)}
        if(this.st<=0){this.orb.visible=false;this.shoot();this.n--;this.hand=1-this.hand;this.st=o.gap*(this.phase2?.8:1)+.3;if(this.n<=0){this.state='move';this.cool=rand(1,2.4);this.tgt.copy(this.pickSpot())}}break}
      case'charge':{pose='charge';const h=this.handsPos();this.orb.visible=true;this.orb.position.copy(h);const k=1-this.st/this.chT;this.orb.scale.setScalar(.3+k*1.6+Math.sin(this.st*40)*.1);
        this.bolts.around(h,.15+k*.4,4+(k*8|0),new THREE.Color(o.beam).multiplyScalar(2.5));if(Math.random()<dt*10)sfx.crackle();
        if(this.st<=0){this.state='beam';this.st=2.4;this.beam={t:0,len:0};this.orb.visible=false;this.bolts.clear();sfx.release(1);this.ctx.onEnemyBeam&&this.ctx.onEnemyBeam(this)}break}
      case'beam':{pose='fire';this.updBeam(dt);if(this.st<=0&&!this.clash){this.stopBeam();this.state='move';this.cool=rand(1.5,3);this.tgt.copy(this.pickSpot())}break}
      case'sky':{pose='sky';const top=g.position.clone().add(V(0,3.5*o.scale+this.skyR,0));this.skyB.position.copy(top);this.skyR=Math.min(this.key==='titan'?6:4,this.skyR+dt*(this.key==='titan'?2:1.4));this.skyB.scale.setScalar(this.skyR*4);
        this.bolts.around(top,this.skyR*.8,8,new THREE.Color(2.5,.6,1.2));
        if(this.st<=0){this.dropSky();this.bolts.clear();const v=c.clone().sub(top).normalize().multiplyScalar(11);
          this.ctx.fx.ball(top,v,this.skyR*.8,0xff3a60,{owner:'enemy',dmg:38,boom:this.skyR*4,big:true,life:12});sfx.release(1.3);this.state='move';this.cool=3;this.tgt.copy(this.pickSpot())}break}
      case'stun':{pose='hurt';if(this.st<=0){this.state='move';this.tgt.copy(this.pickSpot())}break}
      case'knock':{pose='hurt';g.position.addScaledVector(this.knock,dt);this.knock.multiplyScalar(Math.exp(-dt*1.2));
        // sbatte contro la roccia e la frantuma
        if(this.ctx.world.blast(g.position.clone().add(V(0,1,0)),2.5*o.scale,.8)>0){this.ctx.fx.explode(g.position.clone().add(V(0,1,0)),3,{ground:this.ctx.world.hAt(g.position.x,g.position.z)})}
        const gh=this.ctx.world.hAt(g.position.x,g.position.z);if(g.position.y<gh+.5){g.position.y=gh+.5;this.ctx.world.crater(g.position.x,g.position.z,4,1.2,0);this.ctx.fx.dust(g.position,3);this.knock.y=Math.abs(this.knock.y)*.3}
        if(this.st<=0){this.state='move';this.tgt.copy(this.pickSpot());this.cool=Math.min(this.cool,.6)}break}
      case'guard':{pose='guard';if(this.st<=0){this.state='move';this.tgt.copy(this.pickSpot())}break}
      case'dead':{pose='hurt';this.vel.y-=9.8*dt;g.position.addScaledVector(this.vel,dt);g.rotation.x-=dt*1.5;const gh=this.ctx.world.hAt(g.position.x,g.position.z);
        if(g.position.y<gh+.3&&!this.landed){this.landed=true;this.ctx.fx.explode(g.position.clone(),6,{ground:gh});this.ctx.world.crater(g.position.x,g.position.z,8,3,1);this.vel.set(0,0,0);g.position.y=gh+.3}
        if(this.landed)g.position.y=Math.max(g.position.y,gh+.3);break}}
    // schivata dei colpi del giocatore (scatto con scie)
    if(this.alive&&['move','hover','volley'].includes(this.state)&&this.dash<=0){for(const b of this.ctx.fx.balls){if(b.owner!=='player'||b.dodged)continue;const rel=this.pos().sub(b.g.position);if(rel.length()<22&&rel.dot(b.v)>0){b.dodged=true;if(Math.random()<o.dodge){this.dash=.16;this.dashV.set(Math.sign(rand(-1,1))*50,rand(-8,12),0);break}}}}
    if(this.dash>0){this.dash-=dt;g.position.addScaledVector(this.dashV,dt);if(this.state==='move')this.origin.addScaledVector(this.dashV,dt);if(Math.random()<.6)this.afterimage()}
    for(let i=this.ghost.length-1;i>=0;i--){const q=this.ghost[i];q.t-=dt;q.s.material.opacity=q.t*1.2;if(q.t<=0){this.ctx.scene.remove(q.s);q.s.material.dispose();this.ghost.splice(i,1)}}
    // guardia quando arriva un'onda e non sta attaccando
    if(this.alive&&this.ctx.playerBeam()&&['move','hover'].includes(this.state)&&Math.random()<dt*2){this.state='guard';this.st=1.2}
    if(this.state!=='dead'){
      g.position.z=Math.min(c.z-o.near*.84,g.position.z);
      g.position.y=Math.max(g.position.y,this.ctx.world.hAt(g.position.x,g.position.z)+.4);const look=c.clone();look.y=g.position.y+(c.y-g.position.y)*.3;g.lookAt(look)}
    applyPose(m,POSE[pose],1-Math.exp(-dt*(pose==='hurt'?14:7)));
    m.body.position.y=Math.sin(this.clock*2.4)*.05*o.scale;
    // aura viva
    const ai=(this.state==='charge'||this.state==='beam'||this.state==='sky'?1.6:1)*(this.phase2?1.4:1)*(this.alive?1:0);m.aura.material.opacity=lerp(m.aura.material.opacity,(.2*ai+(this.flash>0?.22:0))/Math.max(1,o.scale*.6),.2);
    m.light.intensity=3*o.scale*ai;
    m.flare.value=Math.max(0,this.flash)*2;
    if(m.halo){
      m.halo.rotation.z+=dt*(this.phase2?1.4:.38);
      m.halo.rotation.y=.28*Math.sin(this.clock*1.7);
      m.halo.scale.setScalar((this.phase2?1.16:1)+.035*Math.sin(this.clock*4));
    }
    m.tails.forEach((tail,i)=>{tail.rotation.x=.22*Math.sin(this.clock*5+i)+.4*(pose==='move');});
    m.body.rotation.z=lerp(m.body.rotation.z,this.state==='move'?-this.side*.17*Math.sin(Math.PI*this.moveT/this.duration):0,1-Math.exp(-dt*7));
    if(this.alive&&Math.random()<dt*19*ai){const p=g.position.clone().add(V(rand(-.35,.35)*o.scale,rand(.1,2)*o.scale,rand(-.35,.35)*o.scale));this.ctx.fx.fire.emit(p,V(0,rand(2,4),0),rand(.2,.45)*o.scale,.2,rand(.3,.6),.55,new THREE.Color(o.aura).multiplyScalar(.9),{drag:2})}}
  afterimage(){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:dotTex,color:new THREE.Color(this.o.aura).multiplyScalar(1.5),blending:THREE.AdditiveBlending,transparent:true,depthWrite:false,opacity:.6}));
    s.position.copy(this.pos());s.scale.set(1.2*this.o.scale,2.4*this.o.scale,1);this.ctx.scene.add(s);this.ghost.push({s,t:.5})}
  startCharge(){this.state='charge';this.chT=this.phase2?1.3:1.8;this.st=this.chT;sfx.warn();this.ctx.onWarn&&this.ctx.onWarn(this)}
  startSky(){this.state='sky';this.st=3.2;this.skyR=.5;this.skyB=new THREE.Sprite(new THREE.SpriteMaterial({map:dotTex,color:new THREE.Color(2.6,.6,1.2),blending:THREE.AdditiveBlending,transparent:true,depthWrite:false}));this.ctx.scene.add(this.skyB);sfx.warn();this.ctx.onWarn&&this.ctx.onWarn(this,'sky')}
  updBeam(dt){const b=this.beam;b.t+=dt;const h=this.handsPos(),c=this.ctx.camPos().add(V(0,-.35,0));
    if(this.clash){const d=this.clash.point.clone().sub(h),L=d.length();this.beamFx.set(h,d.normalize(),L,.55*this.o.scale,dt,false);return}
    const d=c.clone().sub(h),L=d.length();d.normalize();b.len=Math.min(L,b.len+dt*70);this.beamFx.set(h,d,b.len,.5*this.o.scale,dt,b.len>=L-.5);
    if(b.len>=L-.5){b.hitT=(b.hitT||0)-dt;if(b.hitT<=0){b.hitT=.2;this.ctx.hurtPlayer(this.o.beamDmg*.2,h)}}}
  dispose(){
    const materials=new Set();
    this.m.g.traverse(m=>{if(m.isMesh)m.geometry.dispose();if(m.material)materials.add(m.material)});
    for(const m of materials)m.dispose();
    this.orb.material.dispose();
    for(const q of this.ghost)q.s.material.dispose();
    this.orb.visible=false;
    for(const obj of [...this.beamFx.g.children,this.beamFx.head,this.beamFx.headGlow,this.beamFx.muzzle,this.bolts.lines])obj.material.dispose();
    this.bolts.lines.geometry.dispose();
    this.stopBeam();this.ctx.scene.remove(this.m.g,this.orb,this.beamFx.g,this.beamFx.head,this.beamFx.headGlow,this.beamFx.muzzle,this.beamFx.light,this.beamFx.hl,this.bolts.lines);for(const q of this.ghost)this.ctx.scene.remove(q.s)}}

/* ---------------- scontro di onde ----------------
   Le due onde si incontrano: chi spinge di più sposta il punto d'incontro verso l'altro. */
export class Struggle{
  constructor(ctx,player,enemy){this.ctx=ctx;this.p=player;this.e=enemy;this.s=.5;this.t=0;this.point=V();this.over=false;this.press=0;this.tick=0;
    enemy.clash=this;player.struggle=this;enemy.st=99;this.flare=new THREE.Sprite(new THREE.SpriteMaterial({map:dotTex,color:new THREE.Color(3,2.8,2.6),blending:THREE.AdditiveBlending,transparent:true,depthWrite:false}));ctx.scene.add(this.flare);this.bolts=new Bolts(ctx.scene,20)}
  update(dt,pump){this.t+=dt;const a=this.ctx.camPos().add(V(0,-.5,-1.3)),b=this.e.handsPos();
    if(!this.p.beam||this.e.state!=='beam')return this.end(null);
    // spinta del giocatore: carica dell'onda + pompaggio delle mani (o clic rapidi) + energia rimasta
    this.press=lerp(this.press,clamp(pump*.8,0,1.6),1-Math.exp(-dt*5));
    const kiK=this.p.ki>2?1:.35;if(!this.p.infinite)this.p.ki=Math.max(0,this.p.ki-dt*5);
    const me=(.35+this.p.beam.pw*.35+this.press*.9)*kiK,they=this.e.o.push*(1+.35*Math.sin(this.t*1.7)+(this.t%4>3.3?.6:0))*(this.e.phase2?1.2:1);
    this.s=clamp(this.s+(me-they)*dt*.22,0,1);this.point.copy(a).lerp(b,lerp(.15,.92,this.s));
    const fl=1+Math.sin(this.t*30)*.1;this.flare.position.copy(this.point);this.flare.scale.setScalar((5+this.press*3)*fl);
    this.bolts.around(this.point,1.2,10,new THREE.Color(2.6,2.6,3));
    this.tick-=dt;if(this.tick<=0){this.tick=.12;this.ctx.fx.explode(this.point.clone().add(V(rand(-1,1),rand(-1,1),rand(-1,1))),rand(1.5,3),{});
      const gx=this.point.x,gz=this.point.z,gh=this.ctx.world.hAt(gx,gz);if(this.point.y-gh<30){this.ctx.world.crater(gx+rand(-4,4),gz+rand(-4,4),5,.8,.6);this.ctx.world.blast(V(gx,gh,gz),6,.6)}}
    this.ctx.shake(.25);
    if(this.s>=.995)return this.end(true);if(this.s<=.005)return this.end(false);
    if(!this.p.beam||this.e.state!=='beam')return this.end(null)}
  end(win){if(this.over)return;this.over=true;this.ctx.scene.remove(this.flare,this.bolts.lines);this.e.clash=null;this.p.struggle=null;this.e.stopBeam();
    if(win===true){this.ctx.fx.explode(this.e.pos(),14,{ground:this.ctx.world.hAt(this.e.pos().x,this.e.pos().z),color:this.p.color});this.e.hit(this.e.max*.22,this.e.pos(),this.e.pos().sub(this.ctx.camPos()).normalize(),'scontro');this.p.endBeam(false)}
    else if(win===false){this.ctx.fx.explode(this.point.clone(),9,{});this.ctx.hurtPlayer(28,this.point,true);this.p.endBeam(false);this.e.state='move';this.e.tgt.copy(this.e.pickSpot())}
    else{if(this.e.state==='beam'){this.e.state='move';this.e.tgt.copy(this.e.pickSpot())}}
    this.ctx.onStruggleEnd&&this.ctx.onStruggleEnd(win)}}

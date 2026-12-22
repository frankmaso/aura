// Aura: flusso di gioco, modalità, HUD, input mouse/tastiera e ciclo principale
import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {clamp,lerp,rand,V,$} from './util.js';
import {sfx} from './audio.js';
import {G,store} from './stato.js';
import {World} from './mondo.js';
import {FX} from './fx.js';
import {Player,TECNICHE} from './poteri.js';
import {Fighter,Struggle,AVVERSARI} from './nemici.js';
import * as Mano from './mano.js';
import {Travel} from './mobilita.js';
import {ARENAS,weather} from './arene.js';
const VERSIONE='0.5.5';
const travel=new Travel();
let followX=0,followY=0;
const isTouch=matchMedia('(pointer:coarse)').matches;

/* ---------------- renderer ---------------- */
const canvas=$('#c');
const renderer=new THREE.WebGLRenderer({canvas,antialias:!isTouch,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio||1,isTouch?1.25:1.5));
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;
renderer.shadowMap.enabled=!isTouch;renderer.shadowMap.type=THREE.PCFShadowMap;
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(68,1,.05,3000);
// la scena passa da un'immagine intermedia (per il bagliore): le diamo l'antialiasing (MSAA),
// altrimenti i bordi e i personaggi lontani escono a scalini
const composer=new EffectComposer(renderer,new THREE.WebGLRenderTarget(innerWidth,innerHeight,{type:THREE.HalfFloatType,samples:isTouch?0:4}));composer.addPass(new RenderPass(scene,camera));
const bloom=new UnrealBloomPass(new THREE.Vector2(256,256),.7,.45,1.0);composer.addPass(bloom);composer.addPass(new OutputPass());
function resize(){const w=innerWidth,h=innerHeight;renderer.setSize(w,h,false);composer.setSize(w,h);camera.aspect=w/h;camera.fov=w/h<1.1?82:68;camera.updateProjectionMatrix()}
addEventListener('resize',resize);resize();

/* ---------------- mondo, effetti, giocatore ---------------- */
let arena=store.get('arena','canyon');
if(!Object.hasOwn(ARENAS,arena))arena='canyon';
let world=new World(scene,arena);
const fx=new FX(scene,camera);
// colore dell'energia: luce bianca al centro, contorno del colore scelto
const COLORS=[['Rosso','#ff3a2a'],['Blu','#2f86ff'],['Giallo','#ffcc1a']];
let color=store.get('color','#2f86ff');if(!COLORS.some(c=>c[1]===color))color='#2f86ff';document.documentElement.style.setProperty('--acc',color);
const player=new Player(scene,camera,world,fx,color);
const CAM0=V(0,0,0);function placeCam(){CAM0.set(0,world.air?25:arena==='nova'?19:world.hAt(0,-3.5)+1.75,-3.5)}
fx.onShake=v=>{G.shake=Math.max(G.shake,v)};fx.onBoom=(s,d)=>sfx.boom(s,d);
function connectWorld(){
  player.world=world;
  world.splash=(p,r)=>{
    const tint=new THREE.Color(arena==='vulkar'?0xff680f:0x9dffff).multiplyScalar(2);
    for(let i=0;i<Math.min(32,6+r);i++){
      const a=i*2.4,v=rand(2,8);
      fx.spark.emit(p,V(Math.cos(a)*v,rand(4,12),Math.sin(a)*v),.42,0,1.25,1,tint,{g:19});
    }
  };
  world.onDust=(p,r)=>{if(Math.random()<.5)fx.dust(p,r*.6)};world.onImpact=(p,r)=>{fx.dust(p,r);sfx.boom(r*.5,p.distanceTo(camera.position));G.shake=Math.max(G.shake,clamp(r*2/(p.distanceTo(camera.position)+5),0,.5))};
  placeCam();
}
connectWorld();
camera.position.copy(CAM0);

/* ---------------- HUD ---------------- */
let msgT=0,hurtA=0;
function banner(t,sub='',dur=2,col=''){const m=$('#msg');m.textContent='';m.append(t);if(sub){const s=document.createElement('small');s.textContent=sub;m.append(s)}m.style.color=col;m.style.opacity=1;msgT=dur}
player.onText=(t,s,c)=>banner(t,s,1.8,c);
const ICON={
  onda:'<svg viewBox="0 0 40 40" fill="none" stroke-linecap="round" stroke-width="2.2"><path d="M6 26c3-7 9-9 13-6M6 31c3-4 9-4 13-2" stroke="#e8d4c4"/><circle cx="25" cy="24" r="5" fill="#49b8ff" stroke="#fff"/><path d="M30 24h8" stroke="#49b8ff" stroke-width="4"/></svg>',
  colpo:'<svg viewBox="0 0 40 40" fill="none" stroke-linecap="round" stroke-width="2.2"><rect x="5" y="14" width="12" height="12" rx="4" stroke="#e8d4c4"/><path d="M19 20h5" stroke="#e8d4c4"/><path d="M26 14v-4M29 15v-5M32 16v-4" stroke="#e8d4c4"/><circle cx="33" cy="26" r="4" fill="#ffb060"/></svg>',
  raffica:'<svg viewBox="0 0 40 40"><circle cx="10" cy="28" r="3.5" fill="#ffb060"/><circle cx="20" cy="20" r="4" fill="#ffb060"/><circle cx="31" cy="12" r="4.5" fill="#ffd27a"/></svg>',
  disco:'<svg viewBox="0 0 40 40" fill="none" stroke-linecap="round" stroke-width="2.2"><ellipse cx="20" cy="8" rx="10" ry="3.5" fill="#e6dcff" stroke="#fff" stroke-width="1.4"/><path d="M20 14v9" stroke="#e8d4c4" stroke-width="3"/><rect x="13" y="22" width="14" height="12" rx="4" stroke="#e8d4c4"/></svg>',
  sfera:'<svg viewBox="0 0 40 40" fill="none" stroke-linecap="round" stroke-width="2.2"><circle cx="20" cy="10" r="7" fill="#ffd27a" stroke="#fff"/><path d="M10 36V22l-4-6M30 36V22l4-6" stroke="#e8d4c4"/></svg>',
  guardia:'<svg viewBox="0 0 40 40" fill="none" stroke-linecap="round" stroke-width="2.2"><path d="M8 30L28 12M32 30L12 12" stroke="#e8d4c4" stroke-width="3"/><path d="M4 20a16 16 0 0 1 32 0" stroke="#7dffb0"/></svg>',
  carica:'<svg viewBox="0 0 40 40" fill="none" stroke-linecap="round" stroke-width="2.2"><rect x="3" y="22" width="9" height="9" rx="3" stroke="#e8d4c4"/><rect x="28" y="22" width="9" height="9" rx="3" stroke="#e8d4c4"/><path d="M20 30V8M14 14l6-6 6 6" stroke="#ffb060"/></svg>'};
const ORDER=['onda','colpo','raffica','disco','sfera','guardia','carica'];
$('#how').innerHTML=ORDER.map(k=>`<div>${ICON[k]}<b>${TECNICHE[k].nome}</b>${TECNICHE[k].gesto}</div>`).join('')+'<div><svg viewBox="0 0 40 40" fill="none" stroke-width="2.2" stroke-linecap="round"><path d="M4 20h12M24 20h12" stroke="#49b8ff" stroke-width="4"/><circle cx="20" cy="20" r="6" fill="#fff"/></svg><b>Scontro di onde</b>Se le onde si incontrano: spingi le mani avanti e indietro (o clicca rapido) per vincere.</div>';
$('#gest').innerHTML=ORDER.map(k=>`<div data-k="${k}">${ICON[k]}<span>${TECNICHE[k].nome}</span></div>`).join('');
const gEls=Object.fromEntries([...$('#gest').children].map(e=>[e.dataset.k,e]));
function updHud(dt,inp){
  $('#hpb').style.width=player.hp+'%';$('#hpt').textContent=Math.ceil(player.hp);$('#hpb').style.background=player.hp<30?'#ff5a46':'#5be39a';
  $('#kib').style.width=player.ki+'%';$('#kit').textContent=player.infinite?'∞':Math.floor(player.ki);
  const next=player.nextForm;
  const ready=next&&player.potential>=100;
  const power=player.form.power.toLocaleString('it-IT');
  $('#formName').textContent=player.level?player.form.name+' ×'+power:'Potenziale';
  $('#pt').textContent=!next?'MAX':player.hold?Math.ceil((2-player.hold)*10)/10+' s':
    ready?(player.mustRelease?'Rilascia':G.input==='hand'?'Aura 2 s':'R · 2 s'):Math.floor(player.potential)+'%';
  $('#pb').style.width=(player.hold?player.hold*50:next?player.potential:100)+'%';
  $('#pb').style.background=next?.color||player.form.color;
  $('#formName').style.color=player.form.color||'';
  if(msgT>0){msgT-=dt;if(msgT<=0)$('#msg').style.opacity=0}
  hurtA=Math.max(0,hurtA-dt*1.6);$('#hurt').style.opacity=hurtA;$('#flash').style.opacity=fx.flashA*.8;
  // pannello: tecnica in corso evidenziata, tecniche già usate spuntate
  const act={charge:'onda',beam:'onda',sphere:'sfera',disc:'disco',guard:'guardia',aura:'carica'}[player.mode];
  for(const k of ORDER){gEls[k].classList.toggle('act',k===act||(k==='colpo'&&player.recent.length&&performance.now()/1000-player.recent[player.recent.length-1]<.25));gEls[k].classList.toggle('ok',G.mode&&G.mode.key==='demo'&&player.used.has(k))}
  // mirino e anello di carica
  const r=$('#ret');const show=G.state==='play'&&(G.input==='mouse'||inp.seen);r.classList.toggle('on',show);
  if(show){r.style.left=((inp.aim.x+1)/2*innerWidth)+'px';r.style.top=((1-inp.aim.y)/2*innerHeight)+'px';
    const k=player.mode==='charge'?player.charge/1.25:player.mode==='sphere'?player.sphR/6:0;$('#retC').setAttribute('stroke-dasharray',`${k*138} 200`);$('#retC').setAttribute('stroke',k>=.8?'#fff':color)}
  {const e=foes[0],t=$('#tgt');if(e&&e.alive&&G.state==='play'){const v=e.pos().project(camera),beh=v.z>1;let x=(v.x+1)/2*innerWidth,y=(1-v.y)/2*innerHeight;const off=beh||x<20||x>innerWidth-20||y<20||y>innerHeight-20;
    if(beh){x=innerWidth-x;y=innerHeight-y}x=clamp(x,30,innerWidth-30);y=clamp(y,90,innerHeight-30);const span=clamp(innerHeight*e.o.scale/e.pos().distanceTo(camera.position)*1.45,38,innerHeight*.51);
    t.style.setProperty('--span',span+'px');
    t.style.display='block';t.style.left=x+'px';t.style.top=y+'px';t.className=off?'off':(e.state==='charge'||e.state==='sky'?'warn':'')}else t.style.display='none'}
  $('#mobility').hidden=['charge','disc','sphere'].includes(player.mode);
  $('#chargeT').textContent=player.mode==='charge'?`Carica ${Math.round(player.charge/1.25*100)}%`+' — apri le mani e spingi avanti':player.mode==='sphere'?(inp.mouse?'Sfera: lascia Q per lanciarla':player.sphR<1.4?'Sfera · Tieni le mani in alto':inp.hands.length<2?'Sfera · Mostra entrambe le mani':'Sfera pronta · Abbassa le mani al petto'):player.mode==='disc'?(inp.mouse?'Disco: lascia F per lanciarlo':'Disco: spingi la mano in avanti per lanciarlo'):'';
  $('#auraV').style.opacity=player.mode==='aura'?.22+Math.sin(performance.now()/90)*.06:player.mode==='charge'?player.charge*.3:player.mode==='beam'?.25:0}

/* ---------------- input mouse / tastiera ---------------- */
const M={x:0,y:-.15,l:false,keys:{},taps:0,ev:[]};
canvas.addEventListener('pointermove',e=>{M.x=e.clientX/innerWidth*2-1;M.y=-(e.clientY/innerHeight*2-1)});
canvas.addEventListener('pointerdown',e=>{M.x=e.clientX/innerWidth*2-1;M.y=-(e.clientY/innerHeight*2-1);sfx.init();if(e.button===2){e.preventDefault();M.ev.push({t:'colpo',x:(M.x+1)/2+rand(-.04,.04),y:.8});M.taps+=.35;return}if(e.button===0){M.l=true;M.taps+=.35}});
addEventListener('pointerup',e=>{if(e.button===0)M.l=false});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
addEventListener('keydown',e=>{M.keys[e.code]=true;if(e.code==='KeyT'&&!e.repeat&&G.state==='play'&&!G.paused)M.ev.push({t:'teleport'});if(e.code==='Space'){e.preventDefault();M.taps+=.35}if((e.code==='Escape'||e.code==='KeyP')&&!e.repeat&&G.state==='play')setPause(!G.paused)});
addEventListener('keyup',e=>{M.keys[e.code]=false});
const inpM={pose:'nessuna',aim:{x:0,y:0},events:[],dito:null,disco:null,side:false,push:1.2,pump:0,seen:true,mouse:true,hands:[]};
function mouseIntent(dt){const k=M.keys;let pose='nessuna';
  if(M.l)pose='coppa';else if(player.mode==='charge')pose='spinta';
  if(k.KeyQ)pose='sfera';else if(k.Space&&player.mode!=='beam')pose='guardia';else if(k.KeyR)pose='carica';
  inpM.pose=pose;inpM.aim.x=clamp(M.x,-1,1);inpM.aim.y=clamp(M.y,-1,1);inpM.events=M.ev.splice(0);inpM.disco=k.KeyF?{x:.62,y:.78}:null;if(M.fPrev&&!k.KeyF)inpM.events.push({t:'lancio',dx:0,dy:0});M.fPrev=!!k.KeyF;
  inpM.hands=[{cx:.36,cy:.86},{cx:.64,cy:.86}];inpM.pump=M.taps/Math.max(dt,1e-3)*dt*3;M.taps*=Math.exp(-dt*3);return inpM}
const inpH={mouse:false};
function handIntent(dt){const I=Mano.I;Mano.aimTick(dt);
  Object.assign(inpH,{pose:I.pose,aim:I.aim,events:I.events,dito:I.dito,disco:I.disco,side:I.side,push:I.push,seen:I.seen&&performance.now()/1000-I.last<.5,hands:I.hands});
  inpH.pump=I.pump/Math.max(dt,1e-3);I.pump=0;if(!inpH.seen)inpH.pose='nessuna';return inpH}

/* ---------------- colpi in volo: collisioni ---------------- */
function boom(b,p){const gh=world.hAt(p.x,p.z),s=b.boom;fx.explode(p,s,{ground:gh,color:b.big?b.col:null});
  if(p.y-gh<s*1.2){world.crater(p.x,p.z,s*1.15,s*(b.big?.5:.35),1)}world.blast(p,s*(b.big?1.1:.9),b.big?1.6:.6);
  for(const e of enemies())if(e.alive){const d=e.pos().distanceTo(p);if(d<s*1.3)e.hit(b.dmg*(b.owner==='player'?1:0)*(1-d/(s*1.3)*.5),p,e.pos().sub(p).normalize(),b.big?'esplosione':'colpo')}
  b.alive=false;fx.killBall(b)}
const _d=V();
function updBalls(){const cam=camera.position;
  for(const b of fx.balls){if(!b.alive)continue;const seg=_d.subVectors(b.g.position,b.prev),L=seg.length();if(L<1e-4)continue;const dir=seg.clone().normalize();
    if(b.owner==='player'){
      let hitE=null;for(const e of enemies()){if(!e.alive)continue;const t=clamp(e.pos().sub(b.prev).dot(dir),0,L),q=b.prev.clone().addScaledVector(dir,t);if(q.distanceTo(e.pos())<e.r+b.r){hitE={e,q};break}}
      if(hitE){hitE.e.hit(b.dmg,hitE.q,dir,b.big?'esplosione':'colpo');boom(b,hitE.q);continue}
      for(const o of fx.balls){if(o.alive&&o.owner==='enemy'&&o.g.position.distanceTo(b.g.position)<b.r+o.r+.8){o.hp=(o.hp??(o.big?30:1))-b.dmg;boom(b,b.g.position.clone());if(o.hp<=0){boom(o,o.g.position.clone());G.stats.intercettati=(G.stats.intercettati||0)+1}break}}
      if(!b.alive)continue}
    else{const t=clamp(cam.clone().sub(b.prev).dot(dir),0,L),q=b.prev.clone().addScaledVector(dir,t),d=q.distanceTo(cam);
      if(!travel.immune&&d<1.1+b.r*.6){const g=player.hurt(b.dmg,b.g.position);hurtA=g?.15:.7;G.shake=Math.max(G.shake,g?.3:.6);const p=cam.clone().addScaledVector(dir,-2.5);fx.spark.emit&&[...Array(16)].forEach(()=>fx.spark.emit(p,V(rand(-1,1),rand(-1,1),rand(-1,1)).multiplyScalar(5),.035,0,.4,1,g?player.color.clone().multiplyScalar(2):new THREE.Color(2.5,1,.4),{drag:2}));fx.flashA=Math.max(fx.flashA,.15);b.alive=false;fx.killBall(b);continue}}
    const h=world.ray(b.prev,dir,L+b.r);if(h.hit){boom(b,h.p);continue}
    if(b.g.position.y<-30)fx.killBall(b)}}

/* ---------------- modalità ---------------- */
let foes=[],struggle=null;
const enemies=()=>foes;
const ctx={scene,fx,get world(){return world},camPos:()=>camera.position.clone(),shake:v=>{G.shake=Math.max(G.shake,v)},
  hurtPlayer:(n,from,unblock)=>{if(travel.immune||G.state!=='play')return;const g=unblock?(player.hp=Math.max(0,player.hp-n),false):player.hurt(n,from);hurtA=g?.2:.9;G.shake=Math.max(G.shake,g?.3:.7)},
  onEnemyHit:(_,damage)=>player.gain(Math.min(12,damage*.6)),
  playerBeam:()=>player.mode==='beam',
  onWarn:(_,k)=>warn(k==='sky'?'Sfera in arrivo · Abbattila':'Onda in carica · Rispondi con la tua',k==='sky'?3:1.8),
  onPhase:e=>e.key==='titan'?banner('Eclissi galattica','Distruggi la sfera prima che ti raggiunga',2.6,'#a4faff'):banner('Furia di '+e.o.nome.split(' ')[0],'La sua aura diventa rossa: attenzione alla sfera gigante',2.6,'#ff8a8a'),
  onStruggleEnd:w=>{$('#strug').classList.remove('on');struggle=null;if(w===true)banner('Scontro vinto!','',1.6,'#bfe8ff');else if(w===false)banner('Scontro perso','',1.6,'#ff8a7a')}};
let warnT=0;function warn(t,d){$('#warn').textContent='⚠ '+t;$('#warn').classList.add('on');warnT=d}
// statistiche e record
const best=store.get('best',{});
const MODES={
  demo:{key:'demo',get name(){return ARENAS[arena].name},start(){this.next=25;player.infinite=infOn;$('#side').classList.add('on');$('#hpbar').style.visibility='hidden';
      G.timers.push({t:.3,fn:()=>banner(this.name,G.input==='hand'?'Mani a coppa quasi a toccarsi, poi aprile e spingile avanti':'Tieni premuto il tasto sinistro, poi rilascia',3.5)})},
    update(){$('#mstat').textContent=`Distruzione ${Math.round(world.pct()*100)}% · tecniche ${[...player.used].filter(k=>ORDER.includes(k)).length}/${ORDER.length}`;
      const p=Math.round(world.pct()*100);if(p>=(this.next||25)&&p<100){banner(p+'% di distruzione','',1.6,'#ffd27a');this.next=(this.next||25)+25}
      // suggerimento: dopo qualche secondo fermo, il gesto di una tecnica non ancora provata
      const t=performance.now()/1000;if(player.mode!=='idle'||!this.hT||G.paused)this.hT=t;
      if(G.input==='hand'&&t-this.hT>9){this.hT=t;const k=ORDER.find(k=>!player.used.has(k));if(k)banner(TECNICHE[k].nome,TECNICHE[k].gesto,4.5)}},
    end(){$('#side').classList.remove('on');$('#hpbar').style.visibility=''}},
  lab:{key:'lab',name:'Laboratorio',start(){
    player.infinite=true;
    document.body.classList.add('lab');
    $('#calHead').hidden=G.input!=='hand';
    $('#guide').textContent=G.input==='hand'
      ?'Volo con un solo palmo fermo al petto per 0,55 s. Spostalo per guidare, avvicinalo per avanzare. Due dita alla fronte per 0,25 s per teletrasportarti. Pugni separati per 2 s per trasformarti.'
      :'W/S avanti e indietro · A/D di lato · E/C quota · T teletrasporto. Tieni R per 2 s, rilascia e ripeti per cambiare forma.';
    $('#msg').style.opacity=0;
  },update(){
    $('#mstat').textContent=fps+' fps · '+Math.round(renderer.getPixelRatio()*100)+'% · '+(G.input==='hand'?'Mani '+cameraRate+' Hz':'Tastiera');
    $('#calHead').textContent=Mano.calibratingHead?'Annulla':'Calibra fronte';
    $('#metrics').textContent=Mano.calibratingHead?'Tieni indice e medio alla fronte per 0,7 s':
      'Quota '+Math.round(CAM0.y-world.hAt(CAM0.x,CAM0.z))+' m · '+Math.round(Math.hypot(travel.v.x*22,travel.v.y*15,travel.v.z*22))+' m/s · Salti '+(G.stats.blinks||0);
  },end(){document.body.classList.remove('lab')}},
  f1:{key:'f1',name:'Combattimento 1',foe:'vesk'},f2:{key:'f2',name:'Combattimento 2',foe:'kragor'},
  f3:{key:'f3',name:'Combattimento 3',foe:'titan'}};
const duels=['f1','f2','f3'];
for(const k of duels){const m=MODES[k];m.start=function(){player.infinite=false;const e=new Fighter(ctx,this.foe);foes=[e];$('#ebar').classList.add('on');$('#mname').textContent=e.o.nome;
    G.timers.push({t:.4,fn:()=>banner(e.o.nome,e.o.sub,3.2,'#ffc9b8')})};
  m.update=function(dt){const e=foes[0];if(!e)return;$('#eb').style.width=(e.hp/e.max*100)+'%';$('#mstat').textContent=Math.round(e.pos().distanceTo(camera.position))+' m'+(e.state==='move'?(e.approaching?' · In arrivo':' · In ritirata'):'');
    if(e.state==='beam'&&player.mode==='beam'&&!struggle&&!e.clash){const sp=e.pos().project(camera);if(Math.hypot(sp.x-curInp.aim.x,sp.y-curInp.aim.y)<.45&&sp.z<1){struggle=new Struggle(ctx,player,e);$('#strug').classList.add('on');sfx.boom(8,5);G.stats.scontri=(G.stats.scontri||0)+1}}
    if(!e.alive&&!this.won){this.won=true;G.timers.push({t:2.6,fn:()=>endMode(true)});banner('Vittoria!',e.o.nome+' è a terra',3,'#bfe8ff')}
    if(player.hp<=0)endMode(false)};
  m.end=function(){for(const e of foes)e.dispose();foes=[];$('#ebar').classList.remove('on');if(struggle){struggle.end(null)}this.won=false}}
let infOn=true;
function startMode(k){sfx.init();cleanup();G.mode=MODES[k];G.state='play';G.stats={t0:G.time};G.timers=[];player.reset(color,k==='lab');camera.position.copy(CAM0);camera.updateMatrixWorld();
  $('#mname').textContent=G.mode.name;['menu','over','start'].forEach(s=>$('#'+s).classList.remove('on'));$('#hud').classList.add('on');$('#gest').classList.add('on');$('#btnbar').classList.add('on');
  G.mode.start();Mano.showChips(true)}
function resetInputs(){
  M.ev.length=0;M.keys={};M.l=M.fPrev=false;
  Mano.motion.reset();Mano.calibrateHead(false);
}
function cleanup(){
  resetInputs();travel.reset();placeCam();followX=followY=0;
  if(G.mode&&G.mode.end)G.mode.end();G.mode=null;player.endAll();for(const b of fx.balls)fx.killBall(b);fx.balls.length=0;$('#warn').classList.remove('on');$('#strug').classList.remove('on')}
function endMode(win){if(G.state!=='play')return;const m=G.mode;G.state='result';player.endAll();
  const t=Math.round(G.time-G.stats.t0),k=m.key;const rec=best[k];let isBest=false;if(win&&(rec==null||t<rec)){best[k]=t;store.set('best',best);isBest=true}
  $('#otitle').textContent=win?'Vittoria':'Sconfitta';$('#otitle').style.color=win?'#bfe8ff':'#ffb0a6';
  const st=[['Tempo',t+' s'],['Vita rimasta',Math.ceil(player.hp)],['Scontri di onde',G.stats.scontri||0],['Sfere abbattute',G.stats.intercettati||0]];
  $('#ostats').innerHTML='';for(const [a,v] of st){const d=document.createElement('div'),b=document.createElement('b'),s=document.createElement('span');b.textContent=v;s.textContent=a;d.append(b,s);$('#ostats').append(d)}
  $('#obest').textContent=isBest?'Nuovo record di tempo!':rec!=null?`Record: ${rec} s`:'';const next=duels[duels.indexOf(k)+1];
  $('#bNext').hidden=!(win&&next);
  if(next)$('#bNext').textContent='Affronta '+AVVERSARI[MODES[next].foe].nome;
  setTimeout(()=>$('#over').classList.add('on'),win?200:1200);if(!win)banner('Sei a terra','',2,'#ff8a7a')}
function goMenu(){cleanup();setPause(false);G.state='menu';$('#hud').classList.remove('on');$('#gest').classList.remove('on');$('#btnbar').classList.remove('on');$('#over').classList.remove('on');$('#side').classList.remove('on');
  $('#menu').classList.add('on');$('#recDemo').textContent='';for(const key of duels)$('#rec'+key.toUpperCase()).textContent=best[key]!=null?`Record ${best[key]} s`:'';
  $('#menuNote').textContent=G.input==='hand'?'Punta una voce con la mano e tienila ferma per un secondo, oppure cliccala.':''}
function setPause(on){on=!!on&&G.state==='play';if(on===!!G.paused)return;G.paused=on;resetInputs();$('#pause').classList.toggle('on',on);if(on){player.endAll()}}
function rebuildWorld(){cleanup();world.dispose();world=new World(scene,arena);connectWorld()}
$('#infBtn').onclick=()=>{infOn=!infOn;player.infinite=infOn;$('#infBtn').textContent='Energia infinita: '+(infOn?'sì':'no');$('#infBtn').setAttribute('aria-pressed',String(infOn))};
$('#mBack').onclick=()=>{$('#menu').classList.remove('on');$('#start').classList.add('on');G.state='start'};
$('#mLab').onclick=()=>go('lab');
$('#calHead').onclick=()=>{player.endAll();Mano.calibrateHead(!Mano.calibratingHead)};
addEventListener('blur',()=>{if(G.state==='play')setPause(true)});
$('#bMenu').onclick=goMenu;
$('#pauseBtn').onclick=()=>setPause(true);$('#resumeBtn').onclick=()=>setPause(false);$('#pmenuBtn').onclick=()=>goMenu();$('#menuBtn').onclick=goMenu;
// per Riprova serve la chiave dell'ultima modalità
const arenas=document.querySelectorAll('.arenas button');
function markArena(){
  for(const b of arenas)b.setAttribute('aria-pressed',String(b.id===arena));
}
for(const b of arenas)b.onclick=()=>{
  if(arena===b.id)return;
  arena=b.id;
  rebuildWorld();
  markArena();
  store.set('arena',arena);
};
markArena();
let lastKey='demo';
function go(k){lastKey=k;startMode(k)}
$('#mDemo').onclick=()=>{if(world.pct()>.6)rebuildWorld();go('demo')};for(const key of duels)$('#m'+key.toUpperCase()).onclick=()=>go(key);
$('#bRetry').onclick=()=>{if(lastKey==='demo')rebuildWorld();go(lastKey)};$('#bNext').onclick=()=>go(duels[duels.indexOf(lastKey)+1]);$('#resetBtn').onclick=()=>{sfx.ui();rebuildWorld();go('demo')};

/* ---------------- opzioni e avvio ---------------- */
{const w=$('#colors');for(const [n,c] of COLORS){const b=document.createElement('button');b.type='button';b.title=n;b.textContent=n;b.setAttribute('aria-label','Energia '+n);b.style.setProperty('--c',c);b.setAttribute('aria-pressed',String(c===color));
  b.onclick=()=>{color=c;store.set('color',c);player.setColor(c);document.documentElement.style.setProperty('--acc',c);w.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))};w.append(b)}
 const s=$('#sens');s.value=Mano.sens.v;s.oninput=()=>{Mano.sens.v=+s.value;store.set('sens',Mano.sens.v)};
 $('#recal').onclick=()=>{Mano.resetCal();$('#recal').textContent='Calibrazione azzerata: si rifà al prossimo avvio'}}
$('#bMouse').onclick=()=>{sfx.init();G.input='mouse';$('#start').classList.remove('on');goMenu()};
$('#bHand').onclick=async()=>{sfx.init();$('#err').textContent='';const L=$('#loading');L.classList.add('on');
  try{await Mano.startHand((t,p,sub)=>{if(t)$('#ltxt').textContent=t;if(p!=null)$('#lbar').style.width=p+'%';$('#lsub').textContent=sub||''});
    L.classList.remove('on');$('#start').classList.remove('on');$('#cam').classList.add('on');G.input='hand';
    if(!Mano.hasCal())Mano.Calib.start(msg=>{goMenu();banner(msg,'',2.4)});else goMenu()}
  catch(e){L.classList.remove('on');console.warn(e);const blocked=e&&(e.name==='NotAllowedError'||e.name==='SecurityError'||e.name==='NoMedia');
    $('#err').textContent=blocked?'La webcam è bloccata in questa pagina. Se la stai guardando dentro Claude, apri il gioco dal suo indirizzo web e consenti la fotocamera. Intanto puoi giocare con mouse e tastiera.'
      :e&&e.name==='NotFoundError'?'Nessuna webcam trovata. Puoi giocare con mouse e tastiera.':'Non sono riuscito ad avviare il riconoscimento delle mani ('+(e&&e.message||e)+'). Riprova o gioca con mouse e tastiera.'}};
$('#calSkip').onclick=()=>Mano.Calib.end('Calibrazione saltata');

/* menu con la mano: si punta e si tiene fermo un secondo */
let dwEl=null,dwT=0;
function handCursor(dt){const cur=$('#cur'),I=Mano.I,active=G.input==='hand'&&(G.state!=='play'||G.paused)&&I.seen&&I.hands.length;
  cur.classList.toggle('on',!!active);if(!active){if(dwEl){dwEl.querySelector('.dw')?.remove();dwEl=null}return}
  const h=I.hands.reduce((a,b)=>b.size>a.size?b:a),x=(I.dito?I.dito.x:h.cx)*innerWidth,y=(I.dito?I.dito.y:h.cy)*innerHeight;cur.style.left=x+'px';cur.style.top=y+'px';
  const el=document.elementFromPoint(x,y),b=el&&el.closest('button.dwell');
  if(b!==dwEl){if(dwEl)dwEl.querySelector('.dw')?.remove();dwEl=b;dwT=0;if(b){const s=document.createElement('span');s.className='dw';b.append(s)}}
  if(b&&b.offsetParent){dwT+=dt;b.querySelector('.dw').style.width=Math.min(100,dwT/1.1*100)+'%';if(dwT>1.1){dwT=-9;sfx.ui();b.querySelector('.dw')?.remove();dwEl=null;b.click()}}}

/* ---------------- ciclo ---------------- */
function mobility(dt,inp){
  travel.tick(dt);
  const k=M.keys, motion=Mano.motion;
  const axis=(plus,minus)=>Number(!!k[plus])-Number(!!k[minus]);
  const keys={x:axis('KeyD','KeyA'),y:axis('KeyE','KeyC'),z:axis('KeyS','KeyW')};
  const idle=player.mode==='idle'&&!struggle&&!G.mode.won;
  const free=idle&&['nessuna','libera'].includes(inp.pose)&&!inp.disco&&!inp.events.some(e=>e.t!=='teleport');
  const drive=free?(inp.mouse?(keys.x||keys.y||keys.z?keys:null):motion.drive):null;
  const enemy=foes[0]?.alive?foes[0].pos():null;
  travel.move(dt,world,CAM0,drive,enemy);
  if(drive&&Math.hypot(travel.v.x,travel.v.y,travel.v.z)>.4&&Math.random()<dt*38){
    const p=player.camPt(Math.random()<.5?-1.35:1.35,rand(-.75,.75),-1.6);
    fx.spark.emit(p,V(0,0,4),.045,0,.33,.84,player.color.clone().multiplyScalar(2));
  }
  if(free&&inp.events.some(e=>e.t==='teleport')&&travel.blink(world,CAM0,enemy,player)){
    if(foes[0]?.state==='move')foes[0].redirect(CAM0);
    $('#hud').animate([{boxShadow:'inset 0 0 75px #6cfdff'},{boxShadow:'inset 0 0 0 transparent'}],{duration:320});
    fx.flashA=.36;sfx.beep(1180);G.stats.blinks=(G.stats.blinks||0)+1;
  }
  camera.position.copy(CAM0);camera.updateMatrixWorld();
  const jumpHeld=!inp.mouse&&motion.kind==='salto'&&motion.latched;
  const outside=!inp.mouse&&inp.hands.some(h=>h.two)&&motion.kind!=='salto';
  const dot=$('#flightDot');
  dot.hidden=!drive||inp.mouse;
  if(!dot.hidden)dot.style.transform='translate('+drive.x*25+'px,'+(-drive.y*25)+'px)';
  const flight=drive?.z<-.1?'Volo · Avanti':drive?.z>.1?'Volo · Indietro':
    drive&&(drive.x||drive.y)?'Volo':'Volo · Fermo';
  const status=Mano.calibratingHead?'Calibrazione':travel.notice?travel.message:travel.cooldown?'Salto · '+travel.cooldown.toFixed(1)+' s':
    jumpHeld?'Rilassa la mano':outside?'Porta le due dita alla fronte':drive?flight:!inp.mouse&&motion.kind?(motion.kind==='salto'?'Teletrasporto':'Volo')+' '+Math.round(motion.progress*100)+'%':
    inp.mouse?'WASD · E/C quota · T salto':inp.seen?'Un palmo per volare · Due dita alla fronte':'Mani fuori campo';
  $('#mobility').textContent=status;

}

// Risoluzione di rendering adattiva, indipendente dal flusso della webcam.
let fps=0,cameraRate=0,frames=0,windowStart=performance.now(),fast=0;
const maxRatio=renderer.getPixelRatio();
function budget(now){
  frames++;
  if(now-windowStart<2000)return;
  cameraRate=Math.round((Mano.I.samples||0)*1000/(now-windowStart));Mano.I.samples=0;
  fps=Math.round(frames*1000/(now-windowStart));frames=0;windowStart=now;
  fast=fps>48?fast+1:0;
  const ratio=renderer.getPixelRatio();
  const next=clamp(ratio+(fps<25?-.2:fast>=3?.1:0),Math.min(isTouch?.6:.8,maxRatio),maxRatio);
  if(next!==ratio){
    renderer.setPixelRatio(next);composer.setPixelRatio(next);fast=0;
  }
  if(isTouch)bloom.enabled=next>.8;
}
let last=performance.now(),curInp=inpM;G.timers=[];
function frame(now){budget(now);const dt=Math.min(.05,(now-last)/1000);last=now;step(dt);composer.render();requestAnimationFrame(frame)}
function step(dt){G.time+=dt;
  if(G.input==='hand'){Mano.I.mode=G.state==='play'&&!G.paused?player.mode:'menu';Mano.detect();Mano.expire(performance.now()/1000);Mano.camWatch(true)}
  const inp=curInp=G.input==='hand'?handIntent(dt):mouseIntent(dt);
  handCursor(dt);
  const play=G.state==='play'&&!G.paused;
  G.hitStop=Math.max(0,G.hitStop-dt);const gdt=play?dt:0;
  for(let i=G.timers.length-1;i>=0;i--){const t=G.timers[i];t.t-=gdt;if(t.t<=0){G.timers.splice(i,1);t.fn()}}
  if(play){player.targets=()=>[...foes,...fx.balls.filter(b=>b.owner==='enemy'&&b.big&&b.alive).map(b=>({alive:b.alive,r:b.r*1.2,pos:()=>b.g.position.clone(),hit:d=>{b.hp=(b.hp??30)-d;if(b.hp<=0&&b.alive){boom(b,b.g.position.clone());G.stats.intercettati=(G.stats.intercettati||0)+1}}}))];
    mobility(dt,inp);
    player.update(dt,inp,!(G.mode.won));if(struggle){struggle.update(dt,inp.pump);if(struggle){$('#strugB').style.left=(struggle.s*100)+'%';$('#strugS').textContent=G.input==='hand'?'Spingi le mani avanti e indietro!':'Clicca rapidamente (o Spazio)!'}}
    for(const e of foes)e.update(dt);G.mode.update(dt);updBalls()}
  else if(G.state==='result'){for(const e of foes)e.update(dt);updBalls()}
  if(warnT>0){warnT-=dt;if(warnT<=0)$('#warn').classList.remove('on')}
  if(play)weather(world,fx,dt,CAM0);
  world.update(dt);fx.update(dt);
  // camera: piccolo ondeggiamento e tremore delle esplosioni
  G.shake=Math.max(0,G.shake-dt*1.8);const sh=G.shake*G.shake*.09;
  camera.position.set(CAM0.x+rand(-1,1)*sh,CAM0.y+rand(-1,1)*sh,CAM0.z);
  const ax=G.state==='play'?inp.aim.x:0,ay=G.state==='play'?inp.aim.y:0;
  G.lookUp=lerp(G.lookUp||0,player.mode==='sphere'&&G.state==='play'?.2:0,1-Math.exp(-dt*2.5));
  if(play&&foes[0]?.alive){
    const offset=foes[0].pos().clone().sub(CAM0),k=1-Math.exp(-dt*3);
    followY=lerp(followY,clamp(Math.atan2(-offset.x,-offset.z)*.65,-.84,.84),k);
    followX=lerp(followX,clamp(Math.atan2(offset.y,Math.hypot(offset.x,offset.z))*.72,-.65,.65),k);
  }
  camera.rotation.set(followX+(foes.length?.025:-.13)+G.lookUp+ay*.05+Math.sin(G.time*.4)*.003+rand(-1,1)*sh*.15,followY-ax*.06+Math.sin(G.time*.3)*.004,rand(-1,1)*sh*.1);
  if(G.state==='menu'||G.state==='start'){camera.rotation.y=Math.sin(G.time*.08)*.25}
  updHud(dt,inp)}
requestAnimationFrame(frame);
window.__A={travel,P:Mano,sim:(sec,dt=1/30)=>{for(let t=0;t<sec;t+=dt)step(dt)},G,I:Mano.I,cam:Mano.cam,processHands:Mano.processHands,player,get world(){return world},fx,foes:()=>foes,go,goMenu,setPause,camera,scene,M,VERSIONE,get struggle(){return struggle}};

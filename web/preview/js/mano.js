// Riconoscimento della mano: motore di Starblade (MediaPipe, calibrazione, controllo della webcam)
// più un riconoscitore di POSE A DUE MANI per le tecniche energetiche.
import {clamp,lerp,$} from './util.js';
import {sfx} from './audio.js';
import {Motion,twoFingers} from './mobilita.js';
import {store} from './stato.js';

// librerie: dentro il sito, oppure (anteprima Claude) quelle già pubblicate con Starblade
const MP=(window.AURA_VENDOR||new URL('vendor/',location.href).href)+'mediapipe';
const MODEL_LOCALE=MP+'/hand_landmarker.task';
// nell'anteprima Claude i file .task non si possono pubblicare: si usa la copia di Starblade
const MODEL_REMOTO='https://frankmaso.github.io/starblade/vendor/mediapipe/hand_landmarker.task';
// MediaPipe invierebbe statistiche d'uso a Google: le fermiamo (come in Starblade)
{const f=window.fetch.bind(window);window.fetch=(u,o)=>{try{if(new URL(u instanceof Request?u.url:String(u),location.href).hostname==='odml.pa.googleapis.com')return Promise.resolve(new Response(null,{status:204}))}catch(e){/* indirizzo non valido */}return f(u,o)}}

export const video=$('#vid');
const camc=$('#camc'),camg=camc.getContext('2d');
let landmarker=null,lastVT=-1;
const HC=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];

/* ---------- analisi di una mano (da Starblade, con dita singole e orientamento del palmo) ---------- */
function analyze(lm,wl,asp){
  const P=i=>[(1-lm[i].x)*asp,lm[i].y],dd=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const w=P(0);let ext=0;for(const [t,p] of [[8,6],[12,10],[16,14],[20,18]])if(dd(P(t),w)>dd(P(p),w)*1.1)ext++;
  const size=(dd(w,P(9))+dd(P(5),P(17)))/2;
  let cx=0,cy=0;for(const i of [0,5,9,13,17]){cx+=1-lm[i].x;cy+=lm[i].y}cx/=5;cy/=5;
  const Q=wl?(i=>[wl[i].x,wl[i].y,wl[i].z]):(i=>[P(i)[0],P(i)[1],0]),d3=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]),W=Q(0);
  // piegatura 3D per dito (punta-polso / nocca-polso): non dipende da come è girata la mano
  const fc=[[8,5],[12,9],[16,13],[20,17]].map(([t,m])=>d3(Q(t),W)/(d3(Q(m),W)||1));
  const cr=(fc[0]+fc[1]+fc[2]+fc[3])/4;
  const gap=d3(Q(4),Q(8))/(d3(W,Q(9))||1);
  // normale del palmo: |nz| alto = palmo (o dorso) verso la webcam, basso = mano di taglio
  const a=Q(5),b=Q(17),ax=a[0]-W[0],ay=a[1]-W[1],az=a[2]-W[2],bx=b[0]-W[0],by=b[1]-W[1],bz=b[2]-W[2];
  const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx,nl=Math.hypot(nx,ny,nz)||1;
  const tip=[1-lm[8].x,lm[8].y];
  // indice verso l'alto: la punta sta ben sopra la nocca
  const up=P(5)[1]-P(8)[1]>dd(P(0),P(5))*.55;
  return{ext,size,cx,cy,cr,fc,gap,nz:Math.abs(nz/nl),tip,up,asp,middleUp:P(9)[1]-P(12)[1]>size*.45}}

/* ---------- calibrazione (stessi tre gesti di Starblade: pugno, mano aperta, mano a C) ---------- */
const CAL0={cf:.95,cg:1.45,co:1.95,gf:.35,gg:.75};
let CAL=store.get('calib',null)||store.getStarblade('calib');
export let TH;
function setTH(){const c=CAL||CAL0;TH={t1:(c.cf+c.cg)/2,t2:(c.cg+c.co)/2,g:(c.gf+c.gg)/2,ext:c.cf+(c.co-c.cf)*.62,curl:c.cf+(c.co-c.cf)*.38}}setTH();
export const hasCal=()=>!!CAL;
export function resetCal(){CAL=null;store.set('calib',null);setTH()}
function handState(h){if(h.cr>=TH.t2||h.ext>=4&&h.cr>TH.t1)return'open';if(h.cr>TH.t1)return h.gap>TH.g?'grip':'mid';return'fist'}
function isPoint(h){return h.fc[0]>TH.ext&&Math.max(h.fc[1],h.fc[2],h.fc[3])<TH.curl+.12}
export const Calib={active:false,step:0,n:0,S:[[],[],[]],done:null,
  steps:[['fist','Chiudi il pugno','Tienilo fermo davanti alla webcam'],['open','Apri la mano','Dita ben distese, palmo verso la webcam'],['grip','Mano a coppa','Dita piegate insieme, pollice staccato: come per contenere una sfera di energia']],
  start(done){this.active=true;this.step=0;this.n=0;this.S=[[],[],[]];this.done=done;$('#calib').classList.add('on');this.show()},
  show(){const st=this.steps[this.step];$('#calTxt').textContent=st[1];$('#calSub').textContent=st[2];$('#calBar').style.width='0%';
    [...$('#calSteps').children].forEach((e,i)=>{e.className=i<this.step?'ok':i===this.step?'on':''})},
  feed(hs){if(!this.active||!hs.length)return;const k=this.steps[this.step][0];
    let h=hs.reduce((a,b)=>b.size>a.size?b:a);
    if(k==='fist'){h=hs.find(x=>x.ext<=1);if(!h)return}else if(k==='open'){h=hs.find(x=>x.ext>=4);if(!h)return}
    this.S[this.step].push({cr:h.cr,gap:h.gap});this.n++;$('#calBar').style.width=Math.min(100,this.n/24*100)+'%';
    if(this.n>=24){sfx.beep(1200+this.step*300);this.step++;this.n=0;if(this.step>=3)this.finish();else this.show()}},
  finish(){const med=(a,f)=>{const v=a.map(f).sort((x,y)=>x-y);return v[v.length>>1]};
    const c={cf:med(this.S[0],x=>x.cr),co:med(this.S[1],x=>x.cr),cg:med(this.S[2],x=>x.cr),gf:med(this.S[0],x=>x.gap),gg:med(this.S[2],x=>x.gap)};
    const ok=c.cf<c.cg-.08&&c.cg<c.co-.08&&c.gg>c.gf+.08;
    if(ok){CAL=c;store.set('calib',c)}
    setTH();this.end(ok?'Calibrazione completata':'Gesti poco distinti: uso i valori standard')},
  end(msg){this.active=false;$('#calib').classList.remove('on');const d=this.done;this.done=null;if(d)d(msg)}};

/* ---------- riconoscitore delle pose energetiche ----------
   Pose a due mani:  coppa (mani a coppa quasi a toccarsi: carica l'onda) · spinta (mani unite, palmi aperti avanti: rilascio)
                     sfera (mani aperte sopra la testa, ben distanziate) · guardia (due pugni vicini) · carica (due pugni lontani)
   Mano singola:     colpo (pugno = colpo pronto, poi mano aperta = parte)
                     disco (pugno con l'indice verso l'alto: il disco si forma; mano spinta avanti = lancio)
   Eventi: colpo · lancio (disco) · schianto (mani abbassate dopo la sfera) */
export const I={seen:false,n:0,pose:'nessuna',raw:'nessuna',rawSince:0,since:0,aim:{x:0,y:-.1},hands:[],dito:null,events:[],side:false,push:1,base:0,pump:0,
  slots:[{x:.3,fc:0,armT:-9,ptT:-9,seen:-9},{x:.7,fc:0,armT:-9,ptT:-9,seen:-9}],ptC:0,last:-9,status:'—',
  disco:null,sfEnd:-9,D:{hold:false,base:0,last:null,lostT:0},S:null};
export const sens={v:store.get('sens',1.15)};
function rawPose(hs,now){
  if(hs.length<2)return hs.length?'libera':'nessuna';
  const [a,b]=hs,s=(a.size+b.size)/2,d=Math.hypot((a.cx-b.cx)*a.asp,a.cy-b.cy)/s,sa=a.st,sb=b.st;
  const open=h=>h.st==='open',fist=h=>h.st==='fist',my=(a.cy+b.cy)/2;
  // LA DISTANZA tra le mani separa le due tecniche (in mezzo non succede niente):
  //  Sfera Titanica: mani aperte sopra la testa, BEN DISTANZIATE
  //  Onda Primaria:  coppa con le mani MOLTO VICINE, quasi a toccarsi
  // l'onda già partita si guida anche alzando le mani: resta spinta
  if(I.pose==='spinta'&&a.st==='open'&&b.st==='open'&&d<3.6&&(a.nz+b.nz)/2>.45)return'spinta';
  const inS=I.pose==='sfera',high=inS?my<.46:a.cy<.4&&b.cy<.4;
  if(high&&!fist(a)&&!fist(b)&&(open(a)||open(b))&&d>(inS?2.6:3.4))return'sfera';
  const together=d<3.3;
  if(fist(a)&&fist(b))return together?'guardia':'carica';
  if(together){const facing=(a.nz+b.nz)/2>.55;
    if(open(a)&&open(b)&&facing)return'spinta';
    if((sa!=='open'||sb!=='open'||!facing)&&d<2.4&&I.pose!=='sfera'&&now-I.sfEnd>.8)return'coppa'}
  return'libera'}
export const motion=new Motion(store.get('head',undefined));
export let calibratingHead=false;
let headSample=null;
export function calibrateHead(on){
  calibratingHead=on;
  headSample=null;
  clearTracking();I.fromFlight=false;I.S=null;motion.blockUntil=0;
}
function clearTracking(){
  motion.lost();motion.release=null;
  I.seen=false;I.n=0;I.hands=[];I.dito=null;I.disco=null;I.D.hold=false;
  I._s=0;I.base=0;I.pump=0;
  I.raw='nessuna';I.pointAt=null;I.ptC=0;I.events.length=0;
  I.status='mano non vista';headSample=null;
  for(const slot of I.slots){slot.armT=-9;slot.fc=0}
  setPose('nessuna',performance.now()/1000);
  chips([]);
}
// tempo massimo tra due rilevamenti prima di dare la mano per persa: si adatta al ritmo reale
// del dispositivo (su telefoni lenti i rilevamenti arrivano anche ogni 200-300 ms)
export function expire(now){
  const lim=Math.min(.75,Math.max(.22,(I.detDt||0)*2.6));
  if(I.seen&&now-I.last>lim){clearTracking();$('#camstat').textContent='Segnale assente'}
}
function processHands(res,now=performance.now()/1000){
  expire(now);
  const lms=res.landmarks||[],wls=res.worldLandmarks||[];
  if(!lms.length){clearTracking();return}
  if(lms.length<I.n)clearTracking();
  const asp=(video.videoWidth||640)/(video.videoHeight||480);
  const hs=lms.map((lm,i)=>analyze(lm,wls[i],asp)).slice(0,2);
  if(Calib.active){Calib.feed(hs);I.status='calibrazione';return}
  if(hs.some(h=>!Number.isFinite(h.cr)||!(h.size>.025)||h.cx<0||h.cx>1||h.cy<0||h.cy>1)){
    clearTracking();I.status='Avvicina le mani';return;
  }
  for(const h of hs){h.st=handState(h);h.point=isPoint(h);h.two=twoFingers(h,TH)}
  hs.sort((a,b)=>a.cx-b.cx);
  I.last=now;I.seen=true;I.n=hs.length;I.hands=hs;
  // slot sinistra/destra per riconoscere il "colpo" di ciascuna mano
  const ass=hs.length===2?[0,1]:[Math.abs(hs[0].cx-I.slots[0].x)<Math.abs(hs[0].cx-I.slots[1].x)?0:1];
  // pompaggio (per lo scontro di onde): quanto si muovono avanti-indietro le mani
  const s0=hs.reduce((a,h)=>a+h.size,0)/hs.length,c0=hs.reduce((a,h)=>a+h.cx,0)/hs.length,c1=hs.reduce((a,h)=>a+h.cy,0)/hs.length;
  if(I._s){I.pump+=Math.min(.25,Math.abs(s0-I._s)/s0*1.4+Math.hypot(c0-I._cx,c1-I._cy)*1.2)}I._s=s0;I._cx=c0;I._cy=c1;
  if(calibratingHead){
    const sign=hs.find(h=>h.two&&h.tip[1]<.5&&h.tip[1]>=0);
    if(!sign)headSample=null;
    else{
      const [x,y]=sign.tip;
      if(!headSample||Math.hypot(x-headSample.x,y-headSample.y)>.055)headSample={x,y,now};
      if(now-headSample.now>=.7){
        motion.head={x,y};store.set('head',motion.head);calibrateHead(false);
        motion.latched=true;sfx.beep(920);
      }
    }
    I.status=sign?'Tieni fermo…':'Due dita alla fronte';
    return;
  }
  if(motion.kind==='volo')I.fromFlight=true;
  // Un pugno che si apre è un colpo rapido, anche all'altezza del petto.
  if(hs.length===1&&hs[0].st==='open'&&now-I.slots[ass[0]].armT<1)
    motion.blockUntil=now+.4;
  const action=motion.sample(hs,now,I.mode||'idle');
  if(action)I.events.push({t:action});
  const reserved=motion.kind||hs.some(h=>h.two);
  let raw=reserved?'libera':rawPose(hs,now);
  // Riunire i palmi per uscire dal volo non è una spinta.
  if(I.fromFlight){
    if(raw==='spinta'&&I.mode!=='charge'&&I.mode!=='beam')raw='libera';
    if(raw==='coppa'||!hs.every(h=>h.st==='open'))I.fromFlight=false;
  }
  if(raw!==I.raw){I.raw=raw;I.rawSince=now}
  if(raw==='libera'||now-I.rawSince>=.032)setPose(raw,now);
  const together=I.pose==='coppa'||I.pose==='spinta'||I.pose==='guardia';
  const busy=I.mode==='sphere'||reserved||together||I.pose==='sfera'||I.pose==='carica'||raw==='sfera'||raw==='spinta';
  // colpo: il pugno "arma" il colpo per 1 s (si vede la sfera nella mano), appena la mano si apre parte.
  // Basta un fotogramma di mano aperta: risponde subito.
  hs.forEach((h,k)=>{const sl=I.slots[ass[k]];sl.x=h.cx;sl.seen=now;
    if(h.point&&h.up)sl.ptT=now;
    if(busy){sl.armT=-9;sl.fc=0}
    else if(h.st==='fist'&&!h.point){if(!sl.fc)sl.fistAt=now;sl.fc++;if(now-sl.fistAt>=.04)sl.armT=now}else sl.fc=0;
    const armed=now-sl.armT<1&&now-sl.ptT>.5;
    h.armed=armed&&h.st!=='open';
    if(h.st==='open'&&armed&&!busy){sl.armT=-9;I.events.push({t:'colpo',x:h.cx,y:h.cy,h:ass[k]})}});
  // indice teso (puntatore dei menu) e disco: indice verso l'alto
  const ph=!reserved&&!together&&I.pose!=='sfera'?hs.find(h=>h.point):null;
  I.ptC=ph?I.ptC+1:0;I.dito=ph&&I.ptC>=3?{x:ph.tip[0],y:ph.tip[1],cx:ph.cx,cy:ph.cy}:null;
  const uh=!busy?hs.find(h=>h.point&&h.up):null,D=I.D;if(!uh)I.pointAt=null;else I.pointAt??=now;
  if(uh&&now-I.pointAt>=.09){
    if(!D.hold){D.hold=true;D.base=uh.size}
    D.lostT=0;D.last={cx:uh.cx,cy:uh.cy,size:uh.size,x:uh.tip[0],y:uh.tip[1]};I.disco={x:uh.tip[0],y:uh.tip[1]};
    // spinta in avanti anche tenendo il dito su: la mano cresce di colpo
    if(uh.size>D.base*1.2){I.events.push({t:'lancio',dx:0,dy:0});D.hold=false;I.disco=null;I.pointAt=now+.25}
    else D.base=lerp(D.base,uh.size,.08)}
  else if(D.hold&&reserved){D.hold=false;I.disco=null}
  else if(D.hold){if(!D.lostT)D.lostT=now;const L=D.last;
    const h=hs.reduce((a,b)=>Math.abs(b.cx-L.cx)<Math.abs(a.cx-L.cx)?b:a);
    const gr=h.size/L.size,dx=h.cx-L.cx,dy=h.cy-L.cy;
    // indice perso + movimento (avanti = la mano cresce, oppure uno spostamento deciso) = lancio
    if(gr>1.1||Math.hypot(dx*h.asp,dy)>.08){I.events.push({t:'lancio',dx,dy});D.hold=false;I.disco=null}
    else if(now-D.lostT>1.2){D.hold=false;I.disco=null}}
  // Memorizza la quota alta, senza inseguire la discesa. Accetta mani sfalsate
  // e brevi assenze, ma richiede entrambe le mani visibili per confermare.
  if(I.S&&(now-I.S.last>.6||now-I.S.high>2.2))I.S=null;
  if(hs.length===2){
    const [a,b]=hs;
    if(I.pose==='sfera'&&raw==='sfera'){
      I.S??={left:a.cy,right:b.cy};
      I.S.left=Math.min(I.S.left,a.cy);
      I.S.right=Math.min(I.S.right,b.cy);
      I.S.high=now;
    }
    if(I.S){
      const S=I.S;
      S.last=now;
      const downA=a.cy-S.left,downB=b.cy-S.right;
      if(raw!=='sfera'&&c1>.435&&downA>.075&&downB>.075&&downA+downB>.24){
        I.events.push({t:'schianto'});
        I.S=null;
        setPose('libera',now);
        I.raw='libera';
      }
    }
  }
  // mira: centro delle mani coinvolte
  let ax=c0,ay=c1;if(I.dito){ax=I.dito.x;ay=I.dito.y}
  else if(I.pose==='libera'&&hs.length===2){const ev=I.events.filter(e=>e.t==='colpo').pop();if(ev){ax=ev.x;ay=ev.y}}
  const k=sens.v*1.35;const tx=clamp((ax-.5)*2*k,-1,1),ty=clamp((.5-ay)*2*k+.05,-1,1);if(Number.isFinite(tx)&&Number.isFinite(ty))I.aimT={x:tx,y:ty};
  // postura: coppa portata al fianco (o in basso) e spinta in avanti verso lo schermo
  if(I.pose==='coppa'){I.side=false;I.base=I.base?lerp(I.base,s0,.15):s0;I.push=1}
  else if(I.pose==='spinta'){I.push=I.base?s0/I.base:1}
  else if(I.pose!=='spinta')I.base=0;
  if(motion.kind){I.aimT={x:0,y:0}}
  chips(hs);
  I.status={nessuna:'—',libera:'mani libere',coppa:'coppa: carica',spinta:'spinta!',sfera:'mani in alto',guardia:'guardia',carica:'aura!'}[I.pose]+(I.disco?' · disco':I.dito?' · indice teso':'')+(hs.some(h=>h.armed)?' · colpo pronto':'')}
function setPose(p,now){if(p!==I.pose){if(I.pose==='sfera')I.sfEnd=now;I.pose=p;I.since=now}}
export function aimTick(dt){if(!I.aimT)return;const k=1-Math.exp(-dt*14);I.aim.x=lerp(I.aim.x,I.aimT.x,k);I.aim.y=lerp(I.aim.y,I.aimT.y,k)}

/* etichette vicino alle mani */
const hcEl=[$('#hc0'),$('#hc1')];let chipsOn=true;
export function showChips(v){chipsOn=v;if(!v)hcEl.forEach(e=>e.style.display='none')}
function chips(hs){const lab={nessuna:'',libera:'',coppa:'Coppa',spinta:'Spinta',sfera:'Sfera',guardia:'Guardia',carica:'Aura!'}[I.pose];
  hcEl.forEach((el,i)=>{const h=hs[i];if(!h||!chipsOn){el.style.display='none';return}
    let t=lab,c=I.pose;if(!t){t=h.point?(h.up?'Disco':'Indice'):h.armed?'Colpo pronto':{fist:'Pugno',open:'Aperta',grip:'Coppa',mid:'—'}[h.st];c=h.point?'dito':h.armed?'armato':h.st}
    el.style.display='block';el.textContent=t;el.className='hc '+c;el.style.left=(h.cx*innerWidth)+'px';el.style.top=(h.cy*innerHeight)+'px'})}
function drawPreview(res){
  if(!video.videoWidth)return;
  const w=camc.width,h=Math.round(w*video.videoHeight/video.videoWidth);if(camc.height!==h)camc.height=h;camg.save();camg.translate(w,0);camg.scale(-1,1);camg.drawImage(video,0,0,w,h);camg.restore();
  camg.fillStyle='rgba(0,10,30,.35)';camg.fillRect(0,0,w,h);
  (res&&res.landmarks||[]).forEach(lm=>{camg.strokeStyle='rgba(120,220,255,.9)';camg.lineWidth=2;camg.beginPath();
    for(const [a,b] of HC){camg.moveTo((1-lm[a].x)*w,lm[a].y*h);camg.lineTo((1-lm[b].x)*w,lm[b].y*h)}camg.stroke();
    camg.fillStyle='#fff';for(const p of lm){camg.fillRect((1-p.x)*w-1.5,p.y*h-1.5,3,3)}});
  if(document.body.classList.contains('lab')){
    camg.strokeStyle='#ffdc78';camg.lineWidth=1.5;
    camg.strokeRect((motion.head.x-.31*h/w)*w,(motion.head.y-.155)*h,.62*h,.31*h);
  }
  $('#camstat').textContent=motion.kind||I.status}

/* ---------- webcam: avvio, controllo blocchi e riavvio (come Starblade) ---------- */
let camOK=0,camErr=0,landMake=null,landRebuilding=false,camFrames=0,camSeen=0,lmTs=0;
export const cam={restarting:false,restarts:0,age:()=>performance.now()-camOK,lm:()=>landmarker,setLm:l=>{landmarker=l}};
const RVFC='requestVideoFrameCallback' in HTMLVideoElement.prototype;
if(RVFC){const onF=()=>{camFrames++;camOK=performance.now();video.requestVideoFrameCallback(onF)};video.requestVideoFrameCallback(onF)}
let camTick=0,camMiss=0,camLastF=0;
export function camWatch(active){if(!active||!video.srcObject||document.hidden||cam.restarting)return;const t=performance.now();
  if(t-camTick>400){camOK=Math.max(camOK,t-300);camMiss=0}camTick=t;
  if(camFrames!==camLastF||!RVFC&&video.currentTime!==lastVT){camLastF=camFrames;camMiss=0}else camMiss++;
  const stale=t-camOK;if(stale>700&&video.paused)video.play().catch(()=>{});
  const tr=video.srcObject.getVideoTracks()[0];if((stale>2500&&camMiss>40)||!tr||tr.readyState==='ended')restartCam()}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){camOK=performance.now();if(video.srcObject&&video.paused)video.play().catch(()=>{})}});
export async function restartCam(){if(cam.restarting)return;cam.restarting=true;
  try{const old=video.srcObject;if(old)old.getTracks().forEach(t=>t.stop());
    const st=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
    st.getVideoTracks().forEach(t=>t.addEventListener('ended',()=>restartCam()));video.srcObject=st;await video.play();lastVT=-1;cam.restarts++}
  catch(e){console.warn('Webcam non riavviata',e)}
  camOK=performance.now();cam.restarting=false}
async function rebuildLandmarker(){if(!landMake||landRebuilding)return;landRebuilding=true;try{const l=await landMake();if(l){try{landmarker&&landmarker.close&&landmarker.close()}catch(e){/* già chiuso */}landmarker=l;lmTs=0}}catch(e){console.warn(e)}camErr=0;landRebuilding=false}
export function detect(){
  if(!landmarker||video.readyState<2)return;if(RVFC){if(camFrames===camSeen)return;camSeen=camFrames}else{if(video.currentTime===lastVT)return;lastVT=video.currentTime;camOK=performance.now()}
  let res=null;const ts=lmTs=Math.max(lmTs+1,performance.now());try{res=landmarker.detectForVideo(video,ts);camErr=0}catch(e){if(++camErr>30)rebuildLandmarker();return}
  I.samples=(I.samples||0)+1;
  const tn=performance.now()/1000;if(I.detAt){const d=Math.min(1,tn-I.detAt);I.detDt=I.detDt?I.detDt*.8+d*.2:d}I.detAt=tn;
  processHands(res);drawPreview(res)}
export {processHands};
async function loadModel(onProg){
  for(const url of [MODEL_LOCALE,MODEL_REMOTO]){try{const r=await fetch(url);if(!r.ok)continue;
      const total=+r.headers.get('content-length')||7800000,rd=r.body.getReader(),chunks=[];let got=0;
      for(;;){const {done,value}=await rd.read();if(done)break;chunks.push(value);got+=value.length;onProg(got,total)}
      const buf=new Uint8Array(got);let o=0;for(const c of chunks){buf.set(c,o);o+=c.length}if(got>100000)return buf}catch(e){/* provo il prossimo */}}
  throw new Error('modello della mano non scaricato')}
export async function startHand(ui){
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw Object.assign(new Error('nomedia'),{name:'NoMedia'});
  ui('Avvio la webcam…',5);
  const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
  stream.getVideoTracks().forEach(t=>t.addEventListener('ended',()=>restartCam()));video.srcObject=stream;await video.play();camOK=performance.now();
  ui('Carico il riconoscimento della mano…',15);
  const vision=await import(MP+'/vision_bundle.mjs');
  const files=await vision.FilesetResolver.forVisionTasks(MP+'/wasm');
  ui('Scarico il modello della mano…',30);
  const buf=await loadModel((got,total)=>ui(null,30+60*Math.min(1,got/total),`${(got/1048576).toFixed(1)} di ${(total/1048576).toFixed(1)} MB`));
  ui('Preparo il tracciamento…',95);
  const opts=d=>({baseOptions:{modelAssetBuffer:buf,delegate:d},runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.55,minHandPresenceConfidence:.5,minTrackingConfidence:.5});
  landMake=async()=>{try{return await vision.HandLandmarker.createFromOptions(files,opts('GPU'))}catch(e){return await vision.HandLandmarker.createFromOptions(files,opts('CPU'))}};
  landmarker=await landMake();camOK=performance.now()}

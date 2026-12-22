// Avversari in 3D stilizzato: volumi pieni, muscoli scolpiti, metalli che riflettono il cielo,
// lacche lucide, gemme e occhi luminosi, controluce del colore dell'aura.
// Riferimento artistico: colori, proporzioni, accessori e silhouette della tavola dei personaggi.
// Lo scheletro (articolazioni) è quello che anima nemici.js.
import * as THREE from 'three';
import {dotTex} from './util.js';

const tau=Math.PI*2;
// su telefoni e tablet modelli più leggeri (meno sezioni), stessa forma
const LOW=typeof matchMedia!=='undefined'&&matchMedia('(pointer:coarse)').matches;
const V3=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
// tipo di superficie: colore, metallo, ruvidità, luce propria
const K=(c,m=0,r=.6,lit=0)=>({c:new THREE.Color(c),m,r,lit});

// Ambiente riflesso dai personaggi: cielo, orizzonte caldo, sole e due pannelli chiari
// che disegnano riflessi netti su oro e lacche.
const ENV=(()=>{
  const W=512,H=256,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');
  const gr=g.createLinearGradient(0,0,0,H);
  gr.addColorStop(0,'#3f6fb8');gr.addColorStop(.38,'#a9c8ee');gr.addColorStop(.5,'#f3e6cf');gr.addColorStop(.56,'#c99a6c');gr.addColorStop(1,'#3a2618');
  g.fillStyle=gr;g.fillRect(0,0,W,H);
  for(const [x,y,rx,ry] of [[60,70,70,9],[180,52,90,8],[330,80,60,10],[430,60,80,7],[260,95,50,6]]){
    g.fillStyle='rgba(255,255,255,.28)';g.beginPath();g.ellipse(x,y,rx,ry,0,0,tau);g.fill();
  }
  const s=g.createRadialGradient(150,55,0,150,55,46);s.addColorStop(0,'rgba(255,252,240,1)');s.addColorStop(.3,'rgba(255,240,210,.8)');s.addColorStop(1,'rgba(255,240,210,0)');
  g.fillStyle=s;g.fillRect(0,0,W,H);
  g.fillStyle='rgba(255,255,255,.95)';g.fillRect(330,40,26,50);g.fillRect(20,70,14,34);
  const t=new THREE.CanvasTexture(c);t.mapping=THREE.EquirectangularReflectionMapping;t.colorSpace=THREE.SRGBColorSpace;
  return t;
})();

function joint(parent,x,y,z){const b=new THREE.Group();b.position.set(x,y,z);parent.add(b);return b}

function materials(o){
  const flare={value:0};
  const rimC={value:new THREE.Color(o.aura).lerp(new THREE.Color(1,1,1),.3).multiplyScalar(.9)};
  const body=new THREE.MeshStandardMaterial({vertexColors:true,envMap:ENV,envMapIntensity:1.1});
  body.onBeforeCompile=s=>{
    s.uniforms.flare=flare;s.uniforms.rimC=rimC;
    s.vertexShader='attribute float glow; attribute vec2 mr; varying float vGlow; varying vec2 vMR;\n'+
      s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvGlow=glow;vMR=mr;');
    s.fragmentShader='uniform float flare; uniform vec3 rimC; varying float vGlow; varying vec2 vMR;\n'+s.fragmentShader
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=vMR.y;')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=vMR.x;')
      // controluce del colore dell'aura sui bordi, gemme/occhi luminosi, lampo quando colpito
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+
        'float fres=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);\n'+
        'totalEmissiveRadiance+=vColor.rgb*vGlow+vec3(flare)+rimC*fres;');
  };
  return {body,flare,rimC};
}

// Catmull-Rom sui punti di un percorso [x,y,z,w,d]: profili morbidi; le punte (raggio 0) restano punte
function smoothPts(P,sub){
  if(P.length<3||sub<2)return P;
  const cr=(a,b,c,d,t)=>.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t),out=[];
  for(let i=0;i<P.length-1;i++){
    const a=P[Math.max(0,i-1)],b=P[i],c=P[i+1],d=P[Math.min(P.length-1,i+2)];
    out.push(b);
    for(let k=1;k<sub;k++){const t=k/sub;
      out.push(b.map((_,j)=>{const v=cr(a[j],b[j],c[j],d[j],t);
        if(j<3)return v;const lo=Math.min(b[j],c[j]),hi=Math.max(b[j],c[j]);
        return c[j]===0?Math.max(0,Math.min(hi,v)):Math.max(lo*.85,Math.min(hi*1.12,v))}))}
  }
  out.push(P[P.length-1]);return out;
}

// Costruttore di pezzi
function sculpt(bone,M){
  const pos=[],col=[],glw=[],mr=[],soft=[],part=[];let pid=0;
  function vert(p,k,lit,sm,id){pos.push(p[0],p[1],p[2]);col.push(k.c.r,k.c.g,k.c.b);glw.push(lit??k.lit);mr.push(k.m,k.r);soft.push(sm);part.push(id)}
  const tri=(a,b,c,ka,kb,kc,lit,sm,id)=>{vert(a,ka,lit,sm,id);vert(b,kb,lit,sm,id);vert(c,kc,lit,sm,id)};
  // tubo a sezione ellittica lungo un percorso; paint(x,y,z,lato,fronte) può cambiare il tipo per vertice
  function tube(k,pts,{n=8,ref=[0,0,1],lit,flat=false,loop=false,paint,sub=3}={}){
    const id=++pid;
    if(!flat){n=LOW?Math.max(8,Math.round(n*1.25)):Math.max(12,Math.round(n*2));if(!loop)pts=smoothPts(pts,LOW?Math.min(sub,2):sub)}
    const P=pts.map(q=>V3(q[0],q[1],q[2])),R=V3(...ref),L=P.length;
    const rings=P.map((c,j)=>{
      const a=P[loop?(j-1+L)%L:Math.max(0,j-1)],b=P[loop?(j+1)%L:Math.min(L-1,j+1)];
      const T=b.clone().sub(a).normalize();
      const A=R.clone().addScaledVector(T,-R.dot(T));
      if(A.lengthSq()<1e-8){const Q=V3(T.y,T.z,T.x);A.copy(Q).addScaledVector(T,-T.dot(Q))}
      A.normalize();const B=T.clone().cross(A);
      return Array.from({length:n},(_,i)=>{const t=i*tau/n,sn=Math.sin(t),cs=Math.cos(t);
        const p=c.clone().addScaledVector(B,pts[j][3]*sn).addScaledVector(A,pts[j][4]*cs).toArray();
        return {p,k:(paint&&paint(p[0],p[1],p[2],sn,cs))||k}});
    });
    const sm=flat?0:1;
    for(let j=1;j<(loop?L+1:L);j++){const a=rings[j-1],b=rings[j%L];
      for(let i=0;i<n;i++){const q=(i+1)%n;
        tri(a[i].p,a[q].p,b[i].p,a[i].k,a[q].k,b[i].k,lit,sm,id);
        tri(a[q].p,b[q].p,b[i].p,a[q].k,b[q].k,b[i].k,lit,sm,id)}}
    if(!loop){
      const f=rings[0],l=rings[L-1],c0=P[0].toArray(),c1=P[L-1].toArray();
      for(let i=0;i<n;i++){const q=(i+1)%n;
        if(pts[0][3]>0)tri(f[q].p,f[i].p,c0,f[q].k,f[i].k,f[i].k,lit,0,id);
        if(pts[L-1][3]>0)tri(l[i].p,l[q].p,c1,l[i].k,l[q].k,l[i].k,lit,0,id)}
    }
  }
  // colonna verticale con righe [y, largo, profondo, x, z]
  const col_=(k,rows,o)=>tube(k,rows.map(([y,w,d,x=0,z=0])=>[x,y,z,w,d]),o);
  // ellissoide orientato: muscoli, cupole, nocche
  function blob(k,c,axis,len,w,d,o={}){
    const a=V3(...axis).normalize(),pts=[];
    const st=LOW?6:10;for(let i=0;i<=st;i++){const t=-1+2*i/st,f=Math.sqrt(Math.max(0,1-t*t));pts.push([c[0]+a.x*len*t,c[1]+a.y*len*t,c[2]+a.z*len*t,w*f,d*f])}
    tube(k,pts,{n:9,sub:1,ref:Math.abs(a.z)>.9?[0,1,0]:[0,0,1],...o});
  }
  // anello (bordi ripiegati di bracciali, stivali, cinture)
  function ring(k,c,R,r,{axis=[0,1,0],lit,dz=1}={}){
    const ax=V3(...axis).normalize(),u=Math.abs(ax.y)>.9?V3(1,0,0):V3(0,1,0),v=V3().crossVectors(ax,u).normalize();u.crossVectors(v,ax);
    const pts=[];for(let i=0;i<32;i++){const t=i*tau/32;pts.push([c[0]+(u.x*Math.cos(t)+v.x*Math.sin(t)*dz)*R,c[1]+(u.y*Math.cos(t)+v.y*Math.sin(t)*dz)*R,c[2]+(u.z*Math.cos(t)+v.z*Math.sin(t)*dz)*R,r,r])}
    tube(k,pts,{n:5,loop:true,lit,ref:axis});
  }
  // piastra smussata: retro, fianchi, faccia anteriore rialzata a cupola bassa
  function plate(k,ring_,N=[0,0,1],depth=.02,back=.008,lit){
    const id=++pid,n=V3(...N).normalize();
    let Rg=ring_.map(q=>V3(...q));
    const nw=V3();Rg.forEach((a,i)=>{const b=Rg[(i+1)%Rg.length];nw.x+=(a.y-b.y)*(a.z+b.z);nw.y+=(a.z-b.z)*(a.x+b.x);nw.z+=(a.x-b.x)*(a.y+b.y)});
    if(nw.dot(n)<0)Rg=Rg.reverse();
    const C=Rg.reduce((s,v)=>s.add(v),V3()).multiplyScalar(1/Rg.length);
    const Bk=Rg.map(v=>v.clone().addScaledVector(n,-back).toArray());
    const Fr=Rg.map(v=>v.clone().sub(C).multiplyScalar(.8).add(C).addScaledVector(n,depth*.72).toArray());
    const F=C.clone().addScaledVector(n,depth).toArray(),Bc=C.clone().addScaledVector(n,-back).toArray();
    for(let i=0;i<Rg.length;i++){const j=(i+1)%Rg.length;
      tri(Bk[i],Bk[j],Fr[i],k,k,k,lit,0,id);tri(Bk[j],Fr[j],Fr[i],k,k,k,lit,0,id);
      tri(Fr[i],Fr[j],F,k,k,k,lit,0,id);tri(Bk[j],Bk[i],Bc,k,k,k,lit,0,id)}
  }
  // gemma sfaccettata rivolta in avanti
  const gem=(k,x,y,z,w,h,d,lit)=>tube(k,[[x,y-h,z,0,0],[x,y-h*.25,z,w*.9,d*.9],[x,y+h*.25,z,w*.9,d*.9],[x,y+h,z,0,0]],{n:6,flat:true,lit});
  // punta/corno: punti [x,y,z,r(,d)], l'ultimo è la punta
  function spike(k,pts,{n=5,lit,ref,flat=true}={}){
    tube(k,pts.map((q,i)=>[q[0],q[1],q[2],i===pts.length-1?0:q[3],i===pts.length-1?0:(q[4]??q[3])]),{n,lit,flat,ref,sub:3});
  }
  function finish(){
    const N=new Float32Array(pos.length),acc=new Map();
    const key=i=>part[i/3]+':'+Math.round(pos[i]*4e3)+','+Math.round(pos[i+1]*4e3)+','+Math.round(pos[i+2]*4e3);
    for(let f=0;f<pos.length;f+=9){
      const ax=pos[f+3]-pos[f],ay=pos[f+4]-pos[f+1],az=pos[f+5]-pos[f+2],bx=pos[f+6]-pos[f],by=pos[f+7]-pos[f+1],bz=pos[f+8]-pos[f+2];
      let nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;const l=Math.hypot(nx,ny,nz);
      if(l<1e-12){nx=0;ny=1;nz=0}else{nx/=l;ny/=l;nz/=l}
      for(let v=0;v<3;v++){const i=f+v*3;N[i]=nx;N[i+1]=ny;N[i+2]=nz;
        if(l>=1e-12&&soft[i/3]){const k=key(i);let a=acc.get(k);if(!a)acc.set(k,a=[0,0,0]);a[0]+=nx;a[1]+=ny;a[2]+=nz}}
    }
    for(let i=0;i<pos.length;i+=3)if(soft[i/3]){const a=acc.get(key(i));if(a){const l=Math.hypot(...a)||1;N[i]=a[0]/l;N[i+1]=a[1]/l;N[i+2]=a[2]/l}}
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('normal',new THREE.BufferAttribute(N,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    geo.setAttribute('glow',new THREE.Float32BufferAttribute(glw,1));
    geo.setAttribute('mr',new THREE.Float32BufferAttribute(mr,2));
    const mesh=new THREE.Mesh(geo,M.body);mesh.castShadow=true;bone.add(mesh);
    pos.length=col.length=glw.length=mr.length=soft.length=part.length=0;
  }
  // intarsio: poligono convesso (x,y) adagiato sulla superficie zf, bordi netti
  function patch(k,zf,poly,{m=8,lift=.003,lit}={}){
    const id=++pid;if(LOW)m=Math.ceil(m/2);let P=poly.slice();
    let a2=0;P.forEach((p,i)=>{const q=P[(i+1)%P.length];a2+=p[0]*q[1]-q[0]*p[1]});if(a2<0)P=P.reverse();
    const cx=P.reduce((s,p)=>s+p[0],0)/P.length,cy=P.reduce((s,p)=>s+p[1],0)/P.length;
    const at=(x,y)=>[x,y,zf(x,y)+lift];
    for(let t=0;t<P.length;t++){
      const A=[cx,cy],B=P[t],Cc=P[(t+1)%P.length];
      const pt=(i,j)=>at(A[0]+(B[0]-A[0])*i/m+(Cc[0]-A[0])*j/m,A[1]+(B[1]-A[1])*i/m+(Cc[1]-A[1])*j/m);
      for(let i=0;i<m;i++)for(let j=0;j<m-i;j++){
        tri(pt(i,j),pt(i+1,j),pt(i,j+1),k,k,k,lit,1,id);
        if(i+j<m-1)tri(pt(i+1,j),pt(i+1,j+1),pt(i,j+1),k,k,k,lit,1,id);
      }
    }
  }
  return {tube,col:col_,blob,ring,plate,gem,spike,patch,finish};
}

// z della superficie anteriore di una colonna (righe [y,w,d,x,z]) nel punto (x,y)
function surf(rows,lift=.004){
  return (x,y)=>{
    let i=0;while(i<rows.length-2&&rows[i+1][0]<y)i++;
    const a=rows[i],b=rows[i+1],t=Math.min(1,Math.max(0,(y-a[0])/((b[0]-a[0])||1)));
    const w=a[1]+(b[1]-a[1])*t,d=a[2]+(b[2]-a[2])*t,z=(a[4]||0)+((b[4]||0)-(a[4]||0))*t;
    return z+d*Math.sqrt(Math.max(.05,1-(x/(w||1))**2))+lift;
  };
}
const bumps=(S,list)=>(x,y)=>{let z=S(x,y);for(const [cx,cy,cz,a,b,d] of list){const u=1-((x-cx)/a)**2-((y-cy)/b)**2;if(u>0)z=Math.max(z,cz+d*Math.sqrt(u)+.002)}return z};
const on=(S,pts)=>pts.map(([x,y,dz=0])=>[x,y,S(x,y)+dz]);
// distanza di un punto da un segmento (per dipingere fasce)
function dseg(px,py,ax,ay,bx,by){const vx=bx-ax,vy=by-ay,t=Math.max(0,Math.min(1,((px-ax)*vx+(py-ay)*vy)/(vx*vx+vy*vy)));return Math.hypot(px-ax-vx*t,py-ay-vy*t)}

/* ======================= VESK IL PREDONE ======================= */
function vesk(B){
  const C={teal:K(0x1ea493,.35,.28),tealD:K(0x116a5c,.35,.32),blk:K(0x171b26,0,.72),blkL:K(0x141822,.3,.3),
    or:K(0xea5a1e,0,.78),orL:K(0xea5a1e,.15,.5),gold:K(0xe2a93a,1,.26),skin:K(0xf3c9a6,0,.55),
    hair:K(0x161a26,.15,.36),hairT:K(0x22b8ab,.15,.36),white:K(0xf6f8ff,0,.25),iris:K(0x0e8f84,0,.15,.45),lip:K(0xd99a86,0,.5)};
  const {mk,hips,spine,head,sh,el,hand,th,kn,joint:J,tails}=B;
  // bacino e cintura oro con fibbia a rombo
  let p=mk(hips);
  p.col(C.blk,[[-.16,.02,.02],[-.12,.115,.085],[-.02,.13,.092],[.1,.118,.09]],{n:10});
  p.col(C.gold,[[0,.135,.1],[.055,.135,.1]],{n:12});
  p.ring(C.gold,[0,.002,0],.136,.008,{dz:.1/.136});p.ring(C.gold,[0,.053,0],.136,.008,{dz:.1/.136});
  p.plate(C.gold,[[0,.08,.104],[.045,.028,.104],[0,-.025,.104],[-.045,.028,.104]],[0,0,1],.03,.01);
  p.gem(K(0x1ea493,.4,.1,.2),0,.028,.128,.016,.026,.008);
  p.finish();
  // busto: corazza laccata con V nera dipinta, pettorali in rilievo
  const torso=[[-.1,.122,.094],[.02,.126,.094],[.14,.165,.108],[.28,.205,.12],[.37,.2,.11],[.42,.15,.09],[.46,.07,.06]];
    p=mk(spine);
  p.col(C.blk,[[-.12,.11,.088],[.02,.115,.09],[.14,.155,.1],[.28,.195,.112],[.4,.185,.1],[.46,.13,.08],[.5,.06,.06]],{n:12});
  p.col(C.teal,torso,{n:16,sub:5});
  for(const s of [-1,1]){
    p.blob(C.tealD,[s*.1,.04,.02],[0,1,0],.09,.04,.075);
  }
  const VS=surf(torso,0);
  p.patch(C.blkL,VS,[[0,.07],[.1,.44],[-.1,.44]],{m:10});
  p.col(C.blk,[[.44,.06,.06],[.64,.055,.055]],{n:8});
  // colletto alto: dietro e ai lati, aperto davanti
  p.plate(C.orL,[[-.13,.42,-.085],[.13,.42,-.085],[.15,.64,-.1],[-.15,.64,-.1]],[0,0,-1],.025,.014);
  for(const s of [-1,1])p.plate(C.orL,[[s*.1,.42,-.07],[s*.1,.42,.07],[s*.13,.58,.095],[s*.15,.64,-.09]],[s,0,.3],.022,.012);
  p.finish();
  // mantello dalla spalla sinistra
  const cj=J(spine,.16,.43,-.08);p=mk(cj);
  p.tube(C.or,[[0,0,0,.06,.014],[.14,-.08,-.07,.12,.016],[.32,-.22,-.14,.16,.017],[.5,-.36,-.18,.13,.015],[.68,-.47,-.2,0,0]],{n:8});
  p.finish();tails.push(cj);
  // testa anime
  const skull=[[.04,0,0,0,.045],[.07,.045,.04,0,.05],[.12,.078,.072,0,.03],[.19,.095,.095,0,.01],[.26,.1,.1,0,0],[.32,.085,.09,0,-.01],[.36,0,0,0,-.012]];
  const H=surf(skull);
  head.scale.setScalar(.84);
  p=mk(head);
  p.col(C.skin,[[0,.048,.048],[.1,.048,.048]],{n:8});
  p.col(C.skin,skull,{n:11});
  p.blob(C.skin,[0,.155,H(0,.155)-.006],[0,1,.35],.028,.012,.014);
  p.plate(C.lip,on(H,[[-.02,.1],[.02,.1],[.016,.094],[-.016,.094]]),[0,0,1],.003,.003);
  for(const s of [-1,1]){
    p.plate(C.white,on(H,[[s*.02,.21],[s*.082,.228],[s*.084,.196],[s*.028,.186]]),[s*.3,0,1],.005,.004);
    p.plate(C.hair,on(H,[[s*.014,.214,.002],[s*.088,.238,.002],[s*.09,.225,.002],[s*.018,.205,.002]]),[s*.3,0,1],.006,.004);
    p.plate(C.iris,on(H,[[s*.032,.214,.003],[s*.064,.222,.003],[s*.062,.19,.003],[s*.034,.188,.003]]),[s*.3,0,1],.004,.003);
    p.plate(C.white,on(H,[[s*.04,.214,.006],[s*.05,.217,.006],[s*.049,.207,.006],[s*.041,.206,.006]]),[s*.3,0,1],.002,.002,1.2);
    p.plate(C.hair,on(H,[[s*.012,.25],[s*.09,.276],[s*.094,.26],[s*.016,.236]]),[s*.3,0,1],.008,.004);
    p.blob(C.skin,[s*.097,.185,-.005],[0,1,0],.035,.016,.025);
  }
  // capelli: calotta e ciocche a punta, spinte in alto e all'indietro
  p.col(C.hair,[[.27,.106,.106,0,-.012],[.32,.098,.1,0,-.014],[.36,.07,.075,0,-.016],[.39,0,0,0,-.02]],{n:10});
  p.col(C.hair,[[.1,.07,.05,0,-.06],[.18,.098,.075,0,-.04],[.27,.1,.08,0,-.03]],{n:8});
  const spk=(k,a,b,r)=>p.spike(k,[[...a,r],[a[0]*.4+b[0]*.6,a[1]*.4+b[1]*.6+.025,a[2]*.4+b[2]*.6,r*.62],[...b,0]],{n:6,flat:false});
  spk(C.hair,[0,.32,-.04],[0,.62,-.09],.075);
  spk(C.hair,[0,.28,-.08],[0,.43,-.3],.075);
  spk(C.hair,[0,.16,-.08],[0,.1,-.24],.065);
  for(const s of [-1,1]){
    spk(C.hair,[s*.06,.31,-.03],[s*.17,.55,-.14],.065);
    spk(C.hair,[s*.08,.26,-.05],[s*.27,.43,-.1],.06);
    spk(C.hair,[s*.08,.2,-.07],[s*.23,.25,-.16],.055);
    spk(C.hair,[s*.05,.22,-.09],[s*.14,.28,-.28],.06);
    spk(C.hairT,[s*.06,.3,.05],[s*.15,.5,-.01],.05);
    spk(C.hairT,[s*.065,.3,.075],[s*.108,.24,.09],.028);
  }
  spk(C.hairT,[0,.3,.05],[.03,.57,-.03],.06);
  spk(C.hairT,[.01,.31,.08],[.02,.275,.11],.03);
  p.finish();
  for(let i=0;i<2;i++){
    const s=i?1:-1;
    // spallacci a strati: base laccata, cupola d'oro, due punte
    p=mk(sh[i]);
    p.blob(C.teal,[s*.05,-.01,0],[1,-.25,0],.11,.05,.1);
    p.blob(C.gold,[s*.06,.03,0],[1,-.2,0],.1,.05,.092);
    p.spike(C.gold,[[s*.08,.04,.04,.04],[s*.21,.13,.06,0]],{n:5});
    p.spike(C.gold,[[s*.08,.04,-.04,.035],[s*.19,.11,-.07,0]],{n:5});
    p.col(C.blk,[[.02,.068,.068],[-.12,.066,.064],[-.29,.05,.05]],{n:8});
    p.blob(C.blk,[0,-.14,.015],[0,1,0],.09,.055,.06);
    p.col(C.teal,[[.0,.08,.08],[-.11,.074,.072],[-.14,.062,.062]],{n:8});
    p.ring(C.gold,[0,-.125,0],.074,.006);
    p.finish();
    p=mk(el[i]);
    p.col(C.blk,[[.02,.05,.05],[-.08,.05,.05]],{n:8});
    p.col(C.teal,[[-.03,.072,.074],[-.12,.064,.064],[-.22,.052,.052]],{n:8});
    p.spike(C.teal,[[s*.04,-.08,-.01,.035],[s*.09,.03,-.04,0]]);
    p.ring(C.gold,[0,-.035,0],.07,.006);
    p.col(C.gold,[[-.19,.06,.06],[-.25,.06,.06]],{n:10});
    p.ring(C.gold,[0,-.19,0],.062,.006);p.ring(C.gold,[0,-.25,0],.062,.006);
    p.finish();
    // pugno guantato con nocche
    p=mk(hand[i]);
    p.blob(C.teal,[0,-.06,.005],[0,1,0],.065,.046,.04);
    p.tube(C.tealD,[[-.036,-.1,.03,.019,.019],[.036,-.1,.03,.019,.019]],{n:6,ref:[0,1,0]});
    p.tube(C.teal,[[-s*.038,-.03,.02,.019,.019],[-s*.045,-.075,.045,.013,.013]],{n:6});
    p.finish();
    p=mk(th[i]);
    p.col(C.blk,[[0,.085,.085],[-.15,.082,.082],[-.3,.066,.066],[-.44,.052,.052]],{n:10});
    p.plate(C.teal,[[s*-.075,.07,.125],[s*.1,.07,.12],[s*.11,-.16,.12],[s*.02,-.3,.11],[s*-.06,-.17,.12]],[0,0,1],.024,.01);
    p.plate(C.tealD,[[s*.11,.07,.08],[s*.12,.07,-.08],[s*.13,-.2,-.07],[s*.13,-.33,0],[s*.12,-.18,.08]],[s,0,0],.024,.01);
    p.plate(C.teal,[[s*-.07,.07,-.115],[s*.1,.07,-.11],[s*.11,-.2,-.11],[s*.02,-.36,-.1],[s*-.06,-.2,-.11]],[0,0,-1],.024,.01);
    p.finish();
    // stivali laccati con bordi d'oro e ginocchiera a rombo
    p=mk(kn[i]);
    p.col(C.teal,[[.03,.068,.074],[-.05,.068,.072],[-.13,.074,.074],[-.24,.066,.064],[-.36,.052,.052],[-.46,.054,.06]],{n:10});
    p.col(C.gold,[[.04,.076,.082],[0,.076,.082]],{n:10});
    p.ring(C.gold,[0,.04,0],.078,.007,{dz:.082/.078});
    p.plate(C.gold,[[0,.14,.1],[.06,.05,.095],[0,-.07,.09],[-.06,.05,.095]],[0,0,1],.045,.01);
    p.gem(K(0x22b8ab,.3,.1,.5),0,.035,.135,.016,.03,.008);
    p.col(C.gold,[[-.38,.06,.062],[-.43,.06,.064]],{n:10});
    p.tube(C.teal,[[0,-.45,-.05,.05,.04],[0,-.455,.05,.055,.04],[0,-.47,.15,.025,.02]],{n:8,ref:[0,1,0]});
    p.tube(C.gold,[[0,-.49,-.06,.052,.012],[0,-.492,.15,.03,.01]],{n:6,ref:[0,1,0]});
    p.finish();
  }
}

/* ======================= KRAGOR IL COLOSSO ======================= */
function kragor(B){
  const C={red:K(0xa8142a,.12,.36),mar:K(0x55091c,.12,.4),pink:K(0xf08cb0,.1,.32),gold:K(0xe8b040,1,.24),
    eye:K(0xffffff,0,.2,3.2),gem:K(0x1a0a22,.6,.06,.08)};
  const {mk,hips,spine,head,sh,el,hand,th,kn,joint:J,tails}=B;
  // ombra muscolare: fianchi e interno in bordeaux
  const sides=(lim=.82)=>(x,y,z,sn)=>Math.abs(sn)>lim?C.mar:null;
  let p=mk(hips);
  p.col(C.red,[[-.18,.02,.02],[-.13,.11,.085],[-.03,.12,.09],[.08,.1,.08]],{n:10,paint:(x,y,z,sn,cs)=>cs<.2||y<-.1?C.mar:null});
  for(const s of [-1,1])p.plate(C.gold,[[s*.04,.04,.1],[s*.13,.05,.065],[s*.1,-.06,.075]],[s*.4,0,1],.028,.01);
  p.finish();
  // busto a V con fasce rosa dipinte, pettorali, addominali, trapezi
  const torso=[[-.12,.1,.08],[0,.102,.082],[.12,.15,.1],[.26,.25,.13],[.38,.3,.14],[.46,.3,.125],[.53,.21,.1],[.6,.08,.075]];
  const S=surf(torso);
  p=mk(spine);
  p.col(C.red,torso,{n:16,sub:5,paint:(x,y,z,sn,cs)=>Math.abs(sn)>.86&&y<.3?C.mar:null});
  for(const s of [-1,1]){
    p.blob(C.red,[s*.095,.355,.085],[1,-.22,0],.12,.078,.042);
    for(let r=0;r<3;r++)p.blob(C.red,[s*.04,.04+r*.068,.078],[0,1,0],.032,.034,.014);
    p.blob(C.mar,[s*.135,.13,.02],[0,1,0],.11,.035,.07);
    p.blob(C.red,[s*.1,.5,-.02],[s,.55,0],.1,.045,.055);
  }
  const KS=bumps(surf(torso,0),[[-.095,.355,.085,.12,.078,.042],[.095,.355,.085,.12,.078,.042]]);
  for(const s of [-1,1]){const ax=.035,ay=.19,bx=.26,by=.43,L=Math.hypot(bx-ax,by-ay),nx=-(by-ay)/L*.028,ny=(bx-ax)/L*.028;
    p.patch(C.pink,KS,[[s*(ax+nx),ay+ny],[s*(ax-nx),ay-ny],[s*(bx-nx),by-ny],[s*(bx+nx),by+ny]],{m:12})}
  const gz=S(0,.33)+.02;
  p.plate(C.gold,[[0,.45,gz],[.08,.33,gz-.01],[0,.18,gz],[-.08,.33,gz-.01]],[0,0,1],.04,.012);
  p.plate(C.gem,[[0,.42,gz+.028],[.052,.33,gz+.02],[0,.21,gz+.028],[-.052,.33,gz+.02]],[0,0,1],.03,.004);
  p.col(C.red,[[.5,.09,.08],[.68,.075,.07]],{n:8});
  p.finish();
  // coda lunga che si arriccia
  const tj=J(hips,0,-.06,-.11);p=mk(tj);
  p.tube(C.mar,[[0,0,0,.07,.07],[0,-.2,-.12,.062,.062],[.05,-.5,-.2,.052,.052],[.15,-.8,-.15,.042,.042],[.26,-.96,.0,.032,.032],[.34,-.9,.16,.018,.018],[.36,-.78,.22,0,0]],{n:8});
  p.finish();tails.push(tj);
  // testa: maschera bordeaux dipinta, occhi bianchi luminosi, corna d'oro
  const skull=[[0,0,0,0,.06],[.04,.05,.05,0,.05],[.1,.09,.085,0,.02],[.17,.1,.1,0,0],[.23,.095,.095,0,-.01],[.28,.065,.07,0,-.02],[.31,0,0,0,-.022]];
  const H=surf(skull);
  head.scale.setScalar(.85);
  p=mk(head);
  p.col(C.red,skull,{n:11,paint:(x,y,z,sn,cs)=>cs>.35&&y>.1&&y<.205&&!(y<.13&&Math.abs(x)>.06)?C.mar:null});
  for(const s of [-1,1]){
    p.plate(C.eye,on(H,[[s*.018,.16,.01],[s*.085,.192,.01],[s*.076,.165,.01],[s*.028,.146,.01]]),[s*.3,0,1],.006,.004);
    p.spike(C.gold,[[s*.075,.2,-.01,.05],[s*.2,.22,-.02,.052],[s*.27,.32,-.02,.042],[s*.27,.45,-.01,.026],[s*.2,.58,.01,0]],{n:8,flat:false});
    p.ring(C.gold,[s*.09,.2,-.01],.05,.008,{axis:[1,.1,0]});
  }
  p.finish();
  for(let i=0;i<2;i++){
    const s=i?1:-1;
    p=mk(sh[i]);
    p.blob(C.red,[s*.035,-.085,0],[0,1,0],.12,.1,.094,{paint:(x,y,z,sn,cs)=>y<-.1&&cs<0?C.mar:null});
    p.col(C.red,[[-.05,.085,.085],[-.17,.09,.085],[-.28,.07,.07],[-.36,.06,.06]],{n:10,paint:sides(.8)});
    p.blob(C.red,[0,-.18,.025],[0,1,0],.1,.062,.05);
    p.blob(C.mar,[0,-.17,-.025],[0,1,0],.1,.055,.045);
    p.finish();
    p=mk(el[i]);
    p.col(C.red,[[0,.065,.065],[-.07,.08,.075],[-.2,.06,.06],[-.3,.045,.045]],{n:10,paint:sides(.75)});
    p.blob(C.red,[s*.015,-.07,.008],[0,1,0],.08,.062,.05);
    p.col(C.gold,[[-.22,.064,.064],[-.31,.056,.056]],{n:10});
    p.ring(C.gold,[0,-.22,0],.066,.008);p.ring(C.gold,[0,-.31,0],.058,.008);
    p.spike(C.gold,[[s*.05,-.25,0,.03],[s*.1,-.2,-.01,0]]);
    p.finish();
    // mani ad artiglio
    p=mk(hand[i]);
    p.blob(C.mar,[0,-.05,0],[0,1,0],.055,.05,.028);
    for(const x of [-.035,-.012,.012,.035])p.spike(C.mar,[[x,-.09,0,.018],[x*1.3,-.16,.025,.015],[x*1.2,-.21,.06,0]],{n:6,flat:false});
    p.spike(C.mar,[[-s*.045,-.04,.02,.019],[-s*.08,-.09,.05,0]],{n:6,flat:false});
    p.finish();
    p=mk(th[i]);
    p.col(C.red,[[.02,.1,.1],[-.14,.115,.108],[-.34,.08,.082],[-.53,.055,.06]],{n:10,paint:sides(.85)});
    p.blob(C.red,[s*.03,-.2,.035],[0,1,0],.19,.08,.055);
    p.blob(C.red,[-s*.03,-.29,.03],[0,1,0],.12,.055,.045);
    p.blob(C.mar,[0,-.2,-.04],[0,1,0],.17,.075,.05);
    p.finish();
    p=mk(kn[i]);
    p.col(C.red,[[0,.06,.065],[-.12,.08,.082],[-.3,.06,.062],[-.52,.04,.045]],{n:10,paint:sides(.8)});
    p.blob(C.red,[0,-.15,-.025],[0,1,0],.14,.066,.055);
    p.col(C.gold,[[-.46,.058,.062],[-.52,.054,.058]],{n:10});
    p.ring(C.gold,[0,-.46,0],.06,.008,{dz:.064/.06});
    p.tube(C.red,[[0,-.54,-.05,.045,.04],[0,-.55,.06,.055,.04],[0,-.555,.2,0,0]],{n:8,ref:[0,1,0]});
    p.finish();
  }
}

/* ======================= TITANO GALATTICO ======================= */
function titan(B){
  const C={white:K(0xd9d6e6,.05,.34),shade:K(0xbfbbd8,.05,.3),robe:K(0xe8e5f0,0,.85),gold:K(0xe8b032,1,.24),brown:K(0x8e6236,.2,.55),
    navy:K(0x14206a,0,.3,.35),cyan:K(0x5ee8f0,0,.15,1.8),black:K(0x07070c,.4,.08),star:K(0xe9f6ff,0,.2,1.5)};
  const {mk,hips,spine,head,sh,el,hand,th,kn,joint:J,tails}=B;
  let p=mk(hips);
  p.col(C.white,[[-.16,.02,.02],[-.12,.1,.08],[-.02,.115,.088],[.09,.105,.085]],{n:10});
  p.col(C.brown,[[-.03,.126,.098],[.07,.122,.095]],{n:12});
  p.ring(C.gold,[0,-.03,0],.126,.009,{dz:.098/.126});p.ring(C.gold,[0,.07,0],.122,.009,{dz:.095/.122});
  p.plate(C.gold,[[0,.075,.1],[.05,.02,.1],[0,-.04,.1],[-.05,.02,.1]],[0,0,1],.028,.01);
  p.gem(C.cyan,0,.02,.126,.026,.04,.014);
  p.finish();
  // veste: lembi bianchi bordati d'oro, aperti davanti, lunghi dietro
  for(const [a,len,fl] of [[1.0,.9,.1],[-1.0,.9,.1],[1.75,.98,.16],[-1.75,.98,.16],[2.45,1.05,.18],[-2.45,1.05,.18],[Math.PI,1.08,.2]]){
    const sx=Math.sin(a),cz=Math.cos(a),r=.115,j=J(hips,sx*r,-.0,cz*r);p=mk(j);
    const path=k=>[sx*fl*k,-len*k,cz*fl*k];
    const pts=[[0,.1],[.3,.115],[.65,.1],[1,0]];
    p.tube(C.gold,pts.map(([k,w])=>[...path(k),w*1.16,.011]),{n:6,ref:[sx,0,cz]});
    p.tube(C.robe,pts.map(([k,w])=>{const q=path(k);return [q[0]+sx*.007,q[1]+.012,q[2]+cz*.007,w,.013]}),{n:6,ref:[sx,0,cz]});
    p.finish();tails.push(j);
  }
  // busto slanciato in porcellana, pettorale d'oro, gemma blu stellata, spallacci a mezzaluna
  const torso=[[-.1,.1,.085],[.02,.104,.085],[.15,.145,.095],[.28,.19,.11],[.4,.19,.108],[.48,.14,.088],[.55,.065,.06]];
  const S=surf(torso);
  p=mk(spine);
  p.col(C.white,torso,{n:16,sub:5,paint:(x,y,z,sn)=>Math.abs(sn)>.88&&y<.25?C.shade:null});
  for(const s of [-1,1]){
    p.blob(C.white,[s*.072,.33,.07],[1,-.2,0],.08,.06,.032);
    for(let r=0;r<2;r++)p.blob(C.white,[s*.034,.06+r*.068,.07],[0,1,0],.03,.03,.012);
  }
  p.plate(C.gold,on(S,[[-.19,.47,.03],[0,.5,.03],[.19,.47,.03],[.12,.3,.03],[0,.18,.03],[-.12,.3,.03]]),[0,0,1],.035,.012);
  const gz=S(0,.35)+.06;
  p.tube(C.gold,[[0,.35,gz-.012,.066,.066],[0,.35,gz+.006,.066,.066]],{n:12,ref:[0,1,0]});
  p.ring(C.gold,[0,.35,gz+.006],.062,.007,{axis:[0,0,1]});
  p.blob(C.navy,[0,.35,gz+.004],[0,0,1],.014,.05,.05);
  p.gem(C.star,0,.35,gz+.02,.012,.032,.006);
  p.gem(C.star,0,.35,gz+.02,.032,.012,.006);
  for(const s of [-1,1])p.tube(C.gold,[[s*.1,.47,-.01,.04,.024],[s*.22,.52,0,.055,.024],[s*.31,.6,0,.045,.02],[s*.34,.7,.01,.025,.015],[s*.3,.79,.02,0,0]],{n:6});
  p.col(C.gold,[[.5,.085,.08],[.6,.078,.072]],{n:10});
  p.ring(C.gold,[0,.6,0],.078,.008,{dz:.072/.078});
  p.col(C.white,[[.55,.055,.05],[.68,.05,.05]],{n:8});
  p.finish();
  // testa allungata, occhi neri lucidi, gemma in fronte, cresta d'oro
  const skull=[[0,0,0,0,.05],[.04,.045,.045,0,.04],[.1,.075,.08,0,.015],[.18,.085,.09,0,0],[.26,.08,.085,0,-.01],[.31,.05,.06,0,-.02],[.34,0,0,0,-.022]];
  const H=surf(skull);
  head.scale.setScalar(.88);
  p=mk(head);
  p.col(C.white,skull,{n:11});
  for(const s of [-1,1]){
    p.plate(C.black,on(H,[[s*.01,.2,.004],[s*.07,.226,.006],[s*.068,.182,.006],[s*.016,.168,.004]]),[s*.3,0,1],.008,.004);
    p.plate(C.white,on(H,[[s*.036,.2,.013],[s*.054,.206,.013],[s*.052,.194,.013],[s*.038,.19,.013]]),[s*.3,0,1],.003,.002,1.4);
    p.spike(C.gold,[[s*.05,.26,.0,.035,.025],[s*.13,.38,-.04,.025,.02],[s*.2,.5,-.09,0]],{n:5});
    p.spike(C.gold,[[s*.07,.22,-.02,.03,.02],[s*.22,.36,-.1,0]],{n:5});
  }
  p.spike(C.gold,[[0,.25,.06,.04,.03],[0,.4,.03,.03,.02],[0,.56,-.02,0]],{n:5});
  p.gem(C.navy,0,.245,H(0,.245)+.006,.018,.026,.012,.8);
  p.finish();
  // alone d'oro con otto rombi e gemme luminose
  const halo=J(spine,0,.8,-.2);p=mk(halo);
  const pts=[];for(let k=0;k<40;k++){const a=k*tau/40;pts.push([Math.cos(a)*.52,Math.sin(a)*.52,0,.016,.016])}
  p.tube(C.gold,pts,{n:5,loop:true});
  for(let k=0;k<8;k++){const a=k*tau/8+tau/16,c=Math.cos(a),s=Math.sin(a);
    p.tube(C.gold,[[c*.46,s*.46,0,0,0],[c*.56,s*.56,0,.048,.02],[c*.73,s*.73,0,0,0]],{n:4,flat:true});
    p.gem(C.cyan,c*.56,s*.56,.018,.014,.014,.008)}
  p.finish();
  for(let i=0;i<2;i++){
    const s=i?1:-1;
    p=mk(sh[i]);
    p.blob(C.white,[s*.015,-.01,0],[0,1,0],.08,.075,.07);
    p.col(C.white,[[-.02,.065,.065],[-.12,.062,.06],[-.34,.045,.045]],{n:8});
    p.blob(C.white,[0,-.16,.02],[0,1,0],.09,.052,.05);
    p.finish();
    p=mk(el[i]);
    p.col(C.white,[[0,.048,.048],[-.12,.05,.05],[-.3,.036,.036]],{n:8});
    p.col(C.gold,[[-.15,.058,.058],[-.27,.05,.05]],{n:8});
    p.ring(C.gold,[0,-.15,0],.058,.007);p.ring(C.gold,[0,-.27,0],.05,.007);
    p.finish();
    p=mk(hand[i]);
    p.blob(C.white,[0,-.045,0],[0,1,0],.05,.045,.024);
    for(const x of [-.03,-.01,.01,.03])p.spike(C.white,[[x,-.08,0,.013],[x*1.2,-.15,.02,.011],[x*1.1,-.2,.05,0]],{n:6,flat:false});
    p.spike(C.white,[[-s*.04,-.03,.015,.014],[-s*.08,-.08,.04,0]],{n:6,flat:false});
    p.finish();
    p=mk(th[i]);
    p.col(C.white,[[0,.08,.08],[-.2,.075,.075],[-.5,.05,.05]],{n:10});
    p.blob(C.white,[s*.02,-.2,.03],[0,1,0],.17,.06,.055);
    p.finish();
    p=mk(kn[i]);
    p.col(C.white,[[0,.05,.052],[-.15,.058,.058],[-.5,.035,.035]],{n:10});
    p.col(C.gold,[[-.44,.048,.05],[-.5,.045,.046]],{n:8});
    p.ring(C.gold,[0,-.44,0],.049,.006);
    p.tube(C.white,[[0,-.52,-.04,.04,.03],[0,-.53,.06,.045,.03],[0,-.535,.12,.02,.015]],{n:8,ref:[0,1,0]});
    p.spike(C.gold,[[0,-.535,.11,.022,.016],[0,-.54,.22,0]],{n:5,ref:[0,1,0]});
    p.finish();
  }
  return halo;
}

const DESIGN={
  scout:{rig:{hip:1.05,neck:.53,sx:.2,sy:.43,ua:.3,fa:.28,tx:.09,tl:.47,sl:.51},build:vesk},
  crusher:{rig:{hip:1.15,neck:.58,sx:.29,sy:.5,ua:.36,fa:.34,tx:.1,tl:.53,sl:.56},build:kragor},
  titan:{rig:{hip:1.16,neck:.6,sx:.2,sy:.47,ua:.36,fa:.34,tx:.085,tl:.53,sl:.58},build:titan}};

export function makeFighter(o){
  const D=DESIGN[o.style]||DESIGN.scout,R=D.rig,sc=o.scale;
  const g=new THREE.Group(),body=joint(g,0,0,0);body.scale.setScalar(sc);
  const hips=joint(body,0,R.hip,0),spine=joint(hips,0,.1,0),head=joint(spine,0,R.neck,0);
  const sh=[],el=[],hand=[],th=[],kn=[],tails=[];
  for(const s of [-1,1]){
    const a=joint(spine,s*R.sx,R.sy,0),b=joint(a,0,-R.ua,0);sh.push(a);el.push(b);hand.push(joint(b,0,-R.fa,0));
    const t=joint(hips,s*R.tx,-.065,0);th.push(t);kn.push(joint(t,0,-R.tl,0));
  }
  const M=materials(o);
  const halo=D.build({mk:bone=>sculpt(bone,M),joint,hips,spine,head,sh,el,hand,th,kn,tails})||null;
  const aura=new THREE.Sprite(new THREE.SpriteMaterial({map:dotTex,color:o.aura,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false}));
  aura.scale.set(3.2*sc,4.2*sc,1);aura.position.set(0,1.16*sc,-.61*sc);g.add(aura);
  const light=new THREE.PointLight(o.aura,0,12*sc,1.6);light.position.set(0,1.4*sc,-.75*sc);g.add(light);
  return {g,body,hips,spine,head,sh,el,hand,th,kn,aura,light,halo,tails,flare:M.flare,rimC:M.rimC,sc};
}

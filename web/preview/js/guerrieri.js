// Avversari in 3D low-poly con cel shading (toon a 3 bande + contorno a inchiostro).
// Riferimento artistico: colori, proporzioni, accessori e silhouette della tavola dei personaggi.
// Lo scheletro (articolazioni) è lo stesso che anima nemici.js.
import * as THREE from 'three';
import {dotTex} from './util.js';

const tau=Math.PI*2;
const V3=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);

// tre bande nette: ombra, mezzatinta, luce
const GRAD=(()=>{
  const t=new THREE.DataTexture(new Uint8Array([70,150,255]),3,1,THREE.RedFormat);
  t.minFilter=t.magFilter=THREE.NearestFilter;t.generateMipmaps=false;t.needsUpdate=true;return t;
})();

function joint(parent,x,y,z){const b=new THREE.Group();b.position.set(x,y,z);parent.add(b);return b}

function materials(o){
  const flare={value:0};
  const rimC={value:new THREE.Color(o.aura).lerp(new THREE.Color(1,1,1),.35).multiplyScalar(.55)};
  const body=new THREE.MeshToonMaterial({vertexColors:true,gradientMap:GRAD});
  body.onBeforeCompile=s=>{
    s.uniforms.flare=flare;s.uniforms.rimC=rimC;
    s.vertexShader='attribute float glow; varying float vGlow;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvGlow=glow;');
    // gemme/occhi luminosi, lampo quando colpito, filo di luce netto sul bordo (stile anime)
    s.fragmentShader='uniform float flare; uniform vec3 rimC; varying float vGlow;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\nfloat rimF=smoothstep(.66,.7,1.-max(dot(normal,normalize(vViewPosition)),0.));\ntotalEmissiveRadiance+=vColor.rgb*vGlow+vec3(flare)+rimC*rimF;')
      // cel shading proprio: tre bande nette rispetto al sole, ombre leggermente fredde,
      // indipendente da quanto è forte la luce ambiente dell'arena
      .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
`#if NUM_DIR_LIGHTS > 0
float nl=dot(normal,directionalLights[0].direction);
#else
float nl=.6;
#endif
vec3 band=nl>.42?vec3(1.):nl>.02?vec3(.76,.77,.86):vec3(.54,.53,.68);
vec3 outgoingLight=diffuseColor.rgb*band*1.18+totalEmissiveRadiance;`);
  };
  // contorno: guscio rovesciato, spessore costante a schermo (~1.5 px), attenuato dalla foschia
  const line=new THREE.ShaderMaterial({
    uniforms:THREE.UniformsUtils.merge([THREE.UniformsLib.fog,{uW:{value:.002},uC:{value:new THREE.Color(0x120c18)}}]),
    side:THREE.BackSide,fog:true,
    vertexShader:`attribute vec3 onorm;attribute float ow;uniform float uW;
#include <fog_pars_vertex>
void main(){vec4 mvPosition=modelViewMatrix*vec4(position,1.);vec3 n=normalize(normalMatrix*onorm);
mvPosition.xyz+=n*uW*ow*max(-mvPosition.z,1.2);gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`,
    fragmentShader:`uniform vec3 uC;
#include <fog_pars_fragment>
void main(){gl_FragColor=vec4(uC,1.);
#include <fog_fragment>
}`});
  return {body,line,flare,rimC};
}

// Costruttore di pezzi: tubi a sezione ellittica lungo un percorso, piastre, gemme, punte.
function sculpt(bone,M){
  const pos=[],col=[],glw=[],soft=[],part=[],inkW=[];let pid=0,inkOn=1;
  function face(a,b,c,color,lit,sm,p){
    pos.push(...a,...b,...c);
    for(let i=0;i<3;i++){col.push(color.r,color.g,color.b);glw.push(lit);soft.push(sm);part.push(p);inkW.push(inkOn)}
  }
  // pts: [x,y,z, raggio "largo", raggio "profondo"]; ref orienta la sezione
  function tube(hex,pts,{n=8,ref=[0,0,1],lit=0,flat=false,loop=false}={}){
    const color=new THREE.Color(hex),p=++pid,P=pts.map(q=>V3(q[0],q[1],q[2])),R=V3(...ref),L=P.length;
    const rings=P.map((c,k)=>{
      const a=P[loop?(k-1+L)%L:Math.max(0,k-1)],b=P[loop?(k+1)%L:Math.min(L-1,k+1)];
      const T=b.clone().sub(a).normalize();
      const A=R.clone().addScaledVector(T,-R.dot(T));
      if(A.lengthSq()<1e-8)A.set(T.y,T.z,T.x).addScaledVector(T,-T.dot(V3(T.y,T.z,T.x)));
      A.normalize();const B=T.clone().cross(A);
      return Array.from({length:n},(_,i)=>{const t=i*tau/n;
        return c.clone().addScaledVector(B,pts[k][3]*Math.sin(t)).addScaledVector(A,pts[k][4]*Math.cos(t)).toArray()});
    });
    const sm=flat?0:1;
    for(let k=1;k<(loop?L+1:L);k++){const a=rings[k-1],b=rings[k%L];
      for(let i=0;i<n;i++){const j=(i+1)%n;face(a[i],a[j],b[i],color,lit,sm,p);face(a[j],b[j],b[i],color,lit,sm,p)}}
    if(!loop){
      const f=rings[0],l=rings[L-1],c0=P[0].toArray(),c1=P[L-1].toArray();
      for(let i=0;i<n;i++){const j=(i+1)%n;
        if(pts[0][3]>0)face(f[j],f[i],c0,color,lit,0,p);
        if(pts[L-1][3]>0)face(l[i],l[j],c1,color,lit,0,p)}
    }
  }
  // colonna verticale con righe [y, largo, profondo, x, z] (come le sezioni dei vecchi modelli)
  const col_=(hex,rows,o)=>tube(hex,rows.map(([y,w,d,x=0,z=0])=>[x,y,z,w,d]),o);
  // piastra chiusa: contorno 3D, faccia anteriore a punta (verso N) e retro piatto
  function plate(hex,ring,N=[0,0,1],depth=.02,back=.008,lit=0){
    const color=new THREE.Color(hex),p=++pid,n=V3(...N).normalize();
    let R=ring.map(q=>V3(...q));
    const nw=V3();R.forEach((a,i)=>{const b=R[(i+1)%R.length];nw.x+=(a.y-b.y)*(a.z+b.z);nw.y+=(a.z-b.z)*(a.x+b.x);nw.z+=(a.x-b.x)*(a.y+b.y)});
    if(nw.dot(n)<0)R=R.reverse();
    const C=R.reduce((s,v)=>s.add(v),V3()).multiplyScalar(1/R.length);
    const F=C.clone().addScaledVector(n,depth).toArray(),Bk=C.clone().addScaledVector(n,-back).toArray();
    R=R.map(v=>v.toArray());
    for(let i=0;i<R.length;i++){const j=(i+1)%R.length;face(R[i],R[j],F,color,lit,0,p);face(R[j],R[i],Bk,color,lit,0,p)}
  }
  // rombo (ottaedro) rivolto in avanti
  const gem=(hex,x,y,z,w,h,d,lit=0)=>tube(hex,[[x,y-h,z,0,0],[x,y,z,w,d],[x,y+h,z,0,0]],{n:4,flat:true,lit});
  // punta/cono sfaccettato, anche curvo (punti intermedi [x,y,z,r])
  function spike(hex,pts,{n=4,lit=0,ref}={}){
    tube(hex,pts.map((q,i)=>[q[0],q[1],q[2],i===pts.length-1?0:q[3],i===pts.length-1?0:(q[4]??q[3])]),{n,lit,flat:true,ref});
  }
  function finish(){
    const N=new Float32Array(pos.length),O=new Float32Array(pos.length),accS=new Map(),accO=new Map();
    const key=i=>part[i/3]+':'+Math.round(pos[i]*4e3)+','+Math.round(pos[i+1]*4e3)+','+Math.round(pos[i+2]*4e3);
    const add=(m,k,x,y,z)=>{let a=m.get(k);if(!a){a=[0,0,0];m.set(k,a)}a[0]+=x;a[1]+=y;a[2]+=z};
    for(let f=0;f<pos.length;f+=9){
      const ax=pos[f+3]-pos[f],ay=pos[f+4]-pos[f+1],az=pos[f+5]-pos[f+2],bx=pos[f+6]-pos[f],by=pos[f+7]-pos[f+1],bz=pos[f+8]-pos[f+2];
      let nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;const l=Math.hypot(nx,ny,nz);
      if(l<1e-12){nx=0;ny=1;nz=0}else{nx/=l;ny/=l;nz/=l}
      for(let v=0;v<3;v++){const i=f+v*3;N[i]=nx;N[i+1]=ny;N[i+2]=nz;if(l<1e-12)continue;
        const k=key(i);add(accO,k,nx,ny,nz);if(soft[i/3])add(accS,k,nx,ny,nz)}
    }
    for(let i=0;i<pos.length;i+=3){
      const k=key(i),o=accO.get(k);
      if(o){const l=Math.hypot(...o)||1;O[i]=o[0]/l;O[i+1]=o[1]/l;O[i+2]=o[2]/l}else{O[i]=N[i];O[i+1]=N[i+1];O[i+2]=N[i+2]}
      const s=soft[i/3]&&accS.get(k);if(s){const l=Math.hypot(...s)||1;N[i]=s[0]/l;N[i+1]=s[1]/l;N[i+2]=s[2]/l}
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('normal',new THREE.BufferAttribute(N,3));
    geo.setAttribute('onorm',new THREE.BufferAttribute(O,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    geo.setAttribute('glow',new THREE.Float32BufferAttribute(glw,1));
    geo.setAttribute('ow',new THREE.Float32BufferAttribute(inkW,1));
    const mesh=new THREE.Mesh(geo,M.body);mesh.castShadow=true;bone.add(mesh);
    const ink=new THREE.Mesh(geo,M.line);bone.add(ink);
  }
  return {tube,col:col_,plate,gem,spike,finish,ink:v=>{inkOn=v}};
}

// z della superficie anteriore di una colonna (righe [y,w,d,x,z]) nel punto (x,y): per appoggiare dettagli
function surf(rows,lift=.004){
  return (x,y)=>{
    let i=0;while(i<rows.length-2&&rows[i+1][0]<y)i++;
    const a=rows[i],b=rows[i+1],t=Math.min(1,Math.max(0,(y-a[0])/((b[0]-a[0])||1)));
    const w=a[1]+(b[1]-a[1])*t,d=a[2]+(b[2]-a[2])*t,z=(a[4]||0)+((b[4]||0)-(a[4]||0))*t;
    return z+d*Math.sqrt(Math.max(.05,1-(x/(w||1))**2))+lift;
  };
}
const on=(S,pts)=>pts.map(([x,y,dz=0])=>[x,y,S(x,y)+dz]);

/* ======================= VESK IL PREDONE ======================= */
function vesk(B){
  const C={teal:0x1ea493,tealD:0x12705f,tealL:0x86e3d6,blk:0x171b26,or:0xea5a1e,gold:0xe9b53b,skin:0xf3c9a6,
    hair:0x141822,hairT:0x22b8ab,white:0xf6f8ff,iris:0x0e8f84,mouth:0x6a2a24};
  const {mk,hips,spine,head,sh,el,hand,th,kn,tails}=B;
  // bacino e cintura oro con fibbia a rombo
  let p=mk(hips);
  p.col(C.blk,[[-.16,.02,.02],[-.12,.115,.085],[-.02,.13,.092],[.1,.118,.09]],{n:10});
  p.col(C.gold,[[0,.135,.1],[.055,.135,.1]],{n:12});
  p.plate(C.gold,[[0,.075,.104],[.04,.028,.104],[0,-.02,.104],[-.04,.028,.104]],[0,0,1],.03,.01);
  p.finish();
  // busto: tuta nera, corazza verde acqua con V nera, colletto alto arancione
  const torso=[[-.1,.122,.094],[.02,.126,.094],[.14,.165,.108],[.28,.205,.12],[.37,.2,.11],[.42,.15,.09],[.46,.07,.06]];
  const S=surf(torso);
  p=mk(spine);
  p.col(C.blk,[[-.12,.11,.088],[.02,.115,.09],[.14,.155,.1],[.28,.195,.112],[.4,.185,.1],[.46,.13,.08],[.5,.06,.06]],{n:12});
  p.col(C.teal,torso,{n:12});
  p.plate(C.blk,on(S,[[-.085,.42],[.085,.42],[0,.1]]),[0,0,1],.01,.006);
  for(const s of [-1,1]){
    p.ink(0);p.plate(C.tealL,on(S,[[s*.06,.27],[s*.165,.335],[s*.16,.305],[s*.07,.25]]),[0,0,1],.006,.004);p.ink(1);
    p.ink(0);p.plate(C.tealD,on(S,[[s*.1,.02],[s*.155,.06],[s*.15,-.08],[s*.11,-.09]]),[s*.6,0,1],.008,.004);p.ink(1);
  }
  p.col(C.blk,[[.44,.06,.06],[.64,.055,.055]],{n:8});
  // colletto: dietro e ai lati, aperto davanti
  p.plate(C.or,[[-.13,.42,-.085],[.13,.42,-.085],[.15,.64,-.1],[-.15,.64,-.1]],[0,0,-1],.02,.012);
  for(const s of [-1,1])p.plate(C.or,[[s*.1,.42,-.07],[s*.1,.42,.07],[s*.13,.58,.095],[s*.15,.64,-.09]],[s,0,.3],.018,.01);
  p.finish();
  // mantello arancione dalla spalla sinistra, mosso dal vento
  const cj=joint(spine,.16,.43,-.08);p=mk(cj);
  p.tube(C.or,[[0,0,0,.06,.012],[.14,-.08,-.07,.12,.014],[.32,-.22,-.14,.16,.015],[.5,-.36,-.18,.13,.013],[.68,-.47,-.2,0,0]],{n:6});
  p.finish();tails.push(cj);
  // testa anime: volto, occhi verde acqua, sopracciglia decise, capelli a punte
  const skull=[[.04,0,0,0,.045],[.07,.045,.04,0,.05],[.12,.078,.072,0,.03],[.19,.095,.095,0,.01],[.26,.1,.1,0,0],[.32,.085,.09,0,-.01],[.36,0,0,0,-.012]];
  const H=surf(skull);
  head.scale.setScalar(.84);
  p=mk(head);
  p.col(C.skin,[[0,.048,.048],[.1,.048,.048]],{n:8});
  p.col(C.skin,skull,{n:10});
  for(const s of [-1,1]){
    p.ink(0);p.plate(C.white,on(H,[[s*.02,.21],[s*.082,.228],[s*.084,.196],[s*.028,.186]]),[s*.3,0,1],.005,.004);p.ink(1);
    p.ink(0);p.plate(C.hair,on(H,[[s*.014,.214,.002],[s*.088,.238,.002],[s*.09,.225,.002],[s*.018,.205,.002]]),[s*.3,0,1],.006,.004);p.ink(1);
    p.ink(0);p.plate(C.iris,on(H,[[s*.032,.214,.003],[s*.064,.222,.003],[s*.062,.19,.003],[s*.034,.188,.003]]),[s*.3,0,1],.004,.003,.5);p.ink(1);
    p.ink(0);p.plate(C.hair,on(H,[[s*.012,.25],[s*.09,.276],[s*.094,.26],[s*.016,.236]]),[s*.3,0,1],.008,.004);p.ink(1);
    p.gem(C.skin,s*.097,.19,-.005,.018,.035,.025);
  }
  // capelli
  p.col(C.hair,[[.27,.106,.106,0,-.012],[.32,.098,.1,0,-.014],[.36,.07,.075,0,-.016],[.39,0,0,0,-.02]],{n:10});
  p.col(C.hair,[[.1,.07,.05,0,-.06],[.18,.098,.075,0,-.04],[.27,.1,.08,0,-.03]],{n:8});
  const spk=(c,a,b,r)=>p.spike(c,[[...a,r],[(a[0]+b[0])/2,(a[1]+b[1])/2+.02,(a[2]+b[2])/2,r*.7],[...b,0]],{n:5});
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
    // spalline oro a due punte, maniche e guanti verde acqua, bracciali oro
    p=mk(sh[i]);
    p.tube(C.gold,[[s*-.03,.01,0,.05,.095],[s*.08,.03,0,.065,.11],[s*.16,.02,0,.02,.06]],{n:6,flat:true});
    p.spike(C.gold,[[s*.08,.04,.04,.04],[s*.21,.13,.06,0]]);
    p.spike(C.gold,[[s*.08,.04,-.04,.035],[s*.19,.11,-.07,0]]);
    p.col(C.blk,[[.02,.068,.068],[-.12,.066,.064],[-.29,.05,.05]],{n:8});
    p.col(C.teal,[[.0,.08,.08],[-.13,.074,.072],[-.15,.06,.06]],{n:8});
    p.finish();
    p=mk(el[i]);
    p.col(C.blk,[[.02,.05,.05],[-.08,.05,.05]],{n:8});
    p.col(C.teal,[[-.03,.07,.072],[-.12,.064,.064],[-.22,.052,.052]],{n:8});
    p.spike(C.teal,[[s*.04,-.08,-.01,.035],[s*.09,.03,-.04,0]]);
    p.col(C.gold,[[-.19,.06,.06],[-.25,.06,.06]],{n:10});
    p.finish();
    p=mk(hand[i]);
    p.col(C.teal,[[.0,.04,.034],[-.05,.052,.04],[-.1,.048,.036],[-.125,.02,.02]],{n:8});
    p.tube(C.teal,[[-s*.035,-.03,.02,.018,.018],[-s*.045,-.075,.045,.012,.012]],{n:6});
    p.finish();
    // gambe nere, lembi della tunica, stivali alti con ginocchiere oro a rombo
    p=mk(th[i]);
    p.col(C.blk,[[0,.085,.085],[-.15,.08,.08],[-.3,.066,.066],[-.44,.052,.052]],{n:10});
    p.plate(C.teal,[[s*-.075,.07,.125],[s*.1,.07,.12],[s*.11,-.16,.12],[s*.02,-.3,.11],[s*-.06,-.17,.12]],[0,0,1],.02,.01);
    p.plate(C.tealD,[[s*.11,.07,.08],[s*.12,.07,-.08],[s*.13,-.2,-.07],[s*.13,-.33,0],[s*.12,-.18,.08]],[s,0,0],.02,.01);
    p.plate(C.teal,[[s*-.07,.07,-.115],[s*.1,.07,-.11],[s*.11,-.2,-.11],[s*.02,-.36,-.1],[s*-.06,-.2,-.11]],[0,0,-1],.02,.01);
    p.finish();
    p=mk(kn[i]);
    p.col(C.teal,[[.03,.068,.074],[-.05,.068,.072],[-.2,.068,.066],[-.36,.052,.052],[-.46,.054,.06]],{n:10});
    p.col(C.gold,[[.04,.076,.082],[0,.076,.082]],{n:10});
    p.plate(C.gold,[[0,.14,.1],[.06,.05,.095],[0,-.07,.09],[-.06,.05,.095]],[0,0,1],.04,.01);
    p.col(C.gold,[[-.38,.06,.062],[-.43,.06,.064]],{n:10});
    p.tube(C.teal,[[0,-.45,-.05,.05,.04],[0,-.455,.05,.055,.04],[0,-.47,.15,.025,.02]],{n:8,ref:[0,1,0]});
    p.tube(C.gold,[[0,-.49,-.06,.052,.012],[0,-.492,.15,.03,.01]],{n:6,ref:[0,1,0]});
    p.finish();
  }
}

/* ======================= KRAGOR IL COLOSSO ======================= */
function kragor(B){
  const C={red:0xb0142a,redL:0xd02a44,mar:0x5c0c20,pink:0xf08cb0,gold:0xf0b83a,eye:0xffffff,gem:0x1a0c1e};
  const {mk,hips,spine,head,sh,el,hand,th,kn,joint:J,tails}=B;
  let p=mk(hips);
  p.col(C.mar,[[-.18,.02,.02],[-.13,.11,.085],[-.03,.12,.09],[.08,.1,.08]],{n:10});
  for(const s of [-1,1])p.plate(C.gold,[[s*.04,.04,.1],[s*.13,.05,.065],[s*.1,-.06,.075]],[s*.4,0,1],.025,.01);
  p.finish();
  // busto a V: vita stretta, petto e spalle larghe; fascia rosa e rombo nero bordato d'oro
  const torso=[[-.12,.1,.08],[0,.102,.082],[.12,.15,.1],[.26,.25,.13],[.38,.29,.14],[.46,.27,.12],[.53,.16,.09],[.6,.07,.07]];
  const S=surf(torso);
  p=mk(spine);
  p.col(C.red,torso,{n:12});
  for(const s of [-1,1]){
    p.ink(0);p.plate(C.pink,on(S,[[s*.03,.27],[s*.21,.44],[s*.25,.36],[s*.07,.18]]),[0,0,1],.008,.005);p.ink(1);
    p.ink(0);p.plate(C.mar,on(S,[[s*.12,.02],[s*.165,.12],[s*.17,-.02],[s*.12,-.1]]),[s*.7,0,1],.008,.005);p.ink(1);
  }
  const gz=S(0,.33);
  p.plate(C.gold,[[0,.44,gz],[.075,.33,gz-.008],[0,.19,gz],[-.075,.33,gz-.008]],[0,0,1],.035,.01);
  p.plate(C.gem,[[0,.415,gz+.02],[.05,.33,gz+.014],[0,.22,gz+.02],[-.05,.33,gz+.014]],[0,0,1],.02,.004,.15);
  p.col(C.red,[[.5,.09,.08],[.68,.075,.07]],{n:8});
  p.finish();
  // coda lunga che scende e si arriccia
  const tj=J(hips,0,-.06,-.11);p=mk(tj);
  p.tube(C.mar,[[0,0,0,.07,.07],[0,-.2,-.12,.062,.062],[.05,-.5,-.2,.052,.052],[.15,-.8,-.15,.042,.042],[.26,-.96,.0,.032,.032],[.34,-.9,.16,.018,.018],[.36,-.78,.22,0,0]],{n:8});
  p.finish();tails.push(tj);
  // testa piccola, senza volto: maschera scura, occhi bianchi a fessura, grandi corna oro
  const skull=[[0,0,0,0,.06],[.04,.05,.05,0,.05],[.1,.09,.085,0,.02],[.17,.1,.1,0,0],[.23,.095,.095,0,-.01],[.28,.065,.07,0,-.02],[.31,0,0,0,-.022]];
  const H=surf(skull);
  head.scale.setScalar(.85);
  p=mk(head);
  p.col(C.red,skull,{n:10});
  p.ink(0);p.plate(C.mar,on(H,[[-.088,.205],[.088,.205],[.072,.13],[0,.098],[-.072,.13]]),[0,0,1],.008,.006);p.ink(1);
  for(const s of [-1,1]){
    p.ink(0);p.plate(C.eye,on(H,[[s*.018,.16,.01],[s*.085,.192,.01],[s*.076,.165,.01],[s*.028,.146,.01]]),[s*.3,0,1],.006,.004,1.4);p.ink(1);
    p.spike(C.gold,[[s*.075,.2,-.01,.045],[s*.2,.22,-.02,.05],[s*.27,.32,-.02,.04],[s*.27,.45,-.01,.025],[s*.2,.58,.01,0]],{n:6});
  }
  p.finish();
  for(let i=0;i<2;i++){
    const s=i?1:-1;
    p=mk(sh[i]);
    p.col(C.red,[[.09,0,0],[.06,.11,.1],[-.03,.13,.115],[-.14,.09,.09]],{n:10});
    p.col(C.red,[[-.05,.085,.085],[-.17,.095,.088],[-.28,.07,.07],[-.36,.06,.06]],{n:10});
    p.col(C.mar,[[-.12,.05,.05,-s*.04,.0],[-.28,.04,.04,-s*.03,0]],{n:6});
    p.finish();
    p=mk(el[i]);
    p.col(C.red,[[0,.065,.065],[-.07,.08,.075],[-.2,.06,.06],[-.3,.045,.045]],{n:10});
    p.col(C.gold,[[-.22,.064,.064],[-.31,.056,.056]],{n:10});
    p.spike(C.gold,[[s*.05,-.25,0,.03],[s*.1,-.2,-.01,0]]);
    p.finish();
    // mani aperte ad artiglio
    p=mk(hand[i]);
    p.col(C.mar,[[0,.04,.025],[-.06,.055,.03],[-.1,.05,.028]],{n:8});
    for(const x of [-.035,-.012,.012,.035])p.spike(C.mar,[[x,-.09,0,.017],[x*1.3,-.16,.025,.014],[x*1.2,-.21,.06,0]],{n:5});
    p.spike(C.mar,[[-s*.045,-.04,.02,.018],[-s*.08,-.09,.05,0]],{n:5});
    p.finish();
    p=mk(th[i]);
    p.col(C.red,[[.02,.1,.1],[-.14,.12,.112],[-.34,.08,.082],[-.53,.055,.06]],{n:10});
    p.col(C.mar,[[-.06,.05,.06,-s*.06,0],[-.36,.035,.04,-s*.04,0]],{n:6});
    p.finish();
    p=mk(kn[i]);
    p.col(C.red,[[0,.06,.065],[-.12,.082,.085],[-.3,.06,.062],[-.52,.04,.045]],{n:10});
    p.col(C.gold,[[-.46,.058,.062],[-.52,.054,.058]],{n:10});
    p.tube(C.red,[[0,-.54,-.05,.045,.04],[0,-.55,.06,.055,.04],[0,-.555,.2,0,0]],{n:8,ref:[0,1,0]});
    p.finish();
  }
}

/* ======================= TITANO GALATTICO ======================= */
function titan(B){
  const C={white:0xeceaf4,shade:0xbab6d2,gold:0xeab432,brown:0x8e6236,navy:0x101a52,cyan:0x5ee8f0,black:0x0c0c16,star:0xe9f6ff};
  const {mk,hips,spine,head,sh,el,hand,th,kn,joint:J,tails}=B;
  let p=mk(hips);
  p.col(C.white,[[-.16,.02,.02],[-.12,.1,.08],[-.02,.115,.088],[.09,.105,.085]],{n:10});
  p.col(C.gold,[[-.03,.126,.098],[.07,.122,.095]],{n:12});
  p.col(C.brown,[[0,.13,.102],[.035,.13,.102]],{n:12});
  p.ink(0);p.gem(C.cyan,0,.02,.11,.035,.05,.02,1.2);p.ink(1);
  p.finish();
  // veste: lembi bianchi bordati d'oro, aperti davanti, lunghi dietro
  for(const [a,len,fl] of [[1.0,.9,.1],[-1.0,.9,.1],[1.75,.98,.16],[-1.75,.98,.16],[2.45,1.05,.18],[-2.45,1.05,.18],[Math.PI,1.08,.2]]){
    const sx=Math.sin(a),cz=Math.cos(a),r=.115,j=J(hips,sx*r,-.0,cz*r);p=mk(j);
    const path=k=>[sx*fl*k,-len*k,cz*fl*k];
    const pts=[[0,.1],[.3,.11],[.65,.095],[1,0]];
    p.tube(C.gold,pts.map(([k,w])=>[...path(k),w*1.18,.01]),{n:6,ref:[sx,0,cz]});
    p.tube(C.white,pts.map(([k,w])=>{const q=path(k);return [q[0]+sx*.006,q[1]+.01,q[2]+cz*.006,w,.012]}),{n:6,ref:[sx,0,cz]});
    p.finish();tails.push(j);
  }
  // busto slanciato; pettorale oro a V con gemma blu stellata; spallacci a mezzaluna
  const torso=[[-.1,.1,.085],[.02,.104,.085],[.15,.145,.095],[.28,.19,.11],[.4,.19,.108],[.48,.14,.088],[.55,.065,.06]];
  const S=surf(torso);
  p=mk(spine);
  p.col(C.white,torso,{n:12});
  p.ink(0);for(const s of [-1,1])p.plate(C.shade,on(S,[[s*.04,.12],[s*.1,.14],[s*.09,.0],[s*.04,-.02]]),[0,0,1],.006,.004);p.ink(1);
  p.plate(C.gold,on(S,[[-.19,.47],[0,.5],[.19,.47],[.12,.3],[0,.18],[-.12,.3]]),[0,0,1],.03,.01);
  const gz=S(0,.35)+.035;
  p.tube(C.gold,[[0,.35,gz-.01,.062,.062],[0,.35,gz+.008,.062,.062]],{n:10,ref:[0,1,0]});
  p.tube(C.navy,[[0,.35,gz,.048,.048],[0,.35,gz+.016,.048,.048]],{n:10,ref:[0,1,0],lit:.3});
  p.ink(0);p.gem(C.star,0,.35,gz+.02,.012,.03,.006,2);p.ink(1);
  p.ink(0);p.gem(C.star,0,.35,gz+.02,.03,.012,.006,2);p.ink(1);
  for(const s of [-1,1])p.tube(C.gold,[[s*.1,.47,-.01,.04,.022],[s*.22,.52,0,.055,.022],[s*.31,.6,0,.045,.018],[s*.34,.7,.01,.025,.014],[s*.3,.79,.02,0,0]],{n:6,flat:true});
  p.col(C.gold,[[.5,.085,.08],[.6,.078,.072]],{n:10});
  p.col(C.white,[[.55,.055,.05],[.68,.05,.05]],{n:8});
  p.finish();
  // testa allungata, occhi neri, gemma in fronte, cresta oro
  const skull=[[0,0,0,0,.05],[.04,.045,.045,0,.04],[.1,.075,.08,0,.015],[.18,.085,.09,0,0],[.26,.08,.085,0,-.01],[.31,.05,.06,0,-.02],[.34,0,0,0,-.022]];
  const H=surf(skull);
  head.scale.setScalar(.88);
  p=mk(head);
  p.col(C.white,skull,{n:10});
  for(const s of [-1,1]){
    p.ink(0);p.plate(C.black,on(H,[[s*.01,.2,.004],[s*.07,.226,.006],[s*.068,.182,.006],[s*.016,.168,.004]]),[s*.3,0,1],.006,.004);p.ink(1);
    p.ink(0);p.plate(C.white,on(H,[[s*.036,.2,.011],[s*.054,.206,.011],[s*.052,.194,.011],[s*.038,.19,.011]]),[s*.3,0,1],.003,.002,.6);p.ink(1);
    p.spike(C.gold,[[s*.05,.26,.0,.035,.025],[s*.13,.38,-.04,.025,.02],[s*.2,.5,-.09,0]],{n:4});
    p.spike(C.gold,[[s*.07,.22,-.02,.03,.02],[s*.22,.36,-.1,0]],{n:4});
  }
  p.spike(C.gold,[[0,.25,.06,.04,.03],[0,.4,.03,.03,.02],[0,.56,-.02,0]],{n:4});
  p.ink(0);p.gem(C.navy,0,.245,H(0,.245)+.004,.016,.024,.01,.6);p.ink(1);
  p.finish();
  // alone oro con otto rombi
  const halo=J(spine,0,.8,-.2);p=mk(halo);
  const ring=[];for(let k=0;k<28;k++){const a=k*tau/28;ring.push([Math.cos(a)*.52,Math.sin(a)*.52,0,.014,.014])}
  p.tube(C.gold,ring,{n:5,loop:true,flat:true,lit:.25});
  for(let k=0;k<8;k++){const a=k*tau/8+tau/16,c=Math.cos(a),s=Math.sin(a);
    p.tube(C.gold,[[c*.47,s*.47,0,0,0],[c*.56,s*.56,0,.045,.016],[c*.72,s*.72,0,0,0]],{n:4,flat:true,lit:.3})}
  p.finish();
  for(let i=0;i<2;i++){
    const s=i?1:-1;
    p=mk(sh[i]);
    p.col(C.white,[[.04,0,0],[.02,.07,.07],[-.1,.065,.065],[-.34,.045,.045]],{n:8});
    p.finish();
    p=mk(el[i]);
    p.col(C.white,[[0,.048,.048],[-.12,.05,.05],[-.3,.036,.036]],{n:8});
    p.col(C.gold,[[-.15,.058,.058],[-.27,.05,.05]],{n:8,flat:true});
    p.finish();
    p=mk(hand[i]);
    p.col(C.white,[[0,.035,.022],[-.05,.048,.026],[-.09,.044,.024]],{n:8});
    for(const x of [-.03,-.01,.01,.03])p.spike(C.white,[[x,-.08,0,.013],[x*1.2,-.15,.02,.011],[x*1.1,-.2,.05,0]],{n:5});
    p.spike(C.white,[[-s*.04,-.03,.015,.014],[-s*.08,-.08,.04,0]],{n:5});
    p.finish();
    p=mk(th[i]);
    p.col(C.white,[[0,.08,.08],[-.2,.075,.075],[-.5,.05,.05]],{n:10});
    p.finish();
    p=mk(kn[i]);
    p.col(C.white,[[0,.05,.052],[-.15,.058,.058],[-.5,.035,.035]],{n:10});
    p.col(C.gold,[[-.44,.048,.05],[-.5,.045,.046]],{n:8,flat:true});
    p.tube(C.white,[[0,-.52,-.04,.04,.03],[0,-.53,.06,.045,.03],[0,-.535,.12,.02,.015]],{n:8,ref:[0,1,0]});
    p.spike(C.gold,[[0,-.535,.11,.022,.016],[0,-.54,.22,0]],{n:4,ref:[0,1,0]});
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

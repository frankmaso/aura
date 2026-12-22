// Modelli articolati. Ogni osso usa una sola geometria, anche per gli inserti luminosi.
import * as THREE from 'three';
import {V,dotTex} from './util.js';

const tau=Math.PI*2;
function joint(parent,x,y,z){
  const bone=new THREE.Group();
  bone.position.set(x,y,z);
  parent.add(bone);
  return bone;
}

function sculpt(bone,material){
  const points=[],colors=[],lights=[],softs=[];
  function face(a,b,c,color,lit,soft=0){
    points.push(...a,...b,...c);
    for(let i=0;i<3;i++){colors.push(color.r,color.g,color.b);lights.push(lit);softs.push(soft)}
  }
  // profilo più morbido: tra due sezioni ne inserisce una interpolata (Catmull-Rom)
  function smoothRows(rows){
    if(rows.length<3)return rows;
    const R=rows.map(([y,w,d,x=0,z=0])=>[y,w,d,x,z]),out=[];
    const cr=(p0,p1,p2,p3,t)=>.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t*t+(-p0+3*p1-3*p2+p3)*t*t*t);
    for(let i=0;i<R.length-1;i++){
      const a=R[Math.max(0,i-1)],b=R[i],c=R[i+1],e=R[Math.min(R.length-1,i+2)];
      out.push(b);
      // le punte (raggio 0) restano punte: niente rigonfiamenti prima della chiusura
      if(b[1]>0&&c[1]>0)out.push(b.map((_,k)=>k===1||k===2?Math.max(0,cr(a[k],b[k],c[k],e[k],.5)):cr(a[k],b[k],c[k],e[k],.5)));
    }
    out.push(R[R.length-1]);return out;
  }
  // Sezioni ellittiche dal basso in alto [quota, raggi X/Z, offset X/Z]. Superficie liscia.
  function shell(hex,rows,n=10,lit=0){
    const color=new THREE.Color(hex),soft=n>=8?1:0;
    if(soft){n=Math.round(n*2);rows=smoothRows(rows)}
    let prev;
    for(const [y,w,d,x=0,z=0] of rows){
      const row=Array.from({length:n},(_,i)=>[x+w*Math.sin(i*tau/n),y,z+d*Math.cos(i*tau/n)]);
      if(prev)for(let i=0;i<n;i++){
        const j=(i+1)%n;
        face(prev[i],prev[j],row[i],color,lit,soft);
        face(prev[j],row[j],row[i],color,lit,soft);
      }
      prev=row;
    }
  }
  function gem(hex,x,y,z,w,h,d,lit=0){
    shell(hex,[[y-h,0,0,x,z],[y,w,d,x,z],[y+h,0,0,x,z]],6,lit);
  }
  // Piastra a rilievo con bordo poligonale e cresta centrale.
  function plate(hex,s,z,depth,outline,lit=0){
    const color=new THREE.Color(hex);
    const ring=outline.map(([x,y,d=0])=>[x*s,y,z+d]);
    const peak=[0,0,z+depth];
    for(const p of ring){peak[0]+=p[0]/ring.length;peak[1]+=p[1]/ring.length}
    for(let i=0;i<ring.length;i++)face(ring[i],ring[(i+1)%ring.length],peak,color,lit);
  }
  function finish(){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geo.setAttribute('glow',new THREE.Float32BufferAttribute(lights,1));
    // normali: lisce sulle superfici (media per vertice coincidente), nette su piastre e gemme
    const N=new Float32Array(points.length),acc=new Map(),key=i=>Math.round(points[i]*2e3)+','+Math.round(points[i+1]*2e3)+','+Math.round(points[i+2]*2e3);
    for(let f=0;f<points.length;f+=9){
      const ax=points[f+3]-points[f],ay=points[f+4]-points[f+1],az=points[f+5]-points[f+2],bx=points[f+6]-points[f],by=points[f+7]-points[f+1],bz=points[f+8]-points[f+2];
      let nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;
      for(let v=0;v<3;v++){const i=f+v*3;N[i]=nx;N[i+1]=ny;N[i+2]=nz;
        if(softs[i/3]){const k=key(i);let a=acc.get(k);if(!a){a=[0,0,0];acc.set(k,a)}a[0]+=nx;a[1]+=ny;a[2]+=nz}}}
    for(let i=0;i<points.length;i+=3)if(softs[i/3]){const a=acc.get(key(i)),l=Math.hypot(a[0],a[1],a[2])||1;N[i]=a[0]/l;N[i+1]=a[1]/l;N[i+2]=a[2]/l}
    geo.setAttribute('normal',new THREE.BufferAttribute(N,3));
    const mesh=new THREE.Mesh(geo,material);
    mesh.castShadow=true;bone.add(mesh);
  }
  return {shell,gem,plate,finish};
}

function crown(spine,material,gold,light){
  const halo=joint(spine,0,.61,-.32),jewels=sculpt(halo,material);
  for(const [r,t] of [[.72,.016],[.78,.006]]){
    const ring=new THREE.Mesh(new THREE.TorusGeometry(r,t,5,64),
      new THREE.MeshBasicMaterial({color:new THREE.Color(gold).multiplyScalar(1.7)}));
    halo.add(ring);
  }
  for(let i=0;i<12;i++){
    const a=i*tau/12,x=Math.sin(a),y=Math.cos(a);
    const point=(r,w)=>[x*r+y*w,y*r-x*w];
    jewels.plate(gold,1,0,.04,[point(.64,0),point(.775,.064),point(i%3?.88:1,0),point(.775,-.064)]);
    jewels.gem(light,x*.774,y*.774,.05,.024,.024,.024,3);
  }
  jewels.finish();
  return halo;
}

export function makeFighter(o){
  const titan=o.style==='titan',heavy=o.style==='crusher',sc=o.scale;
  const g=new THREE.Group(),body=joint(g,0,0,0);body.scale.setScalar(sc);
  const hips=joint(body,0,1,0),spine=joint(hips,0,.1,0),head=joint(spine,0,.74,0);
  const sh=[],el=[],hand=[],th=[],kn=[],tails=[];
  const {armor,cloth,skin,trim,eye}=o;
  const metal=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.48,metalness:.27});
  const flare={value:0},rimC={value:new THREE.Color(o.aura).lerp(new THREE.Color(1,1,1),.3).multiplyScalar(.9)};
  metal.onBeforeCompile=s=>{
    s.uniforms.flare=flare;s.uniforms.rimC=rimC;
    s.vertexShader='attribute float glow; varying float vGlow;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvGlow=glow;');
    // contorno luminoso del colore dell'aura: stacca il personaggio dallo sfondo
    s.fragmentShader='uniform float flare; uniform vec3 rimC; varying float vGlow;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\nfloat rimF=pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),3.2);\ntotalEmissiveRadiance+=vColor.rgb*(.18+vGlow)+vec3(flare)+rimC*rimF;');
  };
  const width=heavy?.39:titan?.35:.28;
  const waist=sculpt(hips,metal);
  waist.shell(cloth,[[-.16,0,0],[-.07,.21,.14],[.13,.185,.135],[.18,0,0]]);
  waist.shell(trim,[[.025,.2,.14],[.04,.224,.16],[.09,.224,.16],[.1,.19,.14]]);
  waist.gem(eye,0,.066,.165,.058,.052,.04,1.3);
  for(const s of [-1,1])waist.plate(armor,s,.12,.064,[[.08,.04],[.21,.08],[.29,-.17],[.15,-.13]]);
  waist.finish();
  const torso=sculpt(spine,metal);
  torso.shell(cloth,[[0,.165,.124],[.25,.214,.143],[.46,width,.184],[.56,width*.69,.128],[.6,.083,.086],[.7,.08,.08]]);
  for(let i=0;i<3;i++){
    const y=.035+i*.08,w=.18+i*.02;
    torso.shell(i===1?skin:armor,[[y,w-.02,.13],[y+.062,w+.01,.166],[y+.088,w-.02,.13]]);
  }
  for(const s of [-1,1]){
    torso.plate(armor,s,.14,.12,[[0,.48],[width*.82,.564,-.08],[width,.41,-.09],[width*.71,.28],[.04,.21,.028]]);
    torso.plate(trim,s,.193,.038,[[.02,.37],[width*.95,.52,-.088],[width*.83,.445,-.022],[.044,.32,.034]]);
    torso.plate(eye,s,.221,.018,[[.04,.3],[width*.67,.36,-.012],[width*.44,.306],[.042,.27]],1.8);
  }
  if(titan){
    // Eclissi al centro della corazza
    for(let i=0;i<24;i++){
      const point=(j,r)=>[Math.cos(j*tau/24)*r,.37+Math.sin(j*tau/24)*r];
      torso.plate(trim,1,.277,.026,[point(i,.139),point(i+1,.139),point(i+1,.106),point(i,.106)]);
      torso.plate(eye,1,.298,.012,[point(i,.105),point(i+1,.105),point(i+1,.081),point(i,.081)],2.2);
      torso.plate(0x160b3f,1,.298,.012,[point(i,.082),point(i+1,.082),[0,.37]]);
    }
    torso.gem(eye,0,.37,.32,.014,.042,.016,2);
  }else if(heavy){
    torso.gem(trim,0,.369,.247,.111,.16,.049);
    torso.gem(cloth,0,.37,.277,.084,.12,.042);
    torso.gem(eye,0,.37,.308,.057,.091,.032,2.4);
  }else{
    torso.plate(cloth,1,.269,.018,[[-.2,.49],[-.145,.505],[.164,.194],[.102,.152]]);
    torso.gem(trim,-.092,.429,.293,.059,.059,.018);
  }
  torso.shell(titan?trim:heavy?armor:0xd43a18,[[.486,.13,.11],[.55,.215,.164],[.636,.169,.145],[.59,.094,.084]]);
  torso.finish();
  const mask=sculpt(head,metal);
  mask.shell(skin,[[-.156,0,0,0,.062],[-.107,.097,.097,0,.026],[-.016,.131,.135],[.086,.126,.118],[.149,.068,.07],[.16,0,0]],12);
  mask.shell(cloth,[[-.054,.116,.147],[.023,.147,.158],[.088,.12,.126]]);
  for(const s of [-1,1]){
    mask.plate(eye,s,.159,.012,[[.009,.005],[.118,.043,-.043],[.082,-.006,-.013],[.026,-.018]],4);
    mask.plate(armor,s,.151,.031,[[0,.011],[.14,.067,-.062],[.118,.148,-.084],[0,.178,-.083]]);
    mask.plate(trim,s,.137,.025,[[.124,.024,-.038],[.132,-.068,-.06],[.045,-.146],[.07,-.046]]);
    mask.gem(armor,s*.134,.014,-.012,.045,.112,.08);
    if(heavy){
      mask.shell(trim,[[.04,.048,.045,s*.123],[.102,.067,.067,s*.17],[.19,.051,.056,s*.241],[.295,.025,.033,s*.256],[.38,0,0,s*.215]],7);
      mask.shell(0xffedb5,[[-.104,.026,.027,s*.07,.142],[-.021,0,0,s*.089,.167]],5);
    }else if(titan){
      for(let j=0;j<2;j++)mask.shell(j?trim:armor,[[.012,.022,.054,s*.119],[.143,.044,.072,s*(.14+j*.047)],[.38-j*.09,0,0,s*(.21+j*.13),-.07]],6);
    }
  }
  mask.plate(titan?armor:cloth,1,.148,.038,[[0,.002],[-.084,-.038],[-.045,-.14],[0,-.165],[.045,-.14],[.084,-.038]]);
  if(titan||heavy)mask.gem(trim,0,.105,.156,.041,titan?.21:.092,.035);
  if(titan||heavy)mask.gem(eye,0,.102,.186,.018,.046,.017,2);
  if(!titan&&!heavy){
    mask.plate(eye,1,.179,.01,[[-.146,.053],[-.11,.005],[0,-.015],[.13,.052],[0,.016]],2);
    for(let i=-3;i<=3;i++)mask.shell(0x152635,[[.052,.052,.075,i*.03,-.02],[.14,.049,.065,i*.036,-.055],[.31-Math.abs(i)*.041,0,0,i*.065,-.19]],6);
    for(const s of [-1,1]){
      const tail=joint(spine,.12*s,.565,-.119),scarf=sculpt(tail,metal);
      scarf.plate(0xf34a1a,s,0,.034,[[0,0],[.17,-.05,-.16],[.48,-.38,-.37],[.79,-.56,-.63],[.39,-.52,-.38],[.09,-.18,-.16]]);
      scarf.finish();tails.push(tail);
    }
  }
  mask.finish();
  const bulk=heavy?1.38:titan?1.17:1;
  for(const s of [-1,1]){
    const shoulder=joint(spine,s*width,.467,0),elbow=joint(shoulder,0,-.337,0);
    sh.push(shoulder);el.push(elbow);hand.push(joint(elbow,0,-.33,.038));
    const upper=sculpt(shoulder,metal);
    upper.shell(skin,[[-.37,.05,.05],[-.29,.073*bulk,.084],[-.16,.093*bulk,.095],[0,.083,.08]]);
    const wing=titan?.28:heavy?.22:.14;
    upper.shell(!heavy&&!titan&&s<0?cloth:armor,[[-.13,.08,.09],[-.052,wing,.162,s*.05],[.076,wing*.92,.174,s*.04],[.145,.077,.084],[.148,0,0]],8);
    upper.plate(trim,s,.164,.038,[[-.07,.083],[wing+.075,.16,-.16],[wing+.056,.014,-.09],[.02,-.087]]);
    upper.gem(eye,s*.082,.037,.199,.037,.051,.027,2);
    if(titan||heavy)upper.shell(heavy?trim:armor,[[.033,.094,.087,s*.08],[.135,.083,.076,s*.175],[titan?.43:.29,0,0,s*(titan?.42:.295),-.078]],6);
    upper.finish();
    const lower=sculpt(elbow,metal);
    lower.shell(cloth,[[-.35,.071,.069],[-.18,.081,.083],[0,.069,.065],[.046,0,0]]);
    lower.shell(armor,[[-.29,.07,.07],[-.22,.094*bulk,.091],[-.063,.101*bulk,.114],[-.014,.06,.065]]);
    lower.shell(trim,[[-.286,.081,.08],[-.255,.087*bulk,.085]]);
    lower.gem(eye,0,-.143,.104,.022,.083,.017,2.1);
    lower.shell(skin,[[-.405,.033,.036],[-.38,.074,.073],[-.326,.083,.079],[-.286,.066,.064]],8);
    for(let i=0;i<4;i++)lower.gem(armor,(i-1.5)*.032,-.36,.063,.024,.043,.033);
    lower.finish();
    const thigh=joint(hips,s*.114,-.065,0),knee=joint(thigh,0,-.429,0);
    th.push(thigh);kn.push(knee);
    const leg=sculpt(thigh,metal);
    leg.shell(cloth,[[-.48,.06,.071],[-.36,.084,.089],[-.146,.102*bulk,.114],[0,.094,.096]]);
    leg.plate(armor,s,.09,.049,[[.008,-.175],[.11,-.11],[.08,-.32],[.008,-.387]]);
    leg.finish();
    const boot=sculpt(knee,metal);
    boot.shell(armor,[[-.49,.08,.14,0,.053],[-.41,.083,.14,0,.053],[-.34,.067,.068],[-.14,.097*bulk,.111],[0,.079,.081]]);
    boot.gem(trim,0,-.025,.088,.09,.139,.047);
    boot.gem(eye,0,-.033,.13,.028,.052,.016,1.5);
    boot.shell(trim,[[-.495,.088,.147,0,.052],[-.465,.087,.148,0,.052]]);
    boot.finish();
  }
  const halo=titan?crown(spine,metal,trim,eye):null;
  const aura=new THREE.Sprite(new THREE.SpriteMaterial({map:dotTex,color:o.aura,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false}));
  aura.scale.set(3.2*sc,4.2*sc,1);aura.position.set(0,1.16*sc,-.61*sc);g.add(aura);
  const light=new THREE.PointLight(o.aura,0,12*sc,1.6);light.position.set(0,1.4*sc,-.75*sc);g.add(light);
  return {g,body,hips,spine,head,sh,el,hand,th,kn,aura,light,halo,tails,flare,rimC,sc};
}

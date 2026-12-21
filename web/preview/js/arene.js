import * as THREE from 'three';
import {fbm2,rand,V} from './util.js';

export const ARENAS={
  canyon:{name:'Canyon libero'},
  lyra:{name:'Isole di Lyra'},
  vulkar:{name:'Vulkar',fog:0xb34a30,sun:0xff9967,ambient:0xbca3ff,ground:0xf64109},
  nova:{name:'Nova City',fog:0x765291,sun:0xff9b83,ambient:0xa79dff,ground:0x285182},
  orbital:{name:'Orbital Rift',fog:0x211c49,sun:0xbbecff,ambient:0x817db7,ground:0x4f2e79},
  kryos:{name:'Kryos',fog:0xa2deff,sun:0xe4fdff,ambient:0x93d9ff,ground:0x3791ca},
  tempest:{name:'Tempest',fog:0x7378ac,sun:0xd3cfff,ambient:0xb4beff,ground:0x684cb5}
};

// La stessa quota alimenta la mesh, le collisioni e i crateri.
export const heights={
  vulkar(x,z){
    const r=Math.hypot(x+96,z+256);
    const volcano=Math.min(103,155-r*1.12)-Math.max(0,35-r)*.9;
    const flow=Math.abs(x-29*Math.sin(z*.044)-14);
    return Math.max(volcano,Math.min(11,flow*.76-6)+fbm2(x*.034,z*.034)*14,
      24-Math.hypot(x,z)*1.1);
  },
  nova:()=>0,
  orbital:()=>-65,
  tempest:()=>-43,
  kryos(x,z){
    const wall=Math.max(0,Math.abs(x)-58+z*.13,-z-270);
    return Math.min(wall,160)*(.47+.52*fbm2(x*.019,z*.019))+fbm2(x*.04,z*.04)*4;
  }
};

export const skies=`
  #ifdef VULKAR
    float ash=fbm(d.xy*6.+vec2(uTime*.024,0.));
    col=mix(vec3(1.9,.26,.036),vec3(.055,.016,.042),smoothstep(.0,.56,h+.38*(ash-.4)));
    col+=vec3(.94,.15,.02)*smoothstep(.44,.8,ash)+vec3(3.,1.,.2)*pow(sd,500.);
  #endif
  #ifdef NOVA
    col=mix(vec3(1.3,.24,.21),vec3(.044,.018,.16),smoothstep(.0,.46,h));
    float sun=length(d-normalize(vec3(.26,.205,-1.)));
    col+=vec3(1.,.21,.08)*exp(-9.*sun);
    if(sun<.112&&fract(h*74.)<.6+h*1.6)col=vec3(2.,.48+h*2.,.22);
  #endif
  #ifdef ORBITAL
    vec2 p=d.xy*vec2(4.,8.);
    float cloud=fbm(p+uTime*.002);
    col=vec3(.004,.003,.021)+vec3(.39,.038,.52)*pow(cloud,3.)+
        vec3(.024,.23,.61)*smoothstep(.49,.82,fbm(p*.78+cloud));
    float moon=length(d-normalize(vec3(-.44,.27,-1.)));
    if(moon<.225)col=vec3(.02,.015,.07)+vec3(.04,.44,1.)*pow(moon/.225,5.)*(.8+cloud);
    else col+=vec3(.09,.68,1.6)*exp(-65.*(moon-.225));
  #endif
  #if defined(ORBITAL) || defined(NOVA) || defined(KRYOS)
    vec2 star=d.xy*144.;
    col+=smoothstep(.955,1.,h2(floor(star)))*(1.-smoothstep(.01,.18,length(fract(star)-.5)));
  #endif
  #ifdef KRYOS
    col=mix(vec3(.43,.88,1.),vec3(.013,.05,.19),smoothstep(0.,.39,h));
    float veil=.22+.13*sin(d.x*7.+uTime*.24)+.05*sin(d.x*19.);
    col+=vec3(.08,1.1,.62)*exp(-13.*abs(h-veil))*(.4+.6*n2(vec2(d.x*120.,uTime*.2)));
  #endif
  #ifdef TEMPEST
    float cloud=fbm(d.xy*vec2(4.,9.)+uTime*.026);
    col=mix(vec3(.05,.037,.13),vec3(.48,.53,.85),cloud);
    float storm=fract(uTime*.17);
    float bolt=d.x-.39+.12*h+.08*(n2(vec2(h*44.,floor(uTime*.17)))-.5);
    col+=vec3(.44,.68,1.)*exp(-storm*22.)*(cloud+4.*exp(-200.*abs(bolt)));
    col+=vec3(.38,.3,.49)*(1.-smoothstep(-.4,.03,h));
  #endif`;

const block=new THREE.BoxGeometry(1,1,1);
const spire=new THREE.CylinderGeometry(.07,1,1,6);
const shelf=new THREE.CylinderGeometry(1,.17,1,9);

function skyline(w){
  const glass=new THREE.MeshStandardMaterial({color:0x192442,roughness:.43});
  glass.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 facade;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfacade=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader='varying vec3 facade;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`
      vec2 cell=vec2((facade.x+facade.z)/2.,facade.y/2.5);
      float light=fract(sin(dot(floor(cell),vec2(71.1,33.2)))*2367.);
      vec3 neon=mix(vec3(.03,1.,1.9),vec3(2.,.14,.55),step(.5,fract((facade.x+facade.z)/84.)));
      if(abs(normal.y)<.8&&fract(cell.x)>.23&&fract(cell.y)>.4&&light>.36)
        totalEmissiveRadiance+=neon*light;
      if(fract(cell.y*.25)<.047)totalEmissiveRadiance+=neon*.65;`);
  };
  w.decor.push(glass);
  for(let row=0;row<6;row++)for(const side of [-1,1])for(let col=0;col<3;col++){
    const x=side*(33+col*44),z=-63-row*51-col*7;
    const floors=2+((row*7+col*3+(side+1))%7);
    let below=null;
    for(let i=0;i<floors;i++){
      const width=i===floors-1?15:21;
      below=w.chunk(block,x,5+i*10,z,width,10,width,0,below,'torre');
      below.m.material=glass;
    }
    if(floors>5)w.chunk(spire,x,floors*10+6,z,1.6,12,1.6,0,below,'antenna').m.material=glass;
  }
}

export function weather(world,fx,dt,cam){
  const t=world.sky.u.uTime.value;
  if(world.arena==='vulkar'&&t%6<2){
    const vent=V(-96,103,-256);
    fx.fire.emit(vent,V(rand(-18,18),rand(22,52),rand(-18,18)),9,3,2,.95,new THREE.Color(3,.35,.025),{g:26});
    if(Math.random()<dt*12)fx.smoke.emit(vent,V(11,28,2),18,12,4,.63,new THREE.Color(.15,.077,.064));
  }
  if(world.arena==='kryos'&&Math.random()<dt*42){
    const p=cam.clone().add(V(rand(-19,19),9,rand(-23,-4)));
    fx.spark.emit(p,V(2,-4,0),.09,0,4,.9,new THREE.Color(.8,1,1.3));
  }
}

export function buildArena(w,rocks){
  switch(w.arena){
    case 'nova':skyline(w);break;
    case 'vulkar':
      for(let i=0;i<32;i++){
        const x=(i%2?1:-1)*rand(24,152),z=rand(-270,-58);
        if(w.hAt(x,z)>1&&w.hAt(x,z)<35)w.pillar(x,z,rand(14,48),rand(4,9),'basalto');
      }
      break;
    case 'orbital':
      for(let i=0;i<105;i++){
        const z=rand(-400,-53),r=rand(2,Math.min(24,-z*.12));
        const x=rand(-.94,.94)*z,y=rand(-45,98);
        if(Math.hypot(x/z-.44,(y-25)/z+.27)<.25+r/-z)continue;
        w.chunk(rocks[i%3],x,y,z,r,r*rand(.62,1.1),r,rand(0,6),null,'asteroide');
      }
      break;
    case 'kryos':
      for(let i=0;i<23;i++){
        const x=(i%2?1:-1)*rand(32,147),z=rand(-300,-60);
        for(let j=0;j<4;j++){
          const h=rand(17,72),px=x+rand(-14,14),pz=z+j*7;
          const c=w.chunk(spire,px,w.hAt(px,pz)+h*.44,pz,9,h,9,rand(0,6),null,'cristallo');
          c.m.rotation.z=rand(-.32,.32);
        }
      }
      break;
    case 'tempest':
      for(let i=0;i<18;i++){
        const x=(i%2?1:-1)*(36+i%3*34),z=-79-i*18,y=12+26*Math.sin(i*2.7),r=16+i%4*3;
        const base=w.chunk(shelf,x,y,z,r,22,r,i,null,'isola');
        for(let j=-1;j<=1;j++){
          const h=j?10:21;
          w.chunk(block,x+j*7,y+11+h/2,z,4,h,4,0,base,'obelisco');
        }
      }
      break;
  }
}

// Funzioni di servizio condivise
import * as THREE from 'three';
export const clamp=(v,a,b)=>v<a?a:v>b?b:v, lerp=(a,b,t)=>a+(b-a)*t, rand=(a,b)=>a+Math.random()*(b-a), pick=a=>a[Math.random()*a.length|0];
export const smooth=t=>t*t*(3-2*t);
export const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
export const UP=V(0,1,0);
export const $=s=>document.querySelector(s);
export function mkCanvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
export function tex(c,rep){const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;if(rep){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep,rep)}return t}
// rumore 2D deterministico (value noise) per terreno e texture
const P=new Uint8Array(512);{const p=[...Array(256).keys()];let s=1337;for(let i=255;i>0;i--){s=(s*16807)%2147483647;const j=s%(i+1);[p[i],p[j]]=[p[j],p[i]]}for(let i=0;i<512;i++)P[i]=p[i&255]}
const grad=(h,x,y)=>{const u=h&1?x:-x,v=h&2?y:-y;return(h&4?u+v:u-v)*.7};
export function noise2(x,y){const X=Math.floor(x)&255,Y=Math.floor(y)&255;x-=Math.floor(x);y-=Math.floor(y);const u=x*x*(3-2*x),v=y*y*(3-2*y);
  const a=P[X]+Y,b=P[X+1]+Y;return lerp(lerp(grad(P[a],x,y),grad(P[b],x-1,y),u),lerp(grad(P[a+1],x,y-1),grad(P[b+1],x-1,y-1),u),v)}
export function fbm2(x,y,o=5){let a=.5,s=0,f=1;for(let i=0;i<o;i++){s+=a*noise2(x*f,y*f);f*=2.03;a*=.5}return s}
// tessitura morbida rotonda (particelle)
// anello sfumato: alone colorato attorno alle sfere (si vede anche contro il cielo chiaro)
export const ringTex=(()=>{const c=mkCanvas(64,64),g=c.getContext('2d'),gr=g.createRadialGradient(32,32,0,32,32,32);gr.addColorStop(0,'rgba(255,255,255,0)');gr.addColorStop(.42,'rgba(255,255,255,0)');gr.addColorStop(.62,'rgba(255,255,255,.85)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)})();
export const dotTex=(()=>{const c=mkCanvas(64,64),g=c.getContext('2d'),gr=g.createRadialGradient(32,32,0,32,32,32);gr.addColorStop(0,'#fff');gr.addColorStop(.3,'rgba(255,255,255,.8)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)})();
// tessitura di fumo: macchia morbida con rumore
export const smokeTex=(()=>{const S=128,c=mkCanvas(S,S),g=c.getContext('2d'),im=g.createImageData(S,S);
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){const dx=(x-S/2)/(S/2),dy=(y-S/2)/(S/2),r=Math.hypot(dx,dy);const n=fbm2(x*.06,y*.06,4)*.9+.5;
    const a=clamp((1-r)*1.6,0,1)**1.5*clamp(n*1.3-.1,0,1);const i=(y*S+x)*4;im.data[i]=im.data[i+1]=im.data[i+2]=200+n*55|0;im.data[i+3]=a*255|0}
  g.putImageData(im,0,0);const t=new THREE.CanvasTexture(c);return t})();

// Le durate sono in secondi, misurate sui campioni della webcam.
const clamp=x=>Math.max(-1,Math.min(1,x));
const axis=x=>Math.sign(x)*clamp(Math.max(0,Math.abs(x)-.22)/.78);

export function twoFingers(h,th){
  const [i,m,r,p]=h.fc;
  return h.up&&h.middleUp&&i>th.ext&&m>th.ext&&Math.max(r,p)<th.curl+.1;
}

export class Motion {
  constructor(head={x:.5,y:.21}){
    this.head=head;
    this.reset();
  }
  reset(){
    this.kind='';
    this.progress=0;
    this.drive=null;
    this.last=-Infinity;
    this.blockUntil=0;
    this.latched=false;
    this.release=null;
  }
  lost(){
    this.drive=null;
    this.kind='';
    this.progress=0;
  }
  sample(hands,now,mode){
    if(now-this.last>.22){this.lost();this.release=null}
    this.last=now;
    const sign=hands.find(h=>h.two);
    if(!sign){
      this.release??=now;
      if(now-this.release>=.15)this.latched=false;
    }else this.release=null;
    if(mode!=='idle'&&mode!=='guard'&&mode!=='aura'){
      this.blockUntil=now+.28;
      this.lost();
      return;
    }
    if(now<this.blockUntil)return;
    const [a,b]=hands;
    const near=sign&&Math.abs(sign.tip[0]-this.head.x)*sign.asp<.31&&
      Math.abs(sign.tip[1]-this.head.y)<.155;
    const palms=b&&hands.every(h=>h.st==='open'&&h.nz>.45&&h.ext>=3)&&
      (b.cx-a.cx)*a.asp>(a.size+b.size)*(this.drive?1.55:1.85);
    const chest=palms&&hands.every(h=>h.cy>.44&&h.cy<.84)&&Math.abs(a.cy-b.cy)<.18;
    const kind=near?'salto':palms&&(this.drive||chest)?'volo':'';
    if(!kind){this.lost();return}
    if(kind!==this.kind){
      this.lost();
      this.kind=kind;
      this.since=now;
    }
    if(kind==='salto'){
      this.progress=Math.min(1,(now-this.since)/.25);
      if(this.progress===1&&!this.latched){
        this.latched=true;
        return 'teleport';
      }
      return;
    }
    const x=(a.cx+b.cx)/2,y=(a.cy+b.cy)/2,size=(a.size+b.size)/2;
    // Ogni ingresso misura la posizione di riposo e la distanza dalla camera.
    if(this.since===now)this.origin={x,y,size};
    const o=this.origin;
    if(!this.drive&&Math.hypot((x-o.x)*a.asp,y-o.y)>.07){
      this.since=now;
      this.origin={x,y,size};
    }
    this.progress=Math.min(1,(now-this.since)/.6);
    if(this.progress===1){
      const span=Math.max(.12,Math.min(.23,o.size*1.65));
      this.drive={x:axis((x-o.x)*a.asp/span),y:axis((o.y-y)/span),
        z:-axis((size/o.size-1)/.42)};
    }
  }
}

// Spostamento limitato alla parte giocabile dell'arena. I nemici restano davanti.
export class Travel {
  constructor(){this.reset()}
  reset(){
    this.cooldown=0;
    this.immune=0;
    this.v={x:0,y:0,z:0};
    this.side=1;
    this.message='';
    this.notice=0;
  }
  tick(dt){
    for(const k of ['cooldown','immune','notice'])this[k]=Math.max(0,this[k]-dt);
  }
  safe(world,p){
    return Math.abs(p.x)<=145&&p.z>=-315&&p.z<=6&&p.y<=139&&
      p.y>=world.hAt(p.x,p.z)+1.7&&
      !world.chunks.some(c=>c.alive&&c.c.distanceTo(p)<c.r+1.6);
  }
  move(dt,world,p,drive,enemy){
    if(!drive){this.v.x=this.v.y=this.v.z=0;return}
    const next=p.clone();
    for(const k of ['x','y','z']){
      this.v[k]+=(drive[k]-this.v[k])*(1-Math.exp(-dt*9));
      next[k]+=this.v[k]*dt*(k==='y'?15:22);
    }
    if(enemy)next.z=Math.max(next.z,Math.min(p.z,enemy.z+9));
    next.y=Math.max(next.y,world.hAt(next.x,next.z)+1.8);
    if(next.y-p.y>1.2||!this.safe(world,next))return;
    p.copy(next);
  }
  blink(world,p,enemy,player){
    if(this.cooldown)return false;
    const anchor=enemy||p;
    for(const dx of [10,-10,16,-16]){
      const dest=p.clone();
      dest.x=anchor.x+dx*this.side;
      dest.z=enemy?enemy.z+18:p.z-12;
      dest.y=Math.max(anchor.y+2,world.hAt(dest.x,dest.z)+3);
      if(!this.safe(world,dest))continue;
      if(!player.spend(15)){this.message='Energia insufficiente';this.notice=1;return false}
      p.copy(dest);
      this.cooldown=1.2;
      this.immune=.18;
      this.side*=-1;
      return true;
    }
    this.message='Destinazione occupata';
    this.notice=1;
    return false;
  }
}

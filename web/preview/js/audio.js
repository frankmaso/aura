// Suoni sintetizzati (nessun file audio): base presa da Starblade, più carica, onda ed esplosioni a distanza
export class Sfx{
  init(){
    if(this.ctx){if(this.ctx.state==='suspended')this.ctx.resume();return}
    try{const AC=window.AudioContext||window.webkitAudioContext;this.ctx=new AC()}catch(e){return}
    const c=this.ctx;this.out=c.createDynamicsCompressor();this.out.threshold.value=-16;this.out.ratio.value=6;this.out.connect(c.destination);
    this.master=c.createGain();this.master.gain.value=.7;this.master.connect(this.out);
    const len=c.sampleRate*3,buf=c.createBuffer(1,len,c.sampleRate),d=buf.getChannelData(0);for(let i=0;i<len;i++)d[i]=Math.random()*2-1;this.nbuf=buf;
    // rumore marrone (più cupo) per vento e boati
    const bb=c.createBuffer(1,len,c.sampleRate),bd=bb.getChannelData(0);let l=0;for(let i=0;i<len;i++){l=(l+.02*(Math.random()*2-1))/1.02;bd[i]=l*3.5}this.bbuf=bb;
    this.charge=this.loop(110,'sawtooth',500);this.beam=this.loop(70,'sawtooth',900,true);this.wind=this.windLoop();this.aura=this.loop(48,'sawtooth',260,true);
  }
  loop(f,type,cut,noisy){const c=this.ctx,o1=c.createOscillator(),o2=c.createOscillator(),fl=c.createBiquadFilter(),g=c.createGain();
    o1.type=o2.type=type;o1.frequency.value=f;o2.frequency.value=f*1.5;fl.type='lowpass';fl.frequency.value=cut;fl.Q.value=4;g.gain.value=0;
    o1.connect(fl);o2.connect(fl);let n=null;
    if(noisy){n=c.createBufferSource();n.buffer=this.nbuf;n.loop=true;const nf=c.createBiquadFilter();nf.type='bandpass';nf.frequency.value=900;nf.Q.value=.6;const ng=c.createGain();ng.gain.value=.9;n.connect(nf);nf.connect(ng);ng.connect(fl);n.start()}
    fl.connect(g);g.connect(this.master);o1.start();o2.start();return{o1,o2,fl,g,f,cut}}
  windLoop(){const c=this.ctx,s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=this.bbuf;s.loop=true;f.type='lowpass';f.frequency.value=500;g.gain.value=.05;s.connect(f);f.connect(g);g.connect(this.master);s.start();return{g,f}}
  setLoop(h,vol,pitch=1){if(!this.ctx||!h)return;const t=this.ctx.currentTime;h.g.gain.setTargetAtTime(vol,t,.05);h.o1.frequency.setTargetAtTime(h.f*pitch,t,.05);h.o2.frequency.setTargetAtTime(h.f*pitch*1.5,t,.05);h.fl.frequency.setTargetAtTime(h.cut*(.6+pitch*.6),t,.05)}
  tone(type,f0,f1,dur,vol,delay=0){if(!this.ctx)return;const c=this.ctx,t=c.currentTime+delay,o=c.createOscillator(),g=c.createGain();
    o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(Math.max(f1,1),t+dur);
    g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0008,t+dur);o.connect(g);g.connect(this.master);o.start(t);o.stop(t+dur+.05)}
  noise(dur,type,f0,f1,q,vol,delay=0,brown){if(!this.ctx)return;const c=this.ctx,t=c.currentTime+delay,s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();
    s.buffer=brown?this.bbuf:this.nbuf;f.type=type;f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(Math.max(f1,20),t+dur);f.Q.value=q;
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(vol,t+.012);g.gain.exponentialRampToValueAtTime(.0008,t+dur);s.connect(f);f.connect(g);g.connect(this.master);s.start(t,Math.random()*1.5);s.stop(t+dur+.05)}
  // esplosione: il suono arriva dopo (velocità del suono) e si attenua con la distanza
  boom(size,dist){const d=Math.max(dist,1),del=Math.min(1.2,d/343),v=Math.min(1.1,size*14/(d+10));if(v<.02)return;
    const far=Math.min(1,d/180);
    this.noise(.25+size*.05,'bandpass',2500*(1-far*.7),400,1,v*.7,del);
    this.noise(1.4+size*.15,'lowpass',900*(1-far*.6)+120,40,.7,v,del,true);
    this.tone('sine',90,24,1+size*.06,v*.9,del)}
  blast(){this.tone('sawtooth',900,180,.18,.12);this.noise(.22,'bandpass',3000,700,2,.25)}
  zap(){this.tone('square',2400,900,.06,.04)}
  // soffio dell'aura a ogni battito
  whoosh(v=1){this.noise(.4,'bandpass',350,1500,.9,.22*v)}
  crackle(){this.noise(.05,'highpass',5000,3000,1,.12)}
  release(p){this.noise(.6,'bandpass',300,2400,1.1,.6*p+.2);this.tone('sawtooth',60,140,.5,.25*p+.1)}
  hurt(){this.tone('square',160,55,.28,.18);this.noise(.25,'lowpass',800,200,1,.35)}
  guard(){this.tone('triangle',500,300,.2,.12);this.noise(.15,'highpass',3000,1500,1,.2)}
  warn(){this.tone('square',520,520,.12,.07);this.tone('square',520,520,.12,.07,.18)}
  beep(f=1600){this.tone('sine',f,f*.98,.08,.07)}
  ui(){this.tone('triangle',900,1400,.12,.1)}
}
export const sfx=new Sfx();

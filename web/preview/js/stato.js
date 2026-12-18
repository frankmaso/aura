// Salvataggi locali (prefisso proprio, per non toccare i progressi di Starblade)
const PREF='aura.preview.';
export const store={get(k,d){try{const v=localStorage.getItem(PREF+k);return v==null?d:JSON.parse(v)}catch(e){return d}},
  set(k,v){try{localStorage.setItem(PREF+k,JSON.stringify(v))}catch(e){/* spazio pieno o bloccato */}},
  // stesso sito di Starblade: se la mano è già stata calibrata lì, la usiamo
  getStarblade(k){try{const v=localStorage.getItem('lamaStellare.'+k);return v==null?null:JSON.parse(v)}catch(e){return null}}};
export const G={state:'start',input:'mouse',time:0,paused:false,mode:null,shake:0,hitStop:0,slow:0,stats:{}};

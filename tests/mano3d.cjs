// Mano sintetica in 3D (21 punti MediaPipe) per provare le pose senza webcam.
// curl: 0 = dito disteso, 1 = chiuso; yaw: rotazione attorno all'asse verticale (0 = palmo verso la webcam)
function hand({cx=.5,cy=.5,curl=[0,0,0,0],thumb='open',yaw=0,roll=0,scale=1.15,mirror=false}){
  const L=[[.045,.028,.024],[.048,.03,.025],[.045,.028,.024],[.036,.022,.02]];
  const mcp=[[.03,.09,0],[.01,.095,0],[-.01,.09,0],[-.03,.08,0]];
  const P=[];P[0]=[0,0,0];
  mcp.forEach((m,f)=>{let p=m.slice(),ang=0;P[5+f*4]=p;for(let j=0;j<3;j++){ang+=curl[f]*1.45;const d=[0,Math.cos(ang),Math.sin(ang)];p=[p[0]+d[0]*L[f][j],p[1]+d[1]*L[f][j],p[2]+d[2]*L[f][j]];P[6+f*4+j]=p}});
  const td=thumb==='open'?[.7,.55,.1]:thumb==='cup'?[.55,.45,.45]:[-.3,.45,.6];const tl=Math.hypot(...td);const tn=td.map(v=>v/tl);
  P[1]=[.025,.025,.01];for(let j=0;j<3;j++){const q=P[1+j];P[2+j]=[q[0]+tn[0]*.035,q[1]+tn[1]*.035,q[2]+tn[2]*.035]}
  const cyw=Math.cos(yaw),syw=Math.sin(yaw),cr=Math.cos(roll),sr=Math.sin(roll);
  const R=([x,y,z])=>{if(mirror)x=-x;let X=x*cyw+z*syw,Z=-x*syw+z*cyw,Y=y;const X2=X*cr-Y*sr,Y2=X*sr+Y*cr;return[X2,Y2,Z]};
  const W=P.map(R);const asp=640/480;
  const lm=W.map(([x,y,z])=>({x:1-(cx+x*scale/asp),y:cy-y*scale+.05,z}));
  const wl=W.map(([x,y,z])=>({x,y:-y,z}));
  return{lm,wl}}
const POSE={
  pugno:o=>hand({curl:[1,1,1,1],thumb:'fold',...o}),
  aperta:o=>hand({curl:[0,0,0,0],...o}),
  coppa:o=>hand({curl:[.45,.45,.45,.45],thumb:'cup',...o}),
  indice:o=>hand({curl:[0,1,1,1],thumb:'fold',...o})};
module.exports={hand,POSE};

import type { CanvasTexture } from 'three';
import { healthCenter } from './healthCenterLayout';

type Block = (x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void;
type Texture = (w:number,h:number,paint:(c:CanvasRenderingContext2D)=>void)=>CanvasTexture;
type Panel = (w:number,h:number,x:number,y:number,z:number,yaw:number,map:CanvasTexture)=>void;

/** Street elevations face +Z in plan space. All masonry and frames share the atrium batch. */
export function addStreetFronts(block:Block,texture:Texture,panel:Panel){
  const stone=0xada99f, trim=0xc0bdb2, shadow=0x68665e, frame=0x312f2a;
  const floor=healthCenter.floor;
  function wall(a:number,b:number,z:number,base:number,top:number){
    block((a+b)/2,base,z+.14,b-a,top-base,.07,stone);
    block((a+b)/2,top-.12,z+.225,b-a,.12,.18,trim);
  }
  function bays(a:number,b:number,z:number,y:number,count:number,h:number,deep=false){
    const pitch=(b-a)/count, w=pitch-.54;
    for(let i=0;i<count;i++){
      const x=a+pitch*(i+.5);
      block(x,y,z+.21,w,h,.06,frame);
      const shade=deep?0x393932:[0x777b74,0x9a9991,0x858880][i%3]!;
      block(x,y+.06,z+.25,w-.12,h-.12,.025,shade);
      block(x,y+h-.32,z+.275,w,.055,.04,frame);
      if(deep){
        for(const dy of [.18,.44])block(x,y+dy,z+.42,w,.045,.045,0x938f80);
      }else{
        for(const sign of [-1,1])block(x+sign*w*.29,y,z+.275,.045,h,.04,frame);
      }
      block(x,y-.10,z+.31,w+.16,.10,.35,trim);
      block(x,y+h,z+.35,w+.18,.16,.43,shadow);
      for(const sign of [-1,1])block(x+sign*(w/2+.065),y-.1,z+.33,.13,h+.26,.34,stone);
    }
  }

  // Auditorium lobby, with windowless flanks and a deep lintel above the steps.
  const hall=-46;
  wall(-58,-29,30,0,7.2);
  wall(-29,-23,30,3.6,7.2);
  wall(-23,-6,30,0,7.2);
  wall(-33,0,27,7.2,10.8);
  bays(-57.8,-29.2,30,4.32,9,1.56);
  bays(-29,-6,30,4.32,7,1.56);
  bays(-32.6,-1,27,8.1,9,1.35);
  bays(-22.6,-6.5,30,1.86,5,1.24);
  for(const [a,b] of [[-58,hall-5.45],[hall+5.45,-29]] as const){
    block((a+b)/2,0,30.69,b-a,3.59,1,stone);
    block((a+b)/2,.04,31.2,b-a,.42,.06,shadow);
  }
  block(-43.5,3.56,30.72,29,.45,1.05,stone);
  block(hall,3.64,31.28,3.65,.35,.1,0x252626);
  block(hall,3.78,31.34,.28,.05,.02,0x74e0bc);
  const glazing=texture(1024,320,c=>{
    const g=c.createLinearGradient(0,0,0,320);
    g.addColorStop(0,'#33423c');g.addColorStop(.34,'#55645b');
    g.addColorStop(.61,'#243d38');g.addColorStop(1,'#182824');
    c.fillStyle=g;c.fillRect(0,0,1024,320);
    for(const x of [210,512,814]){
      const glow=c.createRadialGradient(x,32,2,x,32,96);
      glow.addColorStop(0,'#e3ffc5');glow.addColorStop(1,'rgba(146,199,95,0)');
      c.fillStyle=glow;c.fillRect(x-96,0,192,132);
      c.fillStyle='#deffd8';c.fillRect(x-22,21,44,10);
    }
    c.fillStyle='rgba(216,242,233,.07)';
    c.beginPath();c.moveTo(260,0);c.lineTo(385,0);c.lineTo(200,320);c.lineTo(75,320);c.fill();
  });
  panel(8.4,2.4,hall,floor+1.2,30.2,0,glazing);
  for(let i=-4;i<=4;i++)block(hall+i*1.05,floor,30.25,.068,2.44,.085,frame);
  for(const y of [.04,1.98,2.38])block(hall,floor+y,30.25,8.48,.065,.1,frame);
  for(const dx of [-2.1,0,2.1])for(const side of [-1,1]){
    block(hall+dx+side*.10,floor+.78,30.34,.032,.49,.06,0xc1bba8);
  }

  // Activity centre. Keep the A6 sliding door and its fixed sidelights clear.
  const door=healthCenter.exitX;
  wall(42.1,55.3,30,0,7.2);
  wall(42.1,55.3,30.1,7.2,10.8);
  wall(38,42.1,26,7.2,10.8);
  wall(55.3,68,26,7.2,10.8);
  wall(55.3,door-2.45,29,0,3.6);
  wall(door+2.45,86,29,0,3.6);
  wall(55.3,86,29,3.6,7.2);
  for(const y of [1.82,4.34,8.18])bays(42.45,55, y>8?30.1:30,y,4,1.16);
  bays(55.55,59.9,29,1.85,2,1.28);
  bays(55.55,59.9,29,4.48,2,1.37);
  bays(65.35,85.5,29,1.82,6,1.34);
  bays(65.35,82.2,29,4.16,5,1.87,true);
  bays(55.6,67.7,26,8.32,4,.92);
  for(const sign of [-1,1]){
    block(door+sign*2.64,floor,29.6,.36,5.28,1.13,trim);
    block(door+sign*2.41,3.83,29.66,.09,2.34,.92,0x955a47);
  }
  block(door,3.59,29.6,5.15,.24,1.14,stone);
  block(door,6.16,29.6,5.15,.64,1.14,stone);
  block(door,3.83,29.23,4.74,2.33,.08,0x473d36);
  bays(60.65,64.35,29.1,4.22,2,1.44,true);
  const marquee=texture(768,64,c=>{
    c.fillStyle='#451918';c.fillRect(0,0,768,64);
    c.fillStyle='#ff6841';c.textAlign='center';c.font='bold 44px sans-serif';
    c.fillText('學 生 活 動 中 心　｜　A6 入 口',384,49);
  });
  panel(4.72,.32,door,3.45,30.18,0,marquee);
  const fan=texture(128,128,c=>{
    c.fillStyle='#c7c5b9';c.fillRect(0,0,128,128);
    c.fillStyle='#504f49';c.beginPath();c.arc(64,64,55,0,Math.PI*2);c.fill();
    c.strokeStyle='#99978d';c.lineWidth=3;
    for(let r=9;r<55;r+=7){c.beginPath();c.arc(64,64,r,0,Math.PI*2);c.stroke();}
  });
  for(const x of [56.7,57.86,59.02]){
    const z=29, y=3.58;
    block(x,y,z+.46,1,.65,.49,trim);
    panel(.61,.61,x-.13,y+.325,z+.715,0,fan);
  }
}

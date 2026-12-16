import { MeshStandardMaterial, type CanvasTexture } from 'three';

// Seen from the hall, plan X runs right to left. Artwork uses screen coordinates.
export function addA1Classrooms(
  box:(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void,
  face:(x:number,y:number,z:number,w:number,h:number,material:MeshStandardMaterial)=>void,
  texture:(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void)=>CanvasTexture,
){
  const frame=0x202326, metal=0xb6b2a0;
  // Recessed distribution cabinet on the solid wall beyond the seahorse.
  const cabinet=59.15;
  box(cabinet,.11,18.886,1.76,2.24,.048,0x656860);
  for(const side of [-1,1]){
    const x=cabinet+side*.429;
    box(x,.15,18.853,.845,2.16,.026,0xc1c0b1);
    box(cabinet+side*.075,1.03,18.826,.038,.185,.042,0x4b4c46);
    for(let i=0;i<7;i++)box(x,.29+i*.036,18.835,.53,.014,.014,0x686b63);
    for(const y of [.38,1.96])box(cabinet+side*.853,y,18.833,.026,.102,.025,metal);
  }
  face(cabinet-.43,1.64,18.832,.37,.43,new MeshStandardMaterial({map:texture(224,256,c=>{
    c.fillStyle='#eeeadd';c.fillRect(0,0,224,256);
    c.fillStyle='#e7b72f';c.strokeStyle='#332f27';c.lineWidth=7;
    c.beginPath();c.moveTo(112,17);c.lineTo(193,158);c.lineTo(31,158);c.closePath();c.fill();c.stroke();
    c.fillStyle='#332f27';c.fill(new Path2D('M119 50 L84 106 H110 L99 146 L141 88 H116 Z'));
    c.fillStyle='#a43221';c.font='bold 43px sans-serif';c.textAlign='center';c.fillText('當心觸電',112,222);
  })}));
  for(const [i,x] of [44.02,49.90].entries()){
    box(x,1.66,18.85,.52,.22,.048,0x816d4a);
    face(x,1.77,18.822,.49,.19,new MeshStandardMaterial({map:texture(256,96,c=>{
      c.fillStyle='#f1e9d0';c.fillRect(0,0,256,96);c.fillStyle='#352f27';c.textAlign='center';
      c.font='bold 48px sans-serif';c.fillText('GA  B10'+(i+1),128,64);
    })}));
    box(x,1.2,18.84,.14,.09,.04,0xece3c1);
    box(x,2.45,18.82,.18,.21,.1,0xbab7aa);
    box(x,2.52,18.76,.045,.06,.025,0xb43829);
  }

  for(const [i,x] of [42.03,46.96,52.84].entries()){
    const windowOnly=i===0, w=windowOnly?3.3:5.2, sill=windowOnly?.84:.04;
    const map=texture(Math.round(w*300),840,c=>{
      c.scale(3,3);
      const width=w*100;
      const tint=c.createLinearGradient(0,0,0,280);
      tint.addColorStop(0,'#20292c');tint.addColorStop(.45,'#687776');tint.addColorStop(1,'#403b36');
      c.fillStyle=tint;c.fillRect(0,0,width,280);
      for(let u=0;u<width;u+=90){
        c.fillStyle='rgba(214,238,235,.07)';c.fillRect(u+2,1,17,280);
      }
      if(!windowOnly){
        for(const u of [0,430]){
          c.fillStyle='#8cc4c6';c.fillRect(u,116,90,12);
          c.fillStyle='#386778';
          for(let t=0;t<90;t+=5)c.fillRect(u+t,116,1,12);
        }
      }
      const path=(d:string,color:string)=>{c.fillStyle=color;c.fill(new Path2D(d));};
      const gold='#f8cc35', pink='#efa8b3', amber='#d98735';
      const wave=(d:string)=>{
        path(d,'#143666');c.save();c.translate(0,14);path(d,'#205783');c.restore();
      };
      if(windowOnly){
        wave('M0 155 C-2 53 98 56 81 124 C71 146 41 136 54 115 C58 131 77 122 65 106 C41 84 22 141 84 151 Q143 161 186 138 Q232 122 271 162 L330 188 V200 H0Z');
        c.save();c.translate(110,99);c.rotate(.53);
        path('M-16 -25 Q-16 -48 1 -47 Q19 -46 17 -21 L10 25 L-13 25Z M-12 20 L-25 40 L-7 36 L0 50 L7 36 L24 40 L10 20Z',amber);
        path('M-8 -14 Q0 -30 8 -14 Q0 2 -8 -14','#ffe0a2');c.restore();
        c.save();c.translate(213,123);c.strokeStyle=gold;c.lineWidth=4;
        c.beginPath();c.arc(0,0,18,0,Math.PI*2);c.stroke();
        for(let j=0;j<9;j++){path('M-6 -20 L2 -34 L6 -19Z',gold);c.rotate(Math.PI*2/9);}
        c.restore();
      }else{
        wave('M0 206 Q36 257 90 258 V280 H0Z M430 258 Q478 255 520 214 V280 H430Z');
        c.save();c.translate(475,190);c.rotate(-.57);
        path('M-25 15 Q-28 -3 -15 -7 L-17 -14 L-9 -18 L-10 -24 L0 -38 L11 -24 L10 -18 L18 -13 L15 -6 Q32 2 21 19 Q13 30 -14 24Z',gold);
        for(const y of [-18,-8,4,16]){
          const r=21+Math.min(0,y)*.55;
          c.fillStyle='#534736';c.beginPath();c.ellipse(0,y,r,3,.14,0,Math.PI*2);c.fill();
        }
        c.restore();
        c.save();c.translate(47,177);
        if(i===1){
          path('M-21 1 Q-27 -22 0 -22 Q29 -21 19 8 Q4 24 -21 1',pink);
          c.strokeStyle=pink;c.lineWidth=4;
          for(let t=-1;t<=1;t++){c.beginPath();c.moveTo(t*10,6);c.bezierCurveTo(30+t*10,26,-34+t*10,34,-18+t*10,59);c.stroke();}
          for(const u of [-9,7]){c.fillStyle='#453847';c.beginPath();c.arc(u,-6,4,0,Math.PI*2);c.fill();}
        }else{
          path('M-9 -31 L-14 -44 L-2 -39 L5 -46 L9 -37 Q28 -33 14 -12 Q-4 -6 8 4 L21 1 L15 16 L23 24 L9 24 Q9 46 -10 40 Q-29 24 -7 4 Q-20 -2 -8 -18 L-26 -16 L-28 -24Z',amber);
          c.strokeStyle=amber;c.lineWidth=6;c.beginPath();c.moveTo(1,34);c.bezierCurveTo(31,65,-25,72,-10,50);c.stroke();
          path('M-4 -29 L1 -32 L3 -26 L-3 -25Z','#352e29');
        }
        c.restore();
      }
    });
    map.offset.y=sill/2.8;map.repeat.y=1-sill/2.8;
    face(x,(2.8+sill)/2,18.852,w,2.8-sill,new MeshStandardMaterial({map,roughness:.24}));
    for(const offset of windowOnly?[-1.65,-1.08,1.08,1.65]:[-2.6,-1.7,-.9,0,.9,1.7,2.6])
      box(x+offset,sill,18.805,.065,2.8-sill,.115,frame);
    for(const h of [sill,2.33,2.76])box(x,h,18.80,w,.074,.12,frame);
    if(!windowOnly){
      for(const side of [-1,1]){
        box(x+side*.45,.1,18.819,.84,.81,.052,0x353534);
        box(x+side*.45,.89,18.79,.88,.07,.095,frame);
        for(const h of [1.03,1.29])box(x+side*.085,h,18.74,.032,.035,.145,metal);
        box(x+side*.085,1.03,18.665,.034,.293,.036,metal);
      }
    }
    const vent=x-(windowOnly?0:1.97);
    box(vent,2.44,18.74,1.04,.26,.06,0x878479);
    box(vent,2.46,18.70,.99,.22,.03,frame);
    for(let k=-9;k<=9;k++)box(vent+k*.05,2.46,18.68,.013,.22,.025,0x686763);
  }
}

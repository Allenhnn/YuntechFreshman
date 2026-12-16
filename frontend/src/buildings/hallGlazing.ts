import { addA1Classrooms } from './a1Classrooms';
import { CylinderGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, type CanvasTexture, type Group } from 'three';
import { stairLevels } from './bookshopStair';
import { hallGlazing, lakesideEntrances } from './lakesideEntrances';

export function addHallGlazing(root:Group,
  block:(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void,
  texture:(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void)=>CanvasTexture){
  const base=stairLevels[0], steel=0x242829, tile=0xaaa598, plaster=0xd0cabd;
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>
    block(x,base+y,z,w,h,d,color);
  const glass=new MeshStandardMaterial({color:0x91b4b6,transparent:true,opacity:.32,depthWrite:false,roughness:.19});
  function face(x:number,y:number,z:number,w:number,h:number,material:MeshStandardMaterial){
    const pane=new Mesh(new PlaneGeometry(w,h),material);
    pane.position.set(x,base+y,z);pane.rotation.y=Math.PI;root.add(pane);
  }
  function label(x:number,y:number,z:number,w:number,h:number,text:string,bg:string,ink:string,lit=false){
    const map=texture(448,128,c=>{
      c.fillStyle=bg;c.fillRect(0,0,448,128);c.textAlign='center';c.fillStyle=ink;
      c.font='bold 85px sans-serif';c.fillText(text,224,94,423);
    });
    face(x,y,z,w,h,new MeshStandardMaterial({map,...(lit?{emissive:0xffffff,emissiveMap:map}: {})}));
  }

  // A5 dead end. The continuous partition behind the curtain and louvres stays solid.
  const curtain=texture(512,256,c=>{
    for(let i=0;i<512;i++){
      const v=177+Math.round(13*Math.cos(i*.46)+6*Math.cos(i*.11));
      c.fillStyle='rgb('+v+','+v+','+(v-12)+')';c.fillRect(i,0,1,256);
    }
  });
  box(-30.53,.08,26.86,2.92,.78,.09,tile);
  face(-30.53,1.61,26.835,2.8,1.54,new MeshStandardMaterial({map:curtain}));
  face(-30.53,1.61,26.821,2.8,1.54,glass);
  for(let i=0;i<=5;i++)box(-31.93+i*.56,.8,26.79,.047,1.65,.07,steel);
  for(const h of [.8,2.1,2.41])box(-30.53,h,26.79,2.85,.055,.08,steel);
  box(-32.41,.07,26.83,.96,2.38,.12,0x766657);
  box(-32.41,.10,26.755,.84,2.27,.045,0xe0dac6);
  for(let i=0;i<32;i++)box(-32.41,.23+i*.063,26.72,.69,.05,.035,0xaaa997);
  box(-32.075,1.03,26.66,.04,.21,.10,steel);

  // Fire extinguishers and switch cabinet beside the co-op service door.
  box(-24.76,.10,18.82,1.42,2.43,.30,0x79796d);
  box(-24.76,.15,18.65,1.34,2.32,.055,0xc2c0ad);
  box(-24.19,1.04,18.59,.045,.21,.07,steel);
  label(-24.76,2.31,18.615,.95,.14,'高壓配電箱','#e0dcc9','#46443c');
  label(-24.76,1.64,18.615,.36,.29,'⚡','#c2c0ad','#a23921');
  label(-24.76,1.32,18.615,.72,.18,'高壓危險','#c2c0ad','#922d1f');
  label(-23.42,1.29,18.83,.56,.14,'滅火器','#ae3525','#fff3e1');
  const red=new MeshStandardMaterial({color:0xb02418,roughness:.45});
  for(const x of [-23.57,-23.27]){
    const tank=new Mesh(new CylinderGeometry(.093,.099,.51,16),red);
    tank.position.set(x,base+.65,18.74);root.add(tank);
    box(x,.91,18.74,.05,.09,.05,steel);
    box(x,.99,18.74,.17,.032,.055,steel);
    box(x+.115,.57,18.74,.024,.41,.024,steel);
    box(x,.55,18.64,.105,.18,.015,0xead9b9);
  }

  // A1: the tiled return finishes just before the washroom entrance.
  const mosaic=texture(768,256,c=>{
    c.fillStyle='#827f73';c.fillRect(0,0,768,256);
    for(let j=0;j<32;j++)for(let i=0;i<96;i++){
      const v=166+Math.round(13*Math.sin(i*41+j*17+i*j*3));
      c.fillStyle='rgb('+v+','+(v-4)+','+(v-14)+')';
      c.fillRect(i*8,j*8,7.5,7.5);
    }
  });
  const stone=new MeshStandardMaterial({map:mosaic,roughness:.82});
  addA1Classrooms(box,face,texture,stone);
  face(36.075,.78,18.879,4.15,1.4,stone);
  box(36.075,1.48,18.88,4.15,.1,.05,0x767468);
  box(36.075,.07,18.88,4.15,.1,.05,0x59594e);
  box(38.95,2.64,19,1.6,.96,.2,plaster);
  box(37.97,.14,18.82,.043,3.46,.043,0x922722);
  // The projecting blade reads from either end of the hall. Draw the icons
  // directly so the wheelchair stays white even on systems with emoji fonts.
  const accessible=new MeshStandardMaterial({map:texture(192,192,c=>{
    c.fillStyle='#183a76';c.fillRect(0,0,192,192);
    c.fillStyle=c.strokeStyle='#fff';c.lineWidth=12;c.lineCap='round';
    c.beginPath();c.arc(75,33,16,0,Math.PI*2);c.fill();
    c.beginPath();c.arc(77,116,46,.48,4.27);c.stroke();
    c.beginPath();c.moveTo(75,52);c.lineTo(82,100);c.lineTo(127,100);
    c.lineTo(149,145);c.lineTo(166,138);c.moveTo(80,75);c.lineTo(116,75);c.stroke();
  })});
  const pair=new MeshStandardMaterial({map:texture(192,192,c=>{
    c.fillStyle='#f9f5e8';c.fillRect(0,0,192,192);
    for(const x of [48,144]){
      c.fillStyle=x===48?'#21252a':'#b63347';
      c.beginPath();c.arc(x,32,16,0,Math.PI*2);c.fill();
      c.fillRect(x-19,55,38,58);
      for(const side of [-1,1]){
        c.fillRect(x+side*11-7,110,14,62);
        c.fillRect(x+side*26-5,58,10,49);
      }
      if(x===144){c.beginPath();c.moveTo(x,46);c.lineTo(x-35,126);c.lineTo(x+35,126);c.fill();}
    }
  })});
  face(37.84,1.86,18.85,.24,.24,accessible);
  box(37.84,2.28,18.66,.045,.8,.43,steel);
  for(const side of [-1,1]){
    for(const [y,mat] of [[2.88,accessible],[2.48,pair]] as const){
      const icon=new Mesh(new PlaneGeometry(.39,.39),mat);
      icon.position.set(37.84+side*.024,base+y,18.66);
      icon.rotation.y=side*Math.PI/2;root.add(icon);
    }
  }
  label(36.24,2.51,18.86,.76,.18,'← 出口','#168351','#ffffff',true);
  const notice=texture(512,316,c=>{
    c.fillStyle='#fffbed';c.fillRect(0,0,512,316);
    c.textAlign='center';c.fillStyle='#a33529';c.font='bold 57px sans-serif';
    c.fillText('共同維護環境整潔',256,74,480);
    c.fillRect(20,95,472,4);c.fillStyle='#293948';c.font='bold 39px sans-serif';
    ['如廁後請沖水','洗手後請關緊水龍頭','請勿將雜物丟入馬桶'].forEach((t,i)=>c.fillText(t,256,159+i*61));
  });
  face(36.24,2,18.854,1.18,.73,new MeshStandardMaterial({map:notice}));
  label(34.87,1.43,18.828,.65,.16,'滅火器','#a82920','#fffbee');
  for(const x of [34.68,35.06]){
    const tank=new Mesh(new CylinderGeometry(.105,.105,.51,16),red);
    tank.position.set(x,base+.93,18.72);root.add(tank);
    box(x,1.18,18.72,.06,.09,.06,steel);
    box(x,1.26,18.72,.165,.032,.049,steel);
    box(x+.118,.81,18.71,.028,.42,.032,steel);
    box(x,.84,18.61,.115,.2,.014,0xeee2c4);
  }
  for(const x of [35.86,36.68]){
    box(x,1.16,18.85,.13,.09,.035,0xece5d6);
    box(x,.43,18.79,.045,.05,.22,steel);
    box(x,.37,18.69,.045,.09,.05,steel);
  }

  // Open timber jambs and a stainless water dispenser beside the accessible WC.
  const wood=0x684534;
  for(const [x,width,title,ink] of [[37.12,1.18,'女廁','#9d3945'],[38.65,1.24,'♿ 無障礙廁所','#205679']] as const){
    for(const side of [-1,1])box(x+side*width/2,0,21.8,.07,2.35,.24,wood);
    box(x,2.35,21.8,width,1.25,.2,plaster);
    box(x,2.3,21.8,width,.075,.25,wood);
    label(x,2.55,21.68,.88,.22,title,'#f1eada',ink);
  }
  for(const dz of [-.59,.59])box(36,0,20.7+dz,.24,2.35,.07,wood);
  box(36,2.35,20.7,.2,1.25,1.18,plaster);
  box(36,2.3,20.7,.25,.075,1.18,wood);
  const men=texture(256,96,c=>{
    c.fillStyle='#f1eada';c.fillRect(0,0,256,96);c.fillStyle='#205679';
    c.font='bold 68px sans-serif';c.textAlign='center';c.fillText('男廁',128,74);
  });
  const menSign=new Mesh(new PlaneGeometry(.62,.23),new MeshStandardMaterial({map:men}));
  menSign.position.set(36.12,base+2.55,20.7);menSign.rotation.y=Math.PI/2;root.add(menSign);
  const cooler=39.57;
  box(cooler,.08,21.38,.52,1.45,.54,0x97978f);
  box(cooler,.1,21.10,.45,1.36,.03,0x444643);
  box(cooler,.14,21.073,.43,.64,.03,0x8c8c83);
  box(cooler,.78,21.05,.46,.045,.22,0xc4c5be);
  box(cooler,1.19,21.064,.46,.25,.09,0x30302e);
  label(cooler,1.35,21.01,.32,.1,'飲水機','#30302e','#fffbe8');
  for(const [i,color] of [0x4995c6,0xe5bb49,0xd83d25].entries()){
    const x=cooler+(i-1)*.135;
    box(x,1.22,21.01,.067,.058,.03,color);
    box(x,1.12,21.04,.035,.08,.035,steel);
  }
  for(const [x,z] of [[38.95,20.2],[35,22],[37,23.5],[39,23.5]])
    box(x,3.32,z,.8,.05,.48,0xfff7df);
  for(const x of [38.43,39.47]){
    box(x,.73,24.48,.042,.042,.76,0xbcbcb2);
    box(x,.035,24.73,.042,.71,.042,0xbcbcb2);
  }

  const {left,right,z,back,centers,width,clear,piers,windows}=hallGlazing;
  const h=lakesideEntrances.height;
  box((left+right)/2,2.78,z,right-left,.82,.18,plaster);
  box(right-.15,0,z,.30,2.8,.22,plaster);
  for(const x of centers){
    // The moving leaves are supplied by the same sensors as A3 and A5.
    box(x,0,back-.18,width,3.6,.14,0x080909);
    for(const side of [-1,1]){
      box(x+side*width/2,0,(z+back)/2,.14,3.6,back-z,0x111212);
      const mid=x+side*(width+clear)/4, w=(width-clear)/2;
      face(mid,h/2,z-.10,w,h,glass);
      box(mid,.07,z-.09,w,1.03,.035,0xb4c3bc);
      box(mid,1.13,z-.11,w,.115,.04,0x28877e);
      for(const off of [clear/2,width/2])
        box(x+side*off,0,z-.1,.064,2.78,.1,steel);
    }
    for(const y of [.035,h,2.72])box(x,y,z-.1,width,.075,.12,steel);
    face(x,2.55,z-.08,width,.36,glass);
    box(x,h,z-.17,width,.13,.12,steel);
    label(x,2.55,z-.20,.62,.18,'↙ 出口','#008752','#ffffff',true);
    label(x,2.366,z-.239,.59,.13,x>piers[1]?'A1出口':'A2出口','#202327','#ffffff');
  }
  for(const x of piers){
    for(const [y,height,color] of [[0,1.42,tile],[1.42,.085,0x726d65],[1.505,2.095,plaster]]){
      const post=new Mesh(new CylinderGeometry(.33,.33,height,24),new MeshStandardMaterial({color}));
      post.position.set(x,base+y+height/2,z-.09);root.add(post);
    }
  }
  for(const [a,b] of windows){
    const mid=(a+b)/2,w=b-a;
    box(mid,0,z,w,.88,.19,tile);
    box(mid,.86,z-.04,w,.07,.28,0x625f57);
    box(mid,.08,back-.16,w,3.5,.07,0x797d73);
    box(mid,1.14,back-.22,4.15,1.06,.055,0x544739);
    box(mid,1.19,back-.26,4.03,.96,.034,0x29534e);
    face(mid,1.82,z,w,1.88,glass);
    for(let i=0;i<=9;i++)box(a+w*i/9,.88,z-.03,.055,1.91,.1,steel);
    for(const y of [.89,2.3,2.73])box(mid,y,z-.03,w,.06,.12,steel);
  }
}

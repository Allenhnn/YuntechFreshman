import { CylinderGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, type CanvasTexture, type Group } from 'three';
import { basementLift, clubCorner, sortingBins } from './basementClubLayout';
import { stairLevels } from './bookshopStair';

export function addBasementClubCorner(root:Group,
  block:(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void,
  texture:(w:number,h:number,draw:(ctx:CanvasRenderingContext2D)=>void)=>CanvasTexture) {
  const {wallX,frontX,frontZ,endZ,startZ}=clubCorner;
  // Keep the finish in front of both the 14 cm partition and the 20 cm generated room wall.
  const classroomFace=wallX-.145;
  const base=stairLevels[0], height=stairLevels[1]-base;
  block((wallX+frontX)/2,base,(frontZ+endZ)/2,wallX-frontX,height,endZ-frontZ,0xd8d2c2);

  // Each elevation is drawn from the hallway side in metres, with y measured from the ceiling.
  function elevation(x:number,z:number,width:number,alongZ:boolean,draw:(c:CanvasRenderingContext2D)=>void) {
    const px=Math.round(width*180), py=Math.round(height*180);
    const map=texture(px,py,c=>{
      c.scale(px/width,py/height);
      c.fillStyle='#e3ded0';c.fillRect(0,0,width,height);
      c.fillStyle='#86847d';c.fillRect(0,1.32,width,height-1.32);
      for(let row=0;row<32;row++)for(let col=0;col<Math.ceil(width/.075);col++){
        const gray=142+((col*29+row*17+col*row)%31);
        c.fillStyle='rgb('+gray+','+(gray-2)+','+(gray-9)+')';
        c.fillRect(col*.075,1.32+row*.075,.069,.069);
      }
      c.fillStyle='#565854';c.fillRect(0,1.30,width,.065);c.fillRect(0,height-.09,width,.09);
      draw(c);
    });
    const panel=new Mesh(new PlaneGeometry(width,height),new MeshStandardMaterial({map,roughness:.72}));
    panel.position.set(x,base+height/2,z);panel.rotation.y=alongZ?-Math.PI/2:Math.PI;root.add(panel);return panel;
  }
  function plaque(c:CanvasRenderingContext2D,x:number,title:string,name:string){
    c.fillStyle='#786645';c.fillRect(x,1.1,.60,.29);c.fillStyle='#e9dcb4';c.fillRect(x+.014,1.114,.572,.26);
    c.textAlign='center';c.fillStyle='#272922';c.font='bold .095px sans-serif';c.fillText(title,x+.3,1.22);
    c.font='.073px sans-serif';c.fillText(name,x+.3,1.32);
  }
  function door(c:CanvasRenderingContext2D,x:number,curtain:boolean){
    const top=height-2.30;
    c.fillStyle='#242728';c.fillRect(x,top,1.88,2.30);
    for(let leaf=0;leaf<2;leaf++){
      const a=x+.065+leaf*.915;
      const glass=c.createLinearGradient(a,top,a+.84,3.5);
      glass.addColorStop(0,curtain?'#b8b2a7':'#596268');glass.addColorStop(1,curtain?'#e4ded3':'#263437');
      c.fillStyle=glass;c.fillRect(a,top+.08,.83,curtain?2.14:1.31);
      if(curtain){
        c.strokeStyle='#8e8a82';c.lineWidth=.009;
        for(let i=0;i<8;i++)for(let j=0;j<21;j++){
          c.beginPath();c.arc(a+.053+i*.101,top+.14+j*.1,.048,Math.PI,2*Math.PI);c.stroke();
        }
        c.fillStyle='#273c84';c.beginPath();c.moveTo(a,3.51);c.lineTo(a,3.34);
        c.quadraticCurveTo(a+.34,3.57,a+.56,3.22);c.quadraticCurveTo(a+.66,3.43,a+.83,3.34);
        c.lineTo(a+.83,3.51);c.fill();c.fillStyle='#292b29';c.fillRect(a,2.39,.83,.085);
      }
      c.fillStyle='#bbbdb5';c.fillRect(leaf?a+.055:a+.76,2.35,.024,.33);
    }
  }
  const chalkStart=4.9, whiteStart=.65;
  const classroomDoor=frontZ-startZ-2.08, equipmentDoor=1.57;
  // Model the reveals, rails and hardware in the same local axes as the glazing.
  function doorFrame(start:number,alongZ:boolean,curtain:boolean){
    function bar(u:number,y:number,w:number,h:number,depth:number,color:number){
      if(alongZ)block(classroomFace-depth/2,base+y,startZ+start+u,depth,h,w,color);
      else block(wallX-start-u,base+y,frontZ-.012-depth/2,w,h,depth,color);
    }
    const metal=0x2c3030;
    for(const u of [.032,.94,1.848])bar(u,.025,.064,2.275,.048,metal);
    bar(.94,2.24,1.88,.06,.07,metal);
    bar(.94,.01,1.88,.028,.10,0x8f9290);
    for(const u of [.48,1.395]){
      bar(u,curtain?1.12:.89,.84,.055,.039,metal);
      if(!curtain)bar(u,.055,.84,.82,.028,0x383c3d);
    }
    for(const u of [.835,1.045]){
      for(const y of [.95,1.23])bar(u,y,.032,.035,.096,0x858b87);
      bar(u,.95,.03,.31,.12,0xb6b9b0);
    }
  }
  doorFrame(classroomDoor,true,false);
  doorFrame(equipmentDoor,false,true);
  block(classroomFace-.055,base+height-2.34,startZ+chalkStart+2.725,.12,.045,5.45,0x786149);
  block(classroomFace-.055,base+height-2.31,startZ+whiteStart+1.63,.11,.032,3.26,0x9b988d);
  elevation(classroomFace,(startZ+frontZ)/2,frontZ-startZ,true,c=>{
    c.save();c.translate(chalkStart-.75,0);
    c.fillStyle='#584435';c.fillRect(.75,.84,5.45,1.48);
    c.fillStyle='#28514c';c.fillRect(.80,.89,5.35,1.37);
    c.fillStyle='#303433';c.fillRect(.75,.28,5.45,.48);
    for(let i=0;i<4;i++){c.fillStyle=i%2?'#616e70':'#758285';c.fillRect(.80+i*1.35,.32,1.29,.40);}
    c.restore();
    c.save();c.translate(whiteStart-3.26,0);c.textAlign='left';
    c.fillStyle='#7a7060';c.fillRect(3.26,.82,3.26,1.47);c.fillStyle='#edece4';c.fillRect(3.30,.86,3.18,1.38);
    c.fillStyle='#d8b45b';c.fillRect(6.07,1.91,.31,.26);c.fillStyle='#f3ead4';c.fillRect(3.39,.94,.66,1.02);
    c.fillStyle='#6a924b';c.fillRect(3.42,.97,.60,.095);c.fillStyle='#a85446';c.font='bold .10px sans-serif';c.fillText('活動公告',3.45,1.23);
    for(let i=0;i<5;i++){c.fillStyle='#999687';c.fillRect(3.45,1.37+i*.083,.48-i*.035,.022);}
    c.restore();
    plaque(c,classroomDoor-1.07,'GA B108','社團活動教室');door(c,classroomDoor,false);
  });
  elevation((frontX+wallX)/2,frontZ-.012,wallX-frontX,false,c=>{
    plaque(c,.32,'GA B103','器材室');
    c.fillStyle='#752b25';c.fillRect(.26,1.49,.83,1.32);c.fillStyle='#a94037';c.fillRect(.29,1.52,.77,1.25);
    c.fillStyle='#e04537';c.beginPath();c.arc(.42,1.67,.07,0,2*Math.PI);c.fill();
    c.fillStyle='#faf0ce';c.fillRect(.39,1.93,.52,.58);c.fillStyle='#992e29';c.font='bold .12px sans-serif';c.fillText('消防栓',.65,2.13);
    door(c,equipmentDoor,true);
  });
  elevation(frontX-.012,(frontZ+endZ)/2,endZ-frontZ,true,c=>{
    for(const [z,text] of [[23.53,'一般回收'],[24.32,'資源回收']] as const){
      c.fillStyle='#f1eddf';c.fillRect(z-frontZ-.14,1.39,.28,.39);
      c.fillStyle='#44453e';c.font='.085px sans-serif';c.textAlign='center';c.fillText(text,z-frontZ,1.61,.25);
    }
  });
  const liftFace=basementLift.wallX+.15, liftZ=basementLift.z;
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>
    block(x,base+y,z,w,h,d,color);
  // The lift faces the bins. The two service doors meet around the far corner.
  const liftWall=elevation(liftFace,(frontZ+endZ)/2,endZ-frontZ,true,c=>{
    const u=endZ-liftZ;
    c.fillStyle='#b6aa98';c.fillRect(u-1.04,height-2.42,2.08,2.42);
    c.fillStyle='#585853';c.fillRect(u-.80,height-2.19,1.60,2.19);
    for(const side of [-1,1]){
      const a=u+side*.396-.389,metal=c.createLinearGradient(a,0,a+.778,0);
      metal.addColorStop(0,'#8b8c85');metal.addColorStop(.52,'#b8b8ac');metal.addColorStop(1,'#97978f');
      c.fillStyle=metal;c.fillRect(a,height-2.13,.778,2.11);
    }
    c.fillStyle='#303233';c.fillRect(u+.84,2.11,.16,.46);
    c.fillStyle='#efb66a';c.font='.082px sans-serif';c.fillText('B1',u+.86,2.26);
    c.beginPath();c.arc(u+.92,2.45,.032,0,Math.PI*2);c.fill();
    c.fillStyle='#453b38';c.fillRect(.07,height-2.13,.88,2.13);
    c.fillStyle='#74796e';c.fillRect(.11,height-2.08,.80,2.02);
    c.fillStyle='#dad1b9';c.fillRect(.33,1.94,.36,.16);
    c.fillStyle='#242426';c.font='.085px sans-serif';c.fillText('工具間',.36,2.05);
    for(let i=0;i<7;i++)c.fillRect(.28,3.12+i*.035,.42,.015);
  });
  liftWall.rotation.y=Math.PI/2;
  elevation((frontX+basementLift.wallX)/2,endZ-.15,frontX-basementLift.wallX,false,c=>{
    c.fillStyle='#66665e';c.fillRect(.24,height-2.12,1.09,2.12);
    c.fillStyle='#cbc8b9';c.fillRect(.28,height-2.08,1.01,2.04);
    c.fillStyle='#968973';c.fillRect(.56,1.96,.40,.17);
    c.fillStyle='#343635';c.font='.085px sans-serif';c.fillText('空調室',.61,2.08);
    c.fillRect(1.23,2.63,.045,.06);
    c.fillStyle='#333736';c.fillRect(2.03,1.04,1.36,.62);
    c.fillStyle='#626866';for(let i=0;i<2;i++)c.fillRect(2.08+i*.64,1.09,.60,.52);
  });
  box(liftFace+.03,.005,liftZ,.10,.035,1.65,0x676960);
  const tileMap=texture(384,384,c=>{
    const colors=['#c6b49b','#cbbba3','#bda995','#d1bfa9'];
    for(let j=0;j<6;j++)for(let i=0;i<6;i++){
      c.fillStyle='#968a7b';c.fillRect(i*64,j*64,64,64);
      c.fillStyle=j===1?'#626c65':(i===3||i===4)&&(j===3||j===4)?'#ab7965':colors[(i+3*j)%4]!;
      c.fillRect(i*64+1,j*64+1,62,62);
    }
  });
  const paving=new Mesh(new PlaneGeometry(frontX-basementLift.wallX,endZ-frontZ),
    new MeshStandardMaterial({map:tileMap,roughness:.78}));
  paving.rotation.x=-Math.PI/2;paving.position.set((frontX+basementLift.wallX)/2,base+.026,(frontZ+endZ)/2);
  root.add(paving);
  for(const bin of sortingBins){
    const x=frontX-.05-bin.d/2;
    if(bin.round){
      for(const [y,h,r] of [[0,bin.h,bin.w*.48],[bin.h,.05,bin.w*.52]]){
        const m=new Mesh(new CylinderGeometry(r,r*.90,h,20),new MeshStandardMaterial({color:bin.color}));
        m.position.set(x,base+y+h/2,bin.z);root.add(m);
      }
    }else{
      box(x,.03,bin.z,bin.d,bin.h-.03,bin.w,bin.color);
      box(x,bin.h-.05,bin.z,bin.d+.04,.07,bin.w+.04,bin.color);
      box(x,bin.h+.02,bin.z,bin.d-.085,.016,bin.w-.08,bin.color===0x536842?0xd7d4c8:0x333436);
      if(bin.color!==0x49494a)box(x-bin.d/2-.005,bin.h*.45,bin.z,.014,.19,.17,0xf0ead9);
    }
  }
}

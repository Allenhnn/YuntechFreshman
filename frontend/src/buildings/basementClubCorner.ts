import { addHealthLiftFront } from './healthLiftFront';
import { CylinderGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, type CanvasTexture, type Group } from 'three';
import { basementLift, clubCorner, racingOffice, sortingBins } from './basementClubLayout';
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
  // End wall at the whiteboard corner, seen looking down the stair passage.
  const roomLeft=60.3, roomWidth=wallX-roomLeft, faceZ=startZ+.15;
  const meetingLeft=racingOffice.right, meetingWidth=11.6, meetingRight=meetingLeft+meetingWidth;
  const endWall=elevation((meetingRight+wallX)/2,faceZ,wallX-meetingRight,false,c=>{
    c.translate(roomLeft-meetingRight,0);
    const glazing=(x:number,y:number,w:number,h:number)=>{
      const light=c.createLinearGradient(x,y,x+w*.72,y+h);
      light.addColorStop(0,'#eee8cd');light.addColorStop(.57,'#d9d2b6');light.addColorStop(1,'#b7bcb0');
      c.fillStyle=light;c.fillRect(x,y,w,h);
    };
    glazing(3.15,height-2.57,3.86,1.67);
    glazing(roomWidth-2.12,height-2.62,1.84,2.58);
    // Soft privacy band and decals on the fixed entrance glazing.
    c.fillStyle='#d6d5bf';c.fillRect(roomWidth-2.12,height-1.55,1.84,.44);
    c.fillStyle='#8ba59b';
    for(let i=0;i<6;i++){
      c.beginPath();c.ellipse(roomWidth-1.85+i*.24,height-1.30+.05*Math.sin(i),.066,.036,i*.47,0,2*Math.PI);c.fill();
    }
  });
  endWall.rotation.y=0;
  // B106 continues the tiled B07 frontage toward the far end of the gallery.

  const meetingWall=elevation(meetingLeft+meetingWidth/2,faceZ,meetingWidth,false,c=>{
    function curtains(x:number,y:number,w:number,h:number,blue:boolean){
      c.fillStyle='#889393';c.fillRect(x,y,w,h);
      for(let i=0;i<w;i+=.12){
        const fold=c.createLinearGradient(x+i,0,x+i+.12,0);
        fold.addColorStop(0,'#667776');fold.addColorStop(.56,'#a9b2ab');fold.addColorStop(1,'#778683');
        c.fillStyle=fold;c.fillRect(x+i,y,Math.min(.12,w-i),h);
      }
      c.fillStyle='#a7b7ae';c.fillRect(x,y+h*.46,w,.08);
      if(blue){
        c.fillStyle='#244e81';c.beginPath();c.moveTo(x,y+h);
        c.lineTo(x,y+h-.48);c.bezierCurveTo(x+w*.48,y+h-.32,x+w*.6,y+h-.06,x+w,y+h-.13);
        c.lineTo(x+w,y+h);c.fill();
      }
    }
    function darkDoor(x:number,w:number){
      c.fillStyle='#3d3b38';c.fillRect(x,height-2.24,w,2.24);
      const g=c.createLinearGradient(x,0,x+w,0);g.addColorStop(0,'#303c40');g.addColorStop(.53,'#667170');g.addColorStop(1,'#394244');
      c.fillStyle=g;c.fillRect(x+.06,height-2.13,w-.12,1.12);
    }
    darkDoor(.55,.94);
    curtains(2.94,height-2.52,2.47,1.58,false);
    c.save();c.translate(14.38,0);c.scale(-1,1);
    curtains(7.19,height-2.55,1.65,2.52,true);c.restore();
    darkDoor(7.19,.83);darkDoor(8.02,.83);
    curtains(8.85,height-2.55,1.65,2.52,true);
    c.strokeStyle='#d9b438';c.lineWidth=.035;
    for(const x of [5.85,10.19])for(const r of [.09,.16]){c.beginPath();c.arc(x,height-.27,r,0,Math.PI*2);c.stroke();}
    c.fillStyle='#414849';c.fillRect(7.19,height-2.55,1.66,.29);
    plaque(c,10.73,'GA B106','會議室');
    c.fillStyle='#fbf5e8';c.fillRect(2.15,1.08,.58,.53);
    c.fillStyle='#a1b7c8';c.fillRect(2.19,1.12,.50,.45);
    c.fillStyle='#715981';c.beginPath();c.moveTo(2.19,1.53);c.lineTo(2.37,1.28);
    c.lineTo(2.49,1.40);c.lineTo(2.56,1.32);c.lineTo(2.69,1.53);c.fill();
  });
  meetingWall.rotation.y=0;
  const detail=(u:number,y:number,w:number,h:number,d:number,color:number)=>
    block(meetingLeft+u,base+y,faceZ+d/2,w,h,d,color);
  const frame=0x292e30;
  function meetingFrame(x:number,w:number,y:number,h:number,posts:number[]){
    for(const u of [x,...posts,x+w])detail(u,y,.055,h,.08,frame);
    for(const v of [y,y+h-.055])detail(x+w/2,v,w,.055,.085,frame);
  }
  meetingFrame(.55,.94,.02,2.25,[]);
  meetingFrame(2.94,2.47,.94,1.58,[3.79,5.0]);detail(4.175,2.20,2.47,.05,.075,frame);
  detail(4.175,.91,2.57,.035,.135,0x73716a);
  meetingFrame(5.54,4.96,.02,2.55,[6.36,7.19,8.02,8.85,9.68]);
  detail(8.02,2.24,4.96,.06,.085,frame);
  for(const u of [1.36,7.92,8.12])detail(u,1.03,.032,.24,.12,0xa7a69c);
  detail(2.44,.26,.62,1.02,.105,0xa54237);
  detail(2.44,.55,.36,.39,.119,0xe6d6bb);
  detail(2.26,1.10,.075,.075,.126,0xe35b45);

  // A pair of clear openings keeps the actual hinged office doors usable.
  const {left,right,frontDoor,backDoor,doorWidth}=racingOffice;
  const office=elevation((left+right)/2,faceZ,right-left,false,c=>{
    const banner=(x:number,title:string,english:string)=>{
      const y=.47,w=1.54,h=1.28;
      c.fillStyle='#292831';c.fillRect(x,y,w,h);
      c.strokeStyle='#967c58';c.lineWidth=.009;c.beginPath();c.moveTo(x,y+h*.82);
      c.lineTo(x+w*.65,y+h*.94);c.lineTo(x+w,y+h*.65);c.stroke();
      c.textAlign='center';c.fillStyle='#e8e5df';c.font='.085px sans-serif';
      c.fillText('雲科大方程式賽車隊',x+w/2,y+.30);
      c.font='bold .27px serif';c.fillText(title,x+w/2,y+.78);
      c.font='.085px sans-serif';c.fillText(english,x+w/2,y+1.01);
    };
    banner(2.05,'工廠','WORKSHOP');banner(10.94,'辦公室','OFFICE');
    for(let i=0;i<3;i++){
      const x=10.98+i*.49;c.fillStyle='#ebe2c9';c.fillRect(x,1.78,.45,.42);
      c.fillStyle='#344355';c.beginPath();c.arc(x+.23,1.89,.071,0,Math.PI*2);c.fill();
      c.fillRect(x+.12,1.98,.22,.09);c.fillStyle='#813e36';c.font='bold .047px sans-serif';
      c.fillText('JOIN THE TEAM',x+.225,2.15);
    }
    for(const [x,w] of [[4.02,2.55],[7.13,3.15]]){
      const glass=c.createLinearGradient(x,1,x+w,2.7);
      glass.addColorStop(0,'#b9c7c6');glass.addColorStop(.6,'#e0e3d8');glass.addColorStop(1,'#a4b3b1');
      c.fillStyle=glass;c.fillRect(x,height-2.49,w,1.55);
    }
    for(const x of [frontDoor,backDoor])c.clearRect(x-left-doorWidth/2,height-2.4,doorWidth,2.4);
  });
  office.rotation.y=0;office.material.alphaTest=.5;
  const fixture=(u:number,y:number,w:number,h:number,d:number,color:number)=>
    block(left+u,base+y,faceZ+d/2,w,h,d,color);
  for(const [u,w] of [[4.02,2.55],[7.13,3.15]] as const){
    for(const x of [u,u+w/3,u+2*w/3,u+w])fixture(x,.94,.056,1.55,.08,frame);
    for(const y of [.94,2.14,2.44])fixture(u+w/2,y,w,.05,.085,frame);
    fixture(u+w/2,.90,w+.07,.04,.12,0x777971);
  }
  // Display board below the recruitment prints; its toe sits forward of the wall.
  const display=new Mesh(new PlaneGeometry(1.44,1.30),new MeshStandardMaterial({color:0xb99d88}));
  display.position.set(left+11.71,base+.67,faceZ+.12);display.rotation.x=-.13;root.add(display);
  for(const u of [2.47,2.86]){
    const tank=new Mesh(new CylinderGeometry(.083,.083,.42,14),new MeshStandardMaterial({color:0xb13b30}));
    tank.position.set(left+u,base+.66,faceZ+.11);root.add(tank);
    fixture(u,.86,.045,.09,.14,0x4e4b42);fixture(u+.033,.94,.13,.032,.13,0x383937);
    fixture(u,.60,.09,.13,.195,0xeadab8);
  }

  const trim=(x:number,y:number,w:number,h:number,d:number,color:number)=>
    block(roomLeft+x,base+y,faceZ+d/2,w,h,d,color);
  const metal=0x303434;
  function surround(x:number,y:number,w:number,h:number){
    for(const u of [x+.035,x+w-.035])trim(u,y,.07,h,.085,metal);
    for(const v of [y,y+h-.07])trim(x+w/2,v,w-.14,.07,.085,metal);
  }
  surround(3.15,.90,3.86,1.67);
  for(const x of [4.02,6.14])trim(x,.96,.05,1.55,.058,metal);
  trim(5.08,2.22,3.75,.055,.064,metal);
  trim(5.08,.86,3.95,.045,.145,0x5a5951);
  const entry=roomWidth-2.12;
  surround(entry,.03,1.84,2.59);
  trim(entry+.92,.08,.05,2.48,.060,metal);
  trim(entry+.92,2.20,1.75,.065,.075,metal);
  trim(entry+.82,.97,.032,.32,.12,0xa7a99e);
  trim(entry+.92,.012,1.86,.026,.115,0x767871);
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
  const liftWall=elevation(liftFace,(frontZ+endZ)/2,endZ-frontZ,true,()=>{});
  liftWall.rotation.y=Math.PI/2;
  const rearFace=endZ-.15;
  elevation((frontX+basementLift.wallX)/2,rearFace,frontX-basementLift.wallX,false,()=>{});
  addHealthLiftFront(root,box,texture,liftFace+.07,liftZ,base,'▲ B1');

  // u follows the wall from the photograph's left to right; depth projects into the hall.
  function fitting(side:boolean,u:number,y:number,width:number,h:number,depth:number,offset:number,color:number){
    if(side)box(liftFace+offset+depth/2,y,endZ-u,depth,h,width,color);
    else box(frontX-u,y,rearFace-offset-depth/2,width,h,depth,color);
  }
  function serviceDoor(side:boolean,start:number,width:number,color:number,title:string){
    const h=2.38, frame=side?0x504139:0x817e71;
    const piece=(u:number,y:number,w:number,partH:number,d:number,offset:number,tint:number)=>
      fitting(side,start+u,y,w,partH,d,offset,tint);
    piece(width/2,.015,width-.08,h-.065,.040,.002,color);
    for(const u of [.026,width-.026])piece(u,0,.052,h,.090,.002,frame);
    piece(width/2,h-.055,width-.104,.055,.090,.002,frame);
    piece(width/2,0,width,.023,.105,.002,0x7e7a70);
    piece(width-.13,1.00,.045,.16,.024,.043,0x797971);
    piece(width-.17,1.08,.115,.029,.050,.061,0xb6b5a8);
    if(side)for(let i=0;i<7;i++)piece(width/2,.18+i*.043,width*.52,.021,.018,.044,0x494b44);
    const label=texture(240,94,c=>{
      c.fillStyle='#9c8e72';c.fillRect(0,0,240,94);c.fillStyle='#d9d0b6';c.fillRect(5,5,230,84);
      c.fillStyle='#343731';c.textAlign='center';c.font='bold 46px sans-serif';c.fillText(title,120,64);
    });
    const plaque=new Mesh(new PlaneGeometry(.34,.14),new MeshStandardMaterial({map:label}));
    const mid=start+width/2;
    plaque.position.set(side?liftFace+.049:frontX-mid,base+1.63,side?endZ-mid:rearFace-.049);
    plaque.rotation.y=side?Math.PI/2:Math.PI;root.add(plaque);
  }
  serviceDoor(true,.07,.88,0x74796e,'工具間');
  serviceDoor(false,.24,1.09,0xcbc8b9,'空調室');

  const winU=2.71, winY=1.94, winW=1.36, winH=.62;
  fitting(false,winU,winY,winW,winH,.022,.002,0x363d3d);
  for(const offset of [-.32,.32])
    fitting(false,winU+offset,winY+.04,.61,winH-.08,.018,.025,0x687879);
  for(const offset of [-winW/2+.025,0,winW/2-.025])
    fitting(false,winU+offset,winY,.05,winH,.085,.002,0x323939);
  for(const y of [winY,winY+winH-.045])
    fitting(false,winU,y,winW,.045,.085,.002,0x323939);
  fitting(false,winU,winY-.035,winW+.06,.035,.14,.002,0x8c8981);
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

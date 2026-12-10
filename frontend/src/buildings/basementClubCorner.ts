import { Mesh, MeshStandardMaterial, PlaneGeometry, type CanvasTexture, type Group } from 'three';
import { clubCorner } from './basementClubLayout';
import { stairLevels } from './bookshopStair';

export function addBasementClubCorner(root:Group,
  block:(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void,
  texture:(w:number,h:number,draw:(ctx:CanvasRenderingContext2D)=>void)=>CanvasTexture) {
  const {wallX,frontX,frontZ,endZ,startZ}=clubCorner;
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
    panel.position.set(x,base+height/2,z);panel.rotation.y=alongZ?-Math.PI/2:Math.PI;root.add(panel);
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
      if(alongZ)block(wallX-.075-depth/2,base+y,startZ+start+u,depth,h,w,color);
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
  block(wallX-.13,base+height-2.34,startZ+chalkStart+2.725,.12,.045,5.45,0x786149);
  block(wallX-.13,base+height-2.31,startZ+whiteStart+1.63,.11,.032,3.26,0x9b988d);
  elevation(wallX-.075,(startZ+frontZ)/2,frontZ-startZ,true,c=>{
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
  elevation(frontX-.012,(frontZ+endZ)/2,endZ-frontZ,true,()=>{});
}

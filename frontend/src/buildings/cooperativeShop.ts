import {DoubleSide,Group,Mesh,MeshStandardMaterial,PlaneGeometry,type CanvasTexture} from 'three';
import {cooperativeEntrance,cooperativeFixtures} from './cooperativeEntrance';

export function addCooperativeShop(root:Group,
  block:(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void,
  texture:(w:number,h:number,paint:(ctx:CanvasRenderingContext2D)=>void)=>CanvasTexture){
  const base=cooperativeEntrance.base;
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>block(x,base+y,z,w,h,d,color);
  const glass=new MeshStandardMaterial({color:0xbedfe1,transparent:true,opacity:.22,roughness:.16,depthWrite:false,side:DoubleSide});
  const face=(x:number,y:number,z:number,w:number,h:number,material:MeshStandardMaterial,yaw=Math.PI,tilt=0)=>{
    const mesh=new Mesh(new PlaneGeometry(w,h),material);
    mesh.position.set(x,base+y,z);mesh.rotation.set(tilt,yaw,0,'YXZ');root.add(mesh);
  };
  const categories=['日用品','零食','飲料'];
  const signs=categories.map(title=>new MeshStandardMaterial({side:DoubleSide,map:texture(256,80,c=>{
    c.fillStyle='#edcd62';c.fillRect(0,0,256,80);c.fillStyle='#403c30';c.textAlign='center';
    c.font='bold 48px sans-serif';c.fillText(title,128,59);
  })}));
  const tickets=new MeshStandardMaterial({map:texture(512,24,c=>{
    c.fillStyle='#ccd1c7';c.fillRect(0,0,512,24);
    for(let i=0;i<8;i++){
      const x=i*64+9;c.fillStyle='#fff3bc';c.fillRect(x,2,40,20);
      c.fillStyle='#4f463b';c.font='bold 14px sans-serif';c.fillText('$'+(15+i*5),x+5,17);
    }
  })});
  const colors=[0xdfb552,0xac5250,0x89a76b,0x689aa4,0xd99d68,0xd7cb9f];
  for(const fixture of cooperativeFixtures){
    const {x,z,w,d,h}=fixture;
    if(fixture.kind==='shelf'){
      box(x,0,z,w,.13,d,0x65999e);
      for(const end of [-1,1])for(const side of [-1,1])
        box(x+side*(w/2-.045),.12,z+end*(d/2-.045),.038,h-.12,.04,0xb1b7ae);
      for(let level=0;level<4;level++){
        const y=.16+level*.34;box(x,y,z,w,.038,d,0xd5d7ca);
        for(const side of [-1,1])face(x+side*(w/2+.003),y+.016,z,d,.052,tickets,side*Math.PI/2);
        for(let k=0;k<8;k++)for(const side of [-1,1]){
          const pz=z-d/2+.23+k*.37,px=x+side*.24;
          const color=colors[(k+level*2+fixture.category)%colors.length]!;
          const bottle=fixture.category===2, ph=bottle ? .19 : .18+.027*(k%3);
          box(px,y+.04,pz,.23,ph,bottle ? .12 : .23,color);
          box(px,y+.08,pz,.235,.056,bottle ? .125 : .235,0xece4c9);
          if(bottle)box(px,y+.04+ph,pz,.11,.052,.085,0xd1b979);
        }
      }
      if(x===-5||x===-14.5||x===-24.2){
        box(x,2.91,z,.02,.66,.02,0x606259);
        face(x,2.77,z,1.02,.31,signs[fixture.category]!);
      }
    }else if(fixture.kind==='counter'){
      box(x,0,z,w,h,d,0xc5b392);box(x,h,z,w+.08,.055,d+.08,0x737771);
      box(x+.42,h+.06,z,.44,.08,.33,0x484d49);box(x+.42,h+.14,z,.34,.21,.065,0x414844);
      box(x-.8,h+.055,z,.32,.025,.22,0x3e4546);
    }else if(fixture.kind==='freezer'){
      box(x,.035,z,w,.63,d,0xdfdfd2);
      for(const side of [-1,1]){
        box(x+side*(w/2-.035),.65,z,.07,.20,d,0x87b7bc);
        box(x,.65,z+side*(d/2-.035),w,.20,.07,0x87b7bc);
        face(x+side*w/4,.84,z,w/2-.08,d-.14,glass,0,-Math.PI/2);
        box(x+side*.10,.85,z,.04,.03,.23,0x485659);
      }
      box(x,.66,z,.045,.19,d,0x87928d);
      for(let i=0;i<12;i++)box(x-.93+(i%6)*.35,.675,z+(i<6?-.19:.19),.23,.055,.12,colors[i%6]!);
    }else{
      const trim=fixture.red?0xae392f:0xb9bfbc;
      box(x,0,z,w,.13,d,trim);box(x,h-.22,z,w,.22,d,trim);
      box(x,.13,z+d/2-.035,w,h-.35,.07,0xe1e6de);
      for(const side of [-1,1])box(x+side*(w/2-.035),.13,z,.07,h-.35,d,trim);
      for(let level=0;level<4;level++){
        const y=.17+level*.43;box(x,y,z,w-.14,.035,d-.10,0xe3e6de);
        for(let k=0;k<6;k++){
          const px=x-.59+k*.235;
          box(px,y+.035,z-.16,.13,.22,.13,colors[(k+level)%6]!);
          box(px,y+.255,z-.16,.077,.046,.077,0xe3dac3);
        }
      }
      const front=z-d/2;
      box(x,.13,front,.052,h-.35,.055,0x414946);
      for(const side of [-1,1]){
        face(x+side*w/4,(h-.09)/2,front-.01,w/2-.065,h-.35,glass);
        box(x+side*.08,.90,front-.04,.025,.30,.04,0x4a5350);
      }
    }
  }
}
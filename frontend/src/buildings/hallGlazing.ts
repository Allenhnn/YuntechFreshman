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

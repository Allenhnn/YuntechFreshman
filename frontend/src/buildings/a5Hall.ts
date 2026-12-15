import { Mesh, MeshStandardMaterial, PlaneGeometry, type Group, type CanvasTexture } from 'three';
import { stairLevels } from './bookshopStair';

/** B1 walls along the A5 approach. The floor plan keeps all three doors solid. */
export function addA5Hall(root:Group,
  block:(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void,
  texture:(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void)=>CanvasTexture){
  const base=stairLevels[0], oak=0x523426, steel=0x9e9a8b;
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>
    block(x,base+y,z,w,h,d,color);
  function plate(x:number,y:number,z:number,yaw:number,w:number,h:number,lines:string[],color:string){
    const map=texture(384,156,c=>{
      c.fillStyle='#f0e7ce';c.fillRect(0,0,384,156);
      c.strokeStyle='#97774b';c.lineWidth=9;c.strokeRect(5,5,374,146);
      c.textAlign='center';c.fillStyle=color;c.font='bold '+(lines.length===1?78:54)+'px sans-serif';
      lines.forEach((line,i)=>c.fillText(line,192,lines.length===1?104:64+i*64,345));
    });
    const mesh=new Mesh(new PlaneGeometry(w,h),new MeshStandardMaterial({map}));
    mesh.position.set(x,base+y,z);mesh.rotation.y=yaw;root.add(mesh);
  }

  // Panelling and inset trim on the auditorium double doors.
  const centre=7.05;
  box(-32.85,0,centre,.11,2.63,2.69,0x33271f);
  for(const side of [-1,1]){
    const z=centre+side*.63;
    box(-32.775,.08,z,.075,2.46,1.235,0x75482d);
    box(-32.73,.23,z,.04,2.15,.98,0x613b28);
    for(let n=0;n<8;n++)box(-32.704,.26,z+(n-3.5)*.118,.015,2.09,.113,n%2?0x70422b:0x693e28);
    for(const h of [.22,2.35])box(-32.69,h,z,.046,.045,1.02,0x8c5733);
    for(const h of [.88,1.42])box(-32.64,h,centre+side*.14,.14,.035,.04,steel);
    box(-32.57,.88,centre+side*.14,.04,.575,.04,steel);
  }
  box(-32.64,.085,centre,.52,.014,2.7,0x405051);

  // Split the lower wall finish at the walkable recess.
  for(const [a,b] of [[-5,-2.15],[-.45,7]]){
    box(-29.11,.08,(a+b)/2,.05,1.39,b-a,0xb3ad9f);
    box(-29.12,1.47,(a+b)/2,.055,.085,b-a,0x726e66);
  }
  for(const [z,color] of [[5.89,0x93968a],[.94,0x536568]]){
    box(-29.16,.055,z,.095,2.37,1.18,oak);
    box(-29.212,.10,z,.035,2.22,1.035,color);
    box(-29.24,.10,z,.03,.095,1.03,steel);
    box(-29.26,1.01,z-.39,.07,.17,.055,0x393635);
    box(-29.31,1.09,z-.34,.05,.038,.16,steel);
    box(-29.45,.085,z,.7,.012,1.25,0x415250);
  }
  plate(-29.158,1.74,6.72,-Math.PI/2,.42,.18,['GA B135','倉庫'],'#403931');
  box(-29.16,2.34,3.4,.105,.51,2.85,0x292829);
  for(const z of [2.48,3.4,4.32]){
    box(-29.22,2.4,z,.025,.39,.85,0x556265);
    box(-29.24,2.71,z,.015,.035,.84,0x879294);
  }
  box(-29.23,2.31,3.4,.21,.05,2.95,0x4b4540);

  // Open wood jambs, high signs and a tiled strip leading to each washroom.
  for(const dx of [-.62,.62])box(-26.8+dx,0,-2.5,.08,2.32,.26,oak);
  for(const dz of [-.62,.62])box(-25.4,0,-1.3+dz,.26,2.32,.08,oak);
  box(-26.8,2.32,-2.5,1.2,1.28,.2,0xccc6b8);
  box(-25.4,2.32,-1.3,.2,1.28,1.2,0xccc6b8);
  box(-26.8,2.28,-2.5,1.32,.09,.26,oak);
  box(-25.4,2.28,-1.3,.26,.09,1.32,oak);
  plate(-26.8,2.53,-2.386,0,.82,.28,['♀ 女廁'],'#ac4051');
  plate(-25.514,2.53,-1.3,-Math.PI/2,.82,.28,['♂ 男廁'],'#295473');
  plate(-29.16,2.18,-.11,-Math.PI/2,.65,.24,['廁所 WC'],'#36545b');
  for(const z of [-2.06,-.54])box(-27.2,.085,z,3.6,.012,.16,0x465959);
  for(const [x,z] of [[-27.2,-1.3],[-27.2,-3.75],[-23.7,-2.55]])
    box(x,3.30,z,1.05,.06,.48,0xfff5d9);

  // Blue and pink stalls with open entry gaps facing the washbasins.
  for(const x of [-25.27,-24.24,-23.16,-22.13])
    box(x,.13,-4.25,.05,1.84,1.3,0x668fa1);
  for(const x of [-25.24,-24.21,-23.13]){
    box(x,.13,-3.61,.12,1.84,.055,0x779dad);
    box(x+.07,.15,-3.25,.045,1.76,.71,0x8aaebd);
    box(x+.1,1.04,-2.98,.045,.055,.055,steel);
  }
  box(-28.25,.13,-3.75,1.3,1.84,.05,0xd89f9e);
  for(const z of [-4.85,-3.75]){
    box(-27.63,.13,z,.055,1.84,.13,0xc98989);
    box(-27.32,.15,z+.06,.62,1.76,.045,0xe2abaa);
    box(-27.07,1.04,z+.1,.055,.055,.055,steel);
  }
  for(const [x,z] of [[-25.4,-3.75],[-22,-1.38]]){
    box(x-.127,1.07,z,.035,1,1.36,oak);
    box(x-.20,2.07,z,.22,.07,1.4,0xb78954);
  }
}

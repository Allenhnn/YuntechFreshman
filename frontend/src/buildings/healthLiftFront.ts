import { Mesh, MeshStandardMaterial, PlaneGeometry, type CanvasTexture, type Group } from 'three';

type Block=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void;
type Texture=(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void)=>CanvasTexture;

// The block callback uses the landing floor as its vertical origin.
export function addHealthLiftFront(root:Group,box:Block,texture:Texture,x:number,z:number,floor:number,display:string){
  box(x,0,z,.14,2.30,1.61,0xbeb9a9);
  box(x+.08,.01,z,.028,2.06,1.30,0x423f38);
  for(const offset of [-.32,.32])box(x+.102,.025,z+offset,.028,2.02,.628,0xa5a6a0);
  box(x+.10,1.04,z+.74,.04,.19,.08,0x616961);
  const map=texture(246,128,c=>{
    c.fillStyle='#393934';c.fillRect(0,0,246,128);c.fillStyle='#ecce86';
    c.font='bold 84px sans-serif';c.textAlign='center';c.fillText(display,123,95,228);
  });
  const sign=new Mesh(new PlaneGeometry(.23,.12),new MeshStandardMaterial({map}));
  sign.position.set(x+.08,floor+2.17,z);sign.rotation.y=Math.PI/2;root.add(sign);
}

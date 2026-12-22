import { BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, TorusGeometry, Vector3, type BufferGeometry } from 'three';
import type { ResourceTracker } from '../core/resources';
import { mergeStatic } from '../core/staticMerge';
import { drawYunTechMark } from '../items/itemModels';

// Forward is +Z. Keep each unsprung assembly separate from the static chassis.
export function createFormulaCar(tracker: ResourceTracker) {
  const group = new Group(), chassis = new Group(), wheels: Group[] = [];
  group.name = 'YunTech Racing · B05';
  const paint = (color:number,metalness=.2) => new MeshStandardMaterial({color,metalness,roughness:.47});
  const black=paint(0x171d24), rubber=paint(0x101113,0), rim=paint(0xa5acb3,.65);
  const yellow=paint(0xffc619), red=paint(0xcd3929), seat=paint(0x32383e);
  function add(parent:Group,g:BufferGeometry,m:MeshStandardMaterial,x:number,y:number,z:number){
    const mesh=new Mesh(g,m);
    mesh.position.set(x,y,z);
    mesh.castShadow=true;
    parent.add(mesh);
    return mesh;
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,m=black){
    return add(chassis,new BoxGeometry(w,h,d),m,x,y,z);
  }
  type Point=[number,number,number];
  function bar(a:Point,b:Point,r=.019,m=black){
    const v=new Vector3(...b).sub(new Vector3(...a));
    const mesh=add(chassis,new CylinderGeometry(r,r,v.length(),8),m,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);
    mesh.quaternion.setFromUnitVectors(new Vector3(0,1,0),v.normalize());
  }
  box(0,.16,-.13,.79,.1,2.02);
  box(0,.32,-.85,.69,.32,.62);
  box(0,.32,-.27,.5,.12,.49,seat);
  box(0,.59,-.54,.5,.59,.09,seat).rotation.x=-.17;
  for(const s of [-1,1]){
    box(s*.44,.31,-.19,.26,.32,1.03);
    box(s*.575,.33,-.19,.012,.046,1.02,yellow);
    box(s*.58,.26,-.4,.015,.044,.46,red);
    bar([s*.33,.19,-.59],[s*.33,.59,.23],.032);
    bar([s*.32,.58,.24],[s*.32,.19,.73],.028);
    bar([s*.31,.2,-.55],[s*.24,1.17,-.66],.032);
    bar([s*.24,1.17,-.66],[s*.32,.25,-1.2],.027);
    bar([s*.24,1.17,-.66],[s*.13,1.28,-.66],.032);
    for(const z of [-.93,.94]){
      const wheel=new Group();
      wheel.position.set(s*.75,.3,z);
      for(const dy of [.18,.39])for(const dz of [-.22,.22])
        bar([s*.24,dy,z+dz],[s*.73,.29,z],.016,rim);
      bar([s*.32,.51,z-.18],[s*.64,.27,z],.032,red);
      add(wheel,new CylinderGeometry(.3,.3,.235,28).rotateZ(Math.PI/2),rubber,0,0,0);
      add(wheel,new TorusGeometry(.194,.017,6,26).rotateY(Math.PI/2),rim,s*.125,0,0);
      add(wheel,new CylinderGeometry(.056,.056,.05,10).rotateZ(Math.PI/2),rim,s*.14,0,0);
      for(let i=0;i<5;i++)
        add(wheel,new BoxGeometry(.02,.36,.024),rim,s*.125,0,0).rotation.x=i*Math.PI/5;
      mergeStatic(wheel,tracker);
      wheels.push(wheel);
      group.add(wheel);
    }
  }
  bar([-.13,1.28,-.66],[.13,1.28,-.66],.032);
  bar([0,.34,.57],[0,.59,.13],.026,rim);
  add(chassis,new TorusGeometry(.143,.023,8,20),black,0,.59,.13).rotation.x=-.42;
  // Tapered nose with twin pinstripes and the same university crest as the student ID.
  const nose=new BoxGeometry(.66,.42,1.33);
  const pos=nose.getAttribute('position');
  for(let i=0;i<pos.count;i++) if(pos.getZ(i)>0){
    pos.setX(i,pos.getX(i)*.49);
    if(pos.getY(i)>0) pos.setY(i,pos.getY(i)-.28);
  }
  nose.computeVertexNormals();
  add(chassis,nose,black,0,.37,.955);
  for(const s of [-1,1])bar([s*.292,.587,.29],[s*.14,.307,1.62],.013,yellow);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d')!;
  drawYunTechMark(ctx,128,128,114,'#ffffff');
  const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;
  const badge=add(chassis,new PlaneGeometry(.31,.31),new MeshStandardMaterial({map,alphaTest:.35}),0,.407,1.16);
  badge.rotation.x=-Math.PI/2+Math.atan(.28/1.33);
  box(0,.51,.33,.66,.11,.13);
  mergeStatic(chassis,tracker);
  group.add(chassis);
  tracker.object(group);
  return {group,wheels};
}

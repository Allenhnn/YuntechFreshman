import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry, type Scene } from 'three';
import type { ResourceTracker } from '../core/resources';
import { mergeStatic } from '../core/staticMerge';
import { RAPIER } from '../physics/physics';
import { createPlanTransform } from './planTransform';
import type { BuildingSource } from './buildingTypes';

// B05 occupies x=37..51.25, z=-5..7. Leave the two doors on z=7 clear.
export function addFormulaWorkshop(scene:Scene,physics:RAPIER.World,tracker:ResourceTracker,src:BuildingSource,base:number){
  const xf=createPlanTransform(src), root=new Group();
  root.name='B05 · 方程式賽車維修區';
  const [x,z]=xf.toWorld(0,0);
  root.position.set(x,base,z);
  root.rotation.y=xf.rotY;
  const finish=(color:number)=>new MeshStandardMaterial({color,roughness:.58});
  const steel=finish(0x8f9ca5), charcoal=finish(0x30383c), red=finish(0xbd3024);
  const wood=finish(0xb58352), yellow=finish(0xf3b526), rubber=finish(0x191b20);
  const cube=new BoxGeometry(), tyre=new TorusGeometry(.24,.073,10,28);
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,m=charcoal)=>{
    const mesh=new Mesh(cube,m);
    mesh.position.set(x,y,z);mesh.scale.set(w,h,d);root.add(mesh);
    return mesh;
  };
  function solid(x:number,z:number,w:number,h:number,d:number){
    const [wx,wz]=xf.toWorld(x,z);
    tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cuboid(w/2,h/2,d/2)
      .setTranslation(wx,base+h/2,wz).setRotation(root.quaternion)));
  }
  function tire(x:number,y:number,z:number,flat=false){
    for(const side of [-1,1]){
      const mesh=new Mesh(tyre,rubber);
      mesh.position.set(x+(flat?0:side*.048),y+(flat?side*.048:0),z);
      if(flat) mesh.rotation.x=Math.PI/2;
      else mesh.rotation.y=Math.PI/2;
      root.add(mesh);
    }
  }
  // Two-tier tire rack and loose slicks.
  for(const x of [38.55,41.35])for(const z of [-4.67,-3.97])box(x,.93,z,.065,1.86,.065,steel);
  for(const y of [.14,1.01]){
    box(39.95,y,-4.32,2.86,.075,.78);
    box(39.95,y,-3.92,2.86,.065,.025,yellow);
    for(let i=0;i<8;i++)tire(38.82+i*.32,y+.35,-4.32);
  }
  solid(39.95,-4.32,2.9,1.86,.8);
  for(const [x,z,n] of [[38.1,-2.8,4],[38.8,-2.65,2],[49.8,2.6,3]]){
    for(let j=0;j<n;j++) tire(x,.122+j*.244,z,true);
    solid(x,z,.6,n*.244,.6);
  }
  // Bench, tool board, combination wrenches, bench vise and oil cans.
  box(45,.93,-4.25,4.6,.1,1,wood);
  box(45,1.78,-4.72,4.58,1.54,.085);
  for(const x of [42.82,47.18])for(const z of [-4.64,-3.87])box(x,.45,z,.1,.9,.1,steel);
  for(let i=0;i<9;i++){
    const x=43.06+i*.22, h=.34+i*.036;
    box(x,2.28-h/2,-4.63,.034,h,.032,steel);
    const head=new Mesh(new TorusGeometry(.049,.015,6,12),steel);
    head.position.set(x,2.3,-4.63);root.add(head);
    box(x,2.28-h,-4.63,.102,.062,.04,steel);
  }
  for(let i=0;i<6;i++){
    const x=45.54+i*.24;
    box(x,1.91,-4.6,.025,.35,.025,steel);
    box(x,2.16,-4.6,.068,.2,.065,i%2?yellow:red);
  }
  for(let i=0;i<4;i++){
    const x=46+i*.26;
    box(x,1.16,-4.19,.2,.36,.145,i%2?red:yellow);
    box(x+.053,1.375,-4.19,.068,.07,.073);
    box(x,1.17,-4.11,.15,.13,.015,steel);
  }
  box(43.3,1.07,-3.96,.44,.18,.34);
  for(const x of [43.19,43.41])box(x,1.2,-3.96,.099,.16,.34,steel);
  solid(45,-4.25,4.6,.98,1);
  // Rolling drawers and compressor by the side wall.
  for(const x of [48.55,49.8]){
    box(x,.58,-4.19,1.13,1,.76,red);
    box(x,1.1,-4.19,1.18,.065,.8);
    for(let j=0;j<5;j++){
      box(x,.23+j*.18,-3.79,1.04,.158,.04);
      box(x,.27+j*.18,-3.756,.86,.027,.04,steel);
    }
    for(const dx of [-.43,.43])box(x+dx,.075,-4.19,.1,.15,.58,rubber);
    solid(x,-4.19,1.18,1.12,.84);
  }
  const tank=new Mesh(new CylinderGeometry(.29,.29,1.24,20),red);
  tank.rotation.x=Math.PI/2;tank.position.set(50.47,.4,-1.55);root.add(tank);
  box(50.47,.82,-1.55,.35,.29,.55);
  for(const z of [-2,-1.1])box(50.47,.095,z,.54,.19,.11);
  solid(50.47,-1.55,.63,.95,1.26);
  root.traverse(o=>{o.castShadow=true;o.receiveShadow=true;});
  mergeStatic(root,tracker);
  scene.add(tracker.object(root));
}

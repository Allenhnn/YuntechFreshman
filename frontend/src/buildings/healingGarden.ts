import type { activityLakeBank } from '../campus/ponds';
import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, Group, IcosahedronGeometry,
  InstancedMesh, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, SRGBColorSpace,
  TorusGeometry, Vector3, type BufferGeometry, type Matrix4, type Scene,
} from 'three';
import { mulberry32 } from '../core/math';
import type { ResourceTracker } from '../core/resources';
import { RAPIER } from '../physics/physics';
import type { BuildingSource } from './buildingTypes';
import { createPlanTransform } from './planTransform';

type Point = [number, number, number];

export function addHealingGarden(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, src: BuildingSource, bank: ReturnType<typeof activityLakeBank>) {
  const xf = createPlanTransform(src);
  const root = new Group();
  root.name = '療心園';
  root.rotation.y = xf.rotY;
  const [ox, oz] = xf.toWorld(0, 0);
  root.position.set(ox, 0, oz);
  const random = mulberry32(1048);
  const cube = new BoxGeometry(), ball = new IcosahedronGeometry(1, 1);
  const tube = new CylinderGeometry(1, 1, 1, 10), tire = new TorusGeometry(.31, .022, 6, 28);
  const globe = new IcosahedronGeometry(1, 2);
  const batches = new Map<BufferGeometry, [Matrix4, number][]>();
  const temp = new Object3D(), up = new Vector3(0, 1, 0);
  function part(shape: BufferGeometry, color: number, x:number,y:number,z:number, w:number,h:number,d:number, angle=0, axis?:Vector3) {
    temp.position.set(x,y,z);
    temp.scale.set(w,h,d);
    temp.rotation.set(0,0,angle);
    if (axis) temp.quaternion.setFromUnitVectors(up,axis.normalize());
    temp.updateMatrix();
    if (!batches.has(shape)) batches.set(shape, []);
    batches.get(shape)!.push([temp.matrix.clone(), color]);
  }
  function rod(a:Point,b:Point,r:number,color:number) {
    const v = new Vector3(...b).sub(new Vector3(...a));
    part(tube,color,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,v.length(),r,0,v);
  }
  function block(x:number,z:number,w:number,d:number,h:number,bottom=0) {
    const [wx,wz] = xf.toWorld(x,z);
    tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cuboid(w/2,h/2,d/2)
      .setTranslation(wx,bottom+h/2,wz).setRotation(root.quaternion)));
  }
  const iron=0x293e3d, wood=0x856047, green=0x447e65, cream=0xfff4cb;
  function sign(x:number,z:number,title:string,subtitle:string,side=false) {
    const canvas=document.createElement('canvas');
    canvas.width=768; canvas.height=320;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#f5e8c3'; ctx.fillRect(0,0,768,320);
    ctx.fillStyle='#22524a'; ctx.fillRect(9,9,750,302);
    ctx.fillStyle='#fff6d5'; ctx.textAlign='center';
    ctx.font='bold 122px sans-serif'; ctx.fillText(title,384,161,700);
    ctx.font='48px sans-serif'; ctx.fillText(subtitle,384,253,700);
    const map=new CanvasTexture(canvas);
    map.colorSpace=SRGBColorSpace;
    const face=new Mesh(new PlaneGeometry(2,.83),new MeshStandardMaterial({map}));
    face.position.set(x+(side ? .065:0),1.23,z+(side?0:.065));
    if(side) face.rotation.y=Math.PI/2;
    root.add(face);
    part(cube,wood,x,1.23,z,side ? .12:2.08,.92,side?2.08:.12);
    for(const s of [-.76,.76]) part(cube,wood,x+(side?0:s),.45,z+(side?s:0),.09,.9,.09);
    block(x,z,side ? .15:2,.15+(side?1.85:0),1.68);
  }
  sign(109.4,-8,'療心園','HEALING GARDEN',true);
  sign(89,-15.8,'湖畔生態','LAKESIDE');
  // Leave a clear east-west walking line at z = -11.5.
  for(let i=0;i<39;i++) {
    const x=110-i*1.13, z=-11.5+.52*Math.sin(i*.34);
    part(tube,i%3===0?0xc1b29c:0xd1c4aa,x,.01,z,.52,.035,.69);
  }
  for(let i=0;i<39;i++) for(let j=0;j<5;j++)
    part(cube,random()<.5?0x9e6854:0x895b4e,110.48+j*.39,.012,-1.8-i*.39,.383,.03,.383);

  // Use the terrain mesh endpoints so the slabs follow the actual slope.
  const {footX,crestX,railStart}=bank.gardenRamp;
  const base=bank.floorY, run=crestX-footX;
  const grade=Math.atan2(-base,run);
  const heightAt=(x:number)=>base*(1-Math.min(1,(x-footX)/run));
  const pathZ=(x:number)=>-14.7+3.2*Math.max(0,Math.min(1,(x-61)/5));
  for(let i=0;i<16;i++){
    const x=footX+.32+i*.65;
    part(cube,i%3===0?0xb3ac99:0xcac5b3,x,heightAt(x),pathZ(x),.52,.062,1.21,x<crestX?grade:0);
  }
  // Return to the existing plaza fence before climbing alongside the path.
  const [rx,rz]=railStart;
  const railZ=-16.3;
  for(const h of [.12,1.04]){
    rod([rx,base+h,rz],[rx,base+h,railZ],.04,iron);
    rod([rx,base+h,railZ],[crestX,h,railZ],.04,iron);
    rod([crestX,h,railZ],[64,h,railZ],.04,iron);
  }
  for(let i=1;i<=10;i++)rod([rx,base+.1,rz+(railZ-rz)*i/10],[rx,base+1.05,rz+(railZ-rz)*i/10],.022,iron);
  block(rx,(railZ+rz)/2,.1,railZ-rz,1.08,base);
  for(let i=0;i<40;i++){
    const x=rx+(64-rx)*i/40, y=heightAt(x);
    rod([x,y,railZ],[x,y+1.06,railZ],i%8===0?.049:.018,iron);
    if(i%4===0)block(x+.39,railZ,.79,.11,1.3,y-.09);
  }
  // Low border and open climbing frames leave the stone path clear.
  for(let i=0;i<25;i++){
    const x=56.2+i*.28;
    part(ball,i%2?0x62863c:0x819e48,x,heightAt(x)+.19,pathZ(x)+1.47,.37,.32+(i%4)*.07,.35);
  }
  for(const x of [57,58.9,60.8]){
    const y=heightAt(x);
    for(const z of [-15.68,-13.72])rod([x,y,z],[x,y+2.37,z],.025,green);
    rod([x,y+2.37,-15.68],[x,y+2.37,-13.72],.029,green);
  }
  // Shaded gallery at the foot of the slope. The wash basin faces the plaza.
  const stone=0xaaa89c, dark=0x706f65;
  part(cube,stone,51.6,base,-8.09,23.2,-base,.09);
  part(cube,dark,51.6,base,-8.15,23.2,.29,.06);
  // Return the window wall to the back of B05, under the overhanging wing.
  const endX=40, endZ=-6.55, endDepth=3.1, endHeight=1.125-base;
  part(cube,stone,endX,base+endHeight/2,endZ,.2,endHeight,endDepth);
  part(cube,dark,endX-.108,base+.145,endZ,.026,.29,endDepth);
  part(cube,stone,endX-.12,.93,endZ,.06,.36,endDepth);
  block(endX,endZ,.2,endDepth,endHeight,base);
  part(cube,stone,48,.72,-9.79,16,.44,3.72);
  part(cube,dark,48,.39,-11.38,16,.24,.38);
  part(cube,0x9b9588,48,base+.006,-9.76,15.96,.04,3.45);
  for(let i=0;i<5;i++){
    const x=40.55+i*3.72, z=-11.29;
    part(tube,stone,x,(base+.52)/2,z,.37,.52-base,.37);
    part(tube,dark,x,base+.34,z,.39,.68,.39);
    part(cube,iron,x,base+2.21,z-.39,.21,.34,.15);
    part(cube,cream,x,base+2.18,z-.47,.14,.21,.03);
    block(x,z,.73,.73,2.95,base);
  }
  for(let i=0;i<4;i++){
    const x=42.41+i*3.72;
    part(cube,iron,x,base+1.53,-8.15,3.12,1.48,.13);
    for(const dx of [-.75,.75]){
      part(cube,0x506562,x+dx,base+1.53,-8.23,1.43,1.34,.05);
      for(let j=0;j<6;j++)part(cube,0x6b7973,x+dx,base+1.05+j*.19,-8.26,1.42,.03,.02);
    }
    part(cube,dark,x,base+.77,-8.22,3.23,.09,.32);
    part(cube,cream,x,.48,-9.74,1.12,.05,.19);
  }
  const sinkX=54.91;
  part(ball,0xeee9d8,sinkX,base+.77,-11.29,.34,.16,.45);
  part(ball,0xa7aca5,sinkX,base+.894,-11.29,.22,.06,.32);
  rod([sinkX,base,-11.29],[sinkX,base+.75,-11.29],.065,dark);
  rod([55.1,base+.87,-11.29],[55.1,base+1.13,-11.29],.025,iron);
  rod([55.1,base+1.13,-11.29],[54.94,base+1.13,-11.29],.025,iron);
  block(sinkX,-11.29,.64,.83,.93,base);

  // Lakeside rail, gravel and mixed planting.
  for(let i=0;i<=22;i++) {
    const x=64+2*i;
    part(tube,iron,x,.56,-16.3,.052,1.12,.052);
    if(i===22) break;
    for(let k=1;k<10;k++) part(tube,iron,x+k*.2,.57,-16.3,.017,.93,.017);
    for(let k=0;k<12;k++) part(ball,k%3?0xcac2ae:0x938d81,x+random()*2,.04,-16+random()*.82,.08+random()*.1,.07,.11);
  }
  for(const y of [.13,1.04]) rod([64,y,-16.3],[108,y,-16.3],.04,iron);
  block(86,-16.3,44,.11,1.1);
  function hedge(x:number,z:number,n:number,side=false) {
    for(let i=0;i<n;i++) {
      const t=(i-(n-1)/2)*.54;
      part(ball,i%3?0x598337:0x739348,x+(side?0:t),.36,z+(side?t:0),.48,.41+random()*.18,.45);
    }
    block(x,z,side ? .64:n*.54,side?n*.54:.64,.76);
  }
  hedge(99,-4.2,36); hedge(108.8,-7,10,true); hedge(108.8,-14.6,5,true);
  hedge(80,-3,14); hedge(72,-15,13);
  for(const [x,z] of [[108,-5],[104,-14.9],[93,-4.4],[84,-14.8],[78,-5],[66,-15],[95,-15]]) {
    part(tube,wood,x,1.7,z,.19,3.4,.19);
    for(let i=0;i<6;i++) part(ball,[0x407447,0x658e3e,0x749c4c][i%3],
      x+1.05*Math.cos(i*1.25),3.7+random()*1.5,z+Math.sin(i*1.25),1.65,1.55,1.6);
    block(x,z,.38,.38,3.4);
  }
  for(const [x,z] of [[109,-9.6],[99,-14],[90,-6],[80,-14],[67,-9]]) {
    part(tube,iron,x,1.52,z,.053,3.04,.053);
    part(tube,iron,x,.19,z,.115,.38,.115);
    part(globe,cream,x,3.24,z,.235,.25,.235);
    block(x,z,.18,.18,3);
  }
  function sunflower(x:number,z:number,h:number) {
    rod([x,0,z],[x,h,z],.03,green);
    for(const s of [-1,1]) part(ball,0x639537,x+s*.125,h*.48+s*.11,z,.17,.066,.044,s*.63);
    for(let i=0;i<16;i++) {
      const a=i*Math.PI/8;
      part(ball,i%2?0xffc633:0xefa212,x+.24*Math.cos(a),h+.24*Math.sin(a),z,.145,.065,.04,a);
    }
    part(tube,0x653e27,x,h,z,.18,.12,.18,0,new Vector3(0,0,1));
  }
  for(const [x,z] of [[98,-14],[81,-7],[106,-14]]) {
    sunflower(x,z,1.47); sunflower(x+.63,z+.16,1.05);
  }
  for(let i=0;i<8;i++) {
    const x=91+i, z=-6+.38*Math.sin(i), h=.44+random()*.95;
    part(ball,0xe8d6ac,x,0,z,1.16,.065,1.28);
    part(ball,0x45865b,x,h/2,z,.145,h/2,.14);
    for(const s of [-1,1]) {
      rod([x,h*.38,z],[x+s*.21,h*.46,z],.068,green);
      part(ball,green,x+s*.21,h*.59,z,.081,h*.2,.084);
      part(ball,0xeb7861,x+s*.21,h*.79,z,.063,.054,.063);
    }
    for(let j=0;j<6;j++) part(ball,0xbba37c,x+random()-.5,.07,z+.7+random()*.35,.1,.06,.085);
  }
  block(94.5,-6,7.6,1.18,.77);

  // Canopied two-seat swing faces the lake.
  for(const x of [100,102.4]) for(const s of [-1,1]) {
    rod([x,0,-6+s*.8],[x,2.18,-6],.045,iron);
    rod([x===100?100.23:102.17,2.14,-6],[x===100?100.23:102.17,.52,-6+s*.32],.018,iron);
  }
  rod([100,2.15,-6],[102.4,2.15,-6],.05,iron);
  for(let i=0;i<10;i++) part(cube,i%2?0x6e8976:cream,99.94+i*.28,2.25,-6,.28,.075,1.64);
  part(cube,iron,101.2,.47,-6,2.08,.08,.76);
  for(const x of [100.7,101.7]) {
    part(cube,0x546c64,x,.57,-6,.97,.12,.7);
    part(cube,0x617e74,x,.92,-5.68,.97,.68,.11);
  }
  block(101.2,-6,2.48,1.42,1.22);
  part(tube,green,105,.79,-7.6,.75,.075,.75);
  part(tube,iron,105,.4,-7.6,.09,.8,.09);
  part(tube,iron,105,.05,-7.6,.37,.09,.37);
  block(105,-7.6,1.32,1.32,.8);
  for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const x=105+1.2*dx,z=-7.6+1.2*dz;
    part(cube,green,x,.46,z,.55,.06,.55);
    part(cube,green,x+dx*.25,.81,z+dz*.25,dx ? .05:.54,.32,dz ? .05:.54);
    for(const a of [-1,1]) for(const b of [-1,1])
      rod([x+a*.25,0,z+b*.25],[x+a*.2,a*dx+b*dz>0 ? .9:.46,z+b*.2],.022,iron);
    block(x,z,.54,.54,.85);
  }

  // Ornamental bicycles have no vehicle spawns or ride prompts.
  for(const [x,z,paint] of [[84,-7,0xb8a4d6],[87,-8,0xf7f5e9]]) {
    for(const cx of [x-.55,x+.55]) {
      part(tire,paint,cx,.34,z,1,1,1);
      for(let i=0;i<12;i++) {
        const a=i*Math.PI/6;
        rod([cx,.34,z],[cx+.31*Math.cos(a),.34+.31*Math.sin(a),z],.006,paint);
      }
    }
    const rear:Point=[x-.55,.34,z], crank:Point=[x-.06,.28,z], saddle:Point=[x-.2,.86,z], head:Point=[x+.41,.81,z];
    for(const [a,b] of [[rear,crank],[rear,saddle],[crank,saddle],[crank,head],[head,[x+.55,.34,z] as Point],[head,[x+.35,1.05,z] as Point]])
      rod(a,b,.027,paint);
    rod([x+.35,1.05,z-.23],[x+.35,1.05,z+.23],.022,paint);
    part(ball,wood,x-.2,.89,z,.16,.045,.095);
    for(const h of [.75,.87,.99]) part(tube,paint,x+.61,h,z,.2,.018,.17);
    for(let i=0;i<8;i++) {
      const bx=x+.61+.18*Math.cos(i*Math.PI/4), bz=z+.15*Math.sin(i*Math.PI/4);
      rod([bx,.75,bz],[bx,1,bz],.011,paint);
      part(ball,i%2?0xe998a9:cream,bx,1.02,bz,.063,.066,.064);
    }
    block(x,z,1.73,.42,1);
  }
  for(const [geometry,instances] of batches) {
    const material = new MeshStandardMaterial(geometry === globe ? { emissive: 0xffe6a8, emissiveIntensity: .8 } : {});
    const mesh=new InstancedMesh(geometry,material,instances.length);
    instances.forEach(([matrix,color],i)=>{
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,new Color(color));
    });
    mesh.receiveShadow=true;
    mesh.castShadow=geometry!==globe;
    root.add(mesh);
  }
  scene.add(tracker.object(root));
}

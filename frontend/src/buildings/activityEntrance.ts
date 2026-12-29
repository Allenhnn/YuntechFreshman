import { mergeStatic } from '../core/staticMerge';
import { type BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, RepeatWrapping, SRGBColorSpace, TextureLoader, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { LooseVehicle } from '../bikes/bikeSystem';
import type { ResourceTracker } from '../core/resources';
import { mulberry32 } from '../core/math';

/**
 * Flat paving made of the rectangles [x0, z0, x1, z1] (group-local), textured as if it were one w × d sheet centred on
 * (cx, cz). One big sheet used to run on under the building, where it cut straight through the basement rooms
 * (使用者 2026-12-17 穿模), and under the aprons, where the two flickered.
 */
function pavingSheet(rects: readonly (readonly [number, number, number, number])[], cx: number, cz: number, w: number, d: number): BufferGeometry {
  return mergeGeometries(rects.map(([x0, z0, x1, z1]) => {
    const g = new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2 - cx, 0, (z0 + z1) / 2 - cz);
    const p = g.getAttribute('position'), uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, 0.5 - p.getZ(i) / d);
    return g;
  }))!;
}

/** Where the entrance's own frame lies in the world. */
const AT = { x: 128.18, z: 168.83, yaw: Math.atan2(-6.28, -35.17) };

/** The five bikes left in front of the entrance (使用者 2026-12-29：變成可以騎的): x, z and turn in the entrance's frame. */
export function activityBikes(): LooseVehicle[] {
  const c = Math.cos(AT.yaw), s = Math.sin(AT.yaw);
  return ([[2.42, 26.45, 0.75], [7, 30.5, 0.22], [9.3, 30.1, -0.15], [27, 30, 0.32], [33.58, 26.45, Math.PI - 0.75]] as const).map(([x, z, turn]) => {
    const fx = Math.cos(turn), fz = -Math.sin(turn); // which way the handlebars point
    return { x: AT.x + x * c + z * s, z: AT.z - x * s + z * c, y: 0.085, yaw: Math.atan2(fx * c + fz * s, -fx * s + fz * c), kind: 'bike' };
  });
}

/** Sign, brickwork and planting on the north approach. Local +Z faces the plaza. */
export function addActivityEntrance(scene: Scene, tracker: ResourceTracker) {
  const root = new Group();
  root.name = 'Student Activity Center north entrance';
  root.position.set(AT.x, 0, AT.z);
  root.rotation.y = AT.yaw;
  const random = mulberry32(296668597);
  const banner = new TextureLoader().load(new URL('./activity-entrance-sign.webp', import.meta.url).href);
  banner.colorSpace = SRGBColorSpace;
  const sign = new Mesh(new PlaneGeometry(27.4, 1.2), new MeshStandardMaterial({ map: banner, roughness: 1 }));
  sign.position.set(17.8, 9.475, 28.815);
  root.add(sign);

  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#725c50';
  ctx.fillRect(0, 0, 512, 256);
  for (let row = 0; row < 8; row++) {
    for (let col = -1; col < 8; col++) {
      ctx.fillStyle = ['#ad7361','#a96e5e','#b87c68','#a46d59'][Math.floor(random()*4)]!;
      ctx.fillRect(col*64 + (row%2)*32, row*32, 62, 30);
    }
  }
  const paving = new CanvasTexture(canvas);
  paving.colorSpace = SRGBColorSpace;
  paving.wrapS = paving.wrapT = RepeatWrapping;
  paving.repeat.set(21, 37);
  const plaza = new Mesh(pavingSheet([[.1, 20.5, 34, 25.6], [34, 19, 35.5, 25.6], [3.75, 25.6, 32.25, 38.5], [.1, 38.5, 35.5, 48]], 17.8, 24, 35.4, 48), new MeshStandardMaterial({ map: paving, roughness: 1 }));
  plaza.position.set(17.8, .079, 24);
  plaza.receiveShadow = true;
  root.add(plaza); // the strip at x 34–35.5 also covers B1's A1 男廁, whose ceiling is kept below street level for it

  // Square paving distinguishes the recessed side entry from the brick plaza.
  const grid = document.createElement('canvas'); grid.width=grid.height=64;
  const grout=grid.getContext('2d')!;
  grout.fillStyle='#81796b'; grout.fillRect(0,0,64,64);
  grout.fillStyle='#aaa194'; grout.fillRect(1,1,62,62);
  const tiles=new CanvasTexture(grid);tiles.colorSpace=SRGBColorSpace;
  tiles.wrapS=tiles.wrapT=RepeatWrapping;tiles.repeat.set(32,33);
  const apron=new Mesh(pavingSheet([[-2,25.6,3.75,38.5],[-6,28,-2,38.5],[-8.65,30.1,-6,38.5]],-2.45,32.05,12.4,12.9),new MeshStandardMaterial({map:tiles,roughness:1}));
  apron.position.set(-2.45,.085,32.05);root.add(apron);
  const rightProps = new Group();
  rightProps.position.x=36; rightProps.scale.x=-1;
  root.add(rightProps);
  // Mirrored on the right; there the poster corner's own strip (activityCorner.ts) carries on from x −6.08.
  const rightApron=apron.clone();rightApron.geometry=pavingSheet([[-3,25.6,3.75,38.5],[-6.08,28,-3,38.5]],-2.45,32.05,12.4,12.9);rightProps.add(rightApron);
  const drum=new CylinderGeometry(.31,.30,.95,16), lid=new CylinderGeometry(.325,.325,.055,16);
  const blue=new MeshStandardMaterial({color:0x304e86}), rimBlue=new MeshStandardMaterial({color:0x283e66});
  for(const z of [23.55,24.25]) for(const x of [1.68,2.37,3.06]) {
    const bin=new Mesh(drum,blue),cap=new Mesh(lid,rimBlue);
    bin.position.set(x,.565,z);cap.position.set(x,1.05,z);root.add(bin,cap);rightProps.add(bin.clone(),cap.clone());
  }
  const welcome=document.createElement('canvas');welcome.width=256;welcome.height=384;
  const art=welcome.getContext('2d')!;
  art.fillStyle='#cfe2e1';art.fillRect(0,0,256,384);
  art.fillStyle='#696292';art.font='bold 43px sans-serif';art.textAlign='center';art.fillText('YunTech',128,62);
  for(const [x,y,color] of [[68,220,'#d5a579'],[135,244,'#9cc68b'],[199,207,'#ad95bc']] as const){
    art.fillStyle=color;art.beginPath();art.ellipse(x,y,37,52,0,0,Math.PI*2);art.fill();
    art.fillStyle='#50485b';for(const eye of [-11,11]){art.beginPath();art.arc(x+eye,y-6,3,0,Math.PI*2);art.fill();}
  }
  art.fillStyle='#665f89';art.fillRect(0,330,256,54);art.fillStyle='white';art.font='bold 25px sans-serif';
  art.fillText('新生領航營',128,365);
  const print=new CanvasTexture(welcome);print.colorSpace=SRGBColorSpace;
  const poster=new Mesh(new CylinderGeometry(1,1,4.35,12,1,true,.16,.86),
    new MeshStandardMaterial({map:print,roughness:.95,side:DoubleSide}));
  poster.scale.set(4.66,1,1.66);poster.position.set(-6.08,3.75,28.5);root.add(poster);

  const rightPoster=poster.clone();
  const printGeometry=poster.geometry.clone(), uv=printGeometry.getAttribute('uv');
  for(let i=0;i<uv.count;i++) uv.setX(i,1-uv.getX(i));
  rightPoster.geometry=printGeometry;rightProps.add(rightPoster);

  // Clusters of narrow, pointed cordyline leaves above the clipped green hedge.
  const leaf = new PlaneGeometry(1,1,1,2);
  const pos = leaf.attributes.position!;
  for (let i=0;i<pos.count;i++) {
    const y=pos.getY(i);
    pos.setX(i,pos.getX(i)*(y===0 ? 1 : .06));
    pos.setZ(i,y*y*.65);
  }
  leaf.computeVertexNormals();
  const plants = new InstancedMesh(leaf,new MeshStandardMaterial({side:DoubleSide,roughness:.9}),2*40*9);
  const transform = new Object3D(), tint = new Color();
  let index=0;
  for (const start of [2,24.5]) {
    for(let plant=0; plant<40; plant++) {
      const x=(start===2?4.15:start)+(plant%20)*.37, z=27.5+Math.floor(plant/20)*.5;
      for(let k=0;k<9;k++) {
        const yaw=random()*Math.PI*2, spread=.25+random()*.18;
        transform.position.set(x+Math.sin(yaw)*spread,1.78+random()*.4,z+Math.cos(yaw)*spread);
        transform.rotation.set(.4+random()*.55,yaw,0,'YXZ');
        transform.scale.set(.19+random()*.1,.85+random()*.4,1);
        transform.updateMatrix();
        plants.setMatrixAt(index,transform.matrix);
        plants.setColorAt(index++,tint.set(['#632839','#873747','#59303b','#9c4e56'][Math.floor(random()*4)]!));
      }
    }
  }
  root.add(plants);

  scene.add(tracker.object(root));
  mergeStatic(root, tracker);
}

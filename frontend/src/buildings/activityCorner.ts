import { mergeStatic } from '../core/staticMerge';
import { BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, type Scene } from 'three';
import { mulberry32 } from '../core/math';
import type { ResourceTracker } from '../core/resources';

/** Rounded west wing seen on the right when approaching the north entrance. */
export function addActivityCorner(scene: Scene, tracker: ResourceTracker) {
  const wing = new Group();
  wing.name = 'Student centre poster corner';
  // Anchor the fixtures on the street face in the activity-centre plan frame.
  wing.position.set(128.18,0,168.83);
  wing.rotation.y=Math.atan2(-6.28,-35.17);
  wing.translateX(42.08);
  wing.translateZ(30.05);
  const mat = (color: number) => new MeshStandardMaterial({ color, roughness: .94 });
  const cement = mat(0x88867d), casing = mat(0xc2bcb0), vent = mat(0x585954);
  const cube = new BoxGeometry();
  const box = (x:number,y:number,z:number,w:number,h:number,d:number, material:MeshStandardMaterial) => {
    const piece = new Mesh(cube, material);
    piece.position.set(x,y,z); piece.scale.set(w,h,d); wing.add(piece);
  };
  const width=13.2;
  // The occupied floors start above plaza grade. Wrap the exposed plinth
  // around the setback below them; the building supplies the walls and roof.
  box(width/2,.56,0,width,1.12,.18,cement);
  box(width-.09,.56,-.53,.18,1.12,1.06,cement);
  // The condenser boxes cast real side shadows when seen along the wall.
  const fan = new CylinderGeometry(.26,.26,.04,16);
  for (const x of [.72,7.2,11.7]) {
    box(x,7.85,.30,1.05,.68,.5,casing);
    const grille=new Mesh(fan,vent);
    grille.rotation.x=Math.PI/2; grille.position.set(x-.12,7.85,.56); wing.add(grille);
    for (let row=-2;row<=2;row++) box(x-.12,7.85+row*.078,.59,.40,.018,.018,casing);
    for (const offset of [-.38,.38]) box(x+offset,7.46,.27,.08,.1,.44,vent);
  }
  // Grey interlocking paving continues from the edge of the brick forecourt.
  const canvas=document.createElement('canvas'); canvas.width=256; canvas.height=128;
  const ctx=canvas.getContext('2d')!, random=mulberry32(597);
  ctx.fillStyle='#66645c'; ctx.fillRect(0,0,256,128);
  for(let row=0;row<4;row++) for(let col=-1;col<4;col++) {
    const x=col*64+(row%2)*32,y=row*32, tone=Math.floor(117+random()*20);
    ctx.fillStyle='rgb('+tone+','+(tone-1)+','+(tone-8)+')';
    ctx.beginPath(); ctx.moveTo(x+2,y+1); ctx.lineTo(x+62,y+1); ctx.lineTo(x+62,y+10);
    ctx.lineTo(x+66,y+13); ctx.lineTo(x+66,y+20); ctx.lineTo(x+62,y+23); ctx.lineTo(x+62,y+31);
    ctx.lineTo(x+2,y+31);ctx.lineTo(x+2,y+23);ctx.lineTo(x+6,y+20);ctx.lineTo(x+6,y+13);ctx.lineTo(x+2,y+10);ctx.fill();
  }
  const paving=new CanvasTexture(canvas); paving.colorSpace=SRGBColorSpace;
  paving.wrapS=paving.wrapT=RepeatWrapping; paving.repeat.set(21,12);
  // Extend the corner strip around the arc until it meets the brick forecourt.
  const pavingGeo=new PlaneGeometry(width,7.5);
  const apron=new Mesh(pavingGeo, new MeshStandardMaterial({map:paving,roughness:1}));
  apron.rotation.x=-Math.PI/2; apron.position.set(width/2,.085,3.85); apron.receiveShadow=true;
  wing.add(apron); scene.add(tracker.object(wing));
  mergeStatic(wing, tracker);
}

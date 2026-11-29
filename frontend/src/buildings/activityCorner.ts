import { BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, type Scene } from 'three';
import { mulberry32 } from '../core/math';
import type { ResourceTracker } from '../core/resources';

/** Rounded west wing seen on the right when approaching the north entrance. */
export function addActivityCorner(scene: Scene, tracker: ResourceTracker) {
  const wing = new Group();
  wing.name = 'Student centre poster corner';
  wing.position.set(81.47, 0, 146.66);
  wing.rotation.y = Math.atan2(-7.52, -44.13);
  const mat = (color: number) => new MeshStandardMaterial({ color, roughness: .94 });
  const cement = mat(0x88867d), casing = mat(0xc2bcb0), vent = mat(0x585954);
  const cube = new BoxGeometry();
  const box = (x:number,y:number,z:number,w:number,h:number,d:number, material:MeshStandardMaterial) => {
    const piece = new Mesh(cube, material);
    piece.position.set(x,y,z); piece.scale.set(w,h,d); wing.add(piece);
  };
  // The shared entrance geometry supplies the curved return up to this straight wing.
  const height=11.42, wall=mat(0xa9a9a3), glass=mat(0x344650), trim=mat(0x787c79);
  const width=13.2, bayStart=5.2, bayEnd=12.95, bayHeight=5.2;
  box(width/2,height/2,.15,width,height,.2,wall);
  box((bayStart+bayEnd)/2,bayHeight/2,.64,bayEnd-bayStart,bayHeight,.82,wall);
  box((bayStart+bayEnd)/2,bayHeight,.64,bayEnd-bayStart+.16,.18,.94,cement);
  for(const x of [2.15,6.55,10.95]) for(const y of [2,5.8,8.95]) {
    const depth=x>5 && y<3 ? 1.07 : .27;
    box(x,y,depth,3.58,1.24,.08,trim);
    box(x,y,depth+.055,3.42,1.07,.04,glass);
    box(x,y,depth+.09,.07,1.10,.045,trim);
    if(y<3) for(let j=-3;j<=3;j++) box(x+j*.43,y,depth+.12,.045,1.08,.04,casing);
  }
  for(const x of [bayStart,bayEnd]) box(x,bayHeight/2,.64,.14,bayHeight,.82,cement);
  box((bayStart+bayEnd)/2,bayHeight,.64,bayEnd-bayStart+.16,.18,.94,cement);
  for(const x of [bayStart,bayStart+2.6,bayStart+5.2,bayEnd]) box(x,bayHeight+.32,1.04,.045,.65,.045,vent);
  for(const y of [bayHeight+.32,bayHeight+.62]) box((bayStart+bayEnd)/2,y,1.04,bayEnd-bayStart,.045,.045,vent);
  box(width/2,height-.045,.13,width,.13,.26,cement);
  box(width-.08,height/2,.12,.16,height,.28,cement);
  // The condenser boxes cast real side shadows when seen along the wall.
  const fan = new CylinderGeometry(.26,.26,.04,16);
  for (const x of [.72,7.2,11.7]) {
    box(x,8.49,.49,1.05,.68,.5,casing);
    const grille=new Mesh(fan,vent);
    grille.rotation.x=Math.PI/2; grille.position.set(x-.12,8.49,.755); wing.add(grille);
    for (let row=-2;row<=2;row++) box(x-.12,8.49+row*.078,.784,.40,.018,.018,casing);
    for (const offset of [-.38,.38]) box(x+offset,8.10,.44,.08,.1,.44,vent);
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
}

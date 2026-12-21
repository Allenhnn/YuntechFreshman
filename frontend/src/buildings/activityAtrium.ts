import { addStreetFronts } from './activityStreetFronts';
import { drawRich } from '../ui/icons';
import { mergeStatic } from '../core/staticMerge';
import { paintBasementWall } from './basementFinishes';
import { flight as forecourt, forecourtStairs } from './forecourtStairs';
import { addHallGlazing } from './hallGlazing';
import { addA5Hall } from './a5Hall';
import { studioBays, potteryShift } from './potteryLayout';
import { addPotteryClub } from './potteryClub';
import { addBasementClubCorner } from './basementClubCorner';
import { addMusicClub } from './musicClub';
import { addSelfServicePostOffice } from './selfServicePostOffice';
import { addCooperativeShop } from './cooperativeShop';
import { addHealthCenter } from './healthCenter';
import { addCounselingCorner } from './counselingCorner';
import { addGA107Frontage } from './ga107Frontage';
import { addA12Gallery } from './activityA12Gallery';
import { lakeStair, lakeStairEdge, lakeWing } from '../campus/activityComplex';
import { cooperativeEntrance as coop, cooperativeStorefront as shop } from './cooperativeEntrance';
import { hallGlazing, lakesideEntrances as lakeDoors } from './lakesideEntrances';
import { bookshopExit } from './bookshopExit';
import { stairClosures } from './stairClosures';
import { bookshopFlight, oppositeX, rear, turn, nose, axisZ, radius, stairLevels } from './bookshopStair';
import { CylinderGeometry, ExtrudeGeometry, DoubleSide, BoxGeometry, CanvasTexture, Color, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, Shape, ShapeGeometry, RepeatWrapping, SRGBColorSpace, Vector3, type Scene } from 'three';
import type { ResourceTracker } from '../core/resources';

/** The interior references use plan-right towards room 107 (local +X)
 * and plan-up away from the north stair (local -Z). */
export function addActivityAtrium(scene: Scene, tracker: ResourceTracker, pavingEdge: readonly [number,number][]) {
  const root = new Group();
  root.position.set(128.18,0,168.83);
  root.rotation.y = Math.atan2(-6.28,-35.17);
  const texture = (w:number,h:number,paint:(ctx:CanvasRenderingContext2D)=>void) => {
    const c=document.createElement('canvas'); c.width=w; c.height=h;
    paint(c.getContext('2d')!);
    const map=new CanvasTexture(c); map.colorSpace=SRGBColorSpace;
    return map;
  };
  const tile=texture(256,256,c=>{
    c.fillStyle='#716f67'; c.fillRect(0,0,256,256);
    for(let y=0;y<8;y++) for(let x=0;x<8;x++) {
      const accent=(x<2 && y<2) || (x===5 && y===5);
      c.fillStyle=accent?'#948679':['#928e83','#908c82','#8e8a80'][(x+y*3)%3]!;
      c.fillRect(x*32+1,y*32+1,31,31);
    }
  });
  tile.wrapS=tile.wrapT=RepeatWrapping; tile.repeat.set(12,10);
  // Match the platform outline around the storage recess. ShapeGeometry
  // uses metres for UVs, so normalize against the original tile repeat.
  const platform=new Shape();
  // Both cutouts now meet the edge of the slab at the tower walls.
  const [left,right]=forecourtStairs;
  const {near,far,guardEnd}=forecourt;
  platform.moveTo(-1.3,0).lineTo(0,0).lineTo(0,.55).lineTo(37.3,.55).lineTo(37.3,-25.4)
    .lineTo(34.75,-25.4).lineTo(34.75,-22.5).lineTo(right.end,-22.5)
    .lineTo(right.end,-near).lineTo(right.start,-near).lineTo(right.start,-far).lineTo(right.end,-far)
    .lineTo(right.end,-27.89).lineTo(left.end,-27.89).lineTo(left.end,-far).lineTo(left.start,-far)
    .lineTo(left.start,-near).lineTo(left.end,-near).lineTo(left.end,-22.5)
    .lineTo(1.25,-22.5).lineTo(1.25,-25.4).lineTo(-1.3,-25.4).closePath();
  const surface=new ShapeGeometry(platform);
  const uv=surface.getAttribute('uv');
  for(let i=0;i<uv.count;i++) uv.setXY(i,(uv.getX(i)-1.8)/30.7,(uv.getY(i)+27.89)/28.44);
  const floor=new Mesh(surface,new MeshStandardMaterial({map:tile,roughness:.88,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}));
  floor.position.y=1.145; floor.rotation.x=-Math.PI/2; floor.receiveShadow=true; root.add(floor);

  const turnDeck=new Shape();
  turnDeck.moveTo(lakeStair.leftX,lakeStair.turnZ);
  for(let i=0;i<=lakeStair.segments;i++) {
    const edge=lakeStairEdge(i);
    turnDeck.lineTo(edge.x,edge.z);
  }
  turnDeck.lineTo(lakeStair.rightX,lakeStair.turnZ).closePath();
  const deckTile=tile.clone(); deckTile.repeat.set(.84,.84);
  const deck=new Mesh(new ShapeGeometry(turnDeck),new MeshStandardMaterial({map:deckTile,roughness:.92}));
  deck.rotation.x=-Math.PI/2; deck.position.y=lakeStair.turnY+.005;
  deck.receiveShadow=true; root.add(deck);

  const shadeMap=texture(128,8,c=>{
    const shade=c.createLinearGradient(0,0,128,0);
    shade.addColorStop(0,'rgba(42,35,30,.57)');
    shade.addColorStop(.58,'rgba(42,35,30,.49)');
    shade.addColorStop(1,'rgba(42,35,30,0)');
    c.fillStyle=shade;c.fillRect(0,0,128,8);
  });
  const shade=new Mesh(new PlaneGeometry(10.5,16.8),new MeshStandardMaterial({
    map:shadeMap,transparent:true,depthWrite:false,roughness:1
  }));
  shade.position.set(5.5,1.151,11.5);shade.rotation.x=-Math.PI/2;root.add(shade);

  const members:{p:Vector3; q:Vector3; w:number; h:number; color:number}[]=[];
  const member=(a:number[],b:number[],w:number,h:number,color:number)=>{
    members.push({p:new Vector3().fromArray(a),q:new Vector3().fromArray(b),w,h,color});
  };
  for(const {start,foot,end,bottom} of forecourtStairs){
    const z=near+.11, grip=0x739c83;
    member([start,forecourt.top+.9,z],[foot,bottom+.9,z],.06,.06,grip);
    member([foot,bottom+.9,z],[end,bottom+.9,z],.06,.06,grip);
    for(const [x,y] of [[start,forecourt.top],[foot,bottom]])
      member([x,y,z],[x,y+.9,z],.055,.055,grip);
  }
  const beam=0x67625b;
  // Deep portal trusses repeat along the ridge. From the north stair the
  // triangular profiles overlap in perspective above the hall-side gallery.
  for(const x of [5.65,12.4,19.1,25.8,32.5]) {
    member([x,9.34,3],[x,9.34,20],.46,.56,beam);
    for(const eave of [3,20]) {
      member([x,10.52,eave],[x,13.24,11.5],.38,.46,beam);
      member([x,9.38,eave],[x,13.16,11.5],.27,.34,beam);
    }
  }
  for(const z of [3,20]) {
    member([.2,9.26,z],[35.5,9.26,z],.42,.52,beam);
  }
  for(const z of [5,19]) {
    member([30,1.125,z],[30,6.8,z],.63,.63,0xb2aba0);
    member([30,6.78,z],[31.7,6.78,z],.38,.08,0xffeac8);
  }
  // Bookshop frontage along the left-hand gallery. Keep a clear aisle on
  // the well side of the counter, copier and glass display case.
  const block=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>
    member([x,y,z],[x,y+h,z],w,d,color);
  // The lower plaza follows the pond-facing setbacks of the two building wings.
  const courtOutline=[[-32,-17.5],...pavingEdge.slice().reverse(),[56,-17.5],[56,-8],[40,-8],[40,0],[36,0],
    [36,2],[0,2],[0,-5],[-5,-5],[-5,-10],[-16,-10],[-16,-15],[-32,-15]] as const;
  const courtShape=new Shape();
  courtOutline.forEach(([x,z],i)=>{if(i===0) courtShape.moveTo(x,-z);else courtShape.lineTo(x,-z);});
  courtShape.closePath();
  const pavingTexture=(pale:boolean)=>{
    const map=texture(512,256,c=>{
      c.fillStyle=pale?'#938b7b':'#967c69';c.fillRect(0,0,512,256);
      const colors=pale?['#c8bfb0','#c7c0af','#b9b5a5','#c49d8a','#d1c7b7']:
        ['#bc8979','#c38f7e','#bc8976','#b78c79','#c59684'];
      for(let row=0;row<8;row++)for(let col=-1;col<16;col++){
        const x=col*32+(row%2)*16, y=row*32;
        c.fillStyle=colors[Math.abs(col*11+row*7+col*row)%colors.length]!;
        c.beginPath();c.moveTo(x+2,y+1);c.lineTo(x+31,y+1);
        c.lineTo(x+31,y+11);c.lineTo(x+34,y+14);c.lineTo(x+34,y+20);
        c.lineTo(x+31,y+23);c.lineTo(x+31,y+31);c.lineTo(x+2,y+31);
        c.lineTo(x+2,y+22);c.lineTo(x+5,y+19);c.lineTo(x+5,y+15);
        c.lineTo(x+2,y+12);c.closePath();c.fill();
      }
      for(let i=0;i<6500;i++){
        c.fillStyle=i%3?'rgba(89,64,42,.085)':'rgba(255,244,211,.15)';
        c.fillRect((i*89+i%17*31)%512,(i*43+i%23*13)%256,1.5,1.5);
      }
    });
    map.wrapS=map.wrapT=RepeatWrapping;map.repeat.set(.30,.60);map.anisotropy=4;
    return map;
  };
  const layPavers=(outline:Shape,pale:boolean,lift:number)=>{
    const mesh=new Mesh(new ShapeGeometry(outline),new MeshStandardMaterial({map:pavingTexture(pale),roughness:.96}));
    mesh.rotation.x=-Math.PI/2;mesh.position.y=stairLevels[0]+lift;mesh.receiveShadow=true;root.add(mesh);
  };
  layPavers(courtShape,false,.092);
  for(const [left,right] of [[5,15.4],[20,30.5]]){
    const patio=new Shape();
    patio.moveTo(left,0).lineTo(right,0).lineTo(right,5.8).lineTo(right-.8,6.6)
      .lineTo(left+.8,6.6).lineTo(left,5.8).closePath();
    layPavers(patio,true,.099);
  }
  for(const [left,right] of [[1.25,6.75],[7.25,12.75],[21.25,26.75],[27.25,33.75],[34.25,37]]){
    const mid=(left+right)/2,width=right-left;
    block(mid,-2.39,1.84,width,.53,.17,0xa79d90);
    block(mid,-1.86,1.84,width,1.99,.09,0x576667);
    for(let j=0;j<=4;j++) block(left+j*width/4,-1.86,1.77,.055,2,.06,0x423f39);
    block(mid,-.41,1.77,width,.06,.08,0x423f39);
    block(mid,.13,1.84,width,.99,.17,0xa79d90);
  }
  for(const x of [5,11,17,24,31]) block(x,1.02,1.22,.58,.055,.33,0xffe8c3);
  for(let x=-17;x<=-2;x+=.28) block(x,1.26,18.89,.09,2.14,.09,0x97754f);
  block(-9.5,3.36,18.76,15.2,.07,.20,0xffe2ae);
  block(-4,1.13,18.45,2.8,.92,.78,0xbfa982);
  block(-4,2.05,18.45,2.94,.06,.84,0xe6d7b7);
  block(-4.65,2.11,18.54,.48,.32,.09,0x464c4c);
  block(-9,1.13,18.45,2.4,.81,.78,0xcecfc4);
  block(-9,1.94,18.45,2.2,.09,.66,0x525554);
  block(-9,2.03,18.67,2.12,.19,.21,0xe3dfcb);
  for(const h of [1.21,1.72,2.23]) block(-14,h,18.45,2.4,.05,.76,0xb8bbb2);
  for(const x of [-15.15,-12.85]) for(const z of [18.09,18.8])
    block(x,1.13,z,.05,1.52,.05,0x757d77);
  for(const h of [1.26,1.77,2.28]) for(let i=0;i<6;i++)
    block(-14.96+i*.31,h,18.4,.17,.25,.23,[0xa77652,0x748b86,0xd5bc79][i%3]!);
  const eaves=10.8, rise=1.85, halfSpan=2.8, ridgeZ=12.8;
  const roofGlass=new MeshStandardMaterial({
    color:0xd2e0de,emissive:0x343e40,transparent:true,opacity:.82,roughness:.65,side:DoubleSide
  });
  for(const side of [-1,1]){
    const roof=new Mesh(new PlaneGeometry(26,Math.hypot(halfSpan,rise)),roofGlass);
    roof.rotation.x=-Math.PI/2+side*Math.atan2(rise,halfSpan);
    roof.position.set(-13,eaves+rise/2,ridgeZ+side*halfSpan/2);root.add(roof);
    for(const fraction of [.5,1]){
      block(-13,eaves+rise*(1-fraction),ridgeZ+side*halfSpan*fraction,26,.08,.08,0x6c706b);
    }
  }
  for(let x=-26;x<=0;x+=1){
    const truss=(x+26)%4===0;
    const width=truss ? .18 : .055;
    for(const z of [10,15.6])
      member([x,eaves,z],[x,eaves+rise,ridgeZ],width,width,truss?0xb5ad9f:0x676e6b);
    if(truss) member([x,eaves,10],[x,eaves,15.6],.18,.24,0xb5ad9f);
  }
  for(const z of [10,15.6]) block(-13,10.68,z,26,.16,.18,0xa9a69b);
  // The upper classroom facade sits behind the galleries. Narrow roof shoulders
  // carry daylight across the two aisles to the existing glazed ridge.
  for(const [inner,outer] of [[10,7],[15.6,19]]){
    const cover=new Mesh(new PlaneGeometry(26,Math.abs(outer-inner)),roofGlass);
    cover.rotation.x=-Math.PI/2;cover.position.set(-13,eaves,(inner+outer)/2);root.add(cover);
    for(let x=-26;x<=0;x+=1) member([x,eaves,inner],[x,eaves,outer],.07,.07,0x6c706b);
  }
  // Keep the upper bookstore wall visible from 1F when the third floor is culled.
  // The inward lip overlaps the glass shoulder at z=19.
  block(-13,7.17,19.08,26,eaves-7.17+.12,.16,0xb9b5aa);
  block(-13,eaves-.08,19,26,.18,.26,0xa9a69b);
  for(const y of [3.6,7.2]){
    block(-13,y,6.96,26,1.20,.15,0xb9b5aa);
    block(-13,y+2.59,6.96,26,1.01,.15,0xb9b5aa);
    for(let x=-25;x<0;x+=2){
      block(x,y+1.2,6.96,1.94,1.39,.08,0x526268);
      block(x,y+1.2,7.015,.055,1.39,.045,0x383e40);
      block(x-.97,y+1.2,6.99,.10,1.39,.14,0xaaa79e);
    }
  }
  // Sealed glazing on the existing solid classroom wall. The panes nearest
  // Hi-Life reach the floor; the far group starts at a masonry sill.
  for(let i=0;i<8;i++){
    const fullHeight=i>=4;
    const x=-23.65+i*1.38+(fullHeight ? .72 : 0);
    const sill=fullHeight ? .055 : .65, frame=0x353a39;
    for(const [bottom,top] of [[sill,1.84],[1.98,2.37]]){
      block(x,1.125+bottom,6.803,1.34,top-bottom,.056,frame);
      block(x,1.125+bottom+.04,6.842,1.24,top-bottom-.08,.022,i<4?0x84918e:0x626f70);
    }
  }
  for(const x of [-12.12,-11.73]){
    const tank=new Mesh(new CylinderGeometry(.104,.108,.43,12),new MeshStandardMaterial({color:0xb53930,roughness:.47}));
    tank.position.set(x,1.72,6.94);root.add(tank);
    block(x,1.94,6.94,.07,.08,.07,0x574f42);
    block(x+.025,2.02,6.94,.14,.032,.045,0x9c3932);
    block(x,1.69,7.044,.11,.16,.016,0xf0dcaf);
    member([x+.07,1.98,6.98],[x+.14,1.62,6.98],.026,.026,0x393d3c);
  }
  // Restroom lobby: open side leaves, cream double service door on the return wall.
  const floorY=1.125;
  for(const x of [-28.2,-23.2]){
    block(x-.48,floorY,3.46,.065,2.07,1.02,0x655044);
    for(const h of [.55,1.10,1.65])
      block(x-.44,floorY+h,3.46,.014,.32,.77,0xc0c2ac);
  }
  for(const [x0,x1] of [[-29,-28.75],[-27.65,-25.96],[-24.74,-23.75],[-22.65,-22.2]]){
    block((x0+x1)/2,floorY,4.12,x1-x0,1.16,.036,0x999c91);
    block((x0+x1)/2,floorY+1.16,4.12,x1-x0,.065,.042,0x767d76);
  }
  // Each cubicle has a basin and a toilet set back from the entry.
  for(const x of [-28,-25.6,-23.25]){
    block(x,floorY,1.47,.39,.36,.52,0xb9c1bd);
    block(x,floorY+.37,1.65,.48,.09,.62,0xe1e4d9);
    block(x,floorY+.41,1.28,.45,.38,.16,0xd1d8ce);
    block(x+.69,floorY+.76,2.18,.42,.15,.48,0xd9dcd3);
    block(x+.80,floorY+.91,2.18,.04,.12,.045,0x777f79);
  }
  for(const z of [4.41,5.06]){
    block(-22.23,floorY,z,.06,2.12,.64,0xd2cfbe);
    block(-22.273,floorY+1.02,z+(z<4.5 ? .25 : -.25),.046,.04,.08,0x545a56);
  }
  block(-22.48,floorY,6.03,.5,1.43,.5,0x5c6161);
  block(-22.74,floorY+.92,6.03,.03,.32,.36,0x353b3d);
  block(-22.76,floorY+1.15,6.03,.018,.105,.21,0xa5d3cf);
  block(-22.76,floorY+.94,6.03,.04,.07,.075,0xb55a50);
  block(-22.75,floorY+.74,6.03,.11,.045,.32,0x979e9c);
  block(-22.35,floorY,6.52,.30,2.47,.32,0xc0beb2);
  for(const z of [5.49,5.69]){
    const tank=new Mesh(new CylinderGeometry(.078,.082,.34,12),new MeshStandardMaterial({color:0xb43830}));
    tank.position.set(-22.32,floorY+.78,z);root.add(tank);
    block(-22.32,floorY+.96,z,.06,.055,.10,0x514d43);
    block(-22.40,floorY+.73,z,.015,.12,.09,0xe6dbb6);
  }
  const speaker=new Mesh(new CylinderGeometry(.135,.135,.045,24),new MeshStandardMaterial({color:0x747a76}));
  speaker.rotation.z=Math.PI/2;speaker.position.set(-22.52,floorY+1.98,6.52);root.add(speaker);
  for(let i=-2;i<=2;i++) block(-22.55,floorY+1.98+i*.034,6.52,.012,.011,.18-Math.abs(i)*.022,0x424745);
  // Waist-high wall finish, casework and lit lintel in the bookstore exit passage.
  for(const x of [-28.975,-23.14]){
    block(x,1.13,24.5,.05,1.04,10.96,0xa09e93);
    block(x,2.17,24.5,.055,.045,10.96,0x786f65);
  }
  block(-23.18,2.20,27.0,.07,.97,2.75,0x987e60);
  block(-28.955,2.38,27.85,.09,.76,1.26,0x9a815f);
  const exit=bookshopExit, frame=0x2e3030;
  const glass=new MeshStandardMaterial({color:0x728282,transparent:true,opacity:.5,roughness:.28,side:DoubleSide});
  const fixedPane=(x:number,y:number,w:number,h:number)=>{
    const mesh=new Mesh(new PlaneGeometry(w,h),glass);
    mesh.position.set(x,floorY+y,exit.z+.08);root.add(mesh);
  };
  // Recess the lake entrance to the ends of the room walls. Sliding leaves
  // pass in front of the fixed sidelights when the plaza sensors trigger.
  for (const {x,z,exit:code} of lakeDoors.entries) {
    const {span, clearWidth, height} = lakeDoors;
    const base=stairLevels[0], sideWidth=(span-clearWidth)/2;
    const a5=code==='A5';
    for(const side of [-1,1]){
      if(a5 && side<0)continue;
      const board=x+side*(a5?3.86:3.42), width=a5?3.26:2.44;
      block(board,base+.79,7.15,width,1.36,.12,0x694832);
      block(board,base+.85,7.22,width-.12,1.24,.035,0x19403b);
      block(board,base+.78,7.25,width+.01,.05,.16,0x886143);
    }
    if(a5){
      // A shallow, lit recess against the intact B39 wall. No door interaction.
      const jamb=x-1.84, doorZ=z+1.48;
      block(jamb,base,doorZ,.065,2.35,1.17,0x605f4e);
      block(jamb+.04,base+.07,doorZ,.04,2.21,1.03,0xc6c594);
      for(const dz of [-.57,.57])block(jamb+.06,base,doorZ+dz,.14,2.38,.095,0xebe5ce);
      block(jamb+.06,base+2.29,doorZ,.14,.10,1.23,0xebe5ce);
      block(jamb+.085,base+.085,doorZ,.18,.025,1.1,0x586756);
      block(jamb+.11,base+1.01,doorZ+.36,.09,.045,.16,0x595447);
      block(jamb,base+1.69,doorZ+.90,.045,.21,.43,0x75664d);
    }else{
      block(x-1.79,base+.32,5.65,.18,1.04,.66,0xb32b23);
      block(x-1.69,base+.51,5.65,.025,.56,.40,0xf4e2ca);
      block(x-1.69,base+1.19,5.86,.035,.075,.075,0xff7053);
    }
    const tankX=x+(a5?-1.75:1.75);
    for(const depth of a5?[-1.24,-.96]:[4.78,5.06]){
      const tank=new Mesh(new CylinderGeometry(.083,.096,.48,16),new MeshStandardMaterial({color:0xc3271c}));
      tank.position.set(tankX,base+.67,depth);root.add(tank);
      block(tankX,base+.91,depth,.06,.08,.06,frame);
      block(tankX,base+.99,depth,.055,.035,.17,frame);
    }
    for(const offset of [-1.36,0,1.36]){
      block(x+offset,base+height+.31,z+.09,.51,.19,.09,0xe4eddf);
    }
    for (const side of [-1,1]) {
      const panelX=x+side*(clearWidth+sideWidth)/2;
      const pane=new Mesh(new PlaneGeometry(sideWidth,height),glass);
      pane.position.set(panelX,base+height/2,z+.10);root.add(pane);
      block(panelX,base+.04,z+.10,sideWidth,height*.48,.025,0xc3ccc4);
      block(panelX,base+height*.49,z+.10,sideWidth,height*.05,.04,0x318d86);
      for (const offset of [span/2,clearWidth/2])
        block(x+side*offset,base,z+.10,.055,height,.12,frame);
      block(panelX,base,z+.10,sideWidth,.055,.12,frame);
    }
    block(x,base+height,z,span,.13,.20,frame);
    const transom=new Mesh(new PlaneGeometry(span,.34),glass);
    transom.position.set(x,base+height+.30,z);root.add(transom);
    block(x,base+height+.47,z,span,.06,.15,frame);
    for (const offset of [-span/2,-clearWidth/2,clearWidth/2,span/2])
      block(x+offset,base+height+.13,z,.055,.34,.12,frame);
    const head=base+height+.53;
    block(x,head,z,span,stairLevels[1]-head,.18,0xaaa79d);
  }
  // The shop threshold sits at the back of the tiled apron, beside the stairs.
  const apronDepth=coop.z-coop.apronFront;
  const apronTile=tile.clone(); apronTile.repeat.set(coop.width/3,apronDepth/3);
  const apron=new Mesh(new PlaneGeometry(coop.width,apronDepth),new MeshStandardMaterial({map:apronTile,roughness:.91}));
  apron.rotation.x=-Math.PI/2;
  apron.position.set(coop.x,lakeStair.plazaY+.009,(coop.z+coop.apronFront)/2);root.add(apron);
  const wingPaneWidth=(coop.width-coop.slidingWidth)/2;
  for(const side of [-1,1]){
    const x=coop.x+side*(coop.slidingWidth+wingPaneWidth)/2;
    const pane=new Mesh(new PlaneGeometry(wingPaneWidth,coop.height),glass);
    pane.position.set(x,coop.base+coop.height/2,coop.z);root.add(pane);
    block(x,coop.base+.15,coop.z-.015,wingPaneWidth,.95,.025,0x9faead);
    block(x,coop.base+1.18,coop.z-.025,wingPaneWidth,.075,.04,0x48817d);
    for(const offset of [coop.width/2,coop.slidingWidth/2])
      block(coop.x+side*offset,coop.base,coop.z,.06,coop.height,.08,frame);
  }
  block(coop.x,coop.base+coop.height,coop.z,coop.width,.48,.16,0x43423b);
  const signTop=coop.base+coop.height+.48;
  block(coop.x,signTop,coop.z,coop.width,.80-signTop,.16,0x99968b);
  for(const z of [-3.4,-5.6]){
    block(coop.x,.57,z,coop.width,.17,.24,0x97948a);
    block(coop.x,.54,z,.78,.03,.15,0xffefcf);
  }
  const sideWidth=(exit.width-exit.slidingWidth)/2;
  for(const side of [-1,1]){
    const cx=exit.x+side*(exit.slidingWidth+sideWidth)/2;
    fixedPane(cx,exit.slidingHeight/2,sideWidth,exit.slidingHeight);
    block(cx,floorY+1.04,exit.z+.055,sideWidth,.075,.018,0xb2bfbc);
    for(const offset of [exit.width/2,exit.slidingWidth/2])
      block(exit.x+side*offset,floorY,exit.z+.08,.055,exit.glazingHeight,.075,frame);
  }
  const transom=exit.glazingHeight-exit.slidingHeight;
  fixedPane(exit.x,exit.slidingHeight+transom/2,exit.width,transom);
  for(const h of [0,exit.slidingHeight,exit.glazingHeight])
    block(exit.x,floorY+h,exit.z+.08,exit.width,.045,.075,frame);
  for(const dx of [-.94,0,.94]) block(exit.x+dx,floorY+exit.slidingHeight,exit.z+.08,.04,transom,.065,frame);
  block(exit.x,3.41,29.94,.45,.12,.075,0x90e7b0);
  // Trace the connected 1F galleries around the open stairwell. The two ends
  // of the cross passage include the restroom foyer and the A10 exit hall.
  const galleryOutline=[
    [-29,4],[-22.2,4],[-22.2,6.7],[-1.3,6.7],[-1.3,10],[-26,10],
    [-26,15.6],[-1.3,15.6],[-1.3,19],[-23,19],[-23,30],[-29,30]
  ] as const;
  const galleryShape=new Shape();
  galleryOutline.forEach(([x,z],i)=>{
    if(i===0) galleryShape.moveTo(x,-z); else galleryShape.lineTo(x,-z);
  });
  galleryShape.closePath();

  // Lay out equal square tiles on one plan grid so grout lines meet at the turns.
  const tileSize=.6, cols=48, rows=44, pixels=32;
  const paving=texture(cols*pixels,rows*pixels,c=>{
    c.fillStyle='#9a9188';c.fillRect(0,0,cols*pixels,rows*pixels);
    for(let row=0;row<rows;row++) for(let col=0;col<cols;col++){
      const x=-29+(col+.5)*tileSize, z=4+(row+.5)*tileSize;
      const crossPassage=x<-26 || z>=19 || z<6.7;
      const stripe=crossPassage ? row%14===7 : col%14===8;
      c.fillStyle=stripe?'#607574':(col+3*row)%7===0?'#b99680':'#c9bbae';
      c.fillRect(col*pixels+1,row*pixels+1,pixels-1,pixels-1);
    }
  });
  const gallerySurface=new ShapeGeometry(galleryShape);
  const positions=gallerySurface.getAttribute('position'), tileUV=gallerySurface.getAttribute('uv');
  for(let i=0;i<positions.count;i++){
    tileUV.setXY(i,(positions.getX(i)+29)/(cols*tileSize),1-(-positions.getY(i)-4)/(rows*tileSize));
  }
  const galleryFloor=new Mesh(gallerySurface,new MeshStandardMaterial({map:paving,roughness:.86}));
  galleryFloor.rotation.x=-Math.PI/2;galleryFloor.position.y=floorY+.086;
  galleryFloor.receiveShadow=true;root.add(galleryFloor);
  const westPaving=new Shape().moveTo(37.3,-7).lineTo(65,-7).lineTo(65,-29).lineTo(60,-29).lineTo(60,-19)
    .lineTo(37.3,-19).lineTo(37.3,-15.6).lineTo(62,-15.6).lineTo(62,-10).lineTo(37.3,-10).closePath();
  const westSurface=new ShapeGeometry(westPaving);
  const westPositions=westSurface.getAttribute('position'),westUV=westSurface.getAttribute('uv');
  for(let i=0;i<westPositions.count;i++){
    westUV.setXY(i,(oppositeX(westPositions.getX(i))+29)/(cols*tileSize),1-(-westPositions.getY(i)-4)/(rows*tileSize));
  }
  const westFloor=galleryFloor.clone();
  westFloor.geometry=westSurface;root.add(westFloor);
  // The half landings and their parapets continue around the turn as single curved faces.
  const curvedSlab=(shape:Shape, bottom:number, thickness:number, color:number)=>{
    const geometry=new ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false,curveSegments:24});
    geometry.rotateX(-Math.PI/2);
    const mesh=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.88}));
    mesh.position.y=bottom;mesh.receiveShadow=true;root.add(mesh);
    const west=mesh.clone();west.position.x=oppositeX(0);west.scale.x=-1;root.add(west);
  };
  const landing=(r:number)=>new Shape().moveTo(turn,-axisZ-r).lineTo(nose,-axisZ-r)
    .absarc(nose,-axisZ,r,-Math.PI/2,Math.PI/2,false).lineTo(turn,-axisZ+r).closePath();
  const rim=(r:number,width:number)=>new Shape().moveTo(turn,-axisZ-r).lineTo(nose,-axisZ-r)
    .absarc(nose,-axisZ,r,-Math.PI/2,Math.PI/2,false).lineTo(turn,-axisZ+r)
    .lineTo(turn,-axisZ+r-width).lineTo(nose,-axisZ+r-width)
    .absarc(nose,-axisZ,r-width,Math.PI/2,-Math.PI/2,true).lineTo(turn,-axisZ-r+width).closePath();
  const stone=0xb8b2a5, metal=0x646965;
  const stairStart=members.length;
  for(let level=0;level<stairLevels.length-1;level++){
    const base=stairLevels[level]!,height=stairLevels[level+1]!-base,half=base+height/2;
    block((rear+turn)/2,base,axisZ,turn-rear,height,.18,stone);
    curvedSlab(landing(radius),half-.20,.20,0x686762);
    curvedSlab(rim(radius+.03,.14),half-.23,.94,stone);
    for(const h of [.80,.97]) curvedSlab(rim(radius,.045),half+h,.044,metal);
    for(let i=0;i<=8;i++){
      const angle=Math.PI*(i/8-.5);
      block(nose+(radius-.025)*Math.cos(angle),half+.69,axisZ+(radius-.025)*Math.sin(angle),.045,.28,.045,metal);
    }
    for(const returning of [false,true]){
      const steps=bookshopFlight(height,returning);
      const edge=axisZ+(returning?-radius:radius);
      for(const [i,step] of steps.entries()){
        const top=base+step.top;
        block(step.x,top-.20,step.z,step.depth,.20,radius,0x656661);
        block(step.x,top-.20,edge,step.depth,.91,.12,stone);
        if(i%3===0) block(step.x,top+.70,edge,.045,.30,.045,metal);
      }
      const yRear=returning?base+height:base;
      for(const h of [.86,1.0]) member([rear,yRear+h,edge],[turn,half+h,edge],.055,.055,metal);
    }
  }
  const ground=stairLevels[0];
  curvedSlab(landing(radius+.38),ground+.09,.19,0x979387);
  curvedSlab(landing(radius+.18),ground+.28,.38,stone);
  curvedSlab(landing(radius+.07),ground+.66,.05,0x6c7452);
  block((rear+turn)/2,ground,axisZ+radius+.34,turn-rear,.68,.65,stone);
  for(let i=0;i<38;i++){
    const angle=Math.PI*(i/37-.5),r=radius-.07+.09*Math.sin(i*13);
    block(nose+r*Math.cos(angle),ground+.71,axisZ+r*Math.sin(angle),.19,.15+.13*(i%3),.22,i%2?0x70864c:0x849659);
  }
  for(let i=0;i<19;i++) block(rear+(i+.5)*(turn-rear)/19,ground+.67,axisZ+radius+.34,.24,.21+(i%3)*.05,.40,i%2?0x738754:0x849656);
  for(const {p,q,w,h,color} of members.slice(stairStart)){
    member([oppositeX(p.x),p.y,p.z],[oppositeX(q.x),q.y,q.z],w,h,color);
  }
  for(const x of [-6.8,-11.3]) {
    block(x,1.13,16.15,.42,.06,.42,0x767974);
    block(x,1.19,16.15,.07,.57,.07,0x858780);
    block(x,1.76,16.15,.43,.09,.38,0x9c6355);
  }
  // West gallery frontage, looking from the court. The door leaves are
  // provided by the building's proximity sensors. Keep the display fixed.
  const faceX=37.3, sill=1.125, charcoal=0x393936;
  // Finish the solid bays in plaster right up to the glazing jambs.
  for(const [a,b] of [[1.65,7.5],[9.3,10.96],[14.84,16.5],[18.3,21.6]]) {
    block(faceX-.095,sill,(a+b)/2,.055,2.46,b-a,0xb2ada3);
  }
  block(faceX,sill,12.9,.16,.66,3.88,0xb2a99a);
  block(faceX,sill+2.04,12.9,.16,.44,3.88,0xb2a99a);
  const displayGlass=new Mesh(new BoxGeometry(.05,1.38,3.88),new MeshStandardMaterial({
    color:0xdad6c2,transparent:true,opacity:.28,roughness:.2}));
  displayGlass.position.set(faceX,sill+1.35,12.9);root.add(displayGlass);
  for(const h of [.66,1.79,2.01]) block(faceX-.04,sill+h,12.9,.09,.055,3.88,charcoal);
  for(let i=0;i<=4;i++) block(faceX-.045,sill+.66,10.96+i*.97,.09,1.38,.045,charcoal);
  block(faceX+.42,sill+.66,12.9,.07,1.38,3.88,0xc6ac85);
  for(let i=0;i<9;i++) block(faceX+.21,sill+.69,11.2+i*.42,.12,.14+(i%3)*.09,.24,
    [0xb77543,0xd3b76f,0x8e947b][i%3]!);
  // Black transoms and full-height frames stand proud of the drawn curtains.
  block(faceX-.16,sill+.02,4.4,.075,2.36,4.8,charcoal);
  for(let i=0;i<=5;i++) block(faceX-.23,sill+.02,2+i*.96,.07,2.36,.055,charcoal);
  for(const y of [.04,1.82,2.35]) block(faceX-.23,sill+y,4.4,.07,.06,4.8,charcoal);
  block(faceX-.63,sill+.023,4.4,.94,.015,4.86,0x454440);
  // Court-facing wall on the Hi-Life side. From the entrance, local Z decreases
  // towards the stair; the thin backing also closes the former basement-style glazing.
  const muralWidth=7.4, muralHeight=2.46, muralZ=3.78, muralX=-1.12;
  block(muralX-.04,sill,muralZ,.07,muralHeight,muralWidth,0xb6afa3);
  // Solid plaster behind the display and beside both sliding door pockets.
  for(const [a,b] of [[9.3,16.5],[18.3,24.95]])
    block(-1.17,sill,(a+b)/2,.055,2.46,b-a,0xb6afa3);
  // Shallow glazed case set into the patterned green bay.
  const caseZ=5.34;
  block(muralX+.025,sill+.86,caseZ,.10,1.02,1.42,0x747e75);
  block(muralX+.085,sill+.93,caseZ,.025,.88,1.29,0x81938a);
  block(muralX+.103,sill+1.04,caseZ,.018,.025,1.27,0xbac8bf);
  const caseGlass=new Mesh(new BoxGeometry(.018,.88,1.29),new MeshStandardMaterial({
    color:0xcbdcd5,transparent:true,opacity:.38,roughness:.14,metalness:.25}));
  caseGlass.position.set(muralX+.12,sill+1.37,caseZ);root.add(caseGlass);
  block(muralX+.045,sill+.12,6.38,.12,.84,.43,0xb33c36);
  block(muralX+.109,sill+.32,6.38,.012,.34,.26,0xe2d9c8);
  block(muralX+.111,sill+.83,6.38,.013,.045,.22,0x622f2d);
  for(const z of [6.83,7.04]){
    const bottle=new Mesh(new CylinderGeometry(.062,.065,.34,12),new MeshStandardMaterial({color:0xb4322e}));
    bottle.position.set(muralX+.09,sill+.77,z);root.add(bottle);
    block(muralX+.09,sill+.94,z,.052,.05,.10,0x47463e);
  }
  // The two grille wings and curtained windows stay fixed as the central leaves slide.
  const shopBase=coop.base, shopZ=shop.z-.12;
  for(const [x,width,panes] of [[-7.0625,3.075,3],[-18.04,6.12,4]]){
    block(x,shopBase+.75,shopZ,width,1.37,.09,0x393731);
    for(let i=0;i<Math.floor(width/.10);i++){
      const foldX=x-width/2+.08+i*.10;
      block(foldX,shopBase+.80,shopZ-.05,.098,1.26,.028,i%2?0x8a7867:0xa0917f);
    }
    for(let i=0;i<=panes;i++)block(x-width/2+.035+(width-.07)*i/panes,shopBase+.76,shopZ-.081,.058,1.35,.045,0x383633);
    block(x,shopBase+1.84,shopZ-.081,width,.04,.045,0x383633);
  }
  for(const side of [-1,1]){
    const x=shop.x+side*(shop.doorWidth+shop.grilleWidth)/2;
    block(x,shopBase,shopZ,shop.grilleWidth,shop.doorHeight,.085,0x424341);
    for(let i=0;i<15;i++)block(x-shop.grilleWidth/2+.046+i*.095,shopBase+.035,shopZ-.06,.036,shop.doorHeight-.07,.07,0xa6a69c);
    block(x,shopBase+1.05,shopZ-.11,shop.grilleWidth,.04,.03,0x353632);
  }
  block(shop.x,shopBase+shop.doorHeight,shopZ,shop.doorWidth+2*shop.grilleWidth,.11,.23,0x474641);
  block(shop.x,shopBase+shop.doorHeight+.11,shop.z,shop.doorWidth+.02,3.6-shop.doorHeight-.11,.16,0xc4c1b8);
  addCooperativeShop(root,block,texture);
  addSelfServicePostOffice(root,block,texture);
  addBasementClubCorner(root,block,texture);
  addPotteryClub(root,block,texture);
  addMusicClub(root,block,texture);
  block(-22.23,shopBase,shopZ,1.14,2.10,.095,0x433c34);
  block(-22.23,shopBase+.035,shopZ-.064,1.01,1.99,.042,0x625e54);
  block(-21.85,shopBase+.95,shopZ-.105,.09,.045,.08,0xb1afa7);
  addCounselingCorner(root,block,texture);
  const measure=addHealthCenter(root,block,texture);
  addA12Gallery(root,block);
  addGA107Frontage(root,block,texture);
  // B33: the hinged centre pair comes from the floor plan.
  const booksY=stairLevels[0];
  const shopFrame=0x262625;
  for(const [left,right] of [[-11.7,-10],[-8.3,-6.6]]){
    const mid=(left+right)/2;
    const pane=new Mesh(new PlaneGeometry(right-left,2.3),glass);
    pane.position.set(mid,booksY+1.15,7);root.add(pane);
    for(const x of [left,mid,right])block(x,booksY,7,.057,2.33,.105,shopFrame);
    block(mid,booksY+.03,7,right-left,.08,.11,shopFrame);
    block(mid,booksY+2.36,7,right-left,1.24,.16,0xb4afa4);
  }
  block(-9.15,booksY+2.30,7,5.1,.10,.17,shopFrame);
  block(-9.15,booksY+2.42,7.23,5.5,.14,.56,0xe0dace);
  for(const x of [-11.2,-10.2,-9.2,-8.2,-7.2])
    block(x,booksY+2.40,7.36,.17,.025,.14,0xffedbd);
  block(-6.28,booksY+1.10,7.14,.7,1.05,.10,0x67443b);
  // Recessed side window with closed Venetian blinds and a dark transom.
  const blindX=-15.3, blindWidth=5.6;
  block(blindX,booksY+.78,7.125,blindWidth,1.79,.07,shopFrame);
  block(blindX,booksY+2.26,7.17,blindWidth-.09,.25,.024,0x545c5c);
  for(let i=0;i<=6;i++)
    block(blindX-blindWidth/2+i*blindWidth/6,booksY+.78,7.22,.055,1.79,.09,shopFrame);
  for(const h of [.78,2.20,2.52])block(blindX,booksY+h,7.22,blindWidth,.055,.10,shopFrame);
  block(blindX,booksY+.74,7.22,blindWidth+.10,.055,.21,0x59524b);
  for(const x of [-17.93,-12.67])block(x,booksY+.88,7.207,.008,1.28,.009,0x625f53);
  // Reading bench and two rows of books, with a clear aisle between them.
  block(-12.66,booksY+.45,7.34,1.36,.09,.47,0x805131);
  for(const x of [-13.26,-12.06])block(x,booksY,7.34,.09,.45,.43,0x633f29);
  const bindings=[0x6e8988,0xad6854,0xe4c89a,0x4f5a6e,0xb29768,0x814b44,0xe8dfcc];
  for(const x of [-11.4,-7.1]){
    for(const z of [1.68,4.92])block(x,booksY,z,.48,2,.06,0x715237);
    for(let row=0;row<=5;row++){
      const y=booksY+.12+row*.37;
      block(x,y,3.3,.48,.04,3.3,0x987452);
      if(row<5)for(let i=0;i<30;i++)
        block(x,y+.04,1.77+i*.105,.36,.21+.023*((i*3+row)%5),.098,bindings[(i*5+row)%7]!);
    }
  }
  addA5Hall(root,block,texture);
  addHallGlazing(root,block,texture);
  // Window sills in full-height plan openings have no generated wall behind them.
  const sillMap=texture(180,180,c=>{
    c.scale(50,50);paintBasementWall(c,3.6,3.6);
  });
  sillMap.wrapS=RepeatWrapping;
  const sillFinish=new MeshStandardMaterial({map:sillMap,roughness:.72});
  for(const [x,z,w,h,angle] of [
    [10.64,7.095,2.36,.87,0],[-30.53,26.81,2.92,.86,Math.PI],
    ...hallGlazing.windows.map(([a,b])=>[(a+b)/2,hallGlazing.z-.099,b-a,.86,Math.PI]),
    ...studioBays.slice(1,2).map(([a,b])=>[(a+b)/2+potteryShift,7.105,b-a,.83,0]),
  ]){
    const surface=new PlaneGeometry(w,h);
    const uv=surface.getAttribute('uv');
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*w/3.6,uv.getY(i)*h/3.6);
    const sill=new Mesh(surface,sillFinish);
    sill.position.set(x,stairLevels[0]+h/2,z);sill.rotation.y=angle;root.add(sill);
  }
  for(const {x,y,z,width,acrossX} of stairClosures){
    for(const side of [-1,1]){
      const offset=side*(width/2-.16);
      const px=x+(acrossX?offset:0), pz=z+(acrossX?0:offset);
      block(px,y,pz,.2,.055,.2,0x303338);
      block(px,y+.055,pz,.063,1.08,.063,0x393b40);
      block(px,y+1.135,pz,.076,.05,.076,0xffc520);
    }
  }
  const panel=(w:number,h:number,x:number,y:number,z:number,yaw:number,map:CanvasTexture)=>{
    const m=new Mesh(new PlaneGeometry(w,h),new MeshStandardMaterial({map,roughness:.88}));
    m.position.set(x,y,z);m.rotation.y=yaw;root.add(m);
  };
  addStreetFronts(root,block,texture,panel);
  const batch=new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial({roughness:.9}),members.length);
  const temp=new Object3D(), direction=new Vector3(),axis=new Vector3(0,1,0);
  members.forEach(({p,q,w,h,color},i)=>{
    direction.subVectors(q,p);temp.position.copy(p).lerp(q,.5);temp.scale.set(w,direction.length(),h);
    temp.quaternion.setFromUnitVectors(axis,direction.normalize());temp.updateMatrix();batch.setMatrixAt(i,temp.matrix);
    batch.setColorAt(i,new Color(color));
  }); root.add(batch);
  const tape=texture(960,96,c=>{
    c.fillStyle='#ffdf18';c.fillRect(0,0,960,96);
    c.fillStyle='#c61c0c';c.textAlign='center';c.textBaseline='middle';
    c.font='900 70px "Microsoft JhengHei", sans-serif';
    c.fillText('施工危險　禁止進入',480,50);
    for(const y of [0,84])for(let x=-12;x<960;x+=48){
      c.beginPath();c.moveTo(x,y);c.lineTo(x+26,y);
      c.lineTo(x+38,y+12);c.lineTo(x+12,y+12);c.fill();
    }
  });
  for(const {x,y,z,width,acrossX} of stairClosures){
    for(const side of [-1,1])for(const height of [.61,1.02]){
      const yaw=acrossX?(side>0?0:Math.PI):side*Math.PI/2;
      panel(width-.22,.18,x+(acrossX?0:side*.034),y+height,z+(acrossX?side*.034:0),yaw,tape);
    }
  }
  const placard=(title:string,bg:string,ink:string)=>texture(384,128,c=>{
    c.fillStyle=bg;c.fillRect(0,0,384,128);c.fillStyle=ink;c.textAlign='center';
    c.font='bold 86px sans-serif';c.fillText(title,192,94,354);
  });
  const storeDirection=texture(768,192,c=>{
    c.fillStyle='#f6df59';c.fillRect(0,0,768,192);
    c.fillStyle=c.strokeStyle='#242821';c.lineWidth=7;
    c.strokeRect(6,6,756,180);
    c.font='bold 76px sans-serif';c.fillText('員生消費合作社',135,88,610);
    c.font='52px serif';c.fillText('Convenience Store',140,156);
    c.font='bold 64px sans-serif';c.fillText('↓',48,157);
    c.beginPath();c.moveTo(25,32);c.lineTo(41,32);c.lineTo(53,79);
    c.lineTo(106,79);c.lineTo(115,44);c.lineTo(45,44);c.stroke();
    for(const x of [57,101]){c.beginPath();c.arc(x,91,6,0,Math.PI*2);c.fill();}
  });
  panel(guardEnd-near-.12,.44,left.start+.046,forecourt.top+.74,(near+guardEnd)/2,Math.PI/2,storeDirection);
  for(const {end,dir,exit} of forecourtStairs){
    panel(1.32,.44,end-dir*.012,1.61,(forecourt.near+forecourt.far)/2,
      -dir*Math.PI/2,placard('B1  ↓  '+exit,'#215442','#fffbea'));
  }
  panel(.66,.99,-6.28,booksY+1.625,7.196,0,texture(400,600,c=>{
    c.fillStyle='#57332f';c.fillRect(0,0,400,600);
    c.strokeStyle=c.fillStyle='#f5e6c9';c.lineWidth=6;c.strokeRect(44,36,312,312);
    c.textAlign='center';c.textBaseline='middle';c.font='bold 137px serif';
    for(const [i,ch] of [...'雲院書城'].entries())
      c.fillText(ch,127+(i%2)*146,118+Math.floor(i/2)*148);
    c.font='bold 80px serif';c.fillText('二手書店',200,482);
  }));
  for(const [x,label] of [[-7.875,'二手書店'],[-7.025,'影印中心']] as const)
    panel(.79,.18,x,booksY+1.04,7.058,0,placard(label,'#e0daca','#413931'));
  panel(blindWidth,1.38,blindX,booksY+1.52,7.185,0,texture(1024,256,c=>{
    for(let y=0;y<256;y+=8){
      c.fillStyle='#686e69';c.fillRect(0,y,1024,8);
      c.fillStyle='#b5bbb2';c.fillRect(0,y+2,1024,5);
      c.fillStyle='#dbded4';c.fillRect(0,y+2,1024,1);
    }
    const sheen=c.createLinearGradient(0,0,1024,256);
    sheen.addColorStop(0,'#26373e55');sheen.addColorStop(.62,'#e1f4ff33');sheen.addColorStop(1,'#29404044');
    c.fillStyle=sheen;c.fillRect(0,0,1024,256);
  }));
  for(const {x,z,exit:code} of lakeDoors.entries){
    const y=stairLevels[0]+lakeDoors.height;
    const exitMap=placard('↙ 出口','#008843','#ffffff');
    for(const offset of [-1.36,0,1.36]){
      const lamp=new Mesh(new PlaneGeometry(.48,.16),new MeshStandardMaterial({
        map:exitMap,emissiveMap:exitMap,emissive:0xffffff,emissiveIntensity:.7
      }));
      lamp.position.set(x+offset,y+.405,z+.14);root.add(lamp);
    }
    panel(.58,.155,x,y+.066,z+.11,0,placard(code+'出口','#252b42','#fffbea'));
    if(code==='A5'){
      panel(.39,.17,x-1.813,stairLevels[0]+1.795,z+2.38,Math.PI/2,placard('GA B39','#d5caa7','#403a2c'));
      panel(.53,.14,x-1.86,stairLevels[0]+1.58,-1.10,Math.PI/2,placard('滅火器','#b83a2a','#fff4df'));
    }else panel(.37,.135,x-1.67,stairLevels[0]+.91,5.65,Math.PI/2,placard('消防栓','#fae8cf','#ba3024'));
  }
  // Follow the actual concrete facets. From the lake, plan X decreases to the right.
  const banner=new PlaneGeometry(1,1,4,1);
  for(let i=0;i<=4;i++){
    const [x,z]=lakeWing[lakeWing.length-1-i]!;
    for(let row=0;row<2;row++)banner.attributes.position!.setXYZ(row*5+i,x+.025,1.44-row*.62,-z-.045);
  }
  banner.computeVertexNormals();
  const bannerMap=texture(1440,144,c=>{
    c.fillStyle='#f5e27a';c.fillRect(0,0,1440,144);
    c.fillStyle=c.strokeStyle='#26261f';c.fillRect(32,25,88,94);
    c.lineWidth=8;c.beginPath();c.moveTo(147,25);c.lineTo(169,25);c.lineTo(189,100);
    c.lineTo(287,100);c.moveTo(175,44);c.lineTo(294,44);c.lineTo(279,84);c.lineTo(187,84);c.stroke();
    for(const x of [203,227,251,275])c.fillRect(x,44,5,40);
    for(const x of [198,270]){c.beginPath();c.arc(x,116,9,0,2*Math.PI);c.fill();}
    c.textAlign='center';c.font='bold 68px sans-serif';c.fillText('員 生 消 費 合 作 社',735,70,810);
    c.font='italic 51px Georgia';c.fillText('Convenience Store',735,125);
    c.fillStyle='#fffbe4';c.font='bold 80px sans-serif';c.fillText('↓',76,96);
    for(const [i,ch] of [...'文具飲料零食'].entries()){
      const x=1170+i%3*73,y=14+Math.floor(i/3)*61;
      c.fillStyle='#342e20';c.fillRect(x,y,58,55);c.fillStyle='#fffbe4';c.font='bold 39px sans-serif';c.fillText(ch,x+29,y+43);
    }
  });
  root.add(new Mesh(banner,new MeshStandardMaterial({map:bannerMap,roughness:.94})));
  // A10 street entrance, clear of the transom and the sliding sensor.
  panel(5.94,.59,exit.x,3.91,exit.z+.51,0,bannerMap);
  panel(6.6,.92,shop.x,1.24,15.45,Math.PI,texture(1200,168,c=>{
    c.fillStyle='#d6ba51';c.fillRect(0,0,570,168);
    c.fillStyle='#292e2b';c.fillRect(570,0,630,168);
    c.textAlign='center';c.fillStyle='#262921';c.font='bold 52px sans-serif';
    c.fillText('員生消費合作社',287,76);c.font='30px Georgia';c.fillText('↓  Convenience Store',287,123);
    c.textAlign='left';c.fillStyle='#f4ead1';c.font='bold 27px sans-serif';c.fillText('服務項目',603,50);
    c.font='23px sans-serif';c.fillText('文具用品　｜　生活用品　｜　飲料零食',603,92);
    c.fillText('B131　員生消費合作社',603,135);
  }));
  panel(.48,.23,shop.x-shop.doorWidth/2-shop.grilleWidth-.28,shopBase+1.64,shopZ-.06,Math.PI,texture(240,115,c=>{
    c.fillStyle='#ded6bf';c.fillRect(0,0,240,115);c.fillStyle='#423e35';c.textAlign='center';
    c.font='bold 46px sans-serif';c.fillText('GA  B131',120,55);c.font='26px sans-serif';c.fillText('員生消費合作社',120,94);
  }));
  panel(muralWidth,muralHeight,muralX,sill+muralHeight/2,muralZ,Math.PI/2,texture(1500,500,c=>{
    // Small aggregate tiles remain visible on both sides of the applied graphic.
    c.fillStyle='#aaa599';c.fillRect(0,0,1500,500);
    const tiles=['#c3bdb0','#c9c4b8','#bcb6aa','#cdc7bb','#b8b3a8'];
    for(let y=0;y<500;y+=5)for(let x=0;x<1500;x+=5){
      c.fillStyle=tiles[Math.abs(Math.imul(x+13,y+19)^(x*71+y*29))%tiles.length]!;
      c.fillRect(x,y,4.5,4.5);
    }
    const fill=(points:number[][],color:string)=>{
      c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x!,y!):c.moveTo(x!,y!));c.closePath();c.fillStyle=color;c.fill();
    };
    const emblem=(x:number,y:number,r:number,color:string)=>{
      c.save();c.translate(x,y);c.strokeStyle=color;c.lineWidth=r*.085;
      for(let i=0;i<6;i++){
        c.beginPath();c.moveTo(0,-r*.10);c.lineTo(-r*.31,-r*.46);c.lineTo(-r*.27,-r*.86);
        c.lineTo(0,-r);c.lineTo(r*.27,-r*.86);c.lineTo(r*.31,-r*.46);c.closePath();c.stroke();c.rotate(Math.PI/3);
      }
      c.restore();
    };
    fill([[274,0],[676,0],[931,500],[274,500]],'#80b99d');
    c.save();c.clip();
    for(let y=12;y<515;y+=30)for(let x=270+(y%60===12?0:15);x<940;x+=30)emblem(x,y,6,'#cce3ce');
    c.restore();
    fill([[585,0],[1060,0],[790,368]],'#538f7e');
    c.fillStyle='#f6efdc';c.font='bold 50px Georgia, serif';c.textAlign='center';c.fillText('YunTech',762,109);
    emblem(772,167,27,'#f4efdc');
    for(const [top,bottom,w] of [[910,640,172],[1096,826,79],[1186,916,43]]){
      fill([[top!+7,0],[top!+w!+7,0],[bottom!+w!+7,500],[bottom!+7,500]],'#87847d');
      fill([[top!,0],[top!+w!,0],[bottom!+w!,500],[bottom!,500]],'#e5e2d7');
    }
    c.fillStyle='#eae5d8';c.fillRect(55,48,118,145);c.strokeStyle='#39699c';c.lineWidth=5;c.strokeRect(59,52,110,137);
    c.fillStyle='#ba3448';c.beginPath();c.moveTo(114,145);c.bezierCurveTo(20,85,94,54,114,88);
    c.bezierCurveTo(143,50,202,94,114,145);c.fill();
    c.fillStyle='white';c.font='bold 22px sans-serif';c.fillText('Hi-Life',114,115);
    c.fillStyle='#39699c';c.fillRect(62,150,104,36);c.fillStyle='white';c.font='bold 25px sans-serif';c.fillText('萊爾富',114,177);
  }));
  panel(coop.width,.43,coop.x,coop.base+coop.height+.24,coop.z-.091,Math.PI,texture(768,96,c=>{
    c.fillStyle='#d7c16e';c.fillRect(0,0,768,96);
    c.fillStyle='#353830';c.font='bold 44px sans-serif';c.fillText('員生消費合作社',35,57);
    c.font='22px sans-serif';c.fillText('Convenience Store',38,84);
    c.fillStyle='#354641';c.fillRect(480,0,288,96);
    c.fillStyle='#faf0cc';c.font='28px sans-serif';c.fillText('合作社入口',530,60);
  }));
  const classroomPrint=texture(1000,470,c=>{
    c.fillStyle='#e1daca';c.fillRect(0,0,1000,470);
    for(let x=0;x<1000;x+=20){
      const fold=c.createLinearGradient(x,0,x+20,0);
      fold.addColorStop(0,'#aaa698');fold.addColorStop(.38,'#dad5c7');fold.addColorStop(.74,'#eee8dc');fold.addColorStop(1,'#c0bbad');
      c.fillStyle=fold;c.fillRect(x,0,20,470);
    }
    c.fillStyle='#a5c9c5';c.fillRect(0,228,1000,12);
    // Amber lower decals and dark musician silhouettes on four panes;
    // the fourth pane shows the plain curtain seen beside the lettering.
    for(const [bay,pose] of [[0,-1],[1,1],[2,-1],[4,1]]){
      const x=bay*200;
      c.fillStyle='#cf9648';c.beginPath();c.moveTo(x,470);c.lineTo(x,409);
      c.bezierCurveTo(x+65,365,x+125,470,x+200,387);c.lineTo(x+200,470);c.fill();
      c.save();c.translate(x+100,362);c.scale(pose,1);
      c.fillStyle=c.strokeStyle='#353538';c.lineCap='round';c.lineJoin='round';
      c.beginPath();c.ellipse(-4,-65,12,15,-.2,0,Math.PI*2);c.fill();
      c.fillRect(-24,-78,38,4);c.fillRect(-15,-85,20,9);
      c.beginPath();c.moveTo(-9,-51);c.lineTo(6,-49);c.lineTo(18,-2);c.lineTo(-14,2);c.closePath();c.fill();
      for(const limb of [[-6,-43,-23,-24,-12,-5],[4,-42,21,-30,32,-42],[-7,0,-21,18,-36,35],[8,0,26,15,16,42]]){
        c.lineWidth=6;c.beginPath();c.moveTo(limb[0]!,limb[1]!);c.lineTo(limb[2]!,limb[3]!);c.lineTo(limb[4]!,limb[5]!);c.stroke();
      }
      c.beginPath();c.ellipse(-6,-12,12,17,.55,0,Math.PI*2);c.fill();
      c.lineWidth=5;c.beginPath();c.moveTo(-4,-19);c.lineTo(35,-49);c.stroke();c.restore();
    }
  });
  panel(4.76,2.31,faceX-.205,sill+1.205,4.4,-Math.PI/2,classroomPrint);
  for(const [i,x] of [-5,-12,-19].entries()){
    const z=i%2?11.1:14.25;
    const top=10.7-i*.24;
    const banner=texture(128,384,c=>{
      c.fillStyle=['#bd815c','#658896','#9b6980'][i]!;
      c.fillRect(0,0,128,384);c.fillStyle='#f4ecdb';c.textAlign='center';
      c.font='bold 29px sans-serif';
      Array.from('雲林科技大學').forEach((ch,j)=>c.fillText(ch,64,42+j*34));
      c.beginPath();c.arc(64,266,32,0,Math.PI*2);c.fill();
      c.fillStyle='#414547';c.fillRect(52,263,4,6);c.fillRect(72,263,4,6);
      c.font='bold 21px sans-serif';c.fillText('YunTech',64,343);
    });
    const flag=new Mesh(new PlaneGeometry(.88,2.9),new MeshStandardMaterial({map:banner,side:DoubleSide}));
    flag.position.set(x,top-1.45,z);flag.rotation.y=Math.PI*.43;root.add(flag);
  }
  panel(.68,.24,-11.93,2.31,6.815,0,texture(384,128,c=>{
    c.fillStyle='#a7302a';c.fillRect(0,0,384,128);c.fillStyle='#fff6db';
    c.textAlign='center';c.font='bold 81px sans-serif';c.fillText('滅火器',192,93);
  }));
  for(const [x,label] of [[-28.2,'男廁'],[-25.35,'♿ 無障礙廁所'],[-23.2,'女廁']] as const){
    panel(.89,.22,x,3.43,4.14,0,texture(384,96,c=>{
      c.fillStyle='#e3e4d8';c.fillRect(0,0,384,96);c.fillStyle='#344a4c';
      c.textAlign='center';c.font='bold 50px sans-serif';drawRich(c,label,192,48,54,370);
    }));
  }
  panel(1.18,.46,-22.27,2.62,4.74,-Math.PI/2,texture(384,128,c=>{
    c.fillStyle='#d2cfbe';c.fillRect(0,0,384,128);c.fillStyle='#475069';
    c.textAlign='center';c.font='42px serif';c.fillText('雲林科技大學',192,81);
  }));
  panel(2.62,.85,-23.23,2.685,27,-Math.PI/2,texture(640,208,c=>{
    c.fillStyle='#47716b';c.fillRect(0,0,640,208);
    c.fillStyle='#e6dfc9';c.fillRect(34,136,58,65);
    c.fillStyle='#ab9b6d';c.fillRect(58,134,12,6);
  }));
  panel(1.12,.63,-28.90,2.76,27.85,Math.PI/2,texture(384,216,c=>{
    c.fillStyle='#d2c7aa';c.fillRect(0,0,384,216);
    c.fillStyle='#a6b4ac';c.fillRect(12,12,360,192);
    for(const [ridge,color] of [[80,'#81958e'],[121,'#657d70'],[151,'#53695f']] as const){
      c.fillStyle=color;c.beginPath();c.moveTo(12,204);
      for(let x=12;x<=372;x+=12)c.lineTo(x,ridge+13*Math.sin(x/42+ridge)+8*Math.cos(x/24));
      c.lineTo(372,204);c.fill();
    }
  }));
  panel(.56,.13,exit.x,floorY+exit.slidingHeight+.04,29.945,Math.PI,texture(320,80,c=>{
    c.fillStyle='#38383d';c.fillRect(0,0,320,80);c.fillStyle='#f2eee1';
    c.textAlign='center';c.font='bold 51px sans-serif';c.fillText('A10出口',160,60);
  }));
  // Display glazing beside the corridor mouth, facing the landing.
  panel(5.6,1.18,-1.12,2.28,12.9,Math.PI/2,texture(512,128,c=>{
    c.fillStyle='#494740'; c.fillRect(0,0,512,128);
    for(let i=0;i<6;i++){
      const x=5+i*84;
      c.fillStyle=i%2?'#dfbe83':'#e9d5a0'; c.fillRect(x,5,78,114);
      c.fillStyle='#8e795a'; c.fillRect(x,78,78,5);
      c.fillStyle='#fff1c0'; c.fillRect(x+8,13,61,5);
    }
  }));
  panel(3.4,.46,-7,3.02,18.80,Math.PI,texture(640,96,c=>{
    c.fillStyle='#514439';c.fillRect(0,0,640,96);
    c.fillStyle='#fae7b5';c.font='bold 64px sans-serif';
    c.textAlign='center';c.fillText('雲院書城',320,71);
  }));
  panel(18,1.35,17.8,7.52,2.42,0,texture(1536,128,c=>{
    c.fillStyle='#e1d9bd';c.fillRect(0,0,1536,128);c.fillStyle='#4d7867';
    c.font='bold 85px serif';c.fillText('36',90,98);c.font='44px sans-serif';
    c.fillText('國立雲林科技大學 36 週年校慶',340,55);
    c.fillStyle='#595850';c.fillText('雲起三智・科創六合',370,111);
  }));
  scene.add(tracker.object(root));
  mergeStatic(root, tracker);
  return measure;
}

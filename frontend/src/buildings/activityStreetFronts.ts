import { Shape, ShapeGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry, type Group } from 'three';
import type { CanvasTexture } from 'three';
import { lotFront } from '../campus/activityComplex';
import { kerbZ, RED, walkLamps } from '../campus/activityWalks';
import { healthCenter } from './healthCenterLayout';

type Block = (x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void;
type Texture = (w:number,h:number,paint:(c:CanvasRenderingContext2D)=>void)=>CanvasTexture;
type Panel = (w:number,h:number,x:number,y:number,z:number,yaw:number,map:CanvasTexture)=>void;

/** Street elevations face +Z in plan space. All masonry and frames share the atrium batch. */
export function addStreetFronts(root:Group,block:Block,texture:Texture,panel:Panel){
  const stone=0xada99f, trim=0xc0bdb2, shadow=0x68665e, frame=0x312f2a;
  const floor=healthCenter.floor;
  function wall(a:number,b:number,z:number,base:number,top:number,draw:Block=block){
    draw((a+b)/2,base,z+.14,b-a,top-base,.07,stone);
    draw((a+b)/2,top-.12,z+.225,b-a,.12,.18,trim);
  }
  function bays(a:number,b:number,z:number,y:number,count:number,h:number,deep=false,draw:Block=block){
    const pitch=(b-a)/count, w=pitch-.54;
    for(let i=0;i<count;i++){
      const x=a+pitch*(i+.5);
      draw(x,y,z+.21,w,h,.06,frame);
      const shade=deep?0x393932:[0x777b74,0x9a9991,0x858880][i%3]!;
      draw(x,y+.06,z+.25,w-.12,h-.12,.025,shade);
      draw(x,y+h-.32,z+.275,w,.055,.04,frame);
      if(deep){
        for(const dy of [.18,.44])draw(x,y+dy,z+.42,w,.045,.045,0x938f80);
      }else{
        for(const sign of [-1,1])draw(x+sign*w*.29,y,z+.275,.045,h,.04,frame);
      }
      draw(x,y-.10,z+.31,w+.16,.10,.35,trim);
      draw(x,y+h,z+.35,w+.18,.16,.43,shadow);
      for(const sign of [-1,1])draw(x+sign*(w/2+.065),y-.1,z+.33,.13,h+.26,.34,stone);
    }
  }

  // Auditorium lobby, with windowless flanks and a deep lintel above the steps.
  const hall=-46;
  wall(-58,-29,30,0,7.2);
  wall(-29,-23,30,3.6,7.2);
  wall(-23,-6,30,0,7.2);
  wall(-33,0,27,7.2,10.8);
  bays(-57.8,-29.2,30,4.32,9,1.56);
  bays(-29,-6,30,4.32,7,1.56);
  bays(-32.6,-1,27,8.1,9,1.35);
  bays(-22.6,-6.5,30,1.86,5,1.24);
  for(const [a,b] of [[-58,hall-5.45],[hall+5.45,-29]] as const){
    block((a+b)/2,0,30.69,b-a,3.59,1,stone);
    block((a+b)/2,.04,31.2,b-a,.42,.06,shadow);
  }
  block(-43.5,3.56,30.72,29,.45,1.05,stone);
  block(hall,3.64,31.28,3.65,.35,.1,0x252626);
  block(hall,3.78,31.34,.28,.05,.02,0x74e0bc);
  const glazing=texture(1024,320,c=>{
    const g=c.createLinearGradient(0,0,0,320);
    g.addColorStop(0,'#33423c');g.addColorStop(.34,'#55645b');
    g.addColorStop(.61,'#243d38');g.addColorStop(1,'#182824');
    c.fillStyle=g;c.fillRect(0,0,1024,320);
    for(const x of [210,512,814]){
      const glow=c.createRadialGradient(x,32,2,x,32,96);
      glow.addColorStop(0,'#e3ffc5');glow.addColorStop(1,'rgba(146,199,95,0)');
      c.fillStyle=glow;c.fillRect(x-96,0,192,132);
      c.fillStyle='#deffd8';c.fillRect(x-22,21,44,10);
    }
    c.fillStyle='rgba(216,242,233,.07)';
    c.beginPath();c.moveTo(260,0);c.lineTo(385,0);c.lineTo(200,320);c.lineTo(75,320);c.fill();
  });
  panel(8.4,2.4,hall,floor+1.2,30.2,0,glazing);
  for(let i=-4;i<=4;i++)block(hall+i*1.05,floor,30.25,.068,2.44,.085,frame);
  for(const y of [.04,1.98,2.38])block(hall,floor+y,30.25,8.48,.065,.1,frame);
  for(const dx of [-2.1,0,2.1])for(const side of [-1,1]){
    block(hall+dx+side*.10,floor+.78,30.34,.032,.49,.06,0xc1bba8);
  }

  // Activity centre. Keep the A6 sliding door and its fixed sidelights clear.
  const door=healthCenter.exitX;
  wall(42.1,55.3,30,0,7.2);
  wall(42.1,55.3,30.1,7.2,10.8);
  wall(38,42.1,26,7.2,10.8);
  wall(55.3,68,26,7.2,10.8);
  wall(55.3,door-2.45,29,0,3.6);
  wall(door+2.45,86,29,0,3.6);
  wall(55.3,86,29,3.6,7.2);
  for(const y of [1.82,4.34,8.18])bays(42.45,55, y>8?30.1:30,y,4,1.16);
  bays(55.55,59.9,29,1.85,2,1.28);
  bays(55.55,59.9,29,4.48,2,1.37);
  bays(65.35,85.5,29,1.82,6,1.34);
  bays(65.35,82.2,29,4.16,5,1.87,true);
  bays(55.6,67.7,26,8.32,4,.92);
  for(const sign of [-1,1]){
    block(door+sign*2.64,floor,29.6,.36,5.28,1.13,trim);
    block(door+sign*2.41,3.83,29.66,.09,2.34,.92,0x955a47);
  }
  block(door,3.59,29.6,5.15,.24,1.14,stone);
  block(door,6.16,29.6,5.15,.64,1.14,stone);
  block(door,3.83,29.23,4.74,2.33,.08,0x473d36);
  bays(60.65,64.35,29.1,4.22,2,1.44,true);
  const marquee=texture(768,64,c=>{
    c.fillStyle='#451918';c.fillRect(0,0,768,64);
    c.fillStyle='#ff6841';c.textAlign='center';c.font='bold 44px sans-serif';
    c.fillText('學 生 活 動 中 心　｜　A6 入 口',384,49);
  });
  panel(4.72,.32,door,3.45,30.18,0,marquee);
  const fan=texture(128,128,c=>{
    c.fillStyle='#c7c5b9';c.fillRect(0,0,128,128);
    c.fillStyle='#504f49';c.beginPath();c.arc(64,64,55,0,Math.PI*2);c.fill();
    c.strokeStyle='#99978d';c.lineWidth=3;
    for(let r=9;r<55;r+=7){c.beginPath();c.arc(64,64,r,0,Math.PI*2);c.stroke();}
  });
  for(const x of [56.7,57.86,59.02]){
    const z=29, y=3.58;
    block(x,y,z+.46,1,.65,.49,trim);
    panel(.61,.61,x-.13,y+.325,z+.715,0,fan);
  }

  // Mirror the street masonry across the plan X axis for the lake elevations.
  const reverse:Block=(x,y,z,w,h,d,color)=>block(x,y,-z,w,h,d,color);
  function lakeBays(a:number,b:number,z:number,count:number,top=7.2){
    wall(a,b,-z,0,top,reverse);
    bays(a+.18,b-.18,-z,1.76,count,1.28,false,reverse);
    if(top>3.6) bays(a+.18,b-.18,-z,4.46,count,1.53,false,reverse);
    block((a+b)/2,3.43,z-.24,b-a,.17,.32,trim);
    for(let i=0;i<=count;i+=2){
      const x=a+.18+(b-a-.36)*i/count;
      block(x,.04,z-.27,.27,top-.04,.37,stone);
      if(top>3.6) block(x,top-.14,z+.42,.29,.37,1.66,trim);
    }
  }
  lakeBays(40,75,-8,10);
  lakeBays(75,88,0,4);
  lakeBays(-55,-40,-10,4);
  lakeBays(-40,-22,-15,6);
  lakeBays(-22,-16,-15,2,3.6);
  lakeBays(-59,-55,-5,1);
  wall(-33,0,-3,7.2,10.8,reverse);
  bays(-32.8,-.2,-3,8.23,10,1.29,false,reverse);
  // The setbacks turn towards the parking lots and the central atrium.
  for(const [x,start,end,side,base,top] of [
    [75,-8,0,1,0,7.2],[40,-8,0,-1,0,7.2],
    [-55,-10,-5,-1,0,7.2],[-40,-15,-10,-1,0,7.2],
    [-22,-15,-6,1,3.6,7.2],[-16,-15,-10,1,0,3.6],
  ] as const){
    const mid=(start+end)/2;
    block(x+side*.14,base,mid,.09,top-base,end-start,stone);
    block(x+side*.23,top-.14,mid,.28,.14,end-start,trim);
    for(const y of [1.86,4.65]){
      if(y<base||y>top)continue;
      for(const offset of [-1,1]){
        const z=mid+offset*(end-start)/4,w=(end-start)/2-.64;
        block(x+side*.23,y,z,.08,1.12,w,frame);
        block(x+side*.28,y+.06,z,.03,1,w-.12,0x556360);
        block(x+side*.31,y,z,.04,1.1,.045,frame);
        block(x+side*.31,y-.09,z,.32,.09,w+.13,trim);
      }
    }
  }
  for(const x of [43,54,68,80,-51,-36]){
    const z=x>75?0:x>0?-8:x< -40?-10:-15;
    block(x,3.55,z-.47,1,.64,.48,trim);
    panel(.59,.59,x+.13,3.87,z-.72,Math.PI,fan);
    for(const dx of [-.34,.34])block(x+dx,3.47,z-.42,.07,.08,.65,shadow);
  }

  // Parking elevation faces +X. Long solid panels separate the clerestory strips.
  for(const [x,start,end] of [[88,0,25],[86,25,29]] as const){
    const mid=(start+end)/2;
    block(x+.16,0,mid,.10,7.2,end-start,stone);
    for(const y of [.08,3.54,6.86])block(x+.25,y,mid,.23,.17,end-start,trim);
    for(const z of [start+.18,end-.18])block(x+.24,.12,z,.19,7,.34,trim);
    for(const y of [2.2,5.38]){
      const count=x===88?6:1;
      const pitch=(end-start-.96)/count;
      for(let i=0;i<count;i++){
        const z=start+.48+pitch*(i+.5),w=pitch-.55;
        block(x+.23,y,z,.07,.71,w,frame);
        block(x+.274,y+.045,z,.025,.62,w-.1,i%3===1?0x929186:0x495250);
        for(const dir of [-1,1])block(x+.30,y,z+dir*w/6,.035,.71,.035,frame);
        block(x+.31,y-.08,z,.25,.08,w+.13,trim);
      }
    }
  }
  for(const z of [1,11.85,17.1,22.6]){
    block(88.32,.24,z-.55,.07,6.48,.07,trim);
    block(88.53,3.73,z,.54,.72,1.01,trim);
    panel(.63,.63,88.81,4.09,z,Math.PI/2,fan);
    for(const dz of [-.35,.35])block(88.5,3.65,z+dz,.72,.08,.06,shadow);
  }

  // Close the short return between the two parking walls and the upper setbacks.
  wall(86,88,25,0,7.2);
  for(const [x,z0,z1,y0,y1,side] of [
    [55.3,29,30,0,7.2,1],[55.3,26,30.1,7.2,10.8,1],[42.1,26,30.1,7.2,10.8,-1],
  ] as const){
    block(x+side*.16,y0,(z0+z1)/2,.12,y1-y0,z1-z0,stone);
    block(x+side*.21,y1-.14,(z0+z1)/2,.24,.14,z1-z0,trim);
  }
  // Both exposed sides of the roof storey carry recessed ribbon windows.
  for(const end of [true,false]){
    const span=end?24:32, count=end?6:8;
    const course=(offset:number,y:number,depth:number,w:number,h:number,d:number,color:number)=>{
      if(end)block(68+depth,y,2+offset,d,h,w,color);
      else block(36+offset,y,2-depth,w,h,d,color);
    };
    course(span/2,7.2,.16,span,3.6,.10,stone);
    for(const y of [7.24,10.60])course(span/2,y,.24,span+.22,.15,.24,trim);
    for(let i=0;i<count;i++){
      const mid=2+4*i;
      course(mid,8.65,.24,3.22,.94,.08,frame);
      course(mid,8.72,.29,3.08,.8,.04,i%3===1?0x96968b:0x636d69);
      for(const dx of [-.90,.90])course(mid+dx,8.69,.32,.045,.88,.04,frame);
      course(mid,8.55,.33,3.4,.10,.34,trim);
      course(mid,9.59,.32,3.4,.12,.32,shadow);
    }
  }

  for(const z of [-2,8,18,23]){
    block(-59.32,.24,z-.55,.07,6.48,.07,trim);
    block(-59.53,3.73,z,.54,.72,1.01,trim);
    panel(.63,.63,-59.81,4.09,z,-Math.PI/2,fan);
  }
  const brick=texture(512,512,c=>{
    c.fillStyle='#705f54';c.fillRect(0,0,512,512);
    for(let j=0;j<8;j++)for(let i=0;i<8;i++){
      c.fillStyle=['#ad7361','#a96e5e','#b87c68','#a46d59','#b58069'][(i*3+j*j+i*j)%5]!;
      c.fillRect(i*64+1,j*64+1,62,62);
    }
  });
  brick.wrapS=brick.wrapT=RepeatWrapping;
  const paving=new MeshStandardMaterial({map:brick,roughness:.97});
  function path(x:number,z:number,w:number,d:number,y:number,angle=0){
    const geo=new PlaneGeometry(w,d);
    const uv=geo.getAttribute('uv');
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*w/2.4,uv.getY(i)*d/2.4);
    const m=new Mesh(geo,paving);
    m.rotation.order='YXZ';m.rotation.set(-Math.PI/2,angle,0);
    m.position.set(x,y,z);m.receiveShadow=true;root.add(m);
  }
  // 紅石磚走道 on both sides of the plaza, mirrored (strip 3 of campus/activityWalks.ts, which lays the
  // grey walk, the long grass and the trees). The two brick crossings stop at the black road kerb.
  for(const [a,b] of [[35.5,RED.from],[-83,.1]] as const){
    const mid=(a+b)/2;
    path(mid,kerbZ(mid)-RED.off,b-a,RED.width,.081,-RED.slope);
  }
  const laneEnd=40.62;
  path(101,(42.7+48.38)/2,6,48.38-42.7,.084);
  // Lot 9 opens off the side street. Its kerb follows the bend at the
  // junction; keep the red apron flush with the road instead of a square cut.
  const crossing=new PlaneGeometry(8,20.65,1,2);
  const coords=crossing.getAttribute('position'), tex=crossing.getAttribute('uv');
  for(const [row,z,left] of [[0,30,-89.18],[1,45.83,-91],[2,50.65,-91]] as const){
    for(const side of [0,1]){
      const x=side===0?left:-83, i=row*2+side;
      coords.setXYZ(i,x,-z,0);tex.setXY(i,x/2.4,-z/2.4);
    }
  }
  const junction=new Mesh(crossing,paving);
  junction.rotation.x=-Math.PI/2;junction.position.y=.081;junction.receiveShadow=true;root.add(junction);
  const drive=texture(384,1280,c=>{
    c.fillStyle='#767672';c.fillRect(0,0,384,1280);
    c.fillStyle='#f5f3e7';
    c.beginPath();c.moveTo(192,356);c.lineTo(264,500);c.lineTo(209,481);
    c.lineTo(209,670);c.lineTo(175,670);c.lineTo(175,481);
    c.lineTo(120,500);c.closePath();c.fill();
  });
  const asphalt=new MeshStandardMaterial({map:drive,roughness:.95});
  const lane=new Mesh(new PlaneGeometry(6,laneEnd-lotFront),asphalt);
  lane.rotation.x=-Math.PI/2;lane.position.set(101,.068,(lotFront+laneEnd)/2);
  lane.receiveShadow=true;root.add(lane);
  for(const side of [-1,1])block(101+side*3.06,0,(lotFront+laneEnd)/2,.12,.12,laneEnd-lotFront,trim);

  // Seen from the junction looking along +X, the lot is on the left.
  // Keep the vehicle entrance open to both parking rows on that side.
  const entry=new Mesh(new PlaneGeometry(4.5,18),asphalt);
  entry.rotation.set(-Math.PI/2,-Math.PI/2,0,'YXZ');
  entry.position.set(-74,.068,lotFront+2.25);entry.receiveShadow=true;root.add(entry);
  block(-74,0,34.56,18,.12,.12,trim);
  block(-64.94,0,32.25,.12,.12,4.62,trim);

  // The raised edges turn inwards toward the steps. The grass island
  // stays between the arrow lane and this walk all the way to the bend.
  const kerbMaterial=new MeshStandardMaterial({color:trim,roughness:.94});
  const walkMaterial=new MeshStandardMaterial({color:0x898983,roughness:.97});
  function layWalk(edge:(inset:number)=>Shape){
    for(const inset of [0,.12]){
      const mesh=new Mesh(new ShapeGeometry(edge(inset)),inset?walkMaterial:kerbMaterial);
      mesh.rotation.x=-Math.PI/2;mesh.position.y=inset ? .071 : .065;
      mesh.receiveShadow=true;root.add(mesh);
    }
  }
  layWalk(i=>new Shape().moveTo(-85.25+i,-30).lineTo(-85.25+i,4)
    .lineTo(-83.25-i,4).lineTo(-83.25-i,-30).closePath());
  layWalk(i=>new Shape().moveTo(-83,-40.6+i)
    .bezierCurveTo(-76,-40.6+i,-74,-37.7+i,-67,-37.7+i)
    .lineTo(-56,-37.7+i).lineTo(-56,-35.3-i).lineTo(-67,-35.3-i)
    .bezierCurveTo(-74,-35.3-i,-76,-38.2-i,-83,-38.2-i).closePath());

  // Pave the whole forecourt from the base of the steps to the street
  // sidewalk. A pale concrete band separates the two darker paver fields.
  const stoneTiles=texture(512,512,c=>{
    c.fillStyle='#514d47';c.fillRect(0,0,512,512);
    for(let j=0;j<8;j++)for(let i=-1;i<8;i++){
      c.fillStyle=['#827b70','#78736c','#8d8477','#82796f'][(i+4+j*j)%4]!;
      c.fillRect(i*64+(j%2)*32+1,j*64+1,62,62);
    }
  });
  stoneTiles.wrapS=stoneTiles.wrapT=RepeatWrapping;
  const apronMaterial=new MeshStandardMaterial({map:stoneTiles,roughness:.96});
  const bandMaterial=new MeshStandardMaterial({color:0xd5d1c7,roughness:.88});
  for(const [near,far,material] of [[31.19,38,apronMaterial],[38,40.9,bandMaterial],[40.9,42.5,apronMaterial]] as const){
    const geo=new PlaneGeometry(20,far-near);
    const uv=geo.getAttribute('uv');
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*20/2.8,uv.getY(i)*(far-near)/2.8);
    const strip=new Mesh(geo,material);
    strip.rotation.x=-Math.PI/2;strip.position.set(-46,.052,(near+far)/2);
    strip.receiveShadow=true;root.add(strip);
  }
  const direction=texture(256,160,c=>{
    c.fillStyle='#216db2';c.fillRect(0,0,256,160);c.fillStyle='#fff';
    c.fillRect(26,62,128,36);c.beginPath();c.moveTo(148,24);c.lineTo(231,80);c.lineTo(148,136);c.fill();
  });
  block(-77,0,35.1,.065,2.2,.065,trim);
  block(-77,1.89,35.1,.76,.48,.08,frame);
  panel(.74,.46,-77,2.13,35.15,0,direction);
  for(const [signX,signZ,number] of [[96.9,44.75,'10'],[-86.2,29.5,'9']] as const){
    block(signX,0,signZ,.56,1.47,.34,trim);
    const parking=texture(256,640,c=>{
      c.fillStyle='#dedbcf';c.fillRect(0,0,256,640);
      c.fillStyle='#175b98';c.fillRect(18,18,220,215);
      c.textAlign='center';c.font='bold 193px sans-serif';c.fillStyle='white';c.fillText('P',128,202);
      c.fillStyle='#49483e';c.font='bold 49px sans-serif';c.fillText('停車場',128,310);
      c.font='36px sans-serif';c.fillText('Parking Lot',128,365);
      c.font='bold 150px sans-serif';c.fillStyle='#b27719';c.fillText(number,128,546);
    });
    for(const side of [-1,1])panel(.535,1.36,signX,.755,signZ+side*.176,side>0?0:Math.PI,parking);
    const side=number==='9'?-1:1;
    panel(.32,.84,signX+side*.286,.98,signZ,side*Math.PI/2,parking);
  }
  const globe=new SphereGeometry(.23,12,8);
  const light=new MeshStandardMaterial({color:0xffebc0,emissive:0xffbd62,emissiveIntensity:.68});
  for(const [x,z] of [[-82.6,26],[-64,26],[-82.6,5],[-64,5],...walkLamps,[91,7],[91,27],[111,27],[111,7]]){
    block(x,0,z,.105,3.2,.105,frame);block(x,0,z,.22,.34,.22,frame);
    block(x,3.16,z,.28,.12,.28,frame);
    const bulb=new Mesh(globe,light);bulb.position.set(x,3.44,z);root.add(bulb);
  }
}

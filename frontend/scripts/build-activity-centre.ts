import { potteryBays } from '../src/buildings/potteryLayout';
/** Rebuild the paired building from the B1, 1F, two complementary 2F and 3F drawings.
 * Plan X increases towards the activity wing; plan Y increases towards the street.
 * The two courtyard faces are registered to the existing north stair and glazed roof. */
import { writeFileSync } from 'node:fs';
import { boundarySegments, rasterize } from '../src/buildings/floorGrid';
import type { BuildingSource, FloorPlan, Rect, Space, Vec2 } from '../src/buildings/buildingTypes';

import { cooperativeEntrance as coop, cooperativeStorefront as shop, cooperativeFixtures } from '../src/buildings/cooperativeEntrance';
import { basementHallFront, postLeft, postDepthOffset } from '../src/buildings/postOfficeLayout';
import { clubCorner, racingOffice, sortingBins } from '../src/buildings/basementClubLayout';
import { healthCenter } from '../src/buildings/healthCenterLayout';
import { ga107 } from '../src/buildings/ga107Layout';
import { hallGlazing, lakesideEntrances as lakeDoors } from '../src/buildings/lakesideEntrances';
import { bookshopExit } from '../src/buildings/bookshopExit';
import { stairClosures } from '../src/buildings/stairClosures';
import { bookshopFlight, oppositeX, rear, turn, nose, axisZ, radius, stairLevels } from '../src/buildings/bookshopStair';
const levels = [['B1',stairLevels[0]],['1F',stairLevels[1]],['2F',stairLevels[2]],['3F',stairLevels[3]]] as const;
// Plan X of the B1 side wall at world (54.7, 164.8), rounded to the floor grid.
const basementSideWallX=clubCorner.wallX;
const bookshopWell: Rect = [-26,10,0,15.6];
// Pond-side grade cut, ending inland of the curved stone bank of Yunmeng Lake.
const pondCourt:Rect=[-32,-17.5,56,2];
const source: BuildingSource = {
  id:'activity-centre', name:'學生活動中心暨表演廳', osmReplaces:['學生活動中心','表演廳'],
  transform:{angleDeg:Math.atan2(6.28,-35.17)*180/Math.PI,planCentroid:[0,0],worldCentroid:[128.18,168.83]},
  floorHeight:3.6, levels:levels.map(([id,elevation])=>({id,elevation,built:true})),
  floors:{},shell:{},directory:[],undergroundLevel:'B1',style:{clerestory:false,windows:true},
  // The lake terrain cut includes the full B1 footprint of both wings.
};
for(const [index,[id,base]] of levels.entries()) {
  const height=(levels[index+1]?.[1]??10.8)-base;
  const f:FloorPlan={bandTop:height,spaces:[],openings:[],signs:[],extras:{items:[],colliders:[]}};
  const space=(name:string, kind:Space['kind'], rects:Rect[], other:Partial<Space>={})=>{
    f.spaces.push({id:id+'-'+f.spaces.length,name,kind,ceiling:height,rects,...other});
  };
  // The auditorium and club wings have different depths on the pond side.
  const westEdge=id==='1F'?37.3:36;
  const west:Rect[]=[[westEdge,0,88,25],[40,-8,75,0],[46,25,86,29],[39,0,82,28]];
  // On 1F the bookshop facade continues the inside face of the plaza stair wall.
  const wingEdge=id==='1F'?-1.3:0;
  const east:Rect[]=[[-59,-5,wingEdge,25],[-55,-10,-5,-5],[-40,-15,-16,-10],[-58,25,-6,30]];
  if(id==='2F'){
    // Set the upper wing behind the glazed lake bay, retaining the room row at z=-6.
    east.splice(1,2,[-55,-10,-22,-5],[-40,-15,-22,-10],[-22,-6,-2,-5]);
  }
  // Lay out the open court first so enclosed rooms and wings keep their footprint.
  if(id==='B1') {
    space('湖側下沉廣場','lobby',[pondCourt],{group:'hall',noCeiling:true,standardFloor:true});
    // The covered walkway in front of the auditorium is outdoors, including its return.
    space('表演廳戶外走道','corridor',east.splice(1,2),{group:'hall',standardFloor:true});
  }
  if(id==='3F') {
    space('三樓連廊','corridor',[[-33,3,0,27],[36,2,68,26]],{group:'hall'});
  } else space('兩翼走廊','corridor',[...west,...east],{group:'hall'});
  // Carry the street corner back to the existing wing on every level.
  // Room rectangles below still take precedence over the shared circulation.
  space('西翼街側轉角','corridor',[[42.08,25,55.28,30.05]],{group:'hall'});
  if(id==='B1') space('地下一樓中央通廊','lobby',[[0,2,36,hallGlazing.z]],{group:'hall'});
  if(id==='2F'||id==='3F') {
    // 2F, street side (使用者 2026-12-24：移除這根橫樑): no bridge over the court, only its two ends, which lead
    // from the wings onto the galleries (activityComplex.ts).
    space('中庭前後連橋','corridor',[[0,2.5,36,5],...(id==='2F'?[[0,17,3.6,20],[32.4,17,36,20]] as Rect[]:[[0,17,36,20]] as Rect[])],{group:'hall',noCeiling:true});
  }
  const room=(code:string,r:Rect,opts:Partial<Space>={})=>space(code+' 室','room',[r],{code,...opts});
  const row=(codes:string[],x0:number,x1:number,y0:number,y1:number)=>{
    const step=(x1-x0)/codes.length;
    codes.forEach((code,i)=>room(code,[+(x0+i*step).toFixed(1),y0,+(x0+(i+1)*step).toFixed(1),y1]));
  };
  const column=(codes:string[],x0:number,x1:number,y0:number,y1:number)=>{
    const step=(y1-y0)/codes.length;
    codes.forEach((code,i)=>room(code,[x0,+(y0+i*step).toFixed(1),x1,+(y0+(i+1)*step).toFixed(1)]));
  };
  if(id==='B1'){
    room('B131',[-29,19,-2,27],{name:'員生消費合作社 B131'});
    room('B35',[-29,-.1,-22,basementHallFront]);
    space('A5 廁所前廊','corridor',[[-29,-2.5,-25.4,-.1]],{group:'A5 washrooms'});
    space('A5 女廁','toilet',[[-29,-5,-25.4,-2.5]]);
    space('A5 男廁','toilet',[[-25.4,-5,-22,-.1]]);
    room('B34',[-22,-5,-12,basementHallFront]);
    room('B33',[-12,-5,-2,basementHallFront],{name:'雲院書城二手書店',glazedDoor:true,doubleLeaf:true});
    room('B133',[postLeft,2+postDepthOffset,7.5+postLeft,basementHallFront],{name:'B133 自助郵局'});room('B32b',[7.5+postLeft,2,15,basementHallFront],{name:'熱音社',glazedDoor:true});room('B104',[19,2,37,basementHallFront],{name:'GA B104 陶藝社'});
    room('B05',[racingOffice.left,-5,racingOffice.right,basementHallFront],{name:'雲科大方程式賽車隊辦公室',glazedDoor:true});
    room('B106',[racingOffice.right,-5,62.85,basementHallFront],{name:'GA B106 會議室'});
    room('B07',[62.85,-5,72,basementHallFront]);
    room('B08',[75,4,87,25]);row(['B101','B102','B03'],40,72,19,27);
    // A1 washrooms fill the former service gap all the way to B101.
    space('A1 廁所前廊','corridor',[[36,19,40,21.8]],{group:'A1 washrooms'});
    space('A1 男廁','toilet',[[34,19,36,25]],{code:'B10',ceiling:2.4});
    space('A1 女廁','toilet',[[36,21.8,37.9,25]],{code:'B09'});
    space('A1 無障礙廁所','toilet',[[37.9,21.8,40,25]]);
    row(['B37','B40','B39'],-43,-33,-5,1);
  } else if(id==='1F'){
    room('133',[-56,19,-36,28]);row(['135','134'],-55,-40,26,29);
    room('131',[-23,19,-2,28]);room('132',[-21,-6,-7,5]);room('140',[-6,-4,-2,5]);
    row(['137','138'],-33,-25,-4,1);
    space('GA107 教室','room',[[38,-3,59,7],[ga107.left,6,ga107.right,7]],{code:'107'});
    space('中庭拉簾教室','room',[[westEdge,2,42,6.8]]);
    room('109',[60,-3,65,6]);
    room('110',[67,-4,74,1]);room('108',[66,2,82,8]);
    row(['111','112','113','114','115'],66,87,10,14);
    room('106',[65,17,86,25]);room('101',[42,19,55,25],{name:'101 辦公室'});
    column(['102','103'],westEdge,41,18,24);row(['104','105'],43,54,25,28);
    room('117',[55,19,58.4,23]);room('116',[58.4,19,60,23]);
    space('A6 廁所前廊','corridor',[[56.9,23,60,25.9]],{group:'washroom lobby'});
    space('A6 無障礙廁所','toilet',[[55,23,56.9,25.9]]);
    space('A6 男廁','toilet',[[55,25.9,57.9,28]]);
    space('A6 女廁','toilet',[[57.9,25.9,60,28]]);
  } else if(id==='2F'){
    row(['209','210','211','212','213','214','215','216','217','218'],40,75,-7,-1);
    row(['202','203','204','205','206','207','208'],42,63,2,7);
    column(['219','220','221','222','223','224','225','226'],66,74,6,25);
    column(['227','228','229','230','231','232','233','234','235'],78,86,3,25);
    room('201',[40,18,53,26]);room('200',[61,21,65,25]);
    row(['236','237'],54,60,22,27);room('238',[54,18,60,20]);
    row(['254','255','256','252','251','250','249','248','246'],-33,-2,-6,0);
    row(['253','247'],-28,-5,3,7);row(['245','244'],-56,-35,17,21);
    row(['243','242'],-56,-35,24,29);room('241',[-25,16,-5,20]);room('240',[-22,23,-5,28]);
  } else {
    row(['333','332','331'],-32,-1,21,27);row(['301','302'],38,67,19,26);
    room('303',[30,9,36,17]);
  }
  const extras=f.extras!;
  const box=(x:number,z:number,y:number,w:number,h:number,d:number,kind:'riser'|'stage'|'partition'='riser')=>{
    extras.items.push({kind,x,z,y,ry:0,sx:w,sy:h,sz:d,tint:0});
    extras.colliders.push({c:[x,y+h/2,z],h:[w/2,h/2,d/2]});
  };
  if(id==='1F'||id==='B1'){
    space('表演廳觀眾席','room',[[-57,-4,-36,16]],{code:id==='1F'?'表演廳':'地下觀眾席',noCeiling:true,group:'auditorium'});
    if(id==='B1') {
      box(-46.5,-1.8,0,18,.65,3.4,'stage');
      // One auditorium spanning B1 and 1F: a low stage, a raked house and
      // two aisles of half-steps up to the street-side rear lobby.
      box(-46.5,-3.2,.65,17,2.8,.22,'stage');
      for(let row=0;row<12;row++) {
        const z=.5+row*1.22, y=(row+1)*.30;
        box(-46.5,z,0,15.2,y,1.22);
        for(const x of [-55.3,-37.7]) {
          box(x,z-.305,0,2.4,y-.15,.61);box(x,z+.305,0,2.4,y,.61);
        }
        for(let seat=0;seat<12;seat++) extras.items.push({kind:'chair',x:-53.4+seat*1.2+(seat>=6?.4:0),
          y,z,ry:0,sx:1,sy:1,sz:1,tint:.35});
      }
      box(-46.5,15.3,0,20,3.6,1.4);
    } else {
      space('Auditorium opening','void',[[-56.8,-3.8,-36.2,14.6]],{noCeiling:true,customEdge:true,ceiling:height+.1,group:'auditorium'});
    }
  }
  if(id==='2F') space('觀眾席上方挑空','void',[[-57,-4,-36,16]],{noCeiling:false});
  if(id==='B1') {
    for (const {x,z} of lakeDoors.entries) {
      const {clearWidth, height:leafHeight, span, label} = lakeDoors;
      f.openings.push({kind:'open', a:[x-clearWidth/2,z], b:[x+clearWidth/2,z],
        automatic:true, frame:'dark', leafHeight, label});
      const sideWidth = (span-clearWidth)/2;
      for (const side of [-1,1]) {
        const panelX=x+side*(clearWidth+sideWidth)/2;
        extras.colliders.push({c:[panelX,leafHeight/2,z+.10],h:[sideWidth/2,leafHeight/2,.04]});
      }
    }
    // The lakeside lawn continues at plaza level.
    // Glazed bays and structural piers below the original 1F terrace.
    for(const x of [1,7,13,21,27,34]) box(x,1.82,0,.50,height,.5,'partition');
    for(const [left,right] of [[1.25,6.75],[7.25,12.75],[21.25,26.75],[27.25,33.75],[34.25,37]]){
      extras.colliders.push({c:[(left+right)/2,height/2,1.84],h:[(right-left)/2,height/2,.09]});
    }
  }
  if(id==='1F') {
    box(-46,31.2,2.5,13,.32,2.8,'stage');
  }
  const concreteBox=(x:number,z:number,y:number,w:number,h:number,d:number)=>
    box(x,z,y,w,h,d,'partition');
  // At the entrance the well meets the wall between the two doors. Only
  // the far end has a cross passage, behind the paired stair flights.
  if(id!=='B1') space('書城通高樓井','void',[[bookshopWell[0],bookshopWell[1],wingEdge,bookshopWell[3]]],
    {noCeiling:true,customEdge:true,ceiling:height+.12});
  // Retain a balcony over each shop entrance and the cross-gallery behind the stair.
  const galleryCuts:Rect[]=[[-26,7,-11,10],[-26,15.6,-11,19]];
  if(id==='1F') space('挑空走道','corridor',galleryCuts,{group:'hall',noCeiling:true,ceiling:height+.12});
  if(index>=2) space('走道上方挑空','void',galleryCuts,{customEdge:true,noCeiling:true,ceiling:height+.12});
  space('樓梯後方橫廊','corridor',[id==='B1'?[-29,7,-26,19]:[-29,3,-26,23]],{group:'hall'});
  if(id==='1F') {
    // The rear wall turns the bookstore aisle into a single straight exit passage.
    space('書城出口走廊','corridor',[[-29,19,-23,24.5],[-29,24.5,-23,30]],{group:'hall'});
    concreteBox(-29.1,16.5,0,.2,height,27);
    // Room 131 already provides the left-hand wall up to z=28.
    concreteBox(-22.91,29,0,.18,height,2);
    const {x,z,width,slidingWidth}=bookshopExit;
    const sideWidth=(width-slidingWidth)/2;
    for(const side of [-1,1]) extras.colliders.push({
      c:[x+side*(slidingWidth+sideWidth)/2,1.2,z+.06],h:[sideWidth/2,1.2,.04]
    });
    // The restroom foyer is the blind end of the gallery behind the stairs.
    space('洗手間前廊','corridor',[[-29,4,-22.2,6.7]],{group:'hall'});
    space('男廁','toilet',[[-29,1,-26.8,4]]);
    space('無障礙廁所','room',[[-26.8,1,-24.4,4]]);
    space('女廁','toilet',[[-24.4,1,-22.2,4]]);
    concreteBox(-22.15,5.35,0,.1,height,2.7);
    extras.colliders.push({c:[-22.48,.72,6.03],h:[.25,.72,.25]});
    extras.colliders.push({c:[-22.35,height/2,6.52],h:[.15,height/2,.16]});
    for(const x of [-28.2,-23.2]) extras.colliders.push({c:[x-.48,1.035,3.46],h:[.033,1.035,.51]});
    for(const x of [-28,-25.6,-23.25]){
      extras.colliders.push({c:[x,.34,1.61],h:[.24,.34,.35]});
      extras.colliders.push({c:[x+.69,.83,2.18],h:[.21,.075,.24]});
    }
    concreteBox(wingEdge-.08,12.8,0,.16,height,5.6);
    concreteBox((-2+wingEdge)/2,19,0,2+wingEdge,height,.16);
    // The shop looks across the well toward the bookshop. Keep the
    // corridor wall on both sides of its full-width glazed frontage.
    space('萊爾富','lobby',[[-11,0,-3,6.7]],{});
    concreteBox(-18.5,6.7,0,15,height,.16);
    concreteBox((-3+wingEdge)/2,6.7,0,3+wingEdge,height,.16);
    f.blankWalls=[{a:[wingEdge,-5],b:[wingEdge,25]}];
  }
  // Both flights meet the rear gallery at storey height and share a half-storey turn.
  const stairSolid=(x:number,z:number,bottom:number,w:number,h:number,d:number)=>{
    for(const cx of [x,oppositeX(x)]) extras.colliders.push({c:[cx,bottom+h/2,z],h:[w/2,h/2,d/2]});
  };
  if(index<3){
    const half=height/2;
    stairSolid((rear+turn)/2,axisZ,0,turn-rear,height,.18);
    for(const returning of [false,true]) for(const step of bookshopFlight(height,returning)){
      stairSolid(step.x,step.z,step.top-.20,step.depth,.20,radius);
      const edge=axisZ+(returning?-radius:radius);
      stairSolid(step.x,edge,step.top,step.depth,.92,.09);
    }
    stairSolid((turn+nose)/2,axisZ,half-.20,nose-turn,.20,2*radius);
    for(let i=0;i<32;i++){
      const dz=2*radius/32, offset=-radius+(i+.5)*dz;
      const reach=Math.sqrt(radius*radius-offset*offset);
      stairSolid(nose+reach/2,axisZ+offset,half-.20,reach,.20,dz);
      stairSolid(nose+reach,axisZ+offset,half,.12,.96,dz);
    }
    for(const side of [-1,1]) stairSolid((turn+nose)/2,axisZ+side*radius,half,nose-turn,.96,.12);
  }
  if(id==='B1'){
    // Align with B39 at X -33. B131 supplies the opposite return to the back wall.
    f.partitions=[{axis:'v',at:-33,from:1,to:27.1},{axis:'h',at:27,from:-33.1,to:-29}];

    // The basement wall sits farther back than the counselling frontage above.
    concreteBox(basementSideWallX,13,0,.14,height,12);
    const {frontX,wallX,frontZ,endZ}=clubCorner;
    for(const bin of sortingBins) extras.colliders.push({
      c:[frontX-.05-bin.d/2,bin.h/2,bin.z],h:[bin.d/2,bin.h/2,bin.w/2]});
    extras.colliders.push({c:[(frontX+wallX)/2,height/2,(frontZ+endZ)/2],
      h:[(wallX-frontX)/2,height/2,(endZ-frontZ)/2]});
    stairSolid((rear+turn)/2,axisZ+radius+.32,0,turn-rear,.68,.64);
    stairSolid(nose,axisZ,0,2.2,.50,radius*1.9);
  } else {
    const guard=(x0:number,z0:number,x1:number,z1:number)=>{
      const w=Math.abs(x1-x0),d=Math.abs(z1-z0),x=(x0+x1)/2,z=(z0+z1)/2;
      concreteBox(x,z,0,w||.11,.73,d||.11);
      concreteBox(x,z,.94,w||.065,.065,d||.065);
      const n=Math.ceil((w+d)/2.2);
      for(let i=0;i<n;i++) concreteBox(x0+(x1-x0)*(i+.5)/n,z0+(z1-z0)*(i+.5)/n,.73,.055,.22,.055);
    };
    for(const [edge,setback] of [[10.03,7],[15.57,19]]){
      guard(westEdge,edge,oppositeX(rear),edge);
      guard(oppositeX(rear),edge,oppositeX(rear),axisZ+(edge<axisZ?-radius:radius));
      // Close the exposed rear lip only as far as the outer stair stringer.
      guard(rear,edge,rear,axisZ+(edge<axisZ?-radius:radius));
      if(index===1) guard(rear,edge,wingEdge,edge);
      else {
        guard(-11,edge,wingEdge,edge);
        guard(-11,edge,-11,setback);
        guard(rear,setback,-11,setback);
        guard(rear,edge,rear,setback);
      }
    }
  }
  if(id==='1F') {
    for(const {x,y,z,width,acrossX} of stairClosures){
      // Extend below the tread and above jump height, clear of the next flight.
      extras.colliders.push({c:[x,y-base+.94,z],h:[acrossX?width/2:.06,1.08,acrossX?.06:width/2]});
    }
    // Fixtures sit against the bookshop wall, leaving the route beside the rail clear.
    for(const [x,width] of [[-4,2.8],[-9,2.4],[-14,2.4]]) {
      extras.colliders.push({c:[x,.48,18.45],h:[width/2,.48,.39]});
    }
  }
  if(id==='B1') {
    // Flush room fronts along both gallery axes, including the gaps between rooms.
    const left=coop.x-coop.width/2, right=coop.x+coop.width/2;
    space('合作社入口前廊','corridor',[[left,coop.apronFront,right,coop.z]],{group:'hall',noCeiling:true});
    space('員生消費合作社','corridor',[[left,coop.z,right,7]]);
    const {z,back,centers,width,clear,piers}=hallGlazing;
    space('大廳玻璃門內側','corridor',[[hallGlazing.left,z,hallGlazing.right,back]],{group:'hall'});
    const barrier=(x:number,depth:number,w:number,d:number)=>
      extras.colliders.push({c:[x,height/2,depth],h:[w/2,height/2,d/2]});
    let start:number=hallGlazing.left;
    for(const x of centers){
      const left=x-clear/2;
      barrier((start+left)/2,z,left-start,.16);
      f.openings.push({kind:'open',a:[left,z],b:[x+clear/2,z],automatic:true,
        frame:'dark',leafHeight:lakeDoors.height,label:lakeDoors.label});
      start=x+clear/2;
      barrier(x,back-.18,width,.14);
      for(const side of [-1,1])barrier(x+side*width/2,(back+z)/2,.14,back-z);
    }
    barrier((start+hallGlazing.right)/2,z,hallGlazing.right-start,.16);
    for(const x of piers)barrier(x,z-.14,.62,.5);
    barrier(-24.76,18.81,1.42,.35);
    // Keep a floor-plan boundary at the A5 sensor, continuous with the main hall.
    space('A5出口前廊','corridor',[[-33,-5,-29,7]],{group:'hall'});
    space('地下連續通廊','corridor',[[-36,7,40,z]],{group:'hall'});
    space('書城下方中庭','lobby',[bookshopWell],{group:'hall',noCeiling:true});
  }
  const westRear=oppositeX(rear);
  space('西翼雙側走廊','corridor',[[westEdge,7,westRear,10],[westEdge,15.6,westRear,19],
    [westRear,7,westRear+3,19]],{group:'hall'});
  if (id==='B1') {
    // The surveyed end point (58.5, 154.7) lies at plan (66.11, 26.16).
    // Extend into B03 so the room boundary supplies both returns and the end wall.
    const left=63, right=basementSideWallX, mouth=19, end=26.2;
    space('輔導中心地下室走道','corridor',[[left,mouth,right,end]],{group:'hall'});
    (f.blankWalls??=[]).push({a:[left,mouth],b:[left,end]},
      {a:[left,end],b:[right,end]}, {a:[right,mouth],b:[right,end]});
  }
  const westWell:Rect=[westEdge,10,westRear,15.6];
  if(id==='B1') space('西翼下層中庭','lobby',[westWell],{group:'hall',noCeiling:true});
  else space('西翼通高樓井','void',[westWell],{noCeiling:true,customEdge:true,ceiling:height+.12});
  // Doors on the longest available wall facing circulation. A nested service
  // room (e.g. 134/135) may instead connect through its adjoining parent.
  const grid=rasterize(f.spaces), edges=boundarySegments(grid);
  const connected=new Set(f.spaces.flatMap((s,i)=>s.kind==='corridor'||s.kind==='lobby'?[i]:[]));
  const pending=new Set(f.spaces.flatMap((s,i)=>s.kind==='room'&&s.code!=='107'&&s.name!=='無障礙廁所'&&s.name!=='中庭拉簾教室'?[i]:[]));
  const open=(axis:string,at:number,mid:number,width:number,kind:'door'|'open'|'exit',label:string)=>{
    const pt=(t:number):Vec2=>axis==='v'?[at,t]:[t,at];
    f.openings.push({kind,a:pt(mid-width/2),b:pt(mid+width/2),label});
  };
  while(pending.size) {
    const before=pending.size;
    for(const i of pending) {
      const edge=edges.filter(e=>e.to-e.from>=1.3&&((e.a===i&&connected.has(e.b))||(e.b===i&&connected.has(e.a))))
        .sort((a,b)=>(b.to-b.from)-(a.to-a.from))[0];
      if(!edge)continue;
      open(edge.axis,edge.at,(edge.from+edge.to)/2,1.2,'door',f.spaces[i]!.name);
      connected.add(i);pending.delete(i);
    }
    if(before===pending.size)throw Error('Unreachable rooms: '+[...pending].map(i=>f.spaces[i]!.name));
  }
  // Upper bridge edges remain open to both wings. At ground level the court
  // itself is the exterior platform, entered at the mouths of both corridors.
  if(id==='1F') {
    const {x,z,width,slidingWidth,slidingHeight}=bookshopExit;
    f.openings.push({kind:'exit',a:[x-slidingWidth/2,z],b:[x+slidingWidth/2,z],label:'A10出口',frame:'dark',automatic:true,leafHeight:slidingHeight});
    for(const side of [-1,1]) open('h',z,x+side*(width+slidingWidth)/4,(width-slidingWidth)/2,'open','');

    open('h',4,-28.2,1.05,'door','男廁');
    open('h',4,-25.35,1.18,'door','無障礙廁所');
    open('h',4,-23.2,1.05,'door','女廁');
    // Only the middle pair slides. The shop supplies the fixed glass on each side.
    for(const x of [-9.51,-4.49]) open('h',6.7,x,2.98,'open','');
    f.openings.push({kind:'exit',a:[-8.02,6.7],b:[-5.98,6.7],label:'',
      automatic:true,frame:'dark',leafHeight:1.97});
    for(const [z,label] of [[8.4,'翼廊'],[17.4,'雲院書城']] as const) {
      f.openings.push({kind:'exit',a:[wingEdge,z-.90],b:[wingEdge,z+.90],
        automatic:true,frame:'dark',leafHeight:2.08,label});
      f.openings.push({kind:'exit',a:[westEdge,z-.90],b:[westEdge,z+.90],
        automatic:true,frame:'dark',leafHeight:2.08,label:z===17.4?'A12出口':'中庭入口'});
    }
    // Turn the glazed gallery bay into a single-entry office. The two
    // adjoining rooms have their own entrances from the rear passage.
    const officeDoor=f.openings.find(o=>o.label==='101 辦公室')!;
    Object.assign(officeDoor,{kind:'exit',a:[47.4,19],b:[48.6,19],frame:'dark',automatic:true,leafHeight:2.08});
    for(const [name,x,z] of [['104 室',45.75,28],['105 室',51.25,28],['117 室',57.62,23],['116 室',59.20,23]] as const){
      const door=f.openings.find(o=>o.label===name)!;
      door.a=[x-.6,z];door.b=[x+.6,z];
    }
    // Close the outer edge of the opposite gallery. Keep the crossing at x=62 open.
    for(const [a,b] of [...ga107.doors,...ga107.windows]){
      open('h',ga107.wallZ,(a+b)/2,b-a,'open','');
      extras.colliders.push({c:[(a+b)/2,height/2,ga107.wallZ],h:[(b-a)/2,height/2,.055]});
    }
    // Across from the stair the outer wall follows the cross-gallery to room 106.
    // Across the stair landing, the exhibit closes the end and the glazed
    // counselling reception remains visible through a fixed, blocked doorway.
    concreteBox(63.5,6.94,0,3.05,height,.12);
    for(const [a,b] of [[7,8.18],[9.82,17]])concreteBox(65,(a+b)/2,0,.14,height,b-a);
    extras.colliders.push({c:[65,1.17,9],h:[.065,1.17,.82]});
    concreteBox(66.65,8.04,0,3.3,height,.1);
    concreteBox(66.65,9.96,0,3.3,height,.1);
    concreteBox(68.3,9,0,.12,height,2);
    extras.colliders.push({c:[63.5,.24,7.18],h:[1.47,.24,.18]});
    extras.colliders.push({c:[64.65,.38,7.69],h:[.21,.38,.21]});
    // The noticeboard passage runs between rooms 116 and 106. Continue each
    // side wall from the back of its room to the end wall of the building.
    open('v',60,24.05,1.40,'open','廁所前廊');
    open('v',56.9,24.05,1.15,'door','無障礙廁所');
    open('h',25.9,57.38,.92,'door','男廁');
    open('h',25.9,59.05,1.0,'door','女廁');
    for(const [x,z] of [[55.48,25.27],[55.64,27.40],[58.36,27.40]]){
      extras.items.push({kind:'toilet',x,y:0,z,ry:Math.PI,sx:1,sy:1,sz:1,tint:0});
      extras.colliders.push({c:[x,.21,z],h:[.23,.21,.34]});
    }
    extras.colliders.push({c:[60.47,.48,27.66],h:[.46,.48,.47]});
    extras.colliders.push({c:[60.30,.55,20.95],h:[.29,.55,.24]});
    concreteBox(60,28.5,0,.14,height,1);
    concreteBox(65,27,0,.14,height,4);
    const {exitX,exitZ,exitWidth,scaleX,scaleZ}=healthCenter;
    f.openings.push({kind:'exit',a:[exitX-exitWidth/2,exitZ],b:[exitX+exitWidth/2,exitZ],
      frame:'dark',automatic:true,leafHeight:2.08,label:'A6出口'});
    for(const side of [-1,1]){
      const a=exitX+side*exitWidth/2,b=exitX+side*2.45;
      open('h',exitZ,(a+b)/2,Math.abs(b-a),'open','');
      extras.colliders.push({c:[(a+b)/2,1.18,exitZ],h:[Math.abs(b-a)/2,1.18,.055]});
    }
    extras.colliders.push({c:[scaleX,.045,scaleZ],h:[.29,.045,.26]});
    extras.colliders.push({c:[64.20,.88,25.62],h:[.54,.88,.54]});
    for(const x of [44.4,51.6]){
      for(const z of [21,23.5]){
        extras.items.push({kind:'table',x,y:0,z,ry:0,sx:1.75,sy:.75,sz:.84,tint:.32});
        extras.items.push({kind:'chair',x,y:0,z:z+.65,ry:0,sx:1,sy:1,sz:1,tint:.24});
        extras.colliders.push({c:[x,.375,z],h:[.875,.375,.42]});
      }
    }
    for(const x of [46.5,48.1,49.7]){
      extras.items.push({kind:'shelf',x,y:0,z:24.67,ry:0,sx:1.5,sy:1.72,sz:.46,tint:.28});
      extras.colliders.push({c:[x,.86,24.67],h:[.75,.86,.23]});
    }
    // The locker bank covers room 102's gallery wall; use its east jamb in the side passage.
    const lockerRoomDoor=f.openings.find(o=>o.label==='102 室')!;
    lockerRoomDoor.a=[41,19.35];lockerRoomDoor.b=[41,20.55];
    for(const [left,right] of [[43.6,47.25],[48.75,53.7]]){
      open('h',19,(left+right)/2,right-left,'open','教室窗');
      extras.colliders.push({c:[(left+right)/2,height/2,19],h:[(right-left)/2,height/2,.045]});
    }
    for(const [x,w,z,d,h] of [[39.96,4.80,18.78,.44,1.72],[42.87,.82,18.90,.20,2.05],
      [51.3,3.9,18.76,.48,.78],[54.7,1.55,18.90,.20,1.25],[57.7,4.1,19,.12,2.4]]){
      extras.colliders.push({c:[x,h/2,z],h:[w/2,h/2,d/2]});
    }
    // Fixed glazing is recessed into the opening between the two sensors.
    open('v',westEdge,12.9,3.88,'open','展示窗');
    extras.colliders.push({c:[westEdge,1.15,12.9],h:[.075,1.15,1.94]});
    (f.blankWalls??=[]).push({a:[westEdge,0],b:[westEdge,23]});
  }
  if(id==='B1'){
    for(const {x,z,w,d,h} of cooperativeFixtures)
      extras.colliders.push({c:[x,h/2,z],h:[w/2,h/2,d/2]});
    // The classroom by the B1 whiteboard has a permanently closed frontage.
    f.openings=f.openings.filter(o=>o.label!=='B07 室' && o.label!=='GA B106 會議室');
    f.openings=f.openings.filter(o=>o.label!=='GA B104 陶藝社');
    for(const [left,right] of potteryBays){
      open('h',basementHallFront,(left+right)/2,right-left,'open','');
      extras.colliders.push({c:[(left+right)/2,height/2,basementHallFront],h:[(right-left)/2,height/2,.08]});
    }
    const officeDoor=f.openings.find(o=>o.label==='雲科大方程式賽車隊辦公室')!;
    const {frontDoor,backDoor,doorWidth}=racingOffice;
    officeDoor.a=[frontDoor-doorWidth/2,basementHallFront];officeDoor.b=[frontDoor+doorWidth/2,basementHallFront];
    open('h',basementHallFront,backDoor,doorWidth,'door','工廠');
    const clubDoor=f.openings.find(o=>o.label==='熱音社')!;
    clubDoor.a=[7.18,basementHallFront];clubDoor.b=[8.20,basementHallFront];
    open('h',basementHallFront,10.64,2.36,'open','');
    extras.colliders.push({c:[10.64,1.18,basementHallFront],h:[1.18,1.18,.07]});
    (f.blankWalls??=[]).push({a:[7.5+postLeft,basementHallFront],b:[15,basementHallFront]});
    for(const [x,z,w,d,h] of [[10.65,6.38,2.14,.83,.82],[8.47,3.35,1.64,1.35,1.05],
      [14.4,3.35,.64,1.74,1.64],[12.6,2.47,1.16,.48,.69]])
      extras.colliders.push({c:[x,h/2,z],h:[w/2,h/2,d/2]});
    const postDoor=f.openings.find(o=>o.label==='B133 自助郵局')!;
    Object.assign(postDoor,{kind:'exit',a:[3+postLeft,basementHallFront],b:[4.8+postLeft,basementHallFront],automatic:true,frame:'dark',leafHeight:2.4});
    for(const x of [2.4+postLeft,5.4+postLeft]){
      open('h',basementHallFront,x,1.2,'open','');
      extras.colliders.push({c:[x,1.2,basementHallFront],h:[.60,1.2,.06]});
    }
    (f.blankWalls??=[]).push({a:[postLeft,basementHallFront],b:[7.5+postLeft,basementHallFront]});
    for(const [x,z,w,d,h] of [[.46,3.8,.66,1.06,1.9],[3.85,2.29,3.68,.38,1.88],
      [1.26,5.48,.46,.48,.84],[1.27,4.68,.42,1.08,2.02]])
      extras.colliders.push({c:[x+postLeft,h/2,z+postDepthOffset],h:[w/2,h/2,d/2]});
    // The frosted B101/B102 fronts are fixed. Keep the full wall as their collider.
    f.openings=f.openings.filter(o=>o.label!=='B101 室' && o.label!=='B102 室');
    open('h',19,38.95,1.6,'open','A1 廁所前廊');
    open('v',36,20.7,1.18,'open','男廁');
    open('h',21.8,37.12,1.18,'open','女廁');
    open('h',21.8,38.65,1.24,'open','無障礙廁所');
    (f.blankWalls??=[]).push({a:[34,19],b:[40,19]});
    extras.items.push({kind:'hydrant',x:37.52,y:.27,z:18.735,ry:0,sx:.88,sy:.85,sz:1,tint:0});
    extras.colliders.push({c:[37.52,.95,18.735],h:[.33,.68,.125]},
      {c:[39.57,.76,21.38],h:[.26,.76,.27]});
    for(const [x,wall] of [[35,34],[36.95,36],[38.95,40]]){
      const side=wall<x?1:-1;
      extras.items.push({kind:'toilet',x,y:0,z:24.46,ry:0,sx:1,sy:1,sz:1,tint:0},
        {kind:'sink',x:wall+side*.38,y:0,z:22.62,ry:-side*Math.PI/2,sx:1,sy:1,sz:1,tint:0},
        {kind:'mirror',x:wall+side*.14,y:1.11,z:22.62,ry:0,sx:.03,sy:.82,sz:.72,tint:0});
      extras.colliders.push({c:[x,.24,24.46],h:[.3,.24,.3]},
        {c:[wall+side*.38,.43,22.62],h:[.28,.43,.32]});
    }
    // Continuous outside wall along the A5 approach. Keep the automatic exit.
    const sealed=new Set(['B34 室','B37 室','B40 室','B39 室']);
    f.openings=f.openings.filter(o=>!sealed.has(o.label??''));
    Object.assign(f.openings.find(o=>o.label==='B35 室')!,{a:[-22,2.4],b:[-22,3.6]});
    open('v',-29,-1.3,1.7,'open','廁所前廊');
    open('h',-2.5,-26.8,1.2,'open','女廁');
    open('v',-25.4,-1.3,1.2,'open','男廁');
    for(const [x,z,ry] of [[-28.42,-4.32,-Math.PI/2],[-28.42,-3.18,-Math.PI/2],
      [-24.78,-4.4,Math.PI],[-23.7,-4.4,Math.PI],[-22.62,-4.4,Math.PI]]){
      extras.items.push({kind:'toilet',x,y:0,z,ry,sx:1,sy:1,sz:1,tint:0});
      extras.colliders.push({c:[x,.24,z],h:[.29,.24,.29]});
    }
    for(const [wall,z] of [[-25.4,-3.75],[-22,-1.38]]){
      for(const dz of [-.30,.30])
        extras.items.push({kind:'sink',x:wall-.38,y:0,z:z+dz,ry:Math.PI/2,sx:1,sy:1,sz:1,tint:0});
      extras.items.push({kind:'mirror',x:wall-.14,y:1.12,z,ry:0,sx:.03,sy:.88,sz:1.25,tint:0});
      extras.colliders.push({c:[wall-.38,.45,z],h:[.28,.45,.60]});
    }
    for(const x of [-25.27,-24.24,-23.16,-22.13])
      extras.colliders.push({c:[x,1,-4.25],h:[.025,1,.65]});
    extras.colliders.push({c:[-28.25,1,-3.75],h:[.65,1,.025]});
    // Six equal bays: two fixed panes, paired hinged leaves, two fixed panes.
    const usedBooks=f.openings.find(o=>o.label==='雲院書城二手書店')!;
    Object.assign(usedBooks,{kind:'door',a:[-10,7],b:[-8.3,7],label:''});
    for(const [a,b] of [[-11.7,-10],[-8.3,-6.6]]){
      open('h',7,(a+b)/2,b-a,'open','');
      extras.colliders.push({c:[(a+b)/2,1.2,7],h:[(b-a)/2,1.2,.06]});
    }
    for(const x of [-11.4,-7.1])
      extras.colliders.push({c:[x,1,3.3],h:[.24,1,1.65]});
    extras.colliders.push({c:[-12.66,.24,7.34],h:[.68,.24,.24]});
    const storeDoor=f.openings.find(o=>o.label==='員生消費合作社 B131')!;
    Object.assign(storeDoor,{kind:'open',a:[shop.x+shop.doorWidth/2,shop.z],b:[shop.x-shop.doorWidth/2,shop.z],
      frame:'dark',automatic:true,leafHeight:shop.doorHeight});
    (f.blankWalls??=[]).push({a:[-29,19],b:[-2,19]});
    // The fascia spans the full-height opening above the moving leaves.
    open('h',7,coop.x,coop.width,'open','中央通廊');
    f.openings.push({kind:'open',a:[coop.x-coop.slidingWidth/2,coop.z],b:[coop.x+coop.slidingWidth/2,coop.z],
      label:'員生消費合作社',frame:'dark',automatic:true,leafHeight:coop.height});
    const sideWidth=(coop.width-coop.slidingWidth)/2;
    for(const side of [-1,1]){
      const x=coop.x+side*(coop.slidingWidth+sideWidth)/2;
      open('h',coop.z,x,sideWidth,'open','');
      extras.colliders.push({c:[x,coop.height/2,coop.z],h:[sideWidth/2,coop.height/2,.04]});
    }
  }
  if(id==='B1'){
    open('h',pondCourt[1],(pondCourt[0]+pondCourt[2])/2,pondCourt[2]-pondCourt[0],'open','湖岸草地');
    open('v',pondCourt[2],(pondCourt[1]-8)/2,-8-pondCourt[1],'open','療心園斜坡');
  }
  if(id==='3F') open('v',36,13,1.4,'door','303');
  if(id==='2F'||id==='3F') for(const y of [2.5,5,17,20]) {
    if(id==='2F'&&y>5) for(const x of [1.85,34.15]) open('h',y,x,3.5,'open','Gallery');
    else open('h',y,18,35.8,'open','Gallery');
  }
  if(id==='2F') for(const x of [3.6,32.4]) open('v',x,18.5,3,'open','Gallery');
  // The street elevations have individually framed bays. Keep the auditorium
  // entrance solid behind the fixed glass doors, with no exit portal or sensor.
  if(id!=='B1'){
    // Framed lake bays replace the default continuous window band.
    const lakeFaces=id==='3F' ? [[-33,0,3]] :
      [[40,75,-8],[75,88,0],[-59,-55,-5],[-55,-40,-10],[-40,id==='2F'?-22:-16,-15]];
    for(const [a,b,z] of lakeFaces) (f.blankWalls??=[]).push({a:[a,z],b:[b,z]});
    if(id!=='3F'){
      for(const [x,a,b] of [[40,-8,0],[75,-8,0],[-55,-10,-5],[-40,-15,-10],
        id==='2F'?[-22,-15,-6]:[-16,-15,-10]]){
        (f.blankWalls??=[]).push({a:[x,a],b:[x,b]});
      }
    }
    const returns = id==='3F' ? [[-33,3,27],[68,2,26],[42.1,26,30.1],[55.3,26,30.1]] as const
      : [[-59,-5,25],[-58,25,30],[88,0,25],[86,25,29],[55.3,29,30]] as const;
    for(const [x,z0,z1] of returns) (f.blankWalls??=[]).push({a:[x,z0],b:[x,z1]});
    const fronts = id==='3F' ? [[42,55.4,30.1],[38,68,26],[-33,0,27],[36,68,2]] as const
      : [[-58,-6,30],[42,55.4,30],[55.3,86,29],[86,88,25],[-59,-58,25]] as const;
    for(const [x0,x1,z] of fronts){
      (f.blankWalls??=[]).push({a:[x0,z],b:[x1,z]});
    }
  }
  source.floors[id]=f;source.directory.push({level:id,items:f.spaces.flatMap(s=>s.code?[s.code]:[])});
}
const path='assets-src/floorplans/活動中心/activity-centre.source.json';
writeFileSync(path,JSON.stringify(source));

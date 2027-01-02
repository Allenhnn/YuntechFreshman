import {
  DoubleSide,
  IcosahedronGeometry,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  Vector3,
  type Scene,
} from 'three';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import { mulberry32 } from '../core/math';
import { boundarySegments, rasterize } from '../buildings/floorGrid';
import { createPlanTransform } from '../buildings/planTransform';
import type { BuildingSource } from '../buildings/buildingTypes';
import type { Ring } from './campusTypes';
import { createFootBridge } from './footBridge';
import { createRoadBridge } from './roadBridge';

/**
 * 雲夢湖 (Lotus Pond, south of 學生活動中心, its arm running east between 表演廳 and 學生餐廳) and 荷花池
 * (the park between 卡璐佶 and 設計工坊), placed from the campus map onto the open ground between the
 * real buildings. Each pond cuts the ground open: the bottom shelves from the shore (ground level) to
 * about a metre deep, so you can wade in and walk back out (≈ 20° banks); water stands 0.3 m below
 * the ground with a slow ripple, a stone kerb runs round the shore, lotus leaves and flowers float on
 * it. Wading is slow; falling into 雲夢湖 makes a splash (and an achievement in the story).
 */
export interface Pond {
  name: string;
  ring: Ring;
  /** Lotus density (leaves per 100 m²). */
  lotus: number;
}

/** Where 溪流 runs into 雲夢湖's west arm: this edge is in both rings, and it is open water, not a shore. */
const MOUTH = [[-47, 243], [-53, 238]] as const;
/**
 * 溪流 west of 學生宿舍G、C、D, as 使用者 drew it on the map (2026-12-25): from the lake south, under the footpath's
 * bridge, to a rounded end. Down the east bank and back up the west one, smoothed.
 */
const streamRing = (): Ring => {
  const bank = [
    MOUTH[0], [-49.5, 256], [-53.5, 270], [-60.5, 281], [-66.3, 289], [-68, 296], [-67.8, 308], [-67.2, 320], [-69.6, 332], [-74.8, 346],
    [-77.6, 357], [-81, 363.4], [-87, 365], [-94, 361.5], [-97.4, 354], [-97, 342], [-92, 330], [-83, 316], [-78.8, 305], [-78, 293.3],
    [-76.4, 286], [-70.5, 277], [-63.5, 265], [-57.5, 251], MOUTH[1],
  ] as const;
  const line = new CatmullRomCurve3(bank.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal').getSpacedPoints(110);
  return line.flatMap((p) => [Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100]);
};

export const PONDS: readonly Pond[] = [
  {
    name: '雲夢湖',
    ring: [
      33.5, 205, 62, 198, 94, 197, 110, 195.5, 125, 193, 138, 190, 160, 188, 191, 186.2, 212, 185.0,
      // 東池 (east of the road, between the gym side and the courts): one water with the lake, joined by
      // a channel under the road bridge (使用者 2026-12-09：街景這裡是橋，水要連在一起). 7–8 m wide:
      // narrower, the sunken lake's sloping bed stays above the water and the channel looks dry.
      228, 184.0, 230.1, 181.0, 230.1, 172.4, 243.2, 170.1, 259.0, 169.2, 274.8, 170.1, 282.1, 173.3, 282.0, 179.0,
      276.0, 181.0, 261.0, 184.2, 246.0, 186.6, 234.2, 185.9, 228, 192.0,
      212.6, 193.0, 191, 193.4, 167, 193.0, 147, 194.8, 138, 197.5, 132, 202, 127, 210, 116, 216, 111, 226, 109, 240, 100, 254,
      74, 259.5, 48, 259.5, 33.5, 249,
      // The west arm: under the 未來學院 service road (a bridge carries it) into the lawn between
      // 未來學院 and 學生宿舍G.
      26, 241, 18, 239.5, 8, 241.5, -5, 245, -20, 246.5, -35, 246, -47, 243, -53, 238, -52, 232, -44, 228.5,
      -30, 227.5, -15, 229, 0, 229.5, 12, 228.5, 20, 227.5, 28.7, 222,
    ],
    lotus: 1.2,
  },
  {
    name: '荷花池',
    // 使用者 2026-12-27（街景、俯視圖）：北邊大水面、西側水道、南邊小水面，東南岸一條長樹的草地伸進池中；荷葉滿池，高過水面。
    ring: [
      -78.1, 58.3, -72.4, 55.9, -61.1, 54.3, -51.6, 53.0, -44.8, 55.8, -40.2, 63.1, -38.9, 72.0, -40.7, 80.1,
      -44.4, 85.2, -48.4, 85.3, -52.3, 80.5, -56.5, 76.8, -60.7, 78.2, -61.1, 83.1, -57.9, 88.2, -52.6, 92.8,
      -48.0, 98.1, -44.8, 104.6, -44.6, 111.7, -48.0, 117.6, -53.8, 120.6, -60.1, 119.5, -64.7, 113.8, -67.2, 105.5,
      -68.6, 96.6, -72.6, 89.2, -77.3, 81.9, -80.6, 72.4, -81.1, 64.3,
    ],
    lotus: 175,
  },
  { name: '溪流', ring: streamRing(), lotus: 0 },
];

const STREAM = PONDS[2]!;

/** 雲夢湖's south bank past 學生餐廳, east to west: corners of its ring from (191, 193.4) to (33.5, 249). cafeteriaShore.ts builds on it. */
const cornerAt = (x: number, z: number): number => { const r = PONDS[0]!.ring; for (let i = 0; i < r.length; i += 2) if (r[i] === x && r[i + 1] === z) return i / 2; throw new Error('雲夢湖 has no such corner'); };
const SOUTH = [cornerAt(191, 193.4), cornerAt(33.5, 249)] as const;
export const southShore = (): [number, number][] => Array.from({ length: SOUTH[1] - SOUTH[0] + 1 }, (_, i) => { const r = PONDS[0]!.ring, k = (SOUTH[0] + i) * 2; return [r[k]!, r[k + 1]!]; });

/**
 * Bridges over a pond: centre, unit along the road, length and width (m). The deck is walked on
 * as ground (pondAt is null on it), with stone parapets and railings either side.
 */
export interface Bridge { x: number; z: number; ux: number; uz: number; length: number; width: number }
export const BRIDGES: readonly Bridge[] = [
  // 雲夢湖's west arm under the service road from 未來學院 south (road 13.5,210.2 → 22.8,258.0).
  // 使用者 2026-12-03 街景重做：8 m 柏油（兩側黃色邊線）＋兩側各 3 m 突起人行道，外緣灰色金屬欄杆，四角混凝土橋頭塊。
  { x: 18.13, z: 234.0, ux: 0.191, uz: 0.9816, length: 17, width: 14 },
  // The road between 雲夢湖's east tip and 東池 (217.7,170.6 → 222.8,200.7), over the channel joining them
  // (both are 雲夢湖's ring).
  // 使用者 2026-12-09（街景）：混凝土橋頭、金屬欄杆、磚紅人行道，同上一座橋的做法。
  { x: 220.73, z: 188.5, ux: 0.1670, uz: 0.9860, length: 10, width: 14 },
  // The footpath west of 學生宿舍C over 溪流 (−79,293 → −65,297): a footbridge (footBridge.ts).
  { x: -73, z: 294.7, ux: 0.9615, uz: 0.2747, length: 12.4, width: 5.2 },
];
/** The ground each bridge covers, world rings. */
export const bridgeGround = (): Ring[] => BRIDGES.map((b) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, c]) => [b.x + (b.ux * a! * b.length - b.uz * c! * b.width) / 2, b.z + (b.uz * a! * b.length + b.ux * c! * b.width) / 2]));
function onBridge(x: number, z: number, pad = 0): Bridge | null {
  for (const b of BRIDGES) {
    const dx = x - b.x, dz = z - b.z;
    const a = dx * b.ux + dz * b.uz, c = -dx * b.uz + dz * b.ux;
    if (Math.abs(a) <= b.length / 2 + pad && Math.abs(c) <= b.width / 2 + pad) return b;
  }
  return null;
}

export const WATER_Y = -0.3;
const MAX_DEPTH = 1.5;
const BANK_SLOPE = 0.4; // depth per metre from the shore

function inRing(x: number, z: number, r: Ring): boolean {
  let hit = false;
  for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
    const xi = r[i * 2]!, zi = r[i * 2 + 1]!, xj = r[j * 2]!, zj = r[j * 2 + 1]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
const isMouth = (ax: number, az: number, bx: number, bz: number): boolean => [[ax, az, bx, bz], [bx, bz, ax, az]].some(([a, b, c, d]) => a === MOUTH[0][0] && b === MOUTH[0][1] && c === MOUTH[1][0] && d === MOUTH[1][1]);
/** Distance to the shore. */
function edgeDist(x: number, z: number, r: Ring): number {
  let best = Infinity;
  for (let i = 0, n = r.length / 2; i < n; i++) {
    const j = (i + 1) % n, ax = r[i * 2]!, az = r[i * 2 + 1]!, bx = r[j * 2]!, bz = r[j * 2 + 1]!;
    if (isMouth(ax, az, bx, bz)) continue;
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
}

/** Distance to 雲夢湖's south bank. */
function southGap(x: number, z: number): number {
  return southShore().reduce((best, [ax, az], i, all) => {
    const q = all[i + 1];
    if (!q) return best;
    const dx = q[0] - ax, dz = q[1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }, Infinity);
}

/** Top of the ground on 雲夢湖's south bank: lawn outside, inside the 1 m grid of the lake bed built below (shoreY is 0 there). */
export function southBed(x: number, z: number, bank: LakeBank): number {
  const ring = PONDS[0]!.ring;
  if (!inRing(x, z, ring)) return 0;
  const bottom = waterLevel(PONDS[0]!, bank, x, z) + 0.3 - MAX_DEPTH;
  const at = (i: number, k: number): number => inRing(i, k, ring) ? Math.max(bottom, -edgeDist(i, k, ring) * (BANK_SLOPE - (bottom + MAX_DEPTH) * 0.32)) : -0.06;
  const i = Math.floor(x), k = Math.floor(z), s = x - i, t = z - k, a = at(i, k), c = at(i + 1, k + 1);
  return s > t ? a + (at(i + 1, k) - a) * (s - t) + (c - a) * t : a + (at(i, k + 1) - a) * (t - s) + (c - a) * s;
}

/** The pond (by name) containing (x, z), or null. */
export function pondAt(x: number, z: number): Pond | null {
  if (onBridge(x, z)) return null;
  return PONDS.find((p) => inRing(x, z, p.ring)) ?? null;
}

/** A single ground cut for the lake, the grass bank and the paved B1 courtyard.
 * Sample both bank edges at the shoreline bends, tapering back to grade at the ends. */
export function activityLakeBank(src: BuildingSource) {
  const level=src.levels.find(l=>l.id==='B1')!;
  const rect=src.floors[level.id]!.spaces.find(s=>s.name==='湖側下沉廣場')!.rects[0]!;
  const [a,b,c]=rect, xf=createPlanTransform(src);
  const left=xf.toWorld(c,b), right=xf.toWorld(a,b);
  const start=left[0]-7, end=right[0]+7, ring=PONDS[0]!.ring;
  const floorY=level.elevation+.08;
  // The first arm of the ring runs west to east along the activity-centre shore.
  const northZ=(x:number)=>{
    for(let i=2;i<ring.length && ring[i]!>ring[i-2]!;i+=2){
      if(x<=ring[i]!)return ring[i-1]!+(ring[i+1]!-ring[i-1]!)*(x-ring[i-2]!)/(ring[i]!-ring[i-2]!);
    }
    return ring[1]!;
  };
  const weight=(x:number)=>Math.max(0,Math.min(1,(x-start)/7,(end-x)/7));
  // Project the centre of the straight stair onto the near bank.
  const [headX,headZ]=xf.toWorld(2.6,0);
  const [axisX,axisZ]=xf.toWorld(2.6,-1);
  const yaw=Math.atan2(axisX-headX,axisZ-headZ);
  const bridgeX=headX+(northZ(headX)-headZ)*Math.tan(yaw);
  const bridgeZ=northZ(bridgeX)-.65, deckY=floorY+4*.16;
  const southZ=(x:number)=>{
    for(let i=2;i<ring.length;i+=2){
      const a=ring[i-2]!,b=ring[i]!;
      if(a>b && b<=x && x<=a)return ring[i-1]!+(ring[i+1]!-ring[i-1]!)*(x-a)/(b-a);
    }
    throw Error('Bridge landing outside the southern shoreline');
  };
  const landingX=bridgeX+(southZ(bridgeX)-bridgeZ)*Math.tan(yaw);
  const landingEnd=Math.max(southZ(landingX-2.4),southZ(landingX+2.4))+1.3;
  const bridgeLength=(landingEnd-bridgeZ)/Math.cos(yaw);
  // 3 cm under the deck's top, which runs on over it: level with it, the grass came through the bridge (穿模).
  const farY=(x:number,z:number)=>(deckY-.03)*Math.max(0,Math.min(1,(9-Math.abs(x-landingX))/5))*
    Math.max(0,Math.min(1,(Math.max(landingEnd+2,southZ(x)+1)+8-z)/8));
  const farRing:Ring=[],farPos:number[]=[],farIdx:number[]=[];
  const cutsX=[...new Set([landingX-9,landingX-4,landingX+4,landingX+9,
    ...ring.filter((v,i)=>i%2===0 && v>landingX-9 && v<landingX+9)])].sort((a,b)=>a-b);
  for(const x of cutsX){
    const front=southZ(x),flatEnd=Math.max(landingEnd+2,front+1),i=farPos.length/3;
    farRing.push(x,front);
    for(const z of [front,flatEnd,flatEnd+8])farPos.push(x,farY(x,z),z);
    if(i)for(let j=0;j<2;j++)farIdx.push(i-3+j,i-2+j,i+j,i+j,i-2+j,i+j+1);
  }
  for(const x of [...cutsX].reverse())farRing.push(x,Math.max(landingEnd+2,southZ(x)+1)+8);
  const shoreY=(x:number,z:number)=>Math.abs(x-landingX)<9 && z>=southZ(x)-2
    ? farY(x,z) : floorY*weight(x)*Math.max(0,1-Math.max(0,z-northZ(x)-1.5)/4);
  const cuts=[start,left[0],right[0],end];
  let first=0,last=0;
  for(let i=0;i<ring.length;i+=2){
    const x=ring[i]!;
    if(x<=start){first=i+2;continue;}
    if(x>=end){last=i;break;}
    cuts.push(x);
  }
  cuts.sort((u,v)=>u-v);
  const grassRing:Ring=[], pos:number[]=[], indices:number[]=[];
  const bankEdge=(x:number)=>{
    const t=(x-left[0])/(right[0]-left[0]);
    if(t<0)return northZ(start)+(left[1]-northZ(start))*weight(x);
    if(t>1)return northZ(end)+(right[1]-northZ(end))*weight(x);
    return left[1]+t*(right[1]-left[1]);
  };
  for(const x of cuts){
    const i=pos.length/3, y=floorY*weight(x);
    pos.push(x,y,bankEdge(x),x,y,northZ(x));grassRing.push(x,bankEdge(x));
    if(i)indices.push(i-2,i-1,i,i,i-1,i+1);
  }
  // Close the east end. The west end meets the garden ramp below.
  {
    const outer=end, inner=right[0];
    const i=pos.length/3;
    pos.push(outer,0,northZ(outer),inner,0,bankEdge(inner),inner,floorY,bankEdge(inner));
    indices.push(i,i+1,i+2);
  }
  for(const x of [...cuts].reverse())grassRing.push(x,northZ(x));
  // Follow the continuous basement perimeter from one end of the plaza to
  // the other. A single cut avoids overlapping terrain holes at the shore.
  const spaces=src.floors[level.id]!.spaces;
  const grid=rasterize([{rects:spaces.flatMap(s=>s.rects)}]);
  const neighbors=new Map<string,[number,number][]>();
  for(const edge of boundarySegments(grid)){
    if(edge.axis==='h' && edge.at===b && edge.from===a && edge.to===c)continue;
    const point=(t:number):[number,number]=>edge.axis==='h'?[t,edge.at]:[edge.at,t];
    const p=point(edge.from),q=point(edge.to);
    for(const [from,to] of [[p,q],[q,p]] as const){
      const key=from.join(',');
      if(!neighbors.has(key))neighbors.set(key,[]);
      neighbors.get(key)!.push(to);
    }
  }
  const outline:Ring=[];
  let current:[number,number]=[c,b],previous='';
  while(true){
    outline.push(...xf.toWorld(...current));
    if(current[0]===a && current[1]===b)break;
    const key=current.join(',');
    const next=neighbors.get(key)?.find(p=>p.join(',')!==previous);
    if(!next || outline.length>2*neighbors.size)throw new Error('Disconnected activity-centre basement outline');
    previous=key;current=next;
  }
  // Replace the west retaining face with a continuous grassy slope. Both
  // the terrain cut and ground filter must follow its upper edge.
  const foot=xf.toPlan(outline[2]!,outline[3]!);
  const crest:[number,number]=[start,northZ(start)];
  const upper=xf.toWorld(xf.toPlan(...crest)[0],foot[1]);
  const ramp=[...left,...crest,...upper,outline[2]!,outline[3]!];
  const offset=pos.length/3;
  pos.push(left[0],floorY,left[1],crest[0],0,crest[1],upper[0],0,upper[1],outline[2]!,floorY,outline[3]!);
  indices.push(offset,offset+2,offset+1,offset,offset+3,offset+2);
  const lakeHole=[...ring.slice(0,first),...crest,...upper,...outline.slice(4),end,northZ(end),...ring.slice(last)];
  // One hole with 溪流: its ring goes in where the two waters meet.
  const at=lakeHole.findIndex((v,i)=>i%2===0 && v===MOUTH[0][0] && lakeHole[i+1]===MOUTH[0][1]);
  const hole=[...lakeHole.slice(0,at),...STREAM.ring,...lakeHole.slice(at+4)];
  const shore=cuts.filter(x=>x>=left[0] && x<=right[0]).map(x=>[x,northZ(x)] as const);
  const pavingEdge=shore.map(([x,z])=>xf.toPlan(x,z-1.45));
  const [stageX,stageZ]=xf.toWorld(17.5,-21.8);
  const gardenRamp={footX:c,crestX:xf.toPlan(...crest)[0],railStart:xf.toPlan(left[0],northZ(left[0])-.65)};
  return {landing:[landingX-9,landingX+9] as const,gardenRamp,bridgeX,bridgeZ,yaw,bridgeLength,deckY,farRing,farPos,farIdx,shore,pavingEdge,stageX,stageZ,northZ,hole,grassRing,pos,indices,shoreY,floorY,contains:(x:number,z:number)=>inRing(x,z,ramp)||inRing(x,z,grassRing)||inRing(x,z,farRing)};
}
type LakeBank=ReturnType<typeof activityLakeBank>;
/** 雲夢湖 is sunk to the activity centre's lakeside plaza; east of it the narrow arm climbs in a gentle
 *  cascade to the usual level, so 東池 and the bridge channel aren't 2.7 m down (使用者 2026-12-09：水面太低). */
const RISE_X0 = 195, RISE_X1 = 207;
/** 溪流 stands lower than the ponds, clear of the footbridge, and north of it runs down to the lake. */
const STREAM_Y = -0.9, FALL_Z0 = 246, FALL_Z1 = 278;
export function waterLevel(pond:Pond|null,bank:LakeBank,x=-Infinity,z=Infinity):number {
  if (pond===STREAM) {
    const low=WATER_Y+bank.floorY, t=Math.max(0,Math.min(1,(z-FALL_Z0)/(FALL_Z1-FALL_Z0)));
    return low+(STREAM_Y-low)*t;
  }
  if (pond!==PONDS[0]) return WATER_Y;
  const low=WATER_Y+bank.floorY, t=Math.max(0,Math.min(1,(x-RISE_X0)/(RISE_X1-RISE_X0)));
  return low+(WATER_Y-low)*t;
}
/** The part of a ring with lo ≤ x (or z: axis 1) ≤ hi; each limit crosses the ring at most twice. */
function clipRing(r:Ring,lo:number,hi:number,axis:0|1=0):Ring {
  let pts:[number,number][]=[];
  for(let i=0;i<r.length;i+=2)pts.push([r[i]!,r[i+1]!]);
  for(const [edge,keep] of [[lo,(v:number)=>v>=lo],[hi,(v:number)=>v<=hi]] as const){
    const out:[number,number][]=[];
    pts.forEach((p,i)=>{
      const q=pts[(i+1)%pts.length]!;
      if(keep(p[axis]))out.push(p);
      if(keep(p[axis])!==keep(q[axis])){const t=(edge-p[axis])/(q[axis]-p[axis]);out.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]);}
    });
    pts=out;
  }
  return pts.flat();
}

export interface Ponds {
  update(dt: number, time: number): void;
  /** A splash ring and droplets at (x, z) on the water. */
  splash(x: number, z: number): void;
  dispose(): void;
}

export function createPonds(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, bank:LakeBank): Ponds {
  const colliders: RAPIER.Collider[] = [];
  const meshes: Mesh[] = [];
  // Ripple texture (scrolled each frame) used as a bump map on the water.
  const rc = document.createElement('canvas');
  rc.width = rc.height = 128;
  const rg = rc.getContext('2d');
  if (rg) {
    const rnd = mulberry32(7);
    rg.fillStyle = '#808080';
    rg.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 160; i++) {
      const x = rnd() * 128, y = rnd() * 128, r = 4 + rnd() * 14;
      const gr = rg.createRadialGradient(x, y, 0, x, y, r);
      const v = Math.floor(100 + rnd() * 100);
      gr.addColorStop(0, `rgba(${v},${v},${v},0.5)`);
      gr.addColorStop(1, 'rgba(128,128,128,0)');
      rg.fillStyle = gr;
      rg.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  const ripple = tracker.texture(new CanvasTexture(rc));
  ripple.wrapS = ripple.wrapT = RepeatWrapping;
  ripple.repeat.set(0.08, 0.08);
  const waterMat = tracker.material(new MeshStandardMaterial({
    color: 0x4f9cbf, roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.82, bumpMap: ripple, bumpScale: 0.6,
    depthWrite: false,
  }));
  const pondMat = tracker.material(waterMat.clone()); // 荷花池: dark, still water between the leaves
  pondMat.color.setHex(0x33483a);
  const bottomMat = tracker.material(new MeshStandardMaterial({ color: 0x5d6b4a, roughness: 1 }));
  const stoneMat = tracker.material(new MeshStandardMaterial({ color: 0xb8b2a4, roughness: 0.9 }));
  const leafMat = tracker.material(new MeshStandardMaterial({ color: 0x3f8f3a, roughness: 0.7 }));
  const flowerMat = tracker.material(new MeshStandardMaterial({ color: 0xf2a3c4, roughness: 0.6, emissive: 0x401020, emissiveIntensity: 0.2 }));

  const leaves: Matrix4[] = [];
  const flowers: Matrix4[] = [];
  const pads: Matrix4[] = [], stems: Matrix4[] = [], blooms: Matrix4[] = []; // 荷花池: leaves held above the water
  const up = new Vector3(0, 1, 0);

  const grassGeo=new BufferGeometry();
  grassGeo.setAttribute('position',new BufferAttribute(new Float32Array(bank.pos),3));
  grassGeo.setIndex(bank.indices);grassGeo.computeVertexNormals();
  const grass=new Mesh(tracker.geometry(grassGeo),tracker.material(new MeshStandardMaterial({color:0x84a860,roughness:1,side:DoubleSide})));
  grass.receiveShadow=true;scene.add(grass);meshes.push(grass);
  colliders.push(physics.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(bank.pos),new Uint32Array(bank.indices))));
  const landing=new BufferGeometry();
  landing.setAttribute('position',new BufferAttribute(new Float32Array(bank.farPos),3));
  landing.setIndex(bank.farIdx);landing.computeVertexNormals();
  const lawn=new Mesh(tracker.geometry(landing),grass.material);
  lawn.receiveShadow=true;scene.add(lawn);meshes.push(lawn);
  colliders.push(physics.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(bank.farPos),new Uint32Array(bank.farIdx))));
  // Follow each surveyed shoreline segment, leaving the stage approach open.
  const fenceParts:Matrix4[]=[], blades:number[]=[], bladeColors:number[]=[];
  const green=tracker.material(new MeshStandardMaterial({color:0x345d54,roughness:.76}));
  const rng=mulberry32(930);
  function railSpan(ax:number,az:number,bx:number,bz:number,lift=0){
    const dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
    const rotation=new Quaternion().setFromAxisAngle(up,-Math.atan2(dz,dx));
    const base=bank.floorY+lift;
    const part=(t:number,h:number,w:number,height:number,d:number)=>
      fenceParts.push(new Matrix4().compose(new Vector3(ax+dx*t,base+h,az+dz*t),rotation,new Vector3(w,height,d)));
    for(const h of [.12,.98])part(.5,h,length,.065,.075);
    const bays=Math.ceil(length/2), rods=Math.max(1,Math.round(length/.23));
    for(let j=0;j<=bays;j++)part(j/bays,.50,.075,1.04,.075);
    for(let j=1;j<rods;j++)part(j/rods,.50,.032,.94,.032);
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.cuboid(length/2,.50,.042)
      .setTranslation(ax+dx/2,base+.50,az+dz/2).setRotation(rotation)));
    return length;
  }
  for(let i=1;i<bank.shore.length;i++){
    const [ax,az]=bank.shore[i-1]!,[bx,bz]=bank.shore[i]!;
    for(const [lo,hi] of [[ax,Math.min(bx,bank.stageX-3.65)],[Math.max(ax,bank.stageX+3.65),Math.min(bx,bank.bridgeX-3.9)],[Math.max(ax,bank.bridgeX+3.9),bx]]){
      if(hi<=lo)continue;
      const zAt=(x:number)=>az+(bz-az)*(x-ax)/(bx-ax)-.65;
      const length=railSpan(lo,zAt(lo),hi,zAt(hi));
      // Clumps of arching strap leaves sit in the soil between the walk and rail.
      for(let t=.25;t<length-.15;t+=.42+rng()*.30){
        const x=lo+(hi-lo)*t/length, z=zAt(x)-.25-rng()*.27;
        for(let n=0;n<9;n++){
          const a=rng()*Math.PI*2,dx=Math.cos(a),dz=Math.sin(a);
          const h=.35+rng()*.38, reach=.16+rng()*.23,w=.024+rng()*.018, y=bank.floorY+.015;
          const base=[x,y,z], l=[x+dx*reach*.42-dz*w,y+h,z+dz*reach*.42+dx*w];
          const r=[x+dx*reach*.42+dz*w,y+h,z+dz*reach*.42-dx*w],tip=[x+dx*reach,y+h*.79,z+dz*reach];
          blades.push(...base,...l,...r,...r,...l,...tip);
          const tint=new Color().setHSL(.18+rng()*.07,.33+rng()*.18,.22+rng()*.16);
          for(let v=0;v<6;v++)bladeColors.push(tint.r,tint.g,tint.b);
        }
      }
    }
  }
  // Wrap the waterside half of the stage and return both ends to the straight fence.
  const sx=bank.stageX,sz=bank.stageZ,rim=3.18;
  for(let i=0;i<12;i++){
    const a=i*Math.PI/12,b=(i+1)*Math.PI/12;
    railSpan(sx+rim*Math.cos(a),sz+rim*Math.sin(a),sx+rim*Math.cos(b),sz+rim*Math.sin(b),.21);
  }
  for(const side of [-1,1]){
    const x=sx+side*3.65;
    railSpan(x,bank.northZ(x)-.65,sx+side*rim,sz);
  }
  const trunks:Matrix4[]=[], crowns:Matrix4[]=[], tips:Matrix4[]=[], stones:Matrix4[]=[];
  const place=(x:number,y:number,z:number,w:number,h:number,d:number,yaw=0)=>
    new Matrix4().compose(new Vector3(x,y,z),new Quaternion().setFromAxisAngle(up,yaw),new Vector3(w,h,d));
  // Four posts on the adjoining walk and three on the rear rim leave the front open.
  for(const offset of [-10.2,-6.5,-2.65,-.75,1.62,5.8,9.5]){
    const x=sx+offset,onStage=Math.abs(offset)<rim;
    const z=onStage?sz+Math.sqrt((rim-.41)**2-offset*offset):bank.northZ(x)-1.70;
    const y=bank.floorY+(onStage?.216:0),h=.72;
    stones.push(place(x,y+h/2,z,.16,h,.16));
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.cylinder(h/2,.16).setTranslation(x,y+h/2,z)));
  }
  // Bridge geometry is in metres along the stair axis; local z=0 is the shore rail.
  const finish=new Map<number,Matrix4[]>();
  const rot=new Quaternion().setFromAxisAngle(up,bank.yaw);
  const toWorld=(x:number,y:number,z:number)=>new Vector3(x,y,z).applyQuaternion(rot)
    .add(new Vector3(bank.bridgeX,0,bank.bridgeZ));
  const piece=(x:number,z:number,w:number,d:number,base:number,h:number,color:number,solid=true)=>{
    const mid=toWorld(x,base+h/2,z);
    if(!finish.has(color))finish.set(color,[]);
    finish.get(color)!.push(new Matrix4().compose(mid,rot,new Vector3(w,h,d)));
    if(solid)colliders.push(physics.createCollider(RAPIER.ColliderDesc.cuboid(w/2,h/2,d/2)
      .setTranslation(mid.x,mid.y,mid.z).setRotation(rot)));
  };
  const length=bank.bridgeLength,dy=bank.deckY,ground=bank.floorY;
  for(let i=0;i<4;i++)piece(0,-1.4+(i+.5)*.35,3.3,.35,ground,.16*(i+1),0xc9baa3,false);
  // Continuous foot surface under the four nosings for the character capsule.
  const stairRun=1.4, lift=dy-ground, pitch=-Math.atan2(lift,stairRun);
  const rampRot=rot.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),pitch));
  const rampMid=toWorld(0,ground+lift/2,-stairRun/2).add(new Vector3(0,-.05,0).applyQuaternion(rampRot));
  colliders.push(physics.createCollider(RAPIER.ColliderDesc.cuboid(1.65,.05,Math.hypot(stairRun,lift)/2)
    .setTranslation(rampMid.x,rampMid.y,rampMid.z).setRotation(rampRot)));
  piece(0,length/2,3.3,length,dy-.32,.32,0xbab3a3);
  // Square pale tiles on the level deck.
  for(let j=1;j<10;j++)piece(-1.65+j*.33,length/2,.012,length,dy,.004,0x9c9486,false);
  for(let z=.33;z<length;z+=.33)piece(0,z,3.3,.012,dy,.004,0x9c9486,false);
  for(const side of [-1,1]){
    const x=side*1.62;
    for(const h of [.30,.59,.94])piece(x,length/2,.055,length,dy+h,.055,0x855d47,false);
    const bays=Math.ceil(length/1.6);
    for(let i=0;i<=bays;i++)piece(x,i*length/bays,.07,.07,dy,.99,0x79553f,false);
    const mid=toWorld(x,dy+.48,length/2);
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.cuboid(.045,.48,length/2)
      .setTranslation(mid.x,mid.y,mid.z).setRotation(rot)));
    const bedX=side*2.76;
    for(const edge of [-1,1])piece(bedX+edge*1.02,-1.18,.18,2.9,ground,.65,0xa69f91);
    for(const z of [-2.54,.18])piece(bedX,z,1.86,.18,ground,.65,0xa69f91);
    piece(bedX,-1.18,1.86,2.54,ground,.55,0x705e4b);
    // The L-shaped side walls continue along the waterfront behind the planters.
    piece(side*5.15,.18,2.9,.20,ground,.64,0xa69f91);
  }
  // Tall, tapering crowns made of irregular overlapping sprays along both bankside runs.
  for(const side of [-1,1]){
    for(let distance=7.9;;distance+=8.5+rng()*2.8){
      const x=sx+side*distance;
      if(x<bank.shore[0]![0]+1||x>bank.shore[bank.shore.length-1]![0]-1)break;
      if(Math.abs(x-bank.bridgeX)<5)continue;
      addTree(x,bank.northZ(x)-1.16,bank.floorY);
    }
  }
  for(const side of [-1,1]){
    const p=toWorld(side*2.76,ground+.55,-1.18);
    addTree(p.x,p.z,p.y);
  }
  function addTree(x:number,z:number,y:number){
      const h=6.7+rng()*1.5;
      trunks.push(place(x,y+h*.38,z,.19,h*.76,.19));
      colliders.push(physics.createCollider(RAPIER.ColliderDesc.cylinder(h*.38,.19).setTranslation(x,y+h*.38,z)));
      for(let level=0;level<5;level++){
        const radius=1.35-level*.20,cy=y+h*(.38+level*.127);
        for(let j=0;j<5;j++){
          const angle=j*Math.PI*2/5+level*.91+rng()*.32;
          crowns.push(place(x+Math.cos(angle)*radius*.63,cy+rng()*.28,z+Math.sin(angle)*radius*.63,
            radius*.86,h*.17,radius*.80,angle));
        }
      }
      tips.push(place(x,y+h*.93,z,.52,h*.20,.52));
  }
  const batch=(geometry:BufferGeometry,items:Matrix4[],color:number,vary=false)=>{
    const mesh=new InstancedMesh(tracker.geometry(geometry),tracker.material(new MeshStandardMaterial({color,roughness:.96})),items.length);
    items.forEach((matrix,i)=>{
      mesh.setMatrixAt(i,matrix);
      if(vary)mesh.setColorAt(i,new Color().setScalar(.70+.30*rng()));
    });
    mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh);meshes.push(mesh);
  };
  for(const [color,items] of finish)batch(new BoxGeometry(),items,color);
  batch(new CylinderGeometry(.90,1,1,10),stones,0x9e998d,true);
  batch(new CylinderGeometry(.63,1,1,9),trunks,0x645447);
  batch(new IcosahedronGeometry(1,1),crowns,0x486c45,true);
  batch(new ConeGeometry(1,1,9),tips,0x496e47);
  const fence=new InstancedMesh(tracker.geometry(new BoxGeometry()),green,fenceParts.length);
  fenceParts.forEach((m,i)=>fence.setMatrixAt(i,m));fence.castShadow=true;
  const foliage=tracker.geometry(new BufferGeometry());
  foliage.setAttribute('position',new BufferAttribute(new Float32Array(blades),3));
  foliage.setAttribute('color',new BufferAttribute(new Float32Array(bladeColors),3));foliage.computeVertexNormals();
  const border=new Mesh(foliage,tracker.material(new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:1})));
  scene.add(fence,border);meshes.push(fence,border);
  for (const pond of PONDS) {
    const r = pond.ring, level=(x:number,z:number)=>waterLevel(pond,bank,x,z);
    const shore=(x:number,z:number)=>pond===PONDS[0]?bank.shoreY(x,z):0;
    const bedOf=(p:Pond,x:number,z:number)=>{
      const edge=p===PONDS[0]?bank.shoreY(x,z):0, depth=edgeDist(x,z,p.ring);
      const bottom=waterLevel(p,bank,x,z)+0.3-MAX_DEPTH;
      return Math.max(bottom,edge-depth*(BANK_SLOPE+(edge-bottom-MAX_DEPTH)*.32));
    };
    const bed=(x:number,z:number)=>bedOf(pond,x,z);
    // Water surface (shape in x, −z, laid flat facing up). 雲夢湖 in three pieces, its level linear in x
    // on each, so the cascade's triangles lie exactly on the sloped surface.
    const pieces = pond === PONDS[0] ? [clipRing(r, -Infinity, RISE_X0), clipRing(r, RISE_X0, RISE_X1), clipRing(r, RISE_X1, Infinity)]
      : pond === STREAM ? [clipRing(r, -Infinity, FALL_Z0, 1), clipRing(r, FALL_Z0, FALL_Z1, 1), clipRing(r, FALL_Z1, Infinity, 1)] : [r];
    for (const piece of pieces) {
      const shape = new Shape();
      for (let i = 0; i < piece.length; i += 2) (i === 0 ? shape.moveTo(piece[i]!, -piece[i + 1]!) : shape.lineTo(piece[i]!, -piece[i + 1]!));
      const g = new ShapeGeometry(shape).rotateX(-Math.PI / 2);
      const at = g.getAttribute('position');
      for (let i = 0; i < at.count; i++) at.setY(i, level(at.getX(i), at.getZ(i)));
      g.computeVertexNormals();
      const water = new Mesh(tracker.geometry(g), pond.lotus > 20 ? pondMat : waterMat);
      water.renderOrder = 2;
      scene.add(water);
      meshes.push(water);
    }

    // Bottom: a 1 m grid over the pond, each cell clipped to "inside", sloping from the shore.
    const xs = r.filter((_, i) => i % 2 === 0), zs = r.filter((_, i) => i % 2 === 1);
    const x0 = Math.floor(Math.min(...xs)) - 1, x1 = Math.ceil(Math.max(...xs)) + 1;
    const z0 = Math.floor(Math.min(...zs)) - 1, z1 = Math.ceil(Math.max(...zs)) + 1;
    const nx = x1 - x0 + 1, nz = z1 - z0 + 1;
    const pos: number[] = [];
    const idx: number[] = [];
    const vid = new Int32Array(nx * nz).fill(-1);
    const vert = (i: number, k: number): number => {
      const key = k * nx + i;
      if (vid[key]! >= 0) return vid[key]!;
      const x = x0 + i, z = z0 + k;
      // Tuck the lake-bed mesh below the lawn where the two surfaces meet.
      const joined = pond === PONDS[0] ? STREAM : pond === STREAM ? PONDS[0]! : null; // one bed where the two waters meet
      let y = inRing(x, z, r) ? bed(x, z) : joined && inRing(x, z, joined.ring) ? bedOf(joined, x, z) : shore(x,z) - .06;
      // Under the footbridge (and one grid cell round it) the bank stays below the deck's top: it came through as green spikes.
      if (pond === PONDS[0]) {
        const px = x - bank.bridgeX, pz = z - bank.bridgeZ, sn = Math.sin(bank.yaw), cs = Math.cos(bank.yaw);
        const across = px * cs - pz * sn, alongDeck = px * sn + pz * cs;
        if (Math.abs(across) < 2.9 && alongDeck > -1.2 && alongDeck < bank.bridgeLength + 1.2) y = Math.min(y, bank.deckY - .06);
      }
      vid[key] = pos.length / 3;
      pos.push(x, y, z);
      return vid[key]!;
    };
    for (let k = 0; k < nz - 1; k++) for (let i = 0; i < nx - 1; i++) {
      const cx = x0 + i + 0.5, cz = z0 + k + 0.5;
      // Keep cells touching the pond (a ring of shore cells closes the gap to the cut ground).
      if (!inRing(cx, cz, r) && edgeDist(cx, cz, r) > 1.2) continue;
      const a = vert(i, k), b = vert(i + 1, k), c = vert(i + 1, k + 1), d = vert(i, k + 1);
      idx.push(a, c, b, a, d, c);
    }
    const bg = new BufferGeometry();
    bg.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    bg.setIndex(idx);
    bg.computeVertexNormals();
    const bottom = new Mesh(tracker.geometry(bg), bottomMat);
    bottom.receiveShadow = true;
    scene.add(bottom);
    meshes.push(bottom);
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(pos), new Uint32Array(idx))));

    // Stone kerb round the shore: low blocks along each edge.
    const kerb = new InstancedMesh(tracker.geometry(new CylinderGeometry(0.28, 0.32, 0.22, 6).translate(0, 0.05, 0)), stoneMat, 2000);
    let kn = 0;
    const m4 = new Matrix4(), q = new Quaternion(), s = new Vector3();
    const rnd = mulberry32(pond.name.length * 97);
    for (let i = 0, n = r.length / 2; i < n; i++) {
      const j = (i + 1) % n, ax = r[i * 2]!, az = r[i * 2 + 1]!, dx = r[j * 2]! - ax, dz = r[j * 2 + 1]! - az;
      if (isMouth(ax, az, ax + dx, az + dz)) continue;
      const len = Math.hypot(dx, dz);
      const wild = pond.lotus > 20; // 荷花池: grass to the water, a boulder here and there
      for (let t = 0; t < len && kn < 2000; t += wild ? 1.4 + rnd() * 2.6 : 0.55) {
        const k = wild ? 0.6 + rnd() * 1 : 0.8 + rnd() * 0.5;
        // Clear the original shoreline stones at both bridge thresholds.
        const px=ax+dx*t/len-bank.bridgeX,pz=az+dz*t/len-bank.bridgeZ;
        const across=px*Math.cos(bank.yaw)-pz*Math.sin(bank.yaw);
        const along=px*Math.sin(bank.yaw)+pz*Math.cos(bank.yaw);
        if (onBridge(ax + (dx * t) / len, az + (dz * t) / len, 0.3)) continue;
        if (pond === PONDS[0] && i >= SOUTH[0] && i < SOUTH[1] && (ax + dx * t / len < bank.landing[0] || ax + dx * t / len > bank.landing[1])) continue; // steps and lilies there (cafeteriaShore.ts)
        if(pond===PONDS[0] && Math.abs(across)<1.95 && along>-2 && along<bank.bridgeLength+1)continue;
        kerb.setMatrixAt(kn++, m4.compose(new Vector3(ax + (dx * t) / len, shore(ax+dx*t/len,az+dz*t/len), az + (dz * t) / len), q.setFromAxisAngle(up, rnd() * 6), s.set(k, 0.8 + rnd() * 0.6, k)));
      }
    }
    kerb.count = kn;
    kerb.castShadow = kerb.receiveShadow = true;
    scene.add(kerb);
    meshes.push(kerb);

    // Lotus leaves (flat discs) and a few flowers, clear of the shore.
    const area = Math.abs(r.reduce((acc, _v, i) => (i % 2 ? acc : acc + r[i]! * r[(i + 3) % r.length]! - r[(i + 2) % r.length]! * r[i + 1]!), 0)) / 2;
    const want = Math.floor((area / 100) * pond.lotus);
    for (let tries = 0, made = 0; made < want && tries < want * 20; tries++) {
      const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
      if (!inRing(x, z, r)) continue;
      const e = edgeDist(x, z, r);
      if (pond === PONDS[0] && x > 100 && x < 195 && z > 190 && southGap(x, z) < (x < 124 ? 19 : 9.5)) continue; // the steps and the stage reach out there
      const waterY = level(x, z);
      if (bed(x,z)>waterY-.08 || e < (pond.lotus > 20 ? 1 : 1.5) || (pond.lotus < 2 && e > 7)) continue; // the big lake: lotus near its edges only
      const k = 0.5 + rnd() * 0.7;
      if (pond.lotus > 20) {
        const h = 0.12 + rnd() * 0.75, tilt = new Quaternion().setFromAxisAngle(new Vector3(Math.cos(made), 0, Math.sin(made)), (rnd() - 0.5) * 0.5);
        pads.push(new Matrix4().compose(new Vector3(x, waterY + h, z), tilt.multiply(new Quaternion().setFromAxisAngle(up, rnd() * 6)), new Vector3(k, k, k)));
        if (made % 3 === 0) stems.push(new Matrix4().compose(new Vector3(x, waterY + h / 2 - 0.15, z), new Quaternion(), new Vector3(1, h + 0.3, 1)));
        if (rnd() < 0.05) blooms.push(new Matrix4().compose(new Vector3(x + 0.25, waterY + h + 0.35, z), new Quaternion(), new Vector3(1, 1, 1).multiplyScalar(0.7 + rnd() * 0.4)));
        made++;
        continue;
      }
      leaves.push(new Matrix4().compose(new Vector3(x, waterY + 0.02, z), new Quaternion().setFromAxisAngle(up, rnd() * 6), new Vector3(k, 1, k)));
      if (rnd() < 0.18) flowers.push(new Matrix4().compose(new Vector3(x + 0.2, waterY + 0.25, z), new Quaternion(), new Vector3(1, 1, 1).multiplyScalar(0.8 + rnd() * 0.4)));
      made++;
    }
  }
  const bridges = BRIDGES.map((b, i) => (i < 2 ? createRoadBridge(scene, physics, tracker, b, i === 0) : createFootBridge(scene, physics, tracker, b)));

  const leafMesh = new InstancedMesh(tracker.geometry(new CylinderGeometry(0.5, 0.5, 0.02, 10, 1, false, 0.3, Math.PI * 2 - 0.6)), leafMat, Math.max(1, leaves.length));
  leaves.forEach((m, i) => leafMesh.setMatrixAt(i, m));
  leafMesh.count = leaves.length;
  const flowerMesh = new InstancedMesh(tracker.geometry(new ConeGeometry(0.16, 0.3, 7, 1, true).rotateX(Math.PI)), flowerMat, Math.max(1, flowers.length));
  flowers.forEach((m, i) => flowerMesh.setMatrixAt(i, m));
  flowerMesh.count = flowers.length;
  for (const m of [leafMesh, flowerMesh]) { m.receiveShadow = true; scene.add(m); meshes.push(m); }

  // 荷花池's standing leaves: shallow dishes in several greens on thin stems, white-pink blooms.
  {
    const dish = new ConeGeometry(0.62, 0.2, 9, 1, true).rotateX(Math.PI).translate(0, 0.02, 0);
    const padMat = tracker.material(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, side: DoubleSide }));
    const mesh = new InstancedMesh(tracker.geometry(dish), padMat, Math.max(1, pads.length)), tint = new Color();
    pads.forEach((m, i) => { const k = (i * 0.618) % 1; mesh.setMatrixAt(i, m); mesh.setColorAt(i, tint.setHSL(0.25 + k * 0.1, 0.32 + ((i * 0.37) % 1) * 0.16, 0.15 + ((i * 0.71) % 1) * 0.14)); });
    const stem = new InstancedMesh(tracker.geometry(new CylinderGeometry(0.014, 0.014, 1, 4, 1, true)), leafMat, Math.max(1, stems.length));
    stems.forEach((m, i) => stem.setMatrixAt(i, m));
    const bloom = new InstancedMesh(tracker.geometry(new ConeGeometry(0.17, 0.28, 8, 1, true).rotateX(Math.PI)), tracker.material(new MeshStandardMaterial({ color: 0xf6e6ea, roughness: 0.6, side: DoubleSide })), Math.max(1, blooms.length));
    blooms.forEach((m, i) => bloom.setMatrixAt(i, m));
    mesh.count = pads.length; stem.count = stems.length; bloom.count = blooms.length;
    for (const m of [mesh, stem, bloom]) { m.receiveShadow = true; scene.add(m); meshes.push(m); }
  }

  // Splashes: expanding rings that fade.
  const splashMat = tracker.material(new MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }));
  const splashGeo = tracker.geometry(new CylinderGeometry(1, 1, 0.04, 24, 1, true));
  const splashes: { mesh: Mesh; t: number }[] = [];

  return {
    update(dt, time) {
      ripple.offset.set(time * 0.012, time * 0.007);
      for (let i = splashes.length - 1; i >= 0; i--) {
        const s = splashes[i]!;
        s.t += dt;
        const k = 0.4 + s.t * 3.5;
        s.mesh.scale.set(k, 1 + s.t * 2, k);
        (s.mesh.material as MeshStandardMaterial).opacity = Math.max(0, 0.8 - s.t * 0.9);
        if (s.t > 0.9) { scene.remove(s.mesh); splashes.splice(i, 1); }
      }
    },
    splash(x, z) {
      const waterY=waterLevel(pondAt(x,z),bank,x,z);
      for (let k = 0; k < 2; k++) {
        const mesh = new Mesh(splashGeo, splashMat.clone());
        mesh.position.set(x, waterY + 0.05, z);
        scene.add(mesh);
        splashes.push({ mesh, t: -k * 0.18 });
      }
    },
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      for (const b of bridges) b.dispose();
      for (const m of meshes) m.removeFromParent();
      for (const s of splashes) s.mesh.removeFromParent();
    },
  };
}

export const POND_COLOR = new Color(0x7cc3e0);

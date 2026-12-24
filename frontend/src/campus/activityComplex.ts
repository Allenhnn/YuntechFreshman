import { bookshopExit } from '../buildings/bookshopExit';
import { healthCenter } from '../buildings/healthCenterLayout';
import { balconyFlight, flight as forecourt, forecourtStairs } from '../buildings/forecourtStairs';
import { cooperativeEntrance } from '../buildings/cooperativeEntrance';
import type { GeoBuilder } from './chunkBuilder';
import type { CampusBuilding } from './campusTypes';

export const STUDENT_CENTRE = 296668597;
export const PERFORMANCE_HALL = 296668624;
export const ACTIVITY_COURT_RING = [128.18,168.83,93.01,175.11,86.95,151.68,123.68,144.81];

// Keep procedurally scattered trees out of the photographed north forecourt.
export const ACTIVITY_FORECOURT_RING = [-2, 38].flatMap((x, i) =>
  (i === 0 ? [-50, -24] : [-24, -50]).flatMap(z => {
    const [wx, , wz] = frame(128.18,168.83,93.01,175.11)(x,0,z);
    return [wx,wz];
  }));

// Plan coordinates on the west side of the activity centre, facing the service road.
function plot(x:number,z:number){
  const [wx,,wz]=frame(128.18,168.83,93.01,175.11)(x,0,-z);
  return [wx,wz];
}
// The front row sits two parking bays farther from the street than the original lot.
export const lotFront=30;
export const activityParking=[...plot(92,lotFront),...plot(92,-3),...plot(110,-3),...plot(110,lotFront)];
export const hallParking=[...plot(-83,lotFront),...plot(-83,-4),...plot(-65,-4),...plot(-65,lotFront)];
// Split the surveyed sidewalk only where the brick crossings and plaza replace it.
export function approachWalks(points:readonly number[]):(readonly number[])[] {
  const [x,z,ex,ez]=points;
  if(points.length!==4 || Math.hypot(x!-2.17,z!-143.62)>.05 || Math.hypot(ex!-213.69,ez!-107.01)>.05)return [points];
  const at=(u:number)=>plot(u,46.335+.00531*u);
  return [[x!,z!,...at(104)], [...at(98),...at(35.5)], [...at(.1),...at(-83)], [...at(-91),ex!,ez!]];
}
export const activityPaths=[
  [...plot(63,-8),...plot(75,-8),...plot(75,-1),...plot(91,-1),...plot(91,-4),
    ...plot(111,-4),...plot(111,-17),...plot(63,-16)],
  [...plot(-65,30),...plot(-35,30),...plot(-35,45),...plot(-65,45)],
  [...plot(-86,-4),...plot(-83,-4),...plot(-83,30),...plot(-86,30)],
  [...plot(-91,28),...plot(-65,lotFront),...plot(-65,51),...plot(-91,51)],
  [...plot(97,lotFront),...plot(105,lotFront),...plot(105,51),...plot(97,51)],
  [...plot(18,41),...plot(118,41),...plot(118,44),...plot(18,44)],
];

// Depth increases towards the lake in this frame (opposite the atrium's local Z).
const lakeSteps=11, lakeTread=.30, lakeHead=.55;
export const lakeStair={
  leftX:30.8, divider:33.15, rightX:35.5, head:lakeHead, steps:lakeSteps, tread:lakeTread,
  turnZ:lakeHead+lakeSteps*lakeTread, shoulder:.65, segments:24,
  plazaY:-2.389, turnY:(1.125-2.389)/2
};
export function lakeStairEdge(i:number) {
  const angle=Math.PI*i/lakeStair.segments;
  return {x:lakeStair.divider-(lakeStair.rightX-lakeStair.leftX)/2*Math.cos(angle),
    z:lakeStair.turnZ+lakeStair.shoulder+1.65*Math.sin(angle)};
}

type Point = [number, number, number];
type Tint = readonly [number, number, number];
const concrete: Tint = [0.44, 0.43, 0.39];
const edge: Tint = [0.32, 0.31, 0.28];
const steel: Tint = [0.19, 0.20, 0.19];
const metal: Tint = [0.55, 0.56, 0.52];

// Shared parapet vertices, including the four short bays carrying the store banner.
const roofLeft=-.52, noseStart=6.35;
export const lakeWing=[
  ...Array.from({length:7},(_,i)=>-22+i),
  ...Array.from({length:10},(_,i)=>-16+1.1*(i+1)),
  ...Array.from({length:3},(_,i)=>-5+(roofLeft+5)*(i+1)/4),
  // Use the exact endpoint. Overshooting by even one ulp makes the fractional power NaN.
  roofLeft
].map(x=>[x,noseStart+(16.4-noseStart)*Math.sin((roofLeft-x)/(roofLeft+22)*Math.PI/2)**.85] as const);

/** Local x along a surveyed wall, z out toward the plaza, y above grade. */
function frame(x: number, z: number, endX: number, endZ: number) {
  const length = Math.hypot(endX - x, endZ - z);
  const dx = (endX - x) / length, dz = (endZ - z) / length;
  return (a: number, y: number, o: number): Point => [x + a * dx + o * dz, y, z + a * dz - o * dx];
}

function quad(g: GeoBuilder, points: Point[], color: Tint) {
  const [a, b, c] = points as [Point, Point, Point, Point];
  const u = b.map((v, i) => v - a[i]!), v = c.map((n, i) => n - a[i]!);
  const nx = u[1]! * v[2]! - u[2]! * v[1]!, ny = u[2]! * v[0]! - u[0]! * v[2]!, nz = u[0]! * v[1]! - u[1]! * v[0]!;
  const len = Math.hypot(nx, ny, nz);
  const ids = points.map(([x, y, z]) => g.vertex(x, y, z, nx / len, ny / len, nz / len, 0, 0, color));
  g.tri(ids[0]!, ids[1]!, ids[2]!);
  g.tri(ids[0]!, ids[2]!, ids[3]!);
}

/** Sloped rectangular section. Heights are specified at its two depth edges. */
function section(g: GeoBuilder, at: ReturnType<typeof frame>, x0: number, x1: number,
  z0: number, z1: number, low0: number, low1: number, height: number, color: Tint) {
  const bottom = [at(x0, low0, z0), at(x1, low0, z0), at(x1, low1, z1), at(x0, low1, z1)];
  const top = bottom.map(([x,y,z]): Point => [x,y + height,z]);
  quad(g, top, color);
  quad(g, [...bottom].reverse(), color);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(g, [bottom[i]!, bottom[j]!, top[j]!, top[i]!], color);
  }
}

export function buildActivityComplex(b: CampusBuilding, solid: GeoBuilder, glass: GeoBuilder, stairRamps?: GeoBuilder) {
  const centre = b.id === STUDENT_CENTRE;
  // The centre's open court spans its old east wing to the shared hall wall.
  const at = centre ? frame(128.18,168.83,93.01,175.11) : frame(181.09,123.37,187.55,164.46);
  const box = (x0: number,x1: number,z0: number,z1: number,y: number,h: number,c: Tint = concrete) =>
    section(solid, at, x0,x1,z0,z1,y,y,h,c);
  if (centre) {
    // Photos 14–16 and 23–26: two open ends, galleries down the sides,
    // overhead bridges and a glazed ridge visible from inside the court.
    for (const x of [1, 32]) {
      for (const z of (x === 1 ? [-4] : [-22,-13,-4])) {
        const foot=x===1||z===-13?3.6:0;
        box(x,x+.65,z,z+.65,foot,10.8-foot);
      }
      for (const y of [3.6,7.2]) {
        if (y === 3.6) {
          // Leave headroom over the first treads of the inset return stair.
          box(x===1?-1.3:32.4,x===1?3.6:37.3,-22.5,0,y-.32,.32);
          box(x===1?-1.3:34.75,x===1?1.25:37.3,-24,-22.5,y-.32,.32);
        } else box(x-1,x+2.6,-24,0,y-.32,.32);
        const inner = x < 10 ? x+2.4 : y === 3.6 ? 32.4 : x-1; // (on the slab's own edge)
        box(inner,inner+.16,y === 3.6 ? -22.5 : -24,0,y,.95,edge);
      }
    }
    for (const z of [-23.6,-2.4]) {
      box(.1,35.5,z,z+2.3,6.8,.4);
      box(.1,35.5,z,z+.2,7.2,.95,edge);
      box(.1,35.5,z+2.1,z+2.3,7.2,.95,edge);
    }
    // North facade: exposed coffered soffit, illustrated fascia and square piers.
    const sand: Tint = [.47,.405,.31], shadow: Tint = [.25,.22,.18];
    box(4.1,31.5,-28.8,-21.8,9.53,.24,sand);
    for(const [a,b] of [[.1,4.1],[31.5,35.5]]) box(a,b,-27.95,-21.8,9.53,.24,sand);
    box(4.1,31.5,-28.8,-28.42,8.875,1.2,sand);
    for (let bay=0; bay<=12; bay++) {
      const x=.2+bay*2.9;
      box(x,x+.28,x<4.1||x+.28>31.5?-27.95:-28.5,-21.8,8.94,.6,sand);
    }
    for (const z of [-26.2,-23.8]) box(.1,35.5,z,z+.22,9.15,.41,sand);
    for (const x of [2,11.6,23.7,33]) {
      if (x !== 2) box(x,x+.65,-25.1,-24.35,0,9.54,shadow);
      box(x-.42,x+1.07,-26.2,-23.5,8.64,.38,sand);
    }
    // The triangular glass gable presents its end to the entrance.
    const roofAt = (a:number,y:number,o:number) => at(o,y,-a);
    for (const [x0,x1,h0,h1] of [[8.5,17.8,10.1,13.55],[17.8,27.1,13.55,10.1]] as const) {
      // Short entrance gable in front of the transverse atrium lantern.
      section(glass,roofAt,20,23.5,x0,x1,h0,h1,.07,metal);
      section(solid,roofAt,23.3,23.5,x0,x1,h0-.2,h1-.2,.21,steel);
      for(let k=0;k<5;k++) {
        const x=x0+(x1-x0)*k/5, h=h0+(h1-h0)*k/5;
        box(x,x+.08,-23.5,-20,h-.08,.12,steel);
        if(h>10.2) box(x,x+.08,-23.55,-23.43,10.07,h-10.07,steel);
      }
    }
    for(const [a,b] of [[.1,8.5],[27.1,35.5]] as const) box(a,b,-23.5,-20,9.85,.28,sand);
    box(.1,35.5,-3,0,9.85,.28,sand);
    for(const [z0,z1,h0,h1] of [[-20,-11.5,10.7,13.45],[-11.5,-3,13.45,10.7]] as const) {
      section(glass,at,.1,35.5,z0,z1,h0,h1,.07,metal);
      for(let x=.2;x<35.5;x+=1.75) section(solid,at,x,x+.085,z0,z1,h0-.1,h1-.1,.11,steel);
      for(let k=0;k<5;k++) {
        const z=z0+(z1-z0)*k/5, h=h0+(h1-h0)*k/5;
        box(.1,35.5,z,z+.085,h-.1,.11,steel);
      }
    }
    for(const z of [-20,-3]) {
      section(glass,at,.1,35.5,z,z+.045,9.3,9.3,1.4,metal);
      for(let x=.25;x<35.5;x+=1.75) box(x,x+.09,z-.05,z+.07,9.3,1.4,steel);
    }
    // The hall-side gallery crosses the sightline from the north stair.
    // Its two outer piers leave the ground-floor axis open into the wing.
    box(0,6,-20,-3,3.34,.26);
    box(5.65,6,-20,-3,3.6,.57);
    for (const z of [-19.75,-4.05]) {
      box(5.3,6,z,z+.72,1.125,8.18);
    }
    for (const y of [4.32,4.54]) box(5.78,5.84,-19.7,-3.3,y,.055,steel);
    for (let z=-19.5;z<-3.3;z+=2) box(5.78,5.84,z,z+.055,4.17,.42,steel);
    box(5.4,6,-20,-3,7.04,.60);
    // The opposite wing keeps its covered upper landing.
    box(28,35.7,-20,-3,6.82,.38,concrete);
    for(const x of [6,25.5]) {
      box(x,x+2.3,-2.15,-1.55,1.46,.12,[.36,.24,.15]);
      for(const offset of [.18,1.9]) box(x+offset,x+offset+.17,-2.1,-1.6,1.125,.34,edge);
    }
    // Shadowed square openings in the two high concrete returns framing the sign.
    for (const x of [.1,31.9]) {
      box(x,x+3.6,-27,-22.5,9.8,.72);
      box(x,x+.75,-27,-22.5,10.52,1.4);
      box(x+2.65,x+3.6,-27,-22.5,10.52,1.4);
      box(x,x+3.6,-27,-22.5,11.92,.62);
    }
    // North-west stair tower. Its projecting balcony screens the recessed
    // stair from the plaza; one straight flight climbs into the first-floor hall.
    const strip = (x0:number,x1:number,z0:number,z1:number,depth:number,y:number,h:number,c:Tint) => {
      const bottom=[at(x0,y,z0),at(x1,y,z1),at(x1,y,z1+depth),at(x0,y,z0+depth)];
      const top=bottom.map(([x,base,z]):Point=>[x,base+h,z]);
      quad(solid,top,c); quad(solid,[...bottom].reverse(),c);
      for(let i=0;i<4;i++) {
        const j=(i+1)%4;
        quad(solid,[bottom[i]!,bottom[j]!,top[j]!,top[i]!],c);
      }
    };
    const platformY = forecourt.top, bottomZ = -balconyFlight.startZ, leftTop = -25.4;
    // Street entrances belong to the exterior, including when 1F furniture is culled.
    // Campus depth runs opposite to plan Z. Descend seven treads from each landing.
    const approach:Tint=[.68,.68,.65];
    for(const [x,z,width,landing,tread] of [
      [healthCenter.exitX,healthCenter.exitZ,4.9,1.10,.34],
      [bookshopExit.x,bookshopExit.z,6,1.12,.34],
      [-46,30,11,1.20,.45],
    ] as const){
      const a=x-width/2, b=x+width/2, lip=-z-landing;
      box(a,b,lip,-z,0,platformY,approach);
      for(let i=0;i<7;i++){
        const end=lip-i*tread;
        box(a,b,end-tread,end,0,platformY*(7-i)/8,approach);
      }
      if(stairRamps) section(stairRamps,at,a,b,lip-7*tread,lip,-.055,platformY-.055,.065,approach);
    }
    // A10: a level turn beside the stairs, then a 1:12 ramp toward the plaza.
    // The local frame runs across the walk, with depth increasing uphill.
    const start=bookshopExit.x+3, highX=start+1.6, lowX=highX+12*platformY;
    const back=bookshopExit.z+.6, front=back+1.94;
    const [ox,,oz]=at(0,0,0),[ex,,ez]=at(0,0,1);
    const across=frame(ox,oz,ex,ez);
    box(start,highX,-front,-bookshopExit.z,0,platformY,approach);
    // A solid wedge closes the sides all the way to grade.
    const rampTop=[at(highX,platformY,-front),at(lowX,0,-front),
      at(lowX,0,-back),at(highX,platformY,-back)];
    quad(solid,rampTop,approach);
    for(const z of [front,back]){
      const side=[at(highX,-.06,-z),at(lowX,-.06,-z),at(lowX,0,-z),at(highX,platformY,-z)];
      quad(solid,z===front?side:side.reverse(),concrete);
      const a=-z+(z===front?0:-.10);
      section(solid,across,a,a+.10,-lowX,-highX,0,platformY,.12,concrete);
      for(const h of [.42,.68,.94]){
        section(solid,across,a+.025,a+.075,-lowX,-highX,h,h+platformY,.05,metal);
        if(z===front)box(start,highX,a+.025,a+.075,platformY+h,.05,metal);
      }
      for(let i=0;i<=10;i++){
        const x=highX+(lowX-highX)*i/10;
        box(x-.026,x+.026,a+.025,a+.075,platformY*(1-i/10),.98,metal);
      }
    }
    box(start,start+.055,-front,-front+.055,platformY,.98,metal);
    box(start,start+.055,-31.22,-31.165,platformY,.98,metal);
    for(const h of [.42,.68,.94])box(start,start+.055,-front,-31.165,platformY+h,.05,metal);
    box(start,highX,-front,-front+.10,platformY,.12,concrete);
    // Fixed returns of the recessed theatre lobby and the A6 entrance piers.
    if(stairRamps){
      for(const [a,b] of [[-58,-51.45],[-40.55,-29]])
        section(stairRamps,at,a,b,-31.19,-30,0,0,3.59,concrete);
      for(const side of [-1,1]){
        const x=healthCenter.exitX+side*2.64;
        section(stairRamps,at,x-.18,x+.18,-30.165,-29,platformY,platformY,5.28,concrete);
      }
    }
    const stainless:Tint=[.52,.52,.48];
    for(const [x,z,offset,tread] of [[-46,31.2,5.21,.45],[healthCenter.exitX,healthCenter.exitZ+1.1,2.31,.34]]){
      for(const side of [-1,1]){
        const a=x+side*offset;
        for(const h of [.53,.89])
          section(solid,at,a-.027,a+.027,-z-7*tread,-z,h,platformY+h,.052,stainless);
        for(const i of [0,3,7]){
          const y=platformY*(1-i/7);
          box(a-.026,a+.026,-z-i*tread-.026,-z-i*tread+.026,y,.93,stainless);
        }
      }
    }
    // The main approach spans 12.5..23.5. Reflect each entrance about its
    // centre, ordering face endpoints so the normals and collisions face out.
    for (const right of [false,true]) {
      const xAt=(x:number)=>right?36-x:x;
      const bounds=(a:number,b:number):[number,number]=>right?[xAt(b),xAt(a)]:[a,b];
      const box=(a:number,b:number,z0:number,z1:number,y:number,h:number,c:Tint=concrete)=>
        section(solid,at,...bounds(a,b),z0,z1,y,y,h,c);
      const slope=(a:number,b:number,z0:number,z1:number,y0:number,y1:number,h:number,c:Tint)=>
        section(solid,at,...bounds(a,b),z0,z1,y0,y1,h,c);
      const fascia=(a:number,b:number,z0:number,z1:number,d:number,y:number,h:number,c:Tint)=>
        strip(...bounds(a,b),right?z1:z0,right?z0:z1,d,y,h,c);
      // Plaza-left entrance beside the planter. The straight flight meets the
      // bookshop door's platform beneath the projecting concrete balcony.
      const leftFoot=-28.41, leftSteps=7;
      const leftTread=(leftTop-leftFoot)/leftSteps;
      const tile: Tint=[.55,.53,.48], reveal: Tint=[.26,.25,.23];
      for(let i=0;i<leftSteps;i++) {
        const z=leftFoot+i*leftTread, top=platformY*(i+1)/leftSteps;
        box(-1.2,1.12,z,z+leftTread,0,top,tile);
        box(-1.2,1.12,z,z+.055,top-.025,.032,edge);
      }
      box(-1.3,0,leftTop,-25,0,platformY,tile);
      box(-1.3,0,-25,0,0,platformY,tile);
      box(-1.48,-1.2,-28.5,-25,0,7.5,tile);
      box(-1.48,-1.2,-25,-21.4,3.6,3.9,tile);
      for(const x of [-1.12,1.03]) {
        slope(x,x+.055,leftFoot,leftTop,.94,platformY+.94,.055,metal);
        for(let i=0;i<leftSteps;i+=3) {
          const z=leftFoot+(i+.5)*leftTread;
          box(x,x+.055,z,z+.055,platformY*(i+1)/leftSteps,.88,metal);
        }
      }
      // Shallow storage bay beside the stairs, beneath the sloping soffit.
      box(1.12,1.25,leftFoot,leftTop,0,platformY,tile);
      // Return flight over the blue drums. Enter from the first-floor
      // platform, climb toward the plaza and turn left onto the balcony.
      const {top:balconyY,steps:returnSteps,left,right:outer}=balconyFlight;
      const landingZ=-balconyFlight.endZ;
      const returnTread=(bottomZ-landingZ)/returnSteps, rise=(balconyY-platformY)/returnSteps;
      box(3.52,3.75,-28.2,bottomZ,0,7.65,tile);
      for(let i=0;i<returnSteps;i++) {
        const z=bottomZ-i*returnTread, top=platformY+(i+1)*rise;
        box(left,outer,z-returnTread,z,top-rise-.14,rise+.14,tile);
      }
      slope(left,outer,landingZ,bottomZ,balconyY-rise-.17,platformY-.17,.07,tile);
      for(const x of [1.27,3.44]) {
        slope(x,x+.055,landingZ,bottomZ,balconyY+.9,platformY+.9,.055,metal);
        for(let i=1;i<returnSteps;i+=4) {
          const z=bottomZ-(i+.5)*returnTread, top=platformY+(i+1)*rise;
          box(x,x+.055,z,z+.055,top,.9,metal);
        }
      }
      // Both curved fascias share the same radius. Between them the
      // balcony is open, with its rear doorway set back from the rail.
      const lip=(x:number)=>-28.5+1.15*(1-Math.sqrt(1-Math.min(1,Math.max(0,(x-2.25)/1.5))**2));
      for(let i=0;i<16;i++) {
        const x=-1.48+i*5.23/16, next=x+5.23/16;
        const z=lip(x), end=lip(next);
        // Extend each curved front panel only to the head of the stairs.
        fascia(x,next,z,end,Math.max(landingZ-z,landingZ-end)+.01,3.58,.28,tile);
        fascia(x,next,z,end,.17,3.86,.90,tile);
        for(const y of [4.84,4.99]) fascia(x,next,z+.04,end+.04,.055,y,.055,metal);
        if(i%3===0) box(x,x+.055,z+.04,z+.095,4.76,.28,metal);
        fascia(x,next,z,end,7.2,7.12,.38,tile);
        fascia(x,next,z,end,.19,7.5,.52,tile);
      }
      box(-1.48,3.75,-28.48,-28.12,7.95,1.68,tile);
      box(-1.48,.28,-28.48,-28.12,9.63,1.58,tile);
      box(1.86,3.75,-28.48,-28.12,9.63,1.58,tile);
      box(-1.48,3.75,-28.48,-28.12,11.21,1.05,tile);
      box(-1.48,3.75,-28.12,-21.3,12.1,.16,tile);
      box(-1.48,-1.2,-28.12,-21.3,7.95,4.15,tile);
      box(-1.48,1.25,landingZ,-22.3,3.58,.28,tile);
      // Level out onto the existing 2F gallery (3.60 m) through the return.
      slope(0,1.25,-22.3,-20.5,3.58,3.32,.28,tile);
      box(-1.2,0,-21.72,-21.5,balconyY,3.26,reveal);
      box(1.5,3.5,-21.72,-21.5,balconyY,3.26,reveal);
      // The adjoining 1F/2F wing ends at x=-6 on the z=-30 street line.
      // Its curved return meets the tower at x=-1.48, z=-28.5.
      const cornerX=-6.08, cornerZ=-28.5;
      for(let i=0;i<20;i++) {
        const angle=i*Math.PI/40, next=(i+1)*Math.PI/40;
        const x=cornerX+4.60*Math.sin(angle), xx=cornerX+4.60*Math.sin(next);
        const z=cornerZ-1.55*Math.cos(angle), zz=cornerZ-1.55*Math.cos(next);
        fascia(x,xx,z,zz,.18,.02,12.24,tile);
        fascia(x,xx,z,zz,3.3,12.10,.16,tile);
        for(const y of [2.08,5.3]) {
          fascia(x,xx,z-.035,zz-.035,.04,y,1.0,[.16,.20,.21]);
          fascia(x,xx,z-.06,zz-.06,.065,y-.08,.08,edge);
          if(i%3===0) box(x,x+.05,z-.075,z+.06,y,1.0,edge);
        }
      }
      // Close the returns up to the recessed top floor and the tower window wall.
      box(cornerX,cornerX+.16,-30,-26.85,7.2,5.06,tile);
      box(-1.48,-1.3,cornerZ,-24.85,.02,12.24,tile);
      box(0,1.25,leftTop,bottomZ,0,platformY);
      box(0,3.75,bottomZ,.55,0,platformY);
    }
    // Central stair, level side bypasses and the paired stepped planting beds.
    for (let i=0;i<7;i++) box(12.5,23.5,-30.9+i*.43,-30.47+i*.43,.075,(i+1)*.15,edge);
    // Cut the deck itself so the collider follows each descending flight.
    const {near,far,steps:count,tread:run,rise:drop}=forecourt;
    box(3.75,32.25,-27.89,-far,0,platformY);
    box(3.75,32.25,-near,.55,0,platformY);
    const [leftFlight,rightFlight]=forecourtStairs;
    box(leftFlight.start,rightFlight.start,-far,-near,0,platformY);
    for(const {min,max,start,end,foot,dir,bottom} of forecourtStairs){
      const span=(a:number,b:number,y:number,h:number,color:Tint)=>
        box(Math.min(a,b),Math.max(a,b),-far,-near,y,h,color);
      for(let i=0;i<count;i++){
        const x=start+dir*i*run, y=platformY-(i+1)*drop;
        span(x,x+dir*run,0,y,concrete);
        span(x+dir*.03,x+dir*.08,y,.005,steel);
      }
      span(foot,end,0,bottom,edge);
      // The existing return-stair wall closes the landing. Leave the planter
      // side clear and turn the courtyard guard across half of the mouth.
      const green:Tint=[.15,.32,.22], lip=forecourt.guardEnd;
      box(min,max,-near-.055,-near+.055,platformY,.115,edge);
      box(start-.055,start+.055,-lip,-near-.055,platformY,.115,edge);
      const post=(x:number,z:number)=>box(x-.035,x+.035,-z-.035,-z+.035,platformY,1.08,green);
      for(let i=0;i<6;i++) post(start+(end-start)*i/6,near);
      post(start,lip);
      for(const h of [.29,.54,.79,1.04]){
        box(min,max,-near-.028,-near+.028,platformY+h,.056,green);
        box(start-.028,start+.028,-lip,-near-.028,platformY+h,.056,green);
      }
    }
    for(const start of [1.6,24.1]) {
      const x=start<2?3.78:start, end=start<2?start+10.1:32.22;
      box(x,end,-29.4,-26.1,.08,.65);
      box(x+.15,end-.15,-28.85,-26.3,.73,.52);
      box(x+.24,end-.24,-28.65,-26.45,1.25,.28,[.12,.17,.064]);
    }
    for(const x of [12.45,23.45]) {
      section(solid,at,x,x+.065,-30.78,-27.9,1.08,2.07,.065,metal);
      for(const [z,y] of [[-30.7,.23],[-29.35,.68],[-27.95,1.08]]) box(x,x+.065,z,z+.065,y,.91,metal);
    }
    // Looking inland from the lake, the lower flight is on the left.
    // Both flights meet the same level turning deck at their lake ends.
    const {plazaY,turnY,head,steps,tread,turnZ,leftX,divider,rightX,shoulder}=lakeStair;
    const rail:Tint=[.33,.43,.37], tile:Tint=[.49,.44,.36];
    for(const upper of [true,false]) {
      const near=upper?platformY:plazaY, rise=(turnY-near)/steps;
      const a=upper?leftX:divider, b=upper?divider:rightX;
      for(let i=0;i<steps;i++) {
        const z=head+i*tread, top=near+rise*(upper?i+1:i);
        box(a,b,z,z+tread,plazaY-.08,top-plazaY+.08,tile);
        const nose=upper?z+tread-.034:z;
        box(a,b,nose,nose+.034,top-.01,.014,edge);
      }
      // A continuous foot surface follows the nosings so the capsule can
      // ascend without catching on the thin contrasting edge of each tread.
      if(stairRamps) section(stairRamps,at,a,b,head,turnZ,near-.055,turnY-.055,.065,tile);
      // Open ends lead onto the upper terrace and the paved lower plaza.
      const rim=upper?leftX:rightX-.12;
      section(solid,at,rim,rim+.12,head,turnZ,near-.06,turnY-.06,.62,concrete);
      for(const h of [.72,.92]) section(solid,at,rim+.035,rim+.085,head,turnZ,near+h,turnY+h,.05,rail);
      for(let i=0;i<=steps;i+=2) {
        const z=head+i*tread;
        box(rim+.035,rim+.085,z,z+.05,near+i*rise+.53,.42,rail);
      }
    }
    section(solid,at,divider-.09,divider+.09,head,turnZ,platformY-.12,turnY-.12,.74,concrete);
    section(solid,at,divider-.04,divider+.04,head,turnZ,platformY+.73,turnY+.73,.06,metal);
    for(let i=0;i<=steps;i+=2) {
      box(divider-.025,divider+.025,head+i*tread,head+i*tread+.05,
        platformY+(turnY-platformY)*i/steps+.61,.15,metal);
    }
    // Wrap the exposed edge above the lower run, leaving the upper flight open.
    // The narrow covered walk returns along the classroom wall toward the lake.
    const outer=rightX+.10, endZ=turnZ+shoulder, wallX=37.3;
    const mint:Tint=[.37,.56,.45], plaster:Tint=[.69,.67,.61];
    box(rightX,wallX,head,endZ,platformY-.23,.23);
    box(wallX-.16,wallX,-1.66,endZ,platformY,3.6-platformY,plaster);
    box(outer,wallX,endZ-.16,endZ,platformY,3.6-platformY,plaster);
    box(rightX,wallX,0,endZ,3.6,.25);
    box(divider,outer+.06,head-.15,head,platformY,.12);
    box(outer-.06,outer+.06,head,endZ,platformY,.12);
    for(const h of [.26,.49,.72,.95]){
      box(divider,outer+.03,head-.10,head-.045,platformY+h,.055,mint);
      box(outer-.03,outer+.03,head-.10,endZ,platformY+h,.055,mint);
    }
    for(const [a,b] of [[divider,head-.073],[(divider+outer)/2,head-.073],
      [outer,head-.073],[outer,1.8],[outer,3.1],[outer,endZ-.20]]){
      box(a-.033,a+.033,b-.033,b+.033,platformY,.99,mint);
    }
    // Join the sloped centre handrail to the new guard at the landing.
    box(divider-.04,divider+.04,head-.10,head+.04,platformY+.73,.065,metal);
    // Straight shoulders leave clear turning space before the curved rail.
    for(let i=0;i<lakeStair.segments;i++) {
      const a=lakeStairEdge(i), b=lakeStairEdge(i+1);
      const base=[at(a.x,plazaY-.08,turnZ),at(b.x,plazaY-.08,turnZ),
        at(b.x,plazaY-.08,b.z),at(a.x,plazaY-.08,a.z)];
      const deck=base.map(([x,,z]):Point=>[x,turnY,z]);
      quad(solid,deck,tile);
      for(const side of [2,...(i===0?[3]:[]),...(i===lakeStair.segments-1?[1]:[])]) {
        const j=(side+1)%4;
        quad(solid,[base[side]!,base[j]!,deck[j]!,deck[side]!],concrete);
      }
      strip(a.x,b.x,a.z-.10,b.z-.10,.10,turnY,.13,concrete);
      for(const h of [.28,.50,.72,.94]) strip(a.x,b.x,a.z-.07,b.z-.07,.05,turnY+h,.045,rail);
      if(i%4===0) box(a.x,a.x+.045,a.z-.08,a.z-.035,turnY+.13,.84,rail);
    }
    for(const x of [leftX,rightX-.05]){
      for(const h of [.28,.50,.72,.94]) box(x,x+.05,turnZ,turnZ+shoulder,turnY+h,.045,rail);
      box(x,x+.05,turnZ+shoulder-.05,turnZ+shoulder,turnY,.98,rail);
    }
    // Opposite end of the terrace: both runs descend towards the plaza,
    // beneath the rounded canopy. The centre rail follows the level landing.
    const stairLeft=.20, stairRight=5.00, centreRail=(stairLeft+stairRight)/2;
    const restStart=head+steps*.32, restEnd=restStart+1.48;
    // Close the basement pocket from the terrace glazing to the stair head.
    // The shop uses plan Z, measured in the opposite direction to this frame.
    const jambX=cooperativeEntrance.x+cooperativeEntrance.width/2;
    const doorDepth=-cooperativeEntrance.z;
    const terraceWallDepth=-1.84, foundation=cooperativeEntrance.base-.08;
    box(stairLeft,stairRight,terraceWallDepth,head,foundation,-foundation);
    box(jambX,stairLeft,terraceWallDepth,doorDepth,foundation,.80-foundation);
    // The jamb meets the sloping cheek at the door line with a solid return.
    const firstRise=(platformY-turnY)/steps;
    for(let i=0;i<steps;i++){
      const start=head+i*.32, end=Math.min(start+.32,doorDepth);
      if(start>=end) break;
      const top=platformY-(i+1)*firstRise;
      if(top+.65>.80) box(jambX,stairLeft,start,end,.80,top+.65-.80);
    }

    const stoneStep:Tint=[.46,.44,.39];
    for(const [start,high,low] of [[head,platformY,turnY],[restEnd,turnY,plazaY]]) {
      const end=start+steps*.32, rise=(high-low)/steps;
      for(let i=0;i<steps;i++) {
        const z=start+i*.32, top=high-(i+1)*rise;
        box(stairLeft,stairRight,z,z+.32,plazaY-.10,top-plazaY+.10,stoneStep);
        box(stairLeft,stairRight,z+.29,z+.32,top-.015,.018,edge);
      }
      if(stairRamps) section(stairRamps,at,stairLeft,stairRight,start,end,high-.055,low-.055,.065,stoneStep);
      for(const x of [stairLeft,stairRight-.14]) {
        section(solid,at,x,x+.14,start,end,high-.17,low-.17,.82,concrete);
        section(solid,at,x+.04,x+.095,start,end,high+.87,low+.87,.055,metal);
      }
      section(solid,at,centreRail-.035,centreRail+.035,start,end,high+.87,low+.87,.055,metal);
      for(const x of [stairLeft+.07,centreRail,stairRight-.07]) {
        for(let k=0;k<=steps;k+=2){
          const z=start+k*.32, y=high-k*rise;
          box(x-.025,x+.025,z,z+.05,y-rise,.89+rise,metal);
        }
      }
    }
    box(stairLeft,stairRight,restStart,restEnd,plazaY-.1,turnY-plazaY+.1,stoneStep);
    for(const x of [stairLeft,stairRight-.14]) box(x,x+.14,restStart,restEnd,turnY,.65);
    for(const x of [stairLeft+.07,centreRail,stairRight-.07]) {
      box(x-.035,x+.035,restStart,restEnd,turnY+.87,.055,metal);
      box(x-.025,x+.025,restStart,restStart+.05,turnY,.88,metal);
    }

    // A rectangular soffit joins the gallery, then a semicircular nose
    // overhangs the lower flight. The outer pier sits beyond the handrail.
    const roofRight=5.66, roofBase=3.65;
    const capR=(roofRight-roofLeft)/2, capX=roofLeft+capR;
    box(roofLeft,roofRight,-.6,noseStart,roofBase,.78);
    for(let i=0;i<32;i++) {
      const point=(j:number,y:number)=>at(capX-capR*Math.cos(j*Math.PI/32),y,
        noseStart+capR*Math.sin(j*Math.PI/32));
      const a=point(i,roofBase), b=point(i+1,roofBase);
      const ta=point(i,roofBase+.78), tb=point(i+1,roofBase+.78);
      quad(solid,[b,a,ta,tb],concrete);
      // Each cap triangle uses the same centre on the straight chord.
      for(const [y,p,q,ny] of [[roofBase,b,a,-1],[roofBase+.78,ta,tb,1]] as const){
        const ids=[at(capX,y,noseStart),p,q].map(([x,h,z])=>solid.vertex(x,h,z,0,ny,0,0,0,concrete));
        solid.tri(ids[0]!,ids[2]!,ids[1]!);
      }
    }
    for(const x of [roofLeft,roofRight-.42]) box(x,x+.42,noseStart-.38,noseStart+.08,plazaY,roofBase-plazaY);
    // Black-framed glazing on the wing side above the open B1 passage.
    box(roofLeft,roofLeft+.19,.55,noseStart,1.13,.36);
    box(roofLeft,roofLeft+.19,.55,noseStart,3.26,.39);
    section(glass,at,roofLeft+.05,roofLeft+.11,.55,noseStart,1.49,1.49,1.77,[.40,.49,.48]);
    for(let i=0;i<=5;i++){
      const z=.55+(noseStart-.55)*i/5;
      box(roofLeft,roofLeft+.19,z-.025,z+.025,1.49,1.77,steel);
    }
    box(roofLeft,roofLeft+.19,.55,noseStart,2.81,.05,steel);
    for(const z of [1.8,4.7,7.15]) box(capX-.36,capX+.36,z,z+.12,roofBase-.04,.04,[.85,.83,.69]);
    // The lake wing sweeps away from the stair pier. Use the same curve for
    // the soffit, parapet and window frames so the transoms follow the glass.
    const frameTint:Tint=[.095,.105,.10];
    for(let i=0;i<lakeWing.length-1;i++){
      const [x0,z0]=lakeWing[i]!, [x1,z1]=lakeWing[i+1]!;
      for(const [base,height] of [[.80,.66],[3.45,.98]]){
        const back=x0< -16?14.98:x0< -5?9.98:4.98;
        const bottom=[at(x0,base,back),at(x1,base,back),at(x1,base,z1),at(x0,base,z0)];
        const top=bottom.map(([x,y,z]):Point=>[x,y+height,z]);
        quad(solid,top,concrete);
        quad(solid,[...bottom].reverse(),concrete);
        quad(solid,[bottom[3]!,top[3]!,top[2]!,bottom[2]!],concrete);
        if(i===0) quad(solid,[bottom[0]!,top[0]!,top[3]!,bottom[3]!],concrete);
        if(i===lakeWing.length-2) quad(solid,[bottom[1]!,bottom[2]!,top[2]!,top[1]!],concrete);
      }
      const pane:Tint=i%4===0?[.26,.31,.30]:[.31,.36,.35];
      quad(glass,[at(x0,1.46,z0-.04),at(x0,3.45,z0-.04),
        at(x1,3.45,z1-.04),at(x1,1.46,z1-.04)],pane);
      for(const y of [1.46,1.86,2.98,3.39]) strip(x0,x1,z0-.08,z1-.08,.10,y,.06,frameTint);
      box(x0,x0+.075,z0-.10,z0+.035,1.46,1.99,frameTint);
      if(i%6===2 && x0< -6) box(x0,x0+.38,z0-.54,z0-.16,plazaY,.80-plazaY);
    }
    // Lake elevation: a round-ended bay over the B1 entry. The straight
    // chord is open to the existing platform at the same finished level.
    const bayCentre = 17.5, bayRadius = 3.1, baySegments = 32;
    const bayPoint = (segment: number) => {
      const angle = Math.PI * segment / baySegments;
      return { x: bayCentre - bayRadius * Math.cos(angle), z: .78 + 2.2 * Math.sin(angle) };
    };
    const grout: Tint = [.37,.40,.38];
    const blocks: Tint[] = [[.50,.58,.55],[.54,.61,.58],[.48,.56,.54]];
    for (let i = 0; i < baySegments; i++) {
      const a = bayPoint(i), b = bayPoint(i + 1);
      // Each slice runs from the platform edge to the curved outer face.
      for (const [back, base, height] of [[.55,.74,platformY-.74],[-.1,6.8,.4]]) {
        const bottom = [at(a.x,base,back), at(b.x,base,back), at(b.x,base,b.z), at(a.x,base,a.z)];
        const top = bottom.map(([x,y,z]): Point => [x,y+height,z]);
        quad(solid,top,concrete);
        quad(solid,[...bottom].reverse(),concrete);
        for (const side of [2,...(i===0?[3]:[]),...(i===baySegments-1?[1]:[])]) {
          const next=(side+1)%4;
          quad(solid,[bottom[side]!,bottom[next]!,top[next]!,top[side]!],concrete);
        }
      }
      strip(a.x,b.x,a.z-.14,b.z-.14,.14,platformY,.80,concrete);
      strip(a.x,b.x,a.z-.14,b.z-.14,.14,1.925,3.20,grout);
      strip(a.x,b.x,a.z-.14,b.z-.14,.14,5.125,1.675,concrete);
      // Set individual glass blocks proud of the continuous mortar backing.
      for (let row=0; row<14; row++) {
        const y=1.925+row*3.2/14+.012, h=3.2/14-.024;
        const panel = (t:number,level:number) => at(a.x+(b.x-a.x)*t,level,a.z+(b.z-a.z)*t+.008);
        quad(glass,[panel(.045,y),panel(.955,y),panel(.955,y+h),panel(.045,y+h)].reverse(),blocks[(i+row*2)%3]!);
      }
    }
    for (const x of [bayCentre-bayRadius,bayCentre+bayRadius]) {
      box(x-.07,x+.07,.55,.78,platformY,5.675);
    }
    // Each pier lines up with a B1 glazing jamb. The projecting masonry
    // panels stop short of the piers, exposing the metal rails at their ends.
    for(const [start,end] of [[stairRight,bayCentre-bayRadius],[bayCentre+bayRadius,leftX]]){
      box(start,end,-2.38,.58,6.76,.12);
      box(start,end,.22,.58,6.88,1.10);
      box(start,end,.19,.60,7.94,.09,edge);
    }
    for(const x of [7,13,21,27]){
      box(x-.25,x+.25,-2.07,.42,plazaY,platformY-plazaY);
      box(x-.24,x+.24,-.12,.43,platformY,6.88-platformY);
      box(x-.30,x+.30,.40,.47,platformY,6.88-platformY,edge);
    }
    for(const [a,b] of [[stairRight,7],[7,13],[13,bayCentre-bayRadius],
      [bayCentre+bayRadius,21],[21,27],[27,leftX]]){
      const span=b-a;
      if(span<.65) continue;
      box(a,b,.16,.51,platformY,.54);
      for(const h of [.69,.87,1.05]) box(a,b,.23,.28,platformY+h,.045,steel);
      const inset=Math.min(.93,span*.20);
      box(a+inset,b-inset,.11,.55,platformY+.54,.49);
      box(a+inset-.025,b-inset+.025,.09,.575,platformY+1.03,.065,edge);
      for(const x of [a+inset,b-inset]) box(x-.025,x+.025,.23,.28,platformY+.54,.55,steel);
    }
    // Two picnic tables on the switchback side and three on the cooperative side.
    const plank:Tint=[.33,.18,.115], lighter:Tint=[.40,.23,.15], leg:Tint=[.23,.14,.10];
    for(const [x,z] of [[7.7,4.9],[10.5,4.6],[13.3,4.8],[23.1,4.8],[27.2,4.7]]){
      for(let j=0;j<5;j++){
        const front=z-.39+j*.158;
        box(x-1.00,x+1.00,front,front+.148,plazaY+.72,.055,j%2?plank:lighter);
      }
      for(const side of [-1,1]){
        const seat=z+side*.78;
        for(const offset of [-.082,.082])
          box(x-1.02,x+1.02,seat+offset-.076,seat+offset+.076,plazaY+.40,.055,plank);
      }
      for(const foot of [x-.65,x+.65]){
        box(foot-.065,foot+.065,z-.91,z+.91,plazaY+.31,.09,leg);
        for(const side of [-1,1]){
          const lo=side<0?z-.77:z+.27, hi=side<0?z-.27:z+.77;
          section(solid,at,foot-.065,foot+.065,lo,hi,
            plazaY+(side<0?0:.62),plazaY+(side<0?.62:0),.10,leg);
        }
      }
      box(x-.71,x+.71,z-.048,z+.048,plazaY+.27,.10,leg);
    }
    // Low circular stage opposite the central door. The foundation extends
    // below the sloping pond bed; the level apron is approached from inland.
    const stageX=bayCentre, stageZ=21.8, stageTop=plazaY+.21;
    const stagePoint=(i:number,r:number,y:number)=>at(stageX+r*Math.cos(i*Math.PI/32),y,
      stageZ+r*Math.sin(i*Math.PI/32));
    for(let i=0;i<64;i++){
      const ring=(inner:number,outer:number,y:number,tint:Tint)=>{
        quad(solid,[stagePoint(i,inner,y),stagePoint(i,outer,y),
          stagePoint(i+1,outer,y),stagePoint(i+1,inner,y)],tint);
      };
      const rim=3.35;
      quad(solid,[stagePoint(i,rim,stageTop),stagePoint(i,rim,plazaY-1.7),
        stagePoint(i+1,rim,plazaY-1.7),stagePoint(i+1,rim,stageTop)],concrete);
      ring(3.13,rim,stageTop,metal);
      ring(1.78,3.13,stageTop,[.62,.60,.53]);
      ring(1.57,1.78,stageTop,edge);
      const face=[at(stageX,stageTop,stageZ),stagePoint(i,1.57,stageTop),stagePoint(i+1,1.57,stageTop)];
      const ids=face.map(([x,y,z])=>solid.vertex(x,y,z,0,1,0,0,0,[.51,.48,.43]));
      solid.tri(ids[0]!,ids[1]!,ids[2]!);
    }
    for(let slat=0;slat<5;slat++) box(16.82,18.18,2.98,3.04,5.75+slat*.095,.047,steel);
  } else {
    // Parking 9 elevation replaces only the projecting external stair assembly.
    // Use the plan axes to match the stepped corner and the setback roof storey.
    const plan=frame(128.18,168.83,93.01,175.11);
    const stone:Tint=[.42,.40,.35], trim:Tint=[.53,.51,.45], dark:Tint=[.04,.045,.04];
    for(const [x,start,end,base,top,n] of [
      [-59,-5,25,0,7.2,7],[-58,25,30,0,7.2,1],[-33,3,27,7.2,10.8,6],
    ] as const){
      const layer=(offset:number,depth:number,z:number,w:number,y:number,h:number,c:Tint)=>
        section(solid,plan,x-offset-depth,x-offset,-z-w/2,-z+w/2,y,y,h,c);
      layer(.11,.10,(start+end)/2,end-start,base,top-base,stone);
      for(const y of base?[7.24,10.62]:[.08,3.54,6.86])
        layer(.21,.13,(start+end)/2,end-start,y,.15,trim);
      const pitch=(end-start-.96)/n,w=pitch-.55;
      for(const y of base?[8.7]:[2.2,5.38])for(let i=0;i<n;i++){
        const z=start+.48+pitch*(i+.5);
        layer(.21,.06,z,w,y,.71,dark);
        layer(.27,.025,z,w-.1,y+.045,.62,i%3===1?[.28,.28,.23]:[.07,.09,.085]);
        for(const side of [-1,1])layer(.295,.03,z+side*w/6,.04,y,.71,dark);
        layer(.21,.23,z,w+.14,y-.08,.08,trim);
      }
    }
    section(solid,plan,-59.2,-58,-25.21,-25.11,0,0,7.2,stone);
  }
}

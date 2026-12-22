import { hallGlazing } from './lakesideEntrances';

// Plan coordinates shared by the plaza cutouts, stair solids and E prompts.
export const balconyFlight = { startZ:22.5, endZ:27.05, top:3.86, steps:17, left:1.25, right:3.52 };
export const flight = { near:22.55, guardEnd:24.23, far:26.1, top:1.125, steps:5, tread:.46, rise:.165 };
const {steps,tread,rise,top}=flight;

function makeFlight(start:number,end:number,dir:1|-1,exit:'A1'|'A2',doorX:number){
  const foot=start+dir*steps*tread;
  return {start,end,dir,exit,doorX,foot,min:Math.min(start,end),max:Math.max(start,end),
    bottom:top-steps*rise};
}

export const forecourtStairs = [
  makeFlight(10.1,3.75,-1,'A2',hallGlazing.centers[0]),
  makeFlight(25.9,32.25,1,'A1',hallGlazing.centers[1]),
] as const;

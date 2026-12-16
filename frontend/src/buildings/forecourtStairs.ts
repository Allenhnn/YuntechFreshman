import { hallGlazing } from './lakesideEntrances';

// Plan coordinates shared by the plaza cutouts, stair solids and E prompts.
export const flight = { near:24, far:26.04, top:1.125, steps:5, tread:.36, rise:.165, landing:1.2 };
const {steps,tread,rise,landing,top}=flight;
export const forecourtStairs = ([
  {start:10.1,dir:-1,exit:'A2',doorX:hallGlazing.centers[0]},
  {start:25.9,dir:1,exit:'A1',doorX:hallGlazing.centers[1]},
] as const).map(stair=>{
  const foot=stair.start+stair.dir*steps*tread;
  const end=foot+stair.dir*landing;
  return {...stair,foot,end,min:Math.min(stair.start,end),max:Math.max(stair.start,end),
    bottom:top-steps*rise};
});

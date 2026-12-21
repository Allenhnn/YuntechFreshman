import { bookshopFlight, oppositeX, radius, stairLevels } from './bookshopStair';
import { balconyFlight, flight } from './forecourtStairs';

// Only the upward runs from 1F. Anchor the posts and the blocker to the same tread.
const indoor = bookshopFlight(stairLevels[2] - stairLevels[1], false);
const middle = indoor[Math.floor(indoor.length / 2)]!;
const {left, right, startZ, endZ, top, steps} = balconyFlight;
const index = Math.floor(steps / 2);
export const stairClosures = [
  { x:middle.x, y:stairLevels[1]+middle.top, z:middle.z, width:radius, acrossX:false },
  { x:(left+right)/2, y:flight.top+(top-flight.top)*(index+1)/steps,
    z:startZ+(endZ-startZ)*(index+.5)/steps, width:right-left, acrossX:true },
].flatMap(site => [site, {...site, x:oppositeX(site.x)}]);

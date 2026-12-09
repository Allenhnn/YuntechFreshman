import { cooperativeEntrance } from './cooperativeEntrance';

// The B1 patterned hallway starts at z=7. The office jamb meets the
// right-hand edge of the existing passage from the lakeside entrance.
export const basementHallFront = 7;
export const postLeft = cooperativeEntrance.x + cooperativeEntrance.width / 2;
export const postDepthOffset = basementHallFront - 6;
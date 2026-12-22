// Shared by the B1 glass assemblies, sliding sensors and fixed pane colliders.
export const lakesideEntrances = {
  entries: [
    {x:17, z:2, exit:'A3'},
    {x:-31, z:-5, exit:'A5'},
  ],
  span: 4,
  clearWidth: 2,
  height: 2.30,
  label: '湖側廣場入口',
} as const;

// Opposite the lake: the sliding doors lead only into shallow, closed recesses.
const left=-2, right=34, z=19, width=4.4;
const middle=(left+right)/2;
const firstPier=left+width+.4, lastPier=right-width-.6;
export const hallGlazing = {
  left,right,z,back:z+1.5,width,clear:2.2,
  centers:[left+.1+width/2,right-.3-width/2],
  piers:[firstPier,middle,lastPier],
  windows:[[firstPier+.3,middle-.3],[middle+.3,lastPier-.3]]
} as const;

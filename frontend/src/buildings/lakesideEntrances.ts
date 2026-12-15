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
export const hallGlazing = {
  z:23, back:24.5, centers:[2.5,31.5], width:4.4, clear:2.2,
  piers:[5,17,29], windows:[[5.3,16.7],[17.3,28.7]]
} as const;

/** Survey-photo placement in the lakeside B1 plan (metres). */
export const cooperativeEntrance = {
  x: -3.3, z: -2, width: 5.2, slidingWidth: 2.4, height: 2.05,
  apronFront: -8.6, base: -2.475
} as const;

/** Interior storefront on the wall below the bookstore gallery. */
export const cooperativeStorefront = {
  clerkX: -7.1, clerkZ: 20.0,
  x: -11.5, z: 19, doorWidth: 2.4, doorHeight: 2.18, grilleWidth: 1.42
} as const;

export const cooperativeFixtures = [
  ...[-5.0,-8.1,-14.5,-17.7,-21,-24.2,-27.4,-30.6].map((x,i)=>({
    kind:'shelf' as const,x,z:23.2,w:.95,d:3.05,h:1.38,category:i%3
  })),
  {kind:'counter' as const,x:-7.1,z:20.8,w:3.1,d:.76,h:.92},
  {kind:'freezer' as const,x:-4.25,z:26.31,w:2.3,d:.95,h:.86},
  ...Array.from({length:9},(_,i)=>({kind:'fridge' as const,x:-6.32-i*1.64,z:26.38,w:1.62,d:.91,h:2.12,red:i===0}))
];

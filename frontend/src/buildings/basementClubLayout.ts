// Activity-centre B1 plan, measured from the existing stair-side passage.
export const clubCorner = { wallX:71.6, frontX:67.3, frontZ:21.94, endZ:26.2, startZ:7 } as const;

export const basementLift = { wallX:63, z:23.7 } as const;
// Footprints against the equipment-room wall, in approach order.
export const sortingBins = [
  {z:22.30,w:.41,d:.42,h:.49,color:0x354b90,round:true},
  {z:22.82,w:.47,d:.48,h:.64,color:0xab4b42,round:true},
  {z:23.53,w:.62,d:.70,h:.90,color:0x536842,round:false},
  {z:24.32,w:.62,d:.70,h:.90,color:0xbba13a,round:false},
  {z:25.15,w:.56,d:.64,h:.73,color:0x49494a,round:false},
] as const;

// B1 corridor frontage measured along the wall from the factory end.
export const racingOffice = {left:37, right:51.25, frontDoor:50.25, backDoor:38.05, doorWidth:1.06} as const;

// One repeat shares its green boundary with the next 14-tile bay.
const accents = [
  [], [7], [6,7,8], [4,9], [], [3,10], [2,6,7,8,11,12],
  [1,2,6,8,13], [2,6,7,8,12], [3], [11], [5,9], [6,7,8], [7],
];
export const floorPeriod = accents.length * .45;

export function paintBasementFloor(c:CanvasRenderingContext2D,size:number){
  const cell=size/accents.length;
  c.fillStyle='#877d70';c.fillRect(0,0,size,size);
  for(const [row,red] of accents.entries())for(let col=0;col<accents.length;col++){
    const palette=(!row||!col)?['#485c57','#50625e','#52645f']:
      red.includes(col)?['#ae6e59','#b87862','#b27460']:['#d2b99e','#d6bda3','#cfb499'];
    c.fillStyle=palette[(col*7+row*5+row*col)%3]!;
    c.fillRect(col*cell+.5,row*cell+.5,cell-1,cell-1);
    c.fillStyle='rgba(255,250,224,.23)';c.fillRect(col*cell+1,row*cell+1,cell-2,1);
  }
}

// Draw in metres, from the ceiling down. Applied before artwork on custom walls.
export function paintBasementWall(c:CanvasRenderingContext2D,width:number,height:number){
  c.fillStyle='#e3ded0';c.fillRect(0,0,width,height);
  const top=height-2.28;
  c.fillStyle='#86847d';c.fillRect(0,top,width,2.28);
  for(let row=0;row<31;row++)for(let col=0;col<Math.ceil(width/.075);col++){
    const gray=142+((col*29+row*17+col*row)%31);
    c.fillStyle='rgb('+gray+','+(gray-2)+','+(gray-9)+')';
    c.fillRect(col*.075,top+row*.075,.069,.069);
  }
  c.fillStyle='#565854';c.fillRect(0,top-.02,width,.065);c.fillRect(0,height-.09,width,.09);
}

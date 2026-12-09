import { BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, TextureLoader } from 'three';

/** Fittings along the outer wall of the A12 gallery, in activity-centre plan coordinates. */
export function addA12Gallery(root:Group, block:(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void){
  const floor=1.125,wall=19;
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>block(x,floor+y,z,w,h,d,color);
  const face=(w:number,h:number,x:number,y:number,z:number,draw:(c:CanvasRenderingContext2D)=>void,angle=Math.PI)=>{
    const canvas=document.createElement('canvas');canvas.width=768;canvas.height=256;draw(canvas.getContext('2d')!);
    const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;
    const m=new Mesh(new PlaneGeometry(w,h),new MeshStandardMaterial({map}));
    m.rotation.y=angle;m.position.set(x,floor+y,z);root.add(m);
  };
  // Fixed transom details sit above the moving leaves.
  face(.53,.14,37.41,2.16,17.4,c=>{
    c.fillStyle='#263142';c.fillRect(0,0,768,256);c.fillStyle='white';c.font='bold 164px sans-serif';
    c.textAlign='center';c.fillText('A12出口',384,188);
  },Math.PI/2);
  face(.37,.13,37.42,2.37,17.4,c=>{
    c.fillStyle='#399957';c.fillRect(0,0,768,256);c.fillStyle='white';c.font='bold 137px sans-serif';
    c.textAlign='center';c.fillText('出口 EXIT',384,177);
  },Math.PI/2);
  box(39.96,.08,18.78,4.8,1.66,.44,0x625b50);
  for(let row=0;row<6;row++)for(let col=0;col<10;col++){
    const x=37.80+col*.48,y=.11+row*.27;
    box(x,y,18.54,.469,.259,.042,[0xb1a38c,0x958977,0xa89882][(col+row*2)%3]!);
    box(x+.17,y+.16,18.512,.019,.019,.015,0x514c45);
    box(x-.135,y+.015,18.512,.103,.027,.015,0xd5cdb9);
  }
  // Narrow clerestory above the lockers follows the same black framing as the classroom.
  box(39.96,1.78,18.92,4.8,.64,.14,0x444944);
  for(let i=0;i<7;i++)box(37.92+i*.68,1.86,18.837,.63,.49,.019,0xa5b9af);
  // Electrical enclosure, keypad, indicator lamps and intercom below.
  box(42.89,.64,18.89,.72,1.48,.22,0xb9b9ac);
  box(42.89,1.51,18.763,.63,.54,.034,0xcdcec2);
  box(42.89,1.08,18.762,.39,.34,.035,0x6f756f);
  for(let i=0;i<12;i++)box(42.77+(i%3)*.082,1.11+Math.floor(i/3)*.069,18.732,.045,.033,.029,0xbcc4b8);
  box(43.11,1.82,18.735,.03,.03,.02,0x81cf90);
  box(42.9,.27,18.87,.31,.32,.15,0x93968b);
  const glass=new MeshStandardMaterial({color:0xc4dfda,transparent:true,opacity:.19,roughness:.23});
  for(const [left,right] of [[43.6,47.25],[48.75,53.7]]){
    const w=right-left,x=(left+right)/2;
    box(x,0,wall,w,.66,.13,0xb2ab9d);
    const pane=new Mesh(new BoxGeometry(w,1.78,.023),glass);pane.position.set(x,floor+1.55,wall);root.add(pane);
    for(const y of [.66,1.94,2.42])box(x,y,wall-.035,w,.046,.08,0x393a37);
    for(let i=0;i<=3;i++)box(left+i*w/3,.66,wall-.035,.05,1.8,.08,0x393a37);
  }
  // Four workstations face the gallery, with a clear approach between the two pairs.
  for(const x of [44.4,51.6])for(const z of [21,23.5]){
    box(x,.75,z-.06,.32,.025,.17,0x454a49);
    box(x,.77,z-.06,.055,.13,.055,0x555957);
    box(x,.89,z-.06,.56,.34,.045,0x424946);
    box(x,.91,z-.031,.52,.29,.012,0x77949c);
    box(x,.753,z+.21,.42,.018,.14,0x5b6060);
    box(x+.31,.754,z+.21,.062,.025,.095,0x616361);
  }
  box(51.3,.05,18.76,3.90,.71,.48,0xb4ad96);
  for(let i=0;i<10;i++)box(51.3,.12+i*.056,18.51,3.75,.026,.035,0x796f5e);
  for(const x of [50.25,51,52.6]){
    box(x,.77,18.73,.14,.12,.14,0xa67354);
    box(x,.88,18.73,.20,.16,.16,0x677a51);
  }
  face(.64,.94,50.13,1.26,18.90,c=>{
    c.fillStyle='#eee5d5';c.fillRect(0,0,768,256);
    c.fillStyle='#b68c69';c.beginPath();c.ellipse(385,151,217,97,0,0,Math.PI*2);c.fill();
    for(const x of [287,479]){c.fillStyle='#fff9e6';c.beginPath();c.ellipse(x,95,72,39,0,0,Math.PI*2);c.fill();
      c.fillStyle='#514c44';c.beginPath();c.ellipse(x,98,28,21,0,0,Math.PI*2);c.fill();}
  });
  box(55,.24,18.91,.55,1.13,.19,0xa84637);
  box(55,1.18,18.80,.095,.06,.025,0xcf5c4c);
  box(55,.45,18.80,.33,.48,.025,0xe2d4b8);
  for(const x of [54.07,54.41]){
    const bottle=new Mesh(new CylinderGeometry(.07,.079,.39,12),new MeshStandardMaterial({color:0xad302a}));
    bottle.position.set(x,floor+.62,18.83);root.add(bottle);
    box(x,.81,18.83,.12,.05,.06,0x4c433a);
  }
  box(57.7,0,19.02,4.10,2.46,.16,0xb2aa9a);
  box(57.7,.53,18.90,3.85,1.50,.09,0x847965);
  face(.57,.14,54.24,1.28,18.84,c=>{
    c.fillStyle='#973e33';c.fillRect(0,0,768,256);c.fillStyle='#f5dfca';
    c.textAlign='center';c.font='bold 162px sans-serif';c.fillText('滅火器',384,193);
  });
  const notices=new TextureLoader().load(new URL('./activity-notices.jpg',import.meta.url).href);
  notices.colorSpace=SRGBColorSpace;
  const board=new Mesh(new PlaneGeometry(2.1,1.43),new MeshStandardMaterial({map:notices}));
  board.rotation.y=Math.PI;board.position.set(58.53,floor+1.28,18.84);root.add(board);
  face(1.66,1.43,56.63,1.28,18.84,c=>{
    c.fillStyle='#dadbc4';c.fillRect(0,0,768,256);
    for(const [index,title] of ['社團聯展','校園講座','藝文活動','學生募集'].entries()){
      const x=24+(index%2)*367,y=8+Math.floor(index/2)*123;
      c.fillStyle=['#cda678','#b8c6c7','#c6aabd','#c9c8a9'][index]!;c.fillRect(x,y,340,112);
      c.fillStyle='#474641';c.font='bold 34px serif';c.fillText(title,x+16,y+43);
      for(let line=0;line<3;line++)c.fillRect(x+19,y+64+line*11,220-line*27,3);
    }
  });
}

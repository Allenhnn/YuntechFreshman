import {DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, type CanvasTexture} from 'three';
import {postLeft,postDepthOffset} from './postOfficeLayout';
import {stairLevels} from './bookshopStair';

/** The corridor approaches from +Z. The mailbox bank faces the entrance. */
export function addSelfServicePostOffice(root:Group,
  block:(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void,
  texture:(w:number,h:number,paint:(ctx:CanvasRenderingContext2D)=>void)=>CanvasTexture){
  const floor=stairLevels[0],green=0x198754,white=0xdadbd2,steel=0x949b97,black=0x343a38;
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>block(x+postLeft,floor+y,z+postDepthOffset,w,h,d,color);
  const panel=(x:number,y:number,z:number,w:number,h:number,yaw:number,mat:MeshStandardMaterial)=>{
    const mesh=new Mesh(new PlaneGeometry(w,h),mat);mesh.rotation.y=yaw;mesh.position.set(x+postLeft,floor+y,z+postDepthOffset);root.add(mesh);
  };
  const print=(px:number,py:number,paint:(c:CanvasRenderingContext2D)=>void)=>
    new MeshStandardMaterial({map:texture(px,py,paint),side:DoubleSide});
  const label=(title:string,sub:string,bg:string,fg:string)=>print(640,192,c=>{
    c.fillStyle=bg;c.fillRect(0,0,640,192);c.fillStyle=fg;c.textAlign='center';
    c.font='bold 82px sans-serif';c.fillText(title,320,sub?94:128,594);
    c.font='44px sans-serif';c.fillText(sub,320,158,590);
  });
  const glass=new MeshStandardMaterial({color:0xb7d2cb,transparent:true,opacity:.29,roughness:.16,side:DoubleSide});
  const emblem=print(192,192,c=>{
    c.fillStyle='#283949';c.beginPath();c.arc(96,96,88,0,Math.PI*2);c.fill();
    c.fillStyle='#f5f1db';c.beginPath();c.arc(96,96,78,0,Math.PI*2);c.fill();
    c.fillStyle='#a53b3e';c.textAlign='center';c.font='bold 115px serif';c.fillText('郵',96,136);
  });
  emblem.transparent=true;
  for(const x of [2.4,5.4]){
    panel(x,1.20,6,1.2,2.4,0,glass);
    box(x,.23,6,1.17,.46,.044,green);
    box(x,.83,6,1.17,.115,.05,green);
    for(const side of [-1,1])box(x+side*.58,0,6,.055,2.40,.11,black);
    panel(x,1.37,6.04,.31,.31,0,emblem);
    box(x,2.4,6,1.21,1.20,.19,0xcac8bb);
  }
  box(3.9,2.35,6.015,4.28,.10,.15,black);
  panel(1.33,1.55,6.12,.68,.28,0,label('GA　B133','自助郵局','#ddd4b9','#393630'));
  box(2.04,1.91,6.50,.10,.49,.99,steel);
  const blade=label('中華郵政','自助郵局','#18734d','#fff6dc');
  for(const side of [-1,1])panel(2.04+side*.058,2.155,6.50,.95,.46,side*Math.PI/2,blade);
  const paving=print(768,400,c=>{
    c.fillStyle='#857e70';c.fillRect(0,0,768,400);
    for(let row=0;row<8;row++)for(let col=0;col<16;col++){
      c.fillStyle=row===6?'#68837d':['#c9b796','#d4c5a7','#cdbda2'][(row+2*col)%3]!;
      c.fillRect(col*48+1,row*50+1,47,49);
    }
  });
  const tiles=new Mesh(new PlaneGeometry(7.27,3.79),paving);
  tiles.rotation.x=-Math.PI/2;tiles.position.set(3.75+postLeft,floor+.016,4+postDepthOffset);root.add(tiles);
  for(const x of [1.8,4.9]){
    box(x,2.385,4.0,.70,.045,1.15,steel);
    for(let i=0;i<4;i++)box(x-.24+i*.16,2.37,4,.10,.017,1.01,0xfff5d7);
  }
  box(3.75,.02,2.12,7.22,2.38,.12,white);
  box(3.75,.02,2.20,7.22,.67,.05,green);
  for(const x of [.14,7.36]){
    box(x,.02,4,.10,2.38,3.76,white);box(x,.02,4,.12,.67,3.76,green);
    box(x,2.19,4,.14,.22,3.76,green);
  }
  box(3.75,2.13,2.19,7.20,.25,.04,green);
  panel(3.85,2.255,2.217,2.30,.23,0,print(640,64,c=>{
    c.fillStyle='#198754';c.fillRect(0,0,640,64);c.fillStyle='#fffce8';c.textAlign='center';
    c.font='bold 44px sans-serif';c.fillText('中華郵政　｜　郵政信箱',320,48);
  }));
  // Individual mailbox fronts have a recessed lip, keyhole and number plate.
  box(3.85,.16,2.29,3.68,1.72,.38,steel);
  const mailboxes=print(960,448,c=>{
    c.fillStyle='#515a56';c.fillRect(0,0,960,448);
    for(let row=0;row<7;row++)for(let col=0;col<10;col++){
      const x=col*96,y=row*64,shade=c.createLinearGradient(x,y,x+40,y+64);
      shade.addColorStop(0,'#b3b9b0');shade.addColorStop(1,'#81897e');
      c.fillStyle=shade;c.fillRect(x+1,y+1,94,62);c.fillStyle='#525b55';c.fillRect(x+12,y+12,62,3);
      c.fillStyle='#dfdfcb';c.fillRect(x+7,y+38,30,14);c.fillStyle='#3d4740';c.font='11px sans-serif';
      c.fillText(String(101+row*10+col),x+12,y+49);c.beginPath();c.arc(x+80,y+43,4,0,Math.PI*2);c.fill();
    }
  });
  panel(3.85,1.02,2.489,3.60,1.63,0,mailboxes);
  box(6.56,.02,2.22,1.08,2.13,.12,steel);
  for(let i=0;i<7;i++)box(6.56,.17+i*.052,2.29,.72,.024,.018,black);
  // Recessed ATM on the left return, with a keypad, receipt and cash slots.
  box(.46,.02,3.8,.66,1.92,1.06,steel);
  box(.804,.27,3.8,.048,1.45,.80,black);
  const atm=print(300,470,c=>{
    c.fillStyle='#293533';c.fillRect(0,0,300,470);c.fillStyle='#9ad6cf';c.fillRect(36,75,228,130);
    c.fillStyle='#257751';c.fillRect(36,75,228,30);c.fillStyle='white';c.font='bold 20px sans-serif';c.fillText('郵政 ATM',52,98);
    c.fillStyle='#387e76';c.font='19px sans-serif';c.fillText('請插入金融卡',77,159);
    for(let j=0;j<4;j++)for(let i=0;i<3;i++){c.fillStyle='#bcc1b7';c.fillRect(72+i*32,260+j*23,26,17);}
    c.fillStyle='#82bb55';c.fillRect(205,224,56,8);c.fillStyle='#131917';c.fillRect(46,402,208,15);
  });
  panel(.835,1.06,3.8,.74,1.35,Math.PI/2,atm);
  panel(.82,1.89,3.8,1.0,.21,Math.PI/2,label('郵局 POST','', '#187548','#fff5db'));
  // Stainless notice case and bin on the entrance pier.
  box(1.27,.02,4.68,.42,2.02,1.08,green);
  const notices=print(320,260,c=>{
    c.fillStyle='#8fa5a0';c.fillRect(0,0,320,260);
    for(let i=0;i<2;i++){
      const x=12+i*154;c.fillStyle='#eee8cc';c.fillRect(x,13,141,233);
      c.fillStyle=i?'#648cab':'#b86c49';c.fillRect(x+5,18,131,64);
      c.fillStyle='#fff9e1';c.font='bold 24px sans-serif';c.fillText(i?'郵務公告':'用郵須知',x+16,60);
      c.fillStyle='#666e64';for(let j=0;j<10;j++)c.fillRect(x+10,102+j*12,114-(j%3)*12,3);
    }
  });
  panel(1.49,1.34,4.68,.97,1.04,Math.PI/2,notices);
  panel(1.27,1.64,5.23,.38,.38,0,emblem);
  box(1.26,.02,5.48,.46,.82,.48,steel);
  panel(1.26,.61,5.73,.38,.16,0,label('垃圾桶','','#b4b6aa','#803d35'));
}
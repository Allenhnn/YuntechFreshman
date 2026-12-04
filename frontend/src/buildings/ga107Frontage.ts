import { CylinderGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, type CanvasTexture, type Group } from 'three';
import { ga107 } from './ga107Layout';

export function addGA107Frontage(root:Group,
  block:(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void,
  texture:(w:number,h:number,paint:(ctx:CanvasRenderingContext2D)=>void)=>CanvasTexture){
  const {wallZ:z,floor,height,doors,windows}=ga107;
  const frame=0x353532;
  const box=(x:number,y:number,w:number,h:number,d:number,color:number,dz=0)=>
    block(x,floor+y,z+dz,w,h,d,color);
  const panel=(x:number,y:number,w:number,h:number,mat:MeshStandardMaterial,dz:number)=>{
    const mesh=new Mesh(new PlaneGeometry(w,h),mat);
    mesh.position.set(x,floor+y,z+dz);root.add(mesh);
  };
  const curtain=new MeshStandardMaterial({map:texture(512,384,c=>{
    c.fillStyle='#d6d1bd';c.fillRect(0,0,512,384);
    for(let i=0;i<32;i++){
      const x=i*16,lean=Math.sin(i*1.7)*4,g=c.createLinearGradient(x,0,x+16,0);
      g.addColorStop(0,'#b5b19e');g.addColorStop(.36,'#e4deca');g.addColorStop(1,'#c9c4af');
      c.fillStyle=g;c.beginPath();c.moveTo(x,0);c.lineTo(x+16,0);c.lineTo(x+16+lean,384);c.lineTo(x+lean,384);c.fill();
    }
  }),roughness:1});
  const glass=new MeshStandardMaterial({color:0x788783,transparent:true,opacity:.23,roughness:.23});
  const masonry=new MeshStandardMaterial({map:texture(512,256,c=>{
    c.fillStyle='#ada89c';c.fillRect(0,0,512,256);
    const tiles=['#c5bfb1','#c2bdb1','#bcb7ab','#c8c3b7'];
    for(let j=0;j<256;j+=4)for(let i=0;i<512;i+=4){
      c.fillStyle=tiles[((i*j>>4)^i>>2^j>>2)&3]!;c.fillRect(i,j,3.7,3.7);
    }
  })});
  let edge:number=ga107.left;
  for(const [a,b] of [doors[0],...windows,doors[1],[ga107.right,ga107.right]] as const){
    panel((edge+a)/2,height/2,a-edge,height,masonry,.121);edge=b;
  }
  for(const [a,b] of windows){
    const w=b-a,x=(a+b)/2;
    panel(x,1.22,w-.06,2.32,curtain,-.06);
    panel(x,1.22,w-.06,2.32,glass,.029);
    for(let i=0;i<=5;i++)box(a+w*i/5,.04,.055,2.37,.105,frame);
    for(const y of [.04,.70,1.93,2.38])box(x,y,w+.045,.052,.105,frame);
    box(x,2.42,w,.055,.12,frame);
  }
  for(const [a,b] of doors){
    const w=b-a,x=(a+b)/2;
    panel(x,2.21,w-.05,.40,curtain,-.055);
    panel(x,1.43,w-.06,1.03,glass,.017);
    for(const side of [-1,1]){
      const cx=x+side*w/4;
      box(cx,.025,w/2-.035,.89,.075,0x474643);
      box(x+side*.055,.78,.025,.29,.04,0xb8b6ac,.073);
    }
    for(const xx of [a,x,b])box(xx,.015,.047,xx===x?1.96:2.43,.095,frame);
    for(const y of [.025,.905,1.965,2.415])box(x,y,w,.05,.095,frame);
  }
  const sign=(x:number,y:number,w:number,h:number,bg:string,draw:(c:CanvasRenderingContext2D)=>void)=>{
    const mat=new MeshStandardMaterial({map:texture(384,384,c=>{
      c.fillStyle=bg;c.fillRect(0,0,384,384);c.fillStyle='#302b28';c.textAlign='center';draw(c);
    })});panel(x,y,w,h,mat,.131);
  };
  const notice=(c:CanvasRenderingContext2D)=>{
    c.font='bold 55px serif';Array.from('入內請脫鞋').forEach((ch,i)=>c.fillText(ch,240,65+i*64));
    c.font='27px serif';Array.from('沒脫鞋者，請負責將之清理乾淨').forEach((ch,i)=>c.fillText(ch,i<8?145:94,62+(i%8)*34));
  };
  for(const [,b] of doors){
    sign(b+.35,1.64,.33,.48,'#f1ece0',notice);
    sign(b+.35,1.24,.40,.24,'#e8c2c7',c=>{c.font='bold 92px serif';c.fillText('教室內',192,154);c.fillText('禁止飲食',192,278);});
    sign(b+.35,.97,.40,.24,'#ece7da',c=>{c.font='bold 100px sans-serif';c.fillText('GA107',192,156);c.fillText('教室',192,289);});
  }
  box(57.26,.24,.52,1.10,.16,0xa24034,.19);
  box(57.26,.39,.34,.46,.02,0xe1d2ba,.28);
  box(57.26,1.16,.09,.055,.026,0xea7870,.285);
  for(const x of [56.55,56.79]){
    const mesh=new Mesh(new CylinderGeometry(.062,.072,.36,12),new MeshStandardMaterial({color:0xac362d}));
    mesh.position.set(x,floor+.65,z+.215);root.add(mesh);
    box(x,.825,.092,.047,.055,frame,.22);
  }
}

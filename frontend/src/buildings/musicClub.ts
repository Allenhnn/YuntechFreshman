import {CylinderGeometry,DoubleSide,Group,Mesh,MeshStandardMaterial,PlaneGeometry,RepeatWrapping,Vector3,type CanvasTexture} from 'three';
import {stairLevels} from './bookshopStair';

export function addMusicClub(root:Group,block:(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void,
  texture:(w:number,h:number,paint:(ctx:CanvasRenderingContext2D)=>void)=>CanvasTexture){
  const base=stairLevels[0], metal=0xa5aba6, black=0x302f30;
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>block(x,base+y,z,w,h,d,color);
  const materials=new Map<number,MeshStandardMaterial>();
  function material(color:number){
    let m=materials.get(color);
    if(!m){m=new MeshStandardMaterial({color,roughness:.65});materials.set(color,m);}
    return m;
  }
  const rod=(a:number[],b:number[],radius:number,color:number,topRadius=radius)=>{
    const dir=new Vector3(b[0]!-a[0]!,b[1]!-a[1]!,b[2]!-a[2]!);
    const m=new Mesh(new CylinderGeometry(topRadius,radius,dir.length(),16),material(color));
    m.position.set((a[0]!+b[0]!)/2,base+(a[1]!+b[1]!)/2,(a[2]!+b[2]!)/2);
    m.quaternion.setFromUnitVectors(new Vector3(0,1,0),dir.normalize());root.add(m);
  };
  const face=(x:number,y:number,z:number,w:number,h:number,mat:MeshStandardMaterial,yaw=0)=>{
    const m=new Mesh(new PlaneGeometry(w,h),mat);m.rotation.y=yaw;m.position.set(x,base+y,z);root.add(m);
  };
  const tile=texture(512,320,c=>{
    c.fillStyle='#928675';c.fillRect(0,0,512,320);
    for(let row=0;row<10;row++)for(let col=0;col<16;col++){
      c.fillStyle=row===6&&col>=3&&col<=7?'#bf8274':['#cebda7','#d4c6b2','#c9b9a4'][(row+col*2)%3]!;
      c.fillRect(col*32+1,row*32+1,31,31);
    }
  });
  const paving=new Mesh(new PlaneGeometry(7.96,4.76),new MeshStandardMaterial({map:tile}));
  paving.rotation.x=-Math.PI/2;paving.position.set(10.90,base+.022,4.51);root.add(paving);
  for(const x of [8.5,11,13.5])for(const z of [3.6,5.7]){
    box(x,2.355,z,.64,.034,.62,0x969896);
    for(let i=0;i<3;i++)box(x-.19+i*.19,2.343,z,.14,.016,.55,0xfffae7);
  }
  const sign=texture(384,100,c=>{
    c.fillStyle='#d8c6a4';c.fillRect(0,0,384,100);c.strokeStyle='#766954';c.lineWidth=8;c.strokeRect(3,3,378,94);
    c.fillStyle='#28251f';c.textAlign='center';c.font='bold 72px serif';c.fillText('熱音社',192,76);
  });
  face(7.69,2.335,7.14,1.16,.29,new MeshStandardMaterial({map:sign}));
  const glass=new MeshStandardMaterial({color:0xc4d4cb,transparent:true,opacity:.18,depthWrite:false,side:DoubleSide});
  box(10.64,0,7,2.36,.87,.18,0x9b9990);
  box(10.64,2.26,7,2.36,1.34,.18,0xc6c1b7);
  face(10.64,1.56,7,2.36,1.40,glass);
  for(const x of [9.49,10.18,11.79])box(x,.87,7,.047,1.39,.086,black);
  for(const y of [.87,1.98,2.22])box(10.64,y,7,2.36,.045,.09,black);
  rod([10.20,1.62,7.06],[11.78,1.12,7.06],.025,black);
  for(const x of [8.77,9.01]){
    rod([x,.51,7.20],[x,.83,7.20],.075,0xa93b30);box(x,.83,7.20,.07,.06,.07,black);
  }
  // Repeating pyramids on the rear and side walls of the rehearsal space.
  const foam=texture(64,64,c=>{
    const shades=['#505054','#35353a','#24252a','#414147'];
    const corners=[[0,0],[64,0],[64,64],[0,64]];
    for(let i=0;i<4;i++){const a=corners[i]!,b=corners[(i+1)%4]!;
      c.fillStyle=shades[i]!;c.beginPath();c.moveTo(a[0]!,a[1]!);c.lineTo(b[0]!,b[1]!);c.lineTo(32,32);c.fill();}
  });
  foam.wrapS=foam.wrapT=RepeatWrapping;foam.repeat.set(58,20);
  const foamMat=new MeshStandardMaterial({map:foam,roughness:1});
  face(10.9,1.30,2.12,7.92,2.38,foamMat);
  face(6.93,1.30,4.52,4.74,2.38,foamMat,Math.PI/2);
  box(14.87,.03,4.50,.08,2.4,4.72,0x764261);
  // Black vinyl sofa under the corridor window, facing the band.
  box(10.65,.14,6.38,2.14,.27,.80,black);box(10.65,.40,6.70,2.13,.42,.16,0x444046);
  for(const x of [9.97,10.65,11.33])box(x,.39,6.32,.65,.11,.55,0x534e53);
  for(const x of [9.65,11.65])box(x,.38,6.37,.14,.21,.73,black);
  // Bass drum, toms, snare and cymbals on tripod stands.
  rod([8.45,.37,3.43],[8.45,.37,3.85],.36,0x365252);
  rod([8.45,.37,3.85],[8.45,.37,3.87],.35,0x26292a);
  for(const [x,z,r,y] of [[8.18,3.51,.16,.72],[8.57,3.48,.18,.77],[8.90,3.12,.23,.53],[7.96,3.07,.19,.56]]){
    rod([x,.05,z],[x,y,z],.027,metal);rod([x,y-.12,z],[x,y+.09,z],r,0x405b59);
    rod([x,y+.09,z],[x,y+.105,z],r,0xd5d4c8);
  }
  const stand=(x:number,z:number,y:number)=>{
    rod([x,.12,z],[x,y,z],.016,metal);
    for(let i=0;i<3;i++)rod([x,.19,z],[x+.22*Math.cos(i*2.094),.03,z+.22*Math.sin(i*2.094)],.013,metal);
  };
  for(const [x,z,y] of [[7.58,3.42,1.1],[9.23,3.42,1.18],[7.8,2.83,.86]]){
    stand(x,z,y);rod([x,y,z],[x,y+.045,z],.25,0xb4a36c,.045);
  }
  for(const [x,z] of [[10.0,3.15],[11.3,3.72]]){
    stand(x,z,1.26);rod([x,1.25,z],[x+.31,1.46,z-.10],.017,black);
    rod([x+.30,1.46,z-.10],[x+.43,1.48,z-.12],.035,black);
  }
  box(12.6,.04,2.47,1.16,.65,.48,black);
  for(const x of [12.34,12.86])rod([x,.36,2.70],[x,.36,2.73],.19,0x47474a);
  for(const [x,color] of [[10.35,0xa94837],[11.05,0x41677d]]){
    rod([x,.30,2.41],[x,.30,2.53],.18,color);rod([x+.05,.49,2.41],[x+.05,.49,2.53],.135,color);
    rod([x+.04,.49,2.49],[x+.17,1.20,2.45],.040,0xac9065);
    box(x+.17,1.18,2.46,.10,.18,.06,0xb99d6f);
  }
  for(const [x,z,color] of [[12.0,5.03,0xb84946],[13.3,4.85,0x536c9b],[13.35,5.65,0xb84946]]){
    box(x,.40,z,.34,.065,.34,color);
    for(const side of [-1,1])for(const end of [-1,1])box(x+.13*side,.025,z+.13*end,.057,.38,.057,color);
  }
  for(let level=0;level<4;level++){
    box(14.4,.14+level*.42,3.35,.64,.04,1.74,metal);
    for(let k=0;k<3;k++)box(14.39,.18+level*.42,2.80+k*.52,.46,.22,.40,[0xb79c78,0xcdcabe,0x706e6c][(k+level)%3]!);
  }
  for(const z of [2.53,4.17])box(14.66,.02,z,.045,1.64,.045,metal);
  for(const x of [9.1,12.8]){
    rod([x,2.02,2.16],[x,2.02,2.27],.19,metal);
    for(let i=0;i<3;i++)rod([x,2.02,2.28],[x+.15*Math.cos(i*2.094),2.02+.15*Math.sin(i*2.094),2.28],.034,0x727975);
  }
}
import { CylinderGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry,
  SphereGeometry, SRGBColorSpace, TextureLoader, type CanvasTexture, type Group, type Material } from 'three';

export function addCounselingCorner(root:Group,
  block:(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void,
  texture:(w:number,h:number,paint:(ctx:CanvasRenderingContext2D)=>void)=>CanvasTexture){
  const floor=1.125;
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>
    block(x,floor+y,z,w,h,d,color);
  const plane=(x:number,y:number,z:number,w:number,h:number,yaw:number,mat:Material)=>{
    const m=new Mesh(new PlaneGeometry(w,h),mat);m.position.set(x,floor+y,z);m.rotation.y=yaw;root.add(m);return m;
  };
  const across=-Math.PI/2, lilac=0xb794b3;
  // Recessed display, with the actual exhibit print behind a projecting cabinet and warm-lit pelmet.
  box(63.5,0,7.03,3.03,2.475,.075,0xd9cb9f);
  const print=new TextureLoader().load(new URL('./ga107-exhibit.jpg',import.meta.url).href);
  print.colorSpace=SRGBColorSpace;
  plane(63.5,1.24,7.08,2.83,1.31,0,new MeshStandardMaterial({map:print,emissive:0x28231a}));
  for(const x of [62.055,64.945])box(x,.48,7.13,.065,1.49,.15,0xb9aa85);
  box(63.5,1.90,7.14,2.94,.10,.19,0xd1c098);
  box(63.5,1.895,7.17,2.80,.015,.08,0xffe8b5);
  box(63.5,.025,7.19,2.94,.53,.34,0xa99e8c);
  for(let i=0;i<6;i++){
    const x=62.29+i*.485;box(x,.07,7.37,.476,.43,.025,0xc3b7a4);
    box(x+.17,.35,7.39,.018,.024,.015,0x655d50);
  }
  box(63.5,.54,7.2,2.97,.045,.40,0xe3d8bf);
  // The purple frontage returns around a shallow reception with a glazed entrance.
  for(const [a,b] of [[7,8.18],[9.82,15.65]])box(64.90,0,(a+b)/2,.06,2.47,b-a,lilac);
  box(64.90,2.05,9,.06,.42,1.64,lilac);
  for(const z of [8.18,9.82])box(64.92,0,z,.12,2.08,.048,0xbbb4a6);
  box(64.93,2.03,9,.12,.06,1.67,0xc6bdae);
  box(64.97,.015,9,.16,.035,1.64,0xa9a397);
  plane(64.985,1.03,9,1.58,1.99,across,new MeshStandardMaterial({color:0xccdedb,transparent:true,opacity:.15,roughness:.2,depthWrite:false}));
  box(64.95,0,8.63,.035,2.04,.035,0xddd5c8);
  // Counter, wood floor, upholstered waiting seat and office notice in the sightline.
  box(66.65,.015,9,3.24,.035,1.82,0xb99b7a);
  box(66.44,.055,8.34,1.63,.77,.46,0xc4a887);
  box(66.44,.82,8.34,1.67,.055,.51,0xe2d4bc);
  box(66.69,.87,8.32,.30,.20,.035,0x515951);
  box(67.48,.16,9.37,.78,.33,.74,0xc9ab72);
  box(67.85,.45,9.37,.14,.40,.74,0xd9c295);
  const label=(y:number,z:number,w:number,h:number,paint:(c:CanvasRenderingContext2D)=>void)=>{
    const map=texture(768,256,paint);
    return plane(64.855,y,z,w,h,across,new MeshStandardMaterial({map,transparent:true}));
  };
  label(1.94,11.14,2.30,.46,c=>{
    c.textAlign='center';c.fillStyle='#332b39';c.font='bold 102px sans-serif';c.fillText('諮商輔導中心',384,120);
    c.font='bold 56px sans-serif';c.fillText('Counseling Center',384,207);
  });
  box(64.86,.81,11.14,.09,.89,1.51,0x22252b);
  // Bake a short looping cartoon once. Only the visible TV advances its UV offset.
  const count=8;
  const strip=texture(256*count,144,c=>{
    for(let i=0;i<count;i++){
      c.save();c.translate(i*256,0);c.fillStyle='#8bcddd';c.fillRect(0,0,256,144);
      c.fillStyle='#80aa83';c.fillRect(0,104,256,40);c.translate(128,78+Math.sin(i*Math.PI/4)*4);
      const oval=(x:number,y:number,rx:number,ry:number,color:string,angle=0)=>{
        c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,angle,0,2*Math.PI);c.fill();
      };
      oval(-8,40,6,9,'#32313b');oval(8,40,6,9,'#32313b');oval(0,24,17,18,'#319a58');
      oval(21,16,5,12,'#faf8ef',Math.sin(i*Math.PI/4)*.65);oval(-18,23,5,9,'#faf8ef');
      oval(0,0,30,28,'#faf8ef');oval(-9,-29,4,12,'#558b42',-.48);oval(0,-32,4,14,'#479ccc');oval(8,-28,4,10,'#e6ae42',.4);
      for(const x of [-10,10])oval(x,0,3,i===6?1:4,'#393742');
      c.strokeStyle='#423d38';c.lineWidth=1.6;c.beginPath();c.arc(0,6,4,0,Math.PI);c.stroke();c.restore();
    }
  });
  strip.repeat.x=1/count;
  const tv=plane(64.80,1.255,11.14,1.42,.80,across,new MeshBasicMaterial({map:strip}));
  tv.onBeforeRender=()=>{strip.offset.x=(Math.floor(performance.now()/160)%count)/count;};
  box(64.86,.3,13.8,.09,1.76,2.10,0xe0d7c5);
  label(1.20,13.8,1.94,1.52,c=>{
    c.fillStyle='#ebe7db';c.fillRect(0,0,768,256);c.fillStyle='#636b77';c.font='bold 38px sans-serif';c.fillText('諮商服務資訊',38,48);
    for(let i=0;i<9;i++){const x=36+(i%3)*236,y=71+Math.floor(i/3)*55;c.fillStyle='#adbace';c.fillRect(x,y,201,42);
      c.fillStyle='#f5f3e8';c.fillRect(x+15,y+10,26,22);c.fillRect(x+58,y+18,119,5);}
  }).position.x=64.805;
  const pot=new Mesh(new CylinderGeometry(.21,.15,.33,20),new MeshStandardMaterial({color:0xe2daca}));
  pot.position.set(64.64,floor+.165,7.70);root.add(pot);
  const leaf=new SphereGeometry(1,10,7),greens=[0x576c3d,0x72854e,0x445f3d].map(color=>new MeshStandardMaterial({color}));
  box(64.64,.31,7.70,.03,.84,.03,0x695844);
  for(let i=0;i<12;i++){
    const a=i*2.4,m=new Mesh(leaf,greens[i%3]);m.scale.set(.085,.16,.044);
    m.position.set(64.64+.09*Math.cos(a),floor+.49+i*.053,7.70+.09*Math.sin(a));
    m.rotation.set(0,-a,-.76);root.add(m);
  }
}

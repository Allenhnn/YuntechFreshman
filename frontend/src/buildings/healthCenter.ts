import { Color, ConeGeometry, CylinderGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, SphereGeometry, SRGBColorSpace, TextureLoader, type CanvasTexture } from 'three';
import { healthCenter as h } from './healthCenterLayout';

export function addHealthCenter(root:Group,block:(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void,
  texture:(w:number,h:number,paint:(c:CanvasRenderingContext2D)=>void)=>CanvasTexture){
  const box=(x:number,y:number,z:number,w:number,height:number,d:number,color:number)=>block(x,h.floor+y,z,w,height,d,color);
  const west=-Math.PI/2;
  const panel=(x:number,y:number,z:number,w:number,height:number,yaw:number,material:MeshStandardMaterial)=>{
    const mesh=new Mesh(new PlaneGeometry(w,height),material);mesh.rotation.y=yaw;mesh.position.set(x,h.floor+y,z);root.add(mesh);
  };
  const sign=(x:number,y:number,z:number,w:number,height:number,text:string,bg:string,ink:string,yaw=west)=>{
    const pixels=Math.ceil(128*w/height);
    const map=texture(pixels,128,c=>{c.fillStyle=bg;c.fillRect(0,0,pixels,128);c.fillStyle=ink;
      c.textAlign='center';c.font='bold 84px sans-serif';c.fillText(text,pixels/2,95,pixels*.93);});
    panel(x,y,z,w,height,yaw,new MeshStandardMaterial({map}));
  };
  const dark=0x353833,wood=0x76533c;
  box(64.89,.66,18.65,.13,1.25,4.99,wood);
  box(64.81,.72,18.65,.045,1.13,4.86,0x40594f);
  const notices=new TextureLoader().load(new URL('./health-notices.jpg',import.meta.url).href);notices.colorSpace=SRGBColorSpace;
  panel(64.775,1.26,19.90,2.12,.94,west,new MeshStandardMaterial({map:notices}));
  for(const [i,title] of ['校園健康','急救訓練','健康講座','禁止吸菸'].entries()){
    const map=texture(192,256,c=>{
      c.fillStyle=['#eee8ce','#a94b43','#bbd7df','#f1ead8'][i]!;c.fillRect(0,0,192,256);
      c.textAlign='center';c.fillStyle=i===1?'#fff2d8':'#514942';c.font='bold 29px sans-serif';c.fillText(title,96,54);
      c.font='bold 38px sans-serif';c.fillText(['♥','CPR','＋','NO'][i]!,96,128);
      for(let j=0;j<5;j++)c.fillRect(22,157+j*15,144-(j%2)*24,3);
    });
    panel(64.77,1.24,16.76+i*.58,.54,.86,west,new MeshStandardMaterial({map}));
  }
  for(let i=0;i<7;i++)sign(64.75,1.98,16.75+i*.64,.35,.28,'健康中心布告欄'[i]!,'#f6efdd','#28365c');
  // Continuous clerestory over the board and the frosted clinic entrance.
  for(let i=0;i<13;i++){
    const z=16.1+i*.68;box(64.9,2.07,z,.14,.37,.68,dark);box(64.81,2.10,z,.025,.31,.61,0xb8c4b3);
  }
  box(64.89,.01,22.55,.15,2.03,1.72,dark);
  for(const z of [22.14,22.96])box(64.80,.06,z,.045,1.91,.77,0xa4bbb4);
  sign(64.768,1.28,22.55,.38,.32,'✚','#afc2ba','#aa4746');
  sign(64.767,.96,22.55,1.04,.20,'健康中心','#afc2ba','#3e5958');
  sign(64.76,1.70,21.46,.42,.15,'健康中心','#e8ddc3','#41443a');
  sign(64.77,2.04,22.55,.80,.15,'健康中心','#d9d5ba','#454f49');
  for(const z of [21.43,21.63]){
    box(64.79,.35,z,.12,.39,.13,0xb1372f);box(64.79,.74,z,.07,.052,.10,0x43413b);
  }
  // Scale platform, footprints, readout and sliding headpiece.
  box(h.scaleX,.015,h.scaleZ,.56,.075,.48,0xbcbfc0);
  box(h.scaleX,.09,h.scaleZ,.47,.026,.39,0x373a39);
  for(const z of [h.scaleZ-.09,h.scaleZ+.09]) box(h.scaleX,.117,z,.24,.008,.075,0xe7bd54);
  box(64.76,.10,h.scaleZ,.06,1.82,.052,0xb4b8b3);box(64.65,1.84,h.scaleZ,.25,.035,.13,0x8e9591);
  box(64.73,.39,h.scaleZ,.13,.22,.31,0xd5d4c9);
  const display=texture(320,96,c=>{
    c.fillStyle='#263333';c.fillRect(0,0,320,96);c.fillStyle='#bfe7aa';c.font='bold 54px sans-serif';
    c.textAlign='center';c.fillText('請站上秤台',160,66);
  });
  panel(64.655,.51,h.scaleZ,.25,.09,west,new MeshStandardMaterial({map:display}));
  const measure=()=>{
    const c=(display.image as HTMLCanvasElement).getContext('2d')!;
    c.fillStyle='#263333';c.fillRect(0,0,320,96);c.fillStyle='#bfe7aa';c.font='bold 40px monospace';
    c.textAlign='center';c.fillText('140cm  70kg',160,63);display.needsUpdate=true;
    return h.reading;
  };
  const mascotMap=texture(420,560,c=>{
    const oval=(x:number,y:number,a:number,b:number,color:string,angle=0)=>{
      c.fillStyle=color;c.beginPath();c.ellipse(x,y,a,b,angle,0,2*Math.PI);c.fill();
    };
    oval(227,515,23,27,'#dedfd9');oval(291,515,23,27,'#dedfd9');oval(255,457,61,42,'#3a3d43');
    oval(254,386,67,79,'#31966a');oval(324,399,23,18,'#f6f3e6');oval(159,375,34,18,'#f6f3e6');
    oval(253,246,112,107,'#faf6e8');oval(227,141,10,30,'#529844',-.55);
    oval(251,132,10,35,'#488cb0');oval(274,139,10,29,'#d7ae50',.42);
    for(const x of [214,291])oval(x,239,12,15,'#353439');
    c.strokeStyle='#353439';c.lineWidth=4;c.beginPath();c.arc(253,265,17,0,Math.PI);c.stroke();
    c.fillStyle='#f0eee4';c.fillRect(10,204,161,112);c.textAlign='center';c.fillStyle='#3d4d54';
    c.font='bold 24px sans-serif';c.fillText('↑ CPR＋AED',90,250);c.fillText('107 教室',90,288);
  });
  box(64.32,0,20.95,.36,.055,.58,0x494742);
  panel(64.29,.75,20.95,1.04,1.48,west-.22,new MeshStandardMaterial({map:mascotMap,transparent:true}));
  const casterMaterial=new MeshStandardMaterial({color:0x525859,roughness:.78});
  // Wheeled clinic information board leaves the central route free.
  for(const z of [23.52,24.18]){
    box(64.35,.084,z,.50,.032,.046,0xbcb9aa);
    for(const x of [64.15,64.55]){
      const wheel=new Mesh(new CylinderGeometry(.042,.042,.035,10),casterMaterial);
      wheel.rotation.x=Math.PI/2;wheel.position.set(x,h.floor+.042,z);root.add(wheel);
    }
  }
  for(const z of [23.52,24.18])box(64.36,.10,z,.042,1.47,.042,0xccc9b9);
  box(64.36,.67,23.85,.06,.91,.73,0xe3debd);
  const clinicNotice=texture(384,512,c=>{
    c.fillStyle='#e4edda';c.fillRect(0,0,384,512);c.fillStyle='#a7d5d0';c.fillRect(12,12,360,488);
    c.textAlign='center';c.fillStyle='#355e57';c.font='bold 48px sans-serif';c.fillText('健康中心',192,96);
    c.font='30px sans-serif';c.fillText('校園健康服務',192,158);
    c.fillStyle='#eff5e8';c.fillRect(40,200,304,222);c.fillStyle='#517770';
    c.font='27px sans-serif';c.fillText('健康資訊',192,270);c.fillText('服務公告',192,340);
  });
  panel(64.32,1.125,23.85,.65,.83,west,new MeshStandardMaterial({map:clinicNotice}));
  const tree=new Group();tree.position.set(64.2,h.floor,25.62);root.add(tree);
  for(let i=0;i<5;i++){
    const layer=new Mesh(new ConeGeometry(.62-i*.089,.85-i*.06,13),new MeshStandardMaterial({color:i%2?0x365b43:0x294e38}));
    layer.position.y=.67+i*.31;layer.rotation.y=i*.54;tree.add(layer);
  }
  const baubles=new InstancedMesh(new SphereGeometry(1,8,6),new MeshStandardMaterial({roughness:.34}),64);
  const dummy=new Object3D(),colors=[0xd95740,0xe0ba60,0x588bb6,0xcbced2];
  for(let i=0;i<64;i++){
    const t=i/64,a=i*2.40,r=.54*(1-t)+.05;dummy.position.set(r*Math.cos(a),.42+t*1.55,r*Math.sin(a));
    dummy.scale.setScalar(.043);dummy.updateMatrix();baubles.setMatrixAt(i,dummy.matrix);baubles.setColorAt(i,new Color(colors[i%4]));
  }
  tree.add(baubles);
  for(const [i,color] of [0xae4742,0xd8c49b,0x65896e].entries()){
    const z=25.25+i*.28;box(63.77,.03,z,.29,.19,.24,color);box(63.77,.222,z,.055,.008,.24,0xe2d3a7);
  }
  // Service fixtures on the wall opposite the clinic.
  const east=Math.PI/2;
  const label=(x:number,y:number,z:number,w:number,height:number,title:string)=>
    sign(x,y,z,w,height,title,'#e9e4d6','#334642',east);
  box(60.47,.02,27.66,.92,.93,.94,0x555952);
  box(60.40,.95,27.66,.79,.12,.94,0x848981);
  box(60.58,1.075,27.66,.35,.025,.65,0x333936);
  box(60.23,1.07,27.66,.18,.18,.91,0x858780);
  label(60.938,.74,27.66,.62,.14,'製冰機　取冰口');
  for(let i=0;i<6;i++)box(60.938,.16+i*.043,27.66,.012,.014,.52,0x303631);
  for(const [z,title,color] of [[26.63,'衛生紙',0x73afbf],[22.82,'保險套',0xbe787c]] as const){
    box(60.22,.84,z,.31,.83,.48,0xe4e2d8);
    box(60.383,1.30,z,.015,.30,.39,color);
    label(60.395,1.46,z,.37,.105,title);
    box(60.39,1.13,z-.115,.02,.085,.060,0x474c49);
    box(60.398,.94,z,.025,.08,.31,0x393d39);
  }
  box(60.09,0,21.83,.13,2.12,1.12,0x504339);
  box(60.165,.025,21.83,.035,2.02,.99,0x939c90);
  label(60.19,1.53,21.83,.32,.14,'電器室');
  for(let i=0;i<9;i++)box(60.19,.23+i*.033,21.83,.018,.017,.50,0x575b52);
  box(60.22,.98,21.44,.08,.052,.085,0xacaaa1);
  box(60.32,.015,20.96,.53,1.14,.46,0x777c77);
  box(60.595,.62,20.96,.025,.42,.36,0x333b38);
  for(const [z,color] of [[20.86,0x527b92],[21.06,0xb95543]] as const)
    box(60.62,.90,z,.06,.055,.05,color);
  box(60.63,.61,20.96,.12,.035,.36,0xb3b6ad);
  label(60.60,1.095,20.96,.28,.07,'飲水機');
  box(60.10,0,19.90,.14,2.30,1.61,0xbeb9a9);
  box(60.18,.01,19.90,.028,2.06,1.30,0x423f38);
  for(const z of [19.58,20.22])box(60.202,.025,z,.028,2.02,.628,0xa5a6a0);
  sign(60.18,2.17,19.90,.23,.12,'▲ 1','#393934','#ecce86',east);
  box(60.20,1.04,20.64,.04,.19,.08,0x616961);
  label(60.105,2.12,24.05,1.17,.18,'洗手間　♿');
  label(56.998,2.12,24.05,.88,.15,'無障礙廁所');
  for(const [x,title] of [[57.38,'男廁'],[59.05,'女廁']] as const)
    sign(x,2.12,25.79,.55,.16,title,'#e9e4d6','#334642',Math.PI);
  box(55.18,.79,24.18,.055,.045,1.18,0xb6bbb5);
  // Glazed sidelights surround the two sensor-operated leaves.
  const glass=new MeshStandardMaterial({color:0xadc2bd,transparent:true,opacity:.28,roughness:.19});
  for(const side of [-1,1]){
    const inner=h.exitWidth/2,outer=2.45;
    panel(h.exitX+side*(outer+inner)/2,1.17,h.exitZ,outer-inner,2.32,Math.PI,glass);
    for(const x of [h.exitX+side*inner,h.exitX+side*outer])box(x,.01,h.exitZ,.07,2.43,.11,dark);
  }
  // Fixed header glazing and notices sit clear of both moving leaves.
  panel(h.exitX,2.26,h.exitZ,h.exitWidth,.33,Math.PI,glass);
  box(h.exitX,2.08,h.exitZ,4.9,.065,.12,dark);
  box(h.exitX,2.425,h.exitZ,4.9,.055,.11,dark);
  box(h.exitX,2.10,h.exitZ,.045,.32,.085,dark);
  const exitNotice=texture(192,244,c=>{
    c.fillStyle='#efeee8';c.fillRect(0,0,192,244);c.fillStyle='#546769';c.fillRect(15,17,162,39);
    c.textAlign='center';c.fillStyle='#fcf9e9';c.font='bold 25px sans-serif';c.fillText('活動公告',96,46);
    c.fillStyle='#999a90';
    for(let i=0;i<7;i++)c.fillRect(22,83+i*17,146-(i%3)*17,4);
  });
  const paper=new MeshStandardMaterial({map:exitNotice});
  for(const side of [-1,1])panel(h.exitX+side*1.75,1.35,h.exitZ-.034,.36,.46,Math.PI,paper);
  sign(h.exitX,2.16,h.exitZ-.085,.59,.14,'A6出口','#34303a','#f3eddd',Math.PI);
  sign(h.exitX,2.37,h.exitZ-.085,.34,.105,'出口 EXIT','#359658','#f6f8e9',Math.PI);
  return measure;
}

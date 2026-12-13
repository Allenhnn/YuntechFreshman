import { CanvasTexture, Color, DoubleSide, InstancedMesh, LatheGeometry, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, Vector2, Group } from 'three';
import { studioBays, potteryShift } from './potteryLayout';
import { stairLevels } from './bookshopStair';

export function addPotteryClub(parent:Group,
  block:(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>void,
  texture:(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void)=>CanvasTexture){
  const root=new Group();
  root.position.x=potteryShift;
  parent.add(root);
  const base=stairLevels[0], z=7, frame=0x242b2c;
  const box=(x:number,y:number,depth:number,w:number,h:number,d:number,col:number)=>
    block(x+potteryShift,base+y,depth,w,h,d,col);
  function picture(x:number,y:number,depth:number,w:number,h:number,map:CanvasTexture,lean=0){
    const mesh=new Mesh(new PlaneGeometry(w,h),new MeshStandardMaterial({map,transparent:true,roughness:.78}));
    mesh.position.set(x,base+y,depth);mesh.rotation.x=lean;root.add(mesh);
  }
  const glass=new MeshStandardMaterial({color:0xa9bdc0,transparent:true,opacity:.17,depthWrite:false,side:DoubleSide,roughness:.24});
  for(const [i,[l,r]] of studioBays.entries()){
    const bottom=i===1?.83:.035,top=2.79,w=r-l,mid=(l+r)/2;
    box(mid,top,z,w,3.6-top,.20,0xc5c1b6);
    if(i===1)box(mid,0,z,w,bottom,.20,0xaaa69a);
    const pane=new Mesh(new PlaneGeometry(w,top-bottom),glass);
    pane.position.set(mid,base+(top+bottom)/2,z);root.add(pane);
    const bars=i===2?[l+.94,l+1.87,l+2.80,l+4.30]:i===1?[l+1.13,l+2.64]:[];
    for(const x of [l,...bars,r])box(x,bottom,z,.058,top-bottom,.105,frame);
    for(const y of [bottom,2.33,top-.055])box(mid,y,z,w,.055,.105,frame);
    if(i!==1)box(i===2?l+1.87:mid,.99,z,i===2?1.86:w,.11,.12,frame);
  }
  function textMap(label:string,bg:string,ink:string){
    return texture(512,128,c=>{c.fillStyle=bg;c.fillRect(0,0,512,128);c.textAlign='center';
      c.fillStyle=ink;c.font='bold 86px sans-serif';c.fillText(label,256,96,490);});
  }
  // The club's wall plate ends two floor tiles before the workshop doorway.
  box(36.12-potteryShift,1.53,7.125,.75,.28,.045,0x827765);
  picture(36.12-potteryShift,1.67,7.154,.70,.23,textMap('GA B104 陶藝社','#ddd4ba','#302f2e'));
  picture(29.07,2.19,7.09,1.45,.25,textMap('33 陶藝社','#28395a','#f5ecd8'));
  picture(32.06,1.93,7.065,.63,.17,textMap('GA B104','#bf965e','#261f20'));
  picture(29.10,1.06,7.073,.23,.19,textMap('推','#1c2a39','#92d4ee'));
  for(const [i,x] of [28.60,29.54].entries()){
    const print=texture(240,340,c=>{
      c.fillStyle=i?'#e3dfcb':'#494361';c.fillRect(0,0,240,340);c.fillStyle=i?'#42627b':'#e3ac58';
      c.beginPath();c.ellipse(118,158,65,80,-.28,0,2*Math.PI);c.fill();c.fillStyle='#fbf3d4';
      c.textAlign='center';c.font='bold 30px sans-serif';c.fillText(i?'拉坯體驗':'陶藝工坊',120,55);
      for(let n=0;n<4;n++)c.fillRect(25,263+n*13,188-12*n,5);
    });picture(x,1.69,7.067,.43,.62,print);
  }
  const motif=texture(640,256,c=>{
    c.fillStyle='#205b82';c.beginPath();c.moveTo(0,243);c.bezierCurveTo(120,-98,245,23,343,154);
    c.bezierCurveTo(435,275,504,158,640,191);c.lineTo(640,256);c.lineTo(0,256);c.fill();
    for(const [x,y,k,color] of [[170,144,1,'#f4cd47'],[540,87,-1,'#e896af']] as const){
      c.save();c.translate(x,y);c.rotate(k*.46);c.strokeStyle=color;c.lineWidth=10;c.beginPath();
      for(let n=0;n<100;n++){const a=n*.16,r=2+n*.36;c.lineTo(r*Math.cos(a),r*Math.sin(a));}c.stroke();
      c.beginPath();c.moveTo(21,21);c.bezierCurveTo(48,31,17,59,51,72);c.stroke();c.restore();
    }
  });
  picture(24.23,1.36,7.064,3.47,.95,motif);
  picture(30.68,.48,7.064,.93,.80,motif);
  // Wheel, worktable and shelves stand behind transparent glazing.
  box(25.2,.88,4.05,2.5,.10,1.05,0xb49b79);
  for(const x of [24.2,26.2])for(const d of [3.68,4.42])box(x,0,d,.09,.88,.09,0x665c50);
  box(28.2,0,4.15,.78,.66,.78,0x868880);
  const wheel=new Mesh(new LatheGeometry([new Vector2(.34,0),new Vector2(.34,.06),new Vector2(0,.06)],28),
    new MeshStandardMaterial({color:0xadb2a8}));wheel.position.set(28.2,base+.66,4.15);root.add(wheel);
  const shelves=[[23.95,5.55,3.3],[30.97,5.55,3.55],[28.9,2.75,5.7]] as const;
  for(const [x,d,w] of shelves){
    for(const y of [.18,.79,1.40,2.01])box(x,y,d,w,.055,.53,0xa5967b);
    for(const side of [-1,1])for(const dz of [-.22,.22])box(x+side*(w/2-.04),0,d+dz,.045,2.22,.045,0x69716a);
  }
  const profiles=[[[.09,0],[.16,.11],[.18,.24],[.09,.32],[.085,.38]],
    [[.06,0],[.16,.06],[.24,.17],[.245,.19]],[[.12,0],[.16,.04],[.15,.21],[.16,.23]]];
  const pose=new Object3D(), colors=[0xa87754,0xb7ad8e,0x687d73,0xc1ad90,0x826244];
  for(const [i,profile] of profiles.entries()){
    const mesh=new InstancedMesh(new LatheGeometry(profile.map(([x,y])=>new Vector2(x,y)),16),
      new MeshStandardMaterial({side:DoubleSide,roughness:.64}),18);
    for(let j=0;j<18;j++){
      const [x,d,w]=shelves[Math.floor(j/6)]!,row=Math.floor(j%6/2),slot=(j%2)*3+i;
      pose.position.set(x+w*((slot+.5)/6-.5),base+.235+row*.61,d);
      pose.scale.setScalar(.75+((i+3*j)%5)*.08);pose.updateMatrix();mesh.setMatrixAt(j,pose.matrix);
      mesh.setColorAt(j,new Color(colors[(j+i)%colors.length]!));
    }root.add(mesh);
  }
  for(const [i,x] of [20.97,21.83].entries()){
    const art=texture(256,256,c=>{c.fillStyle='#625e54';c.fillRect(0,0,256,256);
      const palette=['#b89168','#6d877c','#bda26c','#805d51'];c.save();c.beginPath();c.rect(10,10,236,236);c.clip();
      for(let n=0;n<16;n++){c.fillStyle=palette[(n*3+Math.floor(n/4))%4]!;c.beginPath();
        c.arc(i?128:(n%4)*78,i?128:Math.floor(n/4)*77,i?125-7*n:66,i?0:n*.7,i?2*Math.PI:n*.7+2.5);c.lineTo(i?128:(n%4)*78,i?128:Math.floor(n/4)*77);c.fill();}c.restore();});
    picture(x,i?.39:.52,7.24,i?.70:.91,i?.74:.99,art,-.17);
  }
}

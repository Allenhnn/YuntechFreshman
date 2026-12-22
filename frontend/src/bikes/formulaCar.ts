import { BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Float32BufferAttribute, SRGBColorSpace, TorusGeometry, Vector3, BufferGeometry } from 'three';
import type { ResourceTracker } from '../core/resources';
import { keepSeparate, mergeStatic } from '../core/staticMerge';
// Six open chevrons around the university's six diamond-shaped petals.
// White ink contrasts with the black nose, as on the team car.
function paintCrest(c: CanvasRenderingContext2D) {
  c.save();
  c.strokeStyle='#fff';
  c.lineWidth=7;
  c.lineJoin='miter';
  // Each arm is open at the tip. The second stripe forms a continuous
  // chevron with its neighbour. Project onto the curved UVs of the fairing.
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;
    const line=(points:number[][])=>{
      c.beginPath();
      points.forEach(([x,y],j)=>{
        const u=(x*Math.cos(a)-y*Math.sin(a))/100;
        const v=(x*Math.sin(a)+y*Math.cos(a))/100;
        const px=244.46*Math.asin(Math.sign(u)*Math.abs(.65*u)**(1/.72));
        if(j===0)c.moveTo(px,141*v);
        else c.lineTo(px,141*v);
      });
      c.stroke();
    };
    line([[99,-5],[52,-23],[14,0],[52,23],[99,5]]);
    line([[99,-17],[58,-33],[64,-77]]);
  }
  c.restore();
}

export const FORMULA_SCALE = 1.15;
export const FORMULA_SEAT_OFFSET = .3 * FORMULA_SCALE;

// Forward is +Z. Keep each unsprung assembly separate from the static chassis.
export function createFormulaCar(tracker: ResourceTracker) {
  const group = new Group(), chassis = new Group(), wheels: Group[] = [];
  group.scale.setScalar(FORMULA_SCALE);
  group.name = 'YunTech Racing · B05';
  const paint = (color:number,metalness=.2) => new MeshStandardMaterial({color,metalness,roughness:.47});
  const black=paint(0x171d24), rubber=paint(0x101113,0), rim=paint(0xa5acb3,.65);
  const yellow=paint(0xffc619), red=paint(0xcd3929), seat=paint(0x32383e);
  function add(parent:Group,g:BufferGeometry,m:MeshStandardMaterial,x:number,y:number,z:number){
    const mesh=new Mesh(g,m);
    mesh.position.set(x,y,z);
    mesh.castShadow=true;
    parent.add(mesh);
    return mesh;
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,m=black){
    return add(chassis,new BoxGeometry(w,h,d),m,x,y,z);
  }
  type Point=[number,number,number];
  function bar(a:Point,b:Point,r=.019,m=black){
    const v=new Vector3(...b).sub(new Vector3(...a));
    const mesh=add(chassis,new CylinderGeometry(r,r,v.length(),8),m,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);
    mesh.quaternion.setFromUnitVectors(new Vector3(0,1,0),v.normalize());
  }
  box(0,.136,-.21,.75,.05,1.97);
  box(0,.27,-.26,.49,.09,.5,seat);
  box(0,.57,-.57,.5,.68,.085,seat).rotation.x=-.32;
  box(0,.88,-.685,.29,.18,.095,seat);
  // Finned motor housing, transverse axle and high-voltage leads.
  box(0,.38,-.955,.53,.41,.41,seat);
  for(let i=0;i<9;i++) box(0,.4,-1.13+i*.044,.56,.38,.013,rim);
  bar([-.72,.3,-.93],[.72,.3,-.93],.034,rim);
  for(const s of [-1,1]){
    const p=(x:number,y:number,z:number):Point=>[s*x,y,z];
    const rear=p(.34,.16,-1.21), low=p(.36,.16,-.61), front=p(.36,.16,.35);
    const shoulder=p(.31,.68,-.62), dash=p(.34,.61,.34);
    const hoop=p(.24,1.34,-.72);
    for(const [a,b] of [[rear,front],[low,dash],[shoulder,front],[shoulder,dash],
      [front,dash],[low,hoop],[rear,hoop],[rear,shoulder],[hoop,p(.12,1.44,-.73)]])
      bar(a,b,.022);
    bar(p(.14,.33,-.16),p(.17,.83,-.63),.034,yellow);
    bar(p(.25,.44,-.84),p(.33,.23,-.46),.016,red);
    bar(p(.33,.23,-.46),p(.33,.2,.29),.016,red);
    for(const z of [-.93,.94]){
      const wheel=new Group();
      wheel.position.set(s*.75,.3,z);
      for(const dy of [.18,.4])for(const dz of [-.23,.23])
        bar(p(.24,dy,z+dz),p(.73,.29,z),.014,black);
      bar(p(.3,.58,z-.18),p(.66,.27,z),.021,rim);
      for(let j=0;j<9;j++) {
        const t=.2+j*.06;
        const spring=add(chassis,new TorusGeometry(.042,.009,5,12),red,s*(.3+.36*t),.58-.31*t,z-.18+.18*t);
        spring.quaternion.setFromUnitVectors(new Vector3(0,0,1),new Vector3(s*.36,-.31,.18).normalize());
      }
      const disc=(r:number,d:number,x:number,m:MeshStandardMaterial)=>
        add(wheel,new CylinderGeometry(r,r,d,32).rotateZ(Math.PI/2),m,s*x,0,0);
      disc(.3,.19,0,rubber);
      for(const side of [-1,1])
        add(wheel,new TorusGeometry(.267,.033,8,32).rotateY(Math.PI/2),rubber,side*.093,0,0);
      disc(.239,.025,.105,rubber);
      disc(.147,.012,.122,seat);
      add(wheel,new TorusGeometry(.192,.016,8,32).rotateY(Math.PI/2),rim,s*.133,0,0);
      disc(.057,.044,.137,rim);disc(.029,.012,.162,black);
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4;
        add(wheel,new BoxGeometry(.023,.157,.026),rim,s*.137,.113*Math.cos(a),.113*Math.sin(a)).rotation.x=a+.15;
        add(wheel,new CylinderGeometry(.009,.009,.017,6).rotateZ(Math.PI/2),black,s*.16,.045*Math.cos(a),.045*Math.sin(a));
      }
      // Batch the rigid pieces, but exclude the moving assembly from the
      // scenery distance check, which caches world positions at creation.
      mergeStatic(keepSeparate(wheel),tracker);
      wheels.push(wheel);group.add(wheel);
    }
  }
  bar([-.12,1.44,-.73],[.12,1.44,-.73],.026);
  bar([0,.34,.57],[0,.59,.13],.026,rim);
  add(chassis,new TorusGeometry(.143,.023,8,20),black,0,.59,.13).rotation.x=-.42;
  box(0,.46,.24,.62,.33,.055);
  chassis.add(nosePanel());
  mergeStatic(keepSeparate(chassis),tracker);
  group.add(chassis);
  tracker.object(group);
  return {group,wheels};
}

// Closed cross sections from the cockpit to the rounded nose tip. UVs follow
// the bodywork so the stripes and crest cannot sink into the hood.
function nosePanel() {
  const sections = [
    [.23,.325,.135,.58],[.34,.37,.12,.655],[.56,.39,.115,.68],
    [.85,.38,.105,.649],[1.12,.347,.10,.59],[1.39,.291,.105,.5],
    [1.58,.218,.128,.412],[1.69,.13,.169,.35],[1.742,.05,.22,.313],[1.75,0,.27,.27],
  ];
  const pos:number[]=[], uv:number[]=[], indices:number[]=[];
  const n=40;
  const curve=(v:number)=>Math.sign(v)*Math.pow(Math.abs(v),.72);
  sections.forEach(([z,w,lo,hi],j)=>{
    for(let i=0;i<=n;i++){
      const a=(i/n-.5)*Math.PI*2;
      pos.push(w*curve(Math.sin(a)),(lo+hi+(hi-lo)*curve(Math.cos(a)))/2,z);
      uv.push(i/n,(z-.23)/1.52);
      if(i<n && j>0){
        const k=(j-1)*(n+1)+i;
        indices.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2);
      }
    }
  });
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const canvas=document.createElement('canvas');
  canvas.width=1536; canvas.height=1024;
  const c=canvas.getContext('2d')!;
  c.fillStyle='#151a22'; c.fillRect(0,0,1536,1024);
  for(const s of [-1,1]){
    c.save(); c.translate(768,0); c.scale(s,1);
    c.strokeStyle='#ffd323';
    for(const offset of [0,23]){
      c.lineWidth=offset?7:16;
      c.beginPath();c.moveTo(0,55-offset);
      c.bezierCurveTo(255,52-offset,258+offset,180,258+offset,400);
      c.lineTo(258+offset,1024);c.stroke();
    }
    c.restore();
    c.save(); c.translate(768+s*404,405);c.rotate(s*Math.PI/2);
    c.fillStyle='#eb4536';
    for(let i=0;i<3;i++)c.fillRect(-60+i*9,-74+i*36,105,24);
    c.fillStyle='#f7f6ec';c.font='bold 46px sans-serif';c.textAlign='center';
    c.fillText('YUNTECH',0,79);
    c.restore();
  }
  c.save();c.translate(768,327);
  paintCrest(c);
  c.restore();
  c.fillStyle='#e5e7eb';c.font='italic bold 48px sans-serif';c.textAlign='center';
  c.fillText('YunTech Racing',768,755,340);
  const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;map.anisotropy=4;
  return new Mesh(geo,new MeshStandardMaterial({map,roughness:.38,metalness:.24}));
}

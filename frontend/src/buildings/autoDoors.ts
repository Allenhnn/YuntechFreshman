import { markNavPassable } from '../game/navGrid';
import {
  BoxGeometry, DoubleSide, Mesh, PlaneGeometry, SRGBColorSpace,
  Color,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import { paintedTexture } from '../core/paintedTexture';

/**
 * Sensor-operated sliding glass doors at building entrances: two aluminium-framed glass leaves in
 * the door gap. When the player comes within OPEN_R (on the ground floor) the leaves slide apart
 * into the wall and the blocking collider switches off; they close again past CLOSE_R. All leaves
 * share two InstancedMeshes; only moving doors rewrite their matrices.
 */
export interface DoorSpec {
  /** Centre of the gap at ground level and the unit direction along the wall. */
  x: number;
  z: number;
  baseY?: number;
  ux: number;
  uz: number;
  width: number;
  height: number;
  /** Black-anodised frames (default aluminium). */
  dark?: boolean;
  lettering?: 'activity' | 'cooperative' | 'lakeside' | undefined;
  /**
   * Hinged double doors instead of sliding ones: each leaf turns 90° on its outer edge, toward this side of the
   * wall (+1 = the (uz, −ux) side, −1 the other). 管理一館 迴廊雙開門 (使用者：是直接拉開的門，不是拉門).
   */
  swing?: 1 | -1;
  /**
   * One leaf the whole width of the gap, sliding away toward this end of it (+1 = along (ux, uz), −1 the other) into a
   * pocket: only what still shows of the leaf is drawn. 管理一館 樓梯 B 前的電動門 (使用者 2026-12-22：會向右開啟).
   */
  slide?: 1 | -1;
  /**
   * How the leaves are made, other than in a frame with a pull handle. push: a slim frame with a rail at hand height and a
   * black box where the leaves meet; glass: no uprights, only a rail along the top and the foot. 管理二館 大廳 (使用者照片 2027-01-02).
   */
  leaves?: 'push' | 'glass';
  /** Never opens: only looks like a door. 學生餐廳 南側、正門西邊的門 (使用者 2026-12-29). */
  shut?: boolean;
}

/** A door that has just started to open or close (for its sound). */
export interface DoorEvent { kind: 'slide' | 'swing'; opening: boolean }

const OPEN_R = 3;
const CLOSE_R = 4.5;
const SPEED = 1.6; // m/s of leaf travel
const EARSHOT = 9;
const DEPTH = 0.06;
const MAX_FLOOR_Y = 1.5; // only someone on the ground floor triggers them

export interface AutoDoors {
  /** Per frame; returns true on the frame a door starts to open (for a sound). */
  update(dt: number, px: number, py: number, pz: number): DoorEvent | null;
  dispose(): void;
}

export function createAutoDoors(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, specs: readonly DoorSpec[]): AutoDoors {
  // One leaf = 1 × 1 × 1 unit (scaled per door): glass pane and its aluminium frame.
  const frameGeo = tracker.geometry(mergeGeometries([
    new BoxGeometry(1, 0.06, 1).translate(0, 0.97, 0), new BoxGeometry(1, 0.08, 1).translate(0, 0.04, 0),
    new BoxGeometry(0.05, 1, 1).translate(-0.475, 0.5, 0), new BoxGeometry(0.05, 1, 1).translate(0.475, 0.5, 0),
    new BoxGeometry(0.04, 0.12, 1.6).translate(0.36, 0.48, 0), // pull handle
  ])!);
  const leafGeo = {
    push: () => mergeGeometries([
      new BoxGeometry(1, 0.045, 1).translate(0, 0.9775, 0), new BoxGeometry(1, 0.045, 1).translate(0, 0.0225, 0),
      new BoxGeometry(0.06, 1, 1).translate(-0.47, 0.5, 0), new BoxGeometry(0.06, 1, 1).translate(0.47, 0.5, 0),
      new BoxGeometry(1, 0.022, 0.8).translate(0, 0.45, 0),
      new BoxGeometry(0.17, 0.08, 2).translate(0.415, 0.45, 0),
    ])!,
    glass: () => mergeGeometries([
      new BoxGeometry(1, 0.035, 1).translate(0, 0.9825, 0), new BoxGeometry(1, 0.05, 1).translate(0, 0.025, 0),
      new BoxGeometry(0.012, 1, 0.3).translate(-0.494, 0.5, 0), new BoxGeometry(0.012, 1, 0.3).translate(0.494, 0.5, 0),
    ])!,
  };
  const glassGeo = tracker.geometry(new BoxGeometry(0.9, 0.9, 0.4).translate(0, 0.5, 0));
  const frameMat = tracker.material(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.7 }));
  const glassMat = tracker.material(new MeshStandardMaterial({ color: new Color(0xb9d4e2), roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.32, depthWrite: false }));
  const n = specs.length * 2;
  const frames = new InstancedMesh(frameGeo, frameMat, Math.max(1, n));
  // Leaves of another make: a mesh per kind, and a place in it per leaf. The plain frame's own place is left empty.
  const special = (['push', 'glass'] as const).flatMap((kind) => {
    const of = specs.flatMap((d, i) => (d.leaves === kind ? [i * 2, i * 2 + 1] : []));
    if (!of.length) return [];
    const mesh = new InstancedMesh(tracker.geometry(leafGeo[kind]()), tracker.material(new MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.35, metalness: 0.7 })), of.length);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return [{ mesh, slot: new Map(of.map((k, at) => [k, at])) }];
  });
  const none = new Matrix4().makeScale(0, 0, 0);
  const setFrame = (k: number, m: Matrix4): void => {
    const own = special.find((x) => x.slot.has(k));
    own?.mesh.setMatrixAt(own.slot.get(k)!, m);
    if (own) own.mesh.instanceMatrix.needsUpdate = true;
    frames.setMatrixAt(k, own ? none : m);
  };
  const glass = new InstancedMesh(glassGeo, glassMat, Math.max(1, n));
  frames.count = glass.count = n;
  frames.castShadow = true;
  glass.renderOrder = 1;
  for (const m of [frames, glass]) {
    m.frustumCulled = false;
    scene.add(m);
  }

  const m4 = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3(), up = new Vector3(0, 1, 0);
  function printedLeaf(width:number,height:number,half:number,lettering:NonNullable<DoorSpec['lettering']>) {
    const map=paintedTexture(512,640,ctx=>{
    ctx.translate(-half*512,0);
    if(lettering==='lakeside'){
      ctx.fillStyle='rgba(225,235,224,.84)';ctx.fillRect(0,324,1024,316);
      ctx.fillStyle='#318d86';ctx.fillRect(0,292,1024,32);
    }else if(lettering==='cooperative'){
      ctx.fillStyle='rgba(236,228,194,.63)';ctx.fillRect(0,330,1024,310);
      ctx.fillStyle='#dac065';ctx.fillRect(0,286,512,54);
      ctx.fillStyle='#343831';ctx.fillRect(512,286,512,54);
      ctx.textAlign='center';ctx.font='bold 34px sans-serif';ctx.fillText('員生消費合作社',256,325);
      ctx.fillStyle='#f6edcd';ctx.font='30px Georgia';ctx.fillText('Convenience Store',768,324);
    }else{
      ctx.fillStyle='rgba(222,231,225,.82)';ctx.fillRect(0,279,1024,335);
      ctx.fillStyle='#318d86';ctx.fillRect(0,235,220,25);ctx.fillRect(804,235,220,25);
      ctx.textAlign='center';ctx.fillStyle='#327d77';ctx.font='bold 57px sans-serif';ctx.fillText('學生活動中心',512,251);
      ctx.font='22px sans-serif';ctx.fillText('Student Activity Center',512,276);
    }
    });
    map.colorSpace=SRGBColorSpace;
    const mesh=tracker.object(new Mesh(new PlaneGeometry(width*.90,height*.90),
      new MeshStandardMaterial({map,transparent:true,depthWrite:false,side:DoubleSide})));
    mesh.renderOrder=2;scene.add(mesh);return mesh;
  }
  const doors = specs.map((d, i) => {
    const yaw = Math.atan2(-d.uz, d.ux); // local +x along the wall
    const solid = tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(d.width / 2, d.height / 2, 0.08).setTranslation(d.x, (d.baseY ?? 0) + d.height / 2, d.z)
        .setRotation((() => { const r = new Quaternion().setFromAxisAngle(up, yaw); return { x: r.x, y: r.y, z: r.z, w: r.w }; })()),
    ));
    const collider = d.shut ? solid : markNavPassable(solid);
    const prints=d.lettering?[printedLeaf(d.width/2,d.height,0,d.lettering),printedLeaf(d.width/2,d.height,1,d.lettering)]:[];
    return { d, i, yaw, prints, open: 0, wantOpen: false, collider };
  });
  const place = (door: (typeof doors)[number]): void => {
    const { d, i, yaw } = door;
    const leaf = d.width / 2;
    q.setFromAxisAngle(up, yaw);
    if (d.slide) {
      const w = d.width - door.open, along = d.slide * (d.width - w) / 2;
      m4.compose(p.set(d.x + d.ux * along, d.baseY ?? 0, d.z + d.uz * along), q, s.set(w, d.height, DEPTH));
      setFrame(i * 2, m4);
      glass.setMatrixAt(i * 2, m4);
      m4.makeScale(0, 0, 0); // the pair's other leaf is not there
      setFrame(i * 2 + 1, m4);
      glass.setMatrixAt(i * 2 + 1, m4);
      return;
    }
    for (const side of [-1, 1] as const) {
      // Closed: each leaf fills its half; open: it slides `open` metres outward into the wall.
      if (d.swing) {
        // Hinge at the leaf's outer edge; the leaf turns from along the wall (−side·u) toward the swing side.
        const a = (Math.PI / 2) * Math.min(1, door.open / (d.width / 2 - 0.08));
        const nx = d.uz * d.swing, nz = -d.ux * d.swing;
        const dx = -side * d.ux * Math.cos(a) + nx * Math.sin(a), dz = -side * d.uz * Math.cos(a) + nz * Math.sin(a);
        // The hinge steps 0.1 m in off the jamb as the leaf opens, so an open leaf lies in front of a wall that
        // runs on past the jamb (管理一館: the thick wall beside the south jamb) instead of inside it.
        const hinge = side * (leaf - 0.1 * Math.sin(a));
        const hx = d.x + d.ux * hinge, hz = d.z + d.uz * hinge;
        p.set(hx + dx * leaf / 2, d.baseY ?? 0, hz + dz * leaf / 2);
        q.setFromAxisAngle(up, Math.atan2(-dz, dx));
      } else {
        const along = side * (leaf / 2 + door.open);
        p.set(d.x + d.ux * along, d.baseY ?? 0, d.z + d.uz * along);
      }
      m4.compose(p, q, s.set(leaf, d.height, DEPTH));
      const k = i * 2 + (side < 0 ? 0 : 1);
      const print=door.prints[side<0?0:1];
      if(print){print.position.set(p.x+d.uz*.018,p.y+d.height/2,p.z-d.ux*.018);print.quaternion.copy(q);}
      setFrame(k, m4);
      glass.setMatrixAt(k, m4);
    }
  };
  for (const door of doors) place(door);
  const silver = new Color(0xb9bdc2), black = new Color(0x1c1d1f);
  doors.forEach((door) => {
    for (const k of [door.i * 2, door.i * 2 + 1]) frames.setColorAt(k, door.d.dark ? black : silver);
  });
  if (frames.instanceColor) frames.instanceColor.needsUpdate = true;
  frames.instanceMatrix.needsUpdate = glass.instanceMatrix.needsUpdate = true;

  return {
    update(dt, px, py, pz) {
      let event: DoorEvent | null = null, dirty = false;
      for (const door of doors) {
        if (door.d.shut) continue;
        const dist = Math.hypot(px - door.d.x, pz - door.d.z);
        const near = door.d.baseY === undefined ? py < MAX_FLOOR_Y : Math.abs(py - door.d.baseY) < MAX_FLOOR_Y;
        if (!door.wantOpen && near && dist < OPEN_R) {
          door.wantOpen = true;
          door.collider.setEnabled(false);
          event = { kind: door.d.swing ? 'swing' : 'slide', opening: true };
        } else if (door.wantOpen && (dist > CLOSE_R || !near)) {
          door.wantOpen = false;
          if (near && dist < EARSHOT) event ??= { kind: door.d.swing ? 'swing' : 'slide', opening: false }; // not when you were taken elsewhere
        }
        const target = door.wantOpen ? (door.d.slide ? door.d.width - 0.12 : door.d.width / 2 - 0.08) : 0;
        if (door.open === target) continue;
        door.open += Math.max(-SPEED * dt, Math.min(SPEED * dt, target - door.open));
        if (!door.wantOpen && door.open < 0.05) door.collider.setEnabled(true); // shut: solid again
        place(door);
        dirty = true;
      }
      if (dirty) frames.instanceMatrix.needsUpdate = glass.instanceMatrix.needsUpdate = true;
      return event;
    },
    dispose() {
      for (const door of doors) {
        physics.removeCollider(door.collider, false);
        for(const print of door.prints) print.removeFromParent();
      }
      frames.removeFromParent();
      for (const { mesh } of special) { mesh.removeFromParent(); mesh.dispose(); }
      glass.removeFromParent();
    },
  };
}

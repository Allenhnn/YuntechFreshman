import { keepSeparate, mergeStatic } from '../core/staticMerge';
import { markNavPassable } from '../game/navGrid';
import { COURT_LOW, LOW_N, YARD } from './mgmtCourtyard';
import {
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { HandBuiltBuilding, Interactable } from './buildingWorld';
import type { BuildingSource } from './buildingTypes';
import type { Ring } from '../campus/campusTypes';
import { createPlanTransform } from './planTransform';
import { MA_NORTH_SHIFT } from './mgmtSite';
import type { LooseVehicle, ParkingSlot } from '../bikes/bikeSystem';

/**
 * 管理學院 entrance (site photo, 管理學院1館): the east court of 管理一館's H, open to the road on the
 * east, the 中央穿廊 at its far (west) end — open between its piers (scripts/floorplan/handbuilt/
 * ma.py), so you see and walk through to the west court — with the 管理學院 sign over the passage.
 *  - the whole court paved in brown-grey interlocking pavers;
 *  - a hedge in a low concrete curb along both wings;
 *  - the bronze ribbon sculpture on a round two-step base in front of the passage;
 *  - lamp posts down both sides, each with a globe lamp and two department banners;
 *  - shrubs in planters by the passage's piers.
 * Laid out in 管理一館's plan frame: plan +X runs west, plan +Y north.
 */
const X0 = 2.5; // where the paving meets the road (east)
const X1 = 34.4; // the 中央穿廊's east face
const YS = 25.1, YN = 45.4 + MA_NORTH_SHIFT; // the south and north blocks' faces by the passage (the south one steps; see below)
/** Middle of the passage between the two blocks: the sign, the sculpture, the screen and the west court's planting line up on it
 * (使用者 2026-12-17：北翼移開後要重新置中). ma.json's 1F open bays are spaced from it too. */
const MID = (YS + YN) / 2;
const SCULPT = { x: 26.5, y: MID };

/** Department banners, in pairs on each lamp post: [label, colour]. */
const BANNERS: readonly [string, string][] = [
  ['國際管理學士學位學程', '#2f5fb3'], ['資訊管理系', '#2f5fb3'],
  ['工業工程與管理系', '#7a3aa0'], ['財務金融系', '#7a3aa0'],
  ['會計系', '#d9472f'], ['企業管理系', '#d9472f'],
  ['管理學院', '#2f8f4e'], ['國際管理學士學位學程', '#2f8f4e'],
  ['工商管理學士學位學程', '#c43a6a'], ['高階管理碩士學位學程', '#c43a6a'],
  ['資訊管理系', '#7a3aa0'], ['財務金融系', '#2f5fb3'],
];

/**
 * The west court (使用者 2026-12-04 sketch, the second, tighter one; its steps along the wings removed for now): a long
 * flower bed down the middle flanked by two rows of coconut palms, and a small tree in a round planter at its far end.
 */
const WC = { axis: MID, bed: [48, 64] as const, bedHalf: 1.4, palms: [50.5, 54.5, 58.5, 62.5], palmY: [MID - 3.1, MID + 3.1], tree: { x: 68.6, r: 2.4 } };

/** No campus trees in the entrance courts (world ring, for the tree scatter). */
export function entranceTreeFree(src: Pick<BuildingSource, 'transform'>): Ring {
  const xf = createPlanTransform(src);
  return [[0, 19], [80.5, 19], [80.5, 73 + MA_NORTH_SHIFT], [0, 73 + MA_NORTH_SHIFT]].flatMap(([x, y]) => xf.toWorld(x!, y!));
}

function canvasTex(tracker: ResourceTracker, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) paint(g);
  const t = tracker.texture(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** 管一前腳踏車停車場兩排車架：圈的 plan y、車身方向（1 = 車身在圈的南邊）。 */
const BIKE_ROWS = [[-0.9, 1], [-4.85, -1]] as const;
const BIKE_SLOTS_PER_ROW = 17;
const bikeSlotX = (i: number): number => 7.7 + i * 0.8;
/** 停車場鋪面頂。 */
const BIKE_PAD_TOP = 0.04;

/**
 * 管一前腳踏車停車場的停車格（使用者 2026-12-10：腳踏車要能騎、靠近停車點出現停車選項）：
 * 每一格的世界座標（車身中心、車頭方向），以及一開始哪些格子有車（約三格停兩格，跟原本靜態車一樣）。
 */
export function mgmtBikeSlots(ma: HandBuiltBuilding | undefined): { slots: ParkingSlot[]; parked: LooseVehicle[] } {
  const slots: ParkingSlot[] = [], parked: LooseVehicle[] = [];
  if (!ma) return { slots, parked };
  BIKE_ROWS.forEach(([y, dir], row) => {
    for (let i = 0; i < BIKE_SLOTS_PER_ROW; i++) {
      const x = bikeSlotX(i);
      // Front wheel in the hoops: the bike centre sits one axle back, on the body side.
      const cy = y - dir * AXLE_TO_CENTRE;
      const [wx, wz] = ma.planToWorld(x, cy), [fx, fz] = ma.planToWorld(x, y);
      const slot = { x: wx, z: wz, yaw: Math.atan2(fx - wx, fz - wz), y: BIKE_PAD_TOP };
      slots.push(slot);
      if ((i * 7 + row * 3) % 10 < 6) parked.push({ ...slot, kind: 'bike' });
    }
  });
  return { slots, parked };
}
/**
 * 有屋頂停車棚（使用者 2026-12-10 截圖紅框＋照片；`bikeSheds.ts` 蓋）：管一南牆前，深 5.35 m。
 * 第一組在兩個穿堂步道之間（plan x 24–51）；第二組（使用者第二張截圖紅框）在穿堂西門步道以西（x 54.3–70）。
 */
export const MA_SHED_SITES = [{ x0: 24, x1: 51 }, { x0: 54.3, x1: 70 }] as const;
export const MA_SHED_DEPTH = 5.35;
/** 小木屋（使用者截圖藍框＋照片）：貼管一南牆，plan x 71.5–74.5、y −0.15 到 −2.4；直條木板、單斜屋頂、門朝路，旁邊一張藍色塑膠椅。 */
const CABIN = { x0: 71.5, x1: 74.5, yn: -0.15, ys: -2.4, hn: 2.45, hs: 2.2 } as const;

/** bikeSystem 的車：前輪軸在車身中心前 0.46 m。 */
const AXLE_TO_CENTRE = 0.46;

export function createMgmtEntrance(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, ma: HandBuiltBuilding | undefined): { toggle(id: string): boolean; dispose(): void } {
  if (!ma) return { toggle: () => false, dispose() { /* nothing built */ } };
  const [ox, oz] = ma.planToWorld(0, 0), [px, pz] = ma.planToWorld(1, 0);
  const yaw = -Math.atan2(pz - oz, px - ox);
  const g = new Group();
  g.name = 'mgmt-entrance';
  g.position.set(ox, 0, oz);
  g.rotation.y = yaw; // local +x = plan +X, local +z = plan +Y
  const colliders: RAPIER.Collider[] = [];
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
  const solid = (x: number, y: number, z: number, hw: number, hh: number, hd: number): void => {
    const [wx, wz] = ma.planToWorld(x, z);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(hw, hh, hd).setTranslation(wx, y, wz).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  };
  const solidCyl = (x: number, y: number, z: number, hh: number, r: number): void => {
    const [wx, wz] = ma.planToWorld(x, z);
    colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cylinder(hh, r).setTranslation(wx, y, wz))));
  };
  const mat = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]): MeshStandardMaterial => tracker.material(new MeshStandardMaterial(o));

  // Boxes merged per material.
  const parts = new Map<Material, BufferGeometry[]>();
  const put = (m: Material, geo: BufferGeometry): void => { parts.set(m, [...(parts.get(m) ?? []), geo]); };
  const box = (m: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void => {
    put(m, new BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
  };

  // --- Pavers (site photo 2026-12-05): weathered 20 × 10 cm blocks in a 90° herringbone, grey to dusty plum,
  // mottled and worn pale, grass growing in the joints. One tile is 32 × 32 cells of 10 cm, 16 px a cell; a
  // cell (x, y) starts a horizontal block when (x + y) mod 4 = 0 and a vertical one when it is 2. ---
  const paverTex = canvasTex(tracker, 512, 512, (c) => {
    const C = 16, N = 32;
    let s = 11;
    const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    c.fillStyle = '#6f7a4a'; // the joints: soil and grass
    c.fillRect(0, 0, 512, 512);
    const stones = ['#8d8582', '#9a908c', '#7e7473', '#a39e9a', '#877a7c', '#706868', '#958787', '#a8a29c'];
    const block = (x0: number, y0: number, w: number, h: number): void => {
      for (const dx of [0, -512, 512]) for (const dy of [0, -512, 512]) { // wrap blocks that cross the tile's edge
        const x = x0 + dx, y = y0 + dy;
        if (x > 512 || y > 512 || x + w < 0 || y + h < 0) continue;
        c.fillStyle = stones[Math.floor(r() * stones.length)]!;
        c.fillRect(x + 2, y + 2, w - 4, h - 4);
        for (let k = 0; k < 10; k++) { // mottling and pale wear
          c.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(40,30,30,0.10)';
          c.fillRect(x + 2 + r() * (w - 10), y + 2 + r() * (h - 10), 3 + r() * 8, 3 + r() * 6);
        }
        c.fillStyle = 'rgba(0,0,0,0.12)'; // worn, rounded lower edge
        c.fillRect(x + 2, y + h - 4, w - 4, 2);
      }
    };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = (x + y) % 4;
      if (k === 0) block(x * C, y * C, 2 * C, C);
      else if (k === 2) block(x * C, y * C, C, 2 * C);
    }
    for (let i = 0; i < 700; i++) { // grass tufts along the joints
      const gx = Math.round(r() * N) * C + (r() - 0.5) * 3, gy = r() * 512;
      const [x, y] = r() < 0.5 ? [gx, gy] : [gy, gx];
      c.strokeStyle = r() < 0.5 ? '#8fae55' : '#6f9440';
      c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 7, y + (r() - 0.5) * 7); c.stroke();
    }
  });
  paverTex.wrapS = paverTex.wrapT = RepeatWrapping;
  const pW = X1 - X0, pD = YN - YS;
  paverTex.repeat.set(pW / 3.2, pD / 3.2); // 256 px = 3.2 m: 20 × 10 cm blocks
  const paving = new Mesh(tracker.geometry(new PlaneGeometry(pW, pD).rotateX(-Math.PI / 2)), mat({ map: paverTex, roughness: 0.9 }));
  paving.position.set((X0 + X1) / 2, 0.035, (YS + YN) / 2);
  paving.receiveShadow = true;
  g.add(paving);
  // The south block's face steps back towards the road: fill those strips too.
  for (const [x0, x1, y0] of [[X0, 20.5, 20.1]] as [number, number, number][]) {
    const t = paverTex.clone();
    tracker.texture(t);
    t.needsUpdate = true;
    t.repeat.set((x1 - x0) / 3.2, (YS - y0) / 3.2);
    const m = new Mesh(tracker.geometry(new PlaneGeometry(x1 - x0, YS - y0).rotateX(-Math.PI / 2)), mat({ map: t, roughness: 0.9 }));
    m.position.set((x0 + x1) / 2, 0.035, (y0 + YS) / 2);
    m.receiveShadow = true;
    g.add(m);
  }

  /** Plan X of the second ring's west edge (79.4, 72.6) → (79.8, 46.2 + shift) at plan Y. */
  const wellEdgeX = (y: number): number => 79.4 + ((79.8 - 79.4) * (72.6 - y)) / (72.6 - (46.2 + MA_NORTH_SHIFT));
  // The west court is paved the same way (使用者 2026-12-05): from the passage's west face out to plan X 80, between
  // the north block's face and the south block's stepped faces; and the lawn past the north block's west end, under
  // the 管院中庭 walk, up to the brick plaza (管理二館's plan y −14 to −30, x −9 to the court).
  // The west court is the statue court (使用者照片 2026-12-17): sunk to COURT_LOW, out to 管二's plan y −1 and south to
  // the sky bridge (mgmtCourtyard courtOutline); the strip under 雲鄉's bridge north of plan Y 51.4 stays up.
  const northY = (x: number): number => 48 + MA_NORTH_SHIFT - ((x - 41) * 1.8) / 39;
  for (const [ring, lvl] of [
    [[[41, 52.8], [62, 52.8], [62, 51.4], [72.2, 51.4], [72.2, 51.35], [80, 51.35], [80, 14], [64.5, 14], [64.5, 18], [61.5, 18], [61.5, 21], [54.5, 21], [54.5, 24.5], [41, 24.5]], COURT_LOW],
    // Cut back where the colonnade at 雲鄉's east end sinks into its pocket and the stair well goes down to the
    // amphitheatre (mgmtCourtyard POCK and WELL; in this plan frame X ≥ 74.8 north of Y 57, X ≥ 72.3 south of it;
    // 使用者街景 2026-12-17).
    // North of the bridge down at the court's level out to the lawn (使用者 2026-12-18: 通道一路低到草地); only the
    // corner by the well head stays up.
    [[[LOW_N.x0, 56.9], [LOW_N.x0, LOW_N.bank0], [LOW_N.x1, LOW_N.bank0], [LOW_N.x1, LOW_N.well], [74.75, 57.05], [72.2, 57.05], [72.2, 56.9]], COURT_LOW],
    [[[LOW_N.x1, LOW_N.bank0], [79.4, 72.6], [wellEdgeX(LOW_N.well), LOW_N.well], [LOW_N.x1, LOW_N.well]], 0],
    // The lawn under the sky bridge, between this building's south block and 管理二館's stepped wing, from the
    // brick plaza's end out to the sidewalk (使用者 2026-12-05: 更換地板材質).
    // South edge 2.2 m further out since 管院轉正 2° (mgmtSite.ts) lifted the buildings off the sidewalk.
    // Its part inside the statue court is down with it; the rest, under the sky bridge to the sidewalk, stays at ground level.
    [[[80.05, 23.2], [80.05, 14], [92.7, 14], [92.74, YARD.y0], [99, YARD.y0], [99, YARD.y1], [92.7, YARD.y1]], COURT_LOW],
    [[[80.05, 14], [80.05, -2.8], [94.4, -2.6], [94.3, 8.2], [94.8, 8.2], [94.7, 11.5], [98, 11.6], [98, 15.2], [92.74, 15.2], [92.7, 14]], 0],
  ] as [[number, number][], number][]) {
    const t = paverTex.clone();
    tracker.texture(t);
    t.needsUpdate = true;
    t.repeat.set(1 / 3.2, 1 / 3.2); // ShapeGeometry's UVs are its coordinates in metres
    const geo = new ShapeGeometry(new Shape(ring.map(([x, y]) => new Vector2(x, -y)))).rotateX(-Math.PI / 2);
    const m = new Mesh(tracker.geometry(geo), mat({ map: t, roughness: 0.9 }));
    m.position.y = lvl + 0.035;
    m.receiveShadow = true;
    g.add(m);
  }

  // --- North of the court: from 管一's door at the north block's west end an accessible ramp, 1 in 10, runs down west
  // under the bridge into the low walk (使用者 2026-12-18 圖五: 把無障礙坡道搬來這裡，取代原本的樓梯); north of the bridge
  // the low ground runs out to the lawn, which banks up to it. ---
  {
    const stone = mat({ color: 0xbdbab3, roughness: 0.85 }), railM = mat({ color: 0xa7abae, roughness: 0.35, metalness: 0.7 });
    const X0 = LOW_N.x0, XE = X0 + -COURT_LOW * 10, RY0 = 52.95, RY1 = 56.2; // as wide as the walk it comes off (使用者 2026-12-18 圖三紅線)
    const hAt = (x: number): number => (x <= X0 ? 0.02 : x >= XE ? COURT_LOW : 0.02 + ((COURT_LOW - 0.02) * (x - X0)) / (XE - X0));
    const sloped = (m: Material, x0: number, x1: number, y0: number, y1: number, top: (x: number) => number): void => {
      const geo = new BoxGeometry(x1 - x0, 1, y1 - y0, 14, 1, 1).translate((x0 + x1) / 2, 0.5, (y0 + y1) / 2);
      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) > 0.5 ? top(pos.getX(i)) : COURT_LOW);
      geo.computeVertexNormals();
      put(m, geo.clone());
      const v = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) { const [wx, wz] = ma.planToWorld(pos.getX(i), pos.getZ(i)); v[i * 3] = wx; v[i * 3 + 1] = pos.getY(i); v[i * 3 + 2] = wz; }
      colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.trimesh(v, new Uint32Array(geo.getIndex()!.array)))));
      geo.dispose();
    };
    sloped(stone, X0 - 0.05, XE, RY0, RY1, hAt);
    // No low wall on its south side (使用者 2026-12-18 圖二: 框起來那段拿掉): a rail along each edge, following the slope.
    solid((X0 + XE) / 2, (COURT_LOW + 1.0) / 2, RY0 + 0.05, (XE - X0) / 2, (1.0 - COURT_LOW) / 2, 0.03);
    for (const [y, lift] of [[RY0 + 0.05, 0.9], [RY1 - 0.05, 0.9]] as const) {
      const run = XE - X0, drop = 0.02 - COURT_LOW, len = Math.hypot(run, drop);
      const tube = new Mesh(tracker.geometry(new CylinderGeometry(0.025, 0.025, len, 8).rotateZ(Math.PI / 2 - Math.atan2(drop, run))), railM);
      tube.position.set((X0 + XE) / 2, (0.02 + COURT_LOW) / 2 + lift, y);
      g.add(tube);
      for (let k = 0; k <= 9; k++) { const x = X0 + (run * k) / 9, h = hAt(x); box(railM, x - 0.02, x + 0.02, h, h + lift, y - 0.02, y + 0.02); }
    }
    const X0b = X0;
    // The lawn's bank: grass rising north from the low ground to the lawn.
    const grass = mat({ color: 0x5f9a45, roughness: 1 });
    const geo = new BoxGeometry(LOW_N.x1 - X0b, 1, LOW_N.bank1 - LOW_N.bank0, 1, 1, 8).translate((X0b + LOW_N.x1) / 2, 0.5, (LOW_N.bank0 + LOW_N.bank1) / 2);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getZ(i) - LOW_N.bank0) / (LOW_N.bank1 - LOW_N.bank0);
      pos.setY(i, pos.getY(i) > 0.5 ? COURT_LOW + (0.01 - COURT_LOW) * t : COURT_LOW);
    }
    geo.computeVertexNormals();
    put(grass, geo.clone());
    const v = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const [wx, wz] = ma.planToWorld(pos.getX(i), pos.getZ(i));
      v[i * 3] = wx; v[i * 3 + 1] = pos.getY(i); v[i * 3 + 2] = wz;
    }
    colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.trimesh(v, new Uint32Array(geo.getIndex()!.array)))));
    geo.dispose();
  }


  // --- West of the court's south-west corner, up to 管二's wall (使用者 2026-12-18 圖四): from the court a broad stair
  // (e) climbs west to a platform (d) by the wall; from the platform a short flight (b) goes up north onto the plaza;
  // east of that a raised planter (c) fills the north half. ---
  {
    const { x0, x1, y0, y1 } = YARD, YM = 19.6, DX = 99.0, DH = -0.5;
    const stone = mat({ color: 0xc3bfb7, roughness: 0.9 }), nose = mat({ color: 0x8f8c86, roughness: 0.8 });
    const cap = mat({ color: 0x9d9a94, roughness: 0.85 }), soil = mat({ color: 0x5a4636, roughness: 1 });
    const step = (xa: number, xb: number, h: number, ya: number, yb: number, noseX: number | null, noseY: number | null): void => {
      box(stone, xa, xb, COURT_LOW, h, ya, yb);
      if (noseX !== null) box(nose, noseX, noseX + 0.05, h - 0.01, h + 0.004, ya, yb);
      if (noseY !== null) box(nose, xa, xb, h - 0.01, h + 0.004, noseY, noseY + 0.05);
      solid((xa + xb) / 2, (COURT_LOW + h) / 2, (ya + yb) / 2, (xb - xa) / 2, (h - COURT_LOW) / 2, (yb - ya) / 2);
    };
    // e: five broad steps up west from the court to the platform.
    const EN = 5, ET = 0.9, ER = (DH - COURT_LOW) / EN;
    for (let k = 0; k < EN - 1; k++) {
      const xa = DX - (EN - 1 - k) * ET;
      step(xa, xa + ET, COURT_LOW + (k + 1) * ER, y0, YM, xa, null);
    }
    // d: the platform along the wall.
    step(DX, x1, DH, y0, YM, DX, null);
    // b: a short flight north from the platform up to the plaza, then level with it.
    const BN = 3, BT = 0.4, BR_ = -DH / BN;
    for (let k = 0; k < BN - 1; k++) {
      const ya = YM + k * BT;
      step(DX, x1, DH + (k + 1) * BR_, ya, ya + BT, null, ya);
    }
    step(DX, x1, 0.02, YM + (BN - 1) * BT, y1, null, YM + (BN - 1) * BT);
    // c: a raised planter from the court in front of the flight, shrubs in it.
    const CX0 = x0, CX1 = DX - 0.05, CY0 = YM + 0.05, CH = -0.45;
    box(stone, CX0, CX1, COURT_LOW, CH, CY0, y1);
    box(cap, CX0 - 0.03, CX1, CH, CH + 0.06, CY0 - 0.03, CY0 + 0.2);
    box(cap, CX0 - 0.03, CX0 + 0.2, CH, CH + 0.06, CY0, y1);
    box(soil, CX0 + 0.2, CX1, CH - 0.02, CH, CY0 + 0.2, y1);
    solid((CX0 + CX1) / 2, (COURT_LOW + CH + 0.4) / 2, (CY0 + y1) / 2, (CX1 - CX0) / 2, (CH + 0.4 - COURT_LOW) / 2, (y1 - CY0) / 2);
    const leaf = mat({ color: 0x4f8434, roughness: 0.9, flatShading: true });
    const bush = new SphereGeometry(0.42, 7, 5);
    for (let x = CX0 + 0.6; x < CX1 - 0.3; x += 0.85)
      for (let y = CY0 + 0.6; y < y1 - 0.2; y += 0.85) put(leaf, bush.clone().scale(1, 0.8 + ((x * 3 + y) % 1) * 0.3, 1).translate(x, CH + 0.25, y));
    bush.dispose();
    // South: the passage's low planter wall along the stair and the platform.
    box(stone, x0 - 0.3, x1, COURT_LOW, 0.55, y0 - 0.3, y0);
    box(cap, x0 - 0.33, x1, 0.55, 0.62, y0 - 0.33, y0 + 0.03);
    solid((x0 - 0.3 + x1) / 2, (COURT_LOW + 1.0) / 2, y0 - 0.15, (x1 - x0 + 0.3) / 2, (1.0 - COURT_LOW) / 2, 0.15);
  }

  // --- Hedges in concrete curbs along both wings (a gap at the connecting wing for the doors). ---
  const curb = mat({ color: 0xb9b6ae, roughness: 0.9 });
  const hedge = mat({ color: 0x3f7a35, roughness: 0.95 });
  const hedgeRun = (x0: number, x1: number, y0: number, y1: number): void => {
    box(curb, x0, x1, 0, 0.42, y0, y1);
    box(hedge, x0 + 0.12, x1 - 0.12, 0.42, 1.05, y0 + 0.14, y1 - 0.14);
    solid((x0 + x1) / 2, 0.52, (y0 + y1) / 2, (x1 - x0) / 2, 0.52, (y1 - y0) / 2);
  };
  hedgeRun(21.2, 31.6, YS, YS + 1.5);
  hedgeRun(7.5, 20.2, 20.1, 21.6);
  hedgeRun(7.5, 31.6, YN - 1.5, YN);
  // Planters with shrubs either side of the passage, by its outer piers (photo).
  for (const y of [YS + 2.2, YN - 2.2]) {
    box(curb, X1 - 1.9, X1 - 0.5, 0, 0.75, y - 0.7, y + 0.7);
    box(hedge, X1 - 1.8, X1 - 0.6, 0.75, 1.5, y - 0.6, y + 0.6);
    solid(X1 - 1.2, 0.75, y, 0.7, 0.75, 0.7);
  }
  // A low concrete planter block by the road on the north side.
  box(curb, X0 + 1, X0 + 5, 0, 0.55, YN - 3.2, YN - 0.6);
  box(hedge, X0 + 1.2, X0 + 4.8, 0.55, 0.62, YN - 3, YN - 0.8);
  solid(X0 + 3, 0.3, YN - 1.9, 2, 0.3, 1.3);

  // --- The sculpture on its round base. ---
  const stone = mat({ color: 0xc9c5bc, roughness: 0.8 });
  for (const [r, y0, h] of [[3.4, 0, 0.16], [2.75, 0.16, 0.16], [1.9, 0.32, 0.22]] as [number, number, number][]) {
    const c = new Mesh(tracker.geometry(new CylinderGeometry(r, r, h, 48)), stone);
    c.position.set(SCULPT.x, y0 + h / 2 + 0.035, SCULPT.y);
    c.castShadow = c.receiveShadow = true;
    g.add(c);
  }
  solidCyl(SCULPT.x, 0.3, SCULPT.y, 0.3, 3.4);
  solidCyl(SCULPT.x, 1.4, SCULPT.y, 1.1, 1.5);
  // Bronze ribbons: two sweeping arcs and a curl, dark and glossy.
  const bronze = mat({ color: 0x3d3a36, roughness: 0.3, metalness: 0.85 });
  const sc = new Group();
  sc.position.set(SCULPT.x, 0.57, SCULPT.y);
  const ribbon = (R: number, t: number, arc: number, x: number, y: number, rz: number, ry: number, sx = 1): void => {
    const m = new Mesh(tracker.geometry(new TorusGeometry(R, t, 10, 40, arc)), bronze);
    m.position.set(x, y, 0);
    m.rotation.set(0, ry, rz);
    m.scale.set(sx, 1, 2.6); // flattened tube → a ribbon
    m.castShadow = true;
    sc.add(m);
  };
  ribbon(1.05, 0.12, Math.PI * 1.25, -0.4, 1.05, -0.3, 0.25);
  ribbon(0.75, 0.11, Math.PI * 1.1, 0.75, 0.75, 2.2, -0.35, 1.15);
  ribbon(0.45, 0.09, Math.PI * 1.5, -0.95, 0.55, 3.6, 0.6);
  g.add(sc);

  // --- Lamp posts with banners. ---
  const pole = mat({ color: 0x2a2d31, roughness: 0.5, metalness: 0.6 });
  const globe = mat({ color: 0xf6e3a6, emissive: 0xffd77a, emissiveIntensity: 0.55, roughness: 0.4 });
  const poleGeo = tracker.geometry(new CylinderGeometry(0.07, 0.1, 6.2, 10));
  const armGeo = tracker.geometry(new BoxGeometry(1.0, 0.06, 0.06));
  const globeGeo = tracker.geometry(new SphereGeometry(0.3, 16, 12));
  const bannerGeo = tracker.geometry(new PlaneGeometry(0.62, 2.3));
  let bi = 0;
  const bannerMat = (label: string, color: string): MeshStandardMaterial => {
    const t = canvasTex(tracker, 64, 256, (c) => {
      c.fillStyle = color;
      c.fillRect(0, 0, 64, 256);
      c.fillStyle = 'rgba(255,255,255,0.18)';
      c.fillRect(0, 0, 64, 26);
      c.fillStyle = '#fff';
      c.font = 'bold 9px sans-serif';
      c.textAlign = 'center';
      c.fillText('YunTech', 32, 12);
      c.beginPath();
      c.arc(32, 20, 4, 0, Math.PI * 2);
      c.fill();
      // The label runs down the banner, one character per line.
      const chars = [...label];
      const size = Math.min(22, Math.floor(200 / chars.length));
      c.font = `bold ${size}px "PingFang TC","Noto Sans TC",sans-serif`;
      chars.forEach((ch, i) => c.fillText(ch, 32, 34 + size * (i + 0.85)));
      c.fillStyle = 'rgba(255,255,255,0.85)';
      c.fillRect(24, 238, 16, 12);
    });
    return mat({ map: t, roughness: 0.85, side: 2 });
  };
  const lamp = (x: number, y: number, face: 1 | -1): void => {
    const p = new Mesh(poleGeo, pole);
    p.position.set(x, 3.1, y);
    p.castShadow = true;
    g.add(p);
    const top = new Mesh(globeGeo, globe);
    top.position.set(x, 6.45, y);
    g.add(top);
    const arm = new Mesh(armGeo, pole);
    arm.position.set(x, 5.3, y);
    g.add(arm);
    for (const s of [-1, 1]) {
      const [label, color] = BANNERS[bi++ % BANNERS.length]!;
      const b = new Mesh(bannerGeo, bannerMat(label, color));
      // Banners hang either side of the pole, their faces towards the court's middle.
      b.position.set(x + s * 0.36, 4.1, y + face * 0.08);
      if (face < 0) b.rotation.y = Math.PI;
      b.castShadow = true;
      g.add(b);
    }
    solidCyl(x, 3.1, y, 3.1, 0.12);
  };
  for (const x of [29.5, 23, 16.5, 10]) {
    lamp(x, x > 20.5 ? YS + 2.1 : 22.7, 1);
    lamp(x, YN - 2.1, -1);
  }

  // --- Inside the 中央穿廊 (街景 2024-07, 門口正面 / 門口背面): white tiles in a red-brown grid, a ceiling of
  // white slats running through, the piers clad in brown mosaic with dark bands, and in the middle a planter
  // wall carrying a lattice screen between two red banners, the college emblem on its east face. ---
  const PX0 = 34.5, PX1 = 41, PY0 = 24.5, PY1 = 47.7 + MA_NORTH_SHIFT; // the open stretch of the passage
  const floorTex = canvasTex(tracker, 256, 256, (c) => {
    c.fillStyle = '#e9e4dc';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#d6cfc4'; // tile joints, 50 cm
    for (let k = 0; k <= 256; k += 32) { c.fillRect(k - 1, 0, 2, 256); c.fillRect(0, k - 1, 256, 2); }
    c.fillStyle = '#a5533c'; // a red-brown band round every 2 m square, a darker square at the crossings
    c.fillRect(0, 0, 256, 18); c.fillRect(0, 0, 18, 256);
    c.fillStyle = '#7e3c2b';
    c.fillRect(0, 0, 18, 18);
    c.fillStyle = '#c98a72';
    c.fillRect(96, 96, 64, 64);
  });
  floorTex.wrapS = floorTex.wrapT = RepeatWrapping;
  floorTex.repeat.set((PX1 - PX0) / 2, (PY1 - PY0) / 2);
  const pFloor = new Mesh(tracker.geometry(new PlaneGeometry(PX1 - PX0, PY1 - PY0).rotateX(-Math.PI / 2)), mat({ map: floorTex, roughness: 0.55 }));
  pFloor.position.set((PX0 + PX1) / 2, 0.06, (PY0 + PY1) / 2);
  pFloor.receiveShadow = true;
  g.add(pFloor);
  const slatTex = canvasTex(tracker, 64, 64, (c) => {
    c.fillStyle = '#f2f1ec';
    c.fillRect(0, 0, 64, 64);
    c.fillStyle = '#b9b8b2';
    for (let k = 0; k < 64; k += 8) c.fillRect(0, k, 64, 2);
  });
  slatTex.wrapS = slatTex.wrapT = RepeatWrapping;
  slatTex.repeat.set(1, (PY1 - PY0) / 0.8); // 10 cm slats running east–west
  const pCeil = new Mesh(tracker.geometry(new PlaneGeometry(PX1 - PX0, PY1 - PY0).rotateX(Math.PI / 2)), mat({ map: slatTex, roughness: 0.7 }));
  pCeil.position.set((PX0 + PX1) / 2, 3.27, (PY0 + PY1) / 2);
  g.add(pCeil);
  // Pier cladding: brown mosaic, three dark bands at shoulder height.
  const mosaicTex = canvasTex(tracker, 64, 256, (c) => {
    c.fillStyle = '#7b6a5c';
    c.fillRect(0, 0, 64, 256);
    let s = 7;
    const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let y = 0; y < 256; y += 4) for (let x = 0; x < 64; x += 4) {
      c.fillStyle = `hsl(${24 + r() * 10},${18 + r() * 12}%,${38 + r() * 16}%)`;
      c.fillRect(x, y, 3, 3);
    }
    c.fillStyle = '#2c2622';
    for (const y of [92, 104, 116]) c.fillRect(0, y, 64, 4);
  });
  const mosaic = mat({ map: mosaicTex, roughness: 0.75 });
  const pierGeo = tracker.geometry(new BoxGeometry(0.82, 3.27, 0.82));
  const PIERS = [-11.25, -6.75, -2.25, 2.25, 6.75, 11.25].map((d) => MID + d); // 4.5 m bays, one centred on MID
  for (const [x, ys] of [[PX0, PIERS], [PX1, PIERS]] as [number, number[]][]) {
    for (const y of ys) {
      const p = new Mesh(pierGeo, mosaic);
      p.position.set(x, 3.27 / 2, y);
      p.castShadow = p.receiveShadow = true;
      g.add(p);
    }
  }
  // The screen wall fills the middle bay of the passage's west face, flush with its piers (使用者 2026-12-04).
  const SY = MID, SW = 1.84, SXc = PX1; // centre, half-width
  box(curb, SXc - 0.5, SXc + 0.5, 0, 0.85, SY - SW, SY + SW);
  box(hedge, SXc - 0.38, SXc + 0.38, 0.85, 1.15, SY - SW + 0.5, SY + SW - 0.5);
  const latticeTex = canvasTex(tracker, 128, 128, (c) => {
    c.clearRect(0, 0, 128, 128);
    c.strokeStyle = '#5a524c';
    c.lineWidth = 11;
    for (let k = -128; k < 256; k += 32) {
      c.beginPath(); c.moveTo(k, 0); c.lineTo(k + 128, 128); c.stroke();
      c.beginPath(); c.moveTo(k + 128, 0); c.lineTo(k, 128); c.stroke();
    }
  });
  latticeTex.wrapS = latticeTex.wrapT = RepeatWrapping;
  latticeTex.repeat.set((SW * 2 - 1.2) / 1.2, 2.1 / 1.2); // 30 cm diamonds
  const lattice = new Mesh(tracker.geometry(new PlaneGeometry(SW * 2 - 1.2, 2.1)), mat({ map: latticeTex, alphaTest: 0.3, side: 2, roughness: 0.6, metalness: 0.4 }));
  lattice.position.set(SXc, 0.85 + 1.05, SY);
  lattice.rotation.y = Math.PI / 2;
  g.add(lattice);
  const frameM = mat({ color: 0xdedbd4, roughness: 0.6 });
  box(frameM, SXc - 0.06, SXc + 0.06, 2.95, 3.05, SY - SW + 0.6, SY + SW - 0.6); // top rail
  const red = mat({ color: 0xb8322a, roughness: 0.7 });
  for (const s of [-1, 1]) box(red, SXc - 0.12, SXc + 0.12, 0.85, 3.27, SY + s * (SW - 0.3) - 0.3, SY + s * (SW - 0.3) + 0.3);
  solid(SXc, 1.6, SY, 0.5, 1.6, SW);
  // The emblem: a blue disc ringed in white with a gold centre, on the east face of the lattice.
  const emblemTex = canvasTex(tracker, 128, 128, (c) => {
    c.fillStyle = '#f4f2ea'; c.beginPath(); c.arc(64, 64, 63, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#2f5fb3'; c.beginPath(); c.arc(64, 64, 54, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f2c33a'; c.beginPath(); c.arc(64, 64, 26, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#f4f2ea'; c.lineWidth = 3; c.beginPath(); c.arc(64, 64, 40, 0, Math.PI * 2); c.stroke();
  });
  const emblem = new Mesh(tracker.geometry(new CylinderGeometry(0.62, 0.62, 0.06, 40).rotateZ(Math.PI / 2)),
    [mat({ color: 0xe8e6df }), mat({ map: emblemTex, roughness: 0.5 }), mat({ map: emblemTex, roughness: 0.5 })]);
  emblem.position.set(SXc - 0.08, 2.05, SY);
  g.add(emblem);
  // Behind (門口背面): a big half-round planter of ferns against the passage's west face in front of the screen, the
  // steps down to the court either side of it, a small round stone ring set in it (照片 212544、212610、212510、使用者 2026-12-18).
  {
    const A = 3.2, Bh = 2.7, rimTop = COURT_LOW + 0.85, cx = PX1, cy = SY; // semi-axes: out into the court, along the face
    const rimM = mat({ color: 0xc4c0b7, roughness: 0.85 });
    // Rim: an open half-cylinder squashed into a half-ellipse bulging west (+X).
    const rim = new Mesh(tracker.geometry(new CylinderGeometry(Bh, Bh, rimTop - COURT_LOW, 40, 1, true, 0, Math.PI).scale(A / Bh, 1, 1).translate(cx, (COURT_LOW + rimTop) / 2, cy)), mat({ color: 0xc4c0b7, roughness: 0.85, side: 2 }));
    const cap = new Mesh(tracker.geometry(new CylinderGeometry(Bh + 0.05, Bh + 0.05, 0.06, 40, 1, false, 0, Math.PI).scale((A + 0.05) / (Bh + 0.05), 1, 1).translate(cx, rimTop, cy)), rimM);
    const soilTop = new Mesh(tracker.geometry(new CylinderGeometry(Bh - 0.15, Bh - 0.15, 0.04, 40, 1, false, 0, Math.PI).scale((A - 0.15) / (Bh - 0.15), 1, 1).translate(cx, rimTop - 0.04, cy)), mat({ color: 0x3e2f24, roughness: 1 }));
    for (const m of [rim, cap, soilTop]) { m.receiveShadow = true; g.add(m); }
    // A wall closing the back between the planter and the steps' top (the passage floor's edge).
    box(rimM, cx - 0.2, cx, COURT_LOW, 0.06, cy - Bh, cy + Bh);
    // Colliders: three boxes approximating the half-ellipse.
    for (const [x0, x1, hy] of [[0, A * 0.45, Bh], [A * 0.45, A * 0.8, Bh * 0.85], [A * 0.8, A, Bh * 0.55]] as const)
      solid(cx + (x0 + x1) / 2, (COURT_LOW + rimTop) / 2 + 0.15, cy, (x1 - x0) / 2, (rimTop - COURT_LOW) / 2 + 0.15, hy);
    // Ferns: low spiky tufts packed in, a little over the rim.
    const ferns: BufferGeometry[] = [], tuft = new ConeGeometry(0.42, 0.75, 7);
    let sd = 3;
    const rnd = (): number => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let x = 0.3; x < A - 0.1; x += 0.45) for (let y = -Bh + 0.2; y < Bh - 0.1; y += 0.45) {
      if ((x / A) ** 2 + (y / Bh) ** 2 > 0.92) continue;
      if (Math.hypot(x - 1.2, y + 0.9) < 0.6) continue; // the stone ring
      for (let k = 0; k < 2; k++) {
        const tilt = (rnd() - 0.5) * 0.9, h = 0.55 + rnd() * 0.45;
        ferns.push(tuft.clone().scale(1, h / 0.75, 1).rotateZ(tilt).rotateY(rnd() * 6).translate(cx + x + (rnd() - 0.5) * 0.2, rimTop + h * 0.35, cy + y + (rnd() - 0.5) * 0.2));
      }
    }
    const fm = new Mesh(tracker.geometry(mergeGeometries(ferns, false)!), mat({ color: 0x3f7a2e, roughness: 0.9, flatShading: true }));
    for (const ge of ferns) ge.dispose();
    tuft.dispose();
    fm.castShadow = true;
    g.add(fm);
    const ring = new Mesh(tracker.geometry(new CylinderGeometry(0.55, 0.55, 0.3, 24, 1, true).translate(cx + 1.2, rimTop + 0.1, cy - 0.9)), mat({ color: 0xd9d6cf, roughness: 0.8, side: 2 }));
    g.add(ring);
  }

  // Steps from the sunken court up to the 穿廊's floor across its whole west face, yellow nosings (照片 212340–212404).
  {
    const N = 9, T = 0.3, rise = (0.06 - COURT_LOW) / N, ya = 28.05, yb = northY(41); // the ramp takes the south end
    const nose = mat({ color: 0xd8b84a, roughness: 0.8 }), stoneStep = mat({ color: 0xd9d8d3, roughness: 0.75 });
    for (let k = 0; k < N - 1; k++) {
      const x0 = PX1 + k * T, h = 0.06 - (k + 1) * rise;
      for (const [y0, y1] of [[ya, MID - 2.7], [MID + 2.7, Math.min(yb, 49.6)]] as const) { // either side of the fern planter
        box(stoneStep, x0, x0 + T, COURT_LOW, h, y0, y1);
        box(nose, x0, x0 + 0.06, h - 0.01, h + 0.004, y0, y1);
        solid(x0 + T / 2, (COURT_LOW + h) / 2, (y0 + y1) / 2, T / 2, (h - COURT_LOW) / 2, (y1 - y0) / 2);
      }
    }
  }
  const CL = COURT_LOW; // the west court's objects stand on the sunken floor
  // The accessible ramp (照片 212605–212614、使用者 2026-12-18): along the south block's face (Y 24.5) from the court by
  // the hedge bed's east end up east to the 穿廊's floor, pale tiles, a solid low wall on its court side with a stainless
  // rail on top. Outside the building.
  {
    const XT = PX1 + 2.7, XL = 54.3, R0 = 24.55, R1 = 27.7, W1 = 28.05, TOP = 0.06; // out to the first pier's line (使用者 2026-12-18 紅線)
    const hAt = (x: number): number => (x <= XT ? TOP : x >= XL ? CL : TOP + ((CL - TOP) * (x - XT)) / (XL - XT));
    const tileM = mat({ color: 0xd8d2c8, roughness: 0.8 }), wallM = mat({ color: 0xbdb8ae, roughness: 0.85 });
    const railM = mat({ color: 0xa7abae, roughness: 0.35, metalness: 0.7 });
    /** Box x0..x1, y0..y1 (plan), from `bot` up to topFn(x); a trimesh collider when `collide`. */
    const sloped = (m: Material, x0: number, x1: number, y0: number, y1: number, bot: number, top: (x: number) => number, collide: boolean): void => {
      const geo = new BoxGeometry(x1 - x0, 1, y1 - y0, 8, 1, 1).translate((x0 + x1) / 2, 0.5, (y0 + y1) / 2);
      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) > 0.5 ? top(pos.getX(i)) : bot);
      geo.computeVertexNormals();
      put(m, geo);
      if (!collide) return;
      const idx = geo.getIndex()!, v = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) { const [wx, wz] = ma.planToWorld(pos.getX(i), pos.getZ(i)); v[i * 3] = wx; v[i * 3 + 1] = pos.getY(i); v[i * 3 + 2] = wz; }
      colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.trimesh(v, new Uint32Array(idx.array)))));
    };
    sloped(tileM, PX1, XL + 0.3, R0, R1, CL, (x) => hAt(x), true); // the ramp
    sloped(wallM, PX1, XL + 0.3, R1, W1, CL, (x) => hAt(x) + 0.85, true); // the low wall, its top following the ramp, on along the landing to the 穿廊
    // A rail on the wall's top only (使用者 2026-12-18：靠 MA 牆的扶手不要).
    for (const [y, lift] of [[(R1 + W1) / 2, 1.15]] as const) {
      const run = XL - XT, drop = hAt(XT) - hAt(XL), len = Math.hypot(run, drop);
      const tube = new Mesh(tracker.geometry(new CylinderGeometry(0.025, 0.025, len, 8).rotateZ(Math.PI / 2 - Math.atan2(drop, run))), railM);
      tube.position.set((XT + XL) / 2, (hAt(XT) + hAt(XL)) / 2 + lift, y);
      g.add(tube);
      for (let k = 0; k <= 5; k++) {
        const x = XT + (run * k) / 5, h = hAt(x);
        box(railM, x - 0.02, x + 0.02, h + lift - (y > R1 ? 0.3 : 0.12), h + lift, y - 0.02, y + 0.02);
      }
    }
  }
  // In front of the north block's ground-floor arcade (at 0 m, its edge at Y 52.8 over the sunken court; 照片 212340–
  // 212414、使用者 2026-12-18): a landing by the passage, straight steps along part of its south side, and a long broad
  // flight west along the arcade down to the court with a parapet block at its head. All outside the building.
  {
    const EDGE = 52.8, LX1 = 45, LY0 = 49.6, N = 8, T = 0.3, TOP = 0.06, rise = (TOP - CL) / N;
    const pale = mat({ color: 0xd9d6cf, roughness: 0.8 }), yellow = mat({ color: 0xd8b84a, roughness: 0.8 });
    const trimeshOf = (geo: BufferGeometry): void => {
      const pos = geo.getAttribute('position'), v = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) { const [wx, wz] = ma.planToWorld(pos.getX(i), pos.getZ(i)); v[i * 3] = wx; v[i * 3 + 1] = pos.getY(i); v[i * 3 + 2] = wz; }
      const idx = geo.getIndex();
      colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.trimesh(v, idx ? new Uint32Array(idx.array) : new Uint32Array(pos.count).map((_, i) => i)))));
    };
    // The landing, level with the passage and the arcade.
    box(pale, PX1, LX1, CL, TOP, LY0, EDGE);
    solid((PX1 + LX1) / 2, (CL + TOP) / 2, (LY0 + EDGE) / 2, (LX1 - PX1) / 2, (TOP - CL) / 2, (EDGE - LY0) / 2);
    // Straight steps along its south side by the passage's own steps (their corner mitres by itself: boxes overlap).
    const AX0 = 43.4;
    for (let k = 0; k < N; k++) {
      const h = TOP - k * rise, y1 = LY0 - k * T;
      box(pale, PX1, AX0, CL, h, y1 - T, y1);
      solid((PX1 + AX0) / 2, (CL + h) / 2, y1 - T / 2, (AX0 - PX1) / 2, (h - CL) / 2, T / 2);
    }
    box(yellow, PX1, AX0, CL, CL + 0.02, LY0 - N * T - 0.4, LY0 - N * T);
    // The main flight (使用者 2026-12-18 圖四～六 B): long and broad, west along the arcade from the landing, coming down
    // south to the court off a strip at the arcade's level, a rail down its middle and a yellow band at its foot. The
    // landing's south-west corner (圖六 A) is a solid parapet block at the flight's head instead of the old curved steps.
    const BX1 = 55, BY1 = 51.6, BT = 0.45, BN = N - 1, BY0 = BY1 - BN * BT, AX1 = LX1 + 0.2;
    box(pale, LX1, BX1 + 0.25, CL, TOP, BY1, EDGE); // the strip along the arcade, level with the landing
    solid((LX1 + BX1 + 0.25) / 2, (CL + TOP) / 2, (BY1 + EDGE) / 2, (BX1 + 0.25 - LX1) / 2, (TOP - CL) / 2, (EDGE - BY1) / 2);
    for (let k = 1; k <= BN; k++) {
      const h = TOP - k * rise, y1 = BY1 - (k - 1) * BT;
      box(pale, AX1, BX1, CL, h, y1 - BT, y1);
      box(yellow, AX1, BX1, h - 0.005, h + 0.003, y1 - 0.06, y1); // nosing
      solid((AX1 + BX1) / 2, (CL + h) / 2, y1 - BT / 2, (BX1 - AX1) / 2, (h - CL) / 2, BT / 2);
    }
    box(yellow, AX1, BX1, CL, CL + 0.02, BY0 - 0.4, BY0);
    // The parapet block (圖六 A) and a cheek wall closing the flight's west end.
    box(pale, AX0, AX1, CL, TOP + 0.85, BY0, BY1);
    box(curb, AX0 - 0.03, AX1 + 0.03, TOP + 0.85, TOP + 0.9, BY0 - 0.03, BY1 + 0.03);
    solid((AX0 + AX1) / 2, (CL + TOP + 0.9) / 2, (BY0 + BY1) / 2, (AX1 - AX0) / 2, (TOP + 0.9 - CL) / 2, (BY1 - BY0) / 2);
    box(pale, BX1, BX1 + 0.25, CL, TOP + 0.85, BY0, EDGE);
    solid(BX1 + 0.125, (CL + TOP + 0.85) / 2, (BY0 + EDGE) / 2, 0.125, (TOP + 0.85 - CL) / 2, (EDGE - BY0) / 2);
    // Stainless rails down the flight's middle and along the parapet block's side, top to foot.
    const railM = mat({ color: 0xa7abae, roughness: 0.35, metalness: 0.7 });
    for (const x of [(AX1 + BX1) / 2, AX1 + 0.15]) {
      const run = BY1 - BY0, drop = TOP - CL, len = Math.hypot(run, drop);
      const tube = new Mesh(tracker.geometry(new CylinderGeometry(0.025, 0.025, len + 0.6, 8).rotateX(Math.PI / 2 - Math.atan2(drop, run))), railM);
      tube.position.set(x, (TOP + CL) / 2 + 0.9, (BY0 + BY1) / 2);
      g.add(tube);
      for (let k = 1; k <= BN; k += 2) {
        const y = BY1 - (k - 0.5) * BT, line = CL + ((y - BY0) * drop) / run;
        box(railM, x - 0.02, x + 0.02, TOP - k * rise, line + 0.9, y - 0.02, y + 0.02);
      }
    }
    void trimeshOf;
  }

  // The south block's corner by the way out under the sky bridge (使用者照片 2026-12-18 紅框): the covered walkway in front
  // of the double doors (plan X 72–80, Y 11–14, at ground level) is reached by steps up from the court at its east end;
  // a raised planter of shrubs with dark bollards fills the rest of its front; in the inside corner of the faces (X 64.5,
  // Y 14–18) an L-shaped raised hedge bed with the white statue on its pedestal and a big flame tree; a drainage grate
  // along the planters' foot. All outside the building.
  {
    const FACE = 14, N = 9, T = 0.3, rise = -CL / N;
    const stoneStep = mat({ color: 0xc9c6bf, roughness: 0.8 }), dark = mat({ color: 0x3b3a38, roughness: 0.7 });
    const SX0 = 72.3, SX1 = 74.6;
    for (let k = 0; k < N; k++) { // k = 0 level with the walkway, the last one riser above the court
      const y0 = FACE + k * T, y1 = y0 + T, h = -k * rise;
      box(stoneStep, SX0, SX1, CL, h, y0, y1);
      box(dark, SX0, SX1, h - 0.02, h + 0.004, y1 - 0.05, y1);
      solid((SX0 + SX1) / 2, (CL + h) / 2, (y0 + y1) / 2, (SX1 - SX0) / 2, (h - CL) / 2, T / 2);
    }
    // The raised shrub planter in front of the rest of the walkway, bollards at its corners.
    const P0 = SX1 + 0.1, P1 = 79.9, PY1 = FACE + 7.0, PH = CL + 0.55; // well out past the steps (使用者 2026-12-18：花台更突出、更大)
    box(curb, P0, P1, CL, PH, PY1 - 0.25, PY1); box(curb, P0, P0 + 0.25, CL, PH, FACE, PY1); box(curb, P1 - 0.25, P1, CL, PH, FACE, PY1);
    box(mat({ color: 0x6f8f3a, roughness: 1 }), P0 + 0.25, P1 - 0.25, PH - 0.05, PH, FACE, PY1 - 0.25);
    const bushes: BufferGeometry[] = [], blob = new SphereGeometry(0.55, 8, 6);
    for (let x = P0 + 0.7; x < P1 - 0.4; x += 0.9) for (let y = FACE + 0.8; y < PY1 - 0.5; y += 1.0) bushes.push(blob.clone().scale(1.1, 0.75, 1).translate(x + ((y * 3) % 0.5), PH + 0.25, y));
    for (const x of [P0 + 0.12, P1 - 0.12]) box(dark, x - 0.1, x + 0.1, PH, PH + 0.75, PY1 - 0.22, PY1 - 0.02); // bollards
    solid((P0 + P1) / 2, (CL + PH) / 2 + 0.3, (FACE + PY1) / 2, (P1 - P0) / 2, (PH - CL) / 2 + 0.3, (PY1 - FACE) / 2);
    // One big hedge bed in front of the south block's stepped faces (使用者 2026-12-18 橘線): its front stands well out
    // into the court, furthest along its east part, and meets the face square at its east end (X 55).
    // Curbs only along that front; the faces themselves are the building's.
    const L1 = SX0 - 0.1, LH = CL + 0.5;
    // Angular, not curved (使用者 2026-12-18：他是有稜角的): straight runs stepping out from the steps' end, one chamfered
    // corner by the steps, the deepest run along the east part, square back to the face at X 55.
    const front: [number, number][] = [[L1, FACE], [L1, 20.6], [71.4, 21.6], [68.8, 21.6], [68.8, 23.4], [66.2, 23.4], [66.2, 25.2], [55.0, 25.2], [55.0, 21]];
    const bedPoly: [number, number][] = [...front, [61.5, 21], [61.5, 18], [64.5, 18], [64.5, FACE]];
    const inBed = (x: number, y: number): boolean => {
      let hit = false;
      for (let i = 0, j = bedPoly.length - 1; i < bedPoly.length; j = i++) {
        const [xi, yi] = bedPoly[i]!, [xj, yj] = bedPoly[j]!;
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
      return hit;
    };
    {
      const sh = new Shape(bedPoly.map(([x, y]) => new Vector2(x, -y)));
      const soil = new Mesh(tracker.geometry(new ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, LH - 0.06, 0)), mat({ color: 0x5b3d2a, roughness: 1 }));
      soil.receiveShadow = true;
      g.add(soil);
    }
    /** A curb (and its collider) along (xa, ya) → (xb, yb), set in towards the bed. */
    const curbRun = (xa: number, ya: number, xb: number, yb: number): void => {
      const len = Math.hypot(xb - xa, yb - ya), ang = -Math.atan2(yb - ya, xb - xa);
      let nx = -(yb - ya) / len, ny = (xb - xa) / len;
      if (!inBed((xa + xb) / 2 + nx * 0.4, (ya + yb) / 2 + ny * 0.4)) { nx = -nx; ny = -ny; }
      const cx = (xa + xb) / 2 + nx * 0.125, cy = (ya + yb) / 2 + ny * 0.125;
      put(curb, new BoxGeometry(len + 0.25, LH - CL, 0.25).rotateY(ang).translate(cx, (CL + LH) / 2, cy));
      const qs = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw + ang);
      const [wx, wz] = ma.planToWorld(cx, cy);
      colliders.push(tracker.collider(physics.createCollider(
        RAPIER.ColliderDesc.cuboid((len + 0.25) / 2, 0.45, 0.125).setTranslation(wx, CL + 0.45, wz).setRotation({ x: qs.x, y: qs.y, z: qs.z, w: qs.w }),
      )));
    };
    for (let i = 0; i < front.length - 1; i++) curbRun(...front[i]!, ...front[i + 1]!);
    for (let x = 55.5; x < L1 - 0.3; x += 0.85) for (let y = FACE + 0.6; y < 25.2; y += 0.95) {
      if (!inBed(x, y) || !inBed(x + 0.45, y) || !inBed(x - 0.45, y) || !inBed(x, y + 0.45) || !inBed(x, y - 0.45)) continue;
      if (Math.hypot(x - 69.6, y - (FACE + 2.6)) < 0.9 || Math.hypot(x - 64.6, y - 23.0) < 0.8) continue; // round the statue and the tree
      bushes.push(blob.clone().scale(1, 0.8, 0.9).translate(x, LH + 0.2, y));
    }
    const bm = new Mesh(tracker.geometry(mergeGeometries(bushes, false)!), hedge);
    for (const ge of bushes) ge.dispose();
    blob.dispose();
    bm.castShadow = true;
    g.add(bm);
    const white = mat({ color: 0xe9e7e2, roughness: 0.6 }), sx = 69.6, sy = FACE + 2.6;
    const ped = new Mesh(tracker.geometry(new CylinderGeometry(0.32, 0.42, 1.0, 20)), white);
    ped.position.set(sx, LH + 0.5, sy);
    const body = new Mesh(tracker.geometry(new CylinderGeometry(0.15, 0.28, 1.3, 14)), white);
    body.position.set(sx, LH + 1.0 + 0.65, sy);
    const head = new Mesh(tracker.geometry(new SphereGeometry(0.12, 12, 10)), white);
    head.position.set(sx, LH + 1.0 + 1.42, sy);
    const arm = new Mesh(tracker.geometry(new CylinderGeometry(0.045, 0.045, 0.55, 8).rotateZ(0.5)), white);
    arm.position.set(sx + 0.18, LH + 1.0 + 0.95, sy);
    for (const m of [ped, body, head, arm]) { m.castShadow = true; g.add(m); }
    solidCyl(sx, LH + 0.8, sy, 0.8, 0.42);
    // The flame tree: a leaning trunk forking low, a broad flat crown with a few red flowers.
    {
      // Out in the open part of the bed (使用者 2026-12-18 紅圈), its crown kept within ~3.2 m so no leaf reaches 管一's faces.
      const tx = 64.6, ty = 23.0, bark = mat({ color: 0x4e3b2e, roughness: 0.95 });
      const parts: BufferGeometry[] = [new CylinderGeometry(0.2, 0.3, 3.8, 9).rotateZ(-0.08).translate(tx + 0.15, LH + 1.9, ty)];
      for (const [ax, az, len] of [[0.5, 0.3, 2.8], [-0.45, 0.35, 2.6], [0.15, -0.5, 2.5]] as const)
        parts.push(new CylinderGeometry(0.09, 0.15, len, 7).translate(0, len / 2, 0).rotateZ(-ax).rotateX(az).translate(tx + 0.3, LH + 3.7, ty));
      const tr = new Mesh(tracker.geometry(mergeGeometries(parts, false)!), bark);
      for (const ge of parts) ge.dispose();
      tr.castShadow = true;
      g.add(tr);
      const leaf: BufferGeometry[] = [], lump = new SphereGeometry(1.6, 9, 6);
      for (const [dx, dy, dz, sc] of [[0, 6.4, 0, 1.2], [1.3, 6.0, 0.6, 0.9], [-1.2, 6.1, 0.5, 0.9], [0.4, 6.2, -1.3, 0.9], [-0.6, 5.9, 1.3, 0.85], [1.1, 5.8, -0.9, 0.8]] as const)
        leaf.push(lump.clone().scale(sc * 1.3, sc * 0.45, sc * 1.3).translate(tx + dx, LH + dy, ty + dz));
      const cr = new Mesh(tracker.geometry(mergeGeometries(leaf, false)!), mat({ color: 0x4f8f3a, roughness: 0.9, flatShading: true }));
      for (const ge of leaf) ge.dispose();
      lump.dispose();
      cr.castShadow = true;
      g.add(cr);
      const red = mat({ color: 0xd2432e, roughness: 0.8 }), dots: BufferGeometry[] = [], dot = new SphereGeometry(0.18, 5, 4);
      for (let k = 0; k < 18; k++) { const a = k * 2.4, r = 0.6 + (k % 5) * 0.45; dots.push(dot.clone().translate(tx + Math.cos(a) * r, LH + 6.3 + (k % 3) * 0.2, ty + Math.sin(a) * r)); }
      const dm = new Mesh(tracker.geometry(mergeGeometries(dots, false)!), red);
      for (const ge of dots) ge.dispose();
      dot.dispose();
      g.add(dm);
      solidCyl(tx, LH + 1.9, ty, 1.9, 0.3);
    }
    // The drainage grate along the planters' foot.
    const grateTex = canvasTex(tracker, 64, 64, (c) => { c.fillStyle = '#2b2d2f'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#8b9095'; for (let i = 0; i < 64; i += 8) c.fillRect(i, 0, 3, 64); });
    grateTex.wrapS = grateTex.wrapT = RepeatWrapping;
    grateTex.repeat.set(20, 1);
    const grateM = mat({ map: grateTex, roughness: 0.5, metalness: 0.5 });
    for (const [x0, x1, y] of [[P0, P1, PY1 + 0.3]] as const) { // along the shrub planter's front
      const grate = new Mesh(tracker.geometry(new PlaneGeometry(x1 - x0, 0.35).rotateX(-Math.PI / 2)), grateM);
      grate.position.set((x0 + x1) / 2, CL + 0.045, y);
      g.add(grate);
    }
  }

  // --- The west court (使用者 2026-12-04 sketch) ---
  // The long flower bed down the middle.
  const flowerTex = canvasTex(tracker, 128, 128, (c) => {
    c.fillStyle = '#3d7a34'; c.fillRect(0, 0, 128, 128);
    let s = 5;
    const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 260; i++) {
      c.fillStyle = ['#2f6a2a', '#4f9142', '#e9c93b', '#e2574c', '#f2f0ea', '#d86fa6'][Math.floor(r() * 6)]!;
      c.beginPath(); c.arc(r() * 128, r() * 128, 1.5 + r() * 2.5, 0, Math.PI * 2); c.fill();
    }
  });
  flowerTex.wrapS = flowerTex.wrapT = RepeatWrapping;
  flowerTex.repeat.set((WC.bed[1] - WC.bed[0]) / 2, (WC.bedHalf * 2) / 2);
  const [B0, B1] = WC.bed, BY0 = WC.axis - WC.bedHalf, BY1 = WC.axis + WC.bedHalf;
  box(curb, B0, B1, CL, CL + 0.4, BY0, BY0 + 0.2); box(curb, B0, B1, CL, CL + 0.4, BY1 - 0.2, BY1);
  box(curb, B0, B0 + 0.2, CL, CL + 0.4, BY0, BY1); box(curb, B1 - 0.2, B1, CL, CL + 0.4, BY0, BY1);
  box(hedge, B0 + 0.2, B1 - 0.2, CL, CL + 0.3, BY0 + 0.2, BY1 - 0.2);
  const bloom = new Mesh(tracker.geometry(new PlaneGeometry(B1 - B0 - 0.4, BY1 - BY0 - 0.4).rotateX(-Math.PI / 2)), mat({ map: flowerTex, roughness: 0.9 }));
  bloom.position.set((B0 + B1) / 2, CL + 0.36, WC.axis);
  // A second, higher tier down its middle, flowering shrubs in it (照片：兩層的長花台).
  {
    const IY0 = BY0 + 0.7, IY1 = BY1 - 0.7, T2 = CL + 0.8;
    box(curb, B0 + 0.8, B1 - 0.8, CL, T2, IY0, IY0 + 0.2); box(curb, B0 + 0.8, B1 - 0.8, CL, T2, IY1 - 0.2, IY1);
    box(curb, B0 + 0.8, B0 + 1.0, CL, T2, IY0, IY1); box(curb, B1 - 1.0, B1 - 0.8, CL, T2, IY0, IY1);
    const shrubs: BufferGeometry[] = [], bud = new SphereGeometry(0.45, 8, 6);
    for (let x = B0 + 1.4; x < B1 - 1.2; x += 0.8) shrubs.push(bud.clone().scale(1.1, 0.7, 1).translate(x, T2 + 0.1, WC.axis + (((x * 7) % 3) - 1) * 0.08));
    const shrubM = mat({ color: 0x8fae3e, roughness: 0.9, flatShading: true });
    const sm = new Mesh(tracker.geometry(mergeGeometries(shrubs, false)!), shrubM);
    for (const ge of shrubs) ge.dispose();
    bud.dispose();
    sm.castShadow = true;
    g.add(sm);
    const dots = new Mesh(tracker.geometry(new PlaneGeometry(B1 - B0 - 2.2, IY1 - IY0 - 0.4).rotateX(-Math.PI / 2)), mat({ map: flowerTex, roughness: 0.9, transparent: true, opacity: 0.9 }));
    dots.position.set((B0 + B1) / 2, T2 + 0.42, WC.axis);
    g.add(dots);
    solid((B0 + B1) / 2, CL + 0.4, WC.axis, (B1 - B0) / 2 - 0.8, 0.4, (IY1 - IY0) / 2);
  }
  g.add(bloom);
  solid((B0 + B1) / 2, CL + 0.2, WC.axis, (B1 - B0) / 2, 0.2, WC.bedHalf);
  // Coconut palms: a ringed grey trunk leaning a little, a crown of drooping fronds.
  const trunkTex = canvasTex(tracker, 32, 128, (c) => {
    c.fillStyle = '#8d8173'; c.fillRect(0, 0, 32, 128);
    c.fillStyle = '#6e6458';
    for (let y = 0; y < 128; y += 8) c.fillRect(0, y, 32, 2);
  });
  trunkTex.wrapS = trunkTex.wrapT = RepeatWrapping;
  trunkTex.repeat.set(1, 4);
  const trunkM = mat({ map: trunkTex, roughness: 0.9 });
  const frondM = mat({ color: 0x4e8a3a, roughness: 0.8, side: 2 });
  const trunks: BufferGeometry[] = [], fronds: BufferGeometry[] = [];
  WC.palms.forEach((x, i) => WC.palmY.forEach((y, j) => {
    const H = 7.2 + ((i * 3 + j * 5) % 4) * 0.45, lean = 0.06 * (((i + j) % 2) ? 1 : -1);
    // Each palm in a square granite planter of grass (照片 212427–212454).
    box(curb, x - 0.85, x + 0.85, CL, CL + 0.45, y - 0.85, y + 0.85);
    box(hedge, x - 0.72, x + 0.72, CL + 0.45, CL + 0.47, y - 0.72, y + 0.72);
    solid(x, CL + 0.225, y, 0.85, 0.225, 0.85);
    trunks.push(new CylinderGeometry(0.17, 0.24, H, 10).translate(0, H / 2, 0).rotateZ(lean).translate(x, CL + 0.45, y));
    const top = new Vector3(-Math.sin(lean) * H, Math.cos(lean) * H, 0);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + i;
      // A frond 3.2 m long, its tip drooping: two planes, the outer one bent down.
      const inner = new PlaneGeometry(1.6, 0.55).translate(0.8, 0, 0).rotateX(Math.PI / 2).rotateZ(0.25);
      const outer = new PlaneGeometry(1.7, 0.45).translate(0.85, 0, 0).rotateX(Math.PI / 2).rotateZ(-0.55).translate(1.55, 0.39, 0);
      for (const f of [inner, outer]) fronds.push(f.rotateY(a).translate(x + top.x, CL + 0.45 + top.y, y));
    }
    solidCyl(x, CL + 0.45 + H / 2, y, H / 2, 0.24);
  }));
  for (const [m, list] of [[trunkM, trunks], [frondM, fronds]] as const) {
    const mesh = new Mesh(tracker.geometry(mergeGeometries(list, false)!), m);
    for (const ge of list) ge.dispose();
    mesh.castShadow = true;
    g.add(mesh);
  }
  // The small tree in its round planter at the far end.
  {
    const { x, r } = WC.tree, y = WC.axis;
    // Two tiers (照片 212305：兩層的圓形草皮台): a low outer ring of grass round the raised middle.
    const outerR = r + 0.8, lowTop = 0.25;
    const ring = new Mesh(tracker.geometry(new CylinderGeometry(outerR, outerR, lowTop, 56, 1, true)), mat({ color: 0xcfcbc2, roughness: 0.85, side: 2 }));
    ring.position.set(x, CL + lowTop / 2, y);
    const ringTop = new Mesh(tracker.geometry(new CylinderGeometry(outerR - 0.15, outerR - 0.15, 0.02, 56)), hedge);
    ringTop.position.set(x, CL + lowTop, y);
    const lip = new Mesh(tracker.geometry(new CylinderGeometry(outerR, outerR, 0.03, 56)), mat({ color: 0xcfcbc2, roughness: 0.85 }));
    lip.position.set(x, CL + lowTop - 0.01, y);
    for (const m of [ring, lip, ringTop]) { m.receiveShadow = true; g.add(m); }
    solidCyl(x, CL + lowTop / 2, y, lowTop / 2, outerR);
    const rim = new Mesh(tracker.geometry(new CylinderGeometry(r, r, 0.45, 48, 1, true)), mat({ color: 0xe9e6df, roughness: 0.8, side: 2 }));
    rim.position.set(x, CL + 0.225, y);
    const capRing = new Mesh(tracker.geometry(new CylinderGeometry(r, r, 0.02, 48).scale(1, 1, 1)), mat({ color: 0x6f6b66, roughness: 0.95 }));
    capRing.position.set(x, CL + 0.4, y);
    const grassTop = new Mesh(tracker.geometry(new CylinderGeometry(r - 0.25, r - 0.25, 0.03, 48)), hedge);
    grassTop.position.set(x, CL + 0.42, y);
    const trunk = new Mesh(tracker.geometry(new CylinderGeometry(0.1, 0.14, 2.2, 8)), mat({ color: 0x5b4636, roughness: 0.9 }));
    trunk.position.set(x, CL + 0.4 + 1.1, y);
    // A small pine in tiers rather than a round crown (照片).
    const pineM = mat({ color: 0x3e6b34, roughness: 0.9, flatShading: true });
    const crown = new Mesh(tracker.geometry(mergeGeometries([0, 1, 2].map((k) => new ConeGeometry(1.5 - k * 0.38, 1.1, 9).translate(0, k * 0.75, 0)), false)!), pineM);
    crown.position.set(x, CL + 2.3, y);
    for (const m of [rim, capRing, grassTop, trunk, crown]) { m.castShadow = m.receiveShadow = true; g.add(m); }
    solidCyl(x, CL + 0.3, y, 0.3, r);
  }

  // --- The 管理學院 sign on the passage's beam, facing the court (east = plan −X). ---
  const signTex = canvasTex(tracker, 512, 96, (c) => {
    c.fillStyle = '#c9c6bf';
    c.fillRect(0, 0, 512, 96);
    c.fillStyle = '#2e2b28';
    c.textAlign = 'center';
    c.font = 'bold 44px "PingFang TC","Noto Sans TC",serif';
    c.fillText('管 理 學 院', 256, 50);
    c.font = '18px sans-serif';
    c.fillText('College of Management', 256, 80);
  });
  const sign = new Mesh(tracker.geometry(new PlaneGeometry(5.2, 0.98)), mat({ map: signTex, roughness: 0.8 }));
  // Out in front of the clad piers and up on the beam over them, on a shallow box (使用者 2026-12-05: 招牌穿模).
  const SIGN_X = 34.5 - 0.41 - 0.07;
  sign.position.set(SIGN_X - 0.005, 3.8, SCULPT.y);
  sign.rotation.y = -Math.PI / 2;
  g.add(sign);
  box(curb, SIGN_X, 34.5, 3.29, 4.31, SCULPT.y - 2.65, SCULPT.y + 2.65);

  // --- Glass doors (使用者 2026-12-05): a full-height aluminium-framed glass screen with a pair of glass leaves
  // in its middle; E by them opens or closes both. One across the 中央穿廊 at the south end of the open stretch,
  // swinging into it; one across the mouth of the south corridor (the one past the restrooms) where it leaves
  // the 穿廊, swinging out into the 穿廊. Each is drawn along local u at v = 0 and placed by its own transform:
  // axis 'x' runs it along plan X at Y = at, axis 'y' along plan Y at X = at (local v then points to −X). ---
  const glassM = mat({ color: 0xcfe6ee, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.28, depthWrite: false, side: 2 });
  const alu = mat({ color: 0x9aa3a8, roughness: 0.35, metalness: 0.8 });
  const DH = 2.4, TOPY = 3.27;
  const doors: { pivots: { p: Group; sign: number; base: number }[]; colliders: RAPIER.Collider[]; open: boolean; t: number; it: Interactable }[] = [];
  const glassDoor = (id: string, axis: 'x' | 'y', at: number, u0: number, u1: number, LEAF: number, toOpen: 1 | -1): void => {
    const toPlan = (u: number, v: number): [number, number] => (axis === 'x' ? [u, at + v] : [at - v, u]);
    const dbox = (m: Material, a0: number, a1: number, y0: number, y1: number, v0: number, v1: number): void => {
      const geo = new BoxGeometry(a1 - a0, y1 - y0, v1 - v0).translate((a0 + a1) / 2, (y0 + y1) / 2, (v0 + v1) / 2);
      if (axis === 'x') geo.translate(0, 0, at); else geo.rotateY(-Math.PI / 2).translate(at, 0, 0);
      put(m, geo);
    };
    const dsolid = (u: number, y: number, hu: number, hh: number, hv: number): void => {
      const [x, z] = toPlan(u, 0);
      if (axis === 'x') solid(x, y, z, hu, hh, hv); else solid(x, y, z, hv, hh, hu);
    };
    const MIDU = (u0 + u1) / 2, L0 = MIDU - LEAF, L1 = MIDU + LEAF;
    // Fixed panes either side, the transom over the leaves, the frame.
    for (const [a0, a1] of [[u0, L0], [L1, u1]] as const) {
      dbox(glassM, a0, a1, 0.05, TOPY, -0.012, 0.012);
      dsolid((a0 + a1) / 2, TOPY / 2, (a1 - a0) / 2, TOPY / 2, 0.06);
      for (const a of [a0 + 0.04, a1 - 0.04]) dbox(alu, a - 0.04, a + 0.04, 0, TOPY, -0.05, 0.05);
      if (a1 - a0 > 0.6) dbox(alu, (a0 + a1) / 2 - 0.04, (a0 + a1) / 2 + 0.04, 0, TOPY, -0.05, 0.05);
    }
    dbox(glassM, L0, L1, DH + 0.06, TOPY, -0.012, 0.012);
    dbox(alu, u0, u1, DH, DH + 0.08, -0.05, 0.05); // transom bar
    dbox(alu, u0, u1, TOPY - 0.06, TOPY, -0.05, 0.05);
    dbox(alu, u0, u1, 0, 0.05, -0.05, 0.05);
    // The two leaves, hinged at the outer edges of the doorway, in a frame group placed like the boxes above.
    const frame = new Group();
    if (axis === 'x') frame.position.set(0, 0, at); else { frame.position.set(at, 0, 0); frame.rotation.y = -Math.PI / 2; }
    g.add(frame);
    const leafGeo = tracker.geometry(new BoxGeometry(LEAF - 0.02, DH - 0.04, 0.024).translate((LEAF - 0.02) / 2, (DH - 0.04) / 2 + 0.02, 0));
    const edgeGeo = tracker.geometry(new BoxGeometry(LEAF - 0.02, 0.06, 0.05).translate((LEAF - 0.02) / 2, 0.05, 0));
    const stileGeo = tracker.geometry(new BoxGeometry(0.05, DH - 0.04, 0.05).translate(0.025, (DH - 0.04) / 2 + 0.02, 0));
    const pullGeo = tracker.geometry(new BoxGeometry(0.03, 0.9, 0.16).translate(LEAF - 0.14, 1.05, 0));
    const pivots: { p: Group; sign: number; base: number }[] = [];
    for (const side of [-1, 1] as const) {
      const p = keepSeparate(new Group());
      p.position.set(side < 0 ? L0 : L1, 0, 0);
      p.rotation.y = side < 0 ? 0 : Math.PI; // local +x runs from the hinge towards the middle
      const leaf = new Mesh(leafGeo, glassM);
      const stile = new Mesh(stileGeo, alu), rail = new Mesh(edgeGeo, alu), pull = new Mesh(pullGeo, alu);
      const stile2 = new Mesh(stileGeo, alu);
      stile2.position.x = LEAF - 0.07;
      p.add(leaf, stile, stile2, rail, pull);
      frame.add(p);
      pivots.push({ p, sign: side * toOpen, base: p.rotation.y }); // the leaves swing towards v = toOpen
    }
    const n = colliders.length;
    dsolid(MIDU, DH / 2, LEAF, DH / 2, 0.06);
    const leafColliders = colliders.slice(n);
    for (const c of leafColliders) markNavPassable(c);
    const [px, pz] = toPlan(MIDU, 0);
    const [ix, iz] = ma.planToWorld(px, pz);
    const it: Interactable = { id, prompt: '按 E 開門', x: ix, y: 0, z: iz, radius: 2.2 };
    ma.interactables.push(it);
    doors.push({ pivots, colliders: leafColliders, open: false, t: 0, it });
  };
  // South: across the 穿廊, opening north (+Y = +v) into the open stretch.
  glassDoor('mgmt-glass:1', 'x', PY0 - 0.15, PX0, PX1, 0.95, 1);
  // The whole opening on the 穿廊's east side where the stair-B lobby and the south corridor both leave it (plan
  // X 34.5, Y 53–58.75 before MA_NORTH_SHIFT), sealed wall to wall (使用者: 全封門), opening out into the 穿廊 (+X = −v).
  glassDoor('mgmt-glass:0', 'y', PX0 - 0.05, 53 + MA_NORTH_SHIFT, 58.75 + MA_NORTH_SHIFT, 0.9, -1);
  let raf = 0, last = 0;
  const animate = (now: number): void => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    let moving = false;
    for (const d of doors) {
      const target = d.open ? 1 : 0;
      if (d.t !== target) {
        d.t = Math.max(0, Math.min(1, d.t + (target > d.t ? 1 : -1) * dt * 1.6));
        moving = moving || d.t !== target;
      }
      const e = d.t * d.t * (3 - 2 * d.t);
      for (const { p, sign, base } of d.pivots) p.rotation.y = base + sign * e * (Math.PI / 2);
      for (const c of d.colliders) c.setEnabled(d.t < 0.05);
    }
    raf = moving ? requestAnimationFrame(animate) : 0;
  };

  // --- 室外腳踏車停車場（使用者 2026-12-10 截圖紅框）：穿堂步道以東、南牆到人行道之間（plan x 7.2–21，y −0.1 到 −5.35）。
  // 兩排車架，每一格是兩個直立的半圓鐵圈把前輪夾住；北排車頭朝館，南排車頭朝路、車架貼停車場南緣（使用者 2026-12-10 截圖紅框）。
  // 車本身是 bikeSystem 的可騎腳踏車（mgmtBikeSlots），這裡只蓋鋪面和車架。
  {
    box(mat({ color: 0xb9b8b1, roughness: 0.9 }), 7.2, 21, 0, BIKE_PAD_TOP, -5.35, -0.1);
    const steel = mat({ color: 0x9aa0a6, metalness: 0.7, roughness: 0.35 });
    BIKE_ROWS.forEach(([z]) => { // z = the hoops, where the front wheel sits
      for (let i = 0; i < BIKE_SLOTS_PER_ROW; i++) {
        const x = bikeSlotX(i);
        for (const side of [-0.07, 0.07]) put(steel, new TorusGeometry(0.3, 0.022, 6, 20, Math.PI).rotateY(Math.PI / 2).translate(x + side, BIKE_PAD_TOP, z));
      }
      for (const dz of [-0.3, 0.3]) box(steel, 7.55, 20.65, 0.04, 0.07, z + dz - 0.02, z + dz + 0.02); // ground rails
    });
  }

  // --- 小木屋（使用者截圖藍框＋照片）：淺木色直條木板，單斜屋頂靠牆高、往路低，門在朝路那面；有碰撞，進不去。
  {
    const { x0, x1, yn, ys, hn, hs } = CABIN;
    const slat = mat({ color: 0xa88a66, roughness: 0.85 });
    const dark = mat({ color: 0x4b3a2a, roughness: 0.9 });
    const h = (y: number): number => hs + ((y - ys) / (yn - ys)) * (hn - hs);
    box(dark, x0 + 0.04, x1 - 0.04, 0, hs - 0.02, ys + 0.04, yn); // backing behind the slats
    const S = 0.1, GAP = 0.025;
    for (let x = x0; x + S <= x1 + 1e-6; x += S + GAP) box(slat, x, x + S, 0, hs, ys - 0.03, ys + 0.01); // front (south) face
    for (const [xa, xb] of [[x0 - 0.03, x0], [x1, x1 + 0.03]]) for (let y = ys - 0.03; y + S <= yn + 1e-6; y += S + GAP) box(slat, xa!, xb!, 0, h(y + S / 2), y, y + S); // side faces
    // Door: a framed slatted leaf, a little darker, with a handle.
    const dx0 = x0 + 0.9, dx1 = dx0 + 0.85;
    box(dark, dx0 - 0.05, dx1 + 0.05, 0, 2.0, ys - 0.06, ys - 0.03);
    box(mat({ color: 0x8f7354, roughness: 0.85 }), dx0, dx1, 0.02, 1.95, ys - 0.08, ys - 0.06);
    box(mat({ color: 0x9aa0a6, metalness: 0.7, roughness: 0.35 }), dx1 - 0.14, dx1 - 0.06, 0.95, 1.05, ys - 0.12, ys - 0.08);
    // Mono-pitch roof sheet with a small overhang.
    const run = yn - ys + 0.3, rise = hn - hs, len = Math.hypot(run, rise);
    put(mat({ color: 0x6e6a63, metalness: 0.3, roughness: 0.6 }), new BoxGeometry(x1 - x0 + 0.3, 0.05, len).rotateX(-Math.atan2(rise, run)).translate((x0 + x1) / 2, (hn + hs) / 2 + 0.03, (yn + ys) / 2 - 0.15));
    solid((x0 + x1) / 2, hn / 2, (yn + ys) / 2, (x1 - x0) / 2, hn / 2, (yn - ys) / 2);
    // 藍色塑膠椅：小木屋西邊、面向路。
    const blue = mat({ color: 0x3f8fc4, roughness: 0.5 });
    const cx = x1 + 0.6, cy = ys + 0.5;
    box(blue, cx - 0.22, cx + 0.22, 0.42, 0.46, cy - 0.21, cy + 0.21);
    box(blue, cx - 0.22, cx + 0.22, 0.46, 0.85, cy + 0.17, cy + 0.21);
    for (const lx of [-0.19, 0.19]) for (const ly of [-0.18, 0.18]) box(blue, cx + lx - 0.02, cx + lx + 0.02, 0, 0.42, cy + ly - 0.02, cy + ly + 0.02);
    solid(cx, 0.4, cy, 0.22, 0.4, 0.21);
  }

  for (const [m, geos] of parts) {
    const mesh = new Mesh(tracker.geometry(mergeGeometries(geos, false)!), m);
    for (const ge of geos) ge.dispose();
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
  scene.add(g);
  mergeStatic(g, tracker);
  return {
    toggle(id) {
      const d = doors.find((x) => x.it.id === id);
      if (!d) return false;
      d.open = !d.open;
      d.it.prompt = d.open ? '按 E 關門' : '按 E 開門';
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(animate); }
      return true;
    },
    dispose() {
      if (raf) cancelAnimationFrame(raf);
      for (const d of doors) { const k = ma.interactables.indexOf(d.it); if (k >= 0) ma.interactables.splice(k, 1); }
      scene.remove(g);
      for (const c of colliders) physics.removeCollider(c, false);
    },
  };
}

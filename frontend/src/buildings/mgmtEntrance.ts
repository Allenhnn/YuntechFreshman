import { keepSeparate, mergeStatic } from '../core/staticMerge';
import { markNavPassable } from '../game/navGrid';
import { COURT_LOW, LOW_N, YARD } from './mgmtCourtyard';
import { buildForecourt } from './mgmtForecourt';
import {
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  CapsuleGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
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
import { darkTileCanvas } from './interiorMaterials';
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
const YS = 25.1, YN = 45.4 + MA_NORTH_SHIFT; // the south and north blocks' faces by the passage (the south one steps; see below)
/** Middle of the passage between the two blocks: the sign, the sculpture, the screen and the west court's planting line up on it
 * (使用者 2026-12-17：北翼移開後要重新置中). ma.json's 1F open bays are spaced from it too. */
const MID = (YS + YN) / 2;
const SCULPT = { x: 12.3, y: MID }; // out in the forecourt toward the road (使用者 2026-12-22 截圖紅圈；原本 x 26.5)

/** Department banners, in pairs on each lamp post: [label, colour]. */
const BANNERS: readonly [string, string][] = [ // road end first, south then north; colours run top to bottom (街景 2024-06)
  ['國際管理學士學位學程', '#1c4f9c,#3aa7d6'], ['資訊管理系所博士班', '#1c4f9c,#3aa7d6'],
  ['管理學院', '#0f8a4a,#b4d63a'], ['國際人工智慧管理研究所', '#0f8a4a,#b4d63a'],
  ['工商管理學士學位學程', '#7b2a94,#a45cc0'], ['財務金融系所博士班', '#7b2a94,#a45cc0'],
  ['工業工程與管理系所博士班', '#b01f6b,#4a2391'], ['高階管理碩士學位學程', '#b01f6b,#4a2391'],
  ['會計系所', '#d8402a,#f08a2c'], ['企業管理系', '#d8402a,#f08a2c'],
  ['企業管理系所博士班', '#e0501f,#f5a02e'], ['創業管理碩士學位學程', '#e0501f,#f5a02e'],
];

/**
 * The west court (使用者 2026-12-04 sketch, the second, tighter one; its steps along the wings removed for now): a long
 * flower bed down the middle flanked by two rows of coconut palms, and a small tree in a round planter at its far end.
 */
const WC = { axis: MID, bed: [48, 64] as const, bedHalf: 1.4, palms: [50.5, 54.5, 58.5, 62.5], palmY: [MID - 3.1, MID + 3.1], tree: { x: 69.4, r: 3.2 } }; // the Christmas tree's planter: bigger, a little west, clear of the bed and palms (使用者 2026-12-19 圖八)

/** No campus trees in the entrance courts (world ring, for the tree scatter). */
export function entranceTreeFree(src: Pick<BuildingSource, 'transform'>): Ring {
  const xf = createPlanTransform(src);
  // The arm to x −20.6: the forecourt is open right to the kerb (使用者 2026-12-23：大門口被草叢擋住).
  return [[0, 19], [80.5, 19], [80.5, 73 + MA_NORTH_SHIFT], [0, 73 + MA_NORTH_SHIFT], [0, 54.2], [-20.6, 54.2], [-20.6, 23.6], [0, 23.6]].flatMap(([x, y]) => xf.toWorld(x!, y!));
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
/** The blue chair beside it (plan x, y and the top of its seat). */
export const BLUE_CHAIR = { x: CABIN.x1 + 0.6, y: CABIN.ys + 0.5, top: 0.46 } as const;

/** bikeSystem 的車：前輪軸在車身中心前 0.46 m。 */
const AXLE_TO_CENTRE = 0.46;

/** The automatic door in front of stair B: its gap in the black glass wall (plan x PX0 − 0.05), from the corner pier north. */
export const STAIR_DOOR = { x: 34.45, y0: 53.1, y1: 55.0 } as const;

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
  // The entrance forecourt's own pavers, beds and facades are in mgmtForecourt.ts (使用者 2026-12-22 提案圖).

  /** Plan X of the second ring's west edge (79.4, 72.6) → (79.8, 46.2 + shift) at plan Y. */
  const wellEdgeX = (y: number): number => 79.4 + ((79.8 - 79.4) * (72.6 - y)) / (72.6 - (46.2 + MA_NORTH_SHIFT));
  // The west court is paved the same way (使用者 2026-12-05): from the passage's west face out to plan X 80, between
  // the north block's face and the south block's stepped faces; and the lawn past the north block's west end, under
  // the 管院中庭 walk, up to the brick plaza (管理二館's plan y −14 to −30, x −9 to the court).
  // The west court is the statue court (使用者照片 2026-12-17): sunk to COURT_LOW, out to 管二's plan y −1 and south to
  // the sky bridge (mgmtCourtyard courtOutline); the strip under 雲鄉's bridge north of plan Y 51.4 stays up.
  const northY = (x: number): number => 48 + MA_NORTH_SHIFT - ((x - 41) * 1.8) / 39;
  for (const [ring, lvl] of [
    [[[41, 52.8], [62.32, 52.8], [62.32, 51.4], [72.2, 51.4], // out to the white tiles: a sliver of brick showed by the ring's foot (使用者 2026-12-19 圖一藍框)
      [72.2, 51.35], [80, 51.35], [80, 14], [64.5, 14], [64.5, 18], [61.5, 18], [61.5, 21], [54.5, 21], [54.5, 24.5], [41, 24.5]], COURT_LOW],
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
    // Under the sky bridge the way itself is down at the court's level now (使用者 2026-12-19), out to the lawn's bank;
    // the strips under the two buildings' planters and the walkway by 管二's door stay up.
    [[[80.05, 14], [80.05, 11.8], [81.4, 11.8], [81.4, 0.6], [92.75, 0.6], [92.7, 14]], COURT_LOW],
    [[[80.05, 11.8], [81.4, 11.8], [81.4, -2.79], [80.05, -2.8]], 0],
    // 管一's covered walkway in front of its east doors, to the head of the flight (使用者 2026-12-19 圖六: grass showed
    // through in a strip at the flight's top).
    [[[72.15, 14], [72.15, 11], [80.05, 11], [80.05, 14]], 0],
    [[[92.7, 14], [92.74, 15.2], [98, 15.2], [98, 11.6], [94.7, 11.5], [94.8, 8.2], [94.3, 8.2], [94.4, -2.6], [92.75, -2.62]], 0],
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
  // Under the north block's arcade by 雲鄉's bridge, the grass the arcade's own floor leaves between the flight's strip,
  // the ramp's edge and the curved end wall: grey square tiles like that floor (使用者 2026-12-19 圖三：草皮改為灰色格子磁磚).
  // Just below the floor (0.08), so where the floor reaches it stays hidden. Outside the building.
  {
    // The very texture of the arcade's own floor (interiorMaterials darkTile, 60 cm), lined up on the same 0.6 m grid
    // (使用者 2026-12-19 圖一：紅框換成黑框那種地板).
    const t = tracker.texture(new CanvasTexture(darkTileCanvas()));
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(1 / 0.6, 1 / 0.6);
    const ring: [number, number][] = [[LOW_N.x0 + 0.33, 52.55], [58.8, 52.55], [58.8, 52.8], [52, 52.8], [52, 56.8], [57.6, 56.8], [59, 57.6], [60, 58.3], [61, 59.0], [LOW_N.x0 + 0.33, 59.9]];
    const geo = new ShapeGeometry(new Shape(ring.map(([x, y]) => new Vector2(x, -y)))).rotateX(-Math.PI / 2);
    const m = new Mesh(tracker.geometry(geo), mat({ map: t, roughness: 0.28 }));
    m.position.y = 0.06;
    m.receiveShadow = true;
    g.add(m);
  }

  // --- North of the court: from 管一's door at the north block's west end an accessible ramp runs down west
  // under the bridge into the low walk (使用者 2026-12-18 圖五: 把無障礙坡道搬來這裡，取代原本的樓梯), ending at the third column (2026-12-19 圖三); north of the bridge
  // the low ground runs out to the lawn, which banks up to it. ---
  {
    const stone = mat({ color: 0xbdbab3, roughness: 0.85 }), railM = mat({ color: 0xa7abae, roughness: 0.35, metalness: 0.7 });
    const X0 = LOW_N.x0, XE = 72.4, RY0 = 52.95, RY1 = 56.2; // as wide as the walk it comes off (使用者 2026-12-18 圖三紅線)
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
    // A thin facing in the platform's stone against 管二's wall (not part of the building), over the dark plinth that
    // showed between the platform and the plaza level (使用者 2026-12-19).
    box(stone, x1 - 0.06, x1 + 0.04, DH - 0.01, 0.05, y0, YM + (BN - 1) * BT);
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

  // --- The forecourt: beds, planters, sculpture, wall faces. ---
  const curb = mat({ color: 0xb9b6ae, roughness: 0.9 });
  const hedge = mat({ color: 0x3f7a35, roughness: 0.95 });
  buildForecourt({ g, tracker, mat, canvasTex: (w, h, paint) => canvasTex(tracker, w, h, paint), box, solid, solidCyl, curb, hedge, mid: MID, ys: YS, yn: YN, fx: 26.5, sculpt: SCULPT });

  // --- Lamp posts with banners. ---
  const pole = mat({ color: 0x2a2d31, roughness: 0.5, metalness: 0.6 });
  const globe = mat({ color: 0xf6e3a6, emissive: 0xffd77a, emissiveIntensity: 0.55, roughness: 0.4 });
  const poleGeo = tracker.geometry(new CylinderGeometry(0.07, 0.1, 6.2, 10));
  const armGeo = tracker.geometry(new BoxGeometry(1.0, 0.06, 0.06));
  const globeGeo = tracker.geometry(new SphereGeometry(0.3, 16, 12));
  const bannerGeo = tracker.geometry(new PlaneGeometry(0.75, 2.9));
  let bi = 0;
  const bannerMat = (label: string, color: string): MeshStandardMaterial => {
    const t = canvasTex(tracker, 64, 256, (c) => {
      const [c0, c1] = color.split(',') as [string, string];
      const gr = c.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0.35, c0); gr.addColorStop(1, c1);
      c.fillStyle = gr;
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
      b.position.set(x + s * 0.44, 3.75, y + face * 0.08);
      if (face < 0) b.rotation.y = Math.PI;
      b.castShadow = true;
      g.add(b);
    }
    solidCyl(x, 3.1, y, 3.1, 0.12);
  };
  for (const x of [7, 13.5, 20]) { // in the beds' hedges, three a side (提案圖)
    lamp(x, 26.1, 1);
    lamp(x, 51.7, -1);
  }

  // --- Inside the 中央穿廊 (街景 2024-07, 門口正面 / 門口背面): white tiles in a red-brown grid, a ceiling of
  // white slats running through, the piers clad in brown mosaic with dark bands, and in the middle a planter
  // wall carrying a lattice screen between two red banners, the college emblem on its east face. ---
  const PX0 = 34.5, PX1 = 41, PY0 = 24.5, PY1 = 47.7 + MA_NORTH_SHIFT; // the open stretch of the passage
  // The tiles, counted off the photos (街景 2024-07＋使用者 2026-12-22 夜間照片：地板磁磚再確認): 25 cm pale tiles in squares of
  // 8 × 8 with a red-brown block of four in the middle, between bands two rows of 12.5 cm red-brown tiles wide. Across the
  // passage: 3 plain tiles, a band, a square, a double band with an expansion joint down it, and the same again (6.5 m).
  // Laid over the building's own grey floor (0.08), which hid them whenever the interior was drawn.
  const FLOOR = 0.095, TILE = 0.25, BAY = 9 * TILE; // a square and its band
  const PXM = 320; // canvas pixels per metre
  type Lay = (x: number, y: number, w: number, h: number, kind: 'pale' | 'red' | 'band') => void; // metres on the canvas
  const tileTex = (w: number, h: number, seed: number, paint: (lay: Lay, c: CanvasRenderingContext2D) => void): CanvasTexture => {
    const t = canvasTex(tracker, w * PXM, h * PXM, (c) => {
      let sd = seed;
      const rnd = (): number => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      c.fillStyle = '#7d706a'; c.fillRect(0, 0, w * PXM, h * PXM); // joints
      paint((x, y, tw, th, kind) => {
        const [hue, sat, light] = kind === 'pale' ? [16, 10, 69] : kind === 'red' ? [12, 31, 36] : [11, 34, 33];
        c.fillStyle = `hsl(${hue},${sat}%,${light! + (rnd() - 0.5) * 5}%)`;
        c.fillRect(x * PXM + 1.3, y * PXM + 1.3, tw * PXM - 2.6, th * PXM - 2.6);
      }, c);
    });
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 8;
    t.repeat.set(1 / w, 1 / h); // ShapeGeometry's UVs are its coordinates in metres (x, −y)
    return t;
  };
  const HT = TILE / 2;
  // One 2.25 m row of squares: half a band at top and bottom; `cols` are the stretches across it from x 0.
  const gridRow = (lay: Lay, cols: readonly (readonly ['plain' | 'square' | 'band', number])[]): void => {
    let x = 0;
    for (const [kind, w] of cols) {
      if (kind === 'band') {
        for (let a = 0; a < w - 1e-6; a += HT) for (let y = 0; y < BAY - 1e-6; y += HT) lay(x + a, y, HT, HT, 'band');
      } else for (let i = 0; i < Math.round(w / TILE); i++) {
        for (const y of [0, BAY - HT]) for (const a of [0, HT]) lay(x + i * TILE + a, y, HT, HT, 'band');
        for (let r = 0; r < 8; r++) lay(x + i * TILE, HT + r * TILE, TILE, TILE, kind === 'square' && (i === 3 || i === 4) && (r === 3 || r === 4) ? 'red' : 'pale');
      }
      x += w;
    }
  };
  const passTex = tileTex(PX1 - PX0, BAY, 5, (lay, c) => {
    gridRow(lay, [['plain', 0.75], ['band', 0.25], ['square', 2], ['band', 0.5], ['square', 2], ['band', 0.25], ['plain', 0.75]]);
    c.fillStyle = '#3b302b'; c.fillRect(3.25 * PXM - 3, 0, 6, BAY * PXM); // the expansion joint
  });
  passTex.offset.set(-PX0 / (PX1 - PX0), (MID + BAY / 2) / BAY); // one row of squares centred on the entrance
  const foreTex = tileTex(BAY, BAY, 7, (lay) => gridRow(lay, [['square', 2], ['band', 0.25]])); // out under the 3F rooms, a band along the piers
  foreTex.offset.set(-PX0 / BAY, (MID + BAY / 2) / BAY);
  const FX = 26.5; // the 3F rooms' front edge
  // On north (使用者 2026-12-22 紅線：這個範圍的地板樣式一樣): the passage right through to its north doors, and the arcade in
  // front of MA101 out to its west end, along the block's curved wall (centre 55, 56 + shift, R 8; the room's own floor is inside it).
  const AEND = LOW_N.x0 + 0.33, CV = { x: 55, y: 56 + MA_NORTH_SHIFT, r: 8.03 };
  const curve = Array.from({ length: 17 }, (_, i): [number, number] => {
    const th = Math.asin(6.9 / CV.r) * (1 - i / 16);
    return [CV.x + CV.r * Math.sin(th), CV.y - CV.r * Math.cos(th)];
  });
  const tiled = (ring: [number, number][], map: CanvasTexture): Mesh => {
    const m = new Mesh(tracker.geometry(new ShapeGeometry(new Shape(ring.map(([x, y]) => new Vector2(x, -y)))).rotateX(-Math.PI / 2)),
      mat({ map, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    m.position.y = FLOOR;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  // The arcade (街景 2024-07): the same squares, but bands only across it, the first at the passage corner; the block of four
  // is midway between the wall and the open side.
  const AW = 2.5; // 52.8 to the wall at 55.3: ten tiles
  const arcadeTex = tileTex(BAY, AW, 9, (lay) => {
    for (let y = 0; y < AW - 1e-6; y += HT) for (const x of [0, HT]) lay(x, y, HT, HT, 'band');
    for (let r = 0; r < 10; r++) for (let i = 0; i < 8; i++) lay(TILE + i * TILE, r * TILE, TILE, TILE, (i === 3 || i === 4) && (r === 4 || r === 5) ? 'red' : 'pale');
  });
  arcadeTex.offset.set(-PX1 / BAY, 52.8 / AW); // v 0 (= the canvas's top row, wrapped) at the open side
  const AX = PX1 - 3 * TILE; // the three plain tiles beside the passage's outer band run on with the arcade's
  // The tiles stop at TEND, by the head of the steps (使用者 2026-12-22 紅線：磁磚只到紅線右半邊); on to the ramp it is plain grey
  // washed stone, as in the photo.
  const TEND = 58.75, cut: [number, number] = [TEND, CV.y - Math.sqrt(CV.r ** 2 - (TEND - CV.x) ** 2)];
  tiled([[AX, 52.8], [TEND, 52.8], cut, ...curve.filter(([x]) => x < TEND), [PX1, 55.3], [AX, 55.3]], arcadeTex);
  const washTex = canvasTex(tracker, 512, 512, (c) => {
    let k = 17;
    const r = (): number => ((k = (k * 16807) % 2147483647) / 2147483647);
    c.fillStyle = '#a9aaa8'; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) { const v = 130 + r() * 75; c.fillStyle = `rgb(${v},${v + 1},${v + 2})`; c.fillRect(r() * 512, r() * 512, 1 + r() * 2.5, 1 + r() * 2.5); }
  });
  washTex.wrapS = washTex.wrapT = RepeatWrapping;
  washTex.anisotropy = 8;
  washTex.repeat.set(0.5, 0.5);
  tiled([[TEND, 52.8], [58.8, 52.8], [58.8, 52.55], [AEND, 52.55], [AEND, 59.9], ...curve.filter(([x]) => x > TEND), cut], washTex);
  // Odd red tiles along the open side, bay by bay from the passage corner (tile numbers from that end), as in the photo.
  const oddM = mat({ color: 0x8d5a4c, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  [[0, 1, 2, 7], [3, 4, 6, 7], [1, 3, 4], [5], [2, 3, 5, 6]].forEach((bay, k) => {
    for (const t of bay) {
      const m = new Mesh(tracker.geometry(new PlaneGeometry(TILE - 0.008, TILE - 0.008).rotateX(-Math.PI / 2).translate(PX1 + k * BAY + TILE * (t + 1.5), FLOOR + 0.002, 52.8 + TILE / 2)), oddM);
      m.receiveShadow = true;
      g.add(m);
    }
  });
  tiled([[PX1, 19.06], [PX1, 52.8], [AX, 52.8], [AX, 55.3], [PX1, 55.3], [PX1, 73.74], [PX0, 73.74], [PX0, 19.06]], passTex);
  tiled([[PX0, YS], [PX0, YN], [FX, YN], [FX, YS]], foreTex);
  const tileEdge = mat({ color: 0x743d32, roughness: 0.7 });
  box(tileEdge, FX - 0.12, FX + 0.01, 0, FLOOR, YS, YN); // its edge against the forecourt's pavers
  for (const [y0, y1] of [[24.5, 28.05], [48.5, 52.8]] as const) box(tileEdge, PX1 - 0.08, PX1 + 0.012, 0, FLOOR - 0.002, y0, y1); // and on the ramp's and the north landing's side, where grass showed under it
  const greyEdge = mat({ color: 0xc4c3bd, roughness: 0.9 }); // the arcade's tiles meet the grey paving with no red edge (街景)
  box(greyEdge, PX1, 58.8, 0, FLOOR - 0.002, 52.788, 52.88); // along the arcade, against the strip at the flight's head
  box(greyEdge, 58.8, AEND, 0, FLOOR - 0.002, 52.538, 52.63);
  box(greyEdge, 58.788, 58.88, 0, FLOOR - 0.002, 52.538, 52.81);
  box(greyEdge, AEND - 0.08, AEND + 0.012, 0, FLOOR - 0.002, 52.538, 59.9); // its west end, at the ramp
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
  // Fascia along both open sides between the slat ceiling (3.27 m) and the 2F bridge's floor (3.6 m): the slot between
  // them showed the sky from beside the passage (使用者 2026-12-21：上方空橋的地方破圖).
  const fasciaM = mat({ color: 0xc9c7c1, roughness: 0.8 });
  for (const x of [PX0, PX1]) box(fasciaM, x - 0.14, x + 0.14, 3.2, 3.62, PY0 - 0.1, PY1);
  // --- MA101 前騎樓的牆（街景 2024-07，使用者 2026-12-22：同一個視角幫我修）: fair-faced concrete with a low plinth, two long
  // black-framed windows of hexagon lattice with a poster in the 2nd and 4th panes, a dark double door (ma.json leaf
  // 'dark'), fire extinguishers at the passage corner; the same white slats overhead. The wall's face is y 55.2.
  {
    const F = 55.1, W0 = 40.89, W1 = 55, TOP = 3.3, DOOR0 = 52.1, DOOR1 = 53.9, SILL = 0.95, HEAD = 2.3;
    const concTex = canvasTex(tracker, 512, 512, (c) => { // 3.6 × 3.6 m: formwork joints and tie holes
      c.fillStyle = '#857f75';
      c.fillRect(0, 0, 512, 512);
      let k = 23;
      const r = (): number => ((k = (k * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 260; i++) { // cloudy patches
        c.fillStyle = r() < 0.5 ? 'rgba(255,250,240,0.02)' : 'rgba(50,45,40,0.02)';
        c.beginPath(); c.ellipse(r() * 512, r() * 512, 15 + r() * 60, 8 + r() * 30, r() * 3, 0, Math.PI * 2); c.fill();
      }
      c.fillStyle = 'rgba(70,64,56,0.35)';
      for (const v of [0, 256]) { c.fillRect(v, 0, 1.5, 512); c.fillRect(0, v, 512, 1.5); }
      c.fillStyle = 'rgba(60,54,48,0.7)';
      for (let y = 43; y < 512; y += 85.3) for (let x = 43; x < 512; x += 85.3) { c.beginPath(); c.arc(x, y, 2, 0, Math.PI * 2); c.fill(); }
    });
    concTex.wrapS = concTex.wrapT = RepeatWrapping;
    concTex.anisotropy = 8;
    const conc = mat({ map: concTex, roughness: 0.85 });
    const slab = (x0: number, x1: number, y0: number, y1: number, z0 = F, z1 = 55.21): void => { // UVs in metres, so the joints run on
      const geo = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal'), uv = geo.getAttribute('uv');
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (Math.abs(nor.getX(i)) > 0.5 ? pos.getZ(i) : pos.getX(i)) / 3.6, pos.getY(i) / 3.6);
      put(conc, geo);
    };
    const frame = mat({ color: 0x1d1d1f, roughness: 0.55 }), dark = mat({ color: 0x3f4448, roughness: 0.35 });
    const PW = 0.78, PH = HEAD - SILL;
    const hexTex = canvasTex(tracker, 256, 448, (c) => { // black plate, hexagons punched out, half ones at the edges
      c.fillStyle = '#1d1d1f';
      c.fillRect(0, 0, 256, 448);
      c.globalCompositeOperation = 'destination-out';
      const R = 44, DX = 80, DY = 88;
      for (let i = -1; i < 5; i++) for (let j = -1; j < 7; j++) {
        const cx = 8 + i * DX, cy = 6 + j * DY + (i & 1 ? DY / 2 : 0);
        c.beginPath();
        for (let v = 0; v < 6; v++) c.lineTo(cx + R * Math.cos((v * Math.PI) / 3), cy + R * Math.sin((v * Math.PI) / 3));
        c.fill();
      }
    });
    const hexM = mat({ map: hexTex, alphaTest: 0.5, roughness: 0.55 });
    const flat = (m: Material, x0: number, x1: number, y0: number, y1: number, z: number): void => // a picture facing the court
      put(m, new PlaneGeometry(x1 - x0, y1 - y0).rotateY(Math.PI).translate((x0 + x1) / 2, (y0 + y1) / 2, z));
    const poster = (bg: string, inks: string[], seed: number): MeshStandardMaterial => mat({
      map: canvasTex(tracker, 256, 256, (c) => { // isometric blocks and links, as the business-school posters
        c.fillStyle = bg;
        c.fillRect(0, 0, 256, 256);
        let k = seed;
        const r = (): number => ((k = (k * 16807) % 2147483647) / 2147483647);
        const quad = (col: string, pts: number[][]): void => { c.fillStyle = col; c.beginPath(); for (const [x, y] of pts) c.lineTo(x!, y!); c.closePath(); c.fill(); };
        for (let i = 0; i < 9; i++) {
          const x = 60 + (i % 3) * 62 + r() * 16, y = 165 - Math.floor(i / 3) * 42 - (i % 3) * 18 + r() * 12, w = 16 + r() * 16, h = 8 + r() * 26;
          const ink = inks[i % inks.length]!;
          quad('rgba(0,0,0,0.12)', [[x - w, y + 6], [x, y + w / 2 + 6], [x + w, y + 6], [x, y - w / 2 + 6]]);
          quad(ink, [[x - w, y - h], [x, y - h - w / 2], [x + w, y - h], [x, y - h + w / 2]]);
          quad('rgba(255,255,255,0.75)', [[x - w, y - h], [x, y - h + w / 2], [x, y + w / 2], [x - w, y]]);
          quad(inks[(i + 1) % inks.length]!, [[x + w, y - h], [x, y - h + w / 2], [x, y + w / 2], [x + w, y]]);
        }
        c.fillStyle = '#ffffff'; c.fillRect(104, 226, 48, 5);
      }), roughness: 0.6,
    });
    // Window [x0, x1]; posters from its east pane on (the viewer's right first).
    const win = (x0: number, x1: number, arts: MeshStandardMaterial[]): void => {
      const T = 0.05, wide = (x1 - x0 - 3 * PW) / 2;
      box(dark, x0, x1, SILL, HEAD, 55.18, 55.205);
      for (const y of [SILL, HEAD - T]) box(frame, x0, x1, y, y + T, F - 0.015, 55.19);
      const cuts = [x0, x0 + PW, x0 + PW + wide, x0 + 2 * PW + wide, x1 - PW, x1];
      cuts.forEach((x, i) => { const c = i === 0 ? x + T / 2 : i === 5 ? x - T / 2 : x; box(frame, c - T / 2, c + T / 2, SILL, HEAD, F - 0.015, 55.19); });
      for (const i of [0, 2, 4]) flat(hexM, cuts[i]!, cuts[i + 1]!, SILL, SILL + PH, 55.13);
      arts.forEach((m, k) => {
        const a = cuts[1 + 2 * k]!, b = cuts[2 + 2 * k]!, half = Math.min(b - a - 0.1, PH - 0.3) / 2, cx = (a + b) / 2, cy = (SILL + HEAD) / 2;
        for (let x = a + 0.09; x < b - 0.05; x += 0.12) box(frame, x, x + 0.05, SILL, HEAD, 55.16, 55.18); // louvres behind
        flat(m, cx - half, cx + half, cy - half, cy + half, 55.12);
      });
    };
    const WA = [42, 46.4] as const, WB = [47.1, 51.5] as const;
    win(WA[0], WA[1], [poster('#e2482a', ['#f3b9a4', '#f7dccf', '#c23a5a'], 7), poster('#62a9d8', ['#f0803c', '#2f5fa8', '#f5c9a8'], 19)]);
    win(WB[0], WB[1], [poster('#ee6b2d', ['#8f8fc8', '#f6d9c6', '#4a5fa5'], 31), poster('#bcd58a', ['#7fb0cf', '#f2f2ea', '#6d8fc0'], 43)]);
    slab(W0, DOOR0, HEAD, TOP); slab(DOOR0, DOOR1, 2.4, TOP); slab(DOOR1, W1, 0, TOP);
    slab(W0, DOOR0, 0, SILL);
    for (const [a, b] of [[W0, WA[0]], [WA[1], WB[0]], [WB[1], DOOR0]]) slab(a!, b!, SILL, HEAD);
    slab(W0, DOOR0 - 0.12, 0, 0.36, F - 0.1, F + 0.01); // the plinth, a dark groove over it
    box(mat({ color: 0x5b564e, roughness: 0.9 }), W0, DOOR0 - 0.12, 0.36, 0.385, F - 0.03, F + 0.01);
    solid((W0 + DOOR0) / 2, TOP / 2, (F - 0.1 + 55.2) / 2, (DOOR0 - W0) / 2, TOP / 2, (55.2 - F + 0.1) / 2);
    solid((DOOR1 + W1) / 2, TOP / 2, (F + 55.2) / 2, (W1 - DOOR1) / 2, TOP / 2, 0.05);
    const jamb = mat({ color: 0x3a322c, roughness: 0.6 });
    for (const x of [DOOR0, DOOR1 - 0.05]) box(jamb, x, x + 0.05, 0, 2.4, F - 0.01, 55.265); // back to the leaves
    box(jamb, DOOR0, DOOR1, 2.36, 2.41, F - 0.01, 55.265);
    // Small brass plates by the windows, a black spotlight on the ceiling over the door side.
    const brass = mat({ color: 0xc9b774, roughness: 0.5 });
    for (const x of [41.6, 46.75]) box(brass, x - 0.07, x + 0.07, 1.18, 1.26, F - 0.012, F);
    box(frame, 48.6, 48.68, 2.95, 3.27, F - 0.2, F - 0.12);
    put(frame, new CylinderGeometry(0.06, 0.07, 0.2, 10).rotateX(1).translate(48.64, 2.93, F - 0.2));
    // Fire extinguishers standing on the floor at the passage corner, their sign above.
    const red = mat({ color: 0xc0262d, roughness: 0.45 });
    for (const x of [41.22, 41.48]) {
      put(red, new CylinderGeometry(0.085, 0.085, 0.46, 14).translate(x, FLOOR + 0.23, F - 0.2));
      put(red, new CylinderGeometry(0.03, 0.085, 0.07, 14).translate(x, FLOOR + 0.495, F - 0.2));
      put(frame, new CylinderGeometry(0.025, 0.025, 0.09, 8).translate(x, FLOOR + 0.57, F - 0.2));
    }
    const sign = mat({ roughness: 0.6, map: canvasTex(tracker, 256, 128, (c) => {
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, 256, 128);
      c.fillStyle = '#c8202a'; c.fillRect(0, 0, 256, 62);
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold 46px sans-serif';
      c.fillStyle = '#ffffff'; c.fillText('滅火器', 128, 33);
      c.fillStyle = '#c8202a'; c.font = 'bold 26px sans-serif'; c.fillText('Fire Extinguisher', 128, 96);
    }) });
    flat(sign, 41.13, 41.57, 0.78, 1.0, F - 0.006);
    // White slats overhead, running from the wall out to the open side.
    const pl = new PlaneGeometry(62 - PX1, 55.3 - 52.8).rotateX(Math.PI / 2).translate((62 + PX1) / 2, 3.27, (55.3 + 52.8) / 2);
    const pp = pl.getAttribute('position'), pu = pl.getAttribute('uv');
    const rep = (PY1 - PY0) / 0.8; // slatTex's own repeat
    for (let i = 0; i < pp.count; i++) pu.setXY(i, 0.5, pp.getX(i) / 0.8 / rep);
    put(mat({ map: slatTex, roughness: 0.7, emissive: 0xffffff, emissiveMap: slatTex, emissiveIntensity: 0.3 }), pl); // white in the shade, as in the photo
    // Over the open side the photo has plain grey mosaic, not brick: clad the 2F corridor's edge up to its window sills.
    const greyTex = canvasTex(tracker, 512, 512, (c) => { // 2.4 × 2.4 m: 5 cm tiles
      let k = 41;
      const r = (): number => ((k = (k * 16807) % 2147483647) / 2147483647);
      c.fillStyle = '#8b8b88';
      c.fillRect(0, 0, 512, 512);
      const S = 512 / 48;
      for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
        c.fillStyle = `hsl(${200 + r() * 30},${3 + r() * 5}%,${56 + r() * 12}%)`;
        c.fillRect(x * S + 0.7, y * S + 0.7, S - 1.4, S - 1.4);
      }
      c.fillStyle = '#6f7274'; c.fillRect(0, 0, 3, 512); // expansion joint
    });
    greyTex.wrapS = greyTex.wrapT = RepeatWrapping;
    greyTex.anisotropy = 8;
    const G0 = 40.9, G1 = 62.1, GB = 3.14, GT = 4.75;
    const gg = new BoxGeometry(G1 - G0, GT - GB, 0.09).translate((G0 + G1) / 2, (GB + GT) / 2, 52.65);
    const gp = gg.getAttribute('position'), gu = gg.getAttribute('uv');
    for (let i = 0; i < gp.count; i++) gu.setXY(i, gp.getX(i) / 2.4, gp.getY(i) / 2.4);
    put(mat({ map: greyTex, roughness: 0.75 }), gg);
  }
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
  // The court-side row (街景 2024-07，使用者 2026-12-21 圈的五根): the two piers carrying the screen's banners, then one
  // more to the south and two to the north at narrower 2.4 m bays; none further out. ma.json's 1F x 41 openings match.
  // 2026-12-21 later: the south one stands at the ramp's head where its low wall meets the steps, the far north one where
  // the steps end at the north landing (使用者截圖紅框).
  // North: the corner pier, and one between it and the (widened) screen with equal clear gaps either side (街景); the south
  // mirrors it (使用者 2026-12-21). 45.18 = (48.45 + screen edge MID + 3.0) / 2.
  const PIERS_W = [2 * MID - 48.86, 2 * MID - 45.18, 45.18, 48.86];
  for (const [x, ys] of [[PX0, PIERS_W], [PX1, PIERS_W]] as [number, number[]][]) { // the entrance row matches the court row across the passage (使用者 2026-12-21)
    for (const y of ys) {
      const p = new Mesh(pierGeo, mosaic);
      p.position.set(x, 3.27 / 2, y);
      p.castShadow = p.receiveShadow = true;
      g.add(p);
    }
  }
  // --- The four tall supports under the front edge of the 3F rooms that stand out over the forecourt (街景 2024-07，使用者
  // 2026-12-22 圈的四根): the outer two are walls end-on, running back toward the passage in line with its outer piers;
  // the inner two are plain columns. Washed grey stone from the ground to the 3F soffit, panel joints every ~2 m,
  // three dark grooves at waist height, and the building's name on the outer two. ---
  {
    const X = 26.55, TOP = 6.87; // just inside the 3F face (x 26.5), up to its soffit
    const stoneTex = canvasTex(tracker, 128, 1024, (c) => {
      const row = (h: number): number => 1024 - (h / TOP) * 1024;
      c.fillStyle = '#a5a199'; c.fillRect(0, 0, 128, 1024);
      let sd = 11;
      const rnd = (): number => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 9000; i++) {
        c.fillStyle = rnd() < 0.5 ? 'rgba(70,66,60,0.16)' : 'rgba(235,232,224,0.18)';
        c.fillRect(rnd() * 128, rnd() * 1024, 2, 2);
      }
      c.fillStyle = '#827e76';
      for (const h of [2.2, 4.0, 5.6]) c.fillRect(0, row(h), 128, 2);
      c.fillStyle = '#35322e';
      for (const h of [1.05, 1.22, 1.39]) c.fillRect(0, row(h) - 3, 128, 6);
    });
    stoneTex.wrapS = RepeatWrapping;
    const stoneM = mat({ map: stoneTex, roughness: 0.9 });
    const plateTex = canvasTex(tracker, 128, 256, (c) => {
      c.fillStyle = '#f1f0ea'; c.fillRect(0, 0, 128, 256);
      c.fillStyle = '#2b2b2b'; c.textAlign = 'center';
      c.font = 'bold 26px "PingFang TC","Noto Sans TC",sans-serif'; c.fillText('管理一館', 64, 48);
      c.font = '12px sans-serif'; c.fillText('Management Building 1', 64, 74, 116);
    });
    const plateM = mat({ map: plateTex, roughness: 0.6 });
    // [offset from the middle, width across, depth back from the front edge]
    for (const [d, w, depth] of [[9.96, 0.7, 3.8], [5.0, 0.75, 0.9]] as const) for (const side of [-1, 1]) {
      const y = MID + side * d;
      const geo = new BoxGeometry(depth, TOP, w);
      const uv = geo.getAttribute('uv'), n = geo.getAttribute('normal');
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (Math.abs(n.getX(i)) > 0.5 ? w : depth)); // one tile a metre
      const m = new Mesh(tracker.geometry(geo), stoneM);
      m.position.set(X + depth / 2, TOP / 2, y);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      solid(X + depth / 2, TOP / 2, y, depth / 2, TOP / 2, w / 2);
      if (depth < 2) continue;
      const plate = new Mesh(tracker.geometry(new PlaneGeometry(0.5, 1.0)), plateM);
      plate.position.set(X - 0.012, 2.05, y);
      plate.rotation.y = -Math.PI / 2; // faces the road
      g.add(plate);
    }
  }

  // The screen wall fills the middle bay of the passage's west face, flush with its piers (使用者 2026-12-04).
  const SY = MID, SW = 5.87, SXc = PX1; // centre, half-width: right out to the faces of the piers either side (2MID−45.18, 45.18) (使用者 2026-12-21：延伸到兩邊的柱子)
  // As in 街景 (使用者 2026-12-21：中間框框再調整、紅色是布條掛在柱子上): a low granite wall, above it a rust-brown
  // perforated screen in a thin frame right up under the ceiling, pier to pier; the red banners hang on the piers.
  const BASE = 1.0, SCR_TOP = 3.2, HW = 0.2;
  box(mat({ color: 0xb4b2ac, roughness: 0.85 }), SXc - HW, SXc + HW, 0, BASE, SY - SW, SY + SW);
  box(mat({ color: 0x55514c, roughness: 0.8 }), SXc - HW - 0.005, SXc + HW + 0.005, BASE - 0.05, BASE, SY - SW, SY + SW);
  const rust = mat({ color: 0x7a4a33, roughness: 0.7, metalness: 0.3 });
  box(rust, SXc - 0.06, SXc + 0.06, BASE, BASE + 0.08, SY - SW, SY + SW);
  box(rust, SXc - 0.06, SXc + 0.06, SCR_TOP - 0.08, SCR_TOP, SY - SW, SY + SW);
  for (const s of [-1, 1]) box(rust, SXc - 0.06, SXc + 0.06, BASE, SCR_TOP, SY + s * SW - (s > 0 ? 0.08 : 0), SY + s * SW + (s < 0 ? 0.08 : 0));
  const latticeTex = canvasTex(tracker, 128, 128, (c) => {
    c.fillStyle = '#7a4a33';
    c.fillRect(0, 0, 128, 128);
    c.globalCompositeOperation = 'destination-out';
    for (let r = 0; r < 6; r++) for (let k = 0; k < 7; k++) { // round holes on a staggered grid, ~10 cm across
      const x = k * 128 / 6 + (r % 2 ? 64 / 6 : 0), y = r * 128 / 6 + 64 / 6;
      c.beginPath(); c.arc(x % 128, y, 8, 0, Math.PI * 2); c.fill();
    }
  });
  latticeTex.wrapS = latticeTex.wrapT = RepeatWrapping;
  const LW = SW * 2 - 0.16, LH = SCR_TOP - BASE - 0.16;
  latticeTex.repeat.set(LW / 0.6, LH / 0.6);
  const lattice = new Mesh(tracker.geometry(new PlaneGeometry(LW, LH)), mat({ map: latticeTex, alphaTest: 0.4, side: 2, roughness: 0.6, metalness: 0.3 }));
  lattice.position.set(SXc, (BASE + SCR_TOP) / 2, SY);
  lattice.rotation.y = Math.PI / 2;
  g.add(lattice);
  solid(SXc, 1.6, SY, HW, 1.6, SW);
  // The banners: red, white lettering down them, from the ceiling to about shoulder height on the piers' passage faces.
  const bannerTex = (text: string): CanvasTexture => canvasTex(tracker, 64, 256, (c) => {
    c.fillStyle = '#c0352b'; c.fillRect(0, 0, 64, 256);
    c.strokeStyle = '#f3e6d8'; c.lineWidth = 2; c.strokeRect(4, 4, 56, 248);
    c.fillStyle = '#ffffff'; c.font = 'bold 30px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    [...text].forEach((ch, i, all) => c.fillText(ch, 32, 128 + (i - (all.length - 1) / 2) * 38));
  });
  for (const [y, text] of [[SY - SW - 0.41, '雲林科大'], [SY + SW + 0.41, '管理學院']] as const) {
    const b = new Mesh(tracker.geometry(new PlaneGeometry(0.64, 1.8)), mat({ map: bannerTex(text), roughness: 0.8 }));
    b.position.set(PX1 - 0.41 - 0.012, SCR_TOP - 0.95, y);
    b.rotation.y = -Math.PI / 2;
    b.userData.keepSeparate = true;
    g.add(b);
  }
  // The emblem: a ring of coloured segments round a gold centre, on the passage face of the screen, and the motto under it.
  const emblemTex = canvasTex(tracker, 256, 256, (c) => {
    const cols = ['#2f5fb3', '#3f8f6a', '#5a4fa0', '#2f7fb0', '#4a9a5a', '#3b4fa8'];
    c.fillStyle = '#f4f2ea'; c.beginPath(); c.arc(128, 128, 127, 0, Math.PI * 2); c.fill();
    cols.forEach((col, i) => {
      c.fillStyle = col; c.beginPath(); c.moveTo(128, 128);
      c.arc(128, 128, 118, (i / 6) * Math.PI * 2 - Math.PI / 2 + 0.02, ((i + 1) / 6) * Math.PI * 2 - Math.PI / 2 - 0.02); c.closePath(); c.fill();
    });
    c.fillStyle = '#f4f2ea'; c.beginPath(); c.arc(128, 128, 66, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#e9b93a'; c.beginPath(); c.arc(128, 128, 58, 0, Math.PI * 2); c.fill();
  });
  const emblem = new Mesh(tracker.geometry(new CylinderGeometry(0.72, 0.72, 0.05, 48).rotateZ(Math.PI / 2)),
    [mat({ color: 0xe8e6df }), mat({ map: emblemTex, roughness: 0.5 }), mat({ map: emblemTex, roughness: 0.5 })]);
  emblem.position.set(SXc - 0.07, 2.3, SY);
  emblem.userData.keepSeparate = true;
  g.add(emblem);
  const mottoTex = canvasTex(tracker, 512, 64, (c) => {
    c.clearRect(0, 0, 512, 64);
    c.font = 'bold 44px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 6; c.strokeStyle = '#f4f2ea'; c.strokeText('管理學院核心價值', 256, 34);
    c.fillStyle = '#3f7f45'; c.fillText('管理學院核心價值', 256, 34);
  });
  const motto = new Mesh(tracker.geometry(new PlaneGeometry(2.6, 0.32)), mat({ map: mottoTex, transparent: true, alphaTest: 0.1, roughness: 0.6 }));
  motto.position.set(SXc - 0.07, 1.35, SY);
  motto.rotation.y = -Math.PI / 2;
  motto.userData.keepSeparate = true;
  g.add(motto);
  // Behind (門口背面): a big half-round planter of ferns against the passage's west face in front of the screen, the
  // steps down to the court either side of it, a small round stone ring set in it (照片 212544、212610、212510、使用者 2026-12-18).
  {
    const A = 3.2, Bh = SW, rimTop = COURT_LOW + 0.85, cx = PX1, cy = SY; // semi-axes: out into the court, along the face — as wide as the screen, pier to pier (街景，使用者 2026-12-21)
    const rimM = mat({ color: 0xc4c0b7, roughness: 0.85 });
    // Rim: an open half-cylinder squashed into a half-ellipse bulging west (+X).
    const rim = new Mesh(tracker.geometry(new CylinderGeometry(Bh, Bh, rimTop - COURT_LOW, 40, 1, true, 0, Math.PI).scale(A / Bh, 1, 1).translate(cx, (COURT_LOW + rimTop) / 2, cy)), mat({ color: 0xc4c0b7, roughness: 0.85, side: 2 }));
    const cap = new Mesh(tracker.geometry(new CylinderGeometry(Bh + 0.05, Bh + 0.05, 0.06, 40, 1, false, 0, Math.PI).scale((A + 0.05) / (Bh + 0.05), 1, 1).translate(cx, rimTop, cy)), rimM);
    const soilTop = new Mesh(tracker.geometry(new CylinderGeometry(Bh - 0.15, Bh - 0.15, 0.04, 40, 1, false, 0, Math.PI).scale((A - 0.15) / (Bh - 0.15), 1, 1).translate(cx, rimTop - 0.04, cy)), mat({ color: 0x3e2f24, roughness: 1 }));
    for (const m of [rim, cap, soilTop]) { m.receiveShadow = true; g.add(m); }
    // A wall closing the back between the planter and the steps' top (the passage floor's edge).
    box(rimM, cx - 0.2, cx, COURT_LOW, 0.093, cy - Bh, cy + Bh);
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
    // The riser from the 穿廊's floor (0.08) down to the top tread: the ground's green edge showed there (使用者 2026-12-19).
    for (const [y0, y1] of [[ya, MID - SW], [MID + SW, Math.min(yb, 49.6)]] as const) box(stoneStep, PX1 - 0.25, PX1, COURT_LOW, 0.093, y0, y1);
    for (let k = 0; k < N - 1; k++) {
      const x0 = PX1 + k * T, h = 0.06 - (k + 1) * rise;
      for (const [y0, y1] of [[ya, MID - SW], [MID + SW, Math.min(yb, 49.6)]] as const) { // either side of the fern planter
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
    const EDGE = 52.8, N = 8, TOP = 0.06, rise = (TOP - CL) / N;
    const pale = mat({ color: 0xd9d6cf, roughness: 0.8 }), yellow = mat({ color: 0xd8b84a, roughness: 0.8 });
    const trimeshOf = (geo: BufferGeometry): void => {
      const pos = geo.getAttribute('position'), v = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) { const [wx, wz] = ma.planToWorld(pos.getX(i), pos.getZ(i)); v[i * 3] = wx; v[i * 3 + 1] = pos.getY(i); v[i * 3 + 2] = wz; }
      const idx = geo.getIndex();
      colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.trimesh(v, idx ? new Uint32Array(idx.array) : new Uint32Array(pos.count).map((_, i) => i)))));
    };
    // The main flight (使用者 2026-12-18 圖四～六 B): long and broad, west along the arcade from the landing, coming down
    // south to the court off a strip at the arcade's level, a rail down its middle and a yellow band at its foot. The
    // landing's curved steps are gone.
    // At its head by the 穿廊 a solid parapet block again (使用者 2026-12-19 圖一：擋牆改回來並拓寬到框住的地方, east to
    // the 穿廊's steps); west it runs on past the old cheek wall (圖二：擋板拿掉) and wraps round in a quarter ring at its
    // west end, down to the court there too.
    const AX0 = PX1, BY1 = 51.6, BT = 0.45, BN = N - 1, BY0 = BY1 - BN * BT, AX1 = 45.2, BX1 = 57.5;
    box(pale, PX1, BX1, CL, TOP, BY1, EDGE); // the strip along the arcade, level with the 穿廊
    solid((PX1 + BX1) / 2, (CL + TOP) / 2, (BY1 + EDGE) / 2, (BX1 - PX1) / 2, (TOP - CL) / 2, (EDGE - BY1) / 2);
    for (let k = 1; k <= BN; k++) {
      const h = TOP - k * rise, y1 = BY1 - (k - 1) * BT;
      box(pale, AX1, BX1, CL, h, y1 - BT, y1);
      box(yellow, AX1, BX1, h - 0.005, h + 0.003, y1 - BT, y1 - BT + 0.06); // nosing on the tread's front edge, as the ring's (使用者 2026-12-19 圖一：對齊)
      solid((AX1 + BX1) / 2, (CL + h) / 2, y1 - BT / 2, (BX1 - AX1) / 2, (h - CL) / 2, BT / 2);
    }
    box(yellow, AX1, BX1, CL, CL + 0.02, BY0 - 0.4, BY0);
    // The quarter ring round (BX1, EDGE): the strip's corner, then each step a sector stacked on the one below.
    {
      const R0 = EDGE - BY1, seg = 20;
      const sector = (r: number, y0: number, y1: number): BufferGeometry =>
        new CylinderGeometry(r, r, y1 - y0, seg, 1, false, Math.PI / 2, Math.PI / 2).translate(BX1, (y0 + y1) / 2, EDGE);
      const add = (m: Material, geo: BufferGeometry, collide = true): void => {
        const mesh = new Mesh(tracker.geometry(geo), m);
        mesh.castShadow = mesh.receiveShadow = true;
        g.add(mesh);
        if (collide) trimeshOf(geo);
      };
      add(pale, sector(R0, CL, TOP));
      for (let k = 1; k <= BN; k++) {
        const h = TOP - k * rise, r = R0 + k * BT;
        add(pale, sector(r, CL, h));
        add(yellow, new RingGeometry(r - 0.06, r, seg, 1, 0, Math.PI / 2).rotateX(-Math.PI / 2).translate(BX1, h + 0.004, EDGE), false);
      }
      const rF = R0 + BN * BT;
      add(yellow, new RingGeometry(rF, rF + 0.4, seg, 1, 0, Math.PI / 2).rotateX(-Math.PI / 2).translate(BX1, CL + 0.02, EDGE), false);
    }
    // The parapet block, from the 穿廊's steps to the flight's head.
    // It covers the top of the 穿廊's own steps there too, out to the pillar (the framed area).
    // Sunk to the floor's level (使用者 2026-12-19 圖二：跟灰色格子磁磚和白色地板一樣高): now a landing, not a block.
    const xa = AX0;
    box(pale, xa, AX1, CL, TOP, BY0, BY1);
    solid((xa + AX1) / 2, (CL + TOP) / 2, (BY0 + BY1) / 2, (AX1 - xa) / 2, (TOP - CL) / 2, (BY1 - BY0) / 2);
    // Stainless rails down the flight, top to foot: one along the block's side, one down the middle.
    const railM = mat({ color: 0xa7abae, roughness: 0.35, metalness: 0.7 });
    for (const x of [AX1 + 0.15, (AX1 + BX1) / 2]) {
      const run = BY1 - BY0, drop = TOP - CL, len = Math.hypot(run, drop);
      const tube = new Mesh(tracker.geometry(new CylinderGeometry(0.025, 0.025, len + 0.6, 8).rotateX(Math.PI / 2 - Math.atan2(drop, run))), railM);
      tube.position.set(x, (TOP + CL) / 2 + 0.9, (BY0 + BY1) / 2);
      g.add(tube);
      for (let k = 1; k <= BN; k += 2) {
        const y = BY1 - (k - 0.5) * BT, line = CL + ((y - BY0) * drop) / run;
        box(railM, x - 0.02, x + 0.02, TOP - k * rise, line + 0.9, y - 0.02, y + 0.02);
      }
    }
  }

  // The way under the sky bridge, down at the court's level (使用者 2026-12-19 圖八～十; mgmtCourtyard courtOutline):
  // from each building's door walkway a flight goes down into it beside the bridge's piers, a rail on its court side;
  // at its south end a grass bank rises to the lawn (通道一路低到草地). The planters at the buildings' feet stay up.
  {
    const stone = mat({ color: 0xc9c6bf, roughness: 0.8 }), nose = mat({ color: 0x8f8c86, roughness: 0.8 });
    const railM = mat({ color: 0xa7abae, roughness: 0.35, metalness: 0.7 });
    const N = 8, T = 0.3, rise = -CL / N;
    // [top x, direction down, y0, y1]: 管一's walkway (east) and 管二's (west).
    for (const [xTop, dir, y0, y1] of [[80.05, 1, 11.8, 14.02], [92.7, -1, 12.05, 14.0]] as const) {
      // A stone riser from the walkway's paving down to the first tread (使用者 2026-12-19 圖六：頂端那條綠邊／破洞).
      box(stone, Math.min(xTop, xTop - dir * 0.3), Math.max(xTop, xTop - dir * 0.3), CL, 0.025, y0, y1);
      for (let k = 0; k < N - 1; k++) {
        const xa = xTop + dir * k * T, xb = xa + dir * T, h = -(k + 1) * rise;
        const lo = Math.min(xa, xb), hi = Math.max(xa, xb);
        box(stone, lo, hi, CL, h, y0, y1);
        box(nose, dir > 0 ? lo : hi - 0.05, dir > 0 ? lo + 0.05 : hi, h - 0.01, h + 0.004, y0, y1);
        solid((lo + hi) / 2, (CL + h) / 2, (y0 + y1) / 2, T / 2, (h - CL) / 2, (y1 - y0) / 2);
      }
      // The rail down its court side.
      const xEnd = xTop + dir * (N - 1) * T, yR = y1 - 0.06, run = (N - 1) * T, drop = -CL - rise;
      const len = Math.hypot(run, drop);
      const tube = new Mesh(tracker.geometry(new CylinderGeometry(0.025, 0.025, len, 8).rotateZ(dir * (Math.PI / 2 - Math.atan2(drop, run)))), railM);
      tube.position.set((xTop + xEnd) / 2, (-rise + CL) / 2 + 0.9, yR);
      g.add(tube);
      for (let k = 0; k < N - 1; k += 2) {
        const x = xTop + dir * (k + 0.5) * T, h = -(k + 1) * rise;
        box(railM, x - 0.02, x + 0.02, h, -rise - ((k + 0.5) * T * drop) / run + 0.9, yR - 0.02, yR + 0.02);
      }
      solid((xTop + xEnd) / 2, (CL + 0.9) / 2, yR, run / 2, (0.9 - CL) / 2, 0.03);
    }
    // 管一's side: a cheek wall between the flight and the walkway corner south of it.
    box(stone, 80.05, 81.7, CL, 0.9, 11.6, 11.8);
    solid((80.05 + 81.7) / 2, (CL + 0.9) / 2, 11.7, (81.7 - 80.05) / 2, (0.9 - CL) / 2, 0.1);
    // 管二's side: a parapet where the walkway drops to the way, between its planter's end and the flight.
    box(stone, 92.75, 92.95, CL, 0.9, 11.0, 12.05);
    solid(92.85, (CL + 0.9) / 2, 11.525, 0.1, (0.9 - CL) / 2, 0.525);
    // The lawn's bank at the south end.
    const grass = mat({ color: 0x5f9a45, roughness: 1 }), BX0 = 81.4, BX1 = 92.75, BY0 = -2.6, BY1 = 0.6;
    const geo = new BoxGeometry(BX1 - BX0, 1, BY1 - BY0, 1, 1, 8).translate((BX0 + BX1) / 2, 0.5, (BY0 + BY1) / 2);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getZ(i), t = (BY1 - y) / (BY1 - BY0);
      pos.setY(i, pos.getY(i) > 0.5 ? CL + (0.02 - CL) * t : CL);
    }
    geo.computeVertexNormals();
    put(grass, geo.clone());
    const v = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { const [wx, wz] = ma.planToWorld(pos.getX(i), pos.getZ(i)); v[i * 3] = wx; v[i * 3 + 1] = pos.getY(i); v[i * 3 + 2] = wz; }
    colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.trimesh(v, new Uint32Array(geo.getIndex()!.array)))));
    geo.dispose();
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
    const outerR = r + 0.9, lowTop = 0.25;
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
    for (const m of [rim, capRing, grassTop]) { m.castShadow = m.receiveShadow = true; g.add(m); }
    solidCyl(x, CL + 0.3, y, 0.3, r);
    buildChristmasTree(x, CL + 0.43, y, r - 0.25, outerR, CL + lowTop);
  }

  /**
   * 聖誕樹（使用者 2026-12-19：圓形花台的樹做成華麗的聖誕樹——燈條、裝飾、頂上一顆星星，圈圈裡的地上擺滿禮物和聖誕娃娃）。
   * (cx, base, cz) is the middle of the raised grass top; rIn its radius; rOut the low ring's outer edge at height ringTop.
   */
  function buildChristmasTree(cx: number, base: number, cz: number, rIn: number, rOut: number, ringTop: number): void {
    const parts = new Map<Material, BufferGeometry[]>();
    const put = (m: Material, geo: BufferGeometry, px: number, py: number, pz: number, ry = 0): void => {
      if (ry) geo.rotateY(ry);
      geo.translate(px, py, pz);
      (parts.get(m) ?? parts.set(m, []).get(m)!).push(geo.index ? geo.toNonIndexed() : geo);
    };
    const glow = (color: number, k = 1.6): MeshStandardMaterial => mat({ color, emissive: color, emissiveIntensity: k, roughness: 0.4 });
    const shiny = (color: number): MeshStandardMaterial => mat({ color, metalness: 0.6, roughness: 0.25 });
    // Seeded so the tree looks the same every visit.
    let seed = 20261225;
    const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

    // The tree: a stout trunk, seven tiers of deep green narrowing to a point, about 8 m in all (使用者 2026-12-19 圖八：更高更大).
    const S = 1.4, H = 7.0, R0 = 2.45, tiers = 7, trunkH = 0.75;
    put(mat({ color: 0x5b4636, roughness: 0.9 }), new CylinderGeometry(0.22, 0.28, trunkH + 0.5, 10), cx, base + (trunkH + 0.5) / 2, cz);
    const fir = mat({ color: 0x1f5a2e, roughness: 0.85, flatShading: true });
    const firTip = mat({ color: 0x2b7038, roughness: 0.85, flatShading: true });
    const radiusAt = (h: number): number => R0 * (1 - h / H) + 0.05; // the cone the tiers sit on, h above trunkH
    for (let k = 0; k < tiers; k++) {
      const h0 = (k * H) / tiers * 0.92, tierH = H / tiers + 0.55 * S, r = radiusAt(h0);
      put(k % 2 ? firTip : fir, new ConeGeometry(r, tierH, 16, 1, false), cx, base + trunkH + h0 + tierH / 2, cz, k * 0.4);
    }
    const surf = (h: number, a: number, out = 0.04): [number, number, number] => {
      // A point on the tiers' outer skin at height h (0..H) round angle a; the tiers flare, so follow each one's slope.
      const tierLen = (H / tiers) * 0.92, k = Math.min(tiers - 1, Math.floor(h / tierLen)), h0 = k * tierLen;
      const tierH = H / tiers + 0.55 * S, r0 = radiusAt(h0), r = r0 * (1 - (h - h0) / tierH) + out;
      return [cx + Math.cos(a) * r, base + trunkH + h, cz + Math.sin(a) * r];
    };

    // Light strings: three spirals of small bulbs in warm white, red, green, blue and gold, and a gold garland.
    const bulbColors = [0xfff1c4, 0xff4a4a, 0x55ff7a, 0x5aa8ff, 0xffd23c].map((c) => glow(c, 2.2));
    const wire = mat({ color: 0x173f22, roughness: 0.8 });
    for (let s = 0; s < 3; s++) {
      const turns = 5, n = 96, a0 = (s * Math.PI * 2) / 3;
      for (let i = 0; i <= n; i++) {
        const t = i / n, h = 0.12 + t * (H - 0.75), a = a0 + t * turns * Math.PI * 2;
        const [px, py, pz] = surf(h, a, 0.06);
        put(bulbColors[(i + s) % bulbColors.length]!, new SphereGeometry(0.07, 6, 4), px, py, pz);
        if (i < n) {
          const [qx, qy, qz] = surf(0.12 + ((i + 1) / n) * (H - 0.75), a0 + ((i + 1) / n) * turns * Math.PI * 2, 0.06);
          const d = new Vector3(qx - px, qy - py, qz - pz), len = d.length();
          const seg = new CylinderGeometry(0.008, 0.008, len, 3);
          seg.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()));
          put(wire, seg, (px + qx) / 2, (py + qy) / 2, (pz + qz) / 2);
        }
      }
    }
    const garland = shiny(0xe8c252);
    {
      const turns = 3.6, n = 130;
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n;
        const [px, py, pz] = surf(0.35 + t0 * (H - 1.4), 1.3 + t0 * turns * Math.PI * 2, 0.12);
        const [qx, qy, qz] = surf(0.35 + t1 * (H - 1.4), 1.3 + t1 * turns * Math.PI * 2, 0.12);
        const d = new Vector3(qx - px, qy - py, qz - pz), len = d.length();
        const seg = new CylinderGeometry(0.045, 0.045, len + 0.02, 5);
        seg.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()));
        put(garland, seg, (px + qx) / 2, (py + qy) / 2, (pz + qz) / 2);
      }
    }
    // Ornaments: shiny baubles in red, gold, silver and blue, a few candy canes and little bows.
    const baubles = [0xc8102e, 0xd4a017, 0xc0c4cc, 0x1f4fbf, 0x8e1b6b].map(shiny);
    const capM = shiny(0xd9c27a);
    for (let i = 0; i < 120; i++) {
      const h = 0.15 + rnd() * (H - 1.1), a = rnd() * Math.PI * 2, size = (0.09 + rnd() * 0.07 * (1 - h / H)) * 1.25;
      const [px, py, pz] = surf(h, a, size * 0.6);
      put(baubles[i % baubles.length]!, new SphereGeometry(size, 10, 8), px, py - size * 0.6, pz);
      put(capM, new CylinderGeometry(size * 0.3, size * 0.3, size * 0.35, 6), px, py, pz);
    }
    const caneRed = mat({ color: 0xd61f2a, roughness: 0.4 }), caneWhite = mat({ color: 0xf7f4ee, roughness: 0.4 });
    for (let i = 0; i < 16; i++) {
      const h = 0.4 + rnd() * (H - 2.0), a = rnd() * Math.PI * 2;
      const [px, py, pz] = surf(h, a, 0.08);
      for (let b = 0; b < 5; b++) put(b % 2 ? caneWhite : caneRed, new CylinderGeometry(0.025, 0.025, 0.07, 6), px, py - 0.18 + b * 0.07, pz);
      put(caneRed, new TorusGeometry(0.06, 0.025, 6, 10, Math.PI), px + 0.06 * Math.cos(a + 1.57), py + 0.17, pz + 0.06 * Math.sin(a + 1.57), -a);
    }
    // The star on top: a fat five-pointed gold star, glowing, with a soft halo.
    {
      const star = new Shape();
      for (let i = 0; i < 10; i++) {
        const rr = (i % 2 ? 0.17 : 0.42) * S, a = Math.PI / 2 + (i * Math.PI) / 5;
        if (i) star.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else star.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      const sg = new ExtrudeGeometry(star, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 1 });
      sg.translate(0, 0, -0.07);
      const top = base + trunkH + H + 0.55 * S + 0.1;
      for (const ry of [0, Math.PI / 2]) put(glow(0xffcf3a, 2.6), sg.clone(), cx, top, cz, ry);
      put(mat({ color: 0xfff3b0, emissive: 0xfff3b0, emissiveIntensity: 1.2, transparent: true, opacity: 0.25, depthWrite: false }), new SphereGeometry(0.62 * S, 16, 10), cx, top, cz);
      put(shiny(0xd4a017), new CylinderGeometry(0.04, 0.06, 0.55, 6), cx, top - 0.6, cz);
    }

    // Presents all round the foot, on the raised grass and on the low ring: boxes in festive papers with ribbons and bows.
    const papers = [0xc8102e, 0x1d7a3a, 0x1f4fbf, 0xd4a017, 0xf2efe8, 0x8e1b6b, 0xe8742a, 0x2aa7a0].map((c) => mat({ color: c, roughness: 0.6 }));
    const ribbons = [0xf5d04a, 0xffffff, 0xd61f2a, 0x2c8a46].map(shiny);
    const gift = (gx: number, gy: number, gz: number, w: number, h: number, d: number, ry: number, i: number): void => {
      const paper = papers[i % papers.length]!, rib = ribbons[(i * 3 + 1) % ribbons.length]!;
      const c = Math.cos(ry), sn = Math.sin(ry);
      put(paper, new BoxGeometry(w, h, d), gx, gy + h / 2, gz, ry);
      put(rib, new BoxGeometry(w + 0.012, h + 0.012, Math.min(0.06, d * 0.2)), gx, gy + h / 2, gz, ry);
      put(rib, new BoxGeometry(Math.min(0.06, w * 0.2), h + 0.012, d + 0.012), gx, gy + h / 2, gz, ry);
      for (const s of [-1, 1]) {
        const bow = new TorusGeometry(0.05 + w * 0.06, 0.018, 6, 10);
        bow.rotateY(Math.PI / 2 + s * 0.5);
        put(rib, bow, gx + s * 0.04 * c, gy + h + 0.05, gz - s * 0.04 * sn, ry);
      }
    };
    // Inner ring on the raised grass (clear of the trunk and the lowest tier's skirt edge doesn't matter: they tuck under).
    const occupied: [number, number, number][] = [];
    const free = (px: number, pz: number, rad: number): boolean => occupied.every(([ox, oz, or]) => Math.hypot(px - ox, pz - oz) > rad + or);
    const dollSpots: number[] = [0.35, 1.9, 3.35, 4.6, 5.7]; // angles kept for the dolls on the low ring
    let gi = 0;
    for (const [ringR0, ringR1, gy, count] of [[1.4, rIn - 0.2, base, 32], [rIn + 0.35, rOut - 0.2, ringTop, 60]] as const) {
      for (let tries = 0, placed = 0; tries < 1500 && placed < count; tries++) {
        const a = rnd() * Math.PI * 2, rr = ringR0 + rnd() * (ringR1 - ringR0);
        if (gy === ringTop && dollSpots.some((da) => Math.abs(((a - da + 9.42) % 6.283) - 3.14) < 0.32)) continue;
        const w = 0.22 + rnd() * 0.3, d = 0.22 + rnd() * 0.3, h = 0.16 + rnd() * 0.3;
        const px = cx + Math.cos(a) * rr, pz = cz + Math.sin(a) * rr, rad = Math.hypot(w, d) / 2;
        if (!free(px, pz, rad)) continue;
        occupied.push([px, pz, rad]);
        placed++;
        gift(px, gy, pz, w, h, d, rnd() * Math.PI, gi++);
        if (rnd() < 0.3 && h < 0.3) { // a small one stacked on top
          const w2 = w * 0.6, d2 = d * 0.6, h2 = 0.12 + rnd() * 0.12;
          gift(px, gy + h, pz, w2, h2, d2, rnd() * Math.PI, gi++);
        }
      }
    }

    // Christmas dolls on the low ring between the presents, all facing out: a snowman, Santa, a reindeer, a nutcracker
    // soldier and a teddy bear in a Santa hat.
    const white = mat({ color: 0xfbfbf8, roughness: 0.7 }), black = mat({ color: 0x1b1b1b, roughness: 0.6 });
    const red = mat({ color: 0xc8102e, roughness: 0.6 }), skin = mat({ color: 0xf2c9a5, roughness: 0.7 });
    const brown = mat({ color: 0x7a4b2a, roughness: 0.8 }), orange = mat({ color: 0xf07a1a, roughness: 0.6 });
    const gold = shiny(0xd4a017), green = mat({ color: 0x1d7a3a, roughness: 0.6 }), blue = mat({ color: 0x1f3c8f, roughness: 0.6 });
    const noseRed = glow(0xff2020, 1.2), tan = mat({ color: 0xb98a5a, roughness: 0.85 });
    const dolls: ((px: number, py: number, pz: number, f: number) => void)[] = [
      (px, py, pz, f) => { // snowman
        const fx = Math.cos(f), fz = Math.sin(f);
        put(white, new SphereGeometry(0.3, 14, 10), px, py + 0.27, pz);
        put(white, new SphereGeometry(0.22, 14, 10), px, py + 0.68, pz);
        put(white, new SphereGeometry(0.16, 12, 9), px, py + 1.0, pz);
        put(black, new CylinderGeometry(0.15, 0.15, 0.02, 14), px, py + 1.14, pz);
        put(black, new CylinderGeometry(0.1, 0.1, 0.2, 14), px, py + 1.24, pz);
        put(red, new CylinderGeometry(0.102, 0.102, 0.04, 14), px, py + 1.17, pz);
        put(red, new TorusGeometry(0.17, 0.04, 6, 14).rotateX(Math.PI / 2), px, py + 0.86, pz);
        const nose = new ConeGeometry(0.03, 0.16, 6).rotateZ(-Math.PI / 2);
        put(orange, nose, px + fx * 0.22, py + 1.0, pz + fz * 0.22, -f);
        for (const s of [-1, 1]) put(black, new SphereGeometry(0.022, 6, 4), px + fx * 0.14 - fz * 0.06 * s, py + 1.05, pz + fz * 0.14 + fx * 0.06 * s);
        for (const k of [0.55, 0.68, 0.81]) put(black, new SphereGeometry(0.022, 6, 4), px + fx * (0.21 - Math.abs(k - 0.68) * 0.3), py + k, pz + fz * (0.21 - Math.abs(k - 0.68) * 0.3));
        for (const s of [-1, 1]) {
          const arm = new CylinderGeometry(0.015, 0.015, 0.4, 4).rotateZ(s * 1.0);
          put(brown, arm, px - fz * s * 0.33, py + 0.75, pz + fx * s * 0.33, -f - Math.PI / 2);
        }
      },
      (px, py, pz, f) => { // Santa
        const fx = Math.cos(f), fz = Math.sin(f);
        put(black, new BoxGeometry(0.18, 0.1, 0.12), px - fz * 0.09, py + 0.05, pz + fx * 0.09, -f);
        put(black, new BoxGeometry(0.18, 0.1, 0.12), px + fz * 0.09, py + 0.05, pz - fx * 0.09, -f);
        put(red, new CylinderGeometry(0.2, 0.28, 0.55, 14), px, py + 0.37, pz);
        put(white, new CylinderGeometry(0.285, 0.285, 0.06, 14), px, py + 0.13, pz);
        put(black, new CylinderGeometry(0.255, 0.255, 0.07, 14), px, py + 0.42, pz);
        put(gold, new BoxGeometry(0.08, 0.08, 0.03), px + fx * 0.255, py + 0.42, pz + fz * 0.255, -f);
        put(skin, new SphereGeometry(0.16, 12, 9), px, py + 0.78, pz);
        put(white, new SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55).scale(1, 1.25, 1), px + fx * 0.04, py + 0.75, pz + fz * 0.04);
        put(red, new ConeGeometry(0.16, 0.34, 12), px, py + 1.03, pz);
        put(white, new TorusGeometry(0.15, 0.04, 6, 14).rotateX(Math.PI / 2), px, py + 0.88, pz);
        put(white, new SphereGeometry(0.05, 8, 6), px, py + 1.21, pz);
        put(noseRed, new SphereGeometry(0.03, 6, 4), px + fx * 0.16, py + 0.8, pz + fz * 0.16);
        for (const s of [-1, 1]) put(red, new CylinderGeometry(0.06, 0.06, 0.38, 8).rotateX(s * 0.35), px - fz * s * 0.24, py + 0.45, pz + fx * s * 0.24, -f);
      },
      (px, py, pz, f) => { // reindeer, side-on to the path
        const fx = Math.cos(f), fz = Math.sin(f), sx = -fz, sz = fx; // body along the ring
        put(tan, new CapsuleGeometry(0.15, 0.45, 4, 10).rotateZ(Math.PI / 2), px, py + 0.5, pz, -f - Math.PI / 2);
        for (const [a, b] of [[-0.2, -0.09], [-0.2, 0.09], [0.2, -0.09], [0.2, 0.09]] as const)
          put(brown, new CylinderGeometry(0.035, 0.03, 0.42, 6), px + sx * a + fx * b, py + 0.21, pz + sz * a + fz * b);
        put(tan, new CylinderGeometry(0.07, 0.09, 0.3, 8).rotateX(0.5), px + sx * 0.3, py + 0.72, pz + sz * 0.3, -f);
        put(tan, new SphereGeometry(0.12, 10, 8), px + sx * 0.36, py + 0.9, pz + sz * 0.36);
        put(tan, new SphereGeometry(0.075, 8, 6), px + sx * 0.36 + fx * 0.11, py + 0.86, pz + sz * 0.36 + fz * 0.11);
        put(noseRed, new SphereGeometry(0.045, 8, 6), px + sx * 0.36 + fx * 0.19, py + 0.86, pz + sz * 0.36 + fz * 0.19);
        for (const s of [-1, 1]) {
          const bx = px + sx * (0.36 + 0.06 * s), bz = pz + sz * (0.36 + 0.06 * s);
          put(brown, new CylinderGeometry(0.015, 0.02, 0.26, 4).rotateZ(s * 0.35), bx, py + 1.1, bz, -f);
          put(brown, new CylinderGeometry(0.012, 0.012, 0.12, 4).rotateZ(-s * 0.6), bx + sx * s * 0.07, py + 1.15, bz + sz * s * 0.07, -f);
        }
        put(red, new TorusGeometry(0.1, 0.02, 6, 12).rotateX(Math.PI / 2 - 0.5), px + sx * 0.3, py + 0.7, pz + sz * 0.3, -f);
        put(gold, new SphereGeometry(0.035, 8, 6), px + sx * 0.3 + fx * 0.1, py + 0.64, pz + sz * 0.3 + fz * 0.1);
      },
      (px, py, pz, f) => { // nutcracker soldier
        const fx = Math.cos(f), fz = Math.sin(f);
        put(black, new BoxGeometry(0.28, 0.08, 0.2), px, py + 0.04, pz, -f);
        for (const s of [-1, 1]) put(blue, new CylinderGeometry(0.055, 0.055, 0.34, 8), px - fz * s * 0.07, py + 0.25, pz + fx * s * 0.07);
        put(red, new CylinderGeometry(0.15, 0.15, 0.36, 12), px, py + 0.6, pz);
        put(gold, new CylinderGeometry(0.152, 0.152, 0.04, 12), px, py + 0.45, pz);
        for (const k of [0.55, 0.64, 0.73]) put(gold, new SphereGeometry(0.02, 6, 4), px + fx * 0.15, py + k, pz + fz * 0.15);
        put(skin, new CylinderGeometry(0.11, 0.11, 0.2, 12), px, py + 0.88, pz);
        put(white, new BoxGeometry(0.06, 0.08, 0.16), px + fx * 0.1, py + 0.82, pz + fz * 0.1, -f);
        put(black, new CylinderGeometry(0.13, 0.12, 0.3, 12), px, py + 1.13, pz);
        put(gold, new CylinderGeometry(0.135, 0.135, 0.04, 12), px, py + 1.0, pz);
        put(red, new SphereGeometry(0.045, 8, 6), px + fx * 0.12, py + 1.22, pz + fz * 0.12);
        for (const s of [-1, 1]) put(red, new CylinderGeometry(0.045, 0.045, 0.3, 8), px - fz * s * 0.19, py + 0.6, pz + fx * s * 0.19);
      },
      (px, py, pz, f) => { // teddy bear in a Santa hat, sitting
        const fx = Math.cos(f), fz = Math.sin(f), sx = -fz, sz = fx;
        put(brown, new SphereGeometry(0.2, 12, 9).scale(1, 1.1, 0.9), px, py + 0.22, pz, -f);
        put(tan, new SphereGeometry(0.11, 10, 8), px + fx * 0.12, py + 0.22, pz + fz * 0.12);
        put(brown, new SphereGeometry(0.15, 12, 9), px, py + 0.52, pz);
        put(tan, new SphereGeometry(0.06, 8, 6), px + fx * 0.13, py + 0.49, pz + fz * 0.13);
        put(black, new SphereGeometry(0.025, 6, 4), px + fx * 0.185, py + 0.5, pz + fz * 0.185);
        for (const s of [-1, 1]) {
          put(brown, new SphereGeometry(0.055, 8, 6), px + sx * s * 0.11, py + 0.65, pz + sz * s * 0.11);
          put(black, new SphereGeometry(0.018, 6, 4), px + fx * 0.13 + sx * s * 0.05, py + 0.56, pz + fz * 0.13 + sz * s * 0.05);
          put(brown, new SphereGeometry(0.07, 8, 6), px + fx * 0.14 + sx * s * 0.11, py + 0.06, pz + fz * 0.14 + sz * s * 0.11);
          put(brown, new SphereGeometry(0.06, 8, 6), px + fx * 0.05 + sx * s * 0.19, py + 0.3, pz + fz * 0.05 + sz * s * 0.19);
        }
        put(red, new ConeGeometry(0.12, 0.24, 12).rotateZ(-0.3), px, py + 0.72, pz, -f);
        put(white, new TorusGeometry(0.115, 0.03, 6, 14).rotateX(Math.PI / 2), px, py + 0.63, pz);
        put(white, new SphereGeometry(0.04, 8, 6), px - fx * 0.07, py + 0.82, pz - fz * 0.07);
        put(green, new TorusGeometry(0.12, 0.025, 6, 12).rotateX(Math.PI / 2), px, py + 0.4, pz);
      },
    ];
    const dollR = (rIn + 0.15 + rOut) / 2;
    dolls.forEach((make, i) => {
      const a = dollSpots[i]!;
      make(cx + Math.cos(a) * dollR, ringTop, cz + Math.sin(a) * dollR, a);
    });

    for (const [m, geos] of parts) {
      const mesh = new Mesh(tracker.geometry(mergeGeometries(geos, false)!), m);
      mesh.castShadow = !(m as MeshStandardMaterial).transparent;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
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
  const glassDoor = (id: string, axis: 'x' | 'y', at: number, u0: number, u1: number, LEAF: number, toOpen: 1 | -1, frameM = alu): void => {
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
      for (const a of [a0 + 0.04, a1 - 0.04]) dbox(frameM, a - 0.04, a + 0.04, 0, TOPY, -0.05, 0.05);
      if (a1 - a0 > 0.6) dbox(frameM, (a0 + a1) / 2 - 0.04, (a0 + a1) / 2 + 0.04, 0, TOPY, -0.05, 0.05);
    }
    dbox(glassM, L0, L1, DH + 0.06, TOPY, -0.012, 0.012);
    dbox(frameM, u0, u1, DH, DH + 0.08, -0.05, 0.05); // transom bar
    dbox(frameM, u0, u1, TOPY - 0.06, TOPY, -0.05, 0.05);
    dbox(frameM, u0, u1, 0, 0.05, -0.05, 0.05);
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
      const stile = new Mesh(stileGeo, frameM), rail = new Mesh(edgeGeo, frameM), pull = new Mesh(pullGeo, frameM);
      const stile2 = new Mesh(stileGeo, frameM);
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
  // South: across the 穿廊, opening north (+Y = +v). In line with MA113's south wall (plan Y 19) facing the terrace
  // (使用者 2026-12-21：移到跟右邊那間教室靠我的那一面牆同一個水平面), no longer at the open stretch's end (Y 24.35).
  glassDoor('mgmt-glass:1', 'x', 19, PX0, PX1, 0.95, 1);
  // The whole opening on the 穿廊's east side where the stair-B lobby and the south corridor both leave it (plan
  // X 34.5, Y 53–58.75 before MA_NORTH_SHIFT), sealed wall to wall (使用者: 全封門), opening out into the 穿廊 (+X = −v).
  const blackM = mat({ color: 0x1b1c1e, roughness: 0.45, metalness: 0.5 });
  glassDoor('mgmt-glass:0', 'y', PX0 - 0.05, 53 + MA_NORTH_SHIFT, 58.75 + MA_NORTH_SHIFT, 0.9, -1, blackM);
  // The same black-framed glass goes on south to the corner pier (使用者照片 2026-12-22), closing the stair hall off from the
  // passage; its last bay, straight in front of stair B, is the automatic door (STAIR_DOOR, moved by autoDoors.ts).
  {
    const X = PX0 - 0.05, { y0: D0, y1: D1 } = STAIR_DOOR, E = 53 + MA_NORTH_SHIFT, N = 4;
    box(glassM, X - 0.012, X + 0.012, 0.05, TOPY, D1, E);
    box(glassM, X - 0.012, X + 0.012, DH + 0.08, TOPY, D0, D1); // over the door
    for (let k = 0; k <= N; k++) { const y = D1 + ((E - D1) * k) / N; box(blackM, X - 0.05, X + 0.05, 0, TOPY, y - 0.04, y + 0.04); }
    box(blackM, X - 0.05, X + 0.05, 0, TOPY, D0 - 0.08, D0);
    box(blackM, X - 0.05, X + 0.05, DH, DH + 0.08, D0, E);
    box(blackM, X - 0.05, X + 0.05, TOPY - 0.06, TOPY, D0, E);
    box(blackM, X - 0.05, X + 0.05, 0, 0.1, D1, E);
    box(blackM, X - 0.09, X + 0.09, DH - 0.04, DH + 0.12, D0, D1); // the door's track and sensor housing
    solid(X, TOPY / 2, (D1 + E) / 2, 0.06, TOPY / 2, (E - D1) / 2);
    // Inside, by the glass: black tables and benches, each one bent sheet that runs down to the floor at both ends.
    const wave = (x0: number, x1: number, y: number, w: number, h: number): void => {
      const T = 0.07, R = 0.16, sh = new Shape(), r = R - T;
      sh.moveTo(x0, 0); sh.lineTo(x0, h - R); sh.absarc(x0 + R, h - R, R, Math.PI, Math.PI / 2, true);
      sh.lineTo(x1 - R, h); sh.absarc(x1 - R, h - R, R, Math.PI / 2, 0, true); sh.lineTo(x1, 0);
      sh.lineTo(x1 - T, 0); sh.lineTo(x1 - T, h - R); sh.absarc(x1 - R, h - R, r, 0, Math.PI / 2, false);
      sh.lineTo(x0 + R, h - T); sh.absarc(x0 + R, h - R, r, Math.PI / 2, Math.PI, false); sh.lineTo(x0 + T, 0); sh.closePath();
      const m = new Mesh(tracker.geometry(new ExtrudeGeometry(sh, { depth: w, bevelEnabled: false, curveSegments: 6 }).translate(0, 0.08, y - w / 2)), blackM);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      solid((x0 + x1) / 2, 0.08 + h / 2, y, (x1 - x0) / 2, h / 2, w / 2);
    };
    for (const y of [56.1, 58.5]) {
      wave(31.75, 33.35, y, 0.75, 0.74);
      for (const s of [-1, 1]) wave(31.75, 33.35, y + s * 0.78, 0.4, 0.43);
    }
  }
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
    const { x: cx, y: cy } = BLUE_CHAIR;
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

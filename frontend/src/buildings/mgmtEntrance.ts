import { keepSeparate, mergeStatic } from '../core/staticMerge';
import { markNavPassable } from '../game/navGrid';
import {
  BoxGeometry,
  CanvasTexture,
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
  for (const ring of [
    // Notched at its north-west corner for 雲鄉's sunken colonnade (mgmtCourtyard POCK; see the next ring).
    [[41, 48 + MA_NORTH_SHIFT], [72.2, 48 + MA_NORTH_SHIFT - ((72.2 - 41) * 1.8) / 39], [72.2, 51.35], [80, 51.35], [80, 14], [64.5, 14], [64.5, 18], [61.5, 18], [61.5, 21], [54.5, 21], [54.5, 24.5], [41, 24.5]],
    // Cut back where the colonnade at 雲鄉's east end sinks into its pocket and the stair well goes down to the
    // amphitheatre (mgmtCourtyard POCK and WELL; in this plan frame X ≥ 74.8 north of Y 57, X ≥ 72.3 south of it;
    // 使用者街景 2026-12-17).
    [[62.3, 47.05 + MA_NORTH_SHIFT], [62.3, 72.4], [79.4, 72.6],
      [wellEdgeX(64.62), 64.62], [74.65, 64.62], [74.75, 57.05], [72.2, 57.05],
      [72.2, 46.2 + MA_NORTH_SHIFT + ((79.8 - 72.2) * 0.85) / 17.5]],
    // The lawn under the sky bridge, between this building's south block and 管理二館's stepped wing, from the
    // brick plaza's end out to the sidewalk (使用者 2026-12-05: 更換地板材質).
    // South edge 2.2 m further out since 管院轉正 2° (mgmtSite.ts) lifted the buildings off the sidewalk.
    [[80.05, 23.2], [80.05, -2.8], [94.4, -2.6], [94.3, 8.2], [94.8, 8.2], [94.7, 11.5], [98, 11.6], [98, 15.2], [104.8, 15.3], [104.7, 23.6]],
  ] as [number, number][][]) {
    const t = paverTex.clone();
    tracker.texture(t);
    t.needsUpdate = true;
    t.repeat.set(1 / 3.2, 1 / 3.2); // ShapeGeometry's UVs are its coordinates in metres
    const geo = new ShapeGeometry(new Shape(ring.map(([x, y]) => new Vector2(x, -y)))).rotateX(-Math.PI / 2);
    const m = new Mesh(tracker.geometry(geo), mat({ map: t, roughness: 0.9 }));
    m.position.y = 0.035;
    m.receiveShadow = true;
    g.add(m);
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
  // Behind (門口背面): a round planter of shrubs just out in the west court, a pale disc set in it.
  const BP = { x: PX1 + 2.6, y: SY, r: 1.7 };
  const bowl = new Mesh(tracker.geometry(new CylinderGeometry(BP.r, BP.r + 0.05, 0.5, 40)), curb);
  bowl.position.set(BP.x, 0.25, BP.y);
  const bush = new Mesh(tracker.geometry(new SphereGeometry(BP.r - 0.1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1)), hedge);
  bush.position.set(BP.x, 0.5, BP.y);
  const plate = new Mesh(tracker.geometry(new CylinderGeometry(0.55, 0.55, 0.05, 32).rotateX(-0.5)), stone);
  plate.position.set(BP.x + 0.2, 1.05, BP.y);
  g.add(bowl, bush, plate);
  solidCyl(BP.x, 0.5, BP.y, 0.5, BP.r);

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
  box(curb, B0, B1, 0, 0.4, BY0, BY0 + 0.2); box(curb, B0, B1, 0, 0.4, BY1 - 0.2, BY1);
  box(curb, B0, B0 + 0.2, 0, 0.4, BY0, BY1); box(curb, B1 - 0.2, B1, 0, 0.4, BY0, BY1);
  box(hedge, B0 + 0.2, B1 - 0.2, 0, 0.3, BY0 + 0.2, BY1 - 0.2);
  const bloom = new Mesh(tracker.geometry(new PlaneGeometry(B1 - B0 - 0.4, BY1 - BY0 - 0.4).rotateX(-Math.PI / 2)), mat({ map: flowerTex, roughness: 0.9 }));
  bloom.position.set((B0 + B1) / 2, 0.36, WC.axis);
  g.add(bloom);
  solid((B0 + B1) / 2, 0.2, WC.axis, (B1 - B0) / 2, 0.2, WC.bedHalf);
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
    trunks.push(new CylinderGeometry(0.17, 0.24, H, 10).translate(0, H / 2, 0).rotateZ(lean).translate(x, 0, y));
    const top = new Vector3(-Math.sin(lean) * H, Math.cos(lean) * H, 0);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + i;
      // A frond 3.2 m long, its tip drooping: two planes, the outer one bent down.
      const inner = new PlaneGeometry(1.6, 0.55).translate(0.8, 0, 0).rotateX(Math.PI / 2).rotateZ(0.25);
      const outer = new PlaneGeometry(1.7, 0.45).translate(0.85, 0, 0).rotateX(Math.PI / 2).rotateZ(-0.55).translate(1.55, 0.39, 0);
      for (const f of [inner, outer]) fronds.push(f.rotateY(a).translate(x + top.x, top.y, y));
    }
    solidCyl(x, H / 2, y, H / 2, 0.24);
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
    const rim = new Mesh(tracker.geometry(new CylinderGeometry(r, r, 0.45, 48, 1, true)), mat({ color: 0xe9e6df, roughness: 0.8, side: 2 }));
    rim.position.set(x, 0.225, y);
    const capRing = new Mesh(tracker.geometry(new CylinderGeometry(r, r, 0.02, 48).scale(1, 1, 1)), mat({ color: 0x6f6b66, roughness: 0.95 }));
    capRing.position.set(x, 0.4, y);
    const grassTop = new Mesh(tracker.geometry(new CylinderGeometry(r - 0.25, r - 0.25, 0.03, 48)), hedge);
    grassTop.position.set(x, 0.42, y);
    const trunk = new Mesh(tracker.geometry(new CylinderGeometry(0.1, 0.14, 2.2, 8)), mat({ color: 0x5b4636, roughness: 0.9 }));
    trunk.position.set(x, 0.4 + 1.1, y);
    const crown = new Mesh(tracker.geometry(new SphereGeometry(1.4, 12, 9).scale(1, 0.85, 1)), mat({ color: 0x467f37, roughness: 0.9, flatShading: true }));
    crown.position.set(x, 3.3, y);
    for (const m of [rim, capRing, grassTop, trunk, crown]) { m.castShadow = m.receiveShadow = true; g.add(m); }
    solidCyl(x, 0.3, y, 0.3, r);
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

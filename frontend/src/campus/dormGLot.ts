import { BoxGeometry, Color, ConeGeometry, CylinderGeometry, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, Vector3, type BufferGeometry, type InstancedMesh, type Material, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceTracker } from '../core/resources';
import { PARKED_REACH, instancedCells } from '../core/instanceCulling';
import type { RAPIER } from '../physics/physics';
import type { CampusData, Ring } from './campusTypes';
import { poly, rnd, type P } from './groundMesh';
import { quarterParts } from './quarterParts';
import { SCOOTER_COLOURS, scooterGeometry } from './scooterLots';
import { createStoneKit, wingRing, world, type Frame } from './stoneKit';

/**
 * 學生宿舍 G 區後方停車場（使用者 2026-12-27：原本那圈馬路改成停車場，照 Google 街景與俯視圖）：西側車道兩邊停汽車，
 * 往東四排機車格，東邊兩座長鐵皮棚（最東一排前面是藍線無障礙機車格），北端幾塊機車格，南邊再一區小棚；東緣矮水泥牆，
 * 中間留口接往小橋的步道。
 *
 * u roughly east, v toward the south, metres; the origin is the lot's north-west corner.
 */
const LOT: Frame = { o: [-112.1, 236.4], c: 0.9838, s: -0.1793 };
export const DORM_G_LOT = '學生宿舍 G 區後方停車場';

const ASPHALT: readonly P[] = [
  [-3.6, -4], [-3.6, 64], [8.6, 64], [8.6, 72], [-3.6, 72], [-3.6, 96.4], [22, 96.4], [24.4, 90], [24.4, 64], [36, 64], [36, -4.6], [4, -6], [1.6, -12.4], [-2.8, -9.4],
];
/** West lane, south lane, east lane, north lane: the loop cars and routes follow. */
const W = 2.5, E = 34, N = 4.7, S = 61.5, PATH = 47.6;

/** Double (two rows, noses out) and single scooter blocks: u, v0, v1, rows. */
const BLOCKS: readonly (readonly [u: number, v0: number, v1: number, rows: 1 | 2])[] = [
  [11.2, 9, 55.4, 1], [15.2, 9, 55.4, 2], [22, 9, 58.6, 2], [28, 9, 26.6, 2], [28, 28, 58.6, 1],
  [14.6, -3.6, 2.4, 2], [20.6, -3.6, 2.4, 2], [26.6, -3.6, 2.4, 2],
  [10.6, 65, 71, 2], [16.6, 65, 71, 2],
  [-2.6, 74, 95.6, 2], [6, 74, 95.6, 2], [13, 74, 95.6, 2], [19.4, 74, 89.6, 2],
];
const LEN = 2, BAY = 0.92;
/** Sheet roofs: u0, u1, v0, v1, height. */
const SHEDS: readonly (readonly [number, number, number, number, number])[] = [
  [21.7, 26.3, 28, 59, 2.7], [27.7, 32.3, 28, 59, 2.7], [-2.9, 1.7, 73.6, 96, 2.3], [5.7, 10.3, 73.6, 96, 2.3], [12.7, 17.3, 73.6, 96, 2.3], [19.1, 23.7, 73.6, 90, 2.3],
];
const CAR0 = 9, CAR = 2.6, CARS = 18;
/** Kerbed beds with trees at the heads of the rows. */
const BEDS: readonly (readonly [number, number, number, number])[] = [[6, 7, 13, 8.7], [19.7, 7, 21.6, 8.7], [6, 56.2, 12.6, 58], [18.8, 56.4, 21.2, 58.6]];

/** The OSM loop of service road becomes the lot's lanes (hidden: laid here), its footpath starts at the east wall's gap. */
export function reshapeDormGLot(campus: CampusData): void {
  const near = (r: CampusData['roads'][number], i: number, x: number, z: number): boolean => Math.hypot(r.points[i]! - x, r.points[i + 1]! - z) < 0.5;
  const loop = campus.roads.find((r) => r.kind === 'service' && near(r, 0, -121.36, 214.14) && r.points.length > 8);
  if (!loop) return;
  const p = (u: number, v: number): P => world(LOT, u, v), mouth = loop.points.slice(2, 4);
  loop.points = loop.points.slice(0, 4);
  campus.roads.push({ ...loop, hidden: true, points: [...mouth, ...p(W, N), ...p(W, S), ...p(E, S), ...p(E, PATH), ...p(E, N), ...p(W, N)] });
  for (const r of campus.roads) if (r.kind === 'walkway' && near(r, 0, -91.18, 288.16)) { r.points.splice(0, 2, ...p(36.4, PATH)); r.noBollards = true; }
  campus.roads.push({ kind: 'walkway', width: 2.4, hidden: true, noBollards: true, points: [...p(E, PATH), ...p(36.4, PATH)] } as CampusData['roads'][number]);
}

const rect = (u0: number, v0: number, u1: number, v1: number): Ring => wingRing(LOT, [u0, v0, u1, v1, 0]);
export const dormGLotRing = (): Ring => ASPHALT.flatMap(([u, v]) => world(LOT, u, v));
/** Rows of vehicles and beds: routes keep to the lanes. */
export const dormGLotBlockers = (): Ring[] => [
  ...BLOCKS.map(([u, v0, v1, rows]) => rect(u, v0, u + LEN * rows, v1)), ...BEDS.map((b) => rect(...b)),
  rect(5.8, CAR0, 10.8, CAR0 + CARS * CAR), rect(-3.4, 9, -1, 58),
];
export const dormGLotClearings = (): Ring[] => [rect(-5, -8, 38, 66), rect(-5, 62, 26, 98), rect(-4, -14, 5, -4)];

export function createDormGLot(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const kit = createStoneKit(scene, physics, tracker), g = kit.site(LOT, DORM_G_LOT), { M, std, canvas } = kit;
  const { concrete, white, words, shrubs } = quarterParts(kit);
  const over = { polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 };
  const paint = std(0xe9e9e4, over), blue = std(0x4b93c4, over), navy = std(0x27395f), sheet = std(0xb4bdb4, { roughness: 0.5, metalness: 0.3 }), post = std(0x8e9a92, { roughness: 0.5, metalness: 0.4 }), cone = std(0xd9552f);
  const chair = (ground: string | null): MeshStandardMaterial => std(0xffffff, { ...over, transparent: !ground, alphaTest: ground ? 0 : 0.4, map: canvas(128, 128, (q) => {
    if (ground) { q.fillStyle = ground; q.fillRect(0, 0, 128, 128); }
    q.strokeStyle = q.fillStyle = '#f2f2ee'; q.lineWidth = 9; q.lineCap = q.lineJoin = 'round';
    if (!ground) q.strokeRect(6, 6, 116, 116);
    q.beginPath(); q.arc(52, 26, 8, 0, 7); q.fill();
    q.beginPath(); q.moveTo(53, 42); q.lineTo(56, 70); q.lineTo(82, 70); q.lineTo(92, 98); q.lineTo(102, 94); q.stroke();
    q.beginPath(); q.arc(58, 82, 24, 0.5, 4.1); q.stroke();
  }) });
  const mark = chair(null), sign = chair('#27395f');

  g.add(poly(ASPHALT, 0.05, 1), M.tar, 0, 0, 0, 0, false);

  // Painted lines, gathered into one mesh per colour.
  const white1: BufferGeometry[] = [], blue1: BufferGeometry[] = [];
  const stripe = (u0: number, v0: number, u1: number, v1: number, w = 0.09, list = white1): void => {
    const l = Math.hypot(u1 - u0, v1 - v0);
    list.push(new PlaneGeometry(l + w, w).rotateX(-Math.PI / 2).rotateY(-Math.atan2(v1 - v0, u1 - u0)).translate((u0 + u1) / 2, 0.062, (v0 + v1) / 2));
  };

  // Cars: bays off the west lane, and a kerbside row along the west fence.
  let id = 0;
  for (let i = 0; i <= CARS; i++) {
    const v = CAR0 + i * CAR;
    stripe(5.8, v, 10.8, v);
    if (i < CARS && rnd(i + 3) < 0.82) kit.car(g, 8.3 + (rnd(i) - 0.5) * 0.4, v + CAR / 2, rnd(i + 40) < 0.7 ? Math.PI : 0, id++);
  }
  stripe(10.8, CAR0, 10.8, CAR0 + CARS * CAR);
  for (let i = 0; i <= 8; i++) {
    const v = 9.4 + i * 6;
    stripe(-3.3, v, -1, v);
    if (i < 8 && rnd(i + 17) < 0.75) kit.car(g, -2.2, v + 3, -Math.PI / 2, id++);
  }
  stripe(-1, 9.4, -1, 57.4);

  // Scooters: noses toward the block's middle line, tails to the lane.
  const places: Matrix4[] = [], tints: Color[] = [], up = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
  for (const [u, v0, v1, rows] of BLOCKS) {
    const n = Math.floor((v1 - v0) / BAY);
    for (let r = 0; r < rows; r++) {
      const a = u + r * LEN, mid = a + LEN / 2, nose = rows === 2 && r === 1 ? -1 : 1;
      stripe(a, v0, a, v0 + n * BAY); if (r === rows - 1) stripe(a + LEN, v0, a + LEN, v0 + n * BAY);
      let from = -1;
      for (let i = 0; i <= n; i++) {
        const v = v0 + i * BAY, k = rnd(u * 3.1 + r * 57 + i * 1.7 + v0);
        stripe(a, v, a + LEN, v, 0.07);
        const taken = i < n && k < 0.78;
        if (taken) {
          const [x, z] = world(LOT, mid + (k - 0.4) * 0.3, v + BAY / 2), [tx, tz] = world(LOT, mid + (k - 0.4) * 0.3 + nose, v + BAY / 2 + (rnd(i + u) - 0.5) * 0.16);
          places.push(new Matrix4().compose(new Vector3(x, 0.05, z), new Quaternion().setFromAxisAngle(up, Math.atan2(tx - x, tz - z)), one));
          tints.push(new Color(SCOOTER_COLOURS[Math.floor(rnd(i * 5 + u + r) * SCOOTER_COLOURS.length)]!));
          if (from < 0) from = i;
        } else if (from >= 0) { g.solid(mid, v0 + ((from + i) / 2) * BAY, 1.5, 1.1, (i - from) * BAY - 0.2); from = -1; }
      }
    }
  }
  // Accessible scooter bays along the east shed's open side, blue lines, a cone or two.
  for (let i = 0; i <= 13; i++) {
    const v = 28 + i * 2.3;
    stripe(30.2, v, 32.4, v, 0.1, blue1);
    if (i < 13) g.add(new PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2), mark, 31.3, 0.064, v + 1.15, Math.PI / 2, false);
    if (i % 3 === 1) { g.add(new ConeGeometry(0.17, 0.65, 10), cone, 32, 0.4, v); g.box(31.8, v - 0.2, 32.2, v + 0.2, 0.05, 0.1, cone); }
    if (i % 2 === 0 && i < 13) for (const k of [-1, 1]) g.add(new PlaneGeometry(0.7, 0.5), sign, 32.2 + k * 0.02, 2.2, v + 1.15, (k * Math.PI) / 2, false);
  }
  stripe(32.4, 28, 32.4, 57.9, 0.12, blue1); stripe(30.2, 28, 30.2, 57.9, 0.1, blue1);
  for (const [list, mat] of [[white1, paint], [blue1, blue]] as const) { g.add(mergeGeometries(list)!, mat, 0, 0, 0, 0, false); for (const q of list) q.dispose(); }

  // Sheds: a slightly pitched ribbed sheet on two rows of posts, gutter along the eaves.
  for (const [u0, u1, v0, v1, h] of SHEDS) {
    const w = u1 - u0, mid = (u0 + u1) / 2, tilt = 0.05;
    g.add(new BoxGeometry(w, 0.06, v1 - v0).rotateZ(tilt), sheet, mid, h + 0.16, (v0 + v1) / 2);
    for (let v = v0 + 0.3; v < v1; v += 0.6) g.add(new BoxGeometry(w, 0.05, 0.05).rotateZ(tilt), sheet, mid, h + 0.21, v, 0, false);
    for (const u of [u0 + 0.12, u1 - 0.12]) {
      const y = h + (u - mid) * tilt;
      g.box(u - 0.07, v0, u + 0.07, v1, y - 0.06, y + 0.12, post);
      const n = Math.round((v1 - v0) / 4.4);
      for (let i = 0; i <= n; i++) { const v = v0 + 0.2 + ((v1 - v0 - 0.4) * i) / n; g.box(u - 0.06, v - 0.06, u + 0.06, v + 0.06, 0, y, post, true); }
    }
  }

  // Low wall on the stream side with a gap for the path to the bridge; the grass beds.
  for (const [a, b] of [[-4.6, PATH - 1.6], [PATH + 1.6, 64]] as const) g.box(36, a, 36.3, b, 0, 0.45, concrete, true);
  g.box(24.4, 64, 36.3, 64.3, 0, 0.45, concrete, true);
  const leaf = tracker.material(mats.canopy.clone()); leaf.color.setHex(0x5f8b3f);
  const plant = (u: number, v: number, s: number): void => { for (const [geo, q] of [[tree.trunk, mats.trunk], [tree.canopy, leaf]] as const) g.add(geo.clone(), q, u, 0, v, u * 2 + v).scale.setScalar(s); g.solid(u, v, 0.5 * s, 3, 0.5 * s); };
  for (const [u0, v0, u1, v1] of BEDS) {
    g.box(u0, v0, u1, v1, 0, 0.17, concrete, true); g.box(u0 + 0.14, v0 + 0.14, u1 - 0.14, v1 - 0.14, 0.1, 0.22, M.hedge);
    shrubs(g, u0 + 0.3, v0 + 0.3, u1 - 0.3, v1 - 0.3, Math.round((u1 - u0) * 2), 0.4, 0.32);
    if (u1 - u0 > 4) { plant(u0 + 1.6, (v0 + v1) / 2, 0.75); plant(u1 - 1.6, (v0 + v1) / 2, 0.68); } else plant((u0 + u1) / 2, (v0 + v1) / 2, 0.7);
  }
  for (const [u, v, s] of [[1.6, 68, 1.4], [6, 67.6, 1.1], [-2, 68.4, 1], [39.6, 8, 1.2], [40, 20, 1.3], [39.4, 33, 1.15], [39.8, 56, 1.1], [28, 68, 1.2], [29.4, 78, 1.15], [20, -8.4, 1.2], [28, -8, 1.1], [35, -8.4, 1.2], [11, -9.6, 1.1]] as const) plant(u, v, s);

  // Globe lamps and the sign at the way in.
  for (const [u, v] of [[36.8, 14], [36.8, 38], [36.8, 60], [9.6, 7.9], [9.4, 57.1], [10, 72.6]] as const) { g.add(new CylinderGeometry(0.05, 0.07, 3.4, 10), M.dark, u, 1.7, v); g.add(new SphereGeometry(0.24, 14, 10), white, u, 3.55, v, 0, false); g.solid(u, v, 0.2, 3.4, 0.2); }
  const board = words(1.7, 1, [['P', 0.5, 0.32], ['汽機車停車場', 0.2, 0.76]], '#ffffff', '#1f5fa8');
  g.box(4.95, -5.05, 5.05, -4.95, 0, 2.2, post, true); g.box(4.15, -5.03, 5.85, -4.97, 1.7, 2.7, navy);
  for (const k of [-1, 1]) g.add(new PlaneGeometry(1.7, 1), board, 5, 2.2, -5 + k * 0.035, k < 0 ? Math.PI : 0, false);

  const { body, dark } = scooterGeometry(), meshes: InstancedMesh[] = [
    ...instancedCells(scene, tracker.geometry(body), tracker.material(new MeshStandardMaterial({ roughness: 0.45, metalness: 0.2 })), places, tints, PARKED_REACH),
    ...instancedCells(scene, tracker.geometry(dark), tracker.material(new MeshStandardMaterial({ color: 0x24262a, roughness: 0.7 })), places, null, PARKED_REACH),
  ];
  for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
  const built = kit.finish();
  return { dispose(): void { for (const m of meshes) m.removeFromParent(); built.dispose(); } };
}

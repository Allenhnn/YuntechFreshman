import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, type Material, type Scene } from 'three';
import { mergeStatic } from '../core/staticMerge';
import type { ResourceTracker } from '../core/resources';
import { RAPIER } from '../physics/physics';
import type { CampusData, CampusRoad, Ring } from './campusTypes';
import { band, poly, type P } from './groundMesh';
import { GUTTER_W, drainMaterials } from './roadDrains';

/**
 * 管院西南角的彎道（使用者 2026-12-27：路口支離破碎，修順）：環校道路從北邊下來轉向東接北環路，學人宿舍的車道從西邊穿過人行道接進彎道，
 * 南邊是植草磚停車場的通道 C。路、導航改走同一條圓弧（`relayMgmtCorner`），路面、緣石、側溝、兩側人行道一次鋪成（`createMgmtCorner`）。
 *
 * An arm runs away from the corner: `p` is where the hand-laid ground stops. Offsets are metres to the right of `u`.
 */
interface Arm { p: P; u: P; half: number }
const unit = (x: number, z: number): P => { const l = Math.hypot(x, z); return [x / l, z / l]; };
const NORTH: Arm = { p: [-250.14, -121], u: unit(-18.72, -104), half: 4 };
const EAST: Arm = { p: [-212.5, -109.17], u: unit(147.9, -30.1), half: 5.25 };
const LOT: Arm = { p: [-221.67, -94], u: unit(3.7, 21.9), half: 4 };
const at = (a: Arm, s: number, off: number): P => [a.p[0] + a.u[0] * s - a.u[1] * off, a.p[1] + a.u[1] * s + a.u[0] * off];
const along = (a: Arm, [x, z]: P): number => (x - a.p[0]) * a.u[0] + (z - a.p[1]) * a.u[1];
const offset = (a: Arm, [x, z]: P): number => -(x - a.p[0]) * a.u[1] + (z - a.p[1]) * a.u[0];
/** Where two offset lines meet. */
const meet = (a: Arm, oa: number, b: Arm, ob: number): P => {
  const p = at(a, 0, oa), q = at(b, 0, ob), k = ((q[0] - p[0]) * b.u[1] - (q[1] - p[1]) * b.u[0]) / (a.u[0] * b.u[1] - a.u[1] * b.u[0]);
  return [p[0] + a.u[0] * k, p[1] + a.u[1] * k];
};
/** Rounded corner between two lines, from the first to the second; `da`, `db` = −1 where the corner opens against the arm's direction. */
function fillet(a: Arm, oa: number, b: Arm, ob: number, r: number, n: number, da = 1, db = 1): { pts: P[]; o: P } {
  const i = meet(a, oa, b, ob), ua: P = [a.u[0] * da, a.u[1] * da], ub: P = [b.u[0] * db, b.u[1] * db];
  const half = Math.acos(ua[0] * ub[0] + ua[1] * ub[1]) / 2, t = r / Math.tan(half), m = unit(ua[0] + ub[0], ua[1] + ub[1]), k = r / Math.sin(half);
  const o: P = [i[0] + m[0] * k, i[1] + m[1] * k], a0 = Math.atan2(i[1] + ua[1] * t - o[1], i[0] + ua[0] * t - o[0]);
  let turn = Math.atan2(i[1] + ub[1] * t - o[1], i[0] + ub[0] * t - o[0]) - a0;
  while (turn > Math.PI) turn -= 2 * Math.PI; while (turn < -Math.PI) turn += 2 * Math.PI;
  return { pts: Array.from({ length: n + 1 }, (_, j): P => [o[0] + Math.cos(a0 + (turn * j) / n) * r, o[1] + Math.sin(a0 + (turn * j) / n) * r]), o };
}
const R_OUT = 16, R_IN = 9, R_LOT = 5, KERB_W = 0.15, WALK = 2.65, WALK_E = 2.1;
const [HN, HE, HL] = [NORTH.half, EAST.half, LOT.half];
/** Kerb lines, `d` metres behind the road's edge. */
const outer = (d = 0): P[] => [at(NORTH, 0, -HN - d), ...fillet(NORTH, -HN - d, EAST, HE + d, R_OUT + d, 40).pts, ...fillet(EAST, HE + d, LOT, HL + d, R_LOT - d, 14, -1).pts, at(LOT, 0, HL + d)];
const inner = (d = 0): P[] => [at(NORTH, 0, HN + d), ...fillet(NORTH, HN + d, EAST, -HE - d, R_IN - d, 28).pts, at(EAST, 0, -HE - d)];
const lotEast = (d = 0): P[] => [at(EAST, 0, HE + d), ...fillet(EAST, HE + d, LOT, -HL - d, R_LOT - d, 14).pts, at(LOT, 0, -HL - d)];

/** Centre lines: round the bend, and the lane from the staff houses. */
const CROSS = meet(EAST, 0, LOT, 0), BEND = fillet(NORTH, 0, EAST, 0, 12.5, 8).pts, JOIN = BEND[4]!;
const LANE: Arm = { p: [-253, -98.63], u: unit(82.4, -18.3), half: 2.45 };
const LANE_W = LANE.half * 2;
const OUT_O = fillet(NORTH, -HN, EAST, HE, R_OUT, 4).o;
/** Angle round the outer bend where a line of the lane meets radius `r`. */
const laneAngle = (off: number, r: number): number => {
  const [x, z] = at(LANE, 0, off), dx = x - OUT_O[0], dz = z - OUT_O[1], b = dx * LANE.u[0] + dz * LANE.u[1], k = -b - Math.sqrt(b * b - (dx * dx + dz * dz - r * r));
  return Math.atan2(dz + LANE.u[1] * k, dx + LANE.u[0] * k);
};
const round = (phi: number, r: number): P => [OUT_O[0] + Math.cos(phi) * r, OUT_O[1] + Math.sin(phi) * r];
/** The lane's mouth on the outer bend (angles, south to north), a little wider than the lane. */
const MOUTH = [laneAngle(LANE.half, R_OUT + WALK) - 0.12, laneAngle(-LANE.half, R_OUT + WALK) + 0.12] as const;

/**
 * 環校道路北端的彎道（使用者 2026-12-27：凌亂破碎，修順）：一樣改走一條圓弧，路面、側溝、緣石、兩側人行道一次鋪成。
 * SOUTHWARD runs down past the staff houses, EASTWARD along the north side; the outer bend is on the right of the first and the left of the second.
 * 東北角的彎道（使用者 2026-12-28：縫縫補補）一樣做法：TO_WEST 沿北側往西、TO_SOUTH 往南；內側沒有緊貼路緣的人行道，彎中間一條斑馬線接草地上的步道。
 */
interface Bend { a: Arm; b: Arm; /** Footpath along the inner kerb too. */ inside: boolean; /** 斑馬線: angle round the bend's centre. */ cross?: number }
const SOUTHWARD: Arm = { p: [-271.6, -239.9], u: unit(2.9, 15.7), half: 4 }, EASTWARD: Arm = { p: [-245, -276.15], u: unit(41.9, -8.2), half: 4 }, R_BEND = 16, FOOT = 5.4;
const TO_WEST: Arm = { p: [295, -375.28], u: unit(-167.8, 32.6), half: 4 }, TO_SOUTH: Arm = { p: [321.5, -353.2], u: unit(7.1, 44), half: 4 };
const NW: Bend = { a: SOUTHWARD, b: EASTWARD, inside: true }, NE: Bend = { a: TO_WEST, b: TO_SOUTH, inside: false, cross: -1.05 };
const bendLine = ({ a, b }: Bend, off: number, n: number): P[] => [at(a, 0, off), ...fillet(a, off, b, -off, R_BEND + off, n).pts, at(b, 0, -off)];
const bendCentre = ({ a, b }: Bend): P => fillet(a, 0, b, 0, R_BEND, 4).o;
const polar = (o: P, phi: number, r: number): P => [o[0] + Math.cos(phi) * r, o[1] + Math.sin(phi) * r];

const flat = (r: readonly P[]): number[] => r.flatMap(([x, z]) => [x, z]);
const near = (r: CampusRoad, i: number, x: number, z: number): boolean => Math.hypot(r.points[i]! - x, r.points[i + 1]! - z) < 0.6;
const indexOf = (r: CampusRoad, x: number, z: number): number => { for (let i = 0; i < r.points.length; i += 2) if (near(r, i, x, z)) return i; return -1; };

/** Runs after the other road fixes. */
export function relayMgmtCorner(campus: CampusData): void {
  const car = (x: number, z: number): CampusRoad | undefined => campus.roads.find((r) => r.kind !== 'walkway' && indexOf(r, x, z) >= 0), foot = (x: number, z: number, x2: number, z2: number): CampusRoad | undefined => campus.roads.find((r) => r.kind === 'walkway' && indexOf(r, x, z) >= 0 && indexOf(r, x2, z2) >= 0);
  const ring = campus.roads.find((r) => r.kind === 'service' && indexOf(r, -250, -120.2) > 0), east = car(-216.3, -108.4), lot = car(-223.6, -105.4), lane = car(-250.9, -99.1);
  const south = foot(-222.6, -100.4, -254.1, -119.3), north = foot(-234.6, -115.4, -266.3, -240.8), kerb = foot(-234.6, -115.4, -223.4, -113.3), lawn = foot(-70.8, -148.8, -234.6, -115.4);
  if (!ring || !east || !lot || !lane || !south || !north || !kerb || !lawn) { console.warn('管院西南角：找不到原本的路，沒有重排'); return; }
  const hide = { hidden: true } as const, tail = (r: CampusRoad, x: number, z: number, skip = 0): number[] => r.points.slice(indexOf(r, x, z) + skip), head = (r: CampusRoad, x: number, z: number): number[] => r.points.slice(0, indexOf(r, x, z));
  const n = at(NORTH, 0, 0), sw = at(NORTH, 0, -HN - 1.4), se = at(EAST, 0, HE + 1.4), nw = at(NORTH, 0, HN + 1.4), ne = at(EAST, 0, -HE - 1.05);
  // The path through the lawn runs on to the inner footpath.
  const l0: P = [-234.6, -115.4], lu = unit(-163.8, 33.4), knot = meet(NORTH, HN + 1.4, { p: l0, u: lu, half: 0 }, 0);
  const inside = fillet(NORTH, HN + 1.4, EAST, -HE - 1.05, R_IN - 1.4, 6).pts.filter((p) => along(NORTH, p) < along(NORTH, knot) - 0.5);
  const lawnPts = near(lawn, lawn.points.length - 2, l0[0], l0[1]) ? [...lawn.points, ...knot] : [...knot, ...lawn.points];
  const swap = new Map<CampusRoad, CampusRoad[]>([
    [ring, [{ ...ring, points: [...head(ring, -250, -120.2), ...n] }, { ...ring, ...hide, points: flat([n, ...BEND, CROSS]) }]],
    [east, [{ ...east, points: [...CROSS, ...tail(east, -216.3, -108.4)] }]],
    [lot, [{ ...lot, points: [...CROSS, ...tail(lot, -223.6, -105.4)] }]],
    [lane, [{ ...lane, width: LANE_W, points: [...head(lane, -250.9, -99.1), ...LANE.p] }, { ...lane, width: LANE_W, ...hide, points: flat([LANE.p, at(LANE, 4.5, 0), JOIN]) }]],
    [south, [{ ...south, points: [...head(south, -222.6, -100.4), ...se] }, { ...south, ...hide, points: flat([se, ...fillet(NORTH, -HN - 1.4, EAST, HE + 1.4, R_OUT + 1.4, 8).pts.reverse(), sw]) }, { ...south, points: [...sw, ...tail(south, -254.1, -119.3, 2)] }]],
    [north, [{ ...north, ...hide, points: flat([ne, ...inside.reverse(), knot, nw]) }, { ...north, points: [...nw, ...tail(north, -244.8, -119, 2)] }]],
    [kerb, [{ ...kerb, points: [...ne, ...tail(kerb, -223.4, -113.3, 2)] }]],
    [lawn, [{ ...lawn, points: lawnPts }]],
  ]);
  // Two stubs the user took out: the footpath to the staff houses and the short road into the grass opposite 管理三館.
  const gone = new Set([foot(-306.9, -276.2, -271.6, -263.7), campus.roads.find((r) => r.kind === 'service' && near(r, 0, -271.6, -239.9) && r.points.length <= 6)]);
  campus.roads = campus.roads.flatMap((r) => swap.get(r) ?? (gone.has(r) ? [] : [r]));
  // The ring road's north bend. The outer footpath ran partly over the asphalt from there on: it now keeps beside the road until the two part.
  const bend = campus.roads.find((r) => r.kind === 'service' && indexOf(r, -265.8, -270.5) > 0), wide = foot(-279.7, -259.9, -265.7, -275.8), close = foot(-266.6, -260.7, -255.9, -268.4);
  if (bend && wide && close) {
    const parts = new Map<CampusRoad, CampusRoad[]>([
      [bend, [{ ...bend, points: [...head(bend, -256, -274), ...at(EASTWARD, 0, 0)] }, { ...bend, ...hide, points: flat(bendLine(NW, 0, 8).reverse()) }, { ...bend, points: [...at(SOUTHWARD, 0, 0), ...tail(bend, -268.7, -224.2)] }]],
      [wide, [{ ...wide, points: [...head(wide, -279.3, -255.1), ...at(SOUTHWARD, 0, FOOT)] }, { ...wide, ...hide, points: flat(bendLine(NW, FOOT, 8)) }, { ...wide, points: [...at(EASTWARD, 0, -FOOT), -176.4, -295.3, -130, -302.4, ...tail(wide, -265.7, -275.8, 2)] }]],
      [close, [{ ...close, points: [...head(close, -266.3, -240.8), ...at(SOUTHWARD, 0, -FOOT)] }, { ...close, ...hide, points: flat(bendLine(NW, -FOOT, 8)) }, { ...close, points: [...at(EASTWARD, 0, FOOT), ...tail(close, -255.9, -268.4, 2)] }]],
    ]);
    campus.roads = campus.roads.flatMap((r) => parts.get(r) ?? [r]);
  } else console.warn('環校道路北端彎道：找不到原本的路，沒有重排');
  // The north-east bend: the outer footpath ran over the asphalt here too, all the way down to the car park's lane.
  const turn = campus.roads.find((r) => r.kind === 'service' && indexOf(r, 319.5, -365.6) > 0), rim = foot(314.5, -378, 327.8, -340.7), over = foot(306.1, -367.6, 309.8, -375), court = campus.roads.find((r) => r.kind === 'walkway' && r.hidden && near(r, 0, 327.8, -340.7));
  if (turn && rim && over) {
    const o = bendCentre(NE), kerbAt = polar(o, NE.cross!, R_BEND - 4 - KERB_W), far = polar(o, NE.cross!, R_BEND + FOOT), mid = at(TO_SOUTH, 12.6, -FOOT);
    // The crossing's far end is a vertex of the outer footpath, so the two join for the navigation.
    const angle = (p: P): number => Math.atan2(p[1] - o[1], p[0] - o[0]), arc = bendLine(NE, FOOT, 8), k = arc.findIndex((p, i) => i > 0 && angle(p) > NE.cross!);
    arc.splice(k, 0, far);
    const parts = new Map<CampusRoad, CampusRoad[]>([
      [turn, [{ ...turn, points: [...head(turn, 319.5, -365.6), ...at(TO_SOUTH, 0, 0)] }, { ...turn, ...hide, points: flat(bendLine(NE, 0, 8).reverse()) }, { ...turn, points: [...at(TO_WEST, 0, 0), ...tail(turn, 301.8, -376.6, 2)] }]],
      [rim, [{ ...rim, points: [...head(rim, 302.3, -383.6), 280, -379.28, ...at(TO_WEST, 0, FOOT)] }, { ...rim, ...hide, points: flat(arc) }, { ...rim, points: [...at(TO_SOUTH, 0, -FOOT), ...mid, 331.93, -322.46, ...tail(rim, 338.4, -287.9)] }]],
      [over, [{ ...over, points: [...head(over, 309.8, -375), ...kerbAt] }, { ...over, ...hide, noBollards: true, points: [...kerbAt, ...far] }]],
    ]);
    campus.roads = campus.roads.flatMap((r) => parts.get(r) ?? [r]);
    if (court) court.points.splice(0, 2, ...mid); // the way to the tennis courts starts on that footpath
  } else console.warn('環校道路東北彎道：找不到原本的路，沒有重排');
  // The winding path south of the car park stops at its kerb: joined for the navigation, which would otherwise cut straight through the fence.
  campus.roads.push({ kind: 'walkway', width: 2, noBollards: true, ...hide, points: [-218.4, -64.8, -218.4, -69.1] });
}

/** Ground laid here: no drains or kerbs from the road builder, no scattered trees. */
export const mgmtCornerGround = (): Ring[] => [flat([at(NORTH, 0, -8), ...fillet(NORTH, -8, EAST, HE + 4, R_OUT + 4, 8).pts.slice(0, -1), at(LOT, 0, 8), at(LOT, 0, -8), at(EAST, 0, HE + 4), at(EAST, 0, -9), at(NORTH, 0, 8)]), ...[NW, NE].map((b) => flat([...bendLine(b, 8, 10), ...bendLine(b, -8, 8).reverse()]))];

const Y = { lane: 0.046, asphalt: 0.05, gutter: 0.058, mark: 0.066 }, KERB_H = 0.12, TOP = 0.2, LOW = 0.065;

export function createMgmtCorner(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, mats: { road: MeshStandardMaterial; walkway: MeshStandardMaterial }): { dispose(): void } {
  const root = new Group(); root.name = '管院西南角彎道'; scene.add(root);
  const colliders: RAPIER.Collider[] = [];
  const forward = (n: number): { polygonOffset: true; polygonOffsetFactor: number; polygonOffsetUnits: number } => ({ polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -2 * n });
  const own = (m: MeshStandardMaterial, n: number): MeshStandardMaterial => Object.assign(tracker.material(m), forward(n));
  const asphalt = own(mats.road.clone(), 6), slabs = own(mats.walkway.clone(), 7), pale = own(new MeshStandardMaterial({ color: new Color(0xc4c0b5), roughness: 0.9, side: DoubleSide }), 7), white = own(new MeshStandardMaterial({ color: new Color(0xeeeeea), roughness: 0.75 }), 9), drain = drainMaterials(tracker, 8);
  const red = own(new MeshStandardMaterial({ color: new Color().setRGB(0.78, 0.16, 0.14), roughness: 0.85, side: DoubleSide }), 8);
  const add = (geo: BufferGeometry, mat: Material): void => { const m = new Mesh(tracker.geometry(geo), mat); m.receiveShadow = true; root.add(m); };
  /** Surface between two lines with its own height at every point; UVs in world metres / 2, like the campus footpaths. */
  const strip = (a: readonly P[], ha: readonly number[], b: readonly P[], hb: readonly number[]): BufferGeometry => {
    const g = band(a, b, 0, 0), p = g.attributes.position as BufferAttribute, uv = g.attributes.uv as BufferAttribute;
    a.forEach((_, i) => { p.setY(i * 2, ha[i]!); p.setY(i * 2 + 1, hb[i]!); });
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 2, p.getZ(i) / 2);
    g.computeVertexNormals(); return g;
  };

  // --- Asphalt in one piece, a little over the roads it joins.
  const X = 1.2, mid = (l: P[]): P[] => l.slice(1, -1);
  add(poly([at(NORTH, X, -HN), ...mid(outer()), at(LOT, X, HL), at(LOT, X, -HL), ...mid(lotEast()).reverse(), at(EAST, X, HE), at(EAST, X, -HE), ...mid(inner()).reverse(), at(NORTH, X, HN)], Y.asphalt, 6), asphalt);
  // The lane's last metres, opening out where it crosses the footpath.
  const curve = (a: P, b: P, c: P): P[] => Array.from({ length: 9 }, (_, i): P => { const t = i / 8, k = 1 - t; return [k * k * a[0] + 2 * k * t * b[0] + t * t * c[0], k * k * a[1] + 2 * k * t * b[1] + t * t * c[1]]; });
  const RW = R_OUT + WALK, bend = (r: number): P[] => Array.from({ length: 13 }, (_, i) => round(MOUTH[0] + ((MOUTH[1] - MOUTH[0]) * i) / 12, r));
  const southEdge = curve(at(LANE, -1.5, LANE.half), round(laneAngle(LANE.half, RW), RW), round(MOUTH[0], RW)), northEdge = curve(at(LANE, -1.5, -LANE.half), round(laneAngle(-LANE.half, RW), RW), round(MOUTH[1], RW));
  add(poly([...southEdge, ...bend(R_OUT + WALK - 0.3).slice(1, -1), ...northEdge.reverse()], Y.lane, 6), asphalt);

  // --- Kerb stones, gutters and footpaths. The footpath stands as high as the raised ones along 北環路, and comes down at the north end and at the lane.
  const ease = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
  const fromNorth = (p: P): number => ease(-along(NORTH, p) / 2.5);
  const atMouth = (p: P): number => {
    if (Math.abs(Math.hypot(p[0] - OUT_O[0], p[1] - OUT_O[1]) - R_OUT - 1.3) > 2) return 1;
    const phi = Math.atan2(p[1] - OUT_O[1], p[0] - OUT_O[0]), d = Math.max(MOUTH[0] - phi, phi - MOUTH[1]);
    return ease((d * R_OUT) / 1.4);
  };
  const kerbStone = (line: (d?: number) => P[], open: (p: P) => number): void => {
    const f = line(), b = line(KERB_W), h = f.map((p) => LOW + (KERB_H - LOW) * open(p)), o = f.map(() => 0);
    add(strip(f, h, b, h), pale); add(strip(f, o, f.map((p, i): P => [p[0] + (b[i]![0] - p[0]) * 0.02, p[1] + (b[i]![1] - p[1]) * 0.02]), h), pale); add(strip(b, h, b.map((p, i): P => [p[0] + (p[0] - f[i]![0]) * 0.02, p[1] + (p[1] - f[i]![1]) * 0.02]), o), pale);
    add(band(f, line(-GUTTER_W), Y.gutter, Y.gutter), drain.gutter);
    const g = line(-GUTTER_W / 2);
    for (let i = 5, run = 0; i + 1 < g.length; i++) { const p = g[i]!, q = g[i + 1]!; run += Math.hypot(q[0] - p[0], q[1] - p[1]); if (run < 9) continue; run = 0; add(new PlaneGeometry(0.8, 0.36).rotateX(-Math.PI / 2).rotateY(Math.atan2(-(q[1] - p[1]), q[0] - p[0])).translate((p[0] + q[0]) / 2, Y.mark, (p[1] + q[1]) / 2), drain.iron); }
  };
  /** The kerb drops where the footpath crosses the car park's lane. */
  const atLot = (p: P): number => { const o = offset(EAST, p) - HE; return Math.abs(along(LOT, p)) < 14 && Math.abs(offset(LOT, p)) < 8 && o > 0.25 && o < WALK + 0.3 ? 0 : 1; };
  kerbStone(outer, (p) => Math.min(atMouth(p), atLot(p))); kerbStone(inner, () => 1); kerbStone(lotEast, atLot);
  const pavement = (a: P[], b: P[], high: (p: P) => number): void => {
    const h = a.map((p, i) => LOW + (TOP - LOW) * Math.min(high(p), high(b[i]!))), zero = a.map(() => 0), top = strip(a, h, b, h);
    add(top, slabs);
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(top.attributes.position!.array), new Uint32Array(top.index!.array))));
    for (const [e, i] of [[a, b], [b, a]] as const) add(strip(e, h, e.map((p, k): P => { const q = i[k]!, l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1; return [p[0] + ((p[0] - q[0]) / l) * 0.01, p[1] + ((p[1] - q[1]) / l) * 0.01]; }), zero), pale);
  };
  /** Kerb side running round the corner into the car park until it reaches the footpath's far edge. */
  const pair = (kerb: P[], far: (p: P, i: number) => P): [P[], P[]] => { const a = kerb.filter((p) => offset(EAST, p) < HE + WALK - 0.05 || along(NORTH, p) > -20); return [a, a.map(far)]; };
  const toLot = (p: P): number => ease((Math.abs(offset(LOT, p)) - HL - 0.6) / 1.4); // down to the crossing
  {
    const k = outer(KERB_W), w = outer(WALK).slice(0, 42), [a, b] = pair(k, (p, i) => (i < 42 ? w[i]! : at(EAST, along(EAST, p), HE + WALK)));
    pavement(a, b, (p) => Math.min(fromNorth(p), atMouth(p), along(NORTH, p) > -16 ? 1 : toLot(p)));
    const [c, d] = pair(lotEast(KERB_W), (p) => at(EAST, along(EAST, p), HE + WALK));
    pavement(c, d, toLot);
    const e = inner(KERB_W), n = e.length, total = n - 1;
    const o = inner(WALK).map((p, i): P => { const q = e[i]!, t = (i / total) ** 2, s = 1 - (t * (WALK - WALK_E)) / (WALK - KERB_W); return [q[0] + (p[0] - q[0]) * s, q[1] + (p[1] - q[1]) * s]; });
    pavement(e, o, fromNorth);
  }
  // A light edging where the lane meets the footpath.
  add(band(bend(RW + 0.02), bend(RW + 0.2), Y.mark, Y.mark), pale);

  // --- The ring road's north bends: level with the footpaths they join.
  for (const B of [NW, NE]) {
    const o = bendCentre(B), bendOut = (d = 0): P[] => bendLine(B, 4 + d, 40), bendIn = (d = 0): P[] => bendLine(B, -4 - d, 28);
    /** Kerbs come down at the crossing. */
    const open = (p: P): number => (B.cross === undefined ? 1 : ease((Math.abs(Math.atan2(p[1] - o[1], p[0] - o[0]) - B.cross) * Math.hypot(p[0] - o[0], p[1] - o[1]) - 1.4) / 0.8));
    const lip = 4 - GUTTER_W - 0.2, ends = (a: Arm, k: 1 | -1): P[] => [at(a, 0, k * lip), at(a, X, k * lip), at(a, X, -k * lip), at(a, 0, -k * lip)];
    add(poly([...bendOut(), ...ends(B.b, -1), ...bendIn().reverse(), ...ends(B.a, -1)], Y.asphalt, 6), asphalt);
    for (const line of [bendOut, bendIn]) { kerbStone(line, open); if (line === bendOut || B.inside) pavement(line(KERB_W), line(WALK), () => 0); if (B.cross === undefined) add(band(line(-GUTTER_W - 0.05), line(-GUTTER_W - 0.15), Y.mark, Y.mark), red); }
    if (B.cross !== undefined) {
      // Red lines stop either side of the crossing; its bars lie along the road.
      const side = (p: P): number => Math.atan2(p[1] - o[1], p[0] - o[0]) - B.cross!, gap = 2.1 / R_BEND;
      for (const line of [bendOut, bendIn]) {
        const l0 = line(-GUTTER_W - 0.05), l1 = line(-GUTTER_W - 0.15), run = (keep: (p: P) => boolean): void => { const i = l0.map((_, k) => k).filter((k) => keep(l0[k]!)); if (i.length > 1) add(band(i.map((k) => l0[k]!), i.map((k) => l1[k]!), Y.mark, Y.mark), red); };
        run((p) => side(p) < -gap); run((p) => side(p) > gap);
      }
      for (let r = R_BEND - 3.2; r <= R_BEND + 3.21; r += 0.8) {
        const arc = (q: number): P[] => Array.from({ length: 5 }, (_, i) => polar(o, B.cross! + ((i - 2) * 0.75) / R_BEND, q));
        add(band(arc(r - 0.2), arc(r + 0.2), Y.mark, Y.mark), white);
      }
    }
  }

  // --- Crossing over the car park's lane, in line with the footpath.
  const c0 = along(EAST, meet(EAST, HE + 1.4, LOT, 0));
  for (let i = -4; i < 4; i++) { const s = c0 + i * 0.95 + 0.22, q = (ds: number, o: number): P => at(EAST, s + ds, HE + o); add(band([q(0, 0.2), q(0, WALK - 0.05)], [q(0.5, 0.2), q(0.5, WALK - 0.05)], Y.mark, Y.mark), white); }

  mergeStatic(root, tracker);
  return { dispose(): void { root.removeFromParent(); for (const c of colliders) physics.removeCollider(c, false); } };
}

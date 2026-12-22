import { CanvasTexture, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3, type BufferGeometry, type Material, type Scene } from 'three';
import { mergeStatic } from '../core/staticMerge';
import type { ResourceTracker } from '../core/resources';
import { RAPIER } from '../physics/physics';
import type { CampusData, CampusRoad, Ring } from './campusTypes';
import { band, poly, rnd, slabPaint, type P } from './groundMesh';
import { kerbLine } from './humanitiesCorner';
import { KERB_H, LONGTAN } from './longtanConst';
import { GUTTER_W, drainMaterials } from './roadDrains';

/**
 * 技職大樓旁的龍潭路口（使用者 2026-12-22 確認的提案圖，照街景＋衛星圖）：三個弧形轉角鋪灰色大方磚（東南角是 humanitiesCorner.ts）、
 * 南北斑馬線在柵欄後面靠校園側、東西斑馬線過龍潭路那段綠白相間、中間黃網線。柵欄位置給 sensorGates.ts 用。
 * `a` = metres east of the north–south road, `b` = metres north of 龍潭路.
 */
interface Axis { p: P; u: P }
const axis = (p: P, q: P): Axis => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return { p, u: [(q[0] - p[0]) / l, (q[1] - p[1]) / l] }; };
const C: P = [-47.39, -74.3];
const NORTH = axis([-49.11, -84.16], [-58.2, -140.7]), SOUTH = axis([-44.99, -59.72], C); // both pointing north
const EAST = axis([-39.1, -74.7], [62.4, -105.4]), WEST = axis([-118.4, -59.7], [-54.2, -72.8]); // both pointing east
const HALF = 4, HALF_E = 6.8, HALF_W = 6, R = 6;
/** Hand-laid out to here along each arm. */
const REACH = 11, OUT = 15.6, FOOT = 15;

/** Point `a` east of one road and `b` north of the other. */
function bl(a: number, b: number): P {
  const n = b >= 0 ? NORTH : SOUTH, e = a >= 0 ? EAST : WEST;
  const p: P = [n.p[0] - n.u[1] * a, n.p[1] + n.u[0] * a], q: P = [e.p[0] + e.u[1] * b, e.p[1] - e.u[0] * b];
  const den = n.u[0] * e.u[1] - n.u[1] * e.u[0], k = ((q[0] - p[0]) * e.u[1] - (q[1] - p[1]) * e.u[0]) / den;
  return [p[0] + n.u[0] * k, p[1] + n.u[1] * k];
}
/** Square to the north–south road: `t` metres north (−south) of the middle, `a` east. */
function sq(a: number, t: number): P {
  const u = t >= 0 ? NORTH.u : SOUTH.u;
  return [C[0] + u[0] * t - u[1] * a, C[1] + u[1] * t + u[0] * a];
}
/** The three rounded corners: which side, 龍潭路's half width there, and the paving's outer edge from 龍潭路 round to the other road. */
const CORNERS = [
  { sa: -1, sb: 1, half: HALF_W, outer: [[-FOOT, 8.5], [-11.3, 14.6], [-HALF, 14.9]] },
  { sa: 1, sb: 1, half: HALF_E, outer: [[FOOT, 9.3], [11, 14.6], [HALF, 14.9]] },
  { sa: -1, sb: -1, half: HALF_W, outer: [[-FOOT, -8.5], [-9.6, -13], [-9.6, -15.6], [-HALF, -15.6]] },
] as const;
type Corner = (typeof CORNERS)[number];
/** Kerb from the north–south road's end round to 龍潭路's, `back` metres behind the road edge. */
function kerbOf(c: Corner, back = 0): P[] {
  const h = HALF + back, w = c.half + back, r = R - back, end = Math.abs(c.outer[c.outer.length - 1]![1]);
  const arc = Array.from({ length: 13 }, (_, i) => { const f = (i / 12) * Math.PI / 2; return bl(c.sa * (h + r * (1 - Math.cos(f))), c.sb * (w + r * (1 - Math.sin(f)))); });
  return [bl(c.sa * h, c.sb * end), ...arc, bl(c.sa * FOOT, c.sb * w)];
}

const BOOM_N = 8.6, BOOM_S = -8.2;
const boom = (t: number): { x: number; z: number; dx: number; dz: number } => {
  const [x, z] = sq(0, t), u = t > 0 ? NORTH.u : SOUTH.u, k = t > 0 ? 1 : -1; // pointing away from 龍潭路
  return { x, z, dx: u[0] * k, dz: u[1] * k };
};
/** The booms stand right at 龍潭路's edge. */
export const JUNCTION_BOOMS = { north: boom(BOOM_N), south: boom(BOOM_S) } as const;

const flat = (r: readonly P[]): number[] => r.flatMap(([x, z]) => [x, z]);
const near = (r: CampusRoad, i: number, [x, z]: P, d = 1.2): boolean => Math.hypot(r.points[i]! - x, r.points[i + 1]! - z) < d;
const indexOf = (r: CampusRoad, p: P): number => { for (let i = 0; i < r.points.length; i += 2) if (near(r, i, p)) return i; return -1; };

/** Cuts the roads at the edge of the junction (inside: `hidden`, laid by hand) and runs the footpaths over the four crossings. Last of the road fixes. */
export function relayLongtanJunction(campus: CampusData): void {
  const west = campus.roads.find((r) => r.name === LONGTAN && indexOf(r, C) > 0 && indexOf(r, C) < r.points.length - 2);
  const east = campus.roads.find((r) => r.name === LONGTAN && r !== west && near(r, r.points.length - 2, [-39.1, -74.7]));
  const main = campus.roads.find((r) => r.kind === 'service' && indexOf(r, C) >= 0 && indexOf(r, SOUTH.p) >= 0);
  const loop = campus.roads.find((r) => r.kind === 'walkway' && indexOf(r, [-39.1, -74.7]) >= 0 && indexOf(r, [-49.11, -84.16]) >= 0);
  if (!west || !east || !main || !loop) { console.warn('龍潭路口：找不到原本的路，沒有重排'); return; }
  const nw = bl(-REACH, 0), ne = bl(REACH, 0), n = sq(0, OUT), s = sq(0, -OUT - 0.4);
  const wp = west.points, ep = east.points, mp = main.points;
  const iw = indexOf(west, [-54.2, -72.8]), im = indexOf(main, [-49.11, -84.16]), js = indexOf(main, SOUTH.p);
  const hide = { hidden: true } as const;
  const pieces: CampusRoad[] = [
    { ...west, points: [...nw, ...wp.slice(iw + 2)] },
    { ...west, ...hide, slowAt: undefined, points: [...wp.slice(0, iw), ...nw] },
    { ...east, points: [...ep.slice(0, -2), ...ne] },
    { ...east, ...hide, points: [...ne, ...ep.slice(-2)] },
    { ...main, points: [...mp.slice(0, im), ...n] },
    { ...main, ...hide, points: [...n, ...C, ...s] },
    { ...main, points: [...s, ...mp.slice(js + 2)] },
  ];
  // Corners (where the older footpaths end) joined by the crossings.
  const hub = { nw: [-56.53, -82.42], ne: [-40.1, -86.28], sw: [-51.44, -60.16], se: [-37.12, -61.53] } as const;
  const link = (...p: readonly P[]): CampusRoad => ({ kind: 'walkway', width: 2.5, noBollards: true, hidden: true, points: flat(p) });
  const links = [
    link(hub.nw, sq(-5.6, ZN), sq(5.6, ZN), hub.ne), link(hub.ne, bl(ZE, 9), bl(ZE, -8.6), hub.se),
    link(hub.se, sq(5.6, ZS), sq(-5.6, ZS), hub.sw), link(hub.sw, bl(ZW, -8.4), bl(ZW, 8.4), hub.nw),
  ];
  const old = new Set<CampusRoad>([west, east, main, loop]);
  campus.roads = [...campus.roads.filter((r) => !old.has(r)), ...pieces, ...links];
}
/** Middles of the crossings: north and south ones along the north–south road, east and west ones along 龍潭路. */
const ZN = 13.5, ZS = -13.5, ZE = 7.4, ZW = -7.1;

/** Ground laid here: no 龍潭路 sidewalk, drains or kerbs from the road builders. */
export function longtanJunctionGround(): Ring[] {
  return [flat([bl(-FOOT, 9.2), bl(-11.5, OUT), bl(11.5, OUT), bl(FOOT, 10), bl(FOOT, 0), bl(3.8, 0), bl(3.8, -OUT), bl(-10, -OUT), bl(-FOOT, -9.2)])];
}
/** No scattered trees, hedges or lamps on the corners. */
export function longtanJunctionClearings(): Ring[] {
  return [
    flat([bl(-16.5, 5), bl(-16.5, 10), bl(-12, 16.5), bl(12, 16.5), bl(16.5, 11), bl(16.5, 5)]),
    flat([bl(-16.5, -5), bl(-16.5, -10), bl(-11, -17), bl(-3.5, -17), bl(-3.5, -5)]),
  ];
}

const TOP = 0.1, KERB_W = 0.15;
const Y = { asphalt: 0.066, gutter: 0.074, mark: 0.078 };

export function createLongtanJunction(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { road: MeshStandardMaterial; trunk: Material; canopy: MeshStandardMaterial },
  tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const root = new Group();
  root.name = '龍潭路口';
  scene.add(root);
  const colliders: RAPIER.Collider[] = [];
  const forward = (n: number): { polygonOffset: true; polygonOffsetFactor: number; polygonOffsetUnits: number } => ({ polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -2 * n });
  const std = (color: number, roughness: number, layer: number, extra: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}): MeshStandardMaterial =>
    tracker.material(new MeshStandardMaterial({ color, roughness, ...forward(layer), ...extra }));
  const add = (geo: BufferGeometry, mat: Material): void => {
    const m = new Mesh(tracker.geometry(geo), mat);
    m.receiveShadow = true;
    root.add(m);
  };
  const asphalt = tracker.material(mats.road.clone());
  Object.assign(asphalt, forward(6));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) slabPaint(ctx);
  const slabTex = tracker.texture(new CanvasTexture(canvas));
  slabTex.colorSpace = SRGBColorSpace;
  slabTex.anisotropy = 8;
  slabTex.wrapS = slabTex.wrapT = RepeatWrapping;
  const slab = std(0xffffff, 0.92, 6, { map: slabTex }), SLAB = 1.25;
  const pale = std(0xc4c0b5, 0.9, 7, { side: DoubleSide });
  const teal = std(0x4fb7a6, 0.8, 8), white = std(0xeeeeea, 0.75, 9), yellow = std(0xe8c22e, 0.7, 9);
  const drain = drainMaterials(tracker, 8);

  // --- Asphalt out to the kerbs, in one piece, running a little over the roads it joins (their ends are cut at another angle).
  const X = REACH + 2.8, Z = OUT + 1.2;
  const [NW, NE, SW] = CORNERS, brickKerb = kerbLine().slice(2);
  add(poly([
    sq(-HALF, Z), ...kerbOf(NW).slice(1, -1), bl(-X, HALF_W), bl(-X, -HALF_W), ...kerbOf(SW).slice(1, -1).reverse(), sq(-HALF, -Z),
    sq(HALF, -Z), ...[...brickKerb].reverse(), bl(X, -HALF_E), bl(X, HALF_E), ...kerbOf(NE).slice(1, -1).reverse(), sq(HALF, Z),
  ], Y.asphalt, 6), asphalt);

  // --- Rounded corners: kerb stone, gutter, grey slabs, and a slope down to the grass behind.
  for (const c of CORNERS) {
    const k = kerbOf(c), back = kerbOf(c, KERB_W);
    add(band(k, back, TOP, TOP), pale);
    add(band(k, k.map(([x, z], i) => [x + (back[i]![0] - x) * 0.01, z + (back[i]![1] - z) * 0.01] as P), 0, TOP), pale);
    add(band(k, kerbOf(c, -GUTTER_W), Y.gutter, Y.gutter), drain.gutter);
    const mid = kerbOf(c, -GUTTER_W / 2);
    for (const i of [3, 9]) {
      const p = mid[i]!, q = mid[i + 1]!;
      add(new PlaneGeometry(0.8, 0.36).rotateX(-Math.PI / 2).rotateY(Math.atan2(-(q[1] - p[1]), q[0] - p[0])).translate((p[0] + q[0]) / 2, Y.mark, (p[1] + q[1]) / 2), drain.iron);
    }
    const outer = c.outer.map(([a, b]) => bl(a, b));
    const pave = poly([...back, ...outer], TOP, SLAB);
    add(pave, slab);
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(pave.attributes.position!.array), new Uint32Array(pave.index!.array))));
    // Edge and slope along the grass; up to 龍潭路's higher sidewalk at its end.
    const [cx, cz] = bl(c.sa * 7.5, c.sb * 10);
    const push = (p: P, d: number): P => { const l = Math.hypot(p[0] - cx, p[1] - cz); return [p[0] + ((p[0] - cx) / l) * d, p[1] + ((p[1] - cz) / l) * d]; };
    const rim = outer.map((p) => push(p, 0.14)), low = outer.map((p) => push(p, 0.4));
    add(band(outer, rim, TOP + 0.004, TOP + 0.004), pale);
    add(band(rim, low, TOP + 0.004, 0.02), pale);
    const end = [k[k.length - 1]!, outer[0]!], step = [bl(c.sa * (FOOT + 0.5), c.sb * c.half), bl(c.sa * (FOOT + 0.5), c.outer[0]![1])];
    add(band(end, step, TOP + 0.004, KERB_H + 0.012, SLAB), slab);
  }

  // --- Crossings. North and south: white bars behind the booms, on the campus side.
  const quad = (p0: P, p1: P, p2: P, p3: P, y: number, mat: Material): void => add(band([p0, p1], [p3, p2], y, y), mat);
  for (const t of [ZN, ZS]) for (let i = 0; i < 7; i++) {
    const a = -HALF + 0.9 + i * 0.95;
    quad(sq(a, t - 1.5), sq(a, t + 1.5), sq(a + 0.5, t + 1.5), sq(a + 0.5, t - 1.5), Y.mark, white);
  }
  // East and west: green and white over 龍潭路's lanes, white alone by the corners.
  for (const [a, half, b0, b1] of [[ZW, 1.5, -6, 6], [ZE, 1.5, -6.2, 7]] as const) {
    // One straight strip from kerb to kerb (the two roads bend a little at the middle).
    const p = bl(a, b0), q = bl(a, b1), l = Math.hypot(q[0] - p[0], q[1] - p[1]), v: P = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], w: P = [0.9703, -0.2419];
    const f = (x: number, y: number): P => [p[0] + w[0] * x + v[0] * y, p[1] + w[1] * x + v[1] * y];
    const block = (y0: number, y1: number, y: number, mat: Material): void => quad(f(-half, y0), f(half, y0), f(half, y1), f(-half, y1), y, mat);
    block(1, l - 1, Y.mark, teal);
    const n = Math.round(l);
    for (let i = 0; i <= n; i++) { const y = ((l - 0.45) * i) / n; block(y, y + 0.45, Y.mark + 0.003, white); }
  }

  // --- 網狀線 between the crossings.
  const E: P = [0.9703, -0.2419], N: P = [-0.1605, -0.987], LA = 5, LB = 5.5;
  const at = (a: number, b: number): P => [C[0] + E[0] * a + N[0] * b, C[1] + E[1] * a + N[1] * b];
  const stroke = (a0: number, b0: number, a1: number, b1: number, w: number): void => {
    const p = at(a0, b0), q = at(a1, b1), l = Math.hypot(q[0] - p[0], q[1] - p[1]), ox = (-(q[1] - p[1]) / l) * w / 2, oz = ((q[0] - p[0]) / l) * w / 2;
    quad([p[0] - ox, p[1] - oz], [q[0] - ox, q[1] - oz], [q[0] + ox, q[1] + oz], [p[0] + ox, p[1] + oz], Y.mark, yellow);
  };
  for (const s of [-1, 1]) { stroke(-LA, s * LB, LA, s * LB, 0.15); stroke(s * LA, -LB, s * LA, LB, 0.15); }
  for (let d = -LA - LB + 1; d < LA + LB; d += 2) {
    const lo = Math.max(-LA, -LB - d), hi = Math.min(LA, LB - d);
    if (hi - lo < 0.2) continue;
    stroke(lo, lo + d, hi, hi + d, 0.12);
    stroke(-lo, lo + d, -hi, hi + d, 0.12);
  }

  // --- The street trees moved back behind the corners.
  const spots = [bl(-14.6, 12.6), bl(14.8, 13.2), bl(-13.4, -12)];
  const up = new Vector3(0, 1, 0), M = new Matrix4(), q = new Quaternion(), size = new Vector3(), tint = new Color();
  const leaf = tracker.material(mats.canopy.clone());
  for (const [geo, mat] of [[tree.trunk, mats.trunk], [tree.canopy, leaf]] as const) {
    const m = new InstancedMesh(tracker.geometry(geo.clone()), mat, spots.length);
    spots.forEach(([x, z], i) => {
      m.setMatrixAt(i, M.compose(new Vector3(x, 0, z), q.setFromAxisAngle(up, rnd(i + 7) * 6.28), size.setScalar(1.15 + rnd(i) * 0.2)));
      if (mat === leaf) m.setColorAt(i, tint.setRGB(0.16 + rnd(i + 90) * 0.08, 0.3 + rnd(i + 90) * 0.12, 0.1 + rnd(i + 90) * 0.05));
    });
    m.castShadow = m.receiveShadow = true;
    m.computeBoundingSphere();
    root.add(m);
  }
  for (const [x, z] of spots) colliders.push(physics.createCollider(RAPIER.ColliderDesc.cylinder(1.5, 0.3).setTranslation(x, 1.5, z)));

  mergeStatic(root, tracker);
  return {
    dispose(): void {
      root.removeFromParent();
      for (const c of colliders) physics.removeCollider(c, false);
    },
  };
}

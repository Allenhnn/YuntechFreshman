import { type BufferGeometry, CanvasTexture, Color, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3, type Material, type Scene } from 'three';
import { mergeStatic } from '../core/staticMerge';
import type { ResourceTracker } from '../core/resources';
import { RAPIER } from '../physics/physics';
import { brickTexture } from './dormPaving';
import { band, grain, poly, rnd, slabPaint } from './groundMesh';
import { GUTTER_W, drainMaterials } from './roadDrains';
import { BAY, BAYS, BENDS, DRIVE, EAST, END, JUNCTION, LANE_0, LANE_1, LANE_W, MOUTH, SLOW, START, WALK_E, WALK_W, WEST, ZEBRAS, at, cornerKerb, dirAt, side, stops, type P } from './designRoadPlan';

/**
 * 設計學院前南北路的路面（使用者 2026-12-22 提案圖）：柏油 6 m、西側整排水泥停車格（只畫格線、不放車）、西側灰色大方磚人行道、
 * 東側貼著路緣的紅磚人行道、兩處斑馬線、減速標線、往活動中心路口的弧形轉角、草帶上的行道樹和一叢叢仙丹花。平面尺寸在 designRoadPlan.ts。
 */
const TOP = 0.1, KERB_W = 0.15;
const Y = { asphalt: 0.066, lane: 0.07, gutter: 0.074, mark: 0.078 };

export function createDesignRoad(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { road: MeshStandardMaterial; trunk: Material; canopy: MeshStandardMaterial },
  tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const root = new Group();
  root.name = '設計學院前道路';
  scene.add(root);
  const colliders: RAPIER.Collider[] = [];
  const forward = (n: number): { polygonOffset: true; polygonOffsetFactor: number; polygonOffsetUnits: number } => ({ polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -2 * n });
  const std = (color: number, roughness: number, layer = 0, extra: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}): MeshStandardMaterial =>
    tracker.material(new MeshStandardMaterial({ color, roughness, ...(layer ? forward(layer) : {}), ...extra }));
  const canvas = (w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, wrap = false): CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (g) paint(g);
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    if (wrap) t.wrapS = t.wrapT = RepeatWrapping;
    return t;
  };
  const add = (geo: BufferGeometry, mat: Material): void => {
    const m = new Mesh(tracker.geometry(geo), mat);
    m.receiveShadow = true;
    root.add(m);
  };
  const solid = (geo: BufferGeometry): void => {
    const v = new Float32Array(geo.attributes.position!.array), n = v.length / 3;
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.trimesh(v, geo.index ? new Uint32Array(geo.index.array) : new Uint32Array(n).map((_, i) => i))));
  };

  const line = (s0: number, s1: number, o: number): P[] => stops(s0, s1).map((s) => at(s, o));
  const strip = (s0: number, s1: number, o0: number, o1: number, y: number, mat: Material, tile = 1): void => add(band(line(s0, s1, o0), line(s0, s1, o1), y, y, tile), mat);
  // --- Materials.
  const asphalt = tracker.material(mats.road.clone());
  Object.assign(asphalt, forward(6));
  const laneTex = canvas(256, 256, (g) => { grain(g, '#a3a097', 1500); g.fillStyle = 'rgba(70,66,58,0.5)'; g.fillRect(0, 0, 256, 2); }, true); // a joint every 3 m
  const lane = std(0xffffff, 0.9, 7, { map: laneTex });
  const slabTex = canvas(256, 256, slabPaint, true);
  const slab = std(0xffffff, 0.92, 6, { map: slabTex }), SLAB = 1.25;
  const brick = std(0xb0a8a2, 0.92, 6, { map: canvas(256, 256, brickTexture, true) }), BRICK = 2;
  const pale = std(0xc4c0b5, 0.9, 7, { side: DoubleSide });
  const white = std(0xeeeeea, 0.75, 9), yellow = std(0xe8c22e, 0.7, 9), red = std(0xc8402f, 0.7, 9), blue = std(0x2f7fd0, 0.7, 9);
  const drain = drainMaterials(tracker, 8);

  // --- Carriageway: the old 8 m at both ends, widening for the bays between.
  add(band([at(START, LANE_W + 0.5), at(LANE_0, LANE_W), ...line(LANE_0, LANE_1, WEST - 0.1), at(LANE_1, LANE_W), at(END, LANE_W + 0.5)],
    [at(START, EAST), at(LANE_0, EAST), ...line(LANE_0, LANE_1, EAST), at(LANE_1, EAST), at(END, EAST)], Y.asphalt, Y.asphalt, 6), asphalt);
  strip(LANE_0, LANE_1, LANE_W, WEST, Y.lane, lane, 3);

  /** Kerb stone along `k`, its back `w` further from the road. */
  const kerbStone = (k: readonly P[], back: readonly P[]): void => {
    add(band(k, back, TOP, TOP), pale);
    add(band(k, k.map(([x, z], i) => [x + (back[i]![0] - x) * 0.01, z + (back[i]![1] - z) * 0.01] as P), 0, TOP), pale);
    add(band(back, back.map(([x, z], i) => [x + (x - k[i]![0]) * 0.01, z + (z - k[i]![1]) * 0.01] as P), TOP, 0), pale);
  };
  const westKerb = (s: number): number => (s < LANE_0 ? LANE_W + 0.5 * ((LANE_0 - s) / (LANE_0 - START)) : s > LANE_1 ? LANE_W + 0.5 * ((s - LANE_1) / (END - LANE_1)) : LANE_W);
  for (const [a, b] of [[START, DRIVE[0]], [DRIVE[1], END]] as const) {
    const s = [...new Set([...stops(a, b), ...[LANE_0, LANE_1].filter((q) => q > a && q < b)])].sort((x, y) => x - y);
    kerbStone(s.map((q) => at(q, westKerb(q))), s.map((q) => at(q, westKerb(q) - KERB_W)));
  }
  for (const [a, b] of [[START, JUNCTION[0]], [JUNCTION[1], END]] as const) {
    kerbStone(line(a, b, EAST), line(a, b, EAST + KERB_W));
    strip(a, b, EAST, EAST - GUTTER_W, Y.gutter, drain.gutter);
  }

  // --- Sidewalks, 10 cm up: edges down to the grass, a short slope at open ends.
  const raised = (a: readonly P[], b: readonly P[], mat: Material, tile: number): void => {
    const top = band(a, b, TOP, TOP, tile);
    add(top, mat);
    solid(top);
    const out = (p: P, q: P, d: number): P => { const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1; return [p[0] + ((p[0] - q[0]) / l) * d, p[1] + ((p[1] - q[1]) / l) * d]; };
    for (const [e, f] of [[a, b], [b, a]] as const) {
      const rim = e.map((p, i) => out(p, f[i]!, 0.12)), low = e.map((p, i) => out(p, f[i]!, 0.2));
      add(band(e, rim, TOP + 0.004, TOP + 0.004), pale);
      add(band(rim, low, TOP + 0.004, 0), pale);
    }
  };
  const ramp = (s: number, to: number, o0: number, o1: number, mat: Material, tile: number): void => {
    const g = band([at(s, o0), at(to, o0)], [at(s, o1), at(to, o1)], TOP, TOP, tile), p = g.attributes.position!;
    p.setY(2, 0.03); p.setY(3, 0.03);
    g.computeVertexNormals();
    add(g, mat);
  };
  const w0 = WALK_W.o - WALK_W.h, w1 = WALK_W.o + WALK_W.h, e0 = EAST + KERB_W, e1 = WALK_E.o + WALK_E.h;
  raised(line(WALK_W.from, WALK_W.to, w0), line(WALK_W.from, WALK_W.to, w1), slab, SLAB);
  ramp(WALK_W.from, WALK_W.from - 0.8, w0, w1, slab, SLAB);
  ramp(WALK_W.to, WALK_W.to + 0.8, w0, w1, slab, SLAB);
  // The bricks start where 人科一館轉角's end (its south edge runs due east–west, z −34.3).
  const meet = (o: number): P => { const u = dirAt(WALK_E.from), p = at(WALK_E.from, o); const k = (-34.29 - p[1]) / u[1]; return [p[0] + u[0] * k, -34.29]; };
  {
    const s = stops(29, JUNCTION[0]);
    raised([meet(e0), ...s.map((q) => at(q, e0))], [meet(e1), ...s.map((q) => at(q, e1))], brick, BRICK);
    raised(line(JUNCTION[1], WALK_E.to, e0), line(JUNCTION[1], WALK_E.to, e1), brick, BRICK);
    ramp(WALK_E.to, WALK_E.to + 0.8, e0, e1, brick, BRICK);
  }

  // --- The junction with the road to 活動中心: asphalt out to the rounded kerbs, bricks behind them, a red line in front.
  for (const sg of [1, -1] as const) {
    const k = cornerKerb(sg), s = sg > 0 ? JUNCTION[0] : JUNCTION[1];
    add(poly([...k, side(MOUTH, 0), at(BENDS[1]!, EAST - 0.4), at(s, EAST - 0.4)], Y.asphalt, 6), asphalt);
    kerbStone(k, cornerKerb(sg, KERB_W));
    add(band(k, cornerKerb(sg, -GUTTER_W), Y.gutter, Y.gutter), drain.gutter);
    add(band(cornerKerb(sg, -GUTTER_W - 0.06), cornerKerb(sg, -GUTTER_W - 0.18), Y.mark, Y.mark), red);
    const inner = cornerKerb(sg, KERB_W), outer: P[] = [side(MOUTH, sg * 6.9), side(MOUTH - 3, sg * 8.3), at(s, e1)];
    const pave = poly([...inner, ...outer], TOP, BRICK);
    add(pave, brick);
    solid(pave);
    // Outer edge, and the slope down to the path that goes on beside the side road.
    const cx = inner.reduce((q, p) => q + p[0], 0) / inner.length, cz = inner.reduce((q, p) => q + p[1], 0) / inner.length;
    const push = (p: P, d: number): P => { const l = Math.hypot(p[0] - cx, p[1] - cz) || 1; return [p[0] + ((p[0] - cx) / l) * d, p[1] + ((p[1] - cz) / l) * d]; };
    add(band(outer, outer.map((p) => push(p, 0.14)), TOP + 0.004, TOP + 0.004), pale);
    add(band(outer.map((p) => push(p, 0.14)), outer.map((p) => push(p, 0.24)), TOP + 0.004, 0), pale);
    const lip = [side(MOUTH, sg * e0), side(MOUTH, sg * 6.9)], foot = [side(MOUTH + 0.8, sg * e0), side(MOUTH + 0.8, sg * 6.9)];
    add(band(lip, foot, TOP, 0.065, BRICK), brick);
  }

  // --- Paving across the west verge: at the crossings and side paths, and the drive to 未來學院.
  for (const s of [...ZEBRAS, BENDS[0]!]) {
    strip(s - 1.6, s + 1.6, LANE_W - KERB_W, w1 + 0.21, TOP, slab, SLAB);
    solid(band(line(s - 1.6, s + 1.6, LANE_W - KERB_W), line(s - 1.6, s + 1.6, w1 + 0.21), TOP, TOP));
  }
  solid(band(line(DRIVE[0], DRIVE[1], LANE_W), line(DRIVE[0], DRIVE[1], w1 + 0.21), Y.lane, TOP));
  {
    const [a, b] = DRIVE;
    add(band(line(a, b, LANE_W), line(a, b, w1 + 0.21), Y.lane, TOP + 0.006, 3), lane);
    strip(a, b, w0, w1, TOP + 0.006, std(0xffffff, 0.9, 8, { map: laneTex }), 3);
  }

  // --- Markings.
  const Ym = Y.mark;
  strip(LANE_0, LANE_1, WEST - 0.06, WEST + 0.06, Ym, white);
  const yellowEdge = EAST - 0.62;
  for (const [a, b] of [[START, ZEBRAS[0]! - 2.1], [ZEBRAS[0]! + 2.1, ZEBRAS[1]! - 2.1], [ZEBRAS[1]! + 2.1, JUNCTION[0]], [JUNCTION[1], END]] as const) strip(a, b, yellowEdge - 0.06, yellowEdge + 0.06, Ym, yellow);
  for (const [a, b] of [[START, LANE_0], [LANE_1, END]] as const) { // the west line steps over to the bays
    const o = (s: number): number => (s === START || s === END ? -3.38 : WEST);
    add(band([at(a, o(a) - 0.06), at(b, o(b) - 0.06)], [at(a, o(a) + 0.06), at(b, o(b) + 0.06)], Ym, Ym), white);
  }
  const has = (s: number): boolean => BAYS.some((b) => b.s === s);
  for (const b of BAYS) {
    const m = b.blue ? blue : white;
    const lineAt = (s: number): void => strip(s - 0.05, s + 0.05, LANE_W + 0.05, WEST - 0.06, Ym, m);
    lineAt(b.s + 0.05);
    if (!has(b.s + BAY) || b.blue) lineAt(b.s + BAY - 0.05);
    if (b.blue) { strip(b.s, b.s + BAY, WEST - 0.18, WEST - 0.06, Ym, blue); strip(b.s, b.s + BAY, LANE_W + 0.05, LANE_W + 0.15, Ym, blue); }
  }
  // Wheelchair symbol in the blue bays, read from the lane.
  const chair = std(0xffffff, 0.75, 10, { map: canvas(256, 256, (g) => {
    g.fillStyle = '#2f7fd0'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = g.fillStyle = '#f4f6f8'; g.lineWidth = 17; g.lineCap = g.lineJoin = 'round';
    g.beginPath(); g.arc(112, 44, 17, 0, 7); g.fill();
    g.beginPath(); g.moveTo(112, 76); g.lineTo(118, 138); g.lineTo(168, 138); g.lineTo(190, 196); g.lineTo(212, 188); g.stroke();
    g.beginPath(); g.moveTo(116, 104); g.lineTo(160, 104); g.stroke();
    g.beginPath(); g.arc(114, 168, 48, -2.1, 1.0, true); g.stroke();
  }) });
  for (const b of BAYS) {
    if (!b.blue) continue;
    const s = b.s + BAY / 2, u = dirAt(s), [x, z] = at(s, (LANE_W + WEST) / 2);
    add(new PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2).rotateY(Math.atan2(u[1], -u[0])).translate(x, Ym + 0.003, z), chair);
  }
  for (const s of ZEBRAS) for (let k = 0; k < 7; k++) strip(s - 1.5, s + 1.5, -1.65 + k * 0.8, -1.25 + k * 0.8, Ym, white);
  for (const s of SLOW) for (let k = 0; k < 5; k++) strip(s - 1.5 + k * 0.7, s - 1.2 + k * 0.7, WEST + 0.25, 3.2, Ym, white);
  for (let s = 24; s < 262; s += 12) {
    if (s > JUNCTION[0] - 2 && s < JUNCTION[1] + 2) continue;
    const [x, z] = at(s, EAST - GUTTER_W / 2), u = dirAt(s);
    add(new PlaneGeometry(0.8, 0.36).rotateX(-Math.PI / 2).rotateY(Math.atan2(-u[1], u[0])).translate(x, Ym, z), drain.iron);
  }

  // --- Trees: one row in the west verge, one behind each sidewalk; and 人科一館轉角's brick pits (the scatter filled them before).
  const spots: P[] = [[-39.33, -56.4], [-37.85, -48.03], [-36.38, -39.65], [-30.87, -41.06]];
  const paths = [...ZEBRAS, BENDS[0]!, 231, (DRIVE[0] + DRIVE[1]) / 2];
  const free = (s: number, gap: number): boolean => paths.every((q) => Math.abs(s - q) > (q === 243 ? 6.5 : gap));
  const clumps: { s: number; o: number }[] = [];
  for (let s = 22; s < 262; s += 8) {
    if (free(s, 3.2)) spots.push(at(s, -5.7));
    if (free(s, 3.2)) spots.push(at(s + 3, -10.8));
    if (s > 28 && (s < 188 || s > 224)) spots.push(at(s, 8.3));
    if (free(s + 4, 3.4) && Math.round((s - 22) / 8) % 3 !== 2) clumps.push({ s: s + 4, o: -5.75 });
  }
  const one = new Vector3(), q = new Quaternion(), up = new Vector3(0, 1, 0), M = new Matrix4(), tint = new Color();
  const leaf = tracker.material(mats.canopy.clone());
  const inst = (geo: BufferGeometry, mat: Material, n: number, place: (i: number) => Matrix4, colour?: (i: number) => Color): void => {
    const m = new InstancedMesh(tracker.geometry(geo), mat, n);
    for (let i = 0; i < n; i++) { m.setMatrixAt(i, place(i)); if (colour) m.setColorAt(i, colour(i)); }
    m.castShadow = m.receiveShadow = true;
    m.computeBoundingSphere();
    root.add(m);
  };
  const treeAt = (i: number): Matrix4 => { const s = 1.1 + rnd(i) * 0.3; return M.compose(new Vector3(spots[i]![0], 0, spots[i]![1]), q.setFromAxisAngle(up, rnd(i + 50) * 6.28), one.setScalar(s)); };
  inst(tree.trunk.clone(), mats.trunk, spots.length, treeAt);
  inst(tree.canopy.clone(), leaf, spots.length, treeAt, (i) => { const h = rnd(i + 90); return tint.setRGB(0.16 + h * 0.08, 0.3 + h * 0.12, 0.1 + h * 0.05); });
  for (const [x, z] of spots) colliders.push(physics.createCollider(RAPIER.ColliderDesc.cylinder(1.5, 0.3).setTranslation(x, 1.5, z)));

  // 仙丹花: low rounded bushes, green with orange-red heads.
  const bush = new IcosahedronGeometry(1, 2);
  { const p = bush.attributes.position!; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.09 * Math.sin(x * 7 + z * 5) * Math.cos(y * 6 - x * 3); p.setXYZ(i, x * k, y * k, z * k); } bush.computeVertexNormals(); }
  const ixora = std(0xffffff, 0.95, 0, { map: canvas(256, 256, (g) => {
    g.fillStyle = '#4d7a35'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) { g.fillStyle = ['#3c6529', '#5e8f41', '#456f2f'][i % 3]!; g.fillRect((i * 5077) % 256, (i * 3571) % 256, 6, 4); }
    for (let i = 0; i < 46; i++) { const x = rnd(i) * 256, y = 20 + rnd(i + 300) * 150; g.fillStyle = ['#e0532b', '#ee7038', '#d23f26'][i % 3]!; for (let k = 0; k < 9; k++) { g.beginPath(); g.arc(x + (rnd(i * 9 + k) - 0.5) * 12, y + (rnd(i * 7 + k + 40) - 0.5) * 10, 3, 0, 7); g.fill(); } }
  }) });
  const bushes = clumps.flatMap((c, j) => [-0.85, 0, 0.85].map((d, k) => ({ p: at(c.s + d, c.o + (rnd(j * 3 + k) - 0.5) * 0.3), r: 0.62 + rnd(j * 5 + k) * 0.16 })));
  inst(bush, ixora, bushes.length, (i) => { const b = bushes[i]!; return M.compose(new Vector3(b.p[0], 0.22, b.p[1]), q.setFromAxisAngle(up, rnd(i) * 6.28), one.set(b.r, 0.45 + rnd(i + 20) * 0.1, b.r)); });
  for (const c of clumps) {
    const [x, z] = at(c.s, c.o), u = dirAt(c.s), yaw = Math.atan2(u[0], u[1]);
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.cuboid(0.55, 0.3, 1.35).setTranslation(x, 0.3, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })));
  }

  mergeStatic(root, tracker);
  return {
    dispose(): void {
      root.removeFromParent();
      for (const c of colliders) physics.removeCollider(c, false);
    },
  };
}

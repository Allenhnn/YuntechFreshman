import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Shape, ShapeGeometry, Vector2, type Material, type Object3D, type Scene } from 'three';
import { mergeStatic } from '../core/staticMerge';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import { brickTexture } from './dormPaving';
import { GUTTER_W, drainMaterials } from './roadDrains';

/**
 * 人科一館西北轉角（龍潭路 × 往技職大樓的南北路；使用者 2026-12-21 圈的位置＋街景）：
 * 紅磚鋪面順著路口的弧形緣石轉過去、沿南北路往南鋪到兩排樹下，內側草地上立「人文與科學學院」石碑，後面一棵氣根榕樹和樹群、
 * 通往館舍的不鏽鋼扶手坡道；路口側是紅綠燈桿（橫臂伸過南北路）、告示板、黃色讀卡柱，草帶上一個綠色電箱。
 * All coordinates are world metres (x east, z south).
 */
type P = readonly [number, number];

/** Where the two kerbs would meet, and the rounded corner between them. */
const ALONG: P = [0.9675, -0.2531]; // 龍潭路, eastwards
const DOWN: P = [0.1444, 0.9895]; // the road south
const R = 4.2;
/** 龍潭路's south kerb and the south road's east kerb, `t` metres from where they meet. */
const MEET: P = [-41.98, -67.16];
const kerbE = (t: number): P => [MEET[0] + ALONG[0] * t, MEET[1] + ALONG[1] * t];
const kerbS = (t: number): P => [MEET[0] + DOWN[0] * t, MEET[1] + DOWN[1] * t];
/** Ends of the new kerb along each road. */
const END_E = 21.2, END_S = 8.35;

/** The rounded kerb from the east end round to the south end. */
export function kerbLine(): P[] {
  // Quadratic curve between the tangent points: close to the arc of radius R for this near-square corner.
  const a = kerbE(R), b = kerbS(R), out: P[] = [kerbE(END_E), kerbE((END_E + R) / 2)];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, u = 1 - t, k = 0.62; // k pulls the curve toward the corner, as a circle does
    const c1: P = [a[0] + (MEET[0] - a[0]) * k, a[1] + (MEET[1] - a[1]) * k], c2: P = [b[0] + (MEET[0] - b[0]) * k, b[1] + (MEET[1] - b[1]) * k];
    out.push([0, 1].map((j) => u * u * u * a[j]! + 3 * u * u * t * c1[j]! + 3 * u * t * t * c2[j]! + t * t * t * b[j]!) as unknown as P);
  }
  out.push(kerbS(END_S));
  return out;
}
/**
 * South of the corner the same bricks run on beside the south road (使用者 2026-12-21 圈的區域), from the back of its kerb
 * over the footpath to behind the second row of trees, as far as SOUTH.
 */
const SOUTH = -34.3;
const roadside = (z: number): P => [-40.2 + 0.175 * (z + 57), z];
const lawnside = (z: number): P => [-29.8 + 0.175 * (z + 45), z];
/** The paving's inner edge, from the south end back to the east end. */
const INNER: readonly P[] = [lawnside(SOUTH), lawnside(-57), [-32.2, -59.4], [-33.3, -60.9], [-34.0, -62.6], [-31.4, -64.7], [-28.0, -66.2], [-20.75, -67.75]];

const flat = (r: readonly P[]): number[] => r.flatMap(([x, z]) => [x, z]);
const plaza = (): P[] => [...kerbLine(), [-40.52, -58.85], roadside(SOUTH), ...INNER];

/** No street trees, hedges or props from the campus scatter on the corner and the lawn behind it (it has its own). */
export function humanitiesCornerClearings(): number[][] {
  return [flat([[-43.2, -69.2], [-20.2, -75.2], [-17.4, -63], [-17.4, -46], [-33.6, -46], [-35.4, -57.8], [-41.6, -58.2]])];
}
/** Ground laid here: no 龍潭路 sidewalk, drains or kerbs from the road builders. */
export function humanitiesCornerGround(): number[][] {
  return [flat([[-43, -69.2], [kerbE(END_E)[0] - 0.13, kerbE(END_E)[1] - 0.5], [-20.75, -67.4], [-35.2, -58.8], [-41.5, -58.8]])];
}

const LEAF = 0x7fa862, BANYAN = 0x57804a;
const TOP = 0.1; // paving above the ground (people walk through at ground level: low enough not to sink into)

export function createHumanitiesCorner(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { road: MeshStandardMaterial; trunk: Material; canopy: MeshStandardMaterial },
  tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const root = new Group();
  root.name = '人科一館轉角';
  scene.add(root);
  const colliders: RAPIER.Collider[] = [];
  const std = (color: number, roughness = 0.85, extra: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}): MeshStandardMaterial => tracker.material(new MeshStandardMaterial({ color, roughness, ...extra }));
  const canvas = (w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (g) paint(g);
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const add = (geo: BufferGeometry, mat: Material | Material[], x = 0, y = 0, z = 0, parent: Object3D = root, shadow = true): Mesh => {
    const m = new Mesh(tracker.geometry(geo), mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  /** A group standing at (x, z), its front (+z) turned toward (fx, fz). */
  const stand = (x: number, z: number, y: number, fx: number, fz: number): Group => {
    const g = new Group();
    g.position.set(x, y, z);
    g.rotation.y = Math.atan2(fx, fz);
    root.add(g);
    return g;
  };
  const post = (x: number, z: number, r: number, h: number): void => {
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.cylinder(h / 2, r).setTranslation(x, h / 2, z)));
  };
  const block = (x: number, z: number, w: number, h: number, d: number, yaw: number): void => {
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, h / 2, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })));
  };

  /** Pulled in front of the older walkway ribbons still lying under the new paving (they carry an offset too). */
  const forward = (n: number): { polygonOffset: true; polygonOffsetFactor: number; polygonOffsetUnits: number } => ({ polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -2 * n });

  // --- Paving: red brick up to the kerb, a concrete edging toward the lawn.
  const brickTex = canvas(256, 256, brickTexture);
  brickTex.wrapS = brickTex.wrapT = RepeatWrapping;
  const brick = tracker.material(new MeshStandardMaterial({ map: brickTex, color: 0xb0a8a2, roughness: 0.92, ...forward(6) }));
  const concrete = std(0xb9b5aa, 0.9), edging = std(0xb9b5aa, 0.9, forward(7));
  const shapeOf = (ring: readonly P[]): Shape => new Shape(ring.map(([x, z]) => new Vector2(x, -z)));
  const slab = new ExtrudeGeometry(shapeOf(plaza()), { depth: TOP - 0.02, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, 0.02, 0);
  {
    const p = slab.attributes.position!, uv = slab.attributes.uv!;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 2, p.getZ(i) / 2);
  }
  add(slab, [brick, edging], 0, 0, 0, root, false);
  {
    const v = new Float32Array(slab.attributes.position!.array);
    const idx = slab.index ? new Uint32Array(slab.index.array) : new Uint32Array(v.length / 3).map((_, i) => i);
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.trimesh(v, idx)));
  }
  /** A line moved `off` metres to its left (looking along it, seen from above with z down the page). */
  const shift = (line: readonly P[], off: number): P[] => line.map((p, i) => {
    const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] + ((b[1] - a[1]) / l) * off, p[1] - ((b[0] - a[0]) / l) * off];
  });
  /** Flat band between two lines (either winding), v in metres along it. */
  const band = (a: readonly P[], b: readonly P[], y: number, y2 = y): BufferGeometry => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    let run = 0;
    a.forEach((p, i) => {
      if (i) run += Math.hypot(p[0] - a[i - 1]![0], p[1] - a[i - 1]![1]);
      pos.push(p[0], y, p[1], b[i]![0], y2, b[i]![1]);
      uv.push(0, run, 1, run);
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    });
    // Facing up whichever side the second line lies on.
    const [ax, , az] = pos, ux = pos[6]! - ax!, uz = pos[8]! - az!, wx = pos[3]! - ax!, wz = pos[5]! - az!;
    if (uz * wx - ux * wz > 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2]!, idx[i + 1]!];
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const kerb = kerbLine();
  // Which way the road lies from the kerb line (away from the lawn).
  const probe = shift(kerb, 1)[8]!, mid = kerb[8]!, lawn: P = [-30, -60];
  const out = Math.hypot(probe[0] - lawn[0], probe[1] - lawn[1]) > Math.hypot(mid[0] - lawn[0], mid[1] - lawn[1]) ? 1 : -1;

  // The old square corner in front of the rounded kerb becomes road.
  const asphalt = tracker.material(mats.road.clone());
  asphalt.polygonOffset = true;
  asphalt.polygonOffsetFactor = -6;
  asphalt.polygonOffsetUnits = -12;
  const patch = new ShapeGeometry(shapeOf([...kerb.slice(1, -1).slice(1), [-42.15, -63.95], [-42.4, -67.95], [-42.9, -68.9], [-41.5, -69.0], [-40.5, -68.72], shift(kerb, out * 0.5)[2]!] as P[])).rotateX(-Math.PI / 2).translate(0, 0.07, 0);
  { const p = patch.attributes.position!, uv = patch.attributes.uv!; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 6, p.getZ(i) / 6); }
  add(patch, asphalt, 0, 0, 0, root, false);

  const drain = drainMaterials(tracker, 8);
  add(band(kerb, shift(kerb, out * GUTTER_W), 0.078), drain.gutter, 0, 0, 0, root, false);
  const pale = std(0xd2cfc5, 0.85, forward(8));
  add(band(shift(kerb, out * 0.02), shift(kerb, -out * 0.32), TOP + 0.035), pale, 0, 0, 0, root, false);
  add(band(shift(kerb, out * 0.02), shift(kerb, out * 0.021), TOP + 0.035, 0.02), pale, 0, 0, 0, root, false);
  add(band(shift(kerb, -out * 0.32), shift(kerb, -out * 0.321), TOP + 0.035, TOP), pale, 0, 0, 0, root, false);
  const gutterMid = shift(kerb, out * GUTTER_W * 0.5);
  for (const i of [1, 6, 11]) {
    const a = gutterMid[i]!, b = gutterMid[i + 1]!;
    add(new PlaneGeometry(0.85, 0.36).rotateX(-Math.PI / 2).rotateY(Math.atan2(-(b[1] - a[1]), b[0] - a[0])), drain.iron, a[0], 0.085, a[1], root, false);
  }
  // Lawn edging, sloping down to the grass; the same strip where the bricks meet the older paving in the east.
  const inside = shift(INNER, 0.28), inOut = Math.hypot(inside[0]![0], inside[0]![1] + 45) < Math.hypot(INNER[0]![0], INNER[0]![1] + 45) ? 1 : -1;
  add(band(INNER, shift(INNER, inOut * 0.28), TOP + 0.002, 0.0), edging, 0, 0, 0, root, false);
  // …and across the south end, over the grass and the footpath that goes on.
  const south: P[] = [roadside(SOUTH), lawnside(SOUTH)];
  add(band(south, south.map(([x, z]) => [x + DOWN[0] * 0.28, z + DOWN[1] * 0.28] as P), TOP + 0.002, 0.03), edging, 0, 0, 0, root, false);
  // Square pits round the trees that stand in the bricks.
  const rim = std(0xb9b5aa, 0.9, forward(12));
  const soil = std(0x5b4a39, 1, forward(9)); // in front of the bricks, which are pulled forward themselves
  for (const [x, z] of [[-39.33, -56.4], [-37.85, -48.03], [-36.38, -39.65], [-30.87, -41.06], [-33.2, -58.6], [-31.6, -48.4]] as const) {
    const g = stand(x, z, 0, DOWN[0], DOWN[1]);
    const H = 0.6, W = 0.1;
    add(new BoxGeometry(H * 2, TOP + 0.02, H * 2), soil, 0, (TOP + 0.02) / 2, 0, g, false);
    for (const e of [-1, 1]) {
      add(new BoxGeometry(H * 2 + W, TOP + 0.05, W), rim, 0, (TOP + 0.05) / 2, e * H, g, false);
      add(new BoxGeometry(W, TOP + 0.05, H * 2 - W), rim, e * H, (TOP + 0.05) / 2, 0, g, false);
    }
  }
  const east: P[] = [kerbE(END_E), INNER[INNER.length - 1]!];
  add(band(east, east.map(([x, z]) => [x + ALONG[0] * 0.3, z + ALONG[1] * 0.3] as P), TOP + 0.002, 0.07), edging, 0, 0, 0, root, false);

  // --- 人文與科學學院 stone sign on the lawn, facing the junction.
  const toRoad: P = [-0.906, -0.423];
  const granite = std(0x5b5d60, 0.6);
  const signTex = canvas(768, 480, (g) => {
    g.fillStyle = '#4c4e52'; g.fillRect(0, 0, 768, 480);
    for (let i = 0; i < 5200; i++) { const v = 60 + ((i * 7919) % 60); g.fillStyle = `rgba(${v},${v},${v + 4},0.5)`; g.fillRect((i * 5077) % 768, (i * 3571) % 480, 2, 2); }
    g.textAlign = 'center'; g.fillStyle = '#eef0ee';
    g.font = "bold 82px 'PingFang TC','Noto Sans TC',sans-serif"; g.fillText('人文與科學學院', 384, 138, 700);
    g.font = "30px Georgia, serif"; g.fillText('College of Humanities and Applied Sciences', 384, 196, 690);
    g.fillStyle = '#d98a3a'; g.fillRect(56, 226, 656, 6);
  });
  {
    const g = stand(-31.7, -62.2, 0, ...toRoad);
    add(new BoxGeometry(2.7, 0.18, 0.75), concrete, 0, 0.09, 0, g);
    add(new BoxGeometry(2.4, 1.5, 0.32), granite, 0, 0.93, 0, g);
    add(new PlaneGeometry(2.4, 1.5), tracker.material(new MeshStandardMaterial({ map: signTex, roughness: 0.6 })), 0, 0.93, 0.165, g, false);
    block(-31.7, -62.2, 2.7, 1.7, 0.75, g.rotation.y);
  }

  // --- Trees: a banyan with hanging roots by the building, the others round it.
  const trunk = mats.trunk, leaf = tracker.material(mats.canopy.clone()), dark = tracker.material(mats.canopy.clone()); // the campus trees are tinted per tree
  leaf.color.setHex(LEAF);
  dark.color.setHex(BANYAN);
  const plant = (x: number, z: number, s: number, yaw: number, mat: Material = leaf): void => {
    for (const [geo, m] of [[tree.trunk, trunk], [tree.canopy, mat]] as const) {
      const o = add(geo.clone(), m, x, 0, z);
      o.scale.setScalar(s);
      o.rotation.y = yaw;
    }
    post(x, z, 0.28 * s, 3);
  };
  for (const [x, z, s, yaw] of [[-28.6, -65.0, 1.25, 0.6], [-22.8, -66.0, 1.2, 2.1], [-33.2, -58.6, 1.2, 1.2], [-29.6, -53.0, 1.3, 3.4], [-24.6, -49.4, 1.2, 0.2], [-31.6, -48.4, 1.15, 4.6]] as const) plant(x, z, s, yaw);
  {
    const bx = -24.6, bz = -60.4;
    for (const [dx, dz, s, y] of [[0, 0, 1.55, 0.4], [1.5, 0.9, 1.35, 2.0], [-1.6, 0.7, 1.35, 3.6], [-0.3, -1.7, 1.3, 5.0]] as const) {
      const c = add(tree.canopy.clone(), dark, bx + dx, 0, bz + dz);
      c.scale.set(s * 1.15, s, s * 1.15);
      c.rotation.y = y;
    }
    // Several trunks grown together, and roots hanging down from the crown to the ground.
    for (const [dx, dz, r] of [[0, 0, 0.42], [0.5, 0.25, 0.28], [-0.45, 0.3, 0.26], [0.1, -0.5, 0.27], [-0.35, -0.35, 0.22]] as const) add(new CylinderGeometry(r * 0.75, r * 1.15, 5, 8), trunk, bx + dx, 2.5, bz + dz);
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4, d = 0.9 + ((i * 37) % 100) / 100 * 1.5, low = i % 3 ? 1.1 + ((i * 53) % 100) / 100 * 1.4 : 0;
      add(new CylinderGeometry(0.02, 0.03, 4.6 - low, 5), trunk, bx + Math.cos(a) * d, low + (4.6 - low) / 2, bz + Math.sin(a) * d);
    }
    post(bx, bz, 0.85, 3);
  }

  // --- Stainless-railed ramp up to the building's west side.
  const steel = std(0xd4d8da, 0.28, { metalness: 0.75 });
  {
    const x0 = -25.2, x1 = -18.4, xEnd = -15.4, z = -55.6, w = 1.7, h = 0.6, len = x1 - x0;
    const side = new Shape([new Vector2(x0, 0), new Vector2(x1, h), new Vector2(xEnd, h), new Vector2(xEnd, 0)]);
    const ramp = new ExtrudeGeometry(side, { depth: w, bevelEnabled: false }).translate(0, 0, z - w / 2);
    add(ramp, concrete);
    const v = new Float32Array(ramp.attributes.position!.array);
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.trimesh(v, new Uint32Array(v.length / 3).map((_, i) => i))));
    const tilt = Math.atan2(h, len), slope = Math.hypot(h, len);
    for (const s of [-1, 1]) {
      const rz = z + s * (w / 2 - 0.06);
      for (const up of [0.25, 0.5, 0.75, 0.95]) {
        add(new CylinderGeometry(0.022, 0.022, slope, 8).rotateZ(Math.PI / 2 + tilt), steel, (x0 + x1) / 2, h / 2 + up, rz);
        add(new CylinderGeometry(0.022, 0.022, xEnd - x1, 8).rotateZ(Math.PI / 2), steel, (x1 + xEnd) / 2, h + up, rz);
      }
      for (let k = 0; k <= 5; k++) { const t = k / 5; add(new CylinderGeometry(0.026, 0.026, 0.97, 8), steel, x0 + len * t, h * t + 0.485, rz); }
      block((x0 + xEnd) / 2, rz, xEnd - x0, 1.5, 0.06, 0);
    }
  }

  // --- Signal pole: striped foot, a mast arm over the south road, the red walking man.
  const pole = std(0x8b9093, 0.45, { metalness: 0.5 }), black = std(0x1c1d1f, 0.6);
  const lamp = (color: number, lit: boolean): MeshStandardMaterial => std(color, 0.4, { emissive: color, emissiveIntensity: lit ? 1.1 : 0.05 });
  const red = lamp(0xe2332a, true);
  {
    const x = -40.45, z = -64.35;
    const hazard = canvas(64, 128, (g) => {
      g.fillStyle = '#f2c21b'; g.fillRect(0, 0, 64, 128); g.fillStyle = '#1b1b1b';
      for (let y = -64; y < 128; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(64, y + 32); g.lineTo(64, y + 48); g.lineTo(0, y + 16); g.closePath(); g.fill(); }
    });
    const g = stand(x, z, 0, 0, -1); // front toward the junction (north): the arm goes to its left-hand side, west
    add(new CylinderGeometry(0.09, 0.13, 6.6, 12), pole, 0, 3.3, 0, g);
    add(new CylinderGeometry(0.26, 0.3, 0.22, 12), pole, 0, TOP + 0.1, 0, g);
    add(new CylinderGeometry(0.135, 0.145, 1.1, 12, 1, true), tracker.material(new MeshStandardMaterial({ map: hazard, roughness: 0.6 })), 0, 1.35, 0, g);
    // Group +x is west here (turned half round).
    add(new CylinderGeometry(0.05, 0.075, 5.6, 10).rotateZ(-Math.PI / 2), pole, 2.8, 6.15, 0, g);
    add(new BoxGeometry(1.15, 0.38, 0.24), black, 4.7, 6.1, 0.06, g);
    [red, lamp(0xf2b31b, false), lamp(0x2fb35a, false)].forEach((m, i) => add(new CylinderGeometry(0.125, 0.125, 0.05, 16).rotateX(Math.PI / 2), m, 4.35 + i * 0.35, 6.1, 0.2, g, false));
    add(new CylinderGeometry(0.34, 0.34, 0.03, 20).rotateX(Math.PI / 2), std(0xc9cdd0, 0.4, { metalness: 0.4 }), 3.6, 6.1, 0.08, g);
    // Pedestrian signal toward the crossing.
    add(new BoxGeometry(0.32, 0.66, 0.2), black, 0.28, 2.75, 0.05, g);
    add(new PlaneGeometry(0.2, 0.22), red, 0.28, 2.9, 0.152, g, false);
    post(x, z, 0.16, 6);
  }

  // --- Notice board, card-reader post, green utility box, round road sign.
  {
    const poster = canvas(256, 512, (g) => {
      g.fillStyle = '#eef3f6'; g.fillRect(0, 0, 256, 512);
      g.fillStyle = '#2b78b8'; g.fillRect(12, 12, 232, 230); g.fillStyle = '#bfe0f0'; g.fillRect(28, 120, 200, 104); g.fillStyle = '#1d4f7c'; g.fillRect(12, 268, 232, 150);
      g.fillStyle = '#fff'; g.font = "bold 40px 'PingFang TC','Noto Sans TC',sans-serif"; g.textAlign = 'center'; g.fillText('校園公告', 128, 80); g.fillText('雲科大', 128, 356);
      g.fillStyle = '#7d8a92'; for (let i = 0; i < 3; i++) g.fillRect(24, 438 + i * 20, 200 - i * 34, 7);
    });
    const g = stand(-39.55, -63.75, TOP, ...toRoad);
    add(new BoxGeometry(0.95, 1.95, 0.1), std(0x4e6b57, 0.6), 0, 1.2, 0, g);
    add(new PlaneGeometry(0.83, 1.8), tracker.material(new MeshStandardMaterial({ map: poster, roughness: 0.7 })), 0, 1.2, 0.056, g, false);
    for (const s of [-1, 1]) add(new BoxGeometry(0.07, 0.3, 0.07), std(0x4e6b57, 0.6), s * 0.4, 0.14, 0, g);
    block(-39.55, -63.75, 0.95, 2.1, 0.14, g.rotation.y);
  }
  const yellow = std(0xe8b01c, 0.55);
  {
    const g = stand(-40.45, -62.7, TOP, -1, 0);
    add(new BoxGeometry(0.75, 0.12, 0.55), concrete, 0, 0.06, 0, g);
    add(new CylinderGeometry(0.075, 0.075, 1.15, 12), yellow, 0, 0.68, 0, g);
    add(new BoxGeometry(0.62, 0.1, 0.24), yellow, 0.12, 1.28, 0, g);
    add(new BoxGeometry(0.2, 0.36, 0.14), std(0xd9dcdd, 0.5), 0.12, 0.98, 0.1, g);
    post(-40.45, -62.7, 0.16, 1.4);
  }
  {
    const g = stand(-38.55, -50.6, TOP, -1, 0.14);
    add(new BoxGeometry(1.0, 0.1, 0.7), concrete, 0, 0.05, 0, g);
    add(new BoxGeometry(0.85, 1.05, 0.55), std(0x1f6a46, 0.6), 0, 0.62, 0, g);
    add(new BoxGeometry(0.92, 0.05, 0.62), std(0x1a5a3b, 0.6), 0, 1.17, 0, g);
    add(new BoxGeometry(0.02, 0.85, 0.01), black, 0, 0.62, 0.28, g, false);
    block(-38.55, -50.6, 0.9, 1.2, 0.6, g.rotation.y);
  }
  {
    const [x, z] = [kerbE(8.2)[0] + 0.2, kerbE(8.2)[1] + 0.75];
    const g = stand(x, z, TOP, 0.9675, -0.2531);
    add(new CylinderGeometry(0.035, 0.035, 2.9, 10), std(0xa9adaf, 0.4, { metalness: 0.5 }), 0, 1.45, 0, g);
    add(new CylinderGeometry(0.32, 0.32, 0.025, 24).rotateX(Math.PI / 2), std(0xb7babc, 0.5, { metalness: 0.4 }), 0, 2.65, 0.02, g);
    const face = canvas(128, 128, (c) => { c.fillStyle = '#1d5fa8'; c.beginPath(); c.arc(64, 64, 64, 0, 7); c.fill(); c.strokeStyle = '#d0312b'; c.lineWidth = 13; c.beginPath(); c.arc(64, 64, 55, 0, 7); c.stroke(); c.beginPath(); c.moveTo(26, 26); c.lineTo(102, 102); c.stroke(); });
    const disc = add(new CylinderGeometry(0.3, 0.3, 0.004, 24).rotateX(Math.PI / 2), std(0x1d5fa8, 0.5), 0, 2.65, 0.036, g, false);
    disc.material = [std(0x1d5fa8, 0.5), tracker.material(new MeshStandardMaterial({ map: face, roughness: 0.5 })), std(0x1d5fa8, 0.5)];
    post(x, z, 0.06, 2.9);
  }

  mergeStatic(root, tracker);
  return {
    dispose(): void {
      root.removeFromParent();
      for (const c of colliders) physics.removeCollider(c, false);
    },
  };
}

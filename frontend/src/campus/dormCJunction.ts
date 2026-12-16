import { BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, DoubleSide, ExtrudeGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Shape, ShapeGeometry, Vector2, type Scene } from 'three';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import { brickTexture } from './dormPaving';

/**
 * C 東側路口（往 G、往橋那個路口，使用者 2026-12-03 衛星圖＋街景）：橋那條路（78／79）下來後左右對稱地用弧形喇叭口張開，
 * 右邊接往東的宿舍路（19），左邊鏡像一小段往 G 棟、盡頭直接是草地；南緣貼著紅磚帶（dormPaving.ts RED_BAND）。
 * 整片柏油沒有任何標線（蓋在原本的路面與標線上面；78／79 也設成 plain）。兩邊弧形人行道都是紅磚，比柏油高 15 cm、側面灰色緣石。
 *
 * 座標：J = 79 與 19 的交點，s 沿 79 往北（往橋），o 往東。
 */
const J = [26.52, 281.11] as const;
const D = [-0.1575, -0.9875] as const; // north, along 79
const E = [0.9875, -0.1575] as const; // east
const F = (o: number, s: number): [number, number] => [J[0] + E[0] * o + D[0] * s, J[1] + E[1] * o + D[1] * s];
/** Frame (o, s) of a world point. */
const toF = (x: number, z: number): [number, number] => {
  const rx = x - J[0], rz = z - J[1];
  return [rx * E[0] + rz * E[1], rx * D[0] + rz * D[1]];
};
/** Dorm paving grid (dormPaving.ts) → world, for the brick band's north edge. */
const grid = (u: number, v: number): [number, number] => [2.5 + 0.9815 * u + 0.191 * v, 362.8 - 0.191 * u + 0.9815 * v];

const HW = 4; // half the road width (campus lane 8 m)
const R = 10; // fillet radius
const ARM = 15; // how far the asphalt runs out east / west from the axis
const TOP = 33; // north end of the patch (bridge's south end)
const WALK = 3; // sidewalk width（跟新橋的人行道一樣寬）
/** 人行道往北一路接到橋頭：79 與 78 的交點（s 23.37）以北順著 78 微微偏西，橋南端在 s 39.35、軸線偏 o −0.58。 */
const BEND = 23.37, BRIDGE_S = 39.35, BRIDGE_O = -0.58;
const KERB = 0.15; // 人行道比柏油高一點（使用者：稍微突起）

function arc(co: number, cs: number, r: number, a0: number, a1: number, n = 20): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [co + r * Math.cos(a), cs + r * Math.sin(a)] as [number, number];
  });
}

/** Asphalt outline (o, s), counter-clockwise-ish, mirrored about o = 0. */
function asphalt(): [number, number][] {
  // South edge: the brick band's north edge in the middle, the arms' south kerbs (s = −HW) outside it.
  const b0 = toF(...grid(26.2, -72.3)), b1 = toF(...grid(50.2, -72.3));
  const cs = HW + R; // fillet centres at (±(HW + R), HW + R)
  return [
    [-HW, TOP],
    ...arc(-cs, cs, R, 0, -Math.PI / 2).slice(0, -1), // left fillet: down the road edge, out to the west arm's north kerb
    [-cs, HW],
    [-ARM, HW],
    [-ARM, -HW],
    [b0[0], -HW],
    b0,
    b1,
    [ARM, -HW],
    [ARM, HW],
    [cs, HW],
    ...arc(cs, cs, R, -Math.PI / 2, -Math.PI).slice(1), // right fillet
    [HW, TOP],
  ];
}

/** One curved sidewalk (o, s): outside the fillet on side `sg` (−1 west, +1 east); `extra` widens it outwards (tree clearings). */
function sidewalk(sg: number, extra = 0): [number, number][] {
  const cs = HW + R;
  const outer = arc(sg * cs, cs, R - WALK - extra, sg > 0 ? -Math.PI : 0, -Math.PI / 2);
  const inner = arc(sg * cs, cs, R, -Math.PI / 2, sg > 0 ? -Math.PI : 0);
  const pts: [number, number][] = [
    [sg * HW + BRIDGE_O, BRIDGE_S + extra],
    [sg * (HW + WALK + extra) + BRIDGE_O, BRIDGE_S + extra],
    [sg * (HW + WALK + extra), BEND],
    ...outer,
    [sg * (ARM + extra), HW + WALK + extra],
    [sg * (ARM + extra), HW],
    ...inner,
    [sg * HW, BEND],
  ];
  return pts;
}

/** Keep the campus tree scatter and street props off the asphalt and the sidewalks (1.5 m margin), world rings. */
export function dormCJunctionClearings(): number[][] {
  const m = 1.5;
  const deck: [number, number][] = [[-ARM - m, HW], [-ARM - m, -HW - m], [ARM + m, -HW - m], [ARM + m, HW], [HW, HW + R], [HW, TOP + m], [-HW, TOP + m], [-HW, HW + R]];
  return [deck, sidewalk(-1, m), sidewalk(1, m)].map((r) => r.flatMap(([o, s]) => F(o, s)));
}

/** A raised slab over an (o, s) outline: top 0 → `h` above `y0`, UVs in world metres / `uvScale`. */
function slabGeo(pts: readonly [number, number][], y0: number, h: number, uvScale: number): BufferGeometry {
  const shape = new Shape(pts.map(([o, s]) => {
    const [x, z] = F(o, s);
    return new Vector2(x, -z);
  }));
  const g = new ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2).translate(0, y0, 0);
  const pos = g.attributes.position!, uv = g.attributes.uv!;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + pos.getY(i) * 0.7) / uvScale, (pos.getZ(i) + pos.getY(i) * 0.7) / uvScale);
  g.computeVertexNormals();
  return g;
}

function shapeGeo(pts: readonly [number, number][], y: number, uvScale: number): BufferGeometry {
  const world = pts.map(([o, s]) => F(o, s));
  const shape = new Shape(world.map(([x, z]) => new Vector2(x, -z)));
  const g = new ShapeGeometry(shape).rotateX(-Math.PI / 2);
  const pos = g.attributes.position!;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, y);
    uv[i * 2] = pos.getX(i) / uvScale;
    uv[i * 2 + 1] = pos.getZ(i) / uvScale;
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Along the kerb of side `sg` from the bridge round to the arm: points (o, s) `off` metres out on the asphalt. */
function kerbLine(sg: number, off: number): [number, number][] {
  const cs = HW + R;
  const line: [number, number][] = [
    [sg * HW + BRIDGE_O, BRIDGE_S], [sg * HW, BEND],
    ...(sg > 0 ? arc(cs, cs, R, -Math.PI, -Math.PI / 2) : arc(-cs, cs, R, 0, -Math.PI / 2)),
    [sg * ARM, HW],
  ];
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] + (sg * (b[1] - a[1]) * off) / l, p[1] - (sg * (b[0] - a[0]) * off) / l];
  });
}

/**
 * 路邊排水（使用者 2026-12-16 街景）：柏油和紅磚人行道之間一條水泥側溝，隔幾公尺一塊鑄鐵格柵，靠橋那端一塊大的鍍鋅鋼格柵；
 * 東側從橋頭到轉彎前一條黃線；路面上三個人孔蓋，磚面收邊一條淺色緣石。
 */
function createDrains(scene: Scene, tracker: ResourceTracker): { dispose(): void } {
  const Y = 0.078, GUTTER = 0.5;
  const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (g) draw(g);
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const decal = (layer: number, extra: ConstructorParameters<typeof MeshStandardMaterial>[0]): MeshStandardMaterial =>
    tracker.material(new MeshStandardMaterial({ roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -8 - layer * 2, polygonOffsetUnits: -16 - layer * 4, ...extra }));
  const meshes: Mesh[] = [];
  const show = (geo: BufferGeometry, mat: MeshStandardMaterial, name: string): void => {
    const m = new Mesh(tracker.geometry(geo), mat);
    m.receiveShadow = true;
    m.name = name;
    scene.add(m);
    meshes.push(m);
  };
  /** Flat band between two (o, s) lines; v runs in metres along it. */
  const band = (a: readonly [number, number][], b: readonly [number, number][], y: number): BufferGeometry => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    let run = 0;
    a.forEach((p, i) => {
      if (i) run += Math.hypot(p[0] - a[i - 1]![0], p[1] - a[i - 1]![1]);
      const [ax, az] = F(...p), [bx, bz] = F(...b[i]!);
      pos.push(ax, y, az, bx, y, bz);
      uv.push(0, run, 1, run);
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    return g;
  };
  const gutterTex = paint(64, 256, (g) => {
    g.fillStyle = '#a7a297'; g.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 700; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.12)' : 'rgba(50,46,40,0.14)'; g.fillRect((i * 37) % 64, (i * 91) % 256, 2, 3); }
    g.fillStyle = 'rgba(60,56,50,0.45)'; g.fillRect(0, 0, 6, 256); // dirt against the kerb
    g.fillStyle = 'rgba(50,46,42,0.7)'; g.fillRect(0, 0, 64, 3); // joint every 2 m
  });
  gutterTex.wrapT = RepeatWrapping;
  gutterTex.repeat.set(1, 0.5);
  const gutter = decal(0, { map: gutterTex, side: DoubleSide }), yellow = decal(1, { color: 0xe8c22e, side: DoubleSide }), edge = decal(0, { color: 0xc9c4b9, side: DoubleSide });
  const iron = decal(1, { roughness: 0.6, metalness: 0.35, map: paint(128, 64, (g) => {
    g.fillStyle = '#4b3f39'; g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#15120f'; for (let x = 10; x < 118; x += 12) g.fillRect(x, 8, 6, 48);
    g.strokeStyle = '#6d5f57'; g.lineWidth = 4; g.strokeRect(2, 2, 124, 60);
  }) });
  const galvanised = decal(1, { roughness: 0.5, metalness: 0.4, map: paint(256, 96, (g) => {
    g.fillStyle = '#23272a'; g.fillRect(0, 0, 256, 96);
    g.fillStyle = '#aeb6ba'; for (let x = 6; x < 250; x += 8) g.fillRect(x, 4, 4, 88);
    g.fillStyle = '#c6cdd0'; for (const y of [2, 24, 46, 68, 88]) g.fillRect(0, y, 256, 5);
    g.strokeStyle = '#8d969a'; g.lineWidth = 6; g.strokeRect(3, 3, 250, 90);
  }) });
  const cover = decal(1, { roughness: 0.6, metalness: 0.3, map: paint(128, 128, (g) => {
    g.fillStyle = '#8f8f8b'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#a9a9a4'; for (let y = 8; y < 124; y += 12) for (let x = 8 + ((y / 12) % 2 | 0) * 6; x < 124; x += 12) g.fillRect(x, y, 7, 5);
    g.strokeStyle = '#5c5c59'; g.lineWidth = 7; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 44, 0, 7); g.stroke();
  }) });
  /** A cover lying on the line at `at` metres from the bridge, `w` long and `d` deep, centred `off` from the kerb. */
  const lay = (sg: number, at: number, off: number, w: number, d: number, mat: MeshStandardMaterial, name: string): void => {
    const line = kerbLine(sg, off);
    let run = 0;
    for (let i = 1; i < line.length; i++) {
      const [ao, as] = line[i - 1]!, [bo, bs] = line[i]!, l = Math.hypot(bo - ao, bs - as);
      if (run + l < at) { run += l; continue; }
      const [x, z] = F(ao + ((bo - ao) * (at - run)) / l, as + ((bs - as) * (at - run)) / l), [x0, z0] = F(ao, as), [x1, z1] = F(bo, bs);
      show(new PlaneGeometry(w, d).rotateX(-Math.PI / 2).rotateY(Math.atan2(-(z1 - z0), x1 - x0)).translate(x, Y + 0.006, z), mat, name);
      return;
    }
  };
  for (const sg of [-1, 1]) {
    show(band(kerbLine(sg, 0), kerbLine(sg, GUTTER), Y), gutter, '側溝');
    show(band(kerbLine(sg, 0.01), kerbLine(sg, -0.22), 0.02 + KERB + 0.006), edge, '緣石');
    for (const at of [5.5, 13.5, 21.5, 30]) lay(sg, at, GUTTER / 2, 0.8, 0.36, iron, '排水格柵');
    lay(sg, 9.5, GUTTER / 2, 1.5, 0.46, galvanised, '鋼格柵');
  }
  const straight = (off: number): [number, number][] => kerbLine(1, off).slice(0, 3);
  show(band(straight(GUTTER), straight(GUTTER + 0.12), Y + 0.002), yellow, '黃線');
  for (const [o, s] of [[-1.6, 27], [1.4, 12], [-2.2, 2]] as const) {
    const [x, z] = F(o, s);
    show(new CircleGeometry(0.38, 28).rotateX(-Math.PI / 2).translate(x, Y + 0.004, z), cover, '人孔蓋');
  }
  return { dispose() { for (const m of meshes) scene.remove(m); } };
}

export function createDormCJunction(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, road: MeshStandardMaterial): { dispose(): void } {
  // Same asphalt as the roads, pulled further forward so it hides the roads' markings and kerb lines under it.
  const asphaltMat = tracker.material(road.clone());
  asphaltMat.polygonOffset = true;
  asphaltMat.polygonOffsetFactor = -6;
  asphaltMat.polygonOffsetUnits = -12;
  const deck = new Mesh(tracker.geometry(shapeGeo(asphalt(), 0.07, 6)), asphaltMat);
  deck.receiveShadow = true;
  deck.name = 'C 東側路口柏油';
  scene.add(deck);

  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  if (g) brickTexture(g);
  const tex = tracker.texture(new CanvasTexture(c));
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.anisotropy = 8;
  const brick = tracker.material(new MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  const kerbSide = tracker.material(new MeshStandardMaterial({ color: 0xa9a7a0, roughness: 0.9 })); // 側面灰色緣石
  const colliders: RAPIER.Collider[] = [];
  const walks = [-1, 1].map((sg) => {
    const geo = tracker.geometry(slabGeo(sidewalk(sg), 0.02, KERB, 2));
    const m = new Mesh(geo, [brick, kerbSide]);
    m.receiveShadow = true;
    m.castShadow = true;
    m.name = 'C 東側路口人行道';
    scene.add(m);
    // Walkable top (the character autosteps the 15 cm kerb).
    const v = new Float32Array(geo.attributes.position!.array);
    const idx = geo.index ? new Uint32Array(geo.index.array) : new Uint32Array(v.length / 3).map((_, i) => i);
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.trimesh(v, idx)));
    return m;
  });

  const drains = createDrains(scene, tracker);

  return {
    dispose(): void {
      drains.dispose();
      scene.remove(deck);
      for (const m of walks) scene.remove(m);
      for (const c of colliders) physics.removeCollider(c, false);
    },
  };
}

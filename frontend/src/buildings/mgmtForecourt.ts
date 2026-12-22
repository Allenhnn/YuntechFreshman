import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Mesh,
  PlaneGeometry,
  CatmullRomCurve3,
  ExtrudeGeometry,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type CanvasTexture,
  type Group,
  type Material,
  type MeshStandardMaterial,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceTracker } from '../core/resources';

/**
 * 管理一館 entrance forecourt (街景 2024-06，使用者 2026-12-22 確認的提案圖): pink and white pavers out to the sidewalk, one long
 * raised bed along each wing (shortened to the user's red lines, plan x 21.1), three pine planters a side toward the road,
 * a fan palm in each corner, shrub planters behind the two middle columns, the reclining bronze on its strip of lawn, and
 * the concrete faces of the three walls round the court. Laid out in 管理一館's plan frame (+X west, +Y north).
 */
export interface ForecourtCtx {
  g: Group;
  tracker: ResourceTracker;
  mat: (o: ConstructorParameters<typeof MeshStandardMaterial>[0]) => MeshStandardMaterial;
  canvasTex: (w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) => CanvasTexture;
  box: (m: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => void;
  solid: (x: number, y: number, z: number, hw: number, hh: number, hd: number) => void;
  solidCyl: (x: number, y: number, z: number, hh: number, r: number) => void;
  curb: Material;
  hedge: Material;
  /** Middle of the passage, the wing faces either side of it, the 3F rooms' front edge and the sculpture's centre. */
  mid: number; ys: number; yn: number; fx: number;
  sculpt: { x: number; y: number };
}

type P2 = [number, number];
const BED_END = 21.1; // the user's red lines
/** The road's near kerb (its back edge) at plan y: not quite square to the building, with a slight bend at y 29.7. */
const kerbAt = (y: number): number => -24.7 + (y > 29.7 ? (29.7 - y) * 0.0451 : (29.7 - y) * 0.0434) + 4.15;
/** Grey concrete band between the pavers and the kerb. */
const BAND = 1.9, SIDE_S = 24.2, SIDE_N = 53.6;

function lcg(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

export function buildForecourt(ctx: ForecourtCtx): void {
  const { g, tracker, mat, canvasTex, box, solid, solidCyl, curb, hedge, mid, ys, yn, fx, sculpt } = ctx;
  const add = (geo: BufferGeometry, m: Material, shadow = true): Mesh => {
    const mesh = new Mesh(tracker.geometry(geo), m);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const addAll = (list: BufferGeometry[], m: Material, shadow = true): void => {
    const plain = list.map((ge) => { const n = ge.index ? ge.toNonIndexed() : ge; if (n !== ge) ge.dispose(); return n; });
    add(mergeGeometries(plain, false)!, m, shadow);
    for (const ge of plain) ge.dispose();
  };
  const flat = (ring: P2[], y: number): BufferGeometry =>
    new ShapeGeometry(new Shape(ring.map(([x, z]) => new Vector2(x, -z)))).rotateX(-Math.PI / 2).translate(0, y, 0);
  const slab = (ring: P2[], h: number): BufferGeometry =>
    new ExtrudeGeometry(new Shape(ring.map(([x, z]) => new Vector2(x, -z))), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2);

  // --- Pavers: 30 cm squares of four 20 × 10 cm blocks turning round a 10 cm one, white round pink and pink round white
  // in a chequer. One canvas is 8 × 8 squares (2.4 m). ---
  const paver = canvasTex(1024, 1024, (c) => {
    const U = 1024 / 24, r = lcg(23);
    c.fillStyle = '#8d8378'; c.fillRect(0, 0, 1024, 1024);
    const stone = (x: number, y: number, w: number, h: number, pink: boolean): void => {
      c.fillStyle = pink ? `hsl(${6 + r() * 6},${26 + r() * 10}%,${66 + r() * 9}%)` : `hsl(${32 + r() * 10},${14 + r() * 8}%,${77 + r() * 9}%)`;
      c.fillRect(x * U + 1.5, y * U + 1.5, w * U - 3, h * U - 3);
      for (let k = 0; k < 8; k++) {
        c.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(70,50,45,0.07)';
        c.fillRect(x * U + 2 + r() * (w * U - 12), y * U + 2 + r() * (h * U - 12), 4 + r() * 8, 3 + r() * 6);
      }
    };
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const x = i * 3, y = j * 3, pink = (i + j) % 2 === 0;
      stone(x, y, 2, 1, pink); stone(x + 2, y, 1, 2, pink); stone(x + 1, y + 2, 2, 1, pink); stone(x, y + 1, 1, 2, pink);
      stone(x + 1, y + 1, 1, 1, !pink);
    }
  });
  paver.wrapS = paver.wrapT = RepeatWrapping;
  paver.anisotropy = 8;
  paver.repeat.set(1 / 2.4, 1 / 2.4);
  add(flat([[kerbAt(SIDE_S) + BAND, SIDE_S], [5, 24.2], [5, 26.7], [BED_END - 0.1, 26.7], [BED_END - 0.1, ys], [fx - 0.1, ys], [fx - 0.1, yn], [BED_END - 0.1, yn], [BED_END - 0.1, 51.1], [5, 51.1], [5, SIDE_N], [kerbAt(SIDE_N) + BAND, SIDE_N], [kerbAt(29.7) + BAND, 29.7]], 0.075), // over the footpath that crosses it
    mat({ map: paver, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), false);

  // --- The road side (街景 2024-06，使用者 2026-12-23): the pavers end at a pale edging, then a grey concrete band with a row of
  // stainless hoops to the kerb. Open to the road: no hedge, no trees; a notice board at either end and a traffic mirror. ---
  {
    const strip = (a: number, b: number, y: number): BufferGeometry =>
      flat([[kerbAt(SIDE_S) + a, SIDE_S], [kerbAt(SIDE_S) + b, SIDE_S], [kerbAt(29.7) + b, 29.7], [kerbAt(SIDE_N) + b, SIDE_N], [kerbAt(SIDE_N) + a, SIDE_N], [kerbAt(29.7) + a, 29.7]], y);
    const over = { polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 };
    add(strip(0, BAND, 0.077), mat({ color: 0x9a968d, roughness: 1, ...over }), false);
    add(strip(BAND - 0.08, BAND + 0.08, 0.079), mat({ color: 0xd9d4c8, roughness: 0.95, ...over, polygonOffsetFactor: -8 }), false);
    const steel = mat({ color: 0xc9ccce, roughness: 0.25, metalness: 0.85 });
    const hoops: BufferGeometry[] = [];
    for (let y = SIDE_S + 1.6; y < SIDE_N - 1; y += 2.62) {
      if (Math.abs(y - 29.8) < 1.5) continue; // the zebra crossing
      const x = kerbAt(y) + 0.75, w = 0.55, h = 0.5, r = 0.14, T = 0.03;
      for (const s of [-1, 1]) {
        hoops.push(new CylinderGeometry(T, T, h - r, 8).translate(x, (h - r) / 2 + 0.07, y + s * w));
        hoops.push(new TorusGeometry(r, T, 6, 8, Math.PI / 2).rotateY(s > 0 ? -Math.PI / 2 : Math.PI / 2).translate(x, h - r + 0.07, y + s * (w - r)));
      }
      hoops.push(new CylinderGeometry(T, T, 2 * (w - r), 8).rotateX(Math.PI / 2).translate(x, h + 0.07, y));
      solid(x, 0.3, y, 0.05, 0.3, w + 0.03);
    }
    addAll(hoops, steel);
    // North end: a white-framed board with two sheets. South end: a plain dark one. Both face the forecourt.
    const frame = mat({ color: 0xe8e8e4, roughness: 0.6 }), sheet = mat({ color: 0xa9adab, roughness: 0.8 }), dark = mat({ color: 0x3f4144, roughness: 0.7 });
    const nb = { x: kerbAt(52.3) + 2.9, y: 52.3 }, sb = { x: kerbAt(25.4) + 2.6, y: 25.4 };
    for (const s of [-0.65, 0.65]) box(frame, nb.x - 0.04, nb.x + 0.04, 0, 2, nb.y + s - 0.04, nb.y + s + 0.04);
    for (const h of [0.35, 1.13, 1.92]) box(frame, nb.x - 0.04, nb.x + 0.04, h, h + 0.08, nb.y - 0.61, nb.y + 0.61);
    for (const h of [0.43, 1.21]) box(sheet, nb.x - 0.02, nb.x + 0.02, h, h + 0.71, nb.y - 0.61, nb.y + 0.61);
    solid(nb.x, 1, nb.y, 0.05, 1, 0.7);
    box(dark, sb.x - 0.05, sb.x + 0.05, 0.12, 1.75, sb.y - 0.95, sb.y + 0.95);
    for (const s of [-0.8, 0.8]) box(dark, sb.x - 0.04, sb.x + 0.04, 0, 0.12, sb.y + s - 0.05, sb.y + s + 0.05);
    solid(sb.x, 0.9, sb.y, 0.06, 0.9, 0.95);
    // Convex traffic mirror on a pole beside it.
    const mx = kerbAt(23.4) + 0.7, mz = 23.4;
    add(new CylinderGeometry(0.035, 0.035, 2.6, 8).translate(mx, 1.3, mz), steel);
    add(new CylinderGeometry(0.42, 0.42, 0.05, 28).rotateZ(Math.PI / 2).translate(mx + 0.06, 2.45, mz), mat({ color: 0xf2f0ea, roughness: 0.6 }));
    add(new CylinderGeometry(0.36, 0.36, 0.05, 28).rotateZ(Math.PI / 2).translate(mx + 0.08, 2.45, mz), mat({ color: 0x8fa9b8, roughness: 0.15, metalness: 0.5 }));
    solidCyl(mx, 1.3, mz, 1.3, 0.05);
  }

  // --- The two raised beds: a grey kerb wall, a clipped hedge behind it, grass in the rest. ---
  const KERB = 0.48;
  const lawn = mat({ color: 0x6fa544, roughness: 1 });
  const bright = mat({ color: 0x5f9a35, roughness: 0.95 });
  const south: P2[] = [[BED_END, 26.8], [BED_END, 25.3], [20.4, 24.75], [19.7, 23.75], [19.42, 22.5], [19.42, 19.55], [10, 19.55], [8.45, 19.2], [7.35, 18.1], [6.92, 16.5], [5, 16.5], [5, 26.8]];
  const north: P2[] = [[BED_END, 51], [5, 51], [5, 59], [6.95, 59], [6.95, 52.75], [BED_END, 52.75]];
  for (const ring of [south, north]) add(slab(ring, KERB), curb);
  addAll([
    flat([[BED_END - 0.3, 26.5], [BED_END - 0.3, 25.2], [20.4, 24.75], [19.7, 23.75], [19.42, 22.5], [19.42, 19.55], [10, 19.55], [8.45, 19.2], [7.35, 18.1], [6.95, 16.8], [5.3, 16.8], [5.3, 26.5]], KERB + 0.01),
    flat([[BED_END - 0.3, 51.3], [5.3, 51.3], [5.3, 58.7], [6.95, 58.7], [6.95, 52.75], [BED_END - 0.3, 52.75]], KERB + 0.01),
  ], lawn, false);
  // Hedges: a row of overlapping lumps on a solid core, so the top is not a ruled edge.
  const hedgeGeos: BufferGeometry[] = [];
  const hr = lcg(41);
  const hedgeRow = (x0: number, x1: number, z0: number, z1: number, h: number): void => {
    hedgeGeos.push(new BoxGeometry(x1 - x0, h * 0.8, z1 - z0).translate((x0 + x1) / 2, KERB + h * 0.4, (z0 + z1) / 2));
    const alongX = x1 - x0 > z1 - z0, len = alongX ? x1 - x0 : z1 - z0, wide = alongX ? z1 - z0 : x1 - x0;
    for (let a = 0.3; a < len - 0.2; a += 0.42) {
      const s = wide * (0.5 + hr() * 0.07);
      hedgeGeos.push(new IcosahedronGeometry(1, 1).scale(alongX ? 0.4 : s, h * 0.4, alongX ? s : 0.4)
        .translate(alongX ? x0 + a : (x0 + x1) / 2, KERB + h * (0.72 + hr() * 0.08), alongX ? (z0 + z1) / 2 : z0 + a));
    }
  };
  hedgeRow(5.35, BED_END - 0.35, 25.45, 26.45, 0.55);
  hedgeRow(5.35, 6.25, 16.9, 25.4, 0.55);
  hedgeRow(5.35, BED_END - 0.35, 51.35, 52.35, 0.55);
  addAll(hedgeGeos, bright);
  for (const [x0, x1, z0, z1] of [[5, 10, 16.6, 26.8], [10, 19.4, 19.6, 26.8], [19.4, BED_END, 23, 26.8], [5, BED_END, 51, 52.7], [5, 6.9, 52.7, 59]] as const)
    solid((x0 + x1) / 2, KERB / 2, (z0 + z1) / 2, (x1 - x0) / 2, KERB / 2, (z1 - z0) / 2);
  for (const [x0, x1, z0, z1] of [[5.35, BED_END - 0.35, 25.45, 26.45], [5.35, 6.25, 16.9, 25.4], [5.35, BED_END - 0.35, 51.35, 52.35]] as const)
    solid((x0 + x1) / 2, KERB + 0.3, (z0 + z1) / 2, (x1 - x0) / 2, 0.3, (z1 - z0) / 2);
  // The two dark stone markers on the north kerb.
  const markerM = mat({ color: 0x6b6058, roughness: 0.7 });
  for (const x of [8.95, 9.65]) add(new BoxGeometry(0.55, 0.55, 0.5).rotateX(0.18).translate(x, KERB + 0.26, 51.2), markerM);

  // --- Fan palms: a thick ringed trunk, a round crown of grey-green pleated fans over a skirt of dead ones. ---
  const trunkM = mat({ color: 0x6a5a4b, roughness: 1 });
  const fanM = mat({ color: 0x7fa07c, roughness: 0.8, side: 2, flatShading: true });
  const deadM = mat({ color: 0x5d5140, roughness: 1, side: 2, flatShading: true });
  const trunkG: BufferGeometry[] = [], fanG: BufferGeometry[] = [], deadG: BufferGeometry[] = [];
  /** One leaf along +x: a stalk of `s` m, then a pleated half-round fan of radius `r`. */
  const fan = (s: number, r: number): BufferGeometry => {
    const N = 12, pos: number[] = [];
    const rim = (i: number): [number, number, number] => {
      const a = ((i / N) - 0.5) * Math.PI * 1.25, rr = r * (i % 2 ? 0.74 : 1);
      return [s + Math.cos(a) * rr, (i % 2 ? 0.1 : 0) - rr * 0.12, Math.sin(a) * rr];
    };
    for (let i = 0; i < N; i++) pos.push(s, 0, 0, ...rim(i), ...rim(i + 1));
    pos.push(0, 0, -0.03, 0, 0, 0.03, s, 0, 0);
    const ge = new BufferGeometry();
    ge.setAttribute('position', new Float32BufferAttribute(pos, 3));
    ge.setAttribute('uv', new Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
    ge.computeVertexNormals();
    return ge;
  };
  const palm = (x: number, z: number, h: number, seed: number): void => {
    const r = lcg(seed);
    trunkG.push(new CylinderGeometry(0.24, 0.34, h, 10).translate(x, KERB + h / 2, z));
    for (let k = 0; k < 34; k++) {
      const el = -0.35 + (k / 33) * 1.6; // drooping outside, upright in the middle
      fanG.push(fan(0.75 + r() * 0.3, 0.95).rotateZ(el).rotateY(k * 2.4).translate(x, KERB + h, z));
    }
    for (let k = 0; k < 12; k++) deadG.push(fan(0.35, 0.8).rotateZ(-1.15 - r() * 0.2).rotateY(k * 0.53).translate(x, KERB + h - 0.15, z));
    solidCyl(x, KERB + h / 2, z, h / 2, 0.34);
  };
  palm(15, 23, 4.6, 5);
  palm(5.95, 55.4, 7.2, 9);
  addAll(trunkG, trunkM); addAll(fanG, fanM); addAll(deadG, deadM);

  // --- Pines in white planters, three a side, toward the road. ---
  const white = mat({ color: 0xe4e1d9, roughness: 0.9 });
  const soil = mat({ color: 0x5f4636, roughness: 1 });
  const pineM = mat({ color: 0x3e6a35, roughness: 1, flatShading: true });
  const pineG: BufferGeometry[] = [], stemG: BufferGeometry[] = [];
  const pr = lcg(77);
  for (const z of [25.7, 52.1]) for (const x of [0.5, -3.1, -6.7]) {
    const W = 1.3, D = 1.1, H = 0.68, T = 0.22;
    box(white, x - W, x + W, 0, H, z - D, z - D + T);
    box(white, x - W, x + W, 0, H, z + D - T, z + D);
    box(white, x - W, x - W + T, 0, H, z - D + T, z + D - T);
    box(white, x + W - T, x + W, 0, H, z - D + T, z + D - T);
    box(soil, x - W + T, x + W - T, 0, H - 0.1, z - D + T, z + D - T);
    solid(x, H / 2, z, W, H / 2, D);
    // A leaning, twice-bent trunk with flat pads of needles stepping up it.
    let p = new Vector3(x, H - 0.1, z), th = pr() * Math.PI * 2;
    for (let k = 0; k < 3; k++) {
      const q = p.clone().add(new Vector3(Math.cos(th) * 0.26, 0.72, Math.sin(th) * 0.26));
      const d = q.clone().sub(p), L = d.length();
      const seg = new CylinderGeometry(0.07 - k * 0.015, 0.09 - k * 0.015, L, 7).translate(0, L / 2, 0);
      seg.rotateZ(-Math.acos(d.y / L)).rotateY(-Math.atan2(d.z, d.x)).translate(p.x, p.y, p.z);
      stemG.push(seg);
      p = q; th += 2.2;
      for (let j = 0; j < 4 - k; j++) {
        const a = th + (j * Math.PI * 2) / (4 - k), out = (0.85 - k * 0.22) * (0.8 + pr() * 0.3), s = 0.62 - k * 0.1;
        pineG.push(new IcosahedronGeometry(1, 1).scale(s, 0.2, s * 0.85).rotateY(a).translate(p.x + Math.cos(a) * out, p.y + (pr() - 0.3) * 0.22, p.z + Math.sin(a) * out));
      }
    }
    pineG.push(new IcosahedronGeometry(1, 1).scale(0.5, 0.24, 0.5).translate(p.x, p.y + 0.16, p.z));
  }
  addAll(pineG, pineM); addAll(stemG, trunkM);

  // --- Shrub planters behind the two middle columns, as wide as they are (使用者 2026-12-22 紅框). ---
  const bushG: BufferGeometry[] = [];
  const br = lcg(13);
  for (const z of [mid - 5, mid + 5]) {
    const x0 = 27.45, x1 = 30.95, hw = 0.375, H = 0.62;
    box(curb, x0, x1, 0, H - 0.06, z - hw, z + hw);
    box(white, x0, x1 + 0.03, H - 0.06, H, z - hw - 0.03, z - hw + 0.11);
    box(white, x0, x1 + 0.03, H - 0.06, H, z + hw - 0.11, z + hw + 0.03);
    box(white, x1 - 0.11, x1 + 0.03, H - 0.06, H, z - hw + 0.11, z + hw - 0.11);
    for (let x = x0 + 0.25; x < x1 - 0.2; x += 0.27)
      bushG.push(new IcosahedronGeometry(1, 1).scale(0.27, 0.24 + br() * 0.1, 0.27).rotateY(br() * 3).translate(x, H + 0.14 + br() * 0.06, z + (br() - 0.5) * 0.08));
    solid((x0 + x1) / 2, 0.45, z, (x1 - x0) / 2, 0.45, hw);
  }
  addAll(bushG, hedge);

  // --- The bronze: two low round steps, a kerbed strip of lawn, and the reclining figure on it — a horn curling up at the
  // south end, a small wave, a big teardrop at the north. ---
  const pale = mat({ color: 0xe9e5dc, roughness: 0.85 });
  for (const [r, y0, h] of [[3.4, 0, 0.16], [2.9, 0.16, 0.14]] as const) add(new CylinderGeometry(r, r, h, 56).translate(sculpt.x, y0 + h / 2 + 0.035, sculpt.y), pale);
  solidCyl(sculpt.x, 0.165, sculpt.y, 0.165, 3.4);
  const BASE = 0.33, LAWN = BASE + 0.34;
  box(curb, sculpt.x - 0.85, sculpt.x + 0.85, BASE, LAWN, sculpt.y - 1.95, sculpt.y + 1.95);
  add(flat([[sculpt.x - 0.75, sculpt.y - 1.85], [sculpt.x + 0.75, sculpt.y - 1.85], [sculpt.x + 0.75, sculpt.y + 1.85], [sculpt.x - 0.75, sculpt.y + 1.85]], LAWN + 0.01), lawn, false);
  solid(sculpt.x, 0.95, sculpt.y, 0.85, 0.65, 1.95);
  {
    // [along, height, radius]
    const spine: [number, number, number][] = [[-0.62, 1.72, 0.03], [-1.0, 1.72, 0.13], [-1.42, 1.32, 0.25], [-1.5, 0.75, 0.33], [-1.12, 0.36, 0.34], [-0.68, 0.36, 0.22],
      [-0.42, 0.62, 0.15], [-0.16, 0.66, 0.14], [0.02, 0.4, 0.14], [0.26, 0.34, 0.15], [0.5, 0.56, 0.22], [0.86, 0.66, 0.38], [1.3, 0.62, 0.5]];
    const path = new CatmullRomCurve3(spine.map(([a, h]) => new Vector3(0, h, a)));
    const N = 96, M = 14, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, f = t * (spine.length - 1), k = Math.min(spine.length - 2, Math.floor(f)), u = f - k;
      const p = path.getPoint(t), tan = path.getTangent(t), R = spine[k]![2] + (spine[k + 1]![2] - spine[k]![2]) * (u * u * (3 - 2 * u));
      for (let j = 0; j < M; j++) { // the curve lies in the x = 0 plane, so the frame is x and tangent × x
        const a = (j / M) * Math.PI * 2, n = Math.sin(a) * R;
        pos.push(Math.cos(a) * R * 0.8, p.y - tan.z * n, p.z + tan.y * n);
      }
      if (i < N) for (let j = 0; j < M; j++) {
        const a = i * M + j, b = i * M + ((j + 1) % M);
        idx.push(a, a + M, b, b, a + M, b + M);
      }
    }
    const ge = new BufferGeometry();
    ge.setAttribute('position', new Float32BufferAttribute(pos, 3));
    ge.setAttribute('uv', new Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
    ge.setIndex(idx);
    ge.computeVertexNormals();
    ge.translate(sculpt.x, LAWN - 0.02, sculpt.y);
    const bronze = mat({ color: 0x4a4744, roughness: 0.35, metalness: 0.75, side: 2 });
    add(ge, bronze);
    add(new SphereGeometry(0.5, 24, 18).scale(0.8, 1, 1.05).translate(sculpt.x, LAWN + 0.6, sculpt.y + 1.3), bronze); // the drop's round end
  }

  // --- The three faces round the court, as in the photos: grey concrete, windows in groups (small lights over a large pair),
  // brick only under the 2F and 3F windows, barred windows on 1F; the north block's end toward the road is blind, with four
  // brick panels. One-sided skins just outside the generated walls: from the rooms they are not there, so the view out is
  // unchanged. ---
  const FH = 3.6, OFF = 0.06;
  const concTex = canvasTex(512, 512, (c) => {
    const r = lcg(61);
    c.fillStyle = '#9d9a92'; c.fillRect(0, 0, 512, 512); // the rounded corners' grey
    for (let i = 0; i < 7000; i++) { c.fillStyle = r() < 0.5 ? 'rgba(60,58,54,0.07)' : 'rgba(235,232,224,0.08)'; c.fillRect(r() * 512, r() * 512, 2, 2); }
    c.fillStyle = 'rgba(40,38,34,0.05)';
    for (let i = 0; i < 26; i++) c.fillRect(r() * 512, r() * 300, 3 + r() * 6, 80 + r() * 200); // rain streaks
  });
  const brickTex = canvasTex(256, 256, (c) => { // 1 m: 20 × 6 cm bricks
    const r = lcg(31);
    c.fillStyle = '#b08a78'; c.fillRect(0, 0, 256, 256);
    const bh = 256 / 16, bw = 256 / 5;
    for (let j = 0; j < 16; j++) for (let i = -1; i < 5; i++) {
      c.fillStyle = `hsl(${13 + r() * 4},${42 + r() * 8}%,${41 + r() * 8}%)`;
      c.fillRect((i + (j % 2) / 2) * bw + 1, j * bh + 1, bw - 2, bh - 2);
    }
  });
  for (const t of [concTex, brickTex]) { t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; }
  concTex.repeat.set(1 / 3.6, 1 / 3.6);
  const glassPaint = (c: CanvasRenderingContext2D, w: number, h: number): void => {
    const gr = c.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, '#1d2830'); gr.addColorStop(0.5, '#34444f'); gr.addColorStop(1, '#202b33');
    c.fillStyle = gr; c.fillRect(0, 0, w, h);
  };
  const shade = (c: CanvasRenderingContext2D, w: number, h: number, d: number): void => { // the reveal's shadow
    c.fillStyle = 'rgba(8,10,12,0.55)'; c.fillRect(0, 0, w, d); c.fillRect(0, 0, d * 0.6, h);
  };
  const bigTex = canvasTex(256, 160, (c) => {
    glassPaint(c, 256, 160);
    c.strokeStyle = '#aeb2b2'; c.lineWidth = 6; c.strokeRect(6, 6, 244, 148);
    c.fillStyle = '#aeb2b2'; c.fillRect(125, 6, 6, 148);
    c.fillStyle = 'rgba(210,225,232,0.13)'; c.fillRect(12, 12, 110, 60); // blind half down
    shade(c, 256, 160, 9);
  });
  const smallTex = canvasTex(128, 64, (c) => { glassPaint(c, 128, 64); c.strokeStyle = '#77787a'; c.lineWidth = 4; c.strokeRect(3, 3, 122, 58); shade(c, 128, 64, 10); });
  const barTex = canvasTex(256, 160, (c) => { // 1F: the same pair behind a diagonal grille
    glassPaint(c, 256, 160);
    c.strokeStyle = '#8b8d8c'; c.lineWidth = 5; c.strokeRect(5, 5, 246, 150);
    c.fillStyle = '#8b8d8c'; c.fillRect(125, 5, 6, 150);
    c.strokeStyle = 'rgba(150,140,125,0.55)'; c.lineWidth = 1.5;
    for (let k = -160; k < 256; k += 14) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k + 160, 160); c.moveTo(k + 160, 0); c.lineTo(k, 160); c.stroke(); }
    shade(c, 256, 160, 9);
  });
  const skins = new Map<Material, BufferGeometry[]>();
  const concM = mat({ map: concTex, roughness: 0.95 }), brickM = mat({ map: brickTex, roughness: 0.9 });
  const bigM = mat({ map: bigTex, roughness: 0.3 }), smallM = mat({ map: smallTex, roughness: 0.35 }), barM = mat({ map: barTex, roughness: 0.4 });
  const jointM = mat({ color: 0x7f7c75, roughness: 1 });
  type Dir = 'N' | 'S' | 'E' | 'W'; // plan side the face looks to: N +y, S −y, E −x (the road), W +x
  const quad = (m: Material, dir: Dir, at: number, u0: number, u1: number, h0: number, h1: number, off: number, metres = false): void => {
    const w = u1 - u0, h = h1 - h0, ge = new PlaneGeometry(w, h);
    if (metres) {
      const uv = ge.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * w, h0 + uv.getY(i) * h);
    }
    const s = dir === 'N' || dir === 'W' ? 1 : -1, uc = (u0 + u1) / 2, hc = (h0 + h1) / 2;
    if (dir === 'S') ge.rotateY(Math.PI); else if (dir === 'E') ge.rotateY(-Math.PI / 2); else if (dir === 'W') ge.rotateY(Math.PI / 2);
    if (dir === 'N' || dir === 'S') ge.translate(uc, hc, at + s * (OFF + off)); else ge.translate(at + s * (OFF + off), hc, uc);
    skins.set(m, [...(skins.get(m) ?? []), ge]);
  };
  /** One storey of a face, `n` window bays along it (0 = blind). */
  const storey = (dir: Dir, at: number, u0: number, u1: number, floor: number, n: number, top = (floor + 1) * FH): void => {
    const B = floor * FH;
    quad(concM, dir, at, u0, u1, B, top, 0, true);
    quad(jointM, dir, at, u0, u1, B + 0.02, B + 0.05, 0.004);
    const bay = (u1 - u0) / Math.max(1, n);
    for (let i = 0; i < n; i++) {
      const c = u0 + (i + 0.5) * bay, hw = Math.min(1.45, bay / 2 - 0.32);
      if (floor) quad(brickM, dir, at, c - hw, c + hw, B + 0.3, B + 1.08, 0.008, true);
      quad(floor ? bigM : barM, dir, at, c - hw, c + hw, B + 1.2, B + 2.55, 0.012);
      for (const s of [-1, 1]) quad(smallM, dir, at, c + (s < 0 ? -hw : 0.06), c + (s < 0 ? -0.06 : hw), B + 2.72, B + 3.2, 0.012);
    }
  };
  // North block toward the court; its end toward the road.
  for (const f of [0, 1, 2]) storey('S', yn, 6.84, 26.5, f, 6);
  for (const f of [0, 1]) storey('S', yn, 26.5, 34.4, f, 2);
  [59.7, 60.2, 60.7].forEach((z1, f) => storey('E', 6.9, yn - OFF, z1, f, 0));
  for (const f of [1, 2]) for (const [a, b] of [[53.5, 56.9], [57.7, 59.9]] as const) quad(brickM, 'E', 6.9, a, b, f * FH + 0.55, f * FH + 3.05, 0.008, true);
  for (const h of [1.05, 1.22, 1.39]) quad(jointM, 'E', 6.9, yn - OFF, 59.7, h, h + 0.03, 0.006);
  // South block, stepping back toward the road between its rounded corners.
  storey('N', 25.1, 22.64, 34.4, 0, 4);
  storey('N', 25.6, 22.36, 34.4, 1, 4);
  storey('N', 25.6, 22.36, 26.5, 2, 1);
  storey('E', 19.4, 19.1, 22.64, 0, 1);
  for (const f of [1, 2]) storey('E', 19.4, 19.1, 22.64, f, 1);
  storey('N', 19.1, 10.14, 19.4, 0, 3);
  for (const f of [1, 2]) {
    storey('N', 19.6, 9.86, 15.1, f, 2);
    storey('N', 19.1, 15.1, 19.4, f, 1);
    storey('W', 15.1, 19.1, 19.6 + OFF, f, 0);
  }
  // The 0.33 m fascia below each storey that stands out over the one under it.
  quad(concM, 'N', 19.6, 9.86, 15.1, FH - 0.34, FH, 0, true);
  quad(concM, 'N', 25.6, 22.36, 34.4, FH - 0.34, FH, 0, true);
  quad(concM, 'E', 26.4, 25.6, 52.7, 2 * FH - 0.34, 2 * FH, 0, true);
  // The 3F rooms across the front.
  storey('E', 26.4, 25.6, 52.7, 2, 8);
  for (const [m, list] of skins) addAll(list, m, false);
}

import {
  BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Quaternion,
  Shape, ShapeGeometry, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2, Vector3, type Material, type MeshStandardMaterialParameters,
} from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { keepSeparate, mergeStatic } from '../core/staticMerge';
import type { ResourceTracker } from '../core/resources';

/**
 * YAMAHA R3（使用者 2026-12-28 給的四張照片）：宿舍旁那台可以騎的機車。
 * The side view's outlines are traced in the photo's own pixels and turned into metres by the wheelbase (1.38 m); widths come
 * from the front and rear photos. Forward is +Z, so the bike's right side, with the silencer, is −X.
 */
const PX = 1.38 / 419;
type Px = readonly [number, number];
type P3 = readonly [number, number, number];
const Z = (px: number): number => (px - 463.5) * PX;
const Y = (py: number): number => (503 - py) * PX;

/** A little over life size (使用者 2026-12-29：大台一點). */
export const R3_SCALE = 1.08;
/** Top of the rider's saddle (m). */
export const R3_SEAT_H = Y(264) * R3_SCALE;
export const R3_WHEEL_R = 92 * PX * R3_SCALE;
/** The saddle's middle is this far behind the bike's centre. */
export const R3_SEAT_OFFSET = 0.25 * R3_SCALE;
/** Wheel ends and grips, from the bike's centre (m). */
export const R3_REACH = { front: (673 - 463.5 + 92) * PX * R3_SCALE, rear: (463.5 - 138) * PX * R3_SCALE, bar: 0.3 * R3_SCALE, barHalf: 0.385 * R3_SCALE };
export const R3_TAIL = { y: Y(217), z: Z(188) };

/** Piecewise linear through (at, value) pairs in rising order. */
const along = (table: readonly Px[], at: number): number => {
  if (at <= table[0]![0]) return table[0]![1];
  for (let i = 1; i < table.length; i++) {
    const [a, u] = table[i - 1]!, [b, v] = table[i]!;
    if (at <= b) return u + ((v - u) * (at - a)) / (b - a);
  }
  return table[table.length - 1]![1];
};
/** Half width of the fairing at a spot of the side view. */
const HIGH: readonly Px[] = [[150, 0.07], [180, 0.11], [215, 0.175], [250, 0.225], [290, 0.25], [340, 0.24], [400, 0.185], [450, 0.11]];
const LONG: readonly Px[] = [[400, 0.72], [440, 0.86], [490, 1], [580, 1], [620, 0.92], [650, 0.76], [680, 0.52], [700, 0.3], [708, 0.2]];
const fairing = (px: number, py: number): number => along(HIGH, py) * along(LONG, px);
const TAIL: readonly Px[] = [[182, 0.035], [210, 0.06], [250, 0.1], [300, 0.13], [350, 0.135], [400, 0.13], [440, 0.15]];
const tailWidth = (px: number, py: number): number => along(TAIL, px) * (py > 270 ? 0.92 : 1);

/**
 * Joins a moving part's pieces into a few meshes. `mergeStatic` groups pieces by 100 m squares that meet at the origin, so
 * they are merged away from it and put back; and the bike moves, so it must not be hidden by where it was built.
 */
function bake(parent: Group, parts: Group, tracker: ResourceTracker): void {
  const root = keepSeparate(new Group());
  parts.position.set(50, 0, 50);
  root.add(parts);
  mergeStatic(root, tracker, { foldSheen: true });
  root.position.set(-50, 0, -50);
  parent.add(root);
}

export function createYamahaR3(tracker: ResourceTracker): { group: Group; wheels: Group[] } {
  const group = new Group(), body = new Group();
  group.name = 'YAMAHA R3';
  group.scale.setScalar(R3_SCALE);
  const std = (color: number, roughness: number, metalness = 0, o: MeshStandardMaterialParameters = {}): MeshStandardMaterial =>
    tracker.material(new MeshStandardMaterial({ color, roughness, metalness, ...o }));
  const blue = std(0x1531e0, 0.3, 0.12, { side: DoubleSide }), gloss = std(0x0c0d10, 0.22, 0.2, { side: DoubleSide });
  const matt = std(0x1b1c1f, 0.75, 0, { side: DoubleSide }), engine = std(0x24262a, 0.5, 0.45), rubber = std(0x131415, 0.9);
  const seat = std(0x17181a, 0.92), silver = std(0xb4b9bd, 0.35, 0.75), gold = std(0xc98a2b, 0.3, 0.6), cyan = std(0x25d3e6, 0.4, 0, { side: DoubleSide });
  const amber = std(0xd8641c, 0.4), red = std(0xb01712, 0.35);
  const glass = std(0x9fb2bd, 0.08, 0.1, { transparent: true, opacity: 0.42, depthWrite: false, side: DoubleSide });

  const add = (parent: Group, geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0): Mesh => {
    const m = new Mesh(tracker.geometry(geo), mat);
    m.position.set(x, y, z);
    m.castShadow = mat !== glass;
    parent.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number, x: number, px: number, py: number, mat: Material, tilt = 0): Mesh => {
    const m = add(body, new BoxGeometry(w, h, d), mat, x, Y(py), Z(px));
    m.rotation.x = tilt;
    return m;
  };
  /** Rod between two spots given as (x in metres, photo px, photo py). */
  const rod = (a: P3, b: P3, r0: number, mat: Material, r1 = r0, sides = 10): Mesh => {
    const u = new Vector3(a[0], Y(a[2]), Z(a[1])), v = new Vector3(b[0], Y(b[2]), Z(b[1])), d = v.clone().sub(u);
    const m = add(body, new CylinderGeometry(r1, r0, d.length(), sides), mat);
    m.position.copy(u).add(v).multiplyScalar(0.5);
    m.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()));
    return m;
  };
  /** The same on both sides. */
  const rods = (a: P3, b: P3, r0: number, mat: Material, r1 = r0): void => { for (const s of [-1, 1]) rod([a[0] * s, a[1], a[2]], [b[0] * s, b[1], b[2]], r0, mat, r1); };

  // --- Panels: an outline of the side view laid on the bodywork's curved surface, on both sides.
  const tess = new TessellateModifier(0.05, 5);
  const panel = (pts: readonly Px[], mat: Material, width: (px: number, py: number) => number, lift = 0, sides: readonly number[] = [-1, 1], art?: readonly [number, number, number, number]): void => {
    for (const side of sides) {
      const flat = new ShapeGeometry(new Shape(pts.map(([px, py]) => new Vector2(Z(px), Y(py)))));
      const geo = tess.modify(flat), pos = geo.getAttribute('position'), n = pos.count, out = new Float32Array(n * 3), uv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const j = side > 0 ? i - (i % 3) + (2 - (i % 3)) : i; // faces outward on either side
        const z = pos.getX(j), y = pos.getY(j), px = z / PX + 463.5, py = 503 - y / PX;
        out.set([side * (width(px, py) + lift), y, z], i * 3);
        if (art) { const u = (px - art[0]) / (art[2] - art[0]); uv.set([side < 0 ? u : 1 - u, 1 - (py - art[1]) / (art[3] - art[1])], i * 2); }
      }
      const loose = new BufferGeometry();
      loose.setAttribute('position', new Float32BufferAttribute(out, 3));
      loose.setAttribute('uv', new Float32BufferAttribute(uv, 2));
      const g = mergeVertices(loose, 1e-4); // shared corners: smooth shading over the panel
      g.computeVertexNormals();
      flat.dispose();
      add(body, g, mat);
    }
  };
  /** Skin across the bike along a line of the side view, from one side's surface to the other's, crowned by `crown`. */
  const ribbon = (corners: readonly Px[], mat: Material, width: (px: number, py: number) => number, crown: number, parent: Group = body): void => {
    const N = 10, pos: number[] = [], idx: number[] = [];
    // As finely divided as the panels it meets, so no gap opens along the edge.
    const line = corners.flatMap(([px, py], i): Px[] => { const b = corners[i + 1]; return b ? Array.from({ length: 6 }, (_, k): Px => [px + ((b[0] - px) * k) / 6, py + ((b[1] - py) * k) / 6]) : [[px, py]]; });
    line.forEach(([px, py], i) => {
      const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const nz = -(b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l; // to the left of the way along it, in (z, y): outward for a line run from the front back
      const w = width(px, py);
      for (let k = 0; k <= N; k++) {
        const t = (k / N) * 2 - 1, c = crown * (1 - t * t);
        pos.push(w * t, Y(py) + ny * c, Z(px) + nz * c);
      }
      if (i) for (let k = 0; k < N; k++) { const p = (i - 1) * (N + 1) + k, q = p + N + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    add(parent, g, mat);
  };
  /** Rounded hump along the bike: [px, top, bottom, half width] stations. */
  const hump = (stations: readonly (readonly [number, number, number, number])[], mat: Material, square = 0.75): void => {
    const N = 14, pos: number[] = [], idx: number[] = [], pw = (v: number): number => Math.sign(v) * Math.abs(v) ** square;
    const rows = [[stations[0]![0], stations[0]![2], stations[0]![2], 0.001] as const, ...stations, [stations[stations.length - 1]![0], stations[stations.length - 1]![2], stations[stations.length - 1]![2], 0.001] as const];
    rows.forEach(([px, top, bottom, w], i) => {
      for (let k = 0; k <= N; k++) { const t = (Math.PI * k) / N; pos.push(-w * pw(Math.cos(t)), Y(bottom) + (Y(top) - Y(bottom)) * pw(Math.sin(t)), Z(px)); }
      if (i) for (let k = 0; k < N; k++) { const p = (i - 1) * (N + 1) + k, q = p + N + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    add(body, g, mat);
  };

  // --- Bodywork.
  panel([[497, 291], [560, 279], [640, 276], [668, 290], [640, 312], [612, 340], [592, 372], [580, 402], [586, 448], [520, 450], [450, 447], [398, 438], [396, 426], [440, 420], [468, 404], [480, 378], [516, 373], [520, 364], [482, 350], [466, 330]], blue, fairing);
  panel([[436, 292], [500, 258], [560, 243], [604, 224], [640, 238], [690, 266], [703, 282], [668, 291], [640, 277], [560, 280], [497, 292], [466, 331], [482, 351], [472, 364], [440, 352], [418, 322]], gloss, fairing, -0.004);
  panel([[584, 180], [612, 168], [640, 194], [672, 226], [700, 254], [707, 270], [690, 267], [660, 249], [640, 239], [604, 225]], blue, fairing, 0.002);
  panel([[655, 243], [680, 250], [702, 263], [692, 269], [664, 257]], gloss, fairing, 0.007); // headlamp slit
  panel([[664, 224], [700, 256], [703, 263], [698, 259]], cyan, fairing, 0.006);
  panel([[500, 288], [560, 289], [645, 295], [643, 299], [560, 294]], cyan, fairing, 0.006);
  // Louvre and shadow gaps in the belly.
  panel([[486, 384], [508, 382], [500, 402], [478, 404]], gloss, fairing, 0.004);
  panel([[522, 384], [534, 383], [524, 408], [510, 410]], gloss, fairing, 0.004);
  const art = document.createElement('canvas');
  art.width = 512; art.height = 128;
  const g2 = art.getContext('2d');
  if (g2) {
    g2.lineJoin = 'round';
    g2.setTransform(1, 0, -0.32, 1, 40, 0);
    // “R3”, drawn as strokes: wide, squared, leaning forward.
    for (const [colour, width] of [['#0c0d10', 34], ['#f4f6f8', 21]] as const) {
      g2.strokeStyle = colour; g2.lineWidth = width;
      g2.beginPath();
      g2.moveTo(58, 104); g2.lineTo(58, 28); g2.lineTo(196, 28); g2.lineTo(212, 40); g2.lineTo(212, 54); g2.lineTo(196, 66); g2.lineTo(96, 66); g2.moveTo(140, 66); g2.lineTo(214, 104);
      g2.moveTo(262, 28); g2.lineTo(396, 28); g2.lineTo(410, 40); g2.lineTo(410, 54); g2.lineTo(398, 65); g2.lineTo(306, 65); g2.moveTo(398, 65); g2.lineTo(410, 76); g2.lineTo(410, 92); g2.lineTo(396, 104); g2.lineTo(258, 104);
      g2.stroke();
    }
  }
  const artTex = tracker.texture(new CanvasTexture(art));
  artTex.colorSpace = SRGBColorSpace;
  artTex.anisotropy = 8;
  panel([[556, 272], [642, 272], [642, 294], [556, 294]], std(0xffffff, 0.35, 0, { map: artTex, alphaTest: 0.4 }), fairing, 0.009, [-1, 1], [556, 272, 642, 294]);
  // Closing the nose, the belly and the front edge of the fairing between the two sides.
  ribbon([[707, 270], [700, 254], [672, 226], [640, 194], [612, 168]], blue, fairing, 0.035);
  ribbon([[668, 292], [703, 283], [707, 270]], gloss, fairing, 0.02);
  ribbon([[398, 438], [450, 447], [520, 450], [586, 448]], blue, fairing, 0.03);
  ribbon([[588, 384], [580, 402], [581, 425], [586, 448]], matt, (px, py) => fairing(px, py) - 0.004, 0);
  ribbon([[642, 198], [628, 172], [610, 146]], glass, (_, py) => along([[146, 0.075], [172, 0.12], [198, 0.135]], py), 0.05);
  box(0.075, 0.06, 0.03, 0, 703, 268, engine);
  add(body, new SphereGeometry(0.027, 14, 10), tracker.material(new MeshStandardMaterial({ color: 0xeef4ff, emissive: 0xdfeaff, emissiveIntensity: 0.8, roughness: 0.2 })), 0, Y(268), Z(709));
  box(0.3, 0.3, 0.05, 0, 592, 335, matt, 0.2); // radiator
  for (let k = 0; k < 7; k++) box(0.28, 0.006, 0.01, 0, 601 - k * 1.5, 304 + k * 11, silver, 0.2);

  // Tank, seats, tail.
  hump([[402, 262, 284, 0.1], [414, 240, 284, 0.13], [432, 219, 284, 0.16], [456, 206, 280, 0.178], [482, 201, 274, 0.18], [512, 207, 266, 0.17], [540, 219, 258, 0.15], [560, 234, 252, 0.12]], blue);
  add(body, new CylinderGeometry(0.03, 0.03, 0.008, 20), engine, 0, Y(201), Z(486));
  for (const s of [-1, 1]) add(body, new CylinderGeometry(0.03, 0.03, 0.01, 20).rotateZ(Math.PI / 2), silver, s * 0.172, Y(232), Z(503));
  hump([[314, 246, 290, 0.105], [330, 256, 292, 0.125], [360, 264, 294, 0.135], [392, 266, 294, 0.125], [414, 260, 290, 0.105], [430, 246, 286, 0.09]], seat, 0.6);
  hump([[206, 203, 218, 0.05], [230, 203, 226, 0.075], [262, 205, 236, 0.092], [292, 208, 250, 0.1], [308, 217, 262, 0.1], [318, 240, 272, 0.095]], seat, 0.6);
  panel([[200, 206], [245, 212], [292, 234], [332, 262], [384, 280], [402, 284], [330, 287], [290, 268], [250, 246], [214, 228]], blue, tailWidth, 0.016);
  panel([[182, 202], [206, 205], [214, 228], [250, 246], [290, 268], [330, 287], [402, 284], [438, 296], [404, 314], [345, 300], [300, 290], [262, 262], [208, 238]], matt, tailWidth, 0.002);
  ribbon([[208, 238], [262, 262], [300, 290], [345, 300]], matt, tailWidth, 0.01);
  ribbon([[206, 205], [182, 202]], matt, tailWidth, 0.006);
  // Plate holder with its reflector, plate and indicators.
  rod([0, 250, 244], [0, 150, 258], 0.026, matt);
  box(0.13, 0.35, 0.018, 0, 154, 306, matt, 0.28);
  box(0.1, 0.045, 0.012, 0, 163, 262, red, 0.28);
  rods([0.02, 162, 278], [0.13, 158, 280], 0.009, matt);
  for (const s of [-1, 1]) { box(0.05, 0.022, 0.03, s * 0.15, 158, 280, amber); }

  // --- Frame, engine, swingarm, silencer.
  rods([0.115, 560, 262], [0.15, 425, 322], 0.024, matt);
  rods([0.15, 425, 322], [0.12, 392, 392], 0.03, matt, 0.024);
  rods([0.14, 470, 280], [0.13, 392, 350], 0.018, matt);
  rods([0.12, 415, 300], [0.1, 300, 268], 0.016, matt);
  rods([0.12, 400, 345], [0.1, 292, 272], 0.014, matt);
  box(0.27, 0.23, 0.3, 0, 465, 338, engine);
  box(0.3, 0.19, 0.29, 0, 440, 394, engine);
  for (let k = 0; k < 5; k++) box(0.285, 0.008, 0.22, 0, 486, 300 + k * 9, silver);
  for (const s of [-1, 1]) {
    add(body, new CylinderGeometry(0.082, 0.09, 0.05, 24).rotateZ(-s * Math.PI / 2), engine, s * 0.165, Y(390), Z(452));
    add(body, new CylinderGeometry(0.045, 0.045, 0.06, 20).rotateZ(Math.PI / 2), matt, s * 0.17, Y(390), Z(452));
    // Footrest hanger, heel plate, peg.
    box(0.012, 0.13, 0.1, s * 0.165, 374, 366, silver, -0.35);
    rod([s * 0.16, 368, 376], [s * 0.25, 366, 378], 0.013, matt);
    rod([s * 0.13, 348, 340], [s * 0.2, 318, 330], 0.011, matt);
    // Swingarm.
    const arm = box(0.034, 0.062, 0.5, s * 0.105, 322, 398, matt, 0.06);
    arm.scale.y = 1.05;
    box(0.02, 0.05, 0.07, s * 0.115, 254, 411, silver);
  }
  rod([0, 382, 340], [0, 340, 398], 0.032, red);
  rod([-0.1, 540, 432], [-0.13, 400, 428], 0.024, engine);
  rod([-0.15, 408, 428], [-0.185, 344, 408], 0.03, matt, 0.052);
  rod([-0.185, 344, 408], [-0.2, 270, 364], 0.056, matt, 0.062, 18);
  rod([-0.2, 270, 364], [-0.203, 254, 355], 0.062, silver, 0.05, 18);
  rod([-0.203, 255, 355.5], [-0.2035, 252.5, 354], 0.03, rubber, 0.03, 16);
  // Chain on the left.
  rod([0.085, 254, 397], [0.085, 392, 386], 0.007, silver, 0.007, 6);
  rod([0.085, 254, 425], [0.085, 392, 404], 0.007, silver, 0.007, 6);
  // Side stand.
  rod([0.13, 400, 428], [0.19, 345, 455], 0.011, matt);

  // --- Fork, mudguard, bars, mirrors.
  rods([0.1, 580, 228], [0.1, 632, 338], 0.024, gold);
  rods([0.1, 629, 330], [0.1, 673, 411], 0.03, matt, 0.027);
  for (const s of [-1, 1]) { box(0.02, 0.05, 0.05, s * 0.135, 620, 358, amber); box(0.03, 0.09, 0.05, s * 0.115, 648, 408, engine, 0.3); }
  ribbon([742, 728, 710, 692, 674, 656, 638, 622, 610].map((px): Px => { const x = px - 673; return [px, 411 - Math.sqrt(Math.max(400, 91 * 91 - x * x))]; }), gloss, (px) => along([[610, 0.06], [640, 0.078], [700, 0.076], [742, 0.04]], px), 0.022);
  rods([0.08, 575, 226], [0.13, 560, 216], 0.02, matt);
  rods([0.12, 561, 216], [0.255, 548, 214], 0.013, engine);
  rods([0.235, 550, 214], [0.355, 538, 215], 0.02, rubber);
  rods([0.23, 562, 212], [0.35, 556, 216], 0.006, matt);
  box(0.22, 0.03, 0.09, 0, 578, 224, engine);
  box(0.13, 0.08, 0.03, 0, 604, 196, gloss, -0.5); // instrument
  box(0.05, 0.055, 0.045, -0.17, 576, 206, matt); // brake reservoir
  rod([-0.2, 555, 208], [-0.22, 552, 207], 0.018, red);
  rods([0.13, 620, 186], [0.29, 604, 164], 0.009, matt);
  for (const s of [-1, 1]) {
    const m = add(body, new SphereGeometry(0.5, 16, 10).scale(0.16, 0.085, 0.045), matt, s * 0.325, Y(158), Z(600));
    m.rotation.set(0, -s * 0.12, s * 0.16);
    const face = add(body, new SphereGeometry(0.5, 14, 8).scale(0.14, 0.07, 0.01), silver, s * 0.325, Y(158), Z(593));
    face.rotation.set(0, -s * 0.12, s * 0.16);
  }
  bake(group, body, tracker);

  // --- Wheels: tyre, blue rim with five split spokes, brake discs.
  const wheels = ([[673, 0.055, true], [254, 0.07, false]] as const).map(([px, half, front]) => {
    const wheel = new Group(), w = new Group();
    wheel.position.set(0, Y(411), Z(px));
    const tube = 17 * PX;
    add(w, new TorusGeometry(75 * PX, tube, 14, 40).rotateY(Math.PI / 2).scale(half / tube, 1, 1), rubber);
    add(w, new CylinderGeometry(63 * PX, 63 * PX, half * 1.5, 40, 1, true).rotateZ(Math.PI / 2), blue);
    for (const s of [-1, 1]) add(w, new TorusGeometry(60 * PX, 4 * PX, 6, 40).rotateY(Math.PI / 2), blue, s * half * 0.75);
    add(w, new CylinderGeometry(14 * PX, 14 * PX, half * 2, 18).rotateZ(Math.PI / 2), blue);
    add(w, new CylinderGeometry(7 * PX, 7 * PX, 0.2, 12).rotateZ(Math.PI / 2), silver);
    for (let k = 0; k < 5; k++) for (const s of [-1, 1]) {
      const a = (k * Math.PI * 2) / 5, a0 = a + s * 0.1, a1 = a + s * 0.21, r0 = 10 * PX, r1 = 61 * PX;
      const u = new Vector3(0, Math.cos(a0) * r0, Math.sin(a0) * r0), v = new Vector3(0, Math.cos(a1) * r1, Math.sin(a1) * r1), d = v.clone().sub(u);
      const m = add(w, new BoxGeometry(0.03, d.length(), 0.022), blue);
      m.position.copy(u).add(v).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
    }
    for (const s of front ? [-1, 1] : [-1]) {
      add(w, new TorusGeometry((front ? 36 : 28) * PX, 7 * PX, 4, 36).rotateY(Math.PI / 2).scale(0.12, 1, 1), silver, s * (half + 0.012));
      add(w, new CylinderGeometry(19 * PX, 19 * PX, 0.008, 10).rotateZ(Math.PI / 2), engine, s * (half + 0.01));
    }
    if (!front) add(w, new TorusGeometry(24 * PX, 6 * PX, 4, 32).rotateY(Math.PI / 2).scale(0.12, 1, 1), silver, 0.085);
    bake(wheel, w, tracker);
    group.add(wheel);
    return wheel;
  });
  return { group, wheels };
}

import {
  BoxGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { CampusData } from './campusTypes';

/**
 * 觀雲閣（使用者 2026-11-30：照街景照片與塔身平面圖重做外觀，四面一樣，不做內部）。
 *
 * - 底座 20 × 20 m 正方形（取 OSM 外框較短的一邊），高約 10 m。每面 4 根大柱（兩角柱 3.2 m、中柱 2.4 m）、
 *   3 個開口；一樓開口挑空，二樓一道實牆帶、上面一排開口，再上去兩層出挑的簷口。
 * - 塔身照平面圖：外寬 8.65 m，中段 6.25 m，四個角各退三階（每階 0.4 m）。每面中間一條 1.8 m 寬、
 *   凸出 0.25 m 的窗框帶，最下面一塊匾額，上面 6 扇小窗。
 * - 塔頂：簷口、鐘樓層（每面 3 個開口）、第二道簷口、女兒牆、頂上小塔屋與避雷針，總高約 45 m。
 *
 * Local frame: origin at the footprint centre, +x along the OSM footprint's long edge; every face
 * is built for +z and rotated a quarter turn at a time.
 */
export const GUANYUN_ID = 234786948;
const HALF = 10; // base half-size
const BASE_TOP = 10.3;

interface Frame { cx: number; cz: number; yaw: number }

function frameOf(outer: readonly number[]): Frame {
  let cx = 0, cz = 0;
  const n = outer.length / 2;
  for (let i = 0; i < outer.length; i += 2) { cx += outer[i]!; cz += outer[i + 1]!; }
  cx /= n; cz /= n;
  // Longest edge sets the local +x axis.
  let best = 0, yaw = 0;
  for (let i = 0; i < n; i++) {
    const ax = outer[i * 2]!, az = outer[i * 2 + 1]!, bx = outer[((i + 1) % n) * 2]!, bz = outer[((i + 1) % n) * 2 + 1]!;
    const l = Math.hypot(bx - ax, bz - az);
    if (l > best) { best = l; yaw = Math.atan2(-(bz - az), bx - ax); }
  }
  return { cx, cz, yaw };
}

/** Local (x, z) → world, for a group at (cx, cz) turned `yaw` about +y. */
function toWorld(f: Frame, x: number, z: number): [number, number] {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  return [f.cx + x * c + z * s, f.cz - x * s + z * c];
}

/** Square the footprint to 20 × 20 m (same centre and orientation, same vertex order) and hand it to the model below. */
export function reshapeGuanyun(campus: CampusData): void {
  const b = campus.buildings.find((x) => x.id === GUANYUN_ID);
  if (!b || b.outer.length !== 8) return;
  const f = frameOf(b.outer);
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  const out: number[] = [];
  for (let i = 0; i < 8; i += 2) {
    const dx = b.outer[i]! - f.cx, dz = b.outer[i + 1]! - f.cz;
    const lx = Math.sign(dx * c - dz * s) * HALF, lz = Math.sign(dx * s + dz * c) * HALF;
    const [wx, wz] = toWorld(f, lx, lz);
    out.push(Math.round(wx * 100) / 100, Math.round(wz * 100) / 100);
  }
  b.outer = out;
  b.holes = [];
  b.height = 45;
  b.replacedBy = 'guanyun';
}

/** The tower plan outline: half-width h, the straight middle runs ±c, each corner cut back in three equal steps. */
function steppedShape(h: number, c: number): Shape {
  const st = (h - c) / 3;
  const pts: [number, number][] = [];
  // One corner, from the +z face's straight run round to the +x face's, then rotated four times.
  const corner: [number, number][] = [[c, h], [c, h - st], [c + st, h - st], [c + st, h - 2 * st], [c + 2 * st, h - 2 * st], [c + 2 * st, c], [h, c]];
  for (let k = 0; k < 4; k++) {
    const a = -k * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a);
    for (const [x, z] of corner) pts.push([x * ca - z * sa, x * sa + z * ca]);
  }
  const s = new Shape();
  pts.forEach(([x, z], i) => (i ? s.lineTo(x, z) : s.moveTo(x, z)));
  s.closePath();
  return s;
}

export interface GuanyunTower { dispose(): void }

export function createGuanyunTower(scene: Scene, physics: RAPIER.World, campus: CampusData, tracker: ResourceTracker): GuanyunTower | null {
  const b = campus.buildings.find((x) => x.id === GUANYUN_ID);
  if (!b || b.replacedBy !== 'guanyun') return null;
  const f = frameOf(b.outer);
  const root = new Group();
  root.name = '觀雲閣';
  root.position.set(f.cx, 0, f.cz);
  root.rotation.y = f.yaw;
  scene.add(root);
  const colliders: RAPIER.Collider[] = [];

  const std = (color: number, roughness = 0.85, metalness = 0): MeshStandardMaterial =>
    tracker.material(new MeshStandardMaterial({ color, roughness, metalness }));
  const M = {
    pier: std(0xcfcac2),
    wall: std(0xc2bdb5),
    core: std(0x7a756f, 0.95),
    granite: std(0xa19d97, 0.7),
    cornice: std(0x7d7974, 0.9),
    shaft: std(0xa39089),
    strip: std(0xb09f99),
    white: std(0xf0eee8, 0.6),
    glass: std(0x2f3b45, 0.25, 0.5),
    dark: std(0x2a2928, 0.9),
    metal: std(0x6d7073, 0.4, 0.7),
  };
  const parts = new Map<MeshStandardMaterial, BufferGeometry[]>();
  const put = (mat: MeshStandardMaterial, g: BufferGeometry): void => {
    const list = parts.get(mat) ?? [];
    list.push(g.index ? g.toNonIndexed() : g);
    parts.set(mat, list);
  };
  const solid = (w: number, h: number, d: number, x: number, y0: number, z: number, turn = 0): void => {
    const ca = Math.cos(turn), sa = Math.sin(turn);
    const [wx, wz] = toWorld(f, x * ca + z * sa, -x * sa + z * ca);
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), f.yaw + turn);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(wx, y0 + h / 2, wz).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  };
  /** Box resting on y0, centred at local (x, z) of the +z face, turned `k` quarter turns. */
  const box = (mat: MeshStandardMaterial, w: number, h: number, d: number, x: number, y0: number, z: number, k = 0, collide = false): void => {
    put(mat, new BoxGeometry(w, h, d).translate(x, y0 + h / 2, z).rotateY(k * Math.PI / 2));
    if (collide) solid(w, h, d, x, y0, z, k * Math.PI / 2);
  };
  const prism = (mat: MeshStandardMaterial, h: number, c: number, y0: number, y1: number): void => {
    put(mat, new ExtrudeGeometry(steppedShape(h, c), { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0));
  };

  // ---------------- Base (podium) ----------------
  const P = 9.6; // recessed wall plane
  const C = 7.5; // inner core face (what you see through the openings)
  const CORNER = 3.2, MID = 2.4;
  const open = (2 * HALF - 2 * CORNER - 2 * MID) / 3;
  const midX = HALF - CORNER - open - MID / 2;
  const PIER_TOP = 9.3;
  box(M.core, 2 * C, BASE_TOP, 2 * C, 0, 0, 0, 0, true);
  box(M.granite, 2 * HALF + 0.6, 0.12, 2 * HALF + 0.6, 0, 0, 0); // paved plinth
  for (let k = 0; k < 4; k++) {
    // Corner pier (this face's right-hand corner) and its stone foot.
    const cc = HALF - CORNER / 2;
    box(M.pier, CORNER, PIER_TOP, CORNER, cc, 0, cc, k, true);
    box(M.granite, CORNER + 0.3, 0.8, CORNER + 0.3, cc + 0.075, 0, cc + 0.075, k);
    // Two middle piers.
    for (const sx of [-1, 1]) {
      box(M.pier, MID, PIER_TOP, HALF - C, sx * midX, 0, (HALF + C) / 2, k, true);
      box(M.granite, MID + 0.3, 0.8, HALF - C + 0.15, sx * midX, 0, (HALF + C) / 2 + 0.075, k);
    }
    // A raised fin up the face of every pier (the vertical lines in the photo).
    for (const x of [-cc, -midX, midX, cc]) {
      box(M.wall, 0.55, PIER_TOP - 0.8, 0.08, x, 0.8, HALF + 0.04, k);
      box(M.cornice, (x === cc || x === -cc ? CORNER : MID) + 0.1, 0.35, 0.12, x, PIER_TOP - 0.6, HALF + 0.06, k); // pier capital
    }
    // Solid wall bands between the corner piers: above the ground-floor openings, and over the upper row.
    const bw = 2 * (HALF - CORNER);
    box(M.wall, bw, 2.3, P - C, 0, 4.5, (P + C) / 2, k);
    box(M.wall, bw, PIER_TOP - 8.6, P - C, 0, 8.6, (P + C) / 2, k);
    box(M.cornice, bw, 0.12, 0.3, 0, 4.5, P + 0.1, k); // drip ledge under the band
    box(M.cornice, bw, 0.18, 0.35, 0, 6.62, P + 0.1, k); // sill of the upper openings
    // Middle ground-floor opening: a dark metal gate in the core wall.
    box(M.dark, open - 0.4, 3.4, 0.06, 0, 0, C + 0.03, k);
    for (let i = -3; i <= 3; i++) box(M.metal, 0.05, 3.3, 0.05, i * (open - 0.5) / 6, 0, C + 0.1, k);
    box(M.metal, open - 0.4, 0.08, 0.06, 0, 1.6, C + 0.1, k);
  }
  // Two-step cornice over the podium.
  box(M.cornice, 2 * HALF + 1.0, 0.6, 2 * HALF + 1.0, 0, PIER_TOP, 0, 0, true);
  box(M.wall, 2 * HALF + 0.4, BASE_TOP - PIER_TOP - 0.6, 2 * HALF + 0.4, 0, PIER_TOP + 0.6, 0);

  // ---------------- Tower shaft (plan: 8.65 m, middle 6.25 m, corners stepped 3 × 0.4 m) ----------------
  const TH = 8.65 / 2, TC = 6.25 / 2;
  const SHAFT_TOP = 35;
  prism(M.shaft, TH, TC, BASE_TOP, SHAFT_TOP);
  solid(2 * TH, 43.8 - BASE_TOP, 2 * TH, 0, BASE_TOP, 0);
  const STRIP = 1.8, SD = 0.25;
  for (let k = 0; k < 4; k++) {
    box(M.strip, STRIP, SHAFT_TOP - BASE_TOP, SD, 0, BASE_TOP, TH + SD / 2, k);
    const face = TH + SD;
    // 匾額 just above the podium.
    box(M.white, 1.45, 0.95, 0.08, 0, 11.3, face + 0.04, k);
    box(M.cornice, 1.25, 0.75, 0.04, 0, 11.4, face + 0.09, k);
    // Six small windows up the strip.
    for (let i = 0; i < 6; i++) {
      const y = 14.2 + i * 3.4;
      box(M.white, 1.15, 1.4, 0.06, 0, y - 0.15, face + 0.03, k);
      box(M.glass, 0.85, 1.1, 0.04, 0, y, face + 0.07, k);
      box(M.white, 0.06, 1.1, 0.05, 0, y, face + 0.09, k); // mullion
      box(M.white, 1.35, 0.1, 0.22, 0, y - 0.25, face + 0.11, k); // sill
    }
    // Slatted vent band under the top cornice.
    for (let i = 0; i < 3; i++) box(M.cornice, 2 * TC - 0.6, 0.08, 0.1, 0, 35.25 + i * 0.28, TH + 0.05, k);
  }
  // Upper shaft (vent band + belfry) and its cornices.
  prism(M.shaft, TH - 0.05, TC - 0.05, SHAFT_TOP, 36.1);
  prism(M.cornice, TH + 0.3, TC + 0.3, 36.1, 36.7);
  prism(M.shaft, TH, TC, 36.7, 40.4);
  for (let k = 0; k < 4; k++) {
    for (const x of [-1.5, 0, 1.5]) {
      box(M.white, 1.2, 2.85, 0.06, x, 37.2, TH + 0.03, k);
      box(M.dark, 0.9, 2.55, 0.05, x, 37.35, TH + 0.07, k);
      box(M.white, 1.4, 0.12, 0.25, x, 37.15, TH + 0.12, k);
    }
  }
  prism(M.cornice, TH + 0.35, TC + 0.35, 40.4, 41.0);
  prism(M.wall, TH - 0.1, TC - 0.1, 41.0, 41.6);
  prism(M.cornice, TH + 0.1, TC + 0.1, 41.6, 41.85);
  prism(M.shaft, TH - 0.4, TC - 0.4, 41.85, 42.7); // parapet
  // Roof cap and lightning rod.
  box(M.wall, 3.0, 1.1, 3.0, 0, 42.7, 0);
  box(M.cornice, 3.4, 0.2, 3.4, 0, 43.8, 0);
  put(M.metal, new CylinderGeometry(0.05, 0.07, 2.2, 8).translate(0, 45.1, 0));

  for (const [mat, list] of parts) {
    const g = mergeGeometries(list.map((x) => { for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') x.deleteAttribute(k); return x; }));
    for (const x of list) x.dispose();
    if (!g) continue;
    const m = new Mesh(tracker.geometry(g), mat);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
  return {
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      root.removeFromParent();
    },
  };
}

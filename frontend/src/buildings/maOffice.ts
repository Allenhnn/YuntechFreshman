import {
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Scene,
} from 'three';
import { mergeStatic } from '../core/staticMerge';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { HandBuiltBuilding } from './buildingWorld';

/**
 * 管理一館 2F 資訊管理系系辦公室（使用者 2026-12-21：三扇門合併成一大間、前後門，照片）: the wall toward the 交誼區. MA212 and
 * MA213 are one room in ma.json (plan x 19.5–34.5, y 19.5–25.5); this adds what the plan can't draw. Seen from the hall,
 * left to right: a white panel with the plain white back door, a slim pillar, the long lit notice board, another pillar
 * with the card reader, the clear glass front door and the blue room sign. A lit ledge runs over all of it, and the high
 * windows above have black diamond grilles. Inside: a service counter by the front door, cabinets and what stands on the desks (desks and chairs are in ma.json).
 */
const B = 3.6;
const X0 = 19.6, X1 = 34.47;
const WALL = 19.4; // the wall's face toward the hall; the hall is at smaller z
const BACK_DOOR = [32.75, 33.75] as const, FRONT_DOOR = [20.85, 21.95] as const; // as in ma.json
const PILLARS = [[31.8, 32.05], [22.35, 22.65]] as const;
const BOARD = { x0: 22.65, x1: 31.8, y0: 0.3, y1: 2.38 };
const HEAD = 2.4, LEDGE = { y0: 2.42, y1: 2.52, z: 18.98 };
/** High windows (between the generated wall's 2.3 m sill, hidden behind the ledge, and its 2.9 m head). */
const WINDOWS = [[28.95, 32.5], [25.35, 28.45], [22.2, 24.85]] as const;
const FONT = "'PingFang TC', 'Noto Sans TC', system-ui, sans-serif";

/** The notice board: papers and posters where the photo has them (positions as fractions of the board). */
function paintBoard(c: CanvasRenderingContext2D, W: number, H: number): void {
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#dfe7e2');
  bg.addColorStop(0.35, '#c4cec8');
  bg.addColorStop(1, '#a9b4ae');
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const sheet = (x: number, y: number, w: number, h: number, color: string): [number, number, number, number] => {
    const r: [number, number, number, number] = [x * W, y * H, w * W, h * H];
    c.fillStyle = 'rgba(40,50,45,0.22)';
    c.fillRect(r[0] + 4, r[1] + 5, r[2], r[3]);
    c.fillStyle = color;
    c.fillRect(...r);
    return r;
  };
  /** A printed notice: a heading and lines of text. */
  const paper = (x: number, y: number, w = 0.027, h = 0.17, color = '#fbfbf8'): void => {
    const [px, py, pw, ph] = sheet(x, y, w, h, color);
    c.fillStyle = 'rgba(50,55,60,0.75)';
    c.fillRect(px + pw * 0.25, py + ph * 0.08, pw * 0.5, ph * 0.045);
    c.fillStyle = 'rgba(60,65,70,0.4)';
    for (let k = 0; k < 9; k++) c.fillRect(px + pw * 0.12, py + ph * (0.2 + k * 0.08), pw * (k % 4 === 3 ? 0.45 : 0.76), ph * 0.02);
  };
  /** A poster: colour field, a big title (one entry per line), a band with small print. */
  const poster = (x: number, y: number, w: number, h: number, color: string, ink: string, accent: string, title: string[], sub: string): void => {
    const [px, py, pw, ph] = sheet(x, y, w, h, color);
    c.save();
    c.beginPath();
    c.rect(px, py, pw, ph);
    c.clip();
    c.fillStyle = accent;
    c.globalAlpha = 0.5;
    c.beginPath();
    c.arc(px + pw * 0.82, py + ph * 0.16, pw * 0.36, 0, Math.PI * 2);
    c.arc(px + pw * 0.1, py + ph * 0.62, pw * 0.28, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
    c.fillRect(px, py + ph * 0.78, pw, ph * 0.22);
    c.fillStyle = ink;
    const size = Math.min(pw / (Math.max(...title.map((t) => t.length)) + 0.6), (ph * 0.5) / title.length);
    c.font = `900 ${size}px ${FONT}`;
    title.forEach((t, k) => c.fillText(t, px + pw / 2, py + ph * 0.38 + (k - (title.length - 1) / 2) * size * 1.12));
    c.font = `600 ${pw * 0.1}px ${FONT}`;
    c.fillText(sub, px + pw / 2, py + ph * 0.7, pw * 0.92);
    c.fillStyle = color;
    for (let k = 0; k < 3; k++) c.fillRect(px + pw * 0.1, py + ph * (0.83 + k * 0.05), pw * (0.62 - k * 0.12), ph * 0.018);
    c.fillRect(px + pw * 0.78, py + ph * 0.82, pw * 0.14, pw * 0.14);
    c.restore();
  };

  // Left: three columns of notices, the top row coloured.
  ['#f3efb0', '#f7d3da', '#cfe6f3'].forEach((col, i) => paper(0.008 + i * 0.032, 0.03, 0.027, 0.15, col));
  for (let r = 0; r < 4; r++) for (let i = 0; i < 3; i++) paper(0.008 + i * 0.032, 0.21 + r * 0.185, 0.027, 0.165, r === 1 && i === 2 ? '#8fc7bd' : '#fbfbf8');
  paper(0.115, 0.28);
  paper(0.146, 0.28);
  poster(0.183, 0.45, 0.06, 0.3, '#26275c', '#ffffff', '#e8527f', ['資管', '迎新夜'], '資訊管理系學會');
  poster(0.305, 0.43, 0.056, 0.29, '#f6c833', '#4a2c10', '#ef8a2c', ['社團', '博覽會'], '一起來逛攤位');
  poster(0.367, 0.42, 0.08, 0.41, '#f7f7f5', '#2d3b46', '#9fd0da', ['友善校園', '用心守護'], '諮商輔導講座');
  poster(0.45, 0.41, 0.075, 0.39, '#8d989d', '#ffffff', '#5c676d', ['產業實習', '說明會'], '大三、大四同學');
  poster(0.455, 0.03, 0.078, 0.36, '#2c1a16', '#ffcf6b', '#c23a2b', ['企業參訪', '報名中'], '名額有限');
  poster(0.55, 0.05, 0.044, 0.23, '#d8442f', '#fff2c4', '#f3b13c', ['校慶', '園遊會'], '歡迎參加');
  poster(0.608, 0.04, 0.076, 0.35, '#eef2f8', '#26467f', '#a9c4ea', ['2027', '創意應用', '競賽'], '全國大專院校');
  poster(0.7, 0.03, 0.068, 0.36, '#fdf6f6', '#b02a3c', '#f0b7bf', ['徵才', '博覽會'], '職涯發展');
  poster(0.608, 0.45, 0.074, 0.39, '#e2356b', '#fff7d6', '#7fcf6a', ['話劇團', '期末公演'], '自由入場');
  paper(0.688, 0.6, 0.02, 0.17, '#f4e6b4');
  poster(0.718, 0.44, 0.062, 0.36, '#123f5e', '#bdf0e6', '#2aa198', ['資安', '工作坊'], '帶筆電來上課');
  // Right: small notices in loose groups.
  for (const [x, y] of [[0.79, 0.09], [0.822, 0.09], [0.79, 0.27], [0.822, 0.27], [0.862, 0.27], [0.9, 0.27], [0.862, 0.45], [0.9, 0.45], [0.94, 0.27], [0.94, 0.45], [0.968, 0.45]] as const) paper(x, y, 0.026, 0.155);
  paper(0.8, 0.02, 0.03, 0.04, '#efe9a8');
  paper(0.88, 0.02, 0.03, 0.04, '#efe9a8');
}

export function createMaOffice(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, ma: HandBuiltBuilding): { dispose(): void } {
  const [ox, oz] = ma.planToWorld(0, 0), [px, pz] = ma.planToWorld(1, 0);
  const yaw = -Math.atan2(pz - oz, px - ox);
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
  const g = new Group();
  g.name = 'MA 2F office';
  g.position.set(ox, 0, oz);
  g.rotation.y = yaw; // local +x = plan +X, local +z = plan +Y
  scene.add(g);
  const colliders: RAPIER.Collider[] = [];

  const mat = (color: number, roughness: number, metalness = 0): MeshStandardMaterial => tracker.material(new MeshStandardMaterial({ color, roughness, metalness }));
  const painted = (w: number, h: number, paint: (c: CanvasRenderingContext2D) => void): CanvasTexture => {
    const el = document.createElement('canvas');
    el.width = w;
    el.height = h;
    const c = el.getContext('2d');
    if (c) paint(c);
    const t = tracker.texture(new CanvasTexture(el));
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const white = mat(0xe6e8e6, 0.6), pillar = mat(0xd9d9d2, 0.7), frame = mat(0xa9adab, 0.6), granite = mat(0x4b4a46, 0.6), black = mat(0x1d1f21, 0.5, 0.3);
  const paint = mat(0xe3ded0, 0.85), steel = mat(0xb4b9bd, 0.3, 0.8), wood = mat(0xb98f62, 0.55), top = mat(0xf0efea, 0.4), leaf = mat(0x4f8a4b, 0.8);
  const light = tracker.material(new MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4fbff, emissiveIntensity: 1 }));

  /** Box from corner to corner, heights above the 2F floor. */
  const box = (m: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, solid = false): void => {
    const mesh = new Mesh(tracker.geometry(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, B + (y0 + y1) / 2, (z0 + z1) / 2)), m);
    mesh.castShadow = m !== light;
    mesh.receiveShadow = true;
    g.add(mesh);
    if (!solid) return;
    const [wx, wz] = ma.planToWorld((x0 + x1) / 2, (z0 + z1) / 2);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2).setTranslation(wx, B + (y0 + y1) / 2, wz).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  };
  /** A picture facing the hall. */
  const picture = (m: Material, x: number, y: number, z: number, w: number, h: number): void => {
    const mesh = new Mesh(tracker.geometry(new PlaneGeometry(w, h).rotateY(Math.PI).translate(x, B + y, z)), m);
    mesh.receiveShadow = true;
    g.add(mesh);
  };

  // --- Toward the hall: white panels round the two doors --------------------------------------------
  const PZ = WALL - 0.05;
  for (const [a, b] of [[X0, FRONT_DOOR[0]], [FRONT_DOOR[1], PILLARS[1][0]], [PILLARS[0][1], BACK_DOOR[0]], [BACK_DOOR[1], X1]] as const) box(white, a, b, 0, LEDGE.y0, PZ, WALL + 0.005);
  for (const [a, b] of [BACK_DOOR, FRONT_DOOR]) {
    box(white, a, b, HEAD, LEDGE.y0, PZ, WALL + 0.005);
    // Frame, standing a little proud of the panel.
    const m = a === BACK_DOOR[0] ? frame : steel;
    box(m, a - 0.05, a, 0, HEAD, PZ - 0.02, PZ);
    box(m, b, b + 0.05, 0, HEAD, PZ - 0.02, PZ);
  }
  for (const [a, b] of PILLARS) box(pillar, a, b, 0, LEDGE.y0, WALL - 0.36, WALL, true);

  // --- Notice board, lit from under the ledge, on a granite skirting ---------------------------------
  const bw = BOARD.x1 - BOARD.x0, bh = BOARD.y1 - BOARD.y0;
  const map = painted(4096, 1024, (c) => paintBoard(c, 4096, 1024));
  box(white, BOARD.x0, BOARD.x1, BOARD.y0, LEDGE.y0, WALL - 0.03, WALL);
  picture(tracker.material(new MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.05, roughness: 0.35 })), (BOARD.x0 + BOARD.x1) / 2, (BOARD.y0 + BOARD.y1) / 2, WALL - 0.035, bw, bh);
  box(granite, BOARD.x0, BOARD.x1, 0, 0.27, WALL - 0.14, WALL, true);
  box(steel, BOARD.x0, BOARD.x1, 0.27, 0.3, WALL - 0.14, WALL);

  // --- Ledge with its light strip ---------------------------------------------------------------------
  box(pillar, X0, X1, LEDGE.y0, LEDGE.y1, LEDGE.z, WALL + 0.005, true);
  for (const [a, b] of [[X0 + 0.1, PILLARS[1][0]], [BOARD.x0 + 0.05, BOARD.x1 - 0.05], [PILLARS[0][1], X1 - 0.1]] as const) box(light, a, b, LEDGE.y0 - 0.025, LEDGE.y0, WALL - 0.14, WALL - 0.08);

  // --- High windows: solid piers between three runs, black frames and diamond grilles -----------------
  for (const [a, b] of [[24.85, 25.35], [28.45, 28.95]] as const) box(paint, a, b, 2.29, 2.91, WALL - 0.004, WALL + 0.204);
  const mesh = painted(128, 128, (c) => {
    c.clearRect(0, 0, 128, 128);
    c.strokeStyle = '#141517';
    c.lineWidth = 9;
    for (const s of [-128, 0, 128]) {
      c.beginPath(); c.moveTo(s, 0); c.lineTo(s + 128, 128); c.stroke();
      c.beginPath(); c.moveTo(s + 128, 0); c.lineTo(s, 128); c.stroke();
    }
  });
  mesh.wrapS = mesh.wrapT = RepeatWrapping;
  const grille = tracker.material(new MeshStandardMaterial({ map: mesh, alphaTest: 0.4, roughness: 0.6 }));
  const DIAMOND = 0.11;
  for (const [a, b] of WINDOWS) {
    const y0 = LEDGE.y1, y1 = 2.92, w = b - a, h = y1 - y0;
    const geo = new PlaneGeometry(w, h).rotateY(Math.PI).translate((a + b) / 2, B + (y0 + y1) / 2, WALL - 0.03);
    const uv = geo.attributes.uv!;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.round(w / DIAMOND), uv.getY(i) * Math.round(h / DIAMOND));
    g.add(new Mesh(tracker.geometry(geo), grille));
    const fz0 = WALL - 0.05, fz1 = WALL + 0.005;
    box(black, a, b, y0, y0 + 0.04, fz0, fz1);
    box(black, a, b, y1 - 0.04, y1, fz0, fz1);
    const n = Math.round(w / 0.85);
    for (let i = 0; i <= n; i++) {
      const x = a + (w * i) / n;
      box(black, Math.max(a, x - 0.025), Math.min(b, x + 0.025), y0, y1, fz0, fz1);
    }
  }

  // --- Card reader and notices on the front pillar, the blue room sign beside the glass door ----------
  const face = WALL - 0.36, mid = (PILLARS[1][0] + PILLARS[1][1]) / 2;
  box(black, mid - 0.045, mid + 0.045, 1.2, 1.36, face - 0.03, face);
  box(steel, mid - 0.03, mid + 0.03, 1.3, 1.33, face - 0.034, face - 0.03);
  picture(tracker.material(new MeshStandardMaterial({ roughness: 0.6, map: painted(128, 192, (c) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, 128, 192);
    c.fillStyle = '#2b5fa8'; c.fillRect(0, 0, 128, 40);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff'; c.font = `700 24px ${FONT}`; c.fillText('系辦公室', 64, 21);
    c.fillStyle = '#33383d'; c.font = `600 20px ${FONT}`; c.fillText('進出請', 64, 96);
    c.fillText('隨手關門', 64, 130);
  }) })), mid, 1.72, face - 0.004, 0.2, 0.3);
  const SIGN = { x: 20.2, w: 0.84, h: 0.36, y: 1.66 };
  box(steel, SIGN.x - SIGN.w / 2 - 0.015, SIGN.x + SIGN.w / 2 + 0.015, SIGN.y - SIGN.h / 2 - 0.015, SIGN.y + SIGN.h / 2 + 0.015, PZ - 0.02, PZ);
  picture(tracker.material(new MeshStandardMaterial({ roughness: 0.5, map: painted(672, 288, (c) => {
    c.fillStyle = '#1f4f9a'; c.fillRect(0, 0, 672, 288);
    c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `800 60px ${FONT}`; c.fillText('MA213', 336, 60);
    c.font = `800 74px ${FONT}`; c.fillText('資訊管理系', 336, 142);
    c.font = `600 50px ${FONT}`; c.fillText('系辦公室', 336, 226);
  }) })), SIGN.x, SIGN.y, PZ - 0.024, SIGN.w, SIGN.h);
  picture(tracker.material(new MeshStandardMaterial({ roughness: 0.6, map: painted(256, 96, (c) => {
    c.fillStyle = '#1f4f9a'; c.fillRect(0, 0, 256, 96);
    c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 40px ${FONT}`; c.fillText('系辦後門', 128, 50);
  }) })), 34.13, 1.66, PZ - 0.004, 0.36, 0.135);

  // --- Inside -----------------------------------------------------------------------------------------
  // Laid out after the user's sketch (使用者 2026-12-21 圖): the service counter runs out from the hall-side wall across the way in,
  // two staff desks behind it; you walk round its end, by the windows.
  box(wood, 23.1, 23.5, 0, 1.02, 19.61, 21.9, true);
  box(top, 23.0, 23.56, 1.02, 1.07, 19.61, 21.96);
  box(white, 23.12, 23.4, 1.07, 1.2, 20.2, 20.6); // letter trays
  // Low cabinets under the windows of the waiting corner, tall ones on the bridge-side wall.
  const cabinets = (x0: number, x1: number, h: number, z0: number, z1: number, n: number, along: 'x' | 'z'): void => {
    box(white, x0, x1, 0, h, z0, z1, true);
    const len = along === 'x' ? x1 - x0 : z1 - z0;
    for (let i = 0; i <= n; i++) {
      const t = (len * i) / n;
      if (along === 'x') box(black, Math.max(x0, x0 + t - 0.006), Math.min(x1, x0 + t + 0.006), 0.05, h - 0.03, z0 - 0.006, z0);
      else box(black, x0 - 0.006, x0, 0.05, h - 0.03, Math.max(z0, z0 + t - 0.006), Math.min(z1, z0 + t + 0.006));
      if (i === n) continue;
      const c = t + len / n - 0.08; // handle near the leaf's edge
      if (along === 'x') box(steel, x0 + c - 0.01, x0 + c + 0.01, h * 0.55, h * 0.55 + 0.14, z0 - 0.025, z0);
      else box(steel, x0 - 0.025, x0, h * 0.55, h * 0.55 + 0.14, z0 + c - 0.01, z0 + c + 0.01);
    }
  };
  cabinets(19.62, 23.0, 0.98, 24.98, 25.39, 4, 'x');
  box(top, 19.61, 23.03, 0.98, 1.01, 24.95, 25.39);
  cabinets(33.95, 34.39, 2.05, 21.2, 24.8, 4, 'z');
  // Desks (tables and chairs are in ma.json) in two groups, one out from each long wall with an aisle between: screens
  // between the facing pairs, monitors, keyboards.
  const desk = (x: number, z: number, side: 1 | -1): void => { // side: where the chair is, along x
    box(black, x - side * 0.2 - 0.015, x - side * 0.2 + 0.015, 0.86, 1.19, z - 0.27, z + 0.27);
    box(black, x - side * 0.23 - 0.015, x - side * 0.23 + 0.015, 0.76, 0.9, z - 0.02, z + 0.02);
    box(black, x - side * 0.22 - 0.08, x - side * 0.22 + 0.08, 0.75, 0.765, z - 0.11, z + 0.11);
    box(granite, x + side * 0.1 - 0.065, x + side * 0.1 + 0.065, 0.75, 0.77, z - 0.21, z + 0.21);
  };
  for (const x of [28.2, 31.2]) for (const z of [20.6, 24.4]) {
    box(paint, x - 0.015, x + 0.015, 0.75, 1.15, z - 0.95, z + 0.95, true);
    for (const s of [-1, 1] as const) {
      desk(x + s * 0.35, z, s);
      box(top, x + s * 0.35 - 0.15, x + s * 0.35 + 0.15, 0.75, 0.8, z + 0.5, z + 0.72); // papers
    }
  }
  for (const z of [20.18, 21.32]) desk(23.92, z, 1);
  // A potted plant in the waiting corner.
  box(white, 19.75, 20.1, 0, 0.4, 21.6, 21.95, true);
  for (let i = 0; i < 9; i++) { // long leaves leaning out of the pot
    const tall = 0.75 + ((i * 37) % 10) * 0.045;
    const blade = new Mesh(tracker.geometry(new ConeGeometry(0.055, tall, 5).scale(1, 1, 0.35).translate(0, tall / 2, 0).rotateX(0.18 + (i % 3) * 0.14).rotateY((i * Math.PI * 2) / 9).translate(19.925, B + 0.38, 21.775)), leaf);
    blade.castShadow = true;
    g.add(blade);
  }

  mergeStatic(g, tracker);
  return {
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      g.removeFromParent();
    },
  };
}

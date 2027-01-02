import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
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
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { HandBuiltBuilding } from './buildingWorld';

/**
 * 管理二館 1F breezeway lobby, the parts the plan pipeline can't draw (see the lobby block in
 * scripts/floorplan/handbuilt/mb.py, whose wave this must match):
 *  - the 2F floor edge over the double-height breezeway: a smooth wave of mosaic parapet with a
 *    steel handrail, its face running down over the slab edge;
 *  - the parapet along the 2F floor east of the void;
 *  - the wall between the lobby and the east–west corridor (site photo): a white column on a granite
 *    base at each end and a glass-block panel between them, floor to the 3.3 m ceiling;
 *  - wooden benches (site photo): a long row against MB106's wall and a free-standing back-to-back
 *    bench in the lobby (placed from the user's plan sketch);
 *  - the two-storey porch (騎樓) in front of the recessed glass entrance: two grey columns, the beam at the
 *    3F floor, the porch roof (entrance photo);
 *  - the glass front itself (FRONT below; the plan only gives its collision and the three doorways);
 * (The stair outside 107 is an ordinary black-curtain flight in the plan.)
 * All in 管理二館's plan frame; the 2F floor is at FH.
 */
const FH = 3.6;
const X0 = 41.9, X1 = 52.1;
const wave = (x: number): number => 45.5 + 0.8 * Math.sin((2 * Math.PI * (x - X0)) / (X1 - X0));
const SOUTH_Y = 54.5; // porch front: flush with the classrooms 108 / 209a / 320 (使用者：這裡沒有凸起來)
/** The lobby's glass front with the entrance doors; the porch (騎樓) lies between it and the south wall (使用者 2026-12-09 平面圖 方案 A). */
const DOOR_Y = 52.8; // in line with MB108's south wall (平面圖)
// Its face stops at the 1F corridor ceiling (3.3 m), not below it (使用者 2026-12-07：樓上的曲面牆壁突下來了).
const PARAPET = { t: 0.22, top: FH + 1.0, bottom: FH - 0.32 };

export function createMbLobby(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, mb: HandBuiltBuilding): { dispose(): void } {
  const [ox, oz] = mb.planToWorld(0, 0), [px1, pz1] = mb.planToWorld(1, 0);
  const yaw = -Math.atan2(pz1 - oz, px1 - ox);
  const g = new Group();
  g.name = 'MB lobby';
  g.position.set(ox, 0, oz);
  g.rotation.y = yaw; // local +x = plan +X, local +z = plan +Y
  scene.add(g);
  const colliders: RAPIER.Collider[] = [];
  const up = new Vector3(0, 1, 0);
  /** Box collider: centre (plan x, height, plan y), half sizes along / up / across, direction angle in plan. */
  const solid = (cx: number, cy: number, h0: number, h1: number, len: number, thick: number, ang = 0): void => {
    const [wx, wz] = mb.planToWorld(cx, cy);
    const q = new Quaternion().setFromAxisAngle(up, yaw - ang);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(len / 2, (h1 - h0) / 2, thick / 2).setTranslation(wx, (h0 + h1) / 2, wz).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  };

  const mosaicTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    if (x) {
      let s = 9;
      const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
      const tones = ['#d9d6cf', '#c9c5bc', '#e6e3dc', '#b8b4ab', '#d0ccc3', '#a9a59c'];
      for (let i = 0; i < 16; i++) {
        for (let j = 0; j < 16; j++) {
          x.fillStyle = tones[Math.floor(r() * tones.length)]!;
          x.fillRect(i * 8, j * 8, 7, 7);
        }
      }
      x.fillStyle = '#9e9a92';
      for (let i = 0; i < 16; i++) { x.fillRect(i * 8 + 7, 0, 1, 128); x.fillRect(0, i * 8 + 7, 128, 1); }
    }
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    return t;
  })();
  const mosaic = tracker.material(new MeshStandardMaterial({ map: mosaicTex, roughness: 0.6, side: DoubleSide }));
  const steel = tracker.material(new MeshStandardMaterial({ color: 0xc3c7cb, roughness: 0.25, metalness: 0.85 }));

  // Glass blocks: pale green-blue squares with light grout, half see-through.
  const blockTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    if (x) {
      x.fillStyle = '#e4e8e4';
      x.fillRect(0, 0, 64, 64);
      const gr = x.createRadialGradient(32, 32, 4, 32, 32, 30);
      gr.addColorStop(0, '#cfe3e0');
      gr.addColorStop(1, '#9fbcbc');
      x.fillStyle = gr;
      x.fillRect(4, 4, 56, 56);
    }
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    return t;
  })();
  const blocks = tracker.material(new MeshStandardMaterial({ map: blockTex, roughness: 0.15, transparent: true, opacity: 0.8 }));
  const white = tracker.material(new MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.85 }));
  // Teak-brown boards with long darker grain streaks (bench photo).
  const woodTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const x = c.getContext('2d');
    if (x) {
      x.fillStyle = '#8a6448';
      x.fillRect(0, 0, 256, 64);
      let sd = 5;
      const r = (): number => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 90; i++) {
        x.fillStyle = r() < 0.5 ? 'rgba(80,52,34,0.16)' : 'rgba(170,130,96,0.14)';
        x.fillRect(0, r() * 64, 256, 0.4 + r() * 0.8);
      }
    }
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    return t;
  })();
  const wood = tracker.material(new MeshStandardMaterial({ map: woodTex, roughness: 0.7 }));
  const granite = tracker.material(new MeshStandardMaterial({ color: 0x9a9893, roughness: 0.7 }));

  /** Washed stone: fine grit in warm greys. 1.5 m a tile. */
  const washedTex = (): CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    if (x) {
      x.fillStyle = '#a19a8c';
      x.fillRect(0, 0, 256, 256);
      let s = 31;
      const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
      const tones = ['#7f786b', '#b9b3a6', '#8f8879', '#c9c4b8', '#6d675c', '#aaa294'];
      for (let i = 0; i < 9000; i++) {
        x.fillStyle = tones[Math.floor(r() * tones.length)]!;
        x.fillRect(r() * 256, r() * 256, 1 + r() * 1.5, 1 + r() * 1.5);
      }
    }
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    return t;
  };
  /** The green exit sign: a white figure running through a doorway. */
  const exitTex = (() => {
    let t: CanvasTexture | null = null;
    return (): CanvasTexture => {
      if (t) return t;
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 112;
      const x = c.getContext('2d');
      if (x) {
        x.fillStyle = '#12a558';
        x.fillRect(0, 0, 256, 112);
        x.fillStyle = '#f4fff8';
        x.fillRect(28, 12, 62, 88);
        x.strokeStyle = '#12a558';
        x.fillStyle = '#12a558';
        x.lineCap = x.lineJoin = 'round';
        x.lineWidth = 9;
        x.beginPath(); x.arc(66, 26, 7, 0, 7); x.fill();
        for (const limb of [[[62, 40], [55, 62]], [[62, 42], [78, 50], [84, 42]], [[60, 42], [46, 46], [42, 56]], [[55, 62], [70, 72], [66, 90]], [[55, 62], [50, 78], [34, 82]]]) {
          x.beginPath();
          limb.forEach(([px, py], i) => (i ? x.lineTo(px!, py!) : x.moveTo(px!, py!)));
          x.stroke();
        }
        x.fillStyle = '#f4fff8';
        x.textAlign = 'center';
        x.font = 'bold 46px sans-serif';
        x.fillText('出口', 172, 58);
        x.font = 'bold 30px sans-serif';
        x.fillText('EXIT', 172, 94);
      }
      t = tracker.texture(new CanvasTexture(c));
      t.colorSpace = SRGBColorSpace;
      return t;
    };
  })();

  const boxes = new Map<Material, BufferGeometry[]>();
  const box = (m: Material, w: number, h: number, d: number, x: number, y: number, z: number, ang = 0): void => {
    const geo = new BoxGeometry(w, h, d).rotateY(-ang).translate(x, y, z);
    const list = boxes.get(m);
    if (list) list.push(geo);
    else boxes.set(m, [geo]);
  };

  // --- Wave parapet: a ribbon along the curve plus a run along the landing edge -----------------
  const path: [number, number][] = [];
  for (let x = X0; x <= X1 + 1e-6; x += 0.1) path.push([x, wave(x)]);
  // Down the 2F edge east of the void as far as the east stair, whose wall runs on from there.
  for (let y = wave(X1) + 0.2; y < DOOR_Y - 0.15; y += 0.4) path.push([X1, y]);
  path.push([X1, DOOR_Y - 0.02]);
  const pos: number[] = [], uv: number[] = [];
  let run = 0;
  const T = PARAPET.t / 2;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay] = path[i]!, [bx, by] = path[i + 1]!;
    const len = Math.hypot(bx - ax, by - ay);
    const nx = -(by - ay) / len, ny = (bx - ax) / len;
    for (const side of [-1, 1]) {
      const o = side * T;
      const a0 = [ax + nx * o, PARAPET.bottom, ay + ny * o], a1 = [ax + nx * o, PARAPET.top, ay + ny * o];
      const b0 = [bx + nx * o, PARAPET.bottom, by + ny * o], b1 = [bx + nx * o, PARAPET.top, by + ny * o];
      pos.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1);
      const u0 = run / 1.2, u1 = (run + len) / 1.2, v0 = 0, v1 = (PARAPET.top - PARAPET.bottom) / 1.2;
      uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    }
    // Cap.
    const c = [[ax - nx * T, ay - ny * T], [bx - nx * T, by - ny * T], [bx + nx * T, by + ny * T], [ax + nx * T, ay + ny * T]];
    const P = (k: number): number[] => [c[k]![0], PARAPET.top, c[k]![1]];
    pos.push(...P(0), ...P(1), ...P(2), ...P(0), ...P(2), ...P(3));
    uv.push(0, 0, 0.2, 0, 0.2, 0.2, 0, 0, 0.2, 0.2, 0, 0.2);
    // Underside, so from below the band reads solid (no hollow showing the ceiling's stepped edge inside it).
    const Q = (k: number): number[] => [c[k]![0], PARAPET.bottom, c[k]![1]];
    pos.push(...Q(0), ...Q(2), ...Q(1), ...Q(0), ...Q(3), ...Q(2));
    uv.push(0, 0, 0.2, 0.2, 0.2, 0, 0, 0, 0, 0.2, 0.2, 0.2);
    run += len;
    // Handrail on brackets, and collision.
    const ang = Math.atan2(by - ay, bx - ax);
    box(steel, len + 0.01, 0.05, 0.06, (ax + bx) / 2, PARAPET.top + 0.12, (ay + by) / 2, ang);
    solid((ax + bx) / 2, (ay + by) / 2, FH, PARAPET.top + 0.15, len + 0.02, PARAPET.t, ang);
  }
  for (let i = 0; i < path.length; i += 10) {
    const [x, y] = path[i]!;
    box(steel, 0.03, 0.12, 0.03, x, PARAPET.top + 0.06, y);
  }
  // --- West edge of the double-height lobby (使用者 2026-12-07：這邊有空間) ----------------------------
  // Between the 1F mirror wall's top (3.3 m at x 41.5) and the 2F wall above it (x 42.0, from the 3.6 m slab)
  // the plan leaves an open slot where you see into the floor void; a painted soffit band closes it.
  box(white, 0.62, FH - 3.27 + 0.02, DOOR_Y - 0.1 - 45.3, 41.8, (3.27 + FH + 0.02) / 2, (45.3 + DOOR_Y - 0.1) / 2); // stops at the glass front

  // --- Lobby / corridor wall (使用者 2026-12-07 照片：兩端白柱＋中間整片玻璃磚) -------------------
  // The plan leaves the whole y 45.2 wall open (mb.json); this fills it.
  const WALL_Y = 45.2, CEIL = 3.3, COL = { w: 0.6, d: 0.6, base: 1.1 };
  // The east column's east face lines up with the elevator's west wall at x 55.7, the wall behind the vending
  // machines (使用者：右邊的柱子切到跟販賣機背面的牆壁同一個水平面); the glass between shrinks to match.
  const ELEV_W = 55.7;
  const COLS = [52.1, ELEV_W - COL.w]; // west edges of the two columns
  for (const x0 of COLS) {
    const colX = x0 + COL.w / 2;
    box(granite, COL.w + 0.02, COL.base, COL.d + 0.02, colX, COL.base / 2, WALL_Y);
    box(white, COL.w, CEIL - COL.base, COL.d, colX, (COL.base + CEIL) / 2, WALL_Y);
    solid(colX, WALL_Y, 0, CEIL, COL.w, COL.d);
  }
  const GLASS = { x0: COLS[0]! + COL.w, x1: COLS[1]!, t: 0.2 };
  const glassW = GLASS.x1 - GLASS.x0, glassX = (GLASS.x0 + GLASS.x1) / 2;
  box(granite, glassW, 0.15, GLASS.t + 0.04, glassX, 0.075, WALL_Y);
  const panel = new BoxGeometry(glassW, CEIL - 0.15, GLASS.t).translate(glassX, (CEIL + 0.15) / 2, WALL_Y);
  // One block ≈ 0.2 m: scale the UVs so the texture tiles per block on every face.
  const puv = panel.getAttribute('uv');
  const pn = panel.getAttribute('normal'), pp = panel.getAttribute('position');
  for (let i = 0; i < puv.count; i++) {
    const nx = Math.abs(pn.getX(i)), nz = Math.abs(pn.getZ(i));
    const u = nz > 0.5 ? pp.getX(i) : nx > 0.5 ? pp.getZ(i) : pp.getX(i);
    const v = nz > 0.5 || nx > 0.5 ? pp.getY(i) : pp.getZ(i);
    puv.setXY(i, u / 0.2, v / 0.2);
  }
  const panelMesh = new Mesh(tracker.geometry(panel), blocks);
  panelMesh.renderOrder = 1;
  panelMesh.receiveShadow = true;
  g.add(panelMesh);
  solid(glassX, WALL_Y, 0, CEIL, glassW, GLASS.t);

  // --- Wooden benches (使用者 2026-12-07 照片) -------------------------------------------------------
  // Chunky wooden blocks (armrests) at the ends and between seats, as tall as the backrest; a thick slab
  // seat with a deep fascia (使用者 2026-12-07 長凳照片 → 王字背靠背 → 扶手跟椅背同高 → 座面加高).
  const SEAT = { h: 0.55, slab: 0.06, fascia: 0.16, d: 0.5, block: 0.3 };
  const BACK = { t: 0.08, top: 0.85 };
  /**
   * A bench whose backrest runs along plan y at plan x (`along: 'y'`) or along plan x at plan y (`along: 'x'`),
   * from `s0` to `s1`, `n` seats per side. `sides` lists which side(s) of the backrest get seats (-1 / +1 across it).
   */
  const bench = (along: 'x' | 'y', at: number, s0: number, s1: number, n: number, sides: (-1 | 1)[]): void => {
    // Place a box given (along, across) centre and sizes; the plan axes swap with `along`.
    const put = (m: Material, lenA: number, h: number, lenC: number, a: number, y: number, c: number): void => {
      if (along === 'y') box(m, lenC, h, lenA, c, y, a);
      else box(m, lenA, h, lenC, a, y, c);
    };
    const hit = (a: number, c: number, h: number, lenA: number, lenC: number): void => {
      if (along === 'y') solid(c, a, 0, h, lenC, lenA);
      else solid(a, c, 0, h, lenA, lenC);
    };
    const reach = BACK.t / 2 + SEAT.d; // backrest centre to the seat's front edge
    const lo = sides.includes(-1) ? -reach : -BACK.t / 2, hi = sides.includes(1) ? reach : BACK.t / 2;
    const step = (s1 - s0) / n;
    for (let i = 0; i <= n; i++) {
      const ba = Math.min(Math.max(s0 + i * step, s0 + SEAT.block / 2), s1 - SEAT.block / 2);
      put(wood, SEAT.block, BACK.top, hi - lo, ba, BACK.top / 2, at + (lo + hi) / 2);
      hit(ba, at + (lo + hi) / 2, BACK.top, SEAT.block, hi - lo);
    }
    const ca = (s0 + s1) / 2, len = s1 - s0 - 0.02;
    put(wood, len, BACK.top, BACK.t, ca, BACK.top / 2, at);
    hit(ca, at, BACK.top, len, BACK.t);
    for (const side of sides) {
      const sc = at + side * (BACK.t / 2 + SEAT.d / 2);
      put(wood, len, SEAT.slab, SEAT.d - 0.04, ca, SEAT.h - SEAT.slab / 2, sc);
      put(wood, len, SEAT.fascia, 0.05, ca, SEAT.h - SEAT.fascia / 2, sc + side * (SEAT.d / 2 - 0.045));
      hit(ca, sc, SEAT.h, len, SEAT.d);
    }
  };
  // Along MB106's wall (face at y 42.3): single-sided, backrest against the wall, facing the lobby.
  bench('x', 42.3 + 0.02 + BACK.t / 2, 41.0, 48.4, 4, [1]);
  // In front of the glass blocks (y 45.2, sill face at 45.32): single-sided, end armrests only (使用者 2026-12-07).
  // Column face to column face (使用者：長凳從左邊的柱子拉到右邊的柱子).
  bench('x', 45.32 + 0.02 + BACK.t / 2, COLS[0]! + COL.w + 0.01, COLS[1]! - 0.01, 1, [1]);
  // Free-standing back-to-back bench in the lobby (使用者 2026-12-07 平面圖：王字中間是椅背、三橫是扶手).
  // Ends 0.5 m short of the glass front (y 51.9) since the doors moved in (方案 A); then 0.9 m further north
  // (使用者：這個長凳幫我往左邊移動一點點).
  bench('y', 51.45, 47.3, 50.5, 2, [-1, 1]);

  // --- Porch (騎樓): two storeys open in front of the recessed glass (使用者 2026-12-09 入口照片) -------------
  // Two grey concrete columns rise to a deep beam at the 3F floor; the band across the glass at the
  // 2F floor; a slab roofs the porch. Columns ~0.6 wide × 0.8 deep (photo).
  const PORCH = { x0: 41.5, x1: 52.1, top: 2 * FH, beam: 0.7 };
  const concrete = tracker.material(new MeshStandardMaterial({ color: 0x9c9d9a, roughness: 0.9 }));
  const COLD = 0.8;
  for (const x of [45.0, 48.6]) {
    const cy = SOUTH_Y - COLD / 2;
    box(concrete, 0.6, PORCH.top - PORCH.beam, COLD, x, (PORCH.top - PORCH.beam) / 2, cy);
    solid(x, cy, 0, PORCH.top, 0.6, COLD);
  }
  const pw = PORCH.x1 - PORCH.x0, pxm = (PORCH.x0 + PORCH.x1) / 2;
  box(concrete, pw, PORCH.beam, 0.8, pxm, PORCH.top - PORCH.beam / 2, SOUTH_Y - 0.4); // beam at the 3F floor
  box(concrete, pw, 0.3, SOUTH_Y - DOOR_Y, pxm, PORCH.top + 0.15, (DOOR_Y + SOUTH_Y) / 2); // porch roof slab
  // The porch's two sides are plain walls the full two storeys (使用者：這兩邊都是純牆壁), over the generated
  // glazing of 108 / 209a on the west and the stairwell on the east.
  const SIDE_T = 0.25, sd = SOUTH_Y - DOOR_Y, sym = (DOOR_Y + SOUTH_Y) / 2;
  for (const sx of [PORCH.x0 + SIDE_T / 2, PORCH.x1 - SIDE_T / 2]) {
    box(concrete, SIDE_T, PORCH.top, sd, sx, PORCH.top / 2, sym);
    solid(sx, sym, 0, PORCH.top, SIDE_T, sd);
  }
  // West side (使用者 2027-01-02 截圖：牆沒對齊、窗邊有縫): a corner pier closes the end of the classrooms' wall, out to the face of
  // the facade, and a strip fills in between the side wall and the tall windows, which start at the 2F room's wall.
  const FACE_Y = SOUTH_Y + 0.14;
  box(concrete, SIDE_T + 0.11, PORCH.top, FACE_Y - SOUTH_Y + 0.08, PORCH.x0 + SIDE_T - (SIDE_T + 0.11) / 2, PORCH.top / 2, (FACE_Y + SOUTH_Y - 0.08) / 2);
  const TALL_X = X0 + 0.12, stripX = PORCH.x0 + SIDE_T - 0.02; // past the face of that wall, which is 0.2 m thick about X0
  box(concrete, TALL_X - stripX, PORCH.top - FH - 0.3, 0.24, (TALL_X + stripX) / 2, (PORCH.top + FH + 0.3) / 2, DOOR_Y + 0.12);
  // Towards the room itself (209a) the plan makes a glass rail of both, as the edge of the double-height porch: walls over them.
  const roomH = 6.9 - FH, roomMid = FH + roomH / 2;
  box(white, 0.16, roomH, SOUTH_Y - 0.1 - (DOOR_Y - 0.14), PORCH.x0 - 0.06, roomMid, (SOUTH_Y - 0.1 + DOOR_Y - 0.14) / 2);
  box(white, X0 - 0.06 - (PORCH.x0 - 0.14), roomH, 0.26, (X0 - 0.06 + PORCH.x0 - 0.14) / 2, roomMid, DOOR_Y - 0.01);
  solid((PORCH.x0 + X0) / 2, DOOR_Y, FH, PORCH.top, X0 - PORCH.x0 + 0.2, 0.26);

  // The east wing's side wall at the 2F, from the porch out to the wing's own face: the plan takes that whole stretch for the
  // edge of the double-height porch and makes a low rail of it, so you saw through the stair hall to the sky
  // (使用者 2027-01-02 截圖：破圖). Concrete outside, painted towards the stairs.
  const WING_Y = 55.7, sideH = PORCH.top - FH + 0.02, sideMid = FH - 0.02 + sideH / 2;
  box(concrete, 0.1, sideH, WING_Y + 0.1 - SOUTH_Y, PORCH.x1 - 0.05, sideMid, (SOUTH_Y + WING_Y + 0.1) / 2);
  box(white, 0.1, sideH, WING_Y - DOOR_Y, PORCH.x1 + 0.05, sideMid, (DOOR_Y + WING_Y) / 2);
  solid(PORCH.x1, (DOOR_Y + WING_Y) / 2, FH, PORCH.top, 0.2, WING_Y - DOOR_Y);

  // --- The glass front (使用者 2027-01-02 室內外照片) ------------------------------------------------------
  // The same from either end: a narrow light, a pair of push doors, two fixed lights, and a sliding door in the middle
  // under a long dark housing. Over the doors a row of lights, then a band of washed stone at the 2F floor with an exit
  // sign above each door, then tall windows up to the ceiling. The leaves are autoDoors.ts's (mb.json's exits on y 52.8).
  const FRONT = { x0: PORCH.x0, x1: PORCH.x1, head: 2.2, band0: 2.95, band1: 4.1, top: 6.9 };
  const POSTS = [41.5, 42.05, 44.05, 44.85, 45.65, 47.95, 48.75, 49.55, 51.55, 52.1];
  const DOORS = [1, 4, 7]; // the bays (from POSTS[i] to POSTS[i + 1]) with a door in them
  const frame = tracker.material(new MeshStandardMaterial({ color: 0x17181a, roughness: 0.45, metalness: 0.4 }));
  const fw = FRONT.x1 - FRONT.x0, fx = (FRONT.x0 + FRONT.x1) / 2, B = 0.07, D = 0.12;
  POSTS.forEach((x, i) => {
    const jamb = DOORS.includes(i) || DOORS.includes(i - 1); // stouter beside a door, and outside its opening
    const w = jamb ? 0.1 : 0.06, off = DOORS.includes(i) ? -w / 2 : DOORS.includes(i - 1) ? w / 2 : i ? -w / 2 : w / 2;
    box(frame, w, FRONT.band0, D, x + off * (jamb || i === 0 || i === POSTS.length - 1 ? 1 : 0), FRONT.band0 / 2, DOOR_Y);
  });
  box(frame, fw, 0.09, D, fx, FRONT.head + 0.045, DOOR_Y);
  box(frame, fw, B, D, fx, FRONT.band0 - B / 2, DOOR_Y);
  const pane = (x0: number, x1: number, y0: number, y1: number): void => {
    for (const [m, out] of [[clearPane, -1], [darkPane, 1]] as const) {
      const geo = new PlaneGeometry(x1 - x0, y1 - y0);
      if (out < 0) geo.rotateY(Math.PI);
      geo.translate((x0 + x1) / 2, (y0 + y1) / 2, DOOR_Y + out * 0.01);
      boxes.set(m, [...(boxes.get(m) ?? []), geo]);
    }
  };
  // Clear from the lobby; from the porch, by day, dark.
  const clearPane = tracker.material(new MeshStandardMaterial({ color: 0xcfe0e6, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.1, depthWrite: false }));
  const darkPane = tracker.material(new MeshStandardMaterial({ color: 0x1d2a2c, roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.45, depthWrite: false }));
  const frosted = tracker.material(new MeshStandardMaterial({ color: 0xf2f4f2, roughness: 0.9, transparent: true, opacity: 0.75, depthWrite: false }));
  for (let i = 0; i < POSTS.length - 1; i++) {
    const a = POSTS[i]!, b = POSTS[i + 1]!;
    pane(a, b, FRONT.head + 0.09, FRONT.band0 - B);
    if (DOORS.includes(i)) continue;
    pane(a, b, 0.06, FRONT.head);
    box(frame, b - a, 0.06, D, (a + b) / 2, 0.03, DOOR_Y);
    box(frosted, b - a - 0.08, 0.1, 0.03, (a + b) / 2, 1.1, DOOR_Y); // the white strip at hand height
  }
  // The sliding door's housing, on the lobby side from one pair of push doors to the other, its sensor under the middle.
  box(frame, POSTS[7]! - POSTS[2]! - 0.1, 0.2, 0.2, fx, FRONT.head + 0.1, DOOR_Y - 0.15);
  box(white, 0.2, 0.05, 0.08, fx, FRONT.head + 0.02, DOOR_Y - 0.28);

  // The band: washed stone towards the lobby with a pale ledge at its foot, plain concrete towards the porch.
  const inner0 = X0 + 0.1, iw = FRONT.x1 - inner0, ix = (inner0 + FRONT.x1) / 2, bh = FRONT.band1 - FRONT.band0, by0 = (FRONT.band0 + FRONT.band1) / 2;
  const washed = tracker.material(new MeshStandardMaterial({ map: washedTex(), color: 0xc3c8cc, roughness: 0.95 }));
  const face = new PlaneGeometry(iw, bh).rotateY(Math.PI).translate(ix, by0, DOOR_Y - 0.2);
  const fuv = face.getAttribute('uv');
  for (let i = 0; i < fuv.count; i++) fuv.setXY(i, fuv.getX(i) * iw / 1.5, fuv.getY(i) * bh / 1.5);
  boxes.set(washed, [face]);
  box(concrete, iw, bh - 0.002, 0.18, ix, by0, DOOR_Y - 0.1 - 0.005);
  box(concrete, fw, bh, 0.24, fx, by0, DOOR_Y + 0.12);
  box(white, iw, 0.08, 0.05, ix, FRONT.band0 + 0.04, DOOR_Y - 0.22);

  // The tall windows over it: a light about every 0.85 m, a rail low down and one near the top.
  const LIGHTS = 12, uw = (FRONT.x1 - TALL_X) / LIGHTS;
  pane(TALL_X, FRONT.x1, FRONT.band1, FRONT.top);
  for (let i = 0; i <= LIGHTS; i++) box(frame, 0.06, FRONT.top - FRONT.band1, D, TALL_X + i * uw + (i === 0 ? 0.03 : i === LIGHTS ? -0.03 : 0), (FRONT.band1 + FRONT.top) / 2, DOOR_Y);
  for (const y of [FRONT.band1 + 0.035, 5.0, 6.25, FRONT.top - 0.035]) box(frame, FRONT.x1 - TALL_X, B, D - 0.01, (TALL_X + FRONT.x1) / 2, y, DOOR_Y);

  // Exit signs over the three doors, a small round lamp above each.
  const lit = tracker.material(new MeshStandardMaterial({ map: exitTex(), emissive: 0xffffff, emissiveMap: exitTex(), emissiveIntensity: 0.3, color: 0x777777, roughness: 0.6 }));
  for (const i of DOORS) {
    const x = (POSTS[i]! + POSTS[i + 1]!) / 2, y = FRONT.band0 + 0.38;
    box(white, 0.5, 0.24, 0.06, x, y, DOOR_Y - 0.24);
    boxes.set(lit, [...(boxes.get(lit) ?? []), new PlaneGeometry(0.46, 0.2).rotateY(Math.PI).translate(x, y, DOOR_Y - 0.275)]);
    boxes.get(white)!.push(new CylinderGeometry(0.06, 0.06, 0.06, 16).rotateX(Math.PI / 2).translate(x, y + 0.22, DOOR_Y - 0.23));
  }

  const ribbon = new BufferGeometry();
  ribbon.setAttribute('position', new Float32BufferAttribute(pos, 3));
  ribbon.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  ribbon.computeVertexNormals();
  const parapet = new Mesh(tracker.geometry(ribbon), mosaic);
  parapet.castShadow = parapet.receiveShadow = true;
  g.add(parapet);

  for (const [m, list] of boxes) {
    const mesh = new Mesh(tracker.geometry(mergeGeometries(list) ?? list[0]!), m);
    mesh.castShadow = !m.transparent;
    mesh.receiveShadow = true;
    if (m.transparent) mesh.renderOrder = 1;
    g.add(mesh);
  }
  boxes.clear();

  return {
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      g.removeFromParent();
    },
  };
}

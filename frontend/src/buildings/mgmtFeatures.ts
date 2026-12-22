import { mergeStatic } from '../core/staticMerge';
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
  Vector3,
  type Scene,
} from 'three';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { HandBuiltBuilding } from './buildingWorld';
import { MA_NORTH_SHIFT } from './mgmtSite';

/**
 * 管理學院 features from the photos that the floor-plan pipeline can't express:
 *  - the curved east end of 管理一館's 智慧商務中心 block (1F–2F): a washed-stone half cylinder
 *    with dark ribbon windows, wrapped round the stepped rooms of the traced plan;
(The courtyard in the crook of 管理二館's L is mgmtCourtyard.ts.)
 * Everything is laid out in each building's plan frame.
 */
const FH = 3.6;

function planGroup(scene: Scene, b: HandBuiltBuilding, name: string): Group {
  const [ox, oz] = b.planToWorld(0, 0), [px, pz] = b.planToWorld(1, 0);
  const g = new Group();
  g.name = name;
  g.position.set(ox, 0, oz);
  g.rotation.y = -Math.atan2(pz - oz, px - ox); // local +x = plan +X, local +z = plan +Y
  scene.add(g);
  return g;
}

function canvas(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, tracker: ResourceTracker): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) paint(g);
  const t = tracker.texture(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Washed-stone ground with panel joints (the curved end's granite, 使用者 2026-12-16 街景照). */
function stoneGround(g: CanvasRenderingContext2D, W: number, H: number, seed: number): void {
  g.fillStyle = '#9c9a94';
  g.fillRect(0, 0, W, H);
  let s = seed;
  const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = ['#7c7a75', '#b9b6af', '#6a6863', '#c8c5bd'][i % 4]!;
    g.globalAlpha = 0.25 + r() * 0.35;
    g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2);
  }
  g.globalAlpha = 1;
}

/** 1F of the curved end: stone with a band of beige louvre panels (0.9–2.9 m), panel joints every storey third. */
function louvreStorey(g: CanvasRenderingContext2D): void {
  const W = 128, H = 256;
  stoneGround(g, W, H, 11);
  const y = (m: number): number => H - (m / FH) * H;
  g.fillStyle = '#7d7b76';
  for (const m of [0.55, 3.25]) g.fillRect(0, y(m), W, 2); // grooves
  const t = y(2.9), b = y(0.9);
  g.fillStyle = '#b9b199';
  g.fillRect(4, t, W - 8, b - t);
  for (let yy = t + 3; yy < b; yy += 7) { g.fillStyle = '#8f8873'; g.fillRect(4, yy, W - 8, 2); g.fillStyle = '#d3ccb4'; g.fillRect(4, yy + 2, W - 8, 1); }
  g.fillStyle = '#6f6a5c';
  g.fillRect(0, t, 4, b - t);
  g.fillRect(W - 4, t, 4, b - t);
  g.fillStyle = '#8f8d86';
  g.fillRect(0, H - 6, W, 6); // slab line
}

/** 2F of the curved end: stone with tall windows (0.95–3.25 m), dark mullions, beige blinds drawn behind the glass. */
function tallWindowStorey(g: CanvasRenderingContext2D): void {
  const W = 128, H = 256;
  stoneGround(g, W, H, 23);
  const y = (m: number): number => H - (m / FH) * H;
  const t = y(3.25), b = y(0.95);
  g.fillStyle = '#c4a774';
  g.fillRect(0, t, W, b - t);
  for (let x = 0; x < W; x += 6) { g.fillStyle = 'rgba(120,90,50,0.25)'; g.fillRect(x, t, 2, b - t); }
  g.fillStyle = 'rgba(200,225,240,0.28)';
  g.fillRect(0, t, W, (b - t) * 0.5);
  g.fillStyle = '#2a2b2d';
  g.fillRect(0, t, W, 4); // head
  g.fillRect(0, b - 4, W, 5); // sill
  g.fillRect(0, t, 6, b - t); // mullion
  g.fillStyle = '#7d7b76';
  g.fillRect(0, y(0.45), W, 2);
  g.fillStyle = '#8f8d86';
  g.fillRect(0, H - 6, W, 6);
}

/** 管理一館 seen from its north wing: the plan coordinates used there before the wing moved (MA_NORTH_SHIFT). */
function northWing(b: HandBuiltBuilding): HandBuiltBuilding {
  return { ...b, planToWorld: (x, y) => b.planToWorld(x, y + MA_NORTH_SHIFT) };
}

export function createMgmtFeatures(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, ma: HandBuiltBuilding | undefined): { dispose(): void } {
  const colliders: RAPIER.Collider[] = [];
  const groups: Group[] = [];
  const solidAt = (b: HandBuiltBuilding, x: number, y: number, z: number, hw: number, hh: number, hd: number, yaw = 0): void => {
    const [wx, wz] = b.planToWorld(x, z);
    const [ox, oz] = b.planToWorld(0, 0), [px, pz] = b.planToWorld(1, 0);
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.atan2(pz - oz, px - ox) + yaw);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(hw, hh, hd).setTranslation(wx, y, wz).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  };
  const concrete = tracker.material(new MeshStandardMaterial({ color: 0xc4c2bb, roughness: 0.85 }));
  const maNorth = ma && northWing(ma);

  // --- 管理一館: curved east end of the 101 / 201 block. -------------------------------------------
  if (maNorth) {
    const g = planGroup(scene, maNorth, 'MA curved end');
    groups.push(g);
    const C = { x: 55, z: 56 }, R = 8, H = 2 * FH; // matches CURVE_C / CURVE_R in scripts/floorplan/handbuilt/ma.py
    // Runs the whole half circle, from the top end (plan y 48) round to y 64: no stair inside it (使用者 2026-12-16 街景照：
    // 1F 這裡沒有樓梯；截短時露出的牆角也拿掉).
    const arc = Math.acos((48 - C.z) / R);
    // The parapet and roof only where nothing stands on the curve: 3F MA308-4 (plan y 46–57, x 55–63) sits over its top part
    // (使用者 2026-12-16：3F 凸出去太多，308-4 右上角要對齊下面).
    const open = Math.acos((57 - C.z) / R);
    // 1F louvre band, 2F tall windows with blinds (使用者 2026-12-16 街景照：弧形那面 1F 百葉、2F 高窗).
    for (const [paint, base] of [[louvreStorey, 0], [tallWindowStorey, FH]] as const) {
      const t = canvas(128, 256, paint, tracker);
      t.repeat.set(Math.round((arc * R) / 1.6), 1); // a bay every ~1.6 m
      const m = tracker.material(new MeshStandardMaterial({ map: t, roughness: 0.85, side: DoubleSide }));
      const shell = new Mesh(tracker.geometry(new CylinderGeometry(R, R, FH, 64, 1, true, 0, arc)), m);
      shell.position.set(C.x, base + FH / 2, C.z);
      shell.castShadow = shell.receiveShadow = true;
      g.add(shell);
    }
    const parapet = new Mesh(tracker.geometry(new CylinderGeometry(R + 0.05, R + 0.05, 0.9, 64, 1, true, 0, open)), concrete);
    parapet.material = tracker.material(new MeshStandardMaterial({ color: 0xa9a7a0, roughness: 0.9, side: DoubleSide }));
    parapet.position.set(C.x, H + 0.45, C.z);
    g.add(parapet);
    const roof = new Mesh(tracker.geometry(new CircleGeometry(R, 64, -Math.PI / 2, open).rotateX(-Math.PI / 2)), tracker.material(new MeshStandardMaterial({ color: 0xbdbab3, roughness: 0.95, side: DoubleSide })));
    roof.position.set(C.x, H + 0.02, C.z);
    roof.receiveShadow = true;
    g.add(roof);
    // A slab edge at 2F.
    const band = new Mesh(tracker.geometry(new CylinderGeometry(R + 0.08, R + 0.08, 0.3, 64, 1, true, 0, arc)), tracker.material(new MeshStandardMaterial({ color: 0x8f8d86, roughness: 0.9, side: DoubleSide })));
    band.position.set(C.x, FH, C.z);
    g.add(band);
    // Where the arc meets the 1F / 2F north corridor, 10 cm of the block's brick face lay in the plane of the corridor wall's
    // end and flickered: a slim concrete strip covers the joint.
    for (const base of [0, FH]) {
      const strip = new Mesh(tracker.geometry(new BoxGeometry(0.14, 3.3, 0.42).translate(55.06, base + 1.65, 48.09)), concrete);
      strip.receiveShadow = true;
      g.add(strip);
    }
    // Collision: tangent boxes round the arc.
    const SEG = 16;
    for (let i = 0; i < SEG; i++) {
      const th = ((i + 0.5) / SEG) * arc;
      const x = C.x + R * Math.sin(th), z = C.z + R * Math.cos(th);
      solidAt(maNorth, x, H / 2, z, ((arc * R) / SEG) / 2 + 0.05, H / 2, 0.15, th);
    }
  }

  // 管理一館 3F above the curved end: plain stone walls with single punched windows (使用者 2026-12-16 街景照), the walls
  // themselves are plainWalls in ma.json. Window: dark aluminium frame, 1.0 × 1.4 m, sill 1.0 m, every ~2.4 m.
  if (maNorth) {
    const g = planGroup(scene, maNorth, 'MA 3F punched windows');
    groups.push(g);
    const frame = tracker.material(new MeshStandardMaterial({ color: 0x3c3f42, roughness: 0.5, metalness: 0.4 }));
    const glass = tracker.material(new MeshStandardMaterial({ color: 0x2c3a45, roughness: 0.15, metalness: 0.5 }));
    const B = 2 * FH, SILL = 1.0, WH = 1.4, WW = 1.0, D = 0.1 + 0.02; // wall half-thickness + a hair
    const box = (mat: MeshStandardMaterial, x: number, y: number, z: number, sx: number, sy: number, sz: number): void => {
      const m = new Mesh(tracker.geometry(new BoxGeometry(sx, sy, sz)), mat);
      m.position.set(x, y, z);
      g.add(m);
    };
    // [axis, at, from, to, outward]
    const walls: ['x' | 'y', number, number, number, 1 | -1][] = [['x', 63, 46, 57, 1], ['y', 57, 55, 63, 1], ['x', 55, 57, 66, 1]];
    for (const [ax, at, from, to, out] of walls) {
      const n = Math.max(1, Math.floor((to - from) / 2.4));
      for (let i = 0; i < n; i++) {
        const c = from + ((i + 0.5) * (to - from)) / n, yc = B + SILL + WH / 2;
        const put = (mat: MeshStandardMaterial, along: number, depth: number, off: number, w: number, h: number, dy = 0): void =>
          ax === 'x' ? box(mat, at + out * off, yc + dy, c + along, depth, h, w) : box(mat, c + along, yc + dy, at + out * off, w, h, depth);
        put(glass, 0, 0.02, D, WW, WH);
        for (const s of [-1, 1]) put(frame, (s * (WW + 0.06)) / 2, 0.06, D + 0.02, 0.06, WH + 0.12);
        for (const s of [-1, 1]) put(frame, 0, 0.06, D + 0.02, WW + 0.12, 0.06, (s * (WH + 0.06)) / 2);
        put(frame, 0, 0.05, D + 0.02, WW, 0.04, WH * 0.15); // transom of the top-hung light
        put(frame, 0, 0.16, D + 0.06, WW + 0.2, 0.05, -WH / 2 - 0.08); // sill
      }
    }
  }

  // 管理一館 C 樓梯間面向迴廊那道牆（1F、2F，plan y 11）：使用者 2026-12-05 要做厚一點。平面生成的牆一律 0.2 m，
  // 這裡在樓梯間那側再貼一塊，整道牆 0.5 m（y 10.6–11.1），迴廊那面仍跟 MA126 前牆齊平；兩跑樓梯在 ma.json 跟著縮窄。
  // 用同一套室內牆材（馬賽克腰牆＋米色漆），UV 照 buildingMesh.wallFace：每 2 m 一個 repeat、從該層地板量起。
  if (ma) {
    const g = planGroup(scene, ma, 'ma-stairC-thick-wall');
    groups.push(g);
    const X0 = 67.39, X1 = 72, Y0 = 10.6, Y1 = 11.09; // 1 cm short of the generated wall's faces (no z-fighting)
    for (const base of [0, FH]) {
      const h = FH, geo = new BoxGeometry(X1 - X0, h, Y1 - Y0);
      const uv = geo.attributes.uv!, n = geo.attributes.normal!, pos = geo.attributes.position!;
      for (let i = 0; i < uv.count; i++) {
        const along = Math.abs(n.getX(i)) > 0.5 ? pos.getZ(i) + (Y0 + Y1) / 2 : pos.getX(i) + (X0 + X1) / 2;
        uv.setXY(i, along / 2, (pos.getY(i) + h / 2) / 2);
      }
      geo.translate((X0 + X1) / 2, base + h / 2, (Y0 + Y1) / 2);
      const mesh = new Mesh(tracker.geometry(geo), ma.interiorMaterials.paint);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
      solidAt(ma, (X0 + X1) / 2, base + h / 2, (Y0 + Y1) / 2, (X1 - X0) / 2, h / 2, (Y1 - Y0) / 2);
    }
  }

  // 管理一館東端轉角塊面向迴廊那道牆（plan y 11、x 72–80；2F 是 MA200 北牆）：使用者 2026-12-05 要做厚一點。
  // 生成的牆 0.2 m（y 10.9–11.1），這裡往迴廊那側再貼 0.3 m（到 y 11.4），整道約 0.5 m，轉角 x 80 那端看得出厚度。
  // 1F 整段（雙開門東側牆到轉角外牆外皮 x 80.1）；2F 只到走廊盡頭 x 76.5（再往東是外牆窗帶），MA200 門口 73.75–74.75 留門洞、上方門楣。
  if (ma) {
    const g = planGroup(scene, ma, 'ma-corner-thick-wall');
    groups.push(g);
    const Y0 = 11.11, Y1 = 11.4, DOOR_H = 2.4;
    const slab = (x0: number, x1: number, y0: number, y1: number): void => {
      const h = y1 - y0, geo = new BoxGeometry(x1 - x0, h, Y1 - Y0);
      const uv = geo.attributes.uv!, n = geo.attributes.normal!, pos = geo.attributes.position!;
      const floor = y0 >= FH - 0.01 ? FH : 0;
      for (let i = 0; i < uv.count; i++) {
        const along = Math.abs(n.getX(i)) > 0.5 ? pos.getZ(i) + (Y0 + Y1) / 2 : pos.getX(i) + (x0 + x1) / 2;
        uv.setXY(i, along / 2, (pos.getY(i) + (y0 + y1) / 2 - floor) / 2);
      }
      geo.translate((x0 + x1) / 2, (y0 + y1) / 2, (Y0 + Y1) / 2);
      const mesh = new Mesh(tracker.geometry(geo), ma.interiorMaterials.paint);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
      solidAt(ma, (x0 + x1) / 2, (y0 + y1) / 2, (Y0 + Y1) / 2, (x1 - x0) / 2, h / 2, (Y1 - Y0) / 2);
    };
    slab(72.13, 79.88, 0, FH);
    // 轉角（x 80、y 11）：外牆在 y 11 就停了、加厚那塊從 11.11 開始，中間會透光；補一根跟外牆同色的灰混凝土柱，
    // 從地面到 2F 頂，蓋住 1F、2F 兩層的縫，也讓加厚牆的端面看起來接著外牆。
    const grey = tracker.material(new MeshStandardMaterial({ color: 0xb9b8b2, roughness: 0.92 }));
    const post = new Mesh(tracker.geometry(new BoxGeometry(0.235, 2 * FH, 0.42).translate(79.9925, FH, 11.195)), grey);
    post.castShadow = post.receiveShadow = true;
    g.add(post);
    solidAt(ma, 79.9925, FH, 11.195, 0.1175, FH, 0.21);
    slab(72.11, 73.75, FH, 2 * FH);
    slab(73.75, 74.75, FH + DOOR_H, 2 * FH);
    slab(74.75, 76.49, FH, 2 * FH);
  }

  // 管理一館 1F／2F 迴廊上的雙開門（使用者 2026-12-05 照片；2F 往空橋那段外牆拿掉後也要一樣一扇）：以 C 樓梯間後牆（plan x 72）為準、橫跨迴廊 y 11–14。
  // 兩側短牆＋上方門楣（米色漆，跟室內牆同材質），中間一圈黑框：下面兩扇深色玻璃門（各 1.2 m、銀色直把手），
  // 門頂一道橫料，上面三格深色氣窗。兩側牆與門楣有碰撞；門扇（使用者 2026-12-05：原本直接穿過去）改成 main.ts 送進 autoDoors 的對開門（swing），人靠近才拉開。
  if (ma) {
    const g = planGroup(scene, ma, 'ma-arcade-double-door');
    groups.push(g);
    const X = 72, T = 0.24, CEIL = 3.3, Y0 = 11, Y1 = 14, JAMB = 0.3, HEAD = 3.05, DOOR = 2.25, BAR = 0.15;
    const frame = tracker.material(new MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.45, metalness: 0.4 }));
    const glass = tracker.material(new MeshStandardMaterial({ color: 0x14171b, roughness: 0.12, metalness: 0.5, transparent: true, opacity: 0.88 }));
    /** A box in plan coords (x along X, y up, z along plan Y); painted boxes get wall UVs (2 m per repeat). */
    let lift = 0; // storey base: 0 for 1F, FH for 2F
    const box = (m: typeof frame, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, solid = false, painted = false): void => {
      const geo = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
      if (painted) {
        const uv = geo.attributes.uv!, n = geo.attributes.normal!, pos = geo.attributes.position!;
        for (let i = 0; i < uv.count; i++) {
          const along = Math.abs(n.getX(i)) > 0.5 ? pos.getZ(i) + (z0 + z1) / 2 : pos.getX(i) + (x0 + x1) / 2;
          uv.setXY(i, along / 2, (pos.getY(i) + (y0 + y1) / 2) / 2);
        }
      }
      geo.translate((x0 + x1) / 2, lift + (y0 + y1) / 2, (z0 + z1) / 2);
      const mesh = new Mesh(tracker.geometry(geo), m);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
      if (solid) solidAt(ma, (x0 + x1) / 2, lift + (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2);
    };
    const paint = ma.interiorMaterials.paint;
    for (const base of [0, FH]) {
      lift = base;
      const xa = X - T / 2, xb = X + T / 2;
      const o0 = Y0 + JAMB, o1 = Y1 - JAMB; // the opening, 2.4 m
      box(paint, xa, xb, 0, CEIL, Y0 + 0.01, o0, true, true);
      box(paint, xa, xb, 0, CEIL, o1, Y1 - 0.01, true, true);
      box(paint, xa, xb, HEAD, CEIL, o0, o1, true, true);
      // Black frame round the opening, the transom bar, the transom mullions.
      const fa = X - 0.07, fb = X + 0.07, F = 0.06;
      box(frame, fa, fb, 0, HEAD, o0, o0 + F);
      box(frame, fa, fb, 0, HEAD, o1 - F, o1);
      box(frame, fa, fb, HEAD - F, HEAD, o0, o1);
      box(frame, fa, fb, DOOR, DOOR + BAR, o0, o1);
      const pane = (o1 - o0) / 3;
      for (const k of [1, 2]) box(frame, fa, fb, DOOR + BAR, HEAD, o0 + k * pane - 0.03, o0 + k * pane + 0.03);
      box(glass, X - 0.015, X + 0.015, DOOR + BAR, HEAD - F, o0 + F, o1 - F);
      // The two leaves are hinged doors now (autoDoors.ts `swing`, fed from main.ts): they swing open as you come up and have collision when shut.
    }
  }

  // 管理一館 東端騎樓：雙開門（x 72）往東、沿騎樓朝中庭那條邊（plan y 14）一道矮石牆（使用者 2026-12-05 遊戲截圖圈），
  // 洗石子面、壓頂一道淺色收邊；一路延伸到東端外牆（x 80）為止（使用者：延伸到牆壁的尾端），騎樓從東側 x 80 那面進出。
  if (ma) {
    const g = planGroup(scene, ma, 'ma-arcade-stone-wall');
    groups.push(g);
    const X0 = 72.15, X1 = 80, Y0 = 14, Y1 = 14.3, H = 0.9;
    const tex = canvas(128, 128, (c) => {
      c.fillStyle = '#a9a7a0';
      c.fillRect(0, 0, 128, 128);
      let s = 9;
      const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 900; i++) {
        c.fillStyle = ['#7f7d77', '#c9c6be', '#6b6964', '#d8d5cd'][i % 4]!;
        c.globalAlpha = 0.25 + r() * 0.4;
        c.fillRect(r() * 128, r() * 128, 1 + r() * 2, 1 + r() * 2);
      }
      c.globalAlpha = 1;
    }, tracker);
    tex.repeat.set((X1 - X0) / 1.2, H / 1.2);
    const stone = tracker.material(new MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    const wall = new Mesh(tracker.geometry(new BoxGeometry(X1 - X0, H - 0.06, Y1 - Y0).translate((X0 + X1) / 2, (H - 0.06) / 2, (Y0 + Y1) / 2)), stone);
    const cap = new Mesh(tracker.geometry(new BoxGeometry(X1 - X0 + 0.04, 0.06, Y1 - Y0 + 0.06).translate((X0 + X1) / 2, H - 0.03, (Y0 + Y1) / 2)), concrete);
    for (const m of [wall, cap]) {
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    solidAt(ma, (X0 + X1) / 2, H / 2, (Y0 + Y1) / 2, (X1 - X0) / 2, H / 2, (Y1 - Y0) / 2);
  }

  // --- 管一 2F 走廊東端的門＋冷氣架（使用者 2026-12-16 街景照：紅框門；綠框：從弧形曲面伸出一根梁到門口，上面擺冷氣機）。
  // The door itself is an opening in ma.json 2F (x 62, y 45.9–47.6) with black hinged leaves from main.ts; outside it a
  // concrete landing (x 61.9–63.3), and from the landing's north end a deep beam runs north into the curved wall
  // (centre (55, 56), R 8), its top at the 2F floor, carrying the outdoor AC units.
  if (maNorth) {
    const g = planGroup(scene, maNorth, 'MA 2F AC beam');
    groups.push(g);
    const slab = (x0: number, x1: number, z0: number, z1: number, T: number): void => {
      const y1 = FH, y0 = FH - T;
      const m = new Mesh(tracker.geometry(new BoxGeometry(x1 - x0, T, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)), concrete);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      solidAt(maNorth, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, T / 2, (z1 - z0) / 2);
    };
    slab(61.6, 63.3, 45.1, 48.4, 0.45); // landing outside the door, 1.65 m either side of its axis (y 46.75), flush with the beam
    // 雲鄉's 2F bridge lands on its west edge (mgmtCourtyard.ts, 使用者 2026-12-17); steel rails on the two open sides, the
    // north one between the landing and the AC units.
    const tube = tracker.material(new MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.7 }));
    for (const z of [45.15, 48.35]) {
      const rail = (x0: number, x1: number, y0: number, y1: number, w: number): void => {
        const m = new Mesh(tracker.geometry(new BoxGeometry(x1 - x0, y1 - y0, w).translate((x0 + x1) / 2, FH + (y0 + y1) / 2, z)), tube);
        m.castShadow = true;
        g.add(m);
      };
      for (const x of [62.16, 62.72, 63.24]) rail(x - 0.025, x + 0.025, 0, 1.05, 0.05);
      for (const h of [0.55, 1.05]) rail(62.12, 63.28, h - 0.025, h + 0.025, 0.05);
      solidAt(maNorth, 62.7, FH + 0.55, z, 0.6, 0.55, 0.04);
    }
    // Fascia over the open 1F corridor (1F 走廊整段打開): its ceiling is at 3.3 m and 2F's floor at 3.6 m, so the open sides
    // showed the sky through that slot (使用者：二樓走道的地方有縫隙). A concrete band closes it on all three open sides.
    const fascia = (x0: number, x1: number, z0: number, z1: number): void => {
      const y0 = 3.3 - 0.05, y1 = FH;
      const m = new Mesh(tracker.geometry(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)), concrete);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    };
    fascia(40.9, 62.1, 45.38, 45.62); // courtyard side
    fascia(61.88, 62.12, 45.4, 48.1); // east end
    fascia(54.9, 62.1, 47.88, 48.12); // the side toward the curve
    // The beam, in narrow strips so its end follows the curve (each strip stops just inside the wall face).
    const BX0 = 61.6, BX1 = 62.8, STRIP = 0.2;
    for (let x = BX0; x < BX1 - 1e-6; x += STRIP) {
      const xm = Math.min(x + STRIP, BX1), xc = (x + xm) / 2; // strip centre meets the wall face
      const end = 56 - Math.sqrt(64 - (xc - 55) ** 2) + 0.05;
      slab(x, xm, 48.4, end, 0.45);
    }
    // Outdoor AC units on the beam: white casing, dark fan grille facing out (east).
    const casing = tracker.material(new MeshStandardMaterial({ color: 0xe9e9e4, roughness: 0.6 }));
    const grille = tracker.material(new MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.7 }));
    for (const z of [49.0, 50.15, 51.3]) {
      const W = 0.85, Hh = 0.62, D = 0.3, x0 = 62.1, x1 = x0 + D;
      const box = new Mesh(tracker.geometry(new BoxGeometry(D, Hh, W).translate((x0 + x1) / 2, FH + Hh / 2, z)), casing);
      const fan = new Mesh(tracker.geometry(new CylinderGeometry(0.21, 0.21, 0.02, 24).rotateZ(Math.PI / 2).translate(x1 + 0.005, FH + Hh / 2, z - 0.12)), grille);
      for (const m of [box, fan]) {
        m.castShadow = m.receiveShadow = true;
        g.add(m);
      }
      solidAt(maNorth, (x0 + x1) / 2, FH + Hh / 2, z, D / 2, Hh / 2, W / 2);
    }
  }

  // --- 管一 2F 空橋盡頭的交誼學習區（使用者 2026-12-16 照片＋提案圖）：plan x 34.5–41、y 45.5–66.5。 ---------------------
  // Black "ribbon" desks that drop from the ceiling down the east OSB wall and bend out into a table (4, each 2.3 m out
  // from the wall, three loose chairs a side), one shorter desk by the north window (a chair a side), a pale curved floor
  // inlay, a handrail along the window, and a notice board with a big 「2」 on the store room's wall.
  if (maNorth) {
    const g = planGroup(scene, maNorth, 'MA 2F commons');
    groups.push(g);
    const B = FH, CEIL = 3.3, TOP = 0.76;
    const black = tracker.material(new MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.55 }));
    const lamp = tracker.material(new MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e0, emissiveIntensity: 0.9 }));
    const steel = tracker.material(new MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.7 }));
    const add = (geo: BoxGeometry | ShapeGeometry | CylinderGeometry | ExtrudeGeometry, m: MeshStandardMaterial, shadow = true): Mesh => {
      const mesh = new Mesh(tracker.geometry(geo), m);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };
    const box = (m: MeshStandardMaterial, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, solid = false): void => {
      add(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, B + (y0 + y1) / 2, (z0 + z1) / 2), m);
      if (solid) solidAt(maNorth, (x0 + x1) / 2, B + (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2);
    };
    // OSB particle-board panels on the east wall over a bare concrete dado.
    const osb = tracker.material(new MeshStandardMaterial({
      map: (() => {
        const t = canvas(256, 256, (c) => {
          c.fillStyle = '#c9b48f'; c.fillRect(0, 0, 256, 256);
          for (let i = 0; i < 900; i++) {
            const v = 150 + ((i * 97) % 80);
            c.fillStyle = `rgb(${v + 30},${v + 12},${v - 25})`;
            c.save(); c.translate((i * 53) % 256, (i * 131) % 256); c.rotate(i); c.fillRect(-6, -2, 12, 4); c.restore();
          }
        }, tracker);
        t.repeat.set(9, 1);
        return t;
      })(), roughness: 0.9,
    }));
    box(osb, 40.86, 40.9, 0.95, 2.75, 48.1, 66.4); // starts past the opening into the 2F corridor (y 45.5–48): it blocked the way
    // Above the OSB: no clerestory (blankWalls in ma.json), just black lighting tracks with spotlights between the desks
    // (使用者照片：上面是燈具沒有窗戶).
    for (const zc of [49.0, 53.0, 57.6, 62.2]) { // in the gaps between the desks
      box(black, 40.8, 40.86, 2.97, 3.0, zc - 0.8, zc + 0.8); // the track
      for (const dz of [-0.55, 0, 0.55]) {
        box(black, 40.74, 40.8, 2.88, 2.97, zc + dz - 0.015, zc + dz + 0.015); // stem
        add(new CylinderGeometry(0.045, 0.06, 0.16, 12).rotateZ(Math.PI / 2 - 0.5).translate(40.68, B + 2.84, zc + dz), black);
      }
    }
    // Pale curved floor inlay (lighter terrazzo), its edge sweeping from the stair side to the east wall.
    const inlay = new Shape();
    inlay.moveTo(34.6, -50);
    inlay.quadraticCurveTo(40.5, -52, 40.85, -58);
    inlay.lineTo(40.85, -66.4); inlay.lineTo(34.6, -66.4); inlay.lineTo(34.6, -50);
    const inlayMat = tracker.material(new MeshStandardMaterial({ color: 0xd8cbb4, roughness: 0.5 }));
    add(new ShapeGeometry(inlay, 24).rotateX(-Math.PI / 2).translate(0, B + 0.085, 0), inlayMat, false);
    // A ribbon desk (使用者：轉角做圓角): one continuous black band — along the ceiling, down the wall, a rounded bend into
    // the table top, and a rounded bend down into the waterfall end at the tip. The band's centre line is offset into a
    // thin profile and extruded across the desk's width (plan y z0..z1); colliders stay simple boxes.
    const RIB = 0.05;
    const desk = (wall: number, tip: number, z0: number, z1: number): void => {
      const dir = Math.sign(tip - wall), xw = wall + dir * 0.03, h = TOP - RIB / 2, top = CEIL - 0.05, R0 = 0.3, R1 = 0.28, R2 = 0.22;
      const pts: [number, number][] = [];
      const arc = (cx: number, cy: number, r: number, a0: number, a1: number): void => {
        for (let i = 0; i <= 10; i++) { const t = a0 + ((a1 - a0) * i) / 10; pts.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); }
      };
      // Angles measured in the (plan x, height) plane; for dir −1 mirror x by flipping cos.
      const A = (deg: number): number => (deg * Math.PI) / 180;
      const arcD = (cx: number, cy: number, r: number, d0: number, d1: number): void => {
        for (let i = 0; i <= 10; i++) { const t = A(d0 + ((d1 - d0) * i) / 10); pts.push([cx + dir * r * Math.cos(t), cy + r * Math.sin(t)]); }
      };
      void arc;
      pts.push([wall + dir * 1.4, top]);
      arcD(xw + dir * R0, top - R0, R0, 90, 180);            // ceiling → wall
      arcD(xw + dir * R1, h + R1, R1, 180, 270);             // wall → table
      arcD(tip - dir * R2, h - R2, R2, 90, 0);               // table → waterfall end
      pts.push([tip, 0]);
      const outer: [number, number][] = [], inner: [number, number][] = [];
      pts.forEach((p, i) => {
        const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!;
        const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
        const nx = -dy / L, ny = dx / L;
        outer.push([p[0] + (nx * RIB) / 2, p[1] + (ny * RIB) / 2]);
        inner.push([p[0] - (nx * RIB) / 2, p[1] - (ny * RIB) / 2]);
      });
      const sh = new Shape();
      sh.moveTo(outer[0]![0], outer[0]![1]);
      for (const [x, y] of outer.slice(1)) sh.lineTo(x, y);
      for (const [x, y] of inner.reverse()) sh.lineTo(x, y);
      const geo = new ExtrudeGeometry(sh, { depth: z1 - z0, bevelEnabled: false, curveSegments: 1 }).translate(0, B, z0);
      add(geo, black);
      for (const k of [0.45, 0.8, 1.15]) box(lamp, Math.min(wall + dir * k, wall + dir * (k + 0.12)), Math.max(wall + dir * k, wall + dir * (k + 0.12)), top - RIB / 2 - 0.011, top - RIB / 2 - 0.001, (z0 + z1) / 2 - 0.06, (z0 + z1) / 2 + 0.06);
      // Colliders: the top and the waterfall end.
      const tx0 = Math.min(wall, tip), tx1 = Math.max(wall, tip);
      solidAt(maNorth, (tx0 + tx1) / 2, B + TOP - RIB / 2, (z0 + z1) / 2, (tx1 - tx0) / 2, RIB / 2, (z1 - z0) / 2);
      solidAt(maNorth, tip - dir * 0.03, B + TOP / 2, (z0 + z1) / 2, 0.03, TOP / 2, (z1 - z0) / 2);
    };
    // A loose black chair at (x, z) turned by yaw (seat 0.45 m, thin steel legs).
    const chair = (x: number, z: number, yaw: number): void => {
      const c = new Group();
      yaw += Math.PI; // 使用者：椅子轉 180 度（原本背對桌子）
      c.position.set(x, B, z); c.rotation.y = yaw;
      const part = (m: MeshStandardMaterial, sx: number, sy: number, sz: number, px: number, py: number, pz: number): void => {
        const mesh = new Mesh(tracker.geometry(new BoxGeometry(sx, sy, sz).translate(px, py, pz)), m);
        mesh.castShadow = mesh.receiveShadow = true;
        c.add(mesh);
      };
      part(black, 0.46, 0.05, 0.44, 0, 0.46, 0);
      part(black, 0.46, 0.4, 0.04, 0, 0.7, -0.22);
      for (const [lx, lz] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]] as const) part(steel, 0.025, 0.45, 0.025, lx, 0.225, lz);
      g.add(c);
      solidAt(maNorth, x, B + 0.4, z, 0.23, 0.4, 0.23, yaw);
    };
    // Deterministic scatter (no Math.random: the same every load).
    const jit = (k: number): number => { const v = Math.sin(k * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) - 0.5; };
    let seed = 1;
    // Moved back 1.6 m so the last desk lines up with the window desk (使用者：右邊四張桌子整體往後移，最後一張跟左邊那張平行).
    for (const z of [50.4, 55.0, 59.6, 64.2]) {
      desk(40.9, 38.6, z - 0.3, z + 0.9); // 1.2 m wide (使用者：桌子寬一倍)
      for (let k = 0; k < 3; k++) {
        const x = 38.95 + k * 0.72 + jit(seed++) * 0.25;
        // Pulled out 0.25–0.6 m, turned a little this way or that; north side faces south (yaw π), south side faces north.
        chair(x, z - 0.65 - (0.25 + (jit(seed++) + 0.5) * 0.35), Math.PI + jit(seed++) * 0.9);
        chair(x, Math.min(65.95, z + 1.25 + (0.25 + (jit(seed++) + 0.5) * 0.35)), jit(seed++) * 0.9); // clear of the window rail
      }
    }
    // The desk by the north window, out from the west wall; a chair each side.
    desk(34.6, 37.0, 63.9, 65.1); // the wall face (centre line 34.5 + half a wall): at 34.5 the band sat inside the wall
    chair(35.9 + jit(seed++) * 0.3, 63.2, Math.PI + 0.35);
    chair(36.2 + jit(seed++) * 0.3, 65.85, -0.4);
    // Handrail along the window wall.
    box(steel, 34.6, 40.9, 0.9, 0.95, 66.22, 66.28);
    for (let x = 35; x < 40.9; x += 1.3) box(steel, x - 0.02, x + 0.02, 0, 0.9, 66.23, 66.27);
    // Notice board and a big 「2」 on the store room's east wall (x 34.5, plan y 45.5–47.5), facing the commons.
    const board = tracker.material(new MeshStandardMaterial({
      map: canvas(256, 160, (c) => {
        c.fillStyle = '#f4f4f0'; c.fillRect(0, 0, 256, 160);
        c.strokeStyle = '#5a4a3a'; c.lineWidth = 8; c.strokeRect(4, 4, 248, 152);
        const posters: [number, number, number, number, string][] = [[20, 22, 40, 56, '#e9e3cf'], [70, 18, 44, 60, '#d2406a'], [120, 26, 38, 54, '#f2c94c'], [168, 20, 46, 62, '#3b6fb5'], [24, 92, 52, 50, '#ffffff'], [90, 90, 40, 56, '#e07a3f'], [150, 96, 70, 46, '#ffffff']];
        for (const [x, y, w, h, col] of posters) { c.fillStyle = col; c.fillRect(x, y, w, h); }
      }, tracker), roughness: 0.8,
    }));
    // On the 2F corridor's north wall (the toilet block, y 56) facing the stair hall (使用者照片：長公告欄、「2」、滅火器).
    box(board, 31.3, 34.3, 1.0, 2.2, 55.86, 55.9);
    const two = tracker.material(new MeshStandardMaterial({
      map: canvas(64, 64, (c) => {
        c.fillStyle = '#2b2d30'; c.fillRect(0, 0, 64, 64);
        c.fillStyle = '#ffffff'; c.font = 'bold 48px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('2', 32, 35);
      }, tracker), roughness: 0.6,
    }));
    add(new BoxGeometry(0.34, 0.34, 0.03).translate(33.6, B + 2.55, 55.88), two);
    // Two fire extinguishers on the floor by the board.
    const red = tracker.material(new MeshStandardMaterial({ color: 0xc0262d, roughness: 0.45 }));
    for (const x of [30.95, 31.15]) {
      add(new CylinderGeometry(0.075, 0.075, 0.5, 14).translate(x, B + 0.25, 55.75), red);
      add(new CylinderGeometry(0.02, 0.02, 0.08, 8).translate(x, B + 0.54, 55.75), black);
    }
    // --- 樓梯 B 區（使用者照片＋草圖）: granite low wall on 2F between the hall and the flight up from 1F, a safety net
    // over it, and glass-block panels on the south wall stepping up with the flight to 3F.
    // The granite low wall stands beside the flight up to 3F, at its foot (使用者：框起來的牆移到上樓的樓梯口); the
    // flight up from 1F keeps the plain parapet of its rail opening.
    // 使用者草圖（藍線）：the low walls run along the well's two hall sides — east (x 33.5) and north (y 51.7).
    // Finished like the bridge's parapet (使用者：矮牆材質跟空橋牆壁一樣): the interior wall paint, whose bottom 2 m is the
    // mosaic dado — UVs measured from the floor, 2 m per repeat, as the generated walls do.
    const paintMat = maNorth.interiorMaterials.paint;
    const lowWall = (x0: number, x1: number, z0: number, z1: number, h: number, up = 0): void => { // up: floor above 2F's
      const geo = new BoxGeometry(x1 - x0, h, z1 - z0);
      const uv = geo.attributes.uv!, n = geo.attributes.normal!, pos = geo.attributes.position!;
      for (let i = 0; i < uv.count; i++) {
        const along = Math.abs(n.getX(i)) > 0.5 ? pos.getZ(i) + (z0 + z1) / 2 : pos.getX(i) + (x0 + x1) / 2;
        uv.setXY(i, along / 2, (pos.getY(i) + h / 2) / 2);
      }
      add(geo.translate((x0 + x1) / 2, B + up + h / 2, (z0 + z1) / 2), paintMat);
      solidAt(maNorth, (x0 + x1) / 2, B + up + h / 2, (z0 + z1) / 2, (x1 - x0) / 2, h / 2, (z1 - z0) / 2);
    };
    lowWall(33.4, 33.6, 47.2, 51.8, 0.95);
    lowWall(31.5, 33.4, 51.6, 51.8, 0.95);
    box(steel, 33.47, 33.53, 1.08, 1.12, 47.2, 51.75); // steel rail on top, as on the bridge
    box(steel, 31.5, 33.5, 1.08, 1.12, 51.67, 51.73);
    for (const [x, z] of [[33.5, 49.4], [32.5, 51.7]] as const) box(steel, x - 0.015, x + 0.015, 0.95, 1.08, z - 0.015, z + 0.015);
    // The same low walls round the well on 3F (使用者 2026-12-17：三樓樓梯口的牆不見了 — ma.json's rails there only block): the
    // east side all the way to the south wall (no flight leaves 3F), the north side, and the short return by the top step.
    lowWall(33.4, 33.6, 45.6, 51.8, 0.95, FH);
    lowWall(31.4, 33.4, 51.6, 51.8, 0.95, FH);
    lowWall(31.4, 31.6, 51.05, 51.6, 0.95, FH);
    box(steel, 33.47, 33.53, FH + 1.08, FH + 1.12, 45.6, 51.75);
    box(steel, 31.47, 33.5, FH + 1.08, FH + 1.12, 51.67, 51.73);
    box(steel, 31.47, 31.53, FH + 1.08, FH + 1.12, 51.05, 51.7);
    for (const [x, z] of [[33.5, 47.1], [33.5, 49.4], [32.5, 51.7]] as const) box(steel, x - 0.015, x + 0.015, FH + 0.95, FH + 1.08, z - 0.015, z + 0.015);
    // Steel handrails along both sides of every flight of stair B, following the slope, with posts (使用者：樓梯旁加扶手).
    const tube = (p0: [number, number, number], p1: [number, number, number], r = 0.025): void => {
      const v = new Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]), L = v.length();
      const m = add(new CylinderGeometry(r, r, L, 10), steel);
      m.position.set((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2);
      m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), v.normalize());
    };
    const RAIL = 0.9;
    const flights: [number, number, number, number, number, 'x' | 'y'][] = [
      // [from, to (along, low → high), lateral a, lateral b, low elevation (relative to 2F), axis]
      [33.5, 31.5, 45.7, 47.05, -3.6, 'x'], [47.2, 51.0, 30.1, 31.4, -1.8, 'y'],
      [33.5, 31.5, 45.7, 47.05, 0, 'x'], [47.2, 51.0, 30.1, 31.4, 1.8, 'y'],
    ];
    for (const [f0, f1, l0, l1, e0] of flights.map((q) => q)) {
      const axis = flights.find((q) => q[0] === f0 && q[4] === e0)![5];
      const P = (al: number, lat: number, h: number): [number, number, number] => (axis === 'x' ? [al, B + h, lat] : [lat, B + h, al]);
      for (const lat of [l0, l1]) {
        tube(P(f0, lat, e0 + RAIL), P(f1, lat, e0 + 1.8 + RAIL));
        for (let k = 0; k <= 3; k++) {
          const al = f0 + ((f1 - f0) * k) / 3, h = e0 + (1.8 * k) / 3;
          tube(P(al, lat, h), P(al, lat, h + RAIL), 0.018);
        }
      }
    }
    const net = tracker.material(new MeshStandardMaterial({
      map: canvas(128, 128, (c) => {
        c.clearRect(0, 0, 128, 128); c.strokeStyle = '#efefe8'; c.lineWidth = 3;
        for (let i = 0; i <= 128; i += 32) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 128); c.stroke(); c.beginPath(); c.moveTo(0, i); c.lineTo(128, i); c.stroke(); }
      }, tracker), transparent: true, alphaTest: 0.3, side: DoubleSide, roughness: 0.9,
    }));
    (net.map as CanvasTexture).repeat.set(1, 3);
    // The well between the two flights (使用者草圖) is open from 1F to 3F. Like the photo: the net hangs from the open side of the flight up to 3F (x 31.45, its underside rising 5.2 → 7.0 m)
    // down onto the east low wall (x 33.5, 2F + 0.9 m), a slanted sheet over the well.
    {
      const geo = new BufferGeometry();
      const pos = [31.45, 5.2 - FH, 47.2, 31.45, 7.0 - FH, 51.0, 33.5, 0.9, 51.0, 33.5, 0.9, 47.2].map((v, i) => (i % 3 === 1 ? v + B : v));
      geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new Float32BufferAttribute([0, 1, 3.5, 1, 3.5, 0, 0, 0], 2));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      geo.computeVertexNormals();
      const m = new Mesh(tracker.geometry(geo), net);
      g.add(m);
    }
    const glassBlock = tracker.material(new MeshStandardMaterial({
      map: canvas(128, 128, (c) => {
        c.fillStyle = '#9fb7bd'; c.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
          const g = c.createLinearGradient(i * 32, j * 32, i * 32 + 30, j * 32 + 30);
          g.addColorStop(0, '#e9f4f6'); g.addColorStop(1, '#b9d0d5');
          c.fillStyle = g; c.fillRect(i * 32 + 2, j * 32 + 2, 28, 28);
        }
      }, tracker), roughness: 0.2, metalness: 0.1, emissive: 0x334044, emissiveIntensity: 0.4,
    }));
    (glassBlock.map as CanvasTexture).repeat.set(4, 6);
    for (const [x0, x1, y0, y1] of [[32.8, 33.6, 1.0, 2.6], [32.0, 32.8, 1.5, 3.0], [30.2, 32.0, 2.3, 3.2]] as const) {
      add(new BoxGeometry(x1 - x0, y1 - y0, 0.03).translate((x0 + x1) / 2, B + (y0 + y1) / 2, 45.62), glassBlock, false);
    }
  }

  // --- 管一大門口：中央穿廊兩側、跟 1F 走廊交界的兩根柱子（使用者 2026-12-21 街景照）。 -------------------------------
  // The wall stubs at plan y 52.5–52.8 on x 34.5 and x 41 showed the facade texture (dark window over brick); the photo
  // has square piers in light grey mosaic over a granite plinth, two dark grooves at shoulder height.
  if (ma) {
    const g = planGroup(scene, ma, 'MA entrance corner piers');
    groups.push(g);
    const tex = canvas(64, 256, (c) => {
      c.fillStyle = '#a9a6a0'; c.fillRect(0, 0, 64, 256);
      let k = 11;
      const r = (): number => ((k = (k * 16807) % 2147483647) / 2147483647);
      for (let y = 0; y < 256; y += 4) for (let x = 0; x < 64; x += 4) {
        c.fillStyle = `hsl(${30 + r() * 20},${4 + r() * 6}%,${58 + r() * 16}%)`;
        c.fillRect(x, y, 3, 3);
      }
      c.fillStyle = '#4a4a4c';
      for (const y of [203, 219]) c.fillRect(0, y, 64, 3); // two grooves at about 1.4 m and 1.25 m above the floor
    }, tracker);
    const mosaic = tracker.material(new MeshStandardMaterial({ map: tex, roughness: 0.8 }));
    const granite = tracker.material(new MeshStandardMaterial({
      map: canvas(64, 64, (c) => {
        c.fillStyle = '#b9b6b0'; c.fillRect(0, 0, 64, 64);
        let k = 5;
        const r = (): number => ((k = (k * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < 700; i++) { const v = 120 + r() * 110; c.fillStyle = `rgb(${v},${v - 2},${v - 6})`; c.fillRect(r() * 64, r() * 64, 1.5, 1.5); }
      }, tracker), roughness: 0.85,
    }));
    const S = 0.72, PLINTH = 0.9, TOPH = 3.3;
    for (const x of [34.5, 41]) {
      const y = 52.65;
      const base = new Mesh(tracker.geometry(new BoxGeometry(S + 0.04, PLINTH, S + 0.04).translate(x, PLINTH / 2, y)), granite);
      const shaft = new Mesh(tracker.geometry(new BoxGeometry(S, TOPH - PLINTH, S).translate(x, PLINTH + (TOPH - PLINTH) / 2, y)), mosaic);
      for (const m of [base, shaft]) { m.castShadow = m.receiveShadow = true; g.add(m); }
      solidAt(ma, x, TOPH / 2, y, S / 2 + 0.02, TOPH / 2, S / 2 + 0.02);
    }
  }

  // --- 管一 1F 中央穿廊：面板牆兩端的牆厚端面（使用者 2026-12-21：這兩條多出來的直接消掉）。 The side walls of MA113
  // (x 34.5) and MA114 (x 41) end at the rooms' north faces; their 20 cm end faces showed white paint over a mosaic
  // dado between the new panel cladding and the facade. Clad them in the same pale panel so the panelling wraps the corner.
  if (ma) {
    const g = planGroup(scene, ma, 'MA spine panel corners');
    groups.push(g);
    const panel = tracker.material(new MeshStandardMaterial({ color: 0xc9d6dc, roughness: 0.55 }));
    for (const [x0, x1, y0, y1] of [[34.36, 34.645, 24.98, 25.3], [40.855, 41.14, 24.48, 24.8]] as const) {
      const m = new Mesh(tracker.geometry(new BoxGeometry(x1 - x0, 3.3, y1 - y0).translate((x0 + x1) / 2, 1.65, (y0 + y1) / 2)), panel);
      m.receiveShadow = true;
      g.add(m);
    }
  }

  // --- 管理一館 south block: its north-east corner (by the road, facing the entrance forecourt) is rounded, not square
  // (街景，使用者 2026-12-22：原本直角的牆面變成圓角). ma.json cuts the corner square out of MA111 / MA211 / MA313; this
  // quarter-round wall stands on that cut, banded grey and brick as in the photo, no windows on the curve. 1F's face is
  // at plan y 19, the floors above at 19.5. ---
  if (ma) {
    const g = planGroup(scene, ma, 'MA rounded corner');
    groups.push(g);
    const R = 3, TOP = 3 * FH;
    const tex = canvas(256, 1024, (c) => {
      const px = (h: number): number => 1024 - (h / TOP) * 1024; // canvas y of height h
      c.fillStyle = '#9d9a92'; c.fillRect(0, 0, 256, 1024);
      const brick = (h0: number, h1: number): void => {
        const y0 = px(h1), y1 = px(h0);
        c.fillStyle = '#b4573e'; c.fillRect(0, y0, 256, y1 - y0);
        c.fillStyle = '#c9b9a8';
        for (let y = y0, row = 0; y < y1; y += 9, row++) {
          c.fillRect(0, y, 256, 1);
          for (let x = (row % 2) * 7; x < 256; x += 14) c.fillRect(x, y, 1, 9);
        }
      };
      brick(3.5, 5.6); // 2F
      brick(6.4, 8.7); // 3F
      c.fillStyle = 'rgba(0,0,0,0.06)'; // weathering streaks on the grey
      for (let x = 0; x < 256; x += 11) c.fillRect(x, 0, 2, 1024);
    }, tracker);
    const wallM = tracker.material(new MeshStandardMaterial({ map: tex, roughness: 0.9, side: DoubleSide }));
    // Two corners: the north-east one (x 7, faces y 19 / 19.5), and the one where MA112 / MA213 / MA312 stand out into
    // the forecourt (x 19.5, faces y 25 / 25.5; ma.json aligns the three floors to 2F there, 使用者 2026-12-22：三層對齊＆圓角).
    // Each is one cylinder the whole height, on the 2F–3F face line, so the curve runs plumb top to bottom (使用者 2026-12-22：
    // 上下沒對齊、最下面偏左). 1F's straight face stands 0.5 m in from that line; a strip closes the step where the curve ends.
    const stepM = tracker.material(new MeshStandardMaterial({ color: 0x9d9a92, roughness: 0.9 })); // the curve's grey, untextured
    for (const [CX, cz1, czU] of [[10, 19, 16.5], [22.5, 25, 22.5]] as const) {
    for (const [cz, h0, h1] of [[czU, 0, TOP]] as const) {
      const geo = new CylinderGeometry(R + 0.1, R + 0.1, h1 - h0, 40, 1, true, -Math.PI / 2, Math.PI / 2);
      const uv = geo.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setY(i, (h0 + uv.getY(i) * (h1 - h0)) / TOP);
      const m = new Mesh(tracker.geometry(geo), wallM);
      m.position.set(CX, (h0 + h1) / 2, cz);
      m.castShadow = m.receiveShadow = true;
      m.userData.keepSeparate = true;
      g.add(m);
    }
    // Caps: under the 2F overhang and on the roof, over the hollow behind the curve.
    const capM = tracker.material(new MeshStandardMaterial({ color: 0xbdbab3, roughness: 0.95, side: DoubleSide }));
    for (const y of [FH, TOP]) {
      const cap = new Mesh(tracker.geometry(new CircleGeometry(R + 0.1, 40, Math.PI, Math.PI / 2).rotateX(-Math.PI / 2)), capM);
      cap.position.set(CX, y + 0.01, czU);
      g.add(cap);
    }
    // Collision: tangent boxes round the 1F curve.
    const SEG = 8;
    for (let i = 0; i < SEG; i++) {
      const th = -Math.PI / 2 + ((i + 0.5) / SEG) * (Math.PI / 2);
      solidAt(ma, CX + R * Math.sin(th), FH / 2, czU + R * Math.cos(th), ((Math.PI / 2) * R / SEG) / 2 + 0.05, FH / 2, 0.15, th);
    }
    // The step at the curve's end, from 1F's face (cz1) out to the curve (czU + R).
    const step = new Mesh(tracker.geometry(new BoxGeometry(0.12, FH, czU + R + 0.1 - cz1).translate(CX + 0.06, FH / 2, (cz1 + czU + R + 0.1) / 2)), stepM);
    step.userData.keepSeparate = true;
    g.add(step);
    }
  }

  // --- 管理一館 2F bridge: the ceiling over its open-sided stretch, always drawn. The building's own ceilings belong to the
  // interior, which isn't drawn from outside, so from the entrance forecourt you looked through the open sides straight up
  // to the sky (使用者 2026-12-22：應該看到空橋的天花板，不是天空). Just under the interior ceiling (2F 3.6 + 3.3). ---
  if (ma) {
    const g = planGroup(scene, ma, 'MA bridge soffit');
    groups.push(g);
    const tex = canvas(128, 128, (c) => {
      c.fillStyle = '#e4e2dc'; c.fillRect(0, 0, 128, 128);
      c.fillStyle = '#c9c6bf'; c.fillRect(0, 0, 128, 3); c.fillRect(0, 0, 3, 128); // 60 cm tile grid
    }, tracker);
    tex.wrapS = tex.wrapT = RepeatWrapping;
    // The whole 2F strip the open sides look into: the hall behind the glass doors, the bridge and the commons past it.
    const [x0, x1, y0, y1] = [34.5, 41, 14, 73.8];
    tex.repeat.set((x1 - x0) / 0.6, (y1 - y0) / 0.6);
    const m = new Mesh(tracker.geometry(new PlaneGeometry(x1 - x0, y1 - y0).rotateX(Math.PI / 2)), tracker.material(new MeshStandardMaterial({ map: tex, roughness: 0.9 })));
    m.position.set((x0 + x1) / 2, FH + 3.3 - 0.03, (y0 + y1) / 2);
    m.userData.keepSeparate = true;
    g.add(m);
  }

  for (const g of groups) mergeStatic(g, tracker);
  return {
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      for (const g of groups) g.removeFromParent();
    },
  };
}

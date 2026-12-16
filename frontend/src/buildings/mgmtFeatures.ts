import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type Scene,
} from 'three';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { HandBuiltBuilding } from './buildingWorld';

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

  // --- 管理一館: curved east end of the 101 / 201 block. -------------------------------------------
  if (ma) {
    const g = planGroup(scene, ma, 'MA curved end');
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
    // Collision: tangent boxes round the arc.
    const SEG = 16;
    for (let i = 0; i < SEG; i++) {
      const th = ((i + 0.5) / SEG) * arc;
      const x = C.x + R * Math.sin(th), z = C.z + R * Math.cos(th);
      solidAt(ma, x, H / 2, z, ((arc * R) / SEG) / 2 + 0.05, H / 2, 0.15, th);
    }
  }

  // 管理一館 3F above the curved end: plain stone walls with single punched windows (使用者 2026-12-16 街景照), the walls
  // themselves are plainWalls in ma.json. Window: dark aluminium frame, 1.0 × 1.4 m, sill 1.0 m, every ~2.4 m.
  if (ma) {
    const g = planGroup(scene, ma, 'MA 3F punched windows');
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
  if (ma) {
    const g = planGroup(scene, ma, 'MA 2F AC beam');
    groups.push(g);
    const slab = (x0: number, x1: number, z0: number, z1: number, T: number): void => {
      const y1 = FH, y0 = FH - T;
      const m = new Mesh(tracker.geometry(new BoxGeometry(x1 - x0, T, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)), concrete);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      solidAt(ma, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, T / 2, (z1 - z0) / 2);
    };
    slab(61.6, 63.3, 44.6, 48.4, 0.45); // landing outside the door: as deep as the beam and flush with it, one piece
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
      solidAt(ma, (x0 + x1) / 2, FH + Hh / 2, z, D / 2, Hh / 2, W / 2);
    }
  }

  return {
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      for (const g of groups) g.removeFromParent();
    },
  };
}

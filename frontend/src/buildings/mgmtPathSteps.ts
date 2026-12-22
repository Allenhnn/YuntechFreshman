import { mergeStatic } from '../core/staticMerge';
import { BoxGeometry, CanvasTexture, Color, RepeatWrapping, SRGBColorSpace, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Material, type Scene } from 'three';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import { campusTreeGeometry } from '../campus/campusWorld';

/**
 * 管理二館與管理一館之間、空橋底下那條入口步道（使用者 2026-12-05 街景照片＋遊戲截圖＋俯視提案圖確認）。
 * 原本這裡是墊高 1 m 的高台（兩座台階上去、有欄杆、北端一大座台階下中庭），使用者說很奇怪、刪掉；
 * 照片上其實是平的：
 *  - 中間一條灰色混凝土方磚步道（2.4 m），兩側各一條鐵製排水溝蓋、外面一道矮混凝土緣石；
 *  - 兩側是草地；管理二館牆腳是一道墊高的花圃種一排樹（見 MB_PLANTER），管理一館轉角是小花圃；
 *  - 北端（空橋北邊、接中庭前）兩側各一棵樹、右邊再一棵小的；左邊一支三顆白燈罩的路燈。
 * 空橋（skyBridge.ts）保留。2026-12-05 使用者再要：中間那條灰方磚步道（含溝蓋、緣石）拿掉，只留植栽、路燈與底下鋪面。
 */
/**
 * 管理二館 wall along the path (its plan y 0 face, plan x 52.3–63.9): a raised concrete planter right against the
 * wall, mulch and a row of slim trees in it, a steel drain grate along its path side (使用者 2026-12-05 街景：
 * 管理二館和走道中間是花圃、上面種樹). Replaces the hedge that stood here. Laid out in 管理二館's plan frame.
 */
const MB_FRAME = (() => {
  const a = (79 * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); // mb.json's angle (81° before 管院轉正 2°)
  return { x: -231.1 - (63.9 * c - 55.7 * s), z: -122.6 - (63.9 * s + 55.7 * c), rotY: -a };
})();
const MB_PLANTER = { x0: 52.6, x1: 63.6, y0: -1.4, y1: -0.05, h: 0.45, wall: 0.2, grate: 0.35 }; // front pulled back to the walkway's edge over the lowered way (使用者 2026-12-19 圖四：凸出來了)
const MB_PLANTER_TREES: readonly { x: number; s: number }[] = [
  { x: 53.8, s: 0.62 }, { x: 56.0, s: 0.7 }, { x: 58.3, s: 0.6 }, { x: 60.5, s: 0.68 }, { x: 62.6, s: 0.58 },
];
/**
 * 管理一館 east corner's side wall (plan x 80, y 0–11; 1F all solid): a low concrete planter along its foot with a few
 * small trees in it (使用者 2026-12-05 街景). Laid out in 管理一館's plan frame (local x = plan X, local z = plan Y).
 */
const MA_FRAME = { x: -84.027, z: -152.589, rotY: -(168.22 * Math.PI) / 180 }; // ma.json's transform (after 管院轉正 2°)
const PLANTER = { x0: 80.1, x1: 81.4, y0: 0.6, y1: 11.55, h: 0.55, wall: 0.14 }; // north end out to the flight's cheek wall (使用者 2026-12-19 圖三)
const PLANTER_TREES: readonly { y: number; s: number }[] = [{ y: 2.4, s: 0.55 }, { y: 5.4, s: 0.62 }, { y: 8.4, s: 0.5 }];
// The three campus trees and the globe lamp that stood here (north of the sky bridge) were removed: 使用者 2026-12-06 街景圈起來要拿掉。

export function createMgmtPathSteps(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, trees: { trunk: Material; canopy: Material }): { dispose(): void } {
  const g = new Group();
  g.name = 'mgmt-entrance-path';
  const concrete = tracker.material(new MeshStandardMaterial({ color: 0xb9b8b1, roughness: 0.9 }));
  const steel = tracker.material(new MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.5, metalness: 0.6 }));

  const colliders: RAPIER.Collider[] = [];

  // 中間那條灰方磚步道（兩側排水溝蓋＋緣石）使用者 2026-12-05 要拿掉：這裡只剩底下的地面鋪面。

  // --- 管理二館: the raised planter against its wall, with the drain grate along the path side. ---
  const mg = new Group();
  mg.name = 'mb-wall-planter';
  mg.position.set(MB_FRAME.x, 0, MB_FRAME.z);
  mg.rotation.y = MB_FRAME.rotY;
  const mulch = tracker.material(new MeshStandardMaterial({ color: 0x4a3326, roughness: 1 }));
  {
    const { x0, x1, y0, y1, h, wall } = MB_PLANTER;
    const mbox = (m: Material, ax: number, bx: number, ay: number, by: number, az: number, bz: number, shadow = true): void => {
      const mesh = new Mesh(tracker.geometry(new BoxGeometry(bx - ax, by - ay, bz - az).translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2)), m);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      mg.add(mesh);
    };
    mbox(concrete, x0, x1, 0, h, y0, y0 + wall); // the long kerb wall toward the path
    mbox(concrete, x0, x0 + wall, 0, h, y0, y1); // the two ends
    mbox(concrete, x1 - wall, x1, 0, h, y0, y1);
    mbox(mulch, x0 + wall, x1 - wall, 0, h - 0.12, y0 + wall, y1);
    // No drain grate along its foot any more: the way below was lowered to the court and it hung in the air (使用者 2026-12-19 圖五).
    mg.updateMatrixWorld(true);
    const c = new Vector3((x0 + x1) / 2, 0, (y0 + y1) / 2).applyMatrix4(mg.matrixWorld);
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), MB_FRAME.rotY);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid((x1 - x0) / 2, h / 2, (y1 - y0) / 2).setTranslation(c.x, h / 2, c.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  }
  // --- 管理二館 1F 飲水機：男廁門口前那塊走廊的西北角（plan x 55.7、y 5.8 牆角），面朝走廊（+y）。
  // 使用者 2026-12-06 平面圖：男廁 100-1 旁邊打叉的正方形。不鏽鋼機身、上面接水台、前面一塊深色面板和出水按鍵。 ---
  {
    const X0 = 55.78, X1 = 56.33, Y0 = 5.82, Y1 = 6.3, H = 1.15;
    const inox = tracker.material(new MeshStandardMaterial({ color: 0xc9ccce, roughness: 0.3, metalness: 0.8 }));
    const panel = tracker.material(new MeshStandardMaterial({ color: 0x2b3a4a, roughness: 0.4 }));
    const blue = tracker.material(new MeshStandardMaterial({ color: 0x2f7fd6, roughness: 0.4 }));
    const fbox = (m: Material, ax: number, bx: number, ay: number, by: number, az: number, bz: number): void => {
      const mesh = new Mesh(tracker.geometry(new BoxGeometry(bx - ax, by - ay, bz - az).translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2)), m);
      mesh.castShadow = mesh.receiveShadow = true;
      mg.add(mesh);
    };
    fbox(inox, X0, X1, 0, 0.85, Y0, Y1); // body
    fbox(inox, X0 - 0.02, X1 + 0.02, 0.85, 0.9, Y0, Y1 + 0.04); // drip tray / counter
    fbox(steel, X0 + 0.08, X1 - 0.08, 0.9, 0.92, Y0 + 0.12, Y1 - 0.04); // grate in the tray
    fbox(inox, X0, X1, 0.9, H, Y0, Y0 + 0.16); // back tower
    fbox(panel, X0 + 0.06, X1 - 0.06, 0.95, H - 0.04, Y0 + 0.16, Y0 + 0.17); // dark front panel
    fbox(steel, (X0 + X1) / 2 - 0.02, (X0 + X1) / 2 + 0.02, 1.0, 1.03, Y0 + 0.16, Y0 + 0.24); // spout
    fbox(blue, X0 + 0.07, X0 + 0.15, 0.45, 0.6, Y1, Y1 + 0.01); // push buttons on the front
    fbox(panel, X1 - 0.15, X1 - 0.07, 0.45, 0.6, Y1, Y1 + 0.01);
    mg.updateMatrixWorld(true);
    const c = new Vector3((X0 + X1) / 2, 0, (Y0 + Y1) / 2).applyMatrix4(mg.matrixWorld);
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), MB_FRAME.rotY);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid((X1 - X0) / 2, H / 2, (Y1 - Y0) / 2).setTranslation(c.x, H / 2, c.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  }
  // --- 管理二館 北側入口：門（plan y 7.3）的西邊、沿著空橋底下那條邊（plan x 48.7）往外一道矮石牆，跟管理一館
  // 東端騎樓那道一樣（使用者 2026-12-05 截圖畫框）。洗石子面＋淺色壓頂，靠中庭那端留空。 ---
  {
    const X0 = 48.7, X1 = 49.0, Y0 = 0.7, Y1 = 7.25, H = 0.9;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const cx = c.getContext('2d');
    if (cx) {
      cx.fillStyle = '#a9a7a0';
      cx.fillRect(0, 0, 128, 128);
      let sd = 9;
      const r = (): number => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 900; i++) {
        cx.fillStyle = ['#7f7d77', '#c9c6be', '#6b6964', '#d8d5cd'][i % 4]!;
        cx.globalAlpha = 0.25 + r() * 0.4;
        cx.fillRect(r() * 128, r() * 128, 1 + r() * 2, 1 + r() * 2);
      }
    }
    const tex = tracker.texture(new CanvasTexture(c));
    tex.colorSpace = SRGBColorSpace;
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.repeat.set((Y1 - Y0) / 1.2, H / 1.2);
    const stone = tracker.material(new MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    for (const [m, ay, by, grow] of [[stone, 0, H - 0.06, 0], [concrete, H - 0.06, H, 0.03]] as const) {
      const mesh = new Mesh(tracker.geometry(new BoxGeometry(X1 - X0 + 2 * grow, by - ay, Y1 - Y0 + 2 * grow).translate((X0 + X1) / 2, (ay + by) / 2, (Y0 + Y1) / 2)), m);
      mesh.castShadow = mesh.receiveShadow = true;
      mg.add(mesh);
    }
    mg.updateMatrixWorld(true);
    const w = new Vector3((X0 + X1) / 2, 0, (Y0 + Y1) / 2).applyMatrix4(mg.matrixWorld);
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), MB_FRAME.rotY);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid((X1 - X0) / 2, H / 2, (Y1 - Y0) / 2).setTranslation(w.x, H / 2, w.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  }
  // --- 管理二館 北側入口門前（石牆和樓梯塔之間、空橋底下）：草地換成灰色方磁磚（使用者 2026-12-05）。 ---
  {
    const X0 = 49.0, X1 = 52.3, Y0 = 0.7, Y1 = 7.3, T = 0.6; // tile size (m)
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const cx = c.getContext('2d');
    if (cx) {
      cx.fillStyle = '#8f9192';
      cx.fillRect(0, 0, 128, 128);
      cx.fillStyle = '#c3c5c4';
      cx.fillRect(3, 3, 122, 122);
      let sd = 21;
      const r = (): number => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 260; i++) {
        cx.fillStyle = i % 2 ? '#b4b6b5' : '#cfd1d0';
        cx.globalAlpha = 0.35;
        cx.fillRect(3 + r() * 120, 3 + r() * 120, 2, 2);
      }
    }
    const tex = tracker.texture(new CanvasTexture(c));
    tex.colorSpace = SRGBColorSpace;
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.repeat.set((X1 - X0) / T, (Y1 - Y0) / T);
    const tiles = new Mesh(tracker.geometry(new BoxGeometry(X1 - X0, 0.06, Y1 - Y0).translate((X0 + X1) / 2, 0.03, (Y0 + Y1) / 2)),
      tracker.material(new MeshStandardMaterial({ map: tex, roughness: 0.55 })));
    tiles.receiveShadow = true;
    tiles.renderOrder = 1; // sits a hair over the campus paving it replaces
    (tiles.material as MeshStandardMaterial).polygonOffset = true;
    (tiles.material as MeshStandardMaterial).polygonOffsetFactor = -2;
    mg.add(tiles);
    // 1F 東側出口（雙開門 plan x 59.5）外面那塊退縮在 2F 底下的地（plan x 59.5–63.9、y 5.5–10.6），同款磁磚：
    // 使用者 2026-12-06 平面圖說雙開門直接通到管院外面，原本女廁下半＋走廊盡頭改成室外。
    const E = { x0: 59.55, x1: 63.9, y0: 7.35, y1: 10.55 };
    const etex = tracker.texture(tex.clone());
    etex.repeat.set((E.x1 - E.x0) / T, (E.y1 - E.y0) / T);
    const eTiles = new Mesh(tracker.geometry(new BoxGeometry(E.x1 - E.x0, 0.06, E.y1 - E.y0).translate((E.x0 + E.x1) / 2, 0.03, (E.y0 + E.y1) / 2)),
      tracker.material(new MeshStandardMaterial({ map: etex, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 })));
    eTiles.receiveShadow = true;
    eTiles.renderOrder = 1;
    mg.add(eTiles);
    // Its ceiling: a concrete soffit under 2F, always drawn (the interior's own ceiling hides once you step outside).
    const soffit = new Mesh(tracker.geometry(new BoxGeometry(E.x1 - E.x0 + 0.1, 0.3, E.y1 - E.y0 + 0.1).translate((E.x0 + E.x1) / 2, 3.48, (E.y0 + E.y1) / 2)), concrete);
    soffit.receiveShadow = true;
    mg.add(soffit);
    // 北側入口門廊（plan x 48.7–52.3、y 5.5–7.3）原本頂上是 2F 走廊、補過一片底板；2F/3F 跟著退到 y 7.3 後（使用者 2026-12-07）上面只剩空橋，底板拿掉。
  }
  g.add(mg);

  // --- 管理一館 corner: the planter at the foot of its solid side wall (built in the plan frame). ---
  const pg = new Group();
  pg.name = 'ma-corner-planter';
  pg.position.set(MA_FRAME.x, 0, MA_FRAME.z);
  pg.rotation.y = MA_FRAME.rotY;
  const soil = tracker.material(new MeshStandardMaterial({ color: 0x3b2e22, roughness: 1 }));
  const { x0: qx0, x1: qx1, y0: qy0, y1: qy1, h: qh, wall: qw } = PLANTER;
  const pbox = (m: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void => {
    const mesh = new Mesh(tracker.geometry(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)), m);
    mesh.castShadow = mesh.receiveShadow = true;
    pg.add(mesh);
  };
  pbox(concrete, qx1 - qw, qx1, 0, qh, qy0, qy1); // outer rim, toward the walk
  pbox(concrete, qx0, qx1, 0, qh, qy0, qy0 + qw);
  pbox(concrete, qx0, qx1, 0, qh, qy1 - qw, qy1);
  pbox(soil, qx0, qx1 - qw, 0, qh - 0.1, qy0 + qw, qy1 - qw);
  pg.updateMatrixWorld(true);
  g.add(pg);
  const planterWorld = (x: number, y: number): Vector3 => new Vector3(x, 0, y).applyMatrix4(pg.matrixWorld);
  {
    const c = planterWorld((qx0 + qx1) / 2, (qy0 + qy1) / 2);
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), MA_FRAME.rotY);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid((qx1 - qx0) / 2, qh / 2, (qy1 - qy0) / 2).setTranslation(c.x, qh / 2, c.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  }


  // --- Trees: the campus tree, north of the sky bridge. ---
  const { trunk, canopy } = campusTreeGeometry();
  const allTrees: { x: number; z: number; s: number; y: number; yaw?: number; sz?: number }[] = [
    ...PLANTER_TREES.map((t) => { const w = planterWorld((qx0 + qx1 - qw) / 2, t.y); return { x: w.x, z: w.z, s: t.s, y: qh - 0.1 }; }),
    ...MB_PLANTER_TREES.map((t) => {
      // Toward the planter's front and the crowns squashed across it, so no leaves go into 管二's wall
      // (使用者 2026-12-19 圖三：樹葉卡進管二建築).
      const w = new Vector3(t.x, 0, MB_PLANTER.y0 + MB_PLANTER.wall + 0.18).applyMatrix4(mg.matrixWorld);
      return { x: w.x, z: w.z, s: t.s, y: MB_PLANTER.h - 0.12, yaw: MB_FRAME.rotY + (t.x % 2 < 1 ? 0 : Math.PI), sz: 0.5 };
    }),
  ];
  const trunks = new InstancedMesh(tracker.geometry(trunk), trees.trunk, allTrees.length);
  const canopies = new InstancedMesh(tracker.geometry(canopy), trees.canopy, allTrees.length);
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), tint = new Color();
  allTrees.forEach((t, i) => {
    const yaw = t.yaw ?? t.x * 1.3 + t.z, sz = t.sz ?? 1;
    m.compose(new Vector3(t.x, t.y, t.z), q.setFromAxisAngle(up, yaw), new Vector3(t.s, t.s, t.s * sz));
    trunks.setMatrixAt(i, m);
    canopies.setMatrixAt(i, m);
    canopies.setColorAt(i, tint.setRGB(0.2 + i * 0.03, 0.38 + i * 0.03, 0.12));
    const h = 1.6 * t.s;
    colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cylinder(h, 0.28 * t.s).setTranslation(t.x, t.y + h, t.z))));
  });
  for (const mesh of [trunks, canopies]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    g.add(mesh);
  }

  scene.add(g);
  mergeStatic(g, tracker);
  return {
    dispose() {
      scene.remove(g);
      for (const c of colliders) physics.removeCollider(c, false);
    },
  };
}

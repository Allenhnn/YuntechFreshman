import { BufferAttribute, BufferGeometry, CanvasTexture, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type Scene } from 'three';
import type { ResourceTracker } from '../core/resources';
import type { CampusData, Ring } from './campusTypes';

/**
 * 宿舍區步道換成宿服中心前那種鋪面（使用者 2026-12-02）：灰色連鎖磚，一格一格用深紅磚帶框起來。
 *
 * 使用者：每一格不管大小都要是正方形、邊界一律紅色、路口不能有框框斷掉。所以整區用同一套格網：
 * 沿著拉直的東西向紅磚路（32）的方向 a、往南的方向 c（約 11°，宿舍區每條路、E/F 施工圍籬都差不多這個斜角），
 * 格線在 `U_ANCHORS` / `V_ANCHORS` 之間平均分（每格約 4 m，差不到 3%），每一塊鋪面都是整格拼起來的，
 * 交叉的地方共用同一組格線，不會有兩套格網疊在一起。每格自己一圈紅邊（相鄰格之間就是一條完整紅帶，外緣也是紅的）。
 *
 * 鋪的地方：32（整條拉直）、80（C 東側路口以南到底）、142（B1／A1 之間）、116 的 A2 東邊那段、
 * E/F 施工圍籬南邊與東邊的新步道、觀雲閣正面一大片廣場，以及 B1、A1、D1 入口花圃前面那塊（到建築為止）。
 * 原本那幾條路面不畫了（campusFixes.ts `hideUnderPlaza`）。
 */

/** Grid origin: road 32's west vertex; a along the straightened road (to its east vertex), c across it (south). */
const O = [2.5, 362.8] as const;
const A = (() => { const dx = 245.5 - 2.5, dz = 315.5 - 362.8, l = Math.hypot(dx, dz); return [dx / l, dz / l] as const; })();
const C = [-A[1], A[0]] as const;
const world = (u: number, v: number): [number, number] => [O[0] + A[0] * u + C[0] * v, O[1] + A[1] * u + C[1] * v];

/**
 * Grid lines along a (u, metres from O): the edges of the north–south bands (80 at u 34.2–42.2, 142 at
 * 140.2–148.2, 116 at 243.1–251.1), 32's west end, and the dorm gates (使用者：各棟每個門口都有步道相連) —
 * the walls of the gates whose path runs along a (B A 門 58.0、B C 門 120.7、A C 門 169.3、A A 門 231.7、C／D 前門 14.2，
 * 都壓在門樓下 0.4 m 內), and the two columns through the south gates (B B 門 104.2–108.2、A B 門 181.9–185.9).
 * Cells fitted evenly in between (≈4 m, every one within 8% of square).
 */
const U_ANCHORS = [2.2, 14.2, 34.2, 42.2, 58.0, 104.2, 108.2, 120.7, 140.2, 148.2, 169.3, 181.9, 185.9, 231.7, 243.1, 251.1];
/**
 * Grid lines across (v, metres south of 32's centreline): the north ends at road 20's kerb (−71), 32's edges (±4),
 * 觀雲閣's north face (32), the E/F south path (80.65–84.65, 4.5 m outside the fence).
 */
const V_ANCHORS = [-71, -4, 4, 32, 80.65, 84.65];

function lines(anchors: readonly number[]): number[] {
  const out = [anchors[0]!];
  for (let i = 0; i + 1 < anchors.length; i++) {
    const a = anchors[i]!, b = anchors[i + 1]!, n = Math.max(1, Math.round((b - a) / 4));
    for (let k = 1; k <= n; k++) out.push(a + ((b - a) * k) / n);
  }
  return out;
}
const UL = lines(U_ANCHORS);
const VL = lines(V_ANCHORS);
/** Index of the grid line nearest to `x`. */
const nearest = (ls: readonly number[], x: number): number => ls.reduce((best, l, i) => (Math.abs(l - x) < Math.abs(ls[best]! - x) ? i : best), 0);

/** A block of cells: u0..u1 × v0..v1 (snapped to the nearest grid lines); `clip` drops cells wholly inside a building. */
interface Block { u: readonly [number, number]; v: readonly [number, number]; clip?: boolean }
const BLOCKS: readonly Block[] = [
  { u: [2.2, 243.1], v: [-4, 4] }, // 32
  { u: [243.1, 251.1], v: [-71, 4] }, // 116（含與 32 的路口）
  { u: [140.2, 148.2], v: [-71, -4] }, // 142
  { u: [34.2, 42.2], v: [-67, -4] }, // 80 北段（最北一排換成紅磚帶 RED_BAND）
  { u: [34.2, 42.2], v: [4, 84.65] }, // 80 南段，延伸到 E/F 南邊步道
  { u: [42.2, 127.9], v: [80.65, 84.65] }, // E/F 南邊步道
  { u: [123.9, 127.9], v: [4, 80.65] }, // E/F 東邊步道
  { u: [123.9, 171.9], v: [4, 32] }, // 觀雲閣正面廣場
  { u: [111.8, 140.2], v: [-24, -4], clip: true }, // 學生宿舍B1 入口花圃前
  { u: [148.2, 175.9], v: [-24, -4], clip: true }, // 學生宿舍A1 入口花圃前
  { u: [6.2, 34.2], v: [4, 28], clip: true }, // 學生宿舍D1 入口花圃前
  // 使用者 2026-12-02：80 接到學生宿舍C 前門（門在 u 14.6、v −37.2，剛好落在一格上），一格寬鋪到門口。
  { u: [14.2, 34.2], v: [-39.5, -35.5] },
  // 使用者 2026-12-02：宿服中心前那塊廣場跟 80 之間不要隔一條草皮——整塊用同一套格網鋪到建築（蓋過原本那塊廣場）。
  { u: [14.2, 34.2], v: [-23.7, -4], clip: true },
  // 使用者 2026-12-02：各棟每個門口都有步道接到路網（一格寬，對著門）。B、A 兩區的三道門都在格線上：
  { u: [42.2, 58.0], v: [-39.5, -35.5] }, // 學生宿舍B A 門 → 80
  { u: [120.7, 140.2], v: [-39.5, -35.5] }, // 學生宿舍B C 門 → 142
  { u: [104.2, 108.2], v: [-7.9, -4] }, // 學生宿舍B B 門 → 32
  { u: [148.2, 169.3], v: [-39.5, -35.5] }, // 學生宿舍A C 門 → 142
  { u: [231.7, 243.1], v: [-39.5, -35.5] }, // 學生宿舍A A 門 → 116
  { u: [181.9, 185.9], v: [-7.9, -4] }, // 學生宿舍A B 門 → 32
  { u: [14.2, 34.2], v: [40.1, 44.2] }, // 學生宿舍D 前門 → 80（門外那段原本的步道接過來）
];

function inRing(x: number, z: number, r: Ring): boolean {
  let hit = false;
  for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
    const xi = r[i * 2]!, zi = r[i * 2 + 1]!, xj = r[j * 2]!, zj = r[j * 2 + 1]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/** Every paved cell as [i, j] (u between UL[i]..UL[i+1], v between VL[j]..VL[j+1]), no duplicates. */
function cells(campus: CampusData): [number, number][] {
  const seen = new Set<string>(), out: [number, number][] = [];
  const rings = campus.buildings.map((b) => b.outer);
  for (const b of BLOCKS) {
    const i0 = nearest(UL, b.u[0]), i1 = nearest(UL, b.u[1]), j0 = nearest(VL, b.v[0]), j1 = nearest(VL, b.v[1]);
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
      const key = `${i},${j}`;
      if (seen.has(key)) continue;
      if (b.clip) {
        const corners = [world(UL[i]!, VL[j]!), world(UL[i + 1]!, VL[j]!), world(UL[i + 1]!, VL[j + 1]!), world(UL[i]!, VL[j + 1]!)];
        if (rings.some((r) => corners.every(([x, z]) => inRing(x, z, r)))) continue;
      }
      seen.add(key);
      out.push([i, j]);
    }
  }
  return out;
}

/**
 * 學生宿舍C 中庭（使用者 2026-12-03，照 C 區一樓平面圖＋比例尺，綠色＝草地，其餘預覽確認過）：同一款宿服鋪面，2 m 小格每 2×2 併成一大格（併不成就兩格併一格），
 * 順著 C 區建築的方向——原點在 C3 大門（dormCLobbyDoor），u 沿 C3 正面往東、v 往中庭（南），約 10°。平面圖跟遊戲裡建築的
 * 位置不完全一樣，所以寬度、深度照平面圖量，位置對齊遊戲裡的建築與前門、後門。各塊不重疊。
 */
const CD = [-15.4, 313.3] as const;
const CA = [0.9848, -0.1736] as const;
const CC = [0.1736, 0.9848] as const;
const cWorld = (u: number, v: number): [number, number] => [CD[0] + CA[0] * u + CC[0] * v, CD[1] + CA[1] * u + CC[1] * v];
/**
 * `n`：原本 2 m 小格的格數（沒給就每 2 m 一格）。使用者：範圍、比例照原本，每 2×2 四小格併成一大格；
 * 併不成四格的地方兩格併一格。`gu` / `gv`：沿 u／v 每一大格吃幾個小格（沒給就 2,2,…，剩一個放最後）。
 */
interface CBlock { u: readonly [number, number]; v: readonly [number, number]; n?: readonly [number, number]; gu?: readonly number[]; gv?: readonly number[] }
const C_COURT: readonly CBlock[] = [
  { u: [-31, 25], v: [13, 17] }, // 東西向步道：後門 → 前門（4 m）
  { u: [-31, -25], v: [17, 19] }, // 接後門：4×2 + 2×2，對齊主步道格線
  { u: [-9, 7], v: [1, 9] }, // C3 門前
  { u: [-4, 2], v: [9, 13], n: [3, 2], gu: [1, 1, 1] }, // 置中三格（左右各 2.5 小格），上下兩小格併成一格
  { u: [-17, -9], v: [17, 19] }, // C1 入口（平面圖兩塊草地中間），兩小格併一格
  { u: [-19, -7], v: [19, 29], gv: [1, 2, 2] }, // 最上面一排兩小格併一格，下面四小格併一格
  { u: [5, 9], v: [17, 29] }, // 側門通道
  { u: [9, 25], v: [17, 29] }, // 宿服中心入口前
  { u: [5, 9.6], v: [29, 43], n: [2, 6] }, // 側門通道下段，往右加寬 0.6 m（使用者），格子跟著放大保持正方形
];
/** Default grouping of `n` small cells: pairs, a lone one last. */
const pairs = (n: number): number[] => [...Array<number>(Math.floor(n / 2)).fill(2), ...(n % 2 ? [1] : [])];
/** Edges along one axis from small-cell groups. */
function edges(a: number, b: number, n: number, g: readonly number[]): number[] {
  const d = (b - a) / n, out = [a];
  let k = 0;
  for (const x of g) out.push(a + (k += x) * d);
  return out;
}
const C_RINGS_IDS = new Set(['學生宿舍C']);

/** Every C courtyard cell as its four corners (world), dropping cells wholly inside a 學生宿舍C wing. */
function cCourtCells(campus: CampusData): [number, number][][] {
  const rings = campus.buildings.filter((b) => C_RINGS_IDS.has(b.name ?? '')).map((b) => b.outer);
  const out: [number, number][][] = [];
  for (const b of C_COURT) {
    const nu = b.n?.[0] ?? Math.round((b.u[1] - b.u[0]) / 2), nv = b.n?.[1] ?? Math.round((b.v[1] - b.v[0]) / 2);
    const eu = edges(b.u[0], b.u[1], nu, b.gu ?? pairs(nu)), ev = edges(b.v[0], b.v[1], nv, b.gv ?? pairs(nv));
    for (let i = 0; i + 1 < eu.length; i++) for (let j = 0; j + 1 < ev.length; j++) {
      const u = eu[i]!, v = ev[j]!, u1 = eu[i + 1]!, v1 = ev[j + 1]!;
      const q = [cWorld(u, v), cWorld(u1, v), cWorld(u1, v1), cWorld(u, v1)];
      if (rings.some((r) => q.every(([x, z]) => inRing(x, z, r)))) continue;
      out.push(q);
    }
  }
  return out;
}

/**
 * C 往 G 那條路口的紅磚帶（使用者 2026-12-03 街景）：80 北段北端、靠路那一排，跟步道垂直（沿格網 a 方向）的一條紅磚，
 * 往兩邊延伸到兩座腳踏車棚前面。
 */
const RED_BAND = { u: [26.2, 50.2], v: [-72.3, -67.06] } as const; // 北緣往北 1.3 m 貼齊路口的柏油（蓋過人行道一點點）

/**
 * 通往學生宿舍G 正門的步道（使用者 2026-12-03 街景＋預覽）：從 G 正門台階前（dormG.ts ENT 的台階腳）沿 G 的軸向往東，
 * 接到 C 東側路口西側的紅磚人行道（dormCJunction.ts，尾端塞在突起的人行道底下）。寬 7 m（跟台階同寬），
 * 同一款宿服鋪面，3.5 m 正方格 2 × 6。
 */
const G_PATH = { o: [-2.2, 265.6] as const, a: [0.98558, -0.16929] as const, len: 21, half: 3.5, nu: 6, nv: 2 };
const gWorld = (a: number, b: number): [number, number] => {
  const n = [-G_PATH.a[1], G_PATH.a[0]];
  return [G_PATH.o[0] + G_PATH.a[0] * a + n[0]! * b, G_PATH.o[1] + G_PATH.a[1] * a + n[1]! * b];
};
function gPathCells(): [number, number][][] {
  const out: [number, number][][] = [];
  const da = G_PATH.len / G_PATH.nu, db = (2 * G_PATH.half) / G_PATH.nv;
  for (let i = 0; i < G_PATH.nu; i++) for (let j = 0; j < G_PATH.nv; j++) {
    const a = i * da, b = -G_PATH.half + j * db;
    out.push([gWorld(a, b), gWorld(a + da, b), gWorld(a + da, b + db), gWorld(a, b + db)]);
  }
  return out;
}

/** Keep the tree scatter off every block (1.5 m margin). */
export function dormPavingClearings(): Ring[] {
  return [
    ...BLOCKS.map((b) => {
      const u0 = b.u[0] - 1.5, u1 = b.u[1] + 1.5, v0 = b.v[0] - 1.5, v1 = b.v[1] + 1.5;
      return [...world(u0, v0), ...world(u1, v0), ...world(u1, v1), ...world(u0, v1)];
    }),
    [...world(RED_BAND.u[0] - 1.5, RED_BAND.v[0] - 1.5), ...world(RED_BAND.u[1] + 1.5, RED_BAND.v[0] - 1.5), ...world(RED_BAND.u[1] + 1.5, RED_BAND.v[1] + 1.5), ...world(RED_BAND.u[0] - 1.5, RED_BAND.v[1] + 1.5)],
    [...gWorld(-0.5, -G_PATH.half - 1.5), ...gWorld(G_PATH.len, -G_PATH.half - 1.5), ...gWorld(G_PATH.len, G_PATH.half + 1.5), ...gWorld(-0.5, G_PATH.half + 1.5)],
    ...C_COURT.map((b) => {
      const u0 = b.u[0] - 1.5, u1 = b.u[1] + 1.5, v0 = b.v[0] - 1.5, v1 = b.v[1] + 1.5;
      return [...cWorld(u0, v0), ...cWorld(u1, v0), ...cWorld(u1, v1), ...cWorld(u0, v1)];
    }),
  ];
}

/** One cell: grey interlocking pavers (0.2 × 0.1 m, running bond) framed by a dark red brick band on every side. */
function cellTexture(g: CanvasRenderingContext2D): void {
  const S = 256, m = S / 4; // px per metre
  const band = 0.35 * m; // half of the 0.7 m band between two cells
  let seed = 11;
  const r = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#5e5c58';
  g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 0.1 * m) {
    const row = Math.round(y / (0.1 * m));
    for (let x = (row % 2) * 0.1 * m - 0.2 * m; x < S; x += 0.2 * m) {
      const cx = x + 0.1 * m, cy = y + 0.05 * m;
      const inBand = cx < band || cx > S - band || cy < band || cy > S - band;
      const v = Math.floor(r() * 16);
      // 使用者 2026-12-02：紅色再暗一點，再灰一點（彩度降低）；2026-12-03 再更接近灰色。
      g.fillStyle = inBand ? `rgb(${104 + v},${84 + v / 2},${81 + v / 2})` : `rgb(${148 + v},${148 + v},${144 + v})`;
      g.fillRect(x + 1, y + 1, 0.2 * m - 2, 0.1 * m - 2);
    }
  }
}

/** 2 m × 2 m tile of red pavers (0.2 × 0.1 m) in a herringbone, thin grey joints. */
export function brickTexture(g: CanvasRenderingContext2D): void {
  const S = 256, m = S / 2; // px per metre
  let seed = 7;
  const r = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#8f8a84';
  g.fillRect(0, 0, S, S);
  const L = 0.2 * m, W = 0.1 * m;
  // Herringbone: pairs of bricks stepping diagonally; drawn over a margin so the tile wraps.
  for (let k = -12; k < 24; k++) {
    for (let j = -12; j < 24; j++) {
      const x = k * W + j * W, y = j * W - k * W;
      for (const [bx, by, bw, bh] of [[x, y, L, W], [x + L - W, y + W, W, L]] as const) {
        const v = Math.floor(r() * 22);
        g.fillStyle = `rgb(${168 + v},${86 + v / 2},${72 + v / 2})`;
        for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) g.fillRect(((bx % S) + S) % S + ox + 1, ((by % S) + S) % S + oy + 1, bw - 2, bh - 2);
      }
    }
  }
}

export function createDormPaving(scene: Scene, campus: CampusData, tracker: ResourceTracker): { dispose(): void } {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  if (g) cellTexture(g);
  const tex = tracker.texture(new CanvasTexture(c));
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  // Above the road / walkway ribbons (0.04 / 0.06) and the road markings (0.064, offset 5).
  const mat = tracker.material(new MeshStandardMaterial({ map: tex, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }));
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const [i, j] of cells(campus)) {
    const b = pos.length / 3;
    for (const [u, v, s, t] of [[UL[i]!, VL[j]!, 0, 1], [UL[i + 1]!, VL[j]!, 1, 1], [UL[i + 1]!, VL[j + 1]!, 1, 0], [UL[i]!, VL[j + 1]!, 0, 0]] as const) {
      const [x, z] = world(u, v);
      pos.push(x, 0.07, z);
      uv.push(s, t);
    }
    idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  for (const q of [...cCourtCells(campus), ...gPathCells()]) {
    const b = pos.length / 3;
    for (const [k, [x, z]] of q.entries()) {
      pos.push(x, 0.07, z);
      uv.push(k === 1 || k === 2 ? 1 : 0, k < 2 ? 1 : 0);
    }
    idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new Mesh(tracker.geometry(geo), mat);
  mesh.receiveShadow = true;
  mesh.name = '宿舍區宿服鋪面';
  scene.add(mesh);

  // 紅磚帶：紅磚人字形（街景），UV 以公尺計、每 2 m 重複一次。
  const bc = document.createElement('canvas');
  bc.width = bc.height = 256;
  const bg = bc.getContext('2d');
  if (bg) brickTexture(bg);
  const btex = tracker.texture(new CanvasTexture(bc));
  btex.colorSpace = SRGBColorSpace;
  btex.wrapS = btex.wrapT = RepeatWrapping;
  btex.anisotropy = 8;
  const bmat = tracker.material(new MeshStandardMaterial({ map: btex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }));
  const [u0, u1] = RED_BAND.u, [v0, v1] = RED_BAND.v;
  const bpos: number[] = [], buv: number[] = [];
  for (const [u, v] of [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as const) {
    const [x, z] = world(u, v);
    bpos.push(x, 0.07, z);
    buv.push(u / 2, -v / 2);
  }
  const bgeo = new BufferGeometry();
  bgeo.setAttribute('position', new BufferAttribute(new Float32Array(bpos), 3));
  bgeo.setAttribute('uv', new BufferAttribute(new Float32Array(buv), 2));
  bgeo.setIndex([0, 2, 1, 0, 3, 2]);
  bgeo.computeVertexNormals();
  const band = new Mesh(tracker.geometry(bgeo), bmat);
  band.receiveShadow = true;
  band.name = '宿舍區紅磚帶';
  scene.add(band);
  return {
    dispose(): void {
      scene.remove(mesh);
      scene.remove(band);
    },
  };
}

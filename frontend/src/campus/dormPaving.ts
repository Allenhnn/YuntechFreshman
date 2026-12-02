import { BufferAttribute, BufferGeometry, CanvasTexture, Mesh, MeshStandardMaterial, SRGBColorSpace, type Scene } from 'three';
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
  { u: [34.2, 42.2], v: [-71, -4] }, // 80 北段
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

/** Keep the tree scatter off every block (1.5 m margin). */
export function dormPavingClearings(): Ring[] {
  return BLOCKS.map((b) => {
    const u0 = b.u[0] - 1.5, u1 = b.u[1] + 1.5, v0 = b.v[0] - 1.5, v1 = b.v[1] + 1.5;
    return [...world(u0, v0), ...world(u1, v0), ...world(u1, v1), ...world(u0, v1)];
  });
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
      // 使用者 2026-12-02：紅色再暗一點，再灰一點（彩度降低）。
      g.fillStyle = inBand ? `rgb(${106 + v},${68 + v / 2},${64 + v / 2})` : `rgb(${148 + v},${148 + v},${144 + v})`;
      g.fillRect(x + 1, y + 1, 0.2 * m - 2, 0.1 * m - 2);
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
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new Mesh(tracker.geometry(geo), mat);
  mesh.receiveShadow = true;
  mesh.name = '宿舍區宿服鋪面';
  scene.add(mesh);
  return {
    dispose(): void {
      scene.remove(mesh);
    },
  };
}

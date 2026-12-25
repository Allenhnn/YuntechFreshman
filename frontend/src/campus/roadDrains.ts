import { BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3, type Scene } from 'three';
import type { ResourceTracker } from '../core/resources';
import type { CampusData, CampusRoad, Ring } from './campusTypes';
import { isLongtanMain } from './longtanConst';

/**
 * 校園馬路的排水（使用者 2026-12-16：整個校園的馬路都照橋邊那段街景）：柏油兩側一條水泥側溝（每 2 m 一道接縫），溝上隔一段一塊鑄鐵格柵、
 * 偶爾一塊大的鍍鋅鋼格柵；外側一條緣石，石面上隔幾公尺一個洩水孔；路面上零星的人孔蓋。路口、路口喇叭口和橋面留空（橋與 C 東側路口自己有）。
 */
export const GUTTER_W = 0.5;

/** Flat materials for the drainage, pulled forward of the asphalt (`lift`: how far; the covers one step more). */
export function drainMaterials(tracker: ResourceTracker, lift: number): Record<'gutter' | 'iron' | 'galvanised' | 'cover' | 'kerb' | 'yellow' | 'hole', MeshStandardMaterial> {
  const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (g) draw(g);
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const decal = (layer: number, extra: ConstructorParameters<typeof MeshStandardMaterial>[0]): MeshStandardMaterial =>
    tracker.material(new MeshStandardMaterial({ roughness: 0.85, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -(lift + layer), polygonOffsetUnits: -2 * (lift + layer), ...extra }));
  const concrete = paint(64, 256, (g) => {
    g.fillStyle = '#a7a297'; g.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 700; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.12)' : 'rgba(50,46,40,0.14)'; g.fillRect((i * 37) % 64, (i * 91) % 256, 2, 3); }
    g.fillStyle = 'rgba(60,56,50,0.45)'; g.fillRect(0, 0, 6, 256); // dirt against the kerb
    g.fillStyle = 'rgba(50,46,42,0.7)'; g.fillRect(0, 0, 64, 3); // joint every 2 m
  });
  concrete.wrapT = RepeatWrapping;
  concrete.repeat.set(1, 0.5);
  return {
    gutter: decal(0, { map: concrete }),
    yellow: decal(1, { color: 0xe8c22e, roughness: 0.7 }),
    kerb: tracker.material(new MeshStandardMaterial({ color: 0xbdb8ad, roughness: 0.9, side: DoubleSide })),
    hole: decal(1, { color: 0x1c1b19, roughness: 1 }),
    iron: decal(1, { roughness: 0.6, metalness: 0.35, map: paint(128, 64, (g) => {
      g.fillStyle = '#4b3f39'; g.fillRect(0, 0, 128, 64);
      g.fillStyle = '#15120f'; for (let x = 10; x < 118; x += 12) { g.fillRect(x, 7, 6, 22); g.fillRect(x, 35, 6, 22); }
      g.strokeStyle = '#6d5f57'; g.lineWidth = 4; g.strokeRect(2, 2, 124, 60);
    }) }),
    galvanised: decal(1, { roughness: 0.5, metalness: 0.4, map: paint(256, 96, (g) => {
      g.fillStyle = '#23272a'; g.fillRect(0, 0, 256, 96);
      g.fillStyle = '#aeb6ba'; for (let x = 6; x < 250; x += 8) g.fillRect(x, 4, 4, 88);
      g.fillStyle = '#c6cdd0'; for (const y of [2, 24, 46, 68, 88]) g.fillRect(0, y, 256, 5);
      g.strokeStyle = '#8d969a'; g.lineWidth = 6; g.strokeRect(3, 3, 250, 90);
    }) }),
    cover: decal(1, { roughness: 0.6, metalness: 0.3, map: paint(128, 128, (g) => {
      g.fillStyle = '#8f8f8b'; g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#a9a9a4'; for (let y = 8; y < 124; y += 12) for (let x = 8 + ((y / 12) % 2 | 0) * 6; x < 124; x += 12) g.fillRect(x, y, 7, 5);
      g.strokeStyle = '#5c5c59'; g.lineWidth = 7; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.stroke();
      g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 44, 0, 7); g.stroke();
    }) }),
  };
}

const Y = 0.052, KERB_H = 0.12, KERB_W = 0.15, CELL = 200;
/** Along each gutter (m): first one and spacing. */
const GRATES = [5, 12], BIG = [20, 48], HOLES = [2, 6], MANHOLES = [24, 58];

type Pt = readonly [number, number];
const inRing = (x: number, z: number, r: Ring): boolean => {
  let hit = false;
  for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
    const xi = r[i * 2]!, zi = r[i * 2 + 1]!, xj = r[j * 2]!, zj = r[j * 2 + 1]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};
/** How far (x, z) is off the road's centre line, only where it lies beside a segment (not past the road's ends); and that segment's direction. */
function beside(x: number, z: number, p: readonly number[]): { d: number; ux: number; uz: number } {
  let best = { d: Infinity, ux: 1, uz: 0 };
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i]!, az = p[i + 1]!, dx = p[i + 2]! - ax, dz = p[i + 3]! - az, l = Math.hypot(dx, dz);
    if (l < 0.01) continue;
    const t = ((x - ax) * dx + (z - az) * dz) / (l * l);
    if ((t < 0 && i === 0) || (t > 1 && i + 5 >= p.length)) continue;
    const k = Math.max(0, Math.min(1, t)), d = Math.hypot(ax + dx * k - x, az + dz * k - z);
    if (d < best.d) best = { d, ux: dx / l, uz: dz / l };
  }
  return best;
}
/** The polyline moved `off` metres to the side, corners mitred. */
function shifted(p: readonly number[], off: number): Pt[] {
  const n = p.length / 2, out: Pt[] = [];
  const normal = (i: number): Pt => { const dx = p[i * 2 + 2]! - p[i * 2]!, dz = p[i * 2 + 3]! - p[i * 2 + 1]!, l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; };
  for (let i = 0; i < n; i++) {
    const a = normal(Math.max(0, i - 1)), b = normal(Math.min(n - 2, i));
    const k = off / Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]);
    out.push([p[i * 2]! + (a[0] + b[0]) * k, p[i * 2 + 1]! + (a[1] + b[1]) * k]);
  }
  return out;
}

/** `keepOff`: rings whose ground is laid by hand (bridges, the 宿舍C junction): nothing there. */
export function createRoadDrains(scene: Scene, campus: CampusData, tracker: ResourceTracker, keepOff: readonly Ring[]): { dispose(): void } {
  const M = drainMaterials(tracker, 4);
  const roads = campus.roads.filter((r) => r.kind !== 'walkway');
  const paths = campus.roads.filter((r) => r.kind === 'walkway' && !r.sidewalk && (!r.hidden || r.crossing));
  const bounds = new Map<CampusRoad, [number, number, number, number]>();
  for (const r of [...roads, ...paths]) {
    const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < r.points.length; i += 2) { b[0] = Math.min(b[0], r.points[i]!); b[1] = Math.min(b[1], r.points[i + 1]!); b[2] = Math.max(b[2], r.points[i]!); b[3] = Math.max(b[3], r.points[i + 1]!); }
    bounds.set(r, b);
  }
  const near = (x: number, z: number, r: CampusRoad, pad: number): boolean => { const b = bounds.get(r)!; return x > b[0] - pad && x < b[2] + pad && z > b[1] - pad && z < b[3] + pad; };
  const open = (x: number, z: number, self: CampusRoad, pad: number): boolean =>
    inRing(x, z, campus.boundary) && !keepOff.some((k) => inRing(x, z, k))
    && roads.every((o) => o === self || !near(x, z, o, o.width) || beside(x, z, o.points).d > o.width / 2 + pad);
  const crossed = (x: number, z: number, ux: number, uz: number): boolean => paths.some((w) => {
    if (!near(x, z, w, w.width)) return false;
    const b = beside(x, z, w.points);
    return b.d < w.width / 2 + 0.1 && Math.abs(b.ux * ux + b.uz * uz) < 0.85;
  });

  /** Quads per material and map cell. */
  const cells = new Map<string, { mat: MeshStandardMaterial; pos: number[]; uv: number[]; nor: number[] }>();
  const quad = (mat: MeshStandardMaterial, a: Pt, b: Pt, c: Pt, d: Pt, ya: number, yd: number, v0: number, v1: number, nor: readonly [number, number, number]): void => { // a→b along the road, d / c beside them
    const key = `${mat.uuid}:${Math.floor(a[0] / CELL)},${Math.floor(a[1] / CELL)}`;
    let g = cells.get(key);
    if (!g) cells.set(key, (g = { mat, pos: [], uv: [], nor: [] }));
    const V: [Pt, number, number, number][] = [[a, ya, 0, v0], [b, ya, 0, v1], [c, yd, 1, v1], [a, ya, 0, v0], [c, yd, 1, v1], [d, yd, 1, v0]];
    for (const [p, y, u, v] of V) { g.pos.push(p[0], y, p[1]); g.uv.push(u, v); g.nor.push(...nor); }
  };
  const laid: Record<'iron' | 'galvanised' | 'cover' | 'hole', Matrix4[]> = { iron: [], galvanised: [], cover: [], hole: [] };
  const up = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
  const lay = (kind: keyof typeof laid, x: number, y: number, z: number, yaw: number): void => {
    laid[kind].push(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(up, yaw), one));
  };
  const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  for (const r of roads) {
    if (r.hidden || r.paved || r.width < 5) continue;
    const half = r.width / 2, raised = isLongtanMain(r);
    for (const side of [-1, 1]) {
      const at = (off: number): Pt[] => shifted(r.points, side * off);
      const kerb = at(half), inner = at(half - GUTTER_W), mid = at(half - GUTTER_W / 2), back = at(half + KERB_W), l0 = at(half - GUTTER_W - 0.12);
      let run = 0;
      for (let i = 0; i + 1 < kerb.length; i++) {
        const a = mid[i]!, b = mid[i + 1]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.05) continue;
        const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, yaw = Math.atan2(-uz, ux), out: Pt = [-uz * side, ux * side];
        const steps = Math.max(1, Math.round(len / 0.5));
        const ok = Array.from({ length: steps }, (_, k) => { const [x, z] = lerp(a, b, (k + 0.5) / steps); return open(x, z, r, 0.02); });
        const bare = Array.from({ length: steps }, (_, k) => { const [x, z] = lerp(kerb[i]!, kerb[i + 1]!, (k + 0.5) / steps); return raised || crossed(x, z, ux, uz); });
        const spans = (good: (k: number) => boolean, draw: (t0: number, t1: number) => void): void => {
          for (let k = 0; k < steps; k++) {
            if (!good(k)) continue;
            let e = k;
            while (e + 1 < steps && good(e + 1)) e++;
            draw(k / steps, (e + 1) / steps);
            k = e;
          }
        };
        spans((k) => ok[k]!, (t0, t1) => {
          const v0 = run + len * t0, v1 = run + len * t1;
          quad(M.gutter, lerp(kerb[i]!, kerb[i + 1]!, t0), lerp(kerb[i]!, kerb[i + 1]!, t1), lerp(inner[i]!, inner[i + 1]!, t1), lerp(inner[i]!, inner[i + 1]!, t0), Y, Y, v0, v1, [0, 1, 0]);
          // 橋那條路沒有標線（plain），橋頭到路口這段照街景補黃線。
          if (r.plain && r.kerb === 'yellow') quad(M.yellow, lerp(inner[i]!, inner[i + 1]!, t0), lerp(inner[i]!, inner[i + 1]!, t1), lerp(l0[i]!, l0[i + 1]!, t1), lerp(l0[i]!, l0[i + 1]!, t0), Y + 0.004, Y + 0.004, v0, v1, [0, 1, 0]);
        });
        spans((k) => ok[k]! && !bare[k]!, (t0, t1) => {
          const p0 = lerp(kerb[i]!, kerb[i + 1]!, t0), p1 = lerp(kerb[i]!, kerb[i + 1]!, t1), q0 = lerp(back[i]!, back[i + 1]!, t0), q1 = lerp(back[i]!, back[i + 1]!, t1);
          quad(M.kerb, p0, p1, p1, p0, 0, KERB_H, 0, 1, [-out[0], 0, -out[1]]);
          quad(M.kerb, p0, p1, q1, q0, KERB_H, KERB_H, 0, 1, [0, 1, 0]);
          quad(M.kerb, q0, q1, q1, q0, 0, KERB_H, 0, 1, [out[0], 0, out[1]]);
        });
        const every = ([first, gap]: readonly number[], put: (x: number, z: number, k: number) => void): void => {
          for (let s = first! + Math.max(0, Math.ceil((run - first!) / gap!)) * gap!; s < run + len; s += gap!) {
            const t = (s - run) / len, k = Math.min(steps - 1, Math.floor(t * steps));
            if (!ok[k] || !ok[Math.max(0, k - 2)] || !ok[Math.min(steps - 1, k + 2)]) continue;
            put(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, k);
          }
        };
        every(GRATES, (x, z) => lay('iron', x, Y + 0.004, z, yaw));
        every(BIG, (x, z) => lay('galvanised', x, Y + 0.004, z, yaw));
        every(HOLES, (x, z, k) => { if (raised || !bare[k]) lay('hole', x + out[0] * (GUTTER_W / 2 - 0.012), 0.085, z + out[1] * (GUTTER_W / 2 - 0.012), yaw); });
        run += len;
      }
    }
    // Manholes in the carriageway, left and right of the middle in turn.
    let run = 0, n = 0;
    const p = r.points;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2]! - p[i]!, dz = p[i + 3]! - p[i + 1]!, len = Math.hypot(dx, dz);
      for (let s = MANHOLES[0]! + Math.max(0, Math.ceil((run - MANHOLES[0]!) / MANHOLES[1]!)) * MANHOLES[1]!; s < run + len; s += MANHOLES[1]!) {
        const t = (s - run) / len, o = (n++ % 2 ? 1 : -1) * half * 0.42;
        const x = p[i]! + dx * t - (dz / len) * o, z = p[i + 1]! + dz * t + (dx / len) * o;
        if (!r.median && open(x, z, r, 3)) lay('cover', x, Y + 0.002, z, s);
      }
      run += len;
    }
  }

  const meshes: Mesh[] = [];
  const show = (m: Mesh): void => { m.receiveShadow = true; m.name = '馬路側溝'; scene.add(m); meshes.push(m); };
  for (const c of cells.values()) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(c.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(c.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(c.uv), 2));
    show(new Mesh(tracker.geometry(g), c.mat));
  }
  const shapes = {
    iron: new PlaneGeometry(0.8, 0.36).rotateX(-Math.PI / 2), galvanised: new PlaneGeometry(1.5, 0.46).rotateX(-Math.PI / 2),
    cover: new CircleGeometry(0.38, 24).rotateX(-Math.PI / 2), hole: new PlaneGeometry(0.4, 0.055),
  };
  for (const k of ['iron', 'galvanised', 'cover', 'hole'] as const) {
    const list = laid[k];
    if (!list.length) continue;
    const im = new InstancedMesh(tracker.geometry(shapes[k]), M[k], list.length);
    list.forEach((t, i) => im.setMatrixAt(i, t));
    im.computeBoundingSphere();
    show(im);
  }
  return { dispose() { for (const m of meshes) m.removeFromParent(); } };
}

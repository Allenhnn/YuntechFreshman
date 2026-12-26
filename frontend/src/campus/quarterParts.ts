import { BoxGeometry, CylinderGeometry, OctahedronGeometry, TorusGeometry, type MeshStandardMaterial } from 'three';
import { rnd } from './groundMesh';
import type { Opening, StoneKit } from './stoneKit';

type Site = ReturnType<StoneKit['site']>;

/** 人科兩館、技職大樓（humanitiesQuarter.ts）和設計一、二、三館（designQuarter.ts）共用的零件：花崗石牆、磁磚、招牌字、窗、玻璃門、台階、坡道、腳踏車架、冷氣、灌木。 */
export function quarterParts(kit: StoneKit) {
  const { M, std, canvas, T } = kit;
  const font = "'PingFang TC','Noto Sans TC','Microsoft JhengHei',sans-serif";
  const white = std(0xe6e7e4, { roughness: 0.6 }), concrete = std(0xaba89f);
  /** Flamed granite in tall and thin courses with dark open joints; 4.8 m per image. */
  const granite = (ground: string, dark: number, joint: string): MeshStandardMaterial => std(0xffffff, { map: canvas(512, 512, (g) => {
    g.fillStyle = ground; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 16000; i++) { const k = rnd(i); g.fillStyle = k > 0.5 ? `rgba(240,240,236,${k * 0.2})` : `rgba(50,52,54,${dark - k * dark})`; g.fillRect(rnd(i + 20000) * 512, rnd(i + 40000) * 512, 2, 2); }
    g.fillStyle = joint;
    let y = 0;
    [118, 46, 122, 100, 40, 86].forEach((h, r) => {
      g.fillRect(0, y, 512, 2.5);
      const n = h < 50 ? 3 : 4;
      for (let i = 0; i < n; i++) g.fillRect(((i + (r % 2 ? 0.5 : 0.12) + rnd(r * 9 + i) * 0.16) / n) * 512, y, 2.5, h);
      y += h;
    });
  }, [1 / 4.8, 1 / 4.8]) });
  const over = { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 };
  /** Courtyard floor laid square to the building: 30 cm ceramic tiles, a darker border course every eighth. */
  const tiles = (w: number, d: number, a: string, c: string): MeshStandardMaterial => std(0xffffff, { roughness: 0.55, ...over, map: canvas(512, 512, (g) => {
    g.fillStyle = '#8d897f'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 64; i++) {
      const x = i % 8, y = i >> 3;
      g.globalAlpha = 1; g.fillStyle = x === 0 || y === 0 ? c : a; g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
      g.globalAlpha = 0.13 * rnd(i + 2); g.fillStyle = i % 2 ? '#ffffff' : '#4c463c'; g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
    }
    g.globalAlpha = 1;
  }, [w / 2.4, d / 2.4]) });
  const speckled = (ground: string, dots: string): MeshStandardMaterial => std(0xffffff, { roughness: 1, ...over, map: canvas(256, 256, (g) => {
    g.fillStyle = ground; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5000; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.08)' : dots; g.fillRect(rnd(i) * 256, rnd(i + 7000) * 256, 2, 2); }
  }) });
  const words = (w: number, h: number, lines: readonly (readonly [text: string, size: number, y: number])[], ink: string, ground?: string): MeshStandardMaterial => std(0xffffff, {
    transparent: !ground, alphaTest: ground ? 0 : 0.35, roughness: 0.6,
    map: canvas(1024, Math.round((1024 * h) / w), (g) => {
      const H = (1024 * h) / w;
      if (ground) { g.fillStyle = ground; g.fillRect(0, 0, 1024, H); }
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const [text, size, y] of lines) { g.font = `700 ${Math.round(size * H)}px ${font}`; g.fillText(text, 512, y * H, 980); }
    }),
  });
  const pane = (w: number, y0: number, y1: number, rails = 1) => (s: number): Opening => ({ s, w, y0, y1, rails, fill: [[y0, y1, 'glass']] });
  const lattice = (w: number, y0: number, y1: number, what: 'lattice' | 'block' | 'tile' | 'louvre' = 'lattice') => (s: number): Opening => ({ s, w, y0, y1, fill: [[y0, y1, what]] });
  const each = (list: readonly number[], ...make: ((s: number) => Opening)[]): Opening[] => list.flatMap((s) => make.map((m) => m(s)));
  /** Air-conditioners hung under the windows of a wall facing north or south (v: the wall line). */
  const hung = (b: Site, us: readonly number[], v: number, out: 1 | -1, seed: number, ys: readonly number[] = [0.95, 4.6]): void => {
    for (const u of us) for (const y of ys) {
      const k = rnd(u * 5 + y * 11 + seed);
      if (k < 0.35) continue;
      const c = u + (k - 0.68) * 2.6, a = v + out * T;
      b.box(c - 0.45, Math.min(a - out * 0.1, a + out * 0.38), c + 0.45, Math.max(a - out * 0.1, a + out * 0.38), y, y + 0.68, white);
      b.add(new CylinderGeometry(0.25, 0.25, 0.02, 16).rotateX(Math.PI / 2), M.dark, c - 0.1, y + 0.34, a + out * 0.385, 0, false);
    }
  };
  /** Glazed double doors at u facing `out` (−1 west, 1 east): posts, a transom rail and pull handles over the glass. */
  const doors = (b: Site, u: number, v0: number, v1: number, y0: number, y1: number, out: 1 | -1 = -1, mat = M.steel): void => {
    const bar = (a: number, c: number, va: number, vb: number, ya: number, yb: number, m = mat): void => b.box(Math.min(u + out * a, u + out * c), va, Math.max(u + out * a, u + out * c), vb, ya, yb, m);
    for (let k = 0; k <= 4; k++) { const v = v0 + ((v1 - v0) * k) / 4; bar(0, 0.1, v - 0.05, v + 0.05, y0, y1); }
    for (const y of [y0, y0 + 2.2, y1 - 0.09]) bar(0, 0.1, v0, v1, y, y + 0.09);
    for (const k of [-0.18, 0.18]) bar(0.12, 0.17, (v0 + v1) / 2 + k - 0.02, (v0 + v1) / 2 + k + 0.02, y0 + 0.75, y0 + 1.35, M.steel);
  };
  /** Steps going down from `height` toward +u, their upper edge at u. */
  const stepsEast = (b: Site, u: number, v0: number, v1: number, height: number, n: number, mat: MeshStandardMaterial): void => {
    for (let i = 1; i < n; i++) b.box(u, v0, u + i * 0.36, v1, 0, height * (1 - i / n), mat, true);
  };
  /** Ramp along v between two heights, a rail on both sides. */
  const rampV = (b: Site, u0: number, u1: number, va: number, vb: number, ya: number, yb: number): void => {
    const L = Math.abs(vb - va), n = Math.ceil(L / 0.45), lo = Math.min(va, vb);
    b.add(new BoxGeometry(u1 - u0, 0.12, Math.hypot(L, yb - ya)).rotateX(-Math.atan2(yb - ya, vb - va) * 1).translate(0, -0.06, 0), concrete, (u0 + u1) / 2, (ya + yb) / 2, (va + vb) / 2);
    for (let i = 0; i < n; i++) {
      const v = va + ((vb - va) * (i + 0.5)) / n, y = ya + ((yb - ya) * (i + 0.5)) / n;
      b.solid((u0 + u1) / 2, v, u1 - u0, y, L / n);
      b.box(u0, lo + (L * i) / n, u0 + 0.12, lo + (L * (i + 1)) / n, 0, (vb > va ? y : ya + ((yb - ya) * (n - i - 0.5)) / n) + 0.1, concrete);
      b.box(u1 - 0.12, lo + (L * i) / n, u1, lo + (L * (i + 1)) / n, 0, (vb > va ? y : ya + ((yb - ya) * (n - i - 0.5)) / n) + 0.1, concrete);
    }
    for (const u of [u0 + 0.06, u1 - 0.06]) for (let i = 0; i < 4; i++) b.railing([[u, va + ((vb - va) * i) / 4], [u, va + ((vb - va) * (i + 1)) / 4]], ya + ((yb - ya) * (i + 0.5)) / 4 + 0.05);
  };
  /** Bicycle rack: a line of steel hoops on two rails. */
  const rack = (b: Site, u0: number, u1: number, v: number): void => {
    for (const k of [-0.2, 0.2]) b.box(u0, v + k - 0.025, u1, v + k + 0.025, 0.06, 0.11, white);
    for (let u = u0 + 0.3; u < u1; u += 0.6) b.add(new TorusGeometry(0.24, 0.022, 5, 8, Math.PI), white, u, 0.1, v, 0.5, false);
  };
  const shrubs = (b: Site, u0: number, v0: number, u1: number, v1: number, n: number, y: number, s: number): void => {
    for (let i = 0; i < n; i++) b.add(new OctahedronGeometry(s * (0.7 + rnd(i + u0) * 0.6), 1).scale(1, 0.9, 1), i % 4 ? M.hedge : M.frond, u0 + rnd(i * 3 + v0) * (u1 - u0), y, v0 + rnd(i * 5 + u1) * (v1 - v0), i, false);
  };
  return { granite, over, tiles, speckled, words, pane, lattice, each, hung, doors, stepsEast, rampV, rack, shrubs, white, concrete };
}

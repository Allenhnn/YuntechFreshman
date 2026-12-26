import {
  BoxGeometry, CanvasTexture, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, OctahedronGeometry, Path,
  RepeatWrapping, SRGBColorSpace, Shape, type BufferGeometry, type Material, type MeshStandardMaterialParameters, type Scene,
} from 'three';
import { mergeStatic } from '../core/staticMerge';
import type { ResourceTracker } from '../core/resources';
import { RAPIER } from '../physics/physics';
import type { Ring } from './campusTypes';
import { grain, rnd, slabPaint, type P } from './groundMesh';

/**
 * 灰色斬石子牆那一帶共用的積木（行政大樓、資訊中心、國際會議廳、圖書館、雲泰表演廳）：深凹窗的石材外皮、側棟、方柱迴廊、門樓、
 * 屋頂太陽能板與空調、樹籬、扶手，和同一組材質。每棟在自己的座標裡擺：u 沿正面（大致往東）、v 往南，單位 m。
 */
export interface Frame { o: P; c: number; s: number }
export const world = (f: Frame, u: number, v: number): P => [f.o[0] + u * f.c + v * f.s, f.o[1] - u * f.s + v * f.c];
export const ringOf = (f: Frame, pts: readonly P[]): Ring => pts.flatMap(([u, v]) => world(f, u, v).map((q) => Math.round(q * 100) / 100));
/** Lower wings: u0, v0, u1, v1, height. */
export type Wing = readonly [number, number, number, number, number];
export const wingRing = (f: Frame, [u0, v0, u1, v1]: Wing): Ring => ringOf(f, [[u0, v1], [u0, v0], [u1, v0], [u1, v1]]);
export const ARCADE_H = 4.9;

const COLOUR = {
  stone: 0xffffff, coping: 0x85867f, plinth: 0x8f908b, roof: 0x8f8d85, soffit: 0xb7b3a6, frame: 0x24282b, glass: 0x35444c,
  tile: 0xffffff, steel: 0xc3c8ca, hedge: 0x6f9636, ixora: 0xdf5a22, dark: 0x1d1f20, white: 0xe9e8e2, orange: 0xd8451f, solar: 0x27324a,
};

/** One hole in a stone skin, `s` metres from the wall's start (centre); what stands in it, bottom to top. */
export interface Opening { s: number; w: number; y0: number; y1: number; fill: readonly (readonly [y0: number, y1: number, what: 'glass' | 'tile' | 'lattice' | 'louvre' | 'grille' | 'shutter' | 'spandrel' | 'block'])[]; door?: number; /** Glazing bars across, this many per pane. */ rails?: number }
export const span = (from: number, to: number, pitch: number, make: (s: number) => Opening | Opening[]): Opening[] => {
  const n = Math.max(1, Math.round((to - from) / pitch)), d = (to - from) / n;
  return Array.from({ length: n }, (_, i) => make(from + (i + 0.5) * d)).flat();
};
/** Another wall and coping material than the grey stone; `base`: the wall starts at that height (an upper block). */
export interface SkinOptions { mat?: MeshStandardMaterial; cap?: MeshStandardMaterial; base?: number }

export type StoneKit = ReturnType<typeof createStoneKit>;

export function createStoneKit(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker) {
  const colliders: RAPIER.Collider[] = [];
  const roots: Group[] = [];
  const T = 0.46; // depth of the stone skin
  const PANE = 0.15; // panes stand this far out of the wall: the generated interiors' partitions end just outside it

  const std = (color: number, o: MeshStandardMaterialParameters = {}): MeshStandardMaterial => tracker.material(new MeshStandardMaterial({ color, roughness: 0.88, ...o }));
  const canvas = (w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, repeat?: P): CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (g) paint(g);
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = t.wrapT = RepeatWrapping;
    if (repeat) t.repeat.set(repeat[0], repeat[1]);
    return t;
  };
  // Bush-hammered stone with the panel joints: 3.6 × 3.6 m per image (uv are metres).
  const stoneTex = canvas(512, 512, (g) => {
    g.fillStyle = '#a2a39d'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 15000; i++) { const k = rnd(i); g.fillStyle = k > 0.5 ? `rgba(232,232,226,${k * 0.2})` : `rgba(48,50,48,${0.22 - k * 0.3})`; g.fillRect(rnd(i + 20000) * 512, rnd(i + 40000) * 512, 2, 2 + k * 2); }
    for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(55,58,55,0.035)'; g.fillRect(rnd(i + 7) * 500, 0, 6 + rnd(i) * 26, 512); } // rain streaks
    g.fillStyle = 'rgba(52,54,52,0.6)';
    g.fillRect(0, 0, 3, 512); g.fillRect(256, 0, 2, 512); g.fillRect(0, 0, 512, 3);
  }, [1 / 3.6, 1 / 3.6]);
  const tileTex = canvas(128, 128, (g) => {
    g.fillStyle = '#6f6f76'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 64; i++) { const v = 128 + Math.round(rnd(i) * 20); g.fillStyle = `rgb(${v},${v - 1},${v + 8})`; g.fillRect((i % 8) * 16 + 1, (i >> 3) * 16 + 1, 14, 14); }
  }, [1, 1]);
  const latticeTex = canvas(128, 128, (g) => {
    g.fillStyle = '#b3b2aa'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#26292a';
    for (let i = 0; i < 25; i++) g.fillRect((i % 5) * 25.6 + 5, Math.floor(i / 5) * 25.6 + 5, 15, 15);
  });
  const grilleTex = canvas(64, 128, (g) => { g.fillStyle = '#4b5052'; g.fillRect(0, 0, 64, 128); g.fillStyle = '#e6e6e1'; for (let y = 0; y < 128; y += 16) g.fillRect(0, y, 64, 9); for (const x of [0, 30, 60]) g.fillRect(x, 0, 4, 128); });
  const blockTex = canvas(128, 128, (g) => { g.fillStyle = '#e4e6e2'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 25; i++) { const k = rnd(i) * 24; g.fillStyle = `rgb(${112 + k},${138 + k},${140 + k})`; g.fillRect((i % 5) * 25.6 + 3, Math.floor(i / 5) * 25.6 + 3, 20, 20); } }, [1, 1]);
  const slabTex = canvas(256, 256, slabPaint, [1, 1]);
  const redTex = canvas(256, 256, (g) => { grain(g, '#a8635a', 1600); g.fillStyle = 'rgba(70,40,36,0.6)'; for (let k = 0; k < 256; k += 64) { g.fillRect(0, k, 256, 3); g.fillRect(k, 0, 3, 256); } });
  const forward = (n: number): MeshStandardMaterialParameters => ({ polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -2 * n });
  const M = {
    stone: std(COLOUR.stone, { map: stoneTex }), tile: std(COLOUR.tile, { map: tileTex, roughness: 0.55 }), lattice: std(0xffffff, { map: latticeTex }), grille: std(0xffffff, { map: grilleTex }), asphalt: std(0x9a9c9e, { map: slabTex, ...forward(3) }), line: std(0xf1f1ec, forward(5)), frond: std(0x6d8f3a, { side: DoubleSide }), blade: std(0x5f9a3c, { side: DoubleSide, roughness: 0.6 }), husk: std(0x8a6a45), bell: std(0x2c2f31, { roughness: 0.4, metalness: 0.7 }), tyre: std(0x17181a), blue: std(0x2a5fb4), 
    shutter: std(0x4a3a31), spandrel: std(0x555b64), coping: std(COLOUR.coping), plinth: std(COLOUR.plinth), roof: std(COLOUR.roof), soffit: std(COLOUR.soffit), frame: std(COLOUR.frame, { roughness: 0.5 }),
    glass: std(COLOUR.glass, { roughness: 0.18, metalness: 0.35 }), steel: std(COLOUR.steel, { roughness: 0.32, metalness: 0.7 }), hedge: std(COLOUR.hedge, { roughness: 1 }),
    ixora: std(COLOUR.ixora, { roughness: 1 }), dark: std(COLOUR.dark, { roughness: 0.6 }), white: std(COLOUR.white), orange: std(COLOUR.orange, { roughness: 0.6 }),
    /** Smooth asphalt, grass-filled paving blocks, glass blocks, dark bands in a paving. */
    tar: std(0xffffff, { roughness: 0.95, ...forward(4), map: canvas(256, 256, (q) => {
        q.fillStyle = '#5a5c5f'; q.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 5200; i++) { q.fillStyle = i % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.12)'; q.fillRect(rnd(i) * 256, rnd(i + 6000) * 256, 2, 2); }
      }, [0.4, 0.4]) }),
    turf: std(0xffffff, { roughness: 1, ...forward(4), map: canvas(256, 256, (q) => {
        q.fillStyle = '#9b9a8b'; q.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 32; i++) { const k = rnd(i + 5), y = i >> 2; q.fillStyle = `rgb(${88 + k * 34},${112 + k * 30},${56 + k * 18})`; q.fillRect((i % 4) * 64 + (y % 2) * 32 - 24, y * 32 + 8, 48, 17); if (y % 2 && i % 4 === 3) q.fillRect(-24 - 8, y * 32 + 8, 48, 17); }
      }, [0.8, 0.8]) }),
    block: std(0xffffff, { map: blockTex, roughness: 0.3 }), spandrelFlat: std(0x555b64, forward(5)),
    solar: std(COLOUR.solar, { roughness: 0.3, metalness: 0.3 }), slab: std(0xffffff, { map: slabTex, ...forward(2) }), red: std(0xffffff, { map: redTex, ...forward(4) }),
  };
  type Mat = MeshStandardMaterial;

  /** Builders in one frame's own (u, v) metres. */
  const site = (f: Frame, name: string) => {
    const root = new Group();
    root.name = name;
    root.position.set(f.o[0], 0, f.o[1]);
    const yaw = Math.atan2(f.s, f.c);
    root.rotation.y = yaw;
    scene.add(root);
    roots.push(root);
    const add = (geo: BufferGeometry, mat: Material, u = 0, y = 0, v = 0, turn = 0, cast = true): Mesh => {
      const m = new Mesh(tracker.geometry(geo), mat);
      m.position.set(u, y, v);
      m.rotation.y = turn;
      m.castShadow = cast;
      m.receiveShadow = true;
      root.add(m);
      return m;
    };
    const solid = (u: number, v: number, w: number, h: number, d: number, y0 = 0, turn = 0): void => {
      const [x, z] = world(f, u, v), a = (yaw + turn) / 2;
      colliders.push(physics.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y0 + h / 2, z).setRotation({ x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) })));
    };
    /** Box between two (u, v) corners, y0 to y1; stone gets uv in metres so its joints keep their size. */
    const box = (u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, mat: Mat, collide = false): void => {
      const w = Math.abs(u1 - u0), d = Math.abs(v1 - v0), h = y1 - y0, geo = new BoxGeometry(w, h, d);
      if (mat.map) {
        const uv = geo.attributes.uv!;
        for (let i = 0; i < uv.count; i++) {
          const side = Math.floor(i / 4); // +x −x +y −y +z −z
          uv.setXY(i, uv.getX(i) * (side < 2 ? d : w), uv.getY(i) * (side === 2 || side === 3 ? d : h) + (side === 2 || side === 3 ? 0 : y0));
        }
      }
      add(geo, mat, (u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2);
      if (collide) solid((u0 + u1) / 2, (v0 + v1) / 2, w, h, d, y0);
    };
    /** Stone skin on the wall a → b (outside on the left of a → b seen from above, like the campus rings), windows set back in it. */
    const skin = (a: P, b: P, H: number, holes: readonly Opening[] = [], ext = T, coping = true, D = T, { mat = M.stone, cap = M.coping, base = 0 }: SkinOptions = {}): void => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), du = (b[0] - a[0]) / len, dv = (b[1] - a[1]) / len, turn = Math.atan2(dv, -du);
      /** Point `s` along the wall and `out` metres in front of it. */
      const at = (s: number, out: number): P => [a[0] + du * s + dv * out, a[1] + dv * s - du * out];
      const X = (s: number): number => len - s; // the shape runs from b back to a, so that it is extruded outward
      const usable = holes.filter((o) => o.s - o.w / 2 > 0.2 && o.s + o.w / 2 < len - 0.2 && o.y1 < H - 0.3 && (o.y0 > base || base === 0));
      const ground = usable.filter((o) => o.y0 <= 0).sort((p, q) => q.s - p.s);
      const shape = new Shape();
      shape.moveTo(0, base);
      for (const o of ground) { shape.lineTo(X(o.s + o.w / 2), 0); shape.lineTo(X(o.s + o.w / 2), o.y1); shape.lineTo(X(o.s - o.w / 2), o.y1); shape.lineTo(X(o.s - o.w / 2), 0); }
      shape.lineTo(len + ext, base); shape.lineTo(len + ext, H); shape.lineTo(0, H); shape.closePath();
      for (const o of usable) if (o.y0 > 0) {
        const p = new Path(), x0 = X(o.s + o.w / 2), x1 = X(o.s - o.w / 2);
        p.moveTo(x0, o.y0); p.lineTo(x0, o.y1); p.lineTo(x1, o.y1); p.lineTo(x1, o.y0); p.closePath();
        shape.holes.push(p);
      }
      add(new ExtrudeGeometry(shape, { depth: D, bevelEnabled: false }), mat, b[0], 0, b[1], turn);
      const piece = (s: number, y0: number, w: number, h: number, out: number, d: number, mat: Mat, metres = false): void => {
        const geo = new BoxGeometry(w, h, d);
        if (metres) { const uv = geo.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h); }
        const [u, v] = at(s, out);
        add(geo, mat, u, y0 + h / 2, v, turn, false);
      };
      if (coping) piece((len - ext) / 2, H, len + ext + 0.08, 0.12, D / 2, D + 0.1, cap);
      for (const o of usable) {
        for (const [y0, y1, what] of o.fill) {
          const mid = (y0 + y1) / 2;
          piece(o.s, y0, o.w, y1 - y0, PANE, 0.06, what === 'glass' ? M.glass : what === 'tile' ? M.tile : what === 'lattice' ? M.lattice : what === 'grille' ? M.grille : what === 'shutter' ? M.shutter : what === 'spandrel' ? M.spandrel : what === 'block' ? M.block : M.dark, what === 'tile' || what === 'block');
          if (what !== 'glass' && what !== 'shutter') continue;
          for (const y of [y0, y1 - 0.07]) piece(o.s, y, o.w, 0.07, PANE + 0.05, 0.06, M.frame);
          const bars = o.w > 2 ? [-0.5, -0.17, 0.17, 0.5] : o.w > 1 ? [-0.5, 0, 0.5] : [-0.5, 0.5];
          for (const k of bars) piece(o.s + k * (o.w - 0.06), y0, 0.06, y1 - y0, PANE + 0.05, 0.06, M.frame);
          for (let k = 1; k <= (o.rails ?? 0); k++) piece(o.s, y0 + ((y1 - y0) * k) / (o.rails! + 1) - 0.025, o.w, 0.05, PANE + 0.05, 0.06, M.frame);
          if (o.w <= 1) piece(o.s, mid - 0.03, o.w, 0.06, PANE + 0.05, 0.06, M.frame);
        }
        if (o.door) { // glass either side of the doorway and over it
          const side = (o.w - o.door) / 2;
          for (const k of [-1, 1]) {
            const c = o.s + k * (o.door + side) / 2;
            piece(c, 0, side, o.y1, PANE, 0.06, M.glass);
            for (const e of [-0.5, 0, 0.5]) piece(c + e * (side - 0.07), 0, 0.07, o.y1, PANE + 0.05, 0.07, M.frame);
          }
          piece(o.s, 2.6, o.door, o.y1 - 2.6, PANE, 0.06, M.glass);
          piece(o.s, 2.6, o.w, 0.08, PANE + 0.05, 0.07, M.frame);
          piece(o.s, o.y1 - 0.08, o.w, 0.08, PANE + 0.05, 0.07, M.frame);
        }
      }
      // Solid between the doorways.
      const block = (s0: number, s1: number): void => {
        if (s1 <= s0) return;
        const [u, v] = at((s0 + s1) / 2, D / 2);
        solid(u, v, s1 - s0, H - base, D, base, turn);
        piece((s0 + s1) / 2, base, s1 - s0, H - base - 0.05, 0.01, 0.012, M.plinth); // stone-grey behind the skin: its triangulation leaves hairline gaps
      };
      let from = -ext;
      for (const o of [...ground].reverse()) { block(from, o.s - (o.door ?? o.w) / 2); from = o.s + (o.door ?? o.w) / 2; }
      block(from, len);
    };
    /** Skins round a whole outline; `walls[i]` are the openings of the wall from corner i. */
    const wrap = (pts: readonly P[], H: number, walls: Readonly<Record<number, readonly Opening[]>>, o2: SkinOptions = {}): void => {
      const n = pts.length;
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % n]!, o = pts[(i + n - 1) % n]!;
        const convex = (p[0] - o[0]) * (q[1] - p[1]) - (p[1] - o[1]) * (q[0] - p[0]) > 0;
        skin(p, q, H, walls[i] ?? [], convex ? T : 0, true, T, o2);
      });
    };
    /** A lower wing: solid block with a roof, stone on the sides named (w, n, e, s). */
    const wing = ([u0, v0, u1, v1, h]: Wing, sides: Partial<Record<'w' | 'n' | 'e' | 's', readonly Opening[]>>, deepN = 0, o: SkinOptions & { coping?: boolean } = {}): void => {
      box(u0, v0 + deepN, u1, v1, o.base ?? 0, h - 0.7, M.roof, true); // deepN: the north windows sit that much further back
      const edge = { w: [[u0, v1], [u0, v0]], n: [[u0, v0 + deepN], [u1, v0 + deepN]], e: [[u1, v0], [u1, v1]], s: [[u1, v1], [u0, v1]] } as const;
      for (const k of ['w', 'n', 'e', 's'] as const) { const q = sides[k]; if (q) skin(edge[k][0], edge[k][1], h, q, T, o.coping ?? true, k === 'n' ? T + deepN : T, o); }
    };
    /** Pyramid-shaped wall lamp on a pier facing ±v. */
    const lamp = (u: number, v: number, y = 3.15): void => { add(new OctahedronGeometry(0.24).scale(1, 1.1, 0.75), M.white, u, y, v, 0, false); };
    /** Covered walk along u: square piers on the open sides, a deep beam over them. */
    const arcade = (u0: number, u1: number, v0: number, v1: number, open: { n?: boolean; s?: boolean }, rail = false): void => {
      const n = Math.max(1, Math.round((u1 - u0) / 4.3)), d = (u1 - u0) / n, D = 0.75;
      box(u0, v0, u1, v1, 3.45, 3.6, M.soffit);
      box(u0, v0 + 0.05, u1, v1 - 0.05, ARCADE_H - 0.5, ARCADE_H - 0.35, M.roof);
      for (const [on, v, out] of [[open.n, v0, -1], [open.s, v1, 1]] as const) {
        if (!on) continue;
        const a = out > 0 ? v - D : v, b = out > 0 ? v : v + D;
        box(u0, a, u1, b, 3.4, ARCADE_H, M.stone);
        box(u0, a - 0.05, u1, b + 0.05, ARCADE_H, ARCADE_H + 0.12, M.coping);
        for (let i = 0; i <= n; i++) {
          const c = u0 + i * d, l = Math.max(u0, c - 0.6), r = Math.min(u1, c + 0.6);
          box(l, a, r, b, 0, 3.4, M.stone, true);
          box(l - 0.05, a - 0.05, r + 0.05, b + 0.05, 0, 0.75, M.plinth);
          lamp((l + r) / 2, v + out * 0.1);
          if (rail && i < n) for (const y of [0.45, 0.75, 1.0]) box(c + 0.6, (a + b) / 2 - 0.025, c + d - 0.6, (a + b) / 2 + 0.025, y, y + 0.05, M.steel);
        }
      }
    };
    /** Taller gateway in a covered walk: thick corner piers, a deep head, a diamond over the opening. */
    const gateway = (u: number, w: number, v0: number, v1: number): void => {
      const P0 = 1.5, H = 6.6;
      for (const k of [-1, 1]) for (const v of [v0 - 0.5, v1 + 0.5 - P0]) {
        const c = u + k * (w / 2 + P0 / 2);
        box(c - P0 / 2, v, c + P0 / 2, v + P0, 0, H, M.stone, true);
        box(c - P0 / 2 - 0.07, v - 0.07, c + P0 / 2 + 0.07, v + P0 + 0.07, 0, 0.9, M.plinth);
      }
      const l = u - w / 2 - P0, r = u + w / 2 + P0;
      box(l, v0 - 0.4, r, v1 + 0.4, 4.2, 4.35, M.soffit);
      for (const [v, out] of [[v0 - 0.45, -1], [v1 + 0.45, 1]] as const) {
        box(u - w / 2, v - out * 0.7, u + w / 2, v, 4.1, H, M.stone);
        add(new BoxGeometry(1.25, 1.25, 0.1).rotateZ(Math.PI / 4), M.coping, u, 5.35, v + out * 0.05, 0, false);
        add(new BoxGeometry(0.75, 0.75, 0.1), M.glass, u, 5.35, v + out * 0.09, 0, false);
        for (const k of [-1, 1]) lamp(u + k * (w / 2 + P0 / 2), v + out * 0.12, 3.4);
      }
      box(l, v0 - 0.5, r, v1 + 0.5, H - 0.5, H - 0.35, M.roof);
      for (const v of [v0 - 0.5, v1 + 0.5]) box(l - 0.05, v - 0.4, r + 0.05, v + 0.4, H, H + 0.13, M.coping);
    };
    const solar = (u0: number, u1: number, v0: number, v1: number, y: number): void => {
      for (let v = v0; v + 2.4 <= v1; v += 3.6) {
        add(new BoxGeometry(u1 - u0, 0.08, 2.5).rotateX(0.16), M.solar, (u0 + u1) / 2, y + 0.75, v + 1.2);
        for (let u = u0 + 0.6; u < u1; u += 4.5) box(u, v + 0.3, u + 0.08, v + 0.38, y, y + 0.85, M.steel);
      }
    };
    /** Rooftop air-conditioning units in a row along u. */
    const units = (u: number, v: number, n: number, y: number): void => {
      for (let i = 0; i < n; i++) { box(u + i * 1.7, v, u + i * 1.7 + 1.2, v + 0.8, y + 0.15, y + 1.25, M.white); box(u + i * 1.7 + 0.15, v - 0.03, u + i * 1.7 + 1.05, v, y + 0.3, y + 1.1, M.dark); }
      box(u - 0.2, v + 0.3, u + n * 1.7, v + 0.5, y, y + 0.15, M.steel);
    };
    const hedge = (u0: number, v0: number, u1: number, v1: number, h = 0.95): void => box(u0, v0, u1, v1, 0, h, M.hedge, true);
    /** Three-bar stainless handrail along a line. */
    const railing = (pts: readonly P[], base = 0): void => pts.slice(1).forEach((q, i) => {
      const p = pts[i]!, l = Math.hypot(q[0] - p[0], q[1] - p[1]), turn = -Math.atan2(q[1] - p[1], q[0] - p[0]), cu = (p[0] + q[0]) / 2, cv = (p[1] + q[1]) / 2;
      for (const y of [0.35, 0.65, 0.95]) add(new CylinderGeometry(0.025, 0.025, l, 6).rotateZ(Math.PI / 2), M.steel, cu, base + y, cv, turn);
      for (let k = 0, n = Math.max(1, Math.round(l / 1.6)); k <= n; k++) add(new CylinderGeometry(0.03, 0.03, 0.95, 6), M.steel, p[0] + (q[0] - p[0]) * k / n, base + 0.475, p[1] + (q[1] - p[1]) * k / n);
      solid(cu, cv, l, 1, 0.08, base, turn);
    });
    return { root, add, solid, box, skin, wrap, wing, lamp, arcade, gateway, solar, units, hedge, railing };
  };

  const bodies = [0xf1f1ee, 0x1d1f22, 0xf1f1ee, 0x24324a, 0xa9adb1, 0x2a2b2e].map((q) => std(q, { roughness: 0.35, metalness: 0.4 }));
  const profile = (pts: readonly P[], w: number): BufferGeometry => {
    const q = new Shape();
    pts.forEach(([x, y], i) => (i ? q.lineTo(x, y) : q.moveTo(x, y)));
    q.closePath();
    return new ExtrudeGeometry(q, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2);
  };
  /** Parked car, nose along `turn` (0 = +u); `tall` for an SUV. */
  const car = (c: Pick<ReturnType<typeof site>, 'add' | 'solid'>, u: number, v: number, turn: number, i: number): void => {
    const h = i % 3 === 1 ? 0 : 0.16, body = bodies[i % bodies.length]!;
    c.add(profile([[-2.2, 0.32], [2.15, 0.32], [2.22, 0.62], [2.05, 0.86 + h], [1.0, 0.98 + h], [-2.1, 1.0 + h], [-2.25, 0.7]], 1.8), body, u, 0, v, turn);
    c.add(profile([[1.0, 0.96 + h], [0.3, 1.44 + h], [-1.65, 1.46 + h], [-2.1, 0.98 + h]], 1.6), M.glass, u, 0, v, turn);
    c.add(profile([[0.3, 1.44 + h], [0.2, 1.5 + h], [-1.5, 1.52 + h], [-1.68, 1.46 + h]], 1.5), body, u, 0, v, turn);
    const at = (x: number, z: number): P => [u + x * Math.cos(turn) + z * Math.sin(turn), v - x * Math.sin(turn) + z * Math.cos(turn)];
    for (const x of [-1.35, 1.35]) for (const z of [-0.82, 0.82]) { const [a, b] = at(x, z); c.add(new CylinderGeometry(0.33, 0.33, 0.24, 14).rotateX(Math.PI / 2), M.tyre, a, 0.33, b, turn); c.add(new CylinderGeometry(0.19, 0.19, 0.26, 10).rotateX(Math.PI / 2), M.steel, a, 0.33, b, turn, false); }
    for (const z of [-0.65, 0.65]) { const [a, b] = at(2.13, z), [d, e] = at(-2.17, z); c.add(new BoxGeometry(0.1, 0.14, 0.36), M.white, a, 0.72, b, turn, false); c.add(new BoxGeometry(0.1, 0.16, 0.3), M.orange, d, 0.8, e, turn, false); }
    c.solid(u, v, 4.4, 1.5, 1.8, 0, turn);
  };

  return {
    car, site, M, std, canvas, colliders, T, PANE,
    /** Merge what was built; call once everything stands. */
    finish(): { dispose(): void } {
      for (const r of roots) mergeStatic(r, tracker);
      return {
        dispose(): void {
          for (const r of roots) r.removeFromParent();
          for (const c of colliders) physics.removeCollider(c, false);
        },
      };
    },
  };
}

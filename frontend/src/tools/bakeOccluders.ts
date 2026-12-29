import { BackSide, BoxGeometry, Color, DoubleSide, FrontSide, InstancedMesh, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3, WebGLRenderTarget, type Material, type Scene, type WebGLRenderer } from 'three';
import type { CampusBuilding, CampusData } from '../campus/campusTypes';
import { BEHIND, stillBounds, within, type Occluder, type OccluderGroup } from '../core/occlusion';

/**
 * Dev tool: makes public/data/occluders.json (core/occlusion.ts). In the game on the dev server, on a computer
 * (`?touch=0`), once you can walk about:  copy(JSON.stringify(await __game.bakeOccluders()))
 * It takes some minutes. Per building: the largest boxes that fit in its outline, each looked at from all round with
 * nothing but the building drawn. If something just past the box can be seen through it from anywhere, a lower or smaller
 * box is tried. Everything is looked at twice, with the interior loaded and without.
 */
const SIZE = 192;
/** Pixels of the far side that may show: hairlines where walls meet. A passage shows hundreds from close by. */
const LEAK = 40;
const INSET = 0.9;
type Rect = [u0: number, v0: number, u1: number, v1: number];
const pause = (ms: number): Promise<void> => new Promise((r) => { window.setTimeout(r, ms); });

const inside = (x: number, z: number, r: readonly number[]): boolean => {
  let on = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    if (r[i + 1]! > z !== r[j + 1]! > z && x < ((r[j]! - r[i]!) * (z - r[i + 1]!)) / (r[j + 1]! - r[i + 1]!) + r[i]!) on = !on;
  }
  return on;
};

/** The largest upright rectangles in the outline, along its longest wall. */
function rectsOf(b: CampusBuilding): { yaw: number; rects: Rect[] } {
  const o = b.outer;
  let yaw = 0, longest = 0;
  for (let i = 0; i < o.length; i += 2) {
    const j = (i + 2) % o.length, dx = o[j]! - o[i]!, dz = o[j + 1]! - o[i + 1]!, l = Math.hypot(dx, dz);
    if (l > longest) { longest = l; yaw = Math.atan2(dz, dx); }
  }
  const c = Math.cos(yaw), s = Math.sin(yaw);
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (let i = 0; i < o.length; i += 2) {
    const u = o[i]! * c + o[i + 1]! * s, v = -o[i]! * s + o[i + 1]! * c;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const W = Math.floor(u1 - u0), H = Math.floor(v1 - v0), free = new Uint8Array(W * H);
  for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) {
    let ok = 1;
    for (const [du, dv] of [[-INSET, -INSET], [1 + INSET, -INSET], [-INSET, 1 + INSET], [1 + INSET, 1 + INSET], [0.5, 0.5]] as const) {
      const u = u0 + i + du, v = v0 + j + dv, x = u * c - v * s, z = u * s + v * c;
      if (!inside(x, z, o) || (b.holes ?? []).some((h) => inside(x, z, h))) { ok = 0; break; }
    }
    free[j * W + i] = ok;
  }
  const rects: Rect[] = [];
  for (let n = 0; n < 6; n++) {
    let best: Rect | null = null, area = 40;
    const up = new Int32Array(W);
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) up[i] = free[j * W + i] ? up[i]! + 1 : 0;
      for (let i = 0; i < W; i++) {
        let h = up[i]!;
        for (let k = i; k < W && h; k++) {
          h = Math.min(h, up[k]!);
          const w = k - i + 1;
          if (h * w > area && Math.min(h, w) >= 3) { area = h * w; best = [i, j - h + 1, k + 1, j + 1]; }
        }
      }
    }
    if (!best) break;
    for (let j = best[1]; j < best[3]; j++) for (let i = best[0]; i < best[2]; i++) free[j * W + i] = 0;
    rects.push([best[0] + u0, best[1] + v0, best[2] + u0, best[3] + v0]);
  }
  return { yaw, rects };
}

export async function bakeOccluders(renderer: WebGLRenderer, scene: Scene, campus: CampusData, teleport: (x: number, y: number, z: number) => void, only?: string): Promise<OccluderGroup[]> {
  const target = new WebGLRenderTarget(SIZE, SIZE), camera = new PerspectiveCamera(60, 1, 0.1, 400), pixels = new Uint8Array(SIZE * SIZE * 4);
  const dark = [FrontSide, DoubleSide, BackSide].map((side) => new MeshBasicMaterial({ color: 0, side, fog: false, toneMapped: false }));
  const far = new Mesh(new BoxGeometry(), new MeshBasicMaterial({ color: 0xffffff, side: BackSide, fog: false, toneMapped: false }));
  /** The box itself, for the part of the picture it covers. */
  const near = new Mesh(far.geometry, new MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false })), covers = new Uint8Array(pixels.length);
  const at = new Vector3();
  /** Why boxes were turned down (window.__bake.log). */
  const log: { o: Occluder; n: number; from: number[]; pixels: Uint8Array | null; parts: number[] }[] = [];

  /** What the building is made of, by which sides are drawn; glass and leaves do not count. */
  const partsAt = (o: Occluder): Mesh[][] => {
    const parts: Mesh[][] = [[], [], []], r = Math.hypot(o[2], o[3]) + 3;
    scene.traverseVisible((m) => {
      if (!(m instanceof Mesh)) return;
      const b = stillBounds(m) ?? stillBounds(m);
      if (!b || Math.abs(b.x - o[0]) > b.hx + r || Math.abs(b.z - o[1]) > b.hz + r) return;
      if (m instanceof InstancedMesh && /^chunk/.test(m.parent?.name ?? m.name)) return; // trees
      const mats = (Array.isArray(m.material) ? m.material : [m.material]) as Material[];
      if (mats.some((x) => x.transparent || x.alphaTest > 0 || !x.visible || !x.depthWrite || !x.colorWrite)) return;
      parts[mats.some((x) => x.side === BackSide) ? 2 : mats.every((x) => x.side === DoubleSide) ? 1 : 0]!.push(m);
    });
    return parts;
  };

  const leaks = (o: Occluder, ring: readonly number[]): boolean => {
    const [x, z, hx, hz, yaw, top] = o, parts = partsAt(o);
    far.position.set(x, top / 2 + 0.2, z);
    far.rotation.y = -yaw;
    near.position.copy(far.position);
    near.rotation.copy(far.rotation);
    near.scale.set(hx * 2, top - 0.4, hz * 2);
    far.scale.set((hx + BEHIND) * 2, top - 0.4, (hz + BEHIND) * 2);
    far.updateMatrixWorld(true);
    near.updateMatrixWorld(true);
    const old = { target: renderer.getRenderTarget(), auto: renderer.autoClear, background: scene.background, clear: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha() };
    const before = scene.onBeforeRender, after = scene.onAfterRender, kids = scene.children, own = scene.matrixWorldAutoUpdate;
    scene.matrixWorldAutoUpdate = false;
    scene.background = null;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 1);
    const layers = parts.flat().map((m) => ({ m, mask: m.layers.mask, children: m.children }));
    for (const l of layers) { l.m.layers.enableAll(); l.m.children = []; }
    let bad = false;
    try {
      round: for (let i = 0; i < 24; i++) for (const d of [3, 14, 55]) for (const h of [1.6, 5, top + 4]) {
        const a = (i / 24) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        // From the edge of the box outward, whichever way that is.
        const reach = Math.min(hx / Math.max(1e-6, Math.abs(c)), hz / Math.max(1e-6, Math.abs(s))) + d, u = c * reach, v = s * reach;
        camera.position.set(x + u * Math.cos(yaw) - v * Math.sin(yaw), h, z + u * Math.sin(yaw) + v * Math.cos(yaw));
        if (h < top + 2 && within(camera.position.x, camera.position.z, ring)) continue; // in another wing: such boxes do not count then
        camera.fov = d < 10 ? 110 : 75;
        camera.updateProjectionMatrix();
        camera.lookAt(at.set(x + (camera.position.x - x) * 0.2, Math.min(top * 0.6, h + 4), z + (camera.position.z - z) * 0.2));
        camera.updateMatrixWorld();
        renderer.clear();
        parts.forEach((p, k) => { if (p.length) { scene.children = p; scene.overrideMaterial = dark[k]!; renderer.render(scene, camera); } });
        scene.overrideMaterial = null;
        scene.children = [far];
        renderer.render(scene, camera);
        renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
        let n = 0;
        for (let k = 0; k < pixels.length; k += 4) if (pixels[k]! > 100) n++;
        if (n > LEAK) {
          renderer.clear();
          scene.children = [near];
          renderer.render(scene, camera);
          renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, covers);
          n = 0;
          for (let k = 0; k < pixels.length; k += 4) if (pixels[k]! > 100 && covers[k]! > 100) n++; else pixels[k] = 0;
        }
        if (n > LEAK) { bad = true; log.push({ o, n, from: camera.position.toArray().map((q) => Math.round(q * 10) / 10), pixels: log.length < 60 ? pixels.slice() : null, parts: parts.map((p) => p.length) }); break round; }
      }
    } finally {
      for (const l of layers) { l.m.layers.mask = l.mask; l.m.children = l.children; }
      scene.children = kids;
      scene.overrideMaterial = null;
      scene.background = old.background;
      scene.matrixWorldAutoUpdate = own;
      scene.onBeforeRender = before;
      scene.onAfterRender = after;
      renderer.autoClear = old.auto;
      renderer.setRenderTarget(old.target);
      renderer.setClearColor(old.clear, old.alpha);
    }
    return bad;
  };

  const groups: { ring: number[]; boxes: Occluder[] }[] = [];
  let found: Occluder[] = [], ring: number[] = [];
  /** The highest box on this rectangle that nobody sees through, or else those of its halves. */
  const fit = async (r: Rect, yaw: number, height: number, depth: number): Promise<void> => {
    const [u0, v0, u1, v1] = r, u = (u0 + u1) / 2, v = (v0 + v1) / 2, c = Math.cos(yaw), s = Math.sin(yaw);
    for (const k of [1.12, 1, 0.9, 0.75, 0.6, 0.42]) {
      const top = height * k - 0.4;
      if (top < 3) break;
      const o: Occluder = [u * c - v * s, u * s + v * c, (u1 - u0) / 2, (v1 - v0) / 2, yaw, top].map((n) => Math.round(n * 1000) / 1000) as unknown as Occluder;
      await pause(0);
      if (!leaks(o, ring)) { found.push(o); return; }
    }
    if (depth >= 2 || Math.max(u1 - u0, v1 - v0) < 12) return;
    const halves: Rect[] = u1 - u0 > v1 - v0 ? [[u0, v0, u, v1], [u, v0, u1, v1]] : [[u0, v0, u1, v], [u0, v, u1, v1]];
    for (const h of halves) await fit(h, yaw, height, depth + 1);
  };
  const progress = (window as unknown as { __bake: { done: number; of: number; found: number; log: typeof log } }).__bake = { done: 0, of: campus.buildings.length, found: 0, log };
  for (const b of campus.buildings) {
    progress.done++;
    const { yaw, rects } = rectsOf(b);
    if (!rects.length || b.height < 3 || (only && b.name !== only)) continue;
    teleport(b.outer[0]!, 0.5, b.outer[1]!);
    await pause(2500);
    found = [];
    ring = b.outer.map((n) => Math.round(n * 100) / 100);
    for (const r of rects) await fit(r, yaw, b.height, 0);
    if (found.length) groups.push({ ring, boxes: found });
    progress.found += found.length;
  }
  if (only) return groups;
  // Again from far away, where the interiors are not loaded.
  for (const b of campus.buildings.filter((_, i) => i % 12 === 0)) {
    teleport(b.outer[0]!, 0.5, b.outer[1]!);
    await pause(5000);
    for (const g of groups) for (const o of [...g.boxes]) {
      const d = Math.hypot(o[0] - b.outer[0]!, o[1] - b.outer[1]!);
      if (d < 170 || d > 480) continue;
      await pause(0);
      if (leaks(o, g.ring)) g.boxes = g.boxes.filter((k) => k !== o);
    }
  }
  target.dispose();
  return groups.filter((g) => g.boxes.length);
}

import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  ConeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TorusGeometry,
  type Scene,
} from 'three';
import type { ResourceTracker } from '../core/resources';
import { MOUND_BOX, moundAt } from '../campus/mound';

/** Ground guide for navigation: a flowing chevron ribbon along the route and a bobbing pin at the goal. */
export interface NavLine {
  /** Shows `path` (flat x, y, z) ending at the goal, or hides everything with null. */
  set(path: readonly number[] | null): void;
  /** Out of sight without losing the route. */
  setHidden(hidden: boolean): void;
  update(dt: number, time: number): void;
  dispose(): void;
}

const WIDTH = 0.9;
const Y = 0.11;
const TILE = 1.4; // m of ribbon per chevron

export function createNavLine(scene: Scene, tracker: ResourceTracker): NavLine {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = 'rgba(47, 111, 208, 0.82)';
    g.fillRect(0, 0, 128, 64);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 10;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(40, 12);
    g.lineTo(76, 32);
    g.lineTo(40, 52);
    g.stroke();
  }
  const tex = tracker.texture(new CanvasTexture(c));
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  const mat = tracker.material(new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
  const ribbon = new Mesh(new BufferGeometry(), mat);
  ribbon.renderOrder = 2;
  ribbon.frustumCulled = false;
  ribbon.visible = false;
  const all = new Group(); // hidden as a whole while a scene looks through your eyes
  scene.add(all);
  all.add(ribbon);

  const pin = new Group();
  const pinMat = tracker.material(new MeshBasicMaterial({ color: 0x2f6fd0 }));
  const cone = new Mesh(tracker.geometry(new ConeGeometry(0.55, 1.3, 20).rotateX(Math.PI)), pinMat);
  cone.position.y = 2.6;
  const ring = new Mesh(tracker.geometry(new TorusGeometry(1.1, 0.12, 8, 32).rotateX(Math.PI / 2)), tracker.material(new MeshBasicMaterial({ color: 0x2f6fd0, transparent: true, opacity: 0.85 })));
  ring.position.y = 0.15;
  pin.add(cone, ring);
  pin.visible = false;
  all.add(pin);

  return {
    setHidden(hidden) { all.visible = !hidden; },
    set(path) {
      if (!path || path.length < 6) {
        ribbon.visible = pin.visible = false;
        return;
      }
      path = overMound(path);
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      let along = 0;
      for (let i = 0; i + 5 < path.length; i += 3) {
        const ax = path[i]!, ay = path[i + 1]! + Y, az = path[i + 2]!, bx = path[i + 3]!, by = path[i + 4]! + Y, bz = path[i + 5]!;
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.05) continue;
        const sx = (-(bz - az) / len) * (WIDTH / 2), sz = ((bx - ax) / len) * (WIDTH / 2);
        const v = pos.length / 3;
        const la = ay - moundAt(ax, az), lb = by - moundAt(bx, bz); // over the ground; the edges follow a slope across the line
        for (const [x, l, z] of [[ax + sx, la, az + sz], [bx + sx, lb, bz + sz], [bx - sx, lb, bz - sz], [ax - sx, la, az - sz]] as const) pos.push(x, l + moundAt(x, z), z);
        uv.push(along / TILE, 1, (along + len) / TILE, 1, (along + len) / TILE, 0, along / TILE, 0);
        idx.push(v, v + 2, v + 1, v, v + 3, v + 2, v, v + 1, v + 2, v, v + 2, v + 3); // both faces
        along += len;
      }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
      geo.setIndex(idx);
      ribbon.geometry.dispose();
      ribbon.geometry = geo;
      ribbon.visible = true;
      pin.position.set(path[path.length - 3]!, path[path.length - 2]!, path[path.length - 1]!);
      pin.visible = true;
    },
    update(dt, time) {
      if (!ribbon.visible) return;
      tex.offset.x -= dt * 1.2; // chevrons flow toward the goal
      cone.position.y = 2.6 + Math.sin(time * 3) * 0.25;
      cone.rotation.y = time * 1.5;
      ring.scale.setScalar(1 + Math.sin(time * 3) * 0.08);
    },
    dispose() {
      ribbon.geometry.dispose();
      all.removeFromParent();
    },
  };
}

/** The same path with a point every metre where it crosses the raised ground, so the ribbon follows the slopes. */
function overMound(p: readonly number[]): number[] {
  const out = [...p.slice(0, 3)];
  for (let i = 0; i + 5 < p.length; i += 3) {
    const [ax, ay, az, bx, by, bz] = p.slice(i, i + 6) as [number, number, number, number, number, number];
    const near = Math.max(ax, bx) > MOUND_BOX.x0 && Math.min(ax, bx) < MOUND_BOX.x1 && Math.max(az, bz) > MOUND_BOX.z0 && Math.min(az, bz) < MOUND_BOX.z1;
    const n = near ? Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az))) : 1, la = ay - moundAt(ax, az), lb = by - moundAt(bx, bz);
    for (let k = 1; k < n; k++) { const t = k / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; out.push(x, la + (lb - la) * t + moundAt(x, z), z); }
    out.push(bx, by, bz);
  }
  return out;
}

/** The point of a leg [x, y, z, …] nearest the player, on their floor where the leg has one there. */
export function nearestOnLeg(p: readonly number[], x: number, y: number, z: number): { seg: number; at: [number, number, number]; off: number; dy: number } {
  let best = { seg: 0, at: [p[0] ?? x, p[1] ?? y, p[2] ?? z] as [number, number, number], off: Infinity, dy: 0 }, bestD = Infinity;
  for (let i = 0; i + 5 < p.length; i += 3) {
    const ax = p[i]!, ay = p[i + 1]!, az = p[i + 2]!, dx = p[i + 3]! - ax, dy = p[i + 4]! - ay, dz = p[i + 5]! - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const at: [number, number, number] = [ax + dx * t, ay + dy * t, az + dz * t];
    const off = Math.hypot(x - at[0], z - at[2]), up = Math.abs(y - at[1]), d = off + up * 3;
    if (d < bestD) { bestD = d; best = { seg: i, at, off, dy: up }; }
  }
  return best;
}

/** The part of a leg still ahead of the player. */
export function legAhead(p: readonly number[], x: number, y: number, z: number): number[] {
  if (p.length < 6) return [...p];
  const n = nearestOnLeg(p, x, y, z);
  return [...n.at, ...p.slice(n.seg + 3)];
}

export function legLength(p: readonly number[]): number {
  let l = 0;
  for (let i = 0; i + 5 < p.length; i += 3) l += Math.hypot(p[i + 3]! - p[i]!, p[i + 5]! - p[i + 2]!);
  return l;
}

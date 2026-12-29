import { Object3D } from 'three';

/**
 * three.js works out every object's matrix again on every frame, and the campus has some 4000 objects of which a
 * hundred move: about a fifth of a frame's processor time (measured 2026-12-30, 使用者：手機、平板卡頓). Here an object whose
 * position, turn and size are what they were is passed over. Whatever moves works as before, nobody has to mark anything.
 */
interface Kept extends Object3D { kept?: { x: number; y: number; z: number; a: number; b: number; c: number; d: number; sx: number; sy: number; sz: number } }

let done = false;
export function skipStillMatrices(): void {
  if (done) return;
  done = true;
  const proto = Object3D.prototype;
  proto.updateMatrixWorld = function updateMatrixWorld(this: Kept, force?: boolean): void {
    if (this.matrixAutoUpdate) {
      const p = this.position, q = this.quaternion, s = this.scale, k = this.kept;
      if (!k) {
        this.kept = { x: p.x, y: p.y, z: p.z, a: q.x, b: q.y, c: q.z, d: q.w, sx: s.x, sy: s.y, sz: s.z };
        this.updateMatrix();
      } else if (k.x !== p.x || k.y !== p.y || k.z !== p.z || k.a !== q.x || k.b !== q.y || k.c !== q.z || k.d !== q.w || k.sx !== s.x || k.sy !== s.y || k.sz !== s.z) {
        k.x = p.x; k.y = p.y; k.z = p.z; k.a = q.x; k.b = q.y; k.c = q.z; k.d = q.w; k.sx = s.x; k.sy = s.y; k.sz = s.z;
        this.updateMatrix();
      }
    }
    if (this.matrixWorldNeedsUpdate || force) {
      if (this.matrixWorldAutoUpdate) {
        if (this.parent === null) this.matrixWorld.copy(this.matrix);
        else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
      }
      this.matrixWorldNeedsUpdate = false;
      force = true;
    }
    const children = this.children;
    for (let i = 0, n = children.length; i < n; i++) children[i]!.updateMatrixWorld(force);
  };
  // Put under another parent (or back under one that moved meanwhile): its place in the world is another one.
  const add = proto.add;
  proto.add = function (this: Object3D, ...os: Object3D[]) {
    for (const o of os) if (o) o.matrixWorldNeedsUpdate = true;
    return add.apply(this, os);
  } as typeof proto.add;
}

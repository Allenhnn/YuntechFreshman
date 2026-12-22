import { Box3, InstancedMesh, Line, Mesh, Points, Vector3, type BufferGeometry, type Matrix4, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import { isTouchDevice } from '../input/touchBridge';

/**
 * What phones and tablets leave out. Their processor is the trouble: each mesh is a call to the graphics driver,
 * and the campus took 1000–1500 of them a frame, even from the closed dorm room under the ground
 * (measured 2026-12-22 at a quarter of a Mac's speed: 21–33 fps; 使用者：解決手機版本卡頓的問題).
 */
export const LIGHT_VIEW = isTouchDevice();

/** How far one sees (m). The haze is complete just before it, so nothing is cut off in plain view. */
export const VIEW = LIGHT_VIEW
  ? { hazeFrom: 130, hazeTo: 440, far: 460, sky: 430 }
  : { hazeFrom: 260, hazeTo: 1250, far: 1600, sky: 1400 };

/** Left out when lower than this part of the screen's height (some 5 px on a phone held sideways)… */
const TOO_LOW = 0.013;
/** …and back once a little larger, so that it doesn't flicker at the limit. */
const BACK = 0.016;
/** Below this the camera is in the closed dorm rooms under the campus (floor −17.9 m): the campus is out of sight. */
const UNDER = -10;
/** The scene is gone through in this many frames. */
const SLICES = 8;

const box = new Box3(), c = new Vector3(), seen = new Vector3(Infinity, 0, 0);
let slice = 0;
let wasUnder = false;

/**
 * Takes meshes that cannot be seen off the camera's layer. Not by `visible`: that belongs to whoever made them.
 * Does a part of the scene every frame, and all of it when the camera has jumped.
 */
export function leaveOutUnseen(scene: Scene, camera: PerspectiveCamera): void {
  if (!LIGHT_VIEW) return;
  const under = camera.position.y < UNDER;
  const all = under !== wasUnder || camera.position.distanceToSquared(seen) > 400;
  wasUnder = under;
  if (all || slice === 0) seen.copy(camera.position);
  const tan = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
  const kids = scene.children;
  for (let i = all ? 0 : slice; i < kids.length; i += all ? 1 : SLICES) visit(kids[i]!, camera, tan, under);
  slice = (slice + 1) % SLICES;
}

function visit(o: Object3D, camera: PerspectiveCamera, tan: number, under: boolean): void {
  if (!o.visible) return;
  if (o instanceof Mesh || o instanceof Line || o instanceof Points) {
    const show = o.renderOrder !== 0 || (under ? !aboveGround(o) : largeEnough(o, camera, tan));
    if (show) o.layers.enable(0); else o.layers.disable(0);
  }
  for (const k of o.children) visit(k, camera, tan, under);
}

/** All of it, not only its middle: the dorm's furniture is joined with that of the floors over it. */
function aboveGround(o: Mesh | Line | Points): boolean {
  const g = o.geometry as BufferGeometry;
  if (!g.getAttribute('position')) return false;
  if (o instanceof InstancedMesh) {
    if (!o.count) return false;
    if (!o.boundingBox) o.computeBoundingBox();
    return box.copy(o.boundingBox!).applyMatrix4(o.matrixWorld).min.y > UNDER;
  }
  if (!g.boundingBox) g.computeBoundingBox();
  return box.copy(g.boundingBox!).applyMatrix4(o.matrixWorld).min.y > UNDER;
}

function largeEnough(o: Mesh | Line | Points, camera: PerspectiveCamera, tan: number): boolean {
  // Instances may move about, and their sphere is then not kept.
  const g = o.geometry as BufferGeometry;
  if (!o.frustumCulled || o instanceof InstancedMesh || !g.getAttribute('position')) return true;
  const d = centre(g, o.matrixWorld).distanceTo(camera.position);
  const r = g.boundingSphere!.radius * o.matrixWorld.getMaxScaleOnAxis();
  return r > d * tan * (o.layers.isEnabled(0) ? TOO_LOW : BACK);
}

function centre(g: BufferGeometry, world: Matrix4): Vector3 {
  if (!g.boundingSphere) g.computeBoundingSphere();
  return c.copy(g.boundingSphere!.center).applyMatrix4(world);
}

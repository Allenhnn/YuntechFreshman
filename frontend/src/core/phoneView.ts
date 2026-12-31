import { Box3, DoubleSide, InstancedMesh, Line, Mesh, Points, Vector3, type BufferGeometry, type Material, type Matrix4, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import { isTouchDevice } from '../input/touchBridge';
import { castShades, isHidden, stillBounds, type Bounds } from './occlusion';

/**
 * What phones and tablets leave out (computers leave out less). Their processor is the trouble: each mesh is a call to the graphics driver,
 * and the campus took 1000–1500 of them a frame, even from the closed dorm room under the ground
 * (measured 2026-12-22 at a quarter of a Mac's speed: 21–33 fps; 使用者：解決手機版本卡頓的問題).
 */
export const LIGHT_VIEW = isTouchDevice();

/**
 * How far one sees (m). The haze is complete just before it, so nothing is cut off in plain view. Shorter since
 * 2026-12-30 (使用者：手機、平板、電腦卡頓): what stood in the last, nearly white part of the haze was half of all that is drawn.
 */
export const VIEW = LIGHT_VIEW
  ? { hazeFrom: 90, hazeTo: 300, far: 315, sky: 300 }
  : { hazeFrom: 200, hazeTo: 700, far: 740, sky: 700 };

/** Left out when lower than this part of the screen's height (some 6 px on a phone held sideways, 5 on a computer)… */
const TOO_LOW = LIGHT_VIEW ? 0.017 : 0.005;
/** …and back once a little larger, so that it doesn't flicker at the limit. */
const BACK = TOO_LOW * 1.25;
/** In thick haze: at most this part of the screen's height. */
const HAZED = 0.06;
/** Below this the camera is in the closed dorm rooms under the campus (floor −17.9 m): the campus is out of sight. */
const UNDER = -10;
/** Shadows are drawn some 45 m around you. */
const SHADOW_REACH = 60;
/** The scene is gone through in this many frames. */
const SLICES = 8;

const box = new Box3(), c = new Vector3(), seen = new Vector3(Infinity, 0, 0);
let slice = 0;
let wasUnder = false;

interface Looked { o: Mesh | Line | Points; bounds: Bounds }
/** Per child of the scene: what is large enough to draw, unless a building hides it. */
const drawn = new WeakMap<Object3D, Looked[]>();
let list: Looked[] = [];

/**
 * Takes meshes that cannot be seen off the camera's layer. Not by `visible`: that belongs to whoever made them.
 * Does a part of the scene every frame, and all of it when the camera has jumped.
 */
export function leaveOutUnseen(scene: Scene, camera: PerspectiveCamera, shadows = false): void {
  const under = camera.position.y < UNDER;
  const all = under !== wasUnder || camera.position.distanceToSquared(seen) > 400;
  wasUnder = under;
  if (all || slice === 0) seen.copy(camera.position);
  const tan = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
  const kids = scene.children;
  for (let i = all ? 0 : slice; i < kids.length; i += all ? 1 : SLICES) {
    const kid = kids[i]!;
    list = drawn.get(kid) ?? [];
    list.length = 0;
    visit(kid, camera, tan, under);
    drawn.set(kid, list);
  }
  slice = (slice + 1) % SLICES;
  if (!under) hideBehindBuildings(kids, camera.position, shadows);
}

/** Every frame, as walking past a corner brings things into view at once. */
function hideBehindBuildings(kids: readonly Object3D[], { x, y, z }: Vector3, shadows: boolean): void {
  castShades(x, y, z);
  for (const kid of kids) {
    const looked = drawn.get(kid);
    if (!looked) continue;
    for (const { o, bounds } of looked) {
      // A hidden thing close by may still throw its shadow where you can see it.
      const casts = shadows && o.castShadow && Math.hypot(bounds.x - x, bounds.z - z) - Math.max(bounds.hx, bounds.hz) < SHADOW_REACH;
      if (!casts && isHidden(bounds, x, y, z)) o.layers.disable(0); else o.layers.enable(0);
    }
  }
}

function visit(o: Object3D, camera: PerspectiveCamera, tan: number, under: boolean): void {
  if (!o.visible) return;
  if (o instanceof Mesh || o instanceof Line || o instanceof Points) {
    onePass(o.material as Material | Material[]);
    const show = o.renderOrder !== 0 || (under ? !aboveGround(o) : largeEnough(o, camera, tan));
    const bounds = show && !under && o.renderOrder === 0 ? stillBounds(o) : null;
    if (bounds) list.push({ o, bounds }); // shown or not further on
    else if (show) o.layers.enable(0); else o.layers.disable(0);
  }
  for (const k of o.children) visit(k, camera, tan, under);
}

/**
 * three.js draws a see-through material with two sides twice, and looks its shader up anew both times, every frame.
 * Once is enough for the panes and leaves here.
 */
function onePass(m: Material | Material[]): void {
  if (Array.isArray(m)) m.forEach(onePass);
  else if (m.transparent && m.side === DoubleSide) m.forceSinglePass = true;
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

/** What was large enough last time (not by its layer: a building may hide it). */
const large = new WeakSet<Object3D>();
function largeEnough(o: Mesh | Line | Points, camera: PerspectiveCamera, tan: number): boolean {
  // Instances may move about, and their sphere is then not kept.
  const g = o.geometry as BufferGeometry;
  if (!o.frustumCulled || o instanceof InstancedMesh || !g.getAttribute('position')) return true;
  const d = centre(g, o.matrixWorld).distanceTo(camera.position);
  const r = g.boundingSphere!.radius * o.matrixWorld.getMaxScaleOnAxis();
  // The haze takes small things from sight sooner, and all of what lies wholly beyond it.
  const clear = (VIEW.hazeTo - (d - r)) / (VIEW.hazeTo - VIEW.hazeFrom);
  const limit = Math.min(HAZED, (large.has(o) ? TOO_LOW : BACK) / Math.min(1, Math.max(0.01, clear)));
  const yes = !(clear < 0 || r <= d * tan * limit); // this way round: a part of 管理二館 has a size of NaN, and is to be drawn
  if (yes) large.add(o); else large.delete(o);
  return yes;
}

function centre(g: BufferGeometry, world: Matrix4): Vector3 {
  if (!g.boundingSphere) g.computeBoundingSphere();
  return c.copy(g.boundingSphere!.center).applyMatrix4(world);
}

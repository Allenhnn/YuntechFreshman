import {
  ArrayCamera, Color, Matrix4, Mesh, PerspectiveCamera, Plane, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector3, Vector4, WebGLRenderTarget,
  type Camera, type Scene, type WebGLRenderer,
} from 'three';
import { LIGHT_VIEW } from '../core/phoneView';

/**
 * A live wall mirror, in place of three.js's `Reflector` (使用者 2027-01-02：進管二大廳靠近鏡子會明顯卡頓). Measured there on an M4:
 * the first frame with the mirror in view took 1.6 s, and every one after it 18 ms instead of 8.
 *
 * - three.js builds a second shader for every material drawn into a texture, as colours are written otherwise there than
 *   on the screen: 46 at once, as soon as the mirror came into view. This one's picture is written just as the screen is, so the
 *   shaders there are do for both.
 * - Only what shows within the glass is drawn, not all the player's view turned about, and nothing further than REACH.
 */
const REACH = LIGHT_VIEW ? 60 : 120;
/** Height of the picture (px); as wide as the mirror's shape asks, up to MAX_WIDTH. */
const HEIGHT = 512;
const MAX_WIDTH = 2048;
/** Drawn round the glass's edge (part of the view), so that its border has something to blend with. */
const EDGE = 0.01;

const vertexShader = /* glsl */`
uniform mat4 uTexture;
varying vec4 vUv;
void main() {
  vUv = uTexture * vec4(position, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** The picture holds finished screen colours: made linear for the tint, and not tone-mapped again. */
const fragmentShader = /* glsl */`
uniform vec3 uTint;
uniform sampler2D uPicture;
varying vec4 vUv;
void main() {
  vec3 c = sRGBTransferEOTF(texture2DProj(uPicture, vUv)).rgb;
  c = mix(2.0 * c * uTint, 1.0 - 2.0 * (1.0 - c) * (1.0 - uTint), step(0.5, c));
  gl_FragColor = linearToOutputTexel(vec4(c, 1.0));
}`;

const position = new Vector3(), eye = new Vector3(), normal = new Vector3(), toward = new Vector3(), target = new Vector3();
const turn = new Matrix4(), crop = new Matrix4();
const plane = new Plane();
const clip = new Vector4(), q = new Vector4();
const corners = [0, 1, 2, 3].map(() => new Vector4());

export class WallMirror extends Mesh<PlaneGeometry, ShaderMaterial> {
  readonly #picture: WebGLRenderTarget;
  readonly #camera = new PerspectiveCamera();
  /** What is drawn is picked with this one, whose far plane is at REACH: that of the slanted view is not where one would think. */
  readonly #picker = new ArrayCamera([this.#camera]);
  readonly #size: readonly [number, number];

  constructor(width: number, height: number, tint: number) {
    const picture = new WebGLRenderTarget(Math.round(Math.min(MAX_WIDTH, (HEIGHT * width) / height)), HEIGHT, {
      samples: 4, colorSpace: SRGBColorSpace, internalFormat: 'RGBA8', // by name: the card must not convert the colours once more
    });
    // What makes three.js write colours as for the screen (WebGLPrograms.getParameters); nothing else hangs on it here.
    (picture as WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    super(new PlaneGeometry(width, height), new ShaderMaterial({
      name: 'WallMirror', vertexShader, fragmentShader,
      uniforms: { uTint: { value: new Color(tint) }, uPicture: { value: picture.texture }, uTexture: { value: new Matrix4() } },
    }));
    this.#picture = picture;
    this.#picker.matrixAutoUpdate = this.#picker.matrixWorldAutoUpdate = false;
    (this.#camera as PerspectiveCamera & { viewport: Vector4 }).viewport = new Vector4(0, 0, picture.width, picture.height);
    this.#size = [width / 2, height / 2];
    this.onBeforeRender = (renderer, scene, camera) => this.#reflect(renderer, scene, camera);
  }

  #reflect(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
    if (!(camera instanceof PerspectiveCamera)) return;
    position.setFromMatrixPosition(this.matrixWorld);
    eye.setFromMatrixPosition(camera.matrixWorld);
    normal.set(0, 0, 1).transformDirection(this.matrixWorld);
    toward.subVectors(position, eye);
    if (toward.dot(normal) > 0) return; // seen from behind

    // The player's camera on the other side of the glass.
    const c = this.#camera;
    c.position.copy(toward.reflect(normal).negate().add(position));
    turn.extractRotation(camera.matrixWorld);
    target.set(0, 0, -1).applyMatrix4(turn).add(eye);
    target.subVectors(position, target).reflect(normal).negate().add(position);
    c.up.set(0, 1, 0).applyMatrix4(turn).reflect(normal);
    c.lookAt(target);
    c.near = camera.near;
    c.far = Math.min(camera.far, REACH);
    c.layers.mask = camera.layers.mask;
    c.updateMatrixWorld();

    const p = c.projectionMatrix.copy(camera.projectionMatrix), e = p.elements;
    e[10] = -(c.far + c.near) / (c.far - c.near);
    e[14] = (-2 * c.far * c.near) / (c.far - c.near);
    if (!this.#cropToGlass(c)) return;

    const all = this.#picker;
    all.near = c.near;
    all.far = c.far;
    all.layers.mask = c.layers.mask;
    all.matrixWorld.copy(c.matrixWorld);
    all.matrixWorldInverse.copy(c.matrixWorldInverse);
    all.projectionMatrix.copy(p);
    all.projectionMatrixInverse.copy(p).invert();

    // From a place on the glass to one in the picture.
    (this.material.uniforms.uTexture!.value as Matrix4)
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(p).multiply(c.matrixWorldInverse).multiply(this.matrixWorld);

    // The glass becomes the near plane, so that the wall behind it is not in the way (Lengyel, "Oblique View Frustum").
    plane.setFromNormalAndCoplanarPoint(normal, position).applyMatrix4(c.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    q.set((Math.sign(clip.x) + e[8]!) / e[0]!, (Math.sign(clip.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1 - 0.003;
    e[14] = clip.w;
    c.projectionMatrixInverse.copy(p).invert();

    const before = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate;
    this.visible = false;
    renderer.shadowMap.autoUpdate = false; // the player's view has just drawn them
    renderer.setRenderTarget(this.#picture);
    renderer.state.buffers.depth.setMask(true); // or the depth is not cleared
    if (!renderer.autoClear) renderer.clear();
    renderer.render(scene, all);
    renderer.shadowMap.autoUpdate = shadows;
    renderer.setRenderTarget(before);
    this.visible = true;
  }

  /** Narrows the view to the part of it the glass takes up. False when that is nothing. */
  #cropToGlass(c: PerspectiveCamera): boolean {
    const [w, h] = this.#size;
    turn.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).multiply(this.matrixWorld);
    corners.forEach((v, i) => v.set(i === 0 || i === 3 ? -w : w, i < 2 ? -h : h, 0, 1).applyMatrix4(turn));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const take = (x: number, y: number, d: number): void => {
      x0 = Math.min(x0, x / d); x1 = Math.max(x1, x / d);
      y0 = Math.min(y0, y / d); y1 = Math.max(y1, y / d);
    };
    for (let i = 0; i < 4; i++) {
      const a = corners[i]!, b = corners[(i + 1) % 4]!;
      if (a.w >= c.near) take(a.x, a.y, a.w);
      if (a.w >= c.near === b.w >= c.near) continue;
      const t = (c.near - a.w) / (b.w - a.w); // this edge goes past the camera
      take(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, c.near);
    }
    x0 = Math.max(-1, x0 - EDGE); x1 = Math.min(1, x1 + EDGE);
    y0 = Math.max(-1, y0 - EDGE); y1 = Math.min(1, y1 + EDGE);
    if (!(x1 > x0 && y1 > y0)) return false;
    const sx = 2 / (x1 - x0), sy = 2 / (y1 - y0);
    c.projectionMatrix.premultiply(crop.set(sx, 0, 0, (-sx * (x0 + x1)) / 2, 0, sy, 0, (-sy * (y0 + y1)) / 2, 0, 0, 1, 0, 0, 0, 0, 1));
    return true;
  }

  override dispose(): void {
    super.dispose();
    this.#picture.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}

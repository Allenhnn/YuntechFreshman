import { BoxGeometry, CanvasTexture, CylinderGeometry, ExtrudeGeometry, Matrix4, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Shape, TubeGeometry, CatmullRomCurve3, Vector3, type BufferGeometry, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { Bridge } from './ponds';

/**
 * 跨湖的車道橋（使用者 2026-12-16 街景）：8 m 柏油、兩側各 3 m 突起的淺色混凝土人行道（每 2.5 m 一道伸縮縫），路緣是一條寬的
 * 白色混凝土帶、旁邊黃線；外緣混凝土矮座上立古銅灰的金屬欄杆（寬扶手＋五道橫桿）；四角是往外斜下去的混凝土翼牆；橋兩端路面各一道
 * 鋼製伸縮縫，路緣每隔幾公尺一個洩水孔，孔下有排水管伸出橋側。
 */
const ROAD = 8;
const KERB = 0.15;

/** Pale broom-finished concrete, one 2.5 m slab per tile with a joint at its ends. */
function slabTexture(tracker: ResourceTracker): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#c3bdb3'; g.fillRect(0, 0, 256, 256);
    let seed = 11;
    const r = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2600; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(70,62,52,0.10)'; g.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 4); }
    for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(96,88,78,${0.04 + r() * 0.05})`; g.beginPath(); g.ellipse(r() * 256, r() * 256, 18 + r() * 34, 10 + r() * 20, r() * 3, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(70,64,58,0.75)'; g.fillRect(0, 0, 3, 256);
  }
  const t = tracker.texture(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** `dressed`: also the curved street lamp and the notice board at the dorm end (the bridge by 學生宿舍C). */
export function createRoadBridge(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, b: Bridge, dressed: boolean): { dispose(): void } {
  const std = (color: number, roughness: number, metalness = 0, extra = {}): MeshStandardMaterial => tracker.material(new MeshStandardMaterial({ color, roughness, metalness, ...extra }));
  const M = {
    deck: std(0x9a968d, 0.9), concrete: std(0xcfcbc2, 0.85), kerb: std(0xe4e1da, 0.8), steel: std(0x8b847a, 0.45, 0.55), dark: std(0x2f3133, 0.8, 0.3),
    yellow: std(0xe8c22e, 0.7, 0, { polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 }),
    strip: std(0xd9d5cc, 0.85, 0, { polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 }),
    joint: std(0x54585a, 0.5, 0.5, { polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -20 }),
    walk: tracker.material(new MeshStandardMaterial({ map: slabTexture(tracker), roughness: 0.92 })),
    lamp: std(0x9a9d9f, 0.5, 0.4), chrome: std(0xb9bec2, 0.25, 0.8), white: std(0xf3f3ef, 0.6), head: std(0xffffff, 0.6, 0, { emissive: 0xfff2d6, emissiveIntensity: 0.8 }),
  };
  // Local frame: +x along the road, +z across it.
  const rot = Math.atan2(-b.uz, b.ux), vx = -b.uz, vz = b.ux;
  const frame = new Matrix4().makeRotationY(rot).setPosition(b.x, 0, b.z);
  const parts = new Map<MeshStandardMaterial, BufferGeometry[]>();
  const put = (m: MeshStandardMaterial, geo: BufferGeometry, a = 0, y = 0, c = 0): void => {
    const g = (geo.index ? geo.toNonIndexed() : geo).translate(a, y, c);
    const list = parts.get(m);
    if (list) list.push(g); else parts.set(m, [g]);
  };
  const colliders: RAPIER.Collider[] = [];
  const q = { x: 0, y: Math.sin(rot / 2), z: 0, w: Math.cos(rot / 2) };
  const solid = (hx: number, hy: number, hz: number, a: number, y: number, c: number): void => {
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(b.x + b.ux * a + vx * c, y, b.z + b.uz * a + vz * c).setRotation(q)));
  };

  const L = b.length, W = b.width, WALK = (W - ROAD) / 2, TOP = KERB + 0.02;
  put(M.deck, new BoxGeometry(L, 0.3, W - 0.04), 0, -0.165, 0); // its sides stay behind the fascia beams
  for (const e of [-1, 1]) put(M.joint, new BoxGeometry(0.22, 0.01, ROAD), e * (L / 2 - 0.15), 0.08, 0); // expansion joints
  const wing = new Shape();
  wing.moveTo(0, 0); wing.lineTo(3.0, 0); wing.lineTo(3.0, 0.34); wing.lineTo(2.5, 0.48); wing.lineTo(1.9, 0.78); wing.lineTo(1.4, 1.08); wing.lineTo(0.95, 1.26); wing.lineTo(0, 1.3); wing.closePath();
  for (const sg of [-1, 1]) {
    put(M.concrete, new BoxGeometry(L, 0.6, 0.3), 0, -0.3, sg * (W / 2 - 0.15)); // fascia beam
    // Sidewalk slab, with the wide white kerb along the road and its gutter strip at the foot.
    const slab = new BoxGeometry(L, TOP, WALK - 0.3);
    const uv = slab.getAttribute('uv');
    for (let i = 8; i < 12; i++) uv.setXY(i, uv.getX(i) * Math.round(L / 2.5), uv.getY(i)); // top face
    put(M.walk, slab, 0, TOP / 2, sg * (ROAD / 2 + 0.3 + (WALK - 0.3) / 2));
    put(M.kerb, new BoxGeometry(L, TOP + 0.01, 0.3), 0, (TOP + 0.01) / 2, sg * (ROAD / 2 + 0.15));
    solid(L / 2, TOP / 2, WALK / 2, 0, TOP / 2, sg * (ROAD / 2 + WALK / 2));
    put(M.strip, new BoxGeometry(L, 0.01, 0.4), 0, 0.072, sg * (ROAD / 2 - 0.2));
    put(M.yellow, new BoxGeometry(L, 0.01, 0.12), 0, 0.075, sg * (ROAD / 2 - 0.56));
    // Scuppers through the kerb, and the pipes they drain out of over the water.
    for (let a = -L / 2 + 2; a < L / 2 - 1; a += 4) {
      put(M.dark, new BoxGeometry(0.42, 0.09, 0.02), a, 0.1, sg * (ROAD / 2 - 0.005));
      put(M.dark, new BoxGeometry(0.5, 0.01, 0.26), a, 0.079, sg * (ROAD / 2 - 0.2));
      put(M.steel, new CylinderGeometry(0.06, 0.06, 0.35, 8).rotateX(Math.PI / 2), a, -0.36, sg * (W / 2 + 0.12));
    }
    // Railing on a low concrete plinth: flat posts every ~2 m, a wide handrail and five bars.
    const c = sg * (W / 2 - 0.14), n = Math.round(L / 2);
    put(M.concrete, new BoxGeometry(L, 0.14, 0.28), 0, TOP + 0.07, c);
    for (let i = 0; i <= n; i++) put(M.steel, new BoxGeometry(0.05, 0.92, 0.12), -L / 2 + (L * i) / n, TOP + 0.6, c);
    put(M.steel, new BoxGeometry(L, 0.06, 0.15), 0, TOP + 1.08, c);
    for (let k = 0; k < 5; k++) put(M.steel, new CylinderGeometry(0.02, 0.02, L, 6).rotateZ(Math.PI / 2), 0, TOP + 0.27 + k * 0.155, c);
    solid(L / 2, 0.6, 0.12, 0, TOP + 0.6, c);
    // Wing walls: full height at the bridge, sloping down away from it.
    for (const e of [-1, 1]) {
      const g = new ExtrudeGeometry(wing, { depth: 0.46, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 }).translate(0, 0, -0.23);
      if (e < 0) g.rotateY(Math.PI);
      const z = sg * (W / 2 - 0.3);
      put(M.concrete, g, e * (L / 2), 0, z);
      solid(0.7, 0.64, 0.24, e * (L / 2 + 0.7), 0.64, z);
      solid(0.8, 0.3, 0.24, e * (L / 2 + 2.2), 0.3, z);
    }
  }
  if (dressed) {
    // West kerb at the dorm end: a tapered pole whose top bends over the road.
    const a = L / 2 + 3.9, z = W / 2 - 0.3;
    const curve = new CatmullRomCurve3([[0, 0], [0, 4.2], [-0.12, 6.4], [-0.75, 7.75], [-1.9, 8.35], [-2.9, 8.5]].map(([s, y]) => new Vector3(0, y!, s!)));
    put(M.lamp, new TubeGeometry(curve, 28, 0.075, 8), a, 0, z);
    put(M.lamp, new CylinderGeometry(0.1, 0.14, 1.1, 10), a, 0.55, z);
    put(M.lamp, new BoxGeometry(0.28, 0.12, 0.75), a, 8.52, z - 3.1);
    put(M.head, new BoxGeometry(0.2, 0.03, 0.55), a, 8.45, z - 3.1);
    solid(0.12, 1.5, 0.12, a, 1.5, z);
    // North end: three steel hoops across the road (cars stay out; people walk between them, bikes keep to the edges).
    for (const z0 of [-2.2, 0, 2.2]) {
      const hoop = new CatmullRomCurve3([[-0.5, 0], [-0.5, 0.42], [-0.44, 0.58], [-0.3, 0.64], [0.3, 0.64], [0.44, 0.58], [0.5, 0.42], [0.5, 0]].map(([s, y]) => new Vector3(0, y!, s!)), false, 'catmullrom', 0.2);
      put(M.chrome, new TubeGeometry(hoop, 36, 0.035, 8), -(L / 2 + 1.1), 0.04, z0);
      for (const s of [-0.5, 0.5]) put(M.chrome, new CylinderGeometry(0.08, 0.08, 0.02, 10), -(L / 2 + 1.1), 0.06, z0 + s);
      solid(0.06, 0.36, 0.53, -(L / 2 + 1.1), 0.36, z0);
    }
    // East side: a white notice board on a thin post, just past the wing wall.
    const bz = -(W / 2 + 0.35), ba = L / 2 + 2.2;
    put(M.lamp, new CylinderGeometry(0.03, 0.03, 2.3, 6), ba, 1.15, bz);
    put(M.white, new BoxGeometry(0.04, 1.0, 0.55), ba + 0.05, 1.8, bz);
  }
  const meshes: Mesh[] = [];
  for (const [m, list] of parts) {
    const g = mergeGeometries(list);
    if (!g) continue;
    const mesh = new Mesh(tracker.geometry(g.applyMatrix4(frame)), m);
    mesh.castShadow = m !== M.yellow && m !== M.strip && m !== M.joint;
    mesh.receiveShadow = true;
    mesh.name = '車道橋';
    scene.add(mesh);
    meshes.push(mesh);
  }
  return {
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      for (const m of meshes) m.removeFromParent();
    },
  };
}

import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { HandBuiltBuilding } from './buildingWorld';

/**
 * 管理學院 entrance (site photo, 管理學院1館): the east court of 管理一館's H, open to the road on the
 * east, the 中央穿廊 at its far (west) end — open between its piers (scripts/floorplan/handbuilt/
 * ma.py), so you see and walk through to the west court — with the 管理學院 sign over the passage.
 *  - the whole court paved in brown-grey interlocking pavers;
 *  - a hedge in a low concrete curb along both wings;
 *  - the bronze ribbon sculpture on a round two-step base in front of the passage;
 *  - lamp posts down both sides, each with a globe lamp and two department banners;
 *  - shrubs in planters by the passage's piers.
 * Laid out in 管理一館's plan frame: plan +X runs west, plan +Y north.
 */
const X0 = 2.5; // where the paving meets the road (east)
const X1 = 34.4; // the 中央穿廊's east face
const YS = 25.1, YN = 45.4; // the south and north blocks' faces by the passage (the south one steps; see below)
const SCULPT = { x: 26.5, y: 35.2 };

/** Department banners, in pairs on each lamp post: [label, colour]. */
const BANNERS: readonly [string, string][] = [
  ['國際管理學士學位學程', '#2f5fb3'], ['資訊管理系', '#2f5fb3'],
  ['工業工程與管理系', '#7a3aa0'], ['財務金融系', '#7a3aa0'],
  ['會計系', '#d9472f'], ['企業管理系', '#d9472f'],
  ['管理學院', '#2f8f4e'], ['國際管理學士學位學程', '#2f8f4e'],
  ['工商管理學士學位學程', '#c43a6a'], ['高階管理碩士學位學程', '#c43a6a'],
  ['資訊管理系', '#7a3aa0'], ['財務金融系', '#2f5fb3'],
];

function canvasTex(tracker: ResourceTracker, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) paint(g);
  const t = tracker.texture(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  return t;
}

export function createMgmtEntrance(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, ma: HandBuiltBuilding | undefined): { dispose(): void } {
  if (!ma) return { dispose() { /* nothing built */ } };
  const [ox, oz] = ma.planToWorld(0, 0), [px, pz] = ma.planToWorld(1, 0);
  const yaw = -Math.atan2(pz - oz, px - ox);
  const g = new Group();
  g.name = 'mgmt-entrance';
  g.position.set(ox, 0, oz);
  g.rotation.y = yaw; // local +x = plan +X, local +z = plan +Y
  const colliders: RAPIER.Collider[] = [];
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
  const solid = (x: number, y: number, z: number, hw: number, hh: number, hd: number): void => {
    const [wx, wz] = ma.planToWorld(x, z);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(hw, hh, hd).setTranslation(wx, y, wz).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  };
  const solidCyl = (x: number, y: number, z: number, hh: number, r: number): void => {
    const [wx, wz] = ma.planToWorld(x, z);
    colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cylinder(hh, r).setTranslation(wx, y, wz))));
  };
  const mat = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]): MeshStandardMaterial => tracker.material(new MeshStandardMaterial(o));

  // Boxes merged per material.
  const parts = new Map<Material, BufferGeometry[]>();
  const put = (m: Material, geo: BufferGeometry): void => { parts.set(m, [...(parts.get(m) ?? []), geo]); };
  const box = (m: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void => {
    put(m, new BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
  };

  // --- Pavers: rectangular blocks in running bond, brown, plum and grey. ---
  const paverTex = canvasTex(tracker, 256, 256, (c) => {
    c.fillStyle = '#6d625c';
    c.fillRect(0, 0, 256, 256);
    const cols = ['#8a6a5e', '#7b5d55', '#93776a', '#6f5a55', '#857a73', '#9a7f70', '#7d6a66'];
    let s = 11;
    const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let row = 0; row < 16; row++) {
      const off = row % 2 ? 16 : 0;
      for (let k = -1; k < 9; k++) {
        c.fillStyle = cols[Math.floor(r() * cols.length)]!;
        c.fillRect(k * 32 + off + 1, row * 16 + 1, 30, 14);
        c.fillStyle = 'rgba(0,0,0,0.08)';
        c.fillRect(k * 32 + off + 1, row * 16 + 12, 30, 3);
      }
    }
  });
  paverTex.wrapS = paverTex.wrapT = RepeatWrapping;
  const pW = X1 - X0, pD = YN - YS;
  paverTex.repeat.set(pW / 3.2, pD / 3.2); // 256 px = 3.2 m: 20 × 10 cm blocks
  const paving = new Mesh(tracker.geometry(new PlaneGeometry(pW, pD).rotateX(-Math.PI / 2)), mat({ map: paverTex, roughness: 0.9 }));
  paving.position.set((X0 + X1) / 2, 0.035, (YS + YN) / 2);
  paving.receiveShadow = true;
  g.add(paving);
  // The south block's face steps back towards the road: fill those strips too.
  for (const [x0, x1, y0] of [[X0, 20.5, 20.1]] as [number, number, number][]) {
    const t = paverTex.clone();
    tracker.texture(t);
    t.needsUpdate = true;
    t.repeat.set((x1 - x0) / 3.2, (YS - y0) / 3.2);
    const m = new Mesh(tracker.geometry(new PlaneGeometry(x1 - x0, YS - y0).rotateX(-Math.PI / 2)), mat({ map: t, roughness: 0.9 }));
    m.position.set((x0 + x1) / 2, 0.035, (y0 + YS) / 2);
    m.receiveShadow = true;
    g.add(m);
  }

  // --- Hedges in concrete curbs along both wings (a gap at the connecting wing for the doors). ---
  const curb = mat({ color: 0xb9b6ae, roughness: 0.9 });
  const hedge = mat({ color: 0x3f7a35, roughness: 0.95 });
  const hedgeRun = (x0: number, x1: number, y0: number, y1: number): void => {
    box(curb, x0, x1, 0, 0.42, y0, y1);
    box(hedge, x0 + 0.12, x1 - 0.12, 0.42, 1.05, y0 + 0.14, y1 - 0.14);
    solid((x0 + x1) / 2, 0.52, (y0 + y1) / 2, (x1 - x0) / 2, 0.52, (y1 - y0) / 2);
  };
  hedgeRun(21.2, 31.6, YS, YS + 1.5);
  hedgeRun(7.5, 20.2, 20.1, 21.6);
  hedgeRun(7.5, 31.6, YN - 1.5, YN);
  // Planters with shrubs either side of the passage, by its outer piers (photo).
  for (const y of [YS + 2.2, YN - 2.2]) {
    box(curb, X1 - 1.9, X1 - 0.5, 0, 0.75, y - 0.7, y + 0.7);
    box(hedge, X1 - 1.8, X1 - 0.6, 0.75, 1.5, y - 0.6, y + 0.6);
    solid(X1 - 1.2, 0.75, y, 0.7, 0.75, 0.7);
  }
  // A low concrete planter block by the road on the north side.
  box(curb, X0 + 1, X0 + 5, 0, 0.55, YN - 3.2, YN - 0.6);
  box(hedge, X0 + 1.2, X0 + 4.8, 0.55, 0.62, YN - 3, YN - 0.8);
  solid(X0 + 3, 0.3, YN - 1.9, 2, 0.3, 1.3);

  // --- The sculpture on its round base. ---
  const stone = mat({ color: 0xc9c5bc, roughness: 0.8 });
  for (const [r, y0, h] of [[3.4, 0, 0.16], [2.75, 0.16, 0.16], [1.9, 0.32, 0.22]] as [number, number, number][]) {
    const c = new Mesh(tracker.geometry(new CylinderGeometry(r, r, h, 48)), stone);
    c.position.set(SCULPT.x, y0 + h / 2 + 0.035, SCULPT.y);
    c.castShadow = c.receiveShadow = true;
    g.add(c);
  }
  solidCyl(SCULPT.x, 0.3, SCULPT.y, 0.3, 3.4);
  solidCyl(SCULPT.x, 1.4, SCULPT.y, 1.1, 1.5);
  // Bronze ribbons: two sweeping arcs and a curl, dark and glossy.
  const bronze = mat({ color: 0x3d3a36, roughness: 0.3, metalness: 0.85 });
  const sc = new Group();
  sc.position.set(SCULPT.x, 0.57, SCULPT.y);
  const ribbon = (R: number, t: number, arc: number, x: number, y: number, rz: number, ry: number, sx = 1): void => {
    const m = new Mesh(tracker.geometry(new TorusGeometry(R, t, 10, 40, arc)), bronze);
    m.position.set(x, y, 0);
    m.rotation.set(0, ry, rz);
    m.scale.set(sx, 1, 2.6); // flattened tube → a ribbon
    m.castShadow = true;
    sc.add(m);
  };
  ribbon(1.05, 0.12, Math.PI * 1.25, -0.4, 1.05, -0.3, 0.25);
  ribbon(0.75, 0.11, Math.PI * 1.1, 0.75, 0.75, 2.2, -0.35, 1.15);
  ribbon(0.45, 0.09, Math.PI * 1.5, -0.95, 0.55, 3.6, 0.6);
  g.add(sc);

  // --- Lamp posts with banners. ---
  const pole = mat({ color: 0x2a2d31, roughness: 0.5, metalness: 0.6 });
  const globe = mat({ color: 0xf6e3a6, emissive: 0xffd77a, emissiveIntensity: 0.55, roughness: 0.4 });
  const poleGeo = tracker.geometry(new CylinderGeometry(0.07, 0.1, 6.2, 10));
  const armGeo = tracker.geometry(new BoxGeometry(1.0, 0.06, 0.06));
  const globeGeo = tracker.geometry(new SphereGeometry(0.3, 16, 12));
  const bannerGeo = tracker.geometry(new PlaneGeometry(0.62, 2.3));
  let bi = 0;
  const bannerMat = (label: string, color: string): MeshStandardMaterial => {
    const t = canvasTex(tracker, 64, 256, (c) => {
      c.fillStyle = color;
      c.fillRect(0, 0, 64, 256);
      c.fillStyle = 'rgba(255,255,255,0.18)';
      c.fillRect(0, 0, 64, 26);
      c.fillStyle = '#fff';
      c.font = 'bold 9px sans-serif';
      c.textAlign = 'center';
      c.fillText('YunTech', 32, 12);
      c.beginPath();
      c.arc(32, 20, 4, 0, Math.PI * 2);
      c.fill();
      // The label runs down the banner, one character per line.
      const chars = [...label];
      const size = Math.min(22, Math.floor(200 / chars.length));
      c.font = `bold ${size}px "PingFang TC","Noto Sans TC",sans-serif`;
      chars.forEach((ch, i) => c.fillText(ch, 32, 34 + size * (i + 0.85)));
      c.fillStyle = 'rgba(255,255,255,0.85)';
      c.fillRect(24, 238, 16, 12);
    });
    return mat({ map: t, roughness: 0.85, side: 2 });
  };
  const lamp = (x: number, y: number, face: 1 | -1): void => {
    const p = new Mesh(poleGeo, pole);
    p.position.set(x, 3.1, y);
    p.castShadow = true;
    g.add(p);
    const top = new Mesh(globeGeo, globe);
    top.position.set(x, 6.45, y);
    g.add(top);
    const arm = new Mesh(armGeo, pole);
    arm.position.set(x, 5.3, y);
    g.add(arm);
    for (const s of [-1, 1]) {
      const [label, color] = BANNERS[bi++ % BANNERS.length]!;
      const b = new Mesh(bannerGeo, bannerMat(label, color));
      // Banners hang either side of the pole, their faces towards the court's middle.
      b.position.set(x + s * 0.36, 4.1, y + face * 0.08);
      if (face < 0) b.rotation.y = Math.PI;
      b.castShadow = true;
      g.add(b);
    }
    solidCyl(x, 3.1, y, 3.1, 0.12);
  };
  for (const x of [29.5, 23, 16.5, 10]) {
    lamp(x, x > 20.5 ? YS + 2.1 : 22.7, 1);
    lamp(x, YN - 2.1, -1);
  }

  // --- Inside the 中央穿廊 (街景 2024-07, 門口正面 / 門口背面): white tiles in a red-brown grid, a ceiling of
  // white slats running through, the piers clad in brown mosaic with dark bands, and in the middle a planter
  // wall carrying a lattice screen between two red banners, the college emblem on its east face. ---
  const PX0 = 34.5, PX1 = 41, PY0 = 24.5, PY1 = 47.7; // the open stretch of the passage
  const floorTex = canvasTex(tracker, 256, 256, (c) => {
    c.fillStyle = '#e9e4dc';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#d6cfc4'; // tile joints, 50 cm
    for (let k = 0; k <= 256; k += 32) { c.fillRect(k - 1, 0, 2, 256); c.fillRect(0, k - 1, 256, 2); }
    c.fillStyle = '#a5533c'; // a red-brown band round every 2 m square, a darker square at the crossings
    c.fillRect(0, 0, 256, 18); c.fillRect(0, 0, 18, 256);
    c.fillStyle = '#7e3c2b';
    c.fillRect(0, 0, 18, 18);
    c.fillStyle = '#c98a72';
    c.fillRect(96, 96, 64, 64);
  });
  floorTex.wrapS = floorTex.wrapT = RepeatWrapping;
  floorTex.repeat.set((PX1 - PX0) / 2, (PY1 - PY0) / 2);
  const pFloor = new Mesh(tracker.geometry(new PlaneGeometry(PX1 - PX0, PY1 - PY0).rotateX(-Math.PI / 2)), mat({ map: floorTex, roughness: 0.55 }));
  pFloor.position.set((PX0 + PX1) / 2, 0.06, (PY0 + PY1) / 2);
  pFloor.receiveShadow = true;
  g.add(pFloor);
  const slatTex = canvasTex(tracker, 64, 64, (c) => {
    c.fillStyle = '#f2f1ec';
    c.fillRect(0, 0, 64, 64);
    c.fillStyle = '#b9b8b2';
    for (let k = 0; k < 64; k += 8) c.fillRect(0, k, 64, 2);
  });
  slatTex.wrapS = slatTex.wrapT = RepeatWrapping;
  slatTex.repeat.set(1, (PY1 - PY0) / 0.8); // 10 cm slats running east–west
  const pCeil = new Mesh(tracker.geometry(new PlaneGeometry(PX1 - PX0, PY1 - PY0).rotateX(Math.PI / 2)), mat({ map: slatTex, roughness: 0.7 }));
  pCeil.position.set((PX0 + PX1) / 2, 3.27, (PY0 + PY1) / 2);
  g.add(pCeil);
  // Pier cladding: brown mosaic, three dark bands at shoulder height.
  const mosaicTex = canvasTex(tracker, 64, 256, (c) => {
    c.fillStyle = '#7b6a5c';
    c.fillRect(0, 0, 64, 256);
    let s = 7;
    const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let y = 0; y < 256; y += 4) for (let x = 0; x < 64; x += 4) {
      c.fillStyle = `hsl(${24 + r() * 10},${18 + r() * 12}%,${38 + r() * 16}%)`;
      c.fillRect(x, y, 3, 3);
    }
    c.fillStyle = '#2c2622';
    for (const y of [92, 104, 116]) c.fillRect(0, y, 64, 4);
  });
  const mosaic = mat({ map: mosaicTex, roughness: 0.75 });
  const pierGeo = tracker.geometry(new BoxGeometry(0.82, 3.27, 0.82));
  for (const [x, ys] of [[PX0, [29.5, 34, 38.5, 43]], [PX1, [29, 33.5, 38, 42.5]]] as [number, number[]][]) {
    for (const y of ys) {
      const p = new Mesh(pierGeo, mosaic);
      p.position.set(x, 3.27 / 2, y);
      p.castShadow = p.receiveShadow = true;
      g.add(p);
    }
  }
  // The screen wall across the middle of the passage.
  const SY = SCULPT.y, SW = 2.3, SXc = (PX0 + PX1) / 2; // centre, half-width
  box(curb, SXc - 0.5, SXc + 0.5, 0, 0.85, SY - SW, SY + SW);
  box(hedge, SXc - 0.38, SXc + 0.38, 0.85, 1.15, SY - SW + 0.5, SY + SW - 0.5);
  const latticeTex = canvasTex(tracker, 128, 128, (c) => {
    c.clearRect(0, 0, 128, 128);
    c.strokeStyle = '#5a524c';
    c.lineWidth = 11;
    for (let k = -128; k < 256; k += 32) {
      c.beginPath(); c.moveTo(k, 0); c.lineTo(k + 128, 128); c.stroke();
      c.beginPath(); c.moveTo(k + 128, 0); c.lineTo(k, 128); c.stroke();
    }
  });
  latticeTex.wrapS = latticeTex.wrapT = RepeatWrapping;
  latticeTex.repeat.set((SW * 2 - 1.2) / 1.2, 2.1 / 1.2); // 30 cm diamonds
  const lattice = new Mesh(tracker.geometry(new PlaneGeometry(SW * 2 - 1.2, 2.1)), mat({ map: latticeTex, alphaTest: 0.3, side: 2, roughness: 0.6, metalness: 0.4 }));
  lattice.position.set(SXc, 0.85 + 1.05, SY);
  lattice.rotation.y = Math.PI / 2;
  g.add(lattice);
  const frameM = mat({ color: 0xdedbd4, roughness: 0.6 });
  box(frameM, SXc - 0.06, SXc + 0.06, 2.95, 3.05, SY - SW + 0.6, SY + SW - 0.6); // top rail
  const red = mat({ color: 0xb8322a, roughness: 0.7 });
  for (const s of [-1, 1]) box(red, SXc - 0.12, SXc + 0.12, 0.85, 3.27, SY + s * (SW - 0.3) - 0.3, SY + s * (SW - 0.3) + 0.3);
  solid(SXc, 1.6, SY, 0.5, 1.6, SW);
  // The emblem: a blue disc ringed in white with a gold centre, on the east face of the lattice.
  const emblemTex = canvasTex(tracker, 128, 128, (c) => {
    c.fillStyle = '#f4f2ea'; c.beginPath(); c.arc(64, 64, 63, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#2f5fb3'; c.beginPath(); c.arc(64, 64, 54, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f2c33a'; c.beginPath(); c.arc(64, 64, 26, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#f4f2ea'; c.lineWidth = 3; c.beginPath(); c.arc(64, 64, 40, 0, Math.PI * 2); c.stroke();
  });
  const emblem = new Mesh(tracker.geometry(new CylinderGeometry(0.62, 0.62, 0.06, 40).rotateZ(Math.PI / 2)),
    [mat({ color: 0xe8e6df }), mat({ map: emblemTex, roughness: 0.5 }), mat({ map: emblemTex, roughness: 0.5 })]);
  emblem.position.set(SXc - 0.08, 2.05, SY);
  g.add(emblem);
  // Behind (門口背面): a round planter of shrubs just out in the west court, a pale disc set in it.
  const BP = { x: PX1 + 2.6, y: SY, r: 1.7 };
  const bowl = new Mesh(tracker.geometry(new CylinderGeometry(BP.r, BP.r + 0.05, 0.5, 40)), curb);
  bowl.position.set(BP.x, 0.25, BP.y);
  const bush = new Mesh(tracker.geometry(new SphereGeometry(BP.r - 0.1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1)), hedge);
  bush.position.set(BP.x, 0.5, BP.y);
  const plate = new Mesh(tracker.geometry(new CylinderGeometry(0.55, 0.55, 0.05, 32).rotateX(-0.5)), stone);
  plate.position.set(BP.x + 0.2, 1.05, BP.y);
  g.add(bowl, bush, plate);
  solidCyl(BP.x, 0.5, BP.y, 0.5, BP.r);

  // --- The 管理學院 sign on the passage's beam, facing the court (east = plan −X). ---
  const signTex = canvasTex(tracker, 512, 96, (c) => {
    c.fillStyle = '#c9c6bf';
    c.fillRect(0, 0, 512, 96);
    c.fillStyle = '#2e2b28';
    c.textAlign = 'center';
    c.font = 'bold 44px "PingFang TC","Noto Sans TC",serif';
    c.fillText('管 理 學 院', 256, 50);
    c.font = '18px sans-serif';
    c.fillText('College of Management', 256, 80);
  });
  const sign = new Mesh(tracker.geometry(new PlaneGeometry(5.2, 0.98)), mat({ map: signTex, roughness: 0.8 }));
  sign.position.set(X1 - 0.08, 3.05, SCULPT.y);
  sign.rotation.y = -Math.PI / 2;
  g.add(sign);

  for (const [m, geos] of parts) {
    const mesh = new Mesh(tracker.geometry(mergeGeometries(geos, false)!), m);
    for (const ge of geos) ge.dispose();
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
  scene.add(g);
  return {
    dispose() {
      scene.remove(g);
      for (const c of colliders) physics.removeCollider(c, false);
    },
  };
}

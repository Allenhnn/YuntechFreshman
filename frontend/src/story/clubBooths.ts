import { drawRich } from '../ui/icons';
import { mergeStatic } from '../core/staticMerge';
import { BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, type Object3D, type Scene } from 'three';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import { CLUB_BOOTHS, type ClubId } from './storyData';

/**
 * 社團博覽會 booths in the 活動中心 B1 (the patterned-tile hall under the atrium,
 * buildings/activityAtrium.ts): three on each side of the hall, facing its middle. Each has a
 * cloth-covered table, a banner board with the club's name and a prop for its game. The host
 * stands behind the table (story/npcs.ts draws them).
 */

/** The atrium's frame (activityAtrium.ts): origin, rotation; the B1 floor level. */
const ORIGIN = { x: 128.18, z: 168.83 };
const ROT = Math.atan2(-6.28, -35.17);
export const B1_FLOOR = -2.388;
/** Local (atrium frame) booth spots: x along the hall, z across (the hall spans z 7–19). */
const SPOTS: readonly { x: number; z: number; face: 1 | -1 }[] = [
  { x: 4, z: 8.4, face: 1 }, { x: 14, z: 8.4, face: 1 }, { x: 24, z: 8.4, face: 1 },
  { x: 4, z: 17.6, face: -1 }, { x: 14, z: 17.6, face: -1 }, { x: 24, z: 17.6, face: -1 },
];
const toWorld = (x: number, z: number): { x: number; z: number } => {
  const c = Math.cos(ROT), s = Math.sin(ROT);
  return { x: ORIGIN.x + x * c + z * s, z: ORIGIN.z - x * s + z * c };
};

export interface BoothSpot {
  id: ClubId;
  /** Front of the table (where you stand), the host behind it, the booth centre. */
  front: { x: number; z: number };
  host: { x: number; z: number };
  centre: { x: number; z: number };
  y: number;
}

export const BOOTH_SPOTS: readonly BoothSpot[] = CLUB_BOOTHS.map((b, i) => {
  const s = SPOTS[i]!;
  return { id: b.id, centre: toWorld(s.x, s.z), front: toWorld(s.x, s.z + s.face * 1.6), host: toWorld(s.x, s.z - s.face * 0.9), y: B1_FLOOR };
});
/** The middle of the fair (navigation target). */
export const FAIR_CENTRE = toWorld(14, 13);

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

export function createClubBooths(scene: Scene, tracker: ResourceTracker, physics: RAPIER.World): { root: Group; setOpen(open: boolean): void; dispose(): void } {
  const root = new Group();
  root.name = 'club-booths';
  const mat = (color: number, rough = 0.7): MeshStandardMaterial => tracker.material(new MeshStandardMaterial({ color, roughness: rough }));
  const box = (w: number, h: number, d: number) => tracker.geometry(new BoxGeometry(w, h, d));
  const add = (g: Group, geo: BoxGeometry | CylinderGeometry | SphereGeometry | TorusGeometry, m: MeshStandardMaterial, x: number, y: number, z: number): Mesh => {
    const mesh = new Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  // The cloth is the table's surface: a white top under it lay in the very same plane and flickered through.
  const tableLeg = box(0.06, 0.74, 0.06), cloth = box(2.64, 0.6, 0.94);
  const pole = tracker.geometry(new CylinderGeometry(0.035, 0.035, 2.5, 8));
  const white = mat(0xf3f3f0), metal = mat(0x8c9196, 0.4), dark = mat(0x26282c);
  // The table and what stands on the floor are solid (使用者：社團的桌子會直接穿過去).
  const colliders: RAPIER.Collider[] = [];
  const solid = (g: Group, hx: number, hy: number, hz: number, x: number, y: number, z: number): void => {
    const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y);
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(g.position.x + x * c + z * s, g.position.y + y, g.position.z - x * s + z * c)
      .setRotation({ x: 0, y: Math.sin(g.rotation.y / 2), z: 0, w: Math.cos(g.rotation.y / 2) })));
  };
  CLUB_BOOTHS.forEach((b, i) => {
    const s = SPOTS[i]!;
    const g = new Group();
    const p = toWorld(s.x, s.z);
    g.position.set(p.x, B1_FLOOR, p.z);
    // Local +z faces the hall's middle (where you stand).
    g.rotation.y = ROT + (s.face > 0 ? 0 : Math.PI);
    g.userData.clubBooth = b.id;
    for (const lx of [-1.2, 1.2]) for (const lz of [0.05, 0.75]) add(g, tableLeg, metal, lx, 0.37, lz);
    add(g, cloth, mat(b.color, 0.9), 0, 0.5, 0.4);
    solid(g, 1.32, 0.4, 0.47, 0, 0.4, 0.4);
    // Banner board on two poles behind the host.
    for (const lx of [-1.3, 1.3]) { add(g, pole, metal, lx, 1.25, -0.7); solid(g, 0.035, 1.25, 0.035, lx, 1.25, -0.7); }
    const c = document.createElement('canvas');
    c.width = 512; c.height = 160;
    const x = c.getContext('2d')!;
    x.fillStyle = hex(b.color); x.fillRect(0, 0, 512, 160);
    x.fillStyle = 'rgba(255,255,255,0.18)'; for (let k = 0; k < 512; k += 40) x.fillRect(k, 0, 18, 160);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = 'bold 64px "PingFang TC","Noto Sans TC",sans-serif';
    drawRich(x, `${b.icon} ${b.name}`, 256, 66, 72, 480);
    x.font = 'bold 30px "PingFang TC","Noto Sans TC",sans-serif';
    x.fillText(`小遊戲：${b.hint}・按 E 挑戰`, 256, 128);
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    const banner = new Mesh(box(2.7, 0.84, 0.05), [mat(b.color), mat(b.color), mat(b.color), mat(b.color), tracker.material(new MeshStandardMaterial({ map: t, roughness: 0.8 })), mat(b.color)]);
    banner.position.set(0, 2.15, -0.7);
    g.add(banner);
    // The game's prop on the table.
    const top = 0.8;
    if (b.id === 'band') {
      add(g, tracker.geometry(new CylinderGeometry(0.22, 0.22, 0.18, 16)), mat(0xd8353a), -0.6, top + 0.09, 0.4);
      add(g, tracker.geometry(new CylinderGeometry(0.17, 0.17, 0.15, 16)), mat(0x1e88e5), 0, top + 0.08, 0.4);
      add(g, tracker.geometry(new CylinderGeometry(0.25, 0.02, 0.03, 16)), mat(0xd4af37, 0.3), 0.6, top + 0.35, 0.4);
      add(g, tracker.geometry(new CylinderGeometry(0.015, 0.015, 0.34, 6)), metal, 0.6, top + 0.17, 0.4);
    } else if (b.id === 'dance') {
      add(g, box(0.36, 0.5, 0.3), dark, -0.8, top + 0.25, 0.4);
      add(g, tracker.geometry(new CylinderGeometry(0.11, 0.11, 0.02, 16)), metal, -0.8, top + 0.3, 0.56).rotation.x = Math.PI / 2;
      add(g, tracker.geometry(new SphereGeometry(0.16, 16, 12)), mat(0xe0e0e0, 0.1), 0.6, top + 0.16, 0.4);
    } else if (b.id === 'guitar') {
      const gt = new Group();
      add(gt, tracker.geometry(new CylinderGeometry(0.22, 0.22, 0.09, 18)), mat(0xc77b30, 0.5), 0, 0, 0).rotation.x = Math.PI / 2;
      add(gt, tracker.geometry(new CylinderGeometry(0.18, 0.18, 0.09, 18)), mat(0xc77b30, 0.5), 0, 0.26, 0).rotation.x = Math.PI / 2;
      add(gt, box(0.06, 0.62, 0.03), mat(0x4a2c17), 0, 0.66, 0);
      gt.position.set(0.7, top + 0.32, 0.3);
      gt.rotation.z = -0.25;
      g.add(gt);
    } else if (b.id === 'boxing') {
      for (const lx of [-0.35, 0.05]) add(g, tracker.geometry(new SphereGeometry(0.13, 14, 10)), mat(0xd32f2f, 0.4), lx, top + 0.13, 0.45);
      // A punching bag beside the booth.
      add(g, tracker.geometry(new CylinderGeometry(0.24, 0.24, 1.0, 14)), mat(0x7b1e1e, 0.6), 1.75, 1.1, 0.5);
      add(g, tracker.geometry(new CylinderGeometry(0.02, 0.02, 1.0, 6)), metal, 1.75, 2.1, 0.5);
      solid(g, 0.2, 0.8, 0.2, 1.75, 0.8, 0.5);
    } else if (b.id === 'poker') {
      add(g, box(1.4, 0.015, 0.6), mat(0x1b6e3d, 0.9), 0, top + 0.008, 0.4);
      for (let k = 0; k < 5; k++) add(g, box(0.1, 0.004, 0.14), white, -0.4 + k * 0.17, top + 0.02, 0.4);
      for (let k = 0; k < 4; k++) add(g, tracker.geometry(new CylinderGeometry(0.035, 0.035, 0.12, 12)), mat([0xd8353a, 0x1e88e5, 0x212121, 0xf2c230][k]!, 0.4), 0.5 + (k % 2) * 0.09, top + 0.06, 0.25 + Math.floor(k / 2) * 0.09);
    } else if (b.id === 'pingpong') {
      add(g, box(1.6, 0.03, 0.62), mat(0x1d4f8f, 0.5), 0, top + 0.02, 0.4);
      add(g, box(0.02, 0.1, 0.66), white, 0, top + 0.08, 0.4);
      add(g, tracker.geometry(new SphereGeometry(0.03, 10, 8)), mat(0xfff3e0), 0.3, top + 0.06, 0.35);
      for (const lx of [-0.6, 0.6]) add(g, tracker.geometry(new CylinderGeometry(0.08, 0.08, 0.015, 16)), mat(lx < 0 ? 0xd8353a : 0x212121), lx, top + 0.05, 0.5);
    }
    root.add(g);
  });
  scene.add(root);
  for (const g of root.children) mergeStatic(g, tracker, { within: 70 }); // each on its own: a click finds its booth by its group. In the B1 hall
  let shown = true;
  const setOpen = (open: boolean): void => {
    if (open === shown) return;
    shown = root.visible = open;
    for (const c of colliders) c.setEnabled(open);
  };
  return { root, setOpen, dispose: () => { scene.remove(root); for (const c of colliders) physics.removeCollider(c, false); } };
}

/** The booth an object belongs to (a raycast hit), or null. */
export function boothOf(o: Object3D | null): ClubId | null {
  for (let p = o; p; p = p.parent) if (p.userData.clubBooth) return p.userData.clubBooth as ClubId;
  return null;
}

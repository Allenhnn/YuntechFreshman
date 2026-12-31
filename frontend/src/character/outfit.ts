import { departmentShort } from '../state/department';
import {
  BoxGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Mesh,
  MeshToonMaterial,
  SRGBColorSpace,
  Shape,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { OutfitPart } from '../state/story';

/**
 * Wardrobe clothes on the mascot: six parts worn or taken off on their own. Hats, accessories, long
 * trouser legs, socks and shoes are extra meshes on the mascot's joints (so they move with the
 * pose); shirts and trousers also recolour the mascot's own top and shorts. Nothing worn on a part
 * = the mascot's own look (green tank top, black shorts, bare feet).
 */
export const OUTFIT_PARTS = [
  { id: 'hat', label: '帽子', icon: '🧢' },
  { id: 'shirt', label: '衣服', icon: '👕' },
  { id: 'accessory', label: '配飾', icon: '🕶' },
  { id: 'pants', label: '褲子', icon: '👖' },
  { id: 'socks', label: '襪子', icon: '🧦' },
  { id: 'shoes', label: '鞋子', icon: '👟' },
] as const satisfies readonly { id: OutfitPart; label: string; icon: string }[];

export interface OutfitItem {
  id: string;
  part: OutfitPart;
  name: string;
  color: number;
  style?: 'cap' | 'beanie' | 'bucket' | 'long' | 'short' | 'tree' | 'sunglasses' | 'necklace' | 'woolHat' | 'watch' | 'tattoo';
  /** 潮流單品: tagged in the wardrobe. */
  trend?: boolean;
  /** Part of the Christmas tree set: tagged in the wardrobe. */
  xmas?: boolean;
}

/** The accessory worn on the head, instead of a hat. */
export const HEAD_ACCESSORY = 'woolHat';

export const OUTFIT_ITEMS: readonly OutfitItem[] = [
  { id: 'treeHat', part: 'hat', name: '聖誕樹樹頂', color: 0x1d7a3c, style: 'tree', xmas: true },
  { id: 'capRed', part: 'hat', name: '紅色棒球帽', color: 0xd8353a, style: 'cap' },
  { id: 'capNavy', part: 'hat', name: '深藍棒球帽', color: 0x1f2f5c, style: 'cap' },
  { id: 'beanie', part: 'hat', name: '黃色毛帽', color: 0xf2c230, style: 'beanie' },
  { id: 'bucket', part: 'hat', name: '白色漁夫帽', color: 0xf1efe6, style: 'bucket' },
  { id: 'bucketBlack', part: 'hat', name: '黑色漁夫帽', color: 0x1e1e22, style: 'bucket', trend: true },
  { id: 'capGreen', part: 'hat', name: '雲科綠棒球帽', color: 0x1f8f4a, style: 'cap' },
  { id: 'beanieGrey', part: 'hat', name: '灰色針織毛帽', color: 0x8e9199, style: 'beanie', trend: true },
  { id: 'treeTop', part: 'shirt', name: '聖誕樹樹身', color: 0x1d7a3c, style: 'tree', xmas: true },
  { id: 'teeWhite', part: 'shirt', name: '白 T', color: 0xf4f4f0 },
  { id: 'teeBlack', part: 'shirt', name: '黑 T', color: 0x26262b },
  { id: 'shirtPink', part: 'shirt', name: '粉色襯衫', color: 0xf3a6bf },
  { id: 'poloBlue', part: 'shirt', name: '藍色 POLO', color: 0x2c6fd6 },
  { id: 'teeOversize', part: 'shirt', name: '卡其 oversize T', color: 0xc9b48f, trend: true },
  { id: 'teeDept', part: 'shirt', get name() { return `${departmentShort()}${departmentShort().endsWith('系') ? '系' : ''} T`; }, color: 0x1d3f7a },
  { id: 'sunglasses', part: 'accessory', name: '墨鏡', color: 0x17171b, style: 'sunglasses', trend: true },
  { id: 'necklace', part: 'accessory', name: '項鍊', color: 0xe8b830, style: 'necklace' },
  { id: 'woolHat', part: 'accessory', name: '毛帽', color: 0xc62f35, style: 'woolHat' },
  { id: 'watch', part: 'accessory', name: '手錶', color: 0x2a2a30, style: 'watch' },
  { id: 'tattoo', part: 'accessory', name: '刺青袖套', color: 0x3c4a5c, style: 'tattoo', trend: true },
  { id: 'treeBottom', part: 'pants', name: '聖誕樹樹底', color: 0x1d7a3c, style: 'tree', xmas: true },
  { id: 'jeans', part: 'pants', name: '牛仔長褲', color: 0x35517f, style: 'long' },
  { id: 'shortsBlack', part: 'pants', name: '黑色短褲', color: 0x1d1d22, style: 'short' },
  { id: 'shortsRed', part: 'pants', name: '紅色運動褲', color: 0xc9363c, style: 'short' },
  { id: 'cargoPants', part: 'pants', name: '軍綠工裝褲', color: 0x5b6a3c, style: 'long', trend: true },
  { id: 'wideBeige', part: 'pants', name: '米色寬褲', color: 0xe3d5b8, style: 'long', trend: true },
  { id: 'shortsGrey', part: 'pants', name: '灰色運動短褲', color: 0x8a8d93, style: 'short' },
  { id: 'sockWhite', part: 'socks', name: '白襪', color: 0xf7f7f3 },
  { id: 'sockBlack', part: 'socks', name: '黑襪', color: 0x2a2a2e },
  { id: 'sockYellow', part: 'socks', name: '黃色長襪', color: 0xf2c230, style: 'long' },
  { id: 'sockPink', part: 'socks', name: '粉紅短襪', color: 0xf48fb1 },
  { id: 'sockGreen', part: 'socks', name: '綠色長襪', color: 0x2e9e3e, style: 'long', trend: true },
  { id: 'sneakWhite', part: 'shoes', name: '小白鞋', color: 0xf5f5f2 },
  { id: 'sneakRed', part: 'shoes', name: '紅色球鞋', color: 0xd8353a },
  { id: 'leather', part: 'shoes', name: '黑皮鞋', color: 0x1a1718 },
  { id: 'dadShoes', part: 'shoes', name: '米白老爹鞋', color: 0xeee4d0, trend: true },
  { id: 'highTop', part: 'shoes', name: '黑色高筒帆布鞋', color: 0x222226, trend: true },
  { id: 'blueWhite', part: 'shoes', name: '藍白拖', color: 0x2f6fd6 },
];

/** What is worn on a part. Several accessories go together (使用者): their ids are saved joined by commas. */
export const wornOn = (outfit: Partial<Record<OutfitPart, string>>, part: OutfitPart): OutfitItem[] => {
  const ids = outfit[part]?.split(',') ?? [];
  return OUTFIT_ITEMS.filter((i) => i.part === part && ids.includes(i.id));
};

/** One layer of fir branches: a cone cut off at the top, `y0` (wide) to `y1` (narrow). */
type Tier = readonly [y0: number, r0: number, y1: number, r1: number];
const HAT_TIERS: readonly Tier[] = [[0.47, 0.38, 0.72, 0.17], [0.66, 0.29, 1.02, 0.015]];
const TOP_TIERS: readonly Tier[] = [[0.2, 0.275, 0.37, 0.16], [0.07, 0.32, 0.25, 0.2]];
const BOTTOM_TIERS: readonly Tier[] = [[-0.07, 0.37, 0.12, 0.23]];
const BAUBLES = [0xd8353a, 0xf2c230, 0x3d8be0, 0xf4f4f0];

/** Tattoo sleeve: ink on skin, wrapped round the arm (u) from the wrist to the shoulder (v). */
function tattooTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fbfbf8';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = g.fillStyle = '#2f3b4c';
  g.lineJoin = g.lineCap = 'round';
  // Bands at both ends, a zigzag under each.
  for (const y of [40, 206]) {
    g.fillRect(0, y, 256, 12);
    g.lineWidth = 5;
    g.beginPath();
    for (let x = 0; x <= 256; x += 16) g.lineTo(x, (y < 128 ? y + 22 : y - 10) + ((x / 16) % 2 ? 9 : 0));
    g.stroke();
  }
  // Flowers and waves between them, repeating round the arm.
  for (let i = 0; i < 4; i++) {
    const x = 32 + i * 64, y = i % 2 ? 112 : 146;
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      g.beginPath();
      g.ellipse(x + Math.cos(a) * 12, y + Math.sin(a) * 12, 10, 5.5, a, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#c4474c';
    g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2f3b4c';
    g.lineWidth = 6;
    for (const r of [8, 17]) { g.beginPath(); g.arc(x, i % 2 ? 172 : 88, r, i % 2 ? 0 : Math.PI, i % 2 ? Math.PI : Math.PI * 2); g.stroke(); }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export interface Outfitter {
  apply(outfit: Partial<Record<OutfitPart, string>>): void;
  dispose(): void;
}

export function createOutfitter(root: Object3D): Outfitter {
  const get = (n: string): Object3D | undefined => root.getObjectByName(n);
  const head = get('head'), body = get('body'), armL = get('armL'), armR = get('armR'), legL = get('legL'), legR = get('legR');
  const torso = get('torso') as Mesh | undefined, shorts = get('shorts') as Mesh | undefined;
  const original = new Map<Mesh, Material | Material[]>();
  for (const m of [torso, shorts]) if (m) original.set(m, m.material);
  const added: Mesh[] = [];
  const owned: (BufferGeometry | Material | CanvasTexture)[] = [];

  const mat = (color: number): Material => {
    const m = new MeshToonMaterial({ color });
    owned.push(m);
    return m;
  };
  const add = (parent: Object3D | undefined, g: BufferGeometry, m: Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): void => {
    if (!parent) return;
    owned.push(g);
    const mesh = new Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    parent.add(mesh);
    added.push(mesh);
  };
  const recolor = (mesh: Mesh | undefined, color: number | null): void => {
    if (!mesh) return;
    const base = original.get(mesh);
    if (!base) return;
    if (color === null) { mesh.material = base; return; }
    mesh.material = mat(color);
  };

  /** Fir layers with a gold garland along each hem and baubles all round. */
  const tree = (parent: Object3D | undefined, color: number, tiers: readonly Tier[]): void => {
    const green = mat(color), dots: BufferGeometry[][] = BAUBLES.map(() => []), gold: BufferGeometry[] = [];
    let n = 0;
    for (const [y0, r0, y1, r1] of tiers) {
      add(parent, new CylinderGeometry(r1, r0, y1 - y0, 28), green, 0, (y0 + y1) / 2, 0);
      gold.push(new TorusGeometry(r0, 0.012, 6, 32).rotateX(Math.PI / 2).translate(0, y0 + 0.004, 0));
      const count = Math.round(r0 * 26);
      for (let i = 0; i < count; i++, n++) {
        const a = ((i + 0.5) / count) * Math.PI * 2, t = i % 2 ? 0.5 : 0.24, r = r0 + (r1 - r0) * t;
        dots[n % dots.length]!.push(new SphereGeometry(0.024, 10, 8).translate(Math.sin(a) * r, y0 + (y1 - y0) * t, Math.cos(a) * r));
      }
    }
    dots.push(gold);
    dots.forEach((list, i) => {
      if (list.length) add(parent, mergeGeometries(list), mat(BAUBLES[i] ?? 0xf2c230), 0, 0, 0);
      for (const g of list) g.dispose();
    });
  };
  const star = (y: number): void => {
    const s = new Shape();
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI) / 5, r = k % 2 ? 0.05 : 0.11;
      if (k) s.lineTo(Math.sin(a) * r, Math.cos(a) * r); else s.moveTo(0, r);
    }
    add(head, new ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 }).translate(0, 0, -0.015), mat(0xffd23c), 0, y, 0);
  };
  const accessory = (it: OutfitItem, overTree: boolean): void => {
    const m = mat(it.color);
    if (it.style === 'sunglasses') {
      const R = 0.352, EAR = 0.95;
      for (const side of [1, -1]) {
        const lens = (r: number, h: number, dx: number, dy: number, dz: number): BufferGeometry =>
          new CylinderGeometry(r, r, h, 24).rotateX(Math.PI / 2).scale(1.08, 0.86, 1).translate(dx, dy, dz).rotateY(0.34 * side);
        add(head, lens(0.098, 0.022, 0, 0, 0), m, 0.118 * side, 0.335, 0.333);
        add(head, new BoxGeometry(0.018, 0.075, 0.004).rotateZ(-0.6).translate(-0.03, 0.02, 0.0125).rotateY(0.34 * side), mat(0x9fb4cc), 0.118 * side, 0.335, 0.333);
        add(head, new TorusGeometry(R, 0.011, 6, 16, EAR + 0.25).rotateZ(side > 0 ? -0.25 : Math.PI - EAR).rotateX(Math.PI / 2), m, 0, 0.35, 0);
      }
      add(head, new BoxGeometry(0.06, 0.02, 0.02), m, 0, 0.352, 0.362);
    } else if (it.style === 'necklace') {
      // A chain lying on the chest, wider over the tree's branches.
      const k = overTree ? 1.3 : 1, tilt = 0.4;
      add(body, new TorusGeometry(0.205 * k, 0.013, 8, 36).rotateX(Math.PI / 2 + tilt), m, 0, 0.3, 0.012);
      const z = 0.012 + Math.cos(tilt) * 0.205 * k, y = 0.3 - Math.sin(tilt) * 0.205 * k;
      add(body, new CylinderGeometry(0.048, 0.048, 0.018, 20).rotateX(Math.PI / 2), m, 0, y - 0.045, z + 0.012);
      add(body, new CylinderGeometry(0.03, 0.03, 0.02, 20).rotateX(Math.PI / 2), mat(0xfff0b0), 0, y - 0.045, z + 0.014);
    } else if (it.style === 'woolHat') {
      const white = mat(0xf6f3ea);
      add(head, new SphereGeometry(0.36, 24, 12, 0, Math.PI * 2, 0, Math.PI / 3.1), m, 0, 0.35, 0, 1, 1.2, 1);
      add(head, new TorusGeometry(0.31, 0.042, 10, 32).rotateX(Math.PI / 2), white, 0, 0.57, 0);
      add(head, new SphereGeometry(0.085, 14, 10), white, 0, 0.83, 0);
    } else if (it.style === 'watch') {
      // On the left wrist, the dial turned a little to the front so it shows.
      const turn = -0.75;
      add(armL, new CylinderGeometry(0.068, 0.068, 0.042, 18), m, 0, -0.195, 0);
      const dial = (r: number, x: number): BufferGeometry => new CylinderGeometry(r, r, 0.016, 20).rotateZ(Math.PI / 2).translate(x, 0, 0).rotateY(turn);
      add(armL, dial(0.046, 0.069), mat(0xe8b830), 0, -0.195, 0);
      add(armL, dial(0.037, 0.073), mat(0xfdfdf8), 0, -0.195, 0);
      const hand = (l: number, a: number): BufferGeometry => new BoxGeometry(0.004, l, 0.007).translate(0.082, l / 2, 0).rotateX(a).rotateY(turn);
      add(armL, mergeGeometries([hand(0.027, 0), hand(0.02, 1.9)]), m, 0, -0.195, 0);
    } else if (it.style === 'tattoo') {
      const map = tattooTexture(), ink = new MeshToonMaterial({ map });
      owned.push(map, ink);
      for (const arm of [armL, armR]) add(arm, new CapsuleGeometry(0.0635, 0.17, 4, 18), ink, 0, -0.13, 0);
    }
  };

  const clear = (): void => {
    for (const m of added) m.removeFromParent();
    added.length = 0;
    for (const o of owned) o.dispose();
    owned.length = 0;
  };

  return {
    apply(outfit) {
      clear();
      const item = (part: OutfitPart): OutfitItem | undefined => wornOn(outfit, part)[0];
      const extras = wornOn(outfit, 'accessory');
      const hat = extras.some((i) => i.id === HEAD_ACCESSORY) ? undefined : item('hat');
      if (hat) {
        const m = mat(hat.color);
        if (hat.style === 'tree') {
          tree(head, hat.color, HAT_TIERS);
          star(1.09);
        } else if (hat.style === 'bucket') {
          add(head, new CylinderGeometry(0.27, 0.33, 0.17, 24), m, 0, 0.56, 0);
          add(head, new CylinderGeometry(0.46, 0.46, 0.02, 28), m, 0, 0.49, 0);
        } else {
          // A crown over the top of the head only (the face stays clear), brim out front for caps.
          add(head, new SphereGeometry(0.36, 24, 12, 0, Math.PI * 2, 0, Math.PI / 3.1), m, 0, 0.34, 0, 1, hat.style === 'beanie' ? 1.15 : 1, 1);
          if (hat.style === 'cap') add(head, new CylinderGeometry(0.2, 0.2, 0.025, 20, 1, false, -Math.PI / 2, Math.PI), m, 0, 0.53, 0.2, 1, 1, 1.2);
          if (hat.style === 'beanie') add(head, new SphereGeometry(0.06, 10, 8), m, 0, 0.72, 0);
        }
      }
      const shirt = item('shirt');
      recolor(torso, shirt ? shirt.color : null);
      if (shirt?.style === 'tree') tree(body, shirt.color, TOP_TIERS);
      for (const extra of extras) accessory(extra, shirt?.style === 'tree');
      const pants = item('pants');
      recolor(shorts, pants ? pants.color : null);
      if (pants?.style === 'tree') tree(body, pants.color, BOTTOM_TIERS);
      if (pants?.style === 'long' || pants?.style === 'tree') {
        const m = mat(pants.style === 'tree' ? 0x7a4a2a : pants.color); // the tree stands on its trunk
        for (const leg of [legL, legR]) add(leg, new CapsuleGeometry(0.084, 0.12, 4, 10), m, 0, -0.14, 0);
      }
      const socks = item('socks');
      if (socks) {
        const m = mat(socks.color);
        for (const leg of [legL, legR]) add(leg, new CylinderGeometry(0.081, 0.081, socks.style === 'long' ? 0.12 : 0.07, 14), m, 0, socks.style === 'long' ? -0.25 : -0.27, 0);
      }
      const shoes = item('shoes');
      if (shoes) {
        const m = mat(shoes.color);
        for (const leg of [legL, legR]) add(leg, new SphereGeometry(1, 14, 10), m, 0, -0.305, 0.035, 0.092, 0.06, 0.135);
      }
    },
    dispose() {
      clear();
      for (const [mesh, m] of original) mesh.material = m;
    },
  };
}

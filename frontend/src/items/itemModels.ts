import { department, programme } from '../state/department';
import { drawIcon, iconOf } from '../ui/icons';
import {
  Color,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Shape as Outline,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  type BufferGeometry,
  type Material,
} from 'three';
import { ITEMS, type ItemId } from '../state/items';
import { paintedTexture } from '../core/paintedTexture';

/**
 * Small 3D models of the inventory items for the inspect view (held up in front of the camera and
 * in the character's hand). Simple shapes per kind of thing (card, sheet, book, bottle, can, cup,
 * carton, bowl, bun, lunch box, rice ball, egg) with a painted label: the item's icon and name, or
 * the student card's face. Each model is centred and about 1 unit across; dispose() frees it.
 */
export interface ItemModel {
  group: Group;
  dispose(): void;
}

type Shape = 'cube' | 'broom' | 'mop' | 'card' | 'sheet' | 'book' | 'bottle' | 'can' | 'cup' | 'carton' | 'bowl' | 'bun' | 'box' | 'rice' | 'egg' | 'usb' | 'keyring' | 'packet';

const SHAPE: Record<ItemId, Shape> = {
  studentCard: 'card', lostCard: 'card', teacherCard: 'card',
  healthForm: 'sheet', coopProof: 'sheet', formulaKey: 'keyring',
  diploma: 'sheet', raceBib: 'sheet', campusMap: 'sheet',
  notebook: 'book',
  waterBottle: 'bottle', mineralWater: 'bottle', sportsDrink: 'bottle', greenTea: 'bottle',
  cannedCoffee: 'can',
  bubbleTea: 'cup',
  soyMilk: 'carton',
  beefNoodles: 'bowl', plainNoodles: 'bowl', cupNoodles: 'cup',
  bread: 'bun',
  bento: 'box', buffet: 'box',
  onigiri: 'rice',
  teaEgg: 'egg',
  broom: 'broom', mop: 'mop',
  usbDrive: 'usb', catFood: 'can', keychain: 'keyring',
  energyDrink: 'can', energyGel: 'carton', bananaPeel: 'bun', mysteryDrink: 'cup', heavyShoes: 'box',
  brunchSet: 'box', latte: 'cup', waffle: 'bun', friedRice: 'bowl', friedNoodles: 'bowl', dumplings: 'box', wontonSoup: 'bowl', sideDish: 'box',
  poop: 'cube', iceCube: 'box', tissuePack: 'box', condom: 'packet',
};

const COLOR: Partial<Record<ItemId, string>> = {
  studentCard: '#2c6fd6', lostCard: '#8a5bd6', teacherCard: '#7a1f2b', healthForm: '#ffffff', coopProof: '#fffdf2', formulaKey: '#252931', raceBib: '#ffffff', campusMap: '#e9f3e1', notebook: '#d8553a',
  waterBottle: '#4fc3f7', mineralWater: '#b3e5fc', sportsDrink: '#29b6f6', greenTea: '#7cb342', cannedCoffee: '#5d4037',
  bubbleTea: '#d7b899', soyMilk: '#fff8e1', beefNoodles: '#f5f5f0', plainNoodles: '#f5f5f0', cupNoodles: '#e53935',
  usbDrive: '#1f6fb5', catFood: '#ff8f00', keychain: '#1f8f4a',
  energyDrink: '#ffd600', energyGel: '#43a047', bananaPeel: '#fdd835', mysteryDrink: '#8e24aa', heavyShoes: '#546e7a',
  brunchSet: '#f2c230', latte: '#c8a17a', waffle: '#e3b062', friedRice: '#f5f5f0', friedNoodles: '#f5f5f0', dumplings: '#b5562b', wontonSoup: '#f5f5f0', sideDish: '#6d4c41',
  bread: '#e8a94e', bento: '#c62828', buffet: '#2e7d32', onigiri: '#fafafa', teaEgg: '#6d4c41',
  poop: '#794022', iceCube: '#e1f5fe', tissuePack: '#f5f5f5', condom: '#d8120e',
};

/** Who the card belongs to (the player's name and full student number). */
export interface CardInfo {
  name: string;
  id: string;
}

const KAI = "'BiauKai','Kaiti TC','DFKai-SB','STKaiti',serif";
const SANS = "'PingFang TC','Noto Sans TC',sans-serif";

export function drawYunTechMark(g:CanvasRenderingContext2D, cx: number, cy: number, r: number, ink='#1f7a6a'): void {
  g.save();
  g.translate(cx, cy);
  g.strokeStyle = ink;
  g.lineWidth = r * 0.16;
  for (let k = 0; k < 6; k++) {
    g.rotate(Math.PI / 3);
    g.beginPath();
    g.moveTo(0, r * 0.18);
    g.lineTo(r * 0.36, r * 0.55);
    g.lineTo(0, r * 0.95);
    g.lineTo(-r * 0.36, r * 0.55);
    g.closePath();
    g.stroke();
  }
  g.restore();
}

/** 雲科大學生證 front: cream card, sepia rotunda, YunTech mark, the holder's lines, photo, bottom band. */
function paintCardFront(g: CanvasRenderingContext2D, W: number, H: number, who: CardInfo, dept: string): void {
  // Cream ground, whiter toward the top right.
  const bg = g.createLinearGradient(0, H, W, 0);
  bg.addColorStop(0, '#ecd98f');
  bg.addColorStop(0.55, '#f7edc4');
  bg.addColorStop(1, '#fffdf4');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // Sepia rotunda (the campus landmark) across the left two thirds.
  g.save();
  g.globalAlpha = 0.55;
  g.fillStyle = '#d6bd68';
  g.beginPath();
  g.moveTo(30, H - 70);
  g.lineTo(30, 330);
  g.quadraticCurveTo(360, 170, 760, 300);
  g.lineTo(780, H - 70);
  g.closePath();
  g.fill();
  g.fillStyle = '#b99a45';
  g.beginPath();
  g.moveTo(30, 330);
  g.quadraticCurveTo(360, 170, 760, 300);
  g.lineTo(760, 330);
  g.quadraticCurveTo(360, 205, 30, 360);
  g.closePath();
  g.fill();
  // Colonnade: columns and dark bays under the eave.
  for (let i = 0; i < 12; i++) {
    const x = 60 + i * 60, top = 345 - Math.sin((i / 11) * Math.PI) * 60 + i * 4;
    g.fillStyle = '#a88a3c';
    g.fillRect(x, top, 34, H - 70 - top);
    g.fillStyle = '#eadb9f';
    g.fillRect(x + 34, top + 10, 26, H - 80 - top);
  }
  g.restore();
  // Trees on the right, washed out.
  g.save();
  g.globalAlpha = 0.45;
  g.fillStyle = '#e2c75a';
  for (const [x, y, r] of [[930, 200, 90], [1000, 120, 80], [860, 120, 60], [980, 300, 70]] as const) {
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.restore();
  // Header band: the mark, YunTech, the school's names.
  g.fillStyle = 'rgba(255,253,244,0.82)';
  g.fillRect(0, 26, W, 120);
  drawYunTechMark(g,170, 86, 52);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.font = "bold 50px Georgia, 'Times New Roman', serif";
  g.fillStyle = '#e8892b';
  g.fillText('Yun', 236, 104);
  const yw = g.measureText('Yun').width;
  g.fillStyle = '#1f6f68';
  g.fillText('Tech', 236 + yw, 104);
  const tw = g.measureText('Tech').width;
  g.fillStyle = '#2a2a2a';
  g.font = `bold 50px ${KAI}`;
  g.fillText('國立雲林科技大學', 236 + yw + tw + 18, 104);
  g.font = "26px Georgia, 'Times New Roman', serif";
  g.fillStyle = '#3a3a3a';
  g.fillText('National Yunlin University of Science & Technology', 236, 138);
  // 學生證 and the photo.
  g.fillStyle = '#2a2a2a';
  g.font = `bold 44px ${KAI}`;
  g.textAlign = 'center';
  g.fillText('學　生　證', 860, 226);
  g.fillStyle = '#ffffff';
  g.fillRect(745, 250, 230, 300);
  g.strokeStyle = '#cdbb7a';
  g.lineWidth = 3;
  g.strokeRect(745, 250, 230, 300);
  // The photo: 雲寶寶 in a green tank top.
  g.fillStyle = '#dfeee3';
  g.fillRect(748, 253, 224, 294);
  g.fillStyle = '#2e9e3e';
  g.beginPath(); g.ellipse(860, 560, 95, 80, 0, Math.PI, 0); g.fill();
  g.fillStyle = '#ffffff';
  g.strokeStyle = '#2a2a2a';
  g.lineWidth = 4;
  g.beginPath(); g.arc(860, 395, 82, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#2a2a2a';
  for (const dx of [-28, 28]) { g.beginPath(); g.arc(860 + dx, 395, 12, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#f4a8a8';
  for (const dx of [-50, 50]) { g.beginPath(); g.ellipse(860 + dx, 420, 13, 8, 0, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = '#2a2a2a';
  g.lineWidth = 3;
  g.beginPath(); g.arc(860, 418, 12, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
  for (const [c, a] of [['#2e9e3e', -0.45], ['#2c6fd6', 0], ['#f2c230', 0.45]] as const) {
    g.save(); g.translate(860, 318); g.rotate(a); g.fillStyle = c;
    g.beginPath(); g.ellipse(0, -26, 9, 28, 0, 0, Math.PI * 2); g.fill(); g.restore();
  }
  // The holder's lines.
  g.textAlign = 'left';
  g.fillStyle = '#1e1e1e';
  const lines: [string, string][] = [['學號', who.id], ['姓名', who.name], ['學制', programme(dept)], ['系所', dept]];
  lines.forEach(([k, v], i) => {
    const y = 300 + i * 66;
    g.font = `bold 42px ${KAI}`;
    g.fillText(`${k}：`, 120, y);
    g.font = i === 0 ? "bold 42px 'Times New Roman', serif" : `bold 42px ${KAI}`;
    g.fillText(v, 250, y, 470);
  });
  // Bottom band: orange then teal.
  g.fillStyle = '#f0a63a';
  g.fillRect(0, H - 62, 250, 62);
  g.fillStyle = '#1f7a6a';
  g.fillRect(250, H - 62, W - 250, 62);
}

/** 教師執照 (使用者 2026-12-29): a maroon band, gold lines, 雲寶寶 in a professor's glasses and tie. */
function paintTeacherCard(g: CanvasRenderingContext2D, W: number, H: number): void {
  g.fillStyle = '#fbf6e9'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#7a1f2b'; g.fillRect(0, 0, W, 170);
  g.fillStyle = '#d8b25a'; g.fillRect(0, 170, W, 12);
  drawYunTechMark(g, 100, 86, 54, '#f3dfa6');
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#fff8e4'; g.textAlign = 'left';
  g.font = `bold 92px ${KAI}`; g.fillText('教 師 執 照', 190, 118);
  g.font = "26px Georgia, 'Times New Roman', serif"; g.fillText('Teacher License', 196, 154);
  // The photo.
  g.fillStyle = '#dbe6ee'; g.fillRect(700, 226, 250, 310);
  g.save(); g.beginPath(); g.rect(700, 226, 250, 310); g.clip();
  g.fillStyle = '#2d3442'; g.beginPath(); g.ellipse(825, 552, 118, 92, 0, Math.PI, 0); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(790, 466); g.lineTo(860, 466); g.lineTo(825, 530); g.fill();
  g.fillStyle = '#b3202c'; g.beginPath(); g.moveTo(816, 474); g.lineTo(834, 474); g.lineTo(840, 536); g.lineTo(810, 536); g.fill();
  g.fillStyle = '#ffffff'; g.strokeStyle = '#2a2a2a'; g.lineWidth = 5;
  g.beginPath(); g.arc(825, 382, 88, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#2a2a2a';
  for (const dx of [-32, 32]) { g.beginPath(); g.arc(825 + dx, 380, 11, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(825 + dx, 380, 27, 0, Math.PI * 2); g.stroke(); }
  g.beginPath(); g.moveTo(820, 380); g.lineTo(830, 380); g.stroke();
  g.beginPath(); g.arc(825, 412, 14, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
  for (const [c, a] of [['#2e9e3e', -0.45], ['#2c6fd6', 0], ['#f2c230', 0.45]] as const) {
    g.save(); g.translate(825, 298); g.rotate(a); g.fillStyle = c; g.beginPath(); g.ellipse(0, -26, 10, 30, 0, 0, Math.PI * 2); g.fill(); g.restore();
  }
  g.restore();
  g.strokeStyle = '#d8b25a'; g.lineWidth = 5; g.strokeRect(700, 226, 250, 310);
  g.fillStyle = '#2a2a2a';
  ([['職稱', '教授'], ['姓名', '雲教授'], ['服務單位', '雲林科技大學'], ['效期', '永久有效']] as const).forEach(([k, v], i) => { g.font = `bold 44px ${KAI}`; g.fillText(`${k}：${v}`, 80, 272 + i * 76, 590); });
  g.fillStyle = '#7a1f2b'; g.fillRect(0, H - 46, W, 46);
}

function paintCardBack(g: CanvasRenderingContext2D, W: number, H: number): void {
  g.fillStyle = '#f8f6ee';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#26262b';
  g.fillRect(0, 70, W, 110); // magnetic stripe
  g.fillStyle = '#4a4a4a';
  g.font = `bold 34px ${SANS}`;
  g.textAlign = 'left';
  g.fillText('使用須知', 70, 260);
  g.font = `28px ${SANS}`;
  ['1. 本證限本人使用，不得轉借他人。', '2. 進出圖書館、宿舍與借用設備時請出示本證。', '3. 遺失請儘速至註冊組辦理補發。', '4. 拾獲者請送交國立雲林科技大學警衛室。'].forEach((t, i) => g.fillText(t, 70, 320 + i * 52));
  g.fillStyle = '#1f7a6a';
  g.fillRect(0, H - 40, W, 40);
}

/** 保險套包裝 (使用者 2026-12-17 手繪圖): red, a blue 「dubao」 badge ringed in white, 雲寶寶 looking up from the bottom edge. */
function paintPacket(g: CanvasRenderingContext2D): void {
  const S = 512;
  g.lineCap = g.lineJoin = 'round';
  g.fillStyle = '#d8120e'; g.fillRect(0, 0, S, S);
  // Badge: a lopsided pill, its right end a little higher.
  g.beginPath();
  g.moveTo(96, 112); g.bezierCurveTo(180, 84, 330, 70, 420, 84); g.bezierCurveTo(468, 94, 470, 124, 440, 146);
  g.bezierCurveTo(410, 176, 400, 184, 340, 184); g.lineTo(96, 190); g.bezierCurveTo(50, 188, 48, 132, 96, 112); g.closePath();
  g.fillStyle = '#1208c8'; g.fill();
  g.strokeStyle = '#f4f4f2'; g.lineWidth = 9; g.stroke();
  // Hand-drawn letters.
  g.lineWidth = 12;
  g.beginPath();
  g.moveTo(146, 100); g.lineTo(150, 172); g.moveTo(148, 152); g.ellipse(130, 154, 18, 16, 0, 0, Math.PI * 2); // d
  g.moveTo(174, 132); g.bezierCurveTo(176, 182, 204, 182, 206, 130); g.lineTo(212, 168); // u
  g.moveTo(236, 92); g.lineTo(240, 166); g.moveTo(276, 146); g.ellipse(258, 148, 18, 17, 0, 0, Math.PI * 2); // b
  g.moveTo(322, 148); g.ellipse(306, 148, 16, 15, 0, 0, Math.PI * 2); g.moveTo(322, 130); g.lineTo(330, 164); // a
  g.moveTo(376, 144); g.ellipse(358, 144, 18, 17, 0, 0, Math.PI * 2); // o
  g.stroke();
  // The three leaves.
  const ink = '#0c0c0c';
  for (const [x, y, rx, ry, a, c] of [[198, 258, 32, 12, 0.55, '#1f8f3a'], [246, 240, 17, 28, 0, '#1c35c4'], [296, 256, 32, 12, -0.55, '#f0e11c']] as const) {
    g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
    g.fillStyle = c; g.fill(); g.strokeStyle = ink; g.lineWidth = 9; g.stroke();
  }
  // The face, cut off by the bottom edge.
  g.beginPath();
  g.moveTo(118, S + 8); g.bezierCurveTo(50, 430, 66, 278, 246, 274); g.bezierCurveTo(420, 274, 452, 420, 362, S + 8);
  g.fillStyle = '#f6f6f4'; g.fill(); g.strokeStyle = ink; g.lineWidth = 10; g.stroke();
  for (const x of [174, 306]) {
    g.beginPath(); g.arc(x, 372, 27, 0, Math.PI * 2); g.fillStyle = '#8d7a70'; g.fill();
    g.beginPath(); g.arc(x - 2, 369, 24, 0, Math.PI * 2); g.fillStyle = ink; g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(x - 9, 358, 8, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(x + 9, 383, 4, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#a673b4';
  g.beginPath(); g.ellipse(134, 436, 15, 8, -0.1, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(348, 434, 18, 8, -0.15, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(214, 462); g.bezierCurveTo(240, 474, 266, 464, 280, 446); g.strokeStyle = ink; g.lineWidth = 11; g.stroke();
}

function cardTexture(paint: (g: CanvasRenderingContext2D, W: number, H: number) => void): CanvasTexture {
  const t = paintedTexture(1024, 646, (g) => paint(g, 1024, 646));
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function label(id: ItemId, bg: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const def = ITEMS[id];
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 256);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (id === 'coopProof') {
    g.strokeStyle='#93733a'; g.lineWidth=2; g.strokeRect(10,9,236,238);
    g.fillStyle='#283e38'; g.font='bold 19px '+SANS; g.fillText('員生消費合作社',128,43);
    g.font='bold 69px '+KAI; g.fillText('證明',128,114);
    g.font='18px '+SANS; g.fillText('入會股金　NT$ 500',128,175);
    g.strokeStyle=g.fillStyle='#b6382d'; g.strokeRect(181,195,40,37);
    g.font='bold 16px '+KAI; g.fillText('收訖',201,214);
    const proof = new CanvasTexture(c); proof.colorSpace=SRGBColorSpace;
    return proof;
  }
  const icon = iconOf(def.icon), { r, g: gr, b } = new Color(bg);
  if (icon) drawIcon(g, icon, 128, 98, 128, r * 0.21 + gr * 0.72 + b * 0.07 > 0.3 ? '#1d3326' : '#ffffff', 2.2);
  g.fillStyle = 'rgba(255,255,255,0.88)'; g.fillRect(0, 186, 256, 58);
  g.fillStyle = '#1d3326'; g.font = "bold 30px 'PingFang TC', sans-serif";
  g.fillText(def.name, 128, 216, 240);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Rounded-corner card 1 × 0.63, 0.02 thick, front face toward +Z. */
function roundedCard(w: number, h: number, r: number): Outline {
  const s = new Outline();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Maps shape-space UVs (x, y in metres around the centre) onto a w × h texture. */
function fitUv(g: BufferGeometry, w: number, h: number, flipX = false): void {
  const uv = g.getAttribute('uv');
  const pos = g.getAttribute('position');
  for (let i = 0; i < uv.count; i++) {
    const u = pos.getX(i) / w + 0.5;
    uv.setXY(i, flipX ? 1 - u : u, pos.getY(i) / h + 0.5);
  }
  uv.needsUpdate = true;
}

export function createItemModel(id: ItemId, who?: CardInfo): ItemModel {
  const owned: (BufferGeometry | Material | CanvasTexture)[] = [];
  const group = new Group();
  const bg = COLOR[id] ?? '#ffffff';
  const tex = label(id, bg);
  owned.push(tex);
  const mat = (color: string | number, map?: CanvasTexture): MeshStandardMaterial => {
    const m = new MeshStandardMaterial({ color: map ? 0xffffff : color, map: map ?? null, roughness: 0.55 });
    // Printed faces glow a little so the label stays readable under dim interior lights.
    if (map) { m.emissive.set(0xffffff); m.emissiveMap = map; m.emissiveIntensity = 0.45; }
    owned.push(m);
    return m;
  };
  const add = (g: BufferGeometry, m: Material | Material[], x = 0, y = 0, z = 0): Mesh => {
    owned.push(g);
    const mesh = new Mesh(g, m);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const plain = mat(bg);
  const face = mat(bg, tex);
  /** Box with the label on its front (+Z) face. */
  const labelled = (w: number, h: number, d: number, y = 0): Mesh => add(new BoxGeometry(w, h, d), [plain, plain, plain, plain, face, plain], 0, y, 0);

  switch (SHAPE[id]) {
    case 'card': {
      const W = 1, H = 0.63, T = 0.02;
      const holder = id === 'lostCard' ? { name: '王小明', id: 'B11307418' } : who ?? { name: '新鮮人', id: 'B11412000' };
      const front = cardTexture((g, w, h) => id === 'teacherCard' ? paintTeacherCard(g, w, h) : paintCardFront(g, w, h, holder, id === 'lostCard' ? '企業管理系' : department()));
      const back = cardTexture(paintCardBack);
      owned.push(front, back);
      const body = new ExtrudeGeometry(roundedCard(W, H, 0.045), { depth: T, bevelEnabled: false, curveSegments: 6 });
      body.translate(0, 0, -T / 2);
      add(body, [mat('#f4eed6'), mat('#e9e1c2')]);
      const faceGeo = new ShapeGeometry(roundedCard(W, H, 0.045), 6);
      fitUv(faceGeo, W, H);
      add(faceGeo, mat('#ffffff', front), 0, 0, T / 2 + 0.0008);
      const backGeo = new ShapeGeometry(roundedCard(W, H, 0.045), 6);
      fitUv(backGeo, W, H, true);
      add(backGeo, mat('#ffffff', back), 0, 0, -T / 2 - 0.0008).rotation.y = Math.PI;
      break;
    }
    case 'sheet': labelled(0.72, 1, 0.012); break;
    case 'book':
      labelled(0.7, 0.95, 0.12);
      add(new BoxGeometry(0.66, 0.91, 0.1), mat('#faf6ea'), 0.03, 0, 0);
      break;
    case 'bottle': {
      const glass = mat(bg);
      glass.transparent = true; glass.opacity = 0.55; glass.roughness = 0.1;
      add(new CylinderGeometry(0.17, 0.17, 0.78, 24), glass);
      add(new CylinderGeometry(0.175, 0.175, 0.34, 24, 1, true), face, 0, -0.05, 0);
      add(new CylinderGeometry(0.06, 0.17, 0.16, 20), mat(bg), 0, 0.47, 0);
      add(new CylinderGeometry(0.07, 0.07, 0.1, 16), mat('#ffffff'), 0, 0.6, 0);
      break;
    }
    case 'can':
      add(new CylinderGeometry(0.2, 0.2, 0.62, 28), [face, mat('#c0c4c8'), mat('#c0c4c8')], 0, 0, 0);
      break;
    case 'cup':
      add(new CylinderGeometry(0.24, 0.18, 0.64, 24), [face, mat('#ffffff'), mat(bg)], 0, 0, 0);
      if (id === 'bubbleTea') {
        add(new CylinderGeometry(0.025, 0.025, 0.5, 8), mat('#e53935'), 0.06, 0.45, 0).rotation.z = 0.15;
        for (let i = 0; i < 7; i++) add(new SphereGeometry(0.04, 8, 6), mat('#3e2723'), Math.cos(i) * 0.12, -0.26, Math.sin(i * 1.7) * 0.1);
      } else add(new CylinderGeometry(0.25, 0.25, 0.03, 24), mat('#f2f2f2'), 0, 0.33, 0);
      break;
    case 'carton':
      labelled(0.34, 0.6, 0.34);
      add(new CylinderGeometry(0, 0.24, 0.16, 4, 1), mat('#ffffff'), 0, 0.38, 0).rotation.y = Math.PI / 4;
      break;
    case 'bowl': {
      const china = mat('#f7f7f2');
      china.side = 2; china.roughness = 0.3;
      add(new SphereGeometry(0.42, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), china, 0, 0.14, 0);
      add(new CylinderGeometry(0.39, 0.39, 0.02, 24), mat(id === 'beefNoodles' ? '#8d4a2a' : '#e8d29a'), 0, 0.06, 0);
      if (id === 'beefNoodles') for (let i = 0; i < 3; i++) add(new BoxGeometry(0.14, 0.05, 0.1), mat('#5d2f1b'), Math.cos(i * 2) * 0.18, 0.09, Math.sin(i * 2) * 0.18);
      add(new BoxGeometry(0.03, 0.03, 0.8), mat('#c8a36a'), 0.1, 0.2, 0).rotation.x = 0.4; // chopsticks
      break;
    }
    case 'bun':
      add(new SphereGeometry(0.42, 24, 16), face, 0, 0, 0).scale.set(1, 0.62, 1);
      break;
    case 'cube':
      add(new BoxGeometry(.68, .68, .68), plain, 0, 0, 0);
      break;
    case 'box':
      add(new BoxGeometry(0.9, 0.22, 0.62), mat('#212121'), 0, -0.04, 0);
      add(new BoxGeometry(0.92, 0.06, 0.64), [plain, plain, face, plain, plain, plain], 0, 0.1, 0);
      break;
    case 'rice': {
      const tri = add(new CylinderGeometry(0.48, 0.48, 0.22, 3), mat('#fafafa'), 0, 0, 0);
      tri.rotation.x = Math.PI / 2;
      add(new BoxGeometry(0.34, 0.36, 0.24), mat('#1b3a2b'), 0, -0.2, 0);
      break;
    }
    case 'broom':
    case 'mop': {
      // Long stick (scaled to fit the view), head at the bottom.
      add(new CylinderGeometry(0.025, 0.025, 1.1, 8), mat('#c9a46a'), 0, 0.15, 0);
      if (SHAPE[id] === 'broom') add(new CylinderGeometry(0.05, 0.22, 0.32, 10).scale(1, 1, 0.45), mat('#d9b84a'), 0, -0.55, 0);
      else add(new CylinderGeometry(0.16, 0.22, 0.28, 12), mat('#e8e6df'), 0, -0.55, 0);
      break;
    }
    case 'packet': {
      // A flat square sachet, the print on both sides.
      const c = document.createElement('canvas');
      c.width = c.height = 512;
      paintPacket(c.getContext('2d')!);
      const print = new CanvasTexture(c);
      print.colorSpace = SRGBColorSpace;
      print.anisotropy = 4;
      owned.push(print);
      const body = new ExtrudeGeometry(roundedCard(0.84, 0.84, 0.03), { depth: 0.02, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -0.01);
      add(body, plain);
      const shown = mat('#ffffff', print);
      const front = new ShapeGeometry(roundedCard(0.84, 0.84, 0.03), 4);
      fitUv(front, 0.84, 0.84);
      add(front, shown, 0, 0, 0.026);
      const reverse = new ShapeGeometry(roundedCard(0.84, 0.84, 0.03), 4);
      fitUv(reverse, 0.84, 0.84);
      add(reverse, shown, 0, 0, -0.026).rotation.y = Math.PI;
      break;
    }
    case 'keyring': {
      const steel = mat('#c9ced3');
      steel.metalness = 0.65; steel.roughness = 0.3;
      if (id === 'formulaKey') {
        add(new TorusGeometry(.14,.023,8,24),steel,0,.39,0);
        add(new BoxGeometry(.39,.35,.105),plain,0,.13,0);
        add(new BoxGeometry(.12,.5,.05),steel,0,-.28,0);
        for (const y of [-.24,-.4,-.49]) add(new BoxGeometry(.08,.06,.05),steel,.085,y,0);
        break;
      }
      add(new TorusGeometry(0.2, 0.022, 10, 32), steel, 0, 0.42, 0);
      add(new TorusGeometry(0.05, 0.014, 8, 20), steel, 0, 0.2, 0).rotation.y = Math.PI / 2;
      add(new ExtrudeGeometry(roundedCard(0.56, 0.62, 0.1), { depth: 0.05, bevelEnabled: false, curveSegments: 6 }).translate(0, -0.16, -0.025), plain);
      add(new BoxGeometry(0.46, 0.46, 0.004), [plain, plain, plain, plain, face, face], 0, -0.18, 0).scale.z = 14; // the label on both faces
      break;
    }
    case 'usb': {
      // A USB stick lying along x: a blue rounded body with a grey cap end and key ring, a written label, and the metal
      // plug with its two square windows and the dark tongue inside.
      const blue = mat(bg), dark = mat('#263238'), metal = mat('#c9ced3');
      metal.metalness = 0.65; metal.roughness = 0.3;
      const slab = (w: number, h: number, d: number): BufferGeometry =>
        new ExtrudeGeometry(roundedCard(w, h, 0.07), { depth: d - 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 3, curveSegments: 6 }).translate(0, 0, -(d - 0.04) / 2);
      add(slab(0.6, 0.3, 0.14), blue, 0.12, 0, 0);
      add(slab(0.12, 0.31, 0.15), dark, 0.4, 0, 0);
      add(new TorusGeometry(0.075, 0.014, 8, 24), metal, 0.53, 0, 0);
      add(new BoxGeometry(0.3, 0.2, 0.075), metal, -0.33, 0, 0);
      add(new BoxGeometry(0.004, 0.17, 0.045), dark, -0.481, 0, 0);
      for (const y of [-0.045, 0.045]) for (const z of [-1, 1]) add(new BoxGeometry(0.05, 0.045, 0.002), dark, -0.37, y, z * 0.0385);
      const note = document.createElement('canvas');
      note.width = 256; note.height = 112;
      const g = note.getContext('2d')!;
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 112);
      g.fillStyle = '#1f6fb5'; g.fillRect(0, 92, 256, 20);
      g.fillStyle = '#1d2b33'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `bold 48px ${SANS}`; g.fillText('阿凱 32GB', 128, 48, 240);
      const noteTex = new CanvasTexture(note);
      noteTex.colorSpace = SRGBColorSpace;
      owned.push(noteTex);
      add(new BoxGeometry(0.4, 0.175, 0.003), [dark, dark, dark, dark, mat('#ffffff', noteTex), blue], 0.1, 0, 0.0715);
      break;
    }
    case 'egg':
      add(new SphereGeometry(0.3, 20, 14), mat('#6d4c41'), 0, 0, 0).scale.set(1, 1.3, 1);
      break;
  }
  return {
    group,
    dispose() {
      group.removeFromParent();
      for (const o of owned) o.dispose();
    },
  };
}

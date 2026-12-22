import { isTouchDevice } from '../input/touchBridge';

const TOUCH = isTouchDevice();

/** Key and mouse wording → the touch button that does the same. First match wins, in order. */
const SWAPS: readonly (readonly [RegExp, string])[] = [
  [/ *· *Q 結束/g, ''],
  [/（方向鍵＋Space）/g, ''],
  [/（快捷欄選空格時，左鍵也可以）/g, ''],
  [/按 (\d)（或左鍵用第 1 格）使用/g, '點下方的道具格使用'],
  [/按住 ?(?:Space|空白鍵)/g, '按住「⤴跳」'],
  [/按 ?(?:Space|空白鍵)/g, '按「⤴跳」'],
  [/，?滑鼠瞄準/g, '滑動畫面瞄準'],
  [/按 F 出拳/g, '點「出拳」'],
  [/按 G 開導航/g, '照著導航線走'],
  [/按 P 查看/g, '點一下查看'],
  [/W A S D 控制方向/g, '搖桿控制方向'],
];

/** Text shown on a phone or tablet: names the touch buttons instead of keys. Unchanged on desktop. */
export function touchText(s: string): string {
  return TOUCH ? SWAPS.reduce((t, [from, to]) => t.replace(from, to), s) : s;
}

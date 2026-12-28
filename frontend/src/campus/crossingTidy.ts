import type { CampusData, CampusRoad } from './campusTypes';

/**
 * 車道上的磁磚（使用者 2026-12-28）：步道的磁磚鋪到柏油上的幾處拿掉。那幾段改成 `hidden`，地圖和導航照走，只是不再鋪面。
 * One entry per stretch between two neighbouring vertices; `keep`: metres of paving left at each end, up to the kerb.
 * `ramp`: the kerb stays lowered, for the 斑馬線 beside it. `drop`: off the map and routing too (another path joins the same ends).
 */
const LIFT: readonly { a: readonly [number, number]; b: readonly [number, number]; keep?: readonly [number, number]; ramp?: boolean; drop?: boolean }[] = [
  { a: [-87, -303], b: [-77.4, -295.2] }, { a: [-87, -303], b: [-96.7, -294.3] }, // 中央南北路 × 北環路
  { a: [142.8, -335.9], b: [134, -344] }, { a: [127.7, -332.2], b: [134, -344] }, // 東側路 × 北環路
  { a: [341.1, -189.9], b: [349.5, -185.9] }, // 東環路口的龍潭路
  { a: [149.6, -240.4], b: [143.8, -239.5] }, // 工程學院前
  { a: [-70.8, -148.8], b: [-67.1, -131.9], keep: [5.45, 1.7] }, // 管院北環路東口
  // 使用者 2026-12-29：
  { a: [39, -332.9], b: [40.9, -324.6], keep: [4.3, 0], ramp: true }, { a: [40.9, -324.6], b: [42.7, -316.9], keep: [0, 3.7], ramp: true }, // 噴水池旁的北環路
  { a: [162.8, -119.5], b: [164.1, -114.2], drop: true }, { a: [164.1, -114.2], b: [168.6, -115.3], drop: true }, // 龍潭路口西南角草地上的彎道
  { a: [-241.3, -40.3], b: [-240, -37] }, { a: [-240, -37], b: [-237.7, -37.4] }, { a: [-237.7, -37.4], b: [-238.4, -40.1] }, // 龍潭路機車停車格裡的迴轉
  { a: [-238.4, -40.1], b: [-238.8, -42.5], keep: [0, 1.8] },
];
/** 重複疊在一起的斑馬線：北側車道接東環路口那條（使用者 2026-12-28）。 */
const NO_ZEBRA: readonly [number, number] = [332.4, -317.7];
/** 東環路口畫到龍潭路車道上的斑馬線（使用者 2026-12-29）。 */
const LONGTAN_MOUTH: readonly [number, number] = [349.5, -185.9];
/** 中央南北路的南端：最後一小段的圓頭凸到活動中心前的馬路上（使用者 2026-12-29）。 */
const AXIS_END: readonly [number, number] = [100.9, 114.4];

export function tidyCrossings(campus: CampusData): void {
  for (const { a, b, keep = [0, 0], ramp, drop } of LIFT) {
    const is = (r: CampusRoad, i: number, [x, z]: readonly [number, number]): boolean => Math.hypot(r.points[i]! - x, r.points[i + 1]! - z) < 0.3;
    let done = false;
    campus.roads = campus.roads.flatMap((r) => {
      if (r.kind !== 'walkway' || done) return [r];
      const p = r.points;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const forward = is(r, i, a) && is(r, i + 2, b);
        if (!forward && !(is(r, i, b) && is(r, i + 2, a))) continue;
        done = true;
        const [k0, k1] = forward ? keep : [keep[1], keep[0]], len = Math.hypot(p[i + 2]! - p[i]!, p[i + 3]! - p[i + 1]!);
        const on = (s: number): [number, number] => [p[i]! + ((p[i + 2]! - p[i]!) * s) / len, p[i + 1]! + ((p[i + 3]! - p[i + 1]!) * s) / len];
        const s = on(k0), e = on(len - k1);
        const before = [...p.slice(0, i + 2), ...(k0 ? s : [])], after = [...(k1 ? e : []), ...p.slice(i + 2)];
        return [
          ...(before.length >= 4 ? [{ ...r, noBollards: r.noBollards || !drop, points: before }] : []),
          ...(drop ? [] : [{ ...r, hidden: true, noBollards: true, ...(ramp || (k0 && k1) ? { crossing: true } : {}), points: [...s, ...e] }]),
          ...(after.length >= 4 ? [{ ...r, noBollards: r.noBollards || !drop, points: after }] : []),
        ];
      }
      return [r];
    });
    if (!done) console.warn('車道上的磁磚：找不到步道', a, b);
  }
  const lane = campus.roads.find((r) => r.kind === 'service' && Math.hypot(r.points[r.points.length - 2]! - 326.6, r.points[r.points.length - 1]! + 321.6) < 0.6 && r.points.length > 10);
  if (lane) lane.noZebra = [...NO_ZEBRA];
  else console.warn('重疊的斑馬線：找不到車道');
  const at = (r: CampusRoad, i: number, [x, z]: readonly [number, number]): boolean => Math.hypot(r.points[i]! - x, r.points[i + 1]! - z) < 0.3;
  const east = campus.roads.find((r) => r.kind === 'service' && at(r, 0, LONGTAN_MOUTH));
  if (east) east.noZebra = [...(east.noZebra ?? []), ...LONGTAN_MOUTH];
  else console.warn('龍潭路上的斑馬線：找不到東環路');
  const axis = campus.roads.find((r) => r.kind === 'walkway' && r.points.length > 4 && at(r, r.points.length - 2, AXIS_END));
  if (axis) axis.points = axis.points.slice(0, -2);
  else console.warn('活動中心前的磁磚：找不到中央南北路');
}

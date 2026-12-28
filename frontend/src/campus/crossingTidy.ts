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
  { a: [50.8, -170.5], b: [62.2, -108.1], keep: [59.2, 0], ramp: true }, // 紅磚道對面，龍潭路斑馬線底下
];
/** 重複疊在一起的斑馬線：北側車道接東環路口那條（使用者 2026-12-28）。 */
const NO_ZEBRA: readonly [number, number] = [332.4, -317.7];
/** 東環路口畫到龍潭路車道上的斑馬線（使用者 2026-12-29）。 */
const LONGTAN_MOUTH: readonly [number, number] = [349.5, -185.9];
/** 中央南北路的南端：最後一小段的圓頭凸到活動中心前的馬路上（使用者 2026-12-29）。 */
const AXIS_END: readonly [number, number] = [100.9, 114.4];

/** 中央南北路的北端：龍潭路上和路口的兩格紅磚拿掉（兩格 16 m），中間留一小段灰步道接人行道旁的步道（使用者 2026-12-29）。 */
const AXIS_START: readonly [number, number] = [62.4, -105.4], AXIS_JOIN: readonly [number, number] = [65, -93.5], AXIS_CUT = 16;
/** 龍潭路機車停車格往停車場的兩條並排步道合成一條，鋪到停車格邊為止（使用者 2026-12-29）。 */
const TWIN = { start: [-189.4, -107.1], line: [[-188.4, -107.3], [-182.2, -75.6], [-178.4, -55.6], [-177, -48.4]], lane: [-183.3, -75.4], width: 4.3 } as const;
/** 往管院的草地步道：西邊那條岔路拿掉，只留東邊的（使用者 2026-12-29）。 */
const FORK = { start: [-112.3, -68.1], from: [-123.6, -83.3], to: [-117.9, -81.2] } as const;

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
  if (axis && at(axis, 0, AXIS_START) && at(axis, 2, AXIS_JOIN)) {
    const p = axis.points, a = [p[0]!, p[1]!], j = [p[2]!, p[3]!], len = Math.hypot(p[4]! - j[0]!, p[5]! - j[1]!);
    const t = (AXIS_CUT - Math.hypot(j[0]! - a[0]!, j[1]! - a[1]!)) / len, cut = [j[0]! + (p[4]! - j[0]!) * t, j[1]! + (p[5]! - j[1]!) * t];
    campus.roads.push({ ...axis, width: 3, hidden: true, crossing: true, noBollards: true, points: [...a, ...j] }, { ...axis, width: 3, noBollards: true, points: [...j, ...cut] });
    axis.points = [...cut, ...p.slice(4)];
  } else console.warn('紅磚道北端：找不到中央南北路的起點');
  const twin = campus.roads.find((r) => r.kind === 'walkway' && r.points.length === 10 && at(r, 0, TWIN.start));
  if (twin) {
    const [top, mid, edge, end] = TWIN.line;
    // The lawn path it leaves from passes through the same spot, so the two join for the navigation.
    for (const r of campus.roads) if (r !== twin && r.kind === 'walkway') for (let i = 0; i < r.points.length; i += 2) if (at(r, i, TWIN.start)) r.points.splice(i, 2, ...top);
    const hide = { ...twin, hidden: true, noBollards: true };
    campus.roads.push({ ...hide, width: TWIN.width, points: [...edge, ...end] }, { ...hide, width: 2, points: [...mid, ...TWIN.lane] });
    Object.assign(twin, { width: TWIN.width, noBollards: true, points: [...top, ...mid, ...edge] });
  } else console.warn('並排的步道：找不到');
  const fork = campus.roads.find((r) => r.kind === 'walkway' && at(r, 0, FORK.start));
  const vertex = (p: readonly [number, number]): number => { for (let i = 0; fork && i < fork.points.length; i += 2) if (at(fork, i, p)) return i; return -1; };
  const f0 = vertex(FORK.from), f1 = vertex(FORK.to);
  if (fork && f0 > 0 && f1 > f0) fork.points = [...fork.points.slice(0, f0), ...fork.points.slice(f1 + 2)];
  else console.warn('草地步道的岔路：找不到');
}

import type { ReactNode } from 'react';

/**
 * The drawn characters of the club stages: thick ink outlines like 雲寶寶 has in the game, rubber-hose arms that follow the hands.
 * A figure's origin is its hips; the head is about 250 above, the feet 190 below.
 */
export const INK = '#26302a';
export type Mood = 'smile' | 'open' | 'grit' | 'sad' | 'smug' | 'wow' | 'closed';
export type Pt = readonly [number, number];
export interface Pose {
  /** Left and right hand (on screen), from the hips. */
  hands: readonly [Pt, Pt];
  feet?: readonly [Pt, Pt];
  /** Degrees the body leans, and how far it sinks (crouch) or rises. */
  lean?: number;
  dy?: number;
}
export interface Look { shirt: string; pants: string; hair: string; style?: 'short' | 'spiky' | 'side' | 'long'; skin?: string; glasses?: boolean; band?: string }
export const REST: Pose = { hands: [[-104, -24], [104, -24]], feet: [[-40, 190], [40, 190]] };

/** Moves pose `a` towards `b` by `k` (0–1): call each frame for a springless follow. */
export function blend(a: Pose, b: Pose, k: number): Pose {
  const m = (p: number, q: number): number => p + (q - p) * k;
  const pt = (p: Pt, q: Pt): Pt => [m(p[0], q[0]), m(p[1], q[1])];
  const fa = a.feet ?? REST.feet!, fb = b.feet ?? REST.feet!;
  return { hands: [pt(a.hands[0], b.hands[0]), pt(a.hands[1], b.hands[1])], feet: [pt(fa[0], fb[0]), pt(fa[1], fb[1])], lean: m(a.lean ?? 0, b.lean ?? 0), dy: m(a.dy ?? 0, b.dy ?? 0) };
}

/** A two-part limb from `a` to `b`, bending towards `side`. */
function limb(a: Pt, b: Pt, len: number, side: number): string {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
  const bend = Math.sqrt(Math.max(0, (len / 2) ** 2 - (d / 2) ** 2)) * 1.35 * side;
  return `M${a[0]} ${a[1]}Q${(a[0] + b[0]) / 2 - (dy / d) * bend} ${(a[1] + b[1]) / 2 + (dx / d) * bend} ${b[0]} ${b[1]}`;
}
function Limb({ d, w, color }: { d: string; w: number; color: string }): ReactNode {
  return <g fill="none" strokeLinecap="round" strokeLinejoin="round"><path d={d} stroke={INK} strokeWidth={w + 13} /><path d={d} stroke={color} strokeWidth={w} /></g>;
}

function Face({ mood, big }: { mood: Mood; big?: boolean }): ReactNode {
  const ex = big ? 34 : 30, ey = big ? -2 : 6, my = big ? 34 : 38;
  const eye = (s: number): ReactNode => {
    if (mood === 'closed' || mood === 'open') return <path key={s} d={`M${s * ex - 13} ${ey + 4}Q${s * ex} ${ey - 13} ${s * ex + 13} ${ey + 4}`} fill="none" stroke={INK} strokeWidth="7" strokeLinecap="round" />;
    if (mood === 'grit') return <path key={s} d={`M${s * (ex + 12)} ${ey - 10}L${s * (ex - 9)} ${ey}L${s * (ex + 12)} ${ey + 9}`} fill="none" stroke={INK} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />;
    if (mood === 'smug') return <g key={s}><circle cx={s * ex} cy={ey + 3} r="9" fill={INK} /><path d={`M${s * ex - 14} ${ey - 7}H${s * ex + 14}`} stroke={INK} strokeWidth="7" strokeLinecap="round" /></g>;
    return <ellipse key={s} cx={s * ex} cy={ey} rx={mood === 'wow' ? 11 : 9} ry={mood === 'wow' ? 13 : big ? 14 : 10} fill={INK} />;
  };
  const line = { fill: 'none', stroke: INK, strokeWidth: 7, strokeLinecap: 'round' as const };
  return (
    <g>
      {eye(-1)}{eye(1)}
      {mood === 'open' && <path d={`M-24 ${my - 8}H24Q22 ${my + 24} 0 ${my + 24}T-24 ${my - 8}Z`} fill="#a63232" stroke={INK} strokeWidth="6" strokeLinejoin="round" />}
      {mood === 'wow' && <ellipse cx="0" cy={my + 4} rx="11" ry="15" fill="#a63232" stroke={INK} strokeWidth="6" />}
      {mood === 'grit' && <path d={`M-20 ${my - 4}H20V${my + 12}H-20ZM-7 ${my - 4}V${my + 12}M7 ${my - 4}V${my + 12}`} fill="#fff" stroke={INK} strokeWidth="5" strokeLinejoin="round" />}
      {mood === 'sad' && <path d={`M-17 ${my + 12}Q0 ${my - 8} 17 ${my + 12}`} {...line} />}
      {mood === 'smug' && <path d={`M-16 ${my + 6}Q8 ${my + 10} 22 ${my - 6}`} {...line} />}
      {(mood === 'smile' || mood === 'closed') && <path d={`M-19 ${my - 4}Q0 ${my + 18} 19 ${my - 4}`} {...line} />}
    </g>
  );
}

const HAIR = {
  short: 'M-88 -4C-92 -78 -40 -98 6 -94C62 -92 92 -52 86 -4C74 -30 52 -46 18 -42C-24 -36 -66 -34 -88 -4Z',
  side: 'M-88 4C-98 -72 -46 -100 8 -96C66 -94 96 -50 88 8C80 -14 70 -28 60 -36C20 -14 -40 -20 -62 -38C-76 -28 -84 -12 -88 4Z',
  spiky: 'M-88 0L-104 -36L-78 -42L-84 -84L-46 -74L-34 -114L0 -84L34 -114L46 -74L84 -84L78 -42L104 -36L88 0C70 -28 40 -40 0 -38S-70 -28 -88 0Z',
  long: 'M-88 6C-98 -72 -46 -100 0 -98C48 -100 98 -70 88 6C74 -22 44 -46 4 -44C-40 -42 -74 -24 -88 6Z',
} as const;

export interface FigureProps {
  x: number; y: number; s?: number;
  /** Mirrors the figure. */
  flip?: boolean;
  pose?: Pose;
  mood?: Mood;
  /** Drawn over the body, under the arms (a guitar); and at each hand. */
  hold?: ReactNode;
  inHands?: readonly [ReactNode, ReactNode];
  /** Only down to the waist (behind a table). */
  bust?: boolean;
  /** A shorter trunk and legs (熱舞社，使用者 2026-12-25); the feet stay where they were. */
  short?: boolean;
}
const TRUNK = 48, LEG = 56; // what `short` takes off
/** The pose on a short body: hands come down with the shoulders, feet up. */
function shorten(p: Pose): Pose {
  const hand = (h: Pt): Pt => [h[0], h[1] + TRUNK * Math.max(0, Math.min(1, -h[1] / 140))], foot = (f: Pt): Pt => [f[0], f[1] - LEG];
  const feet = p.feet ?? REST.feet!;
  return { ...p, hands: [hand(p.hands[0]), hand(p.hands[1])], feet: [foot(feet[0]), foot(feet[1])], dy: (p.dy ?? 0) * 0.7 };
}

export function Person({ x, y: y0, s = 1, flip, pose: asked = REST, mood = 'smile', hold, inHands, bust, look, short }: FigureProps & { look: Look }): ReactNode {
  const pose = short ? shorten(asked) : asked, y = short ? y0 + LEG * s : y0, T = short ? TRUNK : 0, L = short ? LEG : 0;
  const skin = look.skin ?? '#f1c9a5', feet = pose.feet ?? REST.feet!, hair = look.style ?? 'short';
  return (
    <g transform={`translate(${x} ${y + (pose.dy ?? 0) * s}) scale(${flip ? -s : s} ${s})`}>
      {!bust && feet.map((f, i) => { const o = i ? 1 : -1, foot: Pt = [f[0], f[1] - (pose.dy ?? 0)]; return <g key={i}><Limb d={limb([o * 30, -8], foot, 200 - L, -o)} w={34} color={look.pants} /><ellipse cx={foot[0] + o * 9} cy={foot[1] + 8} rx="33" ry="16" fill="#fff" stroke={INK} strokeWidth="7" /></g>; })}
      <g transform={`rotate(${pose.lean ?? 0})`}>
        {hair === 'long' && <path transform={`translate(0 ${T})`} d="M-94 -262C-108 -170 -98 -120 -72 -116H72C98 -120 108 -170 94 -262Z" fill={look.hair} stroke={INK} strokeWidth="8" strokeLinejoin="round" />}
        <path d={`M-60 ${T - 160}Q0 ${T - 188} 60 ${T - 160}L68 2Q0 28 -68 2Z`} fill={look.shirt} stroke={INK} strokeWidth="8" strokeLinejoin="round" />
        <g transform={`translate(0 ${T - 248})`}>
          <circle r="86" fill={skin} stroke={INK} strokeWidth="8" />
          <ellipse cx="-50" cy="30" rx="13" ry="8" fill="#ee9a86" opacity=".65" /><ellipse cx="50" cy="30" rx="13" ry="8" fill="#ee9a86" opacity=".65" />
          <Face mood={mood} />
          <path d={HAIR[hair]} fill={look.hair} stroke={INK} strokeWidth="8" strokeLinejoin="round" />
          {look.band && <path d="M-84 -26Q0 -58 84 -26L82 -46Q0 -78 -82 -46Z" fill={look.band} stroke={INK} strokeWidth="6" strokeLinejoin="round" />}
          {look.glasses && <g fill="rgba(255,255,255,.35)" stroke={INK} strokeWidth="6"><circle cx="-30" cy="6" r="22" /><circle cx="30" cy="6" r="22" /><path d="M-8 4H8" /></g>}
        </g>
        {hold}
        {pose.hands.map((h, i) => { const o = i ? 1 : -1; return <g key={i}><Limb d={limb([o * 58, T - 140], h, 172, -o)} w={30} color={look.shirt} /><circle cx={h[0]} cy={h[1]} r="22" fill={skin} stroke={INK} strokeWidth="7" />{inHands?.[i] && <g transform={`translate(${h[0]} ${h[1]})`}>{inHands[i]}</g>}</g>; })}
      </g>
    </g>
  );
}

/** You: 雲寶寶, with the three leaves and the green shirt. */
export function Yun({ x, y: y0, s = 1, pose: asked = REST, mood = 'smile', inHands, short }: FigureProps): ReactNode {
  const pose = short ? shorten(asked) : asked, y = short ? y0 + LEG * s : y0, T = short ? TRUNK : 0, L = short ? LEG : 0;
  const feet = pose.feet ?? REST.feet!, W = '#fdfdf8';
  const leaf = (r: number, c: string, h: number): ReactNode => <path transform={`rotate(${r}) translate(0 -90)`} d={`M0 0C-24 ${-h * 0.4} -16 ${-h * 0.85} 0 ${-h}C16 ${-h * 0.85} 24 ${-h * 0.4} 0 0Z`} fill={c} stroke={INK} strokeWidth="8" strokeLinejoin="round" />;
  return (
    <g transform={`translate(${x} ${y + (pose.dy ?? 0) * s}) scale(${s})`}>
      {feet.map((f, i) => { const o = i ? 1 : -1, foot: Pt = [f[0], f[1] - (pose.dy ?? 0)]; return <g key={i}><Limb d={limb([o * 32, 0], foot, 200 - L, -o)} w={36} color={W} /><ellipse cx={foot[0] + o * 6} cy={foot[1] + 8} rx="32" ry="18" fill={W} stroke={INK} strokeWidth="8" /></g>; })}
      <g transform={`rotate(${pose.lean ?? 0})`}>
        <path d="M-62 -28L-68 34Q-34 46 0 26Q34 46 68 34L62 -28Z" fill="#26282c" stroke={INK} strokeWidth="8" strokeLinejoin="round" />
        <path d={`M-56 ${T - 152}Q0 ${T - 176} 56 ${T - 152}L66 -24Q0 -4 -66 -24Z`} fill="#2f9a4a" stroke={INK} strokeWidth="8" strokeLinejoin="round" />
        <path d="M-65 -32Q0 -10 65 -32" fill="none" stroke="#ef9a2e" strokeWidth="10" />
        <g transform={`translate(0 ${T - 248})`}>
          {leaf(-34, '#f2c230', 62)}{leaf(34, '#4caf50', 62)}{leaf(0, '#2f6fd0', 78)}
          <circle r="102" fill={W} stroke={INK} strokeWidth="9" />
          <ellipse cx="-62" cy="30" rx="17" ry="10" fill="#f4a9a0" /><ellipse cx="62" cy="30" rx="17" ry="10" fill="#f4a9a0" />
          <Face mood={mood} big />
        </g>
        {pose.hands.map((h, i) => { const o = i ? 1 : -1; return <g key={i}><Limb d={limb([o * 54, T - 132], h, 166, -o)} w={30} color={W} /><circle cx={h[0]} cy={h[1]} r="24" fill={W} stroke={INK} strokeWidth="8" />{inHands?.[i] && <g transform={`translate(${h[0]} ${h[1]})`}>{inHands[i]}</g>}</g>; })}
      </g>
    </g>
  );
}

/** An acoustic guitar held across the body (origin: the sound hole). */
export function GuitarBody({ color = '#c77b30', electric }: { color?: string; electric?: boolean }): ReactNode {
  return (
    <g transform="rotate(68)" stroke={INK} strokeWidth="8" strokeLinejoin="round">
      <path d="M-11 -30V-190H11V-30Z" fill="#4a2c17" /><path d="M-17 -190L-14 -238H14L17 -190Z" fill="#33200f" />
      {electric
        ? <path d="M-52 -34C-70 -70 -30 -58 -16 -34H16C30 -58 70 -70 50 -30C40 0 70 30 58 62C40 96 -40 96 -58 62C-70 30 -40 0 -52 -34Z" fill={color} />
        : <path d="M0 -46C44 -46 50 -16 40 6C80 30 66 96 0 96S-80 30 -40 6C-50 -16 -44 -46 0 -46Z" fill={color} />}
      {electric ? <path d="M-22 8H22M-22 34H22" fill="none" /> : <circle cy="16" r="16" fill={INK} stroke="none" />}
      <path d="M-5 -186V56M5 -186V56" stroke="#f3efe2" strokeWidth="2" fill="none" />
    </g>
  );
}

/** Heads along the bottom of the screen: the fuller `heat` (0–1), the more of them there are and the higher their arms. */
export function Crowd({ heat, color = '#2b1426' }: { heat: number; color?: string }): ReactNode {
  return (
    <svg className="cl-crowd" viewBox="0 0 1280 170" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {Array.from({ length: 16 }, (_, i) => {
        const d = Math.abs(i - 7.5), mid = d < 4.5, here = mid ? 0 : heat * 9 > (12 - d) * 1.6 || d > 6 ? 1 : 0;
        const up = heat > 0.35 + (i % 4) * 0.12;
        return (
          <g key={i} style={{ transform: `translateY(${here ? 0 : 200}px)`, transition: 'transform .6s' }}>
            <g className="cl-bob" style={{ animationDelay: `${-(i % 3) * 0.13}s` }} fill={color} stroke={color} strokeWidth="20" strokeLinecap="round">
              <circle cx={i * 85} cy={104 + (i % 3) * 12} r="34" stroke="none" /><path d={`M${i * 85 - 44} 190Q${i * 85} 116 ${i * 85 + 44} 190Z`} />
              {up && <path d={`M${i * 85 - 46} 160L${i * 85 - 54} 62M${i * 85 + 46} 160L${i * 85 + 54} 62`} fill="none" />}
            </g>
          </g>
        );
      })}
    </svg>
  );
}

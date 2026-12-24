import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useKeys } from '../storyGames';
import { TOUCH } from '../touch';
import { INK, Person, type Pose } from './people';
import { clock, snd } from './sound';
import { Actors, Backdrop, ClubStage, Keys, Pad, Pop, useLoop, type ClubEnd, type PlayProps, type Word } from './stage';

/**
 * 桌球社：table tennis against the president, seen from behind your paddle. The ball flies, bounces and rises; your paddle returns it
 * when it gets there, and where it hits the paddle is where it goes. 殺球 a high ball, 切球 to bend it away.
 * Table: x across (−0.76…0.76 m), z from your edge (0) to the far one (2.74), y above it.
 */
const HALF = 0.76, LEN = 2.74, ME_Z = -0.12, AI_Z = LEN + 0.12, REACH = 0.24;
const WIN = 5;
type Kind = 'drive' | 'lob' | 'smash' | 'cut' | 'serve';
interface Shot {
  by: 'me' | 'ai'; kind: Kind; t0: number;
  /** To the bounce and from there to the receiver (s). */
  t1: number; t2: number;
  x0: number; z0: number; y0: number; x1: number; z1: number; x2: number; z2: number;
  peak: number; bounce: number; bounced: boolean; out: boolean; net: boolean;
}
const at = (s: Shot, t: number): { x: number; y: number; z: number } => {
  const u = (t - s.t0) / s.t1;
  if (u < 1) {
    if (s.net && u > 0.5) { const k = (u - 0.5) * 2; return { x: s.x0 + (s.x1 - s.x0) * 0.5, z: LEN / 2 + (s.by === 'me' ? -0.04 - k * 0.12 : 0.04 + k * 0.12), y: 0.1 * (1 - k * k) }; }
    return { x: s.x0 + (s.x1 - s.x0) * u, z: s.z0 + (s.z1 - s.z0) * u, y: s.y0 * (1 - u) + s.peak * 4 * u * (1 - u) };
  }
  if (s.net) return { x: (s.x0 + s.x1) / 2, z: LEN / 2 + (s.by === 'me' ? -0.16 : 0.16), y: 0 };
  const v = (t - s.t0 - s.t1) / s.t2;
  return { x: s.x1 + (s.x2 - s.x1) * v, z: s.z1 + (s.z2 - s.z1) * v, y: s.out && v > 0 ? -v * 1.4 : Math.max(-1, s.bounce * 4 * 0.62 * v * (1.25 - v) * 1.28) };
};
// The camera behind your edge of the table.
const F = 610, scaleAt = (z: number): number => F / (z + 1.52);
const P = (x: number, y: number, z: number): [number, number] => { const s = scaleAt(z); return [350 + x * s, 168 + (1.0 - y) * s]; };

function Play({ run, paused, end }: PlayProps): ReactNode {
  const g = useRef({
    now: 0, me: 0, want: null as number | null, left: false, right: false, ai: 0, shot: null as Shot | null, next: 0.8, server: 'me' as 'me' | 'ai', serves: 0,
    pts: { me: 0, ai: 0 }, rally: 0, best: 0, smashes: 0, press: { k: 'smash' as 'smash' | 'cut', at: -9 }, meSwing: -9, aiSwing: -9, over: false, trail: [] as { x: number; y: number; z: number }[], aiErr: 0, down: 0,
  }).current;
  const [word, setWord] = useState<Word | null>(null);
  const say = (text: string, cls = '', x = 50, y = 14): void => setWord({ text, cls, n: Math.random(), x, y });

  const point = (who: 'me' | 'ai', why: string, now: number): void => {
    g.pts[who]++;
    g.shot = null;
    g.best = Math.max(g.best, g.rally);
    say(why, who === 'me' ? '' : 'miss');
    if (who === 'me') { snd.good(undefined, 0.8); if (g.rally > 5) snd.cheer(undefined, 0.7); } else snd.bad();
    g.rally = 0;
    g.serves++;
    if (g.serves % 2 === 0) g.server = g.server === 'me' ? 'ai' : 'me';
    g.next = now + 1.5;
    const { me, ai } = g.pts;
    if ((me >= WIN || ai >= WIN) && Math.abs(me - ai) >= 2 || me >= 9 || ai >= 9) { g.over = true; g.down = now; }
  };
  const shoot = (by: 'me' | 'ai', kind: Kind, from: { x: number; y: number }, aim: number, now: number): void => {
    const pace = Math.max(0.68, 1 - g.rally * 0.028), mine = by === 'me';
    const spec = { drive: [0.52, 0.4, 0.2, 0.3], serve: [0.62, 0.46, 0.2, 0.28], lob: [0.82, 0.66, 0.62, 0.62], smash: [0.3, 0.24, 0.03, 0.24], cut: [0.62, 0.5, 0.18, 0.15] }[kind] as [number, number, number, number];
    const k = kind === 'lob' || kind === 'smash' ? 1 : pace;
    const deep = kind === 'cut' ? 0.95 : kind === 'smash' ? 0.35 : 0.5, x1 = aim, z1 = mine ? LEN - deep : deep, curve = kind === 'cut' ? 0.34 * (aim >= from.x ? 1 : -1) : 0;
    const z0 = mine ? ME_Z : AI_Z, run2 = (deep + 0.12) / (LEN - deep + 0.12);
    g.shot = {
      by, kind, t0: now, t1: spec[0] * k, t2: spec[1] * k, x0: from.x, y0: Math.max(0.1, from.y), z0, x1, z1, x2: x1 + (x1 - from.x) * run2 + curve, z2: mine ? AI_Z : ME_Z,
      peak: spec[2], bounce: spec[3], bounced: false, out: Math.abs(x1) > HALF, net: false,
    };
    g.rally++;
    g.trail = [];
    // How far off he will be: worse when the rally is long, the ball is fast, or it bends.
    if (mine) g.aiErr = (Math.random() - 0.5) * (0.24 + g.rally * 0.03 + (kind === 'cut' ? 0.3 : kind === 'smash' ? 0.3 : 0));
  };
  const back = (now: number, ball: { x: number; y: number }): void => {
    const off = Math.max(-1, Math.min(1, (ball.x - g.me) / REACH)), high = ball.y > 0.42;
    const want = now - g.press.at < 0.4 ? g.press.k : null;
    g.press.at = -9;
    g.meSwing = now;
    snd.paddle(undefined, want === 'smash' ? 1.4 : 1);
    if (want === 'smash') {
      shoot('me', 'smash', ball, Math.max(-0.7, Math.min(0.7, off * 0.7 + (Math.random() - 0.5) * 0.1)), now);
      if (!high && Math.random() < 0.6) g.shot!.net = true; else { g.smashes++; say('殺球！', high ? 'huge' : ''); }
    } else if (want === 'cut') { shoot('me', 'cut', ball, Math.max(-0.6, Math.min(0.6, off * 0.55)), now); say('切球！', 'ok'); } else shoot('me', 'drive', ball, Math.max(-0.68, Math.min(0.68, off * 0.62 + (Math.random() - 0.5) * 0.08)), now);
  };
  useLoop(run && !paused && !(g.over && g.now > g.down + 1.4), (now, dt) => {
    g.now = now;
    if (g.over) {
      if (now > g.down + 1.2) {
        const { me, ai } = g.pts, win = me > ai;
        g.now = g.down + 2;
        end({
          score: me * 100 + g.best * 10 + g.smashes * 20, win, stars: !win ? 0 : ai <= 1 ? 3 : ai <= 3 ? 2 : 1,
          say: win ? '贏我了？！你一定要來校隊！' : '反應不錯，再練練就能贏我了。',
          facts: [['比分', `${me} : ${ai}`], ['最長來回', `${g.best} 拍`], ['殺球', g.smashes]],
        });
      }
      return;
    }
    if (g.left || g.right) { g.want = null; g.me += (g.right ? 1 : -1) * (g.left && g.right ? 0 : 1) * dt * 2.1; }
    if (g.want !== null) g.me += (g.want - g.me) * Math.min(1, dt * 26);
    g.me = Math.max(-1, Math.min(1, g.me));
    const s = g.shot;
    // The president: back to the middle, or to where the ball will be (he needs a moment to read it).
    const read = s && s.by === 'me' && now - s.t0 > (s.kind === 'smash' ? 0.24 : 0.14), goal = read ? s.x2 + g.aiErr : s ? g.ai * 0.9 : 0;
    g.ai += Math.max(-1.45 * dt, Math.min(1.45 * dt, goal - g.ai));
    if (!s) {
      if (now >= g.next) {
        snd.paddle();
        if (g.server === 'me') { g.meSwing = now; shoot('me', 'serve', { x: g.me, y: 0.2 }, Math.max(-0.5, Math.min(0.5, -g.me * 0.4 + (Math.random() - 0.5) * 0.4)), now); } else { g.aiSwing = now; shoot('ai', 'serve', { x: g.ai, y: 0.2 }, (Math.random() - 0.5) * 0.9, now); }
      }
      return;
    }
    const b = at(s, now), age = now - s.t0;
    g.trail.push(b);
    if (g.trail.length > 9) g.trail.shift();
    if (s.net && age > s.t1 * 0.5 && !s.bounced) { s.bounced = true; snd.net(); }
    if (s.net) { if (age > s.t1 + 0.1) point(s.by === 'me' ? 'ai' : 'me', s.by === 'me' ? '掛網了' : '社長掛網！', now); return; }
    if (!s.bounced && age >= s.t1) {
      s.bounced = true;
      if (s.out) { point(s.by === 'me' ? 'ai' : 'me', s.by === 'me' ? '出界' : '社長出界！', now); return; }
      snd.table();
    }
    if (age < s.t1 + s.t2) return;
    if (s.by === 'ai') {
      if (age < s.t1 + s.t2 + 0.09 && Math.abs(b.x - g.me) > REACH) return; // a moment's grace: you may still get there
      if (Math.abs(b.x - g.me) <= REACH) back(now, b); else point('ai', '沒接到', now);
      return;
    }
    if (Math.abs(b.x - g.ai) > 0.3) { point('me', s.kind === 'smash' ? '殺球得分！' : s.kind === 'cut' ? '切球得分！' : '得分！', now); return; }
    g.aiSwing = now;
    snd.paddle(undefined, 0.8);
    const reach = Math.abs(b.x - g.ai) > 0.13 || s.kind === 'smash', slip = Math.random();
    if (reach && Math.random() < 0.7 || Math.random() < 0.12) shoot('ai', 'lob', b, (Math.random() - 0.5) * 0.9, now);
    else shoot('ai', g.rally > 7 && Math.random() < 0.14 ? 'smash' : Math.random() < 0.12 ? 'cut' : 'drive', b, Math.max(-0.66, Math.min(0.66, (g.me > 0 ? -1 : 1) * Math.random() * 0.62)), now);
    const his = g.shot!; // the one he just played
    if (slip < 0.04 + g.rally * 0.01) his.net = true;
    else if (slip > 0.97 - g.rally * 0.006) { his.x1 = Math.sign(his.x1 || 1) * (HALF + 0.12); his.out = true; }
  });
  const press = (k: 'smash' | 'cut'): void => { if (run && !paused) g.press = { k, at: clock.now() }; };
  const point2 = (e: React.PointerEvent<HTMLDivElement>): void => {
    const r = e.currentTarget.getBoundingClientRect(), s = Math.min(r.width / 700, r.height / 720);
    g.want = Math.max(-1, Math.min(1, ((e.clientX - r.left - r.width / 2) / s) / (scaleAt(ME_Z) * 0.92)));
  };
  useKeys(
    (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') g.left = true;
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') g.right = true;
      else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') press('smash');
      else if (e.code === 'ArrowDown' || e.code === 'KeyS') press('cut');
      else return;
      e.preventDefault();
    },
    (e) => { if (e.code === 'ArrowLeft' || e.code === 'KeyA') g.left = false; if (e.code === 'ArrowRight' || e.code === 'KeyD') g.right = false; },
  );
  const now = g.now, s = g.shot;
  const ball = s ? at(s, now) : { x: g.server === 'me' ? g.me : g.ai, y: 0.2 + Math.abs(Math.sin(now * 4)) * 0.08, z: g.server === 'me' ? ME_Z : AI_Z };
  const lob = !!s && s.by === 'ai' && s.kind === 'lob' && !s.net && !s.out;
  const [bx, by] = P(ball.x, ball.y + 0.03, ball.z), [sx, sy] = P(ball.x, 0, Math.max(0, Math.min(LEN, ball.z))), bs = scaleAt(ball.z);
  const aiS = scaleAt(AI_Z + 0.22), [ax] = P(g.ai, 0, AI_Z + 0.22), swing = Math.max(0, 1 - (now - g.aiSwing) / 0.25), mine = Math.max(0, 1 - (now - g.meSwing) / 0.25);
  const [px, py] = P(g.me, 0.05, ME_Z), quad = (z0: number, z1: number, x0 = -HALF, x1 = HALF, y = 0): string => `M${P(x0, y, z0)}L${P(x1, y, z0)}L${P(x1, y, z1)}L${P(x0, y, z1)}Z`;
  const pose: Pose = { hands: [[-96, -56], [96 - swing * 120, -78 - swing * 40]], lean: -g.ai * 10 };
  const land = s && !s.net && !s.out && s.by === 'ai' && !s.bounced ? P(s.x1, 0, s.z1) : null;
  return (
    <>
      <Gym />
      <Actors>
        <Person x={ax} y={P(0, 0, LEN)[1] + 24} s={aiS / 215} look={LOOK} bust pose={pose} mood={g.over ? (g.pts.me > g.pts.ai ? 'wow' : 'smug') : g.rally > 7 ? 'grit' : 'smile'} inHands={[null, <Paddle key="p" color="#33373d" s={0.92} />]} />
        <path d={quad(0, LEN, -HALF, HALF, -0.055)} fill="#123a72" stroke={INK} strokeWidth="9" strokeLinejoin="round" />
        <path d={`M${P(-0.62, -0.05, 0.05)}V760M${P(0.62, -0.05, 0.05)}V760`} stroke={INK} strokeWidth="26" />
        <path d={quad(0, LEN)} fill="#2c6fd6" stroke={INK} strokeWidth="8" strokeLinejoin="round" />
        <path d={quad(0.03, LEN - 0.03, -HALF + 0.025, HALF - 0.025)} fill="none" stroke="#fff" strokeWidth="6" strokeLinejoin="round" /><path d={`M${P(0, 0, 0.03)}L${P(0, 0, LEN - 0.03)}`} stroke="#fff" strokeWidth="3" />
        {ball.z > LEN / 2 && <Ball x={bx} y={by} r={bs * 0.034} sx={sx} sy={sy} />}
        <path d={`M${P(-HALF - 0.09, 0, LEN / 2)}L${P(HALF + 0.09, 0, LEN / 2)}L${P(HALF + 0.09, 0.15, LEN / 2)}L${P(-HALF - 0.09, 0.15, LEN / 2)}Z`} fill="#fff" fillOpacity=".5" stroke={INK} strokeWidth="6" strokeLinejoin="round" />
        <path d={`M${P(-HALF - 0.09, 0.15, LEN / 2)}L${P(HALF + 0.09, 0.15, LEN / 2)}`} stroke="#fff" strokeWidth="6" />
        {land && <ellipse cx={land[0]} cy={land[1]} rx="34" ry="14" fill="none" stroke={lob ? '#ffd23f' : '#fff'} strokeWidth="6" opacity=".85" />}
        {g.trail.map((t, i) => { const [x, y] = P(t.x, t.y + 0.03, t.z); return <circle key={i} cx={x} cy={y} r={scaleAt(t.z) * 0.028 * (i / g.trail.length)} fill={s?.kind === 'smash' ? '#ff6b5e' : s?.kind === 'cut' ? '#7ee08a' : '#fff'} opacity=".6" />; })}
        {ball.z <= LEN / 2 && <Ball x={bx} y={by} r={bs * 0.034} sx={sx} sy={sy} hot={lob && !!s?.bounced} />}
        <g transform={`translate(${px} ${py - mine * 34}) rotate(${g.me * 16 - mine * 26})`}><Paddle color="#d8353a" s={1.7} /></g>
      </Actors>
      <div className="pp-area" onPointerMove={point2} onPointerDown={(e) => { point2(e); if (!TOUCH) press(e.button === 2 ? 'cut' : 'smash'); }} />
      <div className="cl-hud">
        <span className="cl-tag pp-score">你<b style={{ color: '#d8353a' }}>{g.pts.me}</b>:<b>{g.pts.ai}</b>社長</span>
        <span className="cl-tag">{!run ? `先拿 ${WIN} 分` : s ? `來回 ${g.rally} 拍` : g.server === 'me' ? '你發球' : '社長發球'}</span>
      </div>
      {TOUCH
        ? <div className="pp-btns"><Pad on={() => press('smash')} className={lob ? 'hot' : ''}>殺球</Pad><Pad on={() => press('cut')}>切球</Pad></div>
        : <div className="cl-pads" style={{ pointerEvents: 'none' }}><span className="cl-tag" style={lob ? { background: '#ffd65a' } : undefined}><kbd>空白鍵</kbd>殺球<kbd>S</kbd>切球</span></div>}
      {lob && <div className="cl-tag bx-say" style={{ background: '#ffd65a' }}>高球！殺下去</div>}
      <Pop w={word} />
    </>
  );
}
const LOOK = { shirt: '#2c6fd6', pants: '#ffffff', hair: '#151515', style: 'spiky' as const, band: '#fff' };
const Ball = ({ x, y, r, sx, sy, hot }: { x: number; y: number; r: number; sx: number; sy: number; hot?: boolean }): ReactNode => (
  <g><ellipse cx={sx} cy={sy} rx={r} ry={r * 0.4} fill={INK} opacity=".3" />{hot && <circle cx={x} cy={y} r={r + 13} fill="none" stroke="#ffd23f" strokeWidth="6" />}<circle cx={x} cy={y} r={r} fill="#fff" stroke={INK} strokeWidth={Math.max(3, r * 0.3)} /></g>
);
const Paddle = ({ color, s }: { color: string; s: number }): ReactNode => (
  <g transform={`scale(${s})`} stroke={INK} strokeWidth="7" strokeLinejoin="round"><path d="M-10 -8L-12 44H12L10 -8Z" fill="#e3b87a" /><path d="M0 -92C34 -92 46 -66 44 -44C42 -20 24 -6 0 -6S-42 -20 -44 -44C-46 -66 -34 -92 0 -92Z" fill={color} /></g>
);
function Gym(): ReactNode {
  return useMemo(() => (
    <Backdrop>
      <rect width="1280" height="720" fill="#9fdcf0" />
      {Array.from({ length: 6 }, (_, i) => <g key={i}><rect x={i * 230 - 40} y="40" width="190" height="130" rx="10" fill="#d9f3fa" stroke={INK} strokeWidth="8" /><path d={`M${i * 230 + 55} 40V170`} stroke={INK} strokeWidth="6" /></g>)}
      <rect y="250" width="1280" height="90" fill="#2c6fd6" /><path d={Array.from({ length: 9 }, (_, i) => `M${i * 160} 250V340`).join('')} stroke={INK} strokeWidth="6" /><path d="M0 250H1280M0 340H1280" stroke={INK} strokeWidth="8" />
      <rect y="344" width="1280" height="376" fill="#f0c27a" /><path d={Array.from({ length: 13 }, (_, i) => `M${i * 106} 344L${(i - 6) * 260 + 640} 720`).join('')} stroke="#dba95c" strokeWidth="6" />
    </Backdrop>
  ), []);
}

export function PingPong({ onFinish }: { onFinish: (r: ClubEnd) => void }): ReactNode {
  return (
    <ClubStage id="pingpong" name="桌球社" title="和社長對打" sub={`先拿 ${WIN} 分・要贏 2 分`} start="開打" color="#2c6fd6" host="社長" onFinish={onFinish} play={(p) => <Play {...p} />}
      rules={{
        how: [
          [TOUCH ? '手指滑動' : '滑鼠', TOUCH ? '移動球拍，碰到球會自動打回去' : '移動球拍（或 ← →），碰到球會自動打回去'],
          [TOUCH ? '殺球按鈕' : <Keys k={['空白鍵']} />, '球快到時按，殺球'],
          [TOUCH ? '切球按鈕' : <Keys k={['S']} />, '球快到時按，球會轉彎'],
        ],
        warn: '小提醒',
        tips: [['target', '球打在拍子左邊往左飛，右邊往右飛'], ['bolt', '出現「高球！」時殺最準，低球硬殺容易掛網'], ['trophy', '來回越多拍，球越快']],
      }} />
  );
}

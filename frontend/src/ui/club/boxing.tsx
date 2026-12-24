import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Hearts } from '../icons';
import { useKeys } from '../storyGames';
import { TOUCH } from '../touch';
import { INK, Person, type Mood, type Pt } from './people';
import { clock, snd } from './sound';
import { Actors, Backdrop, Bar, ClubStage, Keys, Pad, Pop, useLoop, type ClubEnd, type PlayProps, type Word } from './stage';

/**
 * 拳擊社：three rounds with the coach. The mitt that lights up is the one to hit; from round two the coach calls combinations.
 * He swings back: duck, and a counter counts double. A full 氣勢 bar is one heavy punch.
 */
type Cue = 'left' | 'right' | 'up' | 'duck';
const KEY: Record<string, Cue> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'duck' };
const CH: Record<Cue, string> = { left: '←', right: '→', up: '↑', duck: '↓' };
const NAME: Record<Cue, string> = { left: '左', right: '右', up: '上勾', duck: '閃' };
const ROUND = 18, REST = 2.8, ROUNDS = 3;
export const BOX_GOAL = 5000;
const COMBOS: readonly (readonly Cue[])[] = [['left', 'right'], ['left', 'left', 'right'], ['left', 'right', 'up'], ['right', 'left', 'up'], ['left', 'right', 'left', 'right'], ['up', 'left', 'right']];
/** Where each mitt waits, and where it is held up for a punch. */
const IDLE: readonly [Pt, Pt] = [[196, 372], [504, 372]];
const UP: Record<'left' | 'right' | 'up', readonly [Pt, Pt]> = {
  left: [[158, 250], [512, 392]], right: [[188, 392], [542, 250]], up: [[310, 404], [390, 404]],
};
const HOME: readonly [Pt, Pt] = [[132, 636], [568, 636]];
const mix = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

interface Live { c: Cue; at: number; win: number }

function Play({ run, paused, end }: PlayProps): ReactNode {
  const g = useRef({
    now: 0, round: 0, t0: 0.4, resting: false, cue: null as Live | null, next: 1.3, queue: [] as Cue[], call: null as { list: readonly Cue[]; i: number; from: number } | null,
    counter: 0, stun: 0, score: 0, combo: 0, best: 0, hearts: 3, power: 0, dodged: 0, over: false,
    mitts: [IDLE[0], IDLE[1]] as [Pt, Pt], punch: [{ at: -9, to: IDLE[0] }, { at: -9, to: IDLE[1] }] as { at: number; to: Pt }[], hitAt: -9, heavyAt: -9, hurt: 0, duckAt: -9, lean: 0,
  }).current;
  const [word, setWord] = useState<Word | null>(null);
  const say = (text: string, cls = '', x = 80, y = 30): void => setWord({ text, cls, n: Math.random(), x, y });
  const finish = (): void => {
    g.over = true;
    const s = g.score, win = g.hearts > 0 && s >= BOX_GOAL;
    end({
      score: s, win, stars: !win ? 0 : s >= BOX_GOAL * 2.3 ? 3 : s >= BOX_GOAL * 1.7 ? 2 : 1,
      say: win ? '出拳又快又準！下禮拜來社課，我教你更多組合拳。' : g.hearts <= 0 ? '防守要加強，看到我收手就快蹲！' : '還差一點，再快一點！',
      facts: [['目標', BOX_GOAL], ['最高連擊', g.best], ['閃過', `${g.dodged} 拳`]],
    });
  };
  const hurt = (): void => {
    g.hearts--;
    g.combo = 0;
    g.power = Math.max(0, g.power - 25);
    g.hurt++;
    snd.thump(undefined, 1.2);
    say('被打中了！', 'hurt', 50, 34);
    if (g.hearts <= 0) finish();
  };
  const drop = (now: number, gap: number): void => { g.cue = null; g.queue = []; g.call = null; g.next = now + gap; };
  useLoop(run && !paused && !g.over, (now, dt) => {
    g.now = now;
    const t = now - g.t0;
    if (g.resting) {
      if (t >= 0) { g.resting = false; g.next = now + 0.7; snd.bell(); }
    } else if (t >= ROUND && !g.call && !g.cue) {
      snd.bell(); snd.bell(now + 0.25);
      if (g.round + 1 >= ROUNDS) { finish(); return; }
      g.round++;
      g.t0 = now + REST;
      g.resting = true;
      g.counter = 0;
      say(`第 ${g.round + 1} 回合`, 'huge', 50, 34);
      if (g.round === 1) snd.cheer(undefined, 0.6);
    }
    const c = g.cue;
    if (c && now > c.at + c.win) {
      if (c.c === 'duck') hurt(); else { say('太慢了', 'miss'); g.combo = 0; }
      drop(now, 0.45);
    }
    if (!g.over && !g.resting && !g.cue && now >= g.next && now > g.stun) {
      const hard = g.round + Math.min(1, t / ROUND);
      if (g.queue.length) {
        g.cue = { c: g.queue.shift()!, at: now, win: 0.92 - hard * 0.07 };
        if (g.call) g.call.i++;
      } else if (t < ROUND - 0.5) {
        const r = Math.random();
        if (t > 2 && r < 0.2 + g.round * 0.05) { g.cue = { c: 'duck', at: now, win: 0.98 - hard * 0.09 }; snd.whoosh(undefined, 0.7); } else if (g.round > 0 && r < 0.68) {
          // The coach calls a combination, then holds the mitts up one after the other.
          const pick = COMBOS.filter((x) => x.length <= g.round + 2), list = pick[Math.floor(Math.random() * pick.length)]!;
          g.call = { list, i: -1, from: now };
          g.queue = [...list];
          g.next = now + 0.75;
        } else g.cue = { c: r < 0.8 ? (Math.random() < 0.5 ? 'left' : 'right') : 'up', at: now, win: 1.15 - hard * 0.15 };
      }
    }
    // The mitts follow the cue; a swing pulls the right one back, then throws it at you.
    const q = g.cue, k = Math.min(1, dt * 20);
    const u = q ? (now - q.at) / q.win : 0;
    const to = q?.c === 'duck' ? [[210, 400], u < 0.62 ? [600, 210] : [350, 330 + (u - 0.62) * 420]] as const : q ? UP[q.c as 'left'] : now < g.stun ? [[150, 470], [550, 470]] as const : IDLE;
    g.mitts = [mix(g.mitts[0], to[0] as Pt, k), mix(g.mitts[1], to[1] as Pt, k)];
    g.lean += (((q?.c === 'duck' ? (u < 0.62 ? 10 : -9) : now < g.stun ? Math.sin(now * 22) * 7 : 0)) - g.lean) * k;
  });
  const act = (c: Cue): void => {
    if (!run || paused || g.over) return;
    const now = clock.now(), q = g.cue;
    if (c === 'duck') g.duckAt = now;
    else {
      const arm = c === 'left' ? 0 : c === 'right' ? 1 : now - g.punch[1]!.at > 0.25 ? 1 : 0;
      const at = q && q.c !== 'duck' && q.c === c ? (c === 'up' ? [350, 410] as const : UP[c][arm]!) : c === 'up' ? [350, 330] as const : IDLE[arm]!;
      g.punch[arm] = { at: now, to: at };
    }
    if (g.resting) { if (c !== 'duck') snd.whoosh(undefined, 0.6); return; }
    if (!q) {
      if (c !== 'duck' && now < g.counter) { // the counter after a duck
        g.counter = 0;
        g.combo++;
        g.score += Math.round(200 * (1 + Math.min(g.combo, 20) * 0.05));
        g.power = Math.min(100, g.power + 15);
        g.punch[c === 'left' ? 0 : 1] = { at: now, to: [350, 420] };
        g.hitAt = now; g.stun = now + 0.45; g.next = Math.max(g.next, now + 0.6);
        snd.thump(undefined, 1.2);
        say('反擊！', 'huge', 50, 15);
        return;
      }
      snd.whoosh();
      if (c !== 'duck' && !g.call) { if (g.combo > 0) say('打空了', 'miss'); g.combo = 0; }
      return;
    }
    if (q.c !== c) {
      if (q.c === 'duck') hurt(); else { say('打錯邊了', 'miss'); g.combo = 0; snd.whoosh(); }
      if (!g.over) drop(now, 0.4);
      return;
    }
    const quick = (now - q.at) / q.win < 0.48;
    g.combo++;
    g.best = Math.max(g.best, g.combo);
    const mult = 1 + Math.min(g.combo, 20) * 0.05;
    if (c === 'duck') {
      g.dodged++;
      g.score += Math.round(80 * mult);
      g.power = Math.min(100, g.power + 14);
      g.counter = now + 0.85;
      g.cue = null; g.next = now + 0.95;
      snd.whoosh(undefined, 1.3);
      say('閃過！快反擊', 'ok', 50, 15);
      return;
    }
    g.score += Math.round((quick ? 100 : 65) * mult);
    g.power = Math.min(100, g.power + (quick ? 9 : 6));
    g.hitAt = now;
    snd.thump(undefined, quick ? 1.1 : 0.8);
    if (g.call && !g.queue.length) {
      g.score += 60 * g.call.list.length;
      g.power = Math.min(100, g.power + 10);
      say('組合拳！', 'huge', 50, 15);
      g.call = null; g.cue = null; g.next = now + 0.55;
      return;
    }
    say(quick ? '漂亮！' : '好拳', quick ? '' : 'ok', c === 'left' ? 20 : 80, 28);
    g.cue = null;
    g.next = now + (g.queue.length ? 0.1 : 0.22 + Math.random() * 0.3);
  };
  const heavy = (): void => {
    if (!run || paused || g.over || g.resting || g.power < 100) return;
    const now = clock.now();
    g.power = 0;
    g.score += 500;
    g.combo++;
    g.best = Math.max(g.best, g.combo);
    g.heavyAt = g.hitAt = now;
    g.punch[1] = { at: now, to: [350, 440] };
    g.stun = now + 1.1;
    drop(now, 1.2);
    snd.thump(undefined, 1.6); snd.crash(undefined, 0.7); snd.cheer();
    say('重拳！', 'huge', 50, 15);
  };
  useKeys((e) => {
    const c = KEY[e.code];
    if (c) { e.preventDefault(); act(c); } else if (e.code === 'Space') { e.preventDefault(); heavy(); }
  });

  const now = g.now, q = g.cue, u = q ? Math.min(1, (now - q.at) / q.win) : 0;
  const hitA = Math.max(0, 1 - (now - g.hitAt) / 0.2), duck = Math.max(0, 1 - Math.abs(now - g.duckAt - 0.18) / 0.22);
  const mood: Mood = now < g.stun ? 'wow' : q?.c === 'duck' ? 'grit' : g.resting ? 'open' : 'smile';
  const sway = Math.sin(now * 3) * 6, coach: Pt = [350 + sway, 566 + hitA * 6];
  const local = (p: Pt): Pt => [(p[0] - coach[0]) / 1.02, (p[1] - coach[1]) / 1.02];
  const shake = now - g.hitAt < 0.18 && (now - g.heavyAt < 0.4 || g.combo > 9);
  const left = g.resting ? ROUND : Math.max(0, ROUND - (now - g.t0));
  return (
    <>
      <Ring />
      <Actors className={shake ? 'cl-shake' : ''}>
        <g transform={`translate(0 ${duck * -46})`}>
          <Person x={coach[0]} y={coach[1]} s={1.02} look={LOOK} mood={mood} pose={{ hands: [local(g.mitts[0]), local(g.mitts[1])], lean: g.lean * 0.4 }} bust />
          {g.mitts.map((m, i) => {
            const on = q && q.c !== 'duck' && (q.c === 'up' || (q.c === 'left') === (i === 0)), swing = q?.c === 'duck' && i === 1;
            const r = (on ? 74 : 60) * (swing && u > 0.62 ? 1 + (u - 0.62) * 2.6 : 1);
            return (
              <g key={i} transform={`translate(${m[0]} ${m[1]})`}>
                {on && <circle r={r + 12 + (1 - u) * 46} fill="none" stroke={u < 0.48 ? '#ffd23f' : '#fff'} strokeWidth="9" />}
                <circle r={r} fill={swing ? '#d8353a' : '#3a3f47'} stroke={INK} strokeWidth="9" />
                <circle r={r * 0.44} fill={on ? '#ffd23f' : '#fff'} opacity={swing ? 0.35 : 1} />
              </g>
            );
          })}
          {hitA > 0 && g.punch.map((p, i) => (now - p.at < 0.2 ? <g key={i} transform={`translate(${p.to[0]} ${p.to[1] - 40})`} stroke="#ffd23f" strokeWidth="13" strokeLinecap="round" opacity={hitA}>{[0, 45, 90, 135, 180, 225, 270, 315].map((d) => <path key={d} transform={`rotate(${d})`} d={`M0 ${-86 - (1 - hitA) * 30}V${-116 - (1 - hitA) * 44}`} />)}</g> : null))}
        </g>
        {[0, 1].map((i) => {
          const p = g.punch[i]!, a = Math.min(1, Math.max(0, (now - p.at) / 0.26)), out = Math.sin(a * Math.PI) ** 0.7;
          const h = HOME[i]!, bob = Math.sin(now * 5 + i * 2) * 6, at = mix([h[0], h[1] + bob + duck * 70], [p.to[0], p.to[1] + 46], out);
          return <Glove key={i} x={at[0]} y={at[1]} s={(1.42 - out * 0.5) * (i === 1 && now - g.heavyAt < 0.26 ? 1.35 : 1)} o={i ? 1 : -1} tilt={(1 - out) * 16} />;
        })}
      </Actors>
      {g.hurt > 0 && <div className="bx-hurt" key={g.hurt} />}
      <div className="cl-hud">
        <span className="cl-tag">第 {g.round + 1}/{ROUNDS} 回合<Bar v={left / ROUND} width={80} /></span>
        <span className="cl-tag"><Hearts left={g.hearts} /></span>
        <span className="cl-tag">氣勢<Bar v={g.power / 100} color={g.power >= 100 ? '#ffb300' : '#d8353a'} width={90} /></span>
        <span className="cl-tag end">{g.score} / {BOX_GOAL}</span>
      </div>
      {q?.c === 'duck' ? <div className="cl-tag bx-say warn">教練揮拳！快{TOUCH ? '閃' : '蹲 ↓'}</div>
        : g.call ? <div className="cl-tag bx-say">{g.call.list.map((c, i) => <span key={i} className={i < g.call!.i || (i === g.call!.i && !q) ? 'done' : i === g.call!.i ? 'now' : ''}>{TOUCH ? NAME[c] : CH[c]}</span>)}</div>
        : g.resting ? <div className="cl-tag bx-say">{g.round === 1 ? '接下來聽我喊組合拳！' : '最後一回合，全力打！'}</div> : null}
      {g.combo > 2 && <div className="cl-combo" style={{ left: '12%', top: '62%' }}>{g.combo}<small> 連擊</small></div>}
      <Pop w={word} />
      <div className="cl-pads">
        <Pad on={() => act('left')} lit={q?.c === 'left'}><kbd>←</kbd>左</Pad>
        <Pad on={() => act('up')} lit={q?.c === 'up'}><kbd>↑</kbd>上勾</Pad>
        <Pad on={() => act('duck')} lit={q?.c === 'duck'}><kbd>↓</kbd>閃</Pad>
        <Pad on={() => act('right')} lit={q?.c === 'right'}><kbd>→</kbd>右</Pad>
        {g.power >= 100 && <Pad on={heavy} className="hot">重拳{!TOUCH && <kbd>空白鍵</kbd>}</Pad>}
      </div>
    </>
  );
}

const LOOK = { shirt: '#d8353a', pants: '#1f1f24', hair: '#1c1a19', style: 'short' as const, band: '#fff' };

function Glove({ x, y, s, o, tilt }: { x: number; y: number; s: number; o: 1 | -1; tilt: number }): ReactNode {
  return (
    <g transform={`translate(${x} ${y}) scale(${s * o} ${s}) rotate(${-tilt})`} stroke={INK} strokeWidth="7" strokeLinejoin="round">
      <path d="M-34 44L-26 128H46L52 44Z" fill="#fff" /><path d="M-31 72H49" stroke="#d8353a" strokeWidth="9" />
      <path d="M-62 4C-62 -62 66 -66 70 4C72 46 46 62 4 62S-62 48 -62 4Z" fill="#e63b3b" />
      <ellipse cx="-50" cy="10" rx="23" ry="32" fill="#e63b3b" /><path d="M-14 -28Q16 -42 42 -22" fill="none" stroke="#ff9b8f" strokeWidth="9" strokeLinecap="round" />
    </g>
  );
}

function Ring(): ReactNode {
  return useMemo(() => (
    <Backdrop>
      <rect width="1280" height="720" fill="#f2a33a" />
      {Array.from({ length: 10 }, (_, i) => { const p = (k: number): string => { const a = (k * Math.PI) / 10; return `${640 + 1500 * Math.cos(a)} ${320 + 1500 * Math.sin(a)}`; }; return <path key={i} d={`M640 320L${p(i * 2)}L${p(i * 2 + 1)}Z`} fill="#f7b957" />; })}
      <rect y="566" width="1280" height="154" fill="#c94b3c" /><path d="M0 566H1280" stroke={INK} strokeWidth="9" />
      {[90, 1190].map((x) => <rect key={x} x={x - 20} y="330" width="40" height="260" rx="10" fill="#2c6fd6" stroke={INK} strokeWidth="8" />)}
      {[380, 445, 510].map((y) => <g key={y}><path d={`M0 ${y}H1280`} stroke={INK} strokeWidth="22" /><path d={`M0 ${y}H1280`} stroke="#fff" strokeWidth="10" /></g>)}
    </Backdrop>
  ), []);
}

export function Boxing({ onFinish }: { onFinish: (r: ClubEnd) => void }): ReactNode {
  return (
    <ClubStage id="boxing" name="拳擊社" title="打手靶" sub="三回合・約 1 分鐘" start="戴上拳套" color="#d8353a" host="教練" onFinish={onFinish} play={(p) => <Play {...p} />}
      rules={{
        how: [
          [TOUCH ? '左、右、上勾' : <Keys key="k" k={['←', '→', '↑']} />, TOUCH ? '哪個手靶亮就打哪個，兩個都亮是上勾拳' : '哪個手靶亮就打哪個，↑ 是上勾拳'],
          [TOUCH ? '閃' : <kbd key="d">↓</kbd>, '教練揮拳時蹲下，閃過馬上反擊'],
          [TOUCH ? '重拳按鈕' : <kbd key="s">空白鍵</kbd>, '氣勢集滿，打出一記重拳'],
        ],
        warn: '小提醒',
        tips: [['glove', '第二回合起，教練會喊組合拳'], ['heart', '被打中三次就結束'], ['target', `拿到 ${BOX_GOAL} 分過關，越快出拳分數越高`]],
      }} />
  );
}

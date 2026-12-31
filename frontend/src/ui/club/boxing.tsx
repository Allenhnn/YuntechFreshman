import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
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
/** How far (screen px) a finger goes before it is a swipe. */
const SWIPE = 26;
const SWIPE_PATH: Record<Cue, string> = { left: 'M20 12H4M11 5l-7 7 7 7', right: 'M4 12h16M13 5l7 7-7 7', up: 'M12 20V4M5 11l7-7 7 7', duck: 'M12 4v16M5 13l7 7 7-7' };
const ROUND = 18, REST = 2.8, ROUNDS = 3;
export const BOX_GOAL = 5000;
const COMBOS: readonly (readonly Cue[])[] = [['left', 'right'], ['left', 'left', 'right'], ['left', 'right', 'up'], ['right', 'left', 'up'], ['left', 'right', 'left', 'right'], ['up', 'left', 'right']];
/** Where each mitt waits, and where it is held up for a punch. */
const IDLE: readonly [Pt, Pt] = [[196, 372], [504, 372]];
const UP: Record<'left' | 'right' | 'up', readonly [Pt, Pt]> = {
  left: [[158, 250], [512, 392]], right: [[188, 392], [542, 250]], up: [[310, 404], [390, 404]],
};
const FACE: Pt = [350, 330]; // the coach's chin, where counters and the heavy punch land
const HOME: readonly [Pt, Pt] = [[132, 636], [568, 636]];
const mix = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

/** People who ask for less motion get the drawn effects without the shaking and flashing. */
const CALM = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const star = (n: number, R: number, r: number): string => `M${Array.from({ length: n * 2 }, (_, i) => { const a = (i * Math.PI) / n - Math.PI / 2, d = i % 2 ? r : R * (i % 4 ? 0.84 : 1); return `${(Math.cos(a) * d).toFixed(1)} ${(Math.sin(a) * d).toFixed(1)}`; }).join('L')}Z`;
const BURST = star(11, 150, 86), BURST_IN = star(11, 104, 60), STAR = star(5, 21, 9);
/** Punches landed on each other fast: the last few are still in the air. */
interface Blow { at: number; x: number; y: number; pow: number; dir: number }

interface Live { c: Cue; at: number; win: number }

function Play({ run, paused, end }: PlayProps): ReactNode {
  const g = useRef({
    now: 0, round: 0, t0: 0.4, resting: false, cue: null as Live | null, next: 1.3, queue: [] as Cue[], call: null as { list: readonly Cue[]; i: number; from: number } | null,
    counter: 0, stun: 0, score: 0, combo: 0, best: 0, hearts: 3, power: 0, dodged: 0, over: false,
    mitts: [IDLE[0], IDLE[1]] as [Pt, Pt], punch: [{ at: -9, to: IDLE[0] }, { at: -9, to: IDLE[1] }] as { at: number; to: Pt }[], blows: [] as Blow[], heavyAt: -9, hurt: 0, hurtAt: -9, dodgeAt: -9, duckAt: -9, lean: 0,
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
  /** A punch lands on the coach at (x, y): `pow` 1 is an ordinary one, `dir` the way it throws him. */
  const land = (to: Pt, pow: number, dir: number): void => {
    g.blows = [...g.blows.slice(-3), { at: clock.now(), x: to[0], y: to[1], pow, dir }];
    snd.thump(undefined, 0.75 + pow * 0.35);
    if (pow > 1.3) snd.snare(undefined, 0.8);
  };
  const hurt = (): void => {
    g.hurtAt = clock.now();
    g.hearts--;
    g.combo = 0;
    g.power = Math.max(0, g.power - 25);
    g.hurt++;
    snd.thump(undefined, 1.5); snd.kick(undefined, 1);
    say('被打中了！', 'hurt', 50, 26);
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
    const to = q?.c === 'duck' ? [[210, 400], u < 0.62 ? [600, 210] : [350, 330 + (u - 0.62) * 420]] as const : q ? UP[q.c as 'left'] : now < g.stun ? [[150, 470], [550, 470]] as const : now - g.dodgeAt < 0.24 ? [[210, 400], [60, 250]] as const : IDLE;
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
        g.best = Math.max(g.best, g.combo);
        g.score += Math.round(200 * (1 + Math.min(g.combo, 20) * 0.05));
        g.power = Math.min(100, g.power + 15);
        g.punch[c === 'left' ? 0 : 1] = { at: now, to: FACE };
        land(FACE, 1.7, c === 'left' ? 1 : -1);
        g.stun = now + 0.45; g.next = Math.max(g.next, now + 0.6);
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
      g.counter = now + 0.85; g.dodgeAt = now;
      g.cue = null; g.next = now + 0.95;
      snd.whoosh(undefined, 1.3);
      say('閃過！快反擊', 'ok', 50, 15);
      return;
    }
    g.score += Math.round((quick ? 100 : 65) * mult);
    g.power = Math.min(100, g.power + (quick ? 9 : 6));
    const last = !!g.call && !g.queue.length;
    land(c === 'up' ? [350, 410] : UP[c][c === 'left' ? 0 : 1], last ? 1.6 : quick ? 1.1 : 0.75, c === 'up' ? 0 : c === 'left' ? -1 : 1);
    if (g.call && last) {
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
    g.heavyAt = now;
    g.punch[1] = { at: now, to: FACE };
    land(FACE, 2.6, -1);
    g.stun = now + 1.1;
    drop(now, 1.2);
    snd.crash(undefined, 0.7); snd.cheer();
    say('重拳！', 'huge', 50, 15);
  };
  useKeys((e) => {
    const c = KEY[e.code];
    if (c) { e.preventDefault(); act(c); } else if (e.code === 'Space') { e.preventDefault(); heavy(); }
  });

  // Phones and tablets: swipe the way you want to punch, down to duck (使用者 2026-12-25). It counts as soon as the finger has gone far
  // enough, once per stroke; each thumb has its own.
  const strokes = useRef(new Map<number, Pt>()).current;
  const swipe = {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>): void => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* already lifted */ } strokes.set(e.pointerId, [e.clientX, e.clientY]); },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>): void => {
      const from = strokes.get(e.pointerId);
      if (!from) return;
      const dx = e.clientX - from[0], dy = e.clientY - from[1];
      if (Math.hypot(dx, dy) < SWIPE) return;
      strokes.delete(e.pointerId);
      act(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'duck');
    },
    onPointerUp: (e: ReactPointerEvent<HTMLDivElement>): void => { strokes.delete(e.pointerId); },
    onPointerCancel: (e: ReactPointerEvent<HTMLDivElement>): void => { strokes.delete(e.pointerId); },
  };

  const now = g.now, q = g.cue, u = q ? Math.min(1, (now - q.at) / q.win) : 0;
  const duck = Math.max(0, 1 - Math.abs(now - g.duckAt - 0.18) / 0.22);
  const blow = g.blows.at(-1), since = blow ? now - blow.at : 9;
  // How hard he is still being thrown back: held for a moment, then he comes upright again.
  const kb = blow && since < 1 ? blow.pow * (since < 0.06 ? 1 : Math.exp(-(since - 0.06) * 7)) : 0, dir = blow?.dir ?? 0;
  const mood: Mood = since < 0.3 && blow!.pow < 1.2 ? 'grit' : since < 0.3 || now < g.stun ? 'wow' : q?.c === 'duck' ? 'grit' : g.resting ? 'open' : 'smile';
  const sway = Math.sin(now * 3) * 6, coach: Pt = [350 + sway + dir * 24 * kb, 566 - 9 * kb], size = 1.02 * (1 - 0.055 * kb), lean = g.lean * 0.4 + dir * 9 * kb;
  const mitts = g.mitts.map((m): Pt => [m[0] + dir * 22 * kb, m[1] - 16 * kb]);
  // From the screen to the coach's own frame (he leans), so that the hands stay in the mitts.
  const la = (-lean * Math.PI) / 180;
  const local = (p: Pt): Pt => { const x = (p[0] - coach[0]) / size, y = (p[1] - coach[1]) / size; return [x * Math.cos(la) - y * Math.sin(la), x * Math.sin(la) + y * Math.cos(la)]; };
  const head: Pt = [coach[0] + Math.sin(-la) * 248 * size, coach[1] - Math.cos(la) * 248 * size];
  const ouch = now - g.hurtAt, oa = Math.max(0, 1 - ouch / 0.5), heavyA = Math.max(0, 1 - (now - g.heavyAt) / 0.55);
  // The view: jolted by every blow, thrown about when you are the one hit, closer on the heavy punch.
  const jolt = CALM ? 0 : kb * 5 + oa * oa * 30;
  const cam = `translate(${Math.sin(now * 71) * jolt}px, ${Math.cos(now * 83) * jolt * 0.7}px) rotate(${CALM ? 0 : oa * oa * -5 + dir * kb * 0.35}deg) scale(${CALM ? 1 : 1 + kb * 0.025 + heavyA * 0.07 + oa * 0.2})`;
  const left = g.resting ? ROUND : Math.max(0, ROUND - (now - g.t0));
  return (
    <>
      <div className="bx-cam" style={{ transform: cam }}>
        <Ring />
        {heavyA > 0 && <SpeedLines a={heavyA} />}
        <Actors>
          <g transform={`translate(0 ${duck * -46})`}>
            <Person x={coach[0]} y={coach[1]} s={size} look={LOOK} mood={mood} pose={{ hands: [local(mitts[0]!), local(mitts[1]!)], lean }} bust />
            {since < 0.6 && [0, 1, 2, 3, 4, 5].slice(0, blow!.pow > 1.2 ? 6 : 3).map((i) => { // sweat flies off
              const vx = (i - 2) * 105 + dir * 190, vy = -260 - (i % 3) * 90;
              return <path key={i} transform={`translate(${head[0] + (i - 2) * 26 + vx * since} ${head[1] - 60 + vy * since + 900 * since * since}) rotate(${vx * 0.15})`} d="M0 -17C11 0 12 13 0 13S-11 0 0 -17Z" fill="#8fd8ff" stroke={INK} strokeWidth="5" opacity={1 - since / 0.6} />;
            })}
            {now < g.stun && [0, 1, 2, 3].map((i) => { const a = now * 7 + (i * Math.PI) / 2; return <path key={i} transform={`translate(${head[0] + Math.cos(a) * 118} ${head[1] - 104 + Math.sin(a) * 26}) rotate(${now * 200})`} d={STAR} fill="#ffd23f" stroke={INK} strokeWidth="5" strokeLinejoin="round" />; })}
            {mitts.map((m, i) => {
              const on = q && q.c !== 'duck' && (q.c === 'up' || (q.c === 'left') === (i === 0)), swing = q?.c === 'duck' && i === 1, fly = swing && u > 0.62 ? (u - 0.62) / 0.38 : 0;
              const r = (on ? 74 : 60) * (1 + fly * 1.5);
              return (
                <g key={i} transform={`translate(${m[0]} ${m[1]})`}>
                  {on && <circle r={r + 12 + (1 - u) * 46} fill="none" stroke={u < 0.48 ? '#ffd23f' : '#fff'} strokeWidth="9" />}
                  {swing && !fly && <circle r={r + 16 + Math.abs(Math.sin(now * 16)) * 22} fill="#ff5a3c" opacity=".45" />}
                  {fly > 0 && [-46, -16, 16, 46].map((d) => <path key={d} d={`M${d + 30} ${-r * 0.6}L${d + 130} ${-r - 130 - Math.abs(d)}`} stroke="#fff" strokeWidth="13" strokeLinecap="round" opacity=".85" />)}
                  <circle r={r} fill={swing ? '#d8353a' : '#3a3f47'} stroke={INK} strokeWidth="9" />
                  <circle r={r * 0.44} fill={on ? '#ffd23f' : '#fff'} opacity={swing ? 0.35 : 1} />
                </g>
              );
            })}
            {g.blows.map((b) => <Impact key={b.at} b={b} t={now - b.at} />)}
          </g>
          {[0, 1].map((i) => {
            const p = g.punch[i]!, a = Math.min(1, Math.max(0, (now - p.at) / 0.26)), out = Math.sin(a * Math.PI) ** 0.7;
            const h = HOME[i]!, bob = Math.sin(now * 5 + i * 2) * 6, at = mix([h[0], h[1] + bob + duck * 70 + oa * 60], [p.to[0], p.to[1] + 46], out);
            return <Glove key={i} x={at[0]} y={at[1]} s={(1.42 - out * 0.5) * (i === 1 && now - g.heavyAt < 0.26 ? 1.35 : 1)} o={i ? 1 : -1} tilt={(1 - out) * 16} />;
          })}
          {/* His glove in your face. */}
          {ouch < 0.34 && <g opacity={Math.min(1, (0.34 - ouch) / 0.12)}>
            <path transform={`translate(350 350) scale(${3.1 + ouch * 3})`} d={BURST} fill="#ffd23f" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
            <g transform={`translate(350 ${360 + ouch * 60}) scale(${2.2 + Math.min(1, ouch / 0.08) * 1.6})`}>
              <circle r="76" fill="#d8353a" stroke={INK} strokeWidth="6" /><circle r="34" fill="#fff" opacity=".35" /><path d="M-46 -34Q-26 -58 4 -60" fill="none" stroke="#ff9b8f" strokeWidth="9" strokeLinecap="round" />
            </g>
          </g>}
          {ouch >= 0.2 && ouch < 1 && [0, 1, 2, 3, 4].map((i) => { const a = i * 1.257 + now * 5; return <path key={i} transform={`translate(${350 + Math.cos(a) * 235} ${300 + Math.sin(a) * 80}) rotate(${now * 260}) scale(1.7)`} d={STAR} fill="#ffd23f" stroke={INK} strokeWidth="4" strokeLinejoin="round" opacity={Math.min(1, (1 - ouch) * 3)} />; })}
        </Actors>
      </div>
      {!CALM && now - g.heavyAt < 0.16 && <div className="bx-flash" style={{ opacity: 0.85 * (1 - (now - g.heavyAt) / 0.16) }} />}
      {g.hurt > 0 && <div className="bx-hurt" key={g.hurt} />}
      <div className="cl-hud">
        <span className="cl-tag">第 {g.round + 1}/{ROUNDS} 回合<Bar v={left / ROUND} width={80} /></span>
        <span className="cl-tag"><Hearts left={g.hearts} /></span>
        <span className="cl-tag">氣勢<Bar v={g.power / 100} color={g.power >= 100 ? '#ffb300' : '#d8353a'} width={90} /></span>
        <span className="cl-tag end">{g.score} / {BOX_GOAL}</span>
      </div>
      {q?.c === 'duck' ? <div className="cl-tag bx-say warn">教練揮拳！快{TOUCH ? '往下滑' : '蹲 ↓'}</div>
        : g.call ? <div className="cl-tag bx-say">{g.call.list.map((c, i) => <span key={i} className={i < g.call!.i || (i === g.call!.i && !q) ? 'done' : i === g.call!.i ? 'now' : ''}>{CH[c]}</span>)}</div>
        : g.resting ? <div className="cl-tag bx-say">{g.round === 1 ? '接下來聽我喊組合拳！' : '最後一回合，全力打！'}</div> : null}
      {g.combo > 2 && <div className="cl-combo" style={{ left: '12%', top: '62%' }}>{g.combo}<small> 連擊</small></div>}
      <Pop w={word} />
      {TOUCH ? (
        <>
          {/* Which way to swipe, over the mitt that is lit. */}
          {q && <div className={`bx-swipe ${q.c}`} key={q.at} aria-hidden="true"><svg viewBox="0 0 24 24"><path d={SWIPE_PATH[q.c]} /></svg></div>}
          <div className="bx-touch" {...swipe} />
          {g.power >= 100 && <div className="cl-pads"><Pad on={heavy} className="hot">重拳</Pad></div>}
        </>
      ) : (
        <div className="cl-pads">
          <Pad on={() => act('left')} lit={q?.c === 'left'}><kbd>←</kbd>左</Pad>
          <Pad on={() => act('up')} lit={q?.c === 'up'}><kbd>↑</kbd>上勾</Pad>
          <Pad on={() => act('duck')} lit={q?.c === 'duck'}><kbd>↓</kbd>閃</Pad>
          <Pad on={() => act('right')} lit={q?.c === 'right'}><kbd>→</kbd>右</Pad>
          {g.power >= 100 && <Pad on={heavy} className="hot">重拳<kbd>空白鍵</kbd></Pad>}
        </div>
      )}
    </>
  );
}

const LOOK = { shirt: '#d8353a', pants: '#1f1f24', hair: '#1c1a19', style: 'short' as const, band: '#fff' };

/** The comic-book burst where a punch lands. */
function Impact({ b, t }: { b: Blow; t: number }): ReactNode {
  if (t < 0 || t > 0.36) return null;
  const k = t / 0.36, size = (0.5 + b.pow * 0.42) * (0.75 + 0.45 * Math.min(1, t / 0.07)), a = Math.min(1, (1 - k) * 2);
  return (
    <g transform={`translate(${b.x} ${b.y}) rotate(${b.dir * 14 + (b.x % 7) * 6})`} opacity={a}>
      <path transform={`scale(${size})`} d={BURST} fill={b.pow > 1.3 ? '#ff7a2f' : '#ffd23f'} stroke={INK} strokeWidth="8" strokeLinejoin="round" />
      <path transform={`scale(${size})`} d={BURST_IN} fill={b.pow > 1.3 ? '#ffd23f' : '#fff'} />
      <circle r={(90 + k * 190) * Math.sqrt(b.pow)} fill="none" stroke="#fff" strokeWidth={16 * (1 - k)} />
      {Array.from({ length: 10 }, (_, i) => <path key={i} transform={`rotate(${i * 36 + 12})`} d={`M0 ${-(130 + k * 150) * size}V${-(165 + k * 210) * size}`} stroke={i % 2 ? '#fff' : '#ffd23f'} strokeWidth="13" strokeLinecap="round" />)}
    </g>
  );
}

/** Lines rushing in from the edges behind the heavy punch. */
function SpeedLines({ a }: { a: number }): ReactNode {
  return (
    <Backdrop>
      <g opacity={Math.min(1, a * 1.6)}>
        <rect width="1280" height="720" fill="#d8353a" opacity=".55" />
        {Array.from({ length: 30 }, (_, i) => { const t = (i / 30) * Math.PI * 2, w = 0.035 + (i % 3) * 0.018, r0 = 250 + (i % 4) * 45 + (1 - a) * 160, p = (d: number, h: number): string => `${640 + Math.cos(t + h) * d} ${330 + Math.sin(t + h) * d}`; return <path key={i} d={`M${p(r0, 0)}L${p(1100, w)}L${p(1100, -w)}Z`} fill="#fff" />; })}
      </g>
    </Backdrop>
  );
}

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
          [TOUCH ? '左滑、右滑、上滑' : <Keys key="k" k={['←', '→', '↑']} />, TOUCH ? '哪個手靶亮就往哪邊滑，兩個都亮往上滑' : '哪個手靶亮就打哪個，↑ 是上勾拳'],
          [TOUCH ? '下滑' : <kbd key="d">↓</kbd>, '教練揮拳時蹲下，閃過馬上反擊'],
          [TOUCH ? '重拳按鈕' : <kbd key="s">空白鍵</kbd>, '氣勢集滿，打出一記重拳'],
        ],
        warn: '小提醒',
        tips: [['glove', '第二回合起，教練會喊組合拳'], ['heart', '被打中三次就結束'], ['target', `拿到 ${BOX_GOAL} 分過關，越快出拳分數越高`]],
      }} />
  );
}

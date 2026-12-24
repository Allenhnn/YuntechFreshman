import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useKeys } from '../storyGames';
import { TOUCH } from '../touch';
import { Crowd, GuitarBody, INK, Person, type Mood } from './people';
import { clock, sequence, snd } from './sound';
import { Actors, Backdrop, Bar, ClubStage, Keys, Pop, useLoop, type ClubEnd, type PlayProps, type Word } from './stage';

/**
 * 吉他社：「校園民歌」, a tune of our own. The backing plays by itself and you play the melody: every note you hit sounds, every
 * note you miss leaves a hole in the song. D F J K for the four strings; long notes are held.
 */
const E = 0.3; // an eighth note (100 bpm)
const LEAD = 2.4 + 0.6; // a bar of strumming first
const SPAN = 1.9; // seconds a note is on its way
const COLORS = ['#ef5350', '#ffa726', '#66bb6a', '#42a5f5'];
const CODES = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
/** One bar per row: [eighth, note, eighths held (0 = a short note)]. */
const TUNE: readonly (readonly (readonly [number, number, number])[])[] = [
  [[0, 64, 0], [2, 67, 0], [4, 67, 0], [6, 69, 0]],
  [[0, 62, 0], [2, 67, 0], [4, 67, 3]],
  [[0, 64, 0], [2, 69, 0], [4, 69, 0], [6, 71, 0], [7, 69, 0]],
  [[0, 65, 0], [2, 69, 0], [4, 69, 3]],
  [[0, 72, 0], [2, 71, 0], [3, 69, 0], [4, 67, 0], [6, 64, 0]],
  [[0, 67, 0], [2, 65, 0], [3, 64, 0], [4, 62, 3]],
  [[0, 65, 0], [2, 65, 0], [4, 69, 0], [6, 67, 0]],
  [[0, 67, 5]],
  [[0, 72, 0], [2, 72, 0], [3, 74, 0], [4, 76, 0], [6, 74, 0]],
  [[0, 72, 0], [2, 69, 0], [4, 72, 3]],
  [[0, 72, 0], [1, 71, 0], [2, 72, 0], [4, 67, 0], [6, 64, 0]],
  [[0, 62, 0], [2, 64, 0], [4, 67, 3]],
  [[0, 69, 0], [2, 69, 0], [3, 71, 0], [4, 72, 0], [6, 69, 0]],
  [[0, 71, 0], [2, 71, 0], [3, 72, 0], [4, 74, 0], [6, 71, 0]],
  [[0, 72, 0], [2, 76, 0], [4, 74, 0], [5, 72, 0], [6, 67, 0]],
  [[0, 72, 6]],
];
const CHORD = { C: [48, 55, 60, 64], G: [43, 50, 59, 62], A: [45, 52, 60, 64], F: [41, 53, 57, 60] } as const;
const CHORDS: readonly (keyof typeof CHORD)[] = ['C', 'G', 'A', 'F', 'C', 'G', 'F', 'G', 'A', 'F', 'C', 'G', 'F', 'G', 'C', 'C'];
/** The chorus starts here: the first note of its bars comes with a second string. */
const CHORUS = 8;
const laneOf = (m: number): number => (m <= 64 ? 0 : m <= 67 ? 1 : m <= 71 ? 2 : 3);

interface Note { lane: number; t: number; midi: number; hold: number; hit: 0 | 1 | 2 | -1; held: boolean; done: number }
const chart = (): Note[] => TUNE.flatMap((bar, b) => bar.flatMap(([e, midi, h]) => {
  const n: Note = { lane: laneOf(midi), t: LEAD + (b * 8 + e) * E, midi, hold: h * E, hit: 0, held: false, done: 0 };
  return b >= CHORUS && e === 0 && b % 2 === 0 ? [n, { ...n, lane: (n.lane + 2) % 4, midi: midi - 12, hold: 0 }] : [n];
}));
const END = LEAD + 16 * 8 * E + 1;

function backing(): { t: number; play: (t: number) => void }[] {
  const ev: { t: number; play: (t: number) => void }[] = [];
  for (let b = -1; b < 16; b++) {
    const c = CHORD[CHORDS[Math.max(0, b)]!], t0 = LEAD + b * 8 * E, loud = b >= CHORUS;
    for (const e of [0, 3, 4, 6]) ev.push({ t: t0 + e * E, play: (t) => snd.strum(c, t, e === 0 ? 0.75 : 0.5) });
    if (b < 0) { for (const e of [0, 2, 4, 6]) ev.push({ t: t0 + e * E, play: (t) => snd.tick(t) }); continue; }
    for (const e of [0, 4]) ev.push({ t: t0 + e * E, play: (t) => { snd.kick(t, 0.5); snd.bass(c[0] - (c[0] > 45 ? 12 : 0), t, E * 3, 0.7); } });
    for (const e of loud ? [0, 1, 2, 3, 4, 5, 6, 7] : [2, 6]) ev.push({ t: t0 + e * E, play: (t) => snd.hat(t, e % 2 ? 0.5 : 0.9) });
    if (loud) for (const e of [2, 6]) ev.push({ t: t0 + e * E, play: (t) => snd.clap(t, 0.5) });
  }
  return ev;
}

// The neck in perspective: 0 far … 1 the line where you play.
const scaleAt = (u: number): number => 1 / (1 + 2.5 * (1 - u));
const X = (lane: number, u: number): number => 350 + (lane - 1.5) * 148 * scaleAt(u);
const Y = (u: number): number => 112 + 500 * scaleAt(u);

function Play({ run, paused, end }: PlayProps): ReactNode {
  const g = useRef({ notes: chart(), seq: sequence(backing()), score: 0, combo: 0, best: 0, hits: 0, perfect: 0, heat: 0.2, lit: [-9, -9, -9, -9], spark: [-9, -9, -9, -9], down: [false, false, false, false], over: false, now: 0 }).current;
  const [word, setWord] = useState<Word | null>(null);
  const say = (text: string, cls: string): void => setWord({ text, cls, n: Math.random(), x: 84, y: 48 });
  const total = g.notes.length;
  useLoop(run && !paused && !g.over, (now, dt) => {
    g.now = now;
    g.seq.tick(now);
    for (const n of g.notes) {
      if (n.hit === 0 && now - n.t > 0.16) { n.hit = -1; g.combo = 0; g.heat = Math.max(0, g.heat - 0.05); say('漏掉了', 'miss'); }
      if (n.held) {
        g.score += Math.round(dt * 220);
        n.done = Math.min(n.hold, now - n.t);
        g.spark[n.lane] = now;
        if (n.done >= n.hold) n.held = false;
      }
    }
    if (now > END) {
      g.over = true;
      const acc = g.hits / total, pct = Math.round(acc * 100), win = acc >= 0.7;
      end({
        score: g.score, win, stars: !win ? 0 : acc >= 0.95 ? 3 : acc >= 0.85 ? 2 : 1,
        say: acc >= 0.95 ? '這首歌就交給你了，下次成發你來彈！' : win ? '節奏感很好！要不要來當我們的節奏吉他？' : '手指還不太熟，多來社課練練！',
        facts: [['命中', `${pct}%`], ['完美', g.perfect], ['最高連擊', g.best]],
      });
    }
  });
  const press = (lane: number): void => {
    if (g.down[lane]) return;
    g.down[lane] = true;
    if (!run || paused || g.over) return;
    const now = clock.now();
    g.lit[lane] = now;
    let n: Note | null = null;
    for (const x of g.notes) if (x.lane === lane && x.hit === 0 && Math.abs(x.t - now) < 0.16 && (!n || Math.abs(x.t - now) < Math.abs(n.t - now))) n = x;
    if (!n) { snd.mute(); if (g.combo > 0) say('空刷', 'miss'); g.combo = 0; g.heat = Math.max(0, g.heat - 0.03); return; }
    const perfect = Math.abs(n.t - now) < 0.075;
    n.hit = perfect ? 2 : 1;
    n.held = n.hold > 0;
    snd.pluck(n.midi, undefined, 1.25);
    g.combo++;
    g.best = Math.max(g.best, g.combo);
    g.hits++;
    if (perfect) g.perfect++;
    g.heat = Math.min(1, g.heat + (perfect ? 0.03 : 0.018));
    g.score += Math.round((perfect ? 100 : 60) * (1 + Math.min(g.combo, 30) * 0.05));
    g.spark[lane] = now;
    say(perfect ? '完美！' : '不錯', perfect ? '' : 'ok');
  };
  const release = (lane: number): void => {
    g.down[lane] = false;
    for (const n of g.notes) if (n.lane === lane && n.held) n.held = false;
  };
  useKeys(
    (e) => { const k = CODES.indexOf(e.code); if (k >= 0) { e.preventDefault(); press(k); } },
    (e) => { const k = CODES.indexOf(e.code); if (k >= 0) release(k); },
  );
  const now = g.now, beat = Math.sin((now / (E * 2)) * Math.PI * 2);
  const mood: Mood = g.heat > 0.6 ? 'open' : g.heat < 0.12 && run ? 'sad' : 'smile';
  const strum = run ? Math.sin((now / E) * Math.PI) * 16 : 0;
  return (
    <>
      <Theatre />
      <Actors>
        <Person x={350} y={232} s={0.62} bust look={LOOK} mood={mood} pose={{ hands: [[-20, -58 + strum], [124, -122]], lean: beat * 2, dy: Math.abs(beat) * -5 }} hold={<g transform="translate(8 -66)"><GuitarBody /></g>} />
        <path d={`M${X(-0.62, 0)} ${Y(0)}H${X(3.62, 0)}L${X(3.62, 1.1)} ${Y(1.1)}H${X(-0.62, 1.1)}Z`} fill="#3a2415" stroke={INK} strokeWidth="9" strokeLinejoin="round" />
        {Array.from({ length: 5 }, (_, i) => { const u = 1 - (((((LEAD - now) / (E * 4)) % 1) + 1) % 1 + i) / (SPAN / (E * 4)); return u > 0 ? <path key={i} d={`M${X(-0.6, u)} ${Y(u)}H${X(3.6, u)}`} stroke="#cdb58a" strokeWidth={1 + 3 * scaleAt(u)} opacity=".6" /> : null; })}
        {[0, 1, 2, 3].map((k) => <path key={k} d={`M${X(k, 0)} ${Y(0)}L${X(k, 1.1)} ${Y(1.1)}`} stroke="#f3efe2" strokeWidth="4" />)}
        {[0, 1, 2, 3].map((k) => (
          <g key={k}>
            <ellipse cx={X(k, 1)} cy={Y(1)} rx="62" ry="31" fill={now - g.lit[k]! < 0.12 || g.down[k] ? COLORS[k] : '#2a190e'} stroke={INK} strokeWidth="17" />
            <ellipse cx={X(k, 1)} cy={Y(1)} rx="62" ry="31" fill="none" stroke={COLORS[k]} strokeWidth="8" />
            {!TOUCH && <g transform={`translate(${X(k, 1)} ${Y(1) + 62})`}><rect x="-19" y="-19" width="38" height="36" rx="9" fill="#fffdf6" stroke={INK} strokeWidth="5" /><text y="8" textAnchor="middle" fontSize="23" fill={INK}>{'DFJK'[k]}</text></g>}
          </g>
        ))}
        {[...g.notes].reverse().map((n, i) => {
          const u = 1 - (n.t - now) / SPAN;
          const tail = n.hold && (n.hit === 0 || n.held);
          if (u < 0 || (n.hit !== 0 && !tail) || u > 1.12 && !tail) return null;
          const at = n.held ? 1 : u, s = scaleAt(at), far = Math.max(0, 1 - (n.t + n.hold - now) / SPAN), x = X(n.lane, at), y = Y(at);
          return (
            <g key={i}>
              {tail && <path d={`M${x - 26 * s} ${y}L${X(n.lane, far) - 26 * scaleAt(far)} ${Y(far)}H${X(n.lane, far) + 26 * scaleAt(far)}L${x + 26 * s} ${y}Z`} fill={COLORS[n.lane]} stroke={INK} strokeWidth={6 * s} strokeLinejoin="round" opacity={n.held ? 1 : 0.8} />}
              {!n.held && <><ellipse cx={x} cy={y + 12 * s} rx={58 * s} ry={29 * s} fill={INK} /><ellipse cx={x} cy={y} rx={58 * s} ry={29 * s} fill={COLORS[n.lane]} stroke={INK} strokeWidth={8 * s} /><ellipse cx={x} cy={y - 2 * s} rx={22 * s} ry={10 * s} fill="#fff" /></>}
            </g>
          );
        })}
        {[0, 1, 2, 3].map((k) => { const a = (now - g.spark[k]!) / 0.28; return a >= 0 && a < 1 ? <g key={k} transform={`translate(${X(k, 1)} ${Y(1) - 8})`} stroke="#ffe08a" strokeWidth="9" strokeLinecap="round" opacity={1 - a}>{[-70, -35, 0, 35, 70].map((d) => <path key={d} transform={`rotate(${d})`} d={`M0 ${-46 - a * 40}V${-66 - a * 62}`} />)}</g> : null; })}
      </Actors>
      <Crowd heat={g.heat} />
      <div className="gt-lanes">
        {[0, 1, 2, 3].map((k) => <div key={k} onPointerDown={(e) => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* gone */ } press(k); }} onPointerUp={() => release(k)} onPointerCancel={() => release(k)} />)}
      </div>
      <div className="cl-hud">
        <span className="cl-tag">校園民歌<Bar v={now / END} /></span>
        <span className="cl-tag end">{g.score} 分</span>
      </div>
      {g.combo > 2 && <div className="cl-combo">{g.combo}<small> 連擊</small></div>}
      <Pop w={word} />
    </>
  );
}

const LOOK = { shirt: '#f08a24', pants: '#2d3a5c', hair: '#2b211b', style: 'side' as const };

/** Curtains, two lamps and a wooden stage. */
function Theatre(): ReactNode {
  return useMemo(() => (
    <Backdrop>
      <rect width="1280" height="720" fill="#5b2a4e" />
      {Array.from({ length: 13 }, (_, i) => <path key={i} d={`M${i * 107 - 20} 0V500`} stroke="#4a2140" strokeWidth="26" />)}
      <path d="M150 0L20 570H430ZM1130 0L850 570H1260ZM640 0L360 570H920Z" fill="#ffd98a" opacity=".22" />
      <rect y="470" width="1280" height="250" fill="#8a4a2f" />
      <path d={Array.from({ length: 11 }, (_, i) => `M${i * 128} 470L${(i - 5) * 330 + 640} 720`).join('')} stroke="#6d3823" strokeWidth="6" />
      <path d="M0 470H1280" stroke={INK} strokeWidth="9" />
      {[150, 640, 1130].map((x) => <g key={x} transform={`translate(${x} 0)`}><path d="M-30 0H30L40 40H-40Z" fill="#3a3f47" stroke={INK} strokeWidth="8" /><ellipse cy="40" rx="40" ry="10" fill="#ffe9a8" stroke={INK} strokeWidth="6" /></g>)}
    </Backdrop>
  ), []);
}

export function Guitar({ onFinish }: { onFinish: (r: ClubEnd) => void }): ReactNode {
  return (
    <ClubStage id="guitar" name="吉他社" title="跟著彈" sub="一首約 45 秒的歌" start="開始彈奏" color="#f08a24" host="社長" onFinish={onFinish} play={(p) => <Play {...p} />}
      rules={{
        how: [
          [TOUCH ? '點弦' : <Keys k={['D', 'F', 'J', 'K']} />, '音符滑到圈圈時彈下去'],
          ['兩顆並排', '兩條弦同時彈'],
          ['長長的音', TOUCH ? '手指按住到尾巴結束' : '按住到尾巴結束'],
        ],
        warn: '小提醒',
        tips: [['headphones', '彈到的音才有聲音，旋律是你彈出來的'], ['target', '命中 70% 就過關'], ['ban', '沒有音符時亂刷會斷連擊']],
      }} />
  );
}

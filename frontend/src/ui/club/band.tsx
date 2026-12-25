import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useKeys } from '../storyGames';
import { TOUCH } from '../touch';
import { GuitarBody, INK, Person, type Mood } from './people';
import { clock, sequence, snd } from './sound';
import { Actors, Backdrop, ClubStage, Keys, Pop, useLoop, type ClubEnd, type PlayProps, type Word } from './stage';

/**
 * 熱音社：the band keeps playing and you are the drummer. One bar the president plays you a fill, the next bar is yours, five
 * times over and harder each time; then the whole band plays the ending with you.
 */
const E = 0.3, BAR = 8 * E;
const LEAD = 0.5;
/** 使用者 2026-12-25: D F J K run left to right over the kit (鑼、左鼓、中鼓、右鼓). The patterns go by index here. */
const GONG = 3;
const PADS = [
  { name: '左鼓', key: 'KeyF', ch: 'F', color: '#ef5350', x: 262, y: 596, rx: 92, ry: 48, play: snd.snare },
  { name: '中鼓', key: 'KeyJ', ch: 'J', color: '#9b59d0', x: 438, y: 560, rx: 88, ry: 46, play: snd.tom },
  { name: '右鼓', key: 'KeyK', ch: 'K', color: '#42a5f5', x: 566, y: 654, rx: 108, ry: 56, play: snd.floor },
  { name: '鑼', key: 'KeyD', ch: 'D', color: '#ffd23f', x: 104, y: 520, rx: 98, ry: 34, play: snd.crash },
] as const;
type Pattern = readonly (readonly [number, number])[]; // [eighth, pad]
/** Fills per level; two of them are drawn each game. */
const FILLS: readonly (readonly Pattern[])[] = [
  [[[0, 2], [2, 0], [4, 2], [6, 0]], [[0, 2], [4, 0]], [[0, 2], [2, 2], [4, 0]]],
  [[[0, 2], [2, 0], [3, 0], [4, 2], [6, 0]], [[0, 0], [2, 0], [4, 1], [6, 1]], [[0, 2], [2, 0], [4, 2], [5, 2], [6, 0]]],
  [[[0, 0], [1, 0], [2, 1], [4, 2], [6, 0]], [[0, 2], [2, 0], [4, 1], [5, 1], [6, 2]], [[0, 1], [2, 1], [3, 0], [4, 2], [6, 0]]],
  [[[0, 3], [2, 0], [4, 1], [5, 1], [6, 2]], [[0, 2], [2, 0], [3, 1], [4, 2], [6, 3]], [[0, 0], [1, 1], [2, 2], [4, 0], [6, 3]]],
  [[[0, 0], [1, 0], [2, 1], [3, 1], [4, 2], [5, 2], [6, 3]], [[0, 3], [1, 0], [2, 0], [4, 1], [5, 1], [6, 2], [7, 2]], [[0, 2], [1, 0], [2, 1], [4, 2], [5, 0], [6, 3]]],
];
/** The ending: four bars straight through. */
const FINALE: readonly Pattern[] = [
  [[0, 3], [2, 0], [4, 2], [6, 0]], [[0, 2], [2, 0], [4, 2], [5, 2], [6, 0]],
  [[0, 3], [2, 0], [4, 1], [5, 1], [6, 2]], [[0, 0], [1, 0], [2, 1], [3, 1], [4, 2], [6, 3]],
];
const CHORDS = [[45, 57, 60, 64], [41, 53, 57, 60], [48, 55, 60, 64], [43, 55, 59, 62]];
const PASS = 0.6;
/** Two pads struck closer together than this (s) are one blow on both: no fill asks for that, so it never counts. */
const TOGETHER = 0.1;

interface Bar { t: number; level: number; mine: boolean; pat: Pattern }
interface Hit { t: number; pad: number; bar: number; got: 0 | 1 | -1 }

function song(): { bars: Bar[]; hits: Hit[]; end: number } {
  const bars: Bar[] = [];
  let t = LEAD + BAR;
  FILLS.forEach((set, level) => {
    const skip = Math.floor(Math.random() * 3);
    set.filter((_, i) => i !== skip).forEach((pat) => { bars.push({ t, level, mine: false, pat }, { t: t + BAR, level, mine: true, pat }); t += 2 * BAR; });
  });
  t += BAR; // a bar to breathe before the ending
  FINALE.forEach((pat) => { bars.push({ t, level: 5, mine: true, pat }); t += BAR; });
  const hits = bars.flatMap((b, bar) => (b.mine ? b.pat.map(([e, pad]): Hit => ({ t: b.t + e * E, pad, bar, got: 0 })) : []));
  return { bars, hits, end: t + 1.4 };
}
function backing(s: ReturnType<typeof song>, demo: (pad: number, t: number) => void): { t: number; play: (t: number) => void }[] {
  const ev: { t: number; play: (t: number) => void }[] = [];
  for (const e of [0, 2, 4, 6]) ev.push({ t: LEAD + e * E, play: (t) => snd.tick(t, 2) });
  const last = s.bars.at(-1)!.t, n = Math.round((last - LEAD) / BAR);
  for (let b = 1; b <= n; b++) {
    const t0 = LEAD + b * BAR, c = CHORDS[(b - 1) % 4]!, big = b > n - 5;
    for (let e = 0; e < 8; e++) ev.push({ t: t0 + e * E, play: (t) => { snd.hat(t, e % 2 ? 0.5 : 1); snd.bass(c[0]! - 12, t, E * 0.8, 0.75); } });
    for (const e of big ? [0, 1, 3, 4, 6] : [0, 3]) ev.push({ t: t0 + e * E, play: (t) => snd.stab(c.slice(1), t, big ? 0.24 : 0.4, big ? 1.1 : 0.8) });
  }
  ev.push({ t: last + BAR, play: (t) => { snd.crash(t); snd.kick(t); snd.stab([57, 60, 64, 69], t, 1.2, 1.3); snd.bass(33, t, 1.2); } });
  for (const b of s.bars) if (!b.mine) for (const [e, pad] of b.pat) ev.push({ t: b.t + e * E, play: (t) => { PADS[pad]!.play(t, 0.9); demo(pad, t); } });
  return ev;
}

function Play({ run, paused, end }: PlayProps): ReactNode {
  const g = useRef(null as unknown as { s: ReturnType<typeof song>; seq: ReturnType<typeof sequence>; demos: { pad: number; t: number }[]; now: number; ghosts: number[]; over: boolean; lit: number[]; stick: { x: number; y: number; at: number }[]; combo: number; best: number; score: number; levels: boolean[]; told: number; last: { t: number; pad: number; hit: Hit | null; gain: number } });
  if (!g.current) {
    const s = song(), demos: { pad: number; t: number }[] = [];
    g.current = { s, demos, seq: sequence(backing(s, (pad, t) => demos.push({ pad, t }))), now: 0, ghosts: [0, 0, 0, 0, 0, 0], over: false, lit: [-9, -9, -9, -9], stick: [{ x: 210, y: 640, at: -9 }, { x: 490, y: 640, at: -9 }], combo: 0, best: 0, score: 0, levels: [], told: -1, last: { t: -9, pad: -1, hit: null, gain: 0 } };
  }
  const G = g.current;
  const [word, setWord] = useState<Word | null>(null);
  const say = (text: string, cls = ''): void => setWord({ text, cls, n: Math.random(), x: 82, y: 44 });
  const rate = (level: number): number => {
    const h = G.s.hits.filter((x) => G.s.bars[x.bar]!.level === level);
    return h.filter((x) => x.got === 1).length / (h.length + G.ghosts[level]! * 0.5);
  };
  useLoop(run && !paused && !G.over, (now) => {
    G.now = now;
    G.seq.tick(now);
    for (const d of G.demos) if (now >= d.t && now - d.t < 0.05) G.lit[d.pad] = d.t;
    for (const h of G.s.hits) if (h.got === 0 && now - h.t > 0.15) { h.got = -1; G.combo = 0; say('漏拍', 'miss'); }
    // A level is over when its last bar is: say how it went.
    for (let l = G.told + 1; l < 6; l++) {
      const b = G.s.bars.filter((x) => x.level === l).at(-1)!;
      if (now < b.t + BAR - 0.05) break;
      G.told = l;
      G.levels[l] = rate(l) >= PASS;
      if (G.levels[l]) { say(l === 5 ? '完美收尾！' : '過關！', 'huge'); snd.cheer(undefined, 0.6); } else say('再加油', 'miss');
    }
    if (now > G.s.end) {
      G.over = true;
      const passed = G.levels.filter(Boolean).length, all = G.s.hits.filter((h) => h.got === 1).length / G.s.hits.length;
      end({
        score: G.score, win: passed >= 3, stars: passed < 3 ? 0 : passed >= 6 && all >= 0.92 ? 3 : passed >= 5 && all >= 0.75 ? 2 : 1, extra: passed,
        say: passed >= 6 ? '全部過關！你就是我們缺的鼓手！' : passed >= 3 ? `過了 ${passed} 段，有潛力，來練團吧！` : '先把拍子聽穩，再出手就會進步很多！',
        facts: [['過關', `${passed}/6 段`], ['命中', `${Math.round(all * 100)}%`], ['最高連擊', G.best]],
      });
    }
  });
  const hit = (pad: number): void => {
    const p = PADS[pad]!, now = clock.now();
    const st = G.stick[p.x < 350 ? 0 : 1]!;
    st.x = p.x; st.y = p.y; st.at = now;
    if (!run || paused || G.over) return;
    p.play();
    G.lit[pad] = now;
    const bar = G.s.bars.find((b) => now >= b.t - 0.1 && now < b.t + BAR - 0.1), last = G.last;
    G.last = { t: now, pad, hit: null, gain: 0 };
    const wrong = (text: string): void => {
      if (!bar?.mine) return;
      // One try per note: the wrong pad uses it up, so running over all of them finds nothing.
      for (const x of G.s.hits) if (x.got === 0 && Math.abs(x.t - now) < 0.12) x.got = -1;
      G.ghosts[bar.level]!++;
      G.combo = 0;
      say(text, 'miss');
    };
    if (last.pad !== pad && now - last.t < TOGETHER) {
      if (last.hit) { last.hit.got = -1; G.score -= last.gain; } // the right one among several does not count either
      wrong('一次打一個！');
      return;
    }
    let h: Hit | null = null;
    for (const x of G.s.hits) if (x.pad === pad && x.got === 0 && Math.abs(x.t - now) < 0.15 && (!h || Math.abs(x.t - now) < Math.abs(h.t - now))) h = x;
    if (h) {
      const perfect = Math.abs(h.t - now) < 0.07;
      h.got = 1;
      G.combo++;
      G.best = Math.max(G.best, G.combo);
      G.last.hit = h;
      G.last.gain = Math.round((perfect ? 100 : 60) * (1 + Math.min(G.combo, 20) * 0.05));
      G.score += G.last.gain;
      say(perfect ? '完美！' : '不錯', perfect ? '' : 'ok');
      return;
    }
    wrong('打錯了');
  };
  useKeys((e) => { const k = PADS.findIndex((p) => p.key === e.code); if (k >= 0) { e.preventDefault(); hit(k); } });

  const now = G.now, bi = G.s.bars.findIndex((b) => now < b.t + BAR), bar = G.s.bars[bi] ?? null;
  const soon = bar ? now >= bar.t - 0.02 : false, u = bar ? (now - bar.t) / BAR : 0;
  const beat = Math.sin((now / (E * 2)) * Math.PI * 2), hop = run ? -Math.abs(beat) * 9 : 0, finale = bar?.level === 5;
  const mood: Mood = finale || G.combo > 6 ? 'open' : 'smile';
  const strum = run ? Math.sin((now / E) * Math.PI) * 14 : 0;
  return (
    <>
      <Club now={now} on={run} />
      <Actors>
        <Person x={160} y={362} s={0.5} look={BASS} mood={mood} pose={{ hands: [[-20, -52 + strum], [120, -112]], lean: -beat * 3, dy: hop }} hold={<g transform="translate(8 -58)"><GuitarBody electric color="#2f9a8a" /></g>} />
        <Person x={540} y={362} s={0.5} flip look={LOOK} mood={mood} pose={{ hands: [[-20, -52 - strum], [120, -112]], lean: beat * 3, dy: hop }} hold={<g transform="translate(8 -58)"><GuitarBody electric color="#d8353a" /></g>} />
        <Person x={350} y={352} s={0.5} look={SING} mood={run ? (beat > 0 ? 'open' : 'smile') : 'smile'} pose={{ hands: [[-34, -196], [finale ? 110 : 96, finale ? -300 : -60]], dy: hop, lean: beat * 2 }} inHands={[<g key="m"><path d="M-6 8L-14 54" stroke={INK} strokeWidth="13" strokeLinecap="round" /><circle cx="2" cy="-16" r="15" fill="#8c9196" stroke={INK} strokeWidth="6" /></g>, null]} />
        {PADS.map((p, k) => {
          const a = Math.max(0, 1 - (now - G.lit[k]!) / 0.16), lit = a > 0 && a <= 1;
          return k === GONG ? (
            <g key={k} transform={`translate(${p.x} ${p.y}) rotate(${-9 + a * 10})`}>
              <path d="M0 0V230" stroke={INK} strokeWidth="13" />
              <ellipse rx={p.rx} ry={p.ry} fill={lit ? '#fff3c4' : p.color} stroke={INK} strokeWidth="8" /><ellipse rx={p.rx * 0.6} ry={p.ry * 0.55} fill="none" stroke={INK} strokeWidth="3" opacity=".4" /><ellipse cy="-5" rx="19" ry="11" fill="#e0a800" stroke={INK} strokeWidth="6" />
            </g>
          ) : (
            <g key={k} transform={`translate(${p.x} ${p.y + a * 7})`}>
              <path d={`M${-p.rx} 0V72A${p.rx} ${p.ry} 0 0 0 ${p.rx} 72V0Z`} fill={p.color} stroke={INK} strokeWidth="8" />
              {[-0.7, 0, 0.7].map((d) => <path key={d} d={`M${p.rx * d} ${p.ry * 0.7}v44`} stroke="#fff" strokeWidth="8" strokeLinecap="round" />)}
              <ellipse rx={p.rx} ry={p.ry} fill="#fff" stroke={INK} strokeWidth="8" /><ellipse rx={p.rx - 13} ry={p.ry - 9} fill={lit ? p.color : '#f3f1e8'} />
            </g>
          );
        })}
        {!TOUCH && PADS.map((p, k) => <g key={p.ch} transform={`translate(${p.x} ${p.y - (k === GONG ? 34 : 0)})`}><rect x="-19" y="-19" width="38" height="36" rx="9" fill="#fffdf6" stroke={INK} strokeWidth="5" /><text y="8" textAnchor="middle" fontSize="23" fill={INK}>{p.ch}</text></g>)}
        {G.stick.map((s, i) => {
          const a = Math.min(1, Math.max(0, (now - s.at) / 0.2)), o = i ? 1 : -1, tx = s.x + o * 14, ty = s.y - 4 - Math.sin(a * Math.PI * 0.5) * 78, bx = 350 + o * 190 + (s.x - 350) * 0.25;
          return <g key={i} strokeLinecap="round"><path d={`M${bx} 760L${tx} ${ty}`} stroke={INK} strokeWidth="24" /><path d={`M${bx} 760L${tx} ${ty}`} stroke="#e3b87a" strokeWidth="12" /><circle cx={bx} cy="712" r="36" fill="#fdfdf8" stroke={INK} strokeWidth="9" /></g>;
        })}
      </Actors>
      <svg className="bd-hit" viewBox="0 0 700 720" preserveAspectRatio="xMidYMax meet">{PADS.map((p, k) => <ellipse key={k} cx={p.x} cy={p.y + (k === GONG ? 0 : 26)} rx={p.rx + 10} ry={p.ry + (k === GONG ? 26 : 34)} onPointerDown={(e) => { e.preventDefault(); hit(k); }} />)}</svg>
      <div className="cl-hud">
        <span className="cl-tag">{!bar || !run ? '六段挑戰' : finale ? '最後合奏' : `第 ${bar.level + 1}/6 段`}</span>
        <span className="cl-tag">{[0, 1, 2, 3, 4, 5].map((l) => <i key={l} style={{ width: 14, height: 14, borderRadius: 5, border: `3px solid ${INK}`, background: G.levels[l] ? '#45c46a' : G.levels[l] === false ? '#cfd6cd' : '#fff' }} />)}</span>
        <span className="cl-tag end">{G.score} 分</span>
      </div>
      {bar && run && (
        <>
          <div className={`bd-sheet${bar.mine ? ' mine' : ''}`}>
            {[GONG, 0, 1, 2].map((r) => (
              <div key={r} className="bd-line">
                {Array.from({ length: 8 }, (_, e) => {
                  const on = bar.pat.some(([x, p]) => x === e && p === r), h = bar.mine && on ? G.s.hits.find((x) => x.bar === bi && x.pad === r && Math.abs(x.t - bar.t - e * E) < 0.01) : null;
                  return <i key={e}>{on && <b className={h?.got === 1 ? 'ok' : h?.got === -1 ? 'no' : ''} style={{ background: PADS[r]!.color }} />}</i>;
                })}
              </div>
            ))}
            {soon && <span className="bd-head" style={{ left: `calc(12px + (100% - 24px) * ${Math.min(1, u)})` }} />}
          </div>
          <div className={`bd-turn${bar.mine ? ' mine' : ''}`} key={`${bi}`}>{!soon ? '準備……' : finale ? '一起來！' : bar.mine ? '換你！' : '先聽'}</div>
        </>
      )}
      <Pop w={word} />
    </>
  );
}

const LOOK = { shirt: '#1f1f24', pants: '#3a3f47', hair: '#8a2be2', style: 'spiky' as const };
const BASS = { shirt: '#2f9a8a', pants: '#2d3a5c', hair: '#1c1a19', style: 'long' as const };
const SING = { shirt: '#ffd23f', pants: '#2d3a5c', hair: '#6b3a1e', style: 'side' as const, band: '#d8353a' };

/** A dark rehearsal room: amps, posters, lamps that change with the beat. */
function Club({ now, on }: { now: number; on: boolean }): ReactNode {
  const k = on ? Math.floor(now / (E * 4)) % 2 : 0;
  return useMemo(() => (
    <Backdrop>
      <rect width="1280" height="720" fill="#2b2350" />
      <path d="M160 0L-60 460H330Z" fill={k ? '#ff5fa8' : '#4fc3f7'} opacity=".3" /><path d="M1120 0L950 460H1340Z" fill={k ? '#4fc3f7' : '#ff5fa8'} opacity=".3" /><path d="M640 0L430 460H850Z" fill="#ffd98a" opacity=".24" />
      {[90, 990].map((x) => <g key={x} stroke={INK} strokeWidth="8"><rect x={x} y="250" width="200" height="200" rx="12" fill="#3a3f47" /><circle cx={x + 100} cy="360" r="62" fill="#23252b" /><circle cx={x + 100} cy="360" r="22" fill="#5d636c" /><path d={`M${x + 24} 280h152`} stroke="#ffd23f" /></g>)}
      <rect y="446" width="1280" height="274" fill="#4a3a78" /><path d="M0 446H1280" stroke={INK} strokeWidth="9" />
      <ellipse cx="640" cy="640" rx="560" ry="150" fill="#d8353a" stroke={INK} strokeWidth="9" /><ellipse cx="640" cy="640" rx="500" ry="124" fill="none" stroke="#ffd98a" strokeWidth="7" />
    </Backdrop>
  ), [k]);
}

export function Band({ onFinish }: { onFinish: (r: ClubEnd) => void }): ReactNode {
  return (
    <ClubStage id="band" name="熱音社" title="當一天鼓手" sub="六段・約 1 分鐘" start="拿起鼓棒" color="#8a2be2" host="社長" onFinish={onFinish} play={(p) => <Play {...p} />}
      rules={{
        how: [
          ['先聽', '社長先打一小節'],
          ['換你！', '下一小節照著打一次'],
          [TOUCH ? '點鼓' : <Keys k={['D', 'F', 'J', 'K']} />, '由左到右：鑼、左鼓、中鼓、右鼓'],
        ],
        warn: '小提醒',
        tips: [['headphones', '樂團不會停，跟著拍子走'], ['check', '一次只打一個，同時按好幾個不算；六成對就過'], ['trophy', '過 3 段就成功，最後一段全團合奏']],
      }} />
  );
}

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useKeys } from '../storyGames';
import { TOUCH } from '../touch';
import { Crowd, INK, Person, REST, Yun, blend, type Pose } from './people';
import { clock, snd } from './sound';
import { Actors, Backdrop, ClubStage, Keys, Pad, Pop, useLoop, type ClubEnd, type PlayProps, type Word } from './stage';

/**
 * 熱舞社：ten rounds of eight beats. Type the arrows, then stomp on beat eight. You and the president dance what you type; the better
 * it goes, the more people come to watch.
 */
const CODES = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const PATHS = ['M12 20V4M5 11l7-7 7 7', 'M12 4v16M5 13l7 7 7-7', 'M20 12H4M11 5l-7 7 7 7', 'M4 12h16M13 5l7 7-7 7'];
export const Arrow = ({ k }: { k: number }): ReactNode => <svg viewBox="0 0 24 24"><path d={PATHS[k]} /></svg>;
const ROUNDS = 10;
const STOMP = 7; // beats into the round
export const DANCE_WIN = 2000;
const NOTE = [72, 67, 69, 74];
const POSES: readonly Pose[] = [
  { hands: [[-74, -372], [74, -372]], dy: -16 },
  { hands: [[-132, -84], [132, -84]], feet: [[-84, 190], [84, 190]], dy: 62 },
  { hands: [[-196, -196], [-52, -96]], feet: [[-84, 190], [34, 190]], lean: -13 },
  { hands: [[52, -96], [196, -196]], feet: [[-34, 190], [84, 190]], lean: 13 },
];
const FINISH: Pose = { hands: [[-182, -286], [92, -70]], feet: [[-62, 190], [92, 150]], lean: 7, dy: -24 };
const TRIP: Pose = { hands: [[-150, -60], [150, -100]], feet: [[-20, 190], [60, 176]], lean: 17, dy: 26 };

const bpmOf = (r: number): number => 96 + r * 4;
const seqOf = (r: number): number[] => Array.from({ length: Math.min(9, 3 + Math.floor(r * 0.75)) }, () => Math.floor(Math.random() * 4));
const ROOTS = [33, 33, 36, 38];

function Play({ run, paused, end }: PlayProps): ReactNode {
  const g = useRef({
    r: 0, t0: 0.15, seq: seqOf(0), typed: 0, hit: false, beat: -1, score: 0, combo: 0, best: 0, perfect: 0, over: false, now: 0, heat: 0.1,
    me: REST, lead: REST, meTo: REST, meUntil: 0, wrong: 0,
  }).current;
  const [word, setWord] = useState<Word | null>(null);
  const say = (text: string, cls = ''): void => setWord({ text, cls, n: Math.random(), x: 80, y: 26 });
  const spb = 60 / bpmOf(g.r);
  useLoop(run && !paused && !g.over, (now, dt) => {
    g.now = now;
    // The groove, half a beat at a time, a little ahead of the clock.
    const half = Math.floor((now + 0.12 - g.t0) / (spb / 2));
    while (g.beat < half && g.beat < 15) {
      g.beat++;
      const b = g.beat, t = g.t0 + (b * spb) / 2, root = ROOTS[g.r % 4]!;
      snd.hat(t, b % 2 ? 1 : 0.6);
      if (b % 4 === 0 || b === 11) snd.kick(t, 0.8);
      if (b % 4 === 2) snd.clap(t, 0.9);
      if ([0, 3, 6, 8, 11, 13].includes(b)) snd.bass(root + (b === 6 ? 12 : b === 13 ? 7 : 0), t, spb * 0.4, 0.9);
      if ([2, 5, 10].includes(b)) snd.stab([root + 24, root + 27, root + 31], t, 0.12, 0.9);
    }
    const u = (now - g.t0) / spb;
    if (!g.hit && u > STOMP + 0.2 / spb) { g.hit = true; miss(g.typed < g.seq.length ? '沒打完' : '忘了踏'); }
    // The president shows the arrows, evenly over the first six beats.
    const k = Math.floor((u / 6) * g.seq.length);
    g.lead = blend(g.lead, u >= STOMP - 0.15 ? FINISH : k >= 0 && k < g.seq.length ? POSES[g.seq[k]!]! : REST, Math.min(1, dt * 16));
    g.me = blend(g.me, now < g.meUntil ? g.meTo : { ...REST, dy: Math.abs(Math.sin(u * Math.PI)) * -9 }, Math.min(1, dt * 18));
    if (u >= 8) {
      if (g.r + 1 >= ROUNDS) {
        g.over = true;
        const s = g.score, win = s >= DANCE_WIN;
        end({
          score: s, win, stars: s >= 3100 ? 3 : s >= 2700 ? 2 : win ? 1 : 0, extra: g.perfect,
          say: s >= 3100 ? '跳得超好！要不要直接入社？' : win ? '有律動感喔！來社課一起跳吧！' : '多練幾次就會了，鏡子隨時都在！',
          facts: [['完美', `${g.perfect}/${ROUNDS}`], ['最高連段', g.best], ['目標', DANCE_WIN]],
        });
        return;
      }
      g.t0 += 8 * spb;
      g.r++;
      g.seq = seqOf(g.r);
      g.typed = 0; g.hit = false; g.beat = -1;
    }
  });
  const move = (p: Pose, secs: number): void => { g.meTo = p; g.meUntil = clock.now() + secs; };
  const miss = (text: string): void => { g.combo = 0; g.heat = Math.max(0, g.heat - 0.18); say(text, 'miss'); snd.bad(); move(TRIP, 0.5); };
  const arrow = (a: number): void => {
    if (!run || paused || g.over || g.hit || g.typed >= g.seq.length) return;
    if (g.seq[g.typed] === a) { g.typed++; snd.note(NOTE[a]! + (g.typed > 5 ? 12 : 0)); move(POSES[a]!, 0.34); } else { g.typed = 0; g.wrong++; snd.bad(); move(TRIP, 0.25); }
  };
  const stomp = (): void => {
    if (!run || paused || g.over || g.hit) return;
    const off = Math.abs(clock.now() - g.t0 - STOMP * spb);
    if (g.typed < g.seq.length && clock.now() - g.t0 < (STOMP - 1) * spb) return; // still typing: an early Space is forgiven
    g.hit = true;
    if (g.typed < g.seq.length) { miss('沒打完'); return; }
    if (off > 0.2) { miss('時機不對'); return; }
    const perfect = off <= 0.085;
    g.combo++;
    g.best = Math.max(g.best, g.combo);
    if (perfect) g.perfect++;
    g.heat = Math.min(1, g.heat + (perfect ? 0.15 : 0.1));
    g.score += Math.round(((perfect ? 150 : 105) * g.seq.length) / 4 * (1 + g.combo * 0.1));
    snd.crash(undefined, 0.7);
    snd.kick();
    if (g.combo % 4 === 0) snd.cheer(undefined, 0.7);
    say(perfect ? '完美！' : '很好！', perfect ? 'huge' : 'ok');
    move(FINISH, 0.8);
  };
  useKeys((e) => {
    const a = CODES.indexOf(e.code);
    if (a >= 0) { e.preventDefault(); arrow(a); } else if (e.code === 'Space') { e.preventDefault(); stomp(); }
  });
  const u = run || g.over ? Math.max(0, Math.min(8, (g.now - g.t0) / spb)) : 0;
  return (
    <>
      <Disco k={run ? Math.floor(u) % 4 : 0} />
      <Actors className={TOUCH ? 'dn-up touch' : 'dn-up'}>
        <Person x={212} y={372} s={0.8} look={LOOK} pose={g.lead} mood={g.combo > 2 ? 'open' : 'smile'} />
        <Yun x={488} y={372} s={0.8} pose={g.me} mood={g.combo === 0 && g.r > 0 ? 'wow' : g.combo > 1 ? 'open' : 'smile'} />
      </Actors>
      <Crowd heat={g.heat} color="#3b1240" />
      <div className="dn-box">
        <div className={`dn-seq${g.wrong ? ' shake' : ''}`} key={g.wrong}>{g.seq.map((a, i) => <span key={i} className={i < g.typed ? 'done' : i === g.typed && run ? 'next' : ''}><Arrow k={a} /></span>)}</div>
        <div className="dn-beat">
          {[1, 2, 3, 4, 5, 6].map((b) => <i key={b} style={{ left: `${(b / 8) * 100}%` }} />)}
          <b style={{ left: `${(STOMP / 8) * 100}%` }} /><em style={{ left: `${(u / 8) * 100}%` }} />
        </div>
        {TOUCH && <div className="dn-keys">{[2, 1, 0, 3].map((k) => <Pad key={k} on={() => arrow(k)}><Arrow k={k} /></Pad>)}<Pad on={stomp} className="stomp" lit={g.typed >= g.seq.length && !g.hit}>踏！</Pad></div>}
      </div>
      <div className="cl-hud">
        <span className="cl-tag">第 {g.r + 1}/{ROUNDS} 段</span>
        {g.combo > 1 && <span className="cl-tag">{g.combo} 連段</span>}
        <span className="cl-tag end">{g.score} / {DANCE_WIN} 分</span>
      </div>
      <Pop w={word} />
    </>
  );
}

const LOOK = { shirt: '#ff4fa3', pants: '#1f1f24', hair: '#151515', style: 'side' as const, band: '#ffd23f' };

/** The mirror room as a dance floor: tiles light up with the beat. */
function Disco({ k }: { k: number }): ReactNode {
  return useMemo(() => (
    <Backdrop>
      <rect width="1280" height="720" fill="#ff8fc4" />
      {Array.from({ length: 5 }, (_, i) => <g key={i}><rect x={i * 260 - 4} y="70" width="244" height="330" rx="14" fill="#bfe8f2" stroke={INK} strokeWidth="8" /><path d={`M${i * 260 + 40} 370L${i * 260 + 180} 100M${i * 260 + 86} 370L${i * 260 + 226} 100`} stroke="#e8f8fc" strokeWidth="16" /></g>)}
      <rect y="420" width="1280" height="300" fill="#7a2f7d" />
      {[0, 1, 2, 3].flatMap((r) => Array.from({ length: 14 }, (_, c) => {
        const y0 = 420 + [0, 48, 116, 206][r]!, y1 = 420 + [48, 116, 206, 320][r]!, f = (y: number): number => 0.55 + (y - 420) / 330, x = (n: number, y: number): number => 640 + (n - 7) * 150 * f(y);
        return (r + c + k) % 4 === 0 ? <path key={`${r}-${c}`} d={`M${x(c, y0)} ${y0}H${x(c + 1, y0)}L${x(c + 1, y1)} ${y1}H${x(c, y1)}Z`} fill={['#ffd23f', '#4fc3f7', '#ff5fa8', '#7ee08a'][(r * 3 + c) % 4]} opacity=".85" /> : null;
      }))}
      <path d="M0 420H1280" stroke={INK} strokeWidth="9" />
      <path d="M640 0V26" stroke={INK} strokeWidth="6" /><circle cx="640" cy="66" r="42" fill="#e6ecf2" stroke={INK} strokeWidth="8" /><path d="M602 52H678M600 74H680M624 28Q610 66 624 104M656 28Q670 66 656 104" stroke={INK} strokeWidth="4" fill="none" />
    </Backdrop>
  ), [k]);
}

export function Dance({ onFinish }: { onFinish: (r: ClubEnd) => void }): ReactNode {
  return (
    <ClubStage id="dance" name="熱舞社" title="方向鍵舞" sub={`${ROUNDS} 段・約 45 秒`} start="開始跳舞" color="#ff4fa3" host="社長" onFinish={onFinish} play={(p) => <Play {...p} />}
      rules={{
        how: [
          [TOUCH ? '點方向鍵' : <Keys k={['↑', '↓', '←', '→']} />, '照著箭頭跳，按錯要重頭來'],
          [TOUCH ? '點「踏！」' : <kbd>空白鍵</kbd>, '游標走到黃色框時踏下去'],
        ],
        warn: '小提醒',
        tips: [['headphones', '黃色框就是第八拍，用聽的更準'], ['flag', `拿到 ${DANCE_WIN} 分過關`], ['trophy', '連續成功加分更多，觀眾也會變多']],
      }} />
  );
}

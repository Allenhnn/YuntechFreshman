import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { storyEvents } from '../story/storyRuntime';
import { useApi } from './api';
import { FX, successFx } from './fx';
import { audio, drum, IntroBtns, useKeys } from './storyGames';
import { Hearts, Icon } from './icons';
import { useTopTimer } from './topTimer';
import { TOUCH } from './touch';

/**
 * 社團博覽會 booth games (Day 4, 活動中心 B1); 熱舞社 and 熱音社 reuse the dance and drum games.
 *  - 吉他社: notes slide down four strings; strum D F J K as each reaches the line.
 *  - 拳擊社: the coach holds up a mitt (← → ↑ to punch it) or swings at you (↓ to duck).
 *  - 德州撲克社: heads-up Texas Hold'em against the club president, six hands.
 *  - 桌球社: top-down table tennis against the president, first to 5.
 */

type Club = 'guitar' | 'boxing' | 'poker' | 'pingpong';
const finish = (club: Club, score: number, win: boolean): void => storyEvents.finishScene({ kind: 'club', club, score, win });

// ---------- 吉他社 ----------
const STRINGS = [
  { key: 'KeyD', label: 'D', color: '#ef5350', f: 164.8 },
  { key: 'KeyF', label: 'F', color: '#ffa726', f: 196.0 },
  { key: 'KeyJ', label: 'J', color: '#66bb6a', f: 246.9 },
  { key: 'KeyK', label: 'K', color: '#42a5f5', f: 329.6 },
];
function pluck(f: number, ok = true): void {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  for (const [mul, gain] of [[1, 0.28], [2, 0.1], [3, 0.05]] as const) {
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f * mul * (ok ? 1 : 0.94);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.9);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + 1);
  }
}
const GUITAR_SPAN = 1.8; // seconds a note is on screen before the line
interface GNote { lane: number; t: number; hit: 0 | 1 | 2 | -1 }

export function Guitar(): ReactNode {
  const notes = useMemo<GNote[]>(() => {
    const out: GNote[] = [];
    const beat = 60 / 104;
    let t = 2.2;
    for (let i = 0; i < 44; i++) {
      const lane = Math.floor(Math.random() * 4);
      out.push({ lane, t, hit: 0 });
      if (i > 8 && Math.random() < 0.22) out.push({ lane: (lane + 1 + Math.floor(Math.random() * 3)) % 4, t, hit: 0 }); // a two-string chord
      t += beat * (i > 20 && Math.random() < 0.35 ? 0.5 : 1);
    }
    return out;
  }, []);
  const [phase, setPhase] = useState<'intro' | 'play' | 'over'>('intro');
  const [, setFrame] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [judge, setJudge] = useState<{ text: string; cls: string; n: number } | null>(null);
  const [lit, setLit] = useState<number | null>(null);
  const t0 = useRef(0);
  const st = useRef({ score: 0, combo: 0, best: 0 });
  const now = (): number => performance.now() / 1000 - t0.current;
  useEffect(() => {
    if (phase !== 'play') return undefined;
    let raf = 0;
    const step = (): void => {
      const t = now();
      for (const n of notes) if (n.hit === 0 && t - n.t > 0.16) { n.hit = -1; st.current.combo = 0; setCombo(0); setJudge({ text: 'MISS', cls: 'miss', n: Math.random() }); }
      setFrame((f) => f + 1);
      if (t > notes[notes.length - 1]!.t + 1.2) { setPhase('over'); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [phase, notes]);
  const songEnd = notes[notes.length - 1]!.t + 1.2;
  useTopTimer(phase === 'play' ? { label: '吉他社・跟著彈', left: songEnd - now(), total: songEnd, where: '彈完整首歌' } : null);
  const strum = (lane: number): void => {
    setLit(lane);
    window.setTimeout(() => setLit((l) => (l === lane ? null : l)), 110);
    if (phase !== 'play') { pluck(STRINGS[lane]!.f); return; }
    const t = now();
    let best: GNote | null = null;
    for (const n of notes) if (n.lane === lane && n.hit === 0 && Math.abs(n.t - t) < 0.16 && (!best || Math.abs(n.t - t) < Math.abs(best.t - t))) best = n;
    if (!best) { pluck(STRINGS[lane]!.f, false); st.current.combo = 0; setCombo(0); setJudge({ text: '空刷', cls: 'miss', n: Math.random() }); return; }
    const perfect = Math.abs(best.t - t) < 0.07;
    best.hit = perfect ? 2 : 1;
    pluck(STRINGS[lane]!.f);
    const s = st.current;
    s.combo++;
    s.best = Math.max(s.best, s.combo);
    s.score += Math.round((perfect ? 100 : 60) * (1 + Math.min(s.combo, 30) * 0.05));
    setScore(s.score);
    setCombo(s.combo);
    setJudge({ text: perfect ? 'PERFECT' : 'GOOD', cls: perfect ? 'perfect' : 'great', n: Math.random() });
  };
  useKeys((e) => {
    const k = STRINGS.findIndex((s) => s.key === e.code);
    if (k >= 0) { e.preventDefault(); strum(k); }
  });
  const hits = notes.filter((n) => n.hit > 0).length;
  const acc = Math.round((hits / notes.length) * 100);
  const win = acc >= 70;
  if (phase === 'intro') {
    return (
      <div className="club-game guitar game-intro">
        <div className="speaker"><Icon name="guitar" /> 吉他社・刷弦節奏</div>
        <p className="story-text">社長：「音符會沿著四條弦滑下來，碰到底下的白線時{TOUCH ? '點那條弦' : '按對應的鍵（D F J K）'}刷下去。同時出現兩顆就一起按！命中七成以上就算過關。」</p>
        <IntroBtns label="開始彈奏" onStart={() => { audio(); t0.current = performance.now() / 1000; setPhase('play'); }} />
      </div>
    );
  }
  if (phase === 'over') {
    return (
      <div className="club-game guitar">
        <div className="speaker"><Icon name="guitar" /> 吉他社・結算</div>
        <p className="story-text">分數 <b>{score}</b>　命中 {hits}/{notes.length}（{acc}%）　最高連擊 {st.current.best}<br />{win ? '社長：「節奏感很好！要不要來當我們的節奏吉他？」' : '社長：「手指還不太熟，多來社課練練！」'}</p>
        <button className="btn primary" onClick={() => finish('guitar', score, win)}>謝謝社長</button>
      </div>
    );
  }
  const t = now();
  return (
    <div className="club-game guitar">
      <div className="speaker"><Icon name="guitar" /> 吉他社　分數 {score}　{combo > 1 ? `${combo} COMBO` : ''}</div>
      <div className="gt-neck">
        {STRINGS.map((s, k) => (
          <div key={k} className={`gt-string${lit === k ? ' lit' : ''}`} style={{ ['--c' as string]: s.color }} onPointerDown={(e) => { e.preventDefault(); strum(k); }}>
            {notes.map((n, i) => {
              if (n.lane !== k || n.hit !== 0) return null;
              const u = 1 - (n.t - t) / GUITAR_SPAN;
              if (u < -0.05 || u > 1.1) return null;
              return <i key={i} className="gt-note" style={{ top: `${u * 88}%` }} />;
            })}
            <kbd>{s.label}</kbd>
          </div>
        ))}
        <div className="gt-line" />
      </div>
      <div className={`dance-judge ${judge?.cls ?? ''}`} key={judge?.n ?? 0}>{judge?.text ?? ''}</div>
      <small className="awake-hint">{TOUCH ? '音符碰到白線時點那條弦。' : '音符碰到白線時按 D F J K（或點弦）。'}</small>
    </div>
  );
}

// ---------- 拳擊社 ----------
type Cue = 'left' | 'right' | 'up' | 'duck';
const CUE: Record<Cue, { key: string; ch: string; text: string }> = {
  left: { key: 'ArrowLeft', ch: '←', text: '左手靶！' },
  right: { key: 'ArrowRight', ch: '→', text: '右手靶！' },
  up: { key: 'ArrowUp', ch: '↑', text: '上勾拳！' },
  duck: { key: 'ArrowDown', ch: '↓', text: '閃！' },
};
const BOX_TIME = 30;
const BOX_GOAL = 1800;

export function Boxing(): ReactNode {
  const [phase, setPhase] = useState<'intro' | 'play' | 'over'>('intro');
  const [cue, setCue] = useState<{ c: Cue; at: number; win: number; id: number } | null>(null);
  const [left, setLeft] = useState(BOX_TIME);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [hearts, setHearts] = useState(3);
  const [flash, setFlash] = useState<{ text: string; cls: string; n: number } | null>(null);
  const st = useRef({ start: 0, score: 0, combo: 0, hearts: 3, cue: null as { c: Cue; at: number; win: number; id: number } | null, next: 0, n: 0, over: false });
  const say = (text: string, cls: string): void => setFlash({ text, cls, n: Math.random() });
  const end = (): void => { st.current.over = true; setPhase('over'); setCue(null); };
  useEffect(() => {
    if (phase !== 'play') return undefined;
    let raf = 0;
    const step = (): void => {
      const s = st.current;
      if (s.over) return;
      const t = performance.now() / 1000 - s.start;
      setLeft(Math.max(0, BOX_TIME - t));
      if (t >= BOX_TIME) { end(); return; }
      if (s.cue && t > s.cue.at + s.cue.win) {
        // Too slow: a mitt missed, or the swing lands.
        if (s.cue.c === 'duck') { s.hearts--; setHearts(s.hearts); say('被打中了！', 'miss'); drum(2); if (s.hearts <= 0) { end(); return; } }
        else say('太慢了', 'miss');
        s.combo = 0; setCombo(0);
        s.cue = null; setCue(null);
        s.next = t + 0.35;
      }
      if (!s.cue && t >= s.next) {
        const r = Math.random();
        const c: Cue = t > 3 && r < 0.2 ? 'duck' : r < 0.47 ? 'left' : r < 0.74 ? 'right' : 'up';
        const win = Math.max(0.48, 1.15 - t * 0.022);
        s.cue = { c, at: t, win, id: ++s.n };
        setCue(s.cue);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [phase]);
  const act = (c: Cue): void => {
    const s = st.current;
    if (phase !== 'play' || s.over) return;
    const t = performance.now() / 1000 - s.start;
    if (!s.cue) { s.combo = 0; setCombo(0); say('打空了', 'miss'); return; }
    if (s.cue.c !== c) {
      if (s.cue.c === 'duck') { s.hearts--; setHearts(s.hearts); drum(2); say('沒閃開！', 'miss'); if (s.hearts <= 0) { end(); return; } }
      else say('打錯邊了', 'miss');
      s.combo = 0; setCombo(0);
    } else {
      const quick = (t - s.cue.at) / s.cue.win;
      s.combo++;
      const pts = Math.round((c === 'duck' ? 80 : quick < 0.4 ? 120 : 80) * (1 + Math.min(s.combo, 20) * 0.06));
      s.score += pts;
      setScore(s.score); setCombo(s.combo);
      drum(c === 'duck' ? 4 : c === 'up' ? 1 : 0);
      say(c === 'duck' ? '閃過！' : quick < 0.4 ? '漂亮！' : '好拳', c === 'duck' ? 'great' : quick < 0.4 ? 'perfect' : 'great');
    }
    s.cue = null; setCue(null);
    s.next = t + 0.18 + Math.random() * 0.3;
  };
  useKeys((e) => {
    const c = (Object.keys(CUE) as Cue[]).find((k) => CUE[k].key === e.code);
    if (c) { e.preventDefault(); act(c); }
  });
  useTopTimer(phase === 'play' ? { label: '拳擊社', left, total: BOX_TIME, where: `${BOX_TIME} 秒內拿到 ${BOX_GOAL} 分` } : null);
  const win = score >= BOX_GOAL;
  if (phase === 'intro') {
    return (
      <div className="club-game boxing game-intro">
        <div className="speaker"><Icon name="glove" /> 拳擊社・打手靶</div>
        <p className="story-text">教練：「我舉哪邊的手靶你就打哪邊：← 左、→ 右、↑ 上勾拳。我揮拳過來時按 ↓ 閃開，被打中三次就結束！30 秒內拿到 {BOX_GOAL} 分過關。」</p>
        <IntroBtns label="戴上拳套" onStart={() => { audio(); st.current = { ...st.current, start: performance.now() / 1000, next: 1.2 }; setPhase('play'); }} />
      </div>
    );
  }
  if (phase === 'over') {
    return (
      <div className="club-game boxing">
        <div className="speaker"><Icon name="glove" /> 拳擊社・結算</div>
        <p className="story-text">分數 <b>{score}</b>（目標 {BOX_GOAL}）<br />{win ? '教練：「出拳又快又準！下禮拜來社課，我教你組合拳。」' : hearts <= 0 ? '教練：「防守要加強，眼睛別閉起來！」' : '教練：「還差一點，再快一點！」'}</p>
        <button className="btn primary" onClick={() => finish('boxing', score, win)}>謝謝教練</button>
      </div>
    );
  }
  const pct = cue ? Math.max(0, 1 - (performance.now() / 1000 - st.current.start - cue.at) / cue.win) : 0;
  return (
    <div className="club-game boxing">
      <div className="speaker"><Icon name="glove" /> 拳擊社　{score} 分　{combo > 1 ? `${combo} 連擊` : ''}<small><Hearts left={hearts} /></small></div>
      <div className={`bx-ring${cue?.c === 'duck' ? ' danger' : ''}`}>
        <div className="bx-coach"><Icon name="coach" /></div>
        {cue && (
          <div key={cue.id} className={`bx-cue ${cue.c}`}>
            <span><Icon name={cue.c === 'duck' ? 'fist' : 'glove'} /></span>
            <b>{CUE[cue.c].ch}</b>
            <em>{CUE[cue.c].text}</em>
            <i style={{ width: `${pct * 100}%` }} />
          </div>
        )}
      </div>
      <div className={`dance-judge ${flash?.cls ?? ''}`} key={flash?.n ?? 0}>{flash?.text ?? ''}</div>
      <div className="bx-pads">
        {(['left', 'up', 'duck', 'right'] as Cue[]).map((c) => <button key={c} className="btn" onPointerDown={() => act(c)}><kbd>{CUE[c].ch}</kbd> {c === 'duck' ? '閃' : c === 'up' ? '上勾' : c === 'left' ? '左拳' : '右拳'}</button>)}
      </div>
    </div>
  );
}

// ---------- 德州撲克社 ----------
interface Card { r: number; s: number } // r 2–14, s 0–3
const SUIT = ['♠', '♥', '♦', '♣'];
const RANK = (r: number): string => (r <= 10 ? String(r) : ['J', 'Q', 'K', 'A'][r - 11]!);
const HAND_NAMES = ['高牌', '一對', '兩對', '三條', '順子', '同花', '葫蘆', '四條', '同花順'];
function deck(): Card[] {
  const d: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) d.push({ r, s });
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j]!, d[i]!]; }
  return d;
}
/** Best five of the cards: [category, tie-breakers…] compared lexicographically. */
export function evaluate(cards: Card[]): number[] {
  const bySuit: number[][] = [[], [], [], []];
  const count = new Map<number, number>();
  for (const c of cards) { bySuit[c.s]!.push(c.r); count.set(c.r, (count.get(c.r) ?? 0) + 1); }
  const straightHigh = (ranks: number[]): number => {
    const u = new Set(ranks);
    if (u.has(14)) u.add(1);
    for (let h = 14; h >= 5; h--) { let ok = true; for (let k = 0; k < 5; k++) if (!u.has(h - k)) { ok = false; break; } if (ok) return h; }
    return 0;
  };
  const flush = bySuit.find((s) => s.length >= 5);
  if (flush) { const h = straightHigh(flush); if (h) return [8, h]; }
  const groups = [...count.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const ranksDesc = [...new Set(cards.map((c) => c.r))].sort((a, b) => b - a);
  const kick = (skip: number[], n: number): number[] => ranksDesc.filter((r) => !skip.includes(r)).slice(0, n);
  if (groups[0]![1] === 4) return [7, groups[0]![0], ...kick([groups[0]![0]], 1)];
  if (groups[0]![1] === 3 && groups[1] && groups[1][1] >= 2) return [6, groups[0]![0], groups[1][0]];
  if (flush) return [5, ...flush.sort((a, b) => b - a).slice(0, 5)];
  const sh = straightHigh(ranksDesc);
  if (sh) return [4, sh];
  if (groups[0]![1] === 3) return [3, groups[0]![0], ...kick([groups[0]![0]], 2)];
  if (groups[0]![1] === 2 && groups[1]?.[1] === 2) return [2, groups[0]![0], groups[1][0], ...kick([groups[0]![0], groups[1][0]], 1)];
  if (groups[0]![1] === 2) return [1, groups[0]![0], ...kick([groups[0]![0]], 3)];
  return [0, ...kick([], 5)];
}
const cmp = (a: number[], b: number[]): number => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? 0) - (b[i] ?? 0); if (d) return d; } return 0; };
/** Rough 0–1 strength of a hand for the opponent's decisions. */
function strength(hole: Card[], board: Card[]): number {
  if (board.length === 0) {
    const [a, b] = hole as [Card, Card];
    let v = (a.r + b.r - 4) / 24;
    if (a.r === b.r) v = 0.55 + a.r / 30;
    if (a.s === b.s) v += 0.05;
    return Math.min(1, v);
  }
  const e = evaluate([...hole, ...board]);
  return Math.min(1, e[0]! * 0.16 + (e[1] ?? 0) / 60 + 0.08);
}
const POKER_HANDS = 6;
const START_CHIPS = 200;
const ANTE = 10;
const BET = 20;
type Street = 0 | 3 | 4 | 5;

function CardView({ c, hidden }: { c?: Card; hidden?: boolean }): ReactNode {
  if (!c || hidden) return <span className="pk-card back" />;
  return <span className={`pk-card${c.s === 1 || c.s === 2 ? ' red' : ''}`}>{RANK(c.r)}<small>{SUIT[c.s]}</small></span>;
}

export function Poker(): ReactNode {
  const api = useApi();
  const [hand, setHand] = useState(0);
  const [chips, setChips] = useState({ me: START_CHIPS, ai: START_CHIPS });
  const [cards, setCards] = useState<{ me: Card[]; ai: Card[]; board: Card[] }>({ me: [], ai: [], board: [] });
  const [street, setStreet] = useState<Street>(0);
  const [pot, setPot] = useState(0);
  const [facing, setFacing] = useState(0);
  const [msg, setMsg] = useState('');
  const [phase, setPhase] = useState<'intro' | 'act' | 'result' | 'over'>('intro');
  const [show, setShow] = useState(false);
  const deal = (h: number, ch: { me: number; ai: number }): void => {
    if (h >= POKER_HANDS || ch.me <= 0 || ch.ai <= 0) { setPhase('over'); return; }
    const d = deck();
    const ante = Math.min(ANTE, ch.me, ch.ai);
    setChips({ me: ch.me - ante, ai: ch.ai - ante });
    setPot(ante * 2);
    setCards({ me: [d[0]!, d[2]!], ai: [d[1]!, d[3]!], board: d.slice(4, 9) });
    setStreet(0);
    setFacing(0);
    setShow(false);
    setHand(h);
    setMsg(`第 ${h + 1}/${POKER_HANDS} 手：各下底注 ${ante}。`);
    setPhase('act');
  };
  const board = cards.board.slice(0, street);
  const nextStreet = (p: number, ch: { me: number; ai: number }): void => {
    setFacing(0);
    if (street === 5 || ch.me <= 0 || ch.ai <= 0) { showdown(p, ch); return; }
    setStreet((street === 0 ? 3 : street + 1) as Street);
  };
  const showdown = (p: number, ch: { me: number; ai: number }): void => {
    const me = evaluate([...cards.me, ...cards.board]), ai = evaluate([...cards.ai, ...cards.board]);
    const c = cmp(me, ai);
    setShow(true);
    setStreet(5);
    const res = c > 0 ? { me: ch.me + p, ai: ch.ai } : c < 0 ? { me: ch.me, ai: ch.ai + p } : { me: ch.me + Math.floor(p / 2), ai: ch.ai + Math.ceil(p / 2) };
    setChips(res);
    setPot(0);
    setMsg(c > 0 ? `你的${HAND_NAMES[me[0]!]}贏過社長的${HAND_NAMES[ai[0]!]}，贏得 ${p} 籌碼！` : c < 0 ? `社長的${HAND_NAMES[ai[0]!]}贏過你的${HAND_NAMES[me[0]!]}，輸了 ${p} 籌碼。` : `平手（${HAND_NAMES[me[0]!]}），平分底池。`);
    if (c > 0) successFx('贏了這手！', { color: FX.score, calm: true });
    setPhase('result');
  };
  const aiStrength = (): number => strength(cards.ai, board) + (Math.random() - 0.5) * 0.25;
  /** You check: the president checks behind or bets. */
  const check = (): void => {
    api.click();
    const s = aiStrength();
    if (s > 0.58 && chips.ai > 0 && Math.random() < 0.8 || Math.random() < 0.12) {
      const b = Math.min(BET, chips.ai, chips.me);
      if (b > 0) {
        setChips({ ...chips, ai: chips.ai - b });
        setPot(pot + b);
        setFacing(b);
        setMsg(`社長下注 ${b}。跟注還是棄牌？`);
        return;
      }
    }
    setMsg('社長：「過。」');
    nextStreet(pot, chips);
  };
  const bet = (allIn: boolean): void => {
    api.click();
    const b = allIn ? chips.me : Math.min(BET, chips.me);
    const me = chips.me - b;
    const s = aiStrength();
    const need = Math.min(b, chips.ai);
    const callIt = allIn ? s > 0.62 : s > 0.32 || Math.random() < 0.3;
    if (!callIt) {
      const res = { me: me + pot + b, ai: chips.ai };
      setChips(res);
      setPot(0);
      setMsg(`社長棄牌！你拿下底池 ${pot}。`);
      successFx('社長棄牌！', { color: FX.score, calm: true });
      setPhase('result');
      return;
    }
    const ch = { me: me + (b - need), ai: chips.ai - need };
    setChips(ch);
    setMsg(`社長跟注 ${need}。`);
    nextStreet(pot + need * 2, ch);
    setPot(pot + need * 2);
  };
  const call = (): void => {
    api.click();
    const c = Math.min(facing, chips.me);
    const ch = { ...chips, me: chips.me - c };
    setChips(ch);
    setPot(pot + c);
    nextStreet(pot + c, ch);
  };
  const fold = (): void => {
    api.click();
    setChips({ ...chips, ai: chips.ai + pot });
    setPot(0);
    setMsg(`你棄牌了，社長拿走底池 ${pot}。`);
    setPhase('result');
  };
  const win = chips.me > START_CHIPS;
  if (phase === 'intro') {
    return (
      <div className="club-game poker game-intro">
        <div className="speaker"><Icon name="cards" /> 德州撲克社・單挑社長</div>
        <p className="story-text">社長：「我們用籌碼玩，不賭錢。各 {START_CHIPS} 籌碼，打 {POKER_HANDS} 手。兩張手牌加五張公牌，湊出最大的五張。結束時籌碼比開始多就算你贏！」</p>
        <IntroBtns label="發牌" onStart={() => { deal(0, { me: START_CHIPS, ai: START_CHIPS }); }} />
      </div>
    );
  }
  if (phase === 'over') {
    return (
      <div className="club-game poker">
        <div className="speaker"><Icon name="cards" /> 德州撲克社・結算</div>
        <p className="story-text">你的籌碼 <b>{chips.me}</b>　社長 {chips.ai}<br />{win ? '社長：「讀牌讀得不錯！要不要來參加社內賽？」' : '社長：「機率和位置都很重要，下次再來挑戰！」'}</p>
        <button className="btn primary" onClick={() => finish('poker', chips.me, win)}>謝謝社長</button>
      </div>
    );
  }
  const mine = street > 0 ? evaluate([...cards.me, ...board]) : null;
  return (
    <div className="club-game poker">
      <div className="speaker"><Icon name="cards" /> 第 {hand + 1}/{POKER_HANDS} 手　底池 {pot}<small>你 {chips.me}・社長 {chips.ai}</small></div>
      <div className="pk-table">
        <div className="pk-row"><span className="pk-who">社長</span>{cards.ai.map((c, i) => <CardView key={i} c={c} hidden={!show} />)}</div>
        <div className="pk-row board">{[0, 1, 2, 3, 4].map((i) => <CardView key={i} c={i < street ? cards.board[i] : undefined} hidden={i >= street} />)}</div>
        <div className="pk-row"><span className="pk-who">你</span>{cards.me.map((c, i) => <CardView key={i} c={c} />)}{mine && <em className="pk-made">{HAND_NAMES[mine[0]!]}</em>}</div>
      </div>
      <p className="story-text">{msg}</p>
      {phase === 'act' && (
        <div className="rps-picks">
          {facing > 0 ? (
            <>
              <button className="btn primary" onClick={call}>跟注 {Math.min(facing, chips.me)}</button>
              <button className="btn" onClick={fold}>棄牌</button>
            </>
          ) : (
            <>
              <button className="btn" onClick={check}>過牌</button>
              <button className="btn primary" disabled={chips.me <= 0} onClick={() => bet(false)}>下注 {Math.min(BET, chips.me)}</button>
              <button className="btn" disabled={chips.me <= 0} onClick={() => bet(true)}>All-in</button>
              <button className="btn link" onClick={fold}>棄牌</button>
            </>
          )}
        </div>
      )}
      {phase === 'result' && <button className="btn primary" onClick={() => { api.click(); deal(hand + 1, chips); }}>{hand + 1 >= POKER_HANDS || chips.me <= 0 || chips.ai <= 0 ? '看結算' : '下一手 ▸'}</button>}
    </div>
  );
}

// ---------- 桌球社 ----------
const PP_W = 300, PP_H = 420, PP_PAD = 58, PP_WIN = 5;

export function PingPong(): ReactNode {
  const cv = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<'intro' | 'play' | 'over'>('intro');
  const [score, setScore] = useState({ me: 0, ai: 0 });
  const keys = useRef({ l: false, r: false });
  useKeys(
    (e) => { if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.current.l = true; if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.current.r = true; },
    (e) => { if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.current.l = false; if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.current.r = false; },
  );
  useEffect(() => {
    if (phase !== 'play') return undefined;
    const c = cv.current!;
    const g = c.getContext('2d')!;
    const s = { me: PP_W / 2, ai: PP_W / 2, bx: PP_W / 2, by: PP_H / 2, vx: 0, vy: 0, serve: 1.2, toMe: true, pts: { me: 0, ai: 0 }, mouse: null as number | null, over: false };
    const serve = (toMe: boolean): void => {
      s.bx = PP_W / 2; s.by = PP_H / 2; s.serve = 1; s.toMe = toMe;
      const a = (Math.random() - 0.5) * 0.8;
      s.vx = Math.sin(a) * 210; s.vy = (toMe ? 1 : -1) * 210;
    };
    serve(true);
    const move = (e: PointerEvent): void => { const r = c.getBoundingClientRect(); s.mouse = ((e.clientX - r.left) / r.width) * PP_W; };
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerdown', move); // a finger lands where the paddle should go
    let raf = 0, last = performance.now();
    const point = (me: boolean): void => {
      if (me) s.pts.me++; else s.pts.ai++;
      setScore({ ...s.pts });
      drum(me ? 3 : 2);
      if ((s.pts.me >= PP_WIN || s.pts.ai >= PP_WIN) && Math.abs(s.pts.me - s.pts.ai) >= 2) { s.over = true; window.setTimeout(() => setPhase('over'), 600); return; }
      serve(!me);
    };
    const step = (now: number): void => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      if (s.over) return;
      // Your paddle: the mouse, or ← → / A D.
      if (s.mouse !== null) s.me += Math.max(-520 * dt, Math.min(520 * dt, s.mouse - s.me));
      if (keys.current.l) { s.me -= 380 * dt; s.mouse = null; }
      if (keys.current.r) { s.me += 380 * dt; s.mouse = null; }
      s.me = Math.max(PP_PAD / 2, Math.min(PP_W - PP_PAD / 2, s.me));
      // The president: follows the ball, a little late, at a capped speed.
      const aim = s.vy < 0 ? s.bx + s.vx * 0.06 : PP_W / 2;
      s.ai += Math.max(-235 * dt, Math.min(235 * dt, aim - s.ai));
      if (s.serve > 0) s.serve -= dt;
      else { s.bx += s.vx * dt; s.by += s.vy * dt; }
      if (s.bx < 6 || s.bx > PP_W - 6) { s.vx = -s.vx; s.bx = Math.max(6, Math.min(PP_W - 6, s.bx)); }
      const hit = (px: number, y: number, dir: number): void => {
        const off = (s.bx - px) / (PP_PAD / 2);
        const sp = Math.min(560, Math.hypot(s.vx, s.vy) * 1.06 + 8);
        const a = off * 0.9;
        s.vx = Math.sin(a) * sp; s.vy = dir * Math.cos(a) * sp;
        s.by = y;
        drum(4);
      };
      if (s.vy > 0 && s.by > PP_H - 26 && s.by < PP_H - 10 && Math.abs(s.bx - s.me) < PP_PAD / 2 + 6) hit(s.me, PP_H - 26, -1);
      if (s.vy < 0 && s.by < 26 && s.by > 10 && Math.abs(s.bx - s.ai) < PP_PAD / 2 + 6) hit(s.ai, 26, 1);
      if (s.by > PP_H + 10) point(false);
      if (s.by < -10) point(true);
      // Draw: the blue table, its lines and net, the paddles and the ball.
      g.fillStyle = '#1d4f8f'; g.fillRect(0, 0, PP_W, PP_H);
      g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(3, 3, PP_W - 6, PP_H - 6);
      g.lineWidth = 1.5; g.beginPath(); g.moveTo(PP_W / 2, 0); g.lineTo(PP_W / 2, PP_H); g.stroke();
      g.fillStyle = '#e8e8e8'; g.fillRect(0, PP_H / 2 - 3, PP_W, 6);
      g.fillStyle = '#d8353a'; g.fillRect(s.me - PP_PAD / 2, PP_H - 24, PP_PAD, 10);
      g.fillStyle = '#222'; g.fillRect(s.ai - PP_PAD / 2, 14, PP_PAD, 10);
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(s.bx + 3, s.by + 4, 6, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff6e0'; g.beginPath(); g.arc(s.bx, s.by, 6, 0, Math.PI * 2); g.fill();
      if (s.serve > 0) { g.fillStyle = '#fff'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.fillText(s.toMe ? '社長發球' : '你發球', PP_W / 2, PP_H / 2 - 20); }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); c.removeEventListener('pointermove', move); c.removeEventListener('pointerdown', move); };
  }, [phase]);
  const win = score.me > score.ai;
  if (phase === 'intro') {
    return (
      <div className="club-game pingpong game-intro">
        <div className="speaker"><Icon name="paddle" /> 桌球社・和社長對打</div>
        <p className="story-text">社長：「你是下面的紅色球拍，用滑鼠、手指或 ← → 移動。球打在拍子的邊邊會斜斜飛出去，越打越快。先拿 {PP_WIN} 分（領先 2 分）的人贏！」</p>
        <IntroBtns label="開打" onStart={() => { audio(); setScore({ me: 0, ai: 0 }); setPhase('play'); }} />
      </div>
    );
  }
  if (phase === 'over') {
    return (
      <div className="club-game pingpong">
        <div className="speaker"><Icon name="paddle" /> 桌球社・結算</div>
        <p className="story-text">比分 <b>{score.me} : {score.ai}</b><br />{win ? '社長：「贏我了？！你一定要來校隊！」' : '社長：「反應不錯，再練練就能贏我了。」'}</p>
        <button className="btn primary" onClick={() => finish('pingpong', score.me * 100, win)}>謝謝社長</button>
      </div>
    );
  }
  return (
    <div className="club-game pingpong">
      <div className="speaker"><Icon name="paddle" /> 你 {score.me} : {score.ai} 社長</div>
      <canvas ref={cv} width={PP_W} height={PP_H} className="pp-canvas" />
      <small className="awake-hint">{TOUCH ? '手指在球桌上左右滑動移動球拍。' : '滑鼠左右移動，或按 ← →（A D）。'}</small>
    </div>
  );
}

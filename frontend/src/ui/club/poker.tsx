import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useApi } from '../api';
import { INK, Person, type Mood, type Pose } from './people';
import { snd } from './sound';
import { Actors, Backdrop, Bar, ClubStage, Pad, Pop, type ClubEnd, type PlayProps, type Word } from './stage';

/**
 * 德州撲克社：heads-up Texas Hold'em against the president, six hands, chips only. You see how strong your hand is; he shows it on
 * his face, most of the time.
 */
interface Card { r: number; s: number } // r 2–14, s 0–3
const RANK = (r: number): string => (r <= 10 ? String(r) : ['J', 'Q', 'K', 'A'][r - 11]!);
const SUITS = [
  'M12 2C9 7 3 10 3 15a4.5 4.5 0 0 0 8 2.8Q10.5 21 9 22h6q-1.5-1-2-4.2A4.5 4.5 0 0 0 21 15c0-5-6-8-9-13Z',
  'M12 21C5 15 2 12 2 8a5 5 0 0 1 10-1.5A5 5 0 0 1 22 8c0 4-3 7-10 13Z',
  'M12 1.5L20.5 12 12 22.5 3.5 12Z',
  'M12 2a4.8 4.8 0 0 0-4 7.5A4.8 4.8 0 1 0 11 17.2Q10.5 21 9 22h6q-1.5-1-2-4.8a4.8 4.8 0 1 0 3-7.7A4.8 4.8 0 0 0 12 2Z',
];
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
/** The five of the cards that make the hand (to light them up). */
function bestFive(cards: Card[]): Card[] {
  let best: Card[] = [], val: number[] = [];
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
    const five = cards.filter((_, k) => k !== i && k !== j), v = evaluate(five);
    if (!best.length || cmp(v, val) > 0) { best = five; val = v; }
  }
  return best;
}
/** Chance to win against two unknown cards (0–1), by playing it out. */
function equity(hole: Card[], board: Card[], runs = 220): number {
  const seen = new Set([...hole, ...board].map((c) => c.s * 20 + c.r));
  let w = 0;
  for (let i = 0; i < runs; i++) {
    const d = deck().filter((c) => !seen.has(c.s * 20 + c.r)), full = [...board, ...d.slice(2, 7 - board.length)];
    const c = cmp(evaluate([...hole, ...full]), evaluate([d[0]!, d[1]!, ...full]));
    w += c > 0 ? 1 : c === 0 ? 0.5 : 0;
  }
  return w / runs;
}
const HANDS = 6, START = 200, ANTE = 10;
type Street = 0 | 3 | 4 | 5;
interface Chips { me: number; ai: number }

function CardView({ c, back, win, i = 0 }: { c?: Card; back?: boolean; win?: boolean; i?: number }): ReactNode {
  if (!c) return <span className="pk-c slot" />;
  if (back) return <span className="pk-c back" style={{ animationDelay: `${i * 0.09}s` }} />;
  return <span className={`pk-c${c.s === 1 || c.s === 2 ? ' red' : ''}${win ? ' win' : ''}`} style={{ animationDelay: `${i * 0.09}s` }}>{RANK(c.r)}<svg viewBox="0 0 24 24"><path d={SUITS[c.s]} /></svg></span>;
}
/** A pile of chips for an amount. */
const Pile = ({ n }: { n: number }): ReactNode => <span className="pk-chips">{Array.from({ length: Math.min(7, Math.ceil(n / 30)) }, (_, i) => <i key={i} style={{ bottom: i * 5, background: ['#d8353a', '#fff', '#2c6fd6', '#ffd23f'][i % 4] }} />)}</span>;

function Play({ run, end }: PlayProps): ReactNode {
  const api = useApi();
  const [hand, setHand] = useState(0);
  const [chips, setChips] = useState<Chips>({ me: START, ai: START });
  const [cards, setCards] = useState<{ me: Card[]; ai: Card[]; board: Card[] }>({ me: [], ai: [], board: [] });
  const [street, setStreet] = useState<Street>(0);
  const [pot, setPot] = useState(0);
  const [facing, setFacing] = useState(0);
  const [msg, setMsg] = useState('');
  const [phase, setPhase] = useState<'wait' | 'act' | 'busy' | 'result'>('wait');
  const [show, setShow] = useState<{ win: 'me' | 'ai' | 'tie'; five: Card[] } | null>(null);
  const [mood, setMood] = useState<Mood>('smile');
  const [sweat, setSweat] = useState(false);
  const [word, setWord] = useState<Word | null>(null);
  const won = useRef({ hands: 0, folds: 0, big: 0 });
  const timers = useRef<number[]>([]);
  const later = (ms: number, f: () => void): void => { timers.current.push(window.setTimeout(f, ms)); };
  useEffect(() => () => { for (const t of timers.current) window.clearTimeout(t); }, []);
  const say = (text: string, cls = ''): void => setWord({ text, cls, n: Math.random(), x: 74, y: 30 });

  /** What he lets slip: right three times in four. */
  const tell = (hole: Card[], board: Card[], bluff = false): void => {
    const e = equity(hole, board, 120), honest = Math.random() < 0.75;
    setSweat(bluff && honest);
    setMood(!honest ? 'smile' : bluff ? 'grit' : e > 0.66 ? 'smug' : e < 0.36 ? 'sad' : 'smile');
  };
  const deal = (h: number, ch: Chips): void => {
    if (h >= HANDS || ch.me <= 0 || ch.ai <= 0) {
      const win = ch.me > START;
      end({
        score: ch.me, win, stars: !win ? 0 : ch.ai <= 0 || ch.me >= 320 ? 3 : ch.me >= 260 ? 2 : 1,
        say: win ? '讀牌讀得不錯！要不要來參加社內賽？' : '機率和觀察都很重要，下次再來挑戰！',
        facts: [['你的籌碼', ch.me], ['贏了', `${won.current.hands} 手`], ['最大一把', won.current.big]],
      });
      return;
    }
    const d = deck(), ante = Math.min(ANTE, ch.me, ch.ai), next = { me: ch.me - ante, ai: ch.ai - ante };
    setChips(next);
    setPot(ante * 2);
    setCards({ me: [d[0]!, d[2]!], ai: [d[1]!, d[3]!], board: d.slice(4, 9) });
    setStreet(0); setFacing(0); setShow(null); setHand(h);
    setMsg(`第 ${h + 1} 手，各放 ${ante} 籌碼`);
    for (let i = 0; i < 4; i++) later(i * 90, () => snd.card());
    tell([d[1]!, d[3]!], []);
    if (next.me <= 0 || next.ai <= 0) { setPhase('busy'); later(900, () => runOut(ante * 2, next, 0, { me: [d[0]!, d[2]!], ai: [d[1]!, d[3]!], board: d.slice(4, 9) })); } else setPhase('act');
  };
  useEffect(() => { if (run && phase === 'wait') deal(0, { me: START, ai: START }); }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Nobody can bet any more, or the betting is done: the rest of the board, then the cards. */
  const runOut = (p: number, ch: Chips, from: Street, c = cards): void => {
    setPhase('busy');
    const left = ([3, 4, 5] as Street[]).filter((x) => x > from);
    left.forEach((x, i) => later(500 + i * 800, () => { setStreet(x); snd.card(); }));
    later(500 + left.length * 800, () => {
      const me = evaluate([...c.me, ...c.board]), ai = evaluate([...c.ai, ...c.board]), r = cmp(me, ai);
      setShow({ win: r > 0 ? 'me' : r < 0 ? 'ai' : 'tie', five: r >= 0 ? bestFive([...c.me, ...c.board]) : bestFive([...c.ai, ...c.board]) });
      snd.card();
      later(700, () => {
        setMsg(r > 0 ? `你的${HAND_NAMES[me[0]!]}贏過${HAND_NAMES[ai[0]!]}！` : r < 0 ? `社長的${HAND_NAMES[ai[0]!]}贏過你的${HAND_NAMES[me[0]!]}` : `平手（${HAND_NAMES[me[0]!]}），平分籌碼`);
        settle(r > 0 ? 'me' : r < 0 ? 'ai' : 'tie', p, ch);
      });
    });
  };
  const settle = (who: 'me' | 'ai' | 'tie', p: number, ch: Chips): void => {
    snd.chip(); later(120, () => snd.chip());
    setChips(who === 'me' ? { me: ch.me + p, ai: ch.ai } : who === 'ai' ? { me: ch.me, ai: ch.ai + p } : { me: ch.me + Math.floor(p / 2), ai: ch.ai + Math.ceil(p / 2) });
    setPot(0); setFacing(0); setSweat(false);
    if (who === 'me') { won.current.hands++; won.current.big = Math.max(won.current.big, p); say(`+${p}`, 'huge'); snd.good(); if (p >= 120) snd.cheer(undefined, 0.7); } else if (who === 'ai') snd.bad();
    setMood(who === 'me' ? (p >= 100 ? 'wow' : 'sad') : who === 'ai' ? 'open' : 'smile');
    setPhase('result');
  };
  /** The betting on this street is over. */
  const advance = (p: number, ch: Chips): void => {
    setFacing(0); setPot(p); setChips(ch);
    if (street === 5 || ch.me <= 0 || ch.ai <= 0) { runOut(p, ch, street); return; }
    const s = (street === 0 ? 3 : street + 1) as Street;
    later(450, () => {
      setStreet(s);
      snd.card();
      setMsg(s === 3 ? '翻開三張公牌' : s === 4 ? '第四張公牌' : '最後一張公牌');
      tell(cards.ai, cards.board.slice(0, s));
      setPhase('act');
    });
  };
  const board = cards.board.slice(0, street);
  const think = (f: (e: number) => void): void => { setPhase('busy'); setMsg('社長想了一下……'); later(750, () => f(equity(cards.ai, board) + (Math.random() - 0.5) * 0.12)); };
  const check = (): void => {
    api.click();
    think((e) => {
      const bluff = e < 0.42 && Math.random() < 0.24;
      if ((e > 0.58 && Math.random() < 0.8 || bluff) && chips.ai > 0 && chips.me > 0) {
        const b = Math.min(e > 0.75 && pot > 50 ? 40 : 20, chips.ai, chips.me);
        snd.chip();
        setChips({ ...chips, ai: chips.ai - b });
        setPot(pot + b);
        setFacing(b);
        tell(cards.ai, board, bluff);
        setMsg(`社長下注 ${b}，跟不跟？`);
        setPhase('act');
        return;
      }
      setMsg('社長：「過。」');
      advance(pot, chips);
    });
  };
  /** Bets (or raises) `extra` on top of what you face. */
  const bet = (extra: number): void => {
    api.click();
    snd.chip();
    const call = Math.min(facing, chips.me), more = Math.min(extra, chips.me - call, chips.ai), ch = { me: chips.me - call - more, ai: chips.ai }, p = pot + call + more;
    setChips(ch); setPot(p); setFacing(0);
    if (more <= 0) { advance(p, ch); return; }
    think((e) => {
      const odds = more / (p + more), scare = more > 60 ? 0.1 : 0.03;
      if (e < odds + scare && Math.random() > 0.12) {
        won.current.folds++;
        setMsg('社長棄牌！');
        settle('me', p, ch);
        return;
      }
      snd.chip();
      setMsg(`社長跟注 ${more}`);
      advance(p + more, { me: ch.me, ai: ch.ai - more });
    });
  };
  const call = (): void => {
    api.click();
    snd.chip();
    const c = Math.min(facing, chips.me);
    setPhase('busy');
    setMsg(`你跟注 ${c}`);
    advance(pot + c, { me: chips.me - c, ai: chips.ai });
  };
  const fold = (): void => { api.click(); setMsg('你棄牌了'); settle('ai', pot, chips); };

  const mine = cards.me.length ? evaluate([...cards.me, ...board]) : null;
  const eq = useMemo(() => (cards.me.length ? equity(cards.me, board, 400) : 0), [cards, street]); // eslint-disable-line react-hooks/exhaustive-deps
  const lit = (c: Card): boolean => !!show?.five.includes(c);
  const pose: Pose = mood === 'smug' ? { hands: [[-52, -92], [52, -84]], lean: -3 } : mood === 'grit' ? { hands: [[-92, -40], [66, -190]], lean: 3 } : mood === 'wow' ? { hands: [[-96, -232], [96, -232]] } : { hands: [[-86, -44], [86, -44]] };
  const max = Math.min(chips.me - Math.min(facing, chips.me), chips.ai);
  return (
    <>
      <Lounge />
      <Actors className="pk-man">
        <g transform="translate(-385 30) scale(2.1)"><g className="cl-bob" style={{ animationDuration: '1.6s' }}>
          <Person x={350} y={336} s={0.88} look={LOOK} mood={mood} pose={pose} bust />
          {sweat && <path d="M448 70C438 88 434 96 434 104a14 14 0 0 0 28 0C462 96 458 88 448 70Z" fill="#8fd4f5" stroke={INK} strokeWidth="6" />}
        </g></g>
      </Actors>
      <Table />
      <div className="pk">
        <div className="pk-cards">{cards.ai.map((c, i) => <CardView key={`${hand}${i}${!!show}`} c={c} back={!show} win={lit(c)} i={i} />)}</div>
        <div className="pk-cards">
          {[0, 1, 2, 3, 4].map((i) => <CardView key={`${hand}${i}${i < street}`} c={i < street ? cards.board[i] : undefined} win={i < street && lit(cards.board[i]!)} i={i < 3 ? i : 0} />)}
          <span className="pk-pot"><Pile n={pot} />{pot}</span>
        </div>
        <div className="pk-msg" aria-live="polite">{msg || '發牌中'}</div>
        <div className="pk-cards pk-mine">
          {cards.me.map((c, i) => <CardView key={`${hand}${i}`} c={c} win={lit(c)} i={i} />)}
          {mine && <span className="pk-hand">{HAND_NAMES[mine[0]!]}<small>勝算<Bar v={eq} width={92} color={eq > 0.6 ? '#45a65a' : eq > 0.4 ? '#f0a020' : '#d8353a'} /></small></span>}
        </div>
        <div className="pk-act">
          {phase === 'act' && (facing > 0 ? (
            <><Pad on={fold}>棄牌</Pad><Pad on={call} className="lit">跟注 {Math.min(facing, chips.me)}</Pad>{max > 0 && <Pad on={() => bet(40)}>加注 {Math.min(40, max)}</Pad>}</>
          ) : (
            <><Pad on={check}>過牌</Pad><Pad on={() => bet(20)} className="lit">下注 {Math.min(20, max)}</Pad>{max > 50 && <Pad on={() => bet(50)}>下注 50</Pad>}{max > 20 && <Pad on={() => bet(max)}>全下</Pad>}</>
          ))}
          {phase === 'result' && <Pad on={() => { api.click(); deal(hand + 1, chips); }} className="lit">{hand + 1 >= HANDS || chips.me <= 0 || chips.ai <= 0 ? '看結果' : '下一手'}</Pad>}
        </div>
      </div>
      <div className="cl-hud">
        <span className="cl-tag">第 {hand + 1}/{HANDS} 手</span>
        <span className="cl-tag">你 {chips.me}</span>
        <span className="cl-tag end">社長 {chips.ai}</span>
      </div>
      <Pop w={word} />
    </>
  );
}

const LOOK = { shirt: '#1f8f4a', pants: '#1f1f24', hair: '#3d2b20', style: 'side' as const, glasses: true };

function Lounge(): ReactNode {
  return useMemo(() => (
    <Backdrop>
      <rect width="1280" height="720" fill="#7b3f35" />
      {Array.from({ length: 20 }, (_, i) => <path key={i} d={`M${i * 68} 0V720`} stroke="#6b342b" strokeWidth="20" />)}
      {[[170, '#ffd23f', 0], [1110, '#ffd23f', 3]].map(([x, , s]) => <g key={x} transform={`translate(${x} 170)`}><rect x="-80" y="-105" width="160" height="210" rx="14" fill="#fffdf6" stroke={INK} strokeWidth="9" /><g transform="translate(-54 -58) scale(4.5)" fill={s ? INK : '#d8353a'}><path d={SUITS[s ? 0 : 1]} /></g></g>)}
      <path d="M640 -20L300 520H980Z" fill="#ffe9a8" opacity=".2" />
      <path d="M560 0H720L770 58H510Z" fill="#1f8f4a" stroke={INK} strokeWidth="9" strokeLinejoin="round" />
    </Backdrop>
  ), []);
}
/** The felt: as wide as the screen, its far edge just under the president. */
const Table = (): ReactNode => (
  <svg className="pk-table" viewBox="0 0 1000 500" preserveAspectRatio="none" aria-hidden="true"><path d="M-40 520V190Q-20 14 500 10T1040 190V520Z" fill="#6b4423" stroke={INK} strokeWidth="8" vectorEffect="non-scaling-stroke" /><path d="M10 520V206Q30 50 500 46T990 206V520Z" fill="#2e8b57" stroke={INK} strokeWidth="6" vectorEffect="non-scaling-stroke" /></svg>
);

export function Poker({ onFinish }: { onFinish: (r: ClubEnd) => void }): ReactNode {
  return (
    <ClubStage id="poker" name="德州撲克社" title="單挑社長" sub="六手・只用籌碼，不賭錢" start="發牌" color="#1f8f4a" host="社長" onFinish={onFinish} play={(p) => <Play {...p} />}
      rules={{
        how: [
          ['湊五張', '兩張手牌加五張公牌，比誰的牌型大'],
          ['過牌、下注', '每翻一次公牌就選一次'],
          ['跟注、棄牌', '社長下注時決定要不要跟'],
        ],
        warn: '小提醒',
        tips: [['chart', '「勝算」條告訴你這手牌有多好'], ['eyes', '看社長的表情：冒汗多半在唬人，得意就要小心'], ['target', `六手後籌碼超過 ${START} 就贏`]],
      }} />
  );
}

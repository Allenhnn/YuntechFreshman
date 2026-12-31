import { useEffect, useRef, useState, type ReactNode } from 'react';
import { EXAM, EXAM_PASS, EXAM_POINTS, PROFESSOR, ROOMMATE, ROOMMATE2, LUNCH_EACH } from '../story/storyData';
import { storyEvents } from '../story/storyRuntime';
import { ITEMS, type ItemId } from '../state/items';
import { useApi } from './api';
import { ItemIcon } from './itemIcon';
import { FX, successFx } from './fx';
import { WRITE_MS, examRoom, useExamHud } from '../game/examRoom';
import './exam3d.css';
import { Icon, type IconName } from './icons';
import { useTopTimer } from './topTimer';
import { TOUCH, TouchKey } from './touch';

/**
 * Story mini-games shown in the story modal:
 *  - 學餐猜拳 (Day 1 lunch): you and the two roommates; rounds until one loser is left, who treats.
 *    Lose and you may appeal once: one more round against the roommate who beat you.
 *  - MB109 小考 (Day 5): ten questions; tap left / right Shift to peek at a neighbour's paper while
 *    the professor walks the rows — peek while he is looking your way and you are caught.
 * The 社團博覽會 games (熱舞社 and 熱音社 too) are in `club/`.
 */

// ---------- Sound (Web Audio, made on the first click) ----------
let ctx: AudioContext | null = null;
export function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== 'running') void ctx.resume(); // an iPhone's 'interrupted' (a call, Siri) too
    return ctx;
  } catch {
    return null;
  }
}

/** Keyboard listener bound to the latest handler. */
export function useKeys(fn: (e: KeyboardEvent) => void, up?: (e: KeyboardEvent) => void): void {
  const ref = useRef(fn);
  ref.current = fn;
  const upRef = useRef(up);
  upRef.current = up;
  useEffect(() => {
    const k = (e: KeyboardEvent): void => { if (!e.repeat) ref.current(e); };
    const u = (e: KeyboardEvent): void => { upRef.current?.(e); };
    window.addEventListener('keydown', k);
    window.addEventListener('keyup', u);
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('keyup', u); };
  }, []);
}

// ---------- 學餐猜拳 ----------
type Hand = 0 | 1 | 2;
const HAND = ['fist', 'scissorsHand', 'palm'] as const satisfies readonly IconName[];
const HAND_NAME = ['石頭', '剪刀', '布'] as const;
const beats = (a: Hand, b: Hand): boolean => (a === 0 && b === 1) || (a === 1 && b === 2) || (a === 2 && b === 0);
type Who = 'me' | 'kai' | 'fat';
const WHO_NAME: Record<Who, string> = { me: '你', kai: ROOMMATE, fat: ROOMMATE2 };
const randHand = (): Hand => Math.floor(Math.random() * 3) as Hand;

/** Mini-game intro buttons (使用者 2026-12-09 設計稿): 關閉 leaves without playing, then the start button. */
export function IntroBtns({ label, onStart }: { label: string; onStart: () => void }): ReactNode {
  const api = useApi();
  return (
    <div className="intro-btns">
      <button className="btn soft" onClick={() => { api.click(); storyEvents.quitScene(); }}>關閉</button>
      <button className="btn primary" onClick={() => { api.click(); onStart(); }}>{label}</button>
    </div>
  );
}

export function Lunch(): ReactNode {
  const api = useApi();
  const [phase, setPhase] = useState<'intro' | 'pick' | 'reveal' | 'appealAsk' | 'appeal' | 'appealReveal' | 'done'>('intro');
  const [alive, setAlive] = useState<Who[]>(['me', 'kai', 'fat']);
  const [throws, setThrows] = useState<Partial<Record<Who, Hand>>>({});
  const [msg, setMsg] = useState('');
  const [payer, setPayer] = useState<Who | null>(null);
  const [rival, setRival] = useState<Who>('kai');
  const [appealWon, setAppealWon] = useState(false);
  const [round, setRound] = useState(1);

  /** Throws for everyone still in; the round's outcome. */
  const play = (mine: Hand | null): void => {
    const t: Partial<Record<Who, Hand>> = {};
    for (const w of alive) t[w] = w === 'me' && mine !== null ? mine : randHand();
    setThrows(t);
    setPhase('reveal');
    const hands = new Set(alive.map((w) => t[w]!));
    window.setTimeout(() => {
      if (hands.size !== 2) { setMsg(hands.size === 1 ? '大家出一樣的，平手！再來' : '三種都有，平手！再來'); setRound((r) => r + 1); setPhase('pick'); return; }
      const [a, b] = [...hands] as Hand[];
      const win = beats(a!, b!) ? a! : b!;
      const safe = alive.filter((w) => t[w] === win);
      const left = alive.filter((w) => t[w] !== win);
      setMsg(`${safe.map((w) => WHO_NAME[w]).join('、')} 出${HAND_NAME[win]}贏了，安全！`);
      if (safe.includes('me')) successFx('安全！', { color: FX.score });
      setRound((r) => r + 1);
      if (left.length === 1) {
        const p = left[0]!;
        setPayer(p);
        setRival(safe.includes('kai') ? 'kai' : 'fat');
        setAlive(left);
        setPhase(p === 'me' ? 'appealAsk' : 'done');
        api.click();
        return;
      }
      setAlive(left);
      setPhase('pick');
    }, 1500);
  };
  // You are already safe: the other two play on by themselves.
  useEffect(() => {
    if (phase === 'pick' && !alive.includes('me')) {
      const t = window.setTimeout(() => play(null), 900);
      return () => window.clearTimeout(t);
    }
    return undefined;
  });
  const appeal = (mine: Hand): void => {
    const other = randHand();
    setThrows({ me: mine, [rival]: other });
    setPhase('appealReveal');
    window.setTimeout(() => {
      if (mine === other) { setMsg('平手！上訴庭要求再猜一次'); setPhase('appeal'); return; }
      const won = beats(mine, other);
      setAppealWon(won);
      if (won) successFx('上訴成功！', { color: FX.goal, big: true });
      setPayer(won ? rival : 'me');
      setMsg(won ? `上訴成功！改判 ${WHO_NAME[rival]} 請客` : '上訴駁回……還是你請');
      setPhase('done');
    }, 1500);
  };
  const pick = (h: Hand): void => {
    api.click();
    if (phase === 'pick' && alive.includes('me')) play(h);
    else if (phase === 'appeal') appeal(h);
  };
  useKeys((e) => {
    const k = e.code === 'Digit1' ? 0 : e.code === 'Digit2' ? 1 : e.code === 'Digit3' ? 2 : -1;
    if (k >= 0) pick(k as Hand);
  });
  const shown: Who[] = phase === 'appeal' || phase === 'appealReveal' ? ['me', rival] : ['me', 'kai', 'fat'];
  return (
    <div className={`rps${phase === 'intro' ? ' game-intro' : ''}`}>
      <div className="speaker"><Icon name="bento" /> 學生餐廳・猜拳輸的人請客{phase !== 'intro' && phase !== 'done' ? `　第 ${round} 輪` : ''}</div>
      {phase === 'intro' ? (
        <>
          <p className="story-text">{ROOMMATE}：「位子佔好了！老規矩，猜拳輸的人請客，三個人一人 NT${'\u00a0'}{LUNCH_EACH}。」<br />{ROOMMATE2}：「輸了可以上訴一次喔，公平吧？」</p>
          <IntroBtns label="剪刀、石頭——" onStart={() => setPhase('pick')} />
        </>
      ) : (
        <>
          <div className="rps-table">
            {shown.map((w) => (
              <div key={w} className={`rps-seat${w === 'me' ? ' me' : ''}${alive.includes(w) || phase === 'appeal' || phase === 'appealReveal' ? '' : ' safe'}${payer === w && phase === 'done' ? ' payer' : ''}`}>
                <b>{WHO_NAME[w]}</b>
                <span className={`rps-hand${phase === 'reveal' || phase === 'appealReveal' ? ' show' : ''}`}>
                  {(phase === 'reveal' || phase === 'appealReveal') && throws[w] !== undefined ? <Icon name={HAND[throws[w]!]} /> : <Icon name={alive.includes(w) || phase === 'appeal' ? 'question' : 'faceSmile'} />}
                </span>
                <small>{payer === w && phase === 'done' ? '請客！' : alive.includes(w) || phase === 'appeal' || phase === 'appealReveal' ? '' : '安全'}</small>
              </div>
            ))}
          </div>
          <p className="story-text rps-msg">{phase === 'reveal' || phase === 'appealReveal' ? '布——！' : msg || '出拳！'}</p>
          {(phase === 'pick' && alive.includes('me')) || phase === 'appeal' ? (
            <div className="rps-picks">
              {([0, 1, 2] as Hand[]).map((h) => (
                <button key={h} className="btn rps-pick" onClick={() => pick(h)}><span><Icon name={HAND[h]} /></span>{HAND_NAME[h]}<kbd>{h + 1}</kbd></button>
              ))}
            </div>
          ) : null}
          {phase === 'pick' && !alive.includes('me') && <p className="rps-note">你已經安全了，看他們兩個猜…</p>}
          {phase === 'appealAsk' && (
            <>
              <p className="story-text">你輸了……要請大家吃午餐（NT$ {LUNCH_EACH * 3}）。</p>
              <div className="rps-picks">
                <button className="btn primary" onClick={() => { api.click(); setMsg(`上訴！和 ${WHO_NAME[rival]} 單挑一局，贏了就改判他請`); setPhase('appeal'); }}><Icon name="scales" /> 上訴！（再猜一局）</button>
                <button className="btn" onClick={() => { api.click(); setPhase('done'); }}>認了，我請</button>
              </div>
            </>
          )}
          {phase === 'done' && payer && (
            <>
              <p className="story-text">{payer === 'me' ? `結果：你請客，等等付 NT$\u00a0${LUNCH_EACH * 3}。` : `結果：${WHO_NAME[payer]} 請客！你這餐免費`}</p>
              <button className="btn primary" onClick={() => storyEvents.finishScene({ kind: 'lunch', payer, appealWon })}>去排隊買餐！</button>
            </>
          )}
        </>
      )}
    </div>
  );
}

// ---------- 學餐點餐 ----------
/** 猴子食堂's lunch sets, one price each: what you and the roommates choose from. */
const LUNCH_SETS = ['friedRice', 'friedNoodles', 'dumplings', 'beefNoodles'] as const satisfies readonly ItemId[];
const MATE_ORDERS = { kai: 'friedRice', fat: 'beefNoodles' } as const satisfies Record<'kai' | 'fat', ItemId>;

/** At the counter after 猜拳: choose your dish, then the bill for the three of you and who pays it. */
export function LunchOrder({ payer }: { payer: Who }): ReactNode {
  const api = useApi();
  const [dish, setDish] = useState<ItemId | null>(null);
  const rows: [Who, ItemId | null][] = [['kai', MATE_ORDERS.kai], ['fat', MATE_ORDERS.fat], ['me', dish]];
  useKeys((e) => {
    const id = LUNCH_SETS[['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code)];
    if (id) { api.click(); setDish(id); }
  });
  return (
    <div className="rps">
      <div className="speaker"><Icon name="bento" /> 猴子食堂・午餐套餐一人 NT$ {LUNCH_EACH}</div>
      <p className="story-text">店員：「同學，輪到你囉！要吃什麼？」</p>
      <div className="shop-items">
        {LUNCH_SETS.map((id, i) => (
          <button key={id} className={`shop-item${dish === id ? ' picked' : ''}`} aria-pressed={dish === id} onClick={() => { api.click(); setDish(id); }}>
            <span className="icon"><ItemIcon id={id} /></span>
            <span className="name">{ITEMS[id].name}</span>
            <kbd>{i + 1}</kbd>
          </button>
        ))}
      </div>
      <div className="lunch-bill">
        {rows.map(([w, id]) => <div key={w}><span>{WHO_NAME[w]}</span><span>{id ? ITEMS[id].name : '還沒點'}</span><span>NT$ {LUNCH_EACH}</span></div>)}
        <div className="total"><span>合計</span><span>{payer === 'me' ? '你請客' : `${WHO_NAME[payer]} 請客`}</span><span>NT$ {LUNCH_EACH * 3}</span></div>
      </div>
      <button className="btn primary" disabled={!dish} onClick={() => dish && storyEvents.finishScene({ kind: 'lunchOrder', dish: ITEMS[dish].name })}>{payer === 'me' ? `付 NT$ ${LUNCH_EACH * 3}，拿餐` : '拿餐，回座位'}</button>
    </div>
  );
}

// ---------- MB109 小考（第一人稱：坐在座位上，躲老師的視線用手機查答案） ----------
const EXAM_TIME = 240;
const LETTERS = 'ABCD';

export function Exam(): ReactNode {
  const api = useApi();
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => EXAM.map(() => null));
  const [found, setFound] = useState<boolean[]>(() => EXAM.map(() => false));
  const [score, setScore] = useState(0);
  const [right, setRight] = useState(0);
  const [left, setLeft] = useState(EXAM_TIME);
  const [ended, setEnded] = useState<null | 'done' | 'time'>(null);
  /** Third catch (使用者 2026-12-22：老師臉貼螢幕，考試重來): the face, then a dark moment, then a fresh paper. */
  const [scare, setScare] = useState<null | 'face' | 'dark'>(null);
  const scareTimers = useRef<number[]>([]);
  /** The answer just given, shown right or wrong for a moment before the next question. */
  const [reveal, setReveal] = useState<{ k: number; ok: boolean } | null>(null);
  /** The option being written on the answer sheet; right or wrong shows once the letter stands there. */
  const [pen, setPen] = useState<number | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  /** 3, 2, 1, 0 (開始！), then -1 = the exam is on (使用者：考試開始前倒數動畫). */
  const [count, setCount] = useState(3);
  /** The rules on the blackboard; the countdown waits for 開始考試 (使用者 2026-12-22：C 教室黑板). */
  const [intro, setIntro] = useState(true);
  const start = (): void => { api.click(); setIntro(false); };
  const cheated = useRef(false);
  const over = useRef(false);
  const overlay = useRef<HTMLDivElement>(null);
  const hearts = useExamHud((s) => s.hearts);
  const phone = useExamHud((s) => s.phone);
  const search = useExamHud((s) => s.search);
  const suspicion = useExamHud((s) => s.suspicion);
  const locked = useExamHud((s) => s.locked);
  const end = (why: 'done' | 'time'): void => {
    if (over.current) return;
    over.current = true;
    examRoom.finish();
    setEnded(why);
  };
  const startOver = (): void => {
    examRoom.restart();
    over.current = false;
    setI(0);
    setAnswers(EXAM.map(() => null));
    setFound(EXAM.map(() => false));
    setScore(0);
    setRight(0);
    setLeft(EXAM_TIME);
    setPen(null);
    setReveal(null);
    setScare(null);
    setCount(3);
  };
  const caughtOut = (): void => {
    if (over.current) return;
    over.current = true; // an answer still being written does not count any more
    setFlash(null);
    setScare('face');
    examRoom.scare();
    api.scare();
    storyEvents.examCaught();
    scareTimers.current = [window.setTimeout(() => setScare('dark'), 1500), window.setTimeout(startOver, 3600)];
  };
  useEffect(() => {
    // The dialogue's button may keep focus into the exam: Space would then press it.
    (document.activeElement as HTMLElement | null)?.blur?.();
    document.body.classList.add('exam-mode');
    examRoom.setOverlay(overlay.current);
    examRoom.enter(EXAM);
    examRoom.onSearch = () => { cheated.current = true; };
    examRoom.onFound = (k) => setFound((f) => f.map((v, j) => v || j === k));
    examRoom.onCaught = (h) => {
      if (h <= 0) { caughtOut(); return; }
      setFlash(`被老師發現了！扣一滴血（剩 ${h} 滴）`);
      window.setTimeout(() => setFlash(null), 1800);
    };
    return () => {
      scareTimers.current.forEach((id) => window.clearTimeout(id));
      examRoom.onCaught = () => undefined;
      examRoom.onFound = () => undefined;
      examRoom.onSearch = () => undefined;
      examRoom.exit();
      document.body.classList.remove('exam-mode');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (intro || count < 0) return;
    const id = window.setTimeout(() => {
      if (count === 0) examRoom.begin();
      setCount(count - 1);
    }, count === 0 ? 700 : 1000);
    return () => window.clearTimeout(id);
  }, [count, intro]);
  useEffect(() => {
    if (ended || scare || count >= 0) return;
    const id = window.setInterval(() => setLeft((l) => {
      const n = l - 0.25;
      if (n <= 0) { end('time'); return 0; }
      return n;
    }), 250);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended, scare, count < 0]);
  useEffect(() => { examRoom.setQuestion(i); }, [i]);
  useEffect(() => { examRoom.setAnswers(answers); }, [answers]);
  const q = EXAM[i];
  const answer = (k: number): void => {
    if (ended || scare || !q || reveal || pen !== null || phone > 0.3 || count >= 0) return;
    api.click();
    const ok = k === q.answer;
    const s = score + (ok ? EXAM_POINTS[q.level] : 0);
    setScore(s);
    if (ok) setRight((n) => n + 1);
    setAnswers((a) => a.map((v, j) => (j === i ? k : v)));
    setPen(k);
    examRoom.write(i, k);
    window.setTimeout(() => { if (!over.current) setReveal({ k, ok }); }, WRITE_MS);
    window.setTimeout(() => {
      if (over.current) return;
      setPen(null);
      setReveal(null);
      if (i + 1 < EXAM.length) setI(i + 1);
      else {
        end('done');
        if (s >= EXAM_PASS) successFx(s >= 90 ? `${s} 分！太強了` : `${s} 分 及格！`, { color: FX.goal, big: s >= 90 });
      }
    }, WRITE_MS + 900);
  };
  useKeys((e) => {
    // Esc let the mouse go (or closed 離開小遊戲): the next key of the exam takes it back.
    if (document.querySelector('.game-quit-ask')) return;
    if (intro) { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); start(); } return; }
    if ((e.code === 'Space' || e.code.startsWith('Digit')) && count < 0) examRoom.lockAgain();
    if (e.code === 'Space') { e.preventDefault(); if (!over.current && count < 0) examRoom.holdPhone(true); return; }
    const k = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
    if (k >= 0) answer(k);
  }, (e) => {
    if (e.code === 'Space') { e.preventDefault(); examRoom.holdPhone(false); }
  });
  const answered = answers.filter((a) => a !== null).length;
  // The score moves with the verdict, not while the answer is still being written.
  const shownScore = pen !== null && !reveal && q && pen === q.answer ? score - EXAM_POINTS[q.level] : score;
  const lvl = q ? ({ easy: '簡單', mid: '適中', hard: '困難' } as const)[q.level] : '';
  const live = !ended && !scare && count < 0;
  const lookDrag = useRef<{ id: number; x: number; y: number } | null>(null);
  useTopTimer(live ? { label: '期中小考', left, total: EXAM_TIME, where: '時間到就自動交卷' } : null);
  return (
    <div
      className="exam3d" ref={overlay} onMouseDown={() => { if (count < 0 && !TOUCH) examRoom.lockMouse(); }}
      onPointerDown={(e) => { if (e.pointerType !== 'mouse' && e.target === e.currentTarget) lookDrag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; }}
      onPointerMove={(e) => { const d = lookDrag.current; if (!d || d.id !== e.pointerId) return; examRoom.addLook((e.clientX - d.x) * 1.6, (e.clientY - d.y) * 1.6); d.x = e.clientX; d.y = e.clientY; }}
      onPointerUp={() => { lookDrag.current = null; }}
      onPointerCancel={() => { lookDrag.current = null; }}
    >
      <section className="ex-card ex-status">
        <aside className="ex-band"><span className="ex-tag">小考</span><span className="ex-small">已作答</span><b className="ex-num">{answered}</b><span className="ex-small">/ {EXAM.length} 題</span></aside>
        <div className="ex-body">
          <div className="ex-title">MB109 物件導向・期中小考</div>
          <div className="ex-row">
            <span className="ex-hearts" aria-label={`剩 ${hearts} 滴血`}>{[0, 1, 2].map((k) => <i key={k} className={k < hearts ? 'on' : ''}><Icon name="heart" /></i>)}</span>
          </div>
          <div className="ex-score">目前 {shownScore} 分・{EXAM_PASS} 分及格</div>
        </div>
      </section>
      {live && suspicion > 0.02 && (
        <div className={`ex-sus${suspicion > 0.6 ? ' hot' : ''}`}><b>!</b>老師起疑中<span><i style={{ width: `${suspicion * 100}%` }} /></span></div>
      )}
      {flash && <div className="ex-caught"><div>{flash}</div></div>}
      {live && q && phone < 0.3 && (
        <section className="ex-strip">
          <div className="ex-q">
            <span className="ex-no">{i + 1}/{EXAM.length}・{EXAM_POINTS[q.level]} 分・{lvl}</span>
            <span className="ex-text">{q.q}</span>
            {reveal && <span className={`ex-verdict ${reveal.ok ? 'ok' : 'bad'}`}>{reveal.ok ? `答對！+${EXAM_POINTS[q.level]} 分` : '答錯了…'}</span>}
          </div>
          <div className="ex-opts">
            {q.options.map((o, k) => (
              <button key={k} className={`${found[i] && k === q.answer ? 'hint' : ''}${pen === k ? ' pen' : ''}${reveal && k === q.answer ? ' right' : ''}${reveal && !reveal.ok && k === reveal.k ? ' wrong' : ''}`} onClick={() => answer(k)}>
                <b>{k + 1}{pen === k && <svg viewBox="0 0 40 40" aria-hidden="true"><path pathLength={1} d="M27 6C16 1 5 8 4 19c-1 11 8 18 18 17 10-1 16-10 13-20C33 8 25 4 15 7" /></svg>}</b>
                <span>{LETTERS[k]}. {o}</span>
                {found[i] && k === q.answer && <em title="手機查到"><Icon name="phone" /></em>}
              </button>
            ))}
          </div>
        </section>
      )}
      {live && phone >= 0.3 && (
        <div className="ex-pill ex-searching">{search >= 1 ? <>雲寶GPT 回答了！放開 {TOUCH ? '「查手機」' : <kbd>空白鍵</kbd>} 去作答</> : <>雲寶GPT 思考中… {Math.round(search * 100)}%<span><i style={{ width: `${search * 100}%` }} /></span></>}</div>
      )}
      {live && <TouchKey code="Space" className="ex-phone-key">查手機</TouchKey>}
      {live && phone < 0.3 && (
        <div className="ex-keys">
          {TOUCH ? <>
            <span className="ex-pill">按住右邊「查手機」：拿手機查答案</span>
            <span className="ex-pill">點選項作答</span>
            <span className="ex-pill">在畫面上滑動：轉頭看老師</span>
          </> : <>
          <span className="ex-pill"><kbd>空白鍵</kbd>按住：拿手機查答案</span>
          <span className="ex-pill"><kbd>1</kbd><kbd>4</kbd>作答</span>
          <span className="ex-pill">{locked ? '滑鼠：轉頭看老師' : '點一下畫面：用滑鼠轉頭'}</span>
          </>}
          <span className="ex-pill warn">紅色扇形＝老師的視野，躲在盲區再拿手機</span>
        </div>
      )}
      {count >= 0 && (
        <div className="ex-count">
          {intro ? (
            <section className="ex-board">
              <header><h2>期中小考</h2><span>MB109・監考 {PROFESSOR}</span></header>
              <dl className="ex-facts">
                <div><dt>題數</dt><dd>{EXAM.length}<small>題</small></dd></div>
                <div><dt>時間</dt><dd>{EXAM_TIME / 60}<small>分鐘</small></dd></div>
                <div><dt>及格</dt><dd>{EXAM_PASS}<small>分</small></dd></div>
              </dl>
              <div className="ex-how">
                <div>
                  <h3>怎麼考</h3>
                  <ul>
                    <li><span className="ex-key">{TOUCH ? '點選項' : <><kbd>1</kbd>–<kbd>4</kbd></>}</span>作答</li>
                    <li><span className="ex-key">{TOUCH ? '滑動畫面' : '移動滑鼠'}</span>轉頭看老師</li>
                    <li><span className="ex-key">按住{TOUCH ? '「查手機」' : <kbd>空白鍵</kbd>}</span>偷查答案</li>
                  </ul>
                </div>
                <div className="ex-beware">
                  <h3>小心老師</h3>
                  <ul>
                    <li><i className="ex-cone" />紅色扇形是老師的視野</li>
                    <li><Icon name="phone" />手機被看到，扣一滴血</li>
                    <li><span className="ex-lives"><Icon name="heart" /><Icon name="heart" /><Icon name="heart" /></span>扣完就重考</li>
                  </ul>
                </div>
              </div>
              <button className="ex-start" onClick={start}>開始考試{!TOUCH && <kbd>Enter</kbd>}</button>
              <div className="ex-tray" aria-hidden="true"><i /><i /><b /></div>
            </section>
          ) : <div key={count} className="ex-count-num">{count > 0 ? count : '開始！'}</div>}
        </div>
      )}
      {scare && (
        <div className={`ex-scare ${scare}`} role="alert">
          {scare === 'dark' && <><b>作弊被抓三次！</b><span>考卷沒收，考試重來一次</span></>}
        </div>
      )}
      {ended && (
        <div className="exam3d-endwrap"><div className="exam3d-end card">
          <div className="speaker"><Icon name="clipboard" /> MB109 小考・交卷</div>
          <p className="story-text">
            {ended === 'time' ? '時間到！教授收走了考卷。' : '寫完了，交卷！'}
            <><br />答對 {right}/{EXAM.length} 題，<b>{score} 分</b>　{score >= EXAM_PASS ? <><Icon name="checkCircle" /> 及格！</> : <><Icon name="closeCircle" /> 不及格（{EXAM_PASS} 分及格），要重考</>}</>
          </p>
          <button className="btn primary" onClick={() => storyEvents.finishScene({ kind: 'quiz', score, cheated: cheated.current, caught: false })}>{score >= EXAM_PASS ? '交卷' : '交卷（重考）'}</button>
        </div></div>
      )}
    </div>
  );
}

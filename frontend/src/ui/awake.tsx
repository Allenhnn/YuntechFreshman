import { useEffect, useRef, useState, type ReactNode } from 'react';
import { awakeView } from '../game/awakeView';
import { TYPE_MS } from '../audio/babble';
import { AWAKE_DISMISS, AWAKE_LECTURE, AWAKE_STARE, COURSE, PROFESSOR } from '../story/storyData';
import { storyEvents } from '../story/storyRuntime';
import { useApi } from './api';
import { Icon } from './icons';
import { TOUCH } from './touch';
import './exam3d.css';
import './awake.css';

/** The lesson, in seconds (yawns, the daydream and the stare come at set times, a little shuffled). */
const LESSON = 26;
/** Below this you are nodding off. */
const DROWSY = 0.38;
/** Seconds of nodding off before you are asleep. */
const LIMIT = 2.5;
/** What one press gives. The drains below are in presses a second: what it takes to stay level. */
const TAP = 0.065;
/** 過程中跳出的提示, most urgent first. */
const TIPS = {
  sleepy: '快睡著了！快點連點！',
  stare: '老師在看你！別睡著！',
  yawn: '打哈欠了！點快一點！',
  dream: TOUCH ? '點雲戳破夢境！' : '用滑鼠戳破夢境雲！',
  start: '快速連點，保持清醒！',
  soon: '快下課了，再撐一下！',
} as const;
type Tip = keyof typeof TIPS;
const TIP_ORDER = Object.keys(TIPS) as Tip[];
const CLOUDS = [{ x: 24, y: 34, s: 1.1 }, { x: 74, y: 40, s: 1.25 }, { x: 48, y: 40, s: 0.9 }] as const;
const TEACHER = PROFESSOR;
/** The professor drones: this much slower than in a dialogue, and only a breath (s) between two lines. */
const DRONE = 1.9, BREATH = 0.4;
const SCOLD = '這位同學！上課睡覺？昨天晚上是跑去夜衝了嗎？眼睛睜開，這段期末會考，我們從頭再講一次。';
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/**
 * 上課撐住別睡 (使用者 2026-12-22：重新設計、去除大多文字、完整體驗；選 A「眼皮」). The whole screen is your
 * eyes: tap Space (or the screen) fast to keep the lids up (使用者：長按改為快速連點，過程有提示跳出); stop and
 * they sink. Holding the key does nothing. The rules come first, on the exam's blackboard. Yawns pull harder, a daydream drifts in as
 * clouds (they stay, and pull you under, until you poke each one: 使用者 2026-12-23), the professor speaks to you and stares (nod off then and you go twice as fast);
 * the lesson itself never stops: line after line, spoken and in a box like in class（使用者 2026-12-31）;
 * a short tip pops up at each of these. Asleep: dark, then a piece of
 * chalk, the professor's scolding, and a button to start the lesson over; awake to the end: the bell.
 */
export function StayAwake(): ReactNode {
  const api = useApi();
  const [end, setEnd] = useState<null | 'ok' | 'bad'>(null);
  const [leaving, setLeaving] = useState(false);
  /** 規則黑板 → 3, 2, 1 → −1 the lesson runs. */
  const [intro, setIntro] = useState(true);
  const [count, setCount] = useState(3);
  const game = useRef({ go: (): void => undefined, again: (): void => undefined });
  const root = useRef<HTMLDivElement>(null);
  const press = useRef<() => void>(() => undefined);
  const poke = useRef<(i: number) => void>(() => undefined);

  useEffect(() => {
    const el = root.current!;
    const $ = <T extends Element>(s: string): T => el.querySelector<T>(s)!;
    const top = $<SVGPathElement>('.aw-top'), low = $<SVGPathElement>('.aw-low'), haze = $<HTMLElement>('.aw-haze');
    const alert = $<HTMLElement>('.aw-alert'), chalk = $<HTMLElement>('.aw-chalk'), bar = $<HTMLElement>('.aw-bar i'), pct = $<HTMLElement>('.aw-bar b'), flash = $<HTMLElement>('.aw-flash'), key = $<HTMLElement>('.aw-key'), tipEl = $<HTMLElement>('.aw-tip');
    const lineEl = $<HTMLElement>('.aw-line'), typed = $<HTMLElement>('.aw-line b'), rest = $<HTMLElement>('.aw-line i');
    const clouds = [...el.querySelectorAll<HTMLElement>('.aw-cloud')];
    let waiting = true, raf = 0, last = performance.now(), lid = 0.5, now = 0;
    let t = 0, val = 0.7, tapped = -1, out = 0, over: null | 'ok' | 'bad' = null, overT = 0, wasStare = false, wasYawn = false, dreamt = false, hit = false, scolded = false, done = false;
    let yawnA = 0, yawnB = 0, dreamAt = 0, stareAt = 0;
    let tip: Tip | null = null, tipAt = 0;
    /** The professor's line: which comes next, the one being said, how long it has been going, how much of it is typed.
     *  Real time, not the game's: on a slow device the game's runs behind, and the words would trail the voice. */
    let next = 0, saying = '', saidFor = 0, shown = -1;
    const speak = (text: string, volume = 1): void => {
      saying = text; saidFor = 0; shown = -1;
      lineEl.classList.toggle('on', !!text);
      if (text) api.say(TEACHER, text, volume, DRONE); else api.hush();
    };
    /** Per cloud: 0 away, 1 in view, then up to 2 popping. */
    let puffs = [0, 0, 0];
    const start = (): void => {
      t = 0; val = 0.7; out = 0; over = null; overT = 0; next = 0; speak(''); wasStare = wasYawn = dreamt = hit = scolded = false; puffs = [0, 0, 0];
      yawnA = 4.5 + Math.random(); yawnB = 20 + Math.random(); dreamAt = 8.5 + Math.random(); stareAt = 15 + Math.random();
      setEnd(null);
    };
    const finish = (): void => {
      if (done) return;
      done = true;
      storyEvents.finishScene({ kind: 'stayAwake', ok: true });
    };
    press.current = () => {
      if (over || waiting) return;
      val = Math.min(1, val + TAP);
      tapped = now;
    };
    // The press itself still counts: it goes on to the screen behind.
    poke.current = (i) => {
      if (over || waiting || puffs[i] !== 1) return;
      puffs[i] = 1.01;
      api.awake('pop');
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Space') return;
      e.preventDefault();
      if (!e.repeat) press.current();
    };
    game.current = { go: () => { waiting = false; }, again: start };
    window.addEventListener('keydown', onKey);
    // The button of the last dialogue may keep the focus: Space would press it.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    document.body.classList.add('awake-mode');
    Object.assign(awakeView, { on: true, nod: 0, sway: 0, jolt: 0, stare: false, progress: 0, ringing: false });

    const step = (stamp: number): void => {
      const dt = Math.min(0.05, Math.max(0, (stamp - last) / 1000));
      saidFor += Math.min(0.4, Math.max(0, (stamp - last) / 1000));
      last = stamp;
      now += dt;
      const dreaming = puffs.filter((p) => p === 1).length;
      let yawning = false, staring = false;
      if (waiting) lid = Math.min(lid, 0.3);
      else if (!over) {
        t += dt;
        yawning = (t > yawnA && t < yawnA + 1.7) || (t > yawnB && t < yawnB + 1.7);
        staring = t > stareAt && t < stareAt + 3;
        if (t > dreamAt && !dreamt) { dreamt = true; puffs = [1, 1, 1]; }
        if (yawning && !wasYawn) api.yawn();
        // The first moments: time to find the key.
        const drain = t < 1.2 ? 0 : (yawning ? 5 : 2.6 + (t / LESSON) * 1.2) + dreaming * 0.4;
        val = Math.max(0, val - drain * TAP * dt);
        out = val < DROWSY ? out + dt * (staring ? 1.8 : 1) : Math.max(0, out - dt * 1.5);
        // The lecture goes on and on, further away the sleepier you are; what interrupts it is meant for you.
        if (staring && !wasStare) speak(AWAKE_STARE);
        else if (saidFor > (saying.length * TYPE_MS * DRONE) / 1000 + BREATH || !saying) {
          speak(AWAKE_LECTURE[next % AWAKE_LECTURE.length]!, val < DROWSY ? 0.4 : 0.75);
          next++;
        }
        if (val <= 0 || out >= LIMIT) { over = 'bad'; puffs = [0, 0, 0]; speak(''); }
        else if (t >= LESSON) { over = 'ok'; puffs = [0, 0, 0]; speak(''); api.awake('bell'); setEnd('ok'); }
      } else {
        overT += dt;
        if (over === 'bad' && overT > 0.95) hit = true;
        if (over === 'bad' && overT > 1.3 && !scolded) { scolded = true; setEnd('bad'); }
        if (over === 'ok' && overT > 0.6 && !saying) speak(AWAKE_DISMISS, 0.9);
        if (over === 'ok' && overT > 3) { finish(); return; }
      }
      // The tip for what is happening; one stays long enough to read unless something more urgent comes.
      const want: Tip | null = waiting || over ? null : val < DROWSY ? 'sleepy' : staring ? 'stare' : yawning ? 'yawn' : dreaming ? 'dream' : t < 3 ? 'start' : t > LESSON - 4 ? 'soon' : null;
      if (want !== tip && (waiting || over || !tip || now - tipAt > 1.1 || (want && TIP_ORDER.indexOf(want) < TIP_ORDER.indexOf(tip)))) {
        tip = want;
        tipAt = now;
        tipEl.classList.remove('on');
        if (tip) {
          tipEl.textContent = TIPS[tip];
          tipEl.classList.toggle('hot', tip === 'sleepy' || tip === 'stare');
          void tipEl.offsetWidth; // so the pop plays again
          tipEl.classList.add('on');
        }
      }
      if (saying) {
        const n = Math.min(saying.length, Math.floor((saidFor * 1000) / (TYPE_MS * DRONE)) + 1);
        if (n !== shown) { shown = n; typed.textContent = saying.slice(0, n); rest.textContent = saying.slice(n); }
        lineEl.style.opacity = over ? '1' : val < DROWSY ? '0.55' : '1';
        lineEl.classList.toggle('hot', staring);
      }
      wasYawn = yawning;
      wasStare = staring;

      const sleepy = clamp((DROWSY + 0.2 - val) * 1.6, 0, 1) + (val < DROWSY ? out * 0.14 : 0);
      const awakeAgain = hit || over === 'ok';
      const goal = over ? (awakeAgain ? 0 : 0.56) : Math.min(0.46, 0.03 + sleepy * 0.5 + (yawning ? 0.1 : 0));
      lid += (goal - lid) * Math.min(1, dt * (hit ? 28 : t < 1 ? 3 : 9));
      const h = 540 * lid, bow = Math.max(0, 90 - h * 0.18) * Math.min(1, lid * 20);
      top.setAttribute('d', `M0-60H960V${h - bow * 0.5}Q480 ${h + bow} 0 ${h - bow * 0.5}Z`);
      low.setAttribute('d', `M0 600H960V${540 - h + bow * 0.5}Q480 ${540 - h - bow} 0 ${540 - h + bow * 0.5}Z`);
      const nod = over ? (awakeAgain ? 0 : 1) : Math.min(1, sleepy);
      const fog = over ? 0 : Math.round(nod * 8 + dreaming) / 2; // half-pixel steps: the browser redraws the blur less
      if (!TOUCH) haze.style.backdropFilter = fog > 0.5 ? `blur(${fog}px)` : 'none';
      haze.style.backgroundColor = `rgba(122, 91, 184, ${dreaming * 0.09})`;
      clouds.forEach((c, i) => {
        const p = puffs[i]!;
        if (p > 1) puffs[i] = p + dt * 5 >= 2 ? 0 : p + dt * 5;
        c.style.pointerEvents = p === 1 ? 'auto' : 'none';
        c.style.opacity = p === 1 ? '1' : p > 1 ? String(2 - p) : '0';
        c.style.scale = String(p === 1 ? 1 : p > 1 ? 1 + (p - 1) * 0.5 : 0.6);
        c.style.translate = `0 ${calm ? 0 : Math.sin(now * 1.6 + i * 2) * 12}px`;
      });
      key.classList.toggle('on', tapped >= 0 && now - tapped < 0.07);
      key.classList.toggle('hint', now - tapped > 0.35);
      key.classList.toggle('off', waiting || !!over);
      key.classList.toggle('dim', dreaming > 0); // the clouds are what to poke now

      const view = awakeView;
      view.nod = calm ? 0 : view.nod + (nod - view.nod) * Math.min(1, dt * (hit ? 24 : 8));
      view.sway = yawning && !calm ? Math.sin(now * 3.2) : view.sway * 0.9;
      view.jolt = hit && overT < 1.4 && !calm ? Math.sin(now * 55) * (1.4 - overT) * 2 : 0;
      view.stare = staring || over === 'bad';
      view.progress = clamp(t / LESSON, 0, 1);
      view.ringing = over === 'ok' && !calm;
      bar.style.width = `${view.progress * 100}%`;
      const now100 = `${Math.floor(view.progress * 100)}%`;
      if (pct.textContent !== now100) pct.textContent = now100;

      const hx = clamp(view.headX, 0.05, 0.95) * 100, hy = clamp(view.headY, 0.12, 0.9) * 100;
      alert.style.opacity = view.stare ? '1' : '0';
      alert.style.left = `${hx}%`;
      alert.style.top = `${hy}%`;
      const fly = over === 'bad' ? clamp((overT - 0.55) / 0.4, 0, 1) : 0;
      chalk.style.opacity = fly > 0 && fly < 1 ? '1' : '0';
      chalk.style.left = `${hx + (50 - hx) * fly}%`;
      chalk.style.top = `${hy + (52 - hy) * fly}%`;
      chalk.style.transform = `translate(-50%, -50%) rotate(${fly * 700}deg) scale(${0.3 + fly * 3})`;
      flash.style.opacity = hit ? clamp((calm ? 0.35 : 0.85) - (overT - 0.95) * 3.5, 0, 1).toFixed(2) : '0';
      raf = requestAnimationFrame(step);
    };
    start();
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('awake-mode');
      awakeView.on = false;
      api.hush();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const begin = (): void => { api.click(); setIntro(false); };
  useEffect(() => {
    if (!intro) return;
    const k = (e: KeyboardEvent): void => {
      if ((e.code !== 'Space' && e.code !== 'Enter') || e.repeat) return;
      e.preventDefault();
      begin();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [intro]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (intro || count < 0) return;
    const id = window.setTimeout(() => { if (count === 0) game.current.go(); setCount(count - 1); }, count > 0 ? 800 : 600);
    return () => window.clearTimeout(id);
  }, [intro, count]);

  // The way out asks once more: the first press opens it up, the second one goes.
  useEffect(() => {
    if (!leaving) return;
    const id = window.setTimeout(() => setLeaving(false), 3500);
    return () => window.clearTimeout(id);
  }, [leaving]);

  return (
    <div className="aw" ref={root} onPointerDown={(e) => { if (e.button === 0) press.current(); }} onContextMenu={(e) => e.preventDefault()}>
      <div className="aw-haze" />
      {CLOUDS.map((c, i) => (
        <svg key={i} className="aw-cloud" onPointerDown={(e) => { if (e.button === 0) poke.current(i); }} viewBox="-86 -62 164 90" style={{ left: `${c.x}%`, top: `${c.y}%`, width: `calc(${c.s * 34} * var(--vh))` }} aria-hidden="true">
          <path d="M-54 20a26 26 0 0 1-2-51a40 40 0 0 1 74-6a30 30 0 0 1 34 57z" fill="#f4eefc" />
          <g fill="#5a4a78"><circle cx="-18" cy="-8" r="4" /><circle cx="12" cy="-8" r="4" /></g>
          <path d="M-10 2q7 7 14 0" stroke="#5a4a78" strokeWidth="3" strokeLinecap="round" fill="none" />
        </svg>
      ))}
      <svg className="aw-alert" viewBox="0 0 40 60" aria-hidden="true"><path d="M12 38L17 2h19L22 38z" fill="#e5484d" stroke="#fff" strokeWidth="3" strokeLinejoin="round" /><circle cx="14" cy="50" r="7" fill="#e5484d" stroke="#fff" strokeWidth="3" /></svg>
      <svg className="aw-lids" viewBox="0 0 960 540" preserveAspectRatio="none" aria-hidden="true">
        <path className="aw-top" fill="#15100f" /><path className="aw-low" fill="#15100f" />
      </svg>
      <i className="aw-chalk" />
      <div className="aw-flash" />
      {end === 'ok' && (
        <div className="aw-end ok" role="status" aria-label="下課了">
          <svg viewBox="-50 -50 100 100" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M-26 16h52c-9-9-9-15-9-26a17 17 0 0 0-34 0c0 11 0 17-9 26zM-7 28a7 7 0 0 0 14 0" />
          </svg>
        </div>
      )}
      <div className="aw-bar" role="progressbar" aria-label="上課進度"><Icon name="book" /><span><i /></span><b>0%</b><Icon name="bell" /></div>
      <div className="aw-tip" role="status" />
      <div className="aw-line"><em>{TEACHER}</em><p><b /><i /></p></div>
      {end === 'bad' && <Scold onAgain={() => game.current.again()} />}
      {count >= 0 && (
        <div className="ex-count" onPointerDown={(e) => e.stopPropagation()}>
          {intro ? (
            <section className="ex-board">
              <header><h2>上課別睡著</h2><span>MA214・{COURSE}</span></header>
              <div className="ex-how">
                <div>
                  <h3>怎麼撐住</h3>
                  <ul>
                    <li><span className="ex-key">快速連點{TOUCH ? '畫面' : <kbd>空白鍵</kbd>}</span>保持清醒</li>
                    <li><span className="ex-key">停下來</span>眼皮會慢慢垂下</li>
                    <li><span className="ex-key">{TOUCH ? '點雲' : '滑鼠點雲'}</span>戳破夢境雲</li>
                  </ul>
                </div>
                <div className="ex-beware">
                  <h3>小心睡著</h3>
                  <ul>
                    <li><Icon name="eyes" />打哈欠時，要點得更快</li>
                    <li><Icon name="faceShock" />老師盯著你時，更容易被抓</li>
                    <li><Icon name="bell" />進度條滿了就下課</li>
                  </ul>
                </div>
              </div>
              <button className="ex-start" onClick={begin}>開始上課{!TOUCH && <kbd>Enter</kbd>}</button>
              <div className="ex-tray" aria-hidden="true"><i /><i /><b /></div>
            </section>
          ) : <div key={count} className="ex-count-num">{count > 0 ? count : '開始！'}</div>}
        </div>
      )}
      {end !== 'ok' && !intro && (
        <button
          className={`aw-exit${leaving ? ' ask' : ''}`} aria-label="偷偷溜出教室（翹課）" title="偷偷溜出教室"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.currentTarget.blur(); // or the next Space would press it again
            if (leaving) storyEvents.finishScene({ kind: 'sneakOut' });
            else { api.click(); setLeaving(true); }
          }}
        >
          <Icon name="door" />{leaving && <span>溜出教室？</span>}
        </button>
      )}
      {/* 使用者 2026-12-30：手指點畫面中間. The fingertip is at the middle of the screen. */}
      <div className="aw-key off" aria-hidden="true">
        <i /><i />
        <svg viewBox="0 0 100 130" fill="#fffdf6" stroke="#2b2320" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M31 72V15a11 11 0 0 1 22 0V50a10 10 0 0 1 19 3a9.5 9.5 0 0 1 17 5a8 8 0 0 1 7 8V88c0 24-14 37-36 37c-17 0-26-7-34-20L6 80c-6-10 6-18 14-10z" />
          <path d="M53 50V66M72 54V68M89 60V70" fill="none" />
        </svg>
        {!TOUCH && <kbd>Space</kbd>}
      </div>
    </div>
  );
}

/** Caught asleep: the professor says their piece (typed out as they speak), then the button to try again. */
function Scold({ onAgain }: { onAgain: () => void }): ReactNode {
  const api = useApi();
  const [n, setN] = useState(0);
  const said = n >= SCOLD.length;
  /** The player is still hammering Space or the screen when this opens: Space does nothing here, and taps count only after a moment. */
  const ready = useRef(0);
  useEffect(() => {
    api.say(TEACHER, SCOLD, 1);
    ready.current = performance.now() + 1000;
    const id = window.setInterval(() => setN((k) => Math.min(SCOLD.length, k + 1)), TYPE_MS);
    return () => { window.clearInterval(id); api.hush(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const next = (): void => {
    if (performance.now() < ready.current) return;
    if (said) { api.click(); onAgain(); } else { setN(SCOLD.length); api.hush(); ready.current = performance.now() + 500; }
  };
  useEffect(() => {
    const k = (e: KeyboardEvent): void => {
      if (e.code === 'Space') e.preventDefault();
      if (e.code !== 'Enter' || e.repeat) return;
      e.preventDefault();
      next();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [said]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="aw-say" role="alertdialog" aria-label={TEACHER} onPointerDown={(e) => e.stopPropagation()} onClick={() => { if (!said) next(); }}>
      <div className="speaker">{TEACHER}</div>
      <p aria-label={SCOLD}>{SCOLD.slice(0, n)}<span aria-hidden="true">{SCOLD.slice(n)}</span></p>
      <button className="ex-start" style={{ visibility: said ? 'visible' : 'hidden' }} onClick={(e) => { e.stopPropagation(); next(); }}><Icon name="undo" /> 重新上課{!TOUCH && <kbd>Enter</kbd>}</button>
    </div>
  );
}

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { awakeView } from '../game/awakeView';
import { LECTURE } from '../story/storyData';
import { storyEvents } from '../story/storyRuntime';
import { useApi } from './api';
import { Icon } from './icons';
import { TOUCH } from './touch';
import './awake.css';

/** The lesson, in seconds (yawns, the daydream and the stare come at set times, a little shuffled). */
const LESSON = 26;
/** Wide enough awake, not over-excited. */
const SAFE: [number, number] = [0.38, 0.72];
/** Seconds outside the safe range before you are asleep. */
const LIMIT = 2.5;
const CLOUDS = [{ x: 24, y: 34, s: 1.1 }, { x: 74, y: 40, s: 1.25 }, { x: 48, y: 24, s: 0.9 }] as const;
const TEACHER = LECTURE[0]!.who;
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/**
 * 上課撐住別睡 (使用者 2026-12-22：重新設計、去除大多文字、完整體驗；選 A「眼皮」). The whole screen is your
 * eyes: hold Space (or the screen) to keep the lids up, let go and they sink; hold too long and
 * they go bloodshot. Yawns pull harder, a daydream drifts in as clouds (each press pops one), the
 * professor falls silent and stares (nod off then and you go twice as fast). Asleep: dark, then a piece of
 * chalk, and the lesson starts over; awake to the end: the bell.
 */
export function StayAwake(): ReactNode {
  const api = useApi();
  const [end, setEnd] = useState<null | 'ok' | 'bad'>(null);
  const [leaving, setLeaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const press = useRef<(on: boolean) => void>(() => undefined);

  useEffect(() => {
    const el = root.current!;
    const $ = <T extends Element>(s: string): T => el.querySelector<T>(s)!;
    const top = $<SVGPathElement>('.aw-top'), low = $<SVGPathElement>('.aw-low'), red = $<SVGElement>('.aw-red'), haze = $<HTMLElement>('.aw-haze');
    const alert = $<HTMLElement>('.aw-alert'), chalk = $<HTMLElement>('.aw-chalk'), flash = $<HTMLElement>('.aw-flash'), key = $<HTMLElement>('.aw-key');
    const clouds = [...el.querySelectorAll<HTMLElement>('.aw-cloud')];
    let hold = false, raf = 0, last = performance.now(), lid = 0.5, now = 0;
    let t = 0, val = 0.55, vel = 0, out = 0, over: null | 'ok' | 'bad' = null, overT = 0, line = -1, wasStare = false, wasYawn = false, dreamt = false, hit = false, done = false;
    let yawnA = 0, yawnB = 0, dreamAt = 0, stareAt = 0;
    /** Per cloud: 0 away, 1 in view, then up to 2 popping. */
    let puffs = [0, 0, 0];
    const start = (): void => {
      t = 0; val = 0.55; vel = 0; out = 0; over = null; overT = 0; line = -1; wasStare = wasYawn = dreamt = hit = false; puffs = [0, 0, 0];
      yawnA = 4.5 + Math.random(); yawnB = 20 + Math.random(); dreamAt = 8.5 + Math.random(); stareAt = 15 + Math.random();
      setEnd(null);
    };
    const finish = (): void => {
      if (done) return;
      done = true;
      storyEvents.finishScene({ kind: 'stayAwake', ok: true });
    };
    press.current = (on) => {
      if (on && !hold) {
        if (over === 'bad' && overT > 1.5) start();
        else if (over === 'ok' && overT > 0.8) finish();
        else if (!over) {
          const i = puffs.indexOf(1);
          if (i >= 0) { puffs[i] = 1.01; api.awake('pop'); }
        }
      }
      hold = on;
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Space') return;
      e.preventDefault();
      if (!e.repeat) press.current(e.type === 'keydown');
    };
    const drop = (): void => { hold = false; };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', drop);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', drop);
    // The button of the last dialogue may keep the focus: Space would press it.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    document.body.classList.add('awake-mode');
    Object.assign(awakeView, { on: true, nod: 0, sway: 0, jolt: 0, stare: false, progress: 0, ringing: false });

    const step = (stamp: number): void => {
      const dt = Math.min(0.05, Math.max(0, (stamp - last) / 1000));
      last = stamp;
      now += dt;
      const dreaming = puffs.filter((p) => p === 1).length;
      let yawning = false, staring = false;
      if (!over) {
        t += dt;
        yawning = (t > yawnA && t < yawnA + 1.7) || (t > yawnB && t < yawnB + 1.7);
        staring = t > stareAt && t < stareAt + 3;
        if (t > dreamAt && !dreamt) { dreamt = true; puffs = [1, 1, 1]; }
        if (yawning && !wasYawn) api.yawn();
        // The first moments: time to find the key.
        const pull = t < 1.2 ? 0 : (yawning ? 0.62 : 0.32 + (t / LESSON) * 0.2) + dreaming * 0.05;
        vel += (hold ? 0.95 : -pull) * dt;
        vel *= Math.pow(0.35, dt);
        val += vel * dt;
        if (val >= 1) { val = 1; vel = 0; }
        out = val < SAFE[0] || val > SAFE[1] ? out + dt * (staring ? 1.8 : 1) : Math.max(0, out - dt * 1.5);
        // The lecture goes on, further away the sleepier you are; the silence is what warns you of the stare.
        const at = Math.floor(t / 4.5);
        if (staring && !wasStare) { api.hush(); line = at; }
        else if (!staring && at !== line) {
          line = at;
          const said = LECTURE[at % LECTURE.length]!;
          api.say(said.who, said.text, (said.who === TEACHER ? 0.7 : 0.4) * (val < SAFE[0] ? 0.5 : 1));
        }
        if (val <= 0 || out >= LIMIT) { over = 'bad'; puffs = [0, 0, 0]; api.hush(); }
        else if (t >= LESSON) { over = 'ok'; puffs = [0, 0, 0]; api.hush(); api.awake('bell'); setEnd('ok'); }
      } else {
        overT += dt;
        if (over === 'bad' && !hit && overT > 0.95) { hit = true; api.awake('chalk'); }
        if (over === 'bad' && overT > 1.3 && line !== -2) { line = -2; api.say(TEACHER, '這位同學！上課睡覺？', 1); setEnd('bad'); }
        if (over === 'ok' && overT > 3) { finish(); return; }
      }
      wasYawn = yawning;
      wasStare = staring;

      const sleepy = clamp((SAFE[0] + 0.1 - val) * 1.7, 0, 1) + (val < SAFE[0] ? out * 0.14 : 0);
      const awakeAgain = hit || over === 'ok';
      const goal = over ? (awakeAgain ? 0 : 0.56) : Math.min(0.46, 0.03 + sleepy * 0.5 + (yawning ? 0.1 : 0));
      lid += (goal - lid) * Math.min(1, dt * (hit ? 28 : t < 1 ? 3 : 9));
      const h = 540 * lid, bow = Math.max(0, 90 - h * 0.18) * Math.min(1, lid * 20);
      top.setAttribute('d', `M0-60H960V${h - bow * 0.5}Q480 ${h + bow} 0 ${h - bow * 0.5}Z`);
      low.setAttribute('d', `M0 600H960V${540 - h + bow * 0.5}Q480 ${540 - h - bow} 0 ${540 - h + bow * 0.5}Z`);
      red.style.opacity = over ? '0' : clamp((val - SAFE[1] + 0.06) * 6, 0, 1).toFixed(2);
      const nod = over ? (awakeAgain ? 0 : 1) : Math.min(1, sleepy);
      const fog = over ? 0 : Math.round(nod * 8 + dreaming) / 2; // half-pixel steps: the browser redraws the blur less
      if (!TOUCH) haze.style.backdropFilter = fog > 0.5 ? `blur(${fog}px)` : 'none';
      haze.style.backgroundColor = `rgba(122, 91, 184, ${dreaming * 0.09})`;
      clouds.forEach((c, i) => {
        const p = puffs[i]!;
        if (p > 1) puffs[i] = p + dt * 5 >= 2 ? 0 : p + dt * 5;
        c.style.opacity = p === 1 ? '1' : p > 1 ? String(2 - p) : '0';
        c.style.scale = String(p === 1 ? 1 : p > 1 ? 1 + (p - 1) * 0.5 : 0.6);
        c.style.translate = `0 ${calm ? 0 : Math.sin(now * 1.6 + i * 2) * 12}px`;
      });
      key.classList.toggle('on', hold);
      key.classList.toggle('hint', !over && !hold && (t < 3 || val < SAFE[0]));

      const view = awakeView;
      view.nod = calm ? 0 : view.nod + (nod - view.nod) * Math.min(1, dt * (hit ? 24 : 8));
      view.sway = yawning && !calm ? Math.sin(now * 3.2) : view.sway * 0.9;
      view.jolt = hit && overT < 1.4 && !calm ? Math.sin(now * 55) * (1.4 - overT) * 2 : 0;
      view.stare = staring || over === 'bad';
      view.progress = clamp(t / LESSON, 0, 1);
      view.ringing = over === 'ok' && !calm;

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
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', drop);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', drop);
      document.body.classList.remove('awake-mode');
      awakeView.on = false;
      api.hush();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The way out asks once more: the first press opens it up, the second one goes.
  useEffect(() => {
    if (!leaving) return;
    const id = window.setTimeout(() => setLeaving(false), 3500);
    return () => window.clearTimeout(id);
  }, [leaving]);

  return (
    <div className="aw" ref={root} onPointerDown={(e) => { if (e.button === 0) press.current(true); }} onContextMenu={(e) => e.preventDefault()}>
      <div className="aw-haze" />
      {CLOUDS.map((c, i) => (
        <svg key={i} className="aw-cloud" viewBox="-86 -62 164 90" style={{ left: `${c.x}%`, top: `${c.y}%`, width: `calc(${c.s * 34} * var(--vh))` }} aria-hidden="true">
          <path d="M-54 20a26 26 0 0 1-2-51a40 40 0 0 1 74-6a30 30 0 0 1 34 57z" fill="#f4eefc" />
          <g fill="#5a4a78"><circle cx="-18" cy="-8" r="4" /><circle cx="12" cy="-8" r="4" /></g>
          <path d="M-10 2q7 7 14 0" stroke="#5a4a78" strokeWidth="3" strokeLinecap="round" fill="none" />
        </svg>
      ))}
      <svg className="aw-alert" viewBox="0 0 40 60" aria-hidden="true"><path d="M12 38L17 2h19L22 38z" fill="#e5484d" stroke="#fff" strokeWidth="3" strokeLinejoin="round" /><circle cx="14" cy="50" r="7" fill="#e5484d" stroke="#fff" strokeWidth="3" /></svg>
      <svg className="aw-lids" viewBox="0 0 960 540" preserveAspectRatio="none" aria-hidden="true">
        <g className="aw-red" fill="none" stroke="#e5484d" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M0 150l70 24l34-18l52 30M70 174l30 40M0 380l84-20l40 22l46-14M84 360l26-38M960 150l-70 24l-34-18l-52 30M890 174l-30 40M960 380l-84-20l-40 22l-46-14M876 360l-26-38" />
        </g>
        <path className="aw-top" fill="#15100f" /><path className="aw-low" fill="#15100f" />
      </svg>
      <i className="aw-chalk" />
      <div className="aw-flash" />
      {end && (
        <div className={`aw-end ${end}`} role="status" aria-label={end === 'ok' ? '下課了' : '睡著了，按一下重來'}>
          <svg viewBox="-50 -50 100 100" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
            {end === 'ok' ? <path d="M-26 16h52c-9-9-9-15-9-26a17 17 0 0 0-34 0c0 11 0 17-9 26zM-7 28a7 7 0 0 0 14 0" /> : <path d="M-22-10a25 25 0 1 1-2 22M-24-32v23h23" />}
          </svg>
        </div>
      )}
      {end !== 'ok' && (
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
      <div className="aw-key">{TOUCH ? '按住' : 'Space'}</div>
    </div>
  );
}

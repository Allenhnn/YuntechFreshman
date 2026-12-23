import { useEffect, useRef, type ReactNode } from 'react';
import { DAYS } from '../story/storyData';
import { storyEvents } from '../story/storyRuntime';
import { storyStore } from '../state/story';
import { useApi } from './api';
import { useEscape } from './escape';
import { TOUCH } from './touch';
import './night.css';

/** The night, in seconds: lids shut, the clock runs, it rings, lids open, awake. */
const SHUT = 1.15, RUN = 1.4, RING = 3, OPEN = 4.1, END = 5.2;
/** The clock starts here, minutes of the day. */
const BEDTIME = 23 * 60 + 40;
/** Longest wait for the bedroom to load behind the lids. */
const WAIT = 20;
/** How open the eyes are at a time (1 ≈ wide), between these points: two heavy blinks each way. */
const LIDS: readonly (readonly [number, number])[] = [[0, 2.6], [0.4, 0.55], [0.6, 0.95], [SHUT - 0.05, 0], [OPEN, 0], [OPEN + 0.3, 0.45], [OPEN + 0.5, 0.14], [END, 2.6]];

const ease = (k: number): number => k * k * (3 - 2 * k);
const ramp = (t: number, a: number, b: number): number => Math.min(1, Math.max(0, (t - a) / (b - a)));
const lidsAt = (t: number): number => {
  for (let i = 1; i < LIDS.length; i++) {
    const [t0, a] = LIDS[i - 1]!, [t1, b] = LIDS[i]!;
    if (t < t1) return a + (b - a) * ease(ramp(t, t0, t1));
  }
  return LIDS[LIDS.length - 1]![1];
};
const hhmm = (m: number): string => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** 換天轉場（使用者 2026-12-23 選 C）：day `from` ends, your eyes close, and they open in bed on the next one. */
export function Night({ from, say }: { from: number; say: string }): ReactNode {
  const api = useApi();
  const root = useRef<HTMLDivElement>(null);
  const skip = useRef<() => void>(() => undefined);
  const next = DAYS[from]!, wake = next.steps[0]!.at ?? 7 * 60;
  useEffect(() => {
    const el = root.current!;
    const $ = (s: string): HTMLElement => el.querySelector<HTMLElement>(s)!;
    const haze = $('.night-haze'), eye = $('.night-eye'), dark = $('.night-dark'), clock = $('.night-clock'), line = $('.night-text p'), title = $('.night-text div');
    // Back from the pause menu after the night has passed: carry on in the dark.
    let t = storyStore.getState().progress.day > from ? SHUT : 0;
    let raf = 0, last = performance.now(), waited = 0, shown = 0, rang = false, skipping = false, done = false;
    skip.current = () => { if (shown > 0.6) skipping = true; }; // not with the tap that ended the day
    const frame = (now: number): void => {
      const real = (now - last) / 1000, dt = Math.min(0.1, real);
      last = now;
      shown += dt;
      t += dt;
      if (skipping && t < OPEN) t = OPEN;
      if (t >= SHUT) {
        storyEvents.nightPass();
        // The clock stands still on the last minute until you are lying in your bed.
        if (t >= RING && !rang && !storyEvents.nightReady() && waited < WAIT) { t = RING; waited += real; }
      }
      if (t > RING && !rang) { rang = true; if (!skipping) api.alarm(); }
      const run = ease(ramp(t, RUN, RING - 0.1)), lids = lidsAt(t);
      eye.style.height = `${lids * 100}%`;
      haze.style.backdropFilter = t >= OPEN ? `blur(${(14 * (1 - ramp(t, OPEN + 0.5, END))).toFixed(1)}px)` : 'none';
      dark.style.opacity = String(skipping ? 0 : Math.min(ramp(t, SHUT, RUN), 1 - ramp(t, OPEN - 0.25, OPEN)));
      clock.textContent = hhmm(BEDTIME + Math.round((1440 + wake - BEDTIME) * run));
      clock.classList.toggle('ring', rang && t < OPEN - 0.3);
      line.hidden = rang;
      title.hidden = !rang;
      if (t >= END && !done) { done = true; storyEvents.finishScene({ kind: 'night' }); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    document.body.classList.add('night-mode');
    const key = (e: KeyboardEvent): void => {
      if (e.repeat || (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'NumpadEnter')) return;
      e.preventDefault();
      skip.current();
    };
    window.addEventListener('keydown', key);
    return () => {
      cancelAnimationFrame(raf);
      document.body.classList.remove('night-mode');
      window.removeEventListener('keydown', key);
    };
  }, [from]); // eslint-disable-line react-hooks/exhaustive-deps
  useEscape(() => { skip.current(); return true; });
  return (
    <div className="night" ref={root} onPointerDown={() => skip.current()} onContextMenu={(e) => e.preventDefault()}>
      <div className="night-haze" />
      <div className="night-eye" />
      <div className="night-dark">
        <div className="night-clock" aria-hidden="true">{hhmm(BEDTIME)}</div>
        <div className="night-text"><p>{say}</p><div hidden><b>DAY {from + 1}</b><span>{next.title}</span></div></div>
        <p className="night-skip">{TOUCH ? '點一下跳過' : '空白鍵 跳過'}</p>
      </div>
    </div>
  );
}

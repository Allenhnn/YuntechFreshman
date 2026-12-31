import { useEffect } from 'react';
import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';

/**
 * The one countdown HUD at the top centre of the screen (使用者：所有有時間倒數的都用同一個進度條).
 * Any timed game, React or not, puts its clock here; `TopCountdown` draws it.
 */
export interface TopTimer {
  /** What is being timed (拳擊社, 期中小考…). */
  label: string;
  /** Seconds left (fractions fine: the bar moves smoothly); with `up`, seconds so far. */
  left: number;
  total: number;
  /** A stopwatch (the races: how long you have been running) instead of a countdown. */
  up?: boolean;
  /** With `up`: how far along (0–1, e.g. checkpoints passed) for the bar. */
  progress?: number;
  /** A short line under the label: what to do before the time runs out. */
  where?: string;
  /** Left of the centre: what you aim at is behind the middle (the hoop). */
  aside?: boolean;
}

const store = createStore<{ timer: TopTimer | null }>(() => ({ timer: null }));

export const topTimer = {
  set(t: TopTimer | null): void {
    const cur = store.getState().timer;
    if (t && cur && cur.label === t.label && cur.total === t.total && cur.where === t.where && cur.progress === t.progress && Math.abs(cur.left - t.left) < 0.05) return;
    if (t || cur) store.setState({ timer: t });
  },
  clear(): void { if (store.getState().timer) store.setState({ timer: null }); },
};

export const useTopTimerState = (): TopTimer | null => useStore(store, (s) => s.timer);

/** Shows `t` at the top centre while the component is mounted (null hides it). */
export function useTopTimer(t: TopTimer | null): void {
  useEffect(() => { topTimer.set(t); }, [t?.label, t?.left, t?.total, t?.where]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => topTimer.clear(), []);
}

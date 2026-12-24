import { useEffect, useRef, useState, type ReactNode } from 'react';
import { storyActions, useStory } from '../../state/story';
import type { ClubId } from '../../story/storyData';
import { storyEvents } from '../../story/storyRuntime';
import { useApi } from '../api';
import { useEscape } from '../escape';
import { Icon, type IconName } from '../icons';
import { useKeys } from '../storyGames';
import { holdHandlers, TOUCH } from '../touch';
import { clubCover } from './cover';
import { clock, snd } from './sound';
import '../exam3d.css';
import './club.css';

/**
 * 社團博覽會 games, 插畫舞台 (使用者 2026-12-24 選 B): every club has a full-screen drawn stage of its own. This is what they
 * share: the rules on the blackboard, 3-2-1, the pause menu (Esc), and the result with stars, your record and 再玩一次.
 */
export interface ClubEnd {
  score: number;
  win: boolean;
  /** 0 (lost) to 3. */
  stars: number;
  /** What the host says. */
  say: string;
  facts: readonly (readonly [string, string | number])[];
  /** Extra numbers for the caller (drums: levels, dance: perfects). */
  extra?: number;
}
export interface PlayProps { run: boolean; paused: boolean; end(r: ClubEnd): void }
export interface Rules { how: readonly (readonly [ReactNode, string])[]; warn: string; tips: readonly (readonly [IconName, string])[] }
export interface ClubStageProps {
  id: ClubId; name: string; title: string; sub: string; start: string; color: string; host: string;
  rules: Rules;
  onFinish(r: ClubEnd): void;
  play(p: PlayProps): ReactNode;
}

/** Key caps for the blackboard. */
export const Keys = ({ k }: { k: readonly string[] }): ReactNode => <>{k.map((x) => <kbd key={x}>{x}</kbd>)}</>;

export function ClubStage({ id, name, title, sub, start, color, host, rules, onFinish, play }: ClubStageProps): ReactNode {
  const api = useApi();
  const [phase, setPhase] = useState<'rules' | 'count' | 'play' | 'over'>('rules');
  const [n, setN] = useState(3);
  const [go, setGo] = useState(0);
  const [paused, setPaused] = useState(false);
  const [res, setRes] = useState<(ClubEnd & { record: boolean }) | null>(null);
  /** The best of this visit: leaving after a finished round still counts it. */
  const best = useRef<ClubEnd | null>(null);
  const record = useStory((s) => s.progress.flags.clubBest?.[id]);

  useEffect(() => {
    document.body.classList.add('club-mode');
    clubCover.on = true;
    return () => { document.body.classList.remove('club-mode'); clubCover.on = false; clock.close(); };
  }, []);
  // 3, 2, 1 (it waits while the pause menu is open).
  useEffect(() => {
    if (phase !== 'count' || paused) return undefined;
    if (n > 0) snd.tick();
    const t = window.setTimeout(() => {
      if (n > 1) { setN(n - 1); return; }
      clock.start();
      setPhase('play');
    }, 650);
    return () => window.clearTimeout(t);
  }, [phase, n, paused]);

  const begin = (): void => {
    api.click();
    (document.activeElement as HTMLElement | null)?.blur(); // or Space would press the button again
    clock.open();
    clock.resume();
    clock.silence();
    setPaused(false);
    setRes(null);
    setN(3);
    setGo((g) => g + 1);
    setPhase('count');
  };
  const pause = (on: boolean): void => {
    if (on) clock.pause(); else { (document.activeElement as HTMLElement | null)?.blur(); clock.resume(); }
    setPaused(on);
  };
  const finish = (): void => { if (best.current) onFinish(best.current); };
  const leave = (): void => { api.click(); if (best.current) finish(); else storyEvents.quitScene(); };
  const end = (r: ClubEnd): void => {
    const b = best.current;
    if (!b || (r.win && !b.win) || (r.win === b.win && r.score > b.score)) best.current = r;
    const isRecord = r.score > (record?.score ?? 0);
    storyActions.update((p) => ({ ...p, flags: { ...p.flags, clubBest: { ...p.flags.clubBest, [id]: { score: Math.max(r.score, record?.score ?? 0), stars: Math.max(r.stars, record?.stars ?? 0) } } } }));
    if (r.win) { snd.good(); snd.cheer(); } else snd.lose();
    setRes({ ...r, record: isRecord });
    setPhase('over');
  };
  const live = phase === 'count' || phase === 'play';
  useEscape(() => {
    if (phase === 'over') finish();
    else if (phase === 'rules') leave();
    else pause(!paused);
    return true;
  });
  useEffect(() => {
    if (!live) return undefined;
    const hide = (): void => { if (document.hidden) pause(true); };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, [live]); // eslint-disable-line react-hooks/exhaustive-deps
  useKeys((e) => {
    if (e.code !== 'Enter') return;
    if (phase === 'rules') { e.preventDefault(); begin(); }
    else if (phase === 'over') { e.preventDefault(); finish(); }
  });

  return (
    <div className="screen club-stage" style={{ ['--c' as string]: color }} onContextMenu={(e) => e.preventDefault()}>
      <div className="cl-play" key={`go${go}`}>{play({ run: phase === 'play', paused, end })}</div>
      {live && <button className="cl-quit" onClick={() => pause(true)} aria-label="暫停"><Icon name="pause" />{!TOUCH && <kbd>Esc</kbd>}</button>}
      {phase === 'count' && <div className="cl-count" key={`count${n}`}>{n}</div>}
      {phase === 'rules' && (
        <div className="cl-over">
          <section className="ex-board">
            <header><h2>{title}</h2><span>{name}・{sub}</span></header>
            <div className="ex-how">
              <div>
                <h3>怎麼玩</h3>
                <ul>{rules.how.map(([k, t], i) => <li key={i}><span className="ex-key">{k}</span>{t}</li>)}</ul>
              </div>
              <div className="cl-tips">
                <h3>{rules.warn}</h3>
                <ul>{rules.tips.map(([ic, t], i) => <li key={i}><Icon name={ic} />{t}</li>)}</ul>
                {record && <p>你的最佳：{record.score} 分 <Stars n={record.stars} /></p>}
              </div>
            </div>
            <div className="cl-btns">
              <button className="cl-later" onClick={leave}>先不玩</button>
              <button className="ex-start" onClick={begin}>{start}{!TOUCH && <kbd>Enter</kbd>}</button>
            </div>
            <div className="ex-tray" aria-hidden="true"><i /><i /><b /></div>
          </section>
        </div>
      )}
      {paused && live && (
        <div className="cl-over">
          <div className="cl-card">
            <h2>暫停</h2>
            <button className="cl-main" onClick={() => { api.click(); pause(false); }}>繼續玩</button>
            <button onClick={begin}>重新開始</button>
            <button onClick={leave}>離開遊戲</button>
            {!best.current && <small>現在離開，這次成績不會算</small>}
          </div>
        </div>
      )}
      {phase === 'over' && res && (
        <div className="cl-over">
          <div className="cl-card cl-result">
            <h2>{res.win ? '挑戰成功！' : '差一點！'}</h2>
            <Stars n={res.stars} big />
            <div className="cl-score">{res.score}<small> 分</small>{res.record && <em>新紀錄</em>}</div>
            <dl>{res.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            <p>{host}：「{res.say}」</p>
            <div className="cl-row">
              <button onClick={begin}>再玩一次</button>
              <button className="cl-main" onClick={() => { api.click(); finish(); }}>完成{!TOUCH && <kbd>Enter</kbd>}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function Stars({ n, big }: { n: number; big?: boolean }): ReactNode {
  return (
    <span className={`cl-stars${big ? ' big' : ''}`} role="img" aria-label={`${n} 顆星`}>
      {[0, 1, 2].map((i) => <svg key={i} viewBox="0 0 24 24" className={i < n ? 'on' : ''} style={{ animationDelay: `${0.15 + i * 0.2}s` }}><path d="M12 2.5l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.5l-5.9 3.2 1.2-6.6L2.5 9.5l6.6-.9z" /></svg>)}
    </span>
  );
}

/** Runs `step(now, dt)` every frame while the game runs, then draws the component again. */
export function useLoop(active: boolean, step: (now: number, dt: number) => void): void {
  const ref = useRef(step);
  ref.current = step;
  const [, draw] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    let raf = 0, last = performance.now();
    const tick = (ms: number): void => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0, (ms - last) / 1000));
      last = ms;
      ref.current(clock.now(), dt);
      draw((v) => v + 1);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active]);
}

export interface Word { text: string; cls?: string; n: number; x?: number; y?: number }
/** The big word that pops for every hit or miss; `x`, `y` in % of the stage. */
export function Pop({ w }: { w: Word | null }): ReactNode {
  if (!w) return null;
  return <div key={w.n} className={`cl-pop ${w.cls ?? ''}`} style={{ left: `${w.x ?? 78}%`, top: `${w.y ?? 40}%` }} aria-live="polite">{w.text}</div>;
}
export const Bar = ({ v, color, width = 130 }: { v: number; color?: string; width?: number }): ReactNode => (
  <span className="cl-bar" style={{ width }}><i style={{ transform: `scaleX(${Math.max(0, Math.min(1, v))})`, background: color }} /></span>
);
/** The drawn middle of the stage: 700 × 720, standing on the bottom edge, as large as fits. */
export const Actors = ({ children, className }: { children: ReactNode; className?: string }): ReactNode => (
  <svg className={`cl-actors${className ? ` ${className}` : ''}`} viewBox="0 0 700 720" preserveAspectRatio="xMidYMax meet" aria-hidden="true">{children}</svg>
);
export const Backdrop = ({ children }: { children: ReactNode }): ReactNode => (
  <svg className="cl-back" viewBox="0 0 1280 720" preserveAspectRatio="xMidYMax slice" aria-hidden="true">{children}</svg>
);
/** A button of the game (mouse or finger; acts on the way down). */
export function Pad({ on, up, children, className, lit }: { on(): void; up?(): void; children: ReactNode; className?: string; lit?: boolean }): ReactNode {
  return <button type="button" tabIndex={-1} className={`cl-pad${lit ? ' lit' : ''}${className ? ` ${className}` : ''}`} {...holdHandlers((d) => (d ? on() : up?.()))}>{children}</button>;
}

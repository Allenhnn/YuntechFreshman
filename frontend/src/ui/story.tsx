import { TOUCH } from './touch';
import { touchText } from './touchText';
import { WARDROBE_YAW_LIMIT, wardrobeView } from '../character/wardrobeView';
import { randomName, usePlayerName } from '../state/playerName';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { actions, useGame } from '../state/store';
import { storyActions, useStory, type StoryProgress } from '../state/story';
import { STRONG_TITLE, COURSE, LECTURE, TUTORIAL, ACHIEVEMENTS, CLUBS, DAYS, MIXER, MIXER_GOAL, MIXER_START, type MixerOpt, type MixerPerson, QUIZ, SIDE_QUESTS, PHOTO_SPOTS, TOUR_STOPS, PROFESSOR, type VnLine } from '../story/storyData';
import { OUTFIT_ITEMS, OUTFIT_PARTS } from '../character/outfit';
import { storyEvents } from '../story/storyRuntime';
import { dispatch } from '../state/commands';
import { TYPE_MS } from '../audio/babble';
import { useApi } from './api';
import { useEscape } from './escape';
import { examRoom } from '../game/examRoom';
import { Icon, Rich, stripEmoji } from './icons';
import { Dance, Drums, Exam, Lunch } from './storyGames';
import { Boxing, Guitar, PingPong, Poker } from './clubGames';
import { FX, successFx } from './fx';
import './questTracker.css';
import './diploma.css';
import './topTimer.css';
import { useTopTimer, useTopTimerState } from './topTimer';

/** Hints for side quests not started yet. */
const SIDE_HINTS: Record<string, string> = {
  lostFound: '走在人行道上，留意地上發亮的東西',
  bikeReturn: '到腳踏車站騎一台腳踏車看看',
  tour: '從大學路的校門口開始',
  photo: '用手機相機（P → 相機）拍一張照片',
  athlete: '先到籃球場玩一次投籃挑戰',
  foodie: '到學生餐廳的攤位買點東西',
  promo: '人科一館和龍潭路的轉角好像有人在發東西',
  mystery: '聽說校園裡住著三位神秘人物……',
  dance: '管理二館一樓的大鏡子前常有人在練舞',
};

/** `who` says `text` aloud when it comes up, and falls silent when it changes or closes. Null: nobody speaks. */
function useVoice(who: string | null, text: string, volume = 1): void {
  const api = useApi();
  useEffect(() => {
    if (!who) return;
    api.say(who, text, volume);
    return () => api.hush();
  }, [who, text]); // eslint-disable-line react-hooks/exhaustive-deps
}
const PROF = `${PROFESSOR}教授`;

function sideText(id: string, p: StoryProgress): string {
  const q = SIDE_QUESTS.find((s) => s.id === id)!;
  const s = p.side[id]!;
  const list = id === 'tour' ? TOUR_STOPS : id === 'photo' ? PHOTO_SPOTS : null;
  const next = list?.find((x) => !s.done.includes(x)) ?? '';
  return q.text.replace('{n}', String(s.done.length)).replace('{total}', String(q.total)).replace('{target}', s.target ?? next);
}



/** HUD top-left: the main objective (what, how, where) and the active side quests. */
export function QuestTracker(): ReactNode {
  const enabled = useStory((s) => s.enabled);
  const p = useStory((s) => s.progress);
  const live = useStory((s) => s.live);
  const nav = useGame((s) => s.nav);
  if (!enabled) return null;
  const day = DAYS[p.day - 1];
  const step = day?.steps[p.step];
  return (
    <div className="qt">
      <section className="mq">
        <aside className="mq-band">
          <span className="mq-tag">主線</span>
          {day ? <><span className="mq-day">DAY</span><b className="mq-num">{p.day}</b></> : <Icon name="grad" size={34} />}
        </aside>
        <div className="mq-body">
          {day && step ? (
            <>
              <div className="mq-title">{day.title}<span>・{p.step + 1}/{day.steps.length}</span></div>
              <div className="mq-goal">{step.text}</div>
              <div className="mq-foot">
                {live.distance === 0 ? <span className="mq-here"><Icon name="pin" /> 就在這裡</span>
                  : live.distance !== null && <span className="mq-dist"><i style={{ transform: `rotate(${(live.bearing ?? 0) * 45}deg)` }}>↑</i>{live.place ?? step.place}<em>•</em>{live.distance}m</span>}
                {live.timer && <span className="mq-timer">{live.timer}</span>}
                {!TOUCH && live.distance !== 0 && <span className={`mq-nav${nav ? ' on' : ''}`}><kbd>G</kbd>{nav ? '導航中' : '導航'}</span>}
              </div>
              {live.stamina !== null && <div className="mq-stamina" title="體力"><i style={{ width: `${live.stamina * 100}%` }} className={live.note ? 'tired' : ''} /></div>}
              {live.note && <div className="mq-note"><Rich t={live.note} /></div>}
            </>
          ) : (
            <>
              <div className="mq-title">第一週完成・自由探索</div>
              <div className="mq-goal">主線全部完成！</div>
              <div className="mq-note calm">繼續完成支線和成就，或在校園裡自由探索</div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

/** 新手教學: the current task with its keys, a checklist of all the tasks, centred low on screen. */
export function TutorialCard(): ReactNode {
  const tut = useStory((s) => s.live.tutorial);
  if (!tut) return null;
  const cur = TUTORIAL[tut.i];
  if (!cur) return null;
  return (
    <div className={`tutorial${tut.done ? ' done' : ''}`} key={tut.i}>
      <div className="tut-head"><b>新手教學</b><span>{tut.i + 1} / {TUTORIAL.length}</span></div>
      <div className="tut-keys">{(TOUCH ? cur.touchKey : cur.key).map((k) => <kbd key={k} className={stripEmoji(k).length > 1 ? 'wide' : ''}><Rich t={k} /></kbd>)}</div>
      <p>{tut.done ? <><Icon name="check" /> 很好！</> : TOUCH ? <Rich t={cur.touchText} /> : cur.text}</p>
      <ol>{TUTORIAL.map((t, i) => <li key={i} className={i < tut.i || (i === tut.i && tut.done) ? 'ok' : i === tut.i ? 'now' : ''}><Rich t={(TOUCH ? t.touchKey : t.key).join(' ')} /></li>)}</ol>
    </div>
  );
}

/** 上課中: the course banner with the lesson's progress, and the professor's words as subtitles. */
export function LectureOverlay(): ReactNode {
  const lec = useStory((s) => s.live.lecture);
  const scene = useStory((s) => s.scene);
  const said = lec && !scene ? LECTURE[lec.line] : null;
  useVoice(said?.who ?? null, said?.text ?? '', said?.who === '同學' ? 0.45 : 0.8);
  if (!lec) return null;
  const line = LECTURE[lec.line]!;
  return (
    <>
      <div className="lecture-banner">
        <span className="lecture-live">● 上課中</span>
        <b>{COURSE}</b><small>MA214・教授講課</small>
        <span className="lecture-bar"><i style={{ width: `${Math.min(100, (lec.t / Math.max(1, lec.total)) * 100)}%` }} /></span>
      </div>
      {!scene && (
        <div className={`lecture-sub${line.who === '同學' ? ' whisper' : ''}`} key={lec.line}>
          <em>{line.who}</em>{line.text}
        </div>
      )}
    </>
  );
}

/** Top-centre countdown (the roll call): label, mm:ss, a shrinking bar that turns red, and where to. */
/** 翹課: while sneaking out of class, how close the professor is to noticing. */
export function SneakMeter(): ReactNode {
  const sneak = useStory((s) => s.live.sneak);
  if (!sneak) return null;
  const pct = Math.round(sneak.risk * 100);
  return (
    <div className={`sneak-meter${pct > 60 ? ' hot' : ''}`}>
      <div className="sneak-title"><Icon name="hush" /> 偷偷溜出教室・蹲著走到門外</div>
      <div className="sneak-bar"><i style={{ width: `${pct}%` }} /></div>
      <small>被發現風險 {pct}%・走動會增加，停下來比較安全</small>
    </div>
  );
}

/**
 * Every countdown in the game, at the top centre: a game's own timer (topTimer.ts) first, else the
 * story's roll call. A round dial with
 * mm:ss (short timers in tenths) and a shrinking ring that turns red; the races' stopwatch is a slim pill.
 */
export function TopCountdown({ hud }: { hud: boolean }): ReactNode {
  const story = useStory((s) => s.live.countdown);
  const live = useTopTimerState();
  const modal = useGame((s) => s.modal);
  // A game's own timer shows over full-screen scenes too (the 聯誼 chat); the roll call only with the HUD.
  const cd = live ?? (story && hud && modal !== 'story' ? story : null);
  if (!cd) return null;
  // A stopwatch (the races) counts up and its ring is how far along you are; never red.
  const up = 'up' in cd && !!cd.up;
  const left = Math.max(0, cd.left);
  const frac = up ? Math.max(0, Math.min(1, ('progress' in cd ? cd.progress : 0) ?? 0)) : cd.total ? Math.max(0, Math.min(1, left / cd.total)) : 0;
  const urgent = !up && (frac < 0.25 || (cd.total > 60 && left <= 30));
  const whole = up ? Math.floor(left) : Math.ceil(left - 1e-6);
  const short = cd.total <= 10 && !up;
  const mm = String(Math.floor(whole / 60)).padStart(2, '0'), ss = String(whole % 60).padStart(2, '0');
  const ring = (r: number, w: number): ReactNode => (
    <svg className="top-cd-ring" viewBox="0 0 100 100" aria-hidden="true" fill="none" strokeWidth={w}>
      <circle className="track" cx="50" cy="50" r={r} />
      <circle className="fill" cx="50" cy="50" r={r} pathLength={100} strokeDasharray={`${frac * 100} 100`} transform="rotate(-90 50 50)" />
    </svg>
  );
  const label = `${cd.label} ${whole} 秒${cd.where ? `，${cd.where}` : ''}`;
  if (up) return (
    <div className="top-cd pill live" role="timer" aria-label={label}>
      {ring(41, 18)}
      <div className="top-cd-time">{mm}<i>:</i>{ss}<small>.{Math.floor((left % 1) * 10)}</small></div>
      <div className="top-cd-info"><b>{cd.label}</b>{cd.where}</div>
    </div>
  );
  return (
    <div className={`top-cd dial${urgent ? ' urgent' : ''}${live ? ' live' : ''}`} role="timer" aria-label={label}>
      <div className="top-cd-face">
        {ring(42, 9)}
        <div className="top-cd-time">{short ? <>{left.toFixed(1)}<small>秒</small></> : <>{mm}<i>:</i>{ss}</>}</div>
      </div>
      <div className="top-cd-name">{cd.label}</div>
    </div>
  );
}

/** Big 3-2-1 / 開始！ in the middle of the screen before a mini-game (store.countdown; the track
 * time trial's own countdown shows here too). */
export function BigCountdown(): ReactNode {
  const api = useApi();
  const cd = useGame((s) => s.countdown);
  const race = useGame((s) => s.race);
  const raceText = race?.phase === 'countdown' ? String(Math.max(1, Math.ceil(race.countdown))) : null;
  const text = cd?.text ?? raceText;
  const key = cd ? cd.id : raceText;
  useEffect(() => { if (text) api.click(); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!text) return null;
  return <div className="big-countdown"><b key={key ?? ''} className={/\d/.test(text) ? '' : 'go'}>{text}</b></div>;
}

const CONFETTI = ['#f2c230', '#1f8f4a', '#2c6fd6', '#d8553a', '#f48fb1', '#8a5bd6', '#4cc27a'];
/** Side quest done / day over: confetti rain and a card. */
export function Celebration(): ReactNode {
  const c = useStory((s) => s.celebration);
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    if (!c || Date.now() - c.at > 3000) return;
    setShown(c.at);
    const t = window.setTimeout(() => setShown(null), 3600);
    return () => window.clearTimeout(t);
  }, [c]);
  const bits = useMemo(() => Array.from({ length: 70 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.6, dur: 1.8 + Math.random() * 1.4,
    color: CONFETTI[i % CONFETTI.length], rot: Math.random() * 360, w: 6 + Math.random() * 6,
  })), [shown]);
  if (!c || shown !== c.at) return null;
  return (
    <div className="celebrate" key={c.at}>
      {bits.map((b, i) => (
        <i key={i} style={{ left: `${b.left}%`, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, background: b.color, width: b.w, height: b.w * 1.6, transform: `rotate(${b.rot}deg)` }} />
      ))}
      <div className="celebrate-card">
        <b><Icon name="party" /> {stripEmoji(c.title)}</b>
        {c.sub && <span><Rich t={touchText(c.sub)} /></span>}
      </div>
    </div>
  );
}

/** Stamp card for list-type side quests (tour stops, photo spots, stalls, sports). */
function Stamps({ id, p }: { id: string; p: StoryProgress }): ReactNode {
  const s = p.side[id];
  const list: [string, string][] | null =
    id === 'tour' ? TOUR_STOPS.map((n) => [n, '🚩'])
      : id === 'photo' ? PHOTO_SPOTS.map((n) => [n, '📸'])
        : id === 'foodie' ? [['buffet', '🍛 自助餐'], ['noodles', '🍜 麵食'], ['bento', '🍱 便當'], ['drinks', '🧋 飲料']]
          : id === 'athlete' ? [['volleyball', '🏐 墊球 10 下'], ['soccer', '⚽ PK 進 3 球'], ['track', '🏃 田徑計時賽']] : null;
  if (!s || !list) return null;
  return (
    <div className="stamps">
      {list.map(([k, label]) => (
        <span key={k} className={`stamp${s.done.includes(k) ? ' got' : ''}`}><Rich t={id === 'tour' || id === 'photo' ? `${label} ${k}` : label} /></span>
      ))}
    </div>
  );
}

/** J: main story, side quests and achievements. */
export function QuestLog(): ReactNode {
  const api = useApi();
  const p = useStory((s) => s.progress);
  const [tab, setTab] = useState<'main' | 'side' | 'ach'>('main');
  const got = ACHIEVEMENTS.filter((a) => p.achievements[a.id]).length;
  return (
    <div className="screen" onClick={api.closeModal}>
      <div className="card wide quest-log" onClick={(e) => e.stopPropagation()}>
        <h2>任務與成就</h2>
        <div className="segmented">
          <button className={tab === 'main' ? 'on' : ''} onClick={() => setTab('main')}>主線</button>
          <button className={tab === 'side' ? 'on' : ''} onClick={() => setTab('side')}>支線</button>
          <button className={tab === 'ach' ? 'on' : ''} onClick={() => setTab('ach')}>成就 {got}/{ACHIEVEMENTS.length}</button>
        </div>
        <div className="ql-body">
          {tab === 'main' && DAYS.map((d, di) => (
            <div key={di} className={`ql-day${di + 1 === p.day ? ' now' : ''}`}>
              <h3>Day {di + 1}・{d.title}</h3>
              {(di + 1 < p.day || di + 1 === p.day) && d.steps.map((s, si) => {
                const done = di + 1 < p.day || si < p.step;
                const now = di + 1 === p.day && si === p.step;
                return <div key={s.id} className={`ql-step${done ? ' done' : ''}${now ? ' now' : ''}`}><Rich t={done ? '✓' : now ? '▶' : '・'} /> {s.text}</div>;
              })}
              {di + 1 > p.day && <div className="ql-step locked"><Icon name="lock" /> 尚未開始</div>}
            </div>
          ))}
          {tab === 'side' && SIDE_QUESTS.map((q) => {
            const s = p.side[q.id];
            return (
              <div key={q.id} className={`ql-side ${s?.state ?? 'locked'}`}>
                <b><Rich t={s?.state === 'done' ? '✓ ' : s ? '📌 ' : '🔒 '} />{q.title}</b>
                <span>{s ? (s.state === 'done' ? '已完成' : sideText(q.id, p)) : SIDE_HINTS[q.id] ?? '還沒觸發，到處逛逛看'}</span>
                <Stamps id={q.id} p={p} />
              </div>
            );
          })}
          {tab === 'ach' && (
            <div className="ql-ach">
              <div className={`ach-title${p.flags.strong ? ' got' : ''}`}>
                <i><Icon name="fist" /></i>
                <div>
                  <b>稱號「{STRONG_TITLE}」</b>
                  <span>{p.flags.strong ? touchText('達成所有成就！按 F 出拳打人（快捷欄選空格時，左鍵也可以）') : `達成所有成就就能獲得，還可以出拳打人（${got}/${ACHIEVEMENTS.length}）`}</span>
                </div>
              </div>
              {ACHIEVEMENTS.map((a) => {
                const at = p.achievements[a.id];
                return (
                  <div key={a.id} className={`ach${at ? ' got' : ''}`}>
                    <i><Rich t={at || !a.secret ? a.icon : '❔'} /></i>
                    <b>{at || !a.secret ? a.title : '？？？'}</b>
                    <span>{a.unavailable ? `（${a.unavailable}）` : at || !a.secret ? a.desc : '隱藏成就'}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {/* Navigation starts by itself at each step; this takes it up again after going somewhere else. */}
        {TOUCH && tab === 'main' && p.day <= DAYS.length && <button className="btn primary" onClick={() => { api.closeModal(); dispatch({ type: 'storyGuide' }); }}><Icon name="compass" /> 導航到任務地點</button>}
        <button className="btn back" onClick={api.closeModal}>關閉</button>
      </div>
    </div>
  );
}

// ---------- Story modal: dialogs and mini-games ----------
/** Scenes that are mini-games: they get a 離開 button (and Esc) that ends them without a result. */
const GAME_SCENES = new Set<string>(['lunch', 'drums', 'exam', 'dance', 'club']);

function QuitGame(): ReactNode {
  const [ask, setAsk] = useState(false);
  const lostAt = useRef(-Infinity);
  // Some browsers send the Esc that freed the mouse to the page as well: it opened the question, it must not close it.
  useEscape(() => { if (performance.now() - lostAt.current > 250) setAsk((a) => !a); return true; });
  // The 3D exam captures the mouse: it is a cursor while the question is up, and turns the head again after.
  useEffect(() => {
    if (ask) examRoom.releaseMouse();
    else examRoom.lockAgain();
  }, [ask]);
  useEffect(() => {
    examRoom.onMouseLost = () => { lostAt.current = performance.now(); setAsk(true); };
    return () => { examRoom.onMouseLost = () => undefined; };
  }, []);
  return (
    <>
      <button className="game-quit interactive" onClick={() => setAsk(true)} aria-label="離開小遊戲"><Icon name="close" /> 離開 <kbd>Esc</kbd></button>
      {ask && (
        <div className="game-quit-ask">
          <div>
            <b>要離開這個小遊戲嗎？</b>
            <span>這次的成績不會算，之後可以再回來挑戰。</span>
            <div className="game-quit-btns">
              <button className="btn" onClick={() => setAsk(false)}>繼續玩</button>
              <button className="btn primary" onClick={() => storyEvents.quitScene()}>離開遊戲</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function StoryModal(): ReactNode {
  const scene = useStory((s) => s.scene);
  if (!scene) return null;
  if (scene.kind === 'wardrobe') return <Wardrobe />;
  if (scene.kind === 'mixer') return <Mixer key={scene.who} who={scene.who} />;
  if (scene.kind === 'diploma') return <Diploma />;
  if (scene.kind === 'vn') return <VisualNovel key={scene.id} id={scene.id} lines={scene.lines} />;
  return (
    <div className="screen story-screen">
      <div className="card story-card">
        {scene.kind === 'dialog' && <Dialog lines={scene.lines} />}
        {scene.kind === 'rollcall' && <RollCall />}
        {scene.kind === 'quiz' && <Quiz />}

        {scene.kind === 'clubFair' && <ClubFair />}
        {scene.kind === 'summary' && <Summary />}
        {scene.kind === 'stayAwake' && <StayAwake />}
        {scene.kind === 'lunch' && <Lunch />}
        {scene.kind === 'drums' && <Drums />}
        {scene.kind === 'exam' && <Exam />}
        {scene.kind === 'dance' && <Dance />}
        {scene.kind === 'club' && scene.club === 'guitar' && <Guitar />}
        {scene.kind === 'club' && scene.club === 'boxing' && <Boxing />}
        {scene.kind === 'club' && scene.club === 'poker' && <Poker />}
        {scene.kind === 'club' && scene.club === 'pingpong' && <PingPong />}
        {GAME_SCENES.has(scene.kind) && <QuitGame key={scene.kind} />}
      </div>
    </div>
  );
}

/**
 * Visual-novel scene: the game dimmed behind, a name plate and a text box at the bottom with the
 * line typing itself out; a message line shows on a phone. Click, Space or Enter: finish the
 * line, then the next one. 略過 jumps to the end.
 */
function VisualNovel({ id, lines }: { id: string; lines: VnLine[] }): ReactNode {
  const api = useApi();
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(0);
  const line = { ...lines[i]!, text: touchText(lines[i]!.text) };
  const full = shown >= line.text.length;
  useEffect(() => {
    setShown(0);
    const t = window.setInterval(() => setShown((n) => (n >= line.text.length ? n : n + 1)), TYPE_MS);
    return () => window.clearInterval(t);
  }, [i, line.text.length]);
  useVoice(line.phone ? null : line.who, line.text); // a message on the phone is read, not heard
  const finish = (): void => storyEvents.finishScene({ kind: 'vn', id });
  const next = (): void => {
    if (!full) { setShown(line.text.length); api.hush(); return; }
    api.click();
    if (i + 1 < lines.length) setI(i + 1);
    else finish();
  };
  const nextRef = useRef(next);
  nextRef.current = next;
  useEffect(() => {
    const k = (e: KeyboardEvent): void => {
      if (e.repeat || (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'NumpadEnter')) return;
      e.preventDefault();
      nextRef.current();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const text = line.text.slice(0, shown);
  return (
    <div className={`vn${line.shake ? ' shake' : ''}`} onClick={next}>
      <div className="vn-shade" />
      {line.buzz && <div className="vn-buzz" key={`b${i}`}><Icon name="phone" size={54} /><span>嗡——</span></div>}
      {line.phone && (
        <div className="vn-phone">
          <div className="vn-phone-bar"><b>{line.who}</b><small>剛剛</small></div>
          <div className="vn-bubble"><Rich t={text} /></div>
        </div>
      )}
      <div className="vn-box">
        {(line.phone ? '手機' : line.who) && <div className={`vn-name${line.who === '你' ? ' me' : ''}`}>{line.phone ? '手機' : line.who}</div>}
        <p className={`vn-text${line.who ? '' : ' narration'}`}>{line.phone ? `「${line.who}」傳來一則訊息。` : <Rich t={text} />}<span className={`vn-caret${full ? ' done' : ''}`} /></p>
        <div className="vn-hint">{full ? (i + 1 < lines.length ? (TOUCH ? '點一下繼續 ▼' : '點擊或按 Space 繼續 ▼') : (TOUCH ? '點一下開始' : '點擊或按 Space 開始')) : ''}</div>
      </div>
      <button className="vn-skip" onClick={(e) => { e.stopPropagation(); api.click(); finish(); }}>略過 ≫</button>
    </div>
  );
}

function Dialog({ lines }: { lines: { who: string; text: string }[] }): ReactNode {
  const api = useApi();
  const [i, setI] = useState(0);
  const next = (): void => {
    api.click();
    if (i + 1 < lines.length) setI(i + 1);
    else storyEvents.finishScene({ kind: 'dialog' });
  };
  useEnterKey(next);
  const line = lines[i]!;
  useVoice(line.who, line.text);
  return (
    <>
      <div className="speaker"><Rich t={line.who} /></div>
      <p className="story-text"><Rich t={line.text} /></p>
      <button className="btn primary" onClick={next}>{i + 1 < lines.length ? '繼續 ▸' : '好'}</button>
    </>
  );
}

function useEnterKey(fn: () => void): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const k = (e: KeyboardEvent): void => {
      if (e.code === 'Enter' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); ref.current(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
}

/**
 * 點名 (in MA214, seated): the professor reads out student numbers one by one; when it is yours,
 * press Space to raise your hand and answer 「有」 before the 3.5 s window closes. Raising it early
 * (before your number) only earns a glare. The seated character lifts an arm.
 */
const HAND_WINDOW = 3.5;
function RollCall(): ReactNode {
  const api = useApi();
  const me = usePlayerName();
  const list = useMemo(() => {
    const others = new Set<string>();
    while (others.size < 5) { const n = randomName(); if (n !== me) others.add(n); }
    const arr = [...others];
    arr.splice(3, 0, me); // you are fourth
    return arr;
  }, [me]);
  const mine = 3;
  const [idx, setIdx] = useState(-1); // the number being read, -1 = about to start
  const [left, setLeft] = useState(HAND_WINDOW);
  const [done, setDone] = useState<'ok' | 'late' | null>(null);
  const [early, setEarly] = useState(false);
  const doneRef = useRef(done);
  doneRef.current = done;
  const raise = (): void => {
    if (doneRef.current) return;
    if (idx !== mine) { setEarly(true); window.setTimeout(() => setEarly(false), 900); return; }
    api.click();
    setDone('ok');
    successFx('有！', { color: FX.score });
    storyActions.setHand(true);
  };
  const raiseRef = useRef(raise);
  raiseRef.current = raise;
  useEffect(() => {
    const k = (e: KeyboardEvent): void => {
      if (e.code === 'Space' && !e.repeat) { e.preventDefault(); raiseRef.current(); }
    };
    window.addEventListener('keydown', k);
    return () => { window.removeEventListener('keydown', k); storyActions.setHand(false); };
  }, []);
  // Reading the numbers, one every 1.4 s; yours waits for the hand.
  useEffect(() => {
    if (done) return;
    if (idx === mine) {
      setLeft(HAND_WINDOW);
      const t = window.setInterval(() => setLeft((l) => {
        if (l <= 0.1) { window.clearInterval(t); setDone('late'); return 0; }
        return l - 0.1;
      }), 100);
      return () => window.clearInterval(t);
    }
    const t = window.setTimeout(() => setIdx((n) => n + 1), idx < 0 ? 900 : 1400);
    return () => window.clearTimeout(t);
  }, [idx, done, mine]);
  useTopTimer(!done && idx === mine ? { label: '舉手倒數', left, total: HAND_WINDOW, where: TOUCH ? '點「舉手」說「有」' : '按 Space 說「有」' } : null);
  const finish = (ok: boolean): void => storyEvents.finishScene({ kind: 'rollcall', ok });
  const calling = idx >= 0 && idx < list.length ? list[idx] : null;
  useVoice(done === 'ok' ? null : PROF, done === 'late' ? `${me} 沒來嗎？……記缺席。` : !done && calling ? `${calling}？` : '');
  return (
    <div className="rollcall">
      <div className="speaker"><Icon name="book" /> 教授・MA214 點名</div>
      <div className="rc-board">
        {list.map((n, i) => (
          <span key={i} className={`rc-no${i === idx ? ' now' : ''}${i < idx ? ' past' : ''}${i === mine ? ' me' : ''}`}>
            <b>{n}</b><small>{i === mine ? '你' : i < idx ? '有' : ''}</small>
          </span>
        ))}
      </div>
      {!done && (
        <p className="story-text">
          {idx < 0 ? '教授翻開點名簿…' : <>教授：「<b className="rc-call">{calling}</b>？」{idx !== mine && i18nOther(idx)}</>}
        </p>
      )}
      {!done && idx === mine && (
        <div className="rc-hand">
          <div className="rc-hand-msg"><Icon name="bolt" /> 輪到你了！{TOUCH ? '點下面的「舉手」說「有」' : <>按 <kbd>Space</kbd> 舉手說「有」</>}</div>
        </div>
      )}
      {!done && idx !== mine && <div className={`rc-wait${early ? ' early' : ''}`}>{early ? '還沒叫到你！' : '等教授叫到你的名字…'}</div>}
      {done === 'ok' && <IdentityCheck me={me} onDone={finish} />}
      {done === 'late' && (
        <>
          <p className="story-text">教授：「{me} 沒來嗎？……記缺席。」（你忘了舉手）</p>
          <button className="btn primary" onClick={() => finish(false)}>糟了</button>
        </>
      )}
      {!done && <button className="btn" onClick={raise}>舉手{TOUCH ? '' : '（Space）'}</button>}
    </div>
  );
}
/**
 * 確認身份: after your hand goes up the professor is suspicious and asks three questions about
 * this class (物件導向軟體工程); two right and you are marked present, otherwise it was a stand-in (absent).
 */
function IdentityCheck({ me, onDone }: { me: string; onDone: (ok: boolean) => void }): ReactNode {
  const api = useApi();
  const qs = useMemo(() => {
    // Easy ones about this class and yourself (使用者：簡單一點).
    const pool: { q: string; a: string; wrong: string[] }[] = [
      { q: '這堂課叫什麼名字？', a: COURSE, wrong: ['資料結構', '計算機概論', '會計學'] },
      { q: '這堂課的教授叫什麼名字？', a: `${PROFESSOR}`, wrong: ['王大明', '林志豪', '張雅婷'] },
      { q: '我們現在在哪間教室上課？', a: 'MA214', wrong: ['MA213', 'MA221', 'MB101'] },
      { q: '這間教室在管理一館的幾樓？', a: '2 樓', wrong: ['1 樓', '3 樓', '4 樓'] },
      { q: '你是哪一系的學生？', a: '資訊管理系', wrong: ['企業管理系', '財務金融系', '會計系'] },
      { q: '我們學校的全名是？', a: '國立雲林科技大學', wrong: ['國立成功大學', '國立中正大學', '國立臺灣科技大學'] },
    ];
    return pool
      .map((q) => ({ q, k: Math.random() }))
      .sort((p, q) => p.k - q.k)
      .slice(0, 3)
      .map(({ q }) => ({ q: q.q, a: q.a, options: [q.a, ...q.wrong].map((o) => ({ o, k: Math.random() })).sort((p, q) => p.k - q.k).map(({ o }) => o) }));
  }, []);
  const [stage, setStage] = useState<'doubt' | number | 'pass' | 'fail'>('doubt');
  const [right, setRight] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const answer = (o: string): void => {
    if (typeof stage !== 'number' || picked) return;
    api.click();
    setPicked(o);
    const ok = o === qs[stage]!.a;
    const total = right + (ok ? 1 : 0);
    window.setTimeout(() => {
      setPicked(null);
      setRight(total);
      if (stage + 1 < qs.length) setStage(stage + 1);
      else setStage(total >= 2 ? 'pass' : 'fail');
    }, 900);
  };
  useVoice(PROF, stage === 'doubt' ? `嗯？你確定你是${me}嗎？最近代點名的很多……那我問你幾個簡單的問題。`
    : stage === 'pass' ? '好，看來真的是你本人，記你到。'
      : stage === 'fail' ? `連這都答不出來？你根本不是${me}吧！代點名，記缺席！` : qs[stage]!.q);
  if (stage === 'doubt') {
    return (
      <>
        <p className="story-text">你舉起手：「有！」<br />教授推了推眼鏡：「嗯？你確定你是 <b>{me}</b> 嗎？最近代點名的很多……那我問你幾個簡單的問題。」</p>
        <button className="btn primary" onClick={() => { api.click(); setStage(0); }}>好，請問（答對 2 題就算到）</button>
      </>
    );
  }
  if (stage === 'pass' || stage === 'fail') {
    return (
      <>
        <p className="story-text">
          答對 {right} / {qs.length} 題。<br />
          {stage === 'pass' ? '教授：「好，看來真的是你本人，記你到。」' : `教授：「連這都答不出來？你根本不是 ${me} 吧！代點名，記缺席！」`}
        </p>
        <button className="btn primary" onClick={() => onDone(stage === 'pass')}>{stage === 'pass' ? '放下手' : '糟了…'}</button>
      </>
    );
  }
  const q = qs[stage]!;
  return (
    <>
      <div className="speaker">確認身份・第 {stage + 1}/{qs.length} 題</div>
      <p className="story-text">教授：「{q.q}」</p>
      <div className="quiz-options">
        {q.options.map((o) => (
          <button key={o} className={`btn${picked ? (o === q.a ? ' right' : o === picked ? ' wrong' : '') : ''}`} onClick={() => answer(o)}>{o}</button>
        ))}
      </div>
    </>
  );
}

const i18nOther = (i: number): string => (i % 2 ? '「有。」' : '「到。」');

function Quiz(): ReactNode {
  const api = useApi();
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [cheated, setCheated] = useState(false);
  const [peek, setPeek] = useState<number | null>(null);
  const [caught, setCaught] = useState(false);
  const q = QUIZ[i]!;
  const answer = (k: number): void => {
    api.click();
    const s = score + (k === q.answer ? 1 : 0);
    if (k === q.answer) successFx('答對！', { color: FX.score, calm: true });
    if (i + 1 < QUIZ.length) { setScore(s); setI(i + 1); setPeek(null); }
    else storyEvents.finishScene({ kind: 'quiz', score: s, cheated, caught });
  };
  const doPeek = (): void => {
    setCheated(true);
    if (Math.random() < 0.5) {
      setCaught(true);
      storyEvents.finishScene({ kind: 'quiz', score: 0, cheated: true, caught: true });
      return;
    }
    setPeek(q.answer);
  };
  return (
    <>
      <div className="speaker">小考 第 {i + 1}/{QUIZ.length} 題</div>
      <p className="story-text">{q.q}</p>
      <div className="quiz-options">
        {q.options.map((o, k) => <button key={k} className={`btn${peek === k ? ' peeked' : ''}`} onClick={() => answer(k)}>{o}</button>)}
      </div>
      <button className="btn link" onClick={doPeek} disabled={peek !== null}><Icon name="eyes" /> 偷看隔壁的答案（可能被抓）</button>
    </>
  );
}

/** Fisher–Yates on a copy (answer order changes every question). */
function shuffled<T>(a: readonly T[]): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}

const MIXER_TIME = 12;
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

/** A big flat portrait in the game's look: the student (hair, shirt colours, mood) or 雲寶寶 (`me`). */
function Portrait({ look, long, mood, me, glasses }: { look?: MixerPerson['look']; long?: boolean; mood: 'happy' | 'meh' | 'awkward' | 'idle'; me?: boolean; glasses?: boolean }): ReactNode {
  const mouth = mood === 'happy' ? 'M84 128 Q100 144 116 128' : mood === 'awkward' ? 'M86 136 Q100 128 114 136' : 'M88 132 L112 132';
  if (me) {
    return (
      <svg viewBox="0 0 200 320" className="pt-svg">
        <path d="M86 40 Q80 6 92 2 Q98 20 96 40Z" fill="#3fae49" /><path d="M98 38 Q100 0 108 0 Q112 20 104 40Z" fill="#2f7fd6" /><path d="M108 40 Q120 10 128 12 Q124 30 112 44Z" fill="#f2c230" />
        <rect x="58" y="190" width="84" height="80" rx="18" fill="#22a556" stroke="#2a1d18" strokeWidth="5" />
        <circle cx="100" cy="225" r="13" fill="#f6f4ee" />
        <rect x="62" y="262" width="76" height="30" rx="10" fill="#1f1f24" stroke="#2a1d18" strokeWidth="5" />
        <rect x="70" y="288" width="24" height="30" rx="10" fill="#f2f0ea" stroke="#2a1d18" strokeWidth="5" /><rect x="106" y="288" width="24" height="30" rx="10" fill="#f2f0ea" stroke="#2a1d18" strokeWidth="5" />
        <circle cx="100" cy="110" r="72" fill="#f4f2ec" stroke="#2a1d18" strokeWidth="6" />
        <ellipse cx="78" cy="104" rx="10" ry="13" fill="#2a120c" /><ellipse cx="122" cy="104" rx="10" ry="13" fill="#2a120c" />
        <ellipse cx="64" cy="128" rx="10" ry="6" fill="#f4a9a9" /><ellipse cx="136" cy="128" rx="10" ry="6" fill="#f4a9a9" />
        <path d={mouth} stroke="#2a1d18" strokeWidth="5" fill="none" strokeLinecap="round" transform="translate(0 4)" />
      </svg>
    );
  }
  const L = look!;
  return (
    <svg viewBox="0 0 200 320" className="pt-svg">
      {long && <path d="M42 96 Q40 220 70 232 L130 232 Q160 220 158 96Z" fill={hex(L.hair)} />}
      <rect x="62" y="178" width="76" height="100" rx="20" fill={hex(L.shirt)} stroke="#2a1d18" strokeWidth="5" />
      <rect x="66" y="270" width="68" height="46" rx="10" fill={hex(L.pants)} stroke="#2a1d18" strokeWidth="5" />
      <rect x="88" y="160" width="24" height="24" fill="#f1c9a5" stroke="#2a1d18" strokeWidth="4" />
      <circle cx="100" cy="108" r="60" fill="#f1c9a5" stroke="#2a1d18" strokeWidth="5" />
      <path d={long ? 'M40 104 Q42 40 100 38 Q160 40 160 104 Q140 70 100 66 Q60 70 40 104Z' : 'M42 100 Q44 40 100 40 Q156 40 158 100 Q132 64 100 64 Q66 64 42 100Z'} fill={hex(L.hair)} stroke="#2a1d18" strokeWidth="5" />
      <ellipse cx="80" cy="110" rx="7" ry="9" fill="#2a120c" /><ellipse cx="120" cy="110" rx="7" ry="9" fill="#2a120c" />
      {glasses && <g fill="none" stroke="#2a1d18" strokeWidth="4"><circle cx="80" cy="110" r="15" /><circle cx="120" cy="110" r="15" /><path d="M95 108 H105 M65 106 L44 100 M135 106 L156 100" /></g>}
      {mood === 'happy' && <><ellipse cx="68" cy="128" rx="9" ry="5" fill="#f19a9a" /><ellipse cx="132" cy="128" rx="9" ry="5" fill="#f19a9a" /></>}
      {mood === 'awkward' && <path d="M142 84 q6 12 0 18 q-6 -6 0 -18Z" fill="#7cc4ff" />}
      <path d={mouth} stroke="#2a1d18" strokeWidth="4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/**
 * 聯誼, one on one (VN style): the person large on the left, you on the right, the dialogue box along
 * the bottom with the four answers in two columns. Six turns; 好感度 and the reaction float over the
 * portrait. 60 or more by the end and you swap LINE (the runtime adds the contact to the phone).
 */
function Mixer({ who }: { who: number }): ReactNode {
  const api = useApi();
  const m = MIXER[who]!;
  const [aff, setAff] = useState(MIXER_START);
  const [turn, setTurn] = useState(0);
  const [reply, setReply] = useState<{ text: string; delta: number; mood: 'happy' | 'meh' | 'awkward' } | null>(null);
  const [left, setLeft] = useState(MIXER_TIME);
  const [fx, setFx] = useState(0);
  const affRef = useRef(aff);
  affRef.current = aff;
  const total = m.turns.length;
  const t = m.turns[turn];
  const options = useMemo(() => (t ? shuffled(t.options) : []), [t]);
  const answer = (o: MixerOpt | null): void => {
    let delta = -8, text = '（你沉默太久，氣氛有點冷…）', mood: 'happy' | 'meh' | 'awkward' = 'awkward';
    if (o) {
      const failed = o.need !== undefined && affRef.current < o.need;
      delta = failed ? o.fail!.delta : o.delta;
      text = failed ? o.fail!.reply : o.reply;
      mood = failed ? 'awkward' : o.mood ?? (delta > 0 ? 'happy' : 'meh');
    }
    setAff((a) => Math.max(0, Math.min(100, a + delta)));
    setReply({ text, delta, mood });
    setFx((n) => n + 1);
    if (delta >= 10) successFx(`+${delta} ❤`, { color: FX.perfect, calm: true });
    if (delta > 0 && affRef.current < MIXER_GOAL && affRef.current + delta >= MIXER_GOAL) window.setTimeout(() => successFx('聊得來！', { color: FX.perfect, big: true }), 350);
    if (delta > 0) api.click();
  };
  useEffect(() => {
    if (reply || turn >= total) return;
    setLeft(MIXER_TIME);
    const iv = window.setInterval(() => setLeft((l) => {
      if (l <= 0.1) { window.clearInterval(iv); answer(null); return 0; }
      return l - 0.1;
    }), 100);
    return () => window.clearInterval(iv);
  }, [turn, reply]); // eslint-disable-line react-hooks/exhaustive-deps
  useTopTimer(!reply && turn < total ? { label: '回話倒數', left, total: MIXER_TIME, where: '太久沒回，好感度會下降' } : null);
  const next = (): void => { api.click(); setReply(null); setTurn((n) => n + 1); };
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keyRef.current = (e) => {
    if (e.repeat) return;
    const n = Number(e.code.replace(/^(Digit|Numpad)/, ''));
    if (!reply && turn < total && n >= 1 && n <= options.length) answer(options[n - 1]!);
    else if (reply && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); next(); }
  };
  useEffect(() => {
    const k = (e: KeyboardEvent): void => keyRef.current(e);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const done = turn >= total || !t;
  const matched = aff >= MIXER_GOAL;
  const mood = done ? (matched ? 'happy' : 'meh') : reply ? reply.mood : 'idle';
  const line = done
    ? matched ? `今天跟你聊得很開心！${m.name === '阿哲' ? '' : '😊 '}我們加個 LINE 吧！` : aff >= 45 ? '那…今天就先這樣囉，掰掰～' : '嗯…我先去找朋友了。'
    : reply ? reply.text : t.say;
  useVoice(m.name, line);
  return (
    <div className="mx-scene" key={who}>
      <div className="vn-shade" />
      <div className={`mx-pt them mood-${mood}${reply ? (reply.delta >= 0 ? ' glow' : ' shake') : ''}`} key={`p${fx}`}>
        <Portrait look={m.look} long={m.long} mood={mood} />
        {reply && <div className={`mixer-float ${reply.delta >= 0 ? 'up' : 'down'}`}>{reply.delta >= 0 ? <>+{reply.delta} <Icon name="heart" /></> : <>{reply.delta} <Icon name="heartBreak" /></>}</div>}
      </div>
      <div className="mx-pt me"><Portrait mood={done ? (matched ? 'happy' : 'meh') : 'idle'} me /></div>
      <div className="mx-top">
        <span className="mx-tag">聯誼・一對一</span>
        <span className="mx-turn">{done ? '結束' : `${turn + 1} / ${total}`}</span>
        <span className={`mx-aff${matched ? ' good' : ''}`}><Icon name="heart" /> 好感度 <b>{aff}</b><i><em style={{ width: `${aff}%` }} /><s style={{ left: `${MIXER_GOAL}%` }} /></i></span>
      </div>
      <div className="mx-box">
        <div className="vn-name">{m.name}<small>{m.dept}</small></div>
        <p className="mx-line">「<Rich t={line} />」</p>
        {done ? (
          <div className="mx-end">
            <p>{matched ? <><Icon name="phone" /> 和{m.name}交換了 LINE！之後可以在手機的聊天室找{m.name}聊天。</> : aff >= 45 ? `好感度 ${aff}，還差一點點才聊得來（${MIXER_GOAL}）。` : `好感度只有 ${aff}，這次沒什麼火花…（聊得來要 ${MIXER_GOAL}）`}</p>
            <button className="btn primary" onClick={() => storyEvents.finishScene({ kind: 'mixer', who, aff })}>結束聊天</button>
          </div>
        ) : reply ? (
          <div className="mx-end"><button className="btn primary" onClick={next}>{turn + 1 < total ? '繼續聊 ▸' : '看看結果 ▸'}</button></div>
        ) : (
          <>
            <div className="mx-opts">{options.map((o, i) => <button key={o.text} className="mx-opt" onClick={() => answer(o)}><kbd>{i + 1}</kbd><Rich t={o.text} /></button>)}</div>
          </>
        )}
      </div>
    </div>
  );
}

const AWAKE_TIME = 25;
const SAFE: [number, number] = [0.38, 0.72];

/**
 * 防睡挑戰: the 精神 marker sinks on its own (faster while yawning); hold Space or the button to
 * push it up. Keep it inside the green zone: outside it for 2.5 s, or at the bottom, you fall
 * asleep and the professor catches you. States: 清醒 → 打哈欠 (random, stronger pull) → 睡著.
 */
function StayAwake(): ReactNode {
  const api = useApi();
  const [v, setV] = useState(0.55);
  const [left, setLeft] = useState(AWAKE_TIME);
  const [drowsy, setDrowsy] = useState(0); // seconds outside the zone
  const [yawn, setYawn] = useState(false);
  const [done, setDone] = useState<boolean | null>(null);
  const [started, setStarted] = useState(false);
  useEffect(() => { if (yawn && done === null) api.yawn(); }, [yawn]);
  const hold = useRef(false);
  useEffect(() => { actions.startCountdown(() => setStarted(true)); }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent): void => {
      if (e.code !== 'Space') return;
      e.preventDefault();
      hold.current = e.type === 'keydown';
    };
    window.addEventListener('keydown', k);
    window.addEventListener('keyup', k);
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('keyup', k); };
  }, []);
  useEffect(() => {
    if (!started || done !== null) return;
    let val = 0.55, vel = 0, out = 0, t = AWAKE_TIME, yawnT = 3 + Math.random() * 3, yawning = 0, last = performance.now(), raf = 0;
    const step = (now: number): void => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t -= dt;
      yawnT -= dt;
      if (yawnT <= 0) { yawning = 1.6; yawnT = 3.5 + Math.random() * 3; }
      yawning = Math.max(0, yawning - dt);
      const pull = yawning > 0 ? 0.62 : 0.32 + (1 - t / AWAKE_TIME) * 0.22;
      vel += (hold.current ? 0.95 : -pull) * dt;
      if (yawning > 0) vel += (Math.random() - 0.5) * 0.9 * dt;
      vel *= Math.pow(0.35, dt);
      val += vel * dt;
      if (val >= 1) { val = 1; vel = 0; }
      out = val < SAFE[0] || val > SAFE[1] ? out + dt : Math.max(0, out - dt * 1.5);
      setV(val); setLeft(t); setDrowsy(out); setYawn(yawning > 0);
      if (val <= 0 || out >= 2.5) { setDone(false); return; }
      if (t <= 0) { setDone(true); successFx('撐過一整堂課！', { color: FX.goal, big: true }); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [started, done]);
  useTopTimer(started && done === null ? { label: '撐到下課', left, total: AWAKE_TIME, where: '精神保持在綠色區域' } : null);
  const lid = done === false ? 50 : Math.min(48, (drowsy / 2.5) * 40 + (v < SAFE[0] ? (SAFE[0] - v) * 40 : 0));
  const state = done === false ? '睡著' : yawn ? '打哈欠' : drowsy > 0.3 ? '昏昏欲睡' : '清醒';
  return (
    <div className="awake">
      <div className="awake-lids" style={{ ['--lid' as string]: `${lid}%` }} />
      <div className="speaker">課堂・教授講課中</div>
      {done === null ? (
        <>
          <p className="story-text">「…所以這個 UML 類別圖非常重要，期末一定會考…」{yawn ? <b className="yawn">哈～～欠～</b> : null}</p>
          <div className={`awake-state s-${state}`}>狀態：{state}</div>
          <div className={`awake-bar${yawn ? ' yawning' : ''}`}>
            <span className="zone" style={{ left: `${SAFE[0] * 100}%`, width: `${(SAFE[1] - SAFE[0]) * 100}%` }} />
            <span className="danger lo">睡著</span><span className="danger hi">太亢奮</span>
            <i style={{ left: `${v * 100}%` }} />
          </div>
          <div className="awake-drowsy"><i style={{ width: `${(drowsy / 2.5) * 100}%` }} /></div>
          <button className="btn" onPointerDown={() => { hold.current = true; }} onPointerUp={() => { hold.current = false; }} onPointerLeave={() => { hold.current = false; }}>
            按住提神{TOUCH ? '' : '（或按住 Space）'}
          </button>
          <small className="awake-hint">把指針維持在綠色安全區：按住往右、放開往左；離開安全區太久或掉到最左邊就會睡著</small>
          <button className="btn link awake-skip" onClick={() => storyEvents.finishScene({ kind: 'sneakOut' })}><Icon name="hush" /> 撐不住了…偷偷溜出教室（翹課，可能被郭教授發現）</button>
        </>
      ) : done ? (
        <>
          <p className="story-text">鐘聲響了，撐過一整堂課！</p>
          <button className="btn primary" onClick={() => storyEvents.finishScene({ kind: 'stayAwake', ok: true })}>下課</button>
        </>
      ) : (
        <>
          <p className="story-text">Zzz…「這位同學！上課睡覺？」（被教授抓包）</p>
          <button className="btn primary" onClick={() => storyEvents.finishScene({ kind: 'stayAwake', ok: false })}>重新挑戰這堂課</button>
          <button className="btn link awake-skip" onClick={() => storyEvents.finishScene({ kind: 'sneakOut' })}><Icon name="hush" /> 不上了，偷偷溜出教室（翹課）</button>
        </>
      )}
    </div>
  );
}

/** 衣櫃: six parts, each worn or taken off on its own; the character on screen is the preview. */
/**
 * 衣櫃: you stand on the left of the screen, facing the camera (the game shifts its view; drag
 * the left area to turn the camera round you), the parts and clothes on the right. In the story's
 * outfit step you need three things on to go; otherwise the wardrobe just closes.
 */
function Wardrobe(): ReactNode {
  const api = useApi();
  const saved = useStory((s) => s.progress.outfit);
  const outfitStep = useStory((s) => DAYS[s.progress.day - 1]?.steps[s.progress.step]?.cond.t === 'outfit');
  const outfit = saved ?? {};
  const [part, setPart] = useState<(typeof OUTFIT_PARTS)[number]['id']>('hat');
  const [yaw, setYaw] = useState(0);
  const drag = useRef<{ x: number; yaw: number } | null>(null);
  const worn = OUTFIT_PARTS.filter((p) => outfit[p.id]).length;
  const turn = (v: number): void => {
    const y = Math.max(-WARDROBE_YAW_LIMIT, Math.min(WARDROBE_YAW_LIMIT, v));
    wardrobeView.yaw = y;
    setYaw(y);
  };
  const wear = (id: string | null): void => {
    api.click();
    storyActions.update((p) => {
      const o = { ...(p.outfit ?? {}) };
      if (id) o[part] = id; else delete o[part];
      return { ...p, outfit: o };
    });
  };
  return (
    <div className="wd-shell">
      <div
        className="wd-preview"
        onPointerDown={(e) => { drag.current = { x: e.clientX, yaw }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (drag.current) turn(drag.current.yaw + (e.clientX - drag.current.x) * 0.012); }}
        onPointerUp={() => { drag.current = null; }}
      />
      <div className="wardrobe">
        <h2><Icon name="shirt" /> 衣櫃</h2>
        <div className="wd-parts">
          {OUTFIT_PARTS.map((p) => (
            <button key={p.id} className={`${p.id === part ? 'on' : ''}${outfit[p.id] ? ' worn' : ''}`} onClick={() => { api.click(); setPart(p.id); }}>
              <i><Rich t={p.icon} /></i>{p.label}
            </button>
          ))}
        </div>
        <div className="wd-items">
          <button className={`wd-item${!outfit[part] ? ' on' : ''}`} onClick={() => wear(null)}><span className="sw none"><Icon name="close" size={14} /></span>脫下</button>
          {OUTFIT_ITEMS.filter((it) => it.part === part).map((it) => (
            <button key={it.id} className={`wd-item${outfit[part] === it.id ? ' on' : ''}`} onClick={() => wear(it.id)}>
              <span className="sw" style={{ background: `#${it.color.toString(16).padStart(6, '0')}` }} />{it.name}{it.trend && <em className="wd-trend">潮</em>}
            </button>
          ))}
        </div>
        <p className="wd-note">已穿 {worn}/6 件{outfitStep ? (worn < 3 ? '・至少穿 3 件才夠帥' : '・帥！') : ''}</p>
        {outfitStep
          ? <button className="btn primary" disabled={worn < 3} onClick={() => storyEvents.finishScene({ kind: 'wardrobe' })}>完成造型，出門！</button>
          : <button className="btn primary" onClick={() => { api.click(); storyEvents.finishScene({ kind: 'wardrobe' }); }}>穿好了，關上衣櫃</button>}
      </div>
    </div>
  );
}

function ClubFair(): ReactNode {
  const [i, setI] = useState(0);
  return (
    <>
      <div className="speaker">社團博覽會 {i + 1}/{CLUBS.length}</div>
      <p className="story-text"><Rich t={CLUBS[i]!} /></p>
      <button className="btn primary" onClick={() => (i + 1 < CLUBS.length ? setI(i + 1) : storyEvents.finishScene({ kind: 'clubFair' }))}>
        {i + 1 < CLUBS.length ? '下一攤 ▸' : '逛完了'}
      </button>
    </>
  );
}

/**
 * After the Day 5 quiz: the curtain opens, 郭教授 walks on, the 畢業證書 flies in and is stamped,
 * confetti. Click (or Space / Enter) through the lines; the last one hands it over.
 */
/** 郭教授's colours, as her 3D character in the classroom (storyRuntime LOOKS.teacher). */
const PROF_LOOK = { shirt: 0x6d6d73, pants: 0x1f1f24, hair: 0x4a3a2a };

function Diploma(): ReactNode {
  const name = usePlayerName();
  const p = useStory((s) => s.progress);
  const [i, setI] = useState(0);
  const lines: { who: string; text: string }[] = [
    { who: '', text: '小考成績公布——及格了！教授請你留下來一下。' },
    { who: `${PROFESSOR}教授`, text: '這一週你遲到過、跑過路跑、逛過社團，也撐過了我的小考。' },
    { who: `${PROFESSOR}教授`, text: '雖然還只是大一的第一週……但我覺得你值得這個。' },
    { who: `${PROFESSOR}教授`, text: `${name || '同學'}，恭喜你，從「新生第一週」畢業了！` },
    { who: '你', text: '（雙手接過證書）謝謝教授！！' },
    { who: '', text: '從今天起，校園任你自由探索。還沒完成的支線和成就，隨時都可以繼續！' },
  ];
  useVoice(lines[i]!.who, lines[i]!.text);
  const certOn = i >= 3;
  const last = i >= lines.length - 1;
  const next = (): void => {
    if (last) storyEvents.finishScene({ kind: 'diploma' });
    else { setI(i + 1); if (i + 1 === 3) successFx('🎓 畢業證書', { color: FX.goal, big: true }); }
  };
  useEffect(() => {
    const k = (e: KeyboardEvent): void => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); next(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  const confetti = useMemo(() => Array.from({ length: 46 }, (_, k) => ({ left: Math.random() * 100, delay: Math.random() * 3, dur: 2.5 + Math.random() * 2.5, color: ['#ffd54f', '#ef5350', '#42a5f5', '#66bb6a', '#ab47bc', '#fff'][k % 6] })), []);
  const score = p.flags.quizScore ?? 0;
  return (
    <div className="diploma-scene interactive" onClick={next}>
      <div className="diploma-curtain" />
      <div className="diploma-curtain r" />
      {/* The same flat portraits as the 聯誼 scene: 郭教授 (her 3D look, glasses) and 雲寶寶 (使用者：人物角色取代 emoji). */}
      <div className="diploma-prof"><Portrait look={PROF_LOOK} long glasses mood={i >= 1 ? 'happy' : 'idle'} /></div>
      <div className="diploma-me"><Portrait me mood={certOn ? 'happy' : 'idle'} /></div>
      <div className={`diploma-cert${certOn ? ' on' : ''}`}>
        <h2>畢業證書</h2>
        <p>國立雲林科技大學</p>
        <p>茲證明 <b>{name || '雲寶寶'}</b> 同學<br />修畢「大學新生第一週」全部課程<br />小考 {score} 分，成績及格，准予畢業。</p>
        <p style={{ fontSize: 13 }}>{COURSE}　授課教師 {PROFESSOR}</p>
        <span className="seal">雲科<br />認證</span>
      </div>
      {certOn && confetti.map((c, k) => <i key={k} className="diploma-confetti" style={{ left: `${c.left}%`, background: c.color, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s` }} />)}
      <div className="diploma-box">
        {lines[i]!.who && <b>{lines[i]!.who}</b>}
        <span>{lines[i]!.text}</span>
        <button className="btn primary" onClick={(e) => { e.stopPropagation(); next(); }}>{last ? '開始自由探索 ▸' : i === 3 ? '接過證書 ▸' : '繼續 ▸'}</button>
      </div>
    </div>
  );
}

function Summary(): ReactNode {
  const p = useStory((s) => s.progress);
  const coins = useGame((s) => s.coins);
  const got = ACHIEVEMENTS.filter((a) => p.achievements[a.id]).length;
  const f = p.flags;
  const remark = (f.badRecord ?? 0) > 0 ? '有幾次小小的「不良紀錄」，下週要乖一點喔。'
    : (f.absent ?? 0) > 0 ? '偶爾缺課，下週記得準時。' : '模範新生！老師對你印象很好。';
  return (
    <>
      <div className="speaker"><Icon name="grad" /> 第一週回顧</div>
      <div className="summary-grid">
        <span>點名</span><b>{p.rollcalls.ok}/{p.rollcalls.total}</b>
        <span>翹課</span><b>{f.skipped ?? 0} 次</b>
        <span>小考</span><b>{f.quizScore !== undefined ? `${f.caught ? 0 : f.quizScore} 分` : '—'}</b>
        <span>路跑</span><b>{f.runTime ? `${Math.floor(f.runTime / 60)} 分 ${f.runTime % 60} 秒` : '未完賽'}</b>
        <span>成就</span><b>{got}/{ACHIEVEMENTS.length}</b>
        <span>零用錢</span><b>NT$ {coins}</b>
      </div>
      <p className="story-text">{remark}</p>
      <button className="btn primary" onClick={() => storyEvents.finishScene({ kind: 'summary' })}>開始自由探索</button>
    </>
  );
}

/** Admin (管理員模式): story switches, jump, complete, reset, achievements. */
export function StoryAdmin({ onJump, onComplete, onReset }: { onJump: (day: number, step: number) => void; onComplete: () => void; onReset: () => void }): ReactNode {
  const p = useStory((s) => s.progress);
  const [day, setDay] = useState(Math.min(p.day, DAYS.length));
  const [step, setStep] = useState(0);
  const steps = DAYS[day - 1]?.steps ?? [];
  return (
    <div className="story-admin">
      <div className="setting">
        <span>跳到</span>
        <span className="admin-row">
          <select value={day} onChange={(e) => { setDay(Number(e.currentTarget.value)); setStep(0); }}>
            {DAYS.map((_, i) => <option key={i} value={i + 1}>Day {i + 1}</option>)}
          </select>
          <select value={step} onChange={(e) => setStep(Number(e.currentTarget.value))}>
            {steps.map((s, i) => <option key={s.id} value={i}>{s.id} {s.text.slice(0, 10)}</option>)}
          </select>
          <button className="btn small" onClick={() => onJump(day, step)}>跳</button>
        </span>
        <span />
      </div>
      <div className="admin-row">
        <span className="admin-label">時間</span>
        {[['清晨', 6 * 60], ['中午', 12 * 60], ['黃昏', 17 * 60 + 50], ['晚上', 20 * 60], ['深夜', 23 * 60 + 30]].map(([l, m]) => (
          <button key={l} className="btn small" onClick={() => dispatch({ type: 'setClock', minuteOfDay: m as number })}>{l}</button>
        ))}
      </div>
      <div className="admin-row">
        <button className="btn small" onClick={onComplete}>完成目前步驟</button>
        <button className="btn small" onClick={onReset}>重設劇情</button>
      </div>
      <div className="admin-ach">
        {ACHIEVEMENTS.map((a) => (
          <button key={a.id} className={`chip${p.achievements[a.id] ? ' on' : ''}`} title="點一下解鎖 / 重設"
            onClick={() => storyActions.update((q) => {
              const achievements = { ...q.achievements };
              const off = !!achievements[a.id];
              if (off) delete achievements[a.id]; else achievements[a.id] = Date.now();
              return { ...q, achievements, flags: off ? { ...q.flags, strong: false } : q.flags }; // the 稱號 goes with them
            })}>
            <Rich t={a.icon} /> {a.title}
          </button>
        ))}
      </div>
    </div>
  );
}

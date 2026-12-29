import { useEffect, useState, type ReactNode } from 'react';
import { wornOn } from '../character/outfit';
import { storyActions, storyStore, useStory } from '../state/story';
import { useGame } from '../state/store';
import { storyEvents } from '../story/storyRuntime';
import { ROUNDS, TRAITS, useWind, type TraitId } from '../story/windGame';
import { useApi } from './api';
import { FX, successFx } from './fx';
import { Icon, type IconName } from './icons';
import { audio, useKeys } from './storyGames';
import { useVoice } from './story';
import { TOUCH } from './touch';
import './exam3d.css';
import './wind.css';

/**
 * 聯誼大風吹 on screen (the game itself: story/windGame.ts): the rules on the blackboard with your own
 * name card, the HUD while you play (who shouts what, what you match, who was caught how often), your
 * turn to call as the 鬼, and the small punishment at the end (sing, or 猜拳 your way out of it).
 */

const FACTS = TRAITS.filter((t) => 'fact' in t);
const shortOf = (id: TraitId): string => TRAITS.find((t) => t.id === id)!.short;
const SNEAKERS = ['sneakWhite', 'sneakRed', 'dadShoes', 'highTop'];

/** What can be seen on you: from the wardrobe, and the blue leaf on your head. */
function worn(): TraitId[] {
  const o = storyStore.getState().progress.outfit ?? {};
  const out: TraitId[] = ['blue'];
  const extras = wornOn(o, 'accessory').map((i) => i.style);
  if (extras.includes('sunglasses')) out.push('glasses');
  if (o.hat || extras.includes('woolHat')) out.push('hat');
  if (o.shoes && SNEAKERS.includes(o.shoes)) out.push('sneakers');
  return out;
}

export function WindIntro(): ReactNode {
  const api = useApi();
  const [facts, setFacts] = useState<TraitId[]>(['music']);
  const [seen] = useState(worn);
  const toggle = (id: TraitId): void => { api.click(); setFacts((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id])); };
  const start = (): void => { api.click(); storyEvents.finishScene({ kind: 'windIntro', traits: [...seen, ...facts] }); };
  useKeys((e) => { if (e.code === 'Enter') { e.preventDefault(); start(); } });
  return (
    <div className="wind-intro">
      <section className="ex-board">
        <header><h2>大風吹</h2><span>聯誼・{ROUNDS} 輪・10 張椅子 11 個人</span></header>
        <div className="ex-how">
          <div>
            <h3>怎麼玩</h3>
            <ul>
              <li><span className="ex-key">大風吹</span>說到你，就換椅子</li>
              <li><span className="ex-key">小風吹</span>沒說到你，才要換</li>
              <li><span className="ex-key">{TOUCH ? '搖桿' : <><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></>}</span><span>走到有<b className="wind-mark">黃色箭頭</b>的椅子就會坐下</span></li>
              <li><span className="ex-key">{TOUCH ? '搖桿拖遠' : <kbd>Shift</kbd>}</span>用跑的去搶</li>
            </ul>
          </div>
          <div className="ex-beware">
            <h3>這樣會當鬼</h3>
            <ul>
              <li><Icon name="faceShock" />沒搶到椅子</li>
              <li><Icon name="faceSad" />該換沒換，或不該換卻起身</li>
              <li><Icon name="ban" />坐回原本的位子不算</li>
            </ul>
            <p>當鬼最多次的人要接受小懲罰</p>
          </div>
        </div>
        <div className="wind-me">
          <h3>你的名牌<small>點選符合你的</small></h3>
          <div>
            {seen.map((id) => <span key={id} className="on fixed"><Icon name="check" />{shortOf(id)}</span>)}
            {FACTS.map((t) => <button key={t.id} className={facts.includes(t.id) ? 'on' : ''} aria-pressed={facts.includes(t.id)} onClick={() => toggle(t.id)}>{facts.includes(t.id) && <Icon name="check" />}{t.short}</button>)}
          </div>
        </div>
        <div className="wind-btns">
          <button className="wind-later" onClick={() => { api.click(); storyEvents.quitScene(); }}>先不玩</button>
          <button className="ex-start" onClick={start}>開始大風吹{!TOUCH && <kbd>Enter</kbd>}</button>
        </div>
        <div className="ex-tray" aria-hidden="true"><i /><i /><b /></div>
      </section>
    </div>
  );
}

/** A little tune of its own for whoever sings, a bit off key. */
const TUNE = [0, 4, 7, 7, 9, 7, 4, 0, 2, 4, 2, 0, 5, 9, 7, 12];
function sing(): () => void {
  const c = audio();
  if (!c) return () => undefined;
  const out = c.createGain();
  out.gain.value = 0.16;
  out.connect(c.destination);
  TUNE.forEach((n, i) => {
    const t = c.currentTime + 0.3 + i * 0.32, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle';
    o.frequency.value = 330 * 2 ** ((n + (Math.random() - 0.5) * 0.7) / 12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.31);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.33);
  });
  return () => { out.gain.value = 0; window.setTimeout(() => out.disconnect(), 50); };
}

/** Who has to change chairs, in words. */
const whoOf = (id: TraitId, small: boolean): string => `${small ? '不是' : ''}「${shortOf(id)}」的人`;
const TASK: Record<'grab' | 'stay' | 'safe', { icon: IconName; text: string }> = {
  grab: { icon: 'run', text: '你要換！快坐有箭頭的椅子' },
  stay: { icon: 'ban', text: '你不用動，坐好' },
  safe: { icon: 'check', text: '坐到了，安全！' },
};

/** While it is played: the shout, the condition, your name card and the count of 鬼 turns. */
export function WindHud(): ReactNode {
  const h = useWind((s) => s);
  const modal = useGame((s) => s.modal);
  const scene = useStory((s) => s.scene);
  const show = h.on && !scene;
  useVoice(show ? h.say?.who ?? null : null, h.say?.text ?? '', 0.9);
  useEffect(() => {
    document.body.classList.toggle('wind-mode', h.on);
    return () => document.body.classList.remove('wind-mode');
  }, [h.on]);
  // You ask 「吹什麼？」 along with the others, a hand up.
  const asking = show && h.phase === 'ask';
  useEffect(() => { if (!asking) return; storyActions.setHand(true); return () => storyActions.setHand(false); }, [asking]);
  const singing = show && h.phase === 'sing';
  useEffect(() => (singing ? sing() : undefined), [singing]);
  if (!show || modal !== 'none') return null;
  return (
    <div className="wind-hud">
      <div className="wind-card">
        <b>你的名牌</b>
        {h.traits.map((t) => <span key={t} className={h.trait === t ? 'hit' : ''}>{shortOf(t)}</span>)}
      </div>
      <div className="wind-tally">
        <b>第 {h.round} / {ROUNDS} 輪</b>
        <p>這輪的鬼：{h.oni}</p>
        {h.tally.length > 0 && <small>當鬼次數</small>}
        {h.tally.slice(0, 4).map((x) => <div key={x.name} className={x.me ? 'me' : ''}><span>{x.name}</span><i>{x.n}</i></div>)}
      </div>
      {h.say && (
        <div className={`wind-say${h.small ? ' small' : ''}${h.phase === 'go' ? ' go' : ''}`} key={h.say.n} role="status">
          <em>{h.say.who}</em>
          <strong>{h.say.text}</strong>
          {h.phase === 'go' && h.trait && <span>要換椅子的：{whoOf(h.trait, h.small)}</span>}
          {h.task && <b className={`wind-task ${h.task}`}><Icon name={TASK[h.task].icon} />{h.task === 'grab' && h.meOni ? '你是鬼！快搶有箭頭的椅子' : TASK[h.task].text}</b>}
        </div>
      )}
      {singing && <div className="wind-notes" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ left: `${10 + i * 10}%`, animationDelay: `${(i * 0.37) % 1.8}s` }}>♪</i>)}</div>}
    </div>
  );
}

/** You are the 鬼: 大 or 小風吹, and what to call. */
export function WindCall({ options }: { options: TraitId[] }): ReactNode {
  const api = useApi();
  const [small, setSmall] = useState(false);
  const pick = (i: number): void => { const id = options[i]; if (id) { api.click(); storyEvents.finishScene({ kind: 'windCall', id, small }); } };
  useKeys((e) => {
    const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
    if (i >= 0) pick(i);
  });
  return (
    <div className="wind-call">
      <div className="speaker">你是鬼！要吹什麼？</div>
      <div className="wind-kind" role="group" aria-label="大風吹或小風吹">
        <button aria-pressed={!small} onClick={() => { api.click(); setSmall(false); }}>大風吹<small>說到的人換椅子</small></button>
        <button aria-pressed={small} onClick={() => { api.click(); setSmall(true); }}>小風吹<small>沒說到的人換椅子</small></button>
      </div>
      <div className="wind-opts">
        {options.map((id, i) => <button key={id} className="btn" onClick={() => pick(i)}><kbd>{i + 1}</kbd><b>{whoOf(id, small)}</b></button>)}
      </div>
      <p className="rps-note">選好後，快去搶有黃色箭頭的椅子！</p>
    </div>
  );
}

const HANDS: { icon: IconName; name: string }[] = [{ icon: 'fist', name: '石頭' }, { icon: 'scissorsHand', name: '剪刀' }, { icon: 'palm', name: '布' }];

/** Who was the 鬼 most often: they sing. You may 猜拳 小安 to get out of it. */
export function WindEnd({ tally, loser }: { tally: { name: string; n: number; me: boolean }[]; loser: { name: string; me: boolean } }): ReactNode {
  const api = useApi();
  const [duel, setDuel] = useState<{ me: number; host: number } | 'pick' | null>(null);
  const [msg, setMsg] = useState('');
  const thrown = duel !== null && duel !== 'pick' ? duel : null;
  const won = thrown && (thrown.host - thrown.me + 3) % 3 === 1;
  const throwHand = (me: number): void => {
    if (duel !== 'pick') return;
    api.click();
    const host = Math.floor(Math.random() * 3);
    if (host === me) { setMsg(`都出${HANDS[me]!.name}，平手！再來一次`); return; }
    setDuel({ me, host });
    if ((host - me + 3) % 3 === 1) successFx('免罰！', { color: FX.goal });
  };
  useKeys((e) => { const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code); if (i >= 0) throwHand(i); });
  const done = (sings: boolean): void => { api.click(); storyEvents.finishScene({ kind: 'windEnd', sing: sings }); };
  const most = tally[0]?.n ?? 0;
  return (
    <div className="wind-end">
      <div className="speaker">大風吹結束！</div>
      <div className="wind-rank">{tally.slice(0, 5).map((x) => <div key={x.name} className={x.name === loser.name ? 'most' : ''}><b>{x.name}</b><span>當鬼 {x.n} 次</span></div>)}</div>
      {!loser.me ? (
        <>
          <p className="story-text">{loser.name}當鬼最多次（{most} 次），罰{loser.name}到中間唱一首歌！</p>
          <button className="btn primary" onClick={() => done(true)}>鼓掌！請{loser.name}唱歌</button>
        </>
      ) : duel === null ? (
        <>
          <p className="story-text">你當鬼最多次（{most} 次），要接受小懲罰！</p>
          <div className="rps-picks">
            <button className="btn primary" onClick={() => done(true)}>到中間唱歌</button>
            <button className="btn" onClick={() => { api.click(); setDuel('pick'); }}>和小安猜拳，贏了免罰</button>
          </div>
        </>
      ) : duel === 'pick' ? (
        <>
          <p className="story-text rps-msg">{msg || '剪刀、石頭——'}</p>
          <div className="rps-picks">{HANDS.map((x, i) => <button key={x.name} className="btn rps-pick" onClick={() => throwHand(i)}><span><Icon name={x.icon} /></span>{x.name}<kbd>{i + 1}</kbd></button>)}</div>
        </>
      ) : (
        <>
          <p className="story-text rps-msg">你出{HANDS[thrown!.me]!.name}，小安出{HANDS[thrown!.host]!.name}。{won ? '你贏了，免罰！' : '你輸了，乖乖唱歌吧！'}</p>
          <button className="btn primary" onClick={() => done(!won)}>{won ? '太好了' : '到中間唱歌'}</button>
        </>
      )}
    </div>
  );
}

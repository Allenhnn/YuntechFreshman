import { TapHint, TOUCH, TouchMenu, useTutTask } from './touch';
import { type ReactNode } from 'react';
import { ItemIcon } from './itemIcon';
import { useStory } from '../state/story';
import { STRONG_TITLE } from '../story/storyData';
import { HOTBAR_SIZE, ITEMS, type ItemId } from '../state/items';
import { storyEvents } from '../story/storyRuntime';
import { useGame } from '../state/store';
import { ChatLog } from './chat';
import { useApi } from './api';
import { FullMap, Minimap } from './minimap';
import { Icon, Rich } from './icons';
import { useTopTimer } from './topTimer';
import { touchText } from './touchText';

/** The 稱號 you hold, beside the money. */
function TitleTag(): ReactNode {
  const strong = useStory((s) => !!s.progress.flags.strong);
  return strong ? <div className="title-tag" title="達成所有成就的稱號"><Icon name="fist" /> {STRONG_TITLE}</div> : null;
}

function Coins(): ReactNode {
  const coins = useGame((s) => s.coins);
  return (
    <div className="coins" aria-label={`新台幣 ${coins} 元`}>
      <span className="coin-icon" style={{ backgroundImage: `url(${import.meta.env.BASE_URL}textures/coin/reverse.png)` }} />
      {/* key change restarts the bump animation on every pickup */}
      <span key={coins} className={coins > 0 ? 'bump' : ''}>NT$ {coins.toLocaleString('zh-TW')}</span>
    </div>
  );
}

/** Under the minimap, like a campus road sign: the building and storey, or the dorm block, you are at (使用者 2026-12-24 選的 D). */
function PlaceSign(): ReactNode {
  const { name, detail } = useGame((s) => s.place);
  return (
    <div className="place-sign" role="status" aria-label={`目前位置：${name} ${detail}`}>
      <div><span>{name}</span>{detail && <span>{detail}</span>}</div>
    </div>
  );
}

/** The phone button on a computer: a little phone showing the game's time, or that a message is waiting (使用者 2026-12-24). */
function MiniPhone(): ReactNode {
  const minutes = useGame((s) => s.gameMinutes) % 1440;
  const unread = useStory((s) => Object.values(s.phone.unread).reduce((a, b) => a + b, 0));
  const two = (n: number): string => String(Math.floor(n)).padStart(2, '0');
  return (
    <>
      <span className={`mp-screen${unread ? ' new' : ''}`}>{unread ? <>新<br />訊息</> : `${two(minutes / 60)}:${two(minutes % 60)}`}</span>
      {unread > 0 && <em>{unread > 9 ? '9+' : unread}</em>}
      <kbd>P</kbd>
    </>
  );
}

/**
 * 路跑: the hotbar gives way to two item slots (top left of the bottom bar) and your place in the
 * field, big, at the bottom right. 1 / 2 or left click (slot 1) uses an item.
 */
function StoryRaceHud({ race }: { race: { place: number; field: number; slots: ItemId[]; lap: string } }): ReactNode {
  const suffix = race.place === 1 ? 'st' : race.place === 2 ? 'nd' : race.place === 3 ? 'rd' : 'th';
  return (
    <>
      <div className="rc-slots">
        {[0, 1].map((i) => {
          const id = race.slots[i];
          return (
            <button key={i} className={`rc-slot${i === 0 ? ' first' : ''}${id ? ' full' : ''}`} onClick={() => storyEvents.raceSlot(i)} title={id ? ITEMS[id].name : '空'}>
              <span className="rc-key">{i + 1}</span>
              {id ? <ItemIcon id={id} /> : <span className="rc-empty">?</span>}
              {id && <small>{ITEMS[id].name}</small>}
            </button>
          );
        })}
      </div>
      <div className={`rc-place p${Math.min(race.place, 4)}`}>
        <b>{race.place}</b><sup>{suffix}</sup>
        <small>/ {race.field}　{race.lap}</small>
      </div>
    </>
  );
}

function Hotbar(): ReactNode {
  const api = useApi();
  const race = useStory((s) => s.live.race);
  if (race) return <StoryRaceHud race={race} />;
  return <InventoryBar api={api} />;
}

function InventoryBar({ api }: { api: ReturnType<typeof useApi> }): ReactNode {
  const slots = useGame((s) => s.inventory);
  const selected = useGame((s) => s.hotbarIndex);
  const held = slots[selected];
  return (
    <>
      <div className="hotbar interactive">
        {slots.slice(0, HOTBAR_SIZE).map((stack, i) => (
          <button
            key={i}
            className={`slot${i === selected ? ' selected' : ''}`}
            title={stack ? ITEMS[stack.id].name : '空'}
            onClick={() => api.selectHotbar(i)}
          >
            {stack ? <ItemIcon id={stack.id} /> : <i className="empty" />}
            <span className="num">{i + 1}</span>
            {stack && stack.count > 1 && <span className="count">{stack.count}</span>}
          </button>
        ))}
      </div>
      {/* For two seconds after the item in hand changes (a new key restarts the animation). */}
      {held && <div className="hotbar-name" key={`${selected}:${held.id}`}>{ITEMS[held.id].name}</div>}
    </>
  );
}

function RaceHud(): ReactNode {
  const api = useApi();
  const race = useGame((s) => s.race);
  const best = useGame((s) => s.raceBest);
  // The clock: a stopwatch at the top centre (how long this lap is taking), the bar the gates passed.
  useTopTimer(race && race.phase !== 'countdown' ? { label: '操場計時賽', left: race.time, total: 0, up: true, progress: race.gates ? race.gate / race.gates : 0, where: race.rival ? `阿凱 ${race.rival.toFixed(1)} 秒` : '跑完一圈' } : null);
  if (!race) return null;
  const leave = <button className="race-leave interactive" onClick={api.leaveRace}><Icon name="close" /> 離開計時賽 <kbd>Q</kbd></button>;
  if (race.phase === 'countdown') {
    return (
      <>
        <div className="race-hud">準備起跑{leave}</div>
        <div className="race-countdown" key={race.countdown}>{race.countdown}</div>
      </>
    );
  }
  return (
    <div className="race-hud">
      <span>檢查點 {race.gate}/{race.gates}</span>
      <span>{race.testing ? '不計成績' : `最佳 ${best === null ? '—' : best.toFixed(2)}`}</span>
      {leave}
    </div>
  );
}

function TesterBadge(): ReactNode {
  const t = useGame((s) => s.tester);
  if (!t.enabled) return null;
  const flag = (on: boolean): ReactNode => <span className={on ? 'on' : ''}>{on ? '開' : '關'}</span>;
  return (
    <div className="tester-badge">
      <b><Icon name="flask" /> 測試員模式</b>　<kbd>F</kbd> 飛行 {flag(t.fly)}　<kbd>N</kbd> 穿牆 {flag(t.noclip)}　<kbd>+</kbd>/<kbd>-</kbd> 速度 <span className={t.speed > 1 ? 'on' : ''}>×{t.speed}</span>
      {t.fly && <>　<kbd>Space</kbd> 上升 <kbd>C</kbd> 下降</>}　<kbd>/tester</kbd> 關閉
    </div>
  );
}

function SportPanel(): ReactNode {
  const api = useApi();
  const s = useGame((st) => st.sport);
  if (!s) return null;
  return (
    <>
    {s.fp && <div className="crosshair"><i /><b /></div>}
    <div className={`sport-hud${s.fp ? ' big' : ''}`}>
      <div className="sport-head"><b><Rich t={s.title} /></b><span className="sport-score">{s.score}</span><button className="race-leave interactive" onClick={api.leaveSport}><Icon name="close" /> 離開 <kbd>Q</kbd></button></div>
      {s.vs && <div className="sport-vs"><span>你 <b>{s.vs.you}</b></span><i>VS</i><span><b>{s.vs.them}</b> {s.vs.name}</span></div>}
      <div className="sport-info">{s.info}　最佳 {s.best}</div>
      {s.charge !== null && (
        <div className="sport-meter">
          {s.sweet && <div className="sweet" style={{ left: `${s.sweet[0] * 100}%`, width: `${(s.sweet[1] - s.sweet[0]) * 100}%` }} />}
          <div className="fill" style={{ width: `${s.charge * 100}%` }} />
        </div>
      )}
      {s.message && <div className="sport-msg" key={s.message}><Rich t={touchText(s.message)} /></div>}
      <div className="sport-hint"><Rich t={touchText(s.hint)} /></div>
    </div>
    </>
  );
}

export function Hud(): ReactNode {
  const api = useApi();
  const mapMode = useGame((s) => s.mapMode);
  const modal = useGame((s) => s.modal);
  const needsRelock = useGame((s) => s.needsRelock);
  const strong = useStory((s) => !!s.progress.flags.strong);
  const task = useTutTask();
  return (
    <div className="hud">
      <Coins />
      <TitleTag />
      <TesterBadge />
      <SportPanel />
      <RaceHud />
      {mapMode === 'mini' && <Minimap />}
      {mapMode === 'mini' && <PlaceSign />}
      <Hotbar />
      <button className={`phone-btn interactive${modal === 'phone' ? ' open' : ''}`} aria-label="手機" onClick={() => api.toggleModal('phone')}>
        {TOUCH ? <Icon name="phone" size={30} /> : <MiniPhone />}
        {modal === 'phone' && task === 'close' && <TapHint text="關閉" side="top" />}
        {modal === 'none' && (task === 'phone' || task === 'bag') && <TapHint text={task === 'phone' ? '點開手機' : '背包在手機裡'} side="left" />}
      </button>
      {TOUCH ? <TouchMenu strong={strong} /> : (
        <div className="key-hints">
          <span><kbd>Tab</kbd>背包</span>
          <span><kbd>P</kbd>手機</span>
          <span><kbd>M</kbd>地圖</span>
          <span><kbd>J</kbd>任務</span>
          <span><kbd>Enter</kbd>對話</span>
          {strong && <span><kbd>F</kbd>出拳</span>}
        </div>
      )}
      <ChatLog />
      {mapMode === 'full' && <FullMap />}
      {needsRelock && modal === 'none' && <div className="relock">按任意遊戲鍵或點一下畫面，繼續控制視角</div>}
    </div>
  );
}

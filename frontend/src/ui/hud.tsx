import { TOUCH } from './touch';
import { useEffect, type ReactNode } from 'react';
import { ItemIcon } from './itemIcon';
import { useStory } from '../state/story';
import { STRONG_TITLE } from '../story/storyData';
import { HOTBAR_SIZE, ITEMS, type ItemId } from '../state/items';
import { storyEvents } from '../story/storyRuntime';
import { actions, useGame } from '../state/store';
import { ChatLog } from './chat';
import { useApi } from './api';
import { FullMap, Minimap } from './minimap';
import { PhoneNotice } from './phone';
import { Icon, Rich } from './icons';
import { useTopTimer } from './topTimer';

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

function Toast(): ReactNode {
  const toast = useGame((s) => s.toast);
  // The story countdown sits at the top centre too: messages go just below it.
  const countdown = useStory((s) => !!s.live.countdown);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => actions.clearToast(toast.id), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);
  return toast ? <div key={toast.id} className={`toast${countdown ? ' below-cd' : ''}`}><Rich t={toast.text} /></div> : null;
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

/** Area title in the middle of the screen: fades in, holds, fades out (CSS), then clears. */
function AreaBannerView(): ReactNode {
  const banner = useGame((s) => s.areaBanner);
  useEffect(() => {
    if (!banner) return;
    const t = window.setTimeout(() => actions.clearArea(banner.id), 3000);
    return () => window.clearTimeout(t);
  }, [banner]);
  if (!banner) return null;
  return (
    <div className="area-banner" key={banner.id}>
      <div className="area-title">{banner.title}</div>
      <div className="area-rule" />
      {banner.subtitle && <div className="area-sub">{banner.subtitle}</div>}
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
      {s.message && <div className="sport-msg" key={s.message}><Rich t={s.message} /></div>}
      <div className="sport-hint">{s.hint}</div>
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
  return (
    <div className="hud">
      <Coins />
      <TitleTag />
      <TesterBadge />
      <SportPanel />
      <RaceHud />
      <AreaBannerView />
      <PhoneNotice />
      {mapMode === 'mini' && <Minimap />}
      {mapMode === 'mini' && <div className="osm-credit">© OpenStreetMap contributors</div>}
      <Hotbar />
      <button className="phone-btn interactive" aria-label="手機" onClick={() => api.toggleModal('phone')}>
        <Icon name="phone" size={30} /><kbd>P</kbd>
      </button>
      {TOUCH ? (
        <div className="key-hints touch interactive">
          <button type="button" onClick={() => api.toggleModal('inventory')}><Icon name="bag" size={18} />背包</button>
          <button type="button" onClick={api.toggleMap}><Icon name="map" size={18} />地圖</button>
          <button type="button" onClick={() => api.toggleModal('quests')}><Icon name="clipboard" size={18} />任務</button>
          <button type="button" onClick={() => api.openModal('chat')}><Icon name="message" size={18} />對話</button>
        </div>
      ) : (
        <div className="key-hints">
          <span><kbd>Tab</kbd>背包</span>
          <span><kbd>P</kbd>手機</span>
          <span><kbd>M</kbd>地圖</span>
          <span><kbd>J</kbd>任務</span>
          <span><kbd>Enter</kbd>對話</span>
          {strong && <span><kbd>F</kbd>出拳</span>}
        </div>
      )}
      {TOUCH && <button type="button" className="touch-pause interactive" aria-label="暫停" onClick={api.pause}><Icon name="gear" size={20} /></button>}
      <ChatLog />
      {mapMode === 'full' && <FullMap />}
      {needsRelock && modal === 'none' && <div className="relock">按任意遊戲鍵或點一下畫面，繼續控制視角</div>}
      <Toast />
    </div>
  );
}

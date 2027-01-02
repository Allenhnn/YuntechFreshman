import { BulletinBoard } from './bulletinBoard';
import { useEffect, useState, type ReactNode } from 'react';
import { SETTINGS_LIMITS, type Settings } from '../state/settings';
import { TESTER_AVAILABLE, useGame, actions } from '../state/store';
import { useApi } from './api';
import { TOUCH, TouchPreview } from './touch';
import { auth, useAuth } from '../state/auth';
import { storyActions, useStory } from '../state/story';
import { dispatch } from '../state/commands';
import { StoryAdmin } from './story';
import { Icon, Rich } from './icons';
import { NAME_MAX, nameStore, randomName, setPlayerName } from '../state/playerName';
import { setDepartment } from '../state/department';
import { DeptScreen } from './deptPick';
import { ReportPanel } from './report';
import { CAN_INSTALL, InstallGuide, offerOnEntry } from './installGuide';
import { IdLobby } from './idCard';
import './menuCard.css';
import './lobby.css';

export function Brand(): ReactNode {
  return (
    <>
      <div className="leaf-row" aria-hidden>
        <i style={{ background: '#2e9e3e', transform: 'rotate(-20deg)' }} />
        <i style={{ background: '#2c6fd6', height: 30 }} />
        <i style={{ background: '#f2c230', transform: 'rotate(20deg)' }} />
      </div>
      <h1 className="title">
        雲寶寶上學趣
        <small>YUNBAOBAO GOES TO SCHOOL</small>
      </h1>
    </>
  );
}

/** 使用者 2026-12-22：一開始載入要告訴玩家會比較久. The first one shows at once, the rest take turns. */
const LOADING_NOTES: readonly string[] = [
  '第一次開啟需要初始化，會比較久，請稍等一下',
  '正在蓋校舍、種樹、鋪馬路…',
  '載入時畫面可能會停頓一下，不用重新整理',
  '載入完成後，走動就會比較順',
];

export function LoadingScreen(): ReactNode {
  const progress = useGame((s) => s.loadProgress);
  const [note, setNote] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setNote((n) => n + 1), 4500);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="screen">
      <div className="card loading-card">
        <Brand />
        <div className="progress" role="progressbar" aria-valuenow={Math.round(progress * 100)}>
          <div style={{ width: `${Math.max(4, progress * 100)}%` }} />
        </div>
        <p className="footer">{progress < 1 ? `正在載入校園… ${Math.round(progress * 100)}%` : '正在連線到伺服器…'}</p>
        <p className="loading-note" key={note} role="status">{progress < 1 ? LOADING_NOTES[note % LOADING_NOTES.length] : '伺服器剛醒來時會慢一點，請再等一下'}</p>
        {TOUCH && <p className="loading-turn"><Icon name="phone" /> 請把手機轉成橫向，才能進行遊戲</p>}
      </div>
    </div>
  );
}

/** 取名字: what the player is called in the story (roll call, student card), with a dice for a name. */
function NameScreen({ initial, onDone, onBack }: { initial: string; onDone: (name: string) => void; onBack: () => void }): ReactNode {
  const api = useApi();
  const [name, setName] = useState(initial);
  const [spin, setSpin] = useState(0);
  const ok = name.trim().length > 0;
  const roll = (): void => {
    api.click();
    setName((n) => randomName(n));
    setSpin((k) => k + 1);
  };
  return (
    <div className="screen">
      <form
        className="card name-card"
        onSubmit={(e) => { e.preventDefault(); if (ok) onDone(name.trim()); }}
      >
        <Brand />
        <h2>你叫什麼名字？</h2>
        <p className="name-sub">在雲寶寶上學趣裡，教授點名、學生證上都會用這個名字。</p>
        <div className="name-row">
          <input
            autoFocus={!TOUCH} // phones: the keyboard comes up when the field is tapped, not over the whole card
            enterKeyHint="done"
            value={name}
            maxLength={NAME_MAX}
            placeholder="輸入名字"
            onChange={(e) => setName(e.currentTarget.value)}
          />
          <button type="button" className="btn dice" title="隨機產生一個名字" onClick={roll}>
            <span key={spin} className="dice-face"><Icon name="dice" /></span>
          </button>
        </div>
        <p className="name-note"><Icon name="lock" /> 名字只存在這台裝置，不會上傳或外流。骰子會挑台灣最常撞名的名字。</p>
        <div className="name-btns">
          <button type="submit" className="btn primary" disabled={!ok}>下一步，選系所</button>
          <button type="button" className="btn back" onClick={onBack}>返回</button>
        </div>
      </form>
    </div>
  );
}

/** Shared by the main menu and the pause menu: root buttons, controls, settings. */
export function MenuScreen({ paused }: { paused: boolean }): ReactNode {
  const api = useApi();
  const panel = useGame((s) => s.menuPanel);
  const hint = useGame((s) => s.menuHint);
  const hasSave = useGame((s) => s.hasSave);
  const [confirmingNew, setConfirmingNew] = useState(false);
  /** Asking for the player's name before a new game (or a save that has none yet). */
  const [naming, setNaming] = useState<null | 'new' | 'continue'>(null);
  /** The name just given, while the 系所 is being chosen. */
  const [named, setNamed] = useState<string | null>(null);
  /** What was typed, kept when you come back from the 系所. */
  const [draft, setDraft] = useState<string | null>(null);
  const [guide, setGuide] = useState(false); // 加到主畫面
  /** Pressed 開始上學 / 繼續上學: what to go on with once the guide is closed. */
  const [entering, setEntering] = useState<null | (() => void)>(null);
  const enter = (go: () => void): void => {
    if (offerOnEntry()) { api.click(); setEntering(() => go); } else go();
  };
  const account = useAuth((s) => s.status);
  const startNew = (): void => { api.click(); setConfirmingNew(false); setNaming('new'); };
  const continueSave = (): void => {
    if (nameStore.getState().name) api.continueGame();
    else { api.click(); setNaming('continue'); }
  };
  const open = (p: 'root' | 'controls' | 'settings' | 'report'): void => {
    api.click();
    actions.setMenuPanel(p);
  };

  if (panel === 'controls') {
    return (
      <div className="screen">
        <div className="card wide menu-card">
          <h2>操作介紹</h2>
          <div className="menu-card-scroll"><ControlsTable /></div>
          <div className="controls-btns">
            <button className="btn back" onClick={() => open('root')}>返回</button>
            {CAN_INSTALL && <button className="btn back" onClick={() => { api.click(); setGuide(true); }}>加到主畫面的方法</button>}
          </div>
        </div>
        {guide && <InstallGuide onClose={() => setGuide(false)} />}
      </div>
    );
  }
  if (panel === 'settings') {
    return (
      <div className="screen">
        <div className="card wide menu-card">
          <h2>設定</h2>
          <div className="menu-card-scroll"><SettingsPanel /></div>
          <button className="btn back" onClick={() => open('root')}>返回</button>
        </div>
      </div>
    );
  }
  if (panel === 'report') return <ReportPanel onBack={() => open('root')} />;
  if (!paused && naming && named === null) {
    return (
      <NameScreen
        initial={draft ?? nameStore.getState().name}
        onBack={() => { api.click(); setNaming(null); setDraft(null); }}
        onDone={(name) => { api.click(); setDraft(name); setNamed(name); }}
      />
    );
  }
  if (!paused && naming && named !== null) {
    return (
      <DeptScreen
        name={named}
        onBack={() => { api.click(); setNamed(null); }}
        onDone={(department) => {
          setPlayerName(named);
          setDepartment(department);
          setNaming(null);
          setNamed(null);
          setDraft(null);
          if (naming === 'new') api.startGame();
          else api.continueGame();
        }}
      />
    );
  }
  if (!paused && TOUCH) {
    return (
      <>
        <IdLobby hasSave={hasSave} hint={hint} onContinue={() => enter(continueSave)} onNew={() => enter(startNew)}
          onControls={() => open('controls')} onSettings={() => open('settings')} onInstall={() => { api.click(); setGuide(true); }} />
        {guide && <InstallGuide onClose={() => setGuide(false)} />}
        {entering && <InstallGuide entering onClose={() => { setEntering(null); entering(); }} />}
      </>
    );
  }
  if (!paused) {
    return (
      <div className="title-screen">
        <aside className="title-side">
          <Brand />
          <p className="tagline">走進校園，開始你的大學第一天</p>
          <nav className="title-menu">
            {confirmingNew ? (
              <div className="confirm-box">
                <p>確定要開始新遊戲嗎？目前的進度會被清除，無法復原。</p>
                <div>
                  <button className="btn primary" onClick={startNew}>清除進度並開始</button>
                  <button className="btn" onClick={() => setConfirmingNew(false)}>取消</button>
                </div>
              </div>
            ) : (
              <>
                {hasSave
                  ? <MenuItem primary icon="▶" label="繼續遊戲" sub="回到上次離開的地方" onClick={continueSave} />
                  : <MenuItem primary icon="▶" label="開始遊戲" sub="從宿舍區的道路出發" onClick={startNew} />}
                {hasSave && <MenuItem icon="✦" label="新遊戲" sub="清除進度重新開始" onClick={() => { api.click(); setConfirmingNew(true); }} />}
                <MenuItem icon="⌨" label="操作介紹" sub="移動、互動與快捷鍵" onClick={() => open('controls')} />
                <MenuItem icon="⚙" label="設定" sub="畫質、音量、滑鼠" onClick={() => open('settings')} />
              </>
            )}
          </nav>
          <p className="hint">{hint}</p>
          <p className="start-point"><Rich t={hasSave ? (account === 'signedIn' ? '☁️ 進度已同步到帳號' : '💾 進度已儲存在這個瀏覽器') : '📍 起點：宿舍區道路'} /></p>
        </aside>
        <div className="title-tools"><BulletinBoard tap={api.click} /><PlayerCard /></div>
        <p className="title-credit">核心原型 v0.7 · 國立雲林科技大學校園 · 地圖資料 © OpenStreetMap contributors · <a href="/about.html" target="_blank" rel="noopener">遊戲介紹</a></p>
      </div>
    );
  }
  return (
    <div className="screen">
      <div className="card">
        <h1 className="title">已暫停</h1>
        <div className="menu-buttons">
          <button className="btn primary" onClick={api.resume}>繼續遊戲</button>
          <button className="btn" onClick={() => { dispatch({ type: 'checkpoint' }); api.resume(); }} title="卡住了？回到最近一次劇情進度或傳送的位置">回到上一個紀錄點</button>
          <button className="btn" onClick={() => open('controls')}>操作介紹</button>
          <button className="btn" onClick={() => open('report')}>問題回報</button>
          <button className="btn" onClick={() => open('settings')}>設定</button>
          <button className="btn" onClick={api.quitToMenu}>儲存並回主選單</button>
        </div>
        <p className="hint">{hint}</p>
      </div>
    </div>
  );
}

function MenuItem({ icon, label, sub, primary, onClick }: { icon: string; label: string; sub: string; primary?: boolean; onClick: () => void }): ReactNode {
  return (
    <button className={`menu-item${primary ? ' primary' : ''}`} onClick={onClick}>
      <i aria-hidden><Rich t={icon} /></i>
      <span>
        <b>{label}</b>
        <small>{sub}</small>
      </span>
      <em aria-hidden>›</em>
    </button>
  );
}

/** Top-right account card on the title screen: who is playing, guest upgrade, sign out. */
function PlayerCard(): ReactNode {
  const api = useApi();
  const { status, user } = useAuth((s) => s);
  const [confirmOut, setConfirmOut] = useState(false);
  if (status === 'offline') {
    return (
      <div className="player-card">
        <div className="avatar"><Icon name="cloud" size={28} /></div>
        <div className="who">
          <b>離線遊玩</b>
          <small>進度只存在這個瀏覽器</small>
        </div>
        <button className="btn small" onClick={() => { api.click(); auth.backToLogin(); }}>登入</button>
      </div>
    );
  }
  if (!user) return null;
  if (confirmOut) {
    return (
      <div className="player-card confirm">
        <p>訪客登出後就無法再登入這個帳號，進度也會留在這台電腦上。要先註冊保留進度嗎？</p>
        <div className="player-actions">
          <button className="btn small primary" onClick={() => { api.click(); setConfirmOut(false); auth.startUpgrade(); }}>註冊帳號</button>
          <button className="btn small" onClick={() => { api.click(); setConfirmOut(false); void auth.logout(); }}>仍要登出</button>
          <button className="btn small" onClick={() => setConfirmOut(false)}>取消</button>
        </div>
      </div>
    );
  }
  const initial = [...(user.display_name || user.username)][0] ?? '?';
  return (
    <div className="player-card">
      {user.avatar_url
        ? <img className="avatar" src={user.avatar_url} alt="" referrerPolicy="no-referrer" />
        : <div className="avatar">{initial}</div>}
      <div className="who">
        <b>{user.display_name}</b>
        <small>{user.is_guest ? '訪客帳號' : `@${user.username}`}</small>
      </div>
      <div className="player-actions">
        {user.is_guest && <button className="btn small primary" onClick={() => { api.click(); auth.startUpgrade(); }}>註冊帳號</button>}
        <button className="btn small" onClick={() => { api.click(); if (user.is_guest) setConfirmOut(true); else void auth.logout(); }}>登出</button>
      </div>
    </div>
  );
}

const CONTROLS: readonly [string, string][] = [
  ['W A S D', '移動（依相機方向）'],
  ['滑鼠', '旋轉視角'],
  ['Space', '跳躍（按越久跳越高）'],
  ['Shift', '衝刺'],
  ['Ctrl', '蹲下（按住；走得慢、比較不會被發現）'],
  ['Tab', '背包'],
  ['P', '手機'],
  ['M', '小地圖 / 全螢幕地圖'],
  ['1 – 5 / 滾輪', '選擇快捷欄'],
  ['F', '出拳（獲得稱號「強者」後）'],
  ['E', '互動（搭電梯、騎 / 下腳踏車）'],
  ['S（騎車、開車）', '煞車、倒車；倒車時按 A / D 轉向'],
  ['Enter', TESTER_AVAILABLE ? '對話框（輸入 /help 查看指令，/tester 切換管理員模式）' : '對話框（輸入 /help 查看指令）'],
  ['Esc', '暫停 / 關閉視窗'],
  ...(TESTER_AVAILABLE ? [['`', '測試員模式：F 飛行、N 穿牆、+/- 速度'] as [string, string]] : []),
];

const TOUCH_CONTROLS: readonly [string, string][] = [
  ['左下搖桿', '移動；拖遠一點，超過虛線圈就會跑步'],
  ['滑動畫面', '旋轉視角'],
  ['搖桿往下', '騎車、開車時煞車、倒車；往左下 / 右下轉向'],
  ['⤴ 跳', '跳躍（按越久跳越高）；運動小遊戲的蓄力、揮棒'],
  ['⤵ 蹲', '點一下開啟，再點一下關閉'],
  ['👆 互動', '搭電梯、騎 / 下腳踏車等；亮黃色時可以按，也可以點畫面上的提示'],
  ['✋ 使用', '使用快捷欄選到的物品；空手時是出拳'],
  ['快捷欄', '點一下選擇物品'],
  ['點攤位', '開始社團博覽會的小遊戲'],
  ['📱 手機', '背包、地圖、任務、暫停都在手機裡；主線任務會自動導航'],
  ['地圖', '拖曳移動、兩指縮放、點建築導航'],
];

export function ControlsTable(): ReactNode {
  return (
    <div className="controls">
      {(TOUCH ? TOUCH_CONTROLS : CONTROLS).map(([k, v]) => (
        <ControlRow key={k} keys={k} label={v} />
      ))}
    </div>
  );
}

function ControlRow({ keys, label }: { keys: string; label: string }): ReactNode {
  return (
    <>
      <kbd><Rich t={keys} /></kbd>
      <span>{label}</span>
    </>
  );
}

export function SettingsPanel(): ReactNode {
  const api = useApi();
  const s = useGame((st) => st.settings);
  const tester = useGame((st) => st.tester);
  const ambient = useGame((st) => st.ambient);
  const lookMode = useGame((st) => st.lookMode);
  const storyOn = useStory((st) => st.enabled);
  const achievementsOn = useStory((st) => st.achievementsOn);
  const update = (patch: Partial<Settings>): void => api.updateSettings(patch);
  const pct = (v: number): string => `${Math.round(v * 100)}%`;
  return (
    <div className="settings">
      <Slider label="畫面解析度" value={s.renderScale} {...SETTINGS_LIMITS.renderScale} format={pct} onChange={(v) => update({ renderScale: v })} />
      <div className="setting">
        <span>陰影品質</span>
        <div className="segmented">
          {(['off', 'low', 'high'] as const).map((q) => (
            <button key={q} className={s.shadows === q ? 'on' : ''} onClick={() => update({ shadows: q })}>
              {{ off: '關閉', low: '低', high: '高' }[q]}
            </button>
          ))}
        </div>
        <span />
      </div>
      <Slider label="主音量" value={s.masterVolume} min={0} max={1} step={0.05} format={pct} onChange={(v) => update({ masterVolume: v })} onCommit={api.click} />
      <Slider label="音效音量" value={s.sfxVolume} min={0} max={1} step={0.05} format={pct} onChange={(v) => update({ sfxVolume: v })} onCommit={api.click} />
      <Slider label="音樂音量" value={s.musicVolume} min={0} max={1} step={0.05} format={pct} onChange={(v) => update({ musicVolume: v })} onCommit={api.click} />
      <Slider label={TOUCH ? '視角靈敏度' : '滑鼠靈敏度'} value={s.mouseSensitivity} {...SETTINGS_LIMITS.mouseSensitivity} format={(v) => `${v.toFixed(1)}×`} onChange={(v) => update({ mouseSensitivity: v })} />
      {TOUCH && (
        <>
          <Slider label="按鈕大小" value={s.touchSize} {...SETTINGS_LIMITS.touchSize} format={pct} onChange={(v) => update({ touchSize: v })} />
          <Slider label="按鈕間距" value={s.touchGap} {...SETTINGS_LIMITS.touchGap} format={pct} onChange={(v) => update({ touchGap: v })} />
          <TouchPreview />
          <button type="button" className="btn small tb-reset" disabled={s.touchSize === 1 && s.touchGap === 1} onClick={() => { api.click(); update({ touchSize: 1, touchGap: 1 }); }}>按鈕恢復預設</button>
        </>
      )}
      <Toggle label="反轉 Y 軸" value={s.invertY} onChange={(v) => update({ invertY: v })} />
      <Toggle label="除錯資訊" value={s.showDebug} onChange={(v) => update({ showDebug: v })} />
      {TESTER_AVAILABLE && <Toggle label="管理員模式（開發版）" value={tester.enabled} onChange={(v) => actions.setTester({ enabled: v })} />}
      {TESTER_AVAILABLE && tester.enabled && (
        <div className="admin-group">
          <Toggle label="脫離滑鼠（游標自由、按住左鍵拖曳轉視角）" value={lookMode === 'drag'} onChange={(v) => { actions.setNeedsRelock(false); actions.setLookMode(v ? 'drag' : 'pointerLock'); }} />
          <Toggle label="校園行人、腳踏車" value={ambient.people} onChange={(v) => actions.setAmbient({ people: v })} />
          <Toggle label="道路機車、汽車" value={ambient.vehicles} onChange={(v) => actions.setAmbient({ vehicles: v })} />
          <Toggle label="劇情（主線、支線）" value={storyOn} onChange={(v) => storyActions.setConfig({ enabled: v })} />
          <Toggle label="成就" value={achievementsOn} onChange={(v) => storyActions.setConfig({ achievementsOn: v })} />
          <StoryAdmin
            onJump={(day, step) => { api.click(); dispatch({ type: 'storyAdmin', op: 'jump', day, step }); }}
            onComplete={() => { api.click(); dispatch({ type: 'storyAdmin', op: 'complete' }); }}
            onReset={() => { api.click(); dispatch({ type: 'storyAdmin', op: 'reset' }); }}
          />
        </div>
      )}
    </div>
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
  onCommit?: () => void;
}

function Slider({ label, value, min, max, step, format, onChange, onCommit }: SliderProps): ReactNode {
  return (
    <label className="setting">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
        onPointerUp={onCommit}
      />
      <span className="value">{format(value)}</span>
    </label>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }): ReactNode {
  return (
    <div className="setting toggle">
      <span>{label}</span>
      <span>
        <button className={`switch${value ? ' on' : ''}`} role="switch" aria-checked={value} aria-label={label} onClick={() => onChange(!value)} />
      </span>
      <span />
    </div>
  );
}

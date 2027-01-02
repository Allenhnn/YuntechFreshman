import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { actions, useGame } from '../state/store';
import { storyActions, useStory } from '../state/story';
import { ACHIEVEMENTS } from '../story/storyData';
import { useApi } from './api';
import { Icon, Rich } from './icons';
import { Face } from './story';
import { TOUCH } from './touch';
import { touchText } from './touchText';
import { uiScale } from './uiScale';

/**
 * Everything that pops up by itself, in one place (使用者 2026-12-22：室友訊息、成就、倒數同時出現很亂).
 * A short toast answers what you just did, so it always shows at once. The bigger ones take turns under it:
 * area name, then a friend's message, then achievements. They wait for the 3-2-1 and the confetti card, and
 * for a game window to close. The lane sits below whatever already holds the top centre (clock, quest card…).
 */
type Card = 'area' | 'note' | 'ach';
const CARD_MS: Readonly<Record<Card, number>> = { area: 3000, note: 5000, ach: 3500 };
const TOAST_MS = 2600;
const PARTY_MS = 3600;
/** A message that had to wait longer than this is left to the phone's unread badge. */
const NOTE_STALE_MS = 60_000;

/** The card on screen and when it came up; outside React, so a remount never shows it a second time. */
let started: { key: string; at: number } | null = null;
let noteSeen = 0;

const OBSTACLES = '.top-cd, .race-hud, .lecture-banner, .photo-spot, .tester-badge, .qt .mq, .coins, .title-tag, .minimap-wrap, .sport-hud, .tutorial';

/** Top (UI px) of the lane: under every HUD piece in the upper part of the screen that it would touch. */
function laneTop(lane: HTMLElement): number {
  const root = lane.parentElement!.getBoundingClientRect(), s = uiScale(), half = (lane.offsetWidth * s) / 2 + 8 * s;
  const mid = root.left + root.width / 2;
  let top = 16;
  for (const el of document.querySelectorAll<HTMLElement>(OBSTACLES)) {
    const r = el.getBoundingClientRect();
    if (!r.width || r.right < mid - half || r.left > mid + half || r.top - root.top > root.height * 0.4) continue;
    top = Math.max(top, (r.bottom - root.top) / s + 10);
  }
  return Math.round(Math.min(top, (root.height / s) * 0.5));
}

export function Notices({ hud }: { hud: boolean }): ReactNode {
  const api = useApi();
  const modal = useGame((s) => s.modal);
  const mapMode = useGame((s) => s.mapMode);
  const allToast = useGame((s) => s.toast);
  const area = useGame((s) => s.areaBanner);
  const bigCountdown = useGame((s) => !!s.countdown || s.race?.phase === 'countdown');
  const note = useStory((s) => s.phone.note);
  const ach = useStory((s) => s.unlockQueue[0]);
  const party = useStory((s) => s.celebration);
  const lane = useRef<HTMLDivElement>(null);
  const [turn, setTurn] = useState<string | null>(null);
  const [, redraw] = useState(0);

  const camera = modal === 'camera';
  const toast = hud && !camera ? allToast : null;
  const partyLeft = party ? party.at + PARTY_MS - Date.now() : 0;
  const open = hud && mapMode === 'mini' && (modal === 'none' || camera || (modal === 'chat' && !TOUCH));
  // 手機的新手教學一次只看一件事（使用者 2027-01-02：畫面雜亂）: the cards wait; an old message is left to the unread badge.
  const learning = useStory((s) => !!s.live.tutorial) && TOUCH;
  const free = open && !bigCountdown && partyLeft <= 0 && !learning;
  const ready: Record<Card, string | null> = {
    area: area && !camera ? `area${area.id}` : null,
    note: note && !camera && note.at > noteSeen && Date.now() - note.at < NOTE_STALE_MS ? `note${note.at}` : null,
    ach: ach ? `ach${ach}` : null,
  };
  // The card on screen keeps its turn until it is done; then the next one in order.
  const order = ['area', 'note', 'ach'] as const;
  const next = order.find((c) => ready[c] && ready[c] === turn) ?? order.find((c) => ready[c]) ?? null;
  const shown = free ? next : null;
  const key = shown && ready[shown];

  useEffect(() => { setTurn(key); }, [key]);

  useEffect(() => {
    if (partyLeft <= 0) return;
    const t = window.setTimeout(() => redraw((n) => n + 1), partyLeft + 20);
    return () => window.clearTimeout(t);
  }, [party]); // eslint-disable-line react-hooks/exhaustive-deps

  // Read on the phone: no banner for it any more.
  useEffect(() => { if (modal === 'phone' && note) noteSeen = Math.max(noteSeen, note.at); }, [modal, note]);

  useEffect(() => {
    if (!shown || !key) return;
    if (started?.key !== key) started = { key, at: Date.now() };
    const t = window.setTimeout(() => {
      if (shown === 'area') actions.clearArea(area!.id);
      else if (shown === 'ach') storyActions.popUnlock();
      else { noteSeen = Math.max(noteSeen, note!.at); redraw((n) => n + 1); }
    }, Math.max(0, started.at + CARD_MS[shown] - Date.now()));
    return () => window.clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => actions.clearToast(toast.id), TOAST_MS);
    return () => window.clearTimeout(t);
  }, [toast]);

  // The clock can come and go, and the quest card grow, while something is up: keep clear of them.
  const visible = !!toast || (!!shown && shown !== 'area');
  useLayoutEffect(() => {
    const el = lane.current;
    if (!visible || !el) return;
    const place = (): void => { el.style.top = `${laneTop(el)}px`; };
    place();
    const t = window.setInterval(place, 200);
    return () => window.clearInterval(t);
  }, [visible, key, toast]);

  const a = shown === 'ach' ? ACHIEVEMENTS.find((x) => x.id === ach) : null;
  return (
    <>
      {shown === 'area' && area && (
        <div className="area-banner" key={area.id}>
          <div className="area-title">{area.title}</div>
          <div className="area-rule" />
          {area.subtitle && <div className="area-sub">{area.subtitle}</div>}
        </div>
      )}
      {visible && (
        <div className={`notices${modal === 'none' || camera ? '' : ' under'}`} ref={lane}>
          {toast && <div key={toast.id} className="toast"><Rich t={touchText(toast.text)} /></div>}
          {shown === 'note' && note && (
            <button className="phone-notice interactive" key={note.at} onClick={() => { api.click(); actions.setPhonePage('chat'); api.toggleModal('phone'); }}>
              <Face who={note.from} mood="happy" />
              <span><b>{note.from}</b><small><Rich t={note.text} /></small></span>
              <em>{touchText('按 P 查看')}</em>
            </button>
          )}
          {a && (
            <div className="ach-popup" key={a.id}>
              <i><Rich t={a.icon} /></i>
              <div><small><Icon name="trophy" /> 成就解鎖</small><b>{a.title}</b><span>{a.desc}</span></div>
            </div>
          )}
        </div>
      )}
    </>
  );
}

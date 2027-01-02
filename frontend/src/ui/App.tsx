import { StrictMode, type ReactNode } from 'react';
import { InspectView } from './inspect';
import { createRoot, type Root } from 'react-dom/client';
import type { GameApi } from '../game/session';
import { useGame } from '../state/store';
import { useStory } from '../state/story';
import { ApiContext } from './api';
import { Hud } from './hud';
import { Notices } from './notices';
import { InventoryModal } from './inventory';
import { LoadingScreen, MenuScreen } from './menus';
import { LoginScreen } from './login';
import { auth, useAuth } from '../state/auth';
import { PhoneDrawer } from './phone';
import { ElevatorModal, Fade, InteractPrompt, ShopModal } from './elevator';
import { ChatBox } from './chat';
import { CameraOverlay } from './camera';
import { SneakMeter, BigCountdown, Celebration, QuestLog, QuestTracker, StoryModal, TopCountdown, TutorialCard, LectureOverlay } from './story';
import { TOUCH, TouchControls, useTouchLayout } from './touch';
import { WindHud } from './wind';
import { installUiScale } from './uiScale';
import { installSecondFinger } from '../input/secondFinger';
import { TurnPhone } from './turnPhone';
import './ui.css';
import './stickerHud.css';

function App(): ReactNode {
  useTouchLayout();
  const phase = useGame((s) => s.phase);
  const modal = useGame((s) => s.modal);
  const account = useAuth((s) => s.status);
  // A visual-novel scene or the wardrobe takes the whole screen: the HUD steps aside.
  const vn = useStory((s) => s.scene?.kind === 'vn' || s.scene?.kind === 'leave' || s.scene?.kind === 'night' || s.scene?.kind === 'wardrobe' || s.scene?.kind === 'mixer' || s.scene?.kind === 'windIntro');
  const hud = phase === 'playing' && !vn;
  const mapMode = useGame((s) => s.mapMode);
  return (
    <>
      {TOUCH && hud && modal === 'none' && mapMode === 'mini' && <TouchControls />}
      {hud && modal !== 'camera' && <Hud />}
      {phase === 'playing' && <Notices hud={hud} />}
      {phase === 'playing' && modal === 'camera' && <CameraOverlay />}
      {TOUCH && phase === 'playing' && modal === 'camera' && <TouchControls stickOnly />}
      {phase === 'playing' && modal === 'inventory' && <InventoryModal />}
      {phase === 'playing' && modal === 'inspect' && <InspectView />}
      {phase === 'playing' && modal === 'phone' && <PhoneDrawer />}
      {phase === 'playing' && modal === 'elevator' && <ElevatorModal />}
      {phase === 'playing' && modal === 'shop' && <ShopModal />}
      {phase === 'playing' && modal === 'chat' && <ChatBox />}
      {hud && modal !== 'camera' && <QuestTracker />}
      {phase === 'playing' && modal === 'story' && <StoryModal />}
      {phase === 'playing' && modal === 'quests' && <QuestLog />}
      {phase === 'playing' && <Celebration />}
      {phase === 'playing' && <BigCountdown />}
      {phase === 'playing' && modal !== 'camera' && modal !== 'phone' && <TopCountdown hud={hud} />}
      {hud && modal !== 'camera' && modal !== 'phone' && <TutorialCard />}
      {hud && modal !== 'camera' && <LectureOverlay />}
      {hud && <SneakMeter />}
      {hud && <WindHud />}
      {hud && <InteractPrompt />}
      <Fade />
      {phase === 'loading' && <LoadingScreen />}
      {phase === 'menu' && account === 'checking' && <LoadingScreen />}
      {phase === 'menu' && account === 'signedOut' && <LoginScreen />}
      {phase === 'menu' && (account === 'signedIn' || account === 'offline') && <MenuScreen paused={false} />}
      {phase === 'paused' && <MenuScreen paused />}
      {TOUCH && phase !== 'loading' && account !== 'checking' && account !== 'signedOut' && <TurnPhone />}
    </>
  );
}

/** Mounts the DOM UI layer above the canvas. The UI only talks to the game through `api` and the store. */
export function mountUI(container: HTMLElement, api: GameApi): Root {
  void auth.init();
  if (TOUCH) { installUiScale(container); installSecondFinger(container); }
  const root = createRoot(container);
  root.render(
    <StrictMode>
      <ApiContext.Provider value={api}>
        <App />
      </ApiContext.Provider>
    </StrictMode>,
  );
  return root;
}

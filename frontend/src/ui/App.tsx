import { StrictMode, type ReactNode } from 'react';
import { InspectView } from './inspect';
import { createRoot, type Root } from 'react-dom/client';
import type { GameApi } from '../game/session';
import { useGame } from '../state/store';
import { useStory } from '../state/story';
import { ApiContext } from './api';
import { Hud } from './hud';
import { InventoryModal } from './inventory';
import { LoadingScreen, MenuScreen } from './menus';
import { LoginScreen } from './login';
import { auth, useAuth } from '../state/auth';
import { PhoneDrawer } from './phone';
import { ElevatorModal, Fade, InteractPrompt, ShopModal } from './elevator';
import { ChatBox } from './chat';
import { CameraOverlay } from './camera';
import { SneakMeter, AchievementPopup, BigCountdown, Celebration, QuestLog, QuestTracker, StoryModal, TopCountdown, TutorialCard, LectureOverlay } from './story';
import { TouchControls } from './touchControls';
import { IS_TOUCH } from '../input/touch';
import './ui.css';

function App(): ReactNode {
  const phase = useGame((s) => s.phase);
  const modal = useGame((s) => s.modal);
  const account = useAuth((s) => s.status);
  // A visual-novel scene or the wardrobe takes the whole screen: the HUD steps aside.
  const vn = useStory((s) => s.scene?.kind === 'vn' || s.scene?.kind === 'wardrobe' || s.scene?.kind === 'mixer');
  const hud = phase === 'playing' && !vn;
  return (
    <>
      {hud && modal !== 'camera' && <Hud />}
      {phase === 'playing' && modal === 'camera' && <CameraOverlay />}
      {phase === 'playing' && modal === 'inventory' && <InventoryModal />}
      {phase === 'playing' && modal === 'inspect' && <InspectView />}
      {phase === 'playing' && modal === 'phone' && <PhoneDrawer />}
      {phase === 'playing' && modal === 'elevator' && <ElevatorModal />}
      {phase === 'playing' && modal === 'shop' && <ShopModal />}
      {phase === 'playing' && modal === 'chat' && <ChatBox />}
      {hud && modal !== 'camera' && !(IS_TOUCH && modal !== 'none') && <QuestTracker />}{/* touch: windows get the whole small screen */}
      {phase === 'playing' && modal === 'story' && <StoryModal />}
      {phase === 'playing' && modal === 'quests' && <QuestLog />}
      {phase === 'playing' && IS_TOUCH && <TouchControls />}
      {IS_TOUCH && <div className="rotate-lock"><i>📱</i><b>請將手機轉成橫向</b><small>雲寶寶上學趣在手機上只支援橫向畫面</small></div>}
      {phase === 'playing' && <AchievementPopup />}
      {phase === 'playing' && <Celebration />}
      {phase === 'playing' && <BigCountdown />}
      {hud && modal !== 'camera' && <TopCountdown />}
      {hud && modal !== 'camera' && <TutorialCard />}
      {hud && modal !== 'camera' && <LectureOverlay />}
      {hud && <SneakMeter />}
      {hud && <InteractPrompt />}
      <Fade />
      {phase === 'loading' && <LoadingScreen />}
      {phase === 'menu' && account === 'checking' && <LoadingScreen />}
      {phase === 'menu' && account === 'signedOut' && <LoginScreen />}
      {phase === 'menu' && (account === 'signedIn' || account === 'offline') && <MenuScreen paused={false} />}
      {phase === 'paused' && <MenuScreen paused />}
    </>
  );
}

/** Mounts the DOM UI layer above the canvas. The UI only talks to the game through `api` and the store. */
export function mountUI(container: HTMLElement, api: GameApi): Root {
  void auth.init();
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

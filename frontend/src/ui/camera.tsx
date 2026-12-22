import { useEffect, useRef, useState, type ReactNode } from 'react';
import { listPhotos } from '../state/album';
import { CAMERA_ZOOMS, useGame } from '../state/store';
import { useStory } from '../state/story';
import { useApi } from './api';
import { Icon } from './icons';
import { TOUCH } from './touch';

/**
 * Phone camera mode overlay: drag anywhere to turn,  WASD walks, shutter (or Space), flip lens (or R), zoom ×0.5 / ×1 / ×2 (1 2 3 or the wheel), album
 * shortcut showing the last photo, Esc / ✕ to put the phone away.
 */
export function CameraOverlay(): ReactNode {
  const api = useApi();
  const selfie = useGame((s) => s.cameraSelfie);
  const zoom = useGame((s) => s.cameraZoom);
  const albumVersion = useGame((s) => s.albumVersion);
  const photoSpot = useStory((s) => s.live.photoSpot);
  const [flash, setFlash] = useState(0);
  const [thumb, setThumb] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  // Last photo for the album button.
  useEffect(() => {
    let url: string | null = null, live = true;
    void listPhotos().then((p) => {
      if (!live || !p[0]) return;
      url = URL.createObjectURL(p[0].blob);
      setThumb(url);
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [albumVersion]);

  const shoot = (): void => {
    api.takePhoto();
    setFlash((n) => n + 1);
  };

  const stepZoom = (by: 1 | -1): void => {
    const i = CAMERA_ZOOMS.indexOf(zoom as (typeof CAMERA_ZOOMS)[number]);
    api.setCameraZoom(CAMERA_ZOOMS[Math.max(0, Math.min(CAMERA_ZOOMS.length - 1, i + by))]!);
  };
  const wheelAt = useRef(0);

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        shoot();
      } else if (e.code === 'KeyR') {
        api.flipCamera();
      } else if (/^Digit[1-3]$/.test(e.code)) {
        api.setCameraZoom(CAMERA_ZOOMS[Number(e.code.slice(5)) - 1]!);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  return (
    <div
      className="camera-mode"
      onPointerDown={(e) => {
        if (e.target !== e.currentTarget) return;
        drag.current = { x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        api.cameraLook(e.clientX - d.x, e.clientY - d.y);
        drag.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={() => (drag.current = null)}
      onWheel={(e) => {
        const now = performance.now();
        if (Math.abs(e.deltaY) < 4 || now - wheelAt.current < 260) return; // one step per flick
        wheelAt.current = now;
        stepZoom(e.deltaY < 0 ? 1 : -1);
      }}
    >
      {photoSpot && <div className="photo-spot"><Icon name="camera" /> 打卡點：{photoSpot}　按快門打卡！</div>}
      {flash > 0 && <div key={flash} className="camera-flash" />}
      <div className="camera-top">
        <span className="camera-mode-name">{selfie ? <><Icon name="selfie" /> 自拍</> : <><Icon name="camera" /> 拍照</>}</span>
        <span className="camera-hint">{TOUCH ? '左下搖桿移動 · 拖曳轉視角 · 白色按鈕拍照' : <><kbd>WASD</kbd> 移動 · 拖曳轉視角 · 滾輪調倍率 · <kbd>Space</kbd> 拍照 · <kbd>R</kbd> 切換鏡頭 · <kbd>Esc</kbd> 離開</>}</span>
        <button className="camera-close" aria-label="離開相機" onClick={api.closeModal}><Icon name="close" /></button>
      </div>
      <div className="camera-zoom" role="group" aria-label="倍率">
        {CAMERA_ZOOMS.map((z, i) => (
          <button key={z} className={z === zoom ? 'on' : ''} aria-pressed={z === zoom} title={`按 ${i + 1}`} onClick={(e) => { e.currentTarget.blur(); api.setCameraZoom(z); }}>
            {z === 0.5 ? '0.5' : z}<small>×</small>
          </button>
        ))}
      </div>
      <div className="camera-bar">
        <button className="camera-album" aria-label="相簿" onClick={api.openAlbum}>
          {thumb ? <img src={thumb} alt="" /> : <span><Icon name="image" size={22} /></span>}
        </button>
        <button className="camera-shutter" aria-label="拍照" onClick={shoot} />
        <button className="camera-flip" aria-label="切換鏡頭" onClick={api.flipCamera}><Icon name="flip" size={22} /></button>
      </div>
    </div>
  );
}

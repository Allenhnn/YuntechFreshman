import { viewHeight, viewWidth } from '../core/viewSize';
import { Vector3, type Camera } from 'three';
import { isTouchDevice } from '../input/touchBridge';
import { iconHtml } from '../ui/icons';
import { safeSides, uiScale } from '../ui/uiScale';

/**
 * On-screen guide to the current target (navigation goal, else the main story objective): a tag
 * above the spot when it is in view ("🏁 學生餐廳 · 120 m" with a pointer down), or held on the screen
 * edge with an arrow turned toward it when it is off screen or behind. Plain DOM, positioned every
 * frame (no React re-render).
 */
export interface NavPointer {
  update(camera: Camera, target: { x: number; y?: number; z: number; name: string; color: string; icon: string; /** Metres to show, when not the straight line to the spot. */ dist?: number } | null, px: number, pz: number, visible: boolean): void;
  dispose(): void;
}

export function createNavPointer(): NavPointer {
  const el = document.createElement('div');
  el.className = 'nav-pointer';
  el.innerHTML = '<div class="np-arrow">▼</div><div class="np-tag"><span class="np-icon"></span><b></b><em></em></div>';
  document.body.append(el);
  const arrow = el.querySelector('.np-arrow') as HTMLElement;
  const icon = el.querySelector('.np-icon') as HTMLElement;
  const name = el.querySelector('b') as HTMLElement;
  const dist = el.querySelector('em') as HTMLElement;
  const v = new Vector3();
  const dials = document.getElementsByClassName('top-cd dial'); // the countdown at the top centre (live list)
  const DIAL_BOTTOM = 130, DIAL_REACH = 180; // px: kept clear below it, and to each side of the centre
  const lanes = document.getElementsByClassName('notices'); // toasts, messages, achievements (ui/notices.tsx)
  const cards = document.getElementsByClassName('mq'), maps = document.getElementsByClassName('minimap-wrap'); // the story card (left), the map (right)
  /** Lowers the tag's middle `y` when it would lie over the story card or the map at the top corners. */
  const below = (x: number, y: number): number => {
    const hw = el.offsetWidth / 2 + 8, hh = el.offsetHeight / 2 + 8;
    for (const c of [cards[0], maps[0]]) {
      const r = c?.getBoundingClientRect();
      if (r?.height && x + hw > r.left && x - hw < r.right && y + hh > r.top && y - hh < r.bottom) y = r.bottom + hh;
    }
    return y;
  };
  const touch = isTouchDevice();
  /** Keeps all of the tag on the screen: a long name reaches further than the margin. */
  const within = (x: number, W: number): number => {
    const hw = (el.offsetWidth / 2) * (touch ? uiScale() : 1) + 8;
    return Math.max(sides.left + hw, Math.min(W - sides.right - hw, x));
  };
  let lastW = 0, sides = { left: 0, right: 0 };
  let lastName = '', lastColor = '';
  return {
    update(camera, target, px, pz, visible) {
      if (!target || !visible || Math.hypot(target.x - px, target.z - pz) < 2.5) { el.style.display = 'none'; return; }
      el.style.display = '';
      if (target.name !== lastName) { name.textContent = target.name; icon.innerHTML = iconHtml(target.icon); lastName = target.name; }
      if (target.color !== lastColor) { el.style.setProperty('--np', target.color); lastColor = target.color; }
      const d = target.dist ?? Math.hypot(target.x - px, target.z - pz);
      dist.textContent = d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m`;
      const W = viewWidth(), H = viewHeight();
      if (W !== lastW) { lastW = W; sides = safeSides(); } // turned over
      const size = touch ? ` scale(${uiScale()})` : ''; // sized like the rest of the UI (this lives outside #ui-root)
      // Touch: the lower part of the screen belongs to the stick, the buttons and (upright) the hotbar.
      const floor = touch ? H - (H > W ? 400 : 310) * uiScale() : H;
      v.set(target.x, (target.y ?? 0) + (target.y ? 2.2 : 3.2), target.z).project(camera);
      const behind = v.z > 1;
      // What holds the top centre: kept clear below `clear`, within `reach` of the middle.
      let clear = dials.length ? DIAL_BOTTOM : 0, reach = DIAL_REACH;
      const lane = lanes[0]?.getBoundingClientRect();
      if (lane?.height) { clear = Math.max(clear, lane.bottom + 10); reach = Math.max(reach, (lane.width + el.getBoundingClientRect().width) / 2 + 8); }
      let sx = (v.x * 0.5 + 0.5) * W, sy = (-v.y * 0.5 + 0.5) * H;
      if (behind) { sx = W - sx; sy = H - sy; }
      const m = 70, onScreen = !behind && sx > m && sx < W - m && sy > m + 60 && sy < H - m - 60;
      if (onScreen) {
        el.classList.remove('edge');
        arrow.style.transform = '';
        if (clear && Math.abs(sx - W / 2) < reach) sy = Math.max(sy, clear + el.offsetHeight);
        const half = el.offsetHeight / 2;
        sx = within(sx, W);
        sy = below(sx, sy - half) + half;
        el.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)${size}`;
        return;
      }
      // Clamp onto the screen edge along the direction from the centre.
      const cx = W / 2, cy = H / 2;
      let dx = sx - cx, dy = sy - cy;
      if (behind && Math.abs(dy) < 1) dy = 1;
      const k = Math.min((W / 2 - m) / Math.max(1e-3, Math.abs(dx)), (H / 2 - m - 50) / Math.max(1e-3, Math.abs(dy)));
      dx *= k; dy *= k;
      dy = Math.min(dy, floor - cy);
      if (clear && Math.abs(dx) < reach) dy = Math.max(dy, clear + el.offsetHeight / 2 - cy);
      const x = within(cx + dx, W);
      dy = below(x, cy + dy) - cy;
      el.classList.add('edge');
      arrow.style.transform = `rotate(${Math.atan2(dy, dx) - Math.PI / 2}rad)`;
      el.style.transform = `translate(${x}px, ${cy + dy}px) translate(-50%, -50%)${size}`;
    },
    dispose() {
      el.remove();
    },
  };
}

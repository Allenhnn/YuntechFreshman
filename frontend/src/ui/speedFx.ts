/**
 * Running faster or slower shows on the whole picture instead of in a message (使用者 2026-12-30：加速帶、加速飲料不要跳提示框，
 * 改成衝刺效果和減速效果): streaks rushing outwards for a boost, a dark, heavy edge that beats and sinks for a slowdown.
 * Drawn on a small canvas stretched over the 3D view, under the HUD: next to no memory, which phones are short of.
 */
export interface SpeedFx {
  /** Every frame: `rush` 0…1 = faster, 0…−1 = slower. */
  frame(dt: number, rush: number): void;
}

const WIDTH = 480;
const STREAKS = 64;

export function createSpeedFx(below: Element): SpeedFx {
  const c = document.createElement('canvas');
  c.className = 'speed-fx';
  c.setAttribute('aria-hidden', 'true');
  c.hidden = true;
  below.before(c);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const streaks = Array.from({ length: STREAKS }, (_, i) => ({ a: ((i + Math.random()) / STREAKS) * Math.PI * 2, r: Math.random(), v: 0.7 + Math.random() * 0.8, w: 1.6 + Math.random() * 3.4 }));
  let fast = 0, slow = 0, t = 0;
  const ease = (from: number, to: number, dt: number): number => from + (to - from) * Math.min(1, dt * (to > from ? 12 : 4));
  return {
    frame(dt, rush) {
      fast = ease(fast, Math.max(0, rush), dt);
      slow = ease(slow, Math.max(0, -rush), dt);
      if (fast < 0.02 && slow < 0.02) {
        if (!c.hidden) { c.hidden = true; fast = slow = 0; }
        return;
      }
      const g = c.getContext('2d');
      if (!g) return;
      const h = Math.max(1, Math.round((WIDTH * innerHeight) / innerWidth));
      if (c.width !== WIDTH || c.height !== h) { c.width = WIDTH; c.height = h; }
      c.hidden = false;
      t += dt;
      g.clearRect(0, 0, WIDTH, h);
      const cx = WIDTH / 2, cy = h * 0.46, far = Math.hypot(cx, h - cy);
      if (fast >= 0.02) {
        const glow = g.createRadialGradient(cx, cy, far * 0.55, cx, cy, far);
        glow.addColorStop(0, 'rgba(60, 170, 255, 0)');
        glow.addColorStop(1, `rgba(60, 170, 255, ${0.5 * fast})`);
        g.fillStyle = glow;
        g.fillRect(0, 0, WIDTH, h);
        for (const s of streaks) {
          if (!calm) { s.r += dt * s.v * 1.9; if (s.r > 1) { s.r -= 1; s.a += 0.7; } }
          // Along an ellipse of the screen's shape, so that they fill a wide screen's top and bottom too.
          const from = 0.62 + 0.55 * s.r, to = from + 0.3 + 0.5 * s.r, ex = Math.cos(s.a) * cx, ey = Math.sin(s.a) * (h - cy), l = Math.hypot(ex, ey), x = ex / l, y = ey / l;
          g.fillStyle = `rgba(255, 255, 255, ${0.92 * fast * Math.min(1, s.r * 4)})`;
          g.beginPath(); // a needle: its point toward the middle
          g.moveTo(cx + ex * from, cy + ey * from);
          g.lineTo(cx + ex * to - y * s.w, cy + ey * to + x * s.w);
          g.lineTo(cx + ex * to + y * s.w, cy + ey * to - x * s.w);
          g.fill();
        }
      }
      if (slow >= 0.02) {
        const beat = calm ? 0.5 : 0.5 + 0.5 * Math.sin(t * 5);
        const edge = g.createRadialGradient(cx, cy, h * (0.42 - 0.08 * beat), cx, cy, far);
        edge.addColorStop(0, 'rgba(44, 26, 74, 0)');
        edge.addColorStop(0.55, `rgba(44, 26, 74, ${(0.55 + 0.14 * beat) * slow})`);
        edge.addColorStop(1, `rgba(44, 26, 74, ${(0.84 + 0.12 * beat) * slow})`);
        g.fillStyle = edge;
        g.fillRect(0, 0, WIDTH, h);
        for (const s of streaks) { // sinking slowly, down both sides
          if (!calm) { s.r += dt * s.v * 0.35; if (s.r > 1) s.r -= 1; }
          const side = Math.cos(s.a), x = cx + Math.sign(side || 1) * cx * (0.62 + 0.38 * Math.abs(side)), y = h * (s.r * 1.3 - 0.2);
          g.fillStyle = `rgba(190, 165, 235, ${0.6 * slow * Math.sin(s.r * Math.PI)})`;
          g.fillRect(x, y, s.w, h * 0.13);
        }
      }
    },
  };
}

import { Group, Mesh, SphereGeometry, type Object3D, type PerspectiveCamera } from 'three';
import { JOINT_NAMES } from '../character/mascot';
import type { ResourceTracker } from '../core/resources';
import type { ToonPalette } from '../render/toon';

/**
 * What an item does to you after using it (使用者 2026-12-29). 大便: the view swims for ten seconds, and brown crumbs stay
 * round your mouth for two minutes. 保險套: five seconds of groaning (audio/groan.ts). Counted in played time: a pause holds them.
 */
const DIZZY = 10, CRUMBS = 120, GROAN = 5;
/** Crumbs on the face, in the skull's (x, y), with their radius: mostly at the corners of the smile. */
const SPECKS: readonly (readonly [number, number, number])[] = [
  [0.052, -0.098, 0.014], [0.07, -0.112, 0.009], [0.06, -0.128, 0.011], [0.082, -0.09, 0.006], [0.038, -0.142, 0.009],
  [-0.05, -0.104, 0.012], [-0.066, -0.122, 0.008], [-0.045, -0.136, 0.007], [0.008, -0.15, 0.01], [-0.016, -0.162, 0.006],
];
/** Just outside the skull (faceAtlas.ts), whose centre is this far above the head joint. */
const SKULL_R = 0.342, SKULL_Y = 0.3;

export interface AfterEffects {
  poop(): void;
  condom(): void;
  /** Every frame after the camera is placed. */
  update(dt: number, playing: boolean): void;
  /** Back to the title: all of it ends. */
  clear(): void;
  /** Seconds left, for tests. */
  left(): { dizzy: number; crumbs: number; groan: number };
  dispose(): void;
}

export function createAfterEffects(model: Object3D, camera: PerspectiveCamera, palette: ToonPalette, tracker: ResourceTracker, groan: () => () => void): AfterEffects {
  const crumbs = new Group(), ball = tracker.geometry(new SphereGeometry(1, 8, 6));
  crumbs.visible = false;
  SPECKS.forEach(([x, y, r], i) => {
    const speck = new Mesh(ball, palette.get(i % 3 ? 0x5e3a1c : 0x7a4a22)), z = Math.sqrt(SKULL_R ** 2 - x * x - y * y);
    speck.position.set(x, y, z);
    speck.lookAt(x * 2, y * 2, z * 2); // lies on the skin
    speck.scale.set(r * 1.4, r * (i % 2 ? 1.1 : 1.6), r * 0.6);
    crumbs.add(speck);
  });
  crumbs.position.y = SKULL_Y;
  model.getObjectByName(JOINT_NAMES.head)?.add(crumbs);

  // Between the 3D view and the HUD: the world blurs and darkens at the edges, the buttons stay readable.
  const veil = document.createElement('div');
  veil.className = 'dizzy';
  veil.setAttribute('aria-hidden', 'true');
  document.getElementById('ui-root')?.before(veil);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');

  let dizzy = 0, dirty = 0, sore = 0, hush: (() => void) | null = null;
  const quiet = (): void => { hush?.(); hush = null; };
  const clear = (): void => { dizzy = dirty = sore = 0; quiet(); veil.classList.remove('on'); crumbs.visible = false; };
  return {
    poop() { dizzy = DIZZY; dirty = CRUMBS; },
    condom() { quiet(); sore = GROAN; hush = groan(); },
    update(dt, playing) {
      if (!playing) { if (sore > 0) { sore = 0; quiet(); } veil.classList.remove('on'); return; }
      dizzy = Math.max(0, dizzy - dt);
      dirty = Math.max(0, dirty - dt);
      sore = Math.max(0, sore - dt);
      if (!sore) hush = null;
      crumbs.visible = dirty > 0;
      veil.classList.toggle('on', dizzy > 0);
      if (dizzy > 0 && !still.matches) {
        // Comes on in half a second and fades over the last two.
        const t = DIZZY - dizzy, k = Math.min(1, t / 0.5) * Math.min(1, dizzy / 2);
        camera.rotateZ(k * 0.17 * Math.sin(t * 1.9));
        camera.rotateY(k * 0.05 * Math.sin(t * 1.3 + 1));
        camera.rotateX(k * 0.035 * Math.sin(t * 2.3));
      }
    },
    clear,
    left: () => ({ dizzy, crumbs: dirty, groan: sore }),
    dispose() { clear(); veil.remove(); crumbs.removeFromParent(); },
  };
}

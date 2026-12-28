import type { Object3D, Scene } from 'three';
import { BLUE_CHAIR } from '../buildings/mgmtEntrance';
import type { HandBuiltBuilding } from '../buildings/buildingWorld';
import type { ResourceTracker } from '../core/resources';
import { createItemModel } from '../items/itemModels';
import { createNpcs } from '../story/npcs';
import type { Line } from '../story/storyData';
import { HOMES } from './staffHomes';
import { world } from './stoneKit';

/**
 * 溜進學人宿舍（使用者 2026-12-29）：管理一館小木屋旁的藍色椅子上有一張教師執照，撿起來給柵欄機旁小屋前的警衛看，
 * 他就會升起柵欄（staffGates.ts）；沒有執照的人會被趕走。
 */
const NAME = '警衛', TALK = 2.8, REACH = 1.7;
/** In front of the hut, at the edge of the lane and clear of the arm. */
const POST = world(HOMES, 92.7, 227.9);
const REFUSE: readonly Line[] = [{ who: NAME, text: '這是你能進來的嗎？滾出去！' }];
const WELCOME: readonly Line[] = [
  { who: '你', text: '（拿出教師執照，在警衛面前晃了一下）' },
  { who: NAME, text: '教授 您好！不好意思沒認出您，我馬上幫您開門，裡面請！' },
];

export interface StaffGuard {
  /** Where he stands. */
  readonly x: number;
  readonly z: number;
  /** `hasCard`: the license is in the bag, so it is no longer on the chair. */
  update(dt: number, time: number, x: number, z: number, hasCard: boolean): void;
  /** What E does here, or null. */
  near(x: number, y: number, z: number): 'card' | 'guard' | null;
  lines(hasCard: boolean): readonly Line[];
  dispose(): void;
}

export function createStaffGuard(scene: Scene, tracker: ResourceTracker, ma: HandBuiltBuilding | undefined): StaffGuard {
  const npcs = createNpcs(scene, tracker);
  npcs.set([{ key: 'staffGuard', name: NAME, x: POST[0], z: POST[1], look: { shirt: 0x9db8d6, pants: 0x1d2636, hair: 0x1a1a1a, hat: 0x1d2636 } }]);
  let card: Object3D | null = null;
  if (ma) {
    const [x, z] = ma.planToWorld(BLUE_CHAIR.x, BLUE_CHAIR.y), [sx, sz] = ma.planToWorld(BLUE_CHAIR.x, BLUE_CHAIR.y - 1);
    card = createItemModel('teacherCard').group;
    card.scale.setScalar(0.32); // a little larger than life, to be seen from the path
    card.rotation.set(-Math.PI / 2, 0, Math.atan2(sx - x, sz - z) + 0.3); // lying flat, to be read from the front of the chair
    card.position.set(x, BLUE_CHAIR.top + 0.006, z);
    scene.add(tracker.object(card));
  }
  return {
    x: POST[0], z: POST[1],
    update(dt, time, x, z, hasCard) {
      npcs.update(dt, time, x, z);
      if (card) card.visible = !hasCard;
    },
    near(x, y, z) {
      if (card?.visible && Math.abs(y - card.position.y) < 1.2 && Math.hypot(x - card.position.x, z - card.position.z) < REACH) return 'card';
      return Math.abs(y) < 1.5 && Math.hypot(x - POST[0], z - POST[1]) < TALK ? 'guard' : null;
    },
    lines: (hasCard) => (hasCard ? WELCOME : REFUSE),
    dispose() { npcs.dispose(); card?.removeFromParent(); },
  };
}

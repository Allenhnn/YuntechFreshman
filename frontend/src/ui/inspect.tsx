import { useEffect, useRef, type ReactNode } from 'react';
import { ITEMS, type ItemId } from '../state/items';
import { actions, useGame } from '../state/store';
import { inspectView } from '../items/inspectView';
import { useApi } from './api';
import { TOUCH } from './touch';
import { Rich } from './icons';
import { useEscape } from './escape';

const DRINKS = new Set<ItemId>(['latte', 'waterBottle', 'bubbleTea', 'soyMilk', 'sportsDrink', 'mineralWater', 'greenTea', 'cannedCoffee']);
const FOODS = new Set<ItemId>(['brunchSet', 'waffle', 'friedRice', 'friedNoodles', 'dumplings', 'wontonSoup', 'sideDish', 'bread', 'bento', 'buffet', 'beefNoodles', 'plainNoodles', 'onigiri', 'teaEgg', 'cupNoodles']);

function actionLabel(id: ItemId): string {
  if (DRINKS.has(id)) return '喝掉';
  if (FOODS.has(id)) return '吃掉';
  if (id === 'campusMap') return '打開地圖';
  if (id === 'studentCard') return '看看證件';
  if (id === 'notebook') return '翻開看';
  if (id === 'broom' || id === 'mop') return '放下';
  return '使用';
}

/**
 * The item held up in front of you (3D, drawn by the game): moving the mouse turns it, the wheel
 * brings it closer. Below: what it is, and eat / drink / use, or put it away (Esc).
 */
export function InspectView(): ReactNode {
  const api = useApi();
  const insp = useGame((s) => s.inspect);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  useEffect(() => {
    inspectView.yaw = 0.5;
    inspectView.pitch = 0.15;
    inspectView.zoom = 1;
  }, [insp?.id]);
  // Esc / 收起 step back one level: to the backpack when it was opened from there, else to the game.
  const back = (): void => {
    if (insp?.fromInventory) actions.setModal('inventory');
    else api.closeModal();
  };
  useEscape(() => { back(); return true; });
  if (!insp) return null;
  const def = ITEMS[insp.id];
  return (
    <div
      className="inspect-layer"
      onPointerDown={(e) => { if (e.pointerType !== 'mouse') fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }}
      onPointerUp={(e) => { fingers.current.delete(e.pointerId); }}
      onPointerCancel={(e) => { fingers.current.delete(e.pointerId); }}
      onPointerMove={(e) => {
        let dx = e.movementX, dy = e.movementY;
        if (e.pointerType !== 'mouse') {
          // One finger turns it, two pinch it closer (movementX is not reliable for touch).
          const f = fingers.current.get(e.pointerId);
          if (!f) return;
          const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
          const was = other ? Math.hypot(f.x - other.x, f.y - other.y) : 0;
          dx = e.clientX - f.x; dy = e.clientY - f.y;
          f.x = e.clientX; f.y = e.clientY;
          if (other) {
            if (was > 0) inspectView.zoom = Math.max(0.6, Math.min(1.7, inspectView.zoom * (Math.hypot(f.x - other.x, f.y - other.y) / was)));
            return;
          }
        }
        inspectView.yaw += dx * 0.012;
        inspectView.pitch = Math.max(-1.4, Math.min(1.4, inspectView.pitch + dy * 0.012));
      }}
      onWheel={(e) => { inspectView.zoom = Math.max(0.6, Math.min(1.7, inspectView.zoom * (e.deltaY > 0 ? 0.92 : 1.08))); }}
    >
      <div className="inspect-hint">{TOUCH ? '滑動轉動物品・兩指拉近拉遠' : '移動滑鼠轉動物品・滾輪拉近拉遠'}</div>
      <div className="inspect-panel" onPointerDown={(e) => e.stopPropagation()} onPointerMove={(e) => e.stopPropagation()}>
        <i><Rich t={def.icon} /></i>
        <div>
          <b>{def.name}</b>
          <small>{def.description}</small>
        </div>
        <button className="btn primary" onClick={() => { api.useItem(insp.slot); api.closeModal(); }}>{actionLabel(insp.id)}</button>
        <button className="btn" onClick={back}>{insp.fromInventory ? '放回背包' : '收起'}{!TOUCH && <> <kbd>Esc</kbd></>}</button>
      </div>
    </div>
  );
}

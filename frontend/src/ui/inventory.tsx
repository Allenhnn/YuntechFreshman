import { TOUCH } from './touch';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { safeSides, uiScale } from './uiScale';
import { ItemIcon } from './itemIcon';
import { HOTBAR_SIZE, ITEMS, KEEP_ITEMS } from '../state/items';
import { actions, useGame } from '../state/store';
import { useEscape } from './escape';
import { useApi } from './api';
import { Icon } from './icons';

/** Last pointer position, so a ghost appears under the cursor on its first frame. */
const pointer = { x: 0, y: 0 };
/** Pixels the pointer must travel before a press becomes a drag. */
const DRAG_START = 6;

/** The item icon following the cursor while it is dragged; moved without React re-renders. */
function Ghost({ icon }: { icon: ReactNode }): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const move = (e: PointerEvent): void => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      if (ref.current) ref.current.style.transform = `translate(${(e.clientX - safeSides().left) / uiScale()}px, ${e.clientY / uiScale()}px)`;
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, []);
  return <div ref={ref} className="slot-ghost" style={{ transform: `translate(${(pointer.x - safeSides().left) / uiScale()}px, ${pointer.y / uiScale()}px)` }}>{icon}</div>;
}

export function InventoryModal(): ReactNode {
  const api = useApi();
  const slots = useGame((s) => s.inventory);
  const hotbar = useGame((s) => s.hotbarIndex);
  const [focus, setFocus] = useState<number>(hotbar);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const press = useRef<{ from: number; x: number; y: number; moved: boolean } | null>(null);
  const focused = slots[focus] ?? null;
  const def = focused ? ITEMS[focused.id] : null;
  // 丟棄 (使用者 2026-12-24): asked about first, because it is gone for good. How many, or null when not asking.
  const [drop, setDrop] = useState<number | null>(null);
  useEffect(() => setDrop(null), [focus, focused?.id, focused?.count]);
  useEscape(() => { if (drop === null) return false; setDrop(null); return true; }, 2);
  const discard = (): void => {
    if (!focused || drop === null || KEEP_ITEMS.has(focused.id)) return;
    api.click();
    actions.consumeItem(focus, drop);
    actions.toast(`已丟掉${ITEMS[focused.id].name}${drop > 1 ? ` ×${drop}` : ''}`);
  };

  // A click selects a slot (a hotbar one also becomes the item in hand); press → drag → release
  // over another slot moves the item there, swapping with what was in it.
  useEffect(() => {
    const move = (e: PointerEvent): void => {
      const p = press.current;
      if (!p || p.moved || Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_START) return;
      p.moved = true;
      setDragFrom(p.from);
    };
    const up = (e: PointerEvent): void => {
      const p = press.current;
      press.current = null;
      if (!p) return;
      if (!p.moved) {
        select(p.from);
        return;
      }
      setDragFrom(null);
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-slot]');
      const to = target ? Number(target.dataset.slot) : NaN;
      if (Number.isInteger(to) && to !== p.from) {
        api.moveSlot(p.from, to);
        setFocus(to);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [api]);

  function select(i: number): void {
    setFocus(i);
    if (i < HOTBAR_SIZE) api.selectHotbar(i);
  }

  const onPointerDown = (i: number, e: ReactPointerEvent<HTMLButtonElement>): void => {
    if (e.button !== 0) return;
    e.preventDefault(); // no text selection / native drag
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    // Only a full slot can be dragged; an empty one can still be selected.
    press.current = { from: i, x: slots[i] ? e.clientX : Infinity, y: e.clientY, moved: false };
  };

  const cells: ReactNode[] = [];
  slots.forEach((stack, i) => {
    if (i === 0) cells.push(<div key="l0" className="row-label">快捷欄（1–5）</div>);
    if (i === HOTBAR_SIZE) cells.push(<div key="l1" className="row-label">背包</div>);
    const cls = ['slot', i === focus ? 'selected' : '', i === dragFrom ? 'dragging' : ''].filter(Boolean).join(' ');
    cells.push(
      <button
        key={i}
        data-slot={i}
        className={cls}
        onPointerDown={(e) => onPointerDown(i, e)}
        onClick={(e) => {
          if (e.detail !== 0) return; // mouse clicks are handled on pointer up; this is Enter / Space
          select(i);
        }}
        onDoubleClick={() => stack && api.inspectItem(i)}
      >
        {i < HOTBAR_SIZE && <span className="num">{i + 1}</span>}
        {stack && <ItemIcon id={stack.id} />}
        {stack && stack.count > 1 && <span className="count">{stack.count}</span>}
      </button>,
    );
  });

  const ghostStack = dragFrom !== null ? slots[dragFrom] : null;

  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && api.closeModal()}>
      <div className="card wide" style={{ width: 'auto' }}>
        <div className="modal-head">
          <h2>背包</h2>
          <button className="close-x" aria-label="關閉" onClick={api.closeModal}><Icon name="close" /></button>
        </div>
        <div className="inventory">
          <div className="grid">{cells}</div>
          <div className="detail">
            {def && focused ? (
              <>
                <div className="icon"><ItemIcon id={focused.id} /></div>
                <div className="name">{def.name}{focused.count > 1 ? ` ×${focused.count}` : ''}</div>
                <div className="desc">{def.description}</div>
                {drop === null ? (
                  <>
                    <button className="btn primary small" onClick={() => api.inspectItem(focus)}>拿出來看 / 使用</button>
                    {KEEP_ITEMS.has(focused.id)
                      ? <div className="inv-keep">重要物品，不能丟棄</div>
                      : <button className="btn soft small inv-drop" onClick={() => { api.click(); setDrop(focused.count); }}><Icon name="trash" /> 丟棄</button>}
                  </>
                ) : (
                  <div className="inv-ask" role="alertdialog" aria-label={`丟掉${def.name}`}>
                    <b>要丟掉嗎？</b>
                    <span>丟掉後就沒辦法復原</span>
                    {focused.count > 1 && (
                      <div className="inv-count">
                        <button aria-label="少丟一個" disabled={drop <= 1} onClick={() => setDrop(drop - 1)}>−</button>
                        <i>{drop} / {focused.count}</i>
                        <button aria-label="多丟一個" disabled={drop >= focused.count} onClick={() => setDrop(drop + 1)}>+</button>
                      </div>
                    )}
                    <div className="inv-ask-btns">
                      <button className="btn soft small" autoFocus onClick={() => setDrop(null)}>取消</button>
                      <button className="btn small inv-drop-yes" onClick={discard}>丟掉</button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="desc">空格子。點一下選取物品；按住拖曳到另一格可移動或交換位置。</div>
            )}
          </div>
        </div>
        <p className="footer">{!TOUCH && <><kbd>Tab</kbd> 或 <kbd>Esc</kbd> 關閉 · </>}點一下選取 · 拖曳換位置 · {TOUCH ? '點兩下' : '雙擊'}拿出來看</p>
      </div>
      {ghostStack && <Ghost icon={<ItemIcon id={ghostStack.id} />} />}
    </div>
  );
}

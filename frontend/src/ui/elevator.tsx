import { storyEvents } from '../story/storyRuntime';
import { ItemIcon } from './itemIcon';
import type { ReactNode } from 'react';
import { ITEMS } from '../state/items';
import { useGame } from '../state/store';
import { useApi } from './api';
import { touchText } from './touchText';
import { Icon } from './icons';
import { TOUCH } from './touch';

export function ElevatorModal(): ReactNode {
  const api = useApi();
  const menu = useGame((s) => s.elevator);
  if (!menu) return null;
  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && api.closeModal()}>
      <div className="card elevator">
        <div className="modal-head">
          <h2>電梯 · {menu.title}</h2>
          <button className="close-x" aria-label="關閉" onClick={api.closeModal}><Icon name="close" /></button>
        </div>
        <div className="floor-buttons">
          {menu.levels.map((l) => (
            <button
              key={l.id}
              className={`floor-btn${l.id === menu.current ? ' current' : ''}`}
              disabled={!l.enabled}
              title={l.note}
              onClick={() => api.elevatorTo(l.id)}
            >
              <span className="lv">{l.id}</span>
              <span className="note">{l.note}</span>
            </button>
          ))}
        </div>
        <p className="footer">灰色樓層尚在建置中{!TOUCH && <> · <kbd>Esc</kbd> 關閉</>}</p>
      </div>
    </div>
  );
}

export function ShopModal(): ReactNode {
  const api = useApi();
  const shop = useGame((s) => s.shop);
  const coins = useGame((s) => s.coins);
  const joined = useGame(s => s.inventory.some(item => item?.id === 'coopProof'));
  if (!shop) return null;
  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && api.closeModal()}>
      <div className="card elevator">
        <div className="modal-head">
          <h2>{shop.title}</h2>
          <button className="close-x" aria-label="關閉" onClick={api.closeModal}><Icon name="close" /></button>
        </div>
        <div className="shop-items">
          {shop.items.map(({ id, price }) => (
            <button key={id} className="shop-item" disabled={coins < price || (id === 'coopProof' && joined)} onClick={() => api.buy(id, price)}>
              <span className="icon"><ItemIcon id={id} /></span>
              <span className="name">{id === 'coopProof' ? (joined ? '已入會（股）' : '入會（股）') : ITEMS[id].name}</span>
              <span className="price">NT$ {price}</span>
            </button>
          ))}
        </div>
        {shop.menu === 'hilife' && (
          <div className="steal-row">
            {shop.items.map(({ id }) => (
              <button key={id} className="btn link" onClick={() => storyEvents.steal(id)}><Icon name="eyes" /> 偷偷拿走{ITEMS[id].name}</button>
            ))}
          </div>
        )}
        <p className="footer">你有 NT$ {coins}{!TOUCH && <> · <kbd>Esc</kbd> 關閉</>}</p>
      </div>
    </div>
  );
}

export function InteractPrompt(): ReactNode {
  const prompt = useGame((s) => s.interactPrompt);
  const modal = useGame((s) => s.modal);
  const api = useApi();
  if (!prompt || modal !== 'none') return null;
  return (
    <button type="button" className="interact-prompt" onClick={api.interact}>
      {prompt.includes('按 E') && <kbd>{TOUCH ? <Icon name="point" size={19} /> : 'E'}</kbd>}{touchText(prompt.replace(/^按 E /, ''))}
    </button>
  );
}

export function Fade(): ReactNode {
  const fading = useGame((s) => s.fading);
  return <div className={`fade${fading ? ' on' : ''}`} />;
}

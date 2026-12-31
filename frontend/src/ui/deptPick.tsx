import { useState, type ReactNode } from 'react';
import { COLLEGES, departmentStore } from '../state/department';
import { useApi } from './api';
import { Icon } from './icons';
import './deptPick.css';

/** 選系所 after the name（使用者 2026-12-31：C 校園路牌）: a signpost with the colleges, and the board of the one you look at. */
export function DeptScreen({ name, onDone, onBack }: { name: string; onDone: (department: string) => void; onBack: () => void }): ReactNode {
  const api = useApi();
  const [at, setAt] = useState(() => COLLEGES.findIndex((c) => c.open));
  const [mine, setMine] = useState(() => departmentStore.getState().department);
  const college = COLLEGES[at]!;
  return (
    <div className="screen dp-screen">
      <div className="dp">
        <nav className="dp-post" aria-label="學院">
          {COLLEGES.map((c, i) => (
            <button key={c.name} type="button" className={`dp-sign${i === at ? ' on' : ''}${c.open ? '' : ' shut'}`} aria-pressed={i === at}
              onClick={() => { api.click(); setAt(i); }}>
              <b>{c.name}</b>
              {c.open ? <small>開放報到　{c.departments.length} 個系所</small> : <span className="dp-tape">施工中・尚未開放</span>}
            </button>
          ))}
        </nav>
        <section className="dp-board">
          <header>
            <span className="dp-leaves" aria-hidden><i /><i /><i /></span>
            <div>
              <h2>{college.name}　系所指引</h2>
              <p>{college.open ? `${name}，你要去哪一系報到？` : '施工中，目前只開放管理學院'}</p>
            </div>
          </header>
          <div className={`dp-list${college.departments.length > 7 ? ' many' : ''}`} key={college.name} role="radiogroup" aria-label={`${college.name}的系所`}>
            {college.departments.map((d, i) => (
              <button key={d} type="button" role="radio" aria-checked={d === mine} disabled={!college.open} className={d === mine ? 'on' : ''}
                onClick={() => { api.click(); setMine(d); }}>
                <em>{String(i + 1).padStart(2, '0')}</em>
                <span>{d}</span>
                {d === mine ? <small>你在這裡</small> : !college.open && <Icon name="lock" />}
              </button>
            ))}
          </div>
          <footer>
            <button type="button" className="dp-back" onClick={onBack}>返回</button>
            <button type="button" className="dp-go" disabled={!mine} onClick={() => onDone(mine)}>{mine ? `去${mine}報到！` : '先選一個系所'}</button>
          </footer>
        </section>
      </div>
    </div>
  );
}

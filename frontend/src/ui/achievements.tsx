import type { ReactNode } from 'react';
import { useStory } from '../state/story';
import { ACHIEVEMENTS, STRONG_TITLE } from '../story/storyData';
import { Icon, Rich } from './icons';
import { touchText } from './touchText';

/** Every achievement and the 稱號 they add up to: in the quest log (J) and in the phone's 成就. */
export function AchievementList(): ReactNode {
  const p = useStory((s) => s.progress);
  const got = ACHIEVEMENTS.filter((a) => p.achievements[a.id]).length;
  return (
    <div className="ql-ach">
      <div className={`ach-title${p.flags.strong ? ' got' : ''}`}>
        <i><Icon name="fist" /></i>
        <div>
          <b>稱號「{STRONG_TITLE}」</b>
          <span>{p.flags.strong ? touchText('達成所有成就！按 F 出拳打人（快捷欄選空格時，左鍵也可以）') : `達成所有成就就能獲得，還可以出拳打人（${got}/${ACHIEVEMENTS.length}）`}</span>
        </div>
      </div>
      {ACHIEVEMENTS.map((a) => {
        const at = p.achievements[a.id], hidden = !at && a.secret;
        return (
          <div key={a.id} className={`ach${at ? ' got' : ''}`}>
            <i><Rich t={hidden ? '❔' : a.icon} /></i>
            <b>{hidden ? '？？？' : a.title}</b>
            <span>{a.unavailable ? `（${a.unavailable}）` : hidden ? <><em>隱藏成就</em>{a.hint}</> : a.desc}</span>
          </div>
        );
      })}
    </div>
  );
}

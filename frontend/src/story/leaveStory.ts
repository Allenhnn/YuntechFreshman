import { DEFAULT_DEPARTMENT, department, departmentShort } from '../state/department';
import type { Line } from './storyData';

/** 隱藏劇情「休學」: who it is for, and its words. The scene itself: ui/leave.tsx. */
const LEAVE_NAME = '陳家豪';
export const mayLeave = (name: string): boolean => name.replace(/\s/g, '') === LEAVE_NAME;

/** Stands at the end of the counter in 資訊管理系系辦公室 (管理一館 2F). */
export const LEAVE_CLERK = '系辦助理';
export const LEAVE_ROOM = 'MA213';

export const leaveIntro = (name: string, again: boolean): Line[] => (again ? [
  { who: LEAVE_CLERK, text: `${name}？你的復學手續不是才剛辦好嗎？` },
  { who: '你', text: '我又來了……' },
  { who: LEAVE_CLERK, text: '好吧，休學申請書我都幫你備著了。' },
] : [
  { who: LEAVE_CLERK, text: '同學你好，要辦什麼？' },
  { who: '你', text: '我想辦休學。' },
  { who: LEAVE_CLERK, text: '……咦？你不是才剛入學嗎？你叫什麼名字？' },
  { who: '你', text: `${name}。` },
  { who: LEAVE_CLERK, text: `我查一下……光我們學校就有七個${name}。你是${departmentShort()}的那個吧？` },
  // The counter is 資管系's.
  ...(department() === DEFAULT_DEPARTMENT ? [] : [{ who: LEAVE_CLERK, text: '沒關係，都是管院的，我這邊可以一起幫你辦。' }]),
]);

export const LEAVE_REASONS: { text: string; reply: string }[] = [
  { text: '點名時，總有別人先喊「有」', reply: '七個同名的……好，這個理由我接受。' },
  { text: '想先去看看外面的世界', reply: '真好。出去走走，看完記得回來跟我們說。' },
  { text: '我好像選錯系了', reply: '很多人都這樣想過。休學期間慢慢想，也可以回來問轉系。' },
  { text: '我需要好好休息一下', reply: '辛苦了，休息很重要。想找人聊聊的話，學校的諮商中心也都在。' },
];

export const LEAVE_CLOSING: Line[] = [
  { who: LEAVE_CLERK, text: '好，手續辦完了。學生證先收好，回來的時候還用得到。' },
  { who: LEAVE_CLERK, text: '保重喔，家豪。' },
];

export const LEAVE_ENDING: Line[] = [
  { who: '', text: '你抱著一箱行李走出校門，回頭看了一眼。' },
  { who: '', text: '沒有點名，沒有小考，也沒有人跟你猜拳搶著不付錢。' },
  { who: '', text: '手機響了一聲，是阿凱：「你的床位我們先幫你留著，衣服不要亂丟就好。」' },
];

export const LEAVE_STAY: Line[] = [
  { who: LEAVE_CLERK, text: '沒關係，不用急著決定。想清楚了再來，我都在。' },
];

import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';

/**
 * 系所 the player belongs to, chosen after the name（使用者 2026-12-31：C 校園路牌；目前只開放管理學院）.
 * Kept like the name: only in this browser, never uploaded.
 */
const KEY = 'yfm.department.v1';

export interface College { name: string; open: boolean; departments: readonly string[] }

export const COLLEGES: readonly College[] = [
  { name: '工程學院', open: false, departments: ['工程科技研究所', '電子工程系', '電機工程系', '機械工程系', '營建工程系', '化學工程與材料工程系', '環境與安全衛生工程系'] },
  { name: '管理學院', open: true, departments: ['會計系', '企業管理系', '財務金融系', '資訊管理系', '工業工程與管理系', '工商管理學士學位學程', '高階管理碩士學位學程', '國際管理學士學位學程', '產業經營專業博士學位學程'] },
  { name: '設計學院', open: false, departments: ['設計學研究所', '工業設計系', '視覺傳達設計系', '數位媒體設計系', '創意生活設計系', '建築與室內設計系', '跨域整合設計學士學位學程&設計技優專班'] },
  { name: '人文與科學學院', open: false, departments: ['休閒運動研究所', '材料科技研究所', '科技法律研究所', '漢學應用研究所', '應用外語系', '文化資產維護系'] },
  { name: '智慧科技學院', open: false, departments: ['智慧數據科學研究所', '國際人工智慧管理研究所', '資訊工程系', '前瞻學士學位學程', '智慧製造進修學士學位學程', '智慧機器人學士學位學程'] },
];

/** What saves made before there was a choice belong to. */
export const DEFAULT_DEPARTMENT = '資訊管理系';
/** What students call them; the rest go by their full name. */
const SHORT: Readonly<Record<string, string>> = {
  企業管理系: '企管系', 財務金融系: '財金系', 資訊管理系: '資管系', 工業工程與管理系: '工管系',
  工商管理學士學位學程: '工商管理學程', 高階管理碩士學位學程: '高階管理學程', 國際管理學士學位學程: '國際管理學程', 產業經營專業博士學位學程: '產業經營學程',
};

const OPEN = COLLEGES.filter((c) => c.open).flatMap((c) => c.departments);

function load(): string {
  try {
    const d = localStorage.getItem(KEY) ?? '';
    return OPEN.includes(d) ? d : '';
  } catch {
    return '';
  }
}

/** '' = not chosen yet. */
export const departmentStore = createStore<{ department: string }>(() => ({ department: load() }));

export function setDepartment(department: string): void {
  const d = OPEN.includes(department) ? department : '';
  departmentStore.setState({ department: d });
  try {
    if (d) localStorage.setItem(KEY, d); else localStorage.removeItem(KEY);
  } catch {
    // private mode: it lasts for this session only
  }
}

export const department = (): string => departmentStore.getState().department || DEFAULT_DEPARTMENT;
export const useDepartment = (): string => useStore(departmentStore, (s) => s.department) || DEFAULT_DEPARTMENT;
/** 資管系 for 資訊管理系. */
export const departmentShort = (): string => SHORT[department()] ?? department();
/** 學制 on the student card. */
export const programme = (d: string): string => (d.includes('碩士') ? '碩士班' : d.includes('博士') ? '博士班' : '四年制');
/** The other departments of the same college: the wrong answers when you are asked for yours. */
export const otherDepartments = (): string[] => OPEN.filter((d) => d !== department());

export type AppTab = 'patients' | 'uti' | 'reports' | 'dbsetup';

export interface UserSession {
  username: string;
  fullname: string;
  status: string;
  hospital: string;
}

export interface PatientRecord {
  id?: string | number;
  hn: string;
  fname: string;
  age: number | string | null;
  mobile: string | null;
  edc: string | null;
  notedate: string | null;
  totalresult: 'pre term' | 'term' | '' | null;
}

export interface ScreeningRecord {
  id?: string | number;
  idpreterm: string;
  hn: string;
  fname: string;
  ga: number | string | null;
  gaday: number | string | null;
  ua: 'มีอาการ' | 'ไม่มีอาการ' | '' | null;
  chkua: 'ตรวจ' | 'ไม่ตรวจ' | '' | null;
  resultua: 'post' | 'neg' | 'ไม่ระบุ' | '' | null;
  treat: 'รักษา' | 'ไม่รักษา' | '' | null;
  vinfect: 'infect' | 'ไม่infect' | '' | null;
  pv: 'ทำ' | 'ไม่ทำ' | '' | null;
  treatinfect: 'รักษา' | 'ไม่รักษา' | '' | null;
  visitdate: string | null;
}

export interface TableHealth {
  table: string;
  ok: boolean;
  code?: string;
  message?: string;
  count?: number;
}

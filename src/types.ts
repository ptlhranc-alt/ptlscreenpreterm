export type AppTab =
  | 'patients'
  | 'uti'
  | 'tacl'
  | 'reports'
  | 'tacl_reports'
  | 'edc_reports'
  | 'dbsetup';

export interface UserSession {
  username: string;
  fullname: string;
  status: string;
  hospital: string;
}

export interface HospitalRecord {
  hospital: string;
  type?: string | null;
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
  hospname?: string | null;
  pregab?: 'ติด' | 'ไม่ติด' | '' | null;
  ppreterm?: 'ใช่' | 'ไม่ใช่' | '' | null;
  utrogestan?: 'ได้' | 'ไม่ได้' | '' | null;
  cerctaqe?: 'ทำ' | 'ไม่ทำ' | '' | null;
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

export type CervicalResult = 'ปกติ' | 'สั้น' | 'ไม่ตรวจ';

export interface TaclRecord {
  id?: string | number;
  idtacl: string;
  hn: string;
  fname: string;
  tacl: number | string | null;
  restacl: CervicalResult | '' | null;
  tvcl: number | string | null;
  restvcl: CervicalResult | '' | null;
  servdate: string | null;
}

export interface TableHealth {
  table: string;
  ok: boolean;
  code?: string;
  message?: string;
  count?: number;
}

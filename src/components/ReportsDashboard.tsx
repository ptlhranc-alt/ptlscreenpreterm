import { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  AreaChart,
  Area,
} from 'recharts';
import { Download, Printer, Calendar, BarChart3, AlertTriangle } from 'lucide-react';
import {
  exportToCsv,
  formatDateThai,
  getMonthLabelThai,
  getTodayISO,
  toDateInputValue,
} from '../lib/format';
import type { PatientRecord, ScreeningRecord } from '../types';

interface ReportsDashboardProps {
  patients: PatientRecord[];
  screenings: ScreeningRecord[];
  permissionError: boolean;
  onOpenDbSetup: () => void;
}

interface SummaryGroupItem {
  label: string;
  count: number;
  pct: number;
}

interface SummaryGroup {
  key: string;
  title: string;
  unit: string;
  total: number;
  items: SummaryGroupItem[];
}

const COLORS = {
  preterm: '#d64d84',
  term: '#249176',
  unknown: '#c9b3be',
  roseSoft: '#eb89b0',
  roseLight: '#f6cadc',
  amber: '#d98a2b',
  plum: '#8b4c6b',
};

const AGE_BUCKETS = ['< 20 ปี', '20–24 ปี', '25–29 ปี', '30–34 ปี', '35 ปีขึ้นไป', 'ไม่ระบุ'] as const;

function getAgeBucket(ageVal: number | string | null | undefined): (typeof AGE_BUCKETS)[number] {
  if (ageVal === null || ageVal === undefined || ageVal === '') return 'ไม่ระบุ';
  const n = Number(ageVal);
  if (Number.isNaN(n)) return 'ไม่ระบุ';
  if (n < 20) return '< 20 ปี';
  if (n <= 24) return '20–24 ปี';
  if (n <= 29) return '25–29 ปี';
  if (n <= 34) return '30–34 ปี';
  return '35 ปีขึ้นไป';
}

function buildGroup(
  key: string,
  title: string,
  unit: string,
  labels: string[],
  countsMap: Record<string, number>,
): SummaryGroup {
  const total = labels.reduce((sum, l) => sum + (countsMap[l] || 0), 0);
  const items = labels.map((label) => {
    const count = countsMap[label] || 0;
    return {
      label,
      count,
      pct: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
    };
  });
  return { key, title, unit, total, items };
}

export default function ReportsDashboard({
  patients,
  screenings,
  permissionError,
  onOpenDbSetup,
}: ReportsDashboardProps) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const applyPreset = (preset: 'all' | 'this_month' | '30d' | '90d' | 'this_year') => {
    const today = new Date();
    const toISO = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    if (preset === 'this_month') {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      setStartDate(toISO(start));
      setEndDate(getTodayISO());
      return;
    }
    if (preset === '30d') {
      const start = new Date(today);
      start.setDate(start.getDate() - 29);
      setStartDate(toISO(start));
      setEndDate(getTodayISO());
      return;
    }
    if (preset === '90d') {
      const start = new Date(today);
      start.setDate(start.getDate() - 89);
      setStartDate(toISO(start));
      setEndDate(getTodayISO());
      return;
    }
    if (preset === 'this_year') {
      setStartDate(`${today.getFullYear()}-01-01`);
      setEndDate(getTodayISO());
    }
  };

  // Index tblgen by HN for instant join
  const patientByHn = useMemo(() => {
    const map = new Map<string, PatientRecord>();
    for (const p of patients) {
      map.set(String(p.hn || '').trim(), p);
    }
    return map;
  }, [patients]);

  // Filter screenings strictly by visitdate
  const filteredScreenings = useMemo(() => {
    return screenings.filter((s) => {
      const vd = toDateInputValue(s.visitdate);
      if (startDate && (!vd || vd < startDate)) return false;
      if (endDate && (!vd || vd > endDate)) return false;
      return true;
    });
  }, [screenings, startDate, endDate]);

  // Unique patients present in the filtered screening range
  const uniqueScreenedPatients = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ hn: string; age: number | string | null; totalresult: string }> = [];
    for (const s of filteredScreenings) {
      const hn = String(s.hn || '').trim();
      if (!hn || seen.has(hn)) continue;
      seen.add(hn);
      const p = patientByHn.get(hn);
      list.push({
        hn,
        age: p?.age ?? null,
        totalresult: p?.totalresult || '',
      });
    }
    return list;
  }, [filteredScreenings, patientByHn]);

  // Aggregate metrics & all 8 requested dimensions
  const analytics = useMemo(() => {
    // 1. Unique patient stats from tblgen joined by filtered visitdate (fallback to all tblgen when no date filter & no screenings yet)
    const usePatientSource =
      uniqueScreenedPatients.length > 0
        ? uniqueScreenedPatients
        : !startDate && !endDate
          ? patients.map((p) => ({
              hn: p.hn,
              age: p.age,
              totalresult: p.totalresult || '',
            }))
          : [];

    const ageCounts: Record<string, number> = {};
    const totalResultCounts: Record<string, number> = {};
    const ageByOutcome: Record<string, { age: string; preterm: number; term: number; unknown: number }> = {};
    for (const b of AGE_BUCKETS) {
      ageByOutcome[b] = { age: b, preterm: 0, term: 0, unknown: 0 };
    }

    for (const p of usePatientSource) {
      const bucket = getAgeBucket(p.age);
      ageCounts[bucket] = (ageCounts[bucket] || 0) + 1;

      const outcome =
        p.totalresult === 'pre term'
          ? 'pre term'
          : p.totalresult === 'term'
            ? 'term'
            : 'ยังไม่ระบุ';
      totalResultCounts[outcome] = (totalResultCounts[outcome] || 0) + 1;

      if (outcome === 'pre term') ageByOutcome[bucket].preterm += 1;
      else if (outcome === 'term') ageByOutcome[bucket].term += 1;
      else ageByOutcome[bucket].unknown += 1;
    }

    // 2. Visit-level stats from tblscreenpre
    const uaCounts: Record<string, number> = {};
    const chkuaCounts: Record<string, number> = {};
    const resultUaCounts: Record<string, number> = {};
    const treatCounts: Record<string, number> = {};
    const vinfectCounts: Record<string, number> = {};
    const pvCounts: Record<string, number> = {};
    const treatInfectCounts: Record<string, number> = {};
    const monthlyMap = new Map<string, { ym: string; label: string; visits: number; uaPost: number; vinfect: number }>();

    // Cross-tabulation helper: factor -> { label, preterm, term, unknown }
    const crossRows: Array<{
      group: string;
      factor: string;
      preterm: number;
      term: number;
      unknown: number;
      total: number;
    }> = [];
    const crossMap = new Map<string, (typeof crossRows)[number]>();

    const recordCross = (group: string, factor: string, outcome: 'pre term' | 'term' | 'ยังไม่ระบุ') => {
      const id = `${group}||${factor}`;
      let row = crossMap.get(id);
      if (!row) {
        row = { group, factor, preterm: 0, term: 0, unknown: 0, total: 0 };
        crossMap.set(id, row);
        crossRows.push(row);
      }
      row.total += 1;
      if (outcome === 'pre term') row.preterm += 1;
      else if (outcome === 'term') row.term += 1;
      else row.unknown += 1;
    };

    for (const s of filteredScreenings) {
      const p = patientByHn.get(String(s.hn || '').trim());
      const outcome: 'pre term' | 'term' | 'ยังไม่ระบุ' =
        p?.totalresult === 'pre term'
          ? 'pre term'
          : p?.totalresult === 'term'
            ? 'term'
            : 'ยังไม่ระบุ';

      const uaVal = s.ua === 'มีอาการ' ? 'มีอาการ' : s.ua === 'ไม่มีอาการ' ? 'ไม่มีอาการ' : 'ไม่ระบุ';
      uaCounts[uaVal] = (uaCounts[uaVal] || 0) + 1;
      recordCross('UA', uaVal, outcome);

      const chkUaVal = s.chkua === 'ตรวจ' ? 'ตรวจ' : s.chkua === 'ไม่ตรวจ' ? 'ไม่ตรวจ' : 'ไม่ระบุ';
      chkuaCounts[chkUaVal] = (chkuaCounts[chkUaVal] || 0) + 1;
      recordCross('การตรวจUA', chkUaVal, outcome);

      const resUaVal =
        s.chkua === 'ไม่ตรวจ'
          ? 'ไม่ตรวจUA'
          : s.resultua === 'post'
            ? 'post'
            : s.resultua === 'neg'
              ? 'neg'
              : 'ไม่ระบุ';
      resultUaCounts[resUaVal] = (resultUaCounts[resUaVal] || 0) + 1;
      recordCross('ผลUA', resUaVal, outcome);

      const treatVal =
        s.chkua === 'ไม่ตรวจ'
          ? 'ไม่ตรวจUA'
          : s.resultua === 'neg'
            ? 'neg (ไม่ต้องรักษา)'
            : s.resultua !== 'post'
              ? 'ไม่ระบุผลUA'
              : s.treat === 'รักษา'
                ? 'รักษา'
                : s.treat === 'ไม่รักษา'
                  ? 'ไม่รักษา'
                  : 'ไม่ระบุ';
      treatCounts[treatVal] = (treatCounts[treatVal] || 0) + 1;
      if (s.resultua === 'post') {
        recordCross('การรักษาUA (เฉพาะ post)', s.treat === 'รักษา' ? 'รักษา' : s.treat === 'ไม่รักษา' ? 'ไม่รักษา' : 'ไม่ระบุ', outcome);
      }

      const vinfVal =
        s.vinfect === 'infect' ? 'infect' : s.vinfect === 'ไม่infect' ? 'ไม่infect' : 'ไม่ระบุ';
      vinfectCounts[vinfVal] = (vinfectCounts[vinfVal] || 0) + 1;
      recordCross('Vaginal inf.', vinfVal, outcome);

      const pvVal = s.pv === 'ทำ' ? 'ทำ' : s.pv === 'ไม่ทำ' ? 'ไม่ทำ' : 'ไม่ระบุ';
      pvCounts[pvVal] = (pvCounts[pvVal] || 0) + 1;
      recordCross('PV', pvVal, outcome);

      const tInfVal =
        s.treatinfect === 'รักษา'
          ? 'รักษา'
          : s.treatinfect === 'ไม่รักษา'
            ? 'ไม่รักษา'
            : 'ไม่ระบุ';
      treatInfectCounts[tInfVal] = (treatInfectCounts[tInfVal] || 0) + 1;
      recordCross('การรักษาVaginal inf.', tInfVal, outcome);

      const vd = toDateInputValue(s.visitdate);
      if (vd) {
        const ym = vd.slice(0, 7);
        const existing = monthlyMap.get(ym) || {
          ym,
          label: getMonthLabelThai(ym),
          visits: 0,
          uaPost: 0,
          vinfect: 0,
        };
        existing.visits += 1;
        if (s.resultua === 'post') existing.uaPost += 1;
        if (s.vinfect === 'infect') existing.vinfect += 1;
        monthlyMap.set(ym, existing);
      }
    }

    const groups: SummaryGroup[] = [
      buildGroup('age', 'ช่วงอายุ (age)', 'ราย', [...AGE_BUCKETS], ageCounts),
      buildGroup('totalresult', 'สรุปคลอด (totalresult)', 'ราย', ['pre term', 'term', 'ยังไม่ระบุ'], totalResultCounts),
      buildGroup('ua', 'อาการ UA (ua)', 'ครั้ง', ['มีอาการ', 'ไม่มีอาการ', 'ไม่ระบุ'], uaCounts),
      buildGroup('chkua', 'การตรวจ UA (chkua)', 'ครั้ง', ['ตรวจ', 'ไม่ตรวจ', 'ไม่ระบุ'], chkuaCounts),
      buildGroup('resultua', 'ผล UA (resultua)', 'ครั้ง', ['post', 'neg', 'ไม่ระบุ', 'ไม่ตรวจUA'], resultUaCounts),
      buildGroup('treat', 'การรักษา UA (treat)', 'ครั้ง', ['รักษา', 'ไม่รักษา', 'neg (ไม่ต้องรักษา)', 'ไม่ตรวจUA', 'ไม่ระบุผลUA', 'ไม่ระบุ'], treatCounts),
      buildGroup('vinfect', 'Vaginal inf. (vinfect)', 'ครั้ง', ['infect', 'ไม่infect', 'ไม่ระบุ'], vinfectCounts),
      buildGroup('pv', 'การตรวจ PV (pv)', 'ครั้ง', ['ทำ', 'ไม่ทำ', 'ไม่ระบุ'], pvCounts),
      buildGroup('treatinfect', 'การรักษา Vaginal inf. (treatinfect)', 'ครั้ง', ['รักษา', 'ไม่รักษา', 'ไม่ระบุ'], treatInfectCounts),
    ];

    const outcomePieData = [
      { name: 'pre term', value: totalResultCounts['pre term'] || 0, color: COLORS.preterm },
      { name: 'term', value: totalResultCounts['term'] || 0, color: COLORS.term },
      { name: 'ยังไม่ระบุ', value: totalResultCounts['ยังไม่ระบุ'] || 0, color: COLORS.unknown },
    ].filter((d) => d.value > 0);

    const uaBarData = [
      { category: 'UA อาการ', A: uaCounts['มีอาการ'] || 0, labelA: 'มีอาการ', B: uaCounts['ไม่มีอาการ'] || 0, labelB: 'ไม่มีอาการ' },
      { category: 'ผลUA', A: resultUaCounts['post'] || 0, labelA: 'post', B: resultUaCounts['neg'] || 0, labelB: 'neg' },
      { category: 'การรักษาUA', A: treatCounts['รักษา'] || 0, labelA: 'รักษา', B: treatCounts['ไม่รักษา'] || 0, labelB: 'ไม่รักษา' },
    ];

    const vaginalBarData = [
      { category: 'Vaginal inf.', A: vinfectCounts['infect'] || 0, B: vinfectCounts['ไม่infect'] || 0 },
      { category: 'PV', A: pvCounts['ทำ'] || 0, B: pvCounts['ไม่ทำ'] || 0 },
      { category: 'รักษา V.inf.', A: treatInfectCounts['รักษา'] || 0, B: treatInfectCounts['ไม่รักษา'] || 0 },
    ];

    const monthlyTrend = Array.from(monthlyMap.values()).sort((a, b) => a.ym.localeCompare(b.ym));

    const totalVisits = filteredScreenings.length;
    const uaPostCount = resultUaCounts['post'] || 0;
    const pretermCount = totalResultCounts['pre term'] || 0;
    const knownOutcomeTotal = (totalResultCounts['pre term'] || 0) + (totalResultCounts['term'] || 0);

    return {
      groups,
      outcomePieData,
      ageOutcomeData: AGE_BUCKETS.map((b) => ageByOutcome[b]),
      uaBarData,
      vaginalBarData,
      monthlyTrend,
      crossRows,
      kpis: {
        totalVisits,
        uniquePatients: uniqueScreenedPatients.length,
        totalRegistered: patients.length,
        uaPostCount,
        uaPostRate: totalVisits > 0 ? Math.round((uaPostCount / totalVisits) * 1000) / 10 : 0,
        pretermCount,
        knownOutcomeTotal,
        pretermRate: knownOutcomeTotal > 0 ? Math.round((pretermCount / knownOutcomeTotal) * 1000) / 10 : 0,
      },
      patientSourceNote:
        uniqueScreenedPatients.length > 0
          ? 'อ้างอิงจากผู้รับบริการที่มารับการคัดกรองในช่วงวันที่เลือก'
          : !startDate && !endDate
            ? 'ยังไม่มีรายการคัดกรอง แสดงสรุปจากทะเบียนบุคคลทั้งหมด'
            : 'ไม่มีรายการคัดกรองในช่วงวันที่เลือก',
    };
  }, [filteredScreenings, patients, uniqueScreenedPatients, patientByHn, startDate, endDate]);

  const handleExportCsv = () => {
    const headers = [
      'หมวดข้อมูล',
      'รายการ',
      'จำนวน',
      'หน่วย',
      'ร้อยละ (%)',
    ];
    const rows: Array<Array<string | number>> = [];
    for (const group of analytics.groups) {
      for (const item of group.items) {
        rows.push([group.title, item.label, item.count, group.unit, item.pct]);
      }
    }
    const suffix = startDate || endDate ? `${startDate || 'start'}_to_${endDate || 'end'}` : 'all';
    exportToCsv(`preterm_report_${suffix}.csv`, headers, rows);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#2f1f27]">
            รายงานสรุปผลการคัดกรอง
          </h2>
          <p className="mt-1 text-sm text-[#7f6372]">
            วิเคราะห์ข้อมูลร่วมจาก tblgen และ tblscreenpre ตามช่วงวันที่รับบริการ (visitdate)
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[42px] px-4 rounded-xl bg-white border border-[#efd4df] text-sm font-medium text-[#593f4c] hover:bg-[#fff5f9] flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            ส่งออก CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[42px] px-4 rounded-xl btn-primary-gradient text-sm font-medium flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            พิมพ์รายงาน
          </button>
        </div>
      </div>

      {/* Permission Error Banner */}
      {permissionError && (
        <div className="rounded-2xl bg-[#fff1f4] border border-[#f5c4d2] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#c83e63] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#7a1e3c]">
                ไม่สามารถดึงข้อมูลบางตารางได้เนื่องจากยังไม่ได้เปิดสิทธิ์ใน Supabase
              </p>
              <p className="text-xs text-[#8f3f58] mt-0.5">
                กรุณารันคำสั่ง SQL เปิดสิทธิ์และตั้งค่า Row Level Security (RLS) เพื่อให้รายงานแสดงผลครบถ้วน
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenDbSetup}
            className="min-h-[40px] px-4 rounded-xl bg-white border border-[#e7b2c3] text-sm font-medium text-[#9b2956] hover:bg-[#fff8fa] cursor-pointer whitespace-nowrap shrink-0"
          >
            ดูคำสั่ง SQL
          </button>
        </div>
      )}

      {/* Date Range Filter */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-lg">
            <div>
              <label htmlFor="r-start" className="block text-xs font-medium text-[#593f4c] mb-1">
                ตั้งแต่วันที่ (visitdate)
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[#a08694] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="r-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#fffafd] border border-[#efd4df] text-sm text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="r-end" className="block text-xs font-medium text-[#593f4c] mb-1">
                ถึงวันที่ (visitdate)
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[#a08694] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="r-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#fffafd] border border-[#efd4df] text-sm text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 no-print">
            {[
              { id: 'all', label: 'ทั้งหมด' },
              { id: 'this_month', label: 'เดือนนี้' },
              { id: '30d', label: '30 วันล่าสุด' },
              { id: '90d', label: '90 วันล่าสุด' },
              { id: 'this_year', label: 'ปีนี้' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id as Parameters<typeof applyPreset>[0])}
                className="min-h-[38px] px-3 rounded-xl bg-[#faedf3] hover:bg-[#f5dce7] text-xs font-medium text-[#6b4658] whitespace-nowrap cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <p className="text-xs text-[#7f6372]">
          ช่วงข้อมูล:{' '}
          {startDate || endDate
            ? `${startDate ? formatDateThai(startDate) : 'เริ่มต้น'} ถึง ${endDate ? formatDateThai(endDate) : 'ปัจจุบัน'}`
            : 'ทั้งหมดในระบบ'}{' '}
          <span aria-hidden="true">·</span> {analytics.patientSourceNote}
        </p>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#7f6372]">การคัดกรองทั้งหมด</p>
          <p className="mt-2 font-display text-3xl font-semibold text-[#2f1f27] tabular-nums">
            {analytics.kpis.totalVisits.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#8e7482]">ครั้ง (tblscreenpre)</p>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#7f6372]">ผู้รับบริการที่คัดกรอง</p>
          <p className="mt-2 font-display text-3xl font-semibold text-[#2f1f27] tabular-nums">
            {analytics.kpis.uniquePatients.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#8e7482] tabular-nums">
            จากทะเบียนทั้งหมด {analytics.kpis.totalRegistered.toLocaleString()} ราย
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#7f6372]">ผล UA post</p>
          <p className="mt-2 font-display text-3xl font-semibold text-[#c83e63] tabular-nums">
            {analytics.kpis.uaPostCount.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#8e7482] tabular-nums">
            ร้อยละ {analytics.kpis.uaPostRate}% ของการตรวจ
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#7f6372]">คลอดก่อนกำหนด (pre term)</p>
          <p className="mt-2 font-display text-3xl font-semibold text-[#9b2956] tabular-nums">
            {analytics.kpis.pretermCount.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#8e7482] tabular-nums">
            ร้อยละ {analytics.kpis.pretermRate}% (จาก {analytics.kpis.knownOutcomeTotal} รายที่ระบุผล)
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      {analytics.kpis.totalVisits === 0 && patients.length === 0 ? (
        <div className="surface-card rounded-2xl py-16 text-center px-4">
          <BarChart3 className="w-10 h-10 text-[#d8b4c4] mx-auto mb-3" strokeWidth={1.5} />
          <p className="text-sm font-medium text-[#593f4c]">
            ยังไม่มีข้อมูลสำหรับสร้างกราฟรายงาน
          </p>
          <p className="text-xs text-[#8e7482] mt-1">
            เพิ่มข้อมูลในเมนูทะเบียนบุคคล และติดตาม UTI เพื่อเริ่มดูรายงานสรุป
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Donut: totalresult */}
            <div className="surface-card rounded-2xl p-5 lg:col-span-5 flex flex-col">
              <h3 className="font-display text-base font-semibold text-[#2f1f27]">
                สรุปผลการคลอด (totalresult)
              </h3>
              <p className="text-xs text-[#7f6372] mt-0.5">สัดส่วน pre term, term และยังไม่ระบุ</p>
              <div className="h-[260px] mt-4">
                {analytics.outcomePieData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-[#8e7482]">
                    ไม่มีข้อมูลในช่วงวันที่เลือก
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={analytics.outcomePieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={58}
                        outerRadius={90}
                        paddingAngle={3}
                      >
                        {analytics.outcomePieData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: unknown) => [`${value} ราย`, 'จำนวน']}
                        contentStyle={{
                          borderRadius: '12px',
                          border: '1px solid #f2d5e2',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Stacked Bar: age vs totalresult */}
            <div className="surface-card rounded-2xl p-5 lg:col-span-7 flex flex-col">
              <h3 className="font-display text-base font-semibold text-[#2f1f27]">
                การกระจายตามช่วงอายุ (age) และผลคลอด
              </h3>
              <p className="text-xs text-[#7f6372] mt-0.5">
                เปรียบเทียบจำนวนผู้รับบริการในแต่ละช่วงอายุจำแนกตามสรุปคลอด
              </p>
              <div className="h-[260px] mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.ageOutcomeData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f2e1e8" vertical={false} />
                    <XAxis dataKey="age" tick={{ fontSize: 12, fill: '#593f4c' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#7f6372' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #f2d5e2',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="preterm" name="pre term" stackId="a" fill={COLORS.preterm} radius={[0, 0, 0, 0]} />
                    <Bar dataKey="term" name="term" stackId="a" fill={COLORS.term} />
                    <Bar dataKey="unknown" name="ยังไม่ระบุ" stackId="a" fill={COLORS.unknown} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* UA / ResultUA / Treat */}
            <div className="surface-card rounded-2xl p-5">
              <h3 className="font-display text-base font-semibold text-[#2f1f27]">
                สรุปการคัดกรอง UA และการรักษา (ua, resultua, treat)
              </h3>
              <p className="text-xs text-[#7f6372] mt-0.5">
                เปรียบเทียบจำนวนครั้ง: มีอาการ/ไม่มีอาการ · post/neg · รักษา/ไม่รักษา
              </p>
              <div className="h-[250px] mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.uaBarData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f2e1e8" vertical={false} />
                    <XAxis dataKey="category" tick={{ fontSize: 12, fill: '#593f4c' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#7f6372' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #f2d5e2',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="A" name="มีอาการ / post / รักษา" fill={COLORS.preterm} radius={[6, 6, 0, 0]} />
                    <Bar dataKey="B" name="ไม่มีอาการ / neg / ไม่รักษา" fill={COLORS.term} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Vaginal inf / PV / Treatinfect */}
            <div className="surface-card rounded-2xl p-5">
              <h3 className="font-display text-base font-semibold text-[#2f1f27]">
                Vaginal inf., PV และการรักษา (vinfect, pv, treatinfect)
              </h3>
              <p className="text-xs text-[#7f6372] mt-0.5">
                เปรียบเทียบจำนวนครั้ง: infect/ไม่infect · ทำ/ไม่ทำ · รักษา/ไม่รักษา
              </p>
              <div className="h-[250px] mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.vaginalBarData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f2e1e8" vertical={false} />
                    <XAxis dataKey="category" tick={{ fontSize: 12, fill: '#593f4c' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#7f6372' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #f2d5e2',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="A" name="infect / ทำ / รักษา" fill={COLORS.plum} radius={[6, 6, 0, 0]} />
                    <Bar dataKey="B" name="ไม่infect / ไม่ทำ / ไม่รักษา" fill={COLORS.roseLight} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Monthly Trend */}
          {analytics.monthlyTrend.length > 0 && (
            <div className="surface-card rounded-2xl p-5">
              <h3 className="font-display text-base font-semibold text-[#2f1f27]">
                แนวโน้มจำนวนการคัดกรองรายเดือน (visitdate)
              </h3>
              <p className="text-xs text-[#7f6372] mt-0.5">
                เทียบจำนวนการคัดกรองทั้งหมดกับผล UA post และ Vaginal infect รายเดือน
              </p>
              <div className="h-[250px] mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics.monthlyTrend} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                    <defs>
                      <linearGradient id="visitGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#d64d84" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#d64d84" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f2e1e8" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#593f4c' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#7f6372' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #f2d5e2',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Area
                      type="monotone"
                      dataKey="visits"
                      name="คัดกรองทั้งหมด"
                      stroke="#d64d84"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#visitGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="uaPost"
                      name="ผลUA post"
                      stroke="#d98a2b"
                      strokeWidth={2}
                      fillOpacity={0}
                    />
                    <Area
                      type="monotone"
                      dataKey="vinfect"
                      name="Vaginal infect"
                      stroke="#8b4c6b"
                      strokeWidth={2}
                      fillOpacity={0}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Detailed Summary Tables for All 8 Categories */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {analytics.groups.map((group) => (
              <div key={group.key} className="surface-card rounded-2xl p-5">
                <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[#f0dae3]">
                  <h3 className="font-display text-sm font-semibold text-[#2f1f27]">
                    {group.title}
                  </h3>
                  <span className="text-xs text-[#7f6372] tabular-nums">
                    รวม {group.total.toLocaleString()} {group.unit}
                  </span>
                </div>
                <table className="w-full text-left border-collapse mt-2">
                  <thead>
                    <tr className="text-[11px] font-medium text-[#8e7482] border-b border-[#f6e7ee]">
                      <th className="py-2 pr-2">รายการ</th>
                      <th className="py-2 px-2 text-right">จำนวน</th>
                      <th className="py-2 pl-2 text-right">ร้อยละ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f8ecf2] text-sm">
                    {group.items.map((item) => (
                      <tr key={item.label}>
                        <td className="py-2.5 pr-2 text-[#2f1f27]">
                          <div className="flex flex-col gap-1">
                            <span>{item.label}</span>
                            <div className="w-full h-1.5 rounded-full bg-[#f8e9f0] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-[#eb85ae] to-[#d64d84]"
                                style={{ width: `${Math.min(100, item.pct)}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-[#593f4c] align-top">
                          {item.count.toLocaleString()}
                        </td>
                        <td className="py-2.5 pl-2 text-right tabular-nums font-medium text-[#9b2956] align-top">
                          {item.pct.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>

          {/* Cross-Tabulation Risk Factors vs Birth Outcome */}
          {analytics.crossRows.length > 0 && (
            <div className="surface-card rounded-2xl p-5 sm:p-6">
              <div className="mb-3">
                <h3 className="font-display text-base font-semibold text-[#2f1f27]">
                  ตารางไขว้: ปัจจัยการคัดกรองเทียบกับสรุปผลการคลอด (tblscreenpre × tblgen)
                </h3>
                <p className="text-xs text-[#7f6372] mt-0.5">
                  นับจำนวนครั้งการตรวจจำแนกตามผลสรุปคลอดของผู้รับบริการ (pre term / term / ยังไม่ระบุ)
                </p>
              </div>
              <div className="overflow-x-auto -mx-2 px-2">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#f0dae3] text-xs font-medium text-[#7f6372]">
                      <th className="py-2.5 px-2.5 whitespace-nowrap">หมวด</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">ค่าข้อมูล</th>
                      <th className="py-2.5 px-2.5 text-right whitespace-nowrap">pre term</th>
                      <th className="py-2.5 px-2.5 text-right whitespace-nowrap">term</th>
                      <th className="py-2.5 px-2.5 text-right whitespace-nowrap">ยังไม่ระบุ</th>
                      <th className="py-2.5 px-2.5 text-right whitespace-nowrap">รวม</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f6e7ee] text-sm tabular-nums">
                    {analytics.crossRows.map((row) => (
                      <tr key={`${row.group}-${row.factor}`} className="hover:bg-[#fff7fa]">
                        <td className="py-2.5 px-2.5 text-xs text-[#7f6372] whitespace-nowrap">
                          {row.group}
                        </td>
                        <td className="py-2.5 px-2.5 font-medium text-[#2f1f27] whitespace-nowrap">
                          {row.factor}
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-[#c83e63] font-medium">
                          {row.preterm}
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-[#1e846b] font-medium">
                          {row.term}
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-[#8e7482]">{row.unknown}</td>
                        <td className="py-2.5 px-2.5 text-right font-semibold text-[#2f1f27]">
                          {row.total}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

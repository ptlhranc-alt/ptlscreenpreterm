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
  evaluateCervicalLength,
  exportToCsv,
  formatDateThai,
  getMonthLabelThai,
  getTodayISO,
  toDateInputValue,
} from '../lib/format';
import type { TaclRecord } from '../types';

interface TaclReportsProps {
  records: TaclRecord[];
  permissionError: boolean;
  onOpenDbSetup: () => void;
}

const COLORS = {
  normal: '#249176',
  short: '#d64d84',
  notChecked: '#c9b3be',
  taclBar: '#d64d84',
  tvclBar: '#8b4c6b',
};

const LENGTH_BINS = ['< 2.0 ซม.', '2.0–2.49 ซม.', '2.5–2.99 ซม.', '≥ 3.0 ซม.', 'ไม่ตรวจ'] as const;

function getLengthBin(rawValue: number | string | null | undefined): (typeof LENGTH_BINS)[number] {
  if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') {
    return 'ไม่ตรวจ';
  }
  const n = Number(rawValue);
  if (Number.isNaN(n)) return 'ไม่ตรวจ';
  if (n < 2.0) return '< 2.0 ซม.';
  if (n < 2.5) return '2.0–2.49 ซม.';
  if (n < 3.0) return '2.5–2.99 ซม.';
  return '≥ 3.0 ซม.';
}

function calcStats(values: number[]) {
  if (values.length === 0) return { count: 0, avg: null as number | null, min: null as number | null, max: null as number | null };
  const sum = values.reduce((a, b) => a + b, 0);
  return {
    count: values.length,
    avg: Math.round((sum / values.length) * 100) / 100,
    min: Math.round(Math.min(...values) * 100) / 100,
    max: Math.round(Math.max(...values) * 100) / 100,
  };
}

export default function TaclReports({
  records,
  permissionError,
  onOpenDbSetup,
}: TaclReportsProps) {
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
      setStartDate(toISO(new Date(today.getFullYear(), today.getMonth(), 1)));
      setEndDate(getTodayISO());
      return;
    }
    if (preset === '30d') {
      const s = new Date(today);
      s.setDate(s.getDate() - 29);
      setStartDate(toISO(s));
      setEndDate(getTodayISO());
      return;
    }
    if (preset === '90d') {
      const s = new Date(today);
      s.setDate(s.getDate() - 89);
      setStartDate(toISO(s));
      setEndDate(getTodayISO());
      return;
    }
    if (preset === 'this_year') {
      setStartDate(`${today.getFullYear()}-01-01`);
      setEndDate(getTodayISO());
    }
  };

  // Filter strictly by servdate
  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      const sd = toDateInputValue(r.servdate);
      if (startDate && (!sd || sd < startDate)) return false;
      if (endDate && (!sd || sd > endDate)) return false;
      return true;
    });
  }, [records, startDate, endDate]);

  const analytics = useMemo(() => {
    const restaclCounts: Record<'ปกติ' | 'สั้น' | 'ไม่ตรวจ', number> = {
      ปกติ: 0,
      สั้น: 0,
      ไม่ตรวจ: 0,
    };
    const restvclCounts: Record<'ปกติ' | 'สั้น' | 'ไม่ตรวจ', number> = {
      ปกติ: 0,
      สั้น: 0,
      ไม่ตรวจ: 0,
    };
    const taclBinCounts: Record<string, number> = {};
    const tvclBinCounts: Record<string, number> = {};
    const taclNums: number[] = [];
    const tvclNums: number[] = [];
    const crossMatrix: Record<string, Record<string, number>> = {
      ปกติ: { ปกติ: 0, สั้น: 0, ไม่ตรวจ: 0 },
      สั้น: { ปกติ: 0, สั้น: 0, ไม่ตรวจ: 0 },
      ไม่ตรวจ: { ปกติ: 0, สั้น: 0, ไม่ตรวจ: 0 },
    };
    const monthlyMap = new Map<string, { ym: string; label: string; total: number; taclShort: number; tvclShort: number }>();

    for (const r of filteredRecords) {
      const rTacl =
        r.restacl === 'ปกติ' || r.restacl === 'สั้น' || r.restacl === 'ไม่ตรวจ'
          ? r.restacl
          : evaluateCervicalLength(r.tacl);
      const rTvcl =
        r.restvcl === 'ปกติ' || r.restvcl === 'สั้น' || r.restvcl === 'ไม่ตรวจ'
          ? r.restvcl
          : evaluateCervicalLength(r.tvcl);

      restaclCounts[rTacl] += 1;
      restvclCounts[rTvcl] += 1;
      crossMatrix[rTacl][rTvcl] += 1;

      const bTacl = getLengthBin(r.tacl);
      const bTvcl = getLengthBin(r.tvcl);
      taclBinCounts[bTacl] = (taclBinCounts[bTacl] || 0) + 1;
      tvclBinCounts[bTvcl] = (tvclBinCounts[bTvcl] || 0) + 1;

      if (r.tacl !== null && r.tacl !== undefined && String(r.tacl).trim() !== '') {
        const n = Number(r.tacl);
        if (!Number.isNaN(n)) taclNums.push(n);
      }
      if (r.tvcl !== null && r.tvcl !== undefined && String(r.tvcl).trim() !== '') {
        const n = Number(r.tvcl);
        if (!Number.isNaN(n)) tvclNums.push(n);
      }

      const sd = toDateInputValue(r.servdate);
      if (sd) {
        const ym = sd.slice(0, 7);
        const existing = monthlyMap.get(ym) || {
          ym,
          label: getMonthLabelThai(ym),
          total: 0,
          taclShort: 0,
          tvclShort: 0,
        };
        existing.total += 1;
        if (rTacl === 'สั้น') existing.taclShort += 1;
        if (rTvcl === 'สั้น') existing.tvclShort += 1;
        monthlyMap.set(ym, existing);
      }
    }

    const total = filteredRecords.length;
    const pct = (n: number) => (total > 0 ? Math.round((n / total) * 1000) / 10 : 0);

    const restaclPie = [
      { name: 'ปกติ', value: restaclCounts['ปกติ'], color: COLORS.normal },
      { name: 'สั้น', value: restaclCounts['สั้น'], color: COLORS.short },
      { name: 'ไม่ตรวจ', value: restaclCounts['ไม่ตรวจ'], color: COLORS.notChecked },
    ].filter((d) => d.value > 0);

    const restvclPie = [
      { name: 'ปกติ', value: restvclCounts['ปกติ'], color: COLORS.normal },
      { name: 'สั้น', value: restvclCounts['สั้น'], color: COLORS.short },
      { name: 'ไม่ตรวจ', value: restvclCounts['ไม่ตรวจ'], color: COLORS.notChecked },
    ].filter((d) => d.value > 0);

    const rangeBarData = LENGTH_BINS.map((bin) => ({
      bin,
      tacl: taclBinCounts[bin] || 0,
      tvcl: tvclBinCounts[bin] || 0,
    }));

    const taclStats = calcStats(taclNums);
    const tvclStats = calcStats(tvclNums);
    const monthlyTrend = Array.from(monthlyMap.values()).sort((a, b) => a.ym.localeCompare(b.ym));

    return {
      total,
      pct,
      restaclCounts,
      restvclCounts,
      taclBinCounts,
      tvclBinCounts,
      restaclPie,
      restvclPie,
      rangeBarData,
      taclStats,
      tvclStats,
      crossMatrix,
      monthlyTrend,
    };
  }, [filteredRecords]);

  const handleExportCsv = () => {
    const headers = ['หมวดข้อมูล', 'รายการ', 'จำนวน (ครั้ง)', 'ร้อยละ (%)'];
    const rows: Array<Array<string | number>> = [];
    for (const label of ['ปกติ', 'สั้น', 'ไม่ตรวจ'] as const) {
      rows.push(['แปลผลTACL (restacl)', label, analytics.restaclCounts[label], analytics.pct(analytics.restaclCounts[label])]);
    }
    for (const label of ['ปกติ', 'สั้น', 'ไม่ตรวจ'] as const) {
      rows.push(['แปลผลTVCL (restvcl)', label, analytics.restvclCounts[label], analytics.pct(analytics.restvclCounts[label])]);
    }
    for (const bin of LENGTH_BINS) {
      rows.push(['ช่วงค่า TACL (tacl)', bin, analytics.taclBinCounts[bin] || 0, analytics.pct(analytics.taclBinCounts[bin] || 0)]);
    }
    for (const bin of LENGTH_BINS) {
      rows.push(['ช่วงค่า TVCL (tvcl)', bin, analytics.tvclBinCounts[bin] || 0, analytics.pct(analytics.tvclBinCounts[bin] || 0)]);
    }
    const suffix = startDate || endDate ? `${startDate || 'start'}_to_${endDate || 'end'}` : 'all';
    exportToCsv(`tacl_report_${suffix}.csv`, headers, rows);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#2f1f27]">
            รายงานผล TACL
          </h2>
          <p className="mt-1 text-sm text-[#7f6372]">
            สรุปข้อมูล tacl, restacl, tvcl และ restvcl ตามช่วงวันที่รับบริการ (servdate)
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
                ไม่สามารถดึงข้อมูลจากตาราง public.tbltacl ได้
              </p>
              <p className="text-xs text-[#8f3f58] mt-0.5">
                กรุณารันคำสั่ง SQL เปิดสิทธิ์และตั้งค่า Row Level Security (RLS) ใน Supabase SQL Editor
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

      {/* Date Range Picker (servdate) */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-lg">
            <div>
              <label htmlFor="tr-start" className="block text-xs font-medium text-[#593f4c] mb-1">
                ตั้งแต่วันที่ (servdate)
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[#a08694] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="tr-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#fffafd] border border-[#efd4df] text-sm text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="tr-end" className="block text-xs font-medium text-[#593f4c] mb-1">
                ถึงวันที่ (servdate)
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[#a08694] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="tr-end"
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
            : 'ทั้งหมดในระบบ'}
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#7f6372]">จำนวนการตรวจทั้งหมด</p>
          <p className="mt-2 font-display text-3xl font-semibold text-[#2f1f27] tabular-nums">
            {analytics.total.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#8e7482]">ครั้ง (tbltacl)</p>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#7f6372]">TACL สั้น (&lt; 2.5)</p>
          <p className="mt-2 font-display text-3xl font-semibold text-[#c83e63] tabular-nums">
            {analytics.restaclCounts['สั้น'].toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#8e7482] tabular-nums">
            ร้อยละ {analytics.pct(analytics.restaclCounts['สั้น'])}%
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#7f6372]">TVCL สั้น (&lt; 2.5)</p>
          <p className="mt-2 font-display text-3xl font-semibold text-[#9b2956] tabular-nums">
            {analytics.restvclCounts['สั้น'].toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#8e7482] tabular-nums">
            ร้อยละ {analytics.pct(analytics.restvclCounts['สั้น'])}%
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#7f6372]">ค่าเฉลี่ย TACL / TVCL</p>
          <p className="mt-2 font-display text-2xl font-semibold text-[#2f1f27] tabular-nums">
            {analytics.taclStats.avg !== null ? analytics.taclStats.avg.toFixed(2) : '—'}
            <span className="text-[#c9b3be] mx-1.5">/</span>
            {analytics.tvclStats.avg !== null ? analytics.tvclStats.avg.toFixed(2) : '—'}
          </p>
          <p className="mt-1 text-xs text-[#8e7482] tabular-nums">
            ซม. (ตรวจ {analytics.taclStats.count} / {analytics.tvclStats.count} ครั้ง)
          </p>
        </div>
      </div>

      {analytics.total === 0 ? (
        <div className="surface-card rounded-2xl py-16 text-center px-4">
          <BarChart3 className="w-10 h-10 text-[#d8b4c4] mx-auto mb-3" strokeWidth={1.5} />
          <p className="text-sm font-medium text-[#593f4c]">
            ยังไม่มีข้อมูลการตรวจ TACL ในช่วงวันที่เลือก
          </p>
          <p className="text-xs text-[#8e7482] mt-1">
            เพิ่มข้อมูลในเมนูตรวจ TACL หรือปรับช่วงวันที่ servdate เพื่อดูรายงาน
          </p>
        </div>
      ) : (
        <>
          {/* Pie Charts for restacl & restvcl */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="surface-card rounded-2xl p-5">
              <h3 className="font-display text-base font-semibold text-[#2f1f27]">
                แปลผล TACL (restacl)
              </h3>
              <p className="text-xs text-[#7f6372] mt-0.5">สัดส่วน ปกติ / สั้น / ไม่ตรวจ</p>
              <div className="h-[250px] mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.restaclPie}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={88}
                      paddingAngle={3}
                    >
                      {analytics.restaclPie.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: unknown) => [`${value} ครั้ง`, 'จำนวน']}
                      contentStyle={{ borderRadius: '12px', border: '1px solid #f2d5e2', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="surface-card rounded-2xl p-5">
              <h3 className="font-display text-base font-semibold text-[#2f1f27]">
                แปลผล TVCL (restvcl)
              </h3>
              <p className="text-xs text-[#7f6372] mt-0.5">สัดส่วน ปกติ / สั้น / ไม่ตรวจ</p>
              <div className="h-[250px] mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.restvclPie}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={88}
                      paddingAngle={3}
                    >
                      {analytics.restvclPie.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: unknown) => [`${value} ครั้ง`, 'จำนวน']}
                      contentStyle={{ borderRadius: '12px', border: '1px solid #f2d5e2', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Bar Chart comparing TACL vs TVCL ranges */}
          <div className="surface-card rounded-2xl p-5">
            <h3 className="font-display text-base font-semibold text-[#2f1f27]">
              การกระจายช่วงค่าการวัด TACL และ TVCL (ซม.)
            </h3>
            <p className="text-xs text-[#7f6372] mt-0.5">
              เปรียบเทียบจำนวนครั้งในแต่ละช่วงความยาวปากมดลูก
            </p>
            <div className="h-[260px] mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.rangeBarData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f2e1e8" vertical={false} />
                  <XAxis dataKey="bin" tick={{ fontSize: 12, fill: '#593f4c' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#7f6372' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ borderRadius: '12px', border: '1px solid #f2d5e2', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="tacl" name="TACL (tacl)" fill={COLORS.taclBar} radius={[6, 6, 0, 0]} />
                  <Bar dataKey="tvcl" name="TVCL (tvcl)" fill={COLORS.tvclBar} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Monthly Trend */}
          {analytics.monthlyTrend.length > 0 && (
            <div className="surface-card rounded-2xl p-5">
              <h3 className="font-display text-base font-semibold text-[#2f1f27]">
                แนวโน้มการตรวจ TACL / TVCL รายเดือน (servdate)
              </h3>
              <p className="text-xs text-[#7f6372] mt-0.5">
                จำนวนการตรวจทั้งหมดเทียบกับผลสั้น (&lt; 2.5 ซม.) รายเดือน
              </p>
              <div className="h-[250px] mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics.monthlyTrend} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                    <defs>
                      <linearGradient id="taclGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#d64d84" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#d64d84" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f2e1e8" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#593f4c' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#7f6372' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{ borderRadius: '12px', border: '1px solid #f2d5e2', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Area type="monotone" dataKey="total" name="ตรวจทั้งหมด" stroke="#d64d84" strokeWidth={2} fillOpacity={1} fill="url(#taclGrad)" />
                    <Area type="monotone" dataKey="taclShort" name="TACL สั้น" stroke="#d98a2b" strokeWidth={2} fillOpacity={0} />
                    <Area type="monotone" dataKey="tvclShort" name="TVCL สั้น" stroke="#8b4c6b" strokeWidth={2} fillOpacity={0} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Summary Tables for all 4 fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* restacl table */}
            <div className="surface-card rounded-2xl p-5">
              <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[#f0dae3]">
                <h3 className="font-display text-sm font-semibold text-[#2f1f27]">
                  แปลผล TACL (restacl)
                </h3>
                <span className="text-xs text-[#7f6372] tabular-nums">รวม {analytics.total} ครั้ง</span>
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
                  {(['ปกติ', 'สั้น', 'ไม่ตรวจ'] as const).map((label) => {
                    const count = analytics.restaclCounts[label];
                    const p = analytics.pct(count);
                    return (
                      <tr key={label}>
                        <td className="py-2.5 pr-2 text-[#2f1f27]">
                          <div className="flex flex-col gap-1">
                            <span>{label}</span>
                            <div className="w-full h-1.5 rounded-full bg-[#f8e9f0] overflow-hidden">
                              <div className="h-full rounded-full bg-gradient-to-r from-[#eb85ae] to-[#d64d84]" style={{ width: `${p}%` }} />
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-[#593f4c] align-top">{count}</td>
                        <td className="py-2.5 pl-2 text-right tabular-nums font-medium text-[#9b2956] align-top">{p.toFixed(1)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* restvcl table */}
            <div className="surface-card rounded-2xl p-5">
              <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[#f0dae3]">
                <h3 className="font-display text-sm font-semibold text-[#2f1f27]">
                  แปลผล TVCL (restvcl)
                </h3>
                <span className="text-xs text-[#7f6372] tabular-nums">รวม {analytics.total} ครั้ง</span>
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
                  {(['ปกติ', 'สั้น', 'ไม่ตรวจ'] as const).map((label) => {
                    const count = analytics.restvclCounts[label];
                    const p = analytics.pct(count);
                    return (
                      <tr key={label}>
                        <td className="py-2.5 pr-2 text-[#2f1f27]">
                          <div className="flex flex-col gap-1">
                            <span>{label}</span>
                            <div className="w-full h-1.5 rounded-full bg-[#f8e9f0] overflow-hidden">
                              <div className="h-full rounded-full bg-gradient-to-r from-[#b8829d] to-[#8b4c6b]" style={{ width: `${p}%` }} />
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-[#593f4c] align-top">{count}</td>
                        <td className="py-2.5 pl-2 text-right tabular-nums font-medium text-[#9b2956] align-top">{p.toFixed(1)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* tacl distribution table */}
            <div className="surface-card rounded-2xl p-5">
              <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[#f0dae3]">
                <h3 className="font-display text-sm font-semibold text-[#2f1f27]">
                  ช่วงค่า TACL (tacl)
                </h3>
                <span className="text-xs text-[#7f6372] tabular-nums">
                  {analytics.taclStats.min !== null
                    ? `ต่ำสุด ${analytics.taclStats.min} · สูงสุด ${analytics.taclStats.max} · เฉลี่ย ${analytics.taclStats.avg}`
                    : 'ยังไม่มีค่าตัวเลข'}
                </span>
              </div>
              <table className="w-full text-left border-collapse mt-2">
                <thead>
                  <tr className="text-[11px] font-medium text-[#8e7482] border-b border-[#f6e7ee]">
                    <th className="py-2 pr-2">ช่วงค่า (ซม.)</th>
                    <th className="py-2 px-2 text-right">จำนวน</th>
                    <th className="py-2 pl-2 text-right">ร้อยละ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f8ecf2] text-sm">
                  {LENGTH_BINS.map((bin) => {
                    const count = analytics.taclBinCounts[bin] || 0;
                    const p = analytics.pct(count);
                    return (
                      <tr key={bin}>
                        <td className="py-2.5 pr-2 text-[#2f1f27]">{bin}</td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-[#593f4c]">{count}</td>
                        <td className="py-2.5 pl-2 text-right tabular-nums font-medium text-[#9b2956]">{p.toFixed(1)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* tvcl distribution table */}
            <div className="surface-card rounded-2xl p-5">
              <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[#f0dae3]">
                <h3 className="font-display text-sm font-semibold text-[#2f1f27]">
                  ช่วงค่า TVCL (tvcl)
                </h3>
                <span className="text-xs text-[#7f6372] tabular-nums">
                  {analytics.tvclStats.min !== null
                    ? `ต่ำสุด ${analytics.tvclStats.min} · สูงสุด ${analytics.tvclStats.max} · เฉลี่ย ${analytics.tvclStats.avg}`
                    : 'ยังไม่มีค่าตัวเลข'}
                </span>
              </div>
              <table className="w-full text-left border-collapse mt-2">
                <thead>
                  <tr className="text-[11px] font-medium text-[#8e7482] border-b border-[#f6e7ee]">
                    <th className="py-2 pr-2">ช่วงค่า (ซม.)</th>
                    <th className="py-2 px-2 text-right">จำนวน</th>
                    <th className="py-2 pl-2 text-right">ร้อยละ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f8ecf2] text-sm">
                  {LENGTH_BINS.map((bin) => {
                    const count = analytics.tvclBinCounts[bin] || 0;
                    const p = analytics.pct(count);
                    return (
                      <tr key={bin}>
                        <td className="py-2.5 pr-2 text-[#2f1f27]">{bin}</td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-[#593f4c]">{count}</td>
                        <td className="py-2.5 pl-2 text-right tabular-nums font-medium text-[#9b2956]">{p.toFixed(1)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cross-tab restacl x restvcl */}
          <div className="surface-card rounded-2xl p-5 sm:p-6">
            <h3 className="font-display text-base font-semibold text-[#2f1f27] mb-3">
              ตารางเปรียบเทียบผล แปลผลTACL (restacl) × แปลผลTVCL (restvcl)
            </h3>
            <div className="overflow-x-auto -mx-2 px-2">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#f0dae3] text-xs font-medium text-[#7f6372]">
                    <th className="py-2.5 px-3">restacl \ restvcl</th>
                    <th className="py-2.5 px-3 text-right">ปกติ</th>
                    <th className="py-2.5 px-3 text-right">สั้น</th>
                    <th className="py-2.5 px-3 text-right">ไม่ตรวจ</th>
                    <th className="py-2.5 px-3 text-right">รวม</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f6e7ee] text-sm tabular-nums">
                  {(['ปกติ', 'สั้น', 'ไม่ตรวจ'] as const).map((rowKey) => {
                    const row = analytics.crossMatrix[rowKey];
                    const rowTotal = row['ปกติ'] + row['สั้น'] + row['ไม่ตรวจ'];
                    return (
                      <tr key={rowKey} className="hover:bg-[#fff7fa]">
                        <td className="py-2.5 px-3 font-medium text-[#2f1f27]">{rowKey}</td>
                        <td className="py-2.5 px-3 text-right text-[#1e846b] font-medium">{row['ปกติ']}</td>
                        <td className="py-2.5 px-3 text-right text-[#c83e63] font-medium">{row['สั้น']}</td>
                        <td className="py-2.5 px-3 text-right text-[#8e7482]">{row['ไม่ตรวจ']}</td>
                        <td className="py-2.5 px-3 text-right font-semibold text-[#2f1f27]">{rowTotal}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Calendar,
  FileSpreadsheet,
  Printer,
  Search,
  AlertTriangle,
  CalendarClock,
} from 'lucide-react';
import { formatDateThai, toDateInputValue } from '../lib/format';
import { showToast } from '../lib/swal';
import type { PatientRecord } from '../types';

interface EdcReportProps {
  patients: PatientRecord[];
  permissionError: boolean;
  onOpenDbSetup: () => void;
}

function sanitizeExcelText(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

export default function EdcReport({
  patients,
  permissionError,
  onOpenDbSetup,
}: EdcReportProps) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [resultFilter, setResultFilter] = useState<'all' | 'pre term' | 'term' | 'empty'>('all');

  const applyPreset = (
    preset: 'all' | 'this_month' | 'next_month' | 'next_30' | 'next_90' | 'this_year',
  ) => {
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
      const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      setStartDate(toISO(start));
      setEndDate(toISO(end));
      return;
    }
    if (preset === 'next_month') {
      const start = new Date(today.getFullYear(), today.getMonth() + 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth() + 2, 0);
      setStartDate(toISO(start));
      setEndDate(toISO(end));
      return;
    }
    if (preset === 'next_30') {
      const end = new Date(today);
      end.setDate(end.getDate() + 30);
      setStartDate(toISO(today));
      setEndDate(toISO(end));
      return;
    }
    if (preset === 'next_90') {
      const end = new Date(today);
      end.setDate(end.getDate() + 90);
      setStartDate(toISO(today));
      setEndDate(toISO(end));
      return;
    }
    if (preset === 'this_year') {
      setStartDate(`${today.getFullYear()}-01-01`);
      setEndDate(`${today.getFullYear()}-12-31`);
    }
  };

  // Filter strictly by edc date range, then search and totalresult filter, sorted by edc ascending
  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return patients
      .filter((p) => {
        const edcDate = toDateInputValue(p.edc);
        if (startDate && (!edcDate || edcDate < startDate)) return false;
        if (endDate && (!edcDate || edcDate > endDate)) return false;
        if (resultFilter === 'pre term' && p.totalresult !== 'pre term') return false;
        if (resultFilter === 'term' && p.totalresult !== 'term') return false;
        if (resultFilter === 'empty' && p.totalresult) return false;
        if (!q) return true;
        return (
          String(p.hn || '').toLowerCase().includes(q) ||
          String(p.fname || '').toLowerCase().includes(q) ||
          String(p.mobile || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const da = toDateInputValue(a.edc);
        const db = toDateInputValue(b.edc);
        if (!da && !db) return 0;
        if (!da) return 1;
        if (!db) return -1;
        return da.localeCompare(db);
      });
  }, [patients, startDate, endDate, searchTerm, resultFilter]);

  const counts = useMemo(() => {
    let preterm = 0;
    let term = 0;
    let empty = 0;
    for (const p of filteredRows) {
      if (p.totalresult === 'pre term') preterm += 1;
      else if (p.totalresult === 'term') term += 1;
      else empty += 1;
    }
    return { all: filteredRows.length, preterm, term, empty };
  }, [filteredRows]);

  const handleExportXlsx = () => {
    if (filteredRows.length === 0) {
      void showToast('ไม่มีข้อมูลสำหรับส่งออกไฟล์ Excel', 'warning');
      return;
    }

    const sheetData = filteredRows.map((p) => ({
      HN: sanitizeExcelText(p.hn),
      'ชื่อ-นามสกุล': sanitizeExcelText(p.fname),
      อายุ: p.age !== null && p.age !== undefined && p.age !== '' ? Number(p.age) : '',
      เบอร์ติดต่อ: sanitizeExcelText(p.mobile || ''),
      EDC: p.edc ? formatDateThai(p.edc) : '',
      สรุปคลอด: sanitizeExcelText(p.totalresult || ''),
    }));

    const ws = XLSX.utils.json_to_sheet(sheetData);
    ws['!cols'] = [
      { wch: 14 }, // HN
      { wch: 28 }, // ชื่อ-นามสกุล
      { wch: 8 },  // อายุ
      { wch: 16 }, // เบอร์ติดต่อ
      { wch: 14 }, // EDC
      { wch: 14 }, // สรุปคลอด
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'รายงานEDC');

    const suffix =
      startDate || endDate ? `${startDate || 'start'}_to_${endDate || 'end'}` : 'all';
    XLSX.writeFile(wb, `edc_report_${suffix}.xlsx`);
    void showToast(`ส่งออกไฟล์ .xlsx เรียบร้อย (${filteredRows.length} รายการ)`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#2f1f27]">
            รายงาน EDC
          </h2>
          <p className="mt-1 text-sm text-[#7f6372]">
            รายชื่อผู้รับบริการตามช่วงวันกำหนดคลอด (edc) · ตาราง tblgen
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportXlsx}
            className="min-h-[42px] px-4 rounded-xl btn-primary-gradient text-sm font-medium flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4" />
            ส่งออก .xlsx
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[42px] px-4 rounded-xl bg-white border border-[#efd4df] text-sm font-medium text-[#593f4c] hover:bg-[#fff5f9] flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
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
                ไม่สามารถดึงข้อมูลจากตาราง public.tblgen ได้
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

      {/* Date Range Picker (edc) */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-lg">
            <div>
              <label htmlFor="edc-start" className="block text-xs font-medium text-[#593f4c] mb-1">
                ตั้งแต่วันที่ (EDC)
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[#a08694] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="edc-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#fffafd] border border-[#efd4df] text-sm text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="edc-end" className="block text-xs font-medium text-[#593f4c] mb-1">
                ถึงวันที่ (EDC)
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[#a08694] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="edc-end"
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
              { id: 'next_month', label: 'เดือนหน้า' },
              { id: 'next_30', label: '30 วันข้างหน้า' },
              { id: 'next_90', label: '90 วันข้างหน้า' },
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
          ช่วงวันกำหนดคลอด (EDC):{' '}
          {startDate || endDate
            ? `${startDate ? formatDateThai(startDate) : 'เริ่มต้น'} ถึง ${endDate ? formatDateThai(endDate) : 'ปัจจุบัน'}`
            : 'ทั้งหมดในระบบ'}
        </p>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#7f6372]">จำนวนทั้งหมด</p>
          <p className="mt-2 font-display text-3xl font-semibold text-[#2f1f27] tabular-nums">
            {counts.all.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#8e7482]">ราย</p>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#7f6372]">pre term</p>
          <p className="mt-2 font-display text-3xl font-semibold text-[#c83e63] tabular-nums">
            {counts.preterm.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#8e7482]">ราย</p>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#7f6372]">term</p>
          <p className="mt-2 font-display text-3xl font-semibold text-[#1e846b] tabular-nums">
            {counts.term.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#8e7482]">ราย</p>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#7f6372]">ยังไม่ระบุผลคลอด</p>
          <p className="mt-2 font-display text-3xl font-semibold text-[#7f6372] tabular-nums">
            {counts.empty.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#8e7482]">ราย</p>
        </div>
      </div>

      {/* Data Table Card */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#a08694] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ค้นหา HN, ชื่อ-นามสกุล หรือเบอร์ติดต่อ..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-sm text-[#2f1f27] placeholder-[#a08694] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
            />
          </div>

          <div
            role="group"
            aria-label="กรองตามสรุปคลอด"
            className="flex items-center gap-1 p-1 rounded-xl bg-[#faedf3] overflow-x-auto"
          >
            {[
              { id: 'all', label: `ทั้งหมด (${counts.all})` },
              { id: 'pre term', label: `pre term (${counts.preterm})` },
              { id: 'term', label: `term (${counts.term})` },
              { id: 'empty', label: `ยังไม่ระบุ (${counts.empty})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setResultFilter(tab.id as typeof resultFilter)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer tabular-nums ${
                  resultFilter === tab.id
                    ? 'bg-white text-[#9b2956] shadow-sm'
                    : 'text-[#7f6372] hover:text-[#2f1f27]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredRows.length === 0 ? (
          <div className="py-12 text-center">
            <CalendarClock className="w-10 h-10 text-[#d8b4c4] mx-auto mb-3" strokeWidth={1.5} />
            <p className="text-sm font-medium text-[#593f4c]">
              ไม่พบข้อมูลในช่วงวันที่ EDC ที่เลือก
            </p>
            <p className="text-xs text-[#8e7482] mt-1">
              ลองปรับช่วงวันที่หรือกดปุ่ม “ทั้งหมด” เพื่อแสดงรายชื่อทั้งหมด
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto -mx-2 px-2">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#f0dae3] text-xs font-medium text-[#7f6372]">
                    <th className="py-3 px-3 whitespace-nowrap">HN</th>
                    <th className="py-3 px-3 whitespace-nowrap">ชื่อ-นามสกุล</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">อายุ</th>
                    <th className="py-3 px-3 whitespace-nowrap">เบอร์ติดต่อ</th>
                    <th className="py-3 px-3 whitespace-nowrap">EDC</th>
                    <th className="py-3 px-3 whitespace-nowrap">สรุปคลอด</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f6e7ee] text-sm">
                  {filteredRows.map((p) => (
                    <tr
                      key={p.id !== undefined ? `edc-id-${p.id}` : `edc-hn-${p.hn}`}
                      className="hover:bg-[#fff7fa] transition-colors"
                    >
                      <td className="py-3 px-3 font-medium text-[#9b2956] tabular-nums whitespace-nowrap">
                        {p.hn}
                      </td>
                      <td className="py-3 px-3 font-medium text-[#2f1f27]">{p.fname}</td>
                      <td className="py-3 px-3 text-right tabular-nums text-[#593f4c]">
                        {p.age !== null && p.age !== undefined && p.age !== '' ? p.age : '—'}
                      </td>
                      <td className="py-3 px-3 tabular-nums text-[#593f4c] whitespace-nowrap">
                        {p.mobile || '—'}
                      </td>
                      <td className="py-3 px-3 tabular-nums text-[#2f1f27] whitespace-nowrap">
                        {formatDateThai(p.edc)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {p.totalresult === 'pre term' ? (
                          <span className="text-xs font-semibold text-[#c83e63]">pre term</span>
                        ) : p.totalresult === 'term' ? (
                          <span className="text-xs font-semibold text-[#1e846b]">term</span>
                        ) : (
                          <span className="text-xs text-[#a08694]">ยังไม่ระบุ</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[#f3e1e9]">
              {filteredRows.map((p) => (
                <div
                  key={p.id !== undefined ? `edcm-id-${p.id}` : `edcm-hn-${p.hn}`}
                  className="py-3 first:pt-1 last:pb-1 space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-[#2f1f27] truncate">{p.fname}</p>
                    <span
                      className={`text-xs shrink-0 ${
                        p.totalresult === 'pre term'
                          ? 'font-semibold text-[#c83e63]'
                          : p.totalresult === 'term'
                            ? 'font-semibold text-[#1e846b]'
                            : 'text-[#a08694]'
                      }`}
                    >
                      {p.totalresult || 'ยังไม่ระบุ'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#7f6372] tabular-nums">
                    <span className="text-[#9b2956] font-medium">HN {p.hn}</span>
                    <span aria-hidden="true">·</span>
                    <span>อายุ {p.age ?? '—'} ปี</span>
                    <span aria-hidden="true">·</span>
                    <span>โทร {p.mobile || '—'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#2f1f27] font-medium">EDC {formatDateThai(p.edc)}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

import { useMemo, useState, useRef, useEffect, type FormEvent } from 'react';
import {
  Pencil,
  Plus,
  Search,
  Trash2,
  RefreshCw,
  AlertTriangle,
  Activity,
  ChevronDown,
  ArrowLeft,
  Save,
} from 'lucide-react';
import { supabase, formatDbError, isPermissionError } from '../lib/supabase';
import {
  evaluateCervicalLength,
  formatDateThai,
  generateIdTacl,
  getTodayISO,
  toDateInputValue,
} from '../lib/format';
import {
  confirmDelete,
  showError,
  showPermissionDenied,
  showSaved,
  showSaving,
} from '../lib/swal';
import type { PatientRecord, TaclRecord } from '../types';

interface TaclTrackingProps {
  records: TaclRecord[];
  patients: PatientRecord[];
  loading: boolean;
  permissionError: boolean;
  onRefresh: () => Promise<void>;
  onOpenDbSetup: () => void;
}

interface TaclFormState {
  idtacl: string;
  hn: string;
  fname: string;
  tacl: string;
  tvcl: string;
  servdate: string;
}

const createEmptyForm = (): TaclFormState => ({
  idtacl: generateIdTacl(),
  hn: '',
  fname: '',
  tacl: '',
  tvcl: '',
  servdate: getTodayISO(),
});

function resultColorClass(res: string | null | undefined): string {
  if (res === 'สั้น') return 'font-semibold text-[#c83e63]';
  if (res === 'ปกติ') return 'font-semibold text-[#1e846b]';
  return 'text-[#8e7482]';
}

export default function TaclTracking({
  records,
  patients,
  loading,
  permissionError,
  onRefresh,
  onOpenDbSetup,
}: TaclTrackingProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'tacl_short' | 'tvcl_short' | 'normal'>('all');
  const [viewMode, setViewMode] = useState<'list' | 'form'>('list');
  const [editingRecord, setEditingRecord] = useState<TaclRecord | null>(null);
  const [form, setForm] = useState<TaclFormState>(createEmptyForm);
  const [saving, setSaving] = useState(false);

  // Searchable patient dropdown state
  const [patientQuery, setPatientQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const comboRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (comboRef.current && !comboRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const computedResTacl = useMemo(() => evaluateCervicalLength(form.tacl), [form.tacl]);
  const computedResTvcl = useMemo(() => evaluateCervicalLength(form.tvcl), [form.tvcl]);

  const matchingPatients = useMemo(() => {
    const q = patientQuery.trim().toLowerCase();
    if (!q) return patients.slice(0, 40);
    return patients
      .filter(
        (p) =>
          String(p.fname || '').toLowerCase().includes(q) ||
          String(p.hn || '').toLowerCase().includes(q),
      )
      .slice(0, 40);
  }, [patients, patientQuery]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return records.filter((r) => {
      const rTacl = r.restacl || evaluateCervicalLength(r.tacl);
      const rTvcl = r.restvcl || evaluateCervicalLength(r.tvcl);
      if (filterMode === 'tacl_short' && rTacl !== 'สั้น') return false;
      if (filterMode === 'tvcl_short' && rTvcl !== 'สั้น') return false;
      if (filterMode === 'normal' && rTacl !== 'ปกติ' && rTvcl !== 'ปกติ') return false;
      if (!q) return true;
      return (
        String(r.idtacl || '').toLowerCase().includes(q) ||
        String(r.hn || '').toLowerCase().includes(q) ||
        String(r.fname || '').toLowerCase().includes(q)
      );
    });
  }, [records, searchTerm, filterMode]);

  const counts = useMemo(() => {
    let taclShort = 0;
    let tvclShort = 0;
    let normal = 0;
    for (const r of records) {
      const rTacl = r.restacl || evaluateCervicalLength(r.tacl);
      const rTvcl = r.restvcl || evaluateCervicalLength(r.tvcl);
      if (rTacl === 'สั้น') taclShort += 1;
      if (rTvcl === 'สั้น') tvclShort += 1;
      if (rTacl === 'ปกติ' || rTvcl === 'ปกติ') normal += 1;
    }
    return { all: records.length, taclShort, tvclShort, normal };
  }, [records]);

  const openAddForm = () => {
    setEditingRecord(null);
    setForm(createEmptyForm());
    setPatientQuery('');
    setDropdownOpen(false);
    setViewMode('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditForm = (record: TaclRecord) => {
    setEditingRecord(record);
    setForm({
      idtacl: String(record.idtacl || generateIdTacl()),
      hn: String(record.hn || ''),
      fname: String(record.fname || ''),
      tacl: record.tacl === null || record.tacl === undefined ? '' : String(record.tacl),
      tvcl: record.tvcl === null || record.tvcl === undefined ? '' : String(record.tvcl),
      servdate: toDateInputValue(record.servdate) || getTodayISO(),
    });
    setPatientQuery(String(record.fname || ''));
    setDropdownOpen(false);
    setViewMode('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeForm = () => {
    if (saving) return;
    setViewMode('list');
    setEditingRecord(null);
    setDropdownOpen(false);
  };

  const selectPatient = (p: PatientRecord) => {
    setForm((prev) => ({
      ...prev,
      hn: String(p.hn || ''),
      fname: String(p.fname || ''),
    }));
    setPatientQuery(String(p.fname || ''));
    setDropdownOpen(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const hn = form.hn.trim();
    const fname = form.fname.trim();

    if (!hn || !fname) {
      await showError(
        'กรุณาเลือกผู้รับบริการ',
        'กรุณาค้นหาและเลือกชื่อ-นามสกุลจากทะเบียนบุคคล (tblgen) เพื่อดึง HN',
      );
      return;
    }

    if (!form.servdate) {
      await showError('กรุณาเลือกวันที่รับบริการ', 'ต้องระบุวันที่รับบริการ (servdate)');
      return;
    }

    const taclStr = form.tacl.trim();
    const tvclStr = form.tvcl.trim();
    const taclVal = taclStr === '' ? null : Number(taclStr);
    const tvclVal = tvclStr === '' ? null : Number(tvclStr);

    if (taclVal !== null && (Number.isNaN(taclVal) || taclVal < 0 || taclVal > 20)) {
      await showError('ค่า TACL ไม่ถูกต้อง', 'กรุณากรอกตัวเลขที่ถูกต้อง (เช่น 2.5 หรือ 3.2)');
      return;
    }
    if (tvclVal !== null && (Number.isNaN(tvclVal) || tvclVal < 0 || tvclVal > 20)) {
      await showError('ค่า TVCL ไม่ถูกต้อง', 'กรุณากรอกตัวเลขที่ถูกต้อง (เช่น 2.5 หรือ 3.0)');
      return;
    }

    const idtacl = editingRecord ? form.idtacl : generateIdTacl();
    const restacl = evaluateCervicalLength(taclVal);
    const restvcl = evaluateCervicalLength(tvclVal);

    const payload = {
      idtacl,
      hn,
      fname,
      tacl: taclVal,
      restacl,
      tvcl: tvclVal,
      restvcl,
      servdate: form.servdate,
    };

    setSaving(true);
    showSaving(
      editingRecord ? 'กำลังอัปเดตข้อมูลตรวจ TACL...' : 'กำลังบันทึกข้อมูลตรวจ TACL...',
      'กรุณารอสักครู่',
    );

    try {
      let dbError = null;
      if (editingRecord) {
        let query = supabase.from('tbltacl').update(payload);
        if (editingRecord.id !== undefined && editingRecord.id !== null) {
          query = query.eq('id', editingRecord.id);
        } else {
          query = query.eq('idtacl', editingRecord.idtacl);
        }
        const { error } = await query;
        dbError = error;
      } else {
        const { error } = await supabase.from('tbltacl').insert([payload]);
        dbError = error;
      }

      if (dbError) {
        if (isPermissionError(dbError)) {
          await showPermissionDenied(onOpenDbSetup);
        } else {
          await showError('บันทึกไม่สำเร็จ', formatDbError(dbError));
        }
        return;
      }

      setViewMode('list');
      setEditingRecord(null);
      await onRefresh();
      await showSaved('บันทึกเรียบร้อยแล้ว', `รหัส ${idtacl} (${fname})`);
    } catch (err) {
      await showError('เกิดข้อผิดพลาด', formatDbError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (record: TaclRecord) => {
    const confirmed = await confirmDelete(`${record.idtacl} · ${record.fname}`);
    if (!confirmed) return;

    showSaving('กำลังลบข้อมูล...', 'กรุณารอสักครู่');
    try {
      let query = supabase.from('tbltacl').delete();
      if (record.id !== undefined && record.id !== null) {
        query = query.eq('id', record.id);
      } else {
        query = query.eq('idtacl', record.idtacl);
      }
      const { error } = await query;
      if (error) {
        if (isPermissionError(error)) {
          await showPermissionDenied(onOpenDbSetup);
        } else {
          await showError('ลบข้อมูลไม่สำเร็จ', formatDbError(error));
        }
        return;
      }
      await onRefresh();
      await showSaved('ลบข้อมูลเรียบร้อยแล้ว');
    } catch (err) {
      await showError('เกิดข้อผิดพลาด', formatDbError(err));
    }
  };

  // Full-Page Form View
  if (viewMode === 'form') {
    return (
      <div className="space-y-6 w-full">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={closeForm}
              disabled={saving}
              aria-label="กลับไปหน้ารายการตรวจ TACL"
              className="w-11 h-11 rounded-xl bg-white border border-[#efd4df] text-[#593f4c] hover:bg-[#fff5f9] flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#2f1f27]">
                {editingRecord ? 'แก้ไขข้อมูลตรวจ TACL' : 'บันทึกการตรวจ TACL'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={closeForm}
            disabled={saving}
            className="min-h-[44px] px-4 rounded-xl bg-white border border-[#efd4df] text-sm font-medium text-[#593f4c] hover:bg-[#fff5f9] cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            กลับไปหน้ารายการ
          </button>
        </div>

        <form onSubmit={handleSubmit} className="surface-card rounded-3xl p-6 sm:p-8 lg:p-10 space-y-8 w-full">
          {/* Auto-generated idtacl banner */}
          <div className="rounded-2xl bg-gradient-to-r from-[#fff2f7] to-[#f8edf6] border border-[#f2d5e2] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="block text-xs text-[#7f6372]">
                รหัสตรวจอัตโนมัติ (idtacl)
              </span>
              <span className="text-xl font-semibold text-[#9b2956] tabular-nums">
                {form.idtacl}
              </span>
            </div>
            <span className="text-xs text-[#8f7181]">
              รูปแบบ: MMDDHHmmss
            </span>
          </div>

          {/* Section 1: Patient & Service Date */}
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-[#9b2956] pb-2 border-b border-[#f4e2ea]">
              1. ข้อมูลผู้รับบริการและวันที่รับบริการ
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              <div className="md:col-span-3">
                <label htmlFor="t-servdate" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  วันที่รับบริการ <span className="text-[#c83e63]">*</span>
                </label>
                <input
                  id="t-servdate"
                  type="date"
                  required
                  value={form.servdate}
                  onChange={(e) => setForm((f) => ({ ...f, servdate: e.target.value }))}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>

              <div className="md:col-span-6 relative" ref={comboRef}>
                <label htmlFor="t-fname" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  ชื่อ - นามสกุล (ดึงจากทะเบียนบุคคล) <span className="text-[#c83e63]">*</span>
                </label>
                <div className="relative">
                  <input
                    id="t-fname"
                    type="text"
                    required
                    autoComplete="off"
                    value={patientQuery}
                    onFocus={() => setDropdownOpen(true)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPatientQuery(val);
                      setDropdownOpen(true);
                      if (!val.trim()) {
                        setForm((prev) => ({ ...prev, fname: '', hn: '' }));
                      } else {
                        const exact = patients.find((p) => p.fname === val);
                        setForm((prev) => ({
                          ...prev,
                          fname: val,
                          hn: exact ? String(exact.hn) : prev.hn,
                        }));
                      }
                    }}
                    placeholder="พิมพ์เพื่อค้นหาชื่อหรือ HN จาก tblgen..."
                    className="w-full min-h-[48px] pl-4 pr-10 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                  />
                  <ChevronDown className="w-4 h-4 text-[#a08694] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>

                {dropdownOpen && (
                  <div className="absolute z-20 left-0 right-0 mt-1 max-h-64 overflow-y-auto rounded-xl bg-white border border-[#efd4df] shadow-lg">
                    {matchingPatients.length === 0 ? (
                      <div className="px-4 py-3 text-sm text-[#8e7482]">
                        {patients.length === 0
                          ? 'ยังไม่มีรายชื่อในทะเบียนบุคคล (tblgen)'
                          : 'ไม่พบรายชื่อที่ตรงกับคำค้นหา'}
                      </div>
                    ) : (
                      matchingPatients.map((p) => (
                        <button
                          key={p.id !== undefined ? `topt-${p.id}` : `topt-hn-${p.hn}`}
                          type="button"
                          onClick={() => selectPatient(p)}
                          className="w-full text-left px-4 py-3 hover:bg-[#fff3f8] border-b border-[#f7e9ef] last:border-b-0 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="text-sm font-medium text-[#2f1f27] truncate">{p.fname}</span>
                          <span className="text-xs font-medium text-[#9b2956] shrink-0 tabular-nums">
                            HN {p.hn}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="md:col-span-3">
                <label htmlFor="t-hn" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  HN
                </label>
                <input
                  id="t-hn"
                  type="text"
                  readOnly
                  required
                  value={form.hn}
                  placeholder="ดึงอัตโนมัติ"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#f8eff3] border border-[#ebd1dc] text-base font-medium text-[#7f2b4f] tabular-nums focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 2: TACL & TVCL */}
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-[#9b2956] pb-2 border-b border-[#f4e2ea]">
              2. ผลการตรวจความยาวปากมดลูก (เกณฑ์ ≥ 2.5 = ปกติ, &lt; 2.5 = สั้น, ว่าง = ไม่ตรวจ)
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              <div>
                <label htmlFor="t-tacl" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  TACL
                </label>
                <input
                  id="t-tacl"
                  type="number"
                  step="any"
                  min={0}
                  max={20}
                  inputMode="decimal"
                  value={form.tacl}
                  onChange={(e) => setForm((f) => ({ ...f, tacl: e.target.value }))}
                  placeholder="เว้นว่างได้ (ซม.)"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>

              <div>
                <label htmlFor="t-restacl" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  แปลผลTACL
                </label>
                <input
                  id="t-restacl"
                  type="text"
                  readOnly
                  value={computedResTacl}
                  className={`w-full min-h-[48px] px-4 rounded-xl border border-[#ebd1dc] bg-[#f8eff3] text-base focus:outline-none ${resultColorClass(
                    computedResTacl,
                  )}`}
                />
              </div>

              <div>
                <label htmlFor="t-tvcl" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  TVCL
                </label>
                <input
                  id="t-tvcl"
                  type="number"
                  step="any"
                  min={0}
                  max={20}
                  inputMode="decimal"
                  value={form.tvcl}
                  onChange={(e) => setForm((f) => ({ ...f, tvcl: e.target.value }))}
                  placeholder="เว้นว่างได้ (ซม.)"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>

              <div>
                <label htmlFor="t-restvcl" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  แปลผลTVCL
                </label>
                <input
                  id="t-restvcl"
                  type="text"
                  readOnly
                  value={computedResTvcl}
                  className={`w-full min-h-[48px] px-4 rounded-xl border border-[#ebd1dc] bg-[#f8eff3] text-base focus:outline-none ${resultColorClass(
                    computedResTvcl,
                  )}`}
                />
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-[#f4e2ea] flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3">
            <button
              type="button"
              onClick={closeForm}
              disabled={saving}
              className="min-h-[48px] px-6 rounded-xl bg-[#faedf3] text-sm font-medium text-[#6b4658] hover:bg-[#f5dce7] cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[48px] px-8 rounded-xl btn-primary-gradient text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'กำลังบันทึก...' : 'บันทึกข้อมูล'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#2f1f27]">
            ตรวจ TACL
          </h2>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            aria-label="รีเฟรชข้อมูล"
            className="min-h-[44px] min-w-[44px] px-3.5 rounded-xl bg-white border border-[#efd4df] text-[#593f4c] hover:bg-[#fff5f9] flex items-center justify-center gap-2 text-sm font-medium cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">รีเฟรช</span>
          </button>
          <button
            type="button"
            onClick={openAddForm}
            className="min-h-[44px] px-5 rounded-xl btn-primary-gradient text-sm font-medium flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            เพิ่มการตรวจ TACL
          </button>
        </div>
      </div>

      {/* Permission Error Banner */}
      {permissionError && (
        <div className="rounded-2xl bg-[#fff1f4] border border-[#f5c4d2] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#c83e63] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#7a1e3c]">
                ยังไม่ได้เปิดสิทธิ์เข้าถึงตาราง public.tbltacl ใน Supabase
              </p>
              <p className="text-xs text-[#8f3f58] mt-0.5">
                กรุณารันคำสั่ง SQL เปิดสิทธิ์และตั้งค่า Row Level Security (RLS) Policy ก่อนใช้งานเมนูนี้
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

      {/* Search & Filter Toolbar */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#a08694] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ค้นหา idtacl, HN หรือชื่อ-นามสกุล..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-sm text-[#2f1f27] placeholder-[#a08694] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
            />
          </div>

          <div
            role="group"
            aria-label="กรองตามผลการตรวจ TACL และ TVCL"
            className="flex items-center gap-1 p-1 rounded-xl bg-[#faedf3] overflow-x-auto"
          >
            {[
              { id: 'all', label: `ทั้งหมด (${counts.all})` },
              { id: 'tacl_short', label: `TACL สั้น (${counts.taclShort})` },
              { id: 'tvcl_short', label: `TVCL สั้น (${counts.tvclShort})` },
              { id: 'normal', label: `ปกติ (${counts.normal})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id as typeof filterMode)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer tabular-nums ${
                  filterMode === tab.id
                    ? 'bg-white text-[#9b2956] shadow-sm'
                    : 'text-[#7f6372] hover:text-[#2f1f27]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading && records.length === 0 ? (
          <div className="space-y-3 py-4">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-12 rounded-xl bg-[#fceff4]/70 animate-pulse" />
            ))}
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="py-12 text-center">
            <Activity className="w-10 h-10 text-[#d8b4c4] mx-auto mb-3" strokeWidth={1.5} />
            <p className="text-sm font-medium text-[#593f4c]">
              {records.length === 0
                ? 'ยังไม่มีข้อมูลการตรวจ TACL'
                : 'ไม่พบข้อมูลที่ตรงกับการค้นหา'}
            </p>
            <p className="text-xs text-[#8e7482] mt-1">
              {records.length === 0
                ? 'เริ่มต้นด้วยการกดปุ่ม “เพิ่มการตรวจ TACL”'
                : 'ลองเปลี่ยนคำค้นหาหรือตัวกรอง'}
            </p>
            {records.length === 0 && !permissionError && (
              <button
                type="button"
                onClick={openAddForm}
                className="mt-4 min-h-[42px] px-5 rounded-xl btn-primary-gradient text-sm font-medium cursor-pointer"
              >
                บันทึกการตรวจแรก
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto -mx-2 px-2">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#f0dae3] text-xs font-medium text-[#7f6372]">
                    <th className="py-3 px-3 whitespace-nowrap">idtacl</th>
                    <th className="py-3 px-3 whitespace-nowrap">วันที่รับบริการ</th>
                    <th className="py-3 px-3 whitespace-nowrap">ชื่อ - นามสกุล</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">TACL</th>
                    <th className="py-3 px-3 whitespace-nowrap">แปลผลTACL</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">TVCL</th>
                    <th className="py-3 px-3 whitespace-nowrap">แปลผลTVCL</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f6e7ee] text-sm">
                  {filteredRecords.map((r) => {
                    const resTacl = r.restacl || evaluateCervicalLength(r.tacl);
                    const resTvcl = r.restvcl || evaluateCervicalLength(r.tvcl);
                    return (
                      <tr
                        key={r.id !== undefined ? `tl-id-${r.id}` : `tl-${r.idtacl}`}
                        className="hover:bg-[#fff7fa] transition-colors"
                      >
                        <td className="py-3 px-3 font-medium text-[#9b2956] tabular-nums whitespace-nowrap">
                          {r.idtacl}
                        </td>
                        <td className="py-3 px-3 tabular-nums text-[#593f4c] whitespace-nowrap">
                          {formatDateThai(r.servdate)}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-[#2f1f27]">{r.fname}</div>
                          <div className="text-xs text-[#8e7482] tabular-nums">HN {r.hn}</div>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-[#2f1f27]">
                          {r.tacl !== null && r.tacl !== undefined && r.tacl !== '' ? r.tacl : '—'}
                        </td>
                        <td className={`py-3 px-3 whitespace-nowrap ${resultColorClass(resTacl)}`}>
                          {resTacl}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-[#2f1f27]">
                          {r.tvcl !== null && r.tvcl !== undefined && r.tvcl !== '' ? r.tvcl : '—'}
                        </td>
                        <td className={`py-3 px-3 whitespace-nowrap ${resultColorClass(resTvcl)}`}>
                          {resTvcl}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditForm(r)}
                              aria-label={`แก้ไข ${r.idtacl}`}
                              className="w-9 h-9 rounded-lg text-[#7f6372] hover:text-[#9b2956] hover:bg-[#faedf3] flex items-center justify-center cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(r)}
                              aria-label={`ลบ ${r.idtacl}`}
                              className="w-9 h-9 rounded-lg text-[#7f6372] hover:text-[#c83e63] hover:bg-[#fdeef2] flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[#f3e1e9]">
              {filteredRecords.map((r) => {
                const resTacl = r.restacl || evaluateCervicalLength(r.tacl);
                const resTvcl = r.restvcl || evaluateCervicalLength(r.tvcl);
                return (
                  <div
                    key={r.id !== undefined ? `tlm-id-${r.id}` : `tlm-${r.idtacl}`}
                    className="py-3.5 first:pt-1 last:pb-1 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-[#2f1f27] truncate">{r.fname}</p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#7f6372] mt-0.5 tabular-nums">
                          <span className="text-[#9b2956] font-medium">{r.idtacl}</span>
                          <span aria-hidden="true">·</span>
                          <span>HN {r.hn}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDateThai(r.servdate)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditForm(r)}
                          aria-label={`แก้ไข ${r.idtacl}`}
                          className="w-11 h-11 rounded-xl text-[#7f6372] hover:bg-[#faedf3] flex items-center justify-center cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(r)}
                          aria-label={`ลบ ${r.idtacl}`}
                          className="w-11 h-11 rounded-xl text-[#7f6372] hover:bg-[#fdeef2] hover:text-[#c83e63] flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#593f4c] tabular-nums">
                      <span>
                        TACL: {r.tacl ?? '—'}{' '}
                        <span className={resultColorClass(resTacl)}>({resTacl})</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        TVCL: {r.tvcl ?? '—'}{' '}
                        <span className={resultColorClass(resTvcl)}>({resTvcl})</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

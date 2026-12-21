import { useMemo, useState, useRef, useEffect, type FormEvent } from 'react';
import {
  Pencil,
  Plus,
  Search,
  Trash2,
  RefreshCw,
  AlertTriangle,
  Stethoscope,
  ChevronDown,
  ArrowLeft,
  Save,
} from 'lucide-react';
import { supabase, formatDbError, isPermissionError } from '../lib/supabase';
import {
  formatDateThai,
  generateIdPreterm,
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
import type { PatientRecord, ScreeningRecord } from '../types';

interface UtiTrackingProps {
  screenings: ScreeningRecord[];
  patients: PatientRecord[];
  loading: boolean;
  permissionError: boolean;
  onRefresh: () => Promise<void>;
  onOpenDbSetup: () => void;
}

interface ScreeningFormState {
  hn: string;
  fname: string;
  ga: string;
  gaday: string;
  ua: 'มีอาการ' | 'ไม่มีอาการ';
  chkua: 'ตรวจ' | 'ไม่ตรวจ';
  resultua: 'post' | 'neg' | 'ไม่ระบุ';
  treat: 'รักษา' | 'ไม่รักษา';
  vinfect: 'infect' | 'ไม่infect';
  pv: 'ทำ' | 'ไม่ทำ';
  treatinfect: 'รักษา' | 'ไม่รักษา';
  visitdate: string;
}

const createEmptyForm = (): ScreeningFormState => ({
  hn: '',
  fname: '',
  ga: '',
  gaday: '',
  ua: 'ไม่มีอาการ',
  chkua: 'ตรวจ',
  resultua: 'ไม่ระบุ',
  treat: 'รักษา',
  vinfect: 'infect',
  pv: 'ไม่ทำ',
  treatinfect: 'รักษา',
  visitdate: getTodayISO(),
});

export default function UtiTracking({
  screenings,
  patients,
  loading,
  permissionError,
  onRefresh,
  onOpenDbSetup,
}: UtiTrackingProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'ua_post' | 'ua_neg' | 'vinfect'>('all');
  const [viewMode, setViewMode] = useState<'list' | 'form'>('list');
  const [editingRecord, setEditingRecord] = useState<ScreeningRecord | null>(null);
  const [form, setForm] = useState<ScreeningFormState>(createEmptyForm);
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

  const computedIdPreterm = useMemo(
    () => generateIdPreterm(form.hn, form.visitdate),
    [form.hn, form.visitdate],
  );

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

  const filteredScreenings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return screenings.filter((s) => {
      if (filterMode === 'ua_post' && s.resultua !== 'post') return false;
      if (filterMode === 'ua_neg' && s.resultua !== 'neg') return false;
      if (filterMode === 'vinfect' && s.vinfect !== 'infect') return false;
      if (!q) return true;
      return (
        String(s.idpreterm || '').toLowerCase().includes(q) ||
        String(s.hn || '').toLowerCase().includes(q) ||
        String(s.fname || '').toLowerCase().includes(q)
      );
    });
  }, [screenings, searchTerm, filterMode]);

  const counts = useMemo(() => {
    let uaPost = 0;
    let uaNeg = 0;
    let vinf = 0;
    for (const s of screenings) {
      if (s.resultua === 'post') uaPost += 1;
      if (s.resultua === 'neg') uaNeg += 1;
      if (s.vinfect === 'infect') vinf += 1;
    }
    return { all: screenings.length, uaPost, uaNeg, vinf };
  }, [screenings]);

  const openAddForm = () => {
    setEditingRecord(null);
    setForm(createEmptyForm());
    setPatientQuery('');
    setDropdownOpen(false);
    setViewMode('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditForm = (record: ScreeningRecord) => {
    setEditingRecord(record);
    setForm({
      hn: String(record.hn || ''),
      fname: String(record.fname || ''),
      ga: record.ga === null || record.ga === undefined ? '' : String(record.ga),
      gaday: record.gaday === null || record.gaday === undefined ? '' : String(record.gaday),
      ua: record.ua === 'มีอาการ' ? 'มีอาการ' : 'ไม่มีอาการ',
      chkua: record.chkua === 'ไม่ตรวจ' ? 'ไม่ตรวจ' : 'ตรวจ',
      resultua:
        record.resultua === 'post'
          ? 'post'
          : record.resultua === 'neg'
            ? 'neg'
            : 'ไม่ระบุ',
      treat: record.treat === 'ไม่รักษา' ? 'ไม่รักษา' : 'รักษา',
      vinfect: record.vinfect === 'ไม่infect' ? 'ไม่infect' : 'infect',
      pv: record.pv === 'ทำ' ? 'ทำ' : 'ไม่ทำ',
      treatinfect: record.treatinfect === 'ไม่รักษา' ? 'ไม่รักษา' : 'รักษา',
      visitdate: toDateInputValue(record.visitdate) || getTodayISO(),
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

    if (!form.visitdate) {
      await showError('กรุณาเลือกวันที่รับบริการ', 'ต้องระบุวันที่รับบริการเพื่อสร้างรหัส idpreterm');
      return;
    }

    const gaVal = form.ga.trim() === '' ? null : Number(form.ga);
    const gaDayVal = form.gaday.trim() === '' ? null : Number(form.gaday);

    if (gaVal !== null && (Number.isNaN(gaVal) || gaVal < 0 || gaVal > 45)) {
      await showError('ค่า GA ไม่ถูกต้อง', 'กรุณากรอกอายุครรภ์ (สัปดาห์) ระหว่าง 0 - 45');
      return;
    }

    if (gaDayVal !== null && (Number.isNaN(gaDayVal) || gaDayVal < 0 || gaDayVal > 6)) {
      await showError('ค่า GA วัน ไม่ถูกต้อง', 'กรุณากรอก GA วัน ระหว่าง 0 - 6 วัน');
      return;
    }

    const idpreterm = generateIdPreterm(hn, form.visitdate);

    const payload = {
      idpreterm,
      hn,
      fname,
      ga: gaVal,
      gaday: gaDayVal,
      ua: form.ua,
      chkua: form.chkua,
      // When chkua === "ไม่ตรวจ", resultua and treat are hidden and cleared
      resultua: form.chkua === 'ไม่ตรวจ' ? null : form.resultua,
      // When chkua === "ไม่ตรวจ" or resultua is "neg" / "ไม่ระบุ", treat is hidden and cleared
      treat: form.chkua === 'ไม่ตรวจ' || form.resultua !== 'post' ? null : form.treat,
      vinfect: form.vinfect,
      pv: form.pv,
      treatinfect: form.treatinfect,
      visitdate: form.visitdate,
    };

    setSaving(true);
    showSaving(
      editingRecord ? 'กำลังอัปเดตข้อมูลติดตาม UTI...' : 'กำลังบันทึกข้อมูลติดตาม UTI...',
      'กรุณารอสักครู่',
    );

    try {
      let dbError = null;
      if (editingRecord) {
        let query = supabase.from('tblscreenpre').update(payload);
        if (editingRecord.id !== undefined && editingRecord.id !== null) {
          query = query.eq('id', editingRecord.id);
        } else {
          query = query.eq('idpreterm', editingRecord.idpreterm);
        }
        const { error } = await query;
        dbError = error;
      } else {
        const { error } = await supabase.from('tblscreenpre').insert([payload]);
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
      await showSaved('บันทึกเรียบร้อยแล้ว', `รหัสคัดกรอง ${idpreterm} (${fname})`);
    } catch (err) {
      await showError('เกิดข้อผิดพลาด', formatDbError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (record: ScreeningRecord) => {
    const confirmed = await confirmDelete(`${record.idpreterm} · ${record.fname}`);
    if (!confirmed) return;

    showSaving('กำลังลบข้อมูล...', 'กรุณารอสักครู่');
    try {
      let query = supabase.from('tblscreenpre').delete();
      if (record.id !== undefined && record.id !== null) {
        query = query.eq('id', record.id);
      } else {
        query = query.eq('idpreterm', record.idpreterm);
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
              aria-label="กลับไปหน้ารายการติดตาม UTI"
              className="w-11 h-11 rounded-xl bg-white border border-[#efd4df] text-[#593f4c] hover:bg-[#fff5f9] flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#2f1f27]">
                {editingRecord ? 'แก้ไขข้อมูลติดตาม UTI' : 'บันทึกการติดตาม UTI'}
              </h2>
              <p className="text-sm text-[#7f6372]">
                บันทึกผลการคัดกรองลงตาราง tblscreenpre
              </p>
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
          {/* Auto-generated idpreterm banner */}
          <div className="rounded-2xl bg-gradient-to-r from-[#fff2f7] to-[#f8edf6] border border-[#f2d5e2] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="block text-xs text-[#7f6372]">
                รหัสคัดกรองอัตโนมัติ (idpreterm)
              </span>
              <span className="text-xl font-semibold text-[#9b2956] tabular-nums">
                {computedIdPreterm || 'รอเลือกผู้รับบริการและวันที่รับบริการ'}
              </span>
            </div>
            <span className="text-xs text-[#8f7181]">
              รูปแบบ: [hn]-[YYMMDD]
            </span>
          </div>

          {/* Section 1: Patient & Visit Date & GA */}
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-[#9b2956] pb-2 border-b border-[#f4e2ea]">
              1. ข้อมูลผู้รับบริการและอายุครรภ์
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-3">
                <label htmlFor="s-visitdate" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  วันที่รับบริการ <span className="text-[#c83e63]">*</span>
                </label>
                <input
                  id="s-visitdate"
                  type="date"
                  required
                  value={form.visitdate}
                  onChange={(e) => setForm((f) => ({ ...f, visitdate: e.target.value }))}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>

              <div className="md:col-span-1 lg:col-span-5 relative" ref={comboRef}>
                <label htmlFor="s-fname" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  ชื่อ - นามสกุล (ดึงจากทะเบียนบุคคล) <span className="text-[#c83e63]">*</span>
                </label>
                <div className="relative">
                  <input
                    id="s-fname"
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
                          key={p.id !== undefined ? `opt-${p.id}` : `opt-hn-${p.hn}`}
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

              <div className="lg:col-span-2">
                <label htmlFor="s-hn" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  HN
                </label>
                <input
                  id="s-hn"
                  type="text"
                  readOnly
                  required
                  value={form.hn}
                  placeholder="ดึงอัตโนมัติ"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#f8eff3] border border-[#ebd1dc] text-base font-medium text-[#7f2b4f] tabular-nums focus:outline-none"
                />
              </div>

              <div className="lg:col-span-1">
                <label htmlFor="s-ga" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  GA
                </label>
                <input
                  id="s-ga"
                  type="number"
                  min={0}
                  max={45}
                  inputMode="numeric"
                  value={form.ga}
                  onChange={(e) => setForm((f) => ({ ...f, ga: e.target.value }))}
                  placeholder="สัปดาห์"
                  className="w-full min-h-[48px] px-3 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>

              <div className="lg:col-span-1">
                <label htmlFor="s-gaday" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  GA วัน
                </label>
                <input
                  id="s-gaday"
                  type="number"
                  min={0}
                  max={6}
                  inputMode="numeric"
                  value={form.gaday}
                  onChange={(e) => setForm((f) => ({ ...f, gaday: e.target.value }))}
                  placeholder="0-6"
                  className="w-full min-h-[48px] px-3 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>
            </div>
          </div>

          {/* Section 2: UA Screening */}
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-[#9b2956] pb-2 border-b border-[#f4e2ea]">
              2. การคัดกรอง UA และผลตรวจปัสสาวะ
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              <div>
                <label htmlFor="s-ua" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  UA
                </label>
                <select
                  id="s-ua"
                  value={form.ua}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, ua: e.target.value as 'มีอาการ' | 'ไม่มีอาการ' }))
                  }
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                >
                  <option value="มีอาการ">มีอาการ</option>
                  <option value="ไม่มีอาการ">ไม่มีอาการ</option>
                </select>
              </div>

              <div>
                <label htmlFor="s-chkua" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  การตรวจUA
                </label>
                <select
                  id="s-chkua"
                  value={form.chkua}
                  onChange={(e) => {
                    const nextChk = e.target.value as 'ตรวจ' | 'ไม่ตรวจ';
                    setForm((f) => ({
                      ...f,
                      chkua: nextChk,
                      resultua: nextChk === 'ไม่ตรวจ' ? 'ไม่ระบุ' : f.resultua,
                    }));
                  }}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                >
                  <option value="ตรวจ">ตรวจ</option>
                  <option value="ไม่ตรวจ">ไม่ตรวจ</option>
                </select>
              </div>

              {/* Hidden when chkua === "ไม่ตรวจ" */}
              {form.chkua !== 'ไม่ตรวจ' && (
                <div>
                  <label htmlFor="s-resultua" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                    ผลUA
                  </label>
                  <select
                    id="s-resultua"
                    value={form.resultua}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        resultua: e.target.value as 'post' | 'neg' | 'ไม่ระบุ',
                      }))
                    }
                    className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                  >
                    <option value="ไม่ระบุ">ไม่ระบุ</option>
                    <option value="post">post</option>
                    <option value="neg">neg</option>
                  </select>
                </div>
              )}

              {/* Conditional treat field: hidden when chkua === "ไม่ตรวจ" or resultua !== "post" */}
              {form.chkua !== 'ไม่ตรวจ' && form.resultua === 'post' && (
                <div>
                  <label htmlFor="s-treat" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                    การรักษาUA
                  </label>
                  <select
                    id="s-treat"
                    value={form.treat}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, treat: e.target.value as 'รักษา' | 'ไม่รักษา' }))
                    }
                    className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                  >
                    <option value="รักษา">รักษา</option>
                    <option value="ไม่รักษา">ไม่รักษา</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Section 3: Vaginal Infection & PV */}
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-[#9b2956] pb-2 border-b border-[#f4e2ea]">
              3. การติดเชื้อช่องคลอด (Vaginal inf.) และการตรวจภายใน (PV)
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <label htmlFor="s-vinfect" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  Vaginal inf.
                </label>
                <select
                  id="s-vinfect"
                  value={form.vinfect}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      vinfect: e.target.value as 'infect' | 'ไม่infect',
                    }))
                  }
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                >
                  <option value="infect">infect</option>
                  <option value="ไม่infect">ไม่infect</option>
                </select>
              </div>

              <div>
                <label htmlFor="s-pv" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  PV
                </label>
                <select
                  id="s-pv"
                  value={form.pv}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, pv: e.target.value as 'ทำ' | 'ไม่ทำ' }))
                  }
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                >
                  <option value="ทำ">ทำ</option>
                  <option value="ไม่ทำ">ไม่ทำ</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="s-treatinfect"
                  className="block text-sm font-medium text-[#593f4c] mb-1.5"
                >
                  การรักษาVaginal inf.
                </label>
                <select
                  id="s-treatinfect"
                  value={form.treatinfect}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      treatinfect: e.target.value as 'รักษา' | 'ไม่รักษา',
                    }))
                  }
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                >
                  <option value="รักษา">รักษา</option>
                  <option value="ไม่รักษา">ไม่รักษา</option>
                </select>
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
            ติดตาม UTI
          </h2>
          <p className="mt-1 text-sm text-[#7f6372]">
            บันทึกการคัดกรอง UA, Vaginal inf., PV และอายุครรภ์ · ตาราง tblscreenpre
          </p>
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
            เพิ่มการติดตาม UTI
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
                ยังไม่ได้เปิดสิทธิ์เข้าถึงตาราง public.tblscreenpre ใน Supabase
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

      {/* Toolbar & Table */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#a08694] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ค้นหา idpreterm, HN หรือชื่อ-นามสกุล..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-sm text-[#2f1f27] placeholder-[#a08694] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
            />
          </div>

          <div
            role="group"
            aria-label="กรองตามผลการคัดกรอง"
            className="flex items-center gap-1 p-1 rounded-xl bg-[#faedf3] overflow-x-auto"
          >
            {[
              { id: 'all', label: `ทั้งหมด (${counts.all})` },
              { id: 'ua_post', label: `ผลUA post (${counts.uaPost})` },
              { id: 'ua_neg', label: `ผลUA neg (${counts.uaNeg})` },
              { id: 'vinfect', label: `Vaginal infect (${counts.vinf})` },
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

        {loading && screenings.length === 0 ? (
          <div className="space-y-3 py-4">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-12 rounded-xl bg-[#fceff4]/70 animate-pulse" />
            ))}
          </div>
        ) : filteredScreenings.length === 0 ? (
          <div className="py-12 text-center">
            <Stethoscope className="w-10 h-10 text-[#d8b4c4] mx-auto mb-3" strokeWidth={1.5} />
            <p className="text-sm font-medium text-[#593f4c]">
              {screenings.length === 0
                ? 'ยังไม่มีข้อมูลการติดตาม UTI'
                : 'ไม่พบข้อมูลที่ตรงกับการค้นหา'}
            </p>
            <p className="text-xs text-[#8e7482] mt-1">
              {screenings.length === 0
                ? 'เริ่มต้นด้วยการกดปุ่ม “เพิ่มการติดตาม UTI”'
                : 'ลองเปลี่ยนคำค้นหาหรือตัวกรอง'}
            </p>
            {screenings.length === 0 && !permissionError && (
              <button
                type="button"
                onClick={openAddForm}
                className="mt-4 min-h-[42px] px-5 rounded-xl btn-primary-gradient text-sm font-medium cursor-pointer"
              >
                บันทึกการคัดกรองแรก
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto -mx-2 px-2">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#f0dae3] text-xs font-medium text-[#7f6372]">
                    <th className="py-3 px-2.5 whitespace-nowrap">idpreterm</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">วันที่รับบริการ</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">ชื่อ - นามสกุล</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">GA</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">UA</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">การตรวจUA</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">ผลUA</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">การรักษาUA</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">Vaginal inf.</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">PV</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">รักษา V.inf</th>
                    <th className="py-3 px-2.5 text-right whitespace-nowrap">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f6e7ee] text-[13px]">
                  {filteredScreenings.map((s) => (
                    <tr
                      key={s.id !== undefined ? `s-id-${s.id}` : `s-${s.idpreterm}`}
                      className="hover:bg-[#fff7fa] transition-colors"
                    >
                      <td className="py-3 px-2.5 text-xs font-medium text-[#9b2956] tabular-nums whitespace-nowrap">
                        {s.idpreterm}
                      </td>
                      <td className="py-3 px-2.5 tabular-nums text-[#593f4c] whitespace-nowrap">
                        {formatDateThai(s.visitdate)}
                      </td>
                      <td className="py-3 px-2.5">
                        <div className="font-medium text-[#2f1f27]">{s.fname}</div>
                        <div className="text-[11px] text-[#8e7482] tabular-nums">
                          HN {s.hn}
                        </div>
                      </td>
                      <td className="py-3 px-2.5 tabular-nums text-[#593f4c] whitespace-nowrap">
                        {s.ga !== null && s.ga !== undefined && s.ga !== '' ? `${s.ga}` : '—'}
                        {s.gaday !== null && s.gaday !== undefined && s.gaday !== ''
                          ? `+${s.gaday}d`
                          : ''}
                      </td>
                      <td className="py-3 px-2.5 text-[#593f4c] whitespace-nowrap">
                        {s.ua || '—'}
                      </td>
                      <td className="py-3 px-2.5 text-[#593f4c] whitespace-nowrap">
                        {s.chkua || '—'}
                      </td>
                      <td className="py-3 px-2.5 whitespace-nowrap">
                        {s.chkua === 'ไม่ตรวจ' ? (
                          <span className="text-[#a08694]">—</span>
                        ) : s.resultua === 'post' ? (
                          <span className="font-semibold text-[#c83e63]">post</span>
                        ) : s.resultua === 'neg' ? (
                          <span className="font-medium text-[#1e846b]">neg</span>
                        ) : (
                          <span className="text-[#8e7482]">{s.resultua || 'ไม่ระบุ'}</span>
                        )}
                      </td>
                      <td className="py-3 px-2.5 text-[#593f4c] whitespace-nowrap">
                        {s.chkua === 'ไม่ตรวจ' || s.resultua !== 'post' ? '—' : s.treat || '—'}
                      </td>
                      <td className="py-3 px-2.5 whitespace-nowrap">
                        {s.vinfect === 'infect' ? (
                          <span className="font-medium text-[#c83e63]">infect</span>
                        ) : s.vinfect === 'ไม่infect' ? (
                          <span className="text-[#1e846b]">ไม่infect</span>
                        ) : (
                          <span className="text-[#a08694]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-2.5 text-[#593f4c] whitespace-nowrap">
                        {s.pv || '—'}
                      </td>
                      <td className="py-3 px-2.5 text-[#593f4c] whitespace-nowrap">
                        {s.treatinfect || '—'}
                      </td>
                      <td className="py-3 px-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => openEditForm(s)}
                            aria-label={`แก้ไข ${s.idpreterm}`}
                            className="w-9 h-9 rounded-lg text-[#7f6372] hover:text-[#9b2956] hover:bg-[#faedf3] flex items-center justify-center cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(s)}
                            aria-label={`ลบ ${s.idpreterm}`}
                            className="w-9 h-9 rounded-lg text-[#7f6372] hover:text-[#c83e63] hover:bg-[#fdeef2] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Card List */}
            <div className="lg:hidden divide-y divide-[#f3e1e9]">
              {filteredScreenings.map((s) => (
                <div
                  key={s.id !== undefined ? `sm-id-${s.id}` : `sm-${s.idpreterm}`}
                  className="py-3.5 first:pt-1 last:pb-1 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-[#2f1f27] truncate">{s.fname}</p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#7f6372] mt-0.5 tabular-nums">
                        <span className="text-[#9b2956] font-medium">{s.idpreterm}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateThai(s.visitdate)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          GA {s.ga ?? '—'}
                          {s.gaday !== null && s.gaday !== undefined && s.gaday !== ''
                            ? `+${s.gaday}d`
                            : ''}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditForm(s)}
                        aria-label={`แก้ไข ${s.idpreterm}`}
                        className="w-11 h-11 rounded-xl text-[#7f6372] hover:bg-[#faedf3] flex items-center justify-center cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(s)}
                        aria-label={`ลบ ${s.idpreterm}`}
                        className="w-11 h-11 rounded-xl text-[#7f6372] hover:bg-[#fdeef2] hover:text-[#c83e63] flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#593f4c]">
                    <span>UA: {s.ua || '—'}</span>
                    <span aria-hidden="true">·</span>
                    <span>การตรวจUA: {s.chkua || '—'}</span>
                    {s.chkua !== 'ไม่ตรวจ' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            s.resultua === 'post'
                              ? 'font-semibold text-[#c83e63]'
                              : s.resultua === 'neg'
                                ? 'text-[#1e846b]'
                                : 'text-[#8e7482]'
                          }
                        >
                          ผลUA: {s.resultua || 'ไม่ระบุ'}
                        </span>
                      </>
                    )}
                    {s.chkua !== 'ไม่ตรวจ' && s.resultua === 'post' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>รักษาUA: {s.treat || '—'}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        s.vinfect === 'infect' ? 'font-medium text-[#c83e63]' : 'text-[#1e846b]'
                      }
                    >
                      V.inf: {s.vinfect || '—'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>PV: {s.pv || '—'}</span>
                    <span aria-hidden="true">·</span>
                    <span>รักษาV.inf: {s.treatinfect || '—'}</span>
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

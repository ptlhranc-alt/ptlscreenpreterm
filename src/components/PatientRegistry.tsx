import { useMemo, useState, useRef, useEffect, type FormEvent } from 'react';
import {
  Pencil,
  Plus,
  Search,
  Trash2,
  RefreshCw,
  AlertTriangle,
  Users,
  ArrowLeft,
  Save,
  ChevronDown,
} from 'lucide-react';
import { supabase, formatDbError, isPermissionError } from '../lib/supabase';
import { formatDateThai, getTodayISO, toDateInputValue } from '../lib/format';
import {
  confirmDelete,
  showError,
  showPermissionDenied,
  showSaved,
  showSaving,
} from '../lib/swal';
import type { HospitalRecord, PatientRecord } from '../types';

interface PatientRegistryProps {
  patients: PatientRecord[];
  hospitals: HospitalRecord[];
  loading: boolean;
  permissionError: boolean;
  onRefresh: () => Promise<void>;
  onOpenDbSetup: () => void;
}

interface PatientFormState {
  hn: string;
  fname: string;
  age: string;
  mobile: string;
  edc: string;
  notedate: string;
  totalresult: '' | 'pre term' | 'term';
  hospname: string;
  pregab: 'ติด' | 'ไม่ติด';
  ppreterm: 'ใช่' | 'ไม่ใช่';
  utrogestan: 'ได้' | 'ไม่ได้';
  cerctaqe: 'ทำ' | 'ไม่ทำ';
}

const createEmptyForm = (): PatientFormState => ({
  hn: '',
  fname: '',
  age: '',
  mobile: '',
  edc: '',
  notedate: getTodayISO(),
  totalresult: '',
  hospname: '',
  pregab: 'ไม่ติด',
  ppreterm: 'ไม่ใช่',
  utrogestan: 'ไม่ได้',
  cerctaqe: 'ไม่ทำ',
});

export default function PatientRegistry({
  patients,
  hospitals,
  loading,
  permissionError,
  onRefresh,
  onOpenDbSetup,
}: PatientRegistryProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [resultFilter, setResultFilter] = useState<'all' | 'pre term' | 'term' | 'empty'>('all');
  const [viewMode, setViewMode] = useState<'list' | 'form'>('list');
  const [editingRecord, setEditingRecord] = useState<PatientRecord | null>(null);
  const [form, setForm] = useState<PatientFormState>(createEmptyForm);
  const [saving, setSaving] = useState(false);

  // Searchable hospital dropdown state (from tblhospital.hospital)
  const [hospitalQuery, setHospitalQuery] = useState('');
  const [hospitalDropdownOpen, setHospitalDropdownOpen] = useState(false);
  const hospitalComboRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (hospitalComboRef.current && !hospitalComboRef.current.contains(event.target as Node)) {
        setHospitalDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const matchingHospitals = useMemo(() => {
    const q = hospitalQuery.trim().toLowerCase();
    if (!q) return hospitals.slice(0, 60);
    return hospitals
      .filter((h) => String(h.hospital || '').toLowerCase().includes(q))
      .slice(0, 60);
  }, [hospitals, hospitalQuery]);

  const filteredPatients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return patients.filter((p) => {
      if (resultFilter === 'pre term' && p.totalresult !== 'pre term') return false;
      if (resultFilter === 'term' && p.totalresult !== 'term') return false;
      if (resultFilter === 'empty' && p.totalresult) return false;
      if (!q) return true;
      return (
        String(p.hn || '').toLowerCase().includes(q) ||
        String(p.fname || '').toLowerCase().includes(q) ||
        String(p.mobile || '').toLowerCase().includes(q) ||
        String(p.hospname || '').toLowerCase().includes(q)
      );
    });
  }, [patients, searchTerm, resultFilter]);

  const counts = useMemo(() => {
    let preterm = 0;
    let term = 0;
    let empty = 0;
    for (const p of patients) {
      if (p.totalresult === 'pre term') preterm += 1;
      else if (p.totalresult === 'term') term += 1;
      else empty += 1;
    }
    return { all: patients.length, preterm, term, empty };
  }, [patients]);

  const openAddForm = () => {
    setEditingRecord(null);
    setForm(createEmptyForm());
    setHospitalQuery('');
    setHospitalDropdownOpen(false);
    setViewMode('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditForm = (record: PatientRecord) => {
    setEditingRecord(record);
    const hosp = String(record.hospname || '');
    setForm({
      hn: String(record.hn || ''),
      fname: String(record.fname || ''),
      age: record.age === null || record.age === undefined ? '' : String(record.age),
      mobile: String(record.mobile || ''),
      edc: toDateInputValue(record.edc),
      notedate: toDateInputValue(record.notedate) || getTodayISO(),
      totalresult:
        record.totalresult === 'pre term' || record.totalresult === 'term'
          ? record.totalresult
          : '',
      hospname: hosp,
      pregab: record.pregab === 'ติด' ? 'ติด' : 'ไม่ติด',
      ppreterm: record.ppreterm === 'ใช่' ? 'ใช่' : 'ไม่ใช่',
      utrogestan: record.utrogestan === 'ได้' ? 'ได้' : 'ไม่ได้',
      cerctaqe: record.cerctaqe === 'ทำ' ? 'ทำ' : 'ไม่ทำ',
    });
    setHospitalQuery(hosp);
    setHospitalDropdownOpen(false);
    setViewMode('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeForm = () => {
    if (saving) return;
    setViewMode('list');
    setEditingRecord(null);
    setHospitalDropdownOpen(false);
  };

  const selectHospital = (h: HospitalRecord) => {
    const val = String(h.hospital || '');
    setForm((prev) => ({ ...prev, hospname: val }));
    setHospitalQuery(val);
    setHospitalDropdownOpen(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const hn = form.hn.trim();
    const fname = form.fname.trim();

    if (!hn || !fname) {
      await showError('ข้อมูลไม่ครบถ้วน', 'กรุณากรอก HN และ ชื่อ-นามสกุล');
      return;
    }

    const ageVal = form.age.trim() === '' ? null : Number(form.age);
    if (ageVal !== null && (Number.isNaN(ageVal) || ageVal < 0 || ageVal > 120)) {
      await showError('อายุไม่ถูกต้อง', 'กรุณากรอกอายุเป็นตัวเลขที่ถูกต้อง (0 - 120 ปี)');
      return;
    }

    const payload = {
      hn,
      fname,
      age: ageVal,
      mobile: form.mobile.trim() || null,
      edc: form.edc || null,
      notedate: form.notedate || getTodayISO(),
      totalresult: form.totalresult || null,
      hospname: (form.hospname || hospitalQuery).trim() || null,
      pregab: form.pregab,
      ppreterm: form.ppreterm,
      utrogestan: form.utrogestan,
      cerctaqe: form.cerctaqe,
    };

    setSaving(true);
    showSaving(
      editingRecord ? 'กำลังอัปเดตข้อมูลทะเบียนบุคคล...' : 'กำลังบันทึกข้อมูลทะเบียนบุคคล...',
      'กรุณารอสักครู่',
    );

    try {
      let dbError = null;
      if (editingRecord) {
        let query = supabase.from('tblgen').update(payload);
        if (editingRecord.id !== undefined && editingRecord.id !== null) {
          query = query.eq('id', editingRecord.id);
        } else {
          query = query.eq('hn', editingRecord.hn);
        }
        const { error } = await query;
        dbError = error;
      } else {
        const { error } = await supabase.from('tblgen').insert([payload]);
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
      await showSaved('บันทึกเรียบร้อยแล้ว', `บันทึกข้อมูล ${fname} (HN: ${hn}) สำเร็จ`);
    } catch (err) {
      await showError('เกิดข้อผิดพลาด', formatDbError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (record: PatientRecord) => {
    const confirmed = await confirmDelete(`${record.fname} (HN: ${record.hn})`);
    if (!confirmed) return;

    showSaving('กำลังลบข้อมูล...', 'กรุณารอสักครู่');
    try {
      let query = supabase.from('tblgen').delete();
      if (record.id !== undefined && record.id !== null) {
        query = query.eq('id', record.id);
      } else {
        query = query.eq('hn', record.hn);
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
              aria-label="กลับไปหน้ารายการทะเบียนบุคคล"
              className="w-11 h-11 rounded-xl bg-white border border-[#efd4df] text-[#593f4c] hover:bg-[#fff5f9] flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#2f1f27]">
                {editingRecord ? 'แก้ไขข้อมูลทะเบียนบุคคล' : 'เพิ่มข้อมูลทะเบียนบุคคล'}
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
          {/* Section 1: Basic Info */}
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-[#9b2956] pb-2 border-b border-[#f4e2ea]">
              1. ข้อมูลทั่วไปของผู้รับบริการ
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              <div>
                <label htmlFor="p-hn" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  HN <span className="text-[#c83e63]">*</span>
                </label>
                <input
                  id="p-hn"
                  type="text"
                  required
                  value={form.hn}
                  onChange={(e) => setForm((f) => ({ ...f, hn: e.target.value }))}
                  placeholder="เช่น 6800123"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>

              <div className="md:col-span-2 lg:col-span-2">
                <label htmlFor="p-fname" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  ชื่อ-นามสกุล <span className="text-[#c83e63]">*</span>
                </label>
                <input
                  id="p-fname"
                  type="text"
                  required
                  value={form.fname}
                  onChange={(e) => setForm((f) => ({ ...f, fname: e.target.value }))}
                  placeholder="กรอกชื่อ-นามสกุลผู้รับบริการ"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>

              <div>
                <label htmlFor="p-age" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  อายุ (ปี)
                </label>
                <input
                  id="p-age"
                  type="number"
                  min={0}
                  max={120}
                  inputMode="numeric"
                  value={form.age}
                  onChange={(e) => setForm((f) => ({ ...f, age: e.target.value }))}
                  placeholder="เช่น 28"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>

              <div>
                <label htmlFor="p-mobile" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  เบอร์ติดต่อ
                </label>
                <input
                  id="p-mobile"
                  type="tel"
                  inputMode="tel"
                  value={form.mobile}
                  onChange={(e) => setForm((f) => ({ ...f, mobile: e.target.value }))}
                  placeholder="เช่น 081-234-5678"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>

              {/* Searchable hospname combobox from tblhospital */}
              <div className="relative" ref={hospitalComboRef}>
                <label htmlFor="p-hospname" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  สถานที่ฝากครรภ์
                </label>
                <div className="relative">
                  <input
                    id="p-hospname"
                    type="text"
                    autoComplete="off"
                    value={hospitalQuery}
                    onFocus={() => setHospitalDropdownOpen(true)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHospitalQuery(val);
                      setForm((prev) => ({ ...prev, hospname: val }));
                      setHospitalDropdownOpen(true);
                    }}
                    placeholder="พิมพ์ค้นหาสถานที่ฝากครรภ์..."
                    className="w-full min-h-[48px] pl-4 pr-10 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                  />
                  <ChevronDown className="w-4 h-4 text-[#a08694] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>

                {hospitalDropdownOpen && (
                  <div className="absolute z-20 left-0 right-0 mt-1 max-h-60 overflow-y-auto rounded-xl bg-white border border-[#efd4df] shadow-lg">
                    {matchingHospitals.length === 0 ? (
                      <div className="px-4 py-3 text-sm text-[#8e7482]">
                        {hospitals.length === 0
                          ? 'ไม่พบข้อมูลใน tblhospital'
                          : 'ไม่พบสถานที่ฝากครรภ์ที่ตรงกับคำค้นหา'}
                      </div>
                    ) : (
                      matchingHospitals.map((h, idx) => (
                        <button
                          key={`${h.hospital}-${idx}`}
                          type="button"
                          onClick={() => selectHospital(h)}
                          className="w-full text-left px-4 py-2.5 hover:bg-[#fff3f8] border-b border-[#f7e9ef] last:border-b-0 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="text-sm text-[#2f1f27] truncate">{h.hospital}</span>
                          {h.type && (
                            <span className="text-xs text-[#9b2956] shrink-0">{h.type}</span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Section 2: Risk Factors & Medications */}
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-[#9b2956] pb-2 border-b border-[#f4e2ea]">
              2. ข้อมูลความเสี่ยงและการดูแลรักษา
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div>
                <label htmlFor="p-pregab" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  ท้องติด
                </label>
                <select
                  id="p-pregab"
                  value={form.pregab}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, pregab: e.target.value as 'ติด' | 'ไม่ติด' }))
                  }
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                >
                  <option value="ไม่ติด">ไม่ติด</option>
                  <option value="ติด">ติด</option>
                </select>
              </div>

              <div>
                <label htmlFor="p-ppreterm" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  Previous Preterm
                </label>
                <select
                  id="p-ppreterm"
                  value={form.ppreterm}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, ppreterm: e.target.value as 'ใช่' | 'ไม่ใช่' }))
                  }
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                >
                  <option value="ไม่ใช่">ไม่ใช่</option>
                  <option value="ใช่">ใช่</option>
                </select>
              </div>

              <div>
                <label htmlFor="p-utrogestan" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  Utrogesta
                </label>
                <select
                  id="p-utrogestan"
                  value={form.utrogestan}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, utrogestan: e.target.value as 'ได้' | 'ไม่ได้' }))
                  }
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                >
                  <option value="ไม่ได้">ไม่ได้</option>
                  <option value="ได้">ได้</option>
                </select>
              </div>

              <div>
                <label htmlFor="p-cerctaqe" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  Cerctaqe
                </label>
                <select
                  id="p-cerctaqe"
                  value={form.cerctaqe}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, cerctaqe: e.target.value as 'ทำ' | 'ไม่ทำ' }))
                  }
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                >
                  <option value="ไม่ทำ">ไม่ทำ</option>
                  <option value="ทำ">ทำ</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section 3: EDC & Delivery Result */}
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-[#9b2956] pb-2 border-b border-[#f4e2ea]">
              3. ข้อมูลกำหนดคลอดและผลการคลอด
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <label htmlFor="p-edc" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  EDC
                </label>
                <input
                  id="p-edc"
                  type="date"
                  value={form.edc}
                  onChange={(e) => setForm((f) => ({ ...f, edc: e.target.value }))}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>

              <div>
                <label htmlFor="p-notedate" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  วันที่บันทึก
                </label>
                <input
                  id="p-notedate"
                  type="date"
                  value={form.notedate}
                  onChange={(e) => setForm((f) => ({ ...f, notedate: e.target.value }))}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
              </div>

              <div>
                <label htmlFor="p-totalresult" className="block text-sm font-medium text-[#593f4c] mb-1.5">
                  สรุปคลอด
                </label>
                <select
                  id="p-totalresult"
                  value={form.totalresult}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      totalresult: e.target.value as PatientFormState['totalresult'],
                    }))
                  }
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                >
                  <option value="">— ยังไม่ระบุ (ว่างได้) —</option>
                  <option value="pre term">pre term</option>
                  <option value="term">term</option>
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
            ทะเบียนบุคคล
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
            เพิ่มทะเบียนบุคคล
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
                ยังไม่ได้เปิดสิทธิ์เข้าถึงตาราง public.tblgen ใน Supabase
              </p>
              <p className="text-xs text-[#8f3f58] mt-0.5">
                กรุณารันคำสั่ง SQL เปิดสิทธิ์และตั้งค่า Row Level Security (RLS) Policy เพื่อเพิ่ม ลบ แก้ไข และค้นหาข้อมูลได้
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
              placeholder="ค้นหา HN, ชื่อ-นามสกุล, เบอร์ติดต่อ หรือสถานที่ฝากครรภ์..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-sm text-[#2f1f27] placeholder-[#a08694] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
            />
          </div>

          <div
            role="group"
            aria-label="กรองตามสรุปผลการคลอด"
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

        {/* Loading / Empty / Data states */}
        {loading && patients.length === 0 ? (
          <div className="space-y-3 py-4">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-12 rounded-xl bg-[#fceff4]/70 animate-pulse" />
            ))}
          </div>
        ) : filteredPatients.length === 0 ? (
          <div className="py-12 text-center">
            <Users className="w-10 h-10 text-[#d8b4c4] mx-auto mb-3" strokeWidth={1.5} />
            <p className="text-sm font-medium text-[#593f4c]">
              {patients.length === 0 ? 'ยังไม่มีข้อมูลทะเบียนบุคคล' : 'ไม่พบข้อมูลที่ตรงกับการค้นหา'}
            </p>
            <p className="text-xs text-[#8e7482] mt-1">
              {patients.length === 0
                ? 'เริ่มต้นด้วยการกดปุ่ม “เพิ่มทะเบียนบุคคล”'
                : 'ลองเปลี่ยนคำค้นหาหรือตัวกรองสรุปคลอด'}
            </p>
            {patients.length === 0 && !permissionError && (
              <button
                type="button"
                onClick={openAddForm}
                className="mt-4 min-h-[42px] px-5 rounded-xl btn-primary-gradient text-sm font-medium cursor-pointer"
              >
                เพิ่มรายการแรก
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
                    <th className="py-3 px-2.5 whitespace-nowrap">HN</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">ชื่อ-นามสกุล</th>
                    <th className="py-3 px-2.5 text-right whitespace-nowrap">อายุ</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">สถานที่ฝากครรภ์</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">ท้องติด</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">Prev. Preterm</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">Utrogesta</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">Cerctaqe</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">EDC</th>
                    <th className="py-3 px-2.5 whitespace-nowrap">สรุปคลอด</th>
                    <th className="py-3 px-2.5 text-right whitespace-nowrap">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f6e7ee] text-[13px]">
                  {filteredPatients.map((p) => (
                    <tr
                      key={p.id !== undefined ? `id-${p.id}` : `hn-${p.hn}`}
                      className="hover:bg-[#fff7fa] transition-colors"
                    >
                      <td className="py-3 px-2.5 font-medium text-[#9b2956] tabular-nums whitespace-nowrap">
                        {p.hn}
                      </td>
                      <td className="py-3 px-2.5">
                        <div className="font-medium text-[#2f1f27]">{p.fname}</div>
                        <div className="text-[11px] text-[#8e7482] tabular-nums">
                          {p.mobile || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-2.5 text-right tabular-nums text-[#593f4c]">
                        {p.age !== null && p.age !== undefined && p.age !== '' ? `${p.age}` : '—'}
                      </td>
                      <td className="py-3 px-2.5 text-[#593f4c]">
                        {p.hospname || '—'}
                      </td>
                      <td className="py-3 px-2.5 whitespace-nowrap">
                        <span className={p.pregab === 'ติด' ? 'font-semibold text-[#c83e63]' : 'text-[#593f4c]'}>
                          {p.pregab || 'ไม่ติด'}
                        </span>
                      </td>
                      <td className="py-3 px-2.5 whitespace-nowrap">
                        <span className={p.ppreterm === 'ใช่' ? 'font-semibold text-[#c83e63]' : 'text-[#593f4c]'}>
                          {p.ppreterm || 'ไม่ใช่'}
                        </span>
                      </td>
                      <td className="py-3 px-2.5 whitespace-nowrap">
                        <span className={p.utrogestan === 'ได้' ? 'font-medium text-[#1e846b]' : 'text-[#593f4c]'}>
                          {p.utrogestan || 'ไม่ได้'}
                        </span>
                      </td>
                      <td className="py-3 px-2.5 whitespace-nowrap">
                        <span className={p.cerctaqe === 'ทำ' ? 'font-medium text-[#1e846b]' : 'text-[#593f4c]'}>
                          {p.cerctaqe || 'ไม่ทำ'}
                        </span>
                      </td>
                      <td className="py-3 px-2.5 tabular-nums text-[#593f4c] whitespace-nowrap">
                        {formatDateThai(p.edc)}
                      </td>
                      <td className="py-3 px-2.5 whitespace-nowrap">
                        {p.totalresult === 'pre term' ? (
                          <span className="text-xs font-semibold text-[#c83e63]">pre term</span>
                        ) : p.totalresult === 'term' ? (
                          <span className="text-xs font-semibold text-[#1e846b]">term</span>
                        ) : (
                          <span className="text-xs text-[#a08694]">ยังไม่ระบุ</span>
                        )}
                      </td>
                      <td className="py-3 px-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => openEditForm(p)}
                            aria-label={`แก้ไข ${p.fname}`}
                            className="w-9 h-9 rounded-lg text-[#7f6372] hover:text-[#9b2956] hover:bg-[#faedf3] flex items-center justify-center cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(p)}
                            aria-label={`ลบ ${p.fname}`}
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
              {filteredPatients.map((p) => (
                <div
                  key={p.id !== undefined ? `m-id-${p.id}` : `m-hn-${p.hn}`}
                  className="py-3.5 first:pt-1 last:pb-1 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-[#2f1f27] truncate">{p.fname}</p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#7f6372] mt-0.5 tabular-nums">
                        <span className="text-[#9b2956] font-medium">HN {p.hn}</span>
                        <span aria-hidden="true">·</span>
                        <span>อายุ {p.age ?? '—'} ปี</span>
                        {p.totalresult && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                p.totalresult === 'pre term'
                                  ? 'font-semibold text-[#c83e63]'
                                  : 'font-semibold text-[#1e846b]'
                              }
                            >
                              {p.totalresult}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditForm(p)}
                        aria-label={`แก้ไข ${p.fname}`}
                        className="w-11 h-11 rounded-xl text-[#7f6372] hover:bg-[#faedf3] flex items-center justify-center cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(p)}
                        aria-label={`ลบ ${p.fname}`}
                        className="w-11 h-11 rounded-xl text-[#7f6372] hover:bg-[#fdeef2] hover:text-[#c83e63] flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#593f4c] tabular-nums">
                    {p.hospname && (
                      <>
                        <span>ฝากครรภ์: {p.hospname}</span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span>ท้องติด: {p.pregab || 'ไม่ติด'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Prev. Preterm: {p.ppreterm || 'ไม่ใช่'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Utrogesta: {p.utrogestan || 'ไม่ได้'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Cerctaqe: {p.cerctaqe || 'ไม่ทำ'}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#7f6372] tabular-nums">
                    <span>โทร: {p.mobile || '—'}</span>
                    <span aria-hidden="true">·</span>
                    <span>EDC: {formatDateThai(p.edc)}</span>
                    <span aria-hidden="true">·</span>
                    <span>บันทึก: {formatDateThai(p.notedate)}</span>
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

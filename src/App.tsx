import { useCallback, useEffect, useState } from 'react';
import {
  Users,
  Stethoscope,
  BarChart3,
  ShieldCheck,
  LogOut,
  HeartPulse,
  Menu,
  X,
  Activity,
  FileBarChart2,
  CalendarClock,
} from 'lucide-react';
import { supabase, isPermissionError } from './lib/supabase';
import { showToast } from './lib/swal';
import AuthScreen from './components/AuthScreen';
import PatientRegistry from './components/PatientRegistry';
import UtiTracking from './components/UtiTracking';
import TaclTracking from './components/TaclTracking';
import ReportsDashboard from './components/ReportsDashboard';
import TaclReports from './components/TaclReports';
import EdcReport from './components/EdcReport';
import DbSetupPanel from './components/DbSetupPanel';
import type {
  AppTab,
  HospitalRecord,
  PatientRecord,
  ScreeningRecord,
  TaclRecord,
  UserSession,
} from './types';

const SESSION_KEY = 'preterm_user_session_v1';

function readStoredSession(): UserSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserSession>;
    if (!parsed || typeof parsed.username !== 'string' || !parsed.username) return null;
    return {
      username: parsed.username,
      fullname: String(parsed.fullname || parsed.username),
      status: String(parsed.status || 'y'),
      hospital: String(parsed.hospital || ''),
    };
  } catch {
    return null;
  }
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; description: string; icon: typeof Users }> = [
  { id: 'patients', label: 'ทะเบียนบุคคล', description: 'เพิ่ม ลบ แก้ไข และค้นหาข้อมูล tblgen', icon: Users },
  { id: 'uti', label: 'ติดตามUTI', description: 'คัดกรอง UA, Vaginal inf. และ PV', icon: Stethoscope },
  { id: 'tacl', label: 'ตรวจTACL', description: 'บันทึกและแปลผล TACL / TVCL (tbltacl)', icon: Activity },
  { id: 'reports', label: 'รายงานสรุปผล', description: 'กราฟและตารางสรุปตามช่วง visitdate', icon: BarChart3 },
  { id: 'tacl_reports', label: 'รายงานผลTACL', description: 'กราฟและตารางสรุปตามช่วง servdate', icon: FileBarChart2 },
  { id: 'edc_reports', label: 'รายงานEDC', description: 'รายชื่อตามช่วงวันที่ edc และส่งออก .xlsx', icon: CalendarClock },
  { id: 'dbsetup', label: 'ตั้งค่าสิทธิ์ DB', description: 'ต้องใช้รหัสผ่านสำหรับผู้ดูแลระบบ', icon: ShieldCheck },
];

export default function App() {
  const [session, setSession] = useState<UserSession | null>(() => readStoredSession());
  const [activeTab, setActiveTab] = useState<AppTab>('patients');
  const [menuOpen, setMenuOpen] = useState(false);

  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [hospitals, setHospitals] = useState<HospitalRecord[]>([]);
  const [screenings, setScreenings] = useState<ScreeningRecord[]>([]);
  const [taclRecords, setTaclRecords] = useState<TaclRecord[]>([]);

  const [loadingPatients, setLoadingPatients] = useState(false);
  const [loadingScreenings, setLoadingScreenings] = useState(false);
  const [loadingTacl, setLoadingTacl] = useState(false);

  const [patientsPermError, setPatientsPermError] = useState(false);
  const [screeningsPermError, setScreeningsPermError] = useState(false);
  const [taclPermError, setTaclPermError] = useState(false);

  const loadPatients = useCallback(async () => {
    setLoadingPatients(true);
    try {
      const { data, error } = await supabase
        .from('tblgen')
        .select('*')
        .order('notedate', { ascending: false });

      if (error) {
        if (isPermissionError(error)) {
          setPatientsPermError(true);
        }
        return;
      }
      setPatientsPermError(false);
      setPatients((data || []) as PatientRecord[]);
    } finally {
      setLoadingPatients(false);
    }
  }, []);

  const loadHospitals = useCallback(async () => {
    const { data, error } = await supabase
      .from('tblhospital')
      .select('hospital, type')
      .order('hospital', { ascending: true });
    if (!error && data) {
      setHospitals(data as HospitalRecord[]);
    }
  }, []);

  const loadScreenings = useCallback(async () => {
    setLoadingScreenings(true);
    try {
      const { data, error } = await supabase
        .from('tblscreenpre')
        .select('*')
        .order('visitdate', { ascending: false });

      if (error) {
        if (isPermissionError(error)) {
          setScreeningsPermError(true);
        }
        return;
      }
      setScreeningsPermError(false);
      setScreenings((data || []) as ScreeningRecord[]);
    } finally {
      setLoadingScreenings(false);
    }
  }, []);

  const loadTacl = useCallback(async () => {
    setLoadingTacl(true);
    try {
      const { data, error } = await supabase
        .from('tbltacl')
        .select('*')
        .order('servdate', { ascending: false });

      if (error) {
        if (isPermissionError(error)) {
          setTaclPermError(true);
        }
        return;
      }
      setTaclPermError(false);
      setTaclRecords((data || []) as TaclRecord[]);
    } finally {
      setLoadingTacl(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadPatients(), loadHospitals(), loadScreenings(), loadTacl()]);
  }, [loadPatients, loadHospitals, loadScreenings, loadTacl]);

  useEffect(() => {
    if (session) {
      void refreshAll();
    }
  }, [session, refreshAll]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && menuOpen) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen]);

  const navigateTo = (tab: AppTab) => {
    setActiveTab(tab);
    setMenuOpen(false);
  };

  const handleLogin = (newSession: UserSession) => {
    try {
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(newSession));
    } catch {
      // sessionStorage unavailable
    }
    setSession(newSession);
    setActiveTab('patients');
    setMenuOpen(false);
  };

  const handleLogout = () => {
    try {
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    setSession(null);
    setMenuOpen(false);
    setPatients([]);
    setHospitals([]);
    setScreenings([]);
    setTaclRecords([]);
    setPatientsPermError(false);
    setScreeningsPermError(false);
    setTaclPermError(false);
    void showToast('ออกจากระบบเรียบร้อยแล้ว', 'info');
  };

  if (!session) {
    return <AuthScreen onLogin={handleLogin} />;
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab);

  return (
    <div className="min-h-screen pastel-canvas flex flex-col">
      {/* Unified Sticky Top Bar with Hamburger Menu (Desktop & Mobile) */}
      <header className="sticky top-0 z-30 h-[60px] bg-white/88 backdrop-blur-md border-b border-[#f2d6e3] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="เปิดเมนูนำทาง"
            aria-expanded={menuOpen}
            aria-controls="hamburger-drawer"
            className="w-11 h-11 rounded-xl bg-[#fff3f8] hover:bg-[#fce6ef] border border-[#f2d5e2] text-[#9b2956] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => navigateTo('patients')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#ee7ea9] to-[#c84076] text-white flex items-center justify-center shadow-sm shrink-0">
              <HeartPulse className="w-4.5 h-4.5" />
            </div>
            <span className="font-display text-lg font-semibold tracking-tight text-[#2f1f27] whitespace-nowrap shrink-0">
              คัดกรองPreTerm
            </span>
          </button>

          <span aria-hidden="true" className="hidden sm:inline text-[#d8b8c7]">
            /
          </span>
          <span className="hidden sm:inline text-sm font-medium text-[#7f6372] truncate">
            {activeNav?.label}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden md:flex items-center gap-2 text-xs text-[#7f6372] whitespace-nowrap">
            <span className="font-medium text-[#2f1f27]">{session.fullname}</span>
            {session.hospital && (
              <>
                <span aria-hidden="true">·</span>
                <span>{session.hospital}</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="ออกจากระบบ"
            className="min-h-[40px] px-3 rounded-xl text-sm font-medium text-[#7f6372] hover:bg-[#fdeef2] hover:text-[#c83e63] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">ออกจากระบบ</span>
          </button>
        </div>
      </header>

      {/* Slide-Over Hamburger Navigation Drawer */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 flex no-print"
          role="dialog"
          aria-modal="true"
          aria-label="เมนูหลัก"
        >
          {/* Backdrop */}
          <div
            onClick={() => setMenuOpen(false)}
            className="fixed inset-0 bg-[#2f1f27]/35 backdrop-blur-xs transition-opacity"
          />

          {/* Drawer Panel */}
          <aside
            id="hamburger-drawer"
            className="relative z-10 w-[300px] max-w-[85vw] h-full bg-gradient-to-b from-white via-[#fff9fb] to-[#fceef4] border-r border-[#f2d6e3] shadow-2xl flex flex-col justify-between p-5 overflow-y-auto"
          >
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#f4e2ea]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#ee7ea9] to-[#c84076] text-white flex items-center justify-center shadow-sm shrink-0">
                    <HeartPulse className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-lg font-semibold text-[#2f1f27] truncate">
                      คัดกรองPreTerm
                    </p>
                    <p className="text-xs text-[#7f6372] truncate">
                      {session.hospital || 'ระบบคัดกรองคลอดก่อนกำหนด'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="ปิดเมนู"
                  className="w-10 h-10 rounded-xl text-[#7f6372] hover:bg-[#faedf3] flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="space-y-1.5" aria-label="รายการเมนู">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      className={`w-full min-h-[52px] px-4 py-2.5 rounded-2xl text-left flex items-center gap-3.5 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-gradient-to-r from-[#fce5ee] to-[#f7ecf6] text-[#9b2956] border border-[#f2cbd9]'
                          : 'text-[#593f4c] hover:bg-[#fff3f8] border border-transparent'
                      }`}
                    >
                      <Icon
                        className={`w-5 h-5 shrink-0 ${
                          isActive ? 'text-[#c84076]' : 'text-[#9b7e8c]'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold leading-tight truncate">
                          {item.label}
                        </p>
                        <p className="text-xs text-[#876d7b] mt-0.5 truncate">
                          {item.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="pt-4 mt-4 border-t border-[#f2dce5] space-y-3">
              <div className="px-2">
                <p className="text-sm font-semibold text-[#2f1f27] truncate">{session.fullname}</p>
                <p className="text-xs text-[#7f6372] truncate mt-0.5">
                  ผู้ใช้งาน: {session.username}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[44px] px-4 rounded-xl bg-white border border-[#f0d5e0] text-sm font-medium text-[#b5375d] hover:bg-[#fff1f4] flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                ออกจากระบบ
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Full-Width Workspace Viewport */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'patients' && (
          <PatientRegistry
            patients={patients}
            hospitals={hospitals}
            loading={loadingPatients}
            permissionError={patientsPermError}
            onRefresh={loadPatients}
            onOpenDbSetup={() => navigateTo('dbsetup')}
          />
        )}

        {activeTab === 'uti' && (
          <UtiTracking
            screenings={screenings}
            patients={patients}
            loading={loadingScreenings}
            permissionError={screeningsPermError}
            onRefresh={refreshAll}
            onOpenDbSetup={() => navigateTo('dbsetup')}
          />
        )}

        {activeTab === 'tacl' && (
          <TaclTracking
            records={taclRecords}
            patients={patients}
            loading={loadingTacl}
            permissionError={taclPermError}
            onRefresh={refreshAll}
            onOpenDbSetup={() => navigateTo('dbsetup')}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsDashboard
            patients={patients}
            screenings={screenings}
            permissionError={patientsPermError || screeningsPermError}
            onOpenDbSetup={() => navigateTo('dbsetup')}
          />
        )}

        {activeTab === 'tacl_reports' && (
          <TaclReports
            records={taclRecords}
            permissionError={taclPermError}
            onOpenDbSetup={() => navigateTo('dbsetup')}
          />
        )}

        {activeTab === 'edc_reports' && (
          <EdcReport
            patients={patients}
            permissionError={patientsPermError}
            onOpenDbSetup={() => navigateTo('dbsetup')}
          />
        )}

        {activeTab === 'dbsetup' && (
          <DbSetupPanel onRefreshData={() => void refreshAll()} />
        )}
      </main>
    </div>
  );
}

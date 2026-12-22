import { useState, useEffect, useCallback, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Database,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  Lock,
  Eye,
  EyeOff,
  Unlock,
} from 'lucide-react';
import {
  SQL_GRANT_ACCESS,
  SQL_RLS_POLICY,
  SQL_ALL_COMBINED,
  SUPABASE_URL,
  checkTablesHealth,
} from '../lib/supabase';
import { showError, showToast } from '../lib/swal';
import type { TableHealth } from '../types';

interface DbSetupPanelProps {
  onRefreshData: () => void;
}

const DB_SETUP_SALT = 'pt_db_2026_salt';
const DB_SETUP_HASH = 'deac903beaaf88a9934239478110ecf19596dc2999eba61d44a8f2ba145a2d3d';

async function verifyDbPassword(input: string): Promise<boolean> {
  const encoded = new TextEncoder().encode(`${DB_SETUP_SALT}:${input}`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (hex.length !== DB_SETUP_HASH.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i += 1) {
    diff |= hex.charCodeAt(i) ^ DB_SETUP_HASH.charCodeAt(i);
  }
  return diff === 0;
}

export default function DbSetupPanel({ onRefreshData }: DbSetupPanelProps) {
  const [unlocked, setUnlocked] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const [copiedKey, setCopiedKey] = useState<'grant' | 'rls' | 'all' | null>(null);
  const [health, setHealth] = useState<TableHealth[]>([]);
  const [checking, setChecking] = useState(false);

  const runHealthCheck = useCallback(async () => {
    setChecking(true);
    try {
      const res = await checkTablesHealth();
      setHealth(res);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (unlocked) {
      void runHealthCheck();
    }
  }, [unlocked, runHealthCheck]);

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!passwordInput) {
      await showError('กรุณากรอกรหัสผ่าน', 'ต้องระบุรหัสผ่านเพื่อเข้าถึงเมนูตั้งค่าสิทธิ์ DB');
      return;
    }
    setVerifying(true);
    try {
      const ok = await verifyDbPassword(passwordInput);
      if (!ok) {
        await showError('รหัสผ่านไม่ถูกต้อง', 'กรุณาตรวจสอบรหัสผ่านและลองใหม่อีกครั้ง');
        return;
      }
      setUnlocked(true);
      setPasswordInput('');
      void showToast('ปลดล็อกเมนูตั้งค่าสิทธิ์ DB แล้ว');
    } finally {
      setVerifying(false);
    }
  };

  const handleLock = () => {
    setUnlocked(false);
    setPasswordInput('');
    setShowPassword(false);
    setHealth([]);
  };

  const copySql = async (text: string, key: 'grant' | 'rls' | 'all') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      void showToast('คัดลอกคำสั่ง SQL เรียบร้อยแล้ว');
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      void showToast('ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาเลือกข้อความแล้วคัดลอก', 'warning');
    }
  };

  if (!unlocked) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center py-8 px-2">
        <div className="w-full max-w-md surface-card rounded-3xl p-7 sm:p-9 space-y-6">
          <div className="text-center space-y-2.5">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#fce4ee] to-[#f4d7e6] text-[#9b2956] flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="font-display text-2xl font-semibold text-[#2f1f27]">
              ตั้งค่าสิทธิ์ DB
            </h2>
            <p className="text-sm text-[#7f6372]">
              เมนูนี้จำกัดสิทธิ์เฉพาะผู้ดูแลระบบ กรุณากรอกรหัสผ่านเพื่อเข้าใช้งาน
            </p>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label
                htmlFor="db-setup-password"
                className="block text-sm font-medium text-[#593f4c] mb-1.5"
              >
                รหัสผ่าน
              </label>
              <div className="relative">
                <input
                  id="db-setup-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="off"
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="กรอกรหัสผ่านเพื่อปลดล็อก"
                  className="w-full min-h-[48px] pl-4 pr-12 rounded-xl bg-[#fffafd] border border-[#efd4df] text-base text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/35 focus:border-[#d64d84]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-lg text-[#7f6372] hover:bg-[#faedf3] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={verifying}
              className="w-full min-h-[48px] rounded-xl btn-primary-gradient text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              {verifying ? 'กำลังตรวจสอบ...' : 'เข้าสู่เมนูตั้งค่าสิทธิ์ DB'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#2f1f27]">
            ตั้งค่าสิทธิ์ฐานข้อมูล Supabase
          </h2>
          <p className="mt-1 text-sm text-[#7f6372]">
            เปิดสิทธิ์เข้าถึง schema, ตาราง tbltacl / tblgen / tblscreenpre และตั้งค่า Row Level Security (RLS) Policy
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleLock}
            className="min-h-[42px] px-4 rounded-xl bg-white border border-[#efd4df] text-sm font-medium text-[#7f6372] hover:bg-[#fdeef2] hover:text-[#b5375d] flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Lock className="w-4 h-4" />
            ล็อกหน้านี้
          </button>
          <button
            type="button"
            onClick={() => {
              void runHealthCheck();
              onRefreshData();
            }}
            disabled={checking}
            className="min-h-[42px] px-4 rounded-xl bg-white border border-[#efd4df] text-sm font-medium text-[#593f4c] hover:bg-[#fff5f9] flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            ตรวจสอบสิทธิ์อีกครั้ง
          </button>
          <button
            type="button"
            onClick={() => void copySql(SQL_ALL_COMBINED, 'all')}
            className="min-h-[42px] px-4 rounded-xl btn-primary-gradient text-sm font-medium flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedKey === 'all' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            คัดลอกคำสั่งทั้งหมด
          </button>
        </div>
      </div>

      {/* Live Table Permission Status */}
      <div className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-rose-100">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-[#c84076]" />
            <h3 className="font-display text-base font-semibold text-[#2f1f27]">
              ผลการตรวจสอบสิทธิ์การเชื่อมต่อตาราง
            </h3>
          </div>
          <span className="text-xs text-[#7f6372] truncate max-w-full">
            {SUPABASE_URL}
          </span>
        </div>

        <div className="mt-4 divide-y divide-rose-100/80">
          {checking && health.length === 0 ? (
            <div className="py-6 text-sm text-[#7f6372]">กำลังตรวจสอบสิทธิ์การเข้าถึง...</div>
          ) : (
            health.map((item) => (
              <div
                key={item.table}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <span className="text-sm font-semibold text-[#2f1f27]">
                    public.{item.table}
                  </span>
                  {item.ok ? (
                    <span className="ml-3 text-xs text-[#7f6372] tabular-nums">
                      พบ {item.count ?? 0} รายการ
                    </span>
                  ) : (
                    <p className="text-xs text-[#b5375d] mt-0.5">
                      {item.code ? `Error ${item.code}: ` : ''}
                      {item.message || 'ไม่สามารถเข้าถึงตารางได้'}
                    </p>
                  )}
                </div>
                <div className="text-xs font-medium flex items-center gap-1.5 shrink-0">
                  {item.ok ? (
                    <span className="text-[#1e846b] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" />
                      เชื่อมต่อสำเร็จ
                    </span>
                  ) : (
                    <span className="text-[#c83e63] flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" />
                      ยังไม่มีสิทธิ์เข้าถึง
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Step 1 SQL */}
      <div className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[#2f1f27]">
              1. เปิดสิทธิ์เข้าถึง Schema, ตาราง tbltacl / tblgen / tblscreenpre และเพิ่มคอลัมน์ใหม่
            </h3>
            <p className="text-xs text-[#7f6372] mt-0.5">
              นำไปรันใน Supabase Dashboard → SQL Editor → New query → Run
            </p>
          </div>
          <button
            type="button"
            onClick={() => void copySql(SQL_GRANT_ACCESS, 'grant')}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#faedf3] hover:bg-[#f6dfea] text-sm font-medium text-[#9b2956] flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedKey === 'grant' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            คัดลอกส่วนที่ 1
          </button>
        </div>
        <pre className="p-4 rounded-xl bg-[#2a1d24] text-[#fceef4] text-xs sm:text-[13px] leading-relaxed overflow-x-auto">
          <code>{SQL_GRANT_ACCESS}</code>
        </pre>
      </div>

      {/* Step 2 SQL */}
      <div className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[#2f1f27]">
              2. ตั้งค่า Row Level Security (RLS) Policy สำหรับตาราง tbltacl
            </h3>
            <p className="text-xs text-[#7f6372] mt-0.5">
              เปิดใช้งาน RLS และสร้าง Policy สำหรับ SELECT, INSERT, UPDATE และ DELETE
            </p>
          </div>
          <button
            type="button"
            onClick={() => void copySql(SQL_RLS_POLICY, 'rls')}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#faedf3] hover:bg-[#f6dfea] text-sm font-medium text-[#9b2956] flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedKey === 'rls' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            คัดลอกส่วนที่ 2
          </button>
        </div>
        <pre className="p-4 rounded-xl bg-[#2a1d24] text-[#fceef4] text-xs sm:text-[13px] leading-relaxed overflow-x-auto">
          <code>{SQL_RLS_POLICY}</code>
        </pre>
      </div>
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, HeartHandshake, Lock } from 'lucide-react';
import { supabase, formatDbError } from '../lib/supabase';
import { verifyPassword } from '../lib/format';
import { showSaving, showSaved, showError } from '../lib/swal';
import type { UserSession } from '../types';

interface AuthScreenProps {
  onLogin: (session: UserSession) => void;
}

const HERO_IMAGE = '/src/assets/images/maternal_care_hero_1797848788759.jpg';

export default function AuthScreen({ onLogin }: AuthScreenProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const username = loginUsername.trim();
    const password = loginPassword;

    if (!username || !password) {
      await showError('ข้อมูลไม่ครบถ้วน', 'กรุณากรอกชื่อผู้ใช้งานและรหัสผ่าน');
      return;
    }

    setSubmitting(true);
    showSaving('กำลังเข้าสู่ระบบ...', 'กำลังตรวจสอบข้อมูลผู้ใช้งาน');

    try {
      const { data, error } = await supabase
        .from('tbllogin')
        .select('username, password, fullname, status, hospital')
        .eq('username', username)
        .maybeSingle();

      if (error) {
        await showError('ไม่สามารถเข้าสู่ระบบได้', formatDbError(error));
        return;
      }

      if (!data) {
        await showError('ไม่พบบัญชีผู้ใช้งาน', 'ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง');
        return;
      }

      const valid = await verifyPassword(password, String(data.password || ''));
      if (!valid) {
        await showError('รหัสผ่านไม่ถูกต้อง', 'กรุณาตรวจสอบรหัสผ่านและลองใหม่อีกครั้ง');
        return;
      }

      const statusVal = String(data.status || '').trim().toLowerCase();
      if (statusVal === 'n' || statusVal === 'inactive' || statusVal === 'pending') {
        await showError('บัญชียังไม่เปิดใช้งาน', 'กรุณาติดต่อผู้ดูแลระบบเพื่อเปิดใช้งานบัญชีนี้');
        return;
      }

      const session: UserSession = {
        username: String(data.username),
        fullname: String(data.fullname || data.username),
        status: String(data.status || 'y'),
        hospital: String(data.hospital || ''),
      };

      await showSaved('เข้าสู่ระบบสำเร็จ', `ยินดีต้อนรับ ${session.fullname}`);
      onLogin(session);
    } catch (err) {
      await showError('เกิดข้อผิดพลาด', formatDbError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen pastel-canvas flex items-center justify-center p-4 sm:p-6 lg:p-10">
      <div className="w-full max-w-5xl surface-card rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left Editorial Hero Panel */}
        <div className="relative lg:col-span-5 bg-gradient-to-br from-[#fff0f5] via-[#fce4ee] to-[#f6d9e7] flex flex-col justify-between overflow-hidden min-h-[260px] lg:min-h-[560px]">
          {!imgFailed ? (
            <img
              src={HERO_IMAGE}
              alt="ภาพประกอบการดูแลสุขภาพคุณแม่ตั้งครรภ์และป้องกันการคลอดก่อนกำหนด"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover object-center absolute inset-0"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#fff0f5] to-[#f7d8e5]">
              <HeartHandshake className="w-24 h-24 text-[#d64d84]/40" strokeWidth={1.25} />
            </div>
          )}

          {/* Subtle top scrim for brand mark legibility */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(255,245,249,0.65) 0%, rgba(255,245,249,0) 32%)',
            }}
          />

          <div className="relative z-10 p-6 sm:p-8 flex items-center gap-2.5">
            <span className="font-display text-lg font-semibold tracking-tight text-[#4c1e34]">
              คัดกรองPreTerm
            </span>
          </div>
        </div>

        {/* Right Login Form Panel */}
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center bg-white/92">
          <div className="w-full max-w-md mx-auto">
            <form onSubmit={handleLoginSubmit} className="space-y-5">
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="login-username"
                    className="block text-sm font-medium text-[#593f4c] mb-1.5"
                  >
                    ชื่อผู้ใช้งาน (username)
                  </label>
                  <input
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    required
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    placeholder="เช่น nurse01"
                    className="w-full min-h-[46px] px-4 rounded-xl bg-[#fffafd] border border-[#efd4df] text-[#2f1f27] placeholder-[#b298a5] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/40 focus:border-[#d64d84] transition-colors"
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-sm font-medium text-[#593f4c] mb-1.5"
                  >
                    รหัสผ่าน (password)
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="กรอกรหัสผ่าน"
                      className="w-full min-h-[46px] pl-4 pr-12 rounded-xl bg-[#fffafd] border border-[#efd4df] text-[#2f1f27] placeholder-[#b298a5] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/40 focus:border-[#d64d84] transition-colors"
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
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] px-6 rounded-xl btn-primary-gradient font-display font-medium text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                {submitting ? 'กำลังตรวจสอบ...' : 'เข้าสู่ระบบ'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

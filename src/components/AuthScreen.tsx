import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, HeartHandshake, Lock, UserPlus, LogIn } from 'lucide-react';
import { supabase, formatDbError } from '../lib/supabase';
import { hashPassword, verifyPassword } from '../lib/format';
import { showSaving, showSaved, showError } from '../lib/swal';
import type { UserSession } from '../types';

interface AuthScreenProps {
  onLogin: (session: UserSession) => void;
}

const HERO_IMAGE = '/src/assets/images/maternal_care_hero_1797848788759.jpg';

export default function AuthScreen({ onLogin }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  // Login fields
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register fields (tbllogin: username, password, fullname, status, hospital)
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regFullname, setRegFullname] = useState('');
  const [regStatus, setRegStatus] = useState<'y' | 'n'>('y');
  const [regHospital, setRegHospital] = useState('');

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

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const username = regUsername.trim();
    const fullname = regFullname.trim();
    const hospital = regHospital.trim();

    if (!username || !regPassword || !fullname || !hospital) {
      await showError('ข้อมูลไม่ครบถ้วน', 'กรุณากรอกข้อมูลให้ครบทุกช่อง');
      return;
    }

    if (regPassword.length < 4) {
      await showError('รหัสผ่านสั้นเกินไป', 'กรุณาตั้งรหัสผ่านอย่างน้อย 4 ตัวอักษร');
      return;
    }

    if (regPassword !== regConfirmPassword) {
      await showError('รหัสผ่านไม่ตรงกัน', 'กรุณายืนยันรหัสผ่านให้ตรงกัน');
      return;
    }

    setSubmitting(true);
    showSaving('กำลังบันทึกการลงทะเบียน...', 'กำลังตรวจสอบและสร้างบัญชีในระบบ');

    try {
      const { data: existing, error: checkError } = await supabase
        .from('tbllogin')
        .select('username')
        .eq('username', username)
        .maybeSingle();

      if (checkError) {
        await showError('ไม่สามารถตรวจสอบชื่อผู้ใช้ได้', formatDbError(checkError));
        return;
      }

      if (existing) {
        await showError('ชื่อผู้ใช้นี้มีอยู่ในระบบแล้ว', 'กรุณาเลือกชื่อผู้ใช้งาน (username) อื่น');
        return;
      }

      const hashedPassword = await hashPassword(regPassword);

      const { error: insertError } = await supabase.from('tbllogin').insert([
        {
          username,
          password: hashedPassword,
          fullname,
          status: regStatus,
          hospital,
        },
      ]);

      if (insertError) {
        await showError('ลงทะเบียนไม่สำเร็จ', formatDbError(insertError));
        return;
      }

      await showSaved(
        'ลงทะเบียนเรียบร้อยแล้ว',
        regStatus === 'y'
          ? 'คุณสามารถเข้าสู่ระบบด้วยชื่อผู้ใช้งานและรหัสผ่านนี้ได้ทันที'
          : 'บันทึกบัญชีแล้ว กรุณารอผู้ดูแลเปิดใช้งานบัญชี',
      );

      setLoginUsername(username);
      setLoginPassword('');
      setRegUsername('');
      setRegPassword('');
      setRegConfirmPassword('');
      setRegFullname('');
      setRegHospital('');
      setRegStatus('y');
      setMode('login');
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
        <div className="relative lg:col-span-5 bg-gradient-to-br from-[#fff0f5] via-[#fce4ee] to-[#f6d9e7] flex flex-col justify-between overflow-hidden min-h-[260px] lg:min-h-[600px]">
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

          {/* Subtle gradient scrim ensuring WCAG AA readability */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(255,245,249,0.55) 0%, rgba(255,245,249,0.12) 45%, rgba(62,27,43,0.72) 100%)',
            }}
          />

          <div className="relative z-10 p-6 sm:p-8 flex items-center gap-2.5">
            <span className="font-display text-lg font-semibold tracking-tight text-[#4c1e34]">
              คัดกรองPreTerm
            </span>
          </div>

          <div className="relative z-10 p-6 sm:p-8 text-white">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold leading-snug text-balance">
              ระบบคัดกรองความเสี่ยงคลอดก่อนกำหนด
            </h1>
            <p className="mt-2.5 text-sm text-rose-50/95 leading-relaxed max-w-sm">
              บันทึกทะเบียนบุคคล ติดตามภาวะติดเชื้อทางเดินปัสสาวะ (UTI) และสรุปรายงานข้อมูลเชิงลึกอย่างเป็นระบบ
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-rose-100/90">
              <span>ทะเบียนบุคคล</span>
              <span aria-hidden="true">·</span>
              <span>ติดตาม UTI</span>
              <span aria-hidden="true">·</span>
              <span>รายงานและกราฟ</span>
            </div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center bg-white/92">
          <div className="w-full max-w-md mx-auto">
            {/* Mode Switcher */}
            <div
              role="tablist"
              aria-label="เลือกการเข้าใช้งาน"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#faedf3] mb-7"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => setMode('login')}
                className={`min-h-[44px] rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white text-[#9b2956] shadow-sm'
                    : 'text-[#7f6372] hover:text-[#2f1f27]'
                }`}
              >
                <LogIn className="w-4 h-4 shrink-0" />
                เข้าสู่ระบบ
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => setMode('register')}
                className={`min-h-[44px] rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white text-[#9b2956] shadow-sm'
                    : 'text-[#7f6372] hover:text-[#2f1f27]'
                }`}
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                ลงทะเบียน
              </button>
            </div>

            {mode === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[#2f1f27]">
                    ยินดีต้อนรับกลับมา
                  </h2>
                  <p className="mt-1 text-sm text-[#7f6372]">
                    กรอกชื่อผู้ใช้งานและรหัสผ่านจากทะเบียน tbllogin เพื่อเข้าสู่ระบบ
                  </p>
                </div>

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
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[#2f1f27]">
                    ลงทะเบียนผู้ใช้งานใหม่
                  </h2>
                  <p className="mt-1 text-sm text-[#7f6372]">
                    บันทึกข้อมูลบัญชีผู้ใช้งานลงตาราง tbllogin
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="reg-username"
                      className="block text-sm font-medium text-[#593f4c] mb-1"
                    >
                      ชื่อผู้ใช้งาน (username)
                    </label>
                    <input
                      id="reg-username"
                      type="text"
                      required
                      value={regUsername}
                      onChange={(e) => setRegUsername(e.target.value)}
                      placeholder="เช่น staff01"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#fffafd] border border-[#efd4df] text-[#2f1f27] placeholder-[#b298a5] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/40 focus:border-[#d64d84]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="reg-status"
                      className="block text-sm font-medium text-[#593f4c] mb-1"
                    >
                      สถานะ (status)
                    </label>
                    <select
                      id="reg-status"
                      value={regStatus}
                      onChange={(e) => setRegStatus(e.target.value as 'y' | 'n')}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#fffafd] border border-[#efd4df] text-[#2f1f27] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/40 focus:border-[#d64d84]"
                    >
                      <option value="y">y (เปิดใช้งาน)</option>
                      <option value="n">n (รออนุมัติ)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-fullname"
                    className="block text-sm font-medium text-[#593f4c] mb-1"
                  >
                    ชื่อ-นามสกุล (fullname)
                  </label>
                  <input
                    id="reg-fullname"
                    type="text"
                    required
                    value={regFullname}
                    onChange={(e) => setRegFullname(e.target.value)}
                    placeholder="เช่น นางสาวสมใจ รักดี"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#fffafd] border border-[#efd4df] text-[#2f1f27] placeholder-[#b298a5] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/40 focus:border-[#d64d84]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-hospital"
                    className="block text-sm font-medium text-[#593f4c] mb-1"
                  >
                    หน่วยงาน / โรงพยาบาล (hospital)
                  </label>
                  <input
                    id="reg-hospital"
                    type="text"
                    required
                    value={regHospital}
                    onChange={(e) => setRegHospital(e.target.value)}
                    placeholder="เช่น โรงพยาบาลพัทลุง"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#fffafd] border border-[#efd4df] text-[#2f1f27] placeholder-[#b298a5] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/40 focus:border-[#d64d84]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="reg-password"
                      className="block text-sm font-medium text-[#593f4c] mb-1"
                    >
                      รหัสผ่าน (password)
                    </label>
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={4}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="อย่างน้อย 4 ตัว"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#fffafd] border border-[#efd4df] text-[#2f1f27] placeholder-[#b298a5] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/40 focus:border-[#d64d84]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reg-confirm"
                      className="block text-sm font-medium text-[#593f4c] mb-1"
                    >
                      ยืนยันรหัสผ่าน
                    </label>
                    <input
                      id="reg-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={4}
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="กรอกซ้ำอีกครั้ง"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#fffafd] border border-[#efd4df] text-[#2f1f27] placeholder-[#b298a5] focus:outline-none focus:ring-2 focus:ring-[#e56a9a]/40 focus:border-[#d64d84]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-6 rounded-xl btn-primary-gradient font-display font-medium text-sm flex items-center justify-center gap-2 cursor-pointer mt-1"
                >
                  <UserPlus className="w-4 h-4" />
                  {submitting ? 'กำลังบันทึก...' : 'ลงทะเบียนผู้ใช้งาน'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

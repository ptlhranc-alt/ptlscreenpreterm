import { createClient } from '@supabase/supabase-js';
import type { TableHealth } from '../types';

export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://gqkgqrimzvpkvtshdsfj.supabase.co';

export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_Fmez27RVu6gn3tS4MFKjUQ_7-St64dl';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

export function isPermissionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; message?: string };
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42501' ||
    msg.includes('permission denied') ||
    msg.includes('row-level security') ||
    msg.includes('violates row-level security')
  );
}

export function formatDbError(error: unknown): string {
  if (!error || typeof error !== 'object') {
    return 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาลองใหม่อีกครั้ง';
  }
  const err = error as { code?: string; message?: string; details?: string; hint?: string };
  if (err.code === '42501') {
    return 'ฐานข้อมูลปฏิเสธสิทธิ์การเข้าถึง (Error 42501) กรุณารันคำสั่ง SQL เปิดสิทธิ์และตั้งค่า RLS ใน Supabase SQL Editor';
  }
  if (err.code === '23505') {
    return 'ข้อมูลซ้ำในระบบ (รหัสนี้มีอยู่แล้ว) กรุณาตรวจสอบ HN หรือรหัส idpreterm อีกครั้ง';
  }
  if (err.code === '42P01') {
    return 'ไม่พบตารางในฐานข้อมูล Supabase กรุณาตรวจสอบชื่อตาราง tblgen, tblscreenpre หรือ tbllogin';
  }
  return err.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล';
}

export async function checkTablesHealth(): Promise<TableHealth[]> {
  const tables: Array<{ name: string; column: string }> = [
    { name: 'tblgen', column: 'hn' },
    { name: 'tblscreenpre', column: 'idpreterm' },
    { name: 'tbllogin', column: 'username' },
  ];

  const results = await Promise.all(
    tables.map(async ({ name, column }): Promise<TableHealth> => {
      try {
        const { error, count } = await supabase
          .from(name)
          .select(column, { count: 'exact', head: true });
        if (error) {
          return {
            table: name,
            ok: false,
            code: error.code,
            message: error.message,
          };
        }
        return {
          table: name,
          ok: true,
          count: count ?? 0,
        };
      } catch (e) {
        return {
          table: name,
          ok: false,
          message: e instanceof Error ? e.message : 'Network error',
        };
      }
    }),
  );

  return results;
}

export const SQL_GRANT_ACCESS = `-- 1. เปิดสิทธิ์เข้าถึง Schema public และตาราง tblgen, tblscreenpre (เพิ่ม ลบ แก้ไข ค้นหา)
GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tblgen TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tblscreenpre TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.tbllogin TO anon, authenticated;

-- เปิดสิทธิ์ใช้งาน Sequence สำหรับคอลัมน์ Auto-Increment (ถ้ามี)
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;`;

export const SQL_RLS_POLICY = `-- 2. ตั้งค่า Row Level Security (RLS) Policy สำหรับตาราง tblgen และ tblscreenpre
ALTER TABLE public.tblgen ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tblscreenpre ENABLE ROW LEVEL SECURITY;

-- ลบ Policy เก่าชื่อซ้ำ (ถ้ามี)
DROP POLICY IF EXISTS "tblgen_select_policy" ON public.tblgen;
DROP POLICY IF EXISTS "tblgen_insert_policy" ON public.tblgen;
DROP POLICY IF EXISTS "tblgen_update_policy" ON public.tblgen;
DROP POLICY IF EXISTS "tblgen_delete_policy" ON public.tblgen;

DROP POLICY IF EXISTS "tblscreenpre_select_policy" ON public.tblscreenpre;
DROP POLICY IF EXISTS "tblscreenpre_insert_policy" ON public.tblscreenpre;
DROP POLICY IF EXISTS "tblscreenpre_update_policy" ON public.tblscreenpre;
DROP POLICY IF EXISTS "tblscreenpre_delete_policy" ON public.tblscreenpre;

-- Policy สำหรับตาราง tblgen (ทะเบียนบุคคล)
CREATE POLICY "tblgen_select_policy" ON public.tblgen
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "tblgen_insert_policy" ON public.tblgen
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "tblgen_update_policy" ON public.tblgen
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "tblgen_delete_policy" ON public.tblgen
  FOR DELETE TO anon, authenticated USING (true);

-- Policy สำหรับตาราง tblscreenpre (ติดตาม UTI)
CREATE POLICY "tblscreenpre_select_policy" ON public.tblscreenpre
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "tblscreenpre_insert_policy" ON public.tblscreenpre
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "tblscreenpre_update_policy" ON public.tblscreenpre
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "tblscreenpre_delete_policy" ON public.tblscreenpre
  FOR DELETE TO anon, authenticated USING (true);`;

export const SQL_ALL_COMBINED = `${SQL_GRANT_ACCESS}\n\n${SQL_RLS_POLICY}`;

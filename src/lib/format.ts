export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateIdPreterm(hn: string, visitdate: string | null | undefined): string {
  const cleanHn = String(hn || '').trim();
  const cleanDate = String(visitdate || '').trim();
  if (!cleanHn || !cleanDate) return '';

  const isoMatch = cleanDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const yy = isoMatch[1].slice(2);
    const mm = isoMatch[2];
    const dd = isoMatch[3];
    return `${cleanHn}-${yy}${mm}${dd}`;
  }

  const parsed = new Date(cleanDate);
  if (Number.isNaN(parsed.getTime())) return '';
  const yy = String(parsed.getFullYear()).slice(2);
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const dd = String(parsed.getDate()).padStart(2, '0');
  return `${cleanHn}-${yy}${mm}${dd}`;
}

export function generateIdTacl(date: Date = new Date()): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${mm}${dd}${hh}${mi}${ss}`;
}

export function evaluateCervicalLength(
  rawValue: string | number | null | undefined,
): 'ปกติ' | 'สั้น' | 'ไม่ตรวจ' {
  if (rawValue === null || rawValue === undefined) return 'ไม่ตรวจ';
  const trimmed = String(rawValue).trim();
  if (trimmed === '') return 'ไม่ตรวจ';
  const num = Number(trimmed);
  if (Number.isNaN(num)) return 'ไม่ตรวจ';
  return num >= 2.5 ? 'ปกติ' : 'สั้น';
}

export function formatDateThai(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const yearBE = Number(match[1]) + 543;
    return `${match[3]}/${match[2]}/${yearBE}`;
  }
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yearBE = parsed.getFullYear() + 543;
  return `${dd}/${mm}/${yearBE}`;
}

export function toDateInputValue(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const match = String(dateStr).match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return '';
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthLabelThai(yearMonth: string): string {
  const months = [
    'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
  ];
  const match = yearMonth.match(/^(\d{4})-(\d{2})$/);
  if (!match) return yearMonth;
  const idx = Number(match[2]) - 1;
  const shortBE = String(Number(match[1]) + 543).slice(2);
  return `${months[idx] || match[2]} ${shortBE}`;
}

export function exportToCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>): void {
  const escapeCell = (val: string | number | null | undefined): string => {
    const str = val === null || val === undefined ? '' : String(val);
    const needsQuotes = /[",\n\r]/.test(str);
    const safe = str.replace(/"/g, '""');
    // Prevent CSV formula injection in Excel
    const formulaSafe = /^[=+\-@\t\r]/.test(safe) ? `'${safe}` : safe;
    return needsQuotes ? `"${formulaSafe}"` : formulaSafe;
  };

  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];
  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function bufferToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashPassword(password: string): Promise<string> {
  const saltBytes = new Uint8Array(12);
  crypto.getRandomValues(saltBytes);
  const saltHex = bufferToHex(saltBytes.buffer);
  const encoded = new TextEncoder().encode(`${saltHex}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return `sha256$${saltHex}$${bufferToHex(digest)}`;
}

export async function verifyPassword(input: string, stored: string): Promise<boolean> {
  if (!stored) return false;
  if (stored.startsWith('sha256$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const [, saltHex, expectedHex] = parts;
    const encoded = new TextEncoder().encode(`${saltHex}:${input}`);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return timingSafeEqual(bufferToHex(digest), expectedHex);
  }
  // Compatibility for pre-existing records created directly in Supabase table editor
  return timingSafeEqual(input, stored);
}

import Swal from 'sweetalert2';

const baseClasses = {
  popup: 'preterm-swal',
  title: 'preterm-swal-title',
  htmlContainer: 'preterm-swal-text',
  confirmButton: 'preterm-swal-confirm',
  cancelButton: 'preterm-swal-cancel',
};

export function showSaving(title = 'กำลังบันทึกข้อมูล...', text = 'กรุณารอสักครู่') {
  return Swal.fire({
    title,
    text,
    allowOutsideClick: false,
    allowEscapeKey: false,
    showConfirmButton: false,
    customClass: baseClasses,
    didOpen: () => {
      Swal.showLoading();
    },
  });
}

export function showSaved(title = 'บันทึกเรียบร้อยแล้ว', text?: string) {
  return Swal.fire({
    icon: 'success',
    title,
    text,
    confirmButtonText: 'ตกลง',
    timer: 2000,
    timerProgressBar: true,
    customClass: baseClasses,
  });
}

export function showError(title: string, text: string) {
  return Swal.fire({
    icon: 'error',
    title,
    text,
    confirmButtonText: 'ปิด',
    customClass: baseClasses,
  });
}

export async function showPermissionDenied(onOpenSetup: () => void) {
  const result = await Swal.fire({
    icon: 'warning',
    title: 'ยังไม่ได้เปิดสิทธิ์เข้าถึงตาราง',
    text: 'ฐานข้อมูล Supabase ปฏิเสธสิทธิ์เข้าถึง (Error 42501) กรุณารันคำสั่ง SQL เปิดสิทธิ์และตั้งค่า Row Level Security (RLS)',
    showCancelButton: true,
    confirmButtonText: 'ดูคำสั่ง SQL ตั้งค่าสิทธิ์',
    cancelButtonText: 'ปิด',
    customClass: baseClasses,
  });
  if (result.isConfirmed) {
    onOpenSetup();
  }
}

export async function confirmDelete(itemLabel: string): Promise<boolean> {
  const result = await Swal.fire({
    icon: 'warning',
    title: 'ยืนยันการลบข้อมูล?',
    text: `ต้องการลบ "${itemLabel}" ใช่หรือไม่ การลบจะไม่สามารถย้อนกลับได้`,
    showCancelButton: true,
    confirmButtonText: 'ลบข้อมูล',
    cancelButtonText: 'ยกเลิก',
    reverseButtons: true,
    customClass: baseClasses,
  });
  return result.isConfirmed;
}

export function showToast(title: string, icon: 'success' | 'info' | 'warning' = 'success') {
  return Swal.fire({
    toast: true,
    position: 'top-end',
    icon,
    title,
    showConfirmButton: false,
    timer: 2200,
    timerProgressBar: true,
  });
}

export function formatThb(amount: number): string {
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatShortDate(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('th-TH', {
    year: '2-digit',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('th-TH', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function statusTextStyle(status: string): string {
  switch (status) {
    case 'WON':
    case 'ACCEPTED':
    case 'ACTIVE':
    case 'APPROVED':
    case 'APPROVED_TO_SEND':
    case 'SENT':
    case 'VERIFIED':
    case 'PAID':
    case 'PASS':
    case 'RESOLVED':
    case 'CONFIRMED':
    case 'GRANTED':
      return 'text-emerald-700 font-medium';
    case 'PENDING_APPROVAL':
    case 'READY_FOR_REVIEW':
    case 'IN_PROGRESS':
    case 'QUOTED':
    case 'ASSIGNED':
    case 'CALCULATED':
    case 'INSUFFICIENT_SAMPLE':
    case 'SANDBOX':
      return 'text-amber-700 font-medium';
    case 'REJECTED':
    case 'FAILED':
    case 'BELOW_TARGET':
    case 'OPEN':
    case 'REVOKED':
    case 'CANCELLED':
    case 'DISPUTED':
      return 'text-red-700 font-medium';
    default:
      return 'text-slate-700 font-medium';
  }
}

export function statusThaiLabel(status: string): string {
  const map: Record<string, string> = {
    NEW: 'รับเรื่องใหม่',
    ASSIGNED: 'มอบหมายแล้ว',
    IN_PROGRESS: 'กำลังดำเนินการ',
    QUOTED: 'เสนอราคาแล้ว',
    WON: 'ปิดการขาย',
    LOST: 'ไม่สำเร็จ',
    DRAFT: 'ฉบับร่าง',
    READY_FOR_REVIEW: 'รอตรวจสอบ',
    APPROVED_TO_SEND: 'พร้อมส่ง',
    PENDING_APPROVAL: 'รออนุมัติ (Admin)',
    APPROVED: 'อนุมัติแล้ว',
    REJECTED: 'ปฏิเสธ / ให้แก้ไข',
    SENT: 'ส่งออกแล้ว',
    ACCEPTED: 'ลูกค้าตอบรับ',
    ACTIVE: 'มีผลคุ้มครอง',
    CALCULATED: 'คำนวณแล้ว',
    VERIFIED: 'บัญชีตรวจสอบแล้ว',
    PASS: 'ผ่านเกณฑ์',
    BELOW_TARGET: 'ต่ำกว่าเกณฑ์',
    INSUFFICIENT_SAMPLE: 'ข้อมูลยังไม่ถึงเกณฑ์ Pilot',
    OPEN: 'รอแก้ไข',
    RESOLVED: 'แก้ไขนำเข้าแล้ว',
  };
  return map[status] || status;
}

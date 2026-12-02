import type { InspectionItem, InspectionPriority, PeriodFilter } from '../types/erp';
import { DAY_NAMES_MON_SUN, INSPECTION_PRIORITY_META, MONTH_NAMES_ID } from '../types/erp';

export function formatIDR(value: number): string {
  if (!Number.isFinite(value)) return 'Rp 0';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('id-ID').format(Math.round(value));
}

export function formatPercent(ratio: number | null, decimals = 2): string {
  if (ratio === null || !Number.isFinite(ratio)) return '—';
  return `${ratio.toFixed(decimals)}%`;
}

export function formatDateID(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const monthShort = MONTH_NAMES_ID[monthIdx]?.slice(0, 3) ?? parts[1];
  return `${String(day).padStart(2, '0')} ${monthShort} ${year}`;
}

export function formatMonthYearID(yearMonth: string): string {
  const [y, m] = yearMonth.split('-');
  const monthIdx = Number(m) - 1;
  return `${MONTH_NAMES_ID[monthIdx] ?? m} ${y}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseIsoDateLocal(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

/**
 * Returns the Monday (Senin) ISO date of the week containing `isoDate`,
 * and an array of all 7 days from Senin (index 0) to Minggu (index 6).
 */
export function getWeekMonToSun(anchorIsoDate: string): {
  mondayIso: string;
  sundayIso: string;
  days: Array<{ date: string; dayName: string; dayIndex: number }>;
} {
  const d = parseIsoDateLocal(anchorIsoDate);
  const jsDay = d.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMonday);

  const days = DAY_NAMES_MON_SUN.map((dayName, idx) => {
    const curr = new Date(monday);
    curr.setDate(monday.getDate() + idx);
    return {
      date: toIsoDate(curr),
      dayName,
      dayIndex: idx,
    };
  });

  return {
    mondayIso: days[0].date,
    sundayIso: days[6].date,
    days,
  };
}

export function shiftIsoDays(isoDate: string, deltaDays: number): string {
  const d = parseIsoDateLocal(isoDate);
  d.setDate(d.getDate() + deltaDays);
  return toIsoDate(d);
}

export function getDayNameMonSun(isoDate: string): string {
  const d = parseIsoDateLocal(isoDate);
  const jsDay = d.getDay();
  const idx = jsDay === 0 ? 6 : jsDay - 1;
  return DAY_NAMES_MON_SUN[idx] ?? '';
}

export function calculateInspectionDueDate(
  inputDate: string,
  priority: InspectionPriority
): string {
  const parts = inputDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return inputDate;
  }
  const [year, month, day] = parts;
  const d = new Date(year, month - 1, day);
  const meta = INSPECTION_PRIORITY_META[priority];

  if (meta.useCalendarMonth) {
    d.setMonth(d.getMonth() + 1);
  } else {
    d.setDate(d.getDate() + meta.days);
  }

  return toIsoDate(d);
}

export function diffDaysBetween(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  const utc1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const utc2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((utc2 - utc1) / (1000 * 60 * 60 * 24));
}

export interface InspectionDeadlineInfo {
  dueDate: string;
  daysRemaining: number;
  isOverdue: boolean;
  daysOverdue: number;
  statusLabel: string;
  toneClass: string;
}

export function getInspectionDeadlineInfo(
  item: Pick<InspectionItem, 'inputDate' | 'priority' | 'status'>,
  referenceDate: string = getTodayIsoDate()
): InspectionDeadlineInfo {
  const dueDate = calculateInspectionDueDate(item.inputDate, item.priority);
  const daysRemaining = diffDaysBetween(referenceDate, dueDate);

  if (item.status === 'Complete') {
    return {
      dueDate,
      daysRemaining,
      isOverdue: false,
      daysOverdue: 0,
      statusLabel: 'Selesai',
      toneClass: 'text-emerald-700',
    };
  }

  if (daysRemaining < 0) {
    const daysOverdue = Math.abs(daysRemaining);
    return {
      dueDate,
      daysRemaining,
      isOverdue: true,
      daysOverdue,
      statusLabel: `Terlambat ${daysOverdue} hari`,
      toneClass: 'text-red-700',
    };
  }

  if (daysRemaining === 0) {
    return {
      dueDate,
      daysRemaining: 0,
      isOverdue: false,
      daysOverdue: 0,
      statusLabel: 'Jatuh tempo hari ini',
      toneClass: 'text-amber-700',
    };
  }

  return {
    dueDate,
    daysRemaining,
    isOverdue: false,
    daysOverdue: 0,
    statusLabel: `Sisa ${daysRemaining} hari`,
    toneClass: daysRemaining <= 2 ? 'text-amber-700' : 'text-slate-600',
  };
}

export function matchesOutletFilter(itemOutlet: string, filterOutlet: string): boolean {
  if (!filterOutlet) return false;
  return itemOutlet === filterOutlet;
}

export function matchesPeriodFilter(dateStr: string, filter: PeriodFilter): boolean {
  if (!dateStr) return false;
  if (filter.mode === 'all') return true;
  if (filter.mode === 'date') {
    return dateStr === filter.date;
  }
  const [yStr, mStr] = dateStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (filter.mode === 'month') {
    return y === filter.year && m === filter.month;
  }
  if (filter.mode === 'year') {
    return y === filter.year;
  }
  return true;
}

export function matchesRecordFilter(
  dateStr: string,
  outletStr: string,
  filter: PeriodFilter
): boolean {
  return (
    matchesOutletFilter(outletStr, filter.outlet) &&
    matchesPeriodFilter(dateStr, filter)
  );
}

export function describeFilterPeriod(filter: PeriodFilter): string {
  const outletPart = filter.outlet ? filter.outlet : 'Belum Ada Outlet';
  let datePart = 'Semua Periode';
  if (filter.mode === 'date') datePart = formatDateID(filter.date);
  if (filter.mode === 'month') {
    datePart = `${MONTH_NAMES_ID[filter.month - 1]} ${filter.year}`;
  }
  if (filter.mode === 'year') datePart = `Tahun ${filter.year}`;
  return `${outletPart} · ${datePart}`;
}

export function getRatioAssessment(ratioPercent: number | null): {
  label: string;
  toneClass: string;
} {
  if (ratioPercent === null || !Number.isFinite(ratioPercent)) {
    return { label: 'Tanpa Revenue', toneClass: 'text-slate-500' };
  }
  if (ratioPercent <= 3) {
    return { label: 'Efisien', toneClass: 'text-emerald-700' };
  }
  if (ratioPercent <= 5) {
    return { label: 'Perhatian', toneClass: 'text-amber-700' };
  }
  return { label: 'Tinggi', toneClass: 'text-red-700' };
}

export function formatScore(score: number | null, decimals = 1): string {
  if (score === null || !Number.isFinite(score)) return '—';
  return score.toFixed(decimals);
}

export function getScoreAssessment(score: number | null): {
  label: string;
  toneClass: string;
} {
  if (score === null || !Number.isFinite(score)) {
    return { label: 'Belum Ada Nilai', toneClass: 'text-slate-500' };
  }
  if (score >= 90) {
    return { label: 'Sangat Baik', toneClass: 'text-emerald-700' };
  }
  if (score >= 80) {
    return { label: 'Baik', toneClass: 'text-blue-700' };
  }
  if (score >= 70) {
    return { label: 'Cukup', toneClass: 'text-amber-700' };
  }
  return { label: 'Perlu Pembinaan', toneClass: 'text-red-700' };
}

export function calculateKpiAverage(
  implementasiSos: number,
  productKnowledge: number,
  preparation: number,
  closingSection: number
): number {
  const sum =
    Number(implementasiSos || 0) +
    Number(productKnowledge || 0) +
    Number(preparation || 0) +
    Number(closingSection || 0);
  return Math.round((sum / 4) * 100) / 100;
}

export function compressImageToDataUrl(
  file: File,
  maxDimension = 1200,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function downloadCSV(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ].join('\n');

  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

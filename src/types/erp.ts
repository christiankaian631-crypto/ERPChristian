export type ExpenseCategory =
  | 'ATK_OUTLET'
  | 'ATK_YM'
  | 'CHEMICAL_OUTLET'
  | 'CHEMICAL_YM';

export type PaymentMethod = 'Petty Cash' | 'RO';

export type IssueCategory =
  | 'External Issue'
  | 'Guest Comment Issue'
  | 'Google Review Issue';

export type IssueStatus = 'Open' | 'In Progress' | 'Resolved';

export type InspectionPriority = 'URGENT' | 'CRITICAL' | 'NO_URGENT';

export type InspectionStatus = 'Open' | 'In Progress' | 'Complete';

export type WorkingPlanStatus = 'Planned' | 'In Progress' | 'Done' | 'Tertunda';

export type WorkingPlanArea =
  | 'Operasional'
  | 'Kitchen'
  | 'Service & Bar'
  | 'Maintenance & Kebersihan'
  | 'Administrasi & Stok';

export type StaffRole =
  | 'Restaurant Manager'
  | 'Restaurant Supervisor'
  | 'Restaurant Captain'
  | 'Cashier'
  | 'Greeter'
  | 'Checker'
  | 'Server';

export type StaffStatus = 'Aktif' | 'Nonaktif';

export type CityLedgerStatus = 'Open' | 'Sebagian' | 'Lunas';

export type FilterMode = 'all' | 'date' | 'month' | 'year';

export type NavSection =
  | 'overview'
  | 'revenue'
  | 'expenses'
  | 'logistics-deductions'
  | 'city-ledger'
  | 'quality-assurance'
  | 'satisfaction'
  | 'issues'
  | 'inspections'
  | 'working-plan'
  | 'staff-kpi'
  | 'recap';

export interface DailyRevenue {
  id: string;
  outlet: string;
  date: string; // YYYY-MM-DD
  revenue: number;
  cover: number;
  discount: number;
  notes: string;
  createdAt: string;
}

export interface ExpenseEntry {
  id: string;
  outlet: string;
  date: string; // YYYY-MM-DD
  category: ExpenseCategory;
  paymentMethod: PaymentMethod;
  itemName: string;
  qty: number;
  unit: string;
  amount: number;
  refNumber: string;
  notes: string;
  createdAt: string;
}

export interface QualityAssuranceEntry {
  id: string;
  outlet: string;
  date: string; // YYYY-MM-DD
  score: number; // 0-100
  auditArea: string;
  auditor: string;
  notes: string;
  createdAt: string;
}

export interface LogisticsDeductionEntry {
  id: string;
  outlet: string;
  date: string; // YYYY-MM-DD
  itemName: string;
  category: string;
  refNumber: string;
  amount: number;
  notes: string;
  createdAt: string;
}

export interface CityLedgerEntry {
  id: string;
  outlet: string;
  date: string; // YYYY-MM-DD
  companyName: string;
  invoiceNumber: string;
  dueDate: string; // YYYY-MM-DD
  amount: number;
  status: CityLedgerStatus;
  notes: string;
  createdAt: string;
}

export interface SatisfactionEntry {
  id: string;
  outlet: string;
  date: string; // YYYY-MM-DD
  score: number; // 0-100
  respondents: number;
  source: string;
  notes: string;
  createdAt: string;
}

export interface StaffMember {
  id: string;
  outlet: string;
  name: string;
  role: StaffRole;
  status: StaffStatus;
  joinDate: string; // YYYY-MM-DD
  notes: string;
  createdAt: string;
}

export interface StaffKpiEvaluation {
  id: string;
  outlet: string;
  date: string; // YYYY-MM-DD
  staffId: string;
  staffName: string;
  staffRole: StaffRole;
  implementasiSos: number; // 0-100
  productKnowledge: number; // 0-100
  preparation: number; // 0-100
  closingSection: number; // 0-100
  kpiScore: number; // average of the 4 points
  evaluator: string;
  notes: string;
  createdAt: string;
}

export interface OperationalIssue {
  id: string;
  outlet: string;
  date: string; // YYYY-MM-DD
  category: IssueCategory;
  title: string;
  detailIssue: string;
  chronology: string;
  analysis: string;
  actionPlan: string;
  preventive: string;
  pic: string;
  status: IssueStatus;
  createdAt: string;
}

export interface InspectionItem {
  id: string;
  outlet: string;
  inputDate: string; // YYYY-MM-DD (Tanggal Input)
  findingItem: string; // Item Temuan
  description: string; // Keterangan
  priority: InspectionPriority; // Urgent 3 hari, Critical 1 Minggu, No Urgent 1 bulan
  status: InspectionStatus; // Open, In Progress, Complete
  pic: string;
  photoDataUrl: string;
  photoName: string;
  createdAt: string;
}

export interface WorkingPlanItem {
  id: string;
  outlet: string;
  date: string; // YYYY-MM-DD
  title: string; // Agenda Kerja
  description: string; // Keterangan / Target Kerja
  area: WorkingPlanArea;
  pic: string;
  status: WorkingPlanStatus;
  createdAt: string;
}

export interface OutletRecord {
  id: string;
  name: string;
}

export interface ErpDatabase {
  outlets: string[];
  activeOutlet?: string;
  revenues: DailyRevenue[];
  expenses: ExpenseEntry[];
  qualityAssurances: QualityAssuranceEntry[];
  logisticsDeductions: LogisticsDeductionEntry[];
  cityLedgers: CityLedgerEntry[];
  satisfactions: SatisfactionEntry[];
  staff: StaffMember[];
  staffKpis: StaffKpiEvaluation[];
  issues: OperationalIssue[];
  inspections: InspectionItem[];
  workingPlans: WorkingPlanItem[];
}

export interface PeriodFilter {
  outlet: string; // Active isolated outlet name (or '' if no outlet registered)
  mode: FilterMode;
  date: string; // YYYY-MM-DD
  month: number; // 1-12
  year: number;
  search: string;
}

export const STAFF_ROLES: StaffRole[] = [
  'Restaurant Manager',
  'Restaurant Supervisor',
  'Restaurant Captain',
  'Cashier',
  'Greeter',
  'Checker',
  'Server',
];

export const STAFF_STATUSES: StaffStatus[] = ['Aktif', 'Nonaktif'];

export const CITY_LEDGER_STATUSES: CityLedgerStatus[] = ['Open', 'Sebagian', 'Lunas'];

export const LOGISTICS_DEDUCTION_CATEGORIES = [
  'Selisih Stok',
  'Barang Rusak / Expired',
  'Keterlambatan Kirim',
  'Klaim Kualitas',
  'Lainnya',
];

export const SATISFACTION_SOURCES = [
  'Survey Outlet',
  'Google Review',
  'QR Table Feedback',
  'Mystery Guest',
];

export const QA_AUDIT_AREAS = [
  'Food Safety & Kebersihan',
  'Standard Operasional (SOP)',
  'Service & Hospitality',
  'Kualitas Produk & Plating',
  'Audit Lengkap Outlet',
];

export const EXPENSE_CATEGORY_META: Record<
  ExpenseCategory,
  {
    label: string;
    shortLabel: string;
    paymentMethod: PaymentMethod;
    methodDetail: string;
    group: 'ATK' | 'Chemical';
  }
> = {
  ATK_OUTLET: {
    label: 'ATK Outlet',
    shortLabel: 'ATK Outlet',
    paymentMethod: 'Petty Cash',
    methodDetail: 'Belanja langsung menggunakan Petty Cash',
    group: 'ATK',
  },
  ATK_YM: {
    label: 'ATK YM',
    shortLabel: 'ATK YM',
    paymentMethod: 'RO',
    methodDetail: 'Belanja menggunakan RO (Request Order)',
    group: 'ATK',
  },
  CHEMICAL_OUTLET: {
    label: 'Chemical Outlet',
    shortLabel: 'Chem Outlet',
    paymentMethod: 'Petty Cash',
    methodDetail: 'Belanja langsung menggunakan Petty Cash',
    group: 'Chemical',
  },
  CHEMICAL_YM: {
    label: 'Chemical YM',
    shortLabel: 'Chem YM',
    paymentMethod: 'RO',
    methodDetail: 'Belanja menggunakan RO (Request Order)',
    group: 'Chemical',
  },
};

export const ISSUE_CATEGORIES: IssueCategory[] = [
  'External Issue',
  'Guest Comment Issue',
  'Google Review Issue',
];

export const ISSUE_STATUSES: IssueStatus[] = ['Open', 'In Progress', 'Resolved'];

export const INSPECTION_PRIORITY_META: Record<
  InspectionPriority,
  {
    label: string;
    slaLabel: string;
    days: number;
    useCalendarMonth?: boolean;
    toneClass: string;
    surfaceClass: string;
  }
> = {
  URGENT: {
    label: 'Urgent',
    slaLabel: '3 Hari',
    days: 3,
    toneClass: 'text-red-700',
    surfaceClass: 'bg-red-50 text-red-700 border-red-200',
  },
  CRITICAL: {
    label: 'Critical',
    slaLabel: '1 Minggu',
    days: 7,
    toneClass: 'text-amber-700',
    surfaceClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  NO_URGENT: {
    label: 'No Urgent',
    slaLabel: '1 Bulan',
    days: 30,
    useCalendarMonth: true,
    toneClass: 'text-blue-700',
    surfaceClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
};

export const INSPECTION_PRIORITIES: InspectionPriority[] = [
  'URGENT',
  'CRITICAL',
  'NO_URGENT',
];

export const INSPECTION_STATUSES: InspectionStatus[] = [
  'Open',
  'In Progress',
  'Complete',
];

export const WORKING_PLAN_STATUSES: WorkingPlanStatus[] = [
  'Planned',
  'In Progress',
  'Done',
  'Tertunda',
];

export const WORKING_PLAN_AREAS: WorkingPlanArea[] = [
  'Operasional',
  'Kitchen',
  'Service & Bar',
  'Maintenance & Kebersihan',
  'Administrasi & Stok',
];

export const DAY_NAMES_MON_SUN = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
  'Minggu',
] as const;

export const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

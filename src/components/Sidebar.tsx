import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  FileSpreadsheet,
  FlaskConical,
  LayoutDashboard,
  Receipt,
  ShieldCheck,
  Smile,
  Truck,
  Users,
  X,
} from 'lucide-react';
import type { NavSection } from '../types/erp';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  counts: {
    revenues: number;
    expenses: number;
    deductions: number;
    openCityLedger: number;
    qaCount: number;
    satisfactionCount: number;
    openIssues: number;
    overdueInspections: number;
    activeInspections: number;
    pendingWorkingPlans: number;
    staffCount: number;
  };
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
  accentClass: string;
}> = [
  {
    id: 'overview',
    label: 'Ringkasan Eksekutif',
    icon: LayoutDashboard,
    accentClass: 'text-sky-400',
  },
  {
    id: 'revenue',
    label: 'Daily Revenue',
    icon: BarChart3,
    accentClass: 'text-emerald-400',
  },
  {
    id: 'expenses',
    label: 'Chemical & ATK',
    icon: FlaskConical,
    accentClass: 'text-blue-400',
  },
  {
    id: 'logistics-deductions',
    label: 'Potongan Logistik',
    icon: Truck,
    accentClass: 'text-orange-400',
  },
  {
    id: 'city-ledger',
    label: 'City Ledger',
    icon: Receipt,
    accentClass: 'text-indigo-400',
  },
  {
    id: 'quality-assurance',
    label: 'Quality Assurance',
    icon: ShieldCheck,
    accentClass: 'text-teal-400',
  },
  {
    id: 'satisfaction',
    label: 'Satisfaction',
    icon: Smile,
    accentClass: 'text-pink-400',
  },
  {
    id: 'issues',
    label: 'Operational Issue',
    icon: AlertTriangle,
    accentClass: 'text-amber-400',
  },
  {
    id: 'inspections',
    label: 'Inspeksi Outlet',
    icon: ClipboardCheck,
    accentClass: 'text-violet-400',
  },
  {
    id: 'working-plan',
    label: 'Working Plan',
    icon: CalendarDays,
    accentClass: 'text-cyan-400',
  },
  {
    id: 'staff-kpi',
    label: 'Staff & Point KPI',
    icon: Users,
    accentClass: 'text-lime-400',
  },
  {
    id: 'recap',
    label: 'Rekap Terpadu',
    icon: FileSpreadsheet,
    accentClass: 'text-emerald-300',
  },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  counts,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100 border-r border-slate-800">
      <div className="flex h-16 items-center justify-between px-6 border-b border-slate-800 shrink-0">
        <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          Report <span className="text-blue-400">Christian</span>
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
          aria-label="Tutup menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Menu Utama ERP">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          let countLabel: string | null = null;
          let countTone = isActive ? 'text-blue-100' : 'text-slate-400';

          if (item.id === 'revenue') countLabel = String(counts.revenues);
          if (item.id === 'expenses') countLabel = String(counts.expenses);
          if (item.id === 'logistics-deductions') countLabel = String(counts.deductions);
          if (item.id === 'city-ledger' && counts.openCityLedger > 0) {
            countLabel = `${counts.openCityLedger} open`;
            if (!isActive) countTone = 'text-indigo-300';
          }
          if (item.id === 'quality-assurance') countLabel = String(counts.qaCount);
          if (item.id === 'satisfaction') countLabel = String(counts.satisfactionCount);
          if (item.id === 'issues' && counts.openIssues > 0) {
            countLabel = `${counts.openIssues} aktif`;
            if (!isActive) countTone = 'text-amber-400';
          }
          if (item.id === 'inspections') {
            if (counts.overdueInspections > 0) {
              countLabel = `${counts.overdueInspections} lewat`;
              if (!isActive) countTone = 'text-rose-400 font-semibold';
            } else if (counts.activeInspections > 0) {
              countLabel = `${counts.activeInspections} aktif`;
            }
          }
          if (item.id === 'working-plan' && counts.pendingWorkingPlans > 0) {
            countLabel = `${counts.pendingWorkingPlans} agenda`;
            if (!isActive) countTone = 'text-cyan-400';
          }
          if (item.id === 'staff-kpi') {
            countLabel = `${counts.staffCount} org`;
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-white' : item.accentClass
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {countLabel !== null && (
                <span className={`ml-2 text-xs font-mono tabular-nums ${countTone}`}>
                  {countLabel}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-6 py-4 border-t border-slate-800 text-xs text-slate-400 shrink-0">
        <div className="font-medium text-slate-200">Data Terpisah Per Outlet</div>
        <div className="mt-0.5">Ledger, QA, KPI & SLA</div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="no-print hidden lg:block w-64 shrink-0">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}
